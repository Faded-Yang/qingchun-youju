// =============================================================
// 用户域：身份 / 建档 / 认证记录 / 学校计数 / 管理员判定
//
// 数据库重构（2026-12）：
//   认证事实从 users.verifications[] 内嵌数组迁到独立集合 verifications
//   （_id = openid + '_' + school）。users 上保留扁平派生摘要字段
//   （school / verifyStatus / verifyWay / ...），继续由 verifications 维护，
//   所以 circles / publish / detail 等既有模块与页面不用改。
//   响应里的 verifications 数组由 withVerifications() 从集合查询后组装回
//   原来的字段形状（只投影旧的 11 个字段，不泄漏 _id / createdAt 等内部字段）。
//   旧文档（users.verifications[] 尚未迁移）保留只读兜底，方便先发代码后跑迁移。
// =============================================================
const { cloud, db, _, cfg, withColl, COLL_USERS, COLL_SCHOOLS, COLL_VERIFICATIONS, COLL_ADMINS } = require('./db')

// 响应里 verifications[] 元素的字段（与旧 users.verifications[] 完全一致）
function toLegacyVerification(d) {
  return {
    school: d.school || '',
    studentNo: d.studentNo || '',
    name: d.name || '',
    major: d.major || '',
    way: d.way || '',
    wayText: d.wayText || '',
    photo: d.photo || '',
    status: d.status || 'pending',
    at: d.at || 0,
    verifiedAt: d.verifiedAt || 0,
    rejectReason: d.rejectReason || ''
  }
}

function verificationDocId(openid, school) {
  return String(openid || '') + '_' + String(school || '')
}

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
  const res = await col.add({ data: doc })
  // 真实云开发 add 不会自动回填 _id；mock 会。补上 _id 保证返回的档案
  // 与后续 doc(openid) 读取一致（旧实现 add 后直接返回 doc，doc 里没有 _id）
  return Object.assign({}, doc, { _id: (res && res._id) || openid })
}

async function getUser(openid) {
  return db.collection(COLL_USERS).doc(openid).get().then((s) => s.data).catch(() => null)
}

// =============================================================
// 认证记录集合（verifications）
//
// 文档形态：
//   { _id: openid + '_' + school, openid, school, studentNo, name, major,
//     way, wayText, photo, status: 'pending'|'verified'|'rejected',
//     at, verifiedAt, rejectReason, reviewedAt, reviewedBy, createdAt }
// createdAt 是「进入记录列表的顺序」：旧 users.verifications[] 是按提交/补录
// 顺序 append 的，而 adminReview 补录老数据时会把 at 设为旧的 submittedAt，
// 所以不能只按 at 排序；login/getProfile 返回数组与 deriveVerify 选主认证
// 都按 createdAt 升序还原旧数组顺序（选「at 最大，并列取最早插入的那条」）。
// =============================================================

// 旧内嵌数组 → 记录文档（迁移前兼容；把数组下标编码进 createdAt 以保留顺序）
function legacyDocsFromUser(user) {
  const openid = (user && (user._id || user.openid)) || ''
  const arr = (user && Array.isArray(user.verifications)) ? user.verifications : []
  let prev = 0
  return arr.map((v) => {
    const at = (v && v.at) || 0
    const createdAt = Math.max(at, prev + 1)
    prev = createdAt
    return {
      _id: verificationDocId(openid, v.school),
      openid,
      school: v.school || '',
      studentNo: v.studentNo || '',
      name: v.name || '',
      major: v.major || '',
      way: v.way || '',
      wayText: v.wayText || '',
      photo: v.photo || '',
      status: v.status || 'pending',
      at,
      verifiedAt: v.verifiedAt || 0,
      rejectReason: v.rejectReason || '',
      reviewedAt: 0,
      reviewedBy: '',
      createdAt
    }
  })
}

// 某用户的认证记录：优先新集合；集合里没有且旧文档还带内嵌数组时兜底
async function listVerificationsFor(openid, user) {
  let docs = []
  try {
    // 不在数据库侧 orderBy：下面统一按 createdAt / _id 内存排序（≤1000 条）
    const snap = await withColl(COLL_VERIFICATIONS, (c) =>
      c.where({ openid }).limit(1000).get()
    )
    docs = (snap && snap.data) || []
  } catch (e) {
    docs = []
  }
  const byCreatedAt = (a, b) => {
    const d = (a.createdAt || 0) - (b.createdAt || 0)
    if (d !== 0) return d
    return String(a._id || '').localeCompare(String(b._id || ''))
  }
  if (docs.length) {
    docs = docs.slice().sort(byCreatedAt)
    // 迁移窗口期兜底：集合里只有部分学校记录时，把旧内嵌数组里尚未迁移的
    // 学校补进来（同校以集合为准），避免丢掉用户已认证的其它学校。
    if (user && Array.isArray(user.verifications) && user.verifications.length) {
      const have = {}
      docs.forEach((d) => { have[d.school] = true })
      const extra = legacyDocsFromUser(user).filter((d) => !have[d.school])
      if (extra.length) docs = docs.concat(extra).sort(byCreatedAt)
    }
    return docs
  }
  if (user && Array.isArray(user.verifications) && user.verifications.length) {
    return legacyDocsFromUser(user)
  }
  return []
}

