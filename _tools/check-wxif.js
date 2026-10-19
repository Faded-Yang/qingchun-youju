// =============================================================
// check-wxif.js —— wxml 的「分支邻接」与「标签闭合」检查（覆盖全部页面 + blocks + 组件）
//
// 为什么需要它：
//   wx:elif / wx:else 必须紧跟在**同层前一个兄弟节点**的 wx:if / wx:elif 后面。
//   中间只要夹了一个别的元素，整段分支就会被静默丢掉：编译不报错、node --check 更管不着，
//   只有截图或用户点不到按钮才会发现。
//   反过来，多一个 </view>、少一个 </view> 也会让后面的节点整片错位，
//   但微信编译器的容错会让它「看起来能跑」。
//
// 旧版只查 pages/profile-edit 与 pages/admin 两个页面，其余 12 页 + 7 个 block + 组件全是盲区；
// 本版覆盖全部页面 / blocks / 组件（2026-10 现状 24 个 wxml，目录增删自动跟随）。
//
// 检查 3 件事：
//   1. wx:elif / wx:else 前面的兄弟必须是 wx:if / wx:elif（含根层：根层出现 wx:else 也算错）
//   2. 标签必须正确配对闭合（</x> 与最近的 <x> 对应；文件结束不能有未闭合标签）
//   3. wx:else 不能带值（wx:else="" / wx:else="{{x}}" 都是无效写法；
//      规则参考开源实现 eslint-plugin-mini 的 valid-else，行为与本项目现状一致）
//
// 局限（别指望它全对）：
//   · 只做「按标签的浅扫描」，不建 DOM 树，也不执行 wxml 表达式
//   · 注释里的内容不算节点（会先被抹成空格，但保留换行以便行号准确）
//   · 原生组件若写成 <input> 这种「不闭合也不自闭合」的形式，会按未闭合报错 ——
//     微信规范要求自闭合或成对，本项目当前没有这种写法
//   · 不检查 wx:for / wx:key、slot、模板作用域等其它语义
//
// 退出码：0 全部通过；1 有问题；2 工具本身跑不起来（目录缺失/没有目标）
// 环境变量 MP1_ROOT：仅用于自测时把小程序复制到临时目录注入缺陷，平时不要设
// =============================================================
'use strict'

const fs = require('fs')
const path = require('path')

const MP1 = process.env.MP1_ROOT || path.resolve(__dirname, '..', 'miniprogram-1')

// ---------------- 目标枚举 ----------------
// 与 check-classes 一致：pages/*、blocks/*/index、components/*、custom-tab-bar/index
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
        process.exitCode = 2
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

// ---------------- 单个文件的检查 ----------------

const TAG_RE = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g

function lineOf(src, index) {
  let n = 1
  for (let i = 0; i < index && i < src.length; i++) if (src[i] === '\n') n++
  return n
}

function checkOne(base) {
  const rawWxml = fs.readFileSync(path.join(MP1, base + '.wxml'), 'utf8')
  // 注释先抹成空格、保留换行：注释不是节点，但不能让行号整体前移
  const src = rawWxml.replace(/<!--[\s\S]*?-->/g, (s) => s.replace(/[^\n]/g, ' '))
  const errors = []

  // 虚拟根：根层元素也参与「前一个兄弟是不是 wx:if」的判定，
  // 这样文件开头直接写 wx:else 也能抓到。
  const stack = [{ tag: '#root', prevWasBranch: false }]
  let m
  TAG_RE.lastIndex = 0
  while ((m = TAG_RE.exec(src))) {
    const closing = m[1] === '/'
    const tag = m[2]
    const attrs = m[3] || ''
    const selfClose = m[4] === '/'
    const line = lineOf(src, m.index)

    if (closing) {
      const top = stack[stack.length - 1]
      if (top.tag === '#root') {
        errors.push('第 ' + line + ' 行：多余的 </' + tag + '>（没有对应的开标签）')
      } else if (top.tag !== tag) {
        // 不强行 pop，避免一个错位引发后面一连串假警报
        errors.push('第 ' + line + ' 行：</' + tag + '> 与最近的开标签 <' + top.tag + '> 不匹配（第 ' + top.line + ' 行开）')
      } else {
        stack.pop()
      }
      continue
    }

    const parent = stack[stack.length - 1]
    const hasIf = /\bwx:if\s*=/.test(attrs)
    const hasElif = /\bwx:elif\s*=/.test(attrs)
    const hasElse = /\bwx:else\b/.test(attrs)
    const elseWithValue = /\bwx:else\s*=/.test(attrs)

    if (hasElif || hasElse) {
      if (!parent.prevWasBranch) {
        const which = hasElif ? 'wx:elif' : 'wx:else'
        const where = parent.tag === '#root' ? '根层' : '<' + parent.tag + '> 的第一个子节点'
        errors.push('第 ' + line + ' 行：<' + tag + '> 的 ' + which + ' 前面不是 wx:if / wx:elif 兄弟（位置：' + where + '）—— 这段分支会被静默丢掉')
      }
    }
    if (hasElse && elseWithValue) {
      errors.push('第 ' + line + ' 行：wx:else 不能带值（wx:else 表示「以上都不成立」，带值写法无效）')
    }
    if (hasIf && hasElse) {
      errors.push('第 ' + line + ' 行：<' + tag + '> 同时写了 wx:if 和 wx:else')
    }

    // 这个节点是否让「下一个兄弟」可以接 wx:elif / wx:else
    parent.prevWasBranch = hasIf || hasElif

    if (!selfClose) stack.push({ tag: tag, prevWasBranch: false, line: line })
  }

  if (stack.length > 1) {
    const left = stack.slice(1).map((s) => '<' + s.tag + '>（第 ' + s.line + ' 行）')
    errors.push('文件结束时还有未闭合标签：' + left.join(' '))
  }
  return errors
}

// ---------------- 主流程 ----------------

function main() {
  console.log('=== check-wxif：分支邻接 + 标签闭合（全部页面 / blocks / 组件） ===')
  console.log('小程序目录：' + MP1)

  const targets = listTargets()
  if (process.exitCode === 2) {
    console.error('!! 目标枚举失败，停止检查')
    return
  }
  const kinds = { page: 0, block: 0, component: 0, tabbar: 0 }
  for (const t of targets) kinds[t.kind]++
  console.log('目标：' + kinds.page + ' 页 + ' + kinds.block + ' blocks + ' + kinds.component + ' 组件 + ' + kinds.tabbar + ' custom-tab-bar = ' + targets.length + ' 个 wxml')
  console.log('')

  let badFiles = 0
  let badItems = 0
  for (const t of targets) {
    const errors = checkOne(t.base)
    if (!errors.length) {
      console.log('[' + t.base + '] ✅ 分支邻接 + 标签闭合都对')
      continue
    }
    badFiles++
    badItems += errors.length
    console.log('[' + t.base + '] ❌ ' + errors.length + ' 处问题')
    for (const e of errors) console.log('  ✗ ' + e)
  }

  console.log('')
  console.log('=== 汇总 ===')
  if (!badFiles) {
    console.log('结果：PASS —— ' + targets.length + ' 个 wxml 的分支邻接与标签闭合都正确')
    return
  }
  console.log('结果：FAIL —— ' + badFiles + ' 个文件、' + badItems + ' 处问题')
  process.exitCode = 1
}

try {
  main()
} catch (e) {
  console.error('!! check-wxif 自身异常：' + (e && e.stack ? e.stack : e))
  process.exitCode = 2
}
