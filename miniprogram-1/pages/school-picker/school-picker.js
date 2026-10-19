// ⚠ store / services 的引用路径都要写全（'../../store/index'）：
// 打包器不做「目录 → index.js」兜底，只会在路径后补 .js，写成 '../../store'
// 运行时会抛 module 'store.js' is not defined。
const store = require('../../store/index')
const user = require('../../services/user')
const schools = require('../../data/schools')
const insets = require('../../utils/insets')

const RECOMMEND_LIMIT = 24

Page({
  data: {
    keyword: '',
    results: [],
    searching: false,
    mine: null,        // 当前已选/已认证的学校
    circles: [],       // 已有圈子的学校（含人数，来自云端）
    doneMap: {},       // 已认证过的学校 → 'ok' | 'wait'
    safeBottom: 0,
    navScrolled: false
  },

  onLoad() {
    // 底部安全区：安卓上 env() 恒为 0，统一由 utils/insets.js 注入
    this.setData({ safeBottom: insets.bottom() })
    this.init()
  },

  async init() {
    // 档案统一走 store.ready（永不 reject）；不再 app.getProfile()
    await store.ready
    const profile = store.getState().profile
    const mineName = (profile && profile.school) || ''
    const mine = mineName ? (schools.byName(mineName) || { name: mineName, city: '', tag: '' }) : null
    const doneMap = this.buildDoneMap(profile)
    this._doneMap = doneMap
    this.setData({
      mine: mine,
      doneMap: doneMap,
      results: this.decorate(schools.search('').slice(0, RECOMMEND_LIMIT), doneMap)
    })
    this.loadCircles()
  },

  // 已经认证过的学校：列表里打勾，避免用户重复认证同一所
  buildDoneMap(profile) {
    const map = {}
    const list = (profile && profile.verifications) || []
    list.forEach((v) => {
      if (v && v.school) map[v.school] = v.status === 'verified' ? 'ok' : 'wait'
    })
    // 老数据兜底：没有 verifications 数组时用扁平字段
    const st = (profile && profile.verifyStatus) || 'none'
    if (!list.length && profile && profile.school && st !== 'none') {
      map[profile.school] = st === 'verified' ? 'ok' : 'wait'
    }
    return map
  },

  // 把「认证状态 / 副标题」在 JS 里算好，wxml 只负责摆放（不再写嵌套三元）
  decorate(list, map) {
    const m = map || {}
    return list.map((s) => {
      const st = m[s.name]
      return Object.assign({}, s, {
        sub: s.city ? (s.tag ? s.city + ' · ' + s.tag : s.city) : (s.tag || ''),
        doneText: st === 'ok' ? '已认证' : (st === 'wait' ? '审核中' : ''),
        doneTone: st === 'ok' ? 'success' : 'warning',
        // 已经认证过的行不再给箭头 —— 箭头意味着「还能选中」
        arrow: !st
      })
    })
  },

  // 已有圈子的学校：拿不到就静默跳过，不影响选择学校
  async loadCircles() {
    try {
      const r = await user.schoolCircles(8)
      const list = (r && r.list) || []
      this.setData({
        circles: list.map((c) => ({ school: c.school, sub: (c.users || 0) + ' 人已加入' }))
      })
    } catch (e) {
      this.setData({ circles: [] })
    }
  },

  onInput(e) {
    const keyword = e.detail.value
    const kw = keyword.trim()
    this.setData({
      keyword: keyword,
      searching: !!kw,
      results: this.decorate(schools.search(kw).slice(0, kw ? 40 : RECOMMEND_LIMIT), this._doneMap)
    })
  },

  clearKeyword() {
    this.setData({
      keyword: '',
      searching: false,
      results: this.decorate(schools.search('').slice(0, RECOMMEND_LIMIT), this._doneMap)
    })
  },

  // 选中一所学校：回调给上一个页面（认证表单 / 认证页 / 资料页）
  //
  // 这里有一个坑（实机反馈「选完学校没反应」的真因）：
  // 上一个页面如果在自己接管跳转（例如认证页的「添加认证」选完学校要直接进表单），
  // 它会在 onSchoolPicked 里 navigateTo 新页面；紧接着我们再 wx.navigateBack()，
  // 就会把刚 push 上去的页面**又弹掉**，用户看到的就是「点了没反应」。
  // 所以约定：onSchoolPicked 返回 true = 上一个页面已经自己处理了导航，这里不要再返回。
  pick(e) {
    const name = e.currentTarget.dataset.name
    if (!name) return
    const s = schools.byName(name) || { name: name, city: '', tag: '' }
    const pages = getCurrentPages()
    const prev = pages.length > 1 ? pages[pages.length - 2] : null
    if (prev && typeof prev.onSchoolPicked === 'function') {
      const handled = prev.onSchoolPicked(s)
      if (handled === true) return
    }
    wx.navigateBack()
  },

  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  }
})
