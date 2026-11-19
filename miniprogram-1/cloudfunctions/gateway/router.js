// =============================================================
// 路由表：action → { handler, auth, schema, rate }
//
// 重构前 index.js 的做法是「把 6 个模块的函数对象 Object.assign 成一张扁表」，
// 于是「这个 action 要不要登录 / 要不要认证 / 谁才能调 / 参数长什么样」
// 这些信息**只存在于每个函数体的第一行**里，读代码得点进去才知道，
// 也没法机械地检查（比如「有多少 action 是管理员专属」）。
// 现在这些信息变成路由表上的字段，一眼能扫完，也能被工具消费。
//
// auth 五档的含义见 middleware/auth.js 顶部注释 —— 特别是
// 'openid'（只校验身份、不建档）与 'user'（要档案）的区别：
// 它对应重构前「调 getOpenId() 还是 ensureUser()」的真实差异，不是凑数。
// =============================================================
const { createContext } = require('./middleware/context')
const { pipelineFor } = require('./middleware')
const { toEnvelope, okEnvelope, bad } = require('./errors')
const cfg = require('./config')

const actions = {
  user: require('./actions/user'),
  activity: require('./actions/activity'),
  msg: require('./actions/msg'),
  geo: require('./actions/geo'),
  admin: require('./actions/admin'),
  chat: require('./actions/chat')
}

// -------------------------------------------------------------
// 声明式校验规则
//
// schema 是**有序数组**，顺序即报错优先级 —— 必须与重构前的 if 串一致，
// 否则「同时有两个参数不对」时会报出不同的那个错（这是有测试覆盖的行为）。
// 规则字段说明见 middleware/validate.js。
//
// 消息文案全部照抄重构前的字面量：前端 utils/error.js 会把服务端 msg
// 直接呈现给用户，改一个字就是改用户看到的东西。
// -------------------------------------------------------------

// 组局 ID：注意是「大写 ID」，与 chat / admin 的「小写 id」不是同一份文案
const ACT_ID_SCHEMA = [{ name: 'id', string: true, required: true, msg: '缺少组局 ID' }]

// 发布组局：type → 标题非空 → 标题长度 → 地点 → 开始时间 → 人数
const PUBLISH_SCHEMA = [
  { name: 'type', string: true, enum: cfg.ACT_TYPES, msg: '请选择组局类型' },
  { name: 'title', string: true, trim: true, required: true, msg: '请填写组局标题', max: 24, maxMsg: '标题最多 24 个字' },
  { name: 'location', string: true, trim: true, required: true, msg: '请填写集合地点' },
  { name: 'startTime', number: true, check: (v, ctx) => (v > 0 && v > ctx.now) || '开始时间需晚于当前时间' },
  { name: 'needNum', int: true, min: 2, max: 50, msg: '人数需在 2~50 之间' }
]

// 位置类
const ADDRESS_SCHEMA = [{ name: 'address', string: true, trim: true, required: true, msg: '请填写地址' }]
const COORD_SCHEMA = [
  { name: 'lng', number: true, check: (v) => !!v || '缺少坐标' },
  { name: 'lat', number: true, check: (v) => !!v || '缺少坐标' }
]
// 附近组局用的是更细的码 + 文案：前端按 BAD_LOCATION 给定位权限引导
const NEARBY_SCHEMA = [
  { name: 'lng', number: true, code: 'BAD_LOCATION', check: (v) => (!!v && isFinite(v)) || '缺少定位坐标' },
  { name: 'lat', number: true, code: 'BAD_LOCATION', check: (v) => (!!v && isFinite(v)) || '缺少定位坐标' }
]

// 群聊
const CHAT_ROOM_SCHEMA = [{ name: 'actId', string: true, required: true, msg: '缺少组局 id' }]
const CHAT_SEND_SCHEMA = [
  { name: 'actId', string: true, required: true, msg: '缺少组局 id' },
  { name: 'text', string: true, trim: true, slice: 200, required: true, msg: '说点什么吧' }
]

// 管理端
const OPENID_SCHEMA = [{ name: 'openid', string: true, required: true, msg: '缺少用户标识' }]
const ADMIN_ACT_ID_SCHEMA = [{ name: 'id', string: true, required: true, msg: '缺少组局 id' }]

