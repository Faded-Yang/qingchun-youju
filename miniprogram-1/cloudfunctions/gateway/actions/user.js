// =============================================================
// 用户 / 认证 / 资料
//
// 已迁移到 (ctx, payload)。8 个 action 的 auth 档位刻意不完全一样：
//   login / getProfile / verifyOptions / sendEduCode / schoolCircles / verify  → 'user'
//   updateProfile / reportSubs                                              → 'openid'
// 后者当年只调了 getOpenId()，没有 ensureUser()，所以这里也不能顺手建档，
// 否则就给这两条路径凭空加了一次写库（见 middleware/auth.js 顶部说明）。
// =============================================================
const { db, cfg, withColl } = require('../lib/db')
const studentno = require('../lib/studentno')
const {
  getUser, withVerifications, listVerificationsFor, saveVerification,
  deriveVerifyFromList, schoolIncr
} = require('../lib/user')
const { reportSubs } = require('../lib/notify')
const { bad } = require('../errors')

const NAME_RE = /^[\u4e00-\u9fa5A-Za-z·\u00b7\s]{2,20}$/

// 某校允许的邮箱域名；空数组 = 这所学校没开通邮箱认证（只能走证件人工审核）
function schoolMailDomains(school) {
  return (cfg.EDU_SCHOOL_MAIL || {})[String(school || '').trim()] || []
}

// 邮箱是否属于给定域名。
// 同时接受两种写法：xxx@pku.edu.cn 和 xxx@stu.pku.edu.cn（学生邮箱常挂在子域下）
function mailInDomains(email, domains) {
  return domains.some((d) => email.endsWith('@' + d) || email.endsWith('.' + d))
}

// =============================================================
// 「邮箱账号名 vs 学号不一致」→ 关掉这个地址的邮箱认证通道
//
// 规则（产品决定）：
//   教育邮箱的账号名如果本身就是学号形态（20231001@x.edu.cn、b20231001@x.edu.cn），
//   但它和用户填的学号对不上，说明两者至少有一个是错的，这个邮箱不能作为
//   「本人身份」的证据。于是把**这个地址**记进用户的 mailBlocked：
//     · 之后给它发码直接被拒（不让它白等邮件）
//     · 提交时也会被拒
//   用户只能改用证件照片人工审核 —— 那条路有管理员核对，不怕填错。
//
// 为什么只封「账号名是学号形态」的地址：
//   很多学校的教育邮箱是姓名式（zhangsan@x.edu.cn），账号名本来就不等于学号，
//   对它做比对会把大量真实学生误判，所以 lib/studentno.js 里只有识别出
//   学号形态时才返回线索。
//
// 为什么用「封地址」而不是「只报个错」：
//   只报错的话，用户把学号改成和邮箱一致就能过 —— 那等于邮箱账号成了学号的
//   唯一事实来源，与他填的学号无关，等于没校验。封地址才能逼出人工审核。
// =============================================================
const MAIL_MISMATCH_MSG = '该邮箱不可用，请使用人工审核通道'
const MAIL_BLOCK_MAX = 20

function mailBlocked(user, email) {
  const list = (user && user.mailBlocked) || []
  return list.indexOf(String(email || '').toLowerCase()) >= 0
}

// 记一次封禁（幂等；同一个用户最多记 20 个地址，避免字段无限增长）
async function blockMail(openid, user, email) {
  const addr = String(email || '').toLowerCase()
  if (!addr) return
  const list = ((user && user.mailBlocked) || []).slice()
  if (list.indexOf(addr) >= 0) return
  list.push(addr)
  while (list.length > MAIL_BLOCK_MAX) list.shift()
  await db.collection('users').doc(openid).update({ data: { mailBlocked: list } }).catch(() => {})
}

