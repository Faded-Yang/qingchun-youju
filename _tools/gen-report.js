// =============================================================
// 课程报告素材生成器 · 云端接口设计表
//
//   同一份信息（38 个 action 的 auth / 参数校验 / 频控 / 错误码）分散在
//   router.js 的声明式路由表与 actions/*.js 的 bad() 调用里，手抄一份表
//   必然与代码漂移。这个脚本把它们机械地抽出来，生成
//       docs/report/INTERFACE.md
//   并且把能机械核对的东西全部断言一遍：少一个 action、频控档位对不上、
//   源码解析漂移、错误码归纳为空 —— 都会直接报错退出，而不是悄悄
//   生成一份看起来对、其实错的表。
//
//   用法：
//       node _tools/gen-report.js
//
//   为什么每条规则都必须有出处：课程报告里的数字要经得起追问，所以脚本
//   末尾打印的统计行就是报告里那些数字（38 / 15 / 16 / 0 …）的出处。
// =============================================================
'use strict'

const fs = require('fs')
const path = require('path')
const Module = require('module')

const ROOT = path.resolve(__dirname, '..')
const GW = path.join(ROOT, 'miniprogram-1', 'cloudfunctions', 'gateway')
const OUT_DIR = path.join(ROOT, 'docs', 'report')
const OUT_FILE = path.join(OUT_DIR, 'INTERFACE.md')

// markdown 的行内代码与代码块围栏。用 fromCharCode 取反引号，
// 因为本文件自身用模板字符串写注释块，直接写反引号会截断它。
const TICK = String.fromCharCode(96)
const FENCE = TICK.repeat(3)
function c(s) { return TICK + s + TICK }

// -------------------------------------------------------------
// 1. 先给云函数补上 wx-server-sdk
//
//    gateway 依赖云函数运行时才有的 wx-server-sdk，本机没装。_tools/gwtest/
//    node_modules 下有一个内存桩（差分测试用的那一个），挂到 NODE_PATH 再
//    require 即可 —— 与 _tools/gwtest/run.ps1 的做法一致，不额外装依赖。
// -------------------------------------------------------------
const STUB_DIR = path.join(__dirname, 'gwtest', 'node_modules')
process.env.NODE_PATH = STUB_DIR
Module._initPaths()

const router = require(path.join(GW, 'router.js'))
const cfg = require(path.join(GW, 'config.js'))
const errors = require(path.join(GW, 'errors.js'))
const ratelimit = require(path.join(GW, 'middleware', 'ratelimit.js'))

// -------------------------------------------------------------
// 2. 小工具
// -------------------------------------------------------------
function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k) }
function netBraces(line) {
  let n = 0
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '{') n++
    else if (line[i] === '}') n--
  }
  return n
}
// markdown 表格里不能出现裸竖线
function md(s) { return String(s == null ? '' : s).replace(/\|/g, '\\|') }
function fmtWindow(ms) {
  if (ms % 60000 === 0) return (ms / 60000) + ' 分钟'
  if (ms % 1000 === 0) return (ms / 1000) + ' 秒'
  return ms + ' ms'
}
function uniq(arr) {
  const out = []
  for (let i = 0; i < arr.length; i++) if (out.indexOf(arr[i]) < 0) out.push(arr[i])
  return out
}
const NOT_ACTIONS = ['if', 'for', 'while', 'switch', 'return', 'catch']

// -------------------------------------------------------------
// 3. 从 actions/*.js 里切出每个 action 的函数体
//
//    不能用「正则捞 function 名」：方法体里的 if / .map( 与具名方法长得一样。
//    这里按花括号深度扫：module.exports = { 之后、深度 == 1 处的
//    「名字(」才是 action 的声明。
// -------------------------------------------------------------
function splitActionBodies(src) {
  const lines = src.split(/\r?\n/)
  const out = []
  let depth = 0
  let inExports = false
  let cur = null
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    if (!inExports) {
      if (/^module\.exports\s*=\s*\{/.test(t)) { inExports = true; depth = 1 }
      continue
    }
    if (depth === 1) {
      const m = /^(?:async\s+)?([A-Za-z_$][\w$]*)\s*\(/.exec(t)
      if (m && NOT_ACTIONS.indexOf(m[1]) < 0) {
        cur = { name: m[1], startLine: i + 1, lines: [] }
        out.push(cur)
      }
    }
    if (cur) cur.lines.push(lines[i])
    depth += netBraces(lines[i])
    if (depth <= 0) break
  }
  return out
}

// 同文件里的模块级助手函数（roomOf / backfill / secCheck …）。
// 它们抛的码也要算到调用它的 action 头上 —— 否则 chatRoom 会少掉
// NOT_FOUND / NOT_MEMBER 两个真实会返回的码。
function splitHelpers(src) {
  const lines = src.split(/\r?\n/)
  const out = []
  let cur = null
  let depth = 0
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    if (cur === null) {
      const m = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(t)
      if (m) { cur = { name: m[1], lines: [lines[i]] }; depth = netBraces(lines[i]) }
      continue
    }
    cur.lines.push(lines[i])
    depth += netBraces(lines[i])
    if (depth <= 0) { out.push(cur); cur = null }
  }
  return out
}

