// 用户 / 认证 / 资料
const { db, _, cfg, getOpenId, ensureUser, getUser, reportSubs, schoolIncr, withColl, upsertVerification, deriveVerify } = require('../lib/common')
const studentno = require('../lib/studentno')

function bad(msg, code) {
  return Object.assign(new Error(msg), { code: code || 'BAD_PARAM' })
}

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

// 邮箱账号名与学号对不上 → 关掉这个地址的邮箱认证通道（与线上实现保持一致）
const MAIL_MISMATCH_MSG = '这个学校邮箱的账号和你填的学号对不上，不能用于邮箱认证。请改用证件照片人工审核'
const MAIL_BLOCK_MAX = 20

function mailBlocked(user, email) {
  const list = (user && user.mailBlocked) || []
  return list.indexOf(String(email || '').toLowerCase()) >= 0
}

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
  // 首次登录：查询或自动建档
  async login() {
    const openid = getOpenId()
    const u = await ensureUser(openid)
    await db.collection('users').doc(openid).update({ data: { lastLoginAt: Date.now() } }).catch(() => {})
    return { profile: u }
  },

  async getProfile() {
    const openid = getOpenId()
    return { profile: await ensureUser(openid) }
  },

  async updateProfile(event) {
    const openid = getOpenId()
    const data = {}
    if (typeof event.nick === 'string') data.nick = event.nick.trim().slice(0, 20)
    if (typeof event.avatar === 'string') data.avatar = event.avatar
    if (event.gender === 0 || event.gender === 1 || event.gender === 2) data.gender = event.gender
    if (typeof event.bio === 'string') data.bio = event.bio.trim().slice(0, 60)
    if (!data.nick) throw bad('昵称不能为空')
    await db.collection('users').doc(openid).update({ data })
    return { profile: await getUser(openid) }
  },

  // 上报一次性订阅授权结果（客户端 requestSubscribeMessage 为 accept 的模板）
  async reportSubs(event) {
    const openid = getOpenId()
    await reportSubs(openid, event.tmpls)
    return { done: true }
  },

  // ================= 校园认证 =================
  // 前端用这个决定展示哪些认证入口。
  // 传入 school 时还会告诉前端「这所学校能不能用学校邮箱认证」——
  // 入口显示与否完全由服务端配置驱动，改配置不用动小程序端。
  async verifyOptions(event) {
    const openid = getOpenId()
    const me = await ensureUser(openid)
    const mailer = require('../lib/mailer')
    const school = String(event.school || me.school || '').trim()
    const domains = (cfg.EDU_SCHOOL_MAIL || {})[school] || []
    return {
      verifyStatus: me.verifyStatus || 'none',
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
  async sendEduCode(event) {
    const openid = getOpenId()
    const me = await ensureUser(openid)
    const mailer = require('../lib/mailer')
    if (!mailer.enabled()) throw bad('服务端还没有配置发信邮箱', 'NO_SMTP')

    const email = String(event.email || '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('邮箱格式不正确')
    if (mailBlocked(me, email)) throw bad(MAIL_MISMATCH_MSG, 'MAIL_MISMATCH')

    // 按学校校验邮箱归属：配了域名的学校必须用它自己的域名
    const school = String(event.school || '').trim()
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
  async schoolCircles(event) {
    const openid = getOpenId()
    await ensureUser(openid)
    const limit = Math.min(20, Math.max(1, Math.floor(Number(event.limit) || 8)))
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
  async verify(event) {
    const openid = getOpenId()
    // 必须接住返回值：下面 upsertVerification(me, ...) 要用它取已有的认证记录
    const me = await ensureUser(openid)

    const name = String(event.name || '').trim().slice(0, 20)
    const school = String(event.school || '').trim().slice(0, 40)
    const major = String(event.major || '').trim().slice(0, 30)
    const studentNo = studentno.normalize(event.studentNo).slice(0, 30)
    const code = String(event.code || '').trim().slice(0, 40)
    const photo = String(event.verifyPhoto || '').trim()
    const eduMail = String(event.eduMail || '').trim().toLowerCase()
    const eduCode = String(event.eduCode || '').trim()

    // ---- 基础校验：把「随便填都能过」里最离谱的几种挡掉 ----
    if (!name || !school || !studentNo) throw bad('请填写真实姓名、学校与学号')
    if (!NAME_RE.test(name) || /^\d+$/.test(name)) throw bad('姓名格式看起来不对，请填真实姓名')
    if (school.length < 4) throw bad('请填写学校全称（至少 4 个字）')
    if (studentNo.length < 4) throw bad('学号至少 4 位')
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
    const wayKey = String(event.way || '').trim()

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

    const verifications = upsertVerification(me, record)
    const data = Object.assign({}, deriveVerify({ verifications }), {
      verifications,
      updatedAt: now
    })
    if (eduMail) data.eduMail = eduMail

    await db.collection('users').doc(openid).update({ data })

    // 进入人工审核队列（教育邮箱自证 / 演示模式不需要）
    if (!isAuto) {
      await db.collection('verifies').add({
        data: {
          openid, name, school, major, studentNo,
          code, photo: photo || '', way, status: 'pending', createdAt: now
        }
      })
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
