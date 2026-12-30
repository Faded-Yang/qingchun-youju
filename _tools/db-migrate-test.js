// =============================================================
// _tools/db-migrate-test.js —— 旧库 → 新 schema 迁移的「旧→新等价」离线自测
//
// 做法（同一套内存桩 SDK，和 gwtest 一致）：
//   1) 预置一份旧结构数据：users 带 verifications[] 扁平派生、activities 带
//      owner 快照 + participants[]、chat 带 members/nick/avatar、chat_flags 带 nick、
//      旧 verifies 审核队列；
//   2) 直接拿冻结的旧网关 gwref 跑一串读写动作，记录响应 / 订阅 / 安全外呼；
//   3) 重置成同一份旧数据，跑 _tools/migrate-db.js 迁移到新 schema，
//      再用新网关 gateway 跑同一串动作；
//   4) 逐字节比对两边结果必须一致，并单独断言迁移计划 / 幂等 / 旧字段清理。
//
// 运行：node _tools\db-migrate-test.js（脚本自己设置 NODE_PATH 指向 gwtest/node_modules）
// =============================================================
'use strict'

const path = require('path')
const sdkPath = path.join(__dirname, 'gwtest', 'node_modules')
process.env.NODE_PATH = sdkPath
require('module').Module._initPaths()

const sdk = require(path.join(sdkPath, 'wx-server-sdk', 'index.js'))
const control = sdk.__control

// ---- 固定时间（复制 gwtest/diff.js 的做法，保证可复现）----
const RealDate = Date
const T0 = 1700000000000
class FakeDate extends RealDate {
  constructor(...args) { if (args.length === 0) super(control.t); else super(...args) }
  static now() { return control.t }
}
global.Date = FakeDate

const gwref = require('./gwtest/gwref/index.js')
const gwnew = require('../miniprogram-1/cloudfunctions/gateway/index.js')
const mig = require('./migrate-db.js')

let failed = 0
function fail(m) { failed++; console.log('  ✗ ' + m) }
function ok(m) { console.log('  ✓ ' + m) }
function head(t) { console.log('\n=== ' + t + ' ===') }

// ---------------- 旧结构夹具 ----------------
const REC_A = { school: '清华大学', studentNo: '2021001', name: '张三', major: '计算机', way: 'edu', wayText: '邮箱认证', photo: '', status: 'verified', at: 1000, verifiedAt: 1000, rejectReason: '' }
const REC_B = { school: '北京大学', studentNo: '2021002', name: '李四', major: '法学', way: 'chsi', wayText: '学信网截图', photo: 'p.png', status: 'pending', at: 2000, verifiedAt: 0, rejectReason: '' }
const REC_D = { school: '清华大学', studentNo: '2021003', name: '赵六', major: '物理', way: 'edu', wayText: '邮箱认证', photo: '', status: 'verified', at: 1500, verifiedAt: 1500, rejectReason: '' }
const REC_E = { school: '复旦大学', studentNo: '2021004', name: '钱七', major: '历史', way: 'campus-card', wayText: '学生卡', photo: 'q.png', status: 'pending', at: 2500, verifiedAt: 0, rejectReason: '' }