// -------------------------------------------------------------
// -------------------------------------------------------------
// 频控阈值（按 action 分档，逐条理由见 README §5）
//
// 原则：**只限「猜中就有收益」和「写」这两类**，读接口一律不限 ——
// 校园场景晚高峰所有人同时刷列表是正常流量，限了只会误伤。
// -------------------------------------------------------------
const RATE = {
  // 只要猜中就有收益，且攻击者手里的号是无限的 → 必须 global（按 action 聚合）
  passcode: { max: 5, windowMs: 300000, global: true },   // 5 次 / 5 分钟
  // 验证码是绑定 openid 存的，攻击者必须用同一个号去试 → 按 openid 分桶就有效
  verify: { max: 10, windowMs: 60000 },
  codeSend: { max: 3, windowMs: 60000 },
  // 普通写接口防刷
  write: { max: 10, windowMs: 60000 },
  // 群聊是高频正常行为（连发几条消息很常见），阈值必须宽松
  chat: { max: 15, windowMs: 10000 },
  // 真会往外发订阅消息的接口
  notify: { max: 5, windowMs: 60000 }
}

// -------------------------------------------------------------
// 路由表：38 个 action，全部已迁移到 (ctx, payload)
// -------------------------------------------------------------
const MIGRATED = {
  // ---- user：认证与资料 ----
  login: { module: 'user', auth: 'user', handler: actions.user.login },
  getProfile: { module: 'user', auth: 'user', handler: actions.user.getProfile },
  // updateProfile / reportSubs 当年只调 getOpenId()，没有 ensureUser()，所以不能顺手建档
  updateProfile: { module: 'user', auth: 'openid', rate: RATE.write, handler: actions.user.updateProfile },
  reportSubs: { module: 'user', auth: 'openid', rate: RATE.write, handler: actions.user.reportSubs },
  verifyOptions: { module: 'user', auth: 'user', handler: actions.user.verifyOptions },
  sendEduCode: { module: 'user', auth: 'user', rate: RATE.codeSend, handler: actions.user.sendEduCode },
  schoolCircles: { module: 'user', auth: 'user', handler: actions.user.schoolCircles },
  verify: { module: 'user', auth: 'user', rate: RATE.verify, handler: actions.user.verify },

  // ---- activity：组局 ----
  publish: {
    module: 'activity', auth: 'verified', authMsg: '请先完成校园认证后再发布组局',
    schema: PUBLISH_SCHEMA, rate: RATE.write, handler: actions.activity.publish
  },
  list: { module: 'activity', auth: 'user', handler: actions.activity.list },
  // detail 老代码先查 id 再 ensureUser；这里 auth 先跑。差别只在「openid 与 id 同时缺失」时
  // 报哪个错，而小程序调云函数必然带 OPENID，所以这条路径不可达。
  detail: { module: 'activity', auth: 'user', schema: ACT_ID_SCHEMA, handler: actions.activity.detail },
  join: {
    module: 'activity', auth: 'verified', authMsg: '请先完成校园认证再报名',
    schema: ACT_ID_SCHEMA, rate: RATE.write, handler: actions.activity.join
  },
  leave: { module: 'activity', auth: 'openid', schema: ACT_ID_SCHEMA, rate: RATE.write, handler: actions.activity.leave },
  cancel: { module: 'activity', auth: 'openid', schema: ACT_ID_SCHEMA, rate: RATE.write, handler: actions.activity.cancel },
  mine: { module: 'activity', auth: 'user', handler: actions.activity.mine },

  // ---- msg：站内消息 ----
  myMessages: { module: 'msg', auth: 'user', handler: actions.msg.myMessages },
  unreadCount: { module: 'msg', auth: 'user', handler: actions.msg.unreadCount },
  readMessages: { module: 'msg', auth: 'user', handler: actions.msg.readMessages },
  schoolStats: { module: 'msg', auth: 'user', handler: actions.msg.schoolStats },

  // ---- geo：位置 ----
  // geoCode / regeo / poiAround 老代码根本没取 openid，所以是 none
  geoCode: { module: 'geo', auth: 'none', schema: ADDRESS_SCHEMA, handler: actions.geo.geoCode },
  regeo: { module: 'geo', auth: 'none', schema: COORD_SCHEMA, handler: actions.geo.regeo },
  poiAround: { module: 'geo', auth: 'none', schema: COORD_SCHEMA, handler: actions.geo.poiAround },
  nearbyActs: { module: 'geo', auth: 'user', schema: NEARBY_SCHEMA, handler: actions.geo.nearbyActs },

  // ---- chat：群聊 ----
  chatRoom: { module: 'chat', auth: 'user', schema: CHAT_ROOM_SCHEMA, handler: actions.chat.chatRoom },
  chatPull: { module: 'chat', auth: 'openid', schema: CHAT_ROOM_SCHEMA, handler: actions.chat.chatPull },
  chatSend: { module: 'chat', auth: 'user', schema: CHAT_SEND_SCHEMA, rate: RATE.chat, handler: actions.chat.chatSend },

  // ---- admin：管理端 ----
  // adminMe / adminActivate 不要求管理员（前者用来判断入口是否显示，后者是激活入口）
  adminMe: { module: 'admin', auth: 'user', handler: actions.admin.adminMe },
  adminActivate: { module: 'admin', auth: 'user', rate: RATE.passcode, handler: actions.admin.adminActivate },
  adminOverview: { module: 'admin', auth: 'admin', handler: actions.admin.adminOverview },
  adminVerifications: { module: 'admin', auth: 'admin', handler: actions.admin.adminVerifications },
  adminFileUrl: { module: 'admin', auth: 'admin', handler: actions.admin.adminFileUrl },
  adminSubCheck: { module: 'admin', auth: 'admin', rate: RATE.notify, handler: actions.admin.adminSubCheck },
  adminReview: { module: 'admin', auth: 'admin', schema: OPENID_SCHEMA, rate: RATE.write, handler: actions.admin.adminReview },
  adminActs: { module: 'admin', auth: 'admin', handler: actions.admin.adminActs },
  adminCancelAct: { module: 'admin', auth: 'admin', schema: ADMIN_ACT_ID_SCHEMA, rate: RATE.write, handler: actions.admin.adminCancelAct },
  adminFlags: { module: 'admin', auth: 'admin', handler: actions.admin.adminFlags },
  adminBans: { module: 'admin', auth: 'admin', handler: actions.admin.adminBans },
  adminBan: { module: 'admin', auth: 'admin', schema: OPENID_SCHEMA, rate: RATE.write, handler: actions.admin.adminBan },
  adminUnban: { module: 'admin', auth: 'admin', schema: OPENID_SCHEMA, rate: RATE.write, handler: actions.admin.adminUnban }
}

