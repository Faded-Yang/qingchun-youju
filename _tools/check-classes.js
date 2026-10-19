// =============================================================
// check-classes.js —— wxml 里用到的静态 class 必须能在某处找到样式定义
//
// 为什么需要它：
//   wxml 里写了一个没人定义的 class，微信编译不报错、node --check 也管不着，
//   运行时就是「静默无样式」。历史上这个项目出过两类事故：
//     · 重写 styles/base.wxss 时整块 .i-* 被覆盖 → 全 app 图标变实心灰方块
//     · 组件内 class 与根节点 variant 修饰类重名 → 整行被压成 128rpx、文字被裁
//   这两类错误只有截图能发现，所以必须有机械门禁。
//
// 覆盖范围（不再只查 profile-edit / admin 两个页面）：
//   pages/*（14 页）、blocks/*（7）、components/*（每个目录一个）、custom-tab-bar
//   （2026-10 现状是 24 个 wxml；组件增删后自动跟随，不用改脚本）
//
// 判定：一个 wxml 用到的 static class 必须能在下面三个来源里找到
//   1. 自己的同名 wxss
//   2. styles/tokens.wxss + styles/base.wxss + styles/components.wxss
//      （app.wxss 全量 @import；本项目所有 block/组件 json 都写了
//        styleIsolation: apply-shared，所以全局类在组件内部同样有效）
//   3. 被它 usingComponents 引用的 blocks/组件 wxss（递归一层层展开）
//      主要用途：页面 extClass="xxx" 把类名交给子组件根节点，那个类通常写在页面
//      自己的 wxss 里，但也可能落在子组件 wxss（apply-shared 下双向可见）。
//
// 模板拼接产生的伪类怎么处理（这是旧脚本最大的误报来源，重点说明）：
//   class="li-v-{{variant}}"                         → 前缀 li-v-，要求存在任意 .li-v-* 定义
//   class="{{item.cat ? 'cat-' + item.cat : 'cat-all'}}"
//                                                    → 前缀 cat- + 静态类 cat-all
//   class="{{a ? 'chip-on' : ''}}"                    → 静态类 chip-on
//   class="i {{icon}}"                                → 全动态，无法静态判定（单独统计，不报错）
//   关键点：只把「三元/||/&& 的输出分支」和「+ 拼接里的字符串字面量」当作类名候选；
//   条件表达式里的 'all' / 'school' 这类比较值**不算**类名（旧脚本没区分，会误报）。
//
// 白名单：每条必须写「为什么它可以没有定义」。没有理由的白名单等于把检查关掉。
//
// 局限（别指望它全对）：
//   · 只做属性级浅扫描，不建 DOM 树，不判断元素是否真的渲染
//   · 不解析 wxss 的层叠 / 优先级 / 作用域，@media 里的定义也算定义
//   · 前缀模式只验证「存在某个 .prefix-* 定义」，不验证具体取值
//     （取值来自 JS 的 variant/cat/tone，静态查不到，那类错误只能靠 review + 截图）
//   · 动态类（{{icon}}、{{extClass}}）无法静态验证
//
// 退出码：0 全部有定义；1 有未定义；2 工具本身跑不起来（目录/全局样式缺失）
// 环境变量 MP1_ROOT：仅用于自测时把小程序复制到临时目录注入缺陷，平时不要设
// =============================================================
'use strict'

const fs = require('fs')
const path = require('path')

const MP1 = process.env.MP1_ROOT || path.resolve(__dirname, '..', 'miniprogram-1')

// 全局样式（顺序与 app.wxss 的 @import 一致，实际只取并集）
const GLOBAL_WXSS = ['styles/tokens.wxss', 'styles/base.wxss', 'styles/components.wxss']

// 白名单：class 名 → 为什么它可以没有 CSS 定义。
// 允许白名单，但每一条都要能解释给下一个人听；加条目时把「出处/原因」写进去。
const WHITELIST = {
  // hover-class 的特殊值：微信内建「不启用按下态」，不是 CSS 类名
  none: 'hover-class 的内建特殊值，意为「不启用 hover 效果」，不是 CSS 类'
}

