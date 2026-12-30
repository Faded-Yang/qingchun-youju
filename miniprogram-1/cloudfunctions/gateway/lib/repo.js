// =============================================================
// 读模型组装：把规范化后的「关联实体」拼回旧接口的视图
//
// 重构后：
//   activities       只存 ownerOpenid + count（+ 自身字段），不存 owner 快照、
//                    不存 participants 数组；
//   activity_participants 存 M:N 报名关系（_id = activityId + '_' + openid,
//                    activityId, openid, joinedAt）；
//   users            存 nick / avatar / school 等档案字段。
// 所有返回给前端/管理端的组局对象（owner / participants）都经这里组装，
// 字段形状与重构前逐字节一致：
//   owner        = { openid, nick, avatar, school }
//   participants = [{ openid, nick, avatar, school, joinedAt }]（按 joinedAt 升序）
// 缺省值与旧实现一致：参与者 nick 缺省 '同学'、avatar 缺省 ''、school 缺省 ''。
//
// 迁移前兼容：旧文档如果还带 owner 快照 / participants 数组（且没有新字段），
// 这里原样返回快照，方便「先发代码、后跑迁移」的窗口期；迁移完成后这些兜底
// 分支不会再触发。
// =============================================================
const { db, _, withColl, COLL_USERS, COLL_ACTS, COLL_PARTICIPANTS } = require('./db')

function uniq(list) {
  const out = []
  ;(list || []).forEach((x) => { if (x && out.indexOf(x) < 0) out.push(x) })
  return out
}

// 批量查用户档案（按 _id = openid）。分片 100，避免单次 in 过长。
async function fetchUsers(openids) {
  const ids = uniq(openids)
  const out = {}
  if (!ids.length) return out
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100)
    const snap = await withColl(COLL_USERS, (c) =>
      c.where({ _id: _.in(chunk) }).limit(chunk.length).get()
    )
    ;((snap && snap.data) || []).forEach((u) => {
      const id = u._id || u.openid
      if (id) out[id] = u
    })
  }
  return out
}

// 发起者 openid：新字段优先，旧快照 / _openid 兜底
function ownerOpenidOf(act) {
  if (!act) return ''
  if (act.ownerOpenid) return act.ownerOpenid
  if (act.owner && act.owner.openid) return act.owner.openid
  return act._openid || ''
}

// 发起者视图（来自 users）；缺省值按旧 pickAct 的 '' 处理
function ownerView(openid, user) {
  const u = user || {}
  return {
    openid: openid || '',
    nick: u.nick || '',
    avatar: u.avatar || '',
    school: u.school || ''
  }
}

function participantView(row, user) {
  const u = user || {}
  return {
    openid: row.openid,
    nick: u.nick || '同学',
    avatar: u.avatar || '',
    school: u.school || '',
    joinedAt: row.joinedAt || 0
  }
}

// 批量查报名关系：{ [activityId]: [{_id, activityId, openid, joinedAt}] }，按 joinedAt 升序
async function fetchParticipantDocs(activityIds) {
  const ids = uniq(activityIds)
  const out = {}
  ids.forEach((id) => { out[id] = [] })
  if (!ids.length) return out
  // 20 个组局一片：单个组局满员最多 needNum ≤ 50 人，20*50=1000 = 单次 get 上限
  for (let i = 0; i < ids.length; i += 20) {
    const chunk = ids.slice(i, i + 20)
    // 不在数据库侧 orderBy：where(activityId in ...) + orderBy(joinedAt) 依赖联合索引，
    // 而结果在下面统一按 joinedAt 在内存排序（≤1000 条），少一个索引依赖更稳。
    const snap = await withColl(COLL_PARTICIPANTS, (c) =>
      c.where({ activityId: _.in(chunk) }).limit(1000).get()
    )
    ;((snap && snap.data) || []).forEach((row) => {
      if (out[row.activityId]) out[row.activityId].push(row)
    })
  }
  ids.forEach((id) => {
    out[id].sort((a, b) => {
      const d = (a.joinedAt || 0) - (b.joinedAt || 0)
      if (d !== 0) return d
      // 同一毫秒报名：按确定性 _id 排，保证不同存储引擎下输出可复现
      return String(a._id || '').localeCompare(String(b._id || ''))
    })
  })
  return out
}

