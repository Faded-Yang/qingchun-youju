// =============================================================
// 组局群聊：每个组局一个房间，只有发起人和已报名的同学能进。
//
// 为什么走云函数而不是客户端直连 watch()：
//   客户端 watch() 需要把集合权限放开（或配安全规则），而安全规则只能在
//   云开发控制台手配、没法随代码部署。走云函数则每次拉取都在服务端校验成员身份，
//   不依赖任何手工配置。代价是做不到服务端推送，前端用 3 秒轮询兜着。
//   等你在控制台把 chat 集合的安全规则设成
//     { "read": "auth.openid in doc.members", "write": false }
//   就可以把前端换成 watch() 实时推送（每条消息都带 members 就是为了这个）。
// =============================================================
const { cloud, db, _, getOpenId, ensureUser, withColl } = require('../lib/common')

const COLL_ACTS = 'activities'
const COLL_CHAT = 'chat'
const COLL_BANS = 'chat_bans'     // 禁言（小黑屋）
const COLL_FLAGS = 'chat_flags'   // 内容安全未通过的消息留痕
const MAX_LEN = 200
const PULL_LIMIT = 50

function bad(msg, code) {
  return Object.assign(new Error(msg), { code: code || 'BAD_PARAM' })
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function fmtTime(ts) {
  const d = new Date(ts)
  const now = new Date()
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes())
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  if (sameDay) return hm
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hm
}

function shape(m, openid) {
  return {
    _id: m._id,
    mine: m.from === openid,
    nick: m.nick || '同学',
    avatar: m.avatar || '',
    text: m.text,
    timeText: fmtTime(m.createdAt),
    createdAt: m.createdAt
  }
}

// 成员校验：不是发起人也不是参与者，直接拒绝
async function roomOf(actId, openid) {
  const act = await db.collection(COLL_ACTS).doc(actId).get().then((s) => s.data).catch(() => null)
  if (!act) throw bad('组局不存在或已删除', 'NOT_FOUND')
  const owner = (act.owner || {}).openid
  const parts = act.participants || []
  const isOwner = owner === openid
  const isMember = parts.some((p) => p.openid === openid)
  if (!isOwner && !isMember) throw bad('只有发起人和已报名的同学能进群聊', 'NOT_MEMBER')
  const members = [owner].concat(parts.map((p) => p.openid)).filter(Boolean)
  return { act, isOwner, isMember, members, owner }
}

// 内容安全：v2 接口。接口异常时不阻断聊天（记日志），避免误伤正常用户
// 参考社区做法（wx-cloud-im）：违规内容不丢弃，落库留痕，管理员可据此禁言
async function secCheck(openid, text) {
  try {
    const r = await cloud.openapi.security.msgSecCheck({
      openid,
      scene: 2, // 2 = 评论；群聊场景下取值 2 即可
      version: 2,
      content: text
    })
    const suggest = r && r.result && r.result.suggest
    if (!suggest) return { pass: true }
    return { pass: suggest === 'pass', label: (r.result && r.result.label) || 0, suggest }
  } catch (e) {
    console.error('[chat] msgSecCheck fail:', (e && (e.errMsg || e.message)) || e)
    return { pass: true }
  }
}

// 禁言检查（小黑屋）
async function checkBan(openid) {
  const doc = await db.collection(COLL_BANS).doc(openid).get().then((s) => s.data).catch(() => null)
  if (!doc) return null
  if (doc.until && doc.until > Date.now()) return doc
  return null
}

module.exports = {
  // 进房间：返回组局摘要 + 最近 50 条
  async chatRoom(event) {
    const openid = getOpenId()
    await ensureUser(openid)
    const actId = String(event.actId || '')
    if (!actId) throw bad('缺少组局 id')

    const { act, isOwner, members } = await roomOf(actId, openid)
    // chat 集合在第一条消息之前不存在，withColl 会自动建集合再重试
    let snap = { data: [] }
    try {
      snap = await withColl(COLL_CHAT, (c) =>
        c.where({ roomId: actId }).orderBy('createdAt', 'desc').limit(PULL_LIMIT).get()
      )
    } catch (e) {
      try {
        snap = await withColl(COLL_CHAT, (c) => c.where({ roomId: actId }).limit(PULL_LIMIT).get())
      } catch (e2) {
        snap = { data: [] }   // 兜底：读不到就当房间是空的，不要给用户报错
      }
    }
    const list = (snap.data || []).slice().reverse().map((m) => shape(m, openid))
    const ban = await checkBan(openid)

    return {
      act: {
        _id: act._id,
        title: act.title,
        status: act.status,
        needNum: act.needNum,
        count: (act.participants || []).length,
        ownerOpenid: (act.owner || {}).openid || '',
        ownerNick: (act.owner || {}).nick || ''
      },
      isOwner,
      memberCount: members.length,
      list,
      banned: ban ? { until: ban.until, reason: ban.reason || '' } : null
    }
  },

  // 增量拉取（前端 3 秒轮询用）
  async chatPull(event) {
    const openid = getOpenId()
    const actId = String(event.actId || '')
    const since = Number(event.since) || 0
    if (!actId) throw bad('缺少组局 id')
    await roomOf(actId, openid)

    let snap
    try {
      snap = await withColl(COLL_CHAT, (c) =>
        c.where({ roomId: actId, createdAt: _.gt(since) }).orderBy('createdAt', 'asc').limit(PULL_LIMIT).get()
      )
    } catch (e) {
      snap = { data: [] }
    }
    return { list: (snap.data || []).map((m) => shape(m, openid)) }
  },

  // 发消息
  async chatSend(event) {
    const openid = getOpenId()
    const me = await ensureUser(openid)
    const actId = String(event.actId || '')
    const text = String(event.text || '').trim().slice(0, MAX_LEN)
    if (!actId) throw bad('缺少组局 id')
    if (!text) throw bad('说点什么吧')

    const { members } = await roomOf(actId, openid)

    const ban = await checkBan(openid)
    if (ban) {
      const days = Math.max(1, Math.ceil((ban.until - Date.now()) / 86400000))
      throw bad('你被暂时禁言了，还有 ' + days + ' 天解除' + (ban.reason ? '（' + ban.reason + '）' : ''), 'BANNED')
    }

    const res0 = await secCheck(openid, text)
    if (!res0.pass) {
      // 违规内容不落聊天记录，但留痕，管理员可在管理页看到
      await withColl(COLL_FLAGS, (c) =>
        c.add({
          data: {
            roomId: actId,
            from: openid,
            nick: me.nick || '同学',
            text,
            label: res0.label || 0,
            suggest: res0.suggest || '',
            createdAt: Date.now()
          }
        })
      ).catch(() => {})
      throw bad('消息可能包含违规内容，发送失败', 'RISKY_CONTENT')
    }

    const doc = {
      roomId: actId,
      members, // 带上成员列表，将来换成客户端 watch() 时由安全规则用它鉴权
      from: openid,
      nick: me.nick || '同学',
      avatar: me.avatar || '',
      text,
      createdAt: Date.now()
    }
    const res = await withColl(COLL_CHAT, (c) => c.add({ data: doc }))
    return { msg: shape(Object.assign({ _id: res._id }, doc), openid) }
  }
}
