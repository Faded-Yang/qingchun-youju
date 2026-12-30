// =============================================================
// 组局：发布 / 列表 / 详情 / 报名 / 退出 / 取消 / 我的
//
// 数据库重构（2026-12）：
//   activities 不再内嵌 participants[] 与 owner 快照，只存 ownerOpenid
//   与受控冗余 count；报名关系落在 activity_participants
//   （_id = activityId + '_' + openid），owner / participants 在读取时
//   由 lib/repo.js 批量从 users / activity_participants 组装回旧形状。
//
//   事务边界（join / leave）：
//     · 事务内只做单文档操作：activities.doc(id).get/update、
//       activity_participants.doc(id).get/set/remove —— 内存桩 SDK 与
//       云开发事务（wx-server-sdk ~2.6）都支持 doc 级 get/set/remove；
//       不使用事务内 where 查询（真实云开发事务不支持）。
//     · 新集合 activity_participants 可能在事务开始时还不存在，事务内不能
//       createCollection，所以开事务前先 onceColl() 预热；失败则业务读写
//       会报准确错误。
//     · 原实现「读 participants 数组 → 判重 → 整数组写回」的并发窗口被
//       确定性主键 + 事务内 doc.get/set 消除：同一用户重复报名由主键挡，
//       count 与 status/matchedAt 与报名关系在同一事务提交。
//
// ⚠ 命名约定：payload 形参统一叫 `p`。因此**循环变量不要用 p** ——
//   participants 的循环变量一律叫 `part`。
//
// auth 档位对齐重构前的真实差异：
//   publish → 'verified'（老代码 ensureUser + isVerified，文案带「发布组局」）
//   join    → 'verified'（同上，文案带「报名」）
//   list / detail / mine → 'user'
//   leave / cancel       → 'openid'（老代码只调 getOpenId，没建档）
// =============================================================
const { db, _, withColl, onceColl, COLL_ACTS, COLL_PARTICIPANTS } = require('../lib/db')
const { addMessage, sendSub, reportSubs } = require('../lib/notify')
const { schoolIncr } = require('../lib/user')
const {
  ownerOpenidOf, fetchParticipantDocs, hydrateActivities, getActivityView,
  participantRowsOf, joinedActivityIds
} = require('../lib/repo')
const { lockOf, maskAct, publicAct, fmtTime, slice20 } = require('../lib/format')
const cfg = require('../config')
const { bad } = require('../errors')
const amap = require('../lib/amap')

const ALLOW_TYPES = cfg.ACT_TYPES
const PAGE_SIZE = 10

