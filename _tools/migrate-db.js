// =============================================================
// _tools/migrate-db.js —— 旧结构 → 新结构（11 集合）可复跑迁移脚本
//
// 迁移内容（全部幂等；重复运行不会重复插入 / 不会覆盖已有新数据）：
//   1) users.verifications[] + verifies（人工审核队列）→ verifications 集合
//      · _id = openid + '_' + school；同一用户同校只保留一条
//      · 记录顺序编码进 createdAt（旧数组是被 append 的，adminReview 补录时 at
//        可能早于已有记录）；login/getProfile 组装 verifications[] 时按它还原
//      · verifies 里还没进 users.verifications 的孤儿申请（老数据）按 pending 补录
//   2) activities.participants[] → activity_participants 集合
//      · _id = activityId + '_' + openid；joinedAt 沿用快照（缺省用组局 createdAt）
//   3) activities.owner.openid → activities.ownerOpenid；保留 _openid（mine 查询兼容）
//      · 按旧响应语义保留 count 的「有无」：有 count 或有报名者时写 count=报名数，
//        从未有人报名的旧局不写 count（与旧 publish 响应没有 count 一致）
//   4) 删除旧字段：
//      users.verifications、activities.owner / participants、
//      chat.members / nick / avatar、chat_flags.nick
//   5) 旧 verifies 集合不再被新代码读写；迁移脚本执行完后可在控制台手工删除
//      （云开发 SDK 没有 drop collection API）。
//
// 用法：
//   # 离线演练（内存桩）：用 JSON 种子文件预置旧数据，不连真云
//   node _tools/migrate-db.js --mock --seed old.json [--dry-run]
//   # 真实云环境（需要能 require('wx-server-sdk') 并配置凭据，见文末）
//   node _tools/migrate-db.js --dry-run            # 只读，打印计划
//   node _tools/migrate-db.js --apply              # 真正写库（建议先 dry-run 备份）
//   node _tools/migrate-db.js --apply --env cloud1-xxxx
//
// 安全默认：不加 --apply 一律只读（dry-run）。--json 输出计划 JSON 供审计。
// 连接凭据：优先环境变量 TENCENTCLOUD_SECRETID / TENCENTCLOUD_SECRETKEY；
// 或把本脚本临时放到已装 wx-server-sdk 的云函数目录运行；或 NODE_PATH 指向
// 安装目录。真云迁移属于变更操作，请先 dry-run 核对 stats 并备份。
//
// 模块导出（供 _tools/db-migrate-test.js 内存桩测试使用）：
//   readSnapshot(db)、planMigration(snapshot)、applyPlan(db, plan, opts)、
//   migrate(db, { apply, dryRun })
// =============================================================
'use strict'

const fs = require('fs')
const path = require('path')
const SCHEMA = require('./db-schema')

const COLL = SCHEMA.COLLECTIONS
const PAGE = 100

// 证件认证方式的中文名（迁移 verifies 孤儿记录时补 wayText；与 actions/user.js 的 DOC_WAYS 一致）
const DOC_WAYS = {
  chsi: '学信网截图',
  'student-card': '学生证',
  admission: '录取通知书',
  'campus-card': '学生卡',
  diploma: '毕业证',
  edu: '邮箱认证'
}

function isNoColl(e) {
  const m = String((e && (e.errMsg || e.message)) || '') + String((e && e.code) || '')
  return m.indexOf('not exists') !== -1 || m.indexOf('502005') !== -1 || m.indexOf('DATABASE_COLLECTION_NOT_EXIST') !== -1
}

