// =============================================================
// 中间件组合器
//
// compose() 改编自 koa-compose (MIT) —— https://github.com/koajs/compose
// 只保留我们需要的语义：顺序进入、await next() 穿透、返回时逆序收尾，
// 并防止同一个 next() 被调用两次（那会让中间件链的执行顺序变得不可预测）。
// =============================================================

const context = require('./context')
const logger = require('./logger')
const auth = require('./auth')
const validate = require('./validate')
const ratelimit = require('./ratelimit')

function compose(middlewares) {
  return function run(ctx) {
    let index = -1
    function dispatch(i) {
      if (i <= index) return Promise.reject(new Error('next() called multiple times'))
      index = i
      const fn = middlewares[i]
      if (!fn) return Promise.resolve()
      try {
        return Promise.resolve(fn(ctx, () => dispatch(i + 1)))
      } catch (e) {
        return Promise.reject(e)
      }
    }
    return dispatch(0)
  }
}

// 把 handler 包成链尾中间件：把返回值放进 ctx.data，
// 这样中间件无论怎么包装都不需要关心 handler 的返回方式。
function terminal(route) {
  return async function terminalMiddleware(ctx) {
    if (route.legacy) {
      // 还没迁移的 action：签名仍是老的 (event) => data，
      // 所以把**完整 event**（含 action 字段）原样递进去，行为与重构前一致。
      ctx.data = await route.handler(ctx.event)
    } else {
      ctx.data = await route.handler(ctx, ctx.payload)
    }
  }
}

// 按路由声明装出中间件链，并缓存到路由对象上（每个 action 只装一次）
function pipelineFor(route) {
  if (route.__pipeline) return route.__pipeline
  const chain = [logger]
  if (route.rate) chain.push(ratelimit(route.rate))
  if (route.auth && route.auth !== 'none') chain.push(auth(route.auth, route.authMsg))
  if (route.schema) chain.push(validate(route.schema))
  chain.push(terminal(route))
  route.__pipeline = compose(chain)
  return route.__pipeline
}

module.exports = { compose, pipelineFor, context, logger, auth, validate, ratelimit }
