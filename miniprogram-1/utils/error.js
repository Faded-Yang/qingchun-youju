// =============================================================
// 错误码表 + 人话映射（AppError）
//
// 为什么要有这一层：
//   同一个 NOT_VERIFIED，publish 页弹窗引导去认证、detail 页只 toast 一句，
//   verify-form 页自己又维护了一张 11 条的 map —— 错误文案散在 14 个页面里，
//   改一句话要翻 14 个文件，而且必然漏一处。
//   这里把「code → 文案 + 提示 + 下一步」定成唯一事实来源；页面只决定
//   「怎么展示」（toast / modal / 内联），不决定「说什么」。
//
// 覆盖范围：cloudfunctions/gateway/actions/*.js 与 lib/*.js 里抛出的全部 code，
// 加上 pages/ 里已经出现过的字面量。改完云函数跑
//   node _tools/check-services.js
// 对账，它会报出「云函数会抛但码表没登记」和「码表登记但没人用」的码。
//
// 本文件不依赖 wx、不依赖 api.js（只在 toast 里懒加载），
// 这样 Node 静态检查可以直接 require 它读表。
// =============================================================

// =============================================================
// 码表
//
// text  = 兜底文案。注意：云函数返回的 msg 通常带具体上下文（例如
//         「标题最多 24 个字」），比静态文案准，所以业务错误**优先用服务端 msg**，
//         只有 msg 缺失/纯英文/是通用兜底时才回落到这里的 text。
// hint  = 一句话的「所以你该做什么」，给 modal 或内联提示用。
// route = 需要跳转的页面（对标需求里的 action?），toast 场景忽略它。
// =============================================================

