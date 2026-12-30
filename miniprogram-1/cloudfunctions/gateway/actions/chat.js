// =============================================================
// 组局群聊：每个组局一个房间，只有发起人和已报名的同学能进。
//
// 数据库重构（2026-12）：
//   chat 只存 { roomId, from, text, createdAt } —— 去掉 members / nick / avatar
//   快照；成员资格实时从 activity_participants + activities.ownerOpenid 推导
//   （roomOf），昵称/头像读时从 users 组装（缺省 '同学' / ''，与旧实现一致）。
//   chat_flags 也去掉 nick 快照，adminFlags 展示时从 users 组装。
//
// 为什么走云函数而不是客户端直连 watch()：
//   客户端 watch() 需要把集合权限放开（或配安全规则），而安全规则只能在
//   云开发控制台手配、没法随代码部署。走云函数则每次拉取都在服务端校验成员身份，
//   不依赖任何手工配置。代价是做不到服务端推送，前端用 3 秒轮询兜着。
//   （旧实现每条消息带 members 是为了将来配安全规则；去快照后成员资格改为
//   服务端实时查关联表 —— 组局成员变化时历史消息的 members 快照反而会过期。）
//
// auth 档位：chatRoom / chatSend → 'user'（老代码 ensureUser）
//            chatPull            → 'openid'（老代码只调 getOpenId，没建档）
//
// ⚠ 本文件里 `p` 既是 payload 形参、又是好几个 map/some 的参与者的传统循环名。
//   模块级的 roomOf 里用 p 是安全的（它不接 ctx/payload），但**在 action 内部
//   不要用 p 当循环变量**，参与者一律叫 part（见 actions/activity.js 顶部说明）。
// =============================================================
const { cloud, db, _, withColl, COLL_ACTS, COLL_CHAT, COLL_BANS, COLL_FLAGS } = require('../lib/db')
const { ownerOpenidOf, participantRowsOf, fetchUsers, ownerView } = require('../lib/repo')
const { fmtChatTime } = require('../lib/format')
const { bad } = require('../errors')

const MAX_LEN = 200
const PULL_LIMIT = 50

// 消息视图：昵称/头像从 users 读（用户档案缺失时：未迁移旧消息用旧快照兜底，
// 新消息按旧默认值 '同学' / ''）。旧实现是发送时快照 m.nick / m.avatar。
function shape(m, openid, user) {
  const u = user || {}
  const nick = u.nick ? u.nick : (m.nick || '同学')
  const avatar = u.avatar ? u.avatar : (m.avatar || '')
  return {
    _id: m._id,
    mine: m.from === openid,
    nick: nick,
    avatar: avatar,
    text: m.text,
    timeText: fmtChatTime(m.createdAt),
    createdAt: m.createdAt
  }
}

// 成员校验：不是发起人也不是参与者，直接拒绝。
// 成员 = activities.ownerOpenid + activity_participants(activityId) 的 openid 列表
// （按 joinedAt 升序；未迁移旧文档的 participants[] 快照兜底在 participantRowsOf）。
async function roomOf(actId, openid) {
  const act = await db.collection(COLL_ACTS).doc(actId).get().then((s) => s.data).catch(() => null)
  if (!act) throw bad('组局不存在或已删除', 'NOT_FOUND')
  const ownerId = ownerOpenidOf(act)
  const rows = await participantRowsOf(act)
  const parts = rows.map((r) => r.openid)
  const isOwner = ownerId === openid
  const isMember = parts.indexOf(openid) >= 0
  if (!isOwner && !isMember) throw bad('只有发起人和已报名的同学能进群聊', 'NOT_MEMBER')
  const members = [ownerId].concat(parts).filter(Boolean)
  const users = await fetchUsers([ownerId])
  return {
    act,
    isOwner,
    isMember,
    members,
    participantCount: rows.length,
    owner: ownerView(ownerId, users[ownerId] || {})
  }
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

// 给一批消息补用户档案（按 from 去重）
async function usersOfMessages(list) {
  return fetchUsers((list || []).map((m) => m.from))
}

module.exports = {
  // 进房间：返回组局摘要 + 最近 50 条
  async chatRoom(ctx, p) {
    const openid = ctx.openid
    const actId = p.actId

    const { act, isOwner, members, participantCount, owner } = await roomOf(actId, openid)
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
    const rows = (snap.data || []).slice().reverse()
    const users = await usersOfMessages(rows)
    const list = rows.map((m) => shape(m, openid, users[m.from]))
    const ban = await checkBan(openid)

    return {
      act: {
        _id: act._id,
        title: act.title,
        status: act.status,
        needNum: act.needNum,
        count: participantCount,
        ownerOpenid: owner.openid || '',
        ownerNick: owner.nick || ''
      },
      isOwner,
      memberCount: members.length,
      list,
      banned: ban ? { until: ban.until, reason: ban.reason || '' } : null
    }
  },

  // 增量拉取（前端 3 秒轮询用）
  async chatPull(ctx, p) {
    const openid = ctx.openid
    const actId = p.actId
    const since = Number(p.since) || 0
    await roomOf(actId, openid)

    let snap
    try {
      snap = await withColl(COLL_CHAT, (c) =>
        c.where({ roomId: actId, createdAt: _.gt(since) }).orderBy('createdAt', 'asc').limit(PULL_LIMIT).get()
      )
    } catch (e) {
      snap = { data: [] }
    }
    const rows = snap.data || []
    const users = await usersOfMessages(rows)
    return { list: rows.map((m) => shape(m, openid, users[m.from])) }
  },

  // 发消息
  async chatSend(ctx, p) {
    const openid = ctx.openid
    const me = ctx.user
    const actId = p.actId
    const text = p.text

    const { members } = await roomOf(actId, openid)

    const ban = await checkBan(openid)
    if (ban) {
      const days = Math.max(1, Math.ceil((ban.until - Date.now()) / 86400000))
      throw bad('你被暂时禁言了，还有 ' + days + ' 天解除' + (ban.reason ? '（' + ban.reason + '）' : ''), 'BANNED')
    }

    const res0 = await secCheck(openid, text)
    if (!res0.pass) {
      // 违规内容不落聊天记录，但留痕，管理员可在管理页看到。
      // 不存 nick 快照：adminFlags 展示时按 from 从 users 组装。
      await withColl(COLL_FLAGS, (c) =>
        c.add({
          data: {
            roomId: actId,
            from: openid,
            text,
            label: res0.label || 0,
            suggest: res0.suggest || '',
            createdAt: Date.now()
          }
        })
      ).catch(() => {})
      throw bad('消息可能包含违规内容，发送失败', 'RISKY_CONTENT')
    }

    // chat 只存消息本体：roomId / from / text / createdAt。
    // 成员资格由 roomOf 实时推导（activity_participants + ownerOpenid），
    // 昵称/头像读取时从 users 组装；members 不再逐条落库。
    const doc = {
      roomId: actId,
      from: openid,
      text,
      createdAt: Date.now()
    }
    const res = await withColl(COLL_CHAT, (c) => c.add({ data: doc }))
    return { msg: shape(Object.assign({ _id: res._id }, doc), openid, me) }
  }
}