// wxml 里出现的 class 类属性（class 本身 + 3 个接收类名的属性）
// extClass 不是微信内建属性，是本项目 block 的约定：把附加类名透传到组件根节点。
const CLASS_ATTRS = ['class', 'hover-class', 'placeholder-class', 'extClass']

// ---------------- wxss 解析 ----------------

function stripCssComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '')
}

// 取一份 wxss 里定义过的所有 class（只从「选择器」里取，避免把 CSS 变量/URL/注释算进来）
function cssClassDefs(src) {
  // @import 行不是选择器；留着会让 "tokens.wxss" 里的 ".wxss" 被当成类名
  const s = stripCssComments(src).replace(/@import[^;]*;/g, '')
  const set = new Set()
  let i = 0
  while (i < s.length) {
    const open = s.indexOf('{', i)
    if (open < 0) break
    // 选择器 = 上一个 } 之后到 { 之前。这样 .btn.ad-cancel 这种复合选择器里的
    // 两个类都能取到（旧版用「前面必须是空白」的写法会漏掉 .ad-cancel）
    const prevClose = s.lastIndexOf('}', open)
    const sel = s.slice(prevClose + 1, open)
    const re = /\.(-?[_a-zA-Z][\w-]*)/g
    let m
    while ((m = re.exec(sel))) set.add(m[1])
    i = open + 1
  }
  return set
}

// ---------------- 模板表达式解析 ----------------
// 目标：给 {{...}} 求「可能的输出文本」，动态部分记成 DYN。
// 只实现 wxml 里实际会出现的子集：字符串字面量、标识符/成员、三元、|| && ??、+ 拼接、
// 括号、比较运算。看不懂的一律当 DYN，宁可漏报也不误报（这条检查的误报成本很高）。

const DYN = { t: 'd' }
const MAX_ALT = 32 // 候选组合上限，超过就直接当动态，防止表达式爆炸

function tokenizeExpr(expr) {
  const toks = []
  let i = 0
  while (i < expr.length) {
    const c = expr[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === '"' || c === "'") {
      const q = c
      let j = i + 1
      let s = ''
      while (j < expr.length && expr[j] !== q) {
        if (expr[j] === '\\' && j + 1 < expr.length) { s += expr[j + 1]; j += 2 }
        else { s += expr[j]; j++ }
      }
      toks.push({ t: 'str', v: s })
      i = j + 1
      continue
    }
    if (/[0-9]/.test(c)) {
      let j = i
      while (j < expr.length && /[0-9.]/.test(expr[j])) j++
      toks.push({ t: 'num', v: expr.slice(i, j) })
      i = j
      continue
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i
      while (j < expr.length && /[A-Za-z0-9_$]/.test(expr[j])) j++
      toks.push({ t: 'id', v: expr.slice(i, j) })
      i = j
      continue
    }
    const ops = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||', '??']
    const hit = ops.find((o) => expr.startsWith(o, i))
    if (hit) { toks.push({ t: 'op', v: hit }); i += hit.length; continue }
    if ('+-*/%?:()[],.!<>='.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue }
    i++ // 其它字符直接忽略（不让它打断解析）
  }
  return toks
}

function findTopLevel(toks, pred) {
  let depth = 0
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]
    if (t.t === 'op' && (t.v === '(' || t.v === '[')) depth++
    else if (t.t === 'op' && (t.v === ')' || t.v === ']')) depth--
    else if (depth === 0 && pred(t, i)) return i
  }
  return -1
}

function splitTopLevelBy(toks, op) {
  const parts = []
  let cur = []
  let depth = 0
  for (const t of toks) {
    if (t.t === 'op' && (t.v === '(' || t.v === '[')) depth++
    else if (t.t === 'op' && (t.v === ')' || t.v === ']')) depth--
    if (depth === 0 && t.t === 'op' && t.v === op) { parts.push(cur); cur = []; continue }
    cur.push(t)
  }
  parts.push(cur)
  return parts
}

function unionAlts(list) {
  const out = []
  for (const a of list) for (const x of a) out.push(x)
  return out.length > MAX_ALT ? [[DYN]] : out
}

