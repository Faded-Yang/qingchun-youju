// =============================================================
// 数据层：云开发句柄 + 集合名 + 「集合不存在」兜底
// 只做基础设施，不含任何业务语义。
// =============================================================
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command
const cfg = require('../config')

const COLL_USERS = 'users'
const COLL_ACTS = 'activities'
const COLL_MSGS = 'messages'
const COLL_SCHOOLS = 'schools'

// =============================================================
// 集合不存在时的兜底
//
// 云开发有个坑：集合不存在时读写不是返回空，而是直接抛
//   DATABASE_COLLECTION_NOT_EXIST (-502005)
// 而新加的集合（chat / chat_bans / chat_flags / verify_codes / verifies / admins）
// 在第一条数据落库之前都不存在 —— 也就是「第一个使用者必然踩到」。
// ⚠ verifies 曾经漏掉这层包装（只在证件认证分支写入，很难在开发期撞到），
//   线上没预建集合时第一个提交证件的用户会直接拿到 SERVER_ERROR。已补上。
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

module.exports = { cloud, db, _, cfg, COLL_USERS, COLL_ACTS, COLL_MSGS, COLL_SCHOOLS, withColl, isNoColl }
