// =============================================================
// 网关重构差分测试
//
//   同一份初始数据 + 同一串调用，分别打给
//     gwref/     —— 重构前的冻结副本
//     ../../miniprogram-1/cloudfunctions/gateway   —— 重构后的代码
//   逐用例比对「响应 + 外呼（订阅消息/邮件/内容安全）」，必须逐字节一致。
//
// 数据库重构后（2026-12）：落库形状已按新 schema 变化（activities 去内嵌数组、
// 新增 activity_participants / verifications 等），所以最终落库快照 @STORE
// **默认不参与通过/失败判定**（它仍会生成、编号为第 179 条，但只作为参考）；
// 178 个业务用例的响应 + 订阅/邮件/内容安全外呼仍逐字节比对，一个不少。
// 需要显式对照新旧落库差异时加 --db（预期会报差异，仅用于人工审查）。
//「不比对 DB」是主 agent 与本轮重构确认过的判定口径；不要删改任何业务用例。
//
// 用法（NODE_PATH 必须指向本目录的 node_modules，见 run.ps1）：
//   $env:NODE_PATH = "C:\Users\95959\WeChatProjects\_tools\gwtest\node_modules"
//   node diff.js            # 全量（178 业务用例判分；@STORE 仅生成）
//   node diff.js --case 12  # 只跑到第 12 个用例并打印
//   node diff.js --db       # 额外把 @STORE 落库快照也纳入比对（人工审查用）
// =============================================================
'use strict'

// ---------- 1. 先接管时间与随机，再加载被测代码 ----------
const sdk = require('wx-server-sdk')
const control = sdk.__control

const RealDate = Date
const T0 = 1700000000000
class FakeDate extends RealDate {
  constructor(...args) { if (args.length === 0) super(control.t); else super(...args) }
  static now() { return control.t }
}
global.Date = FakeDate

let rngState = 123456789
function resetRandom() { rngState = 123456789 }
Math.random = function () {
  // 确定性 LCG，只为让 sendEduCode 里的 6 位验证码可复现
  rngState = (rngState * 1103515245 + 12345) & 0x7fffffff
  return rngState / 0x7fffffff
}

// ---------- 2. 接管 https，让高德调用离线且确定 ----------
const https = require('https')
const { EventEmitter } = require('events')

function amapBody(url) {
  const u = new URL(url)
  const p = u.pathname
  const q = u.searchParams
  if (p === '/v3/geocode/geo') {
    const addr = q.get('address') || ''
    if (addr.indexOf('触发高德失败') >= 0) {
      return { status: '0', info: 'INVALID_USER_KEY', infocode: '10001' }
    }
    if (!addr || addr.indexOf('查不到的地方') >= 0) {
      return { status: '1', info: 'OK', infocode: '10000', geocodes: [] }
    }
    return {
      status: '1', info: 'OK', infocode: '10000',
      geocodes: [{
        formatted_address: addr + '（桩）',
        province: '北京市', city: '北京市', district: '海淀区',
        location: '116.326517,40.003185', level: '门牌号'
      }]
    }
  }
  if (p === '/v3/geocode/regeo') {
    return {
      status: '1', info: 'OK', infocode: '10000',
      regeocode: {
        formatted_address: '北京市海淀区中关村大街1号（桩）',
        addressComponent: { province: '北京市', city: '北京市', district: '海淀区', township: '中关村街道' }
      }
    }
  }
  if (p === '/v3/place/around') {
    return {
      status: '1', info: 'OK', infocode: '10000',
      pois: [
        { id: 'P1', name: '星巴克（桩）', address: '中关村大街1号', type: '餐饮服务', distance: '120', location: '116.326999,40.003999' },
        { id: 'P2', name: '麦当劳（桩）', address: '中关村大街2号', type: '餐饮服务', distance: '260', location: '116.327111,40.004111' },
        { id: 'P3', name: '坐标坏了', address: 'x', type: 'y', distance: '9', location: '' }
      ]
    }
  }
  return { status: '0', info: 'UNKNOWN', infocode: '99999' }
}

https.get = function (url, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {} }
  const body = JSON.stringify(amapBody(String(url)))
  const req = new EventEmitter()
  req.destroy = () => {}
  req.setTimeout = () => req
  process.nextTick(() => {
    const res = new EventEmitter()
    res.statusCode = 200
    res.setEncoding = () => {}
    cb(res)
    process.nextTick(() => { res.emit('data', body); res.emit('end') })
  })
  return req
}

