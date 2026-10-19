// =============================================================
// 管理端：管理员激活 / 认证审核 / 组局管理 / 数据概览
// 权限模型：配置里的 ADMINS 白名单 = 超级管理员（不可撤销）；
//          其他人凭 ADMIN_PASSCODE 口令自助激活，写入 admins 集合。
// =============================================================
const { db, _, cfg, cloud, getOpenId, ensureUser, getUser, addMessage, withColl, deriveVerify } = require('../lib/common')

const COLL_ADMINS = 'admins'
const COLL_USERS = 'users'
const COLL_ACTS = 'activities'
const PAGE_SIZE = 20

function bad(msg, code) {
  return Object.assign(new Error(msg), { code: code || 'BAD_PARAM' })
}

async function isAdmin(openid) {
  if (!openid) return false
  if ((cfg.ADMINS || []).indexOf(openid) >= 0) return true
  const doc = await db.collection(COLL_ADMINS).doc(openid).get().then((s) => s.data).catch(() => null)
  return !!doc
}

async function requireAdmin(openid) {
  if (!(await isAdmin(openid))) throw bad('需要管理员权限', 'NOT_ADMIN')
  return true
}

async function countOf(coll, where) {
  let q = db.collection(coll)
  if (where) q = q.where(where)
  return q.count().then((r) => r.total || 0).catch(() => 0)
}

// 审核场景需要看到学号等敏感信息，所以这里不脱敏；只有管理员能调到这些 action
function pickUser(u) {
  return {
    openid: u._id || u.openid || '',
    nick: u.nick || '',
    avatar: u.avatar || '',
    name: u.name || '',
    school: u.school || '',
    major: u.major || '',
    studentNo: u.studentNo || '',
    eduMail: u.eduMail || '',
    verifyCode: u.verifyCode || '',
    verifyPhoto: u.verifyPhoto || '',
    verifyStatus: u.verifyStatus || 'none',
    verifyWay: u.verifyWay || '',
    verifyWayText: u.verifyWayText || '',
    submittedAt: u.submittedAt || 0,
    rejectReason: u.rejectReason || '',
    createdAt: u.createdAt || 0
  }
}

function pickAct(a) {
  const owner = a.owner || {}
  return {
    _id: a._id,
    type: a.type,
    title: a.title,
    location: a.location,
    startTime: a.startTime,
    needNum: a.needNum,
    count: a.count != null ? a.count : (a.participants || []).length,
    status: a.status,
    school: a.school || '',
    createdAt: a.createdAt || 0,
    owner: { openid: owner.openid || '', nick: owner.nick || '', avatar: owner.avatar || '' }
  }
}

