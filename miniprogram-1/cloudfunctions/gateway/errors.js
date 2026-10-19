// =============================================================
// 错误码表 + AppError
//
// 设计原则（重要，别推翻）：
//   1. 响应信封由 toEnvelope() 一处产出，逻辑与重构前的 index.js **逐字节一致**：
//        { ok:false, code: e.code || 'SERVER_ERROR', msg: e.message || FALLBACK }
//      所以「某个码没有 message」时，兜底文案是全表统一的，不是按码给默认文案。
//      TABLE 里的 msg 只用于「构造时省略 message」和日志，不参与信封兜底。
//   2. 新增代码请用「规范码」（规范码 = 下面 TABLE 里带 group 的那批）。
//      历史码全部原样保留 —— 前端 utils/api.js 以及页面里已经在按码分支
//      （BANNED / NOT_VERIFIED / NOT_FOUND / NO_AMAP_KEY / AMAP_KEY_INVALID），
//      改码就是破坏兼容。历史码用 canonical 字段标注它对应哪个规范码，
//      将来要收敛时照着改，别直接删。
// =============================================================

// 分组：认证 / 权限 / 参数 / 资源 / 频控 / 系统
const GROUPS = {
  AUTH: '认证',
  PERM: '权限',
  PARAM: '参数',
  RES: '资源',
  RATE: '频控',
  SYS: '系统'
}

// 规范码 —— 新代码只用这些
const CANON = {
  // ---- 认证 ----
  NO_AUTH: { group: 'AUTH', msg: '无法获取用户身份', retry: false },
  NOT_VERIFIED: { group: 'AUTH', msg: '请先完成校园认证', retry: false },
  NEED_SCHOOL: { group: 'AUTH', msg: '请先选择你的学校', retry: false },
  // ---- 权限 ----
  LOCKED: { group: 'PERM', msg: '这个内容仅对特定用户开放', retry: false },
  FORBIDDEN: { group: 'PERM', msg: '你没有权限做这个操作', retry: false },
  ADMIN_ONLY: { group: 'PERM', msg: '需要管理员权限', retry: false },
  // ---- 参数 ----
  BAD_PARAM: { group: 'PARAM', msg: '参数不对', retry: false },
  TOO_LONG: { group: 'PARAM', msg: '内容太长了', retry: false },
  BAD_ENUM: { group: 'PARAM', msg: '选项不在允许范围内', retry: false },
  BAD_STUDENT_NO: { group: 'PARAM', msg: '学号看起来不对', retry: false },
  // 邮箱账号名与学号对不上 → 这个邮箱地址不能再走邮箱认证，必须转人工审核
  MAIL_MISMATCH: { group: 'PARAM', msg: '学校邮箱与学号对不上，邮箱认证不可用', retry: false },
  // ---- 资源 ----
  NOT_FOUND: { group: 'RES', msg: '内容不存在或已删除', retry: false },
  GONE: { group: 'RES', msg: '内容已失效', retry: false },
  ALREADY_JOINED: { group: 'RES', msg: '你已经报名过了', retry: false },
  FULL: { group: 'RES', msg: '已经满员了', retry: false },
  // ---- 频控 ----
  TOO_FAST: { group: 'RATE', msg: '操作太频繁，请稍后再试', retry: true },
  // ---- 系统 ----
  SERVER_ERROR: { group: 'SYS', msg: '服务器开小差了，请稍后再试', retry: true },
  UPSTREAM_FAIL: { group: 'SYS', msg: '上游服务暂时不可用', retry: true },
  DB_FAIL: { group: 'SYS', msg: '数据服务暂时不可用', retry: true }
}

