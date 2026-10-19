// =============================================================
// check-wxml.js —— wxml 的四类「编译能过、运行时才炸 / 只有截图才发现」检查
//
//   a) 事件绑定：bindtap / catchtap / bindconfirm / bind:tap ... 的处理函数
//      必须在同名 .js 里真实存在（页面 = Page({...}) 顶层方法，组件 = methods 里的方法）。
//      事故形态：改 wxml 时改了事件名、或删了 JS 方法，点击毫无反应、控制台只一句
//      "Component ... does not have a method ..."，用户看到的是「按钮坏了」。
//   b) 组件路径：每个 json 的 usingComponents 指向的 .js/.wxml/.json 必须存在。
//      事故形态：移动组件目录后漏改 json，页面白屏 / 报 "usingComponents ... not found"。
//   c) 图标类：wxml 里用到的每个 i-* 必须在 styles/base.wxss（tabBar 还允许
//      custom-tab-bar/index.wxss）里有定义，且规则里真的带 mask-image。
//      事故形态（本项目真实发生过）：重写 base.wxss 时整块 .i-* 被覆盖，
//      于是 .i 只剩 background-color，全 app 图标变成实心灰方块；
//      只查「有没有 .i-xxx 这个选择器」不够 —— 规则在但没 mask 一样是灰方块，所以
//      这里连 mask-image 一起查。
//   d) --md- 残留：pages 与 components 的 wxss 里不允许再出现 --md-* 变量
//      （v4 是纯 Apple token，--md- 是上一版 Material 的遗留）。
//      迁移进行中时这里会红，属于如实报告，不是工具坏了。
//
// 局限（别指望它全对）：
//   · 不执行 JS，不跟踪 setData / 动态改绑（wxml 里动态事件名会打 ⚠ 而不是报错）
//   · 不解析 behaviors / require 进来的方法（本项目没有 behaviors；有的话会提示「可能漏判」）
//   · 不解析 wxss 的层叠，只认「规则里出现过 mask-image」
//   · 图标若来自 {{icon}} 这种变量，静态查不到（会统计并提示，但不报错）
//   · wxml 里任何引号内的 "i-xxx" 字符串都会被当成图标引用（包括 data-* 传值）；
//     如果以后有 i- 开头的非图标字符串，请在那里改成别的命名，别加白名单糊过去
//   · 只看本工程目录，不跟 npm / plugin:// 外部组件
//
// 退出码：0 通过；1 有失败项；2 工具本身跑不起来
// 环境变量 MP1_ROOT：仅用于自测时把小程序复制到临时目录注入缺陷，平时不要设
// =============================================================
'use strict'

const fs = require('fs')
const path = require('path')

const MP1 = process.env.MP1_ROOT || path.resolve(__dirname, '..', 'miniprogram-1')

// 反引号字符（模板字符串的定界符）。写成 charCode 是为了本文件自身不出现裸反引号，
// 免得以后用模板字符串包裹它时出问题。
const BT = String.fromCharCode(96)

// 图标定义所在文件（c 项）：页面/组件查 base.wxss；custom-tab-bar 额外允许自己的 wxss
const ICON_WXSS = 'styles/base.wxss'
const TABBAR_WXSS = 'custom-tab-bar/index.wxss'

// 只负责尺寸、本来就没有 mask 的图标类（base.wxss 里是 .i-s / .i-l / .i-xl）
const ICON_SIZE_ONLY = new Set(['i-s', 'i-l', 'i-xl'])

let failures = { a: 0, b: 0, c: 0, d: 0 }
let fatal = false

// ---------------- 基础工具 ----------------

function readMaybe(p) {
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null
}

function lineOf(src, index) {
  let n = 1
  for (let i = 0; i < index && i < src.length; i++) if (src[i] === '\n') n++
  return n
}

// 把注释抹成空格（保留换行），让后续正则不会把注释里的内容当代码
function stripWxmlComments(src) {
  return src.replace(/<!--[\s\S]*?-->/g, (s) => s.replace(/[^\n]/g, ' '))
}