function legacyData() {
  return {
    schools: [
      { _id: '清华大学', school: '清华大学', users: 2, acts: 1 },
      { _id: '北京大学', school: '北京大学', users: 1, acts: 1 },
      { _id: '复旦大学', school: '复旦大学', users: 0, acts: 1 }
    ],
    admins: [{ _id: 'oADMIN', openid: 'oADMIN', nick: '管理员', activatedAt: 1 }],
    users: [
      {
        _id: 'uA', openid: 'uA', nick: '张三', avatar: 'a.png', gender: 1, bio: '', school: '清华大学', major: '计算机',
        studentNo: '2021001', name: '张三', verifyStatus: 'verified', verifyWay: 'edu', verifyWayText: '邮箱认证',
        verifyPhoto: '', rejectReason: '', submittedAt: 1000, verifiedAt: 1000, createdAt: 100, lastLoginAt: 100,
        eduMail: 'zhang@tsinghua.edu.cn', subMap: { TM1: 1 }, verifications: [Object.assign({}, REC_A)]
      },
      {
        _id: 'uB', openid: 'uB', nick: '李四', avatar: 'b.png', gender: 0, bio: '', school: '北京大学', major: '法学',
        studentNo: '2021002', name: '李四', verifyStatus: 'pending', verifyWay: 'chsi', verifyWayText: '学信网截图',
        verifyPhoto: 'p.png', rejectReason: '', submittedAt: 2000, verifiedAt: 0, createdAt: 200, lastLoginAt: 200,
        subMap: { TM1: 2 }, verifications: [Object.assign({}, REC_B)]
      },
      {
        _id: 'uC', openid: 'uC', nick: '王五', avatar: '', gender: 0, bio: '', school: '', major: '',
        studentNo: '', name: '', verifyStatus: 'none', verifiedAt: null, createdAt: 300, lastLoginAt: 300,
        subMap: {}
      },
      {
        _id: 'uD', openid: 'uD', nick: '赵六', avatar: '', gender: 0, bio: '', school: '清华大学', major: '物理',
        studentNo: '2021003', name: '赵六', verifyStatus: 'verified', verifyWay: 'edu', verifyWayText: '邮箱认证',
        verifyPhoto: '', rejectReason: '', submittedAt: 1500, verifiedAt: 1500, createdAt: 150, lastLoginAt: 150,
        eduMail: 'zhao@tsinghua.edu.cn', subMap: { TM1: 1 }, verifications: [Object.assign({}, REC_D)]
      },
      {
        _id: 'uE', openid: 'uE', nick: '钱七', avatar: '', gender: 0, bio: '', school: '复旦大学', major: '历史',
        studentNo: '2021004', name: '钱七', verifyStatus: 'pending', verifyWay: 'campus-card', verifyWayText: '学生卡',
        verifyPhoto: 'q.png', rejectReason: '', submittedAt: 2500, verifiedAt: 0, createdAt: 250, lastLoginAt: 250,
        subMap: {}, verifications: [Object.assign({}, REC_E)]
      }
    ],
    activities: [
      {
        _id: 'a1', _openid: 'uA', type: 'sport', title: '羽毛球局', desc: '来打球', location: '清华大学综合体育馆',
        lng: 116.33, lat: 39.99, geoFrom: 'client', geoAt: 500, startTime: T0 + 2 * 86400000, needNum: 3,
        cost: { mode: 'aa', amount: 0 }, tags: ['运动'], school: '清华大学', visibility: 'public',
        owner: { openid: 'uA', nick: '张三', avatar: 'a.png', school: '清华大学' },
        participants: [
          { openid: 'uB', nick: '李四', avatar: 'b.png', school: '北京大学', joinedAt: 3000 },
          { openid: 'uC', nick: '王五', avatar: '', school: '', joinedAt: 3500 }
        ],
        count: 2, status: 'recruiting', cancelledReason: '', matchedAt: null, createdAt: 500, updatedAt: 600
      },
      {
        _id: 'a2', _openid: 'uB', type: 'study', title: '自习局', desc: '泡图书馆', location: '北京大学图书馆',
        lng: 116.3, lat: 39.98, geoFrom: 'client', geoAt: 700, startTime: T0 + 3 * 86400000, needNum: 2,
        cost: { mode: 'free', amount: 0 }, tags: [], school: '北京大学', visibility: 'public',
        owner: { openid: 'uB', nick: '李四', avatar: 'b.png', school: '北京大学' },
        participants: [{ openid: 'uD', nick: '赵六', avatar: '', school: '清华大学', joinedAt: 4000 }],
        count: 1, status: 'recruiting', cancelledReason: '', matchedAt: null, createdAt: 700, updatedAt: 800
      },
      {
        _id: 'a3', _openid: 'uD', type: 'meal', title: '空局', desc: '', location: '食堂',
        lng: 116.31, lat: 39.99, geoFrom: 'client', geoAt: 900, startTime: T0 + 4 * 86400000, needNum: 2,
        cost: { mode: 'free', amount: 0 }, tags: [], school: '清华大学', visibility: 'public',
        owner: { openid: 'uD', nick: '赵六', avatar: '', school: '清华大学' },
        participants: [], status: 'recruiting', cancelledReason: '', matchedAt: null, createdAt: 900, updatedAt: 900
      },
      {
        _id: 'a4', _openid: 'uE', type: 'study', title: '复旦专属', desc: '仅本校', location: '复旦校园',
        lng: 121.5, lat: 31.2, geoFrom: 'client', geoAt: 1000, startTime: T0 + 86400000, needNum: 2,
        cost: { mode: 'free', amount: 0 }, tags: [], school: '复旦大学', visibility: 'school',
        owner: { openid: 'uE', nick: '钱七', avatar: '', school: '复旦大学' },
        participants: [{ openid: 'uB', nick: '李四', avatar: 'b.png', school: '北京大学', joinedAt: 5000 }],
        count: 1, status: 'recruiting', cancelledReason: '', matchedAt: null, createdAt: 1000, updatedAt: 1000
      }
    ],
    chat: [
      { _id: 'm1', roomId: 'a1', members: ['uA', 'uB', 'uC'], from: 'uA', nick: '张三', avatar: 'a.png', text: '大家好', createdAt: 6000 },
      { _id: 'm2', roomId: 'a1', members: ['uA', 'uB', 'uC'], from: 'uB', nick: '李四', avatar: 'b.png', text: '你好', createdAt: 6500 },
      { _id: 'm3', roomId: 'a2', members: ['uB', 'uD'], from: 'uD', nick: '赵六', avatar: '', text: '自习', createdAt: 6600 }
    ],
    chat_flags: [
      { _id: 'f1', roomId: 'a1', from: 'uB', nick: '李四', text: '违规内容', label: 20001, suggest: 'risky', createdAt: 7000 }
    ],
    verifies: [
      { _id: 'v1', openid: 'uB', name: '李四', school: '北京大学', major: '法学', studentNo: '2021002', code: '', photo: 'p.png', way: 'chsi', status: 'pending', createdAt: 2000 },
      { _id: 'v2', openid: 'uE', name: '钱七', school: '复旦大学', major: '历史', studentNo: '2021004', code: '', photo: 'q.png', way: 'campus-card', status: 'pending', createdAt: 2500 }
    ],
    messages: []
  }
}