// ---------- 3. 加载被测的两份代码 ----------
const gwref = require('./gwref/index.js')
const gwnew = require('../../miniprogram-1/cloudfunctions/gateway/index.js')
// 限流桶要在每个用例前清掉（见 runSequence 里的说明）
const ratelimit = require('../../miniprogram-1/cloudfunctions/gateway/middleware/ratelimit.js')
const mailer = require('nodemailer')

// ---------- 4. 固定装置 ----------
// 预建旧核心 4 个集合 + verifies（gwref 的旧 verify 分支写 verifies 时没有
// withColl 兜底，不预建会报 -502005 —— 这是重构前就有的已知缺陷；新代码不再访问
// verifies，但差分两侧必须同起点，所以保留它）。新集合（activity_participants /
// verifications 等）不预建，好让 withColl / onceColl 的「集合不存在 → 建一次
// 再重试」兜底也被真实覆盖。
const SEEDED = ['users', 'activities', 'messages', 'schools', 'verifies']
const A = 'oAAAAAAA', B = 'oBBBBBBB', C = 'oCCCCCCC', D = 'oDDDDDDD'

function lastEduCode(openid) {
  const m = control.store.get('verify_codes')
  if (!m) return ''
  const docs = [...m.values()].filter((d) => d.openid === openid)
  docs.sort((a, b) => b.createdAt - a.createdAt)
  return docs.length ? docs[0].code : ''
}

function findAct(title, school) {
  const m = control.store.get('activities')
  if (!m) return null
  const hit = [...m.values()].find((a) => a.title === title && (!school || a.school === school))
  return hit ? hit._id : null
}

function findUserOpenidByStudentNo(sn) {
  const m = control.store.get('users')
  if (!m) return null
  const hit = [...m.values()].find((u) => u.studentNo === sn)
  return hit ? hit._id : null
}

// 一次「教育邮箱认证」的完整前置动作（发码），返回真实验证码
function issueCode(openid, school, email) {
  return { action: 'sendEduCode', openid, data: { email: email, school: school }, note: 'issueCode ' + openid }
}

