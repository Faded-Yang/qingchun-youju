// =============================================================
// 领域服务：管理端
//
// 管理端的 12 个 action 全部要求管理员身份，服务端已经逐个校过权限；
// 客户端这一层唯一多做的事是**让页面少写一次 adminMe 探测**：
// 页面只要 catch 到 NOT_ADMIN 就知道该显示激活口令的入口。
// =============================================================
const invoke = require('./_invoke').invoke

// 我是不是管理员（页面进入管理页第一件事）
function adminMe() {
  return invoke('adminMe')
}

// 用口令激活管理员身份（服务端配了 ADMIN_PASSCODE 才有用）
function adminActivate(passcode) {
  return invoke('adminActivate', { passcode: passcode })
}

function adminOverview() {
  return invoke('adminOverview')
}

// status: pending | verified | rejected | all
function adminVerifications(p) {
  const d = p || {}
  return invoke('adminVerifications', { status: d.status || 'pending', page: d.page || 0 })
}

// 把云存储 fileID 换成可直接预览的临时链接。
// 必须走云函数：云存储权限收紧后，客户端（非创建者）取不到别人上传的证件照，
// 直接 previewImage(fileID) 会一直转圈。
function fileUrl(fileID) {
  return invoke('adminFileUrl', { fileID: fileID })
}

// 审核认证。school 只在多校认证时需要传，不传则用用户当前的学校
function adminReview(p) {
  const d = p || {}
  return invoke('adminReview', {
    openid: d.openid,
    approve: !!d.approve,
    reason: d.reason || '',
    school: d.school || ''
  })
}

// 组局列表，status: all | recruiting | matched | cancelled | done
function adminActs(p) {
  const d = p || {}
  return invoke('adminActs', { status: d.status || 'all', page: d.page || 0 })
}

// 管理员下架组局（会通知发布者和所有参与者）
function adminCancelAct(p) {
  const d = p || {}
  return invoke('adminCancelAct', { id: d.id, reason: d.reason || '' })
}

// 内容安全拦下来的消息留痕
function adminFlags(page) {
  return invoke('adminFlags', { page: page || 0 })
}

function adminBans() {
  return invoke('adminBans')
}

// 禁言：days 必须 >= 1，服务端会折算到期时间
function adminBan(p) {
  const d = p || {}
  return invoke('adminBan', { openid: d.openid, days: d.days, reason: d.reason || '' })
}

function adminUnban(openid) {
  return invoke('adminUnban', { openid: openid })
}

// 订阅消息配置自检：会真的尝试发一条给管理员自己，只在排查时用
function adminSubCheck(which) {
  return invoke('adminSubCheck', { which: which === 'group' ? 'group' : 'join' })
}

module.exports = {
  adminMe: adminMe,
  adminActivate: adminActivate,
  adminOverview: adminOverview,
  adminVerifications: adminVerifications,
  fileUrl: fileUrl,
  adminReview: adminReview,
  adminActs: adminActs,
  adminCancelAct: adminCancelAct,
  adminFlags: adminFlags,
  adminBans: adminBans,
  adminBan: adminBan,
  adminUnban: adminUnban,
  adminSubCheck: adminSubCheck
}
