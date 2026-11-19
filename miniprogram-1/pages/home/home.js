// ⚠ store 是目录：小程序运行时**不解析**目录下的 index.js，
// 必须把 /index 写全（require('../../store') 会报 module 'store.js' is not defined）
const store = require('../../store/index')
const activity = require('../../services/activity')
const config = require('../../config')
const util = require('../../utils/util')
const appError = require('../../utils/error')
const share = require('../../utils/share')
const insets = require('../../utils/insets')

// 服务端只回原始文档，列表行的展示字段在页面算一次（和 nearby 同一套口径）。
// 颜色不在这里拼：分类色走 list-item 的 cat="<key>" → .cat-<key> 给出的
// tint 底 + 实色图标，深色模式才能自动跟随。
function decorate(act) {
  const t = config.TYPE_MAP[act.type] || { name: '玩乐', ico: 'i-party' }
  const count = act.count != null ? act.count : (act.participants || []).length
  const need = Number(act.needNum) || 0
  const now = Date.now()

  // 锁定卡：仅本校认证可见的局，服务端只回最小信息（没有 title / location），
  // 点进去要引导去认证，而不是打开详情
  if (act.locked) {
    return Object.assign({}, act, {
      typeName: t.name,
      rowTitle: '同校成员专属组局',
      rowSub: '完成本校认证后即可查看',
      rowIcon: 'i-lock',
      rowTag: '需认证',
      rowTone: 'gray',
      rowValue: ''
    })
  }

  let statusText = '招募中'
  let tone = 'warning'
  if (act.status === 'matched') { statusText = '已成团'; tone = 'success' }
  else if (act.status === 'cancelled') { statusText = '已取消'; tone = 'gray' }
  else if (act.status === 'done') { statusText = '已结束'; tone = 'gray' }
  else if (act.startTime && act.startTime <= now) { statusText = '已开始'; tone = 'info' }

  const timeText = util.startLabel(act.startTime)
  return Object.assign({}, act, {
    typeName: t.name,
    rowTitle: act.title || '未命名组局',
    rowSub: (timeText ? timeText + ' · ' : '') + (act.location || '地点待定'),
    rowIcon: '',
    rowTag: statusText,
    rowTone: tone,
    // 名单进度是次级信息，走行尾的 value（--c-label-2），不抢标题的横排空间
    rowValue: need > 0 ? count + '/' + need + ' 人' : ''
  })
}