function buildCases() {
  const T = '羽毛球局'
  const T2 = '自习局'
  const T3 = '满员局'
  const T4 = '待审局'

  return [
    // ---------- user ----------
    { action: 'login', openid: A, note: 'A 首次登录建档' },
    { action: 'getProfile', openid: A },
    { action: 'updateProfile', openid: A, data: { nick: '张三', avatar: 'http://a.png', gender: 1, bio: '你好' } },
    { action: 'updateProfile', openid: A, data: {}, note: '空昵称 → BAD_PARAM' },
    { action: 'updateProfile', openid: A, data: { nick: '这个名字特别长' + '啊啊啊啊啊啊啊啊啊啊啊啊啊啊' } },
    { action: 'updateProfile', openid: A, data: { nick: '  张三  ', bio: 'x'.repeat(80), gender: 0 } },
    { action: 'reportSubs', openid: A, data: { tmpls: ['TM1', 'TM2', '', null] } },
    { action: 'reportSubs', openid: A, data: {} },
    { action: 'verifyOptions', openid: A, data: { school: '清华大学' } },
    { action: 'verifyOptions', openid: A, data: {} },
    { action: 'sendEduCode', openid: A, data: { email: 'not-an-email', school: '清华大学' }, note: '邮箱格式 → BAD_PARAM' },
    { action: 'sendEduCode', openid: A, data: { email: 'zhang@qq.com', school: '清华大学' }, note: '非本校域名 → NOT_SCHOOL_MAIL' },
    { action: 'sendEduCode', openid: A, data: { email: 'zhang@gmail.com', school: '查不到大学' }, note: '非教育后缀 → NOT_EDU_MAIL' },
    { action: 'sendEduCode', openid: A, data: { email: 'zhang@tsinghua.edu.cn', school: '清华大学' }, note: '成功发码（走 nodemailer 桩）' },
    { action: 'sendEduCode', openid: A, data: { email: 'zhang@tsinghua.edu.cn', school: '清华大学' }, note: '紧接重发 → TOO_FREQUENT' },
    { action: 'verify', openid: A, data: { name: '张三', school: '清华大学', studentNo: '2021001', eduMail: 'zhang@tsinghua.edu.cn', eduCode: '000000', way: 'edu' }, note: '错码 → BAD_EDU_CODE' },
    { action: 'verify', openid: A, data: {}, note: '空提交 → BAD_PARAM' },
    { action: 'verify', openid: A, data: { name: '张', school: '清华大学', studentNo: '2021001' }, note: '姓名过短' },
    { action: 'verify', openid: A, data: { name: '1234', school: '清华大学', studentNo: '2021001' }, note: '纯数字姓名' },
    { action: 'verify', openid: A, data: { name: '李四', school: '清华', studentNo: '2021001' }, note: '学校名过短' },
    { action: 'verify', openid: A, data: { name: '李四', school: '清华大学', studentNo: '123' }, note: '学号过短' },
    // 学号形态校验（lib/studentno.js）：不做「全学校正则表」，只挡一眼假的 + 与邮箱账号核对
    { action: 'verify', openid: A, data: { name: '李四', school: '清华大学', studentNo: '2026test' }, note: '占位学号 → BAD_STUDENT_NO' },
    { action: 'verify', openid: A, data: { name: '李四', school: '清华大学', studentNo: '2021-001#' }, note: '含非法字符 → BAD_STUDENT_NO' },
    { action: 'verify', openid: A, data: { name: '李四', school: '清华大学', studentNo: '88888888' }, note: '全同一字符 → BAD_STUDENT_NO' },
    { action: 'verify', openid: A, data: { name: '李四', school: '清华大学', studentNo: '2O21OO1' }, note: '字母 O 冒充 0 但形态合法 → 放行到下一步' },
    { action: 'verify', openid: A, data: { name: '李四', school: '清华大学', studentNo: '2021001', way: 'chsi' }, note: '选了证件但没传照片 → NEED_EVIDENCE' },
    { action: 'verify', openid: A, data: { name: '李四', school: '清华大学', studentNo: '2021001', way: 'bogus' }, note: '非法方式 → BAD_WAY' },
    { action: 'verify', openid: A, data: { name: '李四', school: '清华大学', studentNo: '2021001', way: 'chsi', verifyPhoto: 'http://p.png' }, note: '证件路径 → pending，写 verifies' },
    { action: 'verify', openid: A, data: { name: '李四', school: '北京大学', studentNo: '2021001', eduMail: 'li@tsinghua.edu.cn', eduCode: 'x', way: 'edu' }, note: '北大未配邮箱域名 → SCHOOL_NO_MAIL' },
    // 真正的邮箱认证：验证码从库里取，保证可复现
    (s) => ({ action: 'verify', openid: A, data: { name: '李四', school: '清华大学', studentNo: '2021001', eduMail: 'zhang@tsinghua.edu.cn', eduCode: lastEduCode(A), way: 'edu' }, note: '邮箱认证成功 → verified（码=' + lastEduCode(A) + '）' }),
    { action: 'login', openid: A, note: '二次登录：lastLoginAt 应更新' },
    { action: 'getProfile', openid: A, note: '认证后 profile' },
    { action: 'schoolCircles', openid: A, data: {} },
    { action: 'schoolCircles', openid: A, data: { limit: 2 } },
    { action: 'schoolCircles', openid: A, data: { limit: 999 } },
    { action: 'schoolStats', openid: A, data: { school: '清华大学' } },
    { action: 'schoolStats', openid: A, data: {} },
    { action: 'unreadCount', openid: A },
    { action: 'myMessages', openid: A, data: {} },
    { action: 'myMessages', openid: A, data: { page: 1 } },
    { action: 'readMessages', openid: A },

    // ---------- activity ----------
    { action: 'publish', openid: A, data: {}, note: '缺类型 → BAD_PARAM' },
    { action: 'publish', openid: A, data: { type: 'script' }, note: '缺标题' },
    { action: 'publish', openid: A, data: { type: 'script', title: 'x'.repeat(25), location: 'L', startTime: T0 + 86400000, needNum: 4 }, note: '标题过长' },
    { action: 'publish', openid: A, data: { type: 'script', title: 'ok', location: '', startTime: T0 + 86400000, needNum: 4 }, note: '缺地点' },
    { action: 'publish', openid: A, data: { type: 'script', title: 'ok', location: 'L', startTime: T0 - 1000, needNum: 4 }, note: '时间在过去' },
    { action: 'publish', openid: A, data: { type: 'script', title: 'ok', location: 'L', startTime: T0 + 86400000, needNum: 1 }, note: '人数越界' },
    { action: 'publish', openid: A, data: { type: 'script', title: 'ok', location: 'L', startTime: T0 + 86400000, needNum: 99 }, note: '人数越界(大)' },
    // ---- 报错优先级：同时多个参数不对时，报的必须是重构前那个 ----
    // 声明式校验最危险的失效模式就是顺序变了：单个参数错都对，两个一起错就漂。
    { action: 'publish', openid: A, data: { type: 'bogus', title: '', location: '' }, note: '顺序：type 优先于 title/location' },
    { action: 'publish', openid: A, data: { type: 'script', title: '', location: '' }, note: '顺序：title 优先于 location' },
    { action: 'publish', openid: A, data: { type: 'script', title: 'ok', location: '', startTime: T0 - 1, needNum: 1 }, note: '顺序：location 优先于 time/人数' },
    { action: 'publish', openid: A, data: { type: 'script', title: 'ok', location: 'L', startTime: T0 - 1, needNum: 1 }, note: '顺序：startTime 优先于 needNum（关键）' },
    { action: 'publish', openid: A, data: { type: 'script', title: 'ok', location: 'L', startTime: 0, needNum: 1 }, note: '顺序：时间为 0 也算错' },
    { action: 'publish', openid: A, data: { type: 'script', title: 'x'.repeat(25), location: '', startTime: 0, needNum: 1 }, note: '顺序：标题长度优先于 location' },
    { action: 'verify', openid: A, data: { name: '', school: '清华', studentNo: '1' }, note: '顺序：三缺一优先于格式' },
    { action: 'chatSend', openid: A, data: { actId: '', text: '' }, note: '顺序：actId 优先于 text' },
    { action: 'chatSend', openid: A, data: { actId: 'no-such', text: '' }, note: '顺序：text 非空优先于房间校验' },
    { action: 'regeo', openid: A, data: { lng: 0, lat: 0 }, note: '坐标 0 视为缺失' },
    { action: 'nearbyActs', openid: A, data: { lng: 0, lat: 39.9 }, note: 'nearby 用 BAD_LOCATION' },
    { action: 'sendEduCode', openid: A, data: { email: '', school: '清华大学' }, note: '空邮箱 → 格式错' },
    { action: 'publish', openid: A, data: { type: 'script', title: T, desc: '来打羽毛球', location: '清华大学综合体育馆', startTime: T0 + 86400000, needNum: 4, costMode: 'fixed', costAmount: 25, tags: ['运动', '羽毛球', 'a', 'b', 'c', 'd', 'e'], lng: 116.3, lat: 39.9, subs: ['TM1'], visibility: 'public' }, note: '公开局，客户端给坐标' },
    { action: 'publish', openid: A, data: { type: 'study', title: T2, desc: '自习', location: '查不到的地方', startTime: T0 + 2 * 86400000, needNum: 6, costMode: 'aa', visibility: 'school', subs: ['TM1', 'TM2'] }, note: '仅本校可见，服务端地理编码' },
    { action: 'publish', openid: A, data: { type: 'esports', title: T3, desc: '满员测试', location: '清华大学', startTime: T0 + 3 * 86400000, needNum: 2, costMode: 'bogus', costAmount: 10, visibility: 'public' }, note: '非法 costMode 回落 free' },
    { action: 'publish', openid: A, data: { type: 'sport', title: T4, desc: '待审', location: '清华大学', startTime: T0 + 4 * 86400000, needNum: 2, lng: 116.4, lat: 39.8 }, note: '给 adminCancelAct 用' },
    { action: 'list', openid: A, data: {} },
    { action: 'list', openid: A, data: { type: 'script' } },
    { action: 'list', openid: A, data: { type: '不存在' }, note: '非法类型被忽略' },
    { action: 'list', openid: A, data: { keyword: '羽毛球' } },
    { action: 'list', openid: A, data: { keyword: 'a.*b(' }, note: '正则元字符转义' },
    { action: 'list', openid: A, data: { scope: 'school', school: '清华大学' } },
    { action: 'list', openid: A, data: { sort: 'new', pageSize: 1 } },
    { action: 'list', openid: A, data: { page: 5 } },
    { action: 'list', openid: B, note: 'B（未认证）看列表 → 锁定打码' },
    (s) => ({ action: 'detail', openid: A, data: { id: findAct(T) }, note: '公开局详情（发起人）' }),
    (s) => ({ action: 'detail', openid: B, data: { id: findAct(T) }, note: '公开局详情（他人）' }),
    (s) => ({ action: 'detail', openid: B, data: { id: findAct(T2) }, note: '仅本校局 → 锁定卡' }),
    (s) => ({ action: 'detail', openid: A, data: { id: findAct(T2) }, note: '仅本校局（发起人）→ 可见' }),
    { action: 'detail', openid: A, data: {}, note: '缺 id → BAD_PARAM' },
    { action: 'detail', openid: A, data: { id: 'no-such' }, note: 'NOT_FOUND' },
    { action: 'mine', openid: A, data: {} },
    { action: 'mine', openid: A, data: { kind: 'join' } },
    { action: 'mine', openid: A, data: { kind: 'join', pageSize: 1 } },

    // ---------- E：邮箱账号是学号、但填的学号不符 → 这个地址的邮箱认证被关 ----------
    { action: 'login', openid: 'E' },
    issueCode('E', '清华大学', '2021001@tsinghua.edu.cn'),
    (s) => ({ action: 'verify', openid: 'E', data: { name: '钱七', school: '清华大学', studentNo: '2021999', eduMail: '2021001@tsinghua.edu.cn', eduCode: lastEduCode('E'), way: 'edu' }, note: '学号与邮箱账号不符 → MAIL_MISMATCH（转人工审核）' }),
    issueCode('E', '清华大学', '2021001@tsinghua.edu.cn'), // 同一地址再发码：已被封，应直接拒

    // ---------- B 认证 + 报名 ----------
    { action: 'login', openid: B },
    { action: 'updateProfile', openid: B, data: { nick: '王五', gender: 2 } },
    issueCode(B, '清华大学', 'wang@tsinghua.edu.cn'),
    (s) => ({ action: 'verify', openid: B, data: { name: '王五', school: '清华大学', studentNo: '2021002', eduMail: 'wang@tsinghua.edu.cn', eduCode: lastEduCode(B), way: 'edu' }, note: 'B 认证成功' }),
    (s) => ({ action: 'join', openid: B, data: { id: findAct(T), subs: ['TM1'] }, note: 'B 报名公开局' }),
    (s) => ({ action: 'join', openid: B, data: { id: findAct(T) }, note: '重复报名 → DUP_JOIN' }),
    (s) => ({ action: 'detail', openid: B, data: { id: findAct(T) }, note: '报名后 joined=true' }),
    (s) => ({ action: 'leave', openid: B, data: { id: findAct(T) }, note: 'B 退出' }),
    (s) => ({ action: 'leave', openid: B, data: { id: findAct(T) }, note: '再退 → NOT_JOINED' }),
    (s) => ({ action: 'join', openid: A, data: { id: findAct(T) }, note: '报自己的局 → OWN_ACT' }),
    { action: 'join', openid: A, data: {}, note: '缺 id' },
    { action: 'join', openid: A, data: { id: 'no-such' }, note: 'NOT_FOUND' },
    (s) => ({ action: 'join', openid: C, data: { id: findAct(T) }, note: 'C 未认证 → NOT_VERIFIED' }),

    // ---------- 满员成团 ----------
    (s) => ({ action: 'join', openid: B, data: { id: findAct(T3), subs: [] }, note: 'B 报名满员局（1/2）' }),
    { action: 'login', openid: D },
    issueCode(D, '清华大学', 'zhao@tsinghua.edu.cn'),
    (s) => ({ action: 'verify', openid: D, data: { name: '赵六', school: '清华大学', studentNo: '2021003', eduMail: 'zhao@tsinghua.edu.cn', eduCode: lastEduCode(D), way: 'edu' }, note: 'D 认证成功' }),
    (s) => ({ action: 'join', openid: D, data: { id: findAct(T3), subs: ['TM1'] }, note: 'D 报名 → 满员成团 + 群发通知' }),
    (s) => ({ action: 'detail', openid: A, data: { id: findAct(T3) }, note: '成团后状态 matched' }),
    { action: 'leave', openid: A, data: {}, note: '缺 id' },
    { action: 'cancel', openid: A, data: {}, note: '缺 id' },
    { action: 'cancel', openid: B, data: { id: 'no-such' }, note: 'NOT_FOUND' },
    (s) => ({ action: 'cancel', openid: B, data: { id: findAct(T) }, note: '非发起人取消 → NO_PERM' }),
    (s) => ({ action: 'leave', openid: B, data: { id: findAct(T3) }, note: '成团后退出 → 重新开放招募' }),
    (s) => ({ action: 'cancel', openid: A, data: { id: findAct(T), reason: '临时有事' }, note: '发起人取消' }),

    // ---------- geo ----------
    { action: 'geoCode', openid: A, data: { address: '清华大学' } },
    { action: 'geoCode', openid: A, data: { address: '查不到的地方' }, note: 'hit=null' },
    { action: 'geoCode', openid: A, data: { address: '触发高德失败' }, note: 'AMAP_KEY_INVALID' },
    { action: 'geoCode', openid: A, data: {}, note: '缺地址 → BAD_PARAM' },
    { action: 'regeo', openid: A, data: { lng: 116.3, lat: 39.9 } },
    { action: 'regeo', openid: A, data: {}, note: '缺坐标' },
    { action: 'poiAround', openid: A, data: { lng: 116.3, lat: 39.9, keyword: '咖啡', radius: 3000 } },
    { action: 'poiAround', openid: A, data: {}, note: '缺坐标' },
    { action: 'nearbyActs', openid: A, data: { lng: 116.3, lat: 39.9, radius: 5000 } },
    { action: 'nearbyActs', openid: A, data: { lng: 116.3, lat: 39.9, radius: 10 } },
    { action: 'nearbyActs', openid: A, data: { lng: 116.32, lat: 39.9, type: 'script' } },
    { action: 'nearbyActs', openid: A, data: {}, note: '缺坐标 → BAD_LOCATION' },

    // ---------- chat ----------
    (s) => ({ action: 'chatRoom', openid: A, data: { actId: findAct(T3) }, note: 'chat 集合不存在 → withColl 建表' }),
    { action: 'chatRoom', openid: A, data: {}, note: '缺 actId' },
    { action: 'chatRoom', openid: A, data: { actId: 'no-such' }, note: 'NOT_FOUND' },
    (s) => ({ action: 'chatRoom', openid: C, data: { actId: findAct(T3) }, note: '非成员 → NOT_MEMBER' }),
    (s) => ({ action: 'chatSend', openid: A, data: { actId: findAct(T3), text: '大家好' } }),
    (s) => ({ action: 'chatSend', openid: B, data: { actId: findAct(T3), text: '  你好  ' } }),
    (s) => ({ action: 'chatSend', openid: A, data: { actId: findAct(T3), text: '' }, note: '空消息 → BAD_PARAM' }),
    (s) => ({ action: 'chatSend', openid: A, data: { actId: findAct(T3), text: 'x'.repeat(300) }, note: '超长截断到 200' }),
    (s) => ({ action: 'chatSend', openid: A, data: { actId: findAct(T3) }, note: '缺 text' }),
    (s) => ({ action: 'chatPull', openid: A, data: { actId: findAct(T3) } }),
    (s) => ({ action: 'chatPull', openid: A, data: { actId: findAct(T3), since: control.t } }),
    { action: 'chatPull', openid: A, data: { actId: 'no-such' }, note: 'NOT_FOUND' },
    { action: 'chatPull', openid: A, data: {}, note: '缺 actId' },
    // 内容安全拦截
    (s) => { control.secCheck = { pass: false, label: 20001 }; return { action: 'chatSend', openid: A, data: { actId: findAct(T3), text: '违规内容' }, note: 'secCheck 拦截 → RISKY_CONTENT + 留痕' } },
    (s) => { control.secCheck = { throw: true }; return { action: 'chatSend', openid: A, data: { actId: findAct(T3), text: '接口炸了' }, note: 'secCheck 异常 → 放行' } },

    // ---------- admin ----------
    { action: 'adminMe', openid: A, note: '非管理员' },
    { action: 'adminOverview', openid: B, note: '非管理员 → NOT_ADMIN' },
    { action: 'adminActivate', openid: A, data: { passcode: 'wrong' }, note: 'BAD_PASSCODE' },
    { action: 'adminActivate', openid: A, data: {}, note: '空口令 → BAD_PARAM' },
    { action: 'adminActivate', openid: A, data: { passcode: 'campus-admin-2026' }, note: '激活（withColl 建 admins）' },
    { action: 'adminMe', openid: A, note: '激活后 isAdmin=true' },
    { action: 'adminOverview', openid: A },
    { action: 'adminVerifications', openid: A, data: {} },
    { action: 'adminVerifications', openid: A, data: { status: 'all', page: 0 } },
    { action: 'adminVerifications', openid: A, data: { status: 'verified' } },
    { action: 'adminActs', openid: A, data: {} },
    { action: 'adminActs', openid: A, data: { status: 'cancelled' } },
    { action: 'adminActs', openid: A, data: { status: 'matched', page: 0 } },
    { action: 'adminFlags', openid: A, data: {} },
    { action: 'adminBans', openid: A, data: {} },
    { action: 'adminBan', openid: A, data: { openid: A, days: 3 }, note: '禁言自己 → BAD_PARAM' },
    { action: 'adminBan', openid: A, data: {}, note: '缺目标 → BAD_PARAM' },
    { action: 'adminBan', openid: A, data: { openid: B, days: 0, reason: '' }, note: '天数夹到 1，理由给默认值' },
    { action: 'adminBans', openid: A, note: 'B 已在禁言名单' },
    (s) => ({ action: 'chatSend', openid: B, data: { actId: findAct(T3), text: '我被禁言了吗' }, note: 'B 被禁言 → BANNED' }),
    { action: 'adminUnban', openid: A, data: { openid: B } },
    (s) => ({ action: 'chatSend', openid: B, data: { actId: findAct(T3), text: '解禁了' } }),
    { action: 'adminReview', openid: A, data: {}, note: '缺目标 → BAD_PARAM' },
    { action: 'adminReview', openid: A, data: { openid: 'no-such', approve: true }, note: 'NOT_FOUND' },
    (s) => ({ action: 'adminReview', openid: A, data: { openid: findUserOpenidByStudentNo('2021001'), approve: false, reason: '照片不清晰', school: '北京大学' }, note: '驳回（补一条老数据记录）' }),
    (s) => ({ action: 'adminReview', openid: A, data: { openid: findUserOpenidByStudentNo('2021001'), approve: true, school: '北京大学' }, note: '改判通过' }),
    { action: 'adminSubCheck', openid: A, data: { which: 'join' } },
    { action: 'adminSubCheck', openid: A, data: { which: 'group' } },
    { action: 'adminSubCheck', openid: A, data: { which: 'join', tmplId: 'CUSTOM' } },
    (s) => { control.subSendError = { errCode: 43101, errMsg: 'user refuse to accept the msg rid: xxx' }; return { action: 'adminSubCheck', openid: A, data: { which: 'join' }, note: '43101 → 用户未授权 hint' } },
    (s) => { control.subSendError = { errCode: 47003, errMsg: 'argument invalid! data.thing1 invalid' }; return { action: 'adminSubCheck', openid: A, data: { which: 'join' }, note: '47003 → 字段名 hint' } },
    (s) => { control.subSendError = { errCode: 40037, errMsg: 'invalid template_id' }; return { action: 'adminSubCheck', openid: A, data: { which: 'group' }, note: '40037 hint' } },
    (s) => { control.subSendError = { errCode: 41030, errMsg: 'invalid page path' }; return { action: 'adminSubCheck', openid: A, data: { which: 'group' }, note: '41030 hint' } },
    (s) => ({ action: 'adminCancelAct', openid: A, data: { id: findAct(T4), reason: '违反社区规范' } }),
    (s) => ({ action: 'adminCancelAct', openid: A, data: { id: findAct(T4) }, note: '已取消 → 幂等 done' }),
    { action: 'adminCancelAct', openid: A, data: {}, note: '缺 id' },
    { action: 'adminCancelAct', openid: A, data: { id: 'no-such' }, note: 'NOT_FOUND' },
    { action: 'adminBan', openid: A, data: { openid: B, days: 99999, reason: 'x'.repeat(80) }, note: '天数夹到 365、理由截断' },

    // ---------- 兜底 ----------
    { action: 'noSuchAction', openid: A, note: 'NO_ACTION' },
    { action: '', openid: A, note: '空 action → NO_ACTION' }
  ]
}

