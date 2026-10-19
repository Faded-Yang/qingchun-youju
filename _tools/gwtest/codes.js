// 对账工具：复刻 _tools/check-services.js 的「云函数会抛哪些 code」扫描，
// 用来对比重构前后**检查器能检出**的码集合 —— 确认重构没有把安全检查网弄瞎
// （比如把 bad('m','CODE') 改成别的写法，码还在但检查器再也看不见了）。
//
//   node codes.js <目录A> [目录B]
'use strict'
const fs = require('fs')
const path = require('path')

function walk(d, out) {
  out = out || []
  if (!fs.existsSync(d)) return out
  fs.readdirSync(d).forEach((n) => {
    const p = path.join(d, n)
    const s = fs.statSync(p)
    if (s.isDirectory()) { if (n !== 'node_modules') walk(p, out) }
    else if (/\.js$/.test(n)) out.push(p)
  })
  return out
}

function codes(dir) {
  const set = new Set()
  walk(dir).forEach((p) => {
    const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/)
    lines.forEach((line) => {
      let m
      const reBad = /\bbad\([^)]*,\s*'([A-Z][A-Z0-9_]{2,})'\s*\)/g
      while ((m = reBad.exec(line))) set.add(m[1])
      const reProp = /code:\s*'([A-Z][A-Z0-9_]{2,})'|code\s*\|\|\s*'([A-Z][A-Z0-9_]{2,})'/g
      while ((m = reProp.exec(line))) set.add(m[1] || m[2])
      const reT = /\bcode\s*=[^?]*\?\s*'([A-Z][A-Z0-9_]{2,})'\s*:\s*'([A-Z][A-Z0-9_]{2,})'/g
      while ((m = reT.exec(line))) { set.add(m[1]); set.add(m[2]) }
    })
  })
  return set
}

const A = codes(process.argv[2])
const B = process.argv[3] ? codes(process.argv[3]) : null
console.log('目录 ' + process.argv[2] + ' 检出 ' + A.size + ' 个码')
console.log([...A].sort().join(' '))
if (B) {
  console.log('')
  console.log('目录 ' + process.argv[3] + ' 检出 ' + B.size + ' 个码')
  console.log([...B].sort().join(' '))
  const lost = [...A].filter((c) => !B.has(c)).sort()
  const added = [...B].filter((c) => !A.has(c)).sort()
  console.log('')
  console.log('旧有新无（检查器覆盖缩小，不能接受）: ' + (lost.length ? lost.join(' ') : '（无）'))
  console.log('新有旧无: ' + (added.length ? added.join(' ') : '（无）'))
  console.log(lost.length === 0 && added.length === 0 ? '✅ 检查器覆盖一致' : '❌ 覆盖有变化')
}
