// =============================================================
// 站内消息：成团/取消/报名通知中心
//
// 已迁移到新签名 (ctx, payload)：身份由 auth 中间件注入，
// 所以这里不再有 getOpenId() / ensureUser()，也没有 event 参数。
// 4 个 action 全部走 route.auth='user'（老代码就是 getOpenId + ensureUser）。
// =============================================================
const { db } = require('../lib/db')

const PAGE_SIZE = 20

module.exports = {
  // 消息列表 + 未读数
  async myMessages(ctx, p) {
    const openid = ctx.openid
    const page = Math.max(0, Math.floor(Number(p.page) || 0))
    const snap = await db.collection('messages').where({ to: openid }).orderBy('createdAt', 'desc').skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    const cnt = await db.collection('messages').where({ to: openid, read: false }).count()
    return { list: snap.data, unread: cnt.total || 0, page, hasMore: snap.data.length >= PAGE_SIZE }
  },

  async unreadCount(ctx) {
    const cnt = await db.collection('messages').where({ to: ctx.openid, read: false }).count()
    return { count: cnt.total || 0 }
  },

  // 全部标记已读
  async readMessages(ctx) {
    await db.collection('messages').where({ to: ctx.openid, read: false }).update({ data: { read: true } })
    return { done: true }
  },

  // 圈子页统计（读学校计数器，近似累计值）
  async schoolStats(ctx, p) {
    if (!p.school) return { users: 0, acts: 0 }
    const doc = await db.collection('schools').doc(p.school).get().then((s) => s.data).catch(() => null)
    return {
      users: (doc && doc.users) || 0,
      acts: (doc && doc.acts) || 0,
      mySchool: ctx.user.school,
      verifyStatus: ctx.user.verifyStatus
    }
  }
}
