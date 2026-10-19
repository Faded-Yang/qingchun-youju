// =============================================================
// 领域服务：站内消息（通知中心）
//
// 未读数是 tabBar 角标的输入，读它非常频繁（每次回前台、每次切 tab），
// 所以它在这里是**只读不缓存**的薄封装：缓存策略放在 store 里，
// 服务层做缓存会导致「服务端明明已读、界面还是旧数字」这类难查的 bug。
// =============================================================
const invoke = require('./_invoke').invoke

// 消息列表（同时带回未读数，省一次请求）
function myMessages(page) {
  return invoke('myMessages', { page: page || 0 })
}

function unreadCount() {
  return invoke('unreadCount')
}

// 全部标记已读
function readMessages() {
  return invoke('readMessages')
}

module.exports = {
  myMessages: myMessages,
  unreadCount: unreadCount,
  readMessages: readMessages
}