function seedLegacy() {
  sdk.__reset({ collections: ['users', 'activities', 'messages', 'schools', 'verifies', 'admins'] })
  control.t = T0
  const d = legacyData()
  Object.keys(d).forEach((coll) => sdk.__seed(coll, d[coll]))
}

// ---------------- 动作序列 ----------------
function buildSteps() {
  return [
    { action: 'login', openid: 'uA' },
    { action: 'getProfile', openid: 'uA' },
    { action: 'getProfile', openid: 'uB' },
    { action: 'getProfile', openid: 'uE' },
    { action: 'login', openid: 'uC' },
    { action: 'list', openid: 'uC', data: {} },
    { action: 'list', openid: 'uA', data: {} },
    { action: 'list', openid: 'uB', data: { sort: 'new' } },
    { action: 'detail', openid: 'uC', data: { id: 'a1' } },
    { action: 'detail', openid: 'uC', data: { id: 'a2' } },
    { action: 'detail', openid: 'uC', data: { id: 'a4' }, note: '仅本校局 → 锁定卡' },
    { action: 'detail', openid: 'uE', data: { id: 'a4' }, note: '同校但未认证 → 锁定卡' },
    { action: 'mine', openid: 'uA', data: {} },
    // 注：mine(kind=join) 不放进逐字节序列 —— 旧实现用 where({'participants.openid': openid})
    // 数组内字段查询，真实云支持但内存桩的 getPath 不穿过数组，旧代码在桩上恒返回空；
    // 新实现走 activity_participants 关联表，两种环境一致。单独在 §2b 断言新实现结果。
    { action: 'chatRoom', openid: 'uA', data: { actId: 'a1' } },
    { action: 'chatPull', openid: 'uA', data: { actId: 'a1', since: 0 } },
    { action: 'chatRoom', openid: 'uC', data: { actId: 'a1' } },
    { action: 'chatRoom', openid: 'uD', data: { actId: 'a1' }, note: '非成员 → NOT_MEMBER' },
    { action: 'adminVerifications', openid: 'oADMIN', data: {} },
    { action: 'adminVerifications', openid: 'oADMIN', data: { status: 'all' } },
    { action: 'adminVerifications', openid: 'oADMIN', data: { status: 'verified' } },
    { action: 'adminVerifications', openid: 'oADMIN', data: { status: 'rejected' } },
    { action: 'adminOverview', openid: 'oADMIN' },
    { action: 'adminActs', openid: 'oADMIN', data: {} },
    { action: 'adminFlags', openid: 'oADMIN', data: {} },
    { action: 'adminBans', openid: 'oADMIN' },
    { action: 'adminReview', openid: 'oADMIN', data: { openid: 'uB', approve: true, school: '北京大学' } },
    { action: 'getProfile', openid: 'uB' },
    { action: 'adminVerifications', openid: 'oADMIN', data: {} },
    { action: 'adminVerifications', openid: 'oADMIN', data: { status: 'verified' } },
    { action: 'adminOverview', openid: 'oADMIN' },
    { action: 'adminReview', openid: 'oADMIN', data: { openid: 'uE', approve: false, reason: '照片不清晰' } },
    { action: 'getProfile', openid: 'uE' },
    { action: 'adminVerifications', openid: 'oADMIN', data: {} },
    { action: 'adminOverview', openid: 'oADMIN' },
    { action: 'chatSend', openid: 'uA', data: { actId: 'a1', text: '大家好呀' } },
    { action: 'chatSend', openid: 'uB', data: { actId: 'a1', text: '违规内容' }, secFail: true },
    { action: 'adminFlags', openid: 'oADMIN', data: {} },
    { action: 'chatRoom', openid: 'uB', data: { actId: 'a1' } },
    { action: 'join', openid: 'uD', data: { id: 'a1' }, note: '满员成团' },
    { action: 'detail', openid: 'uC', data: { id: 'a1' } },
    { action: 'leave', openid: 'uD', data: { id: 'a1' }, note: '成团后退出 → 重新开放' },
    { action: 'detail', openid: 'uA', data: { id: 'a1' } },
    { action: 'myMessages', openid: 'uC', data: {} },
    { action: 'myMessages', openid: 'uA', data: {} },
    { action: 'cancel', openid: 'uA', data: { id: 'a1', reason: '临时有事' } },
    { action: 'myMessages', openid: 'uB', data: {} },
    { action: 'list', openid: 'uC', data: {} },
    { action: 'adminOverview', openid: 'oADMIN' }
  ]
}