// -------------------------------------------------------------
// 4. 扫 bad(...) / fail(...)
//
//    bad('人话', 'CODE')：code 是第 2 个实参，省略时默认 BAD_PARAM
//    fail('CODE', '人话')：code 是第 1 个实参，省略时默认 SERVER_ERROR
//    实参可能带字符串拼接与嵌套调用（bad('请使用' + school + '…', 'X')），
//    所以做括号与引号匹配后按顶层逗号切参数；正则一刀切会漏。
// -------------------------------------------------------------
const CODE_LITERAL = /^'([A-Z][A-Z0-9_]{2,})'$/

function splitArgs(s) {
  const out = []
  let depth = 0
  let quote = null
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quote) {
      cur += ch
      if (ch === '\\') { i++; cur += s[i]; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === "'" || ch === '"' || ch === TICK) { quote = ch; cur += ch; continue }
    if (ch === '(' || ch === '[' || ch === '{') { depth++; cur += ch; continue }
    if (ch === ')' || ch === ']' || ch === '}') { depth--; cur += ch; continue }
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue }
    cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

function scanThrows(text) {
  const res = []
  const re = /(?:^|[^A-Za-z0-9_$.])(bad|fail)\s*\(/g
  let m
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length
    let depth = 1
    let i = start
    let quote = null
    for (; i < text.length && depth > 0; i++) {
      const ch = text[i]
      if (quote) {
        if (ch === '\\') { i++; continue }
        if (ch === quote) quote = null
        continue
      }
      if (ch === "'" || ch === '"' || ch === TICK) { quote = ch; continue }
      if (ch === '(') depth++
      else if (ch === ')') depth--
    }
    res.push({ fn: m[1], args: splitArgs(text.slice(start, i - 1)) })
    re.lastIndex = i
  }
  return res
}

function codesOfBlock(text) {
  const codes = []
  const calls = scanThrows(text)
  for (let i = 0; i < calls.length; i++) {
    const call = calls[i]
    if (call.fn === 'bad') {
      const m = CODE_LITERAL.exec(call.args[1] || '')
      codes.push(m ? m[1] : 'BAD_PARAM') // 省略 code 时的默认值，见 errors.js#bad()
    } else {
      const m = CODE_LITERAL.exec(call.args[0] || '')
      codes.push(m ? m[1] : 'SERVER_ERROR')
    }
  }
  return uniq(codes)
}

// -------------------------------------------------------------
// 5. 解析 router.js 的源码，拿到两个「运行期拿不到」的东西
//      a) 每个 action 用的是哪个 RATE 档位（RATE 对象没导出，只能读源码）
//      b) RATE 档位表本身（阈值 + 设计理由的注释）
//    解析结果会与运行期的 route.rate 交叉校验，对不上直接报错。
// -------------------------------------------------------------
function parseMigrated(src) {
  const lines = src.split(/\r?\n/)
  let start = -1
  for (let i = 0; i < lines.length; i++) {
    if (/^const MIGRATED = \{/.test(lines[i])) { start = i; break }
  }
  if (start < 0) throw new Error('router.js 里找不到 const MIGRATED = {')
  const out = []
  let cur = null
  let depth = 0
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]
    if (cur === null) {
      const m = /^ {2}(\w+):\s*\{/.exec(line)
      if (m) {
        cur = { name: m[1], text: line, depth: netBraces(line) }
        if (cur.depth <= 0) { out.push(cur); cur = null }
      }
      continue
    }
    cur.text += '\n' + line
    cur.depth += netBraces(line)
    if (cur.depth <= 0) { out.push(cur); cur = null }
  }
  return out
}

function parseRateTable(src) {
  const lines = src.split(/\r?\n/)
  let start = -1
  for (let i = 0; i < lines.length; i++) {
    if (/^const RATE = \{/.test(lines[i])) { start = i; break }
  }
  if (start < 0) throw new Error('router.js 里找不到 const RATE = {')
  const out = []
  const re = /^ {2}(\w+):\s*\{\s*max:\s*(\d+),\s*windowMs:\s*(\d+)(,\s*global:\s*true)?\s*\},?\s*(?:\/\/\s*(.*))?$/
  // 紧邻条目上方的注释就是这条档位的设计理由（router.js 里就是这么写的）
  let pending = []
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\}/.test(lines[i])) break
    const t = lines[i].trim()
    if (t.indexOf('//') === 0) { pending.push(t.replace(/^\/\/\s*/, '')); continue }
    const m = re.exec(lines[i])
    if (!m) continue
    out.push({ name: m[1], max: Number(m[2]), windowMs: Number(m[3]), global: !!m[4], why: pending.join('；') })
    pending = []
  }
  return out
}

