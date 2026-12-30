// =============================================================
// 管理端：管理员激活 / 认证审核 / 组局管理 / 数据概览
// 权限模型：配置里的 ADMINS 白名单 = 超级管理员（不可撤销）；
//          其他人凭 ADMIN_PASSCODE 口令自助激活，写入 admins 集合。
//
// auth 档位：
//   adminMe / adminActivate → 'user'   （老代码用 ensureUser，且**不要求**管理员）
//   其余 10 个              → 'admin'  （老代码 requireAdmin；注意它**不建档**，
//                                       所以中间件也不碰 users 集合）
//
// ⚠ `p` 是 payload 形参，action 内部不要再用 p 当循环变量（见 activity.js 顶部说明）
// =============================================================
const { db, _, cfg, cloud, withColl, COLL_ADMINS, COLL_USERS, COLL_ACTS, COLL_VERIFICATIONS } = require('../lib/db')
const {
  isAdmin, getUser, listVerificationsFor, saveVerification, deriveVerifyFromList
} = require('../lib/user')
const { withOwners, ownerOpenidOf, participantRowsOf, fetchUsers } = require('../lib/repo')
const { addMessage } = require('../lib/notify')
const { fmtTime } = require('../lib/format')
const { bad } = require('../errors')

const PAGE_SIZE = 20

async function countOf(coll, where) {
  let q = db.collection(coll)
  if (where) q = q.where(where)
  return q.count().then((r) => r.total || 0).catch(() => 0)
}

// 旧版「按 users 派生摘要」的认证列表查询（all / verified / rejected 与
// pending 的历史数据回退都走这里，排序/分页与重构前逐字节一致）
async function usersVerificationsPage(status, page) {
  const where = status === 'all' ? {} : { verifyStatus: status }
  let snap
  try {
    snap = await db.collection(COLL_USERS).where(where)
      .orderBy('submittedAt', 'desc').skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
  } catch (e) {
    snap = await db.collection(COLL_USERS).where(where).skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
  }
  const list = (snap.data || []).map(pickUser)
  return { list, hasMore: list.length >= PAGE_SIZE }
}

// 待审记录 → 旧 pickUser 形状：字段与 users 上的派生摘要一致（记录为最新时），
// 并补上记录所属学校的凭证字段，保证多校时行内容与待审那条记录对应。
function pendingRowOf(rec, u) {
  const user = u || {}
  return {
    openid: rec.openid || user._id || user.openid || '',
    nick: user.nick || '',
    avatar: user.avatar || '',
    name: rec.name || '',
    school: rec.school || '',
    major: rec.major || '',
    studentNo: rec.studentNo || '',
    eduMail: user.eduMail || '',
    verifyCode: user.verifyCode || '',
    verifyPhoto: rec.photo || '',
    verifyStatus: 'pending',
    verifyWay: rec.way || '',
    verifyWayText: rec.wayText || '',
    submittedAt: rec.at || 0,
    rejectReason: rec.rejectReason || '',
    createdAt: user.createdAt || 0
  }
}

function isCloudId(v) {
  return typeof v === 'string' && v.indexOf('cloud://') === 0
}

