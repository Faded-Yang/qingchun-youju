// =============================================================
// 领域服务：组局（发布 / 列表 / 详情 / 报名 / 退出 / 取消 / 我的）
//
// 报名、退出、成团这些写操作在服务端是事务，客户端唯一的责任是**别重复提交**
// —— 所以这里的函数都是幂等语义的薄封装，不加本地状态（本地状态一旦和
// 服务端的 participants 不一致，就会出现「我明明报名了」的幽灵报名）。
// =============================================================
const invoke = require('./_invoke').invoke

// 组局广场 / 圈子列表。scope='school' 时必须带 school，否则服务端会当公开列表返回
function listActivities(p) {
  const d = p || {}
  return invoke('list', {
    type: d.type || '',
    keyword: d.keyword || '',
    scope: d.scope || '',
    school: d.school || '',
    sort: d.sort || 'soon',
    page: d.page || 0,
    pageSize: d.pageSize || 0 // 0 = 用服务端默认页大小
  })
}

// 详情。仅本校可见的局会返回 locked: true 的遮罩卡（不是报错），
// 所以页面要判 r.activity.locked，而不是 catch
function getActivityDetail(id) {
  return invoke('detail', { id: id })
}

// 发布。subs 是 requestSubs() 拿到的 accept 模板 ID 数组，服务端用它记授权次数
function publishActivity(p) {
  const d = p || {}
  return invoke('publish', {
    type: d.type,
    title: d.title,
    desc: d.desc,
    location: d.location,
    startTime: d.startTime,
    needNum: d.needNum,
    costMode: d.costMode,
    costAmount: d.costAmount,
    visibility: d.visibility,
    tags: d.tags,
    lng: d.lng,
    lat: d.lat,
    subs: d.subs
  })
}

// 报名。满员时服务端自动成团并给所有人发订阅消息
function joinActivity(p) {
  const d = p || {}
  return invoke('join', { id: d.id, subs: d.subs })
}

// 退出报名。已成团后再退出会把状态打回 recruiting，服务端自己处理，页面别猜
function leaveActivity(id) {
  return invoke('leave', { id: id })
}

// 发布者取消自己的局（管理员下架走 services/admin 的 adminCancelAct）
function cancelActivity(p) {
  const d = p || {}
  return invoke('cancel', { id: d.id, reason: d.reason || '' })
}

// kind: 'publish' = 我发布的，'join' = 我参与的
function myActivities(p) {
  const d = p || {}
  return invoke('mine', {
    kind: d.kind === 'join' ? 'join' : 'publish',
    page: d.page || 0,
    pageSize: d.pageSize || 0
  })
}

module.exports = {
  listActivities: listActivities,
  getActivityDetail: getActivityDetail,
  publishActivity: publishActivity,
  joinActivity: joinActivity,
  leaveActivity: leaveActivity,
  cancelActivity: cancelActivity,
  myActivities: myActivities
}
