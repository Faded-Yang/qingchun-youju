// =============================================================
// gateway/middleware/validate.js 单元测试
//   - isEmpty / applyRule（同步规则引擎）
//   - validate(spec) 返回的 async 中间件（按数组顺序，顺序即报错优先级）
//
// 被测的是真实生产模块；测试里的「publish 规则链」是按 router.js
// PUBLISH_SCHEMA 的字段与顺序搭的驱动数据（router 逐字段校验另有 routes.js）。
// =============================================================
'use strict'

const path = require('path')
const h = require('./harness')
const suite = h.suite, test = h.test, eq = h.eq, ok = h.ok, throws = h.throws, rejects = h.rejects

const ROOT = path.join(__dirname, '..', '..')
const validate = require(path.join(ROOT, 'miniprogram-1', 'cloudfunctions', 'gateway', 'middleware', 'validate.js'))
const { AppError } = require(path.join(ROOT, 'miniprogram-1', 'cloudfunctions', 'gateway', 'errors.js'))
const applyRule = validate.applyRule
const isEmpty = validate.isEmpty

// ─────────────────────────────────────────────────────────────
suite('validate.js · isEmpty / 基础归一化', () => {
  test('isEmpty：undefined/null/空串/空数组算空，0/false/非空串不算', () => {
    eq([isEmpty(undefined), isEmpty(null), isEmpty(''), isEmpty([]), isEmpty(0), isEmpty(false), isEmpty('x')],
      [true, true, true, true, false, false, false])
  })

  test('string + trim：去掉首尾空白并写回 payload', () => {
    const p = { title: '  周末羽毛球  ' }
    const v = applyRule({ name: 'title', string: true, trim: true }, p, {})
    eq(v, '周末羽毛球')
    eq(p.title, '周末羽毛球')
  })

  test('string 强转：数字 2026 → "2026"，undefined → 空串', () => {
    eq(applyRule({ name: 'title', string: true }, { title: 2026 }, {}), '2026')
    eq(applyRule({ name: 'title', string: true }, {}, {}), '')
  })

  test('required：trim 后为空 → AppError / BAD_PARAM / 规则 msg', () => {
    const rule = { name: 'title', string: true, trim: true, required: true, msg: '请填写组局标题' }
    const err = throws(() => applyRule(rule, { title: '   ' }, {}), {
      name: 'AppError', code: 'BAD_PARAM', message: '请填写组局标题'
    })
    ok(err instanceof AppError, '应是 AppError 实例')
    eq(err.expected, true)
  })

  test('out：归一化结果写到另一个键（raw → title）', () => {
    const p = { raw: '  羽毛球  ' }
    applyRule({ name: 'raw', out: 'title', string: true, trim: true }, p, {})
    eq(p.title, '羽毛球')
  })

  test('default：int 字段传 0 视为「没给」，回落到 default（对齐老代码 || 语义）', () => {
    const p = { page: 0 }
    eq(applyRule({ name: 'page', int: true, default: 1 }, p, {}), 1)
    eq(p.page, 1)
    eq(applyRule({ name: 'page', int: true, default: 1 }, {}, {}), 1)
  })

  test('int / number 强转："4.8" → 4；"12.5" → 12.5；缺省 int → 0', () => {
    eq(applyRule({ name: 'x', int: true }, { x: '4.8' }, {}), 4)
    eq(applyRule({ name: 'y', number: true }, { y: '12.5' }, {}), 12.5)
    eq(applyRule({ name: 'z', int: true }, {}, {}), 0)
  })

  test('array：非数组 → []；数组是拷贝；slice 截断', () => {
    eq(applyRule({ name: 'tags', array: true }, { tags: '不是数组' }, {}), [])
    const src = ['a', 'b', 'c']
    const p = { tags: src }
    const out = applyRule({ name: 'tags', array: true, slice: 2 }, p, {})
    eq(out, ['a', 'b'])
    ok(out !== src, '输出应是拷贝，不共享原数组引用')
  })

  test('string slice：只保留前 5 个字符', () => {
    eq(applyRule({ name: 'text', string: true, slice: 5 }, { text: 'abcdefg' }, {}), 'abcde')
  })
})

