const config = require('./config')
const api = require('./utils/api')

App({
  globalData: {
    profile: null // { _openid, nick, avatar, verifyStatus, schoolCircleId, ... }
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error('当前基础库过低，请使用 2.2.3 及以上版本以使用云能力')
      return
    }
    // appid 必须显式传：多端应用模式下运行时身份不是小程序 AppID，
    // 不传会连不上本小程序的云环境（报 -601002），小程序模式下则正常。
    wx.cloud.init(
      config.CLOUD_ENV
        ? { env: config.CLOUD_ENV, appid: config.APPID, traceUser: true }
        : { appid: config.APPID, traceUser: true }
    )
    this.ensureUser()
  },

  // 拉取并缓存当前登录用户（云端 login 不存在时自动建档）
  ensureUser(force) {
    const g = this.globalData
    if (g.profile && !force) return Promise.resolve(g.profile)
    return api
      .call('login')
      .then((res) => {
        g.profile = res.profile || null
        return g.profile
      })
      .catch((err) => {
        console.error('login failed', err)
        return null
      })
  },

  getProfile() {
    return this.globalData.profile
  },

  isVerified() {
    const p = this.globalData.profile
    return !!(p && p.verifyStatus === 'verified')
  },

  // =============================================================
  // 全局兜底（微信官方对健壮性的建议做法）
  // =============================================================

  // 页面路径不存在：分享链接被截断、或旧版本链接指向已删除的页面时触发。
  // 不做处理的话用户会停在一个空白页上。
  onPageNotFound(res) {
    console.warn('[app] 页面不存在:', res && res.path)
    wx.switchTab({
      url: '/pages/home/home',
      fail: () => {}
    })
  },

  // 未捕获的 Promise 异常：官方建议统一记录，避免异步错误静默消失
  onUnhandledRejection(res) {
    const reason = (res && res.reason) || {}
    console.error('[app] 未处理的 Promise 异常:', reason.errMsg || reason.message || reason)
  },

  // 运行时报错
  onError(err) {
    console.error('[app] 运行时错误:', err)
  }
})
