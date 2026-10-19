// =============================================================
// 用户域：身份 / 建档 / 认证记录 / 学校计数 / 管理员判定
//
// ensureUser / getUser / upsertVerification / deriveVerify 的实现
// **逐字节照搬**重构前 lib/common.js —— 这些函数的语义（尤其是
// 「verifications 是唯一事实来源、扁平字段派生」）是线上数据的契约，
// 重构期间不允许有任何行为漂移。
// =============================================================
const { cloud, db, _, cfg, COLL_USERS, COLL_SCHOOLS } = require('./db')

const COLL_ADMINS = 'admins'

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
// 管理员判定
// 权限模型：config.ADMINS 白名单 = 超级管理员（不可撤销）；
//          其他人凭 ADMIN_PASSCODE 口令自助激活，写入 admins 集合。
//
// 从 actions/admin.js 下沉到这里，是为了让 auth 中间件能直接用它做
// 声明式鉴权（route.auth === 'admin'），而不是每个 action 自己调一遍。
// =============================================================
async function isAdmin(openid) {
  if (!openid) return false
  if ((cfg.ADMINS || []).indexOf(openid) >= 0) return true
  const doc = await db.collection(COLL_ADMINS).doc(openid).get().then((s) => s.data).catch(() => null)
  return !!doc
}

// 抛出的码与文案必须与重构前的 actions/admin.js 一致（NOT_ADMIN / 需要管理员权限）
function requireAdmin(openid) {
  return isAdmin(openid).then((yes) => {
    if (!yes) throw Object.assign(new Error('需要管理员权限'), { code: 'NOT_ADMIN' })
    return true
  })
}

module.exports = {
  COLL_ADMINS,
  getOpenId, ensureUser, getUser, isVerified,
  upsertVerification, deriveVerify, schoolIncr,
  isAdmin, requireAdmin
}