// ─────────────────────────────────────────────────────────────
suite('validate.js · enum / min / max / clamp', () => {
  test('enum 非法 → BAD_PARAM + 规则 msg', () => {
    const rule = { name: 'type', string: true, enum: ['运动', '学习'], msg: '请选择组局类型' }
    throws(() => applyRule(rule, { type: '吃饭' }, {}), {
      name: 'AppError', code: 'BAD_PARAM', message: '请选择组局类型'
    })
  })

  test('enum 合法 → 值保留', () => {
    const rule = { name: 'type', string: true, enum: ['运动', '学习'], msg: '请选择组局类型' }
    eq(applyRule(rule, { type: '学习' }, {}), '学习')
  })

  test('enumCode 可覆盖错误码（BAD_WAY）', () => {
    const rule = { name: 'way', string: true, enum: ['edu', 'id'], enumCode: 'BAD_WAY', msg: '请选择认证方式' }
    throws(() => applyRule(rule, { way: '其它' }, {}), { code: 'BAD_WAY', message: '请选择认证方式' })
  })

  test('enum + soft + default：不报错，回落到 default', () => {
    const p = { type: '乱填' }
    eq(applyRule({ name: 'type', string: true, enum: ['a', 'b'], soft: true, default: 'a' }, p, {}), 'a')
    eq(p.type, 'a')
  })

  test('needNum < 2 → 拒绝', () => {
    const rule = { name: 'needNum', int: true, min: 2, max: 50, msg: '人数需在 2~50 之间' }
    throws(() => applyRule(rule, { needNum: 1 }, {}), { code: 'BAD_PARAM', message: '人数需在 2~50 之间' })
  })

  test('needNum > 50 → 拒绝', () => {
    const rule = { name: 'needNum', int: true, min: 2, max: 50, msg: '人数需在 2~50 之间' }
    throws(() => applyRule(rule, { needNum: 51 }, {}), { code: 'BAD_PARAM', message: '人数需在 2~50 之间' })
  })

  test('needNum 边界 2 与 50 都能通过', () => {
    const rule = { name: 'needNum', int: true, min: 2, max: 50, msg: '人数需在 2~50 之间' }
    eq(applyRule(rule, { needNum: 2 }, {}), 2)
    eq(applyRule(rule, { needNum: 50 }, {}), 50)
    eq(applyRule(rule, { needNum: '4' }, {}), 4)
  })

  test('字符串 max：超过上限报 maxMsg；刚好等于上限通过', () => {
    const rule = { name: 'title', string: true, max: 4, maxMsg: '标题最多 4 个字' }
    throws(() => applyRule(rule, { title: '一二三四五' }, {}), { code: 'BAD_PARAM', message: '标题最多 4 个字' })
    eq(applyRule(rule, { title: '一二三四' }, {}), '一二三四')
  })

  test('数组 max：按长度比较，超限报 maxMsg', () => {
    const rule = { name: 'tags', array: true, max: 2, maxMsg: '最多选 2 个标签' }
    throws(() => applyRule(rule, { tags: ['a', 'b', 'c'] }, {}), { code: 'BAD_PARAM', message: '最多选 2 个标签' })
    eq(applyRule(rule, { tags: ['a', 'b'] }, {}), ['a', 'b'])
  })

  test('clampMin / clampMax：越界悄悄拉回，不报错', () => {
    const rule = { name: 'x', int: true, clampMin: 1, clampMax: 10 }
    eq(applyRule(rule, { x: 0 }, {}), 1)
    eq(applyRule(rule, { x: 99 }, {}), 10)
    eq(applyRule(rule, { x: 5 }, {}), 5)
  })
})

// ─────────────────────────────────────────────────────────────
suite('validate.js · check 自定义规则 / 错误码', () => {
  test('check 返回字符串 → 用这条文案抛 BAD_PARAM', () => {
    const rule = { name: 'startTime', number: true, check: (v, ctx) => (v > 0 && v > ctx.now) || '开始时间需晚于当前时间' }
    throws(() => applyRule(rule, { startTime: 100 }, { now: 200 }), {
      code: 'BAD_PARAM', message: '开始时间需晚于当前时间'
    })
  })

  test('check 返回 true → 放行并返回原值', () => {
    const rule = { name: 'startTime', number: true, check: (v, ctx) => (v > 0 && v > ctx.now) || '开始时间需晚于当前时间' }
    eq(applyRule(rule, { startTime: 300 }, { now: 200 }), 300)
  })

  test('rule.code 覆盖：缺坐标报 BAD_LOCATION 而不是 BAD_PARAM', () => {
    const rule = { name: 'lng', number: true, code: 'BAD_LOCATION', check: (v) => !!v || '缺少定位坐标' }
    throws(() => applyRule(rule, { lng: 0 }, {}), { code: 'BAD_LOCATION', message: '缺少定位坐标' })
  })

  test('check 返回 {code,msg} → 用返回的码与文案', () => {
    const rule = { name: 'eduCode', string: true, check: () => ({ code: 'CODE_EXPIRED', msg: '验证码已过期' }) }
    throws(() => applyRule(rule, { eduCode: '123456' }, {}), { code: 'CODE_EXPIRED', message: '验证码已过期' })
  })

  test('check 能拿到 (value, ctx, payload) 三个实参', () => {
    let seen = null
    const ctx = { now: 5 }
    const p = { v: 'ok' }
    applyRule({ name: 'v', string: true, check: (value, c, payload) => { seen = { value, c, payload }; return true } }, p, ctx)
    ok(seen !== null, 'check 应被调用')
    eq(seen.value, 'ok')
    ok(seen.c === ctx, '第二个参数应是 ctx 本身')
    ok(seen.payload === p, '第三个参数应是 payload 本身')
  })
})

