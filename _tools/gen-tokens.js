/**
 * 设计 token 编译器 · 单一事实源
 * ------------------------------------------------------------------
 * 输入：本文件顶部的紧凑配置（色板种子 + 各条刻度）
 * 输出：miniprogram-1/styles/tokens.wxss   —— 页面里唯一该引用的变量层
 *       design-tokens.json                —— DTCG 格式，给工具链/校验用
 *
 * 为什么要有这层：token 里有一大批**派生值**（每个色都要有 12% 的 tint、
 * 亮/暗两套、按下态…），手写必然漏改。派生交给代码算，人只维护种子。
 *
 * 数值来源（见 _research/APPLE-DESIGN.md 的实测统计）：
 *   · 圆角 3/5/10/16/24dp 与字号 11/12/13/14/15/17/18/19/20/30/34sp
 *     ⚠ 这里必须和下面的 RADIUS / TYPE 配置区一致。历史上文件头写的是
 *       7/14dp、22/28sp —— 那是旧 dimen.xml 的错值，已作废，配置区才是权威。
 *     —— 从 Apple Music / Apple Classical 的 resources.arsc 里实测出来的
 *   · 文字层级靠「同一基色 × 60%/30%/18% 透明度」而不是离散色阶
 *     —— 同样是实测（secondaryLabel/tertiaryLabel/quaternaryLabel）
 *   · 组件高度：按钮 50dp、列表行 48dp、图标按钮 48dp
 *
 * 用法：node _tools/gen-tokens.js
 */

const fs = require('fs')
const path = require('path')

/* ============================================================
   1. 配置区（人维护的部分）
   ============================================================ */

// 品牌强调色。选 indigo 的理由：它是 iOS 系统色之一（够「苹果」），
// 在白色上对比度 4.9:1（能当正文链接色用，橙/红/黄都不行），
// 而且不像 systemBlue 那样和满屏 App 撞脸。
// 换主题 = 只改这四行。
const ACCENT = {
  light: '#5856D6',
  dark: '#5E5CE6',
  pressedLight: '#4543B8',
  pressedDark: '#7D7BF0'
}

// 文字基色：Apple 的做法是**一个基色 + 多档透明度**，不是多档灰色
const LABEL_BASE = { light: '#3C3C43', dark: '#EBEBF5' }
// 填充基色（灰），同样是基色 + 透明度
const FILL_BASE = { light: '#787880', dark: '#787880' }

// iOS 系统色（状态 + 分类）
const SYSTEM = {
  blue: ['#007AFF', '#0A84FF'],
  green: ['#34C759', '#30D158'],
  indigo: ['#5856D6', '#5E5CE6'],
  orange: ['#FF9500', '#FF9F0A'],
  pink: ['#FF2D55', '#FF375F'],
  purple: ['#AF52DE', '#BF5AF2'],
  red: ['#FF3B30', '#FF453A'],
  teal: ['#30B0C7', '#40C8E0'],
  yellow: ['#FFCC00', '#FFD60A'],
  brown: ['#A2845E', '#AC8E68'],
  gray: ['#8E8E93', '#98989D']
}

// 八个玩法各认领一个系统色 —— 这样「一个玩法一个色」的身份体系
// 完全落在 iOS 原生色板里，不需要自己造色
const CATEGORY = {
  script: 'purple',
  escape: 'indigo',
  esports: 'blue',
  sport: 'green',
  meal: 'orange',
  travel: 'teal',
  study: 'pink',
  other: 'gray'
}

// 圆角刻度（dp）。**已按 APPLE-DESIGN.md 的实测统计修正**：
// 原刻度里的 7dp 与 14dp 在 Apple 实际代码里各只用过 1 次，属于没被贯彻的 token，删掉；
// 而 16dp 虽不在他们的 token 表里却被字面使用了 18 次 —— 说明它才是真实在用的档位。
const RADIUS = { xs: 3, s: 5, m: 10, l: 16, xl: 24 }

