// ⚠ store 要写成 '../../store/index'：开发者工具的打包器不做「目录 → index.js」的
// 兜底（它只会在路径后补 .js 再查表），写成 '../../store' 运行时会报
// module 'store.js' is not defined。
const store = require('../../store/index')
const admin = require('../../services/admin')
const insets = require('../../utils/insets')
const share = require('../../utils/share')
const config = require('../../config')

// 认证状态 → 行尾胶囊。tone 交给 list-item 映射到设计系统的那套 tag-* 类，
// 页面不再自己维护颜色类名（原来是 me-ok / me-wait / me-none 三块页面级样式）。
function statusMeta(status) {
  if (status === 'verified') return { text: '已认证', tone: 'success', icon: 'i-check-c' }
  if (status === 'pending') return { text: '审核中', tone: 'warning', icon: 'i-clock' }
  return { text: '未认证', tone: 'gray', icon: 'i-shield' }
}

Page({
  data: {
    profile: null,
    letter: '同',
    statusText: '未认证',
    statusTone: 'gray',
    statusIcon: 'i-shield',
    unread: 0,
    unreadText: '',
    isAdmin: false,
    // 非管理员但服务端开启了口令激活 → 「我的」页显示「管理员激活」入口
    adminGate: false,
    version: config.VERSION || '',
    navScrolled: false,
    // 底部安全区，给 calc(var(--h-tabbar) + var(--safe-b, 0px)) 用
    safeBottom: 0
  },

  onLoad() {
    this.setData({ safeBottom: insets.bottom() })
    // 档案和未读数都由 store 统一持有：订阅它，别处改完资料/读完消息回到本页就是新值
    this.offStore = store.subscribe((s) => this.applyState(s))
    store.ready.then(() => this.applyState(store.getState()))
  },

  onUnload() {
    if (this.offStore) this.offStore()
  },

  onShow() {
    share.enableMenu()
    const bar = typeof this.getTabBar === 'function' ? this.getTabBar() : null
    if (bar) bar.setSelected(3)
    // 本页是档案的「门面」：每次回到这里都强制刷一次（改完昵称/头像、认证通过后立刻要新值），
    // 刻意跳过 store 的 30s TTL
    store.loadProfile(true).then(() => this.applyState(store.getState()))
    store.refreshUnread()
    this.checkAdmin()
  },

  applyState(s) {
    const profile = s.profile
    const meta = statusMeta(profile && profile.verifyStatus)
    const unread = Number(s.unread) || 0
    const unreadChanged = unread !== this.data.unread
    const patch = {}

    if (profile !== this.data.profile) {
      patch.profile = profile
      patch.letter = (profile && profile.nick && profile.nick[0]) || '同'
    }
    if (meta.text !== this.data.statusText) {
      patch.statusText = meta.text
      patch.statusTone = meta.tone
      patch.statusIcon = meta.icon
    }
    if (unreadChanged) {
      patch.unread = unread
      // 没未读就不显示数字（Apple 的列表行右侧值，不是角标）
      patch.unreadText = unread > 0 ? (unread > 99 ? '99+' : '' + unread) : ''
    }
    if (Object.keys(patch).length) this.setData(patch)

    if (unreadChanged) {
      const bar = typeof this.getTabBar === 'function' ? this.getTabBar() : null
      if (bar) bar.setUnread(unread)
    }
  },

  // adminMe 的 auth 档位是 user，非管理员也会正常返回（不抛 NOT_ADMIN），
  // 返回体里带 passcodeEnabled：只有服务端配了口令，才给非管理员显示激活入口。
  async checkAdmin() {
    try {
      const r = await admin.adminMe()
      const isAdmin = !!(r && r.isAdmin)
      const adminGate = !!(!isAdmin && r && r.passcodeEnabled)
      if (isAdmin !== this.data.isAdmin || adminGate !== this.data.adminGate) {
        this.setData({ isAdmin, adminGate })
      }
    } catch (e) {}
  },

  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  },

  // list-item 的 data-url 挂在组件节点上：组件事件里 currentTarget 就是该节点，
  // 组件也会在 detail.dataset 里带一份，两处都读一次最稳。
  onMenu(e) {
    const detail = (e && e.detail && e.detail.dataset) || {}
    const current = (e && e.currentTarget && e.currentTarget.dataset) || {}
    const url = detail.url || current.url
    if (url) wx.navigateTo({ url })
  },

  goVerify() {
    wx.navigateTo({ url: '/pages/verify/verify' })
  },

  onShareAppMessage() {
    return share.pageShare('校园组局，找人一起玩！', '/pages/home/home')
  },

  onShareTimeline() {
    return share.pageTimeline('校园组局，找人一起玩！', '')
  }
})
