// 站内消息：成团/取消/报名通知中心
const { db, _, getOpenId, ensureUser } = require('../lib/common')

const PAGE_SIZE = 20

module.exports = {
  // 消息列表 + 未读数
  async myMessages(event) {
    const openid = getOpenId()
    await ensureUser(openid)
    const page = Math.max(0, Math.floor(Number(event.page) || 0))
    const snap = await db.collection('messages').where({ to: openid }).orderBy('createdAt', 'desc').skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    const cnt = await db.collection('messages').where({ to: openid, read: false }).count()
    return { list: snap.data, unread: cnt.total || 0, page, hasMore: snap.data.length >= PAGE_SIZE }
  },

  async unreadCount() {
    const openid = getOpenId()
    await ensureUser(openid)
    const cnt = await db.collection('messages').where({ to: openid, read: false }).count()
    return { count: cnt.total || 0 }
  },

  // 全部标记已读
  async readMessages() {
    const openid = getOpenId()
    await ensureUser(openid)
    await db.collection('messages').where({ to: openid, read: false }).update({ data: { read: true } })
    return { done: true }
  },

  // 圈子页统计（读学校计数器，近似累计值）
  async schoolStats(event) {
    const openid = getOpenId()
    const me = await ensureUser(openid)
    if (!event.school) return { users: 0, acts: 0 }
    const doc = await db.collection('schools').doc(event.school).get().then((s) => s.data).catch(() => null)
    return { users: (doc && doc.users) || 0, acts: (doc && doc.acts) || 0, mySchool: me.school, verifyStatus: me.verifyStatus }
  }
}