// 目标枚举：与另外两个脚本保持一致
function listTargets() {
  const targets = []
  const add = (base, kind) => {
    if (!fs.existsSync(path.join(MP1, base + '.wxml'))) {
      // 目录里一个 js/json/wxml 都没有 → 不是页面/组件目录，静默跳过；
      // 有 js/json 却没有 wxml 才是真的缺文件。
      const dir = path.dirname(path.join(MP1, base))
      const looksLikeTarget = fs.existsSync(dir) && fs.readdirSync(dir).some((f) => /\.(js|json|wxml)$/.test(f))
      if (looksLikeTarget) {
        console.error('!! 缺少 wxml：' + base + '.wxml（目录里有 js/json 却没有 wxml）')
        fatal = true
      }
      return
    }
    targets.push({ base: base, kind: kind })
  }

  const pagesDir = path.join(MP1, 'pages')
  if (fs.existsSync(pagesDir)) {
    for (const d of fs.readdirSync(pagesDir)) {
      if (fs.statSync(path.join(pagesDir, d)).isDirectory()) add('pages/' + d + '/' + d, 'page')
    }
  }
  const blocksDir = path.join(MP1, 'blocks')
  if (fs.existsSync(blocksDir)) {
    for (const d of fs.readdirSync(blocksDir)) {
      if (fs.statSync(path.join(blocksDir, d)).isDirectory()) add('blocks/' + d + '/index', 'block')
    }
  }
  const compsDir = path.join(MP1, 'components')
  if (fs.existsSync(compsDir)) {
    for (const d of fs.readdirSync(compsDir)) {
      if (!fs.statSync(path.join(compsDir, d)).isDirectory()) continue
      const idx = 'components/' + d + '/index'
      const named = 'components/' + d + '/' + d
      add(fs.existsSync(path.join(MP1, idx + '.wxml')) ? idx : named, 'component')
    }
  }
  add('custom-tab-bar/index', 'tabbar')
  return targets
}

// 把 wxml 里的 class 属性值拆成静态 token（{{...}} 整体替换成空格）
// 注意：这里只服务图标检查，不做 check-classes 那种完整的表达式求值
function classAttrValues(scanSrc) {
  const out = []
  const re = /(^|[\s<])(class|hover-class|placeholder-class|extClass)\s*=\s*("([^"]*)"|'([^']*)')/g
  let m
  while ((m = re.exec(scanSrc))) {
    out.push({ attr: m[2], value: m[4] !== undefined ? m[4] : m[5], index: m.index + m[1].length })
  }
  return out
}

// ---------------- a) 事件绑定 ----------------
// 需要一个「够用」的 JS 解析器：遮蔽字符串/注释 → 配对大括号 → 按顶层逗号切属性。
// 不追求完整语法，只求在 CommonJS + Page/Component 对象字面量这个约定下可靠。

function maskJs(src) {
  const out = src.split('')
  let i = 0
  let quote = null
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' ' }
  while (i < src.length) {
    const c = src[i]
    if (quote) {
      if (c === '\\') { blank(i, Math.min(i + 2, src.length)); i += 2; continue }
      if (c === quote) { out[i] = ' '; quote = null; i++; continue }
      blank(i, i + 1); i++; continue
    }
    if (c === "'" || c === '"' || c === BT) { quote = c; out[i] = ' '; i++; continue }
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); const end = e < 0 ? src.length : e; blank(i, end); i = end; continue }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? src.length : e + 2; blank(i, end); i = end; continue }
    i++
  }
  return out.join('')
}

function matchBrace(masked, openIdx) {
  let depth = 0
  for (let i = openIdx; i < masked.length; i++) {
    const c = masked[i]
    if (c === '{') depth++
    else if (c === '}') { depth--; if (!depth) return i }
  }
  return -1
}

