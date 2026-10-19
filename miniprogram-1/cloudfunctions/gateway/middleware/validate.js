// =============================================================
// 声明式参数校验中间件
//
// 设计取向（和「一屋子 if」相比要解决的到底是什么）：
//   重构前每个 action 开头都是一串 if，问题不是啰嗦，而是
//   ① 校验顺序隐式地藏在代码里 —— 改一行就可能换了报错优先级；
//   ② 每个 action 各写各的，同样的规则抄了 N 遍，改文案必然漏。
//   这里把规则变成**有序数组**，顺序即优先级，一眼可见。
//
// 为什么是数组而不是对象：对象键序虽然规范上稳定，但读代码的人不敢依赖它，
// 而「先报哪个错」在本项目是**有测试覆盖的行为**（例如 startTime 必须先于
// needNum 报错），所以顺序必须是显式的、写出来的。
//
// 规则字段：
//   name       payload 里的字段名
//   out        可选，校验/归一化后写到另一个键
//   string|number|int|bool|array   类型归一（照搬重构前的写法）
//   trim|lower|slice               字符串归一化 / 数组截断
//   default    归一化后仍为空时的兜底值
//   required   为空即报错（msg）
//   enum       不在集合内报错（enumMsg），soft:true 则回落到 default 而不报错
//   min|max    字符串/数组按长度比，数字按大小比（minMsg/maxMsg）
//   check      (value, ctx) => true | '错误消息' | { code, msg }  —— 跨字段/自定义规则
//   code       本字段失败时用的错误码，默认 BAD_PARAM（与重构前 bad() 一致）
//   msg        默认错误消息
//
// 归一化后的值会**写回 payload**，handler 直接用 ctx.payload 即可，
// 不用再自己 String()/trim()/Number() 一遍 —— 少一处抄写就少一处漂移。
// =============================================================
const { bad } = require('../errors')

function isEmpty(v) {
  if (v === undefined || v === null) return true
  if (typeof v === 'string') return v.length === 0
  if (Array.isArray(v)) return v.length === 0
  return false
}

// 数字字段的「没给」判定要与重构前的写法对齐。
// 老代码到处都是 `Math.floor(Number(event.page) || DEFAULT)` —— 它是用 `||`
// 兜底的，所以 **0 也算没给**。如果这里按 isEmpty 处理（0 不算空），
// page=0 就会走进 default 分支，行为就漂了。所以数字单独判 falsy。
function isAbsent(rule, v) {
  if (rule.int || rule.number) return !v || isNaN(v)
  return isEmpty(v)
}

function coerce(rule, raw) {
  let v = raw
  if (rule.string) v = String(raw === undefined || raw === null ? '' : raw)
  else if (rule.int) v = Math.floor(Number(raw) || 0)
  else if (rule.number) v = Number(raw) || 0
  else if (rule.bool) v = !!raw
  else if (rule.array) v = Array.isArray(raw) ? raw.slice() : []
  if (rule.trim && typeof v === 'string') v = v.trim()
  if (rule.lower && typeof v === 'string') v = v.toLowerCase()
  if (rule.slice != null) {
    if (typeof v === 'string') v = v.slice(0, rule.slice)
    else if (Array.isArray(v)) v = v.slice(0, rule.slice)
  }
  return v
}

function throwRule(rule, msg, code) {
  throw bad(msg, code || rule.code || 'BAD_PARAM')
}

function applyRule(rule, payload, ctx) {
  let v = coerce(rule, payload[rule.name])

  if (Object.prototype.hasOwnProperty.call(rule, 'default') && isAbsent(rule, v)) v = rule.default

  if (rule.required && isAbsent(rule, v)) throwRule(rule, rule.msg || '参数不完整')

  if (rule.enum) {
    const okEnum = rule.enum.indexOf(v) >= 0
    if (!okEnum) {
      if (rule.soft) v = Object.prototype.hasOwnProperty.call(rule, 'default') ? rule.default : ''
      else throwRule(rule, rule.enumMsg || rule.msg || '选项不在允许范围内', rule.enumCode)
    }
  }

  // 夹取（不报错）。对应老代码里的 Math.min(a, Math.max(b, x)) 写法，
  // 与 min/max 的区别是：越界就悄悄拉回来，而不是拒绝请求。
  if (rule.clampMin != null && v < rule.clampMin) v = rule.clampMin
  if (rule.clampMax != null && v > rule.clampMax) v = rule.clampMax

  if (rule.min != null || rule.max != null) {
    const isNum = rule.number || rule.int
    const size = isNum ? Number(v) : (v && v.length) || 0
    if (rule.min != null && size < rule.min) throwRule(rule, rule.minMsg || rule.msg || '参数太小')
    if (rule.max != null && size > rule.max) throwRule(rule, rule.maxMsg || rule.msg || '参数太大')
  }

  if (rule.check) {
    const r = rule.check(v, ctx, payload)
    if (r !== true && r !== undefined && r !== null) {
      if (typeof r === 'string') throwRule(rule, r)
      else if (r && typeof r === 'object') throw bad(r.msg || rule.msg || '参数不对', r.code || rule.code || 'BAD_PARAM')
      else throwRule(rule, rule.msg || '参数不对')
    }
  }

  payload[rule.out || rule.name] = v
  return v
}

module.exports = function validate(spec) {
  const rules = Array.isArray(spec) ? spec : Object.keys(spec || {}).map((k) => Object.assign({ name: k }, spec[k]))
  return async function validateMiddleware(ctx, next) {
    for (let i = 0; i < rules.length; i++) applyRule(rules[i], ctx.payload, ctx)
    await next()
  }
}

module.exports.applyRule = applyRule
module.exports.isEmpty = isEmpty
