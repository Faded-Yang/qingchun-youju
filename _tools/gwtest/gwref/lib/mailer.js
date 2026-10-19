// 邮件发送（教育邮箱验证码）
// 只依赖 nodemailer；未配置 SMTP 时相关入口会自动隐藏，不会报错崩溃。
const cfg = require('../config')

let transporter = null

function smtp() {
  return cfg.SMTP || {}
}

function enabled() {
  const s = smtp()
  return !!(s.user && s.pass)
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
  const s = smtp()
  const from = s.from || s.user
  await t.sendMail({
    from: '"青春有局" <' + from + '>',
    to,
    subject: '【青春有局】校园邮箱验证码',
    text: '你的验证码是 ' + code + '，' + minutes + ' 分钟内有效。如果不是你本人操作，请忽略这封邮件。',
    html:
      '<div style="font-family:-apple-system,BlinkMacSystemFont,\'PingFang SC\',sans-serif">' +
      '<p>你的验证码是</p>' +
      '<p style="font-size:26px;font-weight:700;letter-spacing:4px;color:#5856D6">' + code + '</p>' +
      '<p style="color:#888;font-size:13px">' + minutes + ' 分钟内有效。如果不是你本人操作，请忽略这封邮件。</p>' +
      '</div>'
  })
  return true
}

module.exports = { sendCode, enabled }
