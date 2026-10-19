// =============================================================
// 频控中间件：按 openid + action 的滑动窗口
//
// 为什么按 openid+action 而不是全局限流：本项目是校园场景，晚高峰
// 所有人同时刷列表是**正常**流量，按 IP/全局限流会误伤；真正要防的是
// 单个账号狂点某个写接口（报名、发消息、发验证码）。
//
// 为什么是「滑动」不是「固定窗口」：固定窗口在边界处允许 2×max 的突发
// （59s 打满 + 61s 再打满），而边界突发恰好是刷接口的常见手法。
//
// ⚠ 已知局限（够用就别改）：桶在**进程内存**里，云函数多实例部署时每个
// 实例各算一份，实际阈值 ≈ max × 实例数。挡脚本狂点足够；要精确计费就得
// 落库或上 Redis，代价是每次请求多一次写，不划算。
//
// rate 声明（写在 router.js）：
//   rate: false / 省略  关闭
//   rate: 30            30 次/分钟
//   rate: { max, windowMs, shadow, msg, code, global }
//   shadow: true        只记日志不拦截，用来「先观察再开」
//   global: true        按 **action** 聚合，不按 openid —— 用来挡「换号刷」：
//                       口令 / 验证码这类只要猜中就有收益的接口，攻击者手里的号是无限的，
//                       按 openid 分桶等于没限。代价是同 action 所有用户共享一个桶，
//                       所以只该用在低频接口上（adminActivate / verify / sendEduCode）。
//
// 错误码默认用规范码 TOO_FAST（已在 utils/error.js 码表登记）。
// ⚠ 加新码记得同步登记码表，否则 node _tools/check-services.js 会报「码表缺 XXX」。
// =============================================================
const { bad } = require('../errors')

const DEFAULT_WINDOW = 60000
const DEFAULT_CODE = 'TOO_FAST'
const DEFAULT_MSG = '操作太频繁，请稍后再试'
const SWEEP_AT = 5000 // 桶数超过这个值时顺手清一次，防止内存无限涨

const buckets = new Map()
let lastSweep = 0

function normalize(opt) {
  if (!opt) return null
  if (opt === true) return { max: 30, windowMs: DEFAULT_WINDOW, code: DEFAULT_CODE, msg: DEFAULT_MSG, global: false }
  if (typeof opt === 'number') {
    return { max: opt, windowMs: DEFAULT_WINDOW, code: DEFAULT_CODE, msg: DEFAULT_MSG, global: false }
  }
  const max = Number(opt.max) || 0
  if (!max) return null
  return {
    max: max,
    windowMs: Number(opt.windowMs) || DEFAULT_WINDOW,
    shadow: !!opt.shadow,
    global: !!opt.global,
    code: opt.code || DEFAULT_CODE,
    msg: opt.msg || DEFAULT_MSG
  }
}

function sweep(now) {
  if (buckets.size < SWEEP_AT) return
  if (now - lastSweep < DEFAULT_WINDOW) return
  lastSweep = now
  for (const [key, b] of buckets) {
    if (!b.hits.length || b.hits[b.hits.length - 1] < now - DEFAULT_WINDOW) buckets.delete(key)
  }
}

module.exports = function ratelimit(opt) {
  const conf = normalize(opt)
  return async function ratelimitMiddleware(ctx, next) {
    if (!conf) return next()

    const now = ctx.now || Date.now()
    // global 模式只按 action 聚合（见文件头：挡「换号刷」用）
    const key = conf.global ? 'G|' + ctx.action : (ctx.openid || 'anon') + '|' + ctx.action
    let b = buckets.get(key)
    if (!b) { b = { hits: [] }; buckets.set(key, b) }

    const from = now - conf.windowMs
    while (b.hits.length && b.hits[0] <= from) b.hits.shift()
    sweep(now)

    if (b.hits.length >= conf.max) {
      // 桶里最老的那次 + 窗口 = 最早能再来的时刻
      const waitMs = b.hits[0] + conf.windowMs - now
      const waitSec = Math.max(1, Math.ceil(waitMs / 1000))
      ctx.rateLimited = true
      ctx.rateWaitSec = waitSec
      if (conf.shadow) {
        console.warn('[gateway] ratelimit(shadow) ' + key + ' 超限 ' + b.hits.length + '/' + conf.max)
        return next()
      }
      throw Object.assign(bad(conf.msg, conf.code), { hint: '等 ' + waitSec + ' 秒再试' })
    }

    b.hits.push(now)
    await next()
  }
}

module.exports.__buckets = buckets
module.exports.__reset = function () { buckets.clear(); lastSweep = 0 }
// 给测试用：不传 opt 也能拿到 normalize 后的配置，避免测试里重复实现一份阈值
module.exports.__normalize = normalize
