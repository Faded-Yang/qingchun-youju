// =============================================================
// 数据层：云开发句柄 + 集合名 + 「集合不存在」兜底
// 只做基础设施，不含任何业务语义。
//
// 集合名统一来自 lib/schema.js（11 个集合的单一来源）；这里只做 re-export，
// 旧代码里的 COLL_USERS / COLL_ACTS / COLL_MSGS / COLL_SCHOOLS 保持不变。
// =============================================================
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command
const cfg = require('../config')
const schema = require('./schema')

const C = schema.COLLECTIONS
const COLL_USERS = C.USERS
const COLL_ACTS = C.ACTIVITIES
const COLL_PARTICIPANTS = C.ACTIVITY_PARTICIPANTS
const COLL_MSGS = C.MESSAGES
const COLL_SCHOOLS = C.SCHOOLS
const COLL_CHAT = C.CHAT
const COLL_BANS = C.CHAT_BANS
const COLL_FLAGS = C.CHAT_FLAGS
const COLL_CODES = C.VERIFY_CODES
const COLL_VERIFICATIONS = C.VERIFICATIONS
const COLL_ADMINS = C.ADMINS

// =============================================================
// 集合不存在时的兜底
//
// 云开发有个坑：集合不存在时读写不是返回空，而是直接抛
//   DATABASE_COLLECTION_NOT_EXIST (-502005)
// 而新加的集合（chat / chat_bans / chat_flags / verify_codes / admins /
// activity_participants / verifications）在第一条数据落库之前都不存在 ——
// 也就是「第一个使用者必然踩到」。
// 统一走这个包装：命中就建一次集合再重试。
//
// ⚠ 事务里的集合必须先确保存在：事务内不能 createCollection，且新集合
//   （activity_participants）第一次写入发生在 startTransaction 之后。
//   所以 join/leave 在开事务前先调 onceColl() 预热集合；事务内只用
//   doc(id).get/set/remove 这类单文档操作（mock SDK 与云开发事务都支持），
//   不用 where 查询，这样真实环境与内存桩行为一致。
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

// 预热集合：集合不存在就建一次；已存在时只做一次极轻的 get（失败也不影响主流程）
async function onceColl(name) {
  try {
    await withColl(name, (c) => c.limit(1).get())
  } catch (e) {
    // 预热只是为了让事务里的 doc.set 不撞 -502005；预热失败不在这里报错，
    // 真正的业务读写会给出准确错误
  }
}

module.exports = {
  cloud, db, _, cfg,
  schema,
  COLL_USERS, COLL_ACTS, COLL_PARTICIPANTS, COLL_MSGS, COLL_SCHOOLS,
  COLL_CHAT, COLL_BANS, COLL_FLAGS, COLL_CODES, COLL_VERIFICATIONS, COLL_ADMINS,
  withColl, onceColl, isNoColl
}
