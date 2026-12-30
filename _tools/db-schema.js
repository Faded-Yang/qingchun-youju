// =============================================================
// _tools/db-schema.js —— 数据库 schema 的对外引用入口
//
// 唯一的 schema 常量定义在 gateway/lib/schema.js（纯常量、不 require SDK），
// 这里只是薄包装，供迁移脚本、自检脚本、文档与 _tools 下的测试引用。
// 不要在别处再抄一份集合名，否则文档 / 代码会漂移。
//
// 用法：
//   node _tools/db-schema.js            打印集合数 / 索引 / 字段摘要
//   node _tools/db-schema.js --json     输出 JSON（供其它脚本消费）
//   node _tools/db-schema.js --check    静态对账 gateway 里的集合引用与 schema
// =============================================================
'use strict'

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const GATEWAY = path.join(ROOT, 'miniprogram-1', 'cloudfunctions', 'gateway')
const schema = require(path.join(GATEWAY, 'lib', 'schema.js'))

// 扫 gateway 源码里实际访问的集合名：
//   db.collection('x') / tx.collection('x') / withColl('x', ...)
//   以及 withColl(COLL_X, ...) / countOf(COLL_X, ...) 里的 COLL_* 常量
// 目的：防止代码里悄悄出现 schema 之外的旧集合名（例如 verifies）。
function collectReferenced() {
  const out = [] // { name, file, line }
  const files = []
  function walk(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
      if (d.name === 'node_modules') return
      const p = path.join(dir, d.name)
      if (d.isDirectory()) walk(p)
      else if (/\.js$/.test(d.name)) files.push(p)
    })
  }
  walk(GATEWAY)
  // 别名：与 gateway/lib/db.js 的导出常量一一对应（历史命名：COLL_ACTS / COLL_MSGS / COLL_SCHOOLS…）
  const alias = {
    COLL_USERS: schema.COLLECTIONS.USERS,
    COLL_ACTS: schema.COLLECTIONS.ACTIVITIES,
    COLL_PARTICIPANTS: schema.COLLECTIONS.ACTIVITY_PARTICIPANTS,
    COLL_MSGS: schema.COLLECTIONS.MESSAGES,
    COLL_SCHOOLS: schema.COLLECTIONS.SCHOOLS,
    COLL_CHAT: schema.COLLECTIONS.CHAT,
    COLL_BANS: schema.COLLECTIONS.CHAT_BANS,
    COLL_FLAGS: schema.COLLECTIONS.CHAT_FLAGS,
    COLL_CODES: schema.COLLECTIONS.VERIFY_CODES,
    COLL_VERIFICATIONS: schema.COLLECTIONS.VERIFICATIONS,
    COLL_ADMINS: schema.COLLECTIONS.ADMINS
  }
  files.forEach((p) => {
    const rel = path.relative(ROOT, p).replace(/\\/g, '/')
    const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/)
    lines.forEach((line, i) => {
      let m
      const reLit = /(?:collection|withColl)\(\s*'([a-z_]+)'/g
      while ((m = reLit.exec(line))) out.push({ name: m[1], file: rel, line: i + 1, via: 'literal' })
      const reAlias = /(?:collection|withColl|countOf)\(\s*(COLL_[A-Z_]+)/g
      while ((m = reAlias.exec(line))) {
        const name = alias[m[1]] || '?'
        out.push({ name: name, file: rel, line: i + 1, via: m[1] })
      }
    })
  })
  return out
}

