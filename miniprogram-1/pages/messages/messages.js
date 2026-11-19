// ⚠ require 的目录路径必须写全 /index：打包器不做「目录 → index.js」兜底，
// 写成 '../../store' 运行时会抛 module 'store.js' is not defined。
const store = require('../../store/index')
const message = require('../../services/message')
const error = require('../../utils/error')
const util = require('../../utils/util')
const insets = require('../../utils/insets')

// 消息没有 type 字段，按标题关键词挑一个图标与色调（不改云端数据结构）。
// tone 是语义名，页面把它映射到设计系统的 token（见 messages.wxss），
// 不再是 v3 那种页面级 t-blue / t-green 颜色类。
const KINDS = [
  { key: '组队成功', icon: 'i-check-c', tone: 'success' },
  { key: '报名成功', icon: 'i-check-c', tone: 'info' },
  { key: '有人报名', icon: 'i-people', tone: 'info' },
  { key: '状态变更', icon: 'i-clock', tone: 'warning' },
  { key: '已退出', icon: 'i-x', tone: 'gray' },
  { key: '已取消', icon: 'i-x-c', tone: 'danger' }
]

function decorate(m) {
  const title = String(m.title || '')
  const hit = KINDS.find((k) => title.indexOf(k.key) >= 0) || { icon: 'i-bell', tone: 'gray' }
  return Object.assign({}, m, {
    timeText: util.timeAgo(m.createdAt),
    icon: hit.icon,
    tone: hit.tone
  })
}

Page({
  data: {
    list: [],
    page: 0,
    hasMore: true,
    loading: false,
    ready: false,
    unread: 0,
    navScrolled: false,
    // 消息详情面板当前选中的那条；null = 不显示
    detail: null,
    // 底部安全区：安卓上 env(safe-area-inset-bottom) 恒为 0，只认 JS 取到的值
    safeBottom: 0
  },

  onLoad() {
    this.setData({ safeBottom: insets.bottom() })
  },

  onShow() {
    this.reload()
  },

  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  },

  // 未读数是跨页面共享状态（tabBar 角标 + 「我的」页），
  // 在本地改动后立刻写回 store，别的页面不用等下一次接口就能对上
  syncUnread(n) {
    const unread = Math.max(0, Number(n) || 0)
    this.setData({ unread })
    const bar = typeof this.getTabBar === 'function' ? this.getTabBar() : null
    if (bar) bar.setUnread(unread)
    store.setState({ unread })
  },

  async fetch(page, append) {
    if (this.data.loading) return
    this.setData({ loading: true })
    try {
      const r = await message.myMessages(page)
      const incoming = (r.list || []).map(decorate)
      const list = append ? this.data.list.concat(incoming) : incoming
      // 服务端返回的未读总数最准；本地已读操作在此基础上递减
      const unread = r.unread != null ? r.unread : list.filter((m) => !m.read).length
      this.setData({ list, page, hasMore: !!r.hasMore, ready: true })
      this.syncUnread(unread)
    } catch (e) {
      // 云端不可用时也要结束骨架屏状态，走空状态而不是一直转圈
      this.setData({ ready: true })
      error.toast(e)
    } finally {
      this.setData({ loading: false })
    }
  },

  reload() {
    this.setData({ ready: false })
    this.fetch(0, false)
  },

  onMore() {
    if (this.data.hasMore && !this.data.loading) this.fetch(this.data.page + 1, true)
  },

  async readAll() {
    if (!this.data.unread) return
    wx.showLoading({ title: '…', mask: true })
    try {
      await message.readMessages()
      wx.hideLoading()
      const list = this.data.list.map((m) => Object.assign({}, m, { read: true }))
      this.setData({ list })
      this.syncUnread(0)
    } catch (e) {
      wx.hideLoading()
      error.toast(e)
    }
  },

  // list-item 的事件只带 index（行序号），页面自己查列表
  //
  // 真机反馈：「点不开，看不了完整通知内容」。原因有两层：
  //   ① 原来只有带 actId 的消息才 navigateTo，认证类消息点了等于没反应；
  //   ② 改用 wx.showModal 之后仍然看不全 —— **安卓上 showModal 的长正文会被截断且不能滚动**。
  // 所以改成页面内的可滚动详情面板，正文多长都能看，并且顺手清未读。
  onTap(e) {
    const i = e.detail && e.detail.index
    const m = this.data.list[i]
    if (!m) return

    if (!m.read) {
      const list = this.data.list.map((x) => (x._id === m._id ? Object.assign({}, x, { read: true }) : x))
      this.setData({ list })
      this.syncUnread(this.data.unread - 1)
    }

    this.setData({ detail: m })
  },

  closeDetail() {
    this.setData({ detail: null })
  },

  // 关闭面板后再跳转，避免返回时面板还开着
  openAct() {
    const m = this.data.detail
    if (!m || !m.actId) return
    this.setData({ detail: null })
    wx.navigateTo({ url: '/pages/detail/detail?id=' + m.actId })
  },

  noop() {}
})