// 组装完整组局视图：owner + participants（不返回 ownerOpenid 等内部字段）
async function hydrateActivities(acts) {
  const list = (acts || []).filter(Boolean)
  if (!list.length) return []
  const partMap = await fetchParticipantDocs(list.map((a) => a._id))
  const openids = []
  list.forEach((a) => {
    openids.push(ownerOpenidOf(a))
    ;(partMap[a._id] || []).forEach((r) => openids.push(r.openid))
  })
  const users = await fetchUsers(openids)

  return list.map((act) => {
    const view = Object.assign({}, act)
    delete view.ownerOpenid
    const legacyOwner = !act.ownerOpenid && act.owner
    if (legacyOwner) {
      view.owner = Object.assign({}, act.owner)
    } else {
      const oid = ownerOpenidOf(act)
      view.owner = ownerView(oid, users[oid])
    }
    const rows = partMap[act._id] || []
    if (legacyOwner && rows.length === 0 && Array.isArray(act.participants)) {
      // 未迁移旧文档：原样返回旧快照（旧数据元素可能缺 joinedAt/school，不补字段）
      view.participants = act.participants.map((p) => Object.assign({}, p))
    } else {
      view.participants = rows.map((r) => participantView(r, users[r.openid]))
    }
    return view
  })
}

// 只组装 owner（geo / admin 列表只需要 owner，不必拉每个组局的参与者）
// 保留旧 participants 数组用于 count 兜底；新文档没有该字段。
async function withOwners(acts) {
  const list = (acts || []).filter(Boolean)
  if (!list.length) return []
  const users = await fetchUsers(list.map(ownerOpenidOf))
  return list.map((act) => {
    const out = Object.assign({}, act)
    delete out.ownerOpenid
    if (!act.ownerOpenid && act.owner) {
      out.owner = Object.assign({}, act.owner)
    } else {
      const oid = ownerOpenidOf(act)
      out.owner = ownerView(oid, users[oid] || {})
    }
    return out
  })
}

async function getActivityView(id) {
  const act = await db.collection(COLL_ACTS).doc(id).get().then((s) => s.data).catch(() => null)
  if (!act) return null
  const views = await hydrateActivities([act])
  return views[0] || null
}

// 某组局的报名关系（按 joinedAt 升序）；未迁移旧文档退回快照数组
async function participantRowsOf(act) {
  if (!act) return []
  const map = await fetchParticipantDocs([act._id])
  const rows = map[act._id] || []
  if (rows.length === 0 && Array.isArray(act.participants) && act.participants.length) {
    return act.participants.map((p) => ({ openid: p.openid, joinedAt: p.joinedAt || 0 }))
  }
  return rows
}

// 我参与过的组局 id：新关联表 + 旧数组兜底（迁移窗口期）
async function joinedActivityIds(openid) {
  const ids = []
  // 结果只用来取 activityId 集合，顺序无关（mine 最终按 activities.createdAt 排序）
  const snap = await withColl(COLL_PARTICIPANTS, (c) =>
    c.where({ openid }).limit(1000).get()
  )
  ;((snap && snap.data) || []).forEach((r) => {
    if (r.activityId && ids.indexOf(r.activityId) < 0) ids.push(r.activityId)
  })
  try {
    const legacy = await db.collection(COLL_ACTS).where({ 'participants.openid': openid }).limit(1000).get()
    ;((legacy && legacy.data) || []).forEach((a) => {
      if (ids.indexOf(a._id) < 0) ids.push(a._id)
    })
  } catch (e) {
    // 旧字段查询失败不影响新模型结果（新文档没有 participants 字段时某些环境会报错）
  }
  return ids
}

module.exports = {
  uniq,
  fetchUsers,
  ownerOpenidOf,
  ownerView,
  participantView,
  fetchParticipantDocs,
  hydrateActivities,
  withOwners,
  getActivityView,
  participantRowsOf,
  joinedActivityIds
}