// -------------------------------------------------------------
// 6. 上游错误码：lib/amap.js 抛的码（不在 actions/*.js 里）
//
//    这些码只有在 action **没有用 try/catch 包住** amap 调用时才会透传给
//    前端（publish 就把 geocode 包在 try 里，所以不算）。这里用「amap 调用
//    是否在 try 块内」机械判定，避免靠记忆。
// -------------------------------------------------------------
const AMAP_CODES = ['NO_AMAP_KEY', 'AMAP_KEY_INVALID', 'AMAP_FAIL', 'AMAP_TIMEOUT', 'AMAP_NET', 'AMAP_PARSE']

// 只有真正发网络请求的那几个函数会抛 AMAP_*；distance / parseLocation /
// cachedCity 是纯函数、不会抛，不能算进去（否则 nearbyActs 会被误报）。
const AMAP_NET_METHODS = ['geocode', 'regeo', 'poiAround', 'cityOf']

function amapLeaks(bodyLines) {
  let inTry = 0
  let leaks = false
  const re = new RegExp('\\bamap\\.(' + AMAP_NET_METHODS.join('|') + ')\\s*\\(')
  for (let i = 0; i < bodyLines.length; i++) {
    const t = bodyLines[i].trim()
    if (/^try\s*\{/.test(t)) inTry++
    else if (/^\}\s*catch\b/.test(t)) inTry = Math.max(0, inTry - 1)
    if (re.test(bodyLines[i]) && inTry === 0) leaks = true
  }
  return leaks
}

// -------------------------------------------------------------
// 7. 提取
// -------------------------------------------------------------
const actionsDir = path.join(GW, 'actions')
const actionFiles = {}
const helperCodes = {}
for (const f of fs.readdirSync(actionsDir)) {
  if (!/\.js$/.test(f)) continue
  const src = fs.readFileSync(path.join(actionsDir, f), 'utf8')
  for (const h of splitHelpers(src)) {
    const codes = codesOfBlock(h.lines.join('\n'))
    if (codes.length) helperCodes[h.name] = codes
  }
  for (const b of splitActionBodies(src)) {
    actionFiles[b.name] = { file: f, startLine: b.startLine, lines: b.lines }
  }
}

const routerSrc = fs.readFileSync(path.join(GW, 'router.js'), 'utf8')
const rateTable = parseRateTable(routerSrc)
const migrated = parseMigrated(routerSrc)

const names = router.actionNames()
const rateBucketOfAction = {}
for (const e of migrated) {
  const m = /rate:\s*RATE\.(\w+)/.exec(e.text)
  if (m) rateBucketOfAction[e.name] = m[1]
}

// 源码解析 vs 运行期声明 —— 任何一处对不上都说明解析逻辑漂移了，必须报错
for (const e of migrated) {
  const route = router.routes[e.name]
  if (!route) throw new Error('router.js 源码里有、运行期路由表里没有: ' + e.name)
  const srcAuth = (/auth:\s*'(\w+)'/.exec(e.text) || [])[1]
  if (srcAuth && srcAuth !== route.auth) {
    throw new Error('action ' + e.name + ' 的 auth 源码解析为 ' + srcAuth + '，运行期是 ' + route.auth)
  }
  const srcSchema = (/schema:\s*([A-Z_]+)/.exec(e.text) || [])[1]
  if (srcSchema && !route.schema) {
    throw new Error('action ' + e.name + ' 源码声明了 schema ' + srcSchema + '，运行期没有')
  }
}
if (Object.keys(rateBucketOfAction).length === 0) throw new Error('一个 rate 档位都没解析出来')

// -------------------------------------------------------------
// 8. 每个 action 的完整属性
// -------------------------------------------------------------
function inlineParams(bodyLines) {
  const text = bodyLines.join('\n')
  // p 被当作 lambda 形参时（(p) => p.x）语义就不是 payload 了，
  // 本项目 action 体内刻意不用 p 做循环变量（见 actions/activity.js 顶部约定）；
  // 万一有人破坏这条约定，这里宁可报错也不要生成错的表。
  if (/\(\s*p\s*\)\s*=>/.test(text) || /\bfunction\s*\(\s*p\s*\)/.test(text)) {
    throw new Error('action 体内把 p 当成了 lambda 形参，内联参数提取会失真')
  }
  const out = []
  const re = /\bp\.([A-Za-z_$][\w$]*)/g
  let m
  while ((m = re.exec(text))) if (out.indexOf(m[1]) < 0) out.push(m[1])
  return out
}

function fnMessages(fn) {
  const s = String(fn)
  const out = []
  const re = /'([^']*)'|"([^"]*)"/g
  let m
  while ((m = re.exec(s))) {
    const t = m[1] !== undefined ? m[1] : m[2]
    if (/[\u4e00-\u9fa5]/.test(t)) out.push(t)
  }
  return out
}