// ─────────────────────────────────────────────────────────────
suite('validate.js · validate() 中间件（publish 有序规则链）', () => {
  // 与 router.js 的 PUBLISH_SCHEMA 同序（省略 location 字段）：type → title → startTime → needNum
  function publishMw() {
    return validate([
      { name: 'type', string: true, enum: ['运动', '学习'], msg: '请选择组局类型' },
      { name: 'title', string: true, trim: true, required: true, msg: '请填写组局标题', max: 24, maxMsg: '标题最多 24 个字' },
      { name: 'startTime', number: true, check: (v, ctx) => (v > 0 && v > ctx.now) || '开始时间需晚于当前时间' },
      { name: 'needNum', int: true, min: 2, max: 50, msg: '人数需在 2~50 之间' }
    ])
  }

  test('合法请求：各字段归一化写回 payload，next 恰好调用 1 次', async () => {
    const mw = publishMw()
    const ctx = { payload: { type: '运动', title: '  周末羽毛球  ', startTime: 200, needNum: 4 }, now: 100 }
    let calls = 0
    await mw(ctx, async () => { calls++ })
    eq(calls, 1)
    eq(ctx.payload.title, '周末羽毛球')
    eq(ctx.payload.needNum, 4)
  })

  test('type 非法（且 title 也缺）→ 先报 type 的错', async () => {
    const mw = publishMw()
    const ctx = { payload: { type: '吃饭' }, now: 100 }
    let calls = 0
    await rejects(() => mw(ctx, async () => { calls++ }), { code: 'BAD_PARAM', message: '请选择组局类型' })
    eq(calls, 0, '校验失败时不应调用 next')
  })

  test('规则顺序即优先级：type 合法后，才轮到 title 缺失报错', async () => {
    const mw = publishMw()
    const ctx = { payload: { type: '运动' }, now: 100 }
    await rejects(() => mw(ctx, async () => {}), { code: 'BAD_PARAM', message: '请填写组局标题' })
  })

  test('title 超过 24 字 → 标题最多 24 个字', async () => {
    const mw = publishMw()
    const ctx = { payload: { type: '运动', title: '局'.repeat(25), startTime: 200, needNum: 4 }, now: 100 }
    await rejects(() => mw(ctx, async () => {}), { code: 'BAD_PARAM', message: '标题最多 24 个字' })
  })

  test('startTime 不晚于 ctx.now → 开始时间需晚于当前时间', async () => {
    const mw = publishMw()
    const ctx = { payload: { type: '运动', title: '羽毛球', startTime: 100, needNum: 4 }, now: 100 }
    await rejects(() => mw(ctx, async () => {}), { code: 'BAD_PARAM', message: '开始时间需晚于当前时间' })
  })

  test('needNum 越界 → 人数需在 2~50 之间', async () => {
    const mw = publishMw()
    const ctx = { payload: { type: '运动', title: '羽毛球', startTime: 200, needNum: 1 }, now: 100 }
    await rejects(() => mw(ctx, async () => {}), { code: 'BAD_PARAM', message: '人数需在 2~50 之间' })
  })

  test('交换声明顺序 → 报错跟着换（证明优先级来自数组顺序）', async () => {
    const titleRule = { name: 'title', string: true, trim: true, required: true, msg: '请填写组局标题' }
    const typeRule = { name: 'type', string: true, enum: ['运动', '学习'], msg: '请选择组局类型' }
    const mwTitleFirst = validate([titleRule, typeRule])
    await rejects(() => mwTitleFirst({ payload: { type: '吃饭' }, now: 100 }, async () => {}),
      { code: 'BAD_PARAM', message: '请填写组局标题' })
  })

  test('对象写法也支持：{ title: {...} } 自动取键名作 name', async () => {
    const mw = validate({ title: { string: true, trim: true, required: true, msg: '请填写组局标题' } })
    const ctx = { payload: { title: '  自习室  ' } }
    await mw(ctx, async () => {})
    eq(ctx.payload.title, '自习室')
    await rejects(() => mw({ payload: {} }, async () => {}), { code: 'BAD_PARAM', message: '请填写组局标题' })
  })

  test('空规则数组 → 直接调用 next', async () => {
    const mw = validate([])
    let calls = 0
    await mw({ payload: {} }, async () => { calls++ })
    eq(calls, 1)
  })
})