// 按顶层逗号切段；返回 [start, end) 区间
function topSegments(masked, start, end) {
  const segs = []
  let s = start
  let depth = 0
  for (let i = start; i < end; i++) {
    const c = masked[i]
    if (c === '{' || c === '(' || c === '[') depth++
    else if (c === '}' || c === ')' || c === ']') depth--
    else if (c === ',' && depth === 0) { segs.push([s, i]); s = i + 1 }
  }
  segs.push([s, end])
  return segs
}

// 取对象字面量里顶层的属性名（支持 onTap() {}、name: function、'quoted': ...）
function extractKeys(src, masked, bodyStart) {
  const bodyEnd = matchBrace(masked, bodyStart)
  const keys = new Map()
  if (bodyEnd < 0) return { keys: keys, bodyEnd: bodyEnd }
  for (const seg of topSegments(masked, bodyStart + 1, bodyEnd)) {
    const a = seg[0]
    const b = seg[1]
    const ms = masked.slice(a, b)
    const os = src.slice(a, b)
    const m1 = /^\s*(?:async\s+)?(?:get\s+|set\s+)?([A-Za-z_$][\w$]*)\s*[:(]/.exec(ms)
    if (m1) { if (!keys.has(m1[1])) keys.set(m1[1], { start: a, end: b }); continue }
    const m2 = /^\s*(?:'([^']+)'|"([^"]+)")\s*:/.exec(os)
    if (m2) { const k = m2[1] || m2[2]; if (!keys.has(k)) keys.set(k, { start: a, end: b }) }
  }
  return { keys: keys, bodyEnd: bodyEnd }
}