// 字号刻度：字号 sp / 行高 sp / 字重 / 字距 sp
// **数值来自 APPLE-DESIGN.md 对 arsc 的实测统计**，实际出现的是：
//   11 / 12 / 13 / 14 / 15 / 17 / 18 / 19 / 20 / 30 / 34 sp
// 注意：**没有 22sp，也没有 28sp**。区块标题是 20sp，大标题是 34sp（配 Autosize 32–36sp）。
// 17sp 是主力正文（Body / SmallListATitleStyle / Callout 都指向它）。
// 字距规律：大字号收紧、小字号放开（SF 的光学补偿）。
const TYPE = [
  ['large-title', 34, 41, 700, 0.4],
  ['title-1', 30, 36, 400, 0.36],
  ['title-2', 20, 25, 400, -0.26],
  ['title-3', 19, 24, 400, -0.45],
  ['headline', 17, 22, 600, -0.41],
  ['body', 17, 22, 400, -0.41],
  ['button', 18, 23, 600, -0.3],
  ['callout', 16, 21, 400, -0.32],
  ['subhead', 15, 20, 400, -0.24],
  ['subhead-sm', 14, 18, 400, -0.15],
  ['footnote', 13, 18, 400, -0.08],
  ['caption-1', 12, 16, 400, 0],
  ['caption-2', 11, 13, 400, 0.07]
]

// 间距（dp，实测：4/8/10/12/14/16/20/24/32/40）
const SPACE = [4, 8, 10, 12, 14, 16, 20, 24, 32, 40]

// 组件高度（dp，实测）
const HEIGHT = {
  button: 50,
  'button-sm': 36,
  row: 48,
  'row-tall': 56,
  iconbtn: 48,
  'tabbar': 49,
  'navbar': 44,
  field: 44,
  // 图标尺寸（dp）。Apple 常用 17（小）/ 20（导航）/ 24（标准）/ 32（大）。
  icon: 24,
  'icon-s': 17,
  'icon-l': 32,
  'icon-xl': 48
}

// 海拔（Apple 用极淡的阴影，不像 M3 那样分 6 级）
const ELEVATION = [
  'none',
  '0 1rpx 4rpx rgba(0, 0, 0, 0.04), 0 4rpx 12rpx rgba(0, 0, 0, 0.04)',
  '0 2rpx 8rpx rgba(0, 0, 0, 0.06), 0 12rpx 28rpx rgba(0, 0, 0, 0.08)',
  '0 8rpx 24rpx rgba(0, 0, 0, 0.10), 0 24rpx 56rpx rgba(0, 0, 0, 0.12)'
]

// 动效：**实测值**。Apple 自有的转场只有 150 / 200 / 250ms 三档，
// 而且缓动**全部复用同一条** fast_out_slow_in = cubic-bezier(0.4, 0, 0.2, 1)。
// ⚠ 他们自有动画里**没有 300ms**（300ms 是 Material 的默认值，出现在库动画里）。
// 「进场慢、退场快」：淡入 200ms > 淡出 150ms。
const MOTION = {
  'dur-fast': '150ms',   // 退场
  'dur-base': '200ms',   // 进场 / 淡入
  'dur-slow': '250ms',   // 页面转场 / 布局变化
  'ease': 'cubic-bezier(0.4, 0, 0.2, 1)',
  'ease-out': 'cubic-bezier(0.25, 1, 0.5, 1)'
}

/* ============================================================
   2. 派生计算
   ============================================================ */