// -------------------------------------------------------------
// 兜底：actions/*.js 里导出了、但没在上面登记的方法，仍然登记进来走老路径
// （auth:'none'、不校验、不限流）。
//
// 这是**故意的**：万一有人加了 action 忘了登记，功能不会静默 404，
// 而且启动时会打一行 warn 把漏网的 action 名字喊出来。
// 注意：/api 工具链只检查「services 用到的 action 在 actions/*.js 里存在」，
// 它不读 router.js，所以这个兜底 + warn 是那道缺口唯一的防线。
// -------------------------------------------------------------
const LEGACY_MODULES = ['user', 'activity', 'msg', 'geo', 'admin', 'chat']

const routes = Object.create(null)

function define(name, spec) {
  if (routes[name]) throw new Error('gateway: action 重复注册 ' + name)
  routes[name] = Object.assign({ name: name, auth: 'none', legacy: false }, spec)
}

Object.keys(MIGRATED).forEach(function (name) {
  define(name, MIGRATED[name])
})

const unregistered = []
LEGACY_MODULES.forEach(function (mod) {
  const handlers = actions[mod]
  Object.keys(handlers).forEach(function (name) {
    if (typeof handlers[name] !== 'function') return
    if (routes[name]) return
    unregistered.push(mod + '.' + name)
    define(name, { module: mod, handler: handlers[name], legacy: true, auth: 'none' })
  })
})
if (unregistered.length) {
  console.warn('[gateway] 以下 action 未在 router.js 登记，已按老路径（无鉴权/无校验）兜底：' + unregistered.join(', '))
}

// -------------------------------------------------------------
// 分发：唯一产出响应信封的地方
// -------------------------------------------------------------
async function dispatch(event) {
  const action = String((event && event.action) || '')
  const route = routes[action]
  if (!route) {
    // 与重构前一致：未知 action 不进日志（前端会直接把 msg 弹给用户）
    return toEnvelope(bad('未知操作：' + action, 'NO_ACTION'))
  }
  const ctx = createContext(event, action, route)
  try {
    await pipelineFor(route)(ctx)
    return okEnvelope(ctx.data)
  } catch (e) {
    return toEnvelope(e)
  }
}

module.exports = {
  dispatch: dispatch,
  routes: routes,
  define: define,
  actionNames: function () { return Object.keys(routes) }
}
