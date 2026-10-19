// =============================================================
// 邮件发送（教育邮箱验证码）
//
// 只依赖 nodemailer；未配置 SMTP 时相关入口会自动隐藏，不会报错崩溃。
//
// ⚠ 发信身份（隐私）：
//   收件人（学生）在收件箱里看到的是 from 里的**地址**，不只是显示名。
//   如果直接用维护者的私人 QQ 邮箱发信，等于把私人邮箱地址发给每一个认证过的学生。
//
//   所以这里把「发件人」拆成三件可独立配置的东西：
//     SMTP_FROM_NAME  显示名（收件箱里看到的「谁」）
//     SMTP_FROM       发件地址（收件箱里看到的 <...>）
//     SMTP_REPLY_TO   回信地址（可选；留空则不设，回信会回到发件地址）
//
//   彻底不暴露私人地址的三条路（成本从低到高）：
//     1) 注册一个**专用的发信邮箱**（不绑个人身份），只填进 SMTP_USER/SMTP_PASS
//     2) 用事务邮件服务（Resend / Brevo / SendGrid 等的免费额度），
//        发件域名是服务商的，收件人看不到任何个人地址
//     3) 自有域名 + 企业邮箱，发件地址做成 noreply@yourdomain
//   代码对三者一视同仁：改 config.local.js 里那几个值即可，不用动逻辑。
// =============================================================
const cfg = require('../config')

let transporter = null
let warnedPersonal = false

function smtp() {
  return cfg.SMTP || {}
}

function enabled() {
  const s = smtp()
  return !!(s.user && s.pass)
}

// 发件人三元组。from 留空时退回到 user（能发信，但会暴露登录账号，
// 所以下面会打一次警告提醒换成专用邮箱）。
function sender() {
  const s = smtp()
  const addr = String(s.from || s.user || '').trim()
  const name = String(s.fromName || '青春有局').trim()
  const replyTo = String(s.replyTo || '').trim()
  return { addr: addr, name: name, replyTo: replyTo }
}

// 个人邮箱域名：不阻止发信（否则演示环境直接挂），但打一条警告，
// 让维护者知道「学生能看到这个地址」。
const PERSONAL_DOMAINS = ['qq.com', 'foxmail.com', '163.com', '126.com', 'sina.com', 'gmail.com', 'outlook.com', 'hotmail.com']

function warnIfPersonal(addr) {
  if (warnedPersonal) return
  const a = String(addr || '').toLowerCase()
  const hit = PERSONAL_DOMAINS.some((d) => a.endsWith('@' + d) || a.endsWith('.' + d))
  if (hit) {
    warnedPersonal = true
    console.warn('[mailer] 发件地址是个人邮箱（' + addr + '），收件学生会看到它。' +
      '建议改用专用发信邮箱或事务邮件服务，见 lib/mailer.js 顶部说明。')
  }
}

function getTransporter() {
  if (transporter) return transporter
  if (!enabled()) return null
  // 延迟 require：没装 nodemailer 时只有发信这一条路径会失败
  const nodemailer = require('nodemailer')
  const s = smtp()
  const port = Number(s.port) || 465
  transporter = nodemailer.createTransport({
    host: s.host || 'smtp.qq.com',
    port,
    secure: port === 465,
    auth: { user: s.user, pass: s.pass }
  })
  return transporter
}

async function sendCode(to, code, minutes) {
  const t = getTransporter()
  if (!t) throw Object.assign(new Error('服务端还没有配置发信邮箱'), { code: 'NO_SMTP' })
  const snd = sender()
  warnIfPersonal(snd.addr)

  const mail = {
    // 显示名 + 地址分开拼：只写地址的话，很多客户端会把 @ 前面那段当名字显示
    from: '"' + snd.name + '" <' + snd.addr + '>',
    to: to,
    subject: '【青春有局】校园邮箱验证码',
    // 正文里不出现任何个人信息：只有验证码和使用说明
    text: '你的验证码是 ' + code + '，' + minutes + ' 分钟内有效。如果不是你本人操作，请忽略这封邮件。',
    html:
      '<div style="font-family:-apple-system,BlinkMacSystemFont,\'PingFang SC\',sans-serif">' +
      '<p>你的验证码是</p>' +
      '<p style="font-size:26px;font-weight:700;letter-spacing:4px;color:#5856D6">' + code + '</p>' +
      '<p style="color:#888;font-size:13px">' + minutes + ' 分钟内有效。如果不是你本人操作，请忽略这封邮件。</p>' +
      '</div>'
  }
  if (snd.replyTo) mail.replyTo = snd.replyTo
  await t.sendMail(mail)
  return true
}

module.exports = { sendCode, enabled, sender }