async function runSequence(gateway, beforeEachStep) {
  seedLegacy()
  if (beforeEachStep) await beforeEachStep()
  control.t = T0
  const steps = buildSteps()
  const out = []
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i]
    control.t = T0 + (i + 1) * 1000
    control.openid = st.openid
    control.secCheck = st.secFail ? { pass: false, label: 20001 } : { pass: true }
    const subsBefore = control.subSends.length
    const res = await gateway.main(Object.assign({ action: st.action }, st.data || {}))
    out.push({ n: i + 1, action: st.action, note: st.note || '', res, subs: control.subSends.slice(subsBefore) })
  }
  return out
}

async function main() {
  const origLog = console.log
  const origErr = console.error
  console.log = () => {}
  console.error = () => {}
  let ref, next
  try {
    ref = await runSequence(gwref, null)
    next = await runSequence(gwnew, async () => {
      const r = await mig.migrate(sdk.database(), { apply: true })
      if (r.plan.ops.length === 0) throw new Error('迁移计划为空')
    })
  } finally {
    console.log = origLog
    console.error = origErr
  }

  head('1) 旧网关(旧结构) vs 新网关(迁移后新结构) 逐字节比对')
  let bad = 0
  for (let i = 0; i < Math.max(ref.length, next.length); i++) {
    const a = ref[i]
    const b = next[i]
    if (!a || !b) { fail('MISSING #' + (i + 1)); bad++; continue }
    const diffs = []
    if (sdk.__stable(a.res) !== sdk.__stable(b.res)) diffs.push(['结果', a.res, b.res])
    if (sdk.__stable(a.subs) !== sdk.__stable(b.subs)) diffs.push(['订阅外呼', a.subs, b.subs])
    if (diffs.length) {
      bad++
      console.log('  ✗ #' + a.n + ' ' + a.action + (a.note ? ' (' + a.note + ')' : ''))
      diffs.forEach(([label, x, y]) => {
        console.log('    · ' + label + ' 不一致')
        console.log('      旧: ' + sdk.__stable(x).slice(0, 500))
        console.log('      新: ' + sdk.__stable(y).slice(0, 500))
      })
    }
  }
  if (!bad) ok(ref.length + ' 个动作的响应 + 订阅外呼全部一致')
  else fail(bad + ' 处不一致')
  const total = ref.length

  head('2) 迁移结果断言（旧字段清理 / 新集合内容）')
  const snap = sdk.__snapshot()
  const users = snap.users || []
  const acts = snap.activities || []
  const chat = snap.chat || []
  const flags = snap.chat_flags || []
  const parts = snap.activity_participants || []
  const vers = snap.verifications || []

  if (users.some((u) => Object.prototype.hasOwnProperty.call(u, 'verifications'))) fail('users 仍残留 verifications 字段')
  else ok('users.verifications 已删除（' + users.length + ' 个用户）')
  if (acts.some((a) => Object.prototype.hasOwnProperty.call(a, 'owner') || Object.prototype.hasOwnProperty.call(a, 'participants'))) fail('activities 仍残留 owner/participants')
  else ok('activities.owner / participants 已删除（' + acts.length + ' 个组局）')
  if (acts.some((a) => !a.ownerOpenid)) fail('activities 有缺 ownerOpenid 的文档')
  else ok('activities.ownerOpenid 全部回填（= 原 owner.openid）')
  if (chat.some((m) => ['members', 'nick', 'avatar'].some((f) => Object.prototype.hasOwnProperty.call(m, f)))) fail('chat 仍残留 members/nick/avatar')
  else ok('chat.members / nick / avatar 已删除（' + chat.length + ' 条）')
  if (flags.some((f) => Object.prototype.hasOwnProperty.call(f, 'nick'))) fail('chat_flags 仍残留 nick')
  else ok('chat_flags.nick 已删除（' + flags.length + ' 条）')

  // 报名关系：a1 原 [uB, uC] → 迁移时 2 条；加上测试里 uD 加入又退出 → 剩 2 条；a2 的 uD 1 条；a4 的 uB 1 条
  const a1Parts = parts.filter((p) => p.activityId === 'a1').map((p) => p.openid).sort()
  if (a1Parts.join(',') !== 'uB,uC') fail('a1 的 activity_participants 应为 uB,uC，实际 ' + a1Parts.join(','))
  else ok('activity_participants 关系正确（a1 = uB,uC；uD 加入后退出已删除）')
  if (parts.every((p) => p._id === p.activityId + '_' + p.openid)) ok('activity_participants 主键全部 = activityId + "_" + openid')
  else fail('activity_participants 主键形态不对')
  // count 一致性
  const countBad = acts.filter((a) => {
    const n = parts.filter((p) => p.activityId === a._id).length
    return (a.count != null ? a.count : 0) !== n
  })
  if (countBad.length) fail('activities.count 与关联表条数不一致: ' + countBad.map((a) => a._id).join(','))
  else ok('activities.count === activity_participants 条数（缺省视为 0）')
  // 从未有人报名的 a3 旧文档无 count：迁移后仍不写 count（保持旧响应字段集合）
  const a3 = acts.find((a) => a._id === 'a3')
  if (a3 && Object.prototype.hasOwnProperty.call(a3, 'count')) fail('a3 从未有报名者却被写了 count，会改变旧响应字段')
  else ok('从未有报名者的旧局保持不写 count（响应字段集合与旧实现一致）')

  // 认证记录
  const verIds = vers.map((v) => v._id).sort()
  if (verIds.join(',') !== ['uA_清华大学', 'uB_北京大学', 'uD_清华大学', 'uE_复旦大学'].sort().join(',')) {
    fail('verifications 文档集合不对: ' + verIds.join(','))
  } else ok('verifications 4 条记录，主键 = openid + "_" + school')
  const vB = vers.find((v) => v._id === 'uB_北京大学')
  if (vB && vB.status !== 'verified') fail('adminReview 后 uB_北京大学 应为 verified，实际 ' + (vB && vB.status))
  else ok('adminReview 已更新 verifications 文档（uB_北京大学 → verified）')
  const vE = vers.find((v) => v._id === 'uE_复旦大学')
  if (vE && (vE.status !== 'rejected' || vE.rejectReason !== '照片不清晰' || !vE.reviewedBy)) fail('adminReview 驳回未写回 verifications 文档')
  else ok('adminReview 驳回写回 status/rejectReason/reviewedBy')
  if (vers.every((v) => v.createdAt != null)) ok('verifications.createdAt 全部写入（还原旧数组顺序）')
  else fail('verifications 缺 createdAt')

  head('2b) mine(kind=join) 走 activity_participants（旧桩上 dot-array 查询失效，单独断言新实现）')
  control.openid = 'uB'
  control.t = T0 + 100000
  const mineB = await gwnew.main({ action: 'mine', kind: 'join' })
  const idsB = ((mineB && mineB.data && mineB.data.list) || []).map((a) => a._id)
  if (idsB.join(',') === 'a4,a1') ok('uB 参与过的组局 = a4,a1（按 createdAt 倒序），participants/owner 已组装')
  else fail('uB mine(join) 结果不对: ' + idsB.join(','))
  const a4View = ((mineB && mineB.data && mineB.data.list) || [])[0]
  if (a4View && a4View.owner && a4View.owner.nick === '钱七' && a4View.participants && a4View.participants.length === 1 && a4View.participants[0].nick === '李四') {
    ok('mine(join) 返回的组局仍包含组装后的 owner / participants')
  } else fail('mine(join) 返回的组局缺 owner/participants 视图')
  control.openid = 'uC'
  const mineC = await gwnew.main({ action: 'mine', kind: 'join' })
  const idsC = ((mineC && mineC.data && mineC.data.list) || []).map((a) => a._id)
  if (idsC.join(',') === 'a1') ok('uC 参与过的组局 = a1')
  else fail('uC mine(join) 结果不对: ' + idsC.join(','))

  head('3) 迁移计划 / 幂等 / 扁平-only / orphan 旧队列')
  // 3.1 幂等：在已迁移的库上再跑一次迁移计划应为 0
  const again = await mig.migrate(sdk.database(), { apply: false, dryRun: true })
  if (again.plan.ops.length === 0) ok('幂等：已迁移库上复跑计划为 0 条')
  else fail('复跑仍产生 ' + again.plan.ops.length + ' 条写操作')

  // 3.2 独立小夹具：扁平-only 用户 + 无主 verifies 孤儿 + 缺 joinedAt 的旧参与者
  sdk.__reset({ collections: ['users', 'activities', 'messages', 'schools', 'verifies'] })
  sdk.__seed('users', [
    { _id: 'oldFlat', openid: 'oldFlat', nick: '老用户', school: '浙江大学', major: '数学', studentNo: '2019001', name: '老用户', verifyStatus: 'verified', verifyWay: 'chsi', verifyWayText: '学信网截图', verifyPhoto: 'old.png', submittedAt: 111, verifiedAt: 222, createdAt: 1 },
    { _id: 'noneUser', openid: 'noneUser', nick: '路人', verifyStatus: 'none', createdAt: 2 }
  ])
  sdk.__seed('verifies', [
    { _id: 'orphan1', openid: 'ghost', name: '幽灵', school: '南京大学', major: '化学', studentNo: '2018001', code: 'x', photo: 'g.png', way: 'student-card', status: 'pending', createdAt: 333 }
  ])
  sdk.__seed('activities', [
    { _id: 'legacyA', _openid: 'oldFlat', type: 'sport', title: '旧局', startTime: T0 + 86400000, needNum: 2, owner: { openid: 'oldFlat', nick: '老用户', avatar: '', school: '浙江大学' }, participants: [{ openid: 'noneUser', nick: '路人', avatar: '', school: '' }], createdAt: 444 }
  ])
  const plan2 = mig.planMigration(await mig.readSnapshot(sdk.database()))
  const flatRec = plan2.ops.find((o) => o.op === 'create' && o.id === 'oldFlat_浙江大学')
  if (flatRec && flatRec.data.status === 'verified' && flatRec.data.at === 111 && flatRec.data.verifiedAt === 222) ok('扁平-only 老用户按扁平字段补出认证记录')
  else fail('扁平-only 老用户未正确补记录')
  const orphanRec = plan2.ops.find((o) => o.op === 'create' && o.id === 'ghost_南京大学')
  if (orphanRec && orphanRec.data.status === 'pending' && orphanRec.data.wayText === '学生证' && orphanRec.data.at === 333) ok('旧 verifies 队列孤儿申请按 pending 补录（wayText 已映射）')
  else fail('旧 verifies 孤儿申请未补录')
  const partPlan = plan2.ops.find((o) => o.op === 'create' && o.collection === 'activity_participants')
  if (partPlan && partPlan.id === 'legacyA_noneUser' && partPlan.data.joinedAt === 444) ok('旧 participants 缺 joinedAt 时用组局 createdAt 回填')
  else fail('旧 participants 缺 joinedAt 回填不对')
  const actPlan = plan2.ops.find((o) => o.op === 'update' && o.collection === 'activities')
  if (actPlan && actPlan.set.ownerOpenid === 'oldFlat' && actPlan.set.count === 1 && actPlan.unset.indexOf('participants') >= 0) ok('旧局补 ownerOpenid/count 并标记删除 owner/participants')
  else fail('旧局迁移 update 计划不对: ' + JSON.stringify(actPlan))
  // 幂等复跑：同一夹具先 apply 再 plan
  await mig.applyPlan(sdk.database(), plan2, {})
  const again2 = mig.planMigration(await mig.readSnapshot(sdk.database()))
  if (again2.ops.length === 0) ok('小夹具 apply 后复跑计划为 0 条（幂等）')
  else fail('小夹具复跑仍剩 ' + again2.ops.length + ' 条: ' + JSON.stringify(again2.ops).slice(0, 300))
  // 旧用户扁平字段仍保留（verifyStatus 等页面/接口依赖的摘要字段不被迁移删掉）
  const uFlat = (await mig.readAll(sdk.database(), 'users')).find((u) => u._id === 'oldFlat')
  if (uFlat && uFlat.verifyStatus === 'verified' && uFlat.school === '浙江大学' && !Object.prototype.hasOwnProperty.call(uFlat, 'verifications')) ok('users 扁平派生摘要保留、旧 verifications 字段删除')
  else fail('users 扁平摘要被破坏或旧字段仍在')

  head('结果')
  console.log('  动作数：' + total + '；不一致：' + bad)
  if (failed || bad) { console.log('  ✗ 未通过（失败断言 ' + failed + ' 项，不一致 ' + bad + ' 处）'); process.exitCode = 1 }
  else console.log('  ✓ 迁移前后等价 + 迁移断言全部通过')
}

main().catch((e) => { console.error('[db-migrate-test] 崩了:', e); process.exitCode = 2 })
