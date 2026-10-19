// =============================================================
// 安全区工具
//
// 为什么需要它：CSS 的 env(safe-area-inset-bottom) 是 iOS 刘海屏的机制，
// 在安卓上恒为 0 —— 结果就是底部固定的操作栏（聊天输入框、发布按钮等）
// 会贴到系统手势条上，看起来"元素太靠下"。
//
// 所以统一改成用 JS 计算，两端一致。
//
// 取值策略（按可信度排序，取最大）：
//   1. screenHeight - safeArea.bottom —— iOS 准确；多数安卓机型也报得对
//   2. 安卓兜底 —— 部分安卓机型 safeArea.bottom 直接等于 screenHeight（等于没报），
//      这时按手势条的典型高度给一个下限，否则 tab 文字会贴到系统手势条上被裁
//
// ⚠️ 不要用 screenHeight - windowHeight 当信号：
//    小程序里 windowHeight 已经扣掉了状态栏和导航栏，差值接近 100px，
//    拿它当"底部安全区"会让 tab 变得极高。
//
// 用法（两步）：
//   1) 页面 onLoad 里： this.setData({ safeBottom: insets.bottom() })
//   2) 页面 WXML 根节点： <view class="page" style="--safe-b: {{safeBottom}}px">
//      然后 WXSS 里写 calc(16rpx + var(--safe-b, env(safe-area-inset-bottom)))
//      （var 的第二个参数是兜底：万一 JS 还没跑，iOS 仍能用 env 生效）
// =============================================================

// 安卓机型没报安全区时的下限（px）
const ANDROID_MIN = 12

let cached = null

function bottom() {
  if (cached !== null) return cached
  let fromSafe = 0
  let isAndroid = false
  try {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const safe = info.safeArea || {}
    const screenH = Number(info.screenHeight) || 0
    const safeBottom = Number(safe.bottom) || 0
    if (screenH && safeBottom) fromSafe = Math.max(0, screenH - safeBottom)
    const dev = wx.getDeviceInfo ? wx.getDeviceInfo() : info
    isAndroid = String((dev && dev.platform) || '').toLowerCase() === 'android'
  } catch (e) {
    fromSafe = 0
  }
  cached = Math.max(fromSafe, isAndroid ? ANDROID_MIN : 0)
  return cached
}

module.exports = { bottom }
