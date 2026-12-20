// =============================================================
// 路由表冒烟测试（不碰数据库，纯读 router.js 的声明）
//
// 差分测试证明的是「行为没变」，但证明不了「声明是对的」——
// 比如有人把 publish 的 auth 从 verified 改成 user，行为在差分测试里
// 只在「未认证用户发布」那一个用例上才会暴露（而那个用例恰好覆盖了）。
// 这个测试把「路由表本身」当成断言对象，把这类错误钉死在原地：
//   · 39 个 action 一个不多一个不少
//   · 每个高风险 action 的 auth 档位是预期的那一档
//   · 每个 action 的 handler 都是函数、module 字段指向真实模块
//   · 该有 schema 的 action 确实有，且规则顺序符合预期
//
//   node _tools/gwtest/routes.js
'use strict'
require('./node_modules/wx-server-sdk/index.js')

const router = require('../../miniprogram-1/cloudfunctions/gateway/router.js')
const cfg = require('../../miniprogram-1/cloudfunctions/gateway/config.js')

let failed = 0
function fail(m) { failed++; console.log('  ✗ ' + m) }
function ok(m) { console.log('  ✓ ' + m) }
function head(t) { console.log('\n=== ' + t + ' ===') }

// 期望的 auth 档位（key = action）
const EXPECT_AUTH = {
  login: 'user', getProfile: 'user', updateProfile: 'openid', reportSubs: 'openid',
  verifyOptions: 'user', sendEduCode: 'user', schoolCircles: 'user', verify: 'user',
  publish: 'verified', list: 'user', detail: 'user', join: 'verified',
  leave: 'openid', cancel: 'openid', mine: 'user',
  myMessages: 'user', unreadCount: 'user', readMessages: 'user', schoolStats: 'user',
  geoCode: 'none', regeo: 'none', poiAround: 'none', nearbyActs: 'user',
  chatRoom: 'user', chatPull: 'openid', chatSend: 'user',
  adminMe: 'user', adminActivate: 'user',
  adminOverview: 'admin', adminVerifications: 'admin', adminFileUrl: 'admin', adminSubCheck: 'admin',
  adminReview: 'admin', adminActs: 'admin', adminCancelAct: 'admin',
  adminFlags: 'admin', adminBans: 'admin', adminBan: 'admin', adminUnban: 'admin'
}

// 期望声明了 schema 的 action
const EXPECT_SCHEMA = [
  'publish', 'detail', 'join', 'leave', 'cancel',
  'geoCode', 'regeo', 'poiAround', 'nearbyActs',
  'chatRoom', 'chatPull', 'chatSend',
  'adminReview', 'adminCancelAct', 'adminBan', 'adminUnban'
]

const names = router.actionNames().sort()
const expected = Object.keys(EXPECT_AUTH).sort()

head('1) action 清单')
console.log('  路由表 ' + names.length + ' 个，期望 ' + expected.length + ' 个')
if (names.length !== expected.length) fail('数量不一致')
names.filter((n) => expected.indexOf(n) < 0).forEach((n) => fail('多出来的 action: ' + n))
expected.filter((n) => names.indexOf(n) < 0).forEach((n) => fail('缺失的 action: ' + n))
if (names.length === expected.length) ok('39 个 action 完全对齐')

head('2) auth 档位')
let authBad = 0
expected.forEach((n) => {
  const r = router.routes[n]
  if (!r) return
  if (r.auth !== EXPECT_AUTH[n]) { fail(n + ' 的 auth 是 ' + r.auth + '，期望 ' + EXPECT_AUTH[n]); authBad++ }
})
if (!authBad) ok('39 个 action 的 auth 档位全部符合预期')

head('3) handler / module / legacy')
let hBad = 0
expected.forEach((n) => {
  const r = router.routes[n]
  if (!r) return
  if (typeof r.handler !== 'function') { fail(n + ' 的 handler 不是函数'); hBad++ }
  if (!r.module) { fail(n + ' 缺 module 字段'); hBad++ }
  if (r.legacy) { fail(n + ' 还在走 legacy 老路径（说明没迁移到 ctx/payload）'); hBad++ }
})
if (!hBad) ok('全部 handler 都是函数，且没有残留的 legacy 老路径')