// 读整个集合（分页，按 _id 稳定排序）；集合不存在按空数组处理
async function readAll(db, name) {
  const out = []
  for (let skip = 0; ; skip += PAGE) {
    let snap = null
    try {
      snap = await db.collection(name).orderBy('_id', 'asc').skip(skip).limit(PAGE).get()
    } catch (e) {
      if (isNoColl(e)) return out
      // 某些环境对空集合 orderBy 报错：退回无排序分页
      try {
        snap = await db.collection(name).skip(skip).limit(PAGE).get()
      } catch (e2) {
        if (isNoColl(e2)) return out
        throw e2
      }
    }
    const rows = (snap && snap.data) || []
    rows.forEach((r) => out.push(r))
    if (rows.length < PAGE) break
  }
  return out
}

async function readSnapshot(db) {
  const names = ['users', 'activities', 'chat', 'chat_flags', 'verifies', COLL.ACTIVITY_PARTICIPANTS, COLL.VERIFICATIONS]
  const snap = {}
  for (const name of names) {
    snap[name] = await readAll(db, name)
  }
  return snap
}

function vid(openid, school) {
  return String(openid || '') + '_' + String(school || '')
}
function pid(activityId, openid) {
  return String(activityId || '') + '_' + String(openid || '')
}

// 由旧数据计算迁移计划（纯函数，不写库）
function planMigration(snapshot) {
  const snap = snapshot || {}
  const users = snap.users || []
  const acts = snap.activities || []
  const chats = snap.chat || []
  const flags = snap.chat_flags || []
  const legacyVerifies = snap.verifies || []

  const existingPart = new Set((snap[COLL.ACTIVITY_PARTICIPANTS] || []).map((d) => String(d._id)))
  const existingVer = new Map()
  ;(snap[COLL.VERIFICATIONS] || []).forEach((d) => { existingVer.set(String(d._id), d) })

  const ops = []
  const warnings = []
  const stats = {
    usersScanned: users.length,
    activitiesScanned: acts.length,
    chatScanned: chats.length,
    chatFlagsScanned: flags.length,
    verifiesScanned: legacyVerifies.length,
    verificationsCreated: 0,
    verificationsFromUsersArray: 0,
    verificationsFromFlat: 0,
    verificationsFromVerifies: 0,
    verificationsExistingSkipped: 0,
    usersLegacyFieldRemoved: 0,
    participantsCreated: 0,
    participantsExistingSkipped: 0,
    activitiesUpdated: 0,
    chatStripped: 0,
    chatFlagsStripped: 0
  }

  // 已计划创建/已存在的认证记录（防止 verifies 重复补录）
  const plannedVer = new Set(existingVer.keys())

  function ensureVerification(doc, source) {
    const id = vid(doc.openid, doc.school)
    if (!doc.openid || !doc.school) return
    if (plannedVer.has(id)) {
      stats.verificationsExistingSkipped++
      return
    }
    plannedVer.add(id)
    ops.push({ op: 'create', collection: COLL.VERIFICATIONS, id, data: Object.assign({}, doc, { _id: id }) })
    stats.verificationsCreated++
    if (source === 'users') stats.verificationsFromUsersArray++
    else if (source === 'flat') stats.verificationsFromFlat++
    else if (source === 'verifies') stats.verificationsFromVerifies++
  }

  // ---------- 1) 认证记录 ----------
  users.forEach((u) => {
    const openid = u._id || u.openid
    if (!openid) return
    const arr = Array.isArray(u.verifications) ? u.verifications : []
    if (arr.length) {
      let prevCreated = 0
      arr.forEach((v) => {
        if (!v || !v.school) return
        const at = v.at || 0
        const createdAt = Math.max(at, prevCreated + 1)
        prevCreated = createdAt
        ensureVerification({
          openid,
          school: v.school,
          studentNo: v.studentNo || '',
          name: v.name || '',
          major: v.major || '',
          way: v.way || '',
          wayText: v.wayText || '',
          photo: v.photo || '',
          status: v.status || 'pending',
          at,
          verifiedAt: v.verifiedAt || 0,
          rejectReason: v.rejectReason || '',
          reviewedAt: 0,
          reviewedBy: '',
          createdAt
        }, 'users')
      })
    } else if (u.verifyStatus && u.verifyStatus !== 'none' && u.school) {
      // 很老的数据只有扁平派生字段，没有 verifications 数组：按扁平字段补一条
      const at = u.submittedAt || 0
      ensureVerification({
        openid,
        school: u.school,
        studentNo: u.studentNo || '',
        name: u.name || '',
        major: u.major || '',
        way: u.verifyWay || '',
        wayText: u.verifyWayText || '',
        photo: u.verifyPhoto || '',
        status: u.verifyStatus,
        at,
        verifiedAt: u.verifiedAt || 0,
        rejectReason: u.rejectReason || '',
        reviewedAt: u.reviewedAt || 0,
        reviewedBy: u.reviewedBy || '',
        createdAt: at
      }, 'flat')
    }
  })

  // 旧 verifies 队列：只补 users.verifications 里没有对应学校的 orphan 申请
  legacyVerifies.forEach((v) => {
    if (!v || !v.openid || !v.school) return
    ensureVerification({
      openid: v.openid,
      school: v.school,
      studentNo: v.studentNo || '',
      name: v.name || '',
      major: v.major || '',
      way: v.way || '',
      wayText: DOC_WAYS[v.way] || '',
      photo: v.photo || '',
      status: 'pending',
      at: v.createdAt || 0,
      verifiedAt: 0,
      rejectReason: '',
      reviewedAt: 0,
      reviewedBy: '',
      createdAt: v.createdAt || 0
    }, 'verifies')
  })

  // 旧 users.verifications 字段：删除
  users.forEach((u) => {
    if (!Object.prototype.hasOwnProperty.call(u, 'verifications')) return
    const id = u._id || u.openid
    if (!id) return
    ops.push({ op: 'update', collection: COLL.USERS, id, set: {}, unset: ['verifications'] })
    stats.usersLegacyFieldRemoved++
  })

  // ---------- 2) 报名关系 + activities 去快照 ----------
  acts.forEach((a) => {
    const id = a._id
    if (!id) return
    const owner = a.owner || {}
    const ownerOpenid = a.ownerOpenid || owner.openid || a._openid || ''
    if (!ownerOpenid) warnings.push('activity ' + id + ' 缺少 owner/_openid，无法回填 ownerOpenid')
    const parts = Array.isArray(a.participants) ? a.participants : null
    const set = {}
    const unset = []

    if (!a.ownerOpenid && ownerOpenid) set.ownerOpenid = ownerOpenid
    if (!a._openid && ownerOpenid) set._openid = ownerOpenid

    if (parts) {
      parts.forEach((part) => {
        if (!part || !part.openid) return
        const docId = pid(id, part.openid)
        if (existingPart.has(docId)) {
          stats.participantsExistingSkipped++
          return
        }
        existingPart.add(docId)
        ops.push({
          op: 'create',
          collection: COLL.ACTIVITY_PARTICIPANTS,
          id: docId,
          data: { _id: docId, activityId: id, openid: part.openid, joinedAt: part.joinedAt || a.createdAt || 0 }
        })
        stats.participantsCreated++
      })
      // count 语义 = 关联表条数；按旧响应语义保留有无：
      //   旧 join 会同时写 participants 与 count；从未有人报名的旧局没有 count。
      //   有 count 或有报名者 → 写 count = 报名数；否则保持缺省。
      if (a.count != null || parts.length > 0) set.count = parts.length
      unset.push('owner', 'participants')
    }
    // owner 字段即使没有 participants 也要删（owner 快照已迁移为 ownerOpenid）
    if (Object.prototype.hasOwnProperty.call(a, 'owner') && unset.indexOf('owner') < 0) unset.push('owner')
    if (Object.prototype.hasOwnProperty.call(a, 'participants') && unset.indexOf('participants') < 0) unset.push('participants')

    if (Object.keys(set).length || unset.length) {
      ops.push({ op: 'update', collection: COLL.ACTIVITIES, id, set, unset })
      stats.activitiesUpdated++
    }
  })

  // ---------- 3) chat 去 members/nick/avatar 快照 ----------
  chats.forEach((m) => {
    const id = m._id
    if (!id) return
    const unset = ['members', 'nick', 'avatar'].filter((f) => Object.prototype.hasOwnProperty.call(m, f))
    if (unset.length) {
      ops.push({ op: 'update', collection: COLL.CHAT, id, set: {}, unset })
      stats.chatStripped++
    }
  })

  // ---------- 4) chat_flags 去 nick 快照 ----------
  flags.forEach((f) => {
    const id = f._id
    if (!id) return
    if (Object.prototype.hasOwnProperty.call(f, 'nick')) {
      ops.push({ op: 'update', collection: COLL.CHAT_FLAGS, id, set: {}, unset: ['nick'] })
      stats.chatFlagsStripped++
    }
  })

  return { ops, stats, warnings }
}