// 写一条认证记录（同校 upsert，确定性 _id）
//
// create=true：用 collection.add({ data: { _id, ... } })。云开发 add 支持自定义 _id
// （见官方文档 Collection.add：指定 _id 时不可与已有记录冲突），这里显式指定
// 确定性主键；同时在内存桩/真实环境里都消耗一次「自动 id 序号」——与重构前
// 每次人工提交都往 verifies 队列 add 一条的副作用对齐，保证差分测试里后续
// 自动生成的 activities / chat / messages 的 _id 与旧实现一致。
// create=false：doc(id).set 覆盖写（已存在记录 / 审核更新 / 并发冲突回退）。
async function saveVerification(openid, doc, create) {
  const id = verificationDocId(openid, doc.school)
  const data = {
    openid,
    school: doc.school || '',
    studentNo: doc.studentNo || '',
    name: doc.name || '',
    major: doc.major || '',
    way: doc.way || '',
    wayText: doc.wayText || '',
    photo: doc.photo || '',
    status: doc.status || 'pending',
    at: doc.at || 0,
    verifiedAt: doc.verifiedAt || 0,
    rejectReason: doc.rejectReason || '',
    reviewedAt: doc.reviewedAt || 0,
    reviewedBy: doc.reviewedBy || '',
    createdAt: doc.createdAt || 0
  }
  if (create) {
    try {
      await withColl(COLL_VERIFICATIONS, (c) => c.add({ data: Object.assign({ _id: id }, data) }))
    } catch (e) {
      // 并发创建同一学校记录时 _id 冲突：回退覆盖写，保证幂等
      await withColl(COLL_VERIFICATIONS, (c) => c.doc(id).set({ data }))
    }
  } else {
    await withColl(COLL_VERIFICATIONS, (c) => c.doc(id).set({ data }))
  }
  return Object.assign({ _id: id }, data)
}

// 把记录数组按「at 最大，并列取最早插入」派生为 users 扁平摘要字段。
// 与重构前 deriveVerify({ verifications: list }) 完全一致（list 按插入顺序）。
function deriveVerifyFromList(list) {
  list = list || []
  if (!list.length) return {}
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

// 兼容旧调用：传 { verifications: [...] } 的纯函数
function deriveVerify(user) {
  return deriveVerifyFromList((user && user.verifications) || [])
}

// 给用户响应挂上 verifications[]（形状与旧内嵌数组一致；没有记录时不加该键，
// 与旧实现「未认证用户档案里没有 verifications 字段」保持一致）
async function withVerifications(user) {
  if (!user) return user
  const hasSummary = user.verifyStatus && user.verifyStatus !== 'none'
  const hasLegacy = Array.isArray(user.verifications) && user.verifications.length > 0
  if (!hasSummary && !hasLegacy) return user
  const docs = await listVerificationsFor(user._id || user.openid, user)
  if (!docs.length) return user
  return Object.assign({}, user, { verifications: docs.map(toLegacyVerification) })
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
// =============================================================
async function isAdmin(openid) {
  if (!openid) return false
  if ((cfg.ADMINS || []).indexOf(openid) >= 0) return true
  const doc = await db.collection(COLL_ADMINS).doc(openid).get().then((s) => s.data).catch(() => null)
  return !!doc
}

// 抛出的码与文案必须与重构前一致（NOT_ADMIN / 需要管理员权限）
function requireAdmin(openid) {
  return isAdmin(openid).then((yes) => {
    if (!yes) throw Object.assign(new Error('需要管理员权限'), { code: 'NOT_ADMIN' })
    return true
  })
}

module.exports = {
  COLL_ADMINS,
  getOpenId, ensureUser, getUser, isVerified,
  // 认证记录（新）
  verificationDocId, toLegacyVerification, legacyDocsFromUser, listVerificationsFor,
  saveVerification, deriveVerifyFromList, withVerifications,
  // 旧纯函数（保留导出，语义不变）
  upsertVerification, deriveVerify,
  schoolIncr,
  isAdmin, requireAdmin
}

// 旧版纯函数：把 record upsert 进 users.verifications[]（已不再用于写库，
// 仍保留导出以防外部脚本引用；新代码请用 saveVerification + deriveVerifyFromList）
function upsertVerification(user, record) {
  const list = ((user && user.verifications) || []).slice()
  const i = list.findIndex((v) => v.school === record.school)
  if (i >= 0) list[i] = Object.assign({}, list[i], record)
  else list.push(record)
  return list
}
