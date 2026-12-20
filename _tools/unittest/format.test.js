// =============================================================
// gateway/lib/format.js 纯函数单测
//   - 时间格式化：fmtTime / fmtChatTime / pad
//   - 内容可见性门禁：lockOf（组局列表 / 详情 / 地图三处共用）
//   - 锁定卡投影：maskAct；脱敏投影：publicAct；截断：slice20
//
// 时区安全：所有时间戳用 new Date(y, m-1, d, h, mi) 本地构造，
// 断言也按本地时间写；在任何时区跑都应得到同一结果。
// =============================================================
'use strict'

const path = require('path')
const h = require('./harness')
const suite = h.suite, test = h.test, eq = h.eq, ok = h.ok

const fmt = require(path.join(__dirname, '..', '..', 'miniprogram-1', 'cloudfunctions', 'gateway', 'lib', 'format.js'))

function at(y, mo, d, hh, mi) { return new Date(y, mo - 1, d, hh, mi, 0, 0).getTime() }

// ─────────────────────────────────────────────────────────────
suite('format.js · pad / slice20', () => {
  test('pad：0/5/9 补前导零，10/59 原样', () => {
    eq([0, 5, 9, 10, 59].map(fmt.pad), ['00', '05', '09', '10', '59'])
  })

  test('slice20：超过 20 字截到 20 字', () => {
    eq(fmt.slice20('字'.repeat(30)), '字'.repeat(20))
    eq(fmt.slice20('字'.repeat(30)).length, 20)
  })

  test('slice20：短串原样，null / undefined → 空串', () => {
    eq(fmt.slice20('abc'), 'abc')
    eq(fmt.slice20(null), '')
    eq(fmt.slice20(undefined), '')
  })
})

// ─────────────────────────────────────────────────────────────
suite('format.js · fmtTime（订阅消息 / 站内通知）', () => {
  test('2026-05-01 09:30 → 2026年5月1日 09:30', () => {
    eq(fmt.fmtTime(at(2026, 5, 1, 9, 30)), '2026年5月1日 09:30')
  })

  test('2026-12-31 23:59 → 2026年12月31日 23:59', () => {
    eq(fmt.fmtTime(at(2026, 12, 31, 23, 59)), '2026年12月31日 23:59')
  })

  test('2026-01-05 00:00 → 月/日不补零，时/分补零', () => {
    eq(fmt.fmtTime(at(2026, 1, 5, 0, 0)), '2026年1月5日 00:00')
  })
})

// ─────────────────────────────────────────────────────────────
suite('format.js · fmtChatTime（群聊气泡时间）', () => {
  test('同一天 → 只给 HH:MM', () => {
    eq(fmt.fmtChatTime(at(2026, 5, 1, 9, 30), at(2026, 5, 1, 22, 0)), '09:30')
  })

  test('同一天 00:05 → HH:MM 补零', () => {
    eq(fmt.fmtChatTime(at(2026, 5, 1, 0, 5), at(2026, 5, 1, 8, 0)), '00:05')
  })

  test('跨天 → MM-DD HH:MM', () => {
    eq(fmt.fmtChatTime(at(2026, 5, 1, 9, 30), at(2026, 5, 2, 10, 0)), '05-01 09:30')
  })

  test('跨月（同一年）→ MM-DD HH:MM', () => {
    eq(fmt.fmtChatTime(at(2026, 4, 30, 23, 59), at(2026, 5, 1, 0, 1)), '04-30 23:59')
  })

  test('跨年同月日 → 也算跨天（比年月日，不只比月日）', () => {
    eq(fmt.fmtChatTime(at(2025, 5, 1, 9, 30), at(2026, 5, 1, 9, 30)), '05-01 09:30')
  })

  test('23:59 → 次日 00:01，跨天显示前一天日期', () => {
    eq(fmt.fmtChatTime(at(2026, 5, 1, 23, 59), at(2026, 5, 2, 0, 1)), '05-01 23:59')
  })

  test('不传 nowTs 时用当前时间 Date.now()', () => {
    const realNow = Date.now
    try {
      Date.now = () => at(2026, 5, 1, 12, 0)
      eq(fmt.fmtChatTime(at(2026, 5, 1, 8, 5)), '08:05')
    } finally {
      Date.now = realNow
    }
  })
})