const hex2rgb = (h) => {
  const s = h.replace('#', '')
  const n = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const rgba = (hex, a) => {
  const [r, g, b] = hex2rgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${a})`
}
// dp → rpx：750rpx = 375pt，所以 1dp = 2rpx
const rpx = (dp) => `${dp * 2}rpx`
// 只保留有效小数，输出更好读
const num = (v) => (Math.round(v * 100) / 100).toString()

const TOKENS = {} // { name: { light, dark } }

function put(name, light, dark) {
  TOKENS[name] = { light, dark: dark === undefined ? light : dark }
}

/* ---------- 色彩 ---------- */
function buildColors() {
  // 文字层级：亮暗各三档透明度，**四级暗色是 16%（唯一一处亮暗不对称）**
  put('c-label', LABEL_BASE.light, LABEL_BASE.dark)
  put('c-label-2', rgba(LABEL_BASE.light, 0.6), rgba(LABEL_BASE.dark, 0.6))
  put('c-label-3', rgba(LABEL_BASE.light, 0.3), rgba(LABEL_BASE.dark, 0.3))
  put('c-label-4', rgba(LABEL_BASE.light, 0.18), rgba(LABEL_BASE.dark, 0.16))
  put('c-placeholder', rgba(LABEL_BASE.light, 0.3), rgba(LABEL_BASE.dark, 0.3))

  // 填充层级：这是**另一条基准轴**（不是文字基色）。实测暗色透明度整体翻倍：8→18 / 12→24 / 16→32
  put('c-fill', rgba(FILL_BASE.light, 0.12), rgba(FILL_BASE.dark, 0.24))
  put('c-fill-2', rgba(FILL_BASE.light, 0.08), rgba(FILL_BASE.dark, 0.18))
  put('c-fill-3', rgba(FILL_BASE.light, 0.16), rgba(FILL_BASE.dark, 0.32))
  put('c-fill-4', rgba(FILL_BASE.light, 0.2), rgba(FILL_BASE.dark, 0.36))

  // 背景层级（iOS: systemBackground / secondarySystemBackground / tertiary）
  put('c-bg', '#FFFFFF', '#000000')
  put('c-bg-grouped', '#F2F2F7', '#000000')
  put('c-bg-2', '#F2F2F7', '#1C1C1E')
  put('c-bg-3', '#FFFFFF', '#2C2C2E')
  put('c-bg-elevated', '#FFFFFF', '#1C1C1E')

  // 分隔线有两套，实测用途不同：
  //   列表内 = 0.25dp 发丝线 + 29% 半透明（跟着背景走，放哪都协调）
  //   导航栏/工具栏边界 = 1dp 实色（要硬边界）
  put('c-separator', rgba(LABEL_BASE.light, 0.29), rgba(LABEL_BASE.dark, 0.29))
  put('c-separator-opaque', '#C6C6C8', '#38383A')

  // 强调色 + 它的各级派生
  put('c-accent', ACCENT.light, ACCENT.dark)
  put('c-accent-pressed', ACCENT.pressedLight, ACCENT.pressedDark)
  put('c-accent-tint', rgba(ACCENT.light, 0.12), rgba(ACCENT.dark, 0.2))
  put('c-accent-tint-2', rgba(ACCENT.light, 0.08), rgba(ACCENT.dark, 0.14))
  // 按下档：比常态的 12% 更深，用在 tint 底按钮的 pressed 上（按下=加深，不是变灰）
  put('c-accent-tint-3', rgba(ACCENT.light, 0.2), rgba(ACCENT.dark, 0.3))
  put('c-on-accent', '#FFFFFF', '#FFFFFF')
  // 按下时强调色按钮上的文字会降到 25% 白（Apple 实测的 white_alpha_25）
  put('c-on-accent-pressed', 'rgba(255, 255, 255, 0.25)', 'rgba(255, 255, 255, 0.25)')

  // 半透明材质色：导航栏 / 标签栏的毛玻璃底。
  // 它应该是「背景色的半透明版」，不是灰色填充 —— 用 --c-fill 会让导航栏泛灰。
  put('c-bg-blur', 'rgba(255, 255, 255, 0.85)', 'rgba(28, 28, 30, 0.85)')

  // 状态色（各带一支 tint，tint 就是同一个色 × 12%）
  const states = {
    danger: 'red',
    warning: 'orange',
    success: 'green',
    info: 'blue'
  }
  Object.keys(states).forEach((name) => {
    const [l, d] = SYSTEM[states[name]]
    put(`c-${name}`, l, d)
    put(`c-${name}-tint`, rgba(l, 0.12), rgba(d, 0.2))
  })
  // 实色填充按钮的「按下」档：Apple 的规则是**底色变深**（不是叠一层白），
  // 所以要有独立的实色，不能靠 ::after 状态层（那层用的是 currentColor=白，会变亮）。
  put('c-danger-pressed', '#D70015', '#EB5545')

  // 分类色
  Object.keys(CATEGORY).forEach((key) => {
    const [l, d] = SYSTEM[CATEGORY[key]]
    put(`c-cat-${key}`, l, d)
    put(`c-cat-${key}-tint`, rgba(l, 0.12), rgba(d, 0.2))
  })

  put('c-scrim', 'rgba(0, 0, 0, 0.4)', 'rgba(0, 0, 0, 0.55)')
}

/* ---------- 形状 ---------- */
function buildShape() {
  Object.keys(RADIUS).forEach((k) => put(`r-${k}`, rpx(RADIUS[k])))
  put('r-full', '9999rpx')
  put('r-hairline', '1rpx')
}

/* ---------- 排版 ---------- */
function buildType() {
  TYPE.forEach(([name, size, lh, weight, tracking]) => {
    put(`t-${name}-size`, rpx(size))
    put(`t-${name}-lh`, rpx(lh))
    put(`t-${name}-weight`, String(weight))
    put(`t-${name}-tracking`, `${num(tracking * 2)}rpx`)
  })
}

/* ---------- 间距 / 高度 ---------- */
function buildMetrics() {
  SPACE.forEach((v) => put(`s-${v}`, rpx(v)))
  Object.keys(HEIGHT).forEach((k) => put(`h-${k}`, rpx(HEIGHT[k])))
  ELEVATION.forEach((v, i) => put(`e-${i}`, v))
}

/* ---------- 动效 ---------- */
function buildMotion() {
  Object.keys(MOTION).forEach((k) => put(k, MOTION[k]))
  // 兼容旧变量名（页面里还在用 --t-base / --ease-out 这类）
  put('t-base', MOTION['dur-base'])
}

/* ============================================================
   3. 输出
   ============================================================ */

function emitWxss() {
  const names = Object.keys(TOKENS).sort()
  const lightBlock = names.map((n) => `  --${n}: ${TOKENS[n].light};`).join('\n')
  const darkBlock = names
    .filter((n) => TOKENS[n].dark !== TOKENS[n].light)
    .map((n) => `    --${n}: ${TOKENS[n].dark};`)
    .join('\n')

  return `/* =============================================================
   设计 token · 自动生成，不要手改
   改 _tools/gen-tokens.js 里的配置区，然后跑 node _tools/gen-tokens.js
   -------------------------------------------------------------
   来源：Apple Music / Apple Classical 安卓版的 resources.arsc 实测值
        （圆角 3/5/10/16/24dp、字号 11/12/13/14/15/17/18/19/20/30/34sp、
          按钮 50dp、列表行 48dp、文字层级 = 基色 × 60%/30%/18%）
   单位：1dp = 1sp = 2rpx（750rpx = 375pt 设计宽度）
   ============================================================= */

page {
${lightBlock}
}

/* 深色：只覆盖有差异的 token，其余自动继承 */
@media (prefers-color-scheme: dark) {
  page {
${darkBlock}
  }
}
`
}

function emitJson() {
  const primitive = {}
  const semantic = {}
  const darkSemantic = {}

  Object.keys(TOKENS).sort().forEach((n) => {
    const t = TOKENS[n]
    const isColor = t.light.startsWith('#') || t.light.startsWith('rgba')
    semantic[n] = { $value: t.light, $type: isColor ? 'color' : 'dimension' }
    if (t.dark !== t.light) {
      darkSemantic[n] = { $value: t.dark, $type: isColor ? 'color' : 'dimension' }
    }
  })

  // 原始值层：把用到的系统色与刻度也登记进去，方便追溯
  primitive.color = {}
  Object.keys(SYSTEM).forEach((k) => {
    primitive.color[k] = {
      light: { $value: SYSTEM[k][0], $type: 'color' },
      dark: { $value: SYSTEM[k][1], $type: 'color' }
    }
  })
  primitive.radius = {}
  Object.keys(RADIUS).forEach((k) => {
    primitive.radius[k] = { $value: rpx(RADIUS[k]), $type: 'dimension' }
  })

  return JSON.stringify({ primitive, semantic, dark: { semantic: darkSemantic } }, null, 2)
}

/* ---------- 跑 ---------- */
buildColors()
buildShape()
buildType()
buildMetrics()
buildMotion()

const outDir = path.join(__dirname, '..', 'miniprogram-1', 'styles')
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(path.join(outDir, 'tokens.wxss'), emitWxss(), 'utf8')
fs.writeFileSync(path.join(__dirname, '..', 'design-tokens.json'), emitJson(), 'utf8')

const count = Object.keys(TOKENS).length
const darkCount = Object.keys(TOKENS).filter((n) => TOKENS[n].dark !== TOKENS[n].light).length
console.log(`[gen-tokens] ${count} 个 token（其中 ${darkCount} 个有深色覆盖）`)
console.log(`[gen-tokens] → miniprogram-1/styles/tokens.wxss`)
console.log(`[gen-tokens] → design-tokens.json`)