const CODES = {
  // ---- 网关自身（cloudfunctions/gateway/index.js）----
  NO_ACTION: { text: '操作不存在', hint: '小程序版本可能过旧，重启一下试试' },
  SERVER_ERROR: { text: '服务器开小差了，请稍后再试', hint: '稍等片刻再试一次' },
  BAD_PARAM: { text: '请求参数不对', hint: '重启小程序再试；若反复出现请联系管理员' },
  // 频控（cloudfunctions/gateway/middleware/ratelimit.js）
  // 与下面 TOO_FREQUENT 的区别：TOO_FREQUENT 专属「验证码刚发过」，
  // TOO_FAST 是通用接口限流（发布 / 报名 / 发言 / 口令激活等都可能抛）。
  TOO_FAST: { text: '操作太频繁了', hint: '等几秒再试' },
  // UNKNOWN 不是云函数抛的：是 utils/api.js 在响应里没有 code 时兜的 -1，
  // 以及 AppError.from 收到一个连 code 都没有的裸错误时用的
  UNKNOWN: { text: '出错了，请重试', hint: '' },

  // ---- 身份（lib/user.js#getOpenId）----
  NO_AUTH: { text: '登录状态失效了', hint: '退出小程序重新进入' },

  // ---- 校园认证（actions/user.js）----
  NOT_VERIFIED: { text: '需要先完成校园认证', hint: '认证通过后即可发布和报名', route: '/pages/verify/verify' },
  NO_SMTP: { text: '服务端还没有配置发信邮箱', hint: '改用证件照片认证' },
  NOT_SCHOOL_MAIL: { text: '请使用本人学校的学校邮箱', hint: '换成本校邮箱后缀再试' },
  NOT_EDU_MAIL: { text: '请使用学校后缀的教育邮箱', hint: '例如 xxx@xxx.edu.cn' },
  SCHOOL_NO_MAIL: { text: '该校暂不支持邮箱认证', hint: '改用证件照片认证' },
  TOO_FREQUENT: { text: '验证码刚发过，请稍后再试', hint: '等一分钟再点发送' },
  DUPLICATE_STUDENT_NO: { text: '这个学号在该学校已经完成认证了', hint: '一个学号只能认证一个账号' },
  BAD_EDU_CODE: { text: '邮箱验证码不正确', hint: '检查验证码有没有输错' },
  CODE_EXPIRED: { text: '验证码已过期，请重新获取', hint: '重新点「发送验证码」' },
  BAD_WAY: { text: '请选择认证方式', hint: '' },
  BAD_STUDENT_NO: { text: '学号看起来不对', hint: '对照学生证填写完整学号；若学校邮箱账号是学号，直接填那一串' },
  MAIL_MISMATCH: { text: '学校邮箱与学号对不上', hint: '这个邮箱不能用于认证，请改用证件照片人工审核' },
  NEED_EVIDENCE: { text: '请上传证件照片', hint: '' },

  // ---- 组局（actions/activity.js）----
  NOT_FOUND: { text: '内容不存在或已被删除', hint: '返回列表刷新看看' },
  LOCKED: { text: '这个组局仅对本校认证用户开放', hint: '完成本校认证后即可查看', route: '/pages/verify/verify' },
  ACT_CLOSED: { text: '该组局已结束或已满员', hint: '' },
  OWN_ACT: { text: '不能报名自己发布的组局', hint: '去「我的组局」看看谁报名了' },
  ACT_STARTED: { text: '该组局已过开始时间', hint: '' },
  DUP_JOIN: { text: '你已经报名过了', hint: '' },
  NOT_JOINED: { text: '你没有报名该组局', hint: '刷新一下再看' },
  NO_PERM: { text: '没有权限做这个操作', hint: '' },

  // ---- 定位 / 高德（actions/geo.js、lib/amap.js）----
  BAD_LOCATION: { text: '没取到定位坐标', hint: '检查一下定位权限' },
  NO_AMAP_KEY: { text: '服务端还没配置高德 Key', hint: '这属于部署问题，请联系管理员' },
  AMAP_KEY_INVALID: { text: '高德 Key 无效或额度用尽', hint: '这属于部署问题，请联系管理员' },
  AMAP_PARSE: { text: '地址服务返回异常', hint: '换个地点名再试' },
  AMAP_FAIL: { text: '地址服务暂时不可用', hint: '稍后再试' },
  AMAP_TIMEOUT: { text: '地址服务超时了', hint: '稍后再试' },
  AMAP_NET: { text: '地址服务连不上', hint: '检查网络后重试' },

  // ---- 群聊（actions/chat.js）----
  NOT_MEMBER: { text: '只有发起人和已报名的同学能进群聊', hint: '先报名这个组局' },
  BANNED: { text: '你被暂时禁言了', hint: '等禁言到期，或联系管理员' },
  RISKY_CONTENT: { text: '消息可能包含违规内容，发送失败', hint: '换个说法再发' },

  // ---- 管理端（actions/admin.js）----
  NOT_ADMIN: { text: '需要管理员权限', hint: '', route: '/pages/admin/admin' },
  NO_PASSCODE: { text: '服务端没有开启口令激活', hint: '这属于部署问题，请联系管理员' },
  BAD_PASSCODE: { text: '管理员口令不正确', hint: '重新输入' },
  NO_TMPL: { text: '还没有配置订阅消息模板 ID', hint: '这属于部署问题，请联系管理员' },

  // ---- 基础设施（错误码出现在 errMsg 里，api.js 已经翻译过 message）----
  // 登记在这里是为了 toast / 埋点也能拿到同一个上下文的 hint。
  '-601002': { text: '云服务暂时不可用，请稍后再试', hint: '稍后再试' },
  '-601034': { text: '云服务暂时不可用，请稍后再试', hint: '稍后再试' },
  '-502005': { text: '数据正在初始化，请稍后再试', hint: '稍后再试' },
  '-502003': { text: '数据权限不足，请联系管理员', hint: '' },

  // ---- 兼容别名 ----
  // 需求里提到的 FULL / ALREADY_JOINED / ADMIN_ONLY 在本仓库的云函数里**并不存在**，
  // 实际用的是 ACT_CLOSED / DUP_JOIN / NOT_ADMIN。留着别名是为了：
  // ① 老版本客户端（1.14.x 已发布）可能还在按这些名字判断；
  // ② 将来有人手滑写出这些码时，用户至少看到人话而不是「操作失败」。
  FULL: { text: '该组局已满员', hint: '看看同类的其它局' },
  ALREADY_JOINED: { text: '你已经报名过了', hint: '' },
  ADMIN_ONLY: { text: '需要管理员权限', hint: '', route: '/pages/admin/admin' }
}

