// =============================================================
// services / store / error 的静态对账（Node 直接跑，不进小程序包）
//
//   node _tools/check-services.js
//
// 为什么需要它：这次重构把「action 名」和「错误码」从 14 个页面里抽出来集中管理，
// 抽出来的代价是**两侧可能对不上**，而且对不上的时候谁都不会报错 ——
// 页面调一个不存在的 action，云函数回 NO_ACTION「未知操作：xxx」，用户只看到
// 「操作不存在」；云函数抛一个码表没登记的 code，用户只看到兜底文案。
// 这两种错都必须在上线前被机械地找出来，不能靠人肉 grep。
//
// 检查 5 件事：
//   1. services/*.js 里用到的 action 都能在 cloudfunctions/gateway/actions/*.js 找到
//   2. cloudfunctions 会抛的 code 都在 utils/error.js 的码表里
//   3. pages/ 里出现过的 code 字面量都在码表里（防止迁移动到一半漏掉分支）
//   4. 所有新模块能在 CommonJS 下正确加载（wx 打桩，纯 require 冒烟）
//   5. 数据库 schema 对账（2026-12 新增）：11 集合引用 / 索引声明 / 旧集合 verifies 不再被访问
//      —— 实现在 _tools/db-schema.js，子进程跑 --check，失败计入本脚本失败
// =============================================================
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const ACTIONS_DIR = path.join(ROOT, 'cloudfunctions', 'gateway', 'actions')
const CLOUD_DIR = path.join(ROOT, 'cloudfunctions')
const SERVICES_DIR = path.join(ROOT, 'services')
const ERROR_FILE = path.join(ROOT, 'utils', 'error.js')

let failed = 0
function fail(msg) { failed++; console.log('  ✗ ' + msg) }
function ok(msg) { console.log('  ✓ ' + msg) }
function head(t) { console.log('\n=== ' + t + ' ===') }

function walk(dir, out) {
  out = out || []
  if (!fs.existsSync(dir)) return out
  fs.readdirSync(dir).forEach(function (name) {
    const p = path.join(dir, name)
    const st = fs.statSync(p)
    if (st.isDirectory()) {
      if (name === 'node_modules') return
      walk(p, out)
    } else if (/\.js$/.test(name)) {
      out.push(p)
    }
  })
  return out
}

function rel(p) { return path.relative(ROOT, p).replace(/\\/g, '/') }

// =============================================================
// 1. 云函数侧：导出块里深度为 1 的方法名 = action 名
//
// 为什么要按花括号深度扫、而不是正则捞函数名：方法体里的 `if (...)` / `.map(...)`
// 长得和「具名方法」一模一样，只按行首缩进捞会把 `if` 当成 action。
// =============================================================
function netBraces(line) {
  let n = 0
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '{') n++
    else if (line[i] === '}') n--
  }
  return n
}

