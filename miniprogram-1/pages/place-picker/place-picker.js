// =============================================================
// 选集合地点：全屏地图 + 中心图钉
//
// 为什么自己做一页而不是 wx.chooseLocation：
//   chooseLocation 需要在公众平台「隐私保护指引」里额外声明 chooseLocation 并
//   在 app.json 的 requiredPrivateInfos 里登记，改配置要等后台生效；
//   而本项目已经有 getLocation 与高德逆地理（services/geo），
//   自己做一页能完全控制交互（拖动地图选中、图钉固定、名字可编辑）。
//
// 数据流：本页 confirm → eventChannel.emit('picked', {...}) → 发布页 setData
// =============================================================
const geo = require('../../services/geo')
const error = require('../../utils/error')
const insets = require('../../utils/insets')

const DEFAULT = { lng: 116.397, lat: 39.909 } // 兜底：天安门，定位失败时别让地图空白

Page({
  data: {
    lng: DEFAULT.lng,
    lat: DEFAULT.lat,
    scale: 16,
    markers: [],
    address: '',
    name: '',
    locHint: '',
    ready: false,
    safeBottom: 0
  },

  onLoad() {
    this.setData({ safeBottom: insets.bottom() })
    this.mapCtx = wx.createMapContext('ppMap', this)
    this.locate()
  },

  onUnload() {
    if (this._t) clearTimeout(this._t)
  },

  // ---------- 定位 ----------
  locate() {
    wx.getLocation({
      type: 'gcj02',
      success: (r) => {
        this.setData({ lng: r.longitude, lat: r.latitude, locHint: '' })
        this.markPoint(r.longitude, r.latitude)
      },
      fail: (e) => {
        // 定位失败也要能用：用兜底坐标，仍可拖地图选
        const msg = String((e && e.errMsg) || '')
        this.setData({
          locHint: /auth|deny|permission/i.test(msg) ? '没给定位权限，可以手动拖地图选' : '定位失败，可以手动拖地图选'
        })
        this.markPoint(DEFAULT.lng, DEFAULT.lat)
      }
    })
  },

  backToMe() {
    this.locate()
  },

  // ---------- 地图拖动 → 取中心点 → 逆地理 ----------
  onRegionChange(e) {
    if (!e || e.type !== 'end') return
    // 用户自己拖动/缩放结束才算选点；程序设置中心触发的 end 不重复请求
    if (this._settingCenter) return
    this.mapCtx.getCenterLocation({
      success: (r) => this.markPoint(r.longitude, r.latitude)
    })
  },

  // 记住当前选中的点，并（节流地）反查地址
  markPoint(lng, lat) {
    this._lng = lng
    this._lat = lat
    this.setData({ ready: !!(lng && lat) })
    if (this._t) clearTimeout(this._t)
    // 拖动时只发最后一次，避免刷爆高德配额
    this._t = setTimeout(() => this.lookup(lng, lat), 260)
  },

  async lookup(lng, lat) {
    this._seq = (this._seq || 0) + 1
    const seq = this._seq
    try {
      // 注意两层结构：services 层已解包 { ok, data }，而 regeo 的 data 又是
      // { hit: { address, province, city, district, township } }
      const r = await geo.regeocode({ lng, lat })
      if (seq !== this._seq) return // 过期响应丢掉
      const d = (r && r.hit) || r || {}
      const addr = d.address || ''
      const patch = { address: addr }
      // 用户没改过名字就跟着地址自动填，改过就不覆盖
      if (!this._nameTouched) patch.name = this.autoName(addr, d)
      this.setData(patch)
    } catch (e) {
      if (seq !== this._seq) return
      this.setData({ locHint: '地址解析失败，但你仍然可以用这个位置' })
    }
  },

  // 地址太长读不完整：取「区/街道 + 最后两段」，拼成一个人能看懂的名字
  autoName(addr, d) {
    if (!addr) return this.data.name
    const parts = addr.split(/[区县市省]/).filter(Boolean)
    const tail = parts.length ? parts[parts.length - 1] : addr
    return String(tail || addr).slice(0, 20)
  },

  onName(e) {
    this._nameTouched = true
    this.setData({ name: e.detail.value })
  },

  // ---------- 确认 ----------
  confirm() {
    if (!this.data.ready) return wx.showToast({ title: '先在地图上选个位置', icon: 'none' })
    const lng = this._lng || this.data.lng
    const lat = this._lat || this.data.lat
    const name = (this.data.name || '').trim() || this.data.address || '地图选点'
    const ch = this.getOpenerEventChannel && this.getOpenerEventChannel()
    if (ch && ch.emit) {
      ch.emit('picked', { location: name, lng: lng, lat: lat, address: this.data.address || '' })
    }
    wx.navigateBack()
  }
})