// 从 .js 里拿「wxml 能绑定的方法名集合」
function handlersOfJs(jsRel) {
  const src = readMaybe(path.join(MP1, jsRel))
  if (src == null) return { kind: null, methods: new Set(), notes: ['同名 .js 不存在'] }
  const masked = maskJs(src)
  const cm = /\b(Page|Component)\s*\(\s*\{/.exec(masked)
  if (!cm) {
    return { kind: null, methods: new Set(), notes: ['没有找到 Page({...}) / Component({...}) 调用'] }
  }
  const kind = cm[1]
  const bodyStart = masked.indexOf('{', cm.index + cm[0].length - 1)
  const top = extractKeys(src, masked, bodyStart)
  const methods = new Set()
  const notes = []

  if (kind === 'Page') {
    // 页面的事件处理函数就是 Page 的顶层方法；data/lifetimes 等也在里面，
    // 但「多算」只会让检查变松、不会误报，所以全收。
    for (const k of top.keys.keys()) methods.add(k)
    if (masked.slice(bodyStart, top.bodyEnd).includes('...')) notes.push('Page 顶层有 ... 展开，可能有方法没解析到')
  } else {
    const mb = findObjectBlock(masked, top.keys, 'methods')
    if (mb < 0) {
      notes.push('Component 里没有 methods 块')
    } else {
      const inner = extractKeys(src, masked, mb)
      for (const k of inner.keys.keys()) methods.add(k)
      if (masked.slice(mb, inner.bodyEnd).includes('...')) notes.push('methods 里有 ... 展开，可能有方法没解析到（behaviors / 混入）')
    }
  }
  return { kind: kind, methods: methods, notes: notes }
}

// 在某个顶层属性的区间里找它的对象字面量 {（methods: {...}）
function findObjectBlock(masked, keys, name) {
  const hit = keys.get(name)
  if (!hit) return -1
  for (let i = hit.start; i < hit.end; i++) if (masked[i] === '{') return i
  return -1
}

// 事件属性：bindtap / bind:tap / catchtap / catch:tap / capture-bind:tap / capture-catch:tap / mut-bind:tap
const BIND_RE = /(^|[\s<])((?:capture-)?bind|capture-catch|catch|mut-bind)(:?)([a-zA-Z][\w-]*)\s*=\s*("([^"]*)"|'([^']*)')/g

function checkBindings(target) {
  const raw = readMaybe(path.join(MP1, target.base + '.wxml'))
  if (raw == null) return { total: 0, errors: [], notes: ['wxml 不存在'] }
  const src = stripWxmlComments(raw)
  const jsRel = target.base + '.js'
  const handlers = handlersOfJs(jsRel)
  const errors = []
  const notes = handlers.notes.slice()
  let total = 0
  let dynamic = 0

  BIND_RE.lastIndex = 0
  let m
  while ((m = BIND_RE.exec(src))) {
    total++
    const attrName = m[2] + m[3] + m[4]
    const rawVal = (m[6] !== undefined ? m[6] : m[7]).trim()
    const line = lineOf(src, m.index + m[1].length)

    if (!rawVal) { errors.push({ line: line, msg: attrName + ' 的处理函数是空的' }); continue }
    if (/\{\{/.test(rawVal)) { dynamic++; continue } // 动态事件名无法静态解析
    if (!/^[A-Za-z_$][\w$]*$/.test(rawVal)) {
      notes.push('第 ' + line + ' 行 ' + attrName + '="' + rawVal + '" 不是简单方法名，跳过')
      continue
    }
    if (!handlers.methods.has(rawVal)) {
      errors.push({
        line: line,
        msg: attrName + '="' + rawVal + '" —— ' + (handlers.kind === 'Component' ? 'Component 的 methods' : 'Page 对象') + ' 里没有这个方法'
      })
    }
  }
  if (dynamic) notes.push('有 ' + dynamic + ' 处动态事件名（含 {{}}），静态查不到')
  return { total: total, errors: errors, notes: notes }
}

// ---------------- b) 组件路径 ----------------

function resolveComponentPath(jsonRel, p) {
  const clean = String(p).replace(/\.(js|json|wxml|wxss)$/, '')
  if (clean.startsWith('/')) return clean.slice(1)
  return path.posix.normalize(path.posix.join(path.posix.dirname(jsonRel), clean))
}

function checkUsingComponents(targets) {
  const rows = []
  let bad = 0

  const allJson = []
  // app.json 的全局 usingComponents（当前没有，但以后加了也要查）
  allJson.push({ rel: 'app.json', kind: 'app' })
  for (const t of targets) allJson.push({ rel: t.base + '.json', kind: t.kind })

  for (const item of allJson) {
    const raw = readMaybe(path.join(MP1, item.rel))
    if (raw == null) {
      if (item.kind !== 'app') { rows.push({ rel: item.rel, level: 'error', msg: 'json 不存在' }); bad++ }
      continue
    }
    let obj
    try {
      obj = JSON.parse(raw)
    } catch (e) {
      rows.push({ rel: item.rel, level: 'error', msg: 'JSON 解析失败：' + e.message })
      bad++
      continue
    }

    // 组件自身必须是 component: true（否则微信不会按自定义组件加载）
    if (item.kind !== 'app' && item.kind !== 'page') {
      if (obj.component !== true) {
        rows.push({ rel: item.rel, level: 'error', msg: '缺少 "component": true（否则不会被当作自定义组件）' })
        bad++
      }
    }

    const uc = obj.usingComponents
    if (!uc) continue
    for (const name of Object.keys(uc)) {
      const p = String(uc[name])
      if (/^[a-z]+:\/\//i.test(p) && !p.startsWith('/')) {
        rows.push({ rel: item.rel, level: 'note', msg: '跳过外部组件 ' + name + ' = ' + p })
        continue
      }
      if (!p.startsWith('/') && !p.startsWith('./') && !p.startsWith('../')) {
        rows.push({ rel: item.rel, level: 'error', msg: name + ' = "' + p + '" 路径写法不合规（应以 / 或 ./ 开头）' })
        bad++
        continue
      }
      const base = resolveComponentPath(item.rel, p)
      const missing = []
      for (const ext of ['.js', '.wxml', '.json']) {
        if (!fs.existsSync(path.join(MP1, base + ext))) missing.push(base + ext)
      }
      if (missing.length) {
        rows.push({ rel: item.rel, level: 'error', msg: name + ' → ' + p + ' 缺文件：' + missing.join(', ') })
        bad++
      } else {
        rows.push({ rel: item.rel, level: 'ok', msg: name + ' → ' + p })
      }
    }
  }
  return { rows: rows, bad: bad }
}

// ---------------- c) 图标类 ----------------

function stripCssComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '')
}

function matchCssBrace(s, openIdx) {
  let depth = 0
  for (let i = openIdx; i < s.length; i++) {
    const c = s[i]
    if (c === '{') depth++
    else if (c === '}') { depth--; if (!depth) return i }
  }
  return -1
}

// 把 wxss 拆成规则（递归进入 @media / @supports 内部）
function parseCssRules(src) {
  const s = stripCssComments(src)
  const rules = []
  const scan = (from, to) => {
    let i = from
    while (i < to) {
      const open = s.indexOf('{', i)
      if (open < 0 || open >= to) break
      const prevClose = s.lastIndexOf('}', open)
      const selStart = Math.max(from, prevClose + 1)
      const sel = s.slice(selStart, open)
      const close = matchCssBrace(s, open)
      if (close < 0) break
      if (/^\s*@(media|supports|keyframes|-webkit-keyframes|font-face)/.test(sel)) {
        scan(open + 1, close)
        i = close + 1
        continue
      }
      rules.push({ sel: sel.trim(), body: s.slice(open + 1, close) })
      i = close + 1
    }
  }
  scan(0, s.length)
  return rules
}

// 图标类 → { hasMask }；.i-xxx 可能被多份规则命中（亮/暗色），任一有 mask 即可
function iconDefs(src) {
  const map = new Map()
  for (const r of parseCssRules(src)) {
    const re = /\.(i-[\w-]+)/g
    let m
    while ((m = re.exec(r.sel))) {
      const name = m[1]
      const rec = map.get(name) || { hasMask: false }
      // 必须有属性名边界：--mask-image / --webkit-mask-image 不算（否则误以为有 mask）
      if (/(?:^|[;{\s])(?:-webkit-)?mask-image\s*:/.test(r.body)) rec.hasMask = true
      map.set(name, rec)
    }
  }
  return map
}

// 从 JS 源码里取所有「整串就是 i-xxx」的字符串字面量
// （历史事故：list-item 的 CAT_ICON 映射拼出不存在的图标名 → 有尺寸没 mask 的隐形方块）
function jsIconLiterals(src) {
  const out = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e; continue }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue }
    if (c === BT) { // 模板字符串整段跳过（里面的 i-xxx 不是完整字面量）
      i++
      while (i < src.length && src[i] !== BT) { if (src[i] === '\\') i += 2; else i++ }
      i++
      continue
    }
    if (c === "'" || c === '"') {
      const q = c
      let j = i + 1
      let s = ''
      while (j < src.length && src[j] !== q) {
        if (src[j] === '\\') { s += src[j + 1] === undefined ? '' : src[j + 1]; j += 2 }
        else { s += src[j]; j++ }
      }
      if (/^i-[a-z][\w-]*$/.test(s)) out.push(s)
      i = j + 1
      continue
    }
    i++
  }
  return out
}