function extractActions(src) {
  const lines = src.split(/\r?\n/)
  const names = []
  let depth = 0
  let inExports = false
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    if (!inExports) {
      if (/^module\.exports\s*=\s*\{/.test(t)) {
        inExports = true
        depth = 1
      }
      continue
    }
    if (depth === 1) {
      const m = /^(?:async\s+)?([A-Za-z_$][\w$]*)\s*\(/.exec(t)
      // if / for / while / switch / return 这些不是 action 名
      if (m && ['if', 'for', 'while', 'switch', 'return', 'catch'].indexOf(m[1]) < 0) names.push(m[1])
    }
    depth += netBraces(lines[i])
    if (depth <= 0) break
  }
  return names
}

function collectCloudActions() {
  const map = {} // action -> 文件名
  fs.readdirSync(ACTIONS_DIR).forEach(function (name) {
    if (!/\.js$/.test(name)) return
    const list = extractActions(fs.readFileSync(path.join(ACTIONS_DIR, name), 'utf8'))
    list.forEach(function (a) { map[a] = name })
  })
  return map
}

// =============================================================
// 2. 服务侧：也只认 invoke('xxx', ...) 的第一个字符串参数
// =============================================================
function collectServiceActions() {
  const map = {} // file -> [action]
  fs.readdirSync(SERVICES_DIR).forEach(function (name) {
    if (!/\.js$/.test(name)) return
    const src = fs.readFileSync(path.join(SERVICES_DIR, name), 'utf8')
    const list = []
    const re = /invoke\(\s*'([A-Za-z][\w]*)'/g
    let m
    while ((m = re.exec(src))) list.push(m[1])
    map[name] = list
  })
  return map
}

// =============================================================
// 3. 错误码：云函数会抛的 + 页面引用过的
// =============================================================
function collectCloudCodes() {
  const map = {} // code -> [位置]
  const add = function (code, at) { (map[code] = map[code] || []).push(at) }
  walk(CLOUD_DIR).forEach(function (p) {
    const src = fs.readFileSync(p, 'utf8')
    const lines = src.split(/\r?\n/)
    lines.forEach(function (line, i) {
      const at = rel(p) + ':' + (i + 1)
      let m
      // bad('人话', 'CODE')
      const reBad = /\bbad\([^)]*,\s*'([A-Z][A-Z0-9_]{2,})'\s*\)/g
      while ((m = reBad.exec(line))) add(m[1], at)
      // { code: 'CODE' } / code: code || 'BAD_PARAM'
      const reProp = /code:\s*'([A-Z][A-Z0-9_]{2,})'|code\s*\|\|\s*'([A-Z][A-Z0-9_]{2,})'/g
      while ((m = reProp.exec(line))) add(m[1] || m[2], at)
      // 三元赋给变量：const code = xxx ? 'AMAP_KEY_INVALID' : 'AMAP_FAIL'
      const reTernary = /\bcode\s*=[^?]*\?\s*'([A-Z][A-Z0-9_]{2,})'\s*:\s*'([A-Z][A-Z0-9_]{2,})'/g
      while ((m = reTernary.exec(line))) { add(m[1], at); add(m[2], at) }
    })
  })
  return map
}

function collectPageCodes() {
  const map = {}
  const add = function (code, at) { (map[code] = map[code] || []).push(at) }
  const files = walk(path.join(ROOT, 'pages'))
    .concat(walk(path.join(ROOT, 'components')))
    .concat(walk(path.join(ROOT, 'custom-tab-bar')))
    .concat([path.join(ROOT, 'app.js')].filter(function (p) { return fs.existsSync(p) }))
  files.forEach(function (p) {
    const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/)
    lines.forEach(function (line, i) {
      const at = rel(p) + ':' + (i + 1)
      let m
      // e.code === 'NOT_VERIFIED' / e.code == "X"
      const reCmp = /[.\w\]]code\s*={2,3}\s*['"]([A-Z][A-Z0-9_]{2,})['"]/g
      while ((m = reCmp.exec(line))) add(m[1], at)
      // 码 → 文案 的映射表：NEED_EVIDENCE: '请上传证件照片'
      const reMap = /^\s*([A-Z][A-Z0-9_]{2,})\s*:\s*['"]/g
      while ((m = reMap.exec(line))) add(m[1], at)
      // switch/case 'CODE'
      const reCase = /\bcase\s+['"]([A-Z][A-Z0-9_]{2,})['"]/g
      while ((m = reCase.exec(line))) add(m[1], at)
    })
  })
  return map
}

// =============================================================
// 4. 跑
// =============================================================
function main() {
  const CODES = require(ERROR_FILE).CODES
  const cloudActions = collectCloudActions()
  const cloudActionList = Object.keys(cloudActions).sort()

  head('1) services → cloudfunctions action 覆盖')
  const svc = collectServiceActions()
  const used = []
  Object.keys(svc).sort().forEach(function (f) {
    if (f === 'index.js') return
    const list = svc[f]
    list.forEach(function (a) { if (used.indexOf(a) < 0) used.push(a) })
    const bad = list.filter(function (a) { return !cloudActions[a] })
    console.log('  ' + f.padEnd(14) + list.length + ' 个 action' + (bad.length ? '  ← 不存在: ' + bad.join(', ') : ''))
    bad.forEach(function (a) { fail(rel(path.join(SERVICES_DIR, f)) + ' 用了云函数没有的 action: ' + a) })
  })
  const missingInSvc = cloudActionList.filter(function (a) { return used.indexOf(a) < 0 })
  console.log('')
  ok('云函数共 ' + cloudActionList.length + ' 个 action，services 覆盖 ' + used.length + ' 个')
  if (missingInSvc.length) {
    console.log('  ! 云函数有、services 还没包（页面若直接调它，迁移就漏了）：' + missingInSvc.join(', '))
  }
  if (used.length === cloudActionList.length) ok('services 已覆盖全部 action')

  head('2) 云函数会抛的 code → 码表')
  const cloudCodes = collectCloudCodes()
  const cloudCodeList = Object.keys(cloudCodes).sort()
  const unmapped = cloudCodeList.filter(function (c) { return !CODES[c] })
  console.log('  云函数抛出 ' + cloudCodeList.length + ' 个不同 code')
  console.log('  ' + cloudCodeList.join(' '))
  unmapped.forEach(function (c) { fail('码表缺 ' + c + '（' + cloudCodes[c][0] + '）→ 用户只会看到兜底文案') })
  if (!unmapped.length) ok('全部已登记')

  head('3) pages 引用过的 code → 码表')
  const pageCodes = collectPageCodes()
  const pageCodeList = Object.keys(pageCodes).sort()
  const pageUnmapped = pageCodeList.filter(function (c) { return !CODES[c] })
  console.log('  页面引用 ' + pageCodeList.length + ' 个不同 code')
  console.log('  ' + pageCodeList.join(' '))
  pageUnmapped.forEach(function (c) { fail('码表缺 ' + c + '（' + pageCodes[c][0] + '）') })
  if (!pageUnmapped.length) ok('全部已登记')

  head('4) 码表里没人用的条目（可能是历史遗留，可删）')
  const allUsed = {}
  cloudCodeList.concat(pageCodeList).forEach(function (c) { allUsed[c] = true })
  const unused = Object.keys(CODES).filter(function (c) { return !allUsed[c] })
  console.log('  ' + (unused.length ? unused.join(' ') : '（无）'))

  // -----------------------------------------------------------------
  // 6. 数据库 schema 对账（2026-12 重构新增）
  //    11 个集合 / 索引声明 / 旧集合 verifies 不再被访问 / 旧字段不再被写。
  //    实现在 _tools/db-schema.js，这里用子进程跑它的 --check，失败时把明细带出来。
  // -----------------------------------------------------------------
  head('5) DB schema 对账（11 集合 / 索引 / 旧字段）')
  const cp = require('child_process')
  const schemaTool = path.join(ROOT, '..', '_tools', 'db-schema.js')
  if (!fs.existsSync(schemaTool)) {
    fail('找不到 ' + rel(schemaTool))
  } else {
    try {
      cp.execFileSync(process.execPath, [schemaTool, '--check'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      ok('DB schema 对账通过（gateway 集合引用 ∈ 11 集合、无 verifies 访问、要求索引齐全）')
    } catch (e) {
      fail('DB schema 对账未通过：\n' + String((e.stdout || '') + (e.stderr || '')).slice(0, 3000))
    }
  }

  head('6) CommonJS 冒烟（wx 打桩，只 require + 断言导出是函数）')
  return smoke()
}

function smoke() {
  global.wx = {
    cloud: {
      callFunction: function (o) {
        const action = (o && o.data && o.data.action) || ''
        return Promise.resolve({
          result: { ok: true, data: { profile: { _id: 'smoke', nick: '冒烟', verifyStatus: 'verified' }, count: 3, action: action } }
        })
      }
    },
    showToast: function () {}
  }

  const services = require(path.join(SERVICES_DIR, 'index.js'))
  let n = 0
  Object.keys(services).forEach(function (ns) {
    const mod = services[ns]
    if (!mod || typeof mod !== 'object') return fail('services/' + ns + ' 没导出对象')
    Object.keys(mod).forEach(function (fn) {
      n++
      if (typeof mod[fn] !== 'function') fail('services.' + ns + '.' + fn + ' 不是函数')
    })
  })
  ok('services 汇总导出 ' + n + ' 个函数')

  const error = require(ERROR_FILE)
  if (typeof error.AppError !== 'function') fail('AppError 不是构造函数')
  const e = error.fromResponse({ ok: false, code: 'NOT_VERIFIED', msg: '' })
  if (!(e instanceof error.AppError) || !(e instanceof Error)) fail('AppError 原型链不对（instanceof Error 失败）')
  if (e.code !== 'NOT_VERIFIED' || !e.text || !e.route) fail('fromResponse(NOT_VERIFIED) 缺字段: ' + JSON.stringify({ c: e.code, t: e.text, r: e.route }))
  else ok('AppError: code=' + e.code + ' text=' + e.text + ' route=' + e.route)
  const dyn = error.AppError.from({ code: 'BAD_PARAM', message: '标题最多 24 个字' })
  if (dyn.text !== '标题最多 24 个字') fail('服务端具体文案应优先于静态码表，实际: ' + dyn.text)
  else ok('服务端具体 msg 优先（BAD_PARAM → ' + dyn.text + '）')
  const noisy = error.AppError.from({ code: -601002, message: 'cloud.callFunction:fail', infra: true })
  if (noisy.text !== 'cloud.callFunction:fail') fail('infra 错误应沿用 api.js 翻译后的 message')

  const store = require(path.join(ROOT, 'store', 'index.js'))
  const seen = []
  const off = store.subscribe(function (s) { seen.push(s.unread) })
  return Promise.race([
    store.ready.then(function () {
      if (!store.getState().profile) fail('store.ready 之后 profile 还是空')
      else ok('store.ready 已 resolve，profile=' + store.getState().profile.nick)
      return store.refreshUnread()
    }).then(function () {
      if (store.getState().unread !== 3) fail('refreshUnread 没写进 state: ' + store.getState().unread)
      else ok('refreshUnread → unread=3，订阅者收到 ' + seen.length + ' 次通知')
      off()
      store.setTabBarSelected(2)
      if (store.getState().tabBar.selected !== 2) fail('setTabBarSelected 无效')
      if (store.setTabBarSelected(2) !== 2) fail('setTabBarSelected 幂等性异常')
      store.setLocation({ lng: 116.3, lat: 39.9, address: 'A' })
      const before = seen.length
      store.setLocation({ lng: 116.3, lat: 39.9, address: 'A' })
      if (seen.length !== before) fail('坐标没变不该通知订阅者')
      else ok('setLocation 去重生效')
    }),
    new Promise(function (_, rej) { setTimeout(function () { rej(new Error('冒烟超时（3s）')) }, 3000) })
  ]).then(function () {
    head('结果')
    if (failed) {
      console.log('  ✗ ' + failed + ' 项未通过')
      process.exitCode = 1
    } else {
      console.log('  ✓ 全部通过')
    }
  }, function (err) {
    fail((err && err.message) || String(err))
    console.log('\n  ✗ ' + failed + ' 项未通过')
    process.exitCode = 1
  })
}

main()
