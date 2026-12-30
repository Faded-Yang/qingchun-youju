// =============================================================
// _tools/db-redesign-test.js —— 新 schema 真实落库自测（纯新代码路径）
//
// 目的：差分测试不比对落库，这里直接在内存桩上从空库跑一遍新代码，
// 逐项断言「写的是新结构、读得回旧响应」：
//   · 只出现 11 集合清单内的集合；不再创建/访问旧 verifies
//   · activities: ownerOpenid + count，无 owner / participants 内嵌
//   · activity_participants: _id = activityId + '_' + openid，join/leave 增删
//   · verifications: _id = openid + '_' + school，users 无 verifications 数组
//   · chat 只存 roomId/from/text/createdAt；chat_flags 无 nick；读取时从 users 组装
//   · 响应仍带 owner / participants / members / nick 等旧形状
//   · join/leave 事务后 count/status/matchedAt 与关联表一致；DUP_JOIN/NOT_JOINED
// 运行：node _tools\db-redesign-test.js（脚本自己设置 NODE_PATH）
// =============================================================
'use strict'

const path = require('path')
const assert = require('assert')
const sdkPath = path.join(__dirname, 'gwtest', 'node_modules')
process.env.NODE_PATH = sdkPath
require('module').Module._initPaths()

const sdk = require(path.join(sdkPath, 'wx-server-sdk', 'index.js'))
const control = sdk.__control

const RealDate = Date
const T0 = 1700000000000
class FakeDate extends RealDate {
  constructor(...args) { if (args.length === 0) super(control.t); else super(...args) }
  static now() { return control.t }
}
global.Date = FakeDate

const gateway = require('../miniprogram-1/cloudfunctions/gateway/index.js')
const cfg = require('../miniprogram-1/cloudfunctions/gateway/config.js')
const schema = require('./db-schema.js')

const A = 'oAAAAAAA'
const B = 'oBBBBBBB'
const C = 'oCCCCCCC'

let passed = 0
let failed = 0
function ok(m) { passed++; console.log('  ✓ ' + m) }
function fail(m) { failed++; console.log('  ✗ ' + m) }
function check(cond, label) { if (cond) ok(label); else fail(label) }
function keysOf(doc) { return Object.keys(doc).filter((k) => k !== '_id').sort() }

let t = T0
async function act(openid, action, data, secCheck) {
  t += 1000
  control.t = t
  control.openid = openid
  control.secCheck = secCheck || { pass: true }
  return gateway.main(Object.assign({ action }, data || {}))
}
function seedAdmin(openid) {
  sdk.__seed('admins', [{ _id: openid, openid, nick: '管理员', activatedAt: 1 }])
}
async function verifyViaReview(openid, name, sn, school) {
  const r1 = await act(openid, 'verify', { name, school, studentNo: sn, way: 'chsi', verifyPhoto: 'http://p.png' })
  assert.strictEqual(r1.data.verifyStatus, 'pending')
  const r2 = await act(A, 'adminReview', { openid, approve: true, school })
  assert.strictEqual(r2.data.done, true)
}

