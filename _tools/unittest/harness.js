// =============================================================
// _tools/unittest/harness.js —— 极简单元测试断言器（零依赖）
//
// 为什么不用 jest / mocha：
//   1) 仓库是纯 CJS + Node，没有 npm 依赖，离线也能跑；
//   2) 作业要的就是「断言 + 通过/失败数 + 非 0 退出码」，几十行就够；
//   3) 读测试的人不必先学一个测试框架。
//
// 用法：*.test.js 里 require('./harness')，用 suite/test 注册；
//       run-tests.js 负责按顺序加载并逐个执行（支持 async）。
// =============================================================
'use strict'

const assert = require('node:assert/strict')

const cases = []
const failures = []
let currentFile = ''
let currentSuite = ''
const state = { assertions: 0, passed: 0, failed: 0 }

function beginFile(name) {
  currentFile = name
  currentSuite = ''
}

function suite(name, define) {
  currentSuite = name
  define()
}

function test(name, fn) {
  cases.push({ file: currentFile, suite: currentSuite, name: name, fn: fn })
}

function eq(actual, expected, label) {
  state.assertions++
  assert.deepStrictEqual(actual, expected, label || undefined)
}

function ok(value, label) {
  state.assertions++
  assert.ok(value, label || '期望为真')
}

function checkError(err, expected, label) {
  if (!expected) return
  const where = label ? label + ' · ' : ''
  if (expected.name) assert.equal(err.name, expected.name, where + 'error.name')
  if (expected.code) assert.equal(err.code, expected.code, where + 'error.code')
  if (expected.message) assert.equal(err.message, expected.message, where + 'error.message')
  if (expected.messageIncludes) {
    assert.ok(String(err.message).includes(expected.messageIncludes),
      where + 'error.message 应包含 ' + JSON.stringify(expected.messageIncludes) + '，实际：' + err.message)
  }
  if (expected.instance) assert.ok(err instanceof expected.instance, where + 'error 类型')
}

// 同步函数应抛出预期错误：校验 name / code / message 后把 error 返回给用例继续断言。
function throws(fn, expected, label) {
  state.assertions++
  let err = null
  try { fn() } catch (e) { err = e }
  if (!err) assert.fail((label || '期望抛错') + '，但没有抛错')
  checkError(err, expected, label)
  return err
}

// async 函数应抛错（validate() 返回的中间件是 async）。
async function rejects(fn, expected, label) {
  state.assertions++
  let err = null
  try { await fn() } catch (e) { err = e }
  if (!err) assert.fail((label || '期望 reject') + '，但没有抛错')
  checkError(err, expected, label)
  return err
}

async function run() {
  let lastFile = null
  let lastSuite = null
  for (const c of cases) {
    if (c.file !== lastFile) {
      lastFile = c.file
      lastSuite = null
      console.log('')
      console.log('='.repeat(69))
      console.log('  ' + c.file)
      console.log('='.repeat(69))
    }
    if (c.suite !== lastSuite) {
      lastSuite = c.suite
      console.log('')
      console.log('── ' + c.suite)
    }
    try {
      await c.fn()
      state.passed++
      console.log('  ✓ ' + c.name)
    } catch (e) {
      state.failed++
      failures.push({ file: c.file, suite: c.suite, name: c.name, error: e })
      console.log('  ✗ ' + c.name)
      const lines = String((e && e.stack) || e).split('\n').slice(0, 5)
      lines.forEach(function (line) { console.log('      ' + line) })
    }
  }

  console.log('')
  console.log('-'.repeat(69))
  console.log(' 汇总：通过 ' + state.passed + ' / ' + cases.length + ' 条用例，失败 ' + state.failed + '；断言 ' + state.assertions + ' 条')
  console.log(' 结果：' + (state.failed ? 'FAIL' : 'PASS'))
  if (state.failed) {
    console.log(' 失败用例：')
    failures.forEach(function (f) { console.log('  - [' + f.file + '] ' + f.name) })
    process.exitCode = 1
  }
  return state
}

module.exports = { beginFile, suite, test, eq, ok, throws, rejects, run, state }
