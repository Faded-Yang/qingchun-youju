// =============================================================
// 通知域：站内消息 + 微信订阅消息
// 两者都是「尽力而为」——失败只记日志，绝不阻断主业务。
// =============================================================
const { cloud, db, _, COLL_USERS, COLL_MSGS } = require('./db')
const { getUser } = require('./user')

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

module.exports = { addMessage, sendSub, reportSubs }