// 执行迁移计划。db 需支持：collection(name).doc(id).set/update，db.command.remove()。
async function applyPlan(db, plan, opts) {
  opts = opts || {}
  if (opts.dryRun) return { applied: 0, skipped: plan.ops.length }
  const _ = db.command
  let applied = 0
  for (const op of plan.ops) {
    try {
      if (op.op === 'create') {
        const data = Object.assign({}, op.data)
        delete data._id
        await db.collection(op.collection).doc(op.id).set({ data })
      } else if (op.op === 'update') {
        const data = Object.assign({}, op.set)
        ;(op.unset || []).forEach((f) => { data[f] = _.remove() })
        if (Object.keys(data).length) {
          await db.collection(op.collection).doc(op.id).update({ data })
        }
      }
      applied++
    } catch (e) {
      // 集合不存在（首次写新集合）时先建再重试一次
      if (isNoColl(e)) {
        try {
          await db.createCollection(op.collection)
          if (op.op === 'create') {
            const data = Object.assign({}, op.data)
            delete data._id
            await db.collection(op.collection).doc(op.id).set({ data })
          } else {
            const data = Object.assign({}, op.set)
            ;(op.unset || []).forEach((f) => { data[f] = _.remove() })
            await db.collection(op.collection).doc(op.id).update({ data })
          }
          applied++
          continue
        } catch (e2) {
          throw new Error('迁移失败 @ ' + op.op + ' ' + op.collection + '/' + op.id + '：' + ((e2 && e2.message) || e2))
        }
      }
      throw new Error('迁移失败 @ ' + op.op + ' ' + op.collection + '/' + op.id + '：' + ((e && e.message) || e))
    }
  }
  return { applied, skipped: 0 }
}

