// =============================================================
// 领域服务：用户 / 个人档案 / 校园认证
//
// 页面只认这里的函数名，不认云函数的 action 名 —— action 是服务端实现细节，
// 拆分、改名、合并时只动这一层，14 个页面不用跟着改。
// 参数一律是业务语义对象，不接收裸 event（页面把 UI state 直接塞给云函数的写法
// 会把服务端字段名泄漏到 wxml 层）。
// =============================================================
const invoke = require('./_invoke').invoke

// 首次登录：云端没有档案会自动建档，所以它同时也是「取我的档案」
function login() {
  return invoke('login')
}

// 只读档案，不更新 lastLoginAt（轮询/回前台刷新时用这个，少一次写库）
function getProfile() {
  return invoke('getProfile')
}

// 只提交页面真正改过的字段：服务端是「有就覆盖」，传 undefined 不会被写
function updateProfile(p) {
  const d = p || {}
  return invoke('updateProfile', {
    nick: d.nick,
    avatar: d.avatar,
    gender: d.gender,
    bio: d.bio
  })
}

// 提交认证。way = 'edu' 走邮箱验证码，其余（chsi/student-card/...）走证件人工审核
function verify(p) {
  const d = p || {}
  return invoke('verify', {
    name: d.name,
    school: d.school,
    studentNo: d.studentNo,
    major: d.major,
    way: d.way,
    code: d.code,
    verifyPhoto: d.verifyPhoto,
    eduMail: d.eduMail,
    eduCode: d.eduCode
  })
}

// 认证入口开关（能不能用邮箱认证、是不是提交即通过）完全由服务端配置驱动，
// 页面不要自己判断 —— 改配置不该需要发版
function verifyOptions(school) {
  return invoke('verifyOptions', { school: school || '' })
}

// 给教育邮箱发验证码；countdown 由页面自己跑，服务端只保证 60s 内不重发
function sendEduCode(p) {
  const d = p || {}
  return invoke('sendEduCode', { email: d.email, school: d.school })
}

// 已认证学校（按人数排序），学校选择页用
function schoolCircles(limit) {
  return invoke('schoolCircles', { limit: limit || 8 })
}

// 某校的人数/局数统计 + 我的认证状态，圈子页头部用
function schoolStats(school) {
  return invoke('schoolStats', { school: school || '' })
}

// 上报一次性订阅授权结果（客户端 requestSubscribeMessage 里 accept 的模板）
function reportSubs(tmpls) {
  return invoke('reportSubs', { tmpls: tmpls || [] })
}

module.exports = {
  login: login,
  getProfile: getProfile,
  updateProfile: updateProfile,
  verify: verify,
  verifyOptions: verifyOptions,
  sendEduCode: sendEduCode,
  schoolCircles: schoolCircles,
  schoolStats: schoolStats,
  reportSubs: reportSubs
}