// 网关在拿不到 msg 时给的通用兜底；跟它们相同就等于「服务端没给有效信息」
const GENERIC_MSG = ['操作失败', '服务器开小差了，请稍后再试', '出错了，请重试']

function lookup(code) {
  return CODES[String(code)] || null
}

// 服务端 msg 能不能直接用：纯英文/错误码是给开发者看的，不能上屏
function usableServerText(msg) {
  const s = String(msg == null ? '' : msg).trim()
  if (!s) return ''
  if (GENERIC_MSG.indexOf(s) >= 0) return ''
  if (/^[\x20-\x7e]+$/.test(s)) return '' // 全是 ASCII：英文报错或 code，用户看不懂
  return s
}

// =============================================================
// AppError
//
// 为什么不用 `class extends Error`：小程序开启了 es6 转 es5，
// 原生 Error 子类在 babel 降级后 instanceof 会失真（历史上踩过），
// 而且页面/工具里到处在 `e.code === '...'`，判错一次整条错误分支就静默失效。
// 这里用最笨的原型继承：instanceof Error / AppError 在任何基础库上都稳。
//
// message 与 text 刻意保持一致：还没迁移的页面直接 toast e.message 也能得到人话。
// =============================================================
function AppError(code, text, hint, infra) {
  this.name = 'AppError'
  this.message = text || ''
  this.text = this.message
  this.code = code == null || code === '' ? 'UNKNOWN' : String(code)
  this.hint = hint || ''
  this.route = ''
  this.infra = !!infra // true = 网络/云环境问题，不是业务拒绝，页面可以提示「重试」
  if (Error.captureStackTrace) Error.captureStackTrace(this, AppError)
  else this.stack = new Error(this.message).stack
}
AppError.prototype = Object.create(Error.prototype)
AppError.prototype.constructor = AppError

// 把任意一个抛出来的东西（裸 Error / 云函数响应 / 字符串）收敛成 AppError
AppError.from = function (e) {
  if (e instanceof AppError) return e
  const src = e || {}
  const code = src.code == null || src.code === '' ? 'UNKNOWN' : String(src.code)
  const d = describe(code)

  // 服务端的 msg 比静态文案更贴上下文（「标题最多 24 个字」这种只有服务端知道），
  // 所以业务错误优先用它；基础设施错误用 api.js 已经翻译好的 message。
  let text = src.infra ? String(src.message || '').trim() : usableServerText(src.message)
  if (!text) text = d.text || '出错了，请重试'

  const err = new AppError(code, text, d.hint, !!src.infra)
  err.route = d.route || ''
  // 原始信息留着给 console 排查，不要再往用户脸上糊
  err.raw = src.raw || (src.message && String(src.message) !== text ? String(src.message) : '')
  return err
}

// =============================================================
// fromResponse(r)：云函数**直接返回**（没走 utils/api 的抛错路径）时的入口。
// 场景：自己 fetch 云函数、或云端把错误塞在 data 里。走 api.call 的用 AppError.from。
// =============================================================
function fromResponse(r) {
  const res = r || {}
  if (res.ok !== false) return null
  return AppError.from({ code: res.code || res.errcode, message: res.msg || res.message })
}

function describe(code) {
  const e = lookup(code)
  if (!e) return { text: '', hint: '', route: '' }
  return { text: e.text || '', hint: e.hint || '', route: e.route || '' }
}

// 统一 toast：截断规则直接委托给 utils/api#toastError，
// 保证「超过 20 字截断」这条只有一处实现，将来改规则不会两边不一致。
function toast(err, fallback) {
  const e = AppError.from(err)
  if (!e.text) e.text = e.message = fallback || '出错了，请重试'
  require('./api').toastError(e, fallback)
}

module.exports = {
  AppError: AppError,
  fromResponse: fromResponse,
  describe: describe,
  toast: toast,
  // 下面两个是给 _tools/check-services.js 对账用的，页面不要直接用
  CODES: CODES,
  known: function (code) { return !!lookup(code) }
}