// 解析表达式，返回「候选序列」数组；每个候选是一串片段 [{t:'s',v:文本} | DYN]
function parseOutput(toks) {
  if (!toks.length) return [[{ t: 's', v: '' }]]

  // 顶层三元：只取两个分支，条件部分完全丢弃（条件里的 'all' 不是类名）
  const q = findTopLevel(toks, (t) => t.t === 'op' && t.v === '?')
  if (q >= 0) {
    let depth = 0
    let nested = 0
    let colon = -1
    for (let i = q + 1; i < toks.length; i++) {
      const t = toks[i]
      if (t.t === 'op' && (t.v === '(' || t.v === '[')) depth++
      else if (t.t === 'op' && (t.v === ')' || t.v === ']')) depth--
      else if (depth === 0 && t.t === 'op' && t.v === '?') nested++
      else if (depth === 0 && t.t === 'op' && t.v === ':') {
        if (nested === 0) { colon = i; break }
        nested--
      }
    }
    if (colon < 0) return [[DYN]]
    return unionAlts([parseOutput(toks.slice(q + 1, colon)), parseOutput(toks.slice(colon + 1))])
  }

  // || / && / ??：输出可能是任一侧（falsy 侧渲染为空字符串）
  for (const op of ['||', '&&', '??']) {
    const parts = splitTopLevelBy(toks, op)
    if (parts.length > 1) return unionAlts(parts.map(parseOutput))
  }

  // 比较运算的输出是 boolean，不会变成类名
  if (findTopLevel(toks, (t) => t.t === 'op' && ['==', '===', '!=', '!==', '<', '>', '<=', '>='].includes(t.v)) >= 0) return [[DYN]]

  return parseConcat(toks)
}

function parseConcat(toks) {
  const parts = splitTopLevelBy(toks, '+')
  if (parts.length === 1) return parseUnary(toks)
  let alts = [[]]
  for (const p of parts) {
    const sub = parseUnary(p)
    const next = []
    for (const a of alts) for (const b of sub) next.push(a.concat(b))
    if (next.length > MAX_ALT) return [[DYN]]
    alts = next
  }
  return alts
}

function parseUnary(toks) {
  if (!toks.length) return [[{ t: 's', v: '' }]]
  const t0 = toks[0]
  if (t0.t === 'str' && toks.length === 1) return [[{ t: 's', v: t0.v }]]
  if (t0.t === 'op' && t0.v === '(' && toks[toks.length - 1].t === 'op' && toks[toks.length - 1].v === ')') {
    return parseOutput(toks.slice(1, -1))
  }
  return [[DYN]]
}

// ---------------- class 属性 → 类名候选 ----------------

const MARK = '\u0001' // 动态片段占位符（不会出现在任何真实类名里）

// 把一个 class 属性值拆成 token；每个 token 是若干候选（每个候选是片段数组）
function parseClassValue(value) {
  const tokens = []
  let alts = [[]]

  const pushText = (ch) => {
    alts = alts.map((segs) => {
      const last = segs[segs.length - 1]
      if (last && last.t === 's') return segs.slice(0, -1).concat([{ t: 's', v: last.v + ch }])
      return segs.concat([{ t: 's', v: ch }])
    })
  }
  const finishToken = () => {
    if (alts.some((s) => s.length)) tokens.push(alts)
    alts = [[]]
  }

  let i = 0
  while (i < value.length) {
    const c = value[i]
    if (c === '{' && value[i + 1] === '{') {
      // 找配对的 }}（跳过字符串里的括号）
      let j = i + 2
      let depth = 1
      let quote = null
      while (j < value.length) {
        const ch = value[j]
        if (quote) {
          if (ch === '\\') j += 2
          else { if (ch === quote) quote = null; j++ }
          continue
        }
        if (ch === '"' || ch === "'") { quote = ch; j++; continue }
        if (ch === '{' && value[j + 1] === '{') { depth++; j += 2; continue }
        if (ch === '}' && value[j + 1] === '}') { depth--; j += 2; if (!depth) break; continue }
        j++
      }
      const expr = value.slice(i + 2, Math.max(i + 2, j - 2))
      const exprAlts = parseOutput(tokenizeExpr(expr))
      const next = []
      for (const a of alts) for (const b of exprAlts) next.push(a.concat(b))
      alts = next.length > MAX_ALT ? [[DYN]] : next
      i = j
      continue
    }
    if (/\s/.test(c)) { finishToken(); i++; continue }
    pushText(c)
    i++
  }
  finishToken()
  return tokens
}