// ---------- 5. 跑一遍 ----------
async function runSequence(gateway) {
  sdk.__reset({ collections: SEEDED })
  resetRandom()
  control.t = T0
  sdk.__seed('schools', [
    { _id: '北京大学', school: '北京大学', users: 3, acts: 1 },
    { _id: '清华大学', school: '清华大学', users: 0, acts: 0 }
  ])

  const cases = buildCases()
  const results = []

  for (let i = 0; i < cases.length; i++) {
    // 每个用例只让该用例自己声明的副作用注入生效
    control.subSendError = null
    control.secCheck = { pass: true }
    const subsBefore = control.subSends.length
    mailer.__sends.length = 0
    delete control.msgSecChecks

    // 频控桶每个用例清一次。
    // 为什么：这个测试要证明的是「**业务逻辑**与重构前逐字节一致」，
    // 频控是这一轮**有意新增**的行为，不该混进来 —— 否则同一 action 在 170 个
    // 用例里被调用多次就会撞限额，把真实差异埋在假差异里。
    // 限流本身有专门的测试：_tools/gwtest/ratelimit.js
    ratelimit.__reset()

    const spec = typeof cases[i] === 'function' ? cases[i](control) : cases[i]
    control.t = T0 + (i + 1) * 1000
    control.openid = spec.openid

    let res
    try {
      res = await gateway.main(Object.assign({ action: spec.action }, spec.data || {}))
    } catch (e) {
      res = { __threw: String((e && e.message) || e) }
    }

    results.push({
      n: i + 1,
      action: spec.action,
      note: spec.note || '',
      res: res,
      subs: control.subSends.slice(subsBefore),
      mails: mailer.__sends.map((m) => m.mail),
      secChecks: control.msgSecChecks || []
    })
  }

  results.push({ n: cases.length + 1, action: '@STORE', note: '最终落库快照', res: sdk.__snapshot(), subs: [], mails: [], secChecks: [] })
  return results
}

