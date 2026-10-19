// ⚠ store 要写成 '../../store/index'：开发者工具的打包器不做「目录 → index.js」的
// 兜底（它只会在路径后补 .js 再查表），写成 '../../store' 运行时会报
// module 'store.js' is not defined。
const store = require('../../store/index')
const activity = require('../../services/activity')
const user = require('../../services/user')
const util = require('../../utils/util')
const error = require('../../utils/error')
const insets = require('../../utils/insets')
const share = require('../../utils/share')

// 组局 → 列表行。云函数回的字段名（type / startTime / count / needNum）是服务端
// 实现细节，在这一层算成 title / sub / seat / cat，wxml 里不再做任何拼接。
function toRow(act) {
  const t = util.typeMeta(act.type)
  const count = act.count != null ? act.count : (act.participants || []).length
  const need = Number(act.needNum) || 0
  return {
    id: act._id,
    title: act.title || '未命名组局',
    sub: [t.name, util.startLabel(act.startTime), act.location].filter(Boolean).join(' · '),
    seat: need > 0 ? count + '/' + need + ' 人' : count + ' 人',
    cat: act.type || 'other'
  }
}

Page({
  data: {
    profile: null,
    verified: false,
    school: '',
    statusText: '未认证',
    schoolTitle: '我的学校',
    schoolSub: '完成校园认证后进入你的学校圈子',
    stats: { users: 0, acts: 0 },
    rows: [],
    page: 0,
    hasMore: true,
    loading: false,
    refreshing: false,
    ready: false,
    navScrolled: false,
    // 底部安全区，给 calc(var(--h-tabbar) + var(--safe-b, 0px)) 用
    safeBottom: 0
  },

  onLoad() {
    this.setData({ safeBottom: insets.bottom() })
    // 档案是全局共享的（store 里那一份）。订阅它：认证通过后从认证页回到本页会自动切到
    // 「已认证」形态，不需要在 onShow 里再硬拉一次 login。
    this.offStore = store.subscribe((s) => this.applyProfile(s.profile))
    store.ready.then(() => this.applyProfile(store.getState().profile))
  },

  onUnload() {
    if (this.offStore) this.offStore()
  },

  onShow() {
    share.enableMenu()
    const bar = typeof this.getTabBar === 'function' ? this.getTabBar() : null
    if (bar) bar.setSelected(2)
  },

  // store 里的 unread 一变也会通知到本页，所以这里先比一遍值再动手：
  // 否则每次未读数变化都会重新拉一遍统计和首屏列表。
  applyProfile(profile) {
    const verified = !!(profile && profile.verifyStatus === 'verified')
    const school = verified ? (profile.school || '') : ''
    if (profile === this.data.profile && verified === this.data.verified && school === this.data.school) return

    const status = profile && profile.verifyStatus
    this.setData({
      profile,
      verified,
      school,
      statusText: verified ? '已认证' : (status === 'pending' ? '审核中' : '未认证'),
      schoolTitle: verified && school ? school : '我的学校',
      schoolSub: this.headerSub(verified, this.data.stats)
    })

    if (!verified) {
      this._loaded = false
      this.setData({ rows: [], ready: true })
      return
    }
    // 认证态没变（只是档案对象刷新）就不要重复拉数据
    if (!this._loaded) {
      this._loaded = true
      this.loadStats()
      this.reload()
    }
  },

  // 学校卡的副标题：已认证时把统计并进来。
  // 原来这里下面是「一行三格统计卡」（圈友 / 累计组局 / 进行中），
  // 三个居中大数字 + 竖线，是最像后台仪表盘的一块，已删除；
  // 这些数字用户扫一眼就够，不需要占一整个卡片。
  headerSub(verified, stats) {
    if (!verified) return '完成校园认证后进入你的学校圈子'
    const a = (stats && stats.acts) || 0
    const u = (stats && stats.users) || 0
    return a + ' 个组局 · ' + u + ' 位圈友'
  },

  async loadStats() {
    try {
      const r = await user.schoolStats(this.data.school)
      const stats = { users: r.users || 0, acts: r.acts || 0 }
      this.setData({ stats, schoolSub: this.headerSub(true, stats) })
    } catch (e) {
      // 统计不是关键路径：拉不到就保持 0，不为它弹错误打断列表
    }
  },

  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  },

  async fetch(page, append) {
    if (this.data.loading) return
    this.setData({ loading: true })
    try {
      const r = await activity.listActivities({
        scope: 'school',
        school: this.data.school,
        sort: 'soon',
        page
      })
      const raw = r.list || []
      const rows = append ? this.data.rows.concat(raw.map(toRow)) : raw.map(toRow)
      this.setData({ rows, page, hasMore: !!r.hasMore, ready: true })
    } catch (e) {
      // 云端不可用时也要结束骨架屏状态，走空状态而不是一直转圈
      this.setData({ ready: true })
      error.toast(e)
    } finally {
      this.setData({ loading: false, refreshing: false })
    }
  },

  reload() {
    this.setData({ ready: false })
    this.fetch(0, false)
  },

  onRefresh() {
    // refresher-triggered 由页面自己收起：先置 true 显示原生转圈，fetch 结束时统一置 false
    this.setData({ refreshing: true })
    this.fetch(0, false)
  },

  onMore() {
    if (this.data.hasMore && !this.data.loading) this.fetch(this.data.page + 1, true)
  },

  // list-item 把行号放在 detail.index 里，页面不用自己数 wx:for 的下标
  onActTap(e) {
    const i = e.detail && e.detail.index
    const row = this.data.rows[i]
    if (row && row.id) wx.navigateTo({ url: '/pages/detail/detail?id=' + row.id })
  },

  goVerify() {
    wx.navigateTo({ url: '/pages/verify/verify' })
  },

  goPublish() {
    wx.navigateTo({ url: '/pages/publish/publish' })
  },

  onShareAppMessage() {
    return share.pageShare(`【${this.data.school || '校园'}圈子】组局动态`, '/pages/circles/circles')
  },

  onShareTimeline() {
    return share.pageTimeline(`【${this.data.school || '校园'}圈子】组局动态`, '')
  }
})
