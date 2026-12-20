// =============================================================
// gateway/errors.js 单元测试
//   - AppError / fail / bad（含回归：bad(msg) 默认码必须 BAD_PARAM）
//   - 信封 toEnvelope / okEnvelope（唯一出口）
//   - 码表查询：groupOf / canonicalOf / messageOf / 码表完整性
// =============================================================
'use strict'

const path = require('path')
const h = require('./harness')
const suite = h.suite, test = h.test, eq = h.eq, ok = h.ok

const errors = require(path.join(__dirname, '..', '..', 'miniprogram-1', 'cloudfunctions', 'gateway', 'errors.js'))
const AppError = errors.AppError

// ─────────────────────────────────────────────────────────────
suite('errors.js · AppError / fail / bad（回归：默认码）', () => {
  test('bad(仅文案) 默认码是 BAD_PARAM，不是 SERVER_ERROR（差分测试抓到的真 bug）', () => {
    const e = errors.bad('昵称不能为空')
    eq(e.name, 'AppError')
    eq(e.code, 'BAD_PARAM')
    eq(e.message, '昵称不能为空')
    eq(e.expected, true)
    ok(e instanceof AppError, '应是 AppError 实例')
  })

  test('bad(文案, 码)：第二个参数指定错误码', () => {
    const e = errors.bad('请先完成校园认证再报名', 'NOT_VERIFIED')
    eq(e.code, 'NOT_VERIFIED')
    eq(e.message, '请先完成校园认证再报名')
  })

  test('fail(code)：省略 msg 时用码表默认文案', () => {
    const e = errors.fail('NOT_VERIFIED')
    eq(e.code, 'NOT_VERIFIED')
    eq(e.message, '请先完成校园认证')
  })

  test('fail(code, msg, hint)：保留 hint；不传 hint 就没有 hint 字段', () => {
    const e = errors.fail('TOO_FAST', null, '等 30 秒再试')
    eq(e.code, 'TOO_FAST')
    eq(e.message, '操作太频繁，请稍后再试')
    eq(e.hint, '等 30 秒再试')
    ok(!Object.prototype.hasOwnProperty.call(errors.fail('TOO_FAST'), 'hint'), '无 hint 时不应有 hint 键')
  })

  test('AppError：未登记码 + 无 msg → 文案兜底「操作失败」；无 code → SERVER_ERROR', () => {
    const e = new AppError('SOMETHING_NEW')
    eq(e.code, 'SOMETHING_NEW')
    eq(e.message, '操作失败')
    eq(new AppError().code, 'SERVER_ERROR')
  })
})

// ─────────────────────────────────────────────────────────────
suite('errors.js · 响应信封 toEnvelope / okEnvelope', () => {
  test('toEnvelope(AppError) → { ok:false, code, msg }', () => {
    eq(errors.toEnvelope(errors.bad('昵称不能为空')),
      { ok: false, code: 'BAD_PARAM', msg: '昵称不能为空' })
  })

  test('toEnvelope(普通 Error 无 code) → SERVER_ERROR，保留原 message', () => {
    eq(errors.toEnvelope(new Error('炸了')), { ok: false, code: 'SERVER_ERROR', msg: '炸了' })
  })

  test('toEnvelope 无 message → FALLBACK_MSG；null 也不崩', () => {
    eq(errors.toEnvelope({ code: 'NOT_FOUND' }),
      { ok: false, code: 'NOT_FOUND', msg: errors.FALLBACK_MSG })
    eq(errors.toEnvelope(null),
      { ok: false, code: 'SERVER_ERROR', msg: errors.FALLBACK_MSG })
  })

  test('有 hint 才带 hint 字段，没有就不带', () => {
    eq(errors.toEnvelope({ code: 'TOO_FAST', message: '操作太频繁', hint: '等 30 秒再试' }),
      { ok: false, code: 'TOO_FAST', msg: '操作太频繁', hint: '等 30 秒再试' })
    eq(Object.keys(errors.toEnvelope({ code: 'X', message: 'm' })), ['ok', 'code', 'msg'])
  })

  test('okEnvelope：不传 data → {}；传入原样包在 data 下', () => {
    eq(errors.okEnvelope(), { ok: true, data: {} })
    eq(errors.okEnvelope({ x: 1 }), { ok: true, data: { x: 1 } })
  })
})

// ─────────────────────────────────────────────────────────────
suite('errors.js · 码表查询与完整性', () => {
  test('groupOf：已知码分组正确，未知码回 SYS', () => {
    eq(errors.groupOf('BAD_PARAM'), 'PARAM')
    eq(errors.groupOf('DUP_JOIN'), 'RES')
    eq(errors.groupOf('TOO_FAST'), 'RATE')
    eq(errors.groupOf('NO_SUCH_CODE'), 'SYS')
  })

  test('canonicalOf：历史码 → 规范码；规范码 → 自身；未知码 → SERVER_ERROR', () => {
    eq(errors.canonicalOf('DUP_JOIN'), 'ALREADY_JOINED')
    eq(errors.canonicalOf('BAD_PARAM'), 'BAD_PARAM')
    eq(errors.canonicalOf('NO_SUCH_CODE'), 'SERVER_ERROR')
  })

  test('messageOf：已知码有默认文案，未知码 → 空串', () => {
    eq(errors.messageOf('NOT_FOUND'), '内容不存在或已删除')
    eq(errors.messageOf('NO_SUCH_CODE'), '')
  })

  test('CANON 与 LEGACY 键不重叠；CODES 与 TABLE 对齐', () => {
    const overlap = Object.keys(errors.CANON).filter((k) => Object.prototype.hasOwnProperty.call(errors.LEGACY, k))
    eq(overlap, [])
    eq(errors.CODES, Object.keys(errors.TABLE))
    eq(errors.CODES.length, Object.keys(errors.CANON).length + Object.keys(errors.LEGACY).length)
  })

  test('码表每一条都有 group 与 msg，group 是 GROUPS 的键（AUTH/PERM/...）', () => {
    for (const c of errors.CODES) {
      ok(errors.TABLE[c].group && errors.TABLE[c].msg, c + ' 缺 group / msg')
      ok(Object.prototype.hasOwnProperty.call(errors.GROUPS, errors.TABLE[c].group),
        c + ' 的 group 不在 GROUPS：' + errors.TABLE[c].group)
    }
  })
})