// ---------- 6. 比对 ----------
function line(label, v) {
  const s = typeof v === 'string' ? v : sdk.__stable(v)
  return '    ' + label + ': ' + (s.length > 400 ? s.slice(0, 400) + ' …' : s)
}

async function main() {
  const onlyCase = process.argv.indexOf('--case') >= 0 ? Number(process.argv[process.argv.indexOf('--case') + 1]) : 0
  // 数据库重构：@STORE 落库快照默认不判分（见文件头说明）；--db 时才比对
  const compareDB = process.argv.indexOf('--db') >= 0

  process.stdout.write('[gwtest] 跑 gwref（重构前）… ')
  const ref = await runSequence(gwref)
  process.stdout.write(ref.length + ' 条\n')
  process.stdout.write('[gwtest] 跑 gateway（重构后）… ')
  const next = await runSequence(gwnew)
  process.stdout.write(next.length + ' 条\n\n')

  let bad = 0
  const n = Math.max(ref.length, next.length)
  for (let i = 0; i < n; i++) {
    const a = ref[i]
    const b = next[i]
    if (!a || !b) { console.log('MISSING case #' + (i + 1)); bad++; continue }
    // @STORE（最终落库快照）：新 schema 下与 gwref 必然不同，默认不计入不一致。
    // 只跳过这一条参考项，178 个业务用例照常逐字节比对。
    if (a.action === '@STORE' && !compareDB) continue

    const diffs = []
    if (sdk.__stable(a.res) !== sdk.__stable(b.res)) diffs.push(['结果', a.res, b.res])
    if (sdk.__stable(a.subs) !== sdk.__stable(b.subs)) diffs.push(['订阅消息外呼', a.subs, b.subs])
    if (sdk.__stable(a.mails) !== sdk.__stable(b.mails)) diffs.push(['邮件外呼', a.mails, b.mails])
    if (sdk.__stable(a.secChecks) !== sdk.__stable(b.secChecks)) diffs.push(['内容安全外呼', a.secChecks, b.secChecks])

    if (diffs.length) {
      bad++
      console.log('✗ #' + a.n + ' ' + a.action + (a.note ? '  (' + a.note + ')' : ''))
      for (const [label, x, y] of diffs) {
        console.log('  · ' + label + ' 不一致')
        console.log(line('旧', x))
        console.log(line('新', y))
      }
    } else if (onlyCase && a.n === onlyCase) {
      console.log('✓ #' + a.n + ' ' + a.action + '  ' + a.note)
      console.log(line('结果', a.res))
    }
  }

  console.log('')
  console.log('用例总数 : ' + (n - 1) + '（业务用例；@STORE 落库快照' + (compareDB ? '已' : '未') + '参与判定）')
  console.log('不一致   : ' + bad)
  if (!bad) console.log('\n✅ 重构前后完全一致（178 业务用例的响应 + 订阅/邮件/内容安全外呼）')
  else console.log('\n❌ 存在 ' + bad + ' 处差异，见上')
  process.exit(bad ? 1 : 0)
}

main().catch((e) => { console.error('[gwtest] 崩了:', e); process.exit(2) })