async function main() {
  const origLog = console.log
  const origErr = console.error
  console.log = () => {}
  console.error = () => {}
  let results = {}
  try {
    // 只预建旧核心 4 个集合；新集合全靠代码懒建
    sdk.__reset({ collections: ['users', 'activities', 'messages', 'schools'] })
    control.t = T0
    seedAdmin(A)

    await act(A, 'login')
    await act(A, 'updateProfile', { nick: '张三', avatar: 'http://a.png' })
    await act(B, 'login')
    await act(B, 'updateProfile', { nick: '王五' })
    await act(C, 'login')
    await act(C, 'updateProfile', { nick: '赵六' })

    // ---- 认证：users 扁平摘要 + verifications 集合 ----
    await verifyViaReview(A, '张三', '2021001', '清华大学')

    // ---- 发布：activities 去 owner/participants ----
    const pub = await act(A, 'publish', {
      type: 'sport', title: '新结构测试局', desc: 'd', location: '清华大学综合体育馆',
      startTime: t + 86400000, needNum: 2, costMode: 'aa', lng: 116.33, lat: 39.99, visibility: 'public'
    })
    if (!pub || !pub.ok || !pub.data || !pub.data.id) throw new Error('publish failed: ' + JSON.stringify(pub))
    const actId = pub.data.id
    results.publish = pub.data
    let snap = sdk.__snapshot()
    let aDoc = (snap.activities || []).find((x) => x._id === actId)
    check(!!aDoc, 'activities 文档已创建')
    check(aDoc.ownerOpenid === A && aDoc._openid === A, 'activities 存 ownerOpenid 且保留 _openid')
    check(!Object.prototype.hasOwnProperty.call(aDoc, 'owner') && !Object.prototype.hasOwnProperty.call(aDoc, 'participants'), 'activities 不再内嵌 owner / participants')
    check(!Object.prototype.hasOwnProperty.call(aDoc, 'count'), 'publish 不写 count（与旧响应字段集合一致）')
    check(pub.data.activity.owner && pub.data.activity.owner.openid === A && pub.data.activity.owner.nick === '张三', 'publish 响应组装 owner')
    check(Array.isArray(pub.data.activity.participants) && pub.data.activity.participants.length === 0, 'publish 响应 participants=[]')
    check(!Object.prototype.hasOwnProperty.call(pub.data.activity, 'ownerOpenid'), '响应不暴露 ownerOpenid 内部字段')

    // ---- B 报名（事务写 activity_participants + count）----
    await verifyViaReview(B, '王五', '2021002', '清华大学')
    const join1 = await act(B, 'join', { id: actId })
    results.join1 = join1.data
    check(join1.ok && join1.data.activity.count === 1 && join1.data.matched === false, 'B 报名成功：count=1，未成团')
    check(join1.data.activity.participants.length === 1 && join1.data.activity.participants[0].openid === B, '报名响应 participants 含 B')
    check(join1.data.activity.participants[0].nick === '王五' && join1.data.activity.participants[0].school === '清华大学', 'participants 的 nick/school 从 users 组装')
    snap = sdk.__snapshot()
    aDoc = (snap.activities || []).find((x) => x._id === actId)
    const partDocs = (snap.activity_participants || []).filter((p) => p.activityId === actId)
    check(partDocs.length === 1 && partDocs[0]._id === actId + '_' + B, 'activity_participants 主键 = activityId + "_" + openid')
    check(keysOf(partDocs[0]).join(',') === 'activityId,joinedAt,openid', 'activity_participants 字段 = activityId/openid/joinedAt')
    check(aDoc.count === 1 && aDoc.status === 'recruiting', 'activities.count 与关联表一致（事务内维护）')
    check(!Object.prototype.hasOwnProperty.call(aDoc, 'participants'), '报名后 activities 仍无 participants 数组')

    // 判重 / 权限 / 未认证
    const dup = await act(B, 'join', { id: actId })
    check(dup.code === 'DUP_JOIN', '重复报名 → DUP_JOIN')
    const cJoin = await act(C, 'join', { id: actId })
    check(cJoin.code === 'NOT_VERIFIED', '未认证用户报名 → NOT_VERIFIED')

    // ---- 读回：detail/list/mine 组装 owner + participants ----
    const det = await act(C, 'detail', { id: actId })
    check(det.data.activity.owner.nick === '张三' && det.data.activity.participants.length === 1, 'detail 读回组装 owner/participants')
    check(det.data.activity.owner.openid === A && det.data.activity.owner.avatar === 'http://a.png', 'detail owner 字段来自 users')
    const mineA = await act(A, 'mine', {})
    check(mineA.data.list.length === 1 && mineA.data.list[0]._id === actId && mineA.data.list[0].participants.length === 1, 'mine(publish) 读回组装 participants')
    const listC = await act(C, 'list', {})
    check(listC.data.list.length === 1 && listC.data.list[0]._id === actId, 'list 读回新结构组局')
    const myJoinB = await act(B, 'mine', { kind: 'join' })
    check(myJoinB.data.list.length === 1 && myJoinB.data.list[0]._id === actId, 'mine(join) 走 activity_participants 关联表')

    // ---- 群聊：chat 只存 roomId/from/text/createdAt，nick 读 users ----
    const chat1 = await act(A, 'chatSend', { actId, text: '大家好' })
    results.chat1 = chat1.data
    check(chat1.data.msg.nick === '张三' && chat1.data.msg.mine === true, 'chatSend 响应 msg 形状不变（nick 来自 users）')
    const room = await act(B, 'chatRoom', { actId })
    results.room = room.data
    check(room.data.memberCount === 2 && room.data.act.count === 1, 'chatRoom 成员/人数来自 ownerOpenid + activity_participants')
    check(room.data.act.ownerOpenid === A && room.data.act.ownerNick === '张三', 'chatRoom.act 从 users 组装 ownerNick')
    check(room.data.list.length === 1 && room.data.list[0].nick === '张三', 'chatRoom 列表昵称来自 users')
    const chat2 = await act(B, 'chatSend', { actId, text: '你好' })
    check(chat2.data.msg.nick === '王五', 'B 发言 msg.nick = 王五')
    // 改名后历史消息显示新昵称（快照已删除的预期行为）
    await act(B, 'updateProfile', { nick: '王五改' })
    const room2 = await act(A, 'chatRoom', { actId })
    check(room2.data.list[1].nick === '王五改', '改名后历史消息昵称随 users 更新（无 nick 快照）')
    await act(B, 'updateProfile', { nick: '王五' })
    snap = sdk.__snapshot()
    const chatDocs = snap.chat || []
    check(chatDocs.length === 2 && chatDocs.every((m) => keysOf(m).join(',') === 'createdAt,from,roomId,text'), 'chat 文档字段仅 roomId/from/text/createdAt（无 members/nick/avatar）')

    // ---- chat_flags 去 nick；adminFlags 从 users 组装 ----
    const risky = await act(A, 'chatSend', { actId, text: '违规内容' }, { pass: false, label: 20001 })
    check(risky.code === 'RISKY_CONTENT', '内容安全拦截仍返回 RISKY_CONTENT')
    snap = sdk.__snapshot()
    const flagDocs = snap.chat_flags || []
    check(flagDocs.length === 1 && keysOf(flagDocs[0]).join(',') === 'createdAt,from,label,roomId,suggest,text', 'chat_flags 文档无 nick 快照')
    const adminFlags = await act(A, 'adminFlags', {})
    results.adminFlags = adminFlags.data
    check(adminFlags.data.list.length === 1 && adminFlags.data.list[0].nick === '张三', 'adminFlags 展示时从 users 组装 nick')

    // ---- 成团：C 认证后报名 → matched；退出 → recruiting ----
    await verifyViaReview(C, '赵六', '2021003', '清华大学')
    const joinC = await act(C, 'join', { id: actId })
    results.joinC = joinC.data
    check(joinC.data.matched === true && joinC.data.activity.status === 'matched' && joinC.data.activity.count === 2, 'C 报名后满员：matched / count=2')
    check(joinC.data.activity.participants.map((p) => p.openid).join(',') === B + ',' + C, 'participants 按 joinedAt 升序（B, C）')
    snap = sdk.__snapshot()
    aDoc = (snap.activities || []).find((x) => x._id === actId)
    check(aDoc.status === 'matched' && aDoc.count === 2 && aDoc.matchedAt != null, '成团后 activities.status/count/matchedAt 落库一致')
    const leaveC = await act(C, 'leave', { id: actId })
    results.leaveC = leaveC.data
    check(leaveC.data.activity.count === 1 && leaveC.data.activity.status === 'recruiting', 'C 退出后重新开放招募（count=1, recruiting）')
    snap = sdk.__snapshot()
    aDoc = (snap.activities || []).find((x) => x._id === actId)
    const partsAfter = (snap.activity_participants || []).filter((p) => p.activityId === actId)
    check(aDoc.count === 1 && aDoc.status === 'recruiting' && aDoc.matchedAt === null, '退出后 count/status/matchedAt 落库一致')
    check(partsAfter.length === 1 && partsAfter[0].openid === B, '退出后 activity_participants 只剩 B')
    const leaveC2 = await act(C, 'leave', { id: actId })
    check(leaveC2.code === 'NOT_JOINED', '重复退出 → NOT_JOINED')

    // ---- 多校认证：同一用户再认证另一所学校（A 已认证清华，再认证北大并通过）----
    const rmulti = await act(A, 'verify', { name: '张三', school: '北京大学', studentNo: '2021001', way: 'diploma', verifyPhoto: 'http://p2.png' })
    results.multiVerify = rmulti.data
    check(rmulti.ok && rmulti.data.verifyStatus === 'pending', '多校认证提交 → pending（最新记录为待审）')
    const rrev = await act(A, 'adminReview', { openid: A, approve: true, school: '北京大学' })
    check(rrev.ok && rrev.data.done === true, '多校认证按 school 精确通过北大那条记录')
    results.profileA = (await act(A, 'getProfile')).data.profile

    // ---- users / verifications ----
    snap = sdk.__snapshot()
    const userA = (snap.users || []).find((u) => u._id === A)
    results.userA = userA
    check(!Object.prototype.hasOwnProperty.call(userA, 'verifications'), 'users 文档不再内嵌 verifications 数组')
    check(userA.verifyStatus === 'verified' && userA.school === '北京大学', 'users 扁平派生摘要由 verifications 维护（主认证 = 最近提交的北大）')
    check(results.profileA.verifications && results.profileA.verifications.length === 2, 'getProfile 从 verifications 集合组装回 2 条多校记录（原形状）')
    check(results.profileA.verifications[0].school === '清华大学' && results.profileA.verifications[1].school === '北京大学', '多校记录顺序与旧数组插入顺序一致')
    check(results.profileA.verifications[1].status === 'verified' && results.profileA.verifications[1].verifiedAt > 0, '审核结果写回 verifications 记录并反映在 profile')
    const verDocs = snap.verifications || []
    check(verDocs.length === 4, 'verifications 共 4 条（A 清华/A 北大/B 清华/C 清华）')
    check(verDocs.every((v) => v._id === v.openid + '_' + v.school), 'verifications 主键 = openid + "_" + school')
    const vA1 = verDocs.find((v) => v._id === A + '_清华大学')
    check(vA1 && vA1.status === 'verified' && vA1.reviewedBy === A, '认证记录含 reviewedAt/reviewedBy 审核信息')
    check(!Object.prototype.hasOwnProperty.call(snap, 'verifies'), '未创建旧 verifies 集合（新代码不再访问它）')

    // ---- 集合清单：所有落库集合 ⊆ 11 集合 ----
    const names = Object.keys(snap).sort()
    results.collections = names
    const extra = names.filter((n) => schema.COLLECTION_LIST.indexOf(n) < 0)
    check(extra.length === 0, '落库集合全部在 11 集合清单内（实际 ' + names.length + ' 个：' + names.join(',') + '）')
    check(names.indexOf('activity_participants') >= 0 && names.indexOf('verifications') >= 0, '新集合 activity_participants / verifications 已真实落库')
  } finally {
    console.log = origLog
    console.error = origErr
  }

  console.log('\n=== 结果 ===')
  console.log('  断言通过 ' + passed + ' / ' + (passed + failed) + '，失败 ' + failed)
  console.log('  落库集合：' + (results.collections || []).join(', '))
  if (failed) { console.log('  ✗ 未通过'); process.exitCode = 1 } else console.log('  ✓ 新 schema 真实落库 + 读回全部通过')
}

main().catch((e) => { console.error('[db-redesign-test] 崩了:', e); process.exitCode = 2 })
