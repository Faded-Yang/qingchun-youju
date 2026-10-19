// =============================================================
// 鉴权中间件
//
// 路由声明 route.auth 之后，这个中间件把「谁在请求」变成 ctx.openid / ctx.user，
// action 里就不用再自己写 getOpenId() + ensureUser() 了。
//
// 为什么要分 5 档，而不是只有「要不要登录」：
//   重构前每个 action 自己决定调 getOpenId() 还是 ensureUser()，两者**不等价** ——
//   ensureUser 会在用户档案不存在时**建档**（一次写库）。像 leave / cancel /
//   chatPull / updateProfile 这些动作当年就只调了 getOpenId()，没有建档。
//   如果统一按「登录用户」处理，就会给这些路径凭空加上一次建档写入。
//   所以这里把「只要身份」和「要档案」分成两档，逐 action 对齐老行为：
//
//   none     不碰身份（纯公开接口：geoCode / regeo / poiAround）
//   openid   必须有 openid，但**不读也不建**档案（leave / cancel / chatPull …）
//   user     必须有 openid，并确保档案存在 → ctx.user
//   verified 在 user 之上要求已认证（publish / join）
//   admin    只校验管理员，**不建档** → ctx.isAdmin
//            （对齐老 requireAdmin：它只查 admins 集合，没碰 users）
//
// 抛出的码与文案必须与重构前一致：前端 utils/error.js 的码表是按
// NO_AUTH / NOT_VERIFIED / NOT_ADMIN 建的。NOT_VERIFIED 的文案各 action 不同
// （发布是「…后再发布组局」，报名是「…再报名」），所以用 route.authMsg 声明。
// =============================================================
const { ensureUser, isVerified, isAdmin } = require('../lib/user')
const { bad } = require('../errors')

const LEVELS = {
  none: { openid: false, profile: false, verified: false, admin: false },
  openid: { openid: true, profile: false, verified: false, admin: false },
  user: { openid: true, profile: true, verified: false, admin: false },
  verified: { openid: true, profile: true, verified: true, admin: false },
  admin: { openid: true, profile: false, verified: false, admin: true }
}

module.exports = function auth(level, notVerifiedMsg) {
  const need = LEVELS[level] || LEVELS.none

  return async function authMiddleware(ctx, next) {
    if (need.openid && !ctx.openid) throw bad('无法获取用户身份', 'NO_AUTH')

    if (need.profile) ctx.user = await ensureUser(ctx.openid)

    if (need.verified && !isVerified(ctx.user)) {
      throw bad(notVerifiedMsg || '请先完成校园认证', 'NOT_VERIFIED')
    }

    if (need.admin) {
      const yes = await isAdmin(ctx.openid)
      if (!yes) throw bad('需要管理员权限', 'NOT_ADMIN')
      ctx.isAdmin = true
    }

    await next()
  }
}

module.exports.LEVELS = LEVELS
