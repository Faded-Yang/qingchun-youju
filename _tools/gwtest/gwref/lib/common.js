const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command
const cfg = require('../config')

const COLL_USERS = 'users'
const COLL_ACTS = 'activities'
const COLL_MSGS = 'messages'
const COLL_SCHOOLS = 'schools'

function getOpenId() {
  const ctx = cloud.getWXContext()
  if (!ctx.OPENID) throw Object.assign(new Error('无法获取用户身份'), { code: 'NO_AUTH' })
  return ctx.OPENID
}

function isVerified(user) {
  return user && user.verifyStatus === 'verified'
}

// 读取用户，不存在则自动建档
async function ensureUser(openid) {
  const col = db.collection(COLL_USERS)
  const snap = await col.doc(openid).get().catch(() => ({ data: null }))
  if (snap && snap.data) return snap.data
  const now = Date.now()
  const doc = {
    _id: openid,
    openid,
    nick: '同学' + openid.slice(-4),
    avatar: '',
    gender: 0,
    bio: '',
    school: '',
    major: '',
    studentNo: '',
    name: '',
    verifyStatus: 'none', // none | pending | verified
    verifiedAt: null,
    subMap: {}, // { [模板ID]: 剩余可发次数 }
    createdAt: now,
    lastLoginAt: now
  }
  await col.add({ data: doc })
  return doc
}

async function getUser(openid) {
  return db.collection(COLL_USERS).doc(openid).get().then((s) => s.data).catch(() => null)
}

// 写站内消息（to = 接收者 openid）
async function addMessage(to, title, content, actId) {
  if (!to) return
  await db.collection(COLL_MSGS).add({
    data: { to, title: String(title || '').slice(0, 40), content: String(content || '').slice(0, 120), actId: actId || '', read: false, createdAt: Date.now() }
  }).catch((e) => console.error('addMessage fail', e))
}

// 订阅消息发送（有授权次数才发，发一次扣一次）
async function sendSub(openid, tmplId, page, data) {
  if (!tmplId || !openid) return
  try {
    const u = await getUser(openid)
    const left = (u && u.subMap && u.subMap[tmplId]) || 0
    if (left <= 0) return
    await cloud.openapi.subscribeMessage.send({ touser: openid, templateId: tmplId, page: page || 'pages/home/home', data })
    await db.collection(COLL_USERS).doc(openid).update({ data: { [`subMap.${tmplId}`]: _.inc(-1) } }).catch(() => {})
  } catch (e) {
    console.error('sendSub fail', openid, e)
    if (e && (e.errCode === 43101 || e.errcode === 43101)) {
      // 用户已拒绝该模板，清空计数
      await db.collection(COLL_USERS).doc(openid).update({ data: { [`subMap.${tmplId}`]: 0 } }).catch(() => {})
    }
  }
}

// 记录一次性订阅授权（客户端 wx.requestSubscribeMessage 回调为 accept 的模板）
async function reportSubs(openid, tmpls) {
  const arr = (Array.isArray(tmpls) ? tmpls : []).filter(Boolean)
  if (!arr.length) return
  const data = {}
  arr.forEach((t) => { data[`subMap.${t}`] = _.inc(1) })
  await db.collection(COLL_USERS).doc(openid).update({ data }).catch((e) => console.error('reportSubs fail', e))
}

// 学校计数器（供圈子页展示，累计近似值）
async function schoolIncr(school, field) {
  if (!school) return
  const col = db.collection(COLL_SCHOOLS)
  const exists = await col.doc(school).get().then(() => true).catch(() => false)
  if (exists) {
    await col.doc(school).update({ data: { [field]: _.inc(1) } }).catch(() => {})
  } else {
    await col.add({ data: { _id: school, school, users: 0, acts: 0, [field]: 1 } }).catch(async () => {
      await col.doc(school).update({ data: { [field]: _.inc(1) } }).catch(() => {})
    })
  }
}

// =============================================================
// 集合不存在时的兜底
//
// 云开发有个坑：集合不存在时读写不是返回空，而是直接抛
//   DATABASE_COLLECTION_NOT_EXIST (-502005)
// 而新加的集合（chat / chat_bans / chat_flags / verify_codes / admins）
// 在第一条数据落库之前都不存在 —— 也就是「第一个使用者必然踩到」。
// 统一走这个包装：命中就建一次集合再重试。
// =============================================================
function isNoColl(e) {
  const m = String((e && (e.errMsg || e.message)) || '') + String((e && e.code) || '')
  return m.indexOf('not exists') !== -1 || m.indexOf('502005') !== -1 || m.indexOf('DATABASE_COLLECTION_NOT_EXIST') !== -1
}

async function withColl(name, fn) {
  try {
    return await fn(db.collection(name))
  } catch (e) {
    if (!isNoColl(e)) throw e
    await db.createCollection(name).catch(() => {})
    return await fn(db.collection(name))
  }
}

// =============================================================
// 可见性（内容门禁）—— 组局列表 / 详情 / 地图三处共用
//
// public：所有人可见；school：只有「同校 + 已认证」的用户和发起人自己能看到。
// 看不到时不返回内容，只回一张锁定卡所需的最小信息。
// =============================================================
function lockOf(act, me) {
  if (!act) return true
  if (act.visibility !== 'school') return false
  if (!me) return true
  if (act.owner && act.owner.openid === me._id) return false
  const sameSchool = !!me.school && !!act.school && me.school === act.school
  return !(sameSchool && me.verifyStatus === 'verified')
}

function maskAct(act) {
  const o = act.owner || {}
  return {
    _id: act._id,
    locked: true,
    type: act.type,
    school: act.school || '',
    status: act.status,
    startTime: act.startTime,
    owner: { nick: o.nick || '', avatar: o.avatar || '', school: o.school || '' }
  }
}

// =============================================================
// 认证记录：一个用户可以认证多所学校（对标校园墙的「+ 添加认证」）
//
// verifications 是唯一事实来源，每条形如：
//   { school, studentNo, name, major, way, wayText, photo, status, at, verifiedAt, rejectReason }
// 扁平的 school / verifyStatus / verifyWay … 由「最近一次提交」派生，
// 这样 circles / publish / detail 等既有模块不用改就能继续工作。
// =============================================================
function upsertVerification(user, record) {
  const list = ((user && user.verifications) || []).slice()
  const i = list.findIndex((v) => v.school === record.school)
  if (i >= 0) list[i] = Object.assign({}, list[i], record)
  else list.push(record)
  return list
}

function deriveVerify(user) {
  const list = (user && user.verifications) || []
  if (!list.length) return {}
  // 最近提交的一条作为主认证（决定你的圈子）
  let latest = list[0]
  for (let i = 1; i < list.length; i++) {
    if ((list[i].at || 0) > (latest.at || 0)) latest = list[i]
  }
  return {
    school: latest.school || '',
    studentNo: latest.studentNo || '',
    name: latest.name || '',
    major: latest.major || '',
    verifyWay: latest.way || '',
    verifyWayText: latest.wayText || '',
    verifyPhoto: latest.photo || '',
    verifyStatus: latest.status || 'none',
    rejectReason: latest.rejectReason || '',
    submittedAt: latest.at || 0,
    verifiedAt: latest.verifiedAt || 0
  }
}

module.exports = {
  cloud, db, _, cfg,
  COLL_USERS, COLL_ACTS, COLL_MSGS, COLL_SCHOOLS,
  getOpenId, ensureUser, getUser, isVerified,
  addMessage, sendSub, reportSubs, schoolIncr,
  withColl, isNoColl,
  lockOf, maskAct,
  upsertVerification, deriveVerify
}
