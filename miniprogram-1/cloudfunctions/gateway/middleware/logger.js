// =============================================================
// 日志中间件：结构化日志 + 耗时
//
// 重构前只有出错时才有一行 `console.error('[gateway]', action, 'error:', msg)`，
// 成功请求是完全静默的 —— 于是「这个接口慢不慢」「谁在刷」都看不到，
// 出问题只能靠复现。这里补上每次请求一行结构化日志。
//
// 两点刻意为之：
//   1. 出错时**额外**打一行与重构前**逐字节相同**的 console.error，
//      免得既有的日志检索/告警规则因为换格式而失效；
//   2. openid 只打后 6 位。云函数日志是长期留存且多人可见的，
//      完整 openid 属于不必要的个人信息暴露，定位问题用后缀足够。
// =============================================================

function who(openid) {
  if (!openid) return ''
  return openid.length > 6 ? openid.slice(-6) : openid
}

function emit(ctx, err) {
  const rec = {
    trace: ctx.traceId,
    action: ctx.action,
    who: who(ctx.openid),
    cost: ctx.cost,
    ok: !err
  }
  if (err) {
    rec.code = err.code || 'SERVER_ERROR'
    rec.msg = String((err && err.message) || err)
    // 非预期错误（bug / 上游炸）才值得看堆栈；业务错误带堆栈只是噪音
    if (!err.expected) rec.stack = String(err.stack || '').split('\n').slice(0, 3).join(' | ')
  }
  if (ctx.rateLimited) rec.rateLimited = true
  if (err) console.error('[gateway]', ctx.action, 'error:', err && err.message)
  console.log('[gateway]', JSON.stringify(rec))
}

module.exports = async function logger(ctx, next) {
  const t0 = Date.now()
  try {
    await next()
    ctx.cost = Date.now() - t0
    emit(ctx, null)
  } catch (e) {
    ctx.cost = Date.now() - t0
    ctx.err = e
    emit(ctx, e)
    throw e
  }
}
