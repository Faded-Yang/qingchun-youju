// =============================================================
// _tools/unittest/run-tests.js —— 纯函数单元测试入口
//
//   node _tools/unittest/run-tests.js            # 全量
//   node _tools/unittest/run-tests.js format     # 只跑文件名含 format 的
//
// 不依赖云环境、不依赖 NODE_PATH、不依赖 npm 包（只用 Node 内置 assert）。
// 全部通过退出码 0；有失败退出码 1（失败时打印失败用例与断言错误）。
// =============================================================
'use strict'

const path = require('path')
const h = require('./harness')

const ALL = [
  'format.test.js',
  'validate.test.js',
  'errors.test.js',
  'studentno-boundary.test.js'
]

const pick = process.argv[2] || ''
const wanted = pick ? ALL.filter(function (f) { return f.indexOf(pick) >= 0 }) : ALL
if (!wanted.length) {
  console.error('没有匹配的测试文件：' + pick)
  console.error('可选：' + ALL.join(', '))
  process.exit(2)
}

console.log('='.repeat(69))
console.log(' 青春有局 · 核心纯函数单元测试（_tools/unittest）')
console.log(' node ' + process.version + ' · ' + new Date().toLocaleString('zh-CN', { hour12: false }))
console.log(' 被测：gateway/lib/format.js  gateway/middleware/validate.js')
console.log('       gateway/errors.js      gateway/lib/studentno.js')
console.log(' 不加载云 SDK、不连数据库、不写任何文件。')
console.log('='.repeat(69))

wanted.forEach(function (f) {
  h.beginFile(f)
  require(path.join(__dirname, f))
})

h.run().catch(function (e) {
  console.error('[unittest] 运行器自身异常：', e)
  process.exitCode = 2
})
