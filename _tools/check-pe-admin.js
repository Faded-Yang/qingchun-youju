// =============================================================
// 静态自查：pages/profile-edit + pages/admin（Apple v4 改写）
//
// 查四件事（都是编译/截图之外还能提前抓到的错）：
//   ① 两个目录里禁用项：--md- / #hex / rgba( / font-size: NNrpx /
//      border-radius: NNrpx / api.call( / env(   全部应为 0
//   ② wxml（含 js 里拼出来的图标名、config 的 ico）里用到的每个 i-* 类，
//      styles/base.wxss 里都有定义 —— 图标定义整块被覆盖过一次，
//      静态以外只有截图能发现，grep 能查
//   ③ wxml 里 bind*/catch* 的处理函数在对应 js 里存在
//   ④ 页面 json 的 usingComponents 路径文件都在
//
// 用法：node _tools/check-pe-admin.js
// =============================================================
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const APP = path.join(ROOT, 'miniprogram-1')
const PAGES = ['pages/profile-edit', 'pages/admin']

let fail = 0
function bad(msg) { fail++; console.log('  FAIL  ' + msg) }
function ok(msg) { console.log('  ok    ' + msg) }

function readIf(p) { try { return fs.readFileSync(p, 'utf8') } catch (e) { return null } }

// ---------------- ① 禁用项 ----------------
console.log('[1] 禁用项 grep（每个模式都必须 0 命中）')
const BANNED = [
  { name: '--md-*（M3 兼容桥）', re: /--md-/g },
  { name: '#rrggbb 颜色', re: /#[0-9a-fA-F]{3,8}\b/g },
  { name: 'rgba(', re: /rgba\(/g },
  { name: 'font-size: NNrpx', re: /font-size:\s*\d+rpx/g },
  { name: 'border-radius: NNrpx', re: /border-radius:\s*\d+rpx/g },
  { name: 'api.call(', re: /api\.call\(/g },
  { name: 'env(', re: /env\(/g }
]
const hits = {}
BANNED.forEach(function (b) { hits[b.name] = [] })
PAGES.forEach(function (dir) {
  const abs = path.join(APP, dir)
  fs.readdirSync(abs).forEach(function (f) {
    const p = path.join(abs, f)
    const src = readIf(p)
    if (src == null) return
    BANNED.forEach(function (b) {
      const lines = src.split('\n')
      lines.forEach(function (ln, i) {
        const m = ln.match(b.re)
        if (m) hits[b.name].push(dir + '/' + f + ':' + (i + 1) + '  ' + ln.trim())
      })
    })
  })
})
BANNED.forEach(function (b) {
  const h = hits[b.name]
  if (h.length) { bad(b.name + ' 命中 ' + h.length + ' 处'); h.slice(0, 8).forEach(function (x) { console.log('        ' + x) }) }
  else ok(b.name + ' = 0')
})

// ---------------- ② 图标定义 ----------------
console.log('[2] 图标类是否都在 styles/base.wxss 里定义')
const base = readIf(path.join(APP, 'styles/base.wxss')) || ''
const defined = new Set()
base.replace(/\.(i-[a-z0-9-]+)/g, function (_, n) { defined.add(n); return _ })
// 尺寸修饰类也算（.i-xl 等），从 .i-s/.i-l/.i-xl 里抓
base.replace(/\.(i-s|i-l|i-xl)\b/g, function (_, n) { defined.add(n); return _ })
console.log('        base.wxss 里定义了 ' + defined.size + ' 个 .i-* 类')

const used = new Set()
PAGES.forEach(function (dir) {
  const abs = path.join(APP, dir)
  fs.readdirSync(abs).forEach(function (f) {
    const src = readIf(path.join(abs, f))
    if (src == null) return
    if (/\.(wxml|wxss|js)$/.test(f)) {
      // class="i-xxx"、icon="i-xxx"、catIcon 之类都当成「用到」
      const re = /\bi-[a-z][a-z0-9-]*/g
      let m
      while ((m = re.exec(src))) used.add(m[0])
    }
  })
})
// config.js 里各分类的 ico 是运行时值（页面 icon="{{item.ico}}"），也一起查
const cfg = readIf(path.join(APP, 'config.js')) || ''
cfg.replace(/'i-[a-z]+'/g, function (m) { used.add(m.slice(1, -1)); return m })
// 用到的类里排除 CSS 属性名一类的噪声
const unknown = []
used.forEach(function (n) {
  if (!defined.has(n)) unknown.push(n)
})
if (unknown.length) {
  bad('以下 i-* 类在 base.wxss 里没有定义：' + unknown.join(', '))
} else {
  ok('用到的 ' + used.size + ' 个 i-* 类全部有定义：' + Array.from(used).sort().join(' '))
}

// ---------------- ③ 事件处理函数 ----------------
console.log('[3] wxml 的 bind*/catch* 处理函数在 js 里存在')
PAGES.forEach(function (dir) {
  const name = path.basename(dir)
  const wxml = readIf(path.join(APP, dir, name + '.wxml'))
  const js = readIf(path.join(APP, dir, name + '.js'))
  if (wxml == null || js == null) { bad(dir + ' 文件缺失'); return }
  const handlers = new Set()
  const re = /\b(?:bind|catch):?[a-zA-Z]+="([^"{}]+)"/g
  let m
  while ((m = re.exec(wxml))) handlers.add(m[1].trim())
  const missing = []
  handlers.forEach(function (h) {
    if (!h) return
    const re2 = new RegExp('(^|[\\s,{])' + h + '\\s*[(:]', 'm')
    if (!re2.test(js)) missing.push(h)
  })
  if (missing.length) bad(dir + ' 缺少处理函数：' + missing.join(', '))
  else ok(dir + ' 的 ' + handlers.size + ' 个处理函数都在 js 里：' + Array.from(handlers).sort().join(' '))
})

// ---------------- ④ usingComponents 路径 ----------------
console.log('[4] 页面 json 的 usingComponents 路径')
PAGES.forEach(function (dir) {
  const name = path.basename(dir)
  const json = readIf(path.join(APP, dir, name + '.json'))
  if (json == null) { bad(dir + '/' + name + '.json 缺失'); return }
  let conf
  try { conf = JSON.parse(json) } catch (e) { bad(dir + '/' + name + '.json 不是合法 JSON'); return }
  const uc = conf.usingComponents || {}
  const miss = []
  Object.keys(uc).forEach(function (k) {
    const rel = uc[k].replace(/^\//, '')
    const base2 = path.join(APP, rel)
    const hasJs = fs.existsSync(base2 + '.js')
    const hasJson = fs.existsSync(base2 + '.json')
    const hasWxml = fs.existsSync(base2 + '.wxml')
    if (!hasJs || !hasJson || !hasWxml) miss.push(k + ' -> ' + uc[k] + (hasJs ? '' : ' [无 .js]') + (hasJson ? '' : ' [无 .json]') + (hasWxml ? '' : ' [无 .wxml]'))
  })
  if (miss.length) bad(dir + ' 组件路径有问题：' + miss.join('; '))
  else ok(dir + ' 的 ' + Object.keys(uc).length + ' 个组件路径都存在：' + Object.keys(uc).join(' '))
})

console.log(fail ? '\n结果：' + fail + ' 处 FAIL' : '\n结果：全部通过')
process.exit(fail ? 1 : 0)