// 一个 token 的所有候选 → 字符串（动态用 MARK 表示），再按空白切分
// （三元分支里的字面量可能是 't-title-2 sh-big-title'，带空格，必须再切）
function tokenTexts(token) {
  const out = []
  for (const segs of token) {
    let s = ''
    for (const seg of segs) s += seg.t === 's' ? seg.v : MARK
    for (const piece of s.split(/\s+/)) if (piece) out.push(piece)
  }
  return out
}

// ---------------- 工程结构 ----------------

function readMaybe(p) {
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null
}

// 列出所有要检查的目标（wxml 基名，不含扩展名）
function listTargets() {
  const targets = []
  const pushDirOf = (dir, relPrefix, files, kind) => {
    const base = relPrefix + '/' + files
    if (!fs.existsSync(path.join(MP1, base + '.wxml'))) {
      // 目录里一个 js/json/wxml 都没有 → 不是页面/组件目录（例如放公共脚本的目录），静默跳过；
      // 有 js/json 却没有 wxml 才是真的缺文件。
      const looksLikeTarget = fs.existsSync(dir) && fs.readdirSync(dir).some((f) => /\.(js|json|wxml)$/.test(f))
      if (looksLikeTarget) {
        console.error('!! 缺少 wxml：' + base + '.wxml（目录里有 js/json 却没有 wxml）')
        process.exitCode = 2
      }
      return
    }
    targets.push({ base: base, kind: kind })
  }

  const pagesDir = path.join(MP1, 'pages')
  for (const d of fs.readdirSync(pagesDir)) {
    if (!fs.statSync(path.join(pagesDir, d)).isDirectory()) continue
    pushDirOf(path.join(pagesDir, d), 'pages/' + d, d, 'page')
  }

  const blocksDir = path.join(MP1, 'blocks')
  for (const d of fs.readdirSync(blocksDir)) {
    if (!fs.statSync(path.join(blocksDir, d)).isDirectory()) continue
    pushDirOf(path.join(blocksDir, d), 'blocks/' + d, 'index', 'block')
  }

  const compsDir = path.join(MP1, 'components')
  for (const d of fs.readdirSync(compsDir)) {
    if (!fs.statSync(path.join(compsDir, d)).isDirectory()) continue
    const idx = 'components/' + d + '/index'
    const named = 'components/' + d + '/' + d
    const base = fs.existsSync(path.join(MP1, idx + '.wxml')) ? idx : named
    pushDirOf(path.join(compsDir, d), 'components/' + d, path.posix.basename(base), 'component')
  }

  pushDirOf(path.join(MP1, 'custom-tab-bar'), 'custom-tab-bar', 'index', 'tabbar')
  return targets
}

