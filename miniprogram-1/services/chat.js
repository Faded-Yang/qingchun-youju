// =============================================================
// 领域服务：组局群聊
//
// 消息里的 from / mine 是**相对当前用户**算出来的（服务端 shape() 做的），
// 不是绝对字段 —— 这层不做任何加工，避免以后有人在这里再算一次导致双重反转。
// =============================================================
const invoke = require('./_invoke').invoke

// 进房间：一次性拿活动信息 + 最近消息 + 我的禁言状态
// banned 不为 null 表示禁言中，页面要禁掉输入框而不是等发送时报错
function openRoom(actId) {
  return invoke('chatRoom', { actId: actId })
}

// 增量拉取：since = 上一批最后一条的 createdAt（页面用 _last 自己记住）
function pullMessages(p) {
  const d = p || {}
  return invoke('chatPull', { actId: d.actId, since: d.since || 0 })
}

// 发消息。内容安全不通过时服务端抛 RISKY_CONTENT，本条消息不落库
function sendMessage(p) {
  const d = p || {}
  return invoke('chatSend', { actId: d.actId, text: d.text })
}

module.exports = {
  openRoom: openRoom,
  pullMessages: pullMessages,
  sendMessage: sendMessage
}
