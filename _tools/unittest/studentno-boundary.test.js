// =============================================================
// gateway/lib/studentno.js 边界补充单测
//
// 原有 miniprogram-1/_tools/check-studentno.js 已覆盖 43 条断言（主流程）；
// 这里只补它没钉死的「边界值」：4/20 位长度、6–14 位邮箱账号、
// 6 位 sameNo 包含阈值、大小写、全角字母、本校规则只对本校生效。
// 不改生产代码，也不重复原有断言。
// =============================================================
'use strict'

const path = require('path')
const h = require('./harness')
const suite = h.suite, test = h.test, eq = h.eq

const sn = require(path.join(__dirname, '..', '..', 'miniprogram-1', 'cloudfunctions', 'gateway', 'lib', 'studentno.js'))

// ─────────────────────────────────────────────────────────────
suite('studentno.js · 长度边界（MIN_LEN=4 / MAX_LEN=20）', () => {
  test('常量与实现一致：MIN_LEN=4，MAX_LEN=20', () => {
    eq([sn.MIN_LEN, sn.MAX_LEN], [4, 20])
  })

  test('4 位：刚好达到下界 → 通过', () => {
    eq(sn.checkShape('某大学', '2023'), { ok: true, studentNo: '2023' })
  })

  test('3 位：差一位到下界 → 学号至少 4 位', () => {
    eq(sn.checkShape('某大学', '202'), { ok: false, msg: '学号至少 4 位' })
  })

  test('20 位：刚好达到上界 → 通过', () => {
    const twenty = '2023' + '0'.repeat(16)
    eq(twenty.length, 20)
    eq(sn.checkShape('某大学', twenty), { ok: true, studentNo: twenty })
  })

  test('21 位：超一位 → 学号最长 20 位', () => {
    const twentyOne = '2023' + '0'.repeat(17)
    eq(twentyOne.length, 21)
    eq(sn.checkShape('某大学', twentyOne), { ok: false, msg: '学号最长 20 位' })
  })

  test('4 位但只有 1 个数字 → 学号里应该有至少两位数字', () => {
    eq(sn.checkShape('某大学', 'abc1'), { ok: false, msg: '学号里应该有至少两位数字' })
  })
})

// ─────────────────────────────────────────────────────────────
suite('studentno.js · normalize 边界', () => {
  test('全角字母 + 全角数字 → 半角', () => {
    eq(sn.normalize('ＡＢ２０２３'), 'AB2023')
  })

  test('制表符 / 换行 / 下划线也去掉', () => {
    eq(sn.normalize('\t2023\n1001 '), '20231001')
    eq(sn.normalize('2023_1001'), '20231001')
  })

  test('归一化后的全角学号可过形态校验', () => {
    eq(sn.checkShape('某大学', '２０２３１００１'), { ok: true, studentNo: '20231001' })
  })
})

// ─────────────────────────────────────────────────────────────
suite('studentno.js · emailStudentNo 的 6–14 位 / 1–3 位字母前缀', () => {
  test('6 位数字：下界通过', () => {
    eq(sn.emailStudentNo('123456@muc.edu.cn'), '123456')
  })

  test('5 位数字：差一位 → 不当作学号线索', () => {
    eq(sn.emailStudentNo('12345@muc.edu.cn'), '')
  })

  test('14 位数字：上界通过；15 位 → 不猜', () => {
    eq(sn.emailStudentNo('12345678901234@muc.edu.cn'), '12345678901234')
    eq(sn.emailStudentNo('123456789012345@muc.edu.cn'), '')
  })

  test('字母前缀 3 位通过；4 位不算学号形态', () => {
    eq(sn.emailStudentNo('abc123456@muc.edu.cn'), 'abc123456')
    eq(sn.emailStudentNo('abcd123456@muc.edu.cn'), '')
  })

  test('邮箱账号与域名大写 → 输出小写学号', () => {
    eq(sn.emailStudentNo('B20231001@MUC.EDU.CN'), 'b20231001')
  })
})

// ─────────────────────────────────────────────────────────────
suite('studentno.js · sameNo 的 6 位包含阈值', () => {
  test('较长一方含 6 位短串 → 视为同一学号', () => {
    eq(sn.sameNo('123456', 'b123456789'), true)
    eq(sn.sameNo('b123456789', '123456'), true)
  })

  test('只有 5 位的一方不参与包含 → 不算同一学号', () => {
    eq(sn.sameNo('12345', 'b123456789'), false)
  })

  test('大小写不敏感', () => {
    eq(sn.sameNo('B20231001', 'b20231001'), true)
    eq(sn.sameNo('b20231001', '20231001'), true)
  })
})

// ─────────────────────────────────────────────────────────────
suite('studentno.js · 本校规则与邮箱一致性边界', () => {
  const TABLE = { '甲大学': /^\d{8}$/ }

  test('本校规则只对该校生效：甲大学拒绝字母前缀，乙大学仍走通用校验', () => {
    eq(sn.checkShape('甲大学', 'b20231001', TABLE), {
      ok: false, msg: '学号格式与该校的编码规则不符，请对照学生证再填一次'
    })
    eq(sn.checkShape('乙大学', 'b20231001', TABLE), { ok: true, studentNo: 'b20231001' })
  })

  test('邮箱账号大写 → 仍能通过邮箱比对', () => {
    eq(sn.checkEmailMatch('20231001', '20231001@MUC.EDU.CN').ok, true)
    eq(sn.checkEmailMatch('B20231001', 'b20231001@muc.edu.cn').ok, true)
  })
})
