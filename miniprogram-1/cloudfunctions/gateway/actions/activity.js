// =============================================================
// 组局：发布 / 列表 / 详情 / 报名 / 退出 / 取消 / 我的
//
// 已迁移到 (ctx, payload)。
//
// ⚠ 命名约定：payload 形参统一叫 `p`。因此**循环变量不要用 p** ——
//   participants 的循环变量一律叫 `part`。重构前形参叫 event，循环里用 p 没事，
//   现在换了形参名就会静默遮蔽 payload（这类遮蔽 bug 静态检查查不出来，
//   见开发文档 §5.2 的 `me is not defined`）。改这个文件时请遵守。
//
// auth 档位对齐重构前的真实差异：
//   publish → 'verified'（老代码 ensureUser + isVerified，文案带「发布组局」）
//   join    → 'verified'（同上，文案带「报名」）
//   list / detail / mine → 'user'
//   leave / cancel       → 'openid'（老代码只调 getOpenId，没建档）
// =============================================================
const { db, _ } = require('../lib/db')
const { addMessage, sendSub, reportSubs } = require('../lib/notify')
const { schoolIncr } = require('../lib/user')
const { lockOf, maskAct, publicAct, fmtTime, slice20 } = require('../lib/format')
const cfg = require('../config')
const { bad } = require('../errors')
const amap = require('../lib/amap')

const ALLOW_TYPES = cfg.ACT_TYPES
const PAGE_SIZE = 10