function checkIcons(target) {
  const raw = readMaybe(path.join(MP1, target.base + '.wxml'))
  if (raw == null) return { errors: [], notes: ['wxml 不存在'], used: 0 }
  const src = stripWxmlComments(raw)
  const errors = []
  const notes = []
  const used = new Map() // name → { line, from }

  // 1) class 属性里的静态 i-*
  for (const item of classAttrValues(src)) {
    const value = item.value
    // 把插值抹掉，只留静态 token
    const staticPart = value.replace(/\{\{[\s\S]*?\}\}/g, ' ')
    for (const tok of staticPart.split(/\s+/)) {
      if (/^i-[a-z][\w-]*$/.test(tok)) used.set(tok, { line: lineOf(src, item.index), from: item.attr })
    }
    // 三元分支里的字面量也可能是图标类（class="{{a ? 'i-x' : ''}}"）
    const litRe = /'([^']*)'/g
    let lm
    while ((lm = litRe.exec(value))) {
      for (const tok of lm[1].split(/\s+/)) {
        if (/^i-[a-z][\w-]*$/.test(tok)) used.set(tok, { line: lineOf(src, item.index), from: item.attr + ' 插值字面量' })
      }
    }
    // 动态图标：class="i {{icon}}" 这种静态查不到，统计出来提示。
    // 如果插值里出现了 i-* 字面量（三元），说明图标名已经能从字面量取到，不必提示。
    const moustaches = value.match(/\{\{[\s\S]*?\}\}/g) || []
    const hasStaticIconLiteral = moustaches.some((x) => /'i-[a-z][\w-]*'/.test(x) || /"i-[a-z][\w-]*"/.test(x))
    if (moustaches.length && !hasStaticIconLiteral && /(^|\s)i(\s|$)/.test(staticPart)) {
      notes.push('第 ' + lineOf(src, item.index) + ' 行有动态图标类名（' + item.attr + '="' + value.trim() + '"），静态查不到具体取值')
    }
  }

  // 2) wxml 里任意引号内的 i-* 全字面量（覆盖 icon="i-x-c" 这种「当属性传进组件」的图标）
  const litRe2 = /(['"])(i-[a-z][\w-]*)\1/g
  let m2
  while ((m2 = litRe2.exec(src))) {
    if (!used.has(m2[2])) used.set(m2[2], { line: lineOf(src, m2.index), from: '字符串字面量' })
  }

  // 3) 同名 .js 里的 i-xxx 字符串字面量
  const jsRaw = readMaybe(path.join(MP1, target.base + '.js'))
  if (jsRaw != null) {
    for (const name of jsIconLiterals(jsRaw)) {
      if (!used.has(name)) used.set(name, { line: 0, from: 'JS 字面量' })
    }
  }

  // 定义来源：base.wxss 必备；tabbar 额外允许自己的 wxss；其它文件也允许自己的同名 wxss
  // （页面/组件自己定义 .i-xxx 是合法的局部扩展，只有 base.wxss 缺失才是全 app 事故）
  const baseMap = iconDefs(readMaybe(path.join(MP1, ICON_WXSS)) || '')
  const tbMap = target.kind === 'tabbar' ? iconDefs(readMaybe(path.join(MP1, TABBAR_WXSS)) || '') : new Map()
  const ownMap = iconDefs(readMaybe(path.join(MP1, target.base + '.wxss')) || '')

  // .i 基础类（尺寸 / currentColor / mask 定位）如果没了，所有图标都会变形变色
  const baseSrc = stripCssComments(readMaybe(path.join(MP1, ICON_WXSS)) || '')
  if (!/(^|[\s,>+~)}])\.i([\s,{:.>+~)]|$)/.test(baseSrc)) {
    errors.push({ line: 0, msg: 'base.wxss 里没有 .i 基础类（所有图标都会失去尺寸/颜色控制）' })
  }

  for (const entry of used) {
    const name = entry[0]
    const info = entry[1]
    const loc = info.line ? '（第 ' + info.line + ' 行，' + info.from + '）' : '（' + info.from + '）'
    const rec = baseMap.get(name) || ownMap.get(name) || (tbMap.get(name) || null)
    if (!rec) {
      errors.push({ line: info.line, msg: name + loc + ' —— ' + ICON_WXSS + ' 里没有定义' })
      continue
    }
    if (!ICON_SIZE_ONLY.has(name) && !rec.hasMask) {
      errors.push({ line: info.line, msg: name + loc + ' —— 有 .' + name + ' 规则但没有 mask-image，会渲染成实心方块' })
    }
  }
  return { errors: errors, notes: notes, used: used.size }
}