function ruleType(rule) {
  const p = []
  if (rule.string) p.push('string')
  else if (rule.int) p.push('int')
  else if (rule.number) p.push('number')
  else if (rule.bool) p.push('bool')
  else if (rule.array) p.push('array')
  else p.push('任意')
  if (rule.trim) p.push('trim')
  if (rule.lower) p.push('lower')
  if (rule.slice != null) p.push('截断至 ' + rule.slice)
  if (rule.out) p.push('归一化写入 ' + rule.out)
  if (has(rule, 'default')) p.push('默认值 ' + JSON.stringify(rule.default))
  return p.join(' + ')
}

function ruleConstraint(rule) {
  const p = []
  if (rule.enum) {
    if (rule.enum === cfg.ACT_TYPES) p.push('∈ cfg.ACT_TYPES（' + rule.enum.length + ' 类：' + rule.enum.join('/') + '）')
    else p.push('∈ [' + rule.enum.join(', ') + ']')
  }
  const isNum = rule.number || rule.int
  if (rule.min != null && rule.max != null) p.push((isNum ? '数值 ' : '长度 ') + rule.min + '~' + rule.max)
  else if (rule.max != null) p.push((isNum ? '数值 ≤ ' : '长度 ≤ ') + rule.max)
  else if (rule.min != null) p.push((isNum ? '数值 ≥ ' : '长度 ≥ ') + rule.min)
  if (rule.check) {
    const msgs = fnMessages(rule.check)
    p.push('自定义 check' + (msgs.length ? '（否则「' + msgs.join('」/「') + '」）' : ''))
  }
  return p.length ? p.join('；') : '—'
}

function ruleMessages(rule) {
  const list = []
  if (rule.msg) list.push(rule.msg)
  if (rule.minMsg) list.push(rule.minMsg)
  if (rule.maxMsg) list.push(rule.maxMsg)
  if (rule.enumMsg) list.push(rule.enumMsg)
  if (rule.check) fnMessages(rule.check).forEach(function (m) { if (list.indexOf(m) < 0) list.push(m) })
  return list.length ? uniq(list) : ['（未声明，回落 BAD_PARAM）']
}

const records = []
for (const name of names) {
  const route = router.routes[name]
  const body = actionFiles[name]
  if (!body) throw new Error('路由表里的 action 在 actions/*.js 里找不到函数体: ' + name)
  const bodyText = body.lines.join('\n')

  // 中间件注入的码
  const mwCodes = []
  if (route.auth && route.auth !== 'none') mwCodes.push('NO_AUTH')
  if (route.auth === 'verified') mwCodes.push('NOT_VERIFIED')
  if (route.auth === 'admin') mwCodes.push('NOT_ADMIN')
  if (route.rate) mwCodes.push((ratelimit.__normalize(route.rate) || {}).code || 'TOO_FAST')
  const schemaCodes = []
  if (route.schema) {
    for (const rule of route.schema) {
      const code = rule.code || 'BAD_PARAM'
      if (schemaCodes.indexOf(code) < 0) schemaCodes.push(code)
      if (rule.enum && rule.enumCode && schemaCodes.indexOf(rule.enumCode) < 0) schemaCodes.push(rule.enumCode)
    }
  }

  // handler 自己抛的；同文件助手抛的（只算调用到的）；上游透传的
  const ownCodes = codesOfBlock(bodyText)
  const viaHelpers = []
  for (const h of Object.keys(helperCodes)) {
    if (new RegExp('\\b' + h + '\\s*\\(').test(bodyText)) {
      for (const code of helperCodes[h]) if (viaHelpers.indexOf(code) < 0) viaHelpers.push(code)
    }
  }
  const upstream = amapLeaks(body.lines) ? AMAP_CODES.slice() : []

  const all = uniq(mwCodes.concat(schemaCodes, ownCodes, viaHelpers, upstream)).sort()

  records.push({
    name: name,
    module: route.module,
    auth: route.auth,
    authMsg: route.authMsg || '',
    legacy: !!route.legacy,
    schema: route.schema || null,
    rateBucket: rateBucketOfAction[name] || '',
    rate: route.rate ? ratelimit.__normalize(route.rate) : null,
    params: route.schema ? route.schema.map(function (r) { return r.name }) : [],
    inline: inlineParams(body.lines).filter(function (n) {
      return !route.schema || route.schema.every(function (r) { return r.name !== n })
    }),
    file: body.file,
    startLine: body.startLine,
    codes: all,
    prov: { mw: uniq(mwCodes.concat(schemaCodes)), own: ownCodes, helper: viaHelpers, upstream: upstream }
  })
}

