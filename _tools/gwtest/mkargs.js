// 生成 automation_evaluate 的 --args-file（必须是数组；automation_evaluate 把
// 数组元素**当作函数实参**展开）。输出**无 BOM**，因为带 BOM 会让 IDE 解析失败。
//
//   node _tools/gwtest/mkargs.js [from] [to] [outPath]
'use strict'
const fs = require('fs')
const cases = require('./real-cases.js')

const from = process.argv[2] ? Number(process.argv[2]) : 0
const to = process.argv[3] ? Number(process.argv[3]) : cases.length
const out = process.argv[4]

const payload = JSON.stringify([cases, from, to])
if (out) {
  fs.writeFileSync(out, payload, { encoding: 'utf8' }) // writeFileSync 默认不写 BOM
  console.log('wrote ' + out + '  cases ' + from + '..' + Math.min(to, cases.length) + '/' + cases.length + '  ' + payload.length + ' bytes')
} else {
  process.stdout.write(payload)
}