// ---------------- d) --md- 残留 ----------------

function walkWxss(dir, out) {
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walkWxss(p, out)
    else if (e.name.endsWith('.wxss')) out.push(p)
  }
  return out
}

function countMd(file) {
  const raw = fs.readFileSync(file, 'utf8')
  // 注释里提到 --md- 不算「引用」：把注释抹成空格（保留换行，行号才准）
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, ' '))
  const lines = []
  let n = 0
  src.split('\n').forEach((l, i) => {
    const c = (l.match(/--md-/g) || []).length
    if (c) { n += c; lines.push(i + 1) }
  })
  return { count: n, lines: lines }
}

function checkMdResidue() {
  const result = { pages: [], components: [], pagesTotal: 0, componentsTotal: 0, refStyles: [], commentOnly: [] }
  for (const area of ['pages', 'components']) {
    const files = walkWxss(path.join(MP1, area), [])
    files.sort()
    for (const f of files) {
      const r = countMd(f)
      if (!r.count) {
        // 注释里提到 --md-（例如「这里原来用的是 --md-*」）不算违规，但列出来
        const raw = fs.readFileSync(f, 'utf8')
        if (raw.includes('--md-')) result.commentOnly.push(path.relative(MP1, f).replace(/\\/g, '/'))
        continue
      }
      const rel = path.relative(MP1, f).replace(/\\/g, '/')
      const row = { rel: rel, count: r.count, firstLine: r.lines[0] }
      if (area === 'pages') { result.pages.push(row); result.pagesTotal += r.count }
      else { result.components.push(row); result.componentsTotal += r.count }
    }
  }
  // 参考信息：本检查不要求 styles/ 为 0，但把它报出来，方便判断迁移进度
  for (const f of walkWxss(path.join(MP1, 'styles'), [])) {
    const r = countMd(f)
    if (r.count) result.refStyles.push({ rel: path.relative(MP1, f).replace(/\\/g, '/'), count: r.count, firstLine: r.lines[0] })
  }
  return result
}