// -------------------------------------------------------------
// 9. 自检：宁可不出文件，也不要出一份错的
// -------------------------------------------------------------
const problems = []
// 期望数量显式钉死：路由表解析漏掉一条就会在这里报出来（2026-11-20 新增 adminFileUrl → 39）
const EXPECT_ACTIONS = 39
if (names.length !== EXPECT_ACTIONS) problems.push('action 数量是 ' + names.length + '，代码里应为 ' + EXPECT_ACTIONS)
if (records.some(function (r) { return r.legacy })) problems.push('存在 legacy 兜底 action，说明有 action 没登记进路由表')
if (records.some(function (r) { return r.codes.length === 0 })) {
  problems.push('有 action 的错误码归纳为空：' + records.filter(function (r) { return !r.codes.length }).map(function (r) { return r.name }).join(', '))
}
const rateActions = records.filter(function (r) { return !!r.rate })
for (const r of rateActions) {
  if (!r.rateBucket) problems.push('action ' + r.name + ' 开了频控但解析不出 RATE 档位名')
  const bucket = rateTable.filter(function (b) { return b.name === r.rateBucket })[0]
  if (bucket) {
    const same = bucket.max === r.rate.max && bucket.windowMs === r.rate.windowMs && bucket.global === r.rate.global
    if (!same) problems.push('action ' + r.name + ' 的 rate 与 RATE.' + r.rateBucket + ' 解析结果不一致')
  }
}
const schemaActions = records.filter(function (r) { return !!r.schema })
for (const r of schemaActions) {
  if (!r.schema.every(function (x) { return typeof x.name === 'string' && x.name })) {
    problems.push('action ' + r.name + ' 的 schema 规则缺 name')
  }
}
if (problems.length) {
  console.error('[gen-report] 自检失败，未生成文件：')
  problems.forEach(function (p) { console.error('  ✗ ' + p) })
  process.exit(1)
}

// -------------------------------------------------------------
// 10. 渲染 markdown
// -------------------------------------------------------------
const MODULE_LABEL = {
  user: '用户与校园认证',
  activity: '组局',
  msg: '站内消息',
  geo: '位置与地图',
  chat: '组局群聊',
  admin: '管理端'
}

const L = []
function w(s) { L.push(s == null ? '' : s) }

const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' (UTC)'
const authCount = {}
records.forEach(function (r) { authCount[r.auth] = (authCount[r.auth] || 0) + 1 })
const moduleCount = {}
records.forEach(function (r) { moduleCount[r.module] = (moduleCount[r.module] || 0) + 1 })
const allCodes = uniq([].concat.apply([], records.map(function (r) { return r.codes }))).sort()

w('# 云端接口设计表 · gateway（' + names.length + ' 个 action）')
w('')
w('> **本文件由脚本生成，请勿手工编辑。** 重新生成：' + c('node _tools/gen-report.js'))
w('> 生成器：' + c('_tools/gen-report.js') + '；生成时间：' + c(nowStr))
w('')
w('数据来源（生成器实际读取的文件，全部按需 require 或按行解析，无一列手抄）：')
w('')
w('| 来源 | 提供了什么 |')
w('|---|---|')
w('| ' + c('cloudfunctions/gateway/router.js') + ' | action 清单、auth 档位、authMsg、schema 声明、频控档位、legacy 标记 |')
w('| ' + c('cloudfunctions/gateway/actions/*.js') + ' | 每个 action 函数体里 bad() / fail() 抛出的错误码、内联读取的入参 |')
w('| ' + c('cloudfunctions/gateway/middleware/*.js') + ' | 中间件注入的错误码（NO_AUTH / NOT_VERIFIED / NOT_ADMIN / TOO_FAST）与 schema 默认码 BAD_PARAM |')
w('| ' + c('cloudfunctions/gateway/lib/amap.js') + ' | 上游高德透传的错误码（AMAP_* / NO_AMAP_KEY） |')
w('| ' + c('cloudfunctions/gateway/config.js') + ' | 玩法类型白名单 ACT_TYPES（' + cfg.ACT_TYPES.length + ' 类） |')
w('| ' + c('cloudfunctions/gateway/errors.js') + ' | 错误码表（规范码 / 历史码）与统一响应信封 |')
w('')

w('## 0. 统计')
w('')
w('| 指标 | 数值 | 出处 |')
w('|---|---|---|')
w('| action 总数 | **' + records.length + '** | router.actionNames() |')
w('| 模块数 | **' + Object.keys(moduleCount).length + '** | route.module |')
w('| 走 legacy 兜底路径的 action | **' + records.filter(function (r) { return r.legacy }).length + '** | route.legacy |')
w('| 声明式校验（schema）的 action | **' + schemaActions.length + '** | route.schema |')
w('| 开启频控的 action | **' + rateActions.length + '** | route.rate |')
w('| 频控档位数 | **' + rateTable.length + '** | router.js 的 RATE 常量 |')
w('| 本文出现的不同错误码 | **' + allCodes.length + '** | actions/*.js + 中间件 + lib/amap.js |')
w('| errors.js 错误码表条目 | **' + errors.CODES.length + '**（规范码 ' + Object.keys(errors.CANON).length + ' + 历史码 ' + Object.keys(errors.LEGACY).length + '） | errors.js |')
w('')
w('各模块 action 数：' + Object.keys(MODULE_LABEL).map(function (k) { return k + ' ' + (moduleCount[k] || 0) }).join(' · '))
w('')