// 组局 ID + 用户 → 报名关系确定性主键
function participantId(actId, openid) {
  return String(actId) + '_' + String(openid)
}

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
      // 规范化：不存 owner 快照、不存 participants 数组；只留发起者外键。
      // _openid 继续保留给 mine(kind=publish) 查询（兼容旧数据与旧索引建议）。
      ownerOpenid: openid,
      status: 'recruiting', // recruiting | matched | done | cancelled
      cancelledReason: '',
      matchedAt: null,
      createdAt: now,
      updatedAt: now
    }
    // 注意：发布时不写 count（旧实现也没有），缺省视为 0；首次 join 时写入。
    // 这样列表/详情返回的字段集合与重构前逐字节一致。
    const res = await db.collection(COLL_ACTS).add({ data: doc })
    await schoolIncr(doc.school, 'acts')
    const saved = Object.assign({}, doc, { _id: res._id })
    const view = (await hydrateActivities([saved]))[0]
    return { id: res._id, activity: view }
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

    let query = db.collection(COLL_ACTS).where(cond)
    if (p.sort === 'new') query = query.orderBy('createdAt', 'desc')
    else query = query.orderBy('startTime', 'asc')

    const snap = await query.skip(page * size).limit(size).get()
    // participants / owner 读时组装（批量查 activity_participants + users）
    const views = await hydrateActivities(snap.data || [])
    const list = views.map((a) => (lockOf(a, me) ? maskAct(a) : publicAct(a)))
    return { list, page, hasMore: list.length >= size, profile: me ? { school: me.school, verifyStatus: me.verifyStatus } : null }
  },

  async detail(ctx, p) {
    const openid = ctx.openid
    const me = ctx.user
    const act = await getActivityView(p.id)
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

    // 预热新集合：事务内不能建集合，而 activity_participants 可能是第一次被写
    await onceColl(COLL_PARTICIPANTS)

    const tx = await db.startTransaction()
    let act
    let now = 0
    let count = 0
    let matched = false
    try {
      act = await tx.collection(COLL_ACTS).doc(p.id).get().then((s) => s.data).catch(() => null)
      if (!act) throw bad('组局不存在或已删除', 'NOT_FOUND')
      const ownerId = ownerOpenidOf(act)
      // 门禁：拿到 ID 也不能报名「仅本校认证可见」的局（lockOf 只看 owner.openid）
      if (lockOf(Object.assign({}, act, { owner: { openid: ownerId } }), me)) throw bad('这个组局仅对本校认证用户开放', 'LOCKED')
      if (act.status !== 'recruiting') throw bad(act.status === 'matched' ? '该组局已满员组队成功' : '该组局已结束', 'ACT_CLOSED')
      if (ownerId === openid) throw bad('不能报名自己发布的组局', 'OWN_ACT')
      if (act.startTime <= Date.now()) throw bad('该组局已过开始时间', 'ACT_STARTED')

      // 判重：确定性主键 doc.get（新模型）+ 旧快照数组（迁移前兼容）
      const pid = participantId(p.id, openid)
      const existing = await tx.collection(COLL_PARTICIPANTS).doc(pid).get().then((s) => s.data).catch(() => null)
      const legacyDup = Array.isArray(act.participants) && act.participants.some((part) => part.openid === openid)
      if (existing || legacyDup) throw bad('你已经报名过了', 'DUP_JOIN')

      now = Date.now()
      // count 是受控冗余：以 activities.count 为准（事务内只读单文档）；
      // 迁移前的旧文档没有 count 时退回旧数组长度。迁移脚本会给有报名者的
      // 旧组局补齐 count，因此正常路径不会走到兜底。
      const baseCount = typeof act.count === 'number' ? act.count : (Array.isArray(act.participants) ? act.participants.length : 0)
      count = baseCount + 1
      matched = count >= act.needNum

      // 事务内写：先落报名关系（确定性 _id，set 创建），再更新组局的冗余字段
      await tx.collection(COLL_PARTICIPANTS).doc(pid).set({
        data: { activityId: p.id, openid, joinedAt: now }
      })
      await tx.collection(COLL_ACTS).doc(p.id).update({
        data: {
          count,
          status: matched ? 'matched' : 'recruiting',
          matchedAt: matched ? now : null,
          updatedAt: now
        }
      })
      await tx.commit()
    } catch (e) {
      await tx.rollback().catch(() => {})
      throw e
    }

    // 提交后从库里重新组装视图（读自己的写；participants 按 joinedAt 升序）
    const view = await getActivityView(p.id)
    // 旧实现响应里的 updatedAt 是「更新前的值」（旧代码 commit 后用旧 act 拼响应），
    // 为保持响应逐字节一致，这里把视图上的 updatedAt 回填为事务前读到的值。
    view.updatedAt = act.updatedAt

    if (matched) {
      const tip = `「${view.title}」已满员组队成功，共 ${count}/${view.needNum} 人`
      await addMessage(view.owner.openid, '组队成功', `${tip}，开始时间 ${fmtTime(view.startTime)}，记得准时到场~`, p.id)
      // 字段名 = 关键词位置 + 类型；模板关键词顺序：活动名称(文本)/活动时间(时间)/备注(文本)
      const subData = {
        thing1: { value: slice20(view.title) },
        time2: { value: fmtTime(view.startTime) },
        thing3: { value: '已满员，记得按时到场' }
      }
      const page = 'pages/detail/detail?id=' + p.id
      for (const part of view.participants) {
        await addMessage(part.openid, '组队成功', `${tip}，开始时间 ${fmtTime(view.startTime)}`, p.id)
        await sendSub(part.openid, cfg.TMPL_GROUP, page, subData)
      }
    } else {
      const tip = `你已报名「${view.title}」，当前 ${count}/${view.needNum} 人，满员后自动成团并通知你`
      await addMessage(openid, '报名成功', tip, p.id)
      await addMessage(view.owner.openid, '有人报名', `${me.nick} 报名了你的「${view.title}」，当前 ${count}/${view.needNum} 人`, p.id)
      await sendSub(openid, cfg.TMPL_JOIN, 'pages/detail/detail?id=' + p.id, {
        thing1: { value: slice20(view.title) },
        time2: { value: fmtTime(view.startTime) },
        thing3: { value: `已报名 ${count}/${view.needNum} 人` }
      })
    }
    return { activity: publicAct(view), matched }
  },

  // 参与者退出
  async leave(ctx, p) {
    const openid = ctx.openid
    await onceColl(COLL_PARTICIPANTS)
    const tx = await db.startTransaction()
    let act
    let count = 0
    let status = ''
    try {
      act = await tx.collection(COLL_ACTS).doc(p.id).get().then((s) => s.data).catch(() => null)
      if (!act) throw bad('组局不存在或已删除', 'NOT_FOUND')
      const pid = participantId(p.id, openid)
      const part = await tx.collection(COLL_PARTICIPANTS).doc(pid).get().then((s) => s.data).catch(() => null)
      // 迁移前旧文档：关联表里没有记录、但快照数组里有 → 仍按 NOT_JOINED 之外处理？
      // 迁移脚本会把旧数组全部转成关联记录；未迁移数据请先跑迁移再部署。
      if (!part) throw bad('你没有报名该组局', 'NOT_JOINED')

      // count 以 activities.count 为准；极端旧文档没有 count 时用关联表实际条数兜底
      let baseCount = act.count
      if (typeof baseCount !== 'number') {
        baseCount = (await fetchParticipantDocs([p.id]))[p.id].length
      }
      count = Math.max(0, baseCount - 1)
      // 已成团后退会重新开放招募
      const wasMatched = act.status === 'matched'
      status = wasMatched && count < act.needNum ? 'recruiting' : act.status
      const matchedAt = status === 'matched' ? act.matchedAt : null

      // 事务内 doc 级删除 + 更新冗余字段（原子）
      await tx.collection(COLL_PARTICIPANTS).doc(pid).remove()
      await tx.collection(COLL_ACTS).doc(p.id).update({
        data: { count, status, matchedAt, updatedAt: Date.now() }
      })
      await tx.commit()

      // 旧实现的响应：用「更新前的 act」+ 新 participants/count/status 拼出，
      // 所以响应里的 updatedAt / matchedAt 仍保留更新前的值（存储里 matchedAt 已清 null）。
      const view = await getActivityView(p.id)
      view.updatedAt = act.updatedAt
      view.matchedAt = act.matchedAt
      view.count = count
      view.status = status

      await addMessage(openid, '已退出组局', `你已退出「${act.title}」`, p.id)
      if (status === 'recruiting' && wasMatched) {
        await addMessage(ownerOpenidOf(act), '组队状态变更', `有同学退出，「${act.title}」重新开放招募，当前 ${count}/${act.needNum} 人`, p.id)
      }
      return { activity: publicAct(view) }
    } catch (e) {
      await tx.rollback().catch(() => {})
      throw e
    }
  },

  // 发布者取消组局
  async cancel(ctx, p) {
    const openid = ctx.openid
    const act = await db.collection(COLL_ACTS).doc(p.id).get().then((s) => s.data).catch(() => null)
    if (!act) throw bad('组局不存在或已删除', 'NOT_FOUND')
    if (ownerOpenidOf(act) !== openid) throw bad('只有发布者可以取消组局', 'NO_PERM')
    const reason = String(p.reason || '').trim().slice(0, 30)
    await db.collection(COLL_ACTS).doc(p.id).update({
      data: { status: 'cancelled', cancelledReason: reason, updatedAt: Date.now() }
    })
    // 通知对象：activity_participants（未迁移旧文档退回快照数组）
    const rows = await participantRowsOf(act)
    for (const part of rows) {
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

    let snap
    if (kind === 'publish') {
      snap = await db.collection(COLL_ACTS).where({ _openid: openid }).orderBy('createdAt', 'desc').skip(page * size).limit(size).get()
    } else {
      // M:N 查询走关联表：先按 openid 取 activityId，再按 createdAt 排序分页
      // （旧字段 participants.openid 的兜底在 joinedActivityIds 内，迁移前兼容）
      const ids = await joinedActivityIds(openid)
      if (!ids.length) return { list: [], page, hasMore: false }
      snap = await db.collection(COLL_ACTS).where({ _id: _.in(ids) }).orderBy('createdAt', 'desc').skip(page * size).limit(size).get()
    }
    const views = await hydrateActivities(snap.data || [])
    return { list: views.map(publicAct), page, hasMore: (snap.data || []).length >= size }
  }
}
