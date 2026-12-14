// 组局详情 · Apple 系 v4
//
// 架构约定（v4）：
//   · 业务调用一律走 services/，页面里不再出现 api.call 直调
//   · 档案统一 await store.ready（内部 30s TTL + 并发去重），不再各自 ensureUser
//   · 错误文案的唯一事实来源是 utils/error.js，页面只决定「怎么展示」
const config = require('../../config')
const util = require('../../utils/util')
const share = require('../../utils/share')
const insets = require('../../utils/insets')
// ⚠ /index 必须写全：打包器不做「目录 → index.js」兜底，写 require('../../store')
//    运行时会抛 module "store.js" is not defined
const store = require('../../store/index')
const activity = require('../../services/activity')
// api 只剩 requestSubs（订阅授权是 wx.requestSubscribeMessage 的薄封装，不是业务调用）
const api = require('../../utils/api')
const error = require('../../utils/error')

Page({
  data: {
    id: '',
    safeBottom: 0,
    loading: true,
    activity: null,
    mine: false,
    joined: false,
    profile: null,
    typeName: '',
    typeIco: '',
    ownerChar: '',
    timeText: '',
    costText: '',
    count: 0,
    seatRatio: '0',
    statusText: '',
    statusCls: 'tag-orange',
    members: [],
    emptySeats: 0,
    hasGeo: false,
    lng: 0,
    lat: 0,
    mapMarker: [],
    canChat: false,
    canLeave: false,
    canCancel: false,
    singlePage: false,
    navScrolled: false,
    // 实时位置（startLocationUpdate + onLocationChange）
    liveOn: false,
    liveText: ''
  },

  onLoad(options) {
    // 场景值 1154 = 朋友圈单页模式：该模式下页面能力受限（不能跳转 tabBar 页等），
    // 所以只做只读展示，底部操作栏换成引导文案，由微信自带的「前往小程序」入口承接。
    const scene = Number(options.scene) || 0
    const id = options.id || ''
    // 底部安全区：安卓上安全区环境变量恒为 0，用 JS 取真实值注入 --safe-b
    this.setData({ id: id, singlePage: scene === 1154, safeBottom: insets.bottom() })
    // 分享链接可能被截断导致没有 id；这时必须清掉 loading，
    // 否则页面会一直停在骨架屏上（分享功能上线后这条路径真的会被走到）
    if (!id) this.setData({ loading: false })
  },

  onShow() {
    share.enableMenu()
    if (this.data.id) this.load()
  },

  // 页面离开就停掉定位，不留后台常驻（审核也看这一点）
  onHide() {
    this.stopLive()
  },

  onUnload() {
    this.stopLive()
  },

  // ---------- 实时位置：我离集合点还有多远 ----------
  // 用 startLocationUpdate + onLocationChange 做前台持续定位：
  // 只在本页可见、用户手动开启时运行，离开页面立即停止。坐标不上传服务端。
  toggleLive() {
    if (this.data.liveOn) return this.stopLive()
    if (!wx.startLocationUpdate || !wx.onLocationChange) {
      return wx.showToast({ title: '当前微信版本不支持实时位置', icon: 'none' })
    }
    wx.startLocationUpdate({
      success: () => {
        this.setData({ liveOn: true, liveText: '正在获取你的位置…' })
        this._onLoc = (res) => this.updateLiveDist(res.latitude, res.longitude)
        wx.onLocationChange(this._onLoc)
        wx.getLocation({
          type: 'gcj02',
          success: (r) => this.updateLiveDist(r.latitude, r.longitude)
        })
      },
      fail: (e) => {
        const msg = String((e && e.errMsg) || '')
        wx.showToast({ title: /auth|deny/i.test(msg) ? '没给定位权限' : '实时位置暂不可用', icon: 'none' })
      }
    })
  },

  stopLive() {
    if (this._onLoc && wx.offLocationChange) wx.offLocationChange(this._onLoc)
    this._onLoc = null
    if (this.data.liveOn && wx.stopLocationUpdate) wx.stopLocationUpdate({})
    if (this.data.liveOn) this.setData({ liveOn: false, liveText: '' })
  },

  updateLiveDist(la, ln) {
    const lat = Number(this.data.lat)
    const lng = Number(this.data.lng)
    if (!la || !ln || !lat || !lng) return
    const d = this.distanceMeters(ln, la, lng, lat)
    let text
    if (d < 80) text = '已到达集合点附近（约 ' + Math.round(d) + ' 米）'
    else if (d < 1000) text = '距集合点约 ' + Math.round(d) + ' 米，步行 ' + Math.max(1, Math.round(d / 75)) + ' 分钟'
    else text = '距集合点约 ' + (d / 1000).toFixed(1) + ' 公里'
    if (text !== this.data.liveText) this.setData({ liveText: text })
  },

  // Haversine：两点间直线距离（米）
  distanceMeters(lng1, lat1, lng2, lat2) {
    const R = 6371000
    const rad = (v) => (v * Math.PI) / 180
    const dLat = rad(lat2 - lat1)
    const dLng = rad(lng2 - lng1)
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  },

  async load() {
    if (!this.data.id) return
    this.setData({ loading: true })
    try {
      const s = await store.ready
      const profile = (s && s.profile) || store.getState().profile || null
      const r = await activity.getActivityDetail(this.data.id)
      this.decorate(r, profile)
    } catch (e) {
      this.setData({ loading: false })
      const err = error.AppError.from(e)
      if (err.code === 'NOT_FOUND') {
        wx.showModal({
          title: '提示',
          content: err.text,
          showCancel: false,
          success: () => wx.navigateBack()
        })
      } else {
        error.toast(err)
      }
    }
  },

  decorate(r, profile) {
    const act = r.activity
    const t = util.typeMeta(act.type)
    const count = act.count != null ? act.count : (act.participants ? act.participants.length : 0)
    const now = Date.now()
    const mine = r.mine
    const joined = r.joined

    let statusText = '招募中'
    let statusCls = 'tag-orange'
    if (act.status === 'matched') { statusText = '已满员 · 组队成功'; statusCls = 'tag-green' }
    else if (act.status === 'cancelled') { statusText = '已取消'; statusCls = 'tag-gray' }
    else if (act.status === 'done') { statusText = '已结束'; statusCls = 'tag-gray' }
    // 中性/过去态用灰，蓝色留给真正需要动作的提示（与列表页同一口径）
  else if (act.startTime <= now) { statusText = '已开始'; statusCls = 'tag-gray' }

    const costText = act.cost && act.cost.mode === 'aa' ? '费用 AA 均摊'
      : act.cost && act.cost.mode === 'fixed' ? `费用 ¥${act.cost.amount || 0} / 人`
      : '免费'

    const owner = act.owner || {}
    const members = [{ openid: owner.openid, nick: owner.nick, avatar: owner.avatar, school: owner.school, role: '发起人' }].concat(
      (act.participants || []).map((p) => Object.assign({ role: '' }, p))
    )
    const emptySeats = Math.max(0, act.needNum - count)
    const recruiting = act.status === 'recruiting' && act.startTime > now

    let ratio = act.needNum > 0 ? count / act.needNum : 0
    if (count > 0) ratio = Math.max(0.05, ratio)
    ratio = Math.min(1, ratio)

    this.setData({
      loading: false,
      activity: act,
      mine,
      joined,
      profile,
      typeName: t.name,
      typeIco: t.ico,
      ownerChar: String(owner.nick || '?').slice(0, 1),
      timeText: util.startLabel(act.startTime),
      costText,
      count,
      seatRatio: ratio.toFixed(3),
      statusText,
      statusCls,
      members,
      emptySeats,
      hasGeo: !!(Number(act.lng) && Number(act.lat)),
      lng: Number(act.lng) || 0,
      lat: Number(act.lat) || 0,
      // 原生地图气泡只吃字面量色值，取不到 CSS 变量。v4 里 **不传 color / bgColor**：
      // 走系统默认的白底黑字，正好就是 Apple 的浅色气泡，于是不必再引一份 M3 色值镜像
      // （顺带把 borderRadius 也去掉 —— 全宽直角是这个体系的默认，气泡也保持直角）。
      mapMarker: Number(act.lng) && Number(act.lat)
        ? [{
            id: 1,
            latitude: Number(act.lat),
            longitude: Number(act.lng),
            iconPath: '/images/pins/pin-' + (config.TYPE_MAP[act.type] ? act.type : 'default') + '.png',
            width: 36,
            height: 36,
            anchor: { x: 0.5, y: 0.5 },
            callout: {
              content: act.location,
              display: 'ALWAYS',
              textAlign: 'center'
            }
          }]
        : [],
      canChat: mine || joined,
      canLeave: joined && act.status !== 'cancelled' && act.status !== 'done' && act.startTime > now,
      canCancel: mine && act.status !== 'cancelled' && act.status !== 'done'
    })
  },

  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  },

  // 打开组局群聊（只有发起人和已报名的同学能进）
  goChat() {
    if (!this.data.canChat) return
    wx.navigateTo({ url: '/pages/chat/chat?id=' + this.data.id })
  },

  // 打开微信内置地图，可一键跳到第三方地图 App 导航
  openLocation() {
    if (!this.data.hasGeo) return
    wx.openLocation({
      latitude: this.data.lat,
      longitude: this.data.lng,
      name: (this.data.activity && this.data.activity.title) || '组局地点',
      address: (this.data.activity && this.data.activity.location) || '',
      scale: 17
    })
  },

  // ========== 报名 ==========
  async join() {
    const d = this.data
    if (!d.profile || d.profile.verifyStatus !== 'verified') {
      // 文案/跳转目标都来自码表，不在这里再写一遍「完成校园认证后即可报名」
      const info = error.describe('NOT_VERIFIED')
      wx.showModal({
        title: info.text,
        content: info.hint,
        confirmText: '去认证',
        success: (res) => { if (res.confirm) wx.navigateTo({ url: info.route }) }
      })
      return
    }
    // 直接按钮点击时征求订阅授权（成团通知 / 报名结果）
    const accepted = await api.requestSubs([config.NOTICE_GROUP_TMPL, config.NOTICE_JOIN_TMPL])
    wx.showLoading({ title: '报名中…', mask: true })
    try {
      const res = await activity.joinActivity({ id: d.id, subs: accepted })
      wx.hideLoading()
      if (res.matched) {
        wx.showModal({
          title: '组队成功',
          content: '你是最后一个加入的同学，组局已满员成团，大家都已收到通知，记得按时到场哦！',
          showCancel: false,
          confirmText: '太棒了',
          success: () => this.load()
        })
      } else {
        wx.showToast({ title: '报名成功', icon: 'success' })
        this.load()
      }
    } catch (e) {
      wx.hideLoading()
      error.toast(e, '报名失败')
      this.load()
    }
  },

  // ========== 退出 ==========
  leave() {
    wx.showModal({
      title: '退出组局',
      content: '确定要退出这个组局吗？退出后名额将重新开放',
      success: async (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '操作中…', mask: true })
        try {
          await activity.leaveActivity(this.data.id)
          wx.hideLoading()
          wx.showToast({ title: '已退出', icon: 'success' })
          this.load()
        } catch (e) {
          wx.hideLoading()
          error.toast(e)
        }
      }
    })
  },

  // ========== 取消组局 ==========
  cancel() {
    wx.showModal({
      title: '取消组局',
      content: '取消后所有已报名同学都会收到通知，确定取消吗？',
      success: async (res) => {
        if (!res.confirm) return
        wx.showLoading({ title: '取消中…', mask: true })
        try {
          await activity.cancelActivity({ id: this.data.id })
          wx.hideLoading()
          wx.showToast({ title: '已取消', icon: 'success' })
          this.load()
        } catch (e) {
          wx.hideLoading()
          error.toast(e)
        }
      }
    })
  },

  goHome() {
    wx.switchTab({ url: '/pages/home/home' })
  },

  // 转发给朋友
  onShareAppMessage() {
    const a = this.data.activity || {}
    return share.pageShare(
      share.activityTitle(a, this.data.typeName, this.data.count),
      '/pages/detail/detail?id=' + this.data.id
    )
  },

  // 分享到朋友圈（注意返回的是 query 不是 path）
  onShareTimeline() {
    const a = this.data.activity || {}
    return share.pageTimeline(
      share.activityTitle(a, this.data.typeName, this.data.count),
      'id=' + this.data.id
    )
  },

  // 收藏：用户能从「我的 - 收藏」回到这个组局
  onAddToFavorites() {
    const a = this.data.activity || {}
    return {
      title: a.title || '校园组局',
      query: 'id=' + this.data.id,
      imageUrl: share.SHARE_IMG
    }
  }
})