module.exports = {
  // 一键发布组局（需先通过校园认证）
  async publish(ctx, p) {
    const openid = ctx.openid
    const me = ctx.user
    // 认证由 auth:'verified' 保证，这里不再重复判断

    const type = p.type
    const title = p.title
    const desc = String(p.desc || '').trim().slice(0, 500)
    const location = p.location
    const startTime = p.startTime
    const needNum = p.needNum
    const costMode = ['free', 'aa', 'fixed'].includes(p.costMode) ? p.costMode : 'free'
    const costAmount = costMode === 'fixed' ? Math.max(0, Math.round(Number(p.costAmount) || 0)) : 0
    const tags = (Array.isArray(p.tags) ? p.tags : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 5)

    // 记录发布者授权的一次性订阅（成团后提醒发布者）
    await reportSubs(openid, p.subs)

    // 坐标：客户端已给就用客户端的，否则服务端补一次地理编码。
    // 云函数默认 3s 超时，这里只查已缓存的学校城市做消歧，不再多发一次请求；
    // 高德偶发失败/配额用尽都不能阻断发布，所以整段是尽力而为。
    let lng = Number(p.lng) || 0
    let lat = Number(p.lat) || 0
    let geoFrom = lng && lat ? 'client' : ''
    if (!lng || !lat) {
      try {
        const g = await amap.geocode(location, amap.cachedCity(me.school))
        if (g) {
          lng = g.lng
          lat = g.lat
          geoFrom = 'amap'
        }
      } catch (e) {
        console.error('[publish] geocode fail:', e && e.message)
      }
    }

    const now = Date.now()
    const doc = {
      _openid: openid,
      type,
      title,
      desc,
      location,
      lng,
      lat,
      geoFrom,
      geoAt: lng && lat ? now : null,
      startTime,
      needNum,
      cost: { mode: costMode, amount: costAmount },
      tags,
      school: me.school || '',
      // 可见性：public = 所有人可见；school = 仅本校认证用户可见
      visibility: p.visibility === 'school' ? 'school' : 'public',
      owner: { openid, nick: me.nick, avatar: me.avatar || '', school: me.school || '' },
      participants: [], // { openid, nick, avatar, school, joinedAt }
      status: 'recruiting', // recruiting | matched | done | cancelled
      cancelledReason: '',
      matchedAt: null,
      createdAt: now,
      updatedAt: now
    }
    const res = await db.collection('activities').add({ data: doc })
    await schoolIncr(doc.school, 'acts')
    return { id: res._id, activity: Object.assign({ _id: res._id }, doc) }
  },

  // 组局广场/圈子列表（默认只看未来进行中的招募与已成团）
  async list(ctx, p) {
    const openid = ctx.openid
    const me = ctx.user
    const page = Math.max(0, Math.floor(Number(p.page) || 0))
    const size = Math.min(20, Math.max(1, Math.floor(Number(p.pageSize) || PAGE_SIZE)))

    const cond = {
      status: _.in(['recruiting', 'matched']),
      startTime: _.gt(Date.now())
    }
    if (p.type && ALLOW_TYPES.includes(p.type)) cond.type = p.type
    if (p.scope === 'school' && p.school) cond.school = p.school
    const kw = String(p.keyword || '').trim()
    if (kw) cond.title = db.RegExp({ regexp: kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), options: 'i' })

    let query = db.collection('activities').where(cond)
    if (p.sort === 'new') query = query.orderBy('createdAt', 'desc')
    else query = query.orderBy('startTime', 'asc')

    const snap = await query.skip(page * size).limit(size).get()
    const list = snap.data.map((a) => (lockOf(a, me) ? maskAct(a) : publicAct(a)))
    return { list, page, hasMore: list.length >= size, profile: me ? { school: me.school, verifyStatus: me.verifyStatus } : null }
  },

  async detail(ctx, p) {
    const openid = ctx.openid
    const me = ctx.user
    const act = await db.collection('activities').doc(p.id).get().then((s) => s.data).catch(() => null)
    if (!act) throw bad('组局不存在或已删除', 'NOT_FOUND')
    const joined = (act.participants || []).some((part) => part.openid === openid)
    // 仅本校可见的局：非本校 / 未认证 / 非发起人只能看到锁定卡
    if (lockOf(act, me)) {
      return {
        activity: maskAct(act),
        locked: true,
        mine: false,
        joined: false,
        profile: { school: me.school, verifyStatus: me.verifyStatus }
      }
    }
    return { activity: publicAct(act), mine: act.owner.openid === openid, joined, profile: { school: me.school, verifyStatus: me.verifyStatus } }
  },

  // 报名：满员则自动「成团成功」并通知所有人
  async join(ctx, p) {
    const openid = ctx.openid
    const me = ctx.user
    // 认证由 auth:'verified' 保证
    // 记录用户刚授权的一次性订阅（后续成团/结果推送使用）
    await reportSubs(openid, p.subs)

    const tx = await db.startTransaction()
    let act
    try {
      act = await tx.collection('activities').doc(p.id).get().then((s) => s.data).catch(() => null)
      if (!act) throw bad('组局不存在或已删除', 'NOT_FOUND')
      // 门禁：拿到 ID 也不能报名「仅本校认证可见」的局
      if (lockOf(act, me)) throw bad('这个组局仅对本校认证用户开放', 'LOCKED')
      if (act.status !== 'recruiting') throw bad(act.status === 'matched' ? '该组局已满员组队成功' : '该组局已结束', 'ACT_CLOSED')
      if (act.owner.openid === openid) throw bad('不能报名自己发布的组局', 'OWN_ACT')
      if (act.startTime <= Date.now()) throw bad('该组局已过开始时间', 'ACT_STARTED')
      if ((act.participants || []).some((part) => part.openid === openid)) throw bad('你已经报名过了', 'DUP_JOIN')

      const participants = (act.participants || []).concat([{ openid, nick: me.nick, avatar: me.avatar || '', school: me.school || '', joinedAt: Date.now() }])
      const count = participants.length
      const matched = count >= act.needNum
      await tx.collection('activities').doc(p.id).update({
        data: {
          participants,
          count,
          status: matched ? 'matched' : 'recruiting',
          matchedAt: matched ? Date.now() : null,
          updatedAt: Date.now()
        }
      })
      await tx.commit()
      act = Object.assign({}, act, { participants, count, status: matched ? 'matched' : 'recruiting', matchedAt: matched ? Date.now() : null })

      if (matched) {
        const tip = `「${act.title}」已满员组队成功，共 ${count}/${act.needNum} 人`
        await addMessage(act.owner.openid, '组队成功', `${tip}，开始时间 ${fmtTime(act.startTime)}，记得准时到场~`, p.id)
        // 字段名 = 关键词位置 + 类型；模板关键词顺序：活动名称(文本)/活动时间(时间)/备注(文本)
        const subData = {
          thing1: { value: slice20(act.title) },
          time2: { value: fmtTime(act.startTime) },
          thing3: { value: '已满员，记得按时到场' }
        }
        const page = 'pages/detail/detail?id=' + p.id
        for (const part of participants) {
          await addMessage(part.openid, '组队成功', `${tip}，开始时间 ${fmtTime(act.startTime)}`, p.id)
          await sendSub(part.openid, cfg.TMPL_GROUP, page, subData)
        }
      } else {
        const tip = `你已报名「${act.title}」，当前 ${count}/${act.needNum} 人，满员后自动成团并通知你`
        await addMessage(openid, '报名成功', tip, p.id)
        await addMessage(act.owner.openid, '有人报名', `${me.nick} 报名了你的「${act.title}」，当前 ${count}/${act.needNum} 人`, p.id)
        await sendSub(openid, cfg.TMPL_JOIN, 'pages/detail/detail?id=' + p.id, {
          thing1: { value: slice20(act.title) },
          time2: { value: fmtTime(act.startTime) },
          thing3: { value: `已报名 ${count}/${act.needNum} 人` }
        })
      }
      return { activity: publicAct(act), matched }
    } catch (e) {
      await tx.rollback().catch(() => {})
      throw e
    }
  },

  // 参与者退出
  async leave(ctx, p) {
    const openid = ctx.openid
    const tx = await db.startTransaction()
    try {
      const act = await tx.collection('activities').doc(p.id).get().then((s) => s.data).catch(() => null)
      if (!act) throw bad('组局不存在或已删除', 'NOT_FOUND')
      const idx = (act.participants || []).findIndex((part) => part.openid === openid)
      if (idx < 0) throw bad('你没有报名该组局', 'NOT_JOINED')
      const participants = act.participants.slice()
      participants.splice(idx, 1)
      // 已成团后退会重新开放招募
      const wasMatched = act.status === 'matched'
      const status = wasMatched && participants.length < act.needNum ? 'recruiting' : act.status
      await tx.collection('activities').doc(p.id).update({
        data: { participants, count: participants.length, status, matchedAt: status === 'matched' ? act.matchedAt : null, updatedAt: Date.now() }
      })
      await tx.commit()
      await addMessage(openid, '已退出组局', `你已退出「${act.title}」`, p.id)
      if (status === 'recruiting' && wasMatched) {
        await addMessage(act.owner.openid, '组队状态变更', `有同学退出，「${act.title}」重新开放招募，当前 ${participants.length}/${act.needNum} 人`, p.id)
      }
      return { activity: publicAct(Object.assign({}, act, { participants, count: participants.length, status })) }
    } catch (e) {
      await tx.rollback().catch(() => {})
      throw e
    }
  },

  // 发布者取消组局
  async cancel(ctx, p) {
    const openid = ctx.openid
    const act = await db.collection('activities').doc(p.id).get().then((s) => s.data).catch(() => null)
    if (!act) throw bad('组局不存在或已删除', 'NOT_FOUND')
    if (act.owner.openid !== openid) throw bad('只有发布者可以取消组局', 'NO_PERM')
    const reason = String(p.reason || '').trim().slice(0, 30)
    await db.collection('activities').doc(p.id).update({
      data: { status: 'cancelled', cancelledReason: reason, updatedAt: Date.now() }
    })
    for (const part of act.participants || []) {
      await addMessage(part.openid, '组局已取消', `你报名的「${act.title}」已被发布者取消${reason ? '：' + reason : ''}`, p.id)
    }
    return { done: true }
  },

  // 我发布的 / 我参与的
  async mine(ctx, p) {
    const openid = ctx.openid
    const kind = p.kind === 'join' ? 'join' : 'publish'
    const page = Math.max(0, Math.floor(Number(p.page) || 0))
    const size = Math.min(20, Math.max(1, Math.floor(Number(p.pageSize) || PAGE_SIZE)))

    let query
    if (kind === 'publish') {
      query = db.collection('activities').where({ _openid: openid })
    } else {
      query = db.collection('activities').where({ 'participants.openid': openid })
    }
    const snap = await query.orderBy('createdAt', 'desc').skip(page * size).limit(size).get()
    return { list: snap.data.map(publicAct), page, hasMore: snap.data.length >= size }
  }
}