async function migrate(db, opts) {
  opts = opts || {}
  const snap = await readSnapshot(db)
  const plan = planMigration(snap)
  const result = await applyPlan(db, plan, { dryRun: opts.dryRun || !opts.apply })
  return { plan, result }
}

// =============================================================
// CLI
// =============================================================
function parseArgs(argv) {
  const out = { mock: false, seed: '', apply: false, dryRun: false, json: false, env: '' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--mock') out.mock = true
    else if (a === '--apply') out.apply = true
    else if (a === '--dry-run') out.dryRun = true
    else if (a === '--json') out.json = true
    else if (a === '--seed') out.seed = argv[++i] || ''
    else if (a === '--env') out.env = argv[++i] || ''
    else if (a === '--help' || a === '-h') out.help = true
  }
  return out
}

function printPlan(plan) {
  console.log('迁移计划：' + plan.ops.length + ' 条写操作')
  Object.keys(plan.stats).forEach((k) => console.log('  ' + k.padEnd(30) + ' ' + plan.stats[k]))
  if (plan.warnings.length) {
    console.log('警告 ' + plan.warnings.length + ' 条：')
    plan.warnings.forEach((w) => console.log('  ! ' + w))
  }
  const byType = {}
  plan.ops.forEach((o) => {
    const key = o.op + ':' + o.collection
    byType[key] = (byType[key] || 0) + 1
  })
  Object.keys(byType).forEach((k) => console.log('  ' + k.padEnd(36) + ' ' + byType[k]))
  console.log('前 5 条示例：')
  plan.ops.slice(0, 5).forEach((o) => console.log('  ' + JSON.stringify(o).slice(0, 220)))
}