head('4) schema 声明')
EXPECT_SCHEMA.forEach((n) => {
  const r = router.routes[n]
  if (!r || !r.schema) fail(n + ' 应当声明 schema 但没有')
  else if (!Array.isArray(r.schema)) fail(n + ' 的 schema 不是数组（顺序即优先级，必须是数组）')
})
if (failed === 0) ok(EXPECT_SCHEMA.length + ' 个 action 的 schema 声明正常')

head('5) publish 的规则顺序（顺序即报错优先级）')
const ps = router.routes.publish.schema.map((x) => x.name).join(',')
console.log('  实际顺序: ' + ps)
if (ps !== 'type,title,location,startTime,needNum') {
  fail('publish 规则顺序变了，会改变「多参数同时错」时报哪个错')
} else ok('顺序与重构前的 if 串一致')

head('6) 组局类型白名单只有一个来源')
if (router.routes.publish.schema[0].enum !== cfg.ACT_TYPES) fail('schema 用的 enum 不是 cfg.ACT_TYPES')
else ok('schema.enum === cfg.ACT_TYPES（' + cfg.ACT_TYPES.length + ' 类）')

head('7) 频控：开了哪些、没开哪些')
// 期望**开启**频控的 action（15 个）：写接口 + 「猜中就有收益」的接口
const EXPECT_RATE = [
  'updateProfile', 'reportSubs', 'sendEduCode', 'verify',
  'publish', 'join', 'leave', 'cancel',
  'chatSend',
  'adminActivate', 'adminSubCheck', 'adminReview', 'adminCancelAct', 'adminBan', 'adminUnban'
]
// 期望**不限流**的（读接口）：校园晚高峰刷列表是正常流量，限了只会误伤
const EXPECT_NO_RATE = [
  'login', 'getProfile', 'verifyOptions', 'schoolCircles',
  'list', 'detail', 'mine',
  'myMessages', 'unreadCount', 'readMessages', 'schoolStats',
  'geoCode', 'regeo', 'poiAround', 'nearbyActs',
  'chatRoom', 'chatPull',
  'adminMe', 'adminOverview', 'adminVerifications', 'adminFileUrl', 'adminActs', 'adminFlags', 'adminBans'
]
const armed = names.filter((n) => router.routes[n].rate).sort()
console.log('  开启频控 ' + armed.length + ' 个: ' + armed.join(' '))
EXPECT_RATE.slice().sort().forEach((n) => {
  if (armed.indexOf(n) < 0) fail(n + ' 应当开启频控但没有')
})
armed.forEach((n) => {
  if (EXPECT_RATE.indexOf(n) < 0) fail(n + ' 不该开启频控（写接口/敏感接口才限）')
})
EXPECT_NO_RATE.forEach((n) => {
  if (armed.indexOf(n) >= 0) fail(n + ' 是读接口，不该限流（晚高峰会误伤）')
})
if (armed.length === EXPECT_RATE.length) ok('开启频控的 action 集合与预期完全一致')

// 口令是全局的、不绑 openid，必须用 global 模式，否则「换个号接着猜」就绕过去了
const pa = router.routes.adminActivate && router.routes.adminActivate.rate
if (!pa || !pa.global) fail('adminActivate 的频控必须是 global（按 action 聚合），否则换号即可绕过口令爆破')
else ok('adminActivate 用 global 频控（5 次 / 5 分钟）挡住换号刷口令')

// 每个开了频控的都要能拿到阈值，且 max 是正数
armed.forEach((n) => {
  const r = router.routes[n].rate
  if (!r || typeof r !== 'object' || !(Number(r.max) > 0)) fail(n + ' 的 rate 声明不合法: ' + JSON.stringify(r))
})

console.log('\n=== 结果 ===')
if (failed) { console.log('  ✗ ' + failed + ' 项未通过'); process.exitCode = 1 }
else console.log('  ✓ 全部通过')