// 把列表里 cloud:// 的图片字段批量换成临时链接。
//
// 为什么必须服务端做：云存储权限是「仅创建者可读写」，管理员不是创建者，
// 客户端 wx.cloud.getTempFileURL 会 STORAGE_EXCEED_AUTHORITY，头像/证件照都显示不出来
// （图片组件取不到就空白，previewImage 取不到就一直转圈）。
// 云函数跑在管理员权限下不受存储规则限制；一页最多 20 条，一次批量换即可。
async function withTempUrls(list, fields) {
  const need = []
  ;(list || []).forEach(function (row) {
    if (!row) return
    fields.forEach(function (f) {
      if (isCloudId(row[f])) need.push(row[f])
    })
  })
  if (!need.length) return list
  let map = {}
  try {
    const r = await cloud.getTempFileURL({ fileList: need.slice(0, 50) })
    ;((r && r.fileList) || []).forEach(function (f) {
      if (f && f.fileID && f.tempFileURL) map[f.fileID] = f.tempFileURL
    })
  } catch (e) {
    return list
  }
  return list.map(function (row) {
    if (!row) return row
    const o = Object.assign({}, row)
    fields.forEach(function (f) {
      if (isCloudId(o[f]) && map[o[f]]) o[f] = map[o[f]]
    })
    return o
  })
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
  async adminMe(ctx) {
    return { isAdmin: await isAdmin(ctx.openid), passcodeEnabled: !!cfg.ADMIN_PASSCODE }
  },

  // 口令激活
  async adminActivate(ctx, p) {
    const openid = ctx.openid
    const me = ctx.user
    if (!cfg.ADMIN_PASSCODE) throw bad('服务端没有开启口令激活', 'NO_PASSCODE')
    const pass = String(p.passcode || '').trim()
    if (!pass) throw bad('请输入管理员口令')
    if (pass !== cfg.ADMIN_PASSCODE) throw bad('口令不正确', 'BAD_PASSCODE')
    await withColl(COLL_ADMINS, (c) =>
      c.doc(openid).set({ data: { openid, nick: me.nick || '', activatedAt: Date.now() } })
    )
    return { isAdmin: true }
  },

  // 数据概览
  async adminOverview(ctx) {
    const dayStart = new Date().setHours(0, 0, 0, 0)
    // 待审数：新模型以 verifications(status='pending') 为准；集合为空（迁移前）
    // 时回退 users.verifyStatus='pending'，保证历史数据也能看到待审。
    const [users, acts, pendingRecords, pendingUsers, ongoing, newUsers, newActs] = await Promise.all([
      countOf(COLL_USERS),
      countOf(COLL_ACTS),
      countOf(COLL_VERIFICATIONS, { status: 'pending' }),
      countOf(COLL_USERS, { verifyStatus: 'pending' }),
      countOf(COLL_ACTS, { status: _.in(['recruiting', 'matched']) }),
      countOf(COLL_USERS, { createdAt: _.gt(dayStart) }),
      countOf(COLL_ACTS, { createdAt: _.gt(dayStart) })
    ])
    const pending = pendingRecords || pendingUsers
    return { users, acts, pending, ongoing, newUsers, newActs }
  },

  // 管理员取云存储文件的临时链接。
  //
  // 为什么必须绕云函数：云存储权限一旦收紧成「仅创建者可读写」，
  // 管理员不是文件创建者，客户端 wx.cloud.getTempFileURL 直接返回
  // STORAGE_EXCEED_AUTHORITY，wx.previewImage 拿到的是取不到的 fileID，
  // 表现就是**一直转圈**（真机反馈）。云函数跑在管理员权限下，能取到。
  // 也不建议把证件照目录设成「所有用户可读」：里面是姓名/学号/人脸。
  async adminFileUrl(ctx, p) {
    const fileID = String((p && p.fileID) || '').trim()
    if (!fileID) throw bad('缺少 fileID')
    if (fileID.indexOf('cloud://') !== 0) return { url: fileID }
    // 只代理业务目录，避免被当成任意文件读取器
    if (fileID.indexOf('/verify/') === -1 && fileID.indexOf('/avatar/') === -1) {
      throw bad('不支持的文件路径')
    }
    let r = null
    try {
      r = await cloud.getTempFileURL({ fileList: [fileID] })
    } catch (e) {
      throw bad('取图片链接失败，请重试')
    }
    const f = r && r.fileList && r.fileList[0]
    if (!f || !f.tempFileURL) throw bad('图片链接不可用，可能已被删除')
    return { url: f.tempFileURL }
  },

  // 认证申请列表
  //
  // 新模型：待审队列（status='pending'）以 verifications 集合中 status='pending'
  // 的记录为准 —— 按提交时间 at 倒序（同 at 按 createdAt 倒序）分页，再把每条
  // 记录映射回旧的 pickUser 行形状（openid/nick/avatar/name/school/...）。
  // 这样多校用户的每条待审申请都能被看到，管理员审核时带 school 精确命中。
  // all / verified / rejected 仍按 users 的派生摘要查询（页面语义与原实现一致）；
  // verifications 为空（迁移尚未执行）时 pending 回退旧 users 查询，兼容历史数据。
  async adminVerifications(ctx, p) {
    const status = String(p.status || 'pending')
    const page = Math.max(0, Math.floor(Number(p.page) || 0))
    let result

    if (status === 'pending') {
      let recs = []
      try {
        // 不在数据库侧 orderBy：下面统一按 at desc / createdAt desc 内存排序后分页
        const snap = await withColl(COLL_VERIFICATIONS, (c) =>
          c.where({ status: 'pending' }).limit(1000).get()
        )
        recs = (snap.data || []).slice().sort((a, b) => {
          const d = (b.at || 0) - (a.at || 0)
          if (d !== 0) return d
          const c2 = (b.createdAt || 0) - (a.createdAt || 0)
          if (c2 !== 0) return c2
          return String(b._id || '').localeCompare(String(a._id || ''))
        })
      } catch (e) {
        recs = []
      }
      if (recs.length) {
        const pageRecs = recs.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE)
        const users = await fetchUsers(pageRecs.map((r) => r.openid))
        const rows = pageRecs.map((rec) => pendingRowOf(rec, users[rec.openid]))
        result = { list: await withTempUrls(rows, ['avatar']), hasMore: rows.length >= PAGE_SIZE }
      } else {
        // 兼容历史数据（迁移前）：旧 users 视图
        const legacy = await usersVerificationsPage('pending', page)
        result = { list: await withTempUrls(legacy.list, ['avatar']), hasMore: legacy.hasMore }
      }
    } else {
      const legacy = await usersVerificationsPage(status, page)
      result = { list: await withTempUrls(legacy.list, ['avatar']), hasMore: legacy.hasMore }
    }

    const [pendingRecords, pendingUsers, verified, rejected] = await Promise.all([
      countOf(COLL_VERIFICATIONS, { status: 'pending' }),
      countOf(COLL_USERS, { verifyStatus: 'pending' }),
      countOf(COLL_USERS, { verifyStatus: 'verified' }),
      countOf(COLL_USERS, { verifyStatus: 'rejected' })
    ])
    const pending = pendingRecords || pendingUsers
    return { list: result.list, page, hasMore: result.hasMore, counts: { pending, verified, rejected } }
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
  async adminSubCheck(ctx, p) {
    const openid = ctx.openid
    const which = p.which === 'group' ? 'group' : 'join'
    const tmplId = String(p.tmplId || '').trim() || (which === 'group' ? cfg.TMPL_GROUP : cfg.TMPL_JOIN) || ''
    if (!tmplId) throw bad('还没有配置订阅消息模板 ID', 'NO_TMPL')

    const timeStr = fmtTime(Date.now() + 3600 * 1000)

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
  //
  // 新模型：只更新 verifications 集合中「openid + school」那一条记录（确定性
  // _id），再把 users 上的扁平派生摘要按「at 最大、并列取最早插入」重新派生。
  // p.school 未传时用 u.school（页面已改为把行上的 school 一并传上来，多校待审
  // 记录可以精确审到对应学校）。集合里没有这条记录而 targetSchool 非空时，按
  // 旧实现「老数据补一条」的语义 append 一条（createdAt = now，at 沿用 submittedAt）。
  async adminReview(ctx, p) {
    const openid = ctx.openid
    const target = p.openid
    const approve = !!p.approve
    const reason = String(p.reason || '').trim().slice(0, 60)
    const u = await getUser(target)
    if (!u) throw bad('用户不存在', 'NOT_FOUND')

    const targetSchool = String(p.school || u.school || '')
    const now = Date.now()
    const existing = await listVerificationsFor(target, u)
    const list = existing.slice()
    const idx = targetSchool ? list.findIndex((d) => d.school === targetSchool) : -1

    if (idx >= 0) {
      // 命中已有记录：更新状态 / 通过时间 / 驳回理由 / 审核信息
      const rec = Object.assign({}, list[idx], {
        status: approve ? 'verified' : 'rejected',
        verifiedAt: approve ? now : 0,
        rejectReason: approve ? '' : reason,
        reviewedAt: now,
        reviewedBy: openid
      })
      list[idx] = await saveVerification(target, rec)
    } else if (targetSchool) {
      // 老数据没有这条记录：按扁平字段补一条，append 到列表末尾
      const saved = await saveVerification(target, {
        school: targetSchool,
        studentNo: u.studentNo || '',
        name: u.name || '',
        major: u.major || '',
        way: u.verifyWay || '',
        wayText: u.verifyWayText || '',
        photo: u.verifyPhoto || '',
        status: approve ? 'verified' : 'rejected',
        at: u.submittedAt || now,
        verifiedAt: approve ? now : 0,
        rejectReason: approve ? '' : reason,
        reviewedAt: now,
        reviewedBy: openid,
        createdAt: now
      })
      list.push(saved)
    }

    // 刷新 users 派生摘要（与旧实现一致：derive 字段 + reviewedAt/reviewedBy；
    // 不再写 users.verifications 数组）
    await db.collection(COLL_USERS).doc(target).update({
      data: Object.assign({}, deriveVerifyFromList(list), {
        reviewedAt: now,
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
  async adminActs(ctx, p) {
    const status = String(p.status || 'all')
    const page = Math.max(0, Math.floor(Number(p.page) || 0))
    const where = status === 'all' ? {} : { status }

    let snap
    try {
      snap = await db.collection(COLL_ACTS).where(where)
        .orderBy('createdAt', 'desc').skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    } catch (e) {
      snap = await db.collection(COLL_ACTS).where(where).skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    }
    // owner 快照已删除：批量从 users 组装 owner 后再映射成 pickAct 行
    const list = (await withOwners(snap.data || [])).map(pickAct)
    // 组局卡片上也有发布者头像，同一个存储权限问题，一并换临时链接
    const owners = await withTempUrls(
      list.map(function (a) { return { avatar: (a.owner && a.owner.avatar) || '' } }),
      ['avatar']
    )
    list.forEach(function (a, i) {
      const o = owners[i]
      if (o && o.avatar && a.owner) a.owner.avatar = o.avatar
    })
    return { list, page, hasMore: (snap.data || []).length >= PAGE_SIZE }
  },

  // 管理员下架组局（会通知发起人和全部参与者）
  async adminCancelAct(ctx, p) {
    const openid = ctx.openid
    const id = p.id
    const reason = String(p.reason || '').trim().slice(0, 60) || '违反社区规范'
    const act = await db.collection(COLL_ACTS).doc(id).get().then((s) => s.data).catch(() => null)
    if (!act) throw bad('组局不存在', 'NOT_FOUND')
    if (act.status === 'cancelled') return { done: true }

    await db.collection(COLL_ACTS).doc(id).update({
      data: { status: 'cancelled', cancelledReason: reason, cancelledBy: 'admin', updatedAt: Date.now() }
    })
    const content = `你参与的「${act.title}」已被管理员下架：${reason}`
    // 通知对象：ownerOpenid + activity_participants（未迁移旧文档退回快照数组）
    const ownerId = ownerOpenidOf(act)
    if (ownerId && ownerId !== openid) await addMessage(ownerId, '组局被下架', content, id)
    const parts = await participantRowsOf(act)
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      if (part.openid && part.openid !== openid) await addMessage(part.openid, '组局被下架', content, id)
    }
    return { done: true }
  },

  // ================= 聊天治理 =================
  // 内容安全接口拦下来的消息（留痕，供管理员追查）
  async adminFlags(ctx, p) {
    const page = Math.max(0, Math.floor(Number(p.page) || 0))
    let snap
    try {
      snap = await db.collection('chat_flags').orderBy('createdAt', 'desc').skip(page * PAGE_SIZE).limit(PAGE_SIZE).get()
    } catch (e) {
      snap = { data: [] }
    }
    // chat_flags 不再存 nick 快照：按 from 批量查 users 组装（用户缺失时，
    // 未迁移旧记录退回旧快照 f.nick，否则按旧默认 '同学'）
    const rows = snap.data || []
    const users = await fetchUsers(rows.map((f) => f.from))
    const list = rows.map((f) => {
      const u = users[f.from] || {}
      return {
        _id: f._id,
        roomId: f.roomId || '',
        from: f.from || '',
        nick: u.nick ? u.nick : (f.nick || '同学'),
        text: f.text || '',
        label: f.label || 0,
        suggest: f.suggest || '',
        createdAt: f.createdAt || 0
      }
    })
    return { list, page, hasMore: list.length >= PAGE_SIZE }
  },

  // 当前被禁言的人
  async adminBans(ctx) {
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
  async adminBan(ctx, p) {
    const openid = ctx.openid
    const target = p.openid
    if (target === openid) throw bad('不能禁言自己')
    const days = Math.min(365, Math.max(1, Math.floor(Number(p.days) || 1)))
    const reason = String(p.reason || '').trim().slice(0, 60) || '违反社区规范'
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
  async adminUnban(ctx, p) {
    const target = p.openid
    await db.collection('chat_bans').doc(target).remove().catch(() => {})
    await addMessage(target, '禁言已解除', '你的禁言已被管理员解除，可以正常发言了')
    return { done: true }
  }
}
