// =============================================================
// 学号校验
// -------------------------------------------------------------
// 为什么**不做「每个学校一条正则」的全量学号格式表**：
//
//   1) 没有权威的跨校数据集。各校编码规则年年在变（位数、字母前缀都改过），
//      连南京大学信息化中心自己的「常用正则表达式参考」页都写着
//      「人员编码标准可能会因为学校政策变动导致有些年份不一样，
//        因此请以实际情况为准」。
//      网上零散汇总的错误率很高，照抄 = 用错误的正则把真实学生挡在门外。
//
//   2) 学号格式**不是安全边界**。真正的门槛是「你能收到这所学校域名邮箱里的
//      验证码」。只要格式对，2026test 一样能过 —— 加正则并不提高安全性，
//      只提高误伤率。
//
//   3) 误伤的代价远大于漏放：挡掉一个真学生 = 他无法使用产品；
//      放过一个假学号 = 还有管理员人工审核兜底。
//
// 所以这里只做三件「便宜、几乎不误伤、但能挡住绝大多数乱填」的事：
//   A. 挡占位/垃圾值（test / 123456 / 全同一字符 / 年份+test）
//   B. 形态合理性（长度、字符集、至少两位数字）
//   C. **与已验证的教育邮箱账号交叉核对** —— 很多学校的教育邮箱就是
//      「学号@学校域名」，这条比任何正则都强，而且是免费的
//   D. 可选：config.EDU_STUDENT_NO[school] 给某所学校配精确正则
//      （默认空表；只对确实查证过的学校加，宁缺毋滥）
// =============================================================

const MIN_LEN = 4
const MAX_LEN = 20

// 一眼假的占位值。只收「真实学号不可能长这样」的模式，避免误伤。
const JUNK = [
  // 真学号不可能含 "test"/"demo" 这类词，所以这条可以放宽到「任意位置包含」
  // —— 覆盖 2026test、2026test01、test123、demo01 这些变体。
  /test/i,
  /demo/i,
  /^(admin|root|guest|user|abc|abcd|abc123|qwerty|password)$/i,
  /^(123456|1234567|12345678|123456789|0123456789)$/,
  /^0+$/,
  /^(\d)\1{5,}$/ // 6 位以上全同一个数字（000000 / 888888 …）
]

// 归一化：去空白、全角转半角、去掉常见的分隔符（学生常写成 2023-1001 / 2023 1001）
function normalize(v) {
  let s = String(v == null ? '' : v)
  s = s.replace(/[\uFF10-\uFF19]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  s = s.replace(/[\uFF21-\uFF3A]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  s = s.replace(/[\uFF41-\uFF5A]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  return s.replace(/[\s\-_]/g, '')
}

function isJunk(s) {
  for (let i = 0; i < JUNK.length; i++) if (JUNK[i].test(s)) return true
  return false
}

// 从教育邮箱里提取「看起来就是学号」的账号名。
//   b20230101@x.edu.cn   → b20230101
//   20230101@x.edu.cn    → 20230101
//   zhangsan@x.edu.cn    → ''（姓名式账号名，不作为学号线索）
function emailStudentNo(email) {
  const local = String(email || '').split('@')[0].toLowerCase().trim()
  if (!local) return ''
  if (/^\d{6,14}$/.test(local)) return local
  if (/^[a-z]{1,3}\d{6,}$/.test(local)) return local
  return ''
}

// 两个学号是否「实质相同」：允许一方包含另一方（有些学校邮箱带学院/年级前缀），
// 但太短的一方不参与包含判断，避免 "2021" 命中 "b20231105" 这种误判。
function sameNo(a, b) {
  const x = String(a || '').toLowerCase()
  const y = String(b || '').toLowerCase()
  if (!x || !y) return false
  if (x === y) return true
  if (x.length >= 6 && y.includes(x)) return true
  if (y.length >= 6 && x.includes(y)) return true
  return false
}

// A + B + D：形态与本校规则
function checkShape(school, studentNo, table) {
  const sn = normalize(studentNo)
  if (sn.length < MIN_LEN) return { ok: false, msg: '学号至少 4 位' }
  if (sn.length > MAX_LEN) return { ok: false, msg: '学号最长 20 位' }
  if (!/^[A-Za-z0-9]+$/.test(sn)) return { ok: false, msg: '学号只能包含数字和字母，请去掉空格或符号' }
  if ((sn.match(/\d/g) || []).length < 2) return { ok: false, msg: '学号里应该有至少两位数字' }
  if (isJunk(sn)) return { ok: false, msg: '这个学号看起来像随手填的，请填学生证上的真实学号' }
  const re = (table || {})[school]
  if (re && !re.test(sn)) return { ok: false, msg: '学号格式与该校的编码规则不符，请对照学生证再填一次' }
  return { ok: true, studentNo: sn }
}

// C：邮箱账号 ↔ 学号
// 只有「邮箱账号名确实是学号形态」时才校验；姓名式账号名一律放行。
function checkEmailMatch(studentNo, email) {
  const fromMail = emailStudentNo(email)
  if (!fromMail) return { ok: true }
  if (sameNo(studentNo, fromMail)) return { ok: true }
  return {
    ok: false,
    msg: '你填的学号与学校邮箱账号对不上（邮箱是 ' + fromMail + '@…）。请核对后重填，或直接用邮箱账号那一串数字'
  }
}

module.exports = { normalize, isJunk, emailStudentNo, sameNo, checkShape, checkEmailMatch, MIN_LEN, MAX_LEN }
