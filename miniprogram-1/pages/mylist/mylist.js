// ⚠ require 的目录路径必须写全 /index：打包器不做「目录 → index.js」兜底，
// 写成 '../../store' 运行时会抛 module 'store.js' is not defined。
const store = require('../../store/index')
const activity = require('../../services/activity')
const error = require('../../utils/error')
const util = require('../../utils/util')
const insets = require('../../utils/insets')

const EMPTY = {
  publish: {
    icon: 'i-doc',
    title: '还没有发布过组局',
    desc: '发布后报名、成团等动态都会汇总在这里',
    btn: '去发布一个'
  },
  join: {
    icon: 'i-people',
    title: '还没有报名过组局',
    desc: '看到感兴趣的组局就报名吧，动态都会汇总在这里',
    btn: '去逛逛'
  }
}

// 行数据装饰（口径与 home / nearby 一致）：
// 颜色不在这里拼 —— 分类色走 list-item 的 cat="<key>"（.cat-<key> 给出的
// tint 底 + 实色图标），状态色走 tagTone 的语义名，组件负责映射到设计系统。
function decorate(act) {
  const count = act.count != null ? act.count : (act.participants || []).length
  const need = Number(act.needNum) || 0
  const now = Date.now()

  let statusText = '招募中'
  let tone = 'warning'
  if (act.status === 'matched') { statusText = '已成团'; tone = 'success' }
  else if (act.status === 'cancelled') { statusText = '已取消'; tone = 'gray' }
  else if (act.status === 'done') { statusText = '已结束'; tone = 'gray' }
  // 「已开始」是中性/过去态，用灰色；蓝色留给真正需要动作的提示
  // （原来一屏全是蓝标签，反而看不出哪个要处理）
  else if (act.startTime && act.startTime <= now) { statusText = '已开始'; tone = 'gray' }

  return Object.assign({}, act, {
    rowTitle: act.title || '未命名组局',
    // 封面行只有「一行描述」的位置，而且行尾还要放状态胶囊：
    // 实机截图确认时间 + 地点 + 席位 + 胶囊 + 箭头会挤到标题只剩 6 个字，
    // 所以这里收敛成「时间 · 席位」—— 地点是详情页的信息，标题里通常也带。
    rowSub: (util.startLabel(act.startTime) || '时间待定') + ' · ' + (need > 0 ? count + '/' + need + ' 人' : '人数待定'),
    rowTag: statusText,
    rowTone: tone
  })
}

Page({
  data: {
    kind: 'publish',
    list: [],
    page: 0,
    hasMore: true,
    loading: false,
    refreshing: false,
    ready: false,
    navScrolled: false,
    empty: EMPTY.publish,
    // 底部安全区：安卓上 env(safe-area-inset-bottom) 恒为 0，只认 JS 取到的值
    safeBottom: 0
  },

  _seq: 0,

  onLoad(options) {
    this.setData({ safeBottom: insets.bottom() })
    if (options && options.kind === 'join') this.applyKind('join')
  },

  async onShow() {
    // 取档案统一走 store.ready（内部 30s TTL + 并发去重），不再各页 app.ensureUser。
    // 只等一次：本页不是 tabBar 页，onShow 每次返回都会触发，重复 await 只是空转。
    if (!this._ready) {
      this._ready = true
      await store.ready
    }
    this.reload()
  },

  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  },

  applyKind(kind) {
    // 切换页签时废弃在途请求，避免旧数据串台
    this._seq++
    this.setData({
      kind,
      empty: EMPTY[kind],
      list: [],
      page: 0,
      hasMore: true,
      loading: false,
      refreshing: false,
      ready: false
    })
  },

  onKind(e) {
    const kind = e.currentTarget.dataset.kind
    if (kind === this.data.kind) return
    this.applyKind(kind)
    this.reload()
  },

  async fetch(page, append) {
    if (this.data.loading) return
    const seq = this._seq
    const kind = this.data.kind
    this.setData({ loading: true })
    try {
      const r = await activity.myActivities({ kind, page })
      if (seq !== this._seq) return // 已切换页签，丢弃过期结果
      const list = (r.list || []).map(decorate)
      this.setData({
        list: append ? this.data.list.concat(list) : list,
        page,
        hasMore: !!r.hasMore,
        ready: true
      })
    } catch (e) {
      // 云端不可用时也要结束骨架屏状态，走空状态而不是一直转圈
      if (seq === this._seq) {
        this.setData({ ready: true })
        error.toast(e)
      }
    } finally {
      if (seq === this._seq) this.setData({ loading: false, refreshing: false })
    }
  },

  reload() {
    this.fetch(0, false)
  },

  onRefresh() {
    this.setData({ refreshing: true })
    this.fetch(0, false)
  },

  onMore() {
    if (this.data.hasMore && !this.data.loading) this.fetch(this.data.page + 1, true)
  },

  // list-item 的事件只带 index（行序号），页面自己查列表
  goDetail(e) {
    const i = e.detail && e.detail.index
    const item = this.data.list[i]
    if (!item) return
    wx.navigateTo({ url: '/pages/detail/detail?id=' + item._id })
  },

  emptyAction() {
    if (this.data.kind === 'publish') {
      wx.navigateTo({ url: '/pages/publish/publish' })
    } else {
      wx.switchTab({ url: '/pages/home/home' })
    }
  }
})