// 历史码（重构前就在用，一个都不能改）。canonical = 对应的规范码，供将来收敛。
const LEGACY = {
  // 认证
  NO_SMTP: { group: 'AUTH', msg: '服务端还没有配置发信邮箱', canonical: 'SERVER_ERROR' },
  NO_TMPL: { group: 'AUTH', msg: '还没有配置订阅消息模板 ID', canonical: 'SERVER_ERROR' },
  // 权限
  NOT_ADMIN: { group: 'PERM', msg: '需要管理员权限', canonical: 'ADMIN_ONLY' },
  NO_PERM: { group: 'PERM', msg: '没有权限', canonical: 'FORBIDDEN' },
  NOT_MEMBER: { group: 'PERM', msg: '不是这个群的成员', canonical: 'FORBIDDEN' },
  BANNED: { group: 'PERM', msg: '你被禁言了', canonical: 'FORBIDDEN' },
  NO_PASSCODE: { group: 'PERM', msg: '服务端没有开启口令激活', canonical: 'FORBIDDEN' },
  BAD_PASSCODE: { group: 'PERM', msg: '口令不正确', canonical: 'FORBIDDEN' },
  // 参数
  BAD_WAY: { group: 'PARAM', msg: '请选择认证方式', canonical: 'BAD_ENUM' },
  BAD_LOCATION: { group: 'PARAM', msg: '缺少定位坐标', canonical: 'BAD_PARAM' },
  NEED_EVIDENCE: { group: 'PARAM', msg: '请上传证件照片', canonical: 'BAD_PARAM' },
  // 资源 / 业务状态
  ACT_CLOSED: { group: 'RES', msg: '该组局已结束', canonical: 'GONE' },
  ACT_STARTED: { group: 'RES', msg: '该组局已过开始时间', canonical: 'GONE' },
  OWN_ACT: { group: 'RES', msg: '不能报名自己发布的组局', canonical: 'FORBIDDEN' },
  DUP_JOIN: { group: 'RES', msg: '你已经报名过了', canonical: 'ALREADY_JOINED' },
  NOT_JOINED: { group: 'RES', msg: '你没有报名该组局', canonical: 'NOT_FOUND' },
  DUPLICATE_STUDENT_NO: { group: 'RES', msg: '这个学号已经完成认证了', canonical: 'ALREADY_JOINED' },
  RISKY_CONTENT: { group: 'PARAM', msg: '内容可能违规', canonical: 'BAD_PARAM' },
  // 认证流程
  NOT_SCHOOL_MAIL: { group: 'PARAM', msg: '请使用学校邮箱', canonical: 'BAD_PARAM' },
  NOT_EDU_MAIL: { group: 'PARAM', msg: '请使用教育邮箱', canonical: 'BAD_PARAM' },
  SCHOOL_NO_MAIL: { group: 'PARAM', msg: '该校暂不支持邮箱认证', canonical: 'BAD_PARAM' },
  BAD_EDU_CODE: { group: 'PARAM', msg: '邮箱验证码不正确', canonical: 'BAD_PARAM' },
  CODE_EXPIRED: { group: 'RES', msg: '验证码已过期', canonical: 'GONE' },
  TOO_FREQUENT: { group: 'RATE', msg: '操作太频繁，请稍后再试', canonical: 'TOO_FAST' },
  // 上游
  NO_AMAP_KEY: { group: 'SYS', msg: '服务端未配置高德 Key', canonical: 'UPSTREAM_FAIL' },
  AMAP_KEY_INVALID: { group: 'SYS', msg: '高德 Key 无效或额度用尽', canonical: 'UPSTREAM_FAIL' },
  AMAP_FAIL: { group: 'SYS', msg: '高德接口返回失败', canonical: 'UPSTREAM_FAIL' },
  AMAP_TIMEOUT: { group: 'SYS', msg: '高德接口超时', canonical: 'UPSTREAM_FAIL' },
  AMAP_NET: { group: 'SYS', msg: '高德接口请求失败', canonical: 'UPSTREAM_FAIL' },
  AMAP_PARSE: { group: 'SYS', msg: '高德返回内容无法解析', canonical: 'UPSTREAM_FAIL' },
  // 路由
  NO_ACTION: { group: 'PARAM', msg: '未知操作', canonical: 'BAD_PARAM' }
}

const TABLE = Object.assign({}, CANON, LEGACY)

// 信封里「错误没有 message」时的兜底文案（与重构前 index.js 完全一致）
const FALLBACK_MSG = '服务器开小差了，请稍后再试'

const CODES = Object.keys(TABLE)

function groupOf(code) {
  const hit = TABLE[code]
  return hit ? hit.group : 'SYS'
}

function canonicalOf(code) {
  const hit = TABLE[code]
  if (!hit) return 'SERVER_ERROR'
  return hit.canonical || code
}

function messageOf(code) {
  const hit = TABLE[code]
  return hit ? hit.msg : ''
}

// =============================================================
// AppError —— 业务里唯一该抛的错误类型
//   fail('NOT_VERIFIED', '请先完成校园认证后再发布组局')
//   fail('TOO_FAST', null, '等 30 秒再试')      // 第 3 个参数是给用户看的 hint
// =============================================================
class AppError extends Error {
  constructor(code, msg, hint) {
    super(msg || messageOf(code) || '操作失败')
    this.name = 'AppError'
    this.code = code || 'SERVER_ERROR'
    if (hint) this.hint = hint
    this.expected = true // 预期内错误：日志按 warn 打，不打堆栈
  }
}

// 规范写法
function fail(code, msg, hint) {
  return new AppError(code, msg, hint)
}

// 兼容写法（重构前的 bad(msg, code)，参数顺序相反）。
// 保留它是为了让「还没迁移到的模块」一行都不用改就能继续跑。
//
// ⚠ 默认码必须是 BAD_PARAM，不能跟着 AppError 的 SERVER_ERROR 走 ——
//   重构前每个 action 里的本地 bad() 都是 `code || 'BAD_PARAM'`，
//   而实际调用里有 9 处只传了文案（bad('昵称不能为空')）。
//   这里如果漏了默认值，那些地方会静默变成 SERVER_ERROR：
//   用户看到的文案不变（前端优先用服务端 msg），但页面上按 code 分支的
//   逻辑会全部失效 —— 是那种「测试不看 code 就发现不了」的 bug。
//   （这一条就是被 _tools/gwtest 的差分测试抓出来的。）
function bad(msg, code) {
  return new AppError(code || 'BAD_PARAM', msg)
}

// =============================================================
// 信封：唯一出口。逻辑与重构前逐字节一致，只是多了可选的 hint。
// =============================================================
function toEnvelope(e) {
  const code = (e && e.code) || 'SERVER_ERROR'
  const msg = (e && e.message) || FALLBACK_MSG
  const env = { ok: false, code: code, msg: msg }
  if (e && e.hint) env.hint = e.hint
  return env
}

function okEnvelope(data) {
  return { ok: true, data: data || {} }
}

module.exports = {
  GROUPS, CANON, LEGACY, TABLE, CODES, FALLBACK_MSG,
  AppError, fail, bad, toEnvelope, okEnvelope,
  groupOf, canonicalOf, messageOf
}