// usingComponents 里的路径 → 工程内相对基名（不含扩展名）
function componentBases(base) {
  const jsonFile = path.join(MP1, base + '.json')
  const raw = readMaybe(jsonFile)
  if (!raw) return []
  let obj
  try {
    obj = JSON.parse(raw)
  } catch (e) {
    console.error('!! JSON 解析失败：' + base + '.json — ' + e.message)
    process.exitCode = 2
    return []
  }
  const uc = obj.usingComponents || {}
  const out = []
  for (const key of Object.keys(uc)) {
    let p = String(uc[key])
    if (/^[a-z]+:\/\//i.test(p) && !/^\//.test(p)) continue // plugin:// 等外部组件，跳过
    p = p.replace(/\.(js|json|wxml|wxss)$/, '')
    if (p.startsWith('/')) out.push(p.slice(1))
    else out.push(path.posix.normalize(path.posix.join(path.posix.dirname(base), p)))
  }
  return out
}

// 该目标的样式隔离方式。页面永远能吃到 app.wxss；组件默认 isolated，
// 本项目用 json 里的 styleIsolation: apply-shared 显式打开全局样式。
function seesGlobalStyles(base, kind) {
  if (kind === 'page') return true
  const raw = readMaybe(path.join(MP1, base + '.json'))
  if (!raw) return false
  let obj
  try { obj = JSON.parse(raw) } catch (e) { return false }
  return obj.styleIsolation === 'apply-shared' || obj.styleIsolation === 'shared'
}

// ---------------- 主流程 ----------------

function lineOf(src, index) {
  let n = 1
  for (let i = 0; i < index && i < src.length; i++) if (src[i] === '\n') n++
  return n
}

function main() {
  console.log('=== check-classes：wxml 静态 class 是否都有样式定义 ===')
  console.log('小程序目录：' + MP1)

  const globalSet = new Set()
  for (const f of GLOBAL_WXSS) {
    const raw = readMaybe(path.join(MP1, f))
    if (raw == null) {
      console.error('!! 缺少全局样式：' + f + '（app.wxss 会 @import 它，缺失时下面的判定没有意义）')
      process.exitCode = 2
      return
    }
    const n = cssClassDefs(raw)
    for (const c of n) globalSet.add(c)
    console.log('全局样式 ' + f + '：' + n.size + ' 个 class')
  }

  const targets = listTargets()
  if (process.exitCode === 2) {
    console.error('!! 目标枚举失败，停止检查')
    return
  }
  const counts = { page: 0, block: 0, component: 0, tabbar: 0 }
  for (const t of targets) counts[t.kind]++
  console.log('目标：' + counts.page + ' 页 + ' + counts.block + ' blocks + ' + counts.component + ' 组件 + ' + counts.tabbar + ' custom-tab-bar = ' + targets.length + ' 个 wxml')
  console.log('')

  const failures = []
  let totalStatic = 0
  let totalPrefix = 0
  let totalDynamic = 0

  for (const t of targets) {
    const base = t.base
    const wxml = readMaybe(path.join(MP1, base + '.wxml'))
    if (wxml == null) {
      // listTargets 已报过，这里只是防御
      failures.push(base + '：wxml 不存在')
      continue
    }
    const own = new Set(cssClassDefs(readMaybe(path.join(MP1, base + '.wxss')) || ''))

    // 被引用组件的 wxss（递归展开，visited 防环）
    const refSet = new Set()
    const seen = new Set([base])
    const queue = componentBases(base)
    while (queue.length) {
      const c = queue.shift()
      if (seen.has(c)) continue
      seen.add(c)
      const css = readMaybe(path.join(MP1, c + '.wxss'))
      if (css) for (const x of cssClassDefs(css)) refSet.add(x)
      queue.push(...componentBases(c))
    }

    const avail = new Set(own)
    if (seesGlobalStyles(base, t.kind)) for (const c of globalSet) avail.add(c)
    for (const c of refSet) avail.add(c)

    // 去注释但保留换行：行号必须对着原始 wxml 算（直接删注释会让后面的行号整体偏移）
    const src = wxml.replace(/<!--[\s\S]*?-->/g, (s) => s.replace(/[^\n]/g, ' '))
    const staticUsages = new Map() // class -> {line, attr}
    const prefixUsages = new Map() // prefix -> {line, attr}
    const dynamicTokens = new Set()
    const warnings = []

    for (const attr of CLASS_ATTRS) {
      const attrRe = new RegExp('(^|[\\s<])' + attr + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'g')
      let m
      while ((m = attrRe.exec(src))) {
        const raw = m[3] !== undefined ? m[3] : m[4]
        // m[0] 开头的那个空白是上一行行尾的换行，行号要算到属性名本身
        const line = lineOf(src, m.index + m[1].length)
        for (const token of parseClassValue(raw)) {
          for (const piece of tokenTexts(token)) {
            if (!piece.includes(MARK)) {
              // 纯静态类名
              if (!/^-?[_a-zA-Z][\w-]*$/.test(piece)) {
                warnings.push('无法识别的 class token "' + piece + '"（第 ' + line + ' 行 ' + attr + '）')
                continue
              }
              if (!staticUsages.has(piece)) staticUsages.set(piece, { line: line, attr: attr })
              continue
            }
            // 含动态片段的 token：只有「前缀以 - 结尾」的才有把握判（li-v-、cat-、msg-tone-）
            const prefix = piece.split(MARK)[0]
            if (prefix.length >= 2 && prefix.endsWith('-')) {
              if (!prefixUsages.has(prefix)) prefixUsages.set(prefix, { line: line, attr: attr })
            } else {
              dynamicTokens.add(piece.split(MARK).join('✳'))
            }
          }
        }
      }
    }

    const unknownStatic = []
    const unknownPrefix = []
    const whitelisted = []
    let refOnly = 0
    for (const [name, info] of staticUsages) {
      if (WHITELIST[name]) { whitelisted.push(name + '（' + WHITELIST[name] + '）'); continue }
      if (own.has(name) || (seesGlobalStyles(base, t.kind) && globalSet.has(name))) continue
      if (refSet.has(name)) { refOnly++; continue }
      unknownStatic.push({ name: name, line: info.line, attr: info.attr })
    }
    for (const [prefix, info] of prefixUsages) {
      let hit = false
      for (const c of avail) if (c.startsWith(prefix)) { hit = true; break }
      if (!hit) unknownPrefix.push({ prefix: prefix, line: info.line, attr: info.attr })
    }

    totalStatic += staticUsages.size
    totalPrefix += prefixUsages.size
    totalDynamic += dynamicTokens.size

    const unknown = unknownStatic.length + unknownPrefix.length
    let line = '[' + base + '] 静态 class ' + staticUsages.size + ' / 前缀模板 ' + prefixUsages.size + ' / 全动态 ' + dynamicTokens.size
    if (whitelisted.length) line += ' / 白名单 ' + whitelisted.length
    if (unknown) {
      line += '  ❌ ' + unknown + ' 处未定义'
      failures.push({ base: base, unknownStatic: unknownStatic, unknownPrefix: unknownPrefix })
    } else {
      line += '  ✅'
    }
    console.log(line)
    if (refOnly) console.log('  ⚠ 有 ' + refOnly + ' 个 class 只在「被引用组件的 wxss」里定义 —— 组件样式不会反向作用到页面节点，建议确认')
    for (const w of warnings) console.log('  ⚠ ' + w)
    for (const item of whitelisted) console.log('  · 白名单跳过：' + item)
    for (const u of unknownStatic) console.log('  ✗ ' + u.name + '（第 ' + u.line + ' 行 ' + u.attr + '）—— 页面 wxss / 全局样式 / 被引用组件 wxss 里都没有 .' + u.name)
    for (const u of unknownPrefix) console.log('  ✗ 前缀 ' + u.prefix + '*（第 ' + u.line + ' 行 ' + u.attr + '）—— 没有任何 .' + u.prefix + '* 定义，模板拼出来的类会全部静默无样式')
  }

  console.log('')
  console.log('=== 汇总 ===')
  console.log('检查 ' + targets.length + ' 个 wxml：' + totalStatic + ' 个静态 class、' + totalPrefix + ' 个前缀模板、' + totalDynamic + ' 个全动态 token（无法静态判定）')
  if (!failures.length) {
    console.log('结果：PASS —— 所有静态 class / 前缀模板都有样式定义')
    return
  }
  console.log('结果：FAIL —— ' + failures.length + ' 个文件有未定义类')
  let n = 0
  for (const f of failures) {
    for (const u of f.unknownStatic) { n++; console.log('  ✗ ' + f.base + ' :: ' + u.name + '（第 ' + u.line + ' 行 ' + u.attr + '）') }
    for (const u of f.unknownPrefix) { n++; console.log('  ✗ ' + f.base + ' :: ' + u.prefix + '*（第 ' + u.line + ' 行 ' + u.attr + '）') }
  }
  console.log('未定义合计 ' + n + ' 处')
  process.exitCode = 1
}

try {
  main()
} catch (e) {
  console.error('!! check-classes 自身异常：' + (e && e.stack ? e.stack : e))
  process.exitCode = 2
}
