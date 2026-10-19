// 用 Google 官方 Material Color Utilities (MCU) 生成 M3 色板 → 直接产出 CSS 变量
// 来源：https://github.com/material-foundation/material-color-utilities (Apache-2.0)
// 本地 bundle 取自 jsDelivr：https://cdn.jsdelivr.net/npm/@material/material-color-utilities/+esm
//
// 用法：node gen.mjs "#6750A4"            → 输出亮/暗两套 26 色彩角色 + 8 个分类色板
//       node gen.mjs "#6750A4" --json     → 同时输出原始 JSON
import {
  Hct, argbFromHex, hexFromArgb, TonalPalette,
  SchemeTonalSpot, MaterialDynamicColors,
} from './mcu.mjs'

const SEED = process.argv[2] || '#6750A4'
// 2021 = m3.material.io 经典 baseline；2025 = M3 Expressive 更新后的最新规格（库默认）
const SPEC = process.argv.includes('--2021') ? '2021' : '2025'

// MCU 内部用的调色板 key color，不是色彩角色，要排除
const roleNames = Object.keys(MaterialDynamicColors).filter(
  (k) => typeof MaterialDynamicColors[k]?.getArgb === 'function' && !/PaletteKeyColor$/.test(k)
)

const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()

function roles(isDark) {
  const scheme = new SchemeTonalSpot(Hct.fromInt(argbFromHex(SEED)), isDark, 0, SPEC)
  const out = {}
  for (const name of roleNames) out[kebab(name)] = hexFromArgb(MaterialDynamicColors[name].getArgb(scheme))
  return out
}

// ---- 分类色板：每个玩法一个 tonal palette，按 M3 角色映射取色 ----
// M3 规则：accent = tone40(亮)/tone80(暗)；container = tone90(亮)/tone30(暗)；
//          on-container = tone10(亮)/tone90(暗)；fixed-dim = tone80(亮)/tone30(暗)
const CATS = [
  ['script', '#7C6BFF'], ['escape', '#7C3AED'], ['esports', '#2F80ED'], ['sport', '#27AE60'],
  ['meal', '#FF8A3D'], ['travel', '#00B8A9'], ['study', '#EB5E7C'], ['other', '#5D6D7E'],
]

function catPalette(hex, chroma = 40) {
  const hue = Hct.fromInt(argbFromHex(hex)).hue
  const p = TonalPalette.fromHueAndChroma(hue, chroma)
  const t = (n) => hexFromArgb(p.tone(n))
  return {
    light: { a: t(40), c: t(90), o: t(10), d: t(80) },
    dark: { a: t(80), c: t(30), o: t(90), d: t(30) },
    hue: Math.round(hue), chroma,
  }
}

const L = roles(false)
const D = roles(true)
const categories = Object.fromEntries(CATS.map(([k, hex]) => [k, catPalette(hex)]))

const cssVars = (map, indent) => Object.entries(map).map(([k, v]) => `${indent}--md-sys-color-${k}: ${v};`).join('\n')

const css = `/* ==== M3 色彩角色 · ${SPEC} 规格 · 种子色 ${SEED} ==== */
page {
${cssVars(L, '  ')}
}
@media (prefers-color-scheme: dark) {
  page {
${cssVars(D, '    ').replace(/^/gm, '  ').replace(/^ {2}/, '')}
  }
}

/* ==== 分类色板（tone 映射同 M3 accent/container/on-container）==== */
/* 亮色：a=tone40 c=tone90 o=tone10 d=tone80 ｜ 暗色：a=tone80 c=tone30 o=tone90 d=tone30 */`

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ seed: SEED, spec: SPEC, light: L, dark: D, categories }, null, 2))
} else {
  console.log(css)
  console.log('\n/* 分类（亮） */')
  for (const [k, v] of Object.entries(categories)) console.log(`  --c-${k}: ${v.light.a}; --c-${k}-c: ${v.light.c}; --c-${k}-o: ${v.light.o}; --c-${k}-d: ${v.light.d};  /* hue ${v.hue} */`)
  console.log('\n/* 分类（暗） */')
  for (const [k, v] of Object.entries(categories)) console.log(`  --c-${k}: ${v.dark.a}; --c-${k}-c: ${v.dark.c}; --c-${k}-o: ${v.dark.o}; --c-${k}-d: ${v.dark.d};`)
}
