// 发布组局 · Apple 系 v4
//
// 架构约定（v4）：
//   · 业务调用一律走 services/，页面里不再出现 api.call 直调
//   · 档案统一 await store.ready（内部 30s TTL + 并发去重），不再各自 ensureUser
//   · 错误文案的唯一事实来源是 utils/error.js
const config = require('../../config')
const util = require('../../utils/util')
const insets = require('../../utils/insets')
// ⚠ /index 必须写全：打包器不做「目录 → index.js」兜底
const store = require('../../store/index')
const activity = require('../../services/activity')
// api 只剩 requestSubs（订阅授权的薄封装，不是业务调用）
const api = require('../../utils/api')
const error = require('../../utils/error')

const TWO_HOURS = 2 * 3600 * 1000

// 日期显示成「10月20日」而不是 ISO 串：两个 picker 并排时，
// 完整年份会把文字挤成省略号（picker 的 value 仍然用 ISO 串）
function dateLabel(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''))
  return m ? Number(m[2]) + '月' + Number(m[3]) + '日' : ''
}

// 人数下限/上限与服务端 schema 一致（2~20）
const NEED_MIN = 2
const NEED_MAX = 20

Page({
  data: {
    profile: null,
    verified: false,
    // 档案是否已经取回来。没有这一位的话，首帧 profile 还是 null，
    // wxml 的「未认证」引导会**闪一下**——已认证用户会看到
    // 「需要先完成校园认证」，这在弱网下非常刺眼。
    ready: false,
    safeBottom: 0,
    // 玩法格子不再带 c1/tint 这类渐变串：颜色由 WXML 上的 .cat-<key> 决定
    types: config.ACTIVITY_TYPES.map((t) => ({
      key: t.key,
      name: t.name,
      ico: t.ico
    })),
    selectedType: '',
    title: '',
    dateStr: '',
    dateText: '',
    timeStr: '',
    location: '',
    // 地图选点带回的坐标与完整地址（有坐标时服务端不再用文本去地理编码，位置更准）
    lng: 0,
    lat: 0,
    placeAddress: '',
    needNum: 4,
    needRange: [],
    needIndex: 2,
    costMode: 'free', // free | aa | fixed
    costIndex: 0,
    costAmount: '',
    visibility: 'public', // public | school（仅本校认证用户可见）
    visIndex: 0,
    desc: '',
    focusKey: '',
    submitting: false
  },

  onLoad() {
    // 底部安全区：安卓上安全区环境变量恒为 0，用 JS 取真实值注入 --safe-b
    const range = []
    for (let i = NEED_MIN; i <= NEED_MAX; i++) range.push(i + ' 人')
    this.setData({ needRange: range, safeBottom: insets.bottom() })
    this.init()
  },

  async init() {
    // 档案统一走 store.ready，不再 app.ensureUser(true)
    await store.ready
    const profile = store.getState().profile || null
    const verified = !!(profile && profile.verifyStatus === 'verified')
    if (verified) {
      const t = new Date(Date.now() + TWO_HOURS)
      const p = (n) => (n < 10 ? '0' + n : '' + n)
      this.setData({
        profile,
        verified,
        ready: true,
        dateStr: `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`,
        dateText: dateLabel(`${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`),
        timeStr: `${p(t.getHours())}:${p(t.getMinutes())}`
      })
    } else {
      this.setData({ profile, verified, ready: true })
    }
  },

  goVerify() {
    wx.navigateTo({ url: error.describe('NOT_VERIFIED').route })
  },

  pickType(e) {
    const key = e.currentTarget.dataset.key
    if (key === this.data.selectedType) return
    this.setData({ selectedType: key })
  },

  onDate(e) {
    this.setData({ dateStr: e.detail.value, dateText: dateLabel(e.detail.value) })
  },

  onTime(e) {
    this.setData({ timeStr: e.detail.value })
  },

  // 人数只有一个写入口（picker，2~20 全区间）。
  // 原来还有一行 chip-row 快捷值也调它 —— 两个控件并存既重复又容易让
  // needNum / needIndex 对不上，已删掉 chip-row。
  setNeed(n) {
    const v = Math.min(NEED_MAX, Math.max(NEED_MIN, Number(n) || NEED_MIN))
    if (v === this.data.needNum) return
    this.setData({ needNum: v, needIndex: v - NEED_MIN })
  },

  // picker 的 e.detail.value 是下标
  onNeed(e) {
    this.setNeed(Number(e.detail.value) + NEED_MIN)
  },

  onCost(e) {
    const mode = e.currentTarget.dataset.mode
    const index = Number(e.currentTarget.dataset.index) || 0
    this.setData({ costMode: mode, costIndex: index })
  },

  // 可见性：public 所有人可见 / school 仅本校认证用户可见
  onVisibility(e) {
    const vis = e.currentTarget.dataset.vis
    const index = Number(e.currentTarget.dataset.index) || 0
    this.setData({ visibility: vis === 'school' ? 'school' : 'public', visIndex: index })
  },

  onFocus(e) {
    this.setData({ focusKey: e.currentTarget.dataset.k || '' })
  },

  onBlur() {
    this.setData({ focusKey: '' })
  },

  onTitle(e) { this.setData({ title: e.detail.value }) },
  // 打开地图选点页；选完通过 eventChannel 回填，避免用户手打地址
  pickPlace() {
    if (this._picking) return
    this._picking = true
    wx.navigateTo({
      url: '/pages/place-picker/place-picker',
      events: {
        picked: (res) => {
          this._picking = false
          if (!res) return
          this.setData({
            location: res.location || '',
            lng: res.lng || 0,
            lat: res.lat || 0,
            placeAddress: res.address || ''
          })
        }
      },
      fail: () => { this._picking = false }
    })
  },

  onHide() {
    // 从选点页返回时 onShow 会先触发；这里清标记，避免用户取消后按钮失灵
    this._picking = false
    this.setData({ focusKey: '' })
  },
  onAmount(e) { this.setData({ costAmount: e.detail.value }) },
  onDesc(e) { this.setData({ desc: e.detail.value }) },

  async submit() {
    const d = this.data
    if (!d.selectedType) return wx.showToast({ title: '先选一个组局类型', icon: 'none' })
    if (!d.title.trim()) return wx.showToast({ title: '填写组局标题', icon: 'none' })
    if (!d.location.trim()) return wx.showToast({ title: '填写集合地点', icon: 'none' })
    const ts = util.dateTimeToTs(d.dateStr, d.timeStr)
    if (!ts || ts <= Date.now()) return wx.showToast({ title: '开始时间需晚于现在', icon: 'none' })
    if (d.costMode === 'fixed') {
      const amt = Number(d.costAmount)
      if (!amt || amt < 0) return wx.showToast({ title: '填写费用金额', icon: 'none' })
    }
    if (this.data.submitting) return

    // 提前征求订阅授权：成团后第一时间提醒发布者
    const accepted = await api.requestSubs([config.NOTICE_GROUP_TMPL])

    this.setData({ submitting: true })
    wx.showLoading({ title: '发布中…', mask: true })
    try {
      await activity.publishActivity({
        type: d.selectedType,
        title: d.title.trim(),
        desc: d.desc.trim(),
        location: d.location.trim(),
        lng: d.lng || 0,
        lat: d.lat || 0,
        startTime: ts,
        needNum: d.needNum,
        costMode: d.costMode,
        costAmount: d.costMode === 'fixed' ? Number(d.costAmount) : 0,
        visibility: d.visibility,
        subs: accepted
      })
      wx.hideLoading()
      wx.showToast({ title: '发布成功，等人来拼', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 900)
    } catch (e) {
      wx.hideLoading()
      // 文案与跳转目标都来自码表，页面不再自带一份「码 → 文案」映射
      const err = error.AppError.from(e)
      if (err.code === 'NOT_VERIFIED') {
        wx.showModal({
          title: err.text,
          content: err.hint,
          confirmText: '去认证',
          success: (r) => { if (r.confirm) wx.navigateTo({ url: err.route || error.describe('NOT_VERIFIED').route }) }
        })
      } else {
        error.toast(err)
      }
    } finally {
      this.setData({ submitting: false })
    }
  }
})