w('## 1. 统一响应信封')
w('')
w('网关是**唯一**产出响应的地方（router.js#dispatch），前端只认这一种形状 ——')
w('页面里没有一处分散的 res.ok 判断，全部由 utils/api.js 收敛成异常。')
w('')
w(FENCE + 'json')
w('// 成功：router.js#okEnvelope')
w('{ "ok": true, "data": { } }')
w('')
w('// 失败：errors.js#toEnvelope')
w('{ "ok": false, "code": "NOT_VERIFIED", "msg": "请先完成校园认证后再发布组局", "hint": "等 57 秒再试" }')
w(FENCE)
w('')
w('| 字段 | 出现条件 | 说明 |')
w('|---|---|---|')
w('| ok | 必有 | true / false |')
w('| data | ok === true 时必有 | 对象；handler 无返回值时兜底为 {} |')
w('| code | ok === false 时必有 | 错误码；错误对象没有 code 时兜底 SERVER_ERROR |')
w('| msg | ok === false 时必有 | 面向用户的文案；没有 message 时兜底「' + errors.FALLBACK_MSG + '」 |')
w('| hint | 可选 | 面向用户的「那该怎么办」，目前只有频控会带（等 N 秒再试） |')
w('')
w('三条与实现绑定的约定：')
w('')
w('1. **兜底文案是全表统一的**，不按码给默认文案 —— toEnvelope 的逻辑与重构前的 index.js 逐字节一致，')
w('   TABLE 里的 msg 只在「构造错误时省略 message」和日志里用。')
w('2. **未知 action 也走同一个信封**：{ ok:false, code:\'NO_ACTION\', msg:\'未知操作：xxx\' }，不进业务日志。')
w('3. **前端优先用服务端的 msg**：utils/error.js 里服务端 msg 只要能上屏就用它（静态码表只兜底），')
w('   所以本表里每一条校验文案的改动都会直接改变用户看到的东西。')
w('')

w('## 2. 鉴权档位（auth）')
w('')
w('auth 分 5 档而不只是「要不要登录」，是因为老代码里 getOpenId() 与 ensureUser() **不等价**：')
w('后者在档案不存在时会建档（一次写库）。openid 档的 ' + (authCount.openid || 0) + ' 个 action 当年都只调了 getOpenId()，')
w('统一按登录用户处理会凭空给这些路径加上一次建档写入。')
w('')
w('| 档位 | 含义 | 缺身份时 | 数量 |')
w('|---|---|---|---|')
w('| none | 完全不碰身份 | 不报错 | ' + (authCount.none || 0) + ' |')
w('| openid | 必须有 openid，但**不读也不建**档案 | NO_AUTH | ' + (authCount.openid || 0) + ' |')
w('| user | 必须有 openid，并确保档案存在（ctx.user） | NO_AUTH | ' + (authCount.user || 0) + ' |')
w('| verified | 在 user 之上要求已认证 | NO_AUTH / NOT_VERIFIED | ' + (authCount.verified || 0) + ' |')
w('| admin | 只校验管理员，**不建档**（ctx.isAdmin） | NO_AUTH / NOT_ADMIN | ' + (authCount.admin || 0) + ' |')
w('')
for (const level of ['none', 'openid', 'user', 'verified', 'admin']) {
  const list = records.filter(function (r) { return r.auth === level })
  if (!list.length) continue
  w('**' + level + '**（' + list.length + ' 个）：' + list.map(function (r) { return c(r.name) }).join('、'))
  w('')
}
const withAuthMsg = records.filter(function (r) { return r.authMsg })
if (withAuthMsg.length) {
  w('NOT_VERIFIED 的文案逐 action 不同（前端会直接展示），由 route.authMsg 声明：')
  w('')
  w('| action | authMsg |')
  w('|---|---|')
  for (const r of withAuthMsg) w('| ' + c(r.name) + ' | ' + md(r.authMsg) + ' |')
  w('')
}

w('## 3. 频控档位（RATE）')
w('')
w('频控只限**「猜中就有收益」**和**「写」**两类；读接口一律不限 —— 校园晚高峰所有人同时刷列表是正常流量，')
w('限了只会误伤。实现是 openid + action 的**滑动窗口**（不是固定窗口：固定窗口在边界处允许 2 倍 max 的突发）。')
w('')
w('| 档位 | 阈值 | 分桶 | 设计理由（源码注释原文） | 使用它的 action |')
w('|---|---|---|---|---|')
for (const b of rateTable) {
  const users = records.filter(function (r) { return r.rateBucket === b.name })
  w('| ' + c(b.name) + ' | ' + b.max + ' 次 / ' + fmtWindow(b.windowMs) + ' | ' + (b.global ? '**按 action 全局聚合**' : '按 openid') + ' | ' + (b.why ? md(b.why) : '—') + ' | ' + users.map(function (r) { return c(r.name) }).join('、') + ' |')
}
w('')
w('global: true 只有一个：adminActivate（口令档位）。口令不绑 openid，攻击者手里的号是无限的，')
w('按 openid 分桶等于没限 —— 换号接着猜就绕过去了，所以只能按 action 聚合。')
w('')
w('⚠ 已知局限（源码注释原文）：桶在**进程内存**里，云函数多实例部署时每个实例各算一份，实际阈值约为 max × 实例数。')
w('挡脚本狂点足够；要精确计费得落库或上 Redis，代价是每次请求多一次写。')
w('')

