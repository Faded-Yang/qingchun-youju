// =============================================================
// 频控中间件单元测试
//
// 为什么不并进差分测试：差分测试证明的是「业务逻辑与重构前一致」，
// 而限流是这一轮**有意新增**的行为。混在一起会让「同一 action 被调用多次」
// 撞上限额，把真实差异埋在假差异里。所以限流单独测。
//
// 时间用 ctx.now 注入（中间件优先读 ctx.now），所以不需要真等窗口过期。
//
//   node _tools/gwtest/ratelimit.js
// =============================================================
'use strict'
const ratelimit = require('../../miniprogram-1/cloudfunctions/gateway/middleware/ratelimit.js')

let failed = 0
function fail(m) { failed++; console.log('  ✗ ' + m) }
function ok(m) { console.log('  ✓ ' + m) }
function head(t) { console.log('\n=== ' + t + ' ===') }

const T0 = 1700000000000

function mkctx(action, openid, now) {
  return { action: action, openid: openid, now: now }
}

// 跑一次中间件，返回 { passed, code, hint }
async function hit(mw, ctx) {
  let passed = false
  try {
    await mw(ctx, async () => { passed = true })
  } catch (e) {
    return { passed: false, code: e && e.code, hint: e && e.hint, msg: e && e.message }
  }
  return { passed: passed, code: null, hint: null, msg: null }
}

async function main() {
  // ---------------------------------------------------------------
  head('1) 没声明 rate → 完全不拦（无论调多少次）')
  ratelimit.__reset()
  const off = ratelimit(false)
  let allPass = true
  for (let i = 0; i < 100; i++) {
    const r = await hit(off, mkctx('list', 'oA', T0 + i))
    if (!r.passed) { allPass = false; break }
  }
  if (allPass) ok('100 次全部通过（读接口不该被限）')
  else fail('未声明 rate 却被拦了')

  // 省略 rate 也应当是关的
  ratelimit.__reset()
  const undef = ratelimit(undefined)
  allPass = true
  for (let i = 0; i < 50; i++) {
    const r = await hit(undef, mkctx('list', 'oA', T0 + i))
    if (!r.passed) { allPass = false; break }
  }
  if (allPass) ok('rate 省略 === 关闭')
  else fail('rate 省略时不该拦')

  // ---------------------------------------------------------------
  head('2) 滑动窗口边界：max=3 / 60s')
  ratelimit.__reset()
  const mw = ratelimit({ max: 3, windowMs: 60000 })
  const r1 = await hit(mw, mkctx('publish', 'oA', T0))
  const r2 = await hit(mw, mkctx('publish', 'oA', T0 + 1000))
  const r3 = await hit(mw, mkctx('publish', 'oA', T0 + 2000))
  const r4 = await hit(mw, mkctx('publish', 'oA', T0 + 3000))
  if (r1.passed && r2.passed && r3.passed) ok('第 1~3 次通过（= max）')
  else fail('前 3 次应当通过')
  if (!r4.passed && r4.code === 'TOO_FAST') ok('第 4 次被拒，code=TOO_FAST')
  else fail('第 4 次应当被拒，实际 ' + JSON.stringify(r4))
  if (r4.hint && /等 \d+ 秒再试/.test(r4.hint)) ok('带可操作的 hint：' + r4.hint)
  else fail('被拒时应当带「等 N 秒再试」的 hint，实际 ' + r4.hint)

  // ---------------------------------------------------------------
  head('3) 窗口过期后恢复（滑动，不是永久封禁）')
  const r5 = await hit(mw, mkctx('publish', 'oA', T0 + 30000))
  if (!r5.passed) ok('窗口内（+30s）仍然拒绝')
  else fail('+30s 时不该放行')
  // 最老那次在 T0，窗口 60s → T0+60001 起应当放行
  const r6 = await hit(mw, mkctx('publish', 'oA', T0 + 60001))
  if (r6.passed) ok('+60s 后放行（最老那次已滑出窗口）')
  else fail('+60s 后应当放行，实际 ' + JSON.stringify(r6))

  // ---------------------------------------------------------------
  head('4) 按 openid 分桶：别人的额度不影响我')
  ratelimit.__reset()
  const mw2 = ratelimit({ max: 2, windowMs: 60000 })
  await hit(mw2, mkctx('publish', 'oA', T0))
  await hit(mw2, mkctx('publish', 'oA', T0))
  const aBlocked = await hit(mw2, mkctx('publish', 'oA', T0))
  const bFirst = await hit(mw2, mkctx('publish', 'oB', T0))
  if (!aBlocked.passed) ok('oA 打满后被拒')
  else fail('oA 应当被拒')
  if (bFirst.passed) ok('oB 不受 oA 影响（各算各的）')
  else fail('oB 不该被 oA 拖累')

  // ---------------------------------------------------------------
  head('5) 不同 action 分桶：刷 A 不影响调 B')
  const other = await hit(mw2, mkctx('join', 'oA', T0))
  if (other.passed) ok('同一 openid 的另一 action 不受影响')
  else fail('action 之间应当独立')

  // ---------------------------------------------------------------
  head('6) global：按 action 聚合（挡「换号刷」）')
  ratelimit.__reset()
  const g = ratelimit({ max: 2, windowMs: 300000, global: true })
  const g1 = await hit(g, mkctx('adminActivate', 'oA', T0))
  const g2 = await hit(g, mkctx('adminActivate', 'oB', T0))
  const g3 = await hit(g, mkctx('adminActivate', 'oC', T0))
  if (g1.passed && g2.passed) ok('前两次（不同 openid）通过')
  else fail('前两次应当通过')
  if (!g3.passed && g3.code === 'TOO_FAST') ok('换第三个号也被拦 —— 口令爆破被挡住')
  else fail('global 模式下换号应当同样被拦，实际 ' + JSON.stringify(g3))

  // ---------------------------------------------------------------
  head('7) shadow：只记日志、不拦截')
  ratelimit.__reset()
  const sh = ratelimit({ max: 1, windowMs: 60000, shadow: true })
  const s1 = await hit(sh, mkctx('list', 'oA', T0))
  const c2 = mkctx('list', 'oA', T0 + 1)
  const s2 = await hit(sh, c2)
  if (s1.passed && s2.passed) ok('shadow 模式下超限也放行')
  else fail('shadow 不该拦，实际 ' + JSON.stringify(s2))
  if (c2.rateLimited === true && c2.rateWaitSec > 0) ok('但会在 ctx 上标记 rateLimited（日志可用）')
  else fail('shadow 应当标记 ctx.rateLimited')

  // ---------------------------------------------------------------
  head('8) 配置归一化')
  const n1 = ratelimit.__normalize(true)
  if (n1 && n1.max === 30 && n1.code === 'TOO_FAST' && n1.global === false) ok('rate:true → 30/分钟，默认码 TOO_FAST')
  else fail('rate:true 归一化不对: ' + JSON.stringify(n1))
  const n2 = ratelimit.__normalize(5)
  if (n2 && n2.max === 5 && n2.windowMs === 60000) ok('rate:5 → 5 次/分钟')
  else fail('数字写法归一化不对: ' + JSON.stringify(n2))
  if (ratelimit.__normalize({ max: 0 }) === null) ok('max:0 → 视为关闭')
  else fail('max:0 应当关闭')

  console.log('\n=== 结果 ===')
  if (failed) { console.log('  ✗ ' + failed + ' 项未通过'); process.exitCode = 1 }
  else console.log('  ✓ 全部通过')
}

main().catch((e) => { console.error(e); process.exitCode = 2 })
