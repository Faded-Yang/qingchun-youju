// ⚠ require 的目录路径必须写全 /index：开发者工具的打包器**不做**「目录 → index.js」
// 兜底（它只会在路径后补 .js 再查表），写成 '../../store' 运行时会抛
// module 'store.js' is not defined。
const store = require('../../store/index')
const chat = require('../../services/chat')
const error = require('../../utils/error')
const insets = require('../../utils/insets')
const share = require('../../utils/share')

const POLL_MS = 3000

// 消息没有 initial 字段（头像占位字），在这里算一次。
// 颜色不在这里拼：气泡配色全是 CSS 的事（我方 accent / 对方 fill）。
function decorate(m) {
  const x = Object.assign({}, m)
  x.initial = (m && m.nick ? m.nick : '同')[0]
  return x
}

// 禁言文案的唯一事实来源是 utils/error.js 的 BANNED；
// 服务端可能带回具体原因，拼成一句人话，页面不再自己写死文案。
function banText(banned) {
  const d = error.describe('BANNED')
  const base = d.text || '你被暂时禁言了'
  return banned && banned.reason ? base + '（' + banned.reason + '）' : base
}

Page({
  data: {
    actId: '',
    act: null,
    list: [],
    input: '',
    memberCount: 0,
    intoView: '',
    banned: null,
    banText: '',
    loading: true,
    // 进不去房间时的文案：code → 人话全部来自 utils/error.js
    errorText: '',
    errorHint: '',
    navScrolled: false,
    // 底部安全区：安卓上 CSS 的 env(safe-area-inset-bottom) 恒为 0，
    // 所以用 JS 取真实手势条高度，再通过页面根节点的 CSS 变量传给样式
    safeBottom: 0
  },

  onLoad(options) {
    this.setData({ actId: (options && options.id) || '', safeBottom: insets.bottom() })
    this.open()
  },

  onShow() {
    share.enableMenu()
    this.startPoll()
  },

  onHide() {
    this.stopPoll()
  },

  onUnload() {
    this.stopPoll()
  },

  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  },

  // 进房间：拿组局摘要 + 最近消息
  async open() {
    if (!this.data.actId) {
      const d = error.describe('BAD_PARAM')
      this.setData({ loading: false, errorText: d.text || '缺少组局参数', errorHint: d.hint })
      return
    }
    try {
      // 档案统一走 store.ready（内部 30s TTL + 并发去重），不再各自 app.ensureUser
      await store.ready
      const r = await chat.openRoom(this.data.actId)
      const list = (r.list || []).map(decorate)
      const banned = r.banned || null
      this.setData({
        act: r.act,
        list,
        memberCount: r.memberCount || 0,
        banned,
        banText: banned ? banText(banned) : '',
        loading: false,
        errorText: '',
        errorHint: ''
      })
      this.scrollToEnd()
      this._last = list.length ? list[list.length - 1].createdAt : 0
      this.startPoll()
    } catch (e) {
      // services 层已经把错误收敛成 AppError（带 code / text / hint），
      // 码表兜底再查一次 utils/error.js，保证任何 code 都有中文文案
      const d = error.describe(e && e.code)
      this.setData({
        loading: false,
        errorText: (e && e.text) || d.text || '加载失败',
        errorHint: (e && e.hint) || d.hint || ''
      })
    }
  },

  startPoll() {
    this.stopPoll()
    this._timer = setInterval(() => this.pull(), POLL_MS)
  },

  stopPoll() {
    if (this._timer) {
      clearInterval(this._timer)
      this._timer = null
    }
  },

  // 增量拉取
  async pull() {
    if (!this.data.actId || this._pulling) return
    this._pulling = true
    try {
      const r = await chat.pullMessages({ actId: this.data.actId, since: this._last || 0 })
      const incoming = (r.list || []).map(decorate)
      if (incoming.length) {
        const list = this.data.list.concat(incoming)
        this._last = incoming[incoming.length - 1].createdAt
        this.setData({ list })
        this.scrollToEnd()
      }
    } catch (e) {
      // 轮询失败静默重试，不打扰用户
    } finally {
      this._pulling = false
    }
  },

  scrollToEnd() {
    const list = this.data.list
    if (!list.length) return
    this.setData({ intoView: 'm' + list[list.length - 1]._id })
  },

  onInput(e) {
    this.setData({ input: e.detail.value })
  },

  async send() {
    const text = (this.data.input || '').trim()
    if (!text) return
    if (this.data.banned) {
      wx.showToast({ title: error.describe('BANNED').text || '你当前被禁言', icon: 'none' })
      return
    }
    if (this._sending) return
    this._sending = true
    this.setData({ input: '' })
    try {
      const r = await chat.sendMessage({ actId: this.data.actId, text })
      const msg = decorate(r.msg)
      const list = this.data.list.concat([msg])
      this._last = msg.createdAt
      this.setData({ list })
      this.scrollToEnd()
    } catch (e) {
      this.setData({ input: text })
      error.toast(e, '发送失败')
      // BANNED 分支保留：服务端可能在这条消息上判定禁言，
      // 重进房间把最新的禁言状态拿回来，让输入栏立刻置灰
      if (e && e.code === 'BANNED') this.open()
    } finally {
      this._sending = false
    }
  },

  goDetail() {
    if (!this.data.actId) return
    wx.navigateTo({ url: '/pages/detail/detail?id=' + this.data.actId })
  },

  onShareAppMessage() {
    const a = this.data.act || {}
    return share.pageShare(a.title || '组局群聊', '/pages/detail/detail?id=' + this.data.actId)
  },

  // 朋友圈分享注意用 query（'id=xxx'），不是 path
  onShareTimeline() {
    const a = this.data.act || {}
    return share.pageTimeline(a.title || '组局群聊', 'id=' + this.data.actId)
  }
})