w('## 4. 接口总表（按模块分组）')
w('')
w('列说明：**auth** 见 §2；**频控** 见 §3（— 表示不限流）；**参数** 中 * 表示 required；')
w('**错误码** 是「可能返回」的并集（中间件 + schema + handler 自身 bad() + 同文件助手 + 上游透传），')
w('另外**任何 action 都可能因未预期异常返回 SERVER_ERROR**（toEnvelope 的兜底码），下表不逐行重复。')
w('')
Object.keys(MODULE_LABEL).forEach(function (mod, mi) {
  const list = records.filter(function (r) { return r.module === mod })
  if (!list.length) return
  w('### 4.' + (mi + 1) + ' ' + mod + ' · ' + MODULE_LABEL[mod] + '（' + list.length + ' 个）')
  w('')
  w('| action | auth | legacy 兜底 | 参数 | 频控 | 可能返回的错误码 |')
  w('|---|---|---|---|---|---|')
  for (const r of list) {
    const parts = []
    if (r.params.length) {
      parts.push(r.params.map(function (n) {
        const rule = r.schema.filter(function (x) { return x.name === n })[0]
        return n + (rule && rule.required ? '*' : '')
      }).join('、'))
    }
    if (r.inline.length) {
      parts.push((r.params.length ? '内联读取 ' : '') + r.inline.join('、'))
    }
    let rateCell = '—'
    if (r.rate) {
      rateCell = c(r.rateBucket) + ' ' + r.rate.max + ' 次/' + fmtWindow(r.rate.windowMs) + (r.rate.global ? '（全局）' : '')
    }
    w('| ' + c(r.name) + ' | ' + c(r.auth) + ' | ' + (r.legacy ? '**是**' : '否') + ' | ' + (parts.length ? parts.join('；') : '—') + ' | ' + rateCell + ' | ' + r.codes.map(function (code) { return c(code) }).join(' ') + ' |')
  }
  w('')
})

w('## 5. 参数校验规则明细（' + schemaActions.length + ' 个声明了 schema 的 action）')
w('')
w('schema 是**有序数组，顺序即报错优先级** —— 必须与重构前每个 action 开头那串 if 的顺序一致，')
w('否则「同时有两个参数不对」时会报出不同的那个错。这是**有差分测试覆盖的行为**（见 TESTCASES.md 的报错优先级用例）。')
w('')
w('归一化后的值会写回 payload，handler 直接读 ctx.payload，不再自己 String()/trim()/Number() 一遍。')
w('')
schemaActions.forEach(function (r, idx) {
  w('### 5.' + (idx + 1) + ' ' + c(r.name))
  w('')
  w('声明位置：router.js；auth = ' + c(r.auth) + (r.authMsg ? '（authMsg：' + md(r.authMsg) + '）' : ''))
  w('')
  w('| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |')
  w('|---|---|---|---|---|---|')
  r.schema.forEach(function (rule, i) {
    const msgs = ruleMessages(rule).map(function (m) { return '「' + md(m) + '」' }).join('<br>')
    const code = rule.code || 'BAD_PARAM'
    w('| ' + (i + 1) + ' | ' + c(rule.name) + ' | ' + md(ruleType(rule)) + ' | ' + (rule.required ? '是' : '否') + ' | ' + md(ruleConstraint(rule)) + ' | ' + msgs + ' → ' + c(code) + ' |')
  })
  w('')
  if (r.inline.length) {
    w('除此之外，函数体内还直接读取（未纳入声明式校验）：' + r.inline.map(function (n) { return c(n) }).join('、'))
    w('')
  }
})