// ─────────────────────────────────────────────────────────────
suite('format.js · lockOf（内容可见性门禁）', () => {
  const schoolAct = { _id: 'a1', visibility: 'school', school: '甲大学', owner: { openid: 'oOWNER' } }
  const verifiedSame = { _id: 'oA', school: '甲大学', verifyStatus: 'verified' }

  test('act 为空 → 锁定', () => {
    eq(fmt.lockOf(null, verifiedSame), true)
  })

  test('public 内容 → 所有人可见（未登录也不锁）', () => {
    eq(fmt.lockOf({ visibility: 'public' }, null), false)
    eq(fmt.lockOf({ _id: 'p1' }, null), false) // 缺省 visibility 按 public
  })

  test('school 内容 + 未登录 → 锁定', () => {
    eq(fmt.lockOf(schoolAct, null), true)
  })

  test('school 内容 + 发起人本人 → 可见（不要求已认证）', () => {
    eq(fmt.lockOf(schoolAct, { _id: 'oOWNER', school: '', verifyStatus: 'none' }), false)
  })

  test('school 内容 + 同校已认证 → 可见', () => {
    eq(fmt.lockOf(schoolAct, verifiedSame), false)
  })

  test('school 内容 + 同校但待审核 → 锁定', () => {
    eq(fmt.lockOf(schoolAct, { _id: 'oB', school: '甲大学', verifyStatus: 'pending' }), true)
  })

  test('school 内容 + 异校已认证 → 锁定', () => {
    eq(fmt.lockOf(schoolAct, { _id: 'oB', school: '乙大学', verifyStatus: 'verified' }), true)
  })

  test('school 内容 + 同校但未填学校 → 锁定', () => {
    eq(fmt.lockOf(schoolAct, { _id: 'oB', school: '', verifyStatus: 'verified' }), true)
  })

  test('school 内容 + act 无 school → 锁定', () => {
    eq(fmt.lockOf({ visibility: 'school', school: '', owner: { openid: 'oOWNER' } }, verifiedSame), true)
  })

  test('school 内容 + 普通同校已认证用户 → 可见（不是发起人）', () => {
    eq(fmt.lockOf(schoolAct, { _id: 'oB', school: '甲大学', verifyStatus: 'verified' }), false)
  })
})

// ─────────────────────────────────────────────────────────────
suite('format.js · maskAct（锁定卡最小信息）', () => {
  test('只暴露锁定卡字段，owner 只留昵称 / 头像 / 学校', () => {
    const act = {
      _id: 'a1', locked: false, type: '运动', school: '甲大学', status: 'open',
      startTime: 1700000000000, title: '不该出现的标题', location: '不该出现的地点',
      desc: '不该出现的描述', memberCount: 3,
      owner: { openid: 'oOWNER', nick: '张三', avatar: 'http://a.png', school: '甲大学', studentNo: '20231001' }
    }
    eq(fmt.maskAct(act), {
      _id: 'a1', locked: true, type: '运动', school: '甲大学', status: 'open',
      startTime: 1700000000000,
      owner: { nick: '张三', avatar: 'http://a.png', school: '甲大学' }
    })
  })

  test('owner / school 缺失 → 用空串兜底，不抛错', () => {
    eq(fmt.maskAct({ _id: 'a2', type: '学习', status: 'open', startTime: 1 }), {
      _id: 'a2', locked: true, type: '学习', school: '', status: 'open', startTime: 1,
      owner: { nick: '', avatar: '', school: '' }
    })
  })

  test('不修改原对象', () => {
    const act = { _id: 'a1', type: '运动', school: '甲大学', status: 'open', startTime: 1, owner: { nick: '张三' } }
    const before = JSON.stringify(act)
    fmt.maskAct(act)
    eq(JSON.stringify(act), before)
  })
})

// ─────────────────────────────────────────────────────────────
suite('format.js · publicAct（脱敏）', () => {
  test('删除 studentNo，其它字段保留', () => {
    const out = fmt.publicAct({ _id: 'u1', nick: '张三', studentNo: '20231001', school: '甲大学' })
    eq(out, { _id: 'u1', nick: '张三', school: '甲大学' })
    ok(!Object.prototype.hasOwnProperty.call(out, 'studentNo'), '结果不应再有 studentNo 键')
  })

  test('不修改原对象（浅拷贝）', () => {
    const user = { _id: 'u1', studentNo: '20231001' }
    const out = fmt.publicAct(user)
    eq(user.studentNo, '20231001')
    out.nick = '改了副本'
    eq(user.nick, undefined)
  })

  test('null / undefined 原样返回', () => {
    eq(fmt.publicAct(null), null)
    eq(fmt.publicAct(undefined), undefined)
  })

  test('本来就没有 studentNo → 原样等值返回', () => {
    eq(fmt.publicAct({ _id: 'u1', nick: '张三' }), { _id: 'u1', nick: '张三' })
  })
})

// ─────────────────────────────────────────────────────────────
suite('format.js · 导出面', () => {
  test('7 个导出都是函数', () => {
    for (const k of ['lockOf', 'maskAct', 'publicAct', 'pad', 'fmtTime', 'fmtChatTime', 'slice20']) {
      eq(typeof fmt[k], 'function', '导出 ' + k)
    }
  })
})
