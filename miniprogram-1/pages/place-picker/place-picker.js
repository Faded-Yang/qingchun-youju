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
    // 两件事并行：逆地理拿完整地址、周边 POI 拿「这是个什么地方」的名字
    const [rg, poi] = await Promise.all([
      geo.regeocode({ lng, lat }).catch(() => null),
      geo.poiAround({ lng, lat, radius: 80 }).catch(() => null)
    ])
    if (seq !== this._seq) return // 过期响应丢掉

    // regeo 的 data 是 { hit: {...} }（services 层已经解包过一层）
    const d = (rg && rg.hit) || {}
    const addr = d.address || ''
    const patch = { address: addr, locHint: '' }

    // 默认名字优先级：最近的 POI 名 > 从地址里截一个短名。
    // 不能直接用「按 区/县/镇 切分取最后一段」——高德地址里常带「(丰台校区)」这种括号，
    // 「校区」的「区」会被当成行政词，切出来只剩一个右括号（真机 bug）。
    if (!this._nameTouched) {
      const list = (poi && poi.list) || []
      const near = list.filter((p) => p.name && (!p.distance || p.distance <= 120))[0]
      patch.name = (near && near.name) || this.fallbackName(addr) || ''
    }
    this.setData(patch)
  },

  // 没有 POI 时的兜底：去掉括号补充，再取最后一个行政词之后的部分
  fallbackName(addr) {
    let s = String(addr || '').trim()
    if (!s) return ''
    s = s.replace(/[（(][^（()）]{0,30}[)）]/g, '')
    const keys = ['街道', '自治区', '省', '市', '区', '县', '旗', '镇', '乡']
    let idx = -1
    for (let i = 0; i < keys.length; i++) {
      const at = s.lastIndexOf(keys[i])
      if (at >= 0 && at + keys[i].length > idx) idx = at + keys[i].length
    }
    let tail = idx >= 0 ? s.slice(idx) : s
    tail = tail.replace(/^[\s（）()·,，、\-]+/, '').replace(/[\s（）()·,，、\-]+$/, '')
    if (tail.length < 2) tail = s.replace(/^[\s（）()·,，、\-]+|[\s（）()·,，、\-]+$/g, '')
    return tail.slice(0, 20)
  },

  onName(e) {
    this._nameTouched = true
    this.setData({ name: e.detail.value })
  },

  // ---------- 微信官方选点 ----------
  // wx.chooseLocation：打开微信地图，用户点选后返回经纬度 + 名称 + 地址
  pickByWxMap() {
    if (typeof wx.chooseLocation !== 'function') return
    wx.chooseLocation({
      success: (res) => {
        this._lng = res.longitude
        this._lat = res.latitude
        this._nameTouched = true
        this.setData({ address: res.address || '', name: res.name || '', ready: true })
      },
      fail: () => wx.showToast({ title: '微信地图选点暂不可用，可拖动地图选', icon: 'none' })
    })
  },

  // wx.choosePoi：打开 POI 列表，适合选「体育馆 / 商场 / 门店」这类有名字的地点
  pickByPoi() {
    if (typeof wx.choosePoi !== 'function') return
    wx.choosePoi({
      success: (res) => {
        this._lng = res.longitude
        this._lat = res.latitude
        this._nameTouched = true
        this.setData({ address: res.address || '', name: res.name || '', ready: true })
      },
      fail: () => wx.showToast({ title: '地标选择暂不可用，可拖动地图选', icon: 'none' })
    })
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
