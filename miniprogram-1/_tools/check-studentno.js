// =============================================================
// lib/studentno.js 的纯函数单测（不需要云环境、不需要小程序运行时）
//
//   node miniprogram-1/_tools/check-studentno.js
//
// 为什么单独测它：学号校验是**误伤成本最高**的一段逻辑 —— 挡掉一个真学生
// 比放过一个假学号严重得多。而它又不碰数据库、不碰网络，是纯函数，
// 所以值得用最小的代价把它钉死。
// =============================================================
const path = require('path')
const sn = require(path.join(__dirname, '..', 'cloudfunctions', 'gateway', 'lib', 'studentno.js'))

let failed = 0
let passed = 0
function eq(actual, expect, label) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expect)
  if (a === e) { passed++; return }
  failed++
  console.log('  ✗ ' + label + '\n      期望 ' + e + '\n      实际 ' + a)
}
function ok(cond, label) {
  if (cond) { passed++; return }
  failed++
  console.log('  ✗ ' + label)
}
function head(t) { console.log('\n=== ' + t + ' ===') }

// ---------------------------------------------------------------
head('1) normalize：全角 / 空白 / 分隔符')
eq(sn.normalize('２０２３１００１'), '20231001', '全角数字转半角')
eq(sn.normalize(' 2023-1001 '), '20231001', '去空格与连字符')
eq(sn.normalize('2023 1001'), '20231001', '去中间空格')
eq(sn.normalize(null), '', 'null → 空串')
eq(sn.normalize(undefined), '', 'undefined → 空串')

// ---------------------------------------------------------------
head('2) isJunk：一眼假的占位值')
ok(sn.isJunk('2026test'), '2026test 是占位（用户实际踩到的）')
ok(sn.isJunk('2025TEST'), '大小写不敏感')
ok(sn.isJunk('test'), 'test')
ok(sn.isJunk('2026test01'), '年份+test+序号（用户截图里那种）也要挡住')
ok(sn.isJunk('test123'), 'test123')
ok(!sn.isJunk('2023100101'), '纯数字不受影响')
ok(sn.isJunk('123456'), '123456')
ok(sn.isJunk('88888888'), '全同一字符')
ok(sn.isJunk('admin'), 'admin')
ok(!sn.isJunk('20231001'), '正常学号不算垃圾')
ok(!sn.isJunk('b20231001'), '带字母前缀的正常学号不算垃圾')
ok(!sn.isJunk('2023100101'), '10 位正常学号不算垃圾')

// ---------------------------------------------------------------
head('3) emailStudentNo：从邮箱账号名提取学号线索')
eq(sn.emailStudentNo('20231001@muc.edu.cn'), '20231001', '纯数字账号')
eq(sn.emailStudentNo('b20231001@muc.edu.cn'), 'b20231001', '字母前缀 + 数字')
eq(sn.emailStudentNo('zhangsan@muc.edu.cn'), '', '姓名式账号不作为线索')
eq(sn.emailStudentNo('2023study@muc.edu.cn'), '', '数字开头但不是纯数字 → 不猜')
eq(sn.emailStudentNo(''), '', '空')

// ---------------------------------------------------------------
head('4) sameNo：允许包含（学院/年级前缀），但短串不参与包含')
ok(sn.sameNo('20231001', '20231001'), '完全相同')
ok(sn.sameNo('20231001', 'b20231001'), '邮箱带前缀')
ok(!sn.sameNo('2021999', '2021002'), '两个不同的 7 位学号不能互相包含')
ok(!sn.sameNo('2023', 'b20231001'), '过短的一方不参与包含判断')
ok(!sn.sameNo('', '20231001'), '空值不匹配')

// ---------------------------------------------------------------
head('5) checkShape：形态校验')
eq(sn.checkShape('某大学', '20231001').ok, true, '8 位数字通过')
eq(sn.checkShape('某大学', 'b20231001').ok, true, '字母前缀通过')
eq(sn.checkShape('某大学', '123').ok, false, '过短拒绝')
eq(sn.checkShape('某大学', '2023100112345678901234').ok, false, '过长拒绝')
eq(sn.checkShape('某大学', '2021#001').ok, false, '非法字符拒绝（normalize 后）')
eq(sn.checkShape('某大学', 'abcdef').ok, false, '没有数字拒绝')
eq(sn.checkShape('某大学', '2026test').ok, false, '占位值拒绝')
eq(sn.checkShape('某大学', '2023-1001').ok, true, '带连字符能归一化后通过')

// 可选的本校规则
const TABLE = { '测试大学': /^\d{8}$/ }
eq(sn.checkShape('测试大学', '20231001', TABLE).ok, true, '配了规则且匹配 → 通过')
eq(sn.checkShape('测试大学', 'b20231001', TABLE).ok, false, '配了规则且不匹配 → 拒绝')
eq(sn.checkShape('其他大学', 'b20231001', TABLE).ok, true, '没配规则的学校走通用校验')

// ---------------------------------------------------------------
head('6) checkEmailMatch：邮箱账号 ↔ 学号')
eq(sn.checkEmailMatch('20231001', '20231001@muc.edu.cn').ok, true, '一致 → 通过')
eq(sn.checkEmailMatch('20231002', '20231001@muc.edu.cn').ok, false, '不一致 → 拒绝')
eq(sn.checkEmailMatch('20231001', 'zhangsan@muc.edu.cn').ok, true, '姓名式账号 → 不校验，放行')
eq(sn.checkEmailMatch('20231001', '').ok, true, '没有邮箱（证件路径）→ 不校验')
ok(sn.checkEmailMatch('20231002', '20231001@muc.edu.cn').msg.indexOf('20231001') >= 0,
  '拒绝文案里要带上邮箱账号，方便用户改')

// ---------------------------------------------------------------
head('结果')
if (failed) {
  console.log('  ✗ ' + failed + ' 项未通过（通过 ' + passed + '）')
  process.exitCode = 1
} else {
  console.log('  ✓ 全部通过（' + passed + ' 条断言）')
}