module.exports = {
  // 首次登录：查询或自动建档。
  // 返回的是 auth 中间件**建档时读到的那份** doc（更新 lastLoginAt 之前），
  // 与重构前「先 ensureUser 再 update、返回 update 前那份」的行为一致。
  async login(ctx) {
    await db.collection('users').doc(ctx.openid).update({ data: { lastLoginAt: Date.now() } }).catch(() => {})
    // users 不再内嵌 verifications[]；响应形状保持不变：从 verifications 集合
    // 查询后按旧元素字段组装（未认证用户没有该键，与旧实现一致）。
    return { profile: await withVerifications(ctx.user) }
  },

  async getProfile(ctx) {
    return { profile: await withVerifications(ctx.user) }
  },

  async updateProfile(ctx, p) {
    const openid = ctx.openid
    const data = {}
    if (typeof p.nick === 'string') data.nick = p.nick.trim().slice(0, 20)
    if (typeof p.avatar === 'string') data.avatar = p.avatar
    if (p.gender === 0 || p.gender === 1 || p.gender === 2) data.gender = p.gender
    if (typeof p.bio === 'string') data.bio = p.bio.trim().slice(0, 60)
    if (!data.nick) throw bad('昵称不能为空')
    await db.collection('users').doc(openid).update({ data })
    // updateProfile 的 profile 响应同样组装 verifications[]（旧 getUser 返回的文档带内嵌数组）
    return { profile: await withVerifications(await getUser(openid)) }
  },

  // 上报一次性订阅授权结果（客户端 requestSubscribeMessage 为 accept 的模板）
  async reportSubs(ctx, p) {
    await reportSubs(ctx.openid, p.tmpls)
    return { done: true }
  },

  // ================= 校园认证 =================
  // 前端用这个决定展示哪些认证入口。
  // 传入 school 时还会告诉前端「这所学校能不能用学校邮箱认证」——
  // 入口显示与否完全由服务端配置驱动，改配置不用动小程序端。
  async verifyOptions(ctx, p) {
    const mailer = require('../lib/mailer')
    const school = String(p.school || ctx.user.school || '').trim()
    const domains = (cfg.EDU_SCHOOL_MAIL || {})[school] || []
    return {
      verifyStatus: ctx.user.verifyStatus || 'none',
      autoVerify: !!cfg.AUTO_VERIFY,
      // 全局：服务端有没有配发信邮箱
      eduMailEnabled: mailer.enabled(),
      // 这所学校能不能走邮箱认证
      school: school,
      schoolMailEnabled: mailer.enabled() && domains.length > 0,
      schoolMailDomains: domains,
      eduAutoPass: cfg.EDU_AUTO_PASS !== false,
      suffix: cfg.EDU_MAIL_SUFFIX || []
    }
  },

  // 发送教育邮箱验证码
  async sendEduCode(ctx, p) {
    const openid = ctx.openid
    const mailer = require('../lib/mailer')
    if (!mailer.enabled()) throw bad('服务端还没有配置发信邮箱', 'NO_SMTP')

    const email = String(p.email || '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('邮箱格式不正确')

    // 这个地址如果之前「账号名与学号对不上」被记过，就直接不给它发码 ——
    // 邮箱认证这条路对它是关闭的，只能走证件照片人工审核。
    // 放在发码这一步而不是只在提交时挡，是为了不让用户白等一封邮件。
    if (mailBlocked(ctx.user, email)) throw bad(MAIL_MISMATCH_MSG, 'MAIL_MISMATCH')

    // 按学校校验邮箱归属：配了域名的学校必须用它自己的域名
    const school = String(p.school || '').trim()
    const domains = schoolMailDomains(school)
    if (domains.length) {
      if (!mailInDomains(email, domains)) {
        throw bad('请使用' + school + '的学校邮箱（@' + domains.join(' 或 @') + '）', 'NOT_SCHOOL_MAIL')
      }
    } else {
      const suffix = cfg.EDU_MAIL_SUFFIX || []
      if (suffix.length && !suffix.some((s) => email.endsWith('.' + s))) {
        throw bad('请使用学校后缀的教育邮箱（如 xxx@xxx.edu.cn）', 'NOT_EDU_MAIL')
      }
    }

    // verify_codes 集合第一次用到时还不存在，走 withColl 自动建
    const last = await withColl('verify_codes', (c) =>
      c.where({ openid }).orderBy('createdAt', 'desc').limit(1).get()
    ).catch(() => ({ data: [] }))
    const prev = (last.data || [])[0]
    if (prev && Date.now() - prev.createdAt < (cfg.CODE_RESEND_GAP || 60000)) {
      throw bad('验证码刚发过，请稍后再试', 'TOO_FREQUENT')
    }

    const code = String(Math.floor(100000 + Math.random() * 900000))
    await withColl('verify_codes', (c) =>
      c.add({ data: { openid, email, code, used: false, createdAt: Date.now() } })
    )
    await mailer.sendCode(email, code, Math.round((cfg.CODE_TTL || 600000) / 60000))
    return { sent: true, ttlMinutes: Math.round((cfg.CODE_TTL || 600000) / 60000) }
  },

  // 已认证圈子：按人数取前 N 个学校，供「选择学校」页展示
  // 学校是低频变动、高频读取的数据，这里只取计数，读不到就返回空数组
  async schoolCircles(ctx, p) {
    const limit = Math.min(20, Math.max(1, Math.floor(Number(p.limit) || 8)))
    let list = []
    try {
      const snap = await db.collection('schools').orderBy('users', 'desc').limit(limit).get()
      list = (snap.data || [])
        .filter((s) => s.school)
        .map((s) => ({ school: s.school, users: s.users || 0, acts: s.acts || 0 }))
    } catch (e) {
      list = []
    }
    return { list }
  },

  // 提交认证：教育邮箱验证码 或 证件照片（二选一）
  async verify(ctx, p) {
    const openid = ctx.openid
    // me 由 auth 中间件注入，下面要用它取已有的认证记录（未迁移时兜底旧内嵌数组）
    const me = ctx.user

    const name = String(p.name || '').trim().slice(0, 20)
    const school = String(p.school || '').trim().slice(0, 40)
    const major = String(p.major || '').trim().slice(0, 30)
    // normalize：去空白、全角转半角、去掉 2023-1001 / 2023 1001 里的分隔符
    const studentNo = studentno.normalize(p.studentNo).slice(0, 30)
    const code = String(p.code || '').trim().slice(0, 40)
    const photo = String(p.verifyPhoto || '').trim()
    const eduMail = String(p.eduMail || '').trim().toLowerCase()
    const eduCode = String(p.eduCode || '').trim()

    // ---- 基础校验：把「随便填都能过」里最离谱的几种挡掉 ----
    if (!name || !school || !studentNo) throw bad('请填写真实姓名、学校与学号')
    if (!NAME_RE.test(name) || /^\d+$/.test(name)) throw bad('姓名格式看起来不对，请填真实姓名')
    if (school.length < 4) throw bad('请填写学校全称（至少 4 个字）')
    if (studentNo.length < 4) throw bad('学号至少 4 位')

    // 学号形态 + 本校规则（可选表）。为什么不做「全部学校的正则表」见 lib/studentno.js 顶部。
    const snShape = studentno.checkShape(school, studentNo, cfg.EDU_STUDENT_NO)
    if (!snShape.ok) throw bad(snShape.msg, 'BAD_STUDENT_NO')

    // ---- 同一学校 + 同一学号只能被一个账号认证，防止一个学号刷多个号 ----
    const dupSnap = await db
      .collection('users')
      .where({ school, studentNo })
      .limit(5)
      .get()
      .catch(() => ({ data: [] }))
    const taken = (dupSnap.data || []).some((u) => {
      const id = u._id || u.openid
      return id !== openid && u.verifyStatus === 'verified'
    })
    if (taken) throw bad('这个学号在该学校已经完成认证了', 'DUPLICATE_STUDENT_NO')

    // ---- 认证方式：edu = 教育邮箱验证码；其余为证件类型，走人工审核 ----
    const DOC_WAYS = {
      chsi: '学信网截图',
      'student-card': '学生证',
      admission: '录取通知书',
      'campus-card': '学生卡',
      diploma: '毕业证'
    }
    const wayKey = String(p.way || '').trim()

    let way = ''
    let wayText = ''

    if (wayKey === 'edu' || (!wayKey && eduMail && eduCode)) {
      // 路径一：学校邮箱验证码
      // 先卡两道：① 这所学校开通了邮箱认证；② 邮箱确实在该校域名下
      const mailDomains = schoolMailDomains(school)
      if (!mailDomains.length) throw bad('该校暂不支持学校邮箱认证，请上传证件照片', 'SCHOOL_NO_MAIL')
      if (!mailInDomains(eduMail, mailDomains)) {
        throw bad('请使用' + school + '的学校邮箱（@' + mailDomains.join(' 或 @') + '）', 'NOT_SCHOOL_MAIL')
      }
      const snap = await db
        .collection('verify_codes')
        .where({ openid, email: eduMail, code: eduCode, used: false })
        .limit(1)
        .get()
        .catch(() => ({ data: [] }))
      const hit = (snap.data || [])[0]
      if (!hit) throw bad('邮箱验证码不正确', 'BAD_EDU_CODE')
      if (Date.now() - hit.createdAt > (cfg.CODE_TTL || 600000)) throw bad('验证码已过期，请重新获取', 'CODE_EXPIRED')

      // 邮箱账号名若就是学号形态（20230101@x.edu.cn / b20230101@x.edu.cn），
      // 要求和填的学号对得上。对不上 = 这个地址不能当「本人身份」的证据：
      //   ① 消耗掉这枚验证码（失败也消耗，避免同一枚码被反复试探）
      //   ② 把这个地址记进 mailBlocked —— 之后给它发码、用它提交都会被拒
      //   ③ 抛 MAIL_MISMATCH，前端直接切到证件照片人工审核
      const snMail = studentno.checkEmailMatch(studentNo, eduMail)
      if (!snMail.ok) {
        await db.collection('verify_codes').doc(hit._id)
          .update({ data: { used: true, usedAt: Date.now(), mismatch: true } })
          .catch(() => {})
        await blockMail(openid, me, eduMail)
        throw bad(MAIL_MISMATCH_MSG, 'MAIL_MISMATCH')
      }

      await db.collection('verify_codes').doc(hit._id).update({ data: { used: true, usedAt: Date.now() } })
      way = 'edu'
      wayText = '邮箱认证'
    } else {
      // 路径二：证件照片 + 管理员人工审核
      if (!DOC_WAYS[wayKey]) throw bad('请选择认证方式', 'BAD_WAY')
      if (!photo) throw bad('请上传' + DOC_WAYS[wayKey] + '照片', 'NEED_EVIDENCE')
      way = wayKey
      wayText = DOC_WAYS[wayKey]
    }

    // ---- 三种路径统一收口：先写认证记录，再派生扁平字段 ----
    const now = Date.now()
    const isAuto = !!cfg.AUTO_VERIFY || (way === 'edu' && cfg.EDU_AUTO_PASS !== false)
    const status = isAuto ? 'verified' : 'pending'

    const record = {
      school,
      studentNo,
      name,
      major,
      way,
      wayText,
      photo: photo || '',
      status,
      at: now,
      verifiedAt: isAuto ? now : 0,
      rejectReason: ''
    }

    // ---- 三种路径统一收口：先写认证记录（verifications 集合），再派生扁平字段 ----
    // 旧实现把记录 upsert 进 users.verifications[] 并按 school 覆盖；现在落到
    // 独立集合，_id = openid + '_' + school（确定性主键，同校覆盖），
    // createdAt 保留首次进入列表的位置（adminReview 补录老数据时 at 可能更早，
    // 但插入顺序在最后 —— 与旧数组 append 语义一致）。
    const existingDocs = await listVerificationsFor(openid, me)
    const prev = existingDocs.find((d) => d.school === school)
    const saved = await saveVerification(openid, {
      school,
      studentNo: record.studentNo,
      name: record.name,
      major: record.major,
      way: record.way,
      wayText: record.wayText,
      photo: record.photo,
      status: record.status,
      at: record.at,
      verifiedAt: record.verifiedAt,
      rejectReason: record.rejectReason,
      reviewedAt: prev ? (prev.reviewedAt || 0) : 0,
      reviewedBy: prev ? (prev.reviewedBy || '') : '',
      createdAt: prev ? (prev.createdAt || now) : now
    }, !prev && !isAuto)

    // 合并后的记录列表（同校替换不改位置，新学校 append）
    const list = existingDocs.slice()
    const idx = list.findIndex((d) => d.school === school)
    if (idx >= 0) list[idx] = saved
    else list.push(saved)
    const data = Object.assign({}, deriveVerifyFromList(list), { updatedAt: now })
    if (eduMail) data.eduMail = eduMail

    await db.collection('users').doc(openid).update({ data })

    // 进入人工审核队列（教育邮箱自证 / 演示模式不需要）：
    // 新模型里「待审记录」就是 verifications 里 status='pending' 的那条，
    // 不再单独写旧 verifies 集合（旧队列的 code 字段无人读取，已废弃）。
    if (!isAuto) {
      return { verifyStatus: 'pending', verifyWay: way, message: '资料已提交，管理员审核通过后即可发布和报名' }
    }

    await schoolIncr(school, 'users')
    return {
      verifyStatus: 'verified',
      verifyWay: way,
      message: way === 'edu' ? '教育邮箱验证通过，认证成功' : '认证成功，快去发布组局吧'
    }
  }
}