w('## 6. 错误码来源与统计')
w('')
w('### 6.1 归纳规则（可复现）')
w('')
w('| 来源 | 抽取方式 | 计入的码 |')
w('|---|---|---|')
w('| 中间件 auth | route.auth 档位 | NO_AUTH（非 none）/ NOT_VERIFIED（verified）/ NOT_ADMIN（admin） |')
w('| 中间件 ratelimit | route.rate 存在即计入 | TOO_FAST |')
w('| 中间件 validate | route.schema 每条规则 | rule.code，未声明时 BAD_PARAM |')
w('| handler 自身 | 函数体内 bad() / fail()，括号+引号匹配后按顶层逗号取 code | 字面量码；bad(msg) 省略码时按 errors.js#bad() 的默认值 BAD_PARAM |')
w('| 同文件助手 | 函数体内调用到的模块级函数（如 chat.js#roomOf） | 该助手抛出的码（否则 chatRoom 会漏掉 NOT_FOUND / NOT_MEMBER） |')
w('| 上游 lib/amap.js | 函数体内 amap.* 调用**不在 try 块内** | NO_AMAP_KEY / AMAP_KEY_INVALID / AMAP_FAIL / AMAP_TIMEOUT / AMAP_NET / AMAP_PARSE |')
w('| 信封兜底 | 全局 | SERVER_ERROR（任何 action 都可能，表内不重复） |')
w('')
w('### 6.2 逐 action 来源拆解')
w('')
w('| action | 中间件注入 | handler bad() | 同文件助手 | 上游 amap | 合计码数 |')
w('|---|---|---|---|---|---|')
for (const r of records) {
  const cell = function (a) { return a.length ? a.map(function (code) { return c(code) }).join(' ') : '—' }
  const n = r.prov.mw.length + r.prov.own.length + r.prov.helper.length + r.prov.upstream.length
  w('| ' + c(r.name) + ' | ' + cell(r.prov.mw) + ' | ' + cell(r.prov.own) + ' | ' + cell(r.prov.helper) + ' | ' + cell(r.prov.upstream) + ' | ' + n + ' |')
}
w('')
w('### 6.3 错误码全集（本文出现 ' + allCodes.length + ' 个）')
w('')
w(FENCE)
w(allCodes.join('  '))
w(FENCE)
w('')
w('与 errors.js 的关系：errors.js 的 TABLE 共 ' + errors.CODES.length + ' 条（规范码 CANON ' + Object.keys(errors.CANON).length + ' + 历史码 LEGACY ' + Object.keys(errors.LEGACY).length + '）。')
w('历史码**一个都不能改**：前端 utils/error.js 与页面已经在按码分支（BANNED / NOT_VERIFIED / NOT_FOUND / NO_AMAP_KEY / AMAP_KEY_INVALID），改码就是破坏兼容。')
w('新代码只用规范码；历史码用 canonical 字段标注对应关系，将来收敛时照着改。')
w('')
const unknownCodes = allCodes.filter(function (code) { return !errors.TABLE[code] })
if (unknownCodes.length) {
  w('⚠ 本文归纳出但 errors.js 表里没有的码（说明前端只会看到兜底文案）：' + unknownCodes.join('、'))
  w('')
} else {
  w('本文归纳出的 ' + allCodes.length + ' 个码**全部**在 errors.js 的码表里（脚本已核对）。')
  w('')
}

w('## 7. 生成器自检项')
w('')
w(c('node _tools/gen-report.js') + ' 在写文件前会断言下面这些；任何一条不满足就 **报错退出、不生成文件**：')
w('')
w('| 检查 | 期望 |')
w('|---|---|')
w('| action 总数 | ' + names.length + '（与 router 的期望一致） |')
w('| legacy 兜底 | 0（说明 ' + names.length + '/' + names.length + ' 全部登记进路由表，没有漏网 action 走「无鉴权 / 无校验」老路径） |')
w('| 每个 action 的错误码 | 非空（归纳不出来说明解析漂移了） |')
w('| 每个开了频控的 action | 能解析出 RATE 档位名，且阈值与该档位一致 |')
w('| 源码解析 vs 运行期 | auth / schema 对得上（防止文本解析与真实声明漂移） |')
w('| 每个 action 的 schema 规则 | 都有 name |')
w('')
w('本次运行全部通过：' + records.length + ' 个 action、' + schemaActions.length + ' 个声明式校验、' + rateActions.length + ' 个频控、'
  + records.filter(function (r) { return r.legacy }).length + ' 个 legacy 兜底、' + allCodes.length + ' 个错误码。')
w('')

fs.mkdirSync(OUT_DIR, { recursive: true })
fs.writeFileSync(OUT_FILE, L.join('\n'), { encoding: 'utf8' })

console.log('[gen-report] 已生成 ' + path.relative(ROOT, OUT_FILE))
console.log('  action 总数        : ' + records.length)
console.log('  模块分布           : ' + Object.keys(MODULE_LABEL).map(function (k) { return k + '=' + (moduleCount[k] || 0) }).join(' '))
console.log('  auth 分布          : ' + ['none', 'openid', 'user', 'verified', 'admin'].map(function (k) { return k + '=' + (authCount[k] || 0) }).join(' '))
console.log('  声明式 schema      : ' + schemaActions.length)
console.log('  开启频控           : ' + rateActions.length)
console.log('  legacy 兜底        : ' + records.filter(function (r) { return r.legacy }).length)
console.log('  错误码全集         : ' + allCodes.length)
console.log('  errors.js 码表     : ' + errors.CODES.length + '（规范 ' + Object.keys(errors.CANON).length + ' + 历史 ' + Object.keys(errors.LEGACY).length + '）')
console.log('  输出大小           : ' + fs.statSync(OUT_FILE).size + ' bytes')
