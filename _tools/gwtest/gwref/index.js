// 统一网关：所有前端请求经此云函数分发
const actions = Object.assign(
  {},
  require('./actions/user'),
  require('./actions/activity'),
  require('./actions/msg'),
  require('./actions/geo'),
  require('./actions/admin'),
  require('./actions/chat')
)

exports.main = async (event) => {
  const { action } = event || {}
  const handler = actions[action]
  if (!handler) return { ok: false, code: 'NO_ACTION', msg: '未知操作：' + action }

  try {
    const data = await handler(event)
    return { ok: true, data: data || {} }
  } catch (e) {
    console.error('[gateway]', action, 'error:', e && e.message)
    return { ok: false, code: e.code || 'SERVER_ERROR', msg: e.message || '服务器开小差了，请稍后再试' }
  }
}
