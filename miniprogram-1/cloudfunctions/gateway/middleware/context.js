// =============================================================
// 上下文：一次请求的全部「环境事实」在这里收口
//
// 中间件和 action 都只从 ctx 取东西（ctx.openid / ctx.user / ctx.payload /
// ctx.db / ctx.now），不再自己去调 cloud.getWXContext() 或 Date.now()。
// 好处：action 变成纯函数式的 (ctx, payload) => data，可直接被测试；
// 时间、身份这些「不确定的东西」全部可在测试里注入。
// =============================================================
const { db, _, cfg } = require('../lib/db')
const { cloud } = require('../lib/db')

let traceSeq = 0

// 短、可读、够区分一次调用就行；不需要全局唯一（云函数日志本来就带 requestId）
function newTraceId(now) {
  traceSeq = (traceSeq + 1) % 100000
  return now.toString(36) + '-' + traceSeq.toString(36)
}

// payload = 请求体去掉 action 字段（action 已经提升成 ctx.action）
function payloadOf(event) {
  const p = {}
  const src = event || {}
  const keys = Object.keys(src)
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] === 'action') continue
    p[keys[i]] = src[keys[i]]
  }
  return p
}

function createContext(event, action, route) {
  const now = Date.now()
  let openid = ''
  try {
    const wx = cloud.getWXContext()
    openid = (wx && wx.OPENID) || ''
  } catch (e) {
    // 取不到身份不算致命：需要身份的 action 会由 auth 中间件抛 NO_AUTH，
    // 而 geo 这类完全不需要身份的 action 不应该被这里拦掉。
    openid = ''
  }
  return {
    action: action,
    route: route || null,
    event: event || {},
    payload: payloadOf(event),
    openid: openid,
    user: null,
    db: db,
    _: _,
    cfg: cfg,
    now: now,
    startedAt: now,
    traceId: newTraceId(now),
    cost: 0,
    data: undefined
  }
}

module.exports = { createContext, payloadOf, newTraceId }