async function connectMock(seedPath) {
  // 内存桩 SDK：只用于离线演练 / 自测，不连真云
  const sdkPath = path.join(__dirname, 'gwtest', 'node_modules', 'wx-server-sdk', 'index.js')
  if (!fs.existsSync(sdkPath)) throw new Error('找不到内存桩 SDK：' + sdkPath)
  const sdk = require(sdkPath)
  sdk.__reset({ collections: ['users', 'activities', 'messages', 'schools'] })
  if (seedPath) {
    const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'))
    Object.keys(seed).forEach((coll) => {
      if (coll === 'messages' || coll === 'schools' || coll === 'admins') return
      sdk.__seed(coll, seed[coll] || [])
    })
  }
  // 内存桩下 applyPlan 需要 mock 的 db 对象
  return { sdk, db: sdk.database(), cloud: sdk }
}

async function connectCloud(env) {
  let cloud
  try {
    cloud = require('wx-server-sdk')
  } catch (e) {
    throw new Error('找不到 wx-server-sdk：请在已安装依赖的环境运行（gateway/node_modules 或 NODE_PATH），或用 --mock 离线演练。原始错误：' + e.message)
  }
  const initOpts = { env: env || process.env.CLOUD_ENV || cloud.DYNAMIC_CURRENT_ENV }
  if (process.env.TENCENTCLOUD_SECRETID && process.env.TENCENTCLOUD_SECRETKEY) {
    initOpts.secretId = process.env.TENCENTCLOUD_SECRETID
    initOpts.secretKey = process.env.TENCENTCLOUD_SECRETKEY
  }
  cloud.init(initOpts)
  return { cloud, db: cloud.database() }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log('用法：node _tools/migrate-db.js [--mock] [--seed old.json] [--dry-run] [--apply] [--json] [--env <envId>]')
    console.log('  默认只读（dry-run）；--apply 才写库；--mock 用内存桩离线演练')
    return
  }
  if (args.mock && args.apply && !args.dryRun && !args.seed) {
    // 允许 --mock --apply（内存里写完进程结束即丢）；不加种子则没有数据可迁
    console.log('[migrate] --mock 模式不连真云：写操作只落在内存桩，进程结束即消失')
  }
  let db
  if (args.mock) {
    const m = await connectMock(args.seed)
    db = m.db
  } else {
    const c = await connectCloud(args.env)
    db = c.db
  }
  const dryRun = args.dryRun || !args.apply
  if (!args.mock && dryRun) console.log('[migrate] dry-run：只读计划，不写库（加 --apply 才执行）')
  const { plan, result } = await migrate(db, { apply: args.apply && !dryRun, dryRun })
  if (args.json) {
    console.log(JSON.stringify({ plan, result }, null, 2))
    return
  }
  printPlan(plan)
  if (dryRun) {
    console.log('dry-run：未写库（共 ' + plan.ops.length + ' 条待执行）')
  } else {
    console.log('已执行：' + result.applied + ' 条')
    // 复跑校验：再读一遍，计划应为 0 条
    const again = await migrate(db, { apply: false, dryRun: true })
    console.log('幂等校验：复跑剩余 ' + again.plan.ops.length + ' 条写操作（应为 0）')
    if (again.plan.ops.length) {
      printPlan(again.plan)
      process.exitCode = 1
    }
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error('[migrate] 失败：' + ((e && e.stack) || e))
    process.exitCode = 1
  })
}

module.exports = {
  readSnapshot, planMigration, applyPlan, migrate, readAll,
  vid, pid, DOC_WAYS, COLL, isNoColl
}