module.exports = {
  // 前端用它决定要不要显示「管理中心」入口
  async adminMe() {
    const openid = getOpenId()
    await ensureUser(openid)
    return { isAdmin: await isAdmin(openid), passcodeEnabled: !!cfg.ADMIN_PASSCODE }
  },

  // 口令激活
  async adminActivate(event) {
    const openid = getOpenId()
    const me = await ensureUser(openid)
    if (!cfg.ADMIN_PASSCODE) throw bad('服务端没有开启口令激活', 'NO_PASSCODE')
    const pass = String(event.passcode || '').trim()
    if (!pass) throw bad('请输入管理员口令')
    if (pass !== cfg.ADMIN_PASSCODE) throw bad('口令不正确', 'BAD_PASSCODE')
    await withColl(COLL_ADMINS, (c) =>
      c.doc(openid).set({ data: { openid, nick: me.nick || '', activatedAt: Date.now() } })
    )
    return { isAdmin: true }
  },

  // 数据概览
  async adminOverview() {
    const openid = getOpenId()
    await requireAdmin(openid)
    const dayStart = new Date().setHours(0, 0, 0, 0)
    const [users, acts, pending, ongoing, newUsers, newActs] = await Promise.all([
      countOf(COLL_USERS),
      countOf(COLL_ACTS),
      countOf(COLL_USERS, { verifyStatus: 'pending' }),
      countOf(COLL_ACTS, { status: _.in(['recruiting', 'matched']) }),
      countOf(COLL_USERS, { createdAt: _.gt(dayStart) }),
      countOf(COLL_ACTS, { createdAt: _.gt(dayStart) })
    ])
    return { users, acts, pending, ongoing, newUsers, newActs }
  },

  // 认证申请列表
  async adminVerifications(event) {
    const openid = getOpenId()
    await requireAdmin(openid)
    const status = String(event.status || 'pending')
    const page = Math.max(0, Math.floor(Number(event.page) || 0))
    const where = status === 'all' ? {} : { verifyStatus: status }

    let snap
    try {
      snap = await db.collection(COLL_USERS).where(where)
        .orderBy('submittedAt', 'desc').skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    } catch (e) {
      snap = await db.collection(COLL_USERS).where(where).skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    }
    const list = (snap.data || []).map(pickUser)

    const [pending, verified, rejected] = await Promise.all([
      countOf(COLL_USERS, { verifyStatus: 'pending' }),
      countOf(COLL_USERS, { verifyStatus: 'verified' }),
      countOf(COLL_USERS, { verifyStatus: 'rejected' })
    ])
    return { list, page, hasMore: list.length >= PAGE_SIZE, counts: { pending, verified, rejected } }
  },

  // =============================================================
  // 订阅消息配置自检（管理员）
  //
  // 为什么需要这个动作：模板 ID 或字段名配错，光看配置是看不出来的，
  // 只有真机收到消息才发现 —— 而那时已经上线了。
  // 微信对字段名错误的返回很明确（47003 argument invalid! data.xxx invalid），
  // 所以这里直接调一次发送接口，把原始响应原样返回，配置对不对一目了然。
  //
  // 注意：这个动作绕过 sendSub 的「授权次数」检查，会真的尝试发一条给自己的消息。
  // =============================================================
  async adminSubCheck(event) {
    const openid = getOpenId()
    await requireAdmin(openid)

    const which = event.which === 'group' ? 'group' : 'join'
    const tmplId = String(event.tmplId || '').trim() || (which === 'group' ? cfg.TMPL_GROUP : cfg.TMPL_JOIN) || ''
    if (!tmplId) throw bad('还没有配置订阅消息模板 ID', 'NO_TMPL')

    const p2 = (n) => (n < 10 ? '0' + n : '' + n)
    const d = new Date(Date.now() + 3600 * 1000)
    const timeStr = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${p2(d.getHours())}:${p2(d.getMinutes())}`

    // 与真实业务完全一致的字段结构，这样自检通过就等于线上能用
    const data = {
      thing1: { value: which === 'group' ? '周末打羽毛球（配置自检）' : '图书馆自习（配置自检）' },
      time2: { value: timeStr },
      thing3: { value: which === 'group' ? '已满员，记得按时到场' : '已报名 3/6 人' }
    }

    try {
      const r = await cloud.openapi.subscribeMessage.send({
        touser: openid,
        templateId: tmplId,
        page: 'pages/home/home',
        data,
        miniprogramState: 'developer'
      })
      return { ok: true, which, tmplId, sentData: data, wechatResponse: r }
    } catch (e) {
      const code = e.errCode || e.errcode || e.code || 0
      const msg = String(e.errMsg || e.errmsg || e.message || e)
      // 把人话也一起给出，省得对着错误码查文档
      let hint = ''
      if (String(msg).indexOf('47003') !== -1 || String(code) === '47003') {
        hint = '字段名或内容不符合模板要求：检查模板关键词顺序是否为「活动名称(文本)/活动时间(时间)/备注(文本)」，对应 thing1/time2/thing3。错误信息里的 data.xxx 就是不对的那个键。'
      } else if (String(code) === '43101') {
        hint = '用户未授权该模板（这是正常的：要先在小程序里点过订阅授权）。字段名是否正确无法从这条判断，请在真机上先授权再测。'
      } else if (String(code) === '40037') {
        hint = '模板 ID 无效，检查是不是复制漏了字符。'
      } else if (String(code) === '41030') {
        hint = 'page 路径不存在，检查 pages/home/home 是否在 app.json 里。'
      }
      return { ok: false, which, tmplId, sentData: data, errCode: code, errMsg: msg, hint }
    }
  },

  // 通过 / 驳回认证
  async adminReview(event) {    const openid = getOpenId()
    await requireAdmin(openid)
    const target = String(event.openid || '')
    if (!target) throw bad('缺少用户标识')
    const approve = !!event.approve
    const reason = String(event.reason || '').trim().slice(0, 60)
    const u = await getUser(target)
    if (!u) throw bad('用户不存在', 'NOT_FOUND')

    // 多校认证：只更新「这所学校」那条记录，再把扁平字段重新派生一次。
    // 原来直接改扁平字段会把历史认证记录改脏（比如把另一所学校的认证也一起改状态）。
    const targetSchool = String(event.school || u.school || '')
    let list = (u.verifications || []).slice()
    let hit = false
    list = list.map((v) => {
      if (v.school !== targetSchool) return v
      hit = true
      return Object.assign({}, v, {
        status: approve ? 'verified' : 'rejected',
        verifiedAt: approve ? Date.now() : 0,
        rejectReason: approve ? '' : reason
      })
    })
    // 老数据没有 verifications 数组：按扁平字段补一条，保证平滑迁移
    if (!hit && targetSchool) {
      list.push({
        school: targetSchool,
        studentNo: u.studentNo || '',
        name: u.name || '',
        major: u.major || '',
        way: u.verifyWay || '',
        wayText: u.verifyWayText || '',
        photo: u.verifyPhoto || '',
        status: approve ? 'verified' : 'rejected',
        at: u.submittedAt || Date.now(),
        verifiedAt: approve ? Date.now() : 0,
        rejectReason: approve ? '' : reason
      })
    }

    await db.collection(COLL_USERS).doc(target).update({
      data: Object.assign({}, deriveVerify({ verifications: list }), {
        verifications: list,
        reviewedAt: Date.now(),
        reviewedBy: openid
      })
    })
    await addMessage(
      target,
      approve ? '认证通过' : '认证未通过',
      approve
        ? `恭喜，${u.school || '你的学校'}校园认证已通过，现在可以发布和报名组局了`
        : `认证未通过${reason ? '：' + reason : ''}，可以补充材料后重新提交`
    )
    return { done: true }
  },

  // 组局列表（管理用）
  async adminActs(event) {
    const openid = getOpenId()
    await requireAdmin(openid)
    const status = String(event.status || 'all')
    const page = Math.max(0, Math.floor(Number(event.page) || 0))
    const where = status === 'all' ? {} : { status }

    let snap
    try {
      snap = await db.collection(COLL_ACTS).where(where)
        .orderBy('createdAt', 'desc').skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    } catch (e) {
      snap = await db.collection(COLL_ACTS).where(where).skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    }
    return { list: (snap.data || []).map(pickAct), page, hasMore: (snap.data || []).length >= PAGE_SIZE }
  },

  // 管理员下架组局（会通知发起人和全部参与者）
  async adminCancelAct(event) {
    const openid = getOpenId()
    await requireAdmin(openid)
    const id = String(event.id || '')
    if (!id) throw bad('缺少组局 id')
    const reason = String(event.reason || '').trim().slice(0, 60) || '违反社区规范'
    const act = await db.collection(COLL_ACTS).doc(id).get().then((s) => s.data).catch(() => null)
    if (!act) throw bad('组局不存在', 'NOT_FOUND')
    if (act.status === 'cancelled') return { done: true }

    await db.collection(COLL_ACTS).doc(id).update({
      data: { status: 'cancelled', cancelledReason: reason, cancelledBy: 'admin', updatedAt: Date.now() }
    })
    const content = `你参与的「${act.title}」已被管理员下架：${reason}`
    const owner = act.owner || {}
    if (owner.openid && owner.openid !== openid) await addMessage(owner.openid, '组局被下架', content, id)
    for (let i = 0; i < (act.participants || []).length; i++) {
      const p = act.participants[i]
      if (p.openid && p.openid !== openid) await addMessage(p.openid, '组局被下架', content, id)
    }
    return { done: true }
  },

  // ================= 聊天治理 =================
  // 内容安全接口拦下来的消息（留痕，供管理员追查）
  async adminFlags(event) {
    const openid = getOpenId()
    await requireAdmin(openid)
    const page = Math.max(0, Math.floor(Number(event.page) || 0))
    let snap
    try {
      snap = await db.collection('chat_flags').orderBy('createdAt', 'desc').skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    } catch (e) {
      snap = { data: [] }
    }
    const list = (snap.data || []).map((f) => ({
      _id: f._id,
      roomId: f.roomId || '',
      from: f.from || '',
      nick: f.nick || '同学',
      text: f.text || '',
      label: f.label || 0,
      suggest: f.suggest || '',
      createdAt: f.createdAt || 0
    }))
    return { list, page, hasMore: list.length >= PAGE_SIZE }
  },

  // 当前被禁言的人
  async adminBans() {
    const openid = getOpenId()
    await requireAdmin(openid)
    const now = Date.now()
    let snap
    try {
      snap = await db.collection('chat_bans').orderBy('updatedAt', 'desc').limit(50).get()
    } catch (e) {
      snap = { data: [] }
    }
    const list = (snap.data || [])
      .filter((b) => (b.until || 0) > now)
      .map((b) => ({
        openid: b.openid,
        until: b.until,
        reason: b.reason || '',
        daysLeft: Math.max(1, Math.ceil((b.until - now) / 86400000))
      }))
    return { list }
  },

  // 禁言 N 天
  async adminBan(event) {
    const openid = getOpenId()
    await requireAdmin(openid)
    const target = String(event.openid || '')
    if (!target) throw bad('缺少用户标识')
    if (target === openid) throw bad('不能禁言自己')
    const days = Math.min(365, Math.max(1, Math.floor(Number(event.days) || 1)))
    const reason = String(event.reason || '').trim().slice(0, 60) || '违反社区规范'
    const until = Date.now() + days * 86400000

    await withColl('chat_bans', (c) =>
      c.doc(target).set({
        data: { openid: target, until, reason, by: openid, updatedAt: Date.now() }
      })
    )
    await addMessage(target, '你被禁言了', `因${reason}，你被禁言 ${days} 天，期间不能在组局群聊发言`)
    return { done: true, until, days }
  },

  // 解除禁言
  async adminUnban(event) {
    const openid = getOpenId()
    await requireAdmin(openid)
    const target = String(event.openid || '')
    if (!target) throw bad('缺少用户标识')
    await db.collection('chat_bans').doc(target).remove().catch(() => {})
    await addMessage(target, '禁言已解除', '你的禁言已被管理员解除，可以正常发言了')
    return { done: true }
  }
}