Page({
  data: {
    profile: null,
    scope: 'all',
    // chip-row 的入参形状：{ key, name, icon, cat }；cat 缺省时组件退回强调色
    types: [{ key: 'all', name: '全部', icon: 'i-sparkle', cat: '' }].concat(
      config.ACTIVITY_TYPES.map((t) => ({ key: t.key, name: t.name, icon: t.ico, cat: t.key }))
    ),
    activeType: 'all',
    keyword: '',
    focus: false,
    list: [],
    page: 0,
    hasMore: true,
    loading: false,
    refreshing: false,
    unread: 0,
    ready: false,
    loadError: false,
    navScrolled: false,
    // 底部安全区：--safe-b 必须写在 .page 根节点上，子元素的 calc() 才解析得到。
    // 安卓上 env(safe-area-inset-bottom) 恒为 0，所以只认 JS 取到的这个值。
    safeBottom: 0
  },

  onLoad() {
    this.setData({ safeBottom: insets.bottom() })
    // 未读数是跨页面共享状态，订阅 store 而不是每个页面各拉一次
    this._off = store.subscribe((s) => this.applyStore(s))
    // store 在模块求值时就已经拉过一次档案：订阅只会在**变化**时通知，
    // 所以这里必须再取一次当前值播种，否则首屏角标永远是 0
    this.applyStore(store.getState())
    this.boot()
  },

  applyStore(s) {
    if (!s) return
    this.setData({ unread: s.unread })
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setUnread(s.unread)
    }
  },

  onUnload() {
    // 不取消订阅的话，页面销毁后 store 通知仍会 setData 并报错
    if (this._off) this._off()
    this._off = null
  },

  onShow() {
    share.enableMenu()
    // 切回本页时同步 tabBar 高亮 + 刷新未读角标
    this.syncTabBar()
    store.refreshUnread()
  },

  syncTabBar() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setSelected(0)
    }
  },

  async boot() {
    // 档案统一走 store.ready（内部有 30s TTL + 并发去重），不再各自 ensureUser
    const s = await store.ready
    const profile = (s && s.profile) || store.getState().profile || null
    this.setData({ profile: profile })
    this.reload()
  },

  // 滚动超过一点距离才切换导航栏状态（bool 而不是连续值，避免频繁 setData）
  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  },

  // ====== 列表加载 ======
  async fetch(page, append) {
    if (this.data.loading) return
    this.setData({ loading: true, loadError: false })
    try {
      const scope = this.data.scope
      const profile = this.data.profile
      const r = await activity.listActivities({
        type: this.data.activeType === 'all' ? '' : this.data.activeType,
        keyword: this.data.keyword,
        scope: scope,
        school: scope === 'school' && profile ? profile.school : '',
        sort: 'soon',
        page: page
      })
      const list = (r.list || []).map(decorate)
      this.setData({
        list: append ? this.data.list.concat(list) : list,
        page: page,
        hasMore: !!r.hasMore,
        ready: true,
        loadError: false
      })
    } catch (e) {
      // 云端不可用时也要结束骨架屏状态，并明确区分「请求失败」与「没有数据」
      this.setData({ ready: true, loadError: true })
      appError.toast(e)
    } finally {
      this.setData({ loading: false, refreshing: false })
    }
  },

  reload() {
    this.setData({ ready: false })
    this.fetch(0, false)
  },

  onRefresh() {
    this.fetch(0, false)
  },

  onMore() {
    if (this.data.hasMore && !this.data.loading) this.fetch(this.data.page + 1, true)
  },

  // ====== 筛选与搜索 ======
  // 导航栏右侧那颗「全部 / 同校」：点一下切到另一边
  onScopeToggle() {
    this.setScope(this.data.scope === 'all' ? 'school' : 'all')
  },

  setScope(scope) {
    if (scope === 'school') {
      const p = this.data.profile
      if (!p || p.verifyStatus !== 'verified') {
        wx.showModal({
          title: '需要校园认证',
          content: '完成校园认证后，即可查看同校同学发布的组局',
          confirmText: '去认证',
          success: (res) => {
            if (res.confirm) wx.navigateTo({ url: '/pages/verify/verify' })
          }
        })
        return
      }
    }
    if (scope === this.data.scope) return
    this.setData({ scope })
    this.reload()
  },

  // chip-row 的 change 事件只带 key（点已选中的那颗不重复抛）
  onType(e) {
    const key = (e.detail && e.detail.key) || ''
    if (!key || key === this.data.activeType) return
    this.setData({ activeType: key })
    this.reload()
  },

  onKeyword(e) {
    this.setData({ keyword: e.detail.value })
  },

  onFocus() {
    this.setData({ focus: true })
  },

  onBlur() {
    this.setData({ focus: false })
  },

  onSearch() {
    this.reload()
  },

  onClearKeyword() {
    this.setData({ keyword: '' })
    this.reload()
  },

  // ====== 跳转 ======
  // list-item 的事件只带 index（行序号），页面自己查列表：
  // 锁定卡要引导去认证，不能直接打开详情
  goDetail(e) {
    const i = e.detail && e.detail.index
    const item = this.data.list[i]
    if (!item) return
    if (item.locked) {
      wx.navigateTo({ url: '/pages/verify/verify' })
      return
    }
    wx.navigateTo({ url: '/pages/detail/detail?id=' + item._id })
  },

  goPublish() {
    wx.navigateTo({ url: '/pages/publish/publish' })
  },

  goVerify() {
    wx.navigateTo({ url: '/pages/verify/verify' })
  },

  goMessages() {
    wx.navigateTo({ url: '/pages/messages/messages' })
  },

  // 转发给朋友
  onShareAppMessage() {
    return share.pageShare('校园组局，找人一起玩！', '/pages/home/home')
  },

  // 分享到朋友圈
  onShareTimeline() {
    return share.pageTimeline('校园组局，找人一起玩！', '')
  },

  // 收藏小程序：让用户从「微信 → 我 → 收藏」能回到这里
  onAddToFavorites() {
    return { title: '校园组局，找人一起玩', query: '', imageUrl: share.SHARE_IMG }
  }
})
