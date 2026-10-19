// 真实链路回归用例表 —— 顺序刻意把「关键回归用例」排在前面，
// 这样分批跑时第一批就是最重要的那几条（automation_evaluate 只等十几秒）。
// 只读接口 + 错误分支；写接口（publish/join/cancel）的真实写入
// 已由 _tools/gwtest 的差分测试在内存库上覆盖，不往线上真库塞测试数据。
'use strict'

module.exports = [
  // ---- 关键回归用例（任务点名的 9 条）----
  ['login', {}],
  ['list', {}],
  ['detail', {}],
  ['publish', {}],
  ['join', {}],
  ['schoolCircles', {}],
  ['verifyOptions', { school: '清华大学' }],
  ['unreadCount', {}],
  ['adminSubCheck', { which: 'join' }],

  // ---- 其余只读接口 ----
  ['getProfile', {}],
  ['verifyOptions', {}],
  ['schoolCircles', { limit: 3 }],
  ['myMessages', {}],
  ['readMessages', {}],
  ['schoolStats', { school: '清华大学' }],
  ['list', { pageSize: 2, sort: 'new' }],
  ['list', { keyword: 'a', type: 'script' }],
  ['mine', {}],
  ['mine', { kind: 'join' }],
  ['reportSubs', { tmpls: [] }],
  ['updateProfile', {}],

  // ---- 位置 ----
  ['geoCode', {}],
  ['geoCode', { address: '清华大学' }],
  ['regeo', {}],
  ['poiAround', {}],
  ['nearbyActs', {}],
  ['nearbyActs', { lng: 116.3, lat: 39.9, radius: 5000 }],

  // ---- 错误分支 / 报错优先级 ----
  ['detail', { id: '__no_such_id__' }],
  ['publish', { type: 'script', title: 'ok', location: 'L', startTime: 1, needNum: 1 }],
  ['leave', {}],
  ['cancel', {}],
  ['chatRoom', {}],
  ['chatPull', {}],
  ['chatSend', {}],
  ['sendEduCode', { email: 'x', school: '清华大学' }],
  ['verify', {}],

  // ---- 管理端（当前账号多半不是管理员，验证 admin 中间件拒绝路径）----
  ['adminMe', {}],
  ['adminOverview', {}],
  ['adminVerifications', {}],
  ['adminActs', {}],
  ['adminFlags', {}],
  ['adminBans', {}],
  ['adminBan', {}],
  ['adminUnban', {}],
  ['adminReview', {}],
  ['adminCancelAct', {}],
  ['adminActivate', { passcode: 'definitely-wrong' }],

  // ---- 网关兜底 ----
  ['noSuchAction', {}],
  ['', {}]
]