function check() {
  let failed = 0
  const fail = (m) => { failed++; console.log('  ✗ ' + m) }
  const ok = (m) => console.log('  ✓ ' + m)

  console.log('\n=== 1) 集合清单 ===')
  const names = schema.COLLECTION_LIST.slice()
  const uniq = new Set(names)
  if (names.length !== 11) fail('集合数应为 11，实际 ' + names.length)
  else ok('11 个集合')
  if (uniq.size !== names.length) fail('集合名有重复')
  else ok('集合名无重复')
  if (names.indexOf('verifies') >= 0) fail('旧集合 verifies 仍在清单里')
  else ok('旧集合 verifies 已移除')
  if (names.indexOf('activity_participants') < 0) fail('缺 activity_participants')
  if (names.indexOf('verifications') < 0) fail('缺 verifications')
  if (names.indexOf('activity_participants') >= 0 && names.indexOf('verifications') >= 0) ok('新增 activity_participants / verifications')

  console.log('\n=== 2) gateway 集合引用 ∈ schema ===')
  const refs = collectReferenced()
  const bad = refs.filter((r) => names.indexOf(r.name) < 0)
  refs.forEach((r) => { if (r.name === 'verifies') fail(r.file + ':' + r.line + ' 仍在访问旧集合 verifies') })
  bad.forEach((r) => fail(r.file + ':' + r.line + ' 访问了 schema 之外的集合: ' + r.name))
  if (!bad.length) ok('全部 ' + refs.length + ' 处集合引用都在 11 个集合内')
  const used = {}
  refs.forEach((r) => { used[r.name] = true })
  const unused = names.filter((n) => !used[n])
  if (unused.length) console.log('  ! schema 里有、gateway 未直接引用（迁移/测试用）：' + unused.join(', '))
  else ok('11 个集合全部被 gateway 直接引用')

  console.log('\n=== 3) 旧字段残留 ===')
  // 只做「旧集合/旧字段不再被写」的硬检查；owner/participants 的历史兜底读取是允许的
  // （迁移前兼容），所以旧字段残留用提示而非失败；真正的删除由迁移脚本 + migrate 测试断言。
  const legacyWarn = []
  const gwFiles = []
  ;(function walk(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
      if (d.name === 'node_modules') return
      const p = path.join(dir, d.name)
      if (d.isDirectory()) walk(p)
      else if (/\.js$/.test(d.name)) gwFiles.push(p)
    })
  })(GATEWAY)
  gwFiles.forEach((p) => {
    const rel = path.relative(ROOT, p).replace(/\\/g, '/')
    const src = fs.readFileSync(p, 'utf8')
    if (/withColl\(\s*'verifies'|collection\(\s*'verifies'\)/.test(src)) fail(rel + ' 仍在访问 verifies 集合')
    if (rel.endsWith('actions/activity.js') && /query\s*=\s*db\.collection\('activities'\)\.where\(\{\s*'participants\.openid'/.test(src)) {
      fail(rel + ' mine(kind=join) 仍在用 participants.openid 查询')
    }
    if (rel.endsWith('actions/user.js') && /\bupsertVerification\(/.test(src)) fail(rel + ' 仍在调用旧 upsertVerification 写 users.verifications 数组')
    if (rel.endsWith('actions/activity.js') && /participants\s*:\s*\[\]/.test(src)) fail(rel + ' 仍在 publish 写 participants 数组')
    if (/ownerOpenid/.test(src) || /activity_participants|verifications/.test(src)) legacyWarn.push(rel)
  })
  ok('未发现对旧集合 verifies 的访问')
  console.log('  ! 历史兼容兜底读取仍保留（迁移前数据）：见 lib/repo.js / lib/user.js 注释')

  console.log('\n=== 4) 索引声明 ===')
  const need = [
    ['activity_participants', ['activityId', 'joinedAt']],
    ['activity_participants', ['openid', 'joinedAt']],
    ['verifications', ['openid', 'school'], true],
    ['verifications', ['status', 'at']],
    ['activities', ['status', 'startTime']],
    ['activities', ['school', 'status']],
    ['activities', ['_openid', 'createdAt']],
    ['activities', ['ownerOpenid', 'createdAt']],
    ['messages', ['to', 'read', 'createdAt']],
    ['chat', ['roomId', 'createdAt']],
    ['verify_codes', ['openid', 'email', 'createdAt']],
    ['chat_flags', ['createdAt']]
  ]
  need.forEach(([coll, keys, unique]) => {
    const hit = schema.INDEXES.find((x) => x.collection === coll && x.keys.map((k) => k.field).join(',') === keys.join(','))
    if (!hit) fail('缺索引声明：' + coll + '(' + keys.join(',') + ')')
    else if (unique && !hit.unique) fail('索引 ' + coll + '(' + keys.join(',') + ') 应声明 unique')
  })
  ok('任务要求的 ' + need.length + ' 条索引声明齐全（共 ' + schema.INDEXES.length + ' 条）')

  console.log('\n=== 5) 字段清单 ===')
  Object.keys(schema.FIELDS).forEach((coll) => {
    if (names.indexOf(coll) < 0) fail('FIELDS 里有 schema 之外的集合: ' + coll)
  })
  ;['activity_participants', 'verifications', 'activities', 'chat', 'chat_flags', 'users'].forEach((c) => {
    if (!schema.FIELDS[c]) fail('FIELDS 缺 ' + c)
  })
  const dupWithin = []
  Object.keys(schema.FIELDS).forEach((c) => {
    const f = schema.FIELDS[c]
    if (new Set(f).size !== f.length) dupWithin.push(c)
  })
  if (dupWithin.length) fail('FIELDS 内字段重复: ' + dupWithin.join(', '))
  else ok('FIELDS 无重复字段')
  ok('FIELDS 覆盖 ' + Object.keys(schema.FIELDS).length + ' 个集合')

  console.log('\n=== 结果 ===')
  if (failed) { console.log('  ✗ ' + failed + ' 项未通过'); process.exitCode = 1 }
  else console.log('  ✓ 全部通过')
  return failed
}

function summary() {
  console.log('集合数：' + schema.COLLECTION_LIST.length)
  schema.COLLECTION_LIST.forEach((c, i) => console.log('  ' + String(i + 1).padStart(2) + '. ' + c + '  (' + (schema.PRIMARY_KEYS[c] || '') + ')'))
  console.log('索引声明：' + schema.INDEXES.length)
  schema.INDEXES.forEach((x) => console.log('  - ' + x.collection + '(' + x.keys.map((k) => k.field + ' ' + k.order).join(', ') + ')' + (x.unique ? ' UNIQUE' : '') + '  ' + x.why))
}

if (require.main === module) {
  if (process.argv.indexOf('--check') >= 0) check()
  else if (process.argv.indexOf('--json') >= 0) console.log(JSON.stringify(schema, null, 2))
  else summary()
}

module.exports = Object.assign({}, schema, { collectReferenced, check, summary })
