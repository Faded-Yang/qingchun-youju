// =============================================================
// 视图层：可见性门禁 + 出参投影 + 时间格式化
// 全是纯函数，不碰数据库 —— 所以可以直接被测试引用。
// =============================================================

// =============================================================
// 可见性（内容门禁）—— 组局列表 / 详情 / 地图三处共用
//
// public：所有人可见；school：只有「同校 + 已认证」的用户和发起人自己能看到。
// 看不到时不返回内容，只回一张锁定卡所需的最小信息。
// =============================================================
function lockOf(act, me) {
  if (!act) return true
  if (act.visibility !== 'school') return false
  if (!me) return true
  if (act.owner && act.owner.openid === me._id) return false
  const sameSchool = !!me.school && !!act.school && me.school === act.school
  return !(sameSchool && me.verifyStatus === 'verified')
}

function maskAct(act) {
  const o = act.owner || {}
  return {
    _id: act._id,
    locked: true,
    type: act.type,
    school: act.school || '',
    status: act.status,
    startTime: act.startTime,
    owner: { nick: o.nick || '', avatar: o.avatar || '', school: o.school || '' }
  }
}

// 脱敏：去掉学生号等敏感字段
function publicAct(act) {
  if (act) {
    act = Object.assign({}, act)
    delete act.studentNo
  }
  return act
}

// ---------------- 时间 ----------------

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

// 「2026年5月1日 09:30」—— 订阅消息模板与站内通知用
function fmtTime(ts) {
  const d = new Date(ts)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 群聊气泡时间：今天只给 HH:MM，跨天给 MM-DD HH:MM
// 注意和 fmtTime 不是一个格式，别合并（群聊要的是紧凑显示）
function fmtChatTime(ts, nowTs) {
  const d = new Date(ts)
  const now = new Date(nowTs === undefined ? Date.now() : nowTs)
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes())
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  if (sameDay) return hm
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hm
}

function slice20(s) {
  return String(s || '').slice(0, 20)
}

module.exports = { lockOf, maskAct, publicAct, pad, fmtTime, fmtChatTime, slice20 }