// ---------------- 主流程 ----------------

function main() {
  console.log('=== check-wxml：事件绑定 / 组件路径 / 图标类 / --md- 残留 ===')
  console.log('小程序目录：' + MP1)

  const iconBase = readMaybe(path.join(MP1, ICON_WXSS))
  if (iconBase == null) {
    console.error('!! 缺少 ' + ICON_WXSS + '：图标检查没有依据')
    process.exitCode = 2
    return
  }
  const targets = listTargets()
  if (fatal) {
    console.error('!! 目标枚举失败，停止检查')
    process.exitCode = 2
    return
  }
  const kinds = { page: 0, block: 0, component: 0, tabbar: 0 }
  for (const t of targets) kinds[t.kind]++
  console.log('目标：' + kinds.page + ' 页 + ' + kinds.block + ' blocks + ' + kinds.component + ' 组件 + ' + kinds.tabbar + ' custom-tab-bar = ' + targets.length + ' 个 wxml')
  console.log('')

  // ---- a) 事件绑定 ----
  console.log('--- a) 事件绑定：wxml 的 bind*/catch* 处理函数必须在同名 .js 里存在 ---')
  let bindTotal = 0
  for (const t of targets) {
    const r = checkBindings(t)
    bindTotal += r.total
    if (r.errors.length) {
      failures.a += r.errors.length
      console.log('[' + t.base + '] ❌ ' + r.errors.length + ' 处')
      for (const e of r.errors) console.log('  ✗ 第 ' + e.line + ' 行：' + e.msg)
    } else {
      console.log('[' + t.base + '] ✅ 绑定 ' + r.total + ' 处都有对应方法')
    }
    for (const n of r.notes) console.log('  ⚠ ' + n)
  }
  console.log('事件绑定合计 ' + bindTotal + ' 处')

  // ---- b) 组件路径 ----
  console.log('')
  console.log('--- b) 组件路径：usingComponents 指向的文件必须存在 ---')
  const uc = checkUsingComponents(targets)
  const ucOk = uc.rows.filter((r) => r.level === 'ok')
  const ucNote = uc.rows.filter((r) => r.level === 'note')
  const ucErr = uc.rows.filter((r) => r.level === 'error')
  console.log('检查 ' + (ucOk.length + ucErr.length) + ' 条声明：' + ucOk.length + ' 条正常，' + ucErr.length + ' 条失败')
  for (const r of ucNote) console.log('  ⚠ ' + r.rel + '：' + r.msg)
  for (const r of ucErr) console.log('  ✗ ' + r.rel + '：' + r.msg)
  failures.b += ucErr.length

  // ---- c) 图标类 ----
  console.log('')
  console.log('--- c) 图标类：wxml/JS 用到的 i-* 必须在 ' + ICON_WXSS + ' 里有定义且带 mask-image ---')
  let iconTotal = 0
  for (const t of targets) {
    const r = checkIcons(t)
    iconTotal += r.used
    if (r.errors.length) {
      failures.c += r.errors.length
      console.log('[' + t.base + '] ❌ ' + r.errors.length + ' 处')
      for (const e of r.errors) console.log('  ✗ ' + e.msg)
    } else {
      console.log('[' + t.base + '] ✅ 用到的 ' + r.used + ' 个图标类都有 mask 定义')
    }
    for (const n of r.notes) console.log('  ⚠ ' + n)
  }
  console.log('图标引用合计 ' + iconTotal + ' 处（含同名 JS 里的字面量）')

  // ---- d) --md- 残留 ----
  console.log('')
  console.log('--- d) --md- 残留：pages/**/*.wxss 与 components/**/*.wxss 必须为 0 ---')
  const md = checkMdResidue()
  console.log('pages：' + md.pagesTotal + ' 处' + (md.pagesTotal ? ' ❌' : ' ✅'))
  for (const row of md.pages) console.log('  ✗ ' + row.rel + '：' + row.count + ' 处（首个在第 ' + row.firstLine + ' 行）')
  console.log('components：' + md.componentsTotal + ' 处' + (md.componentsTotal ? ' ❌' : ' ✅'))
  for (const row of md.components) console.log('  ✗ ' + row.rel + '：' + row.count + ' 处（首个在第 ' + row.firstLine + ' 行）')
  failures.d += md.pagesTotal + md.componentsTotal
  for (const row of md.refStyles) {
    console.log('  （参考，不在本检查范围）' + row.rel + '：' + row.count + ' 处（首个在第 ' + row.firstLine + ' 行）')
  }
  if (md.commentOnly.length) {
    console.log('  ℹ 另有 ' + md.commentOnly.length + ' 个文件只在注释里提到 --md-（不算引用，不违规）：' + md.commentOnly.join(', '))
  }
  if (md.pagesTotal + md.componentsTotal === 0) {
    console.log('  ✅ --md- 已清零')
  } else {
    console.log('  ⚠ 迁移进行中：这几项会一直红，直到 styles 里的 --md- 也换完（styles/ 不属于本检查范围，仅供参考）')
  }

  // ---- 汇总 ----
  console.log('')
  console.log('=== 汇总 ===')
  const failed = failures.a + failures.b + failures.c + failures.d
  if (!failed) {
    console.log('结果：PASS —— a/b/c/d 四项全部通过')
    return
  }
  console.log('结果：FAIL —— ' + failed + ' 处问题（a 事件绑定 ' + failures.a + ' / b 组件路径 ' + failures.b + ' / c 图标 ' + failures.c + ' / d --md- ' + failures.d + '）')
  process.exitCode = 1
}

try {
  main()
} catch (e) {
  console.error('!! check-wxml 自身异常：' + (e && e.stack ? e.stack : e))
  process.exitCode = 2
}
