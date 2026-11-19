// ⚠ store 是目录：小程序运行时**不解析**目录下的 index.js，
// 必须把 /index 写全（require('../../store') 会报 module 'store.js' is not defined）
const store = require('../../store/index')
const geo = require('../../services/geo')
const config = require('../../config')
const util = require('../../utils/util')
const share = require('../../utils/share')
const insets = require('../../utils/insets')
const pc = require('../../utils/platform-color')
const AppError = require('../../utils/error').AppError

// 定位拿不到时的兜底中心（天安门），保证地图永远有东西可看
const FALLBACK = { lng: 116.397499, lat: 39.908722 }

const RADIUS_OPTIONS = [
  { v: 1000, t: '1km' },
  { v: 3000, t: '3km' },
  { v: 5000, t: '5km' },
  { v: 10000, t: '10km' },
  // 模糊定位是城市级，需要更大的范围才找得到东西
  { v: 30000, t: '30km' },
  { v: 50000, t: '50km' }
]

function fmtDist(m) {
  const n = Number(m) || 0
  if (n < 1000) return Math.round(n / 10) * 10 + 'm'
  return (n / 1000).toFixed(1) + 'km'
}

Page({
  data: {
    center: { lng: FALLBACK.lng, lat: FALLBACK.lat },
    scale: 14,
    located: false,      // 是否拿到真实定位
    locationText: '',    // 「你在 XX 附近」
    locHint: '',         // 没能定位的具体原因（人话）
    locNotice: '',       // 原因 + 我们改用了什么兜底，显示在抽屉头部
    radius: 5000,
    radiusOptions: RADIUS_OPTIONS,
    list: [],
    markers: [],
    activeId: '',
    sheetOpen: true,
    // 抽屉的像素位移：0 = 展开，sheetMax = 收起（只露头部）。
    // 用像素而不是 class 切换，是为了让手指拖动时能跟手；松手再吸附到两端。
    sheetOffset: 0,
    sheetMax: 254,

    // 拖动中的临时位移（和 sheetOffset 分开，松手才落正式值）
    dragging: false,
    dragOffset: 0,
    mapMoved: false,
    loading: true,
    hint: '',            // 空状态/错误提示
    // 底部安全区：--safe-b 写在 .page 根节点上，三处 bottom 的 calc() 都靠它，
    // 安卓上 env(safe-area-inset-bottom) 恒为 0，不能退回 env()
    safeBottom: 0
  },

  onLoad() {
    // 抽屉两个高度常量必须和 nearby.wxss 对齐：--sheet-h(640rpx) / --head-h(132rpx)。
    // JS 读不到 CSS 变量，只能镜像一份；改 wxss 时这里一起改。
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const rpx2px = info.windowWidth / 750
    this.setData({
      safeBottom: insets.bottom(),
      sheetMax: Math.round((640 - 132) * rpx2px)
    })
    this.mapCtx = wx.createMapContext('nbMap', this)
  },

  onShow() {
    share.enableMenu()
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setSelected(1)
    }
    if (!this._booted) {
      this._booted = true
      this.boot()
    }
  },

  async boot() {
    // 档案统一走 store.ready（内部有 30s TTL + 并发去重），不再各自 ensureUser
    await store.ready
    this.locate()
  },

  // ---------- 定位：真实定位 > 学校位置 > 默认城市 ----------
  async locate() {
    this.setData({ loading: true, hint: '', locNotice: '' })

    try {
      const pos = await this.getLocation()
      if (pos.fuzzy) {
        // 模糊定位是城市级：只当地图中心，不画「你的位置」小圆点（那是错的），
        // 同时把范围放大到 50km —— 否则以城市中心为圆心 5km 内可能什么都没有。
        this.setData({
          center: { lng: pos.lng, lat: pos.lat },
          located: false,
          scale: 11,
          radius: 50000,
          locationText: '模糊定位 · 城市级',
          locNotice: '当前只能获取模糊位置（城市级），已把范围放到 50km 展示你所在城市的组局'
        })
      } else {
        this.setData({
          center: { lng: pos.lng, lat: pos.lat },
          located: true,
          scale: 14,
          locationText: '',
          locNotice: '',
          locHint: ''
        })
      }
      this.loadList()
      if (!pos.fuzzy) this.regeoHint(pos)
      return
    } catch (e) {
      // 记下失败原因：用户拒绝 / 接口权限没开通 / 系统定位没开，
      // 这三种情况用户要做的事完全不同，不能只说一句「定位失败」
      this._locErr = String((e && (e.errMsg || e.message)) || '')
      this.setData({ locHint: this.locReason(this._locErr) })
    }

    const profile = store.getState().profile
    const school = profile && profile.school
    if (school) {
      try {
        const r = await geo.geocode({ address: school })
        if (r.hit && r.hit.lng) {
          this.setData({
            center: { lng: r.hit.lng, lat: r.hit.lat },
            located: false,
            locationText: school + ' 附近',
            locNotice: this.data.locHint + '，已按你所在的 ' + school + ' 展示'
          })
          this.loadList()
          return
        }
      } catch (e) {
        // 忽略，继续兜底
      }
    }

    this.setData({
      located: false,
      locationText: '未获取到定位，已按默认城市展示',
      locNotice: this.data.locHint + '，已按默认城市展示'
    })
    this.loadList()
  },

  // 把微信返回的错误翻译成「用户该怎么办」。
  // 顺序很重要：微信的原始 errMsg 常常同时命中多个关键词
  // （比如 system permission denied 既含 system 又含 permission），
  // 所以具体的判定要排在笼统的前面。
  locReason(errMsg) {
    const s = String(errMsg || '')
    if (/privacy|agreement|agree|隐私协议/i.test(s)) return '需要先同意隐私协议才能定位'
    if (/requiredPrivateInfos|declare|未声明/i.test(s)) return '小程序还没声明定位接口（开发配置问题）'
    if (/system permission denied|系统权限/i.test(s)) return '微信没有系统定位权限，请在手机设置里允许微信使用定位'
    if (/LOCATIONSWITCHOFF|loca[^ ]*(close|off)|定位服务.*(关闭|未开)/i.test(s)) return '手机系统的定位服务没打开'
    if (/auth|deny|authorize|scope|拒绝/i.test(s)) return '你拒绝了定位授权，可在右上角「···」→ 设置里打开'
    if (/permission|接口|未开通|apiforbid|forbidden/i.test(s)) return '小程序的定位接口权限还没开通（要在公众平台申请）'
    return '没能获取到你的位置'
  },

  retryLocate() {
    this.setData({ locNotice: '', locHint: '' })
    this.locate()
  },

  // 定位：精确位置（声明中）> 模糊位置（待公众平台批准）> 学校位置 > 默认城市
  //
  // 当前状态说明（重要）：
  //   app.json 的 requiredPrivateInfos 里声明的是 getLocation（精确），
  //   因为 getFuzzyLocation 还没通过公众平台的接口审核 —— 实测直接声明它会被
  //   上传接口拒绝（-80424 [getFuzzyLocation] is not authorized）。
  //   而微信规定这两个在 requiredPrivateInfos 里【互斥】，不能同时声明。
  //
  //   ⚠️ 等模糊定位批下来之后，切换只需两步：
  //     ① app.json: ["getLocation"] → ["getFuzzyLocation"]
  //     ② 下面 precise() 那段的调用换成 wx.getFuzzyLocation({ type: 'wgs84', ... })
  //   页面逻辑不用动：locate() 里已经按 fuzzy 标志分好了两套展示
  //   （模糊时不画用户圆点、缩放 11 级、半径自动放到 50km）。
  //
  // 坐标说明：getLocation 用 gcj02（火星坐标，高德同为这套，可直接用）；
  // getFuzzyLocation 只支持 wgs84，两者在国内差约 300-500 米 —— 而模糊定位
  // 本身精度就是公里级，这点偏差在误差内，所以不做坐标转换（转换写错更糟）。
  getLocation() {
    const precise = () =>
      new Promise((resolve, reject) => {
        wx.getLocation({
          type: 'gcj02',
          success: (res) => resolve({ lng: res.longitude, lat: res.latitude, fuzzy: false }),
          fail: (err) => reject(Object.assign(new Error('定位失败'), { errMsg: (err && err.errMsg) || '' }))
        })
      })

    const fuzzy = () =>
      new Promise((resolve, reject) => {
        if (typeof wx.getFuzzyLocation !== 'function') {
          return reject(Object.assign(new Error('定位失败'), { errMsg: '当前基础库不支持模糊定位（需 2.25.0 及以上）' }))
        }
        wx.getFuzzyLocation({
          type: 'wgs84',
          success: (res) => resolve({ lng: res.longitude, lat: res.latitude, fuzzy: true }),
          fail: (err) => reject(Object.assign(new Error('定位失败'), { errMsg: (err && err.errMsg) || '' }))
        })
      })

    return precise().catch((e1) =>
      fuzzy().catch((e2) => {
        // 两条路都不通就把更具体的原因抛出去（精确定位的报错信息量通常更大）
        const msg = (e1 && e1.errMsg) || (e2 && e2.errMsg) || ''
        throw Object.assign(new Error('定位失败'), { errMsg: msg })
      })
    )
  },

  async regeoHint(pos) {
    try {
      const r = await geo.regeocode({ lng: pos.lng, lat: pos.lat })
      const h = r.hit || {}
      const text = (h.district || h.city || h.address || '').trim()
      if (text) this.setData({ locationText: '你在 ' + text + ' 附近' })
    } catch (e) {}
  },

  // ---------- 列表 ----------
  async loadList() {
    const { center, radius } = this.data
    this.setData({ loading: true })
    try {
      const r = await geo.nearbyActivities({ lng: center.lng, lat: center.lat, radius })
      const list = (r.list || []).map((a) => this.decorate(a))
      this.setData({
        list,
        markers: this.buildMarkers(list, ''),
        activeId: '',
        loading: false,
        hint: '',
        mapMoved: false
      })
      this.fitPoints()
    } catch (e) {
      // 高德相关的失败是部署问题，文案由错误码表给（页面不自己编）
      const ae = AppError.from(e)
      const hint = ae.code === 'NO_AMAP_KEY' || ae.code === 'AMAP_KEY_INVALID' ? ae.text : '加载失败，请稍后再试'
      this.setData({ list: [], markers: [], loading: false, hint })
    }
  },

  // 底部抽屉会盖住地图下半部分，直接居中会让标记藏在抽屉后面。
  // 多个点用 includePoints 把所有标记框进「可视区域」；
  // 单个点不能用它（零尺寸的点会被放大到最大级别，地图变一片空白），
  // 改成按 Web 墨卡托算偏移，把该点放到可视区域的中心。
  fitPoints() {
    const list = this.data.list
    if (!list.length || !this.mapCtx) return
    if (list.length === 1) {
      this.focusMarker(list[0])
      return
    }
    try {
      this.mapCtx.includePoints({
        points: list.map((a) => ({ latitude: a.lat, longitude: a.lng })),
        padding: [50, 50, Math.round(this.visibleCoverPx()), 50]
      })
    } catch (e) {}
  },

  // 抽屉 + tabBar 一共遮住的像素高度。
  // 这里的三个 rpx 常量必须和 wxss 对齐：--sheet-h(640) / --head-h(132) /
  // --h-tabbar(98)。JS 读不到 CSS 变量，只能镜像一份，改 wxss 时一起改。
  visibleCoverPx() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const rpx2px = info.windowWidth / 750
    const tabH = 98 * rpx2px + ((info.safeArea && info.screenHeight - info.safeArea.bottom) || 0)
    return this.data.sheetOpen ? 640 * rpx2px + tabH + 30 : tabH + 110
  },

  focusMarker(item) {
    if (!item) return
    const scale = 16
    const cover = this.visibleCoverPx()
    // zoom=scale 时 1 像素对应的米数（Web 墨卡托，按纬度修正）
    const mPerPx = (156543.03392 * Math.cos((item.lat * Math.PI) / 180)) / Math.pow(2, scale)
    // 想让标记落在可视区域中心，地图中心就得往南挪半个遮挡高度。
    // 这里必须改绑定的 center —— map 的 latitude/longitude 是数据驱动的，
    // moveToLocation 移完会被绑定值覆盖回去。
    const offsetLat = ((cover / 2) * mPerPx) / 111320
    this.setData({
      scale,
      center: { lng: item.lng, lat: item.lat - offsetLat }
    })
  },

  decorate(a) {
    const t = config.TYPE_MAP[a.type] || { name: '玩乐', ico: 'i-party' }
    let statusText = '招募中'
    let tone = 'warning'
    if (a.status === 'matched') { statusText = '已成团'; tone = 'success' }
    else if (a.startTime && a.startTime <= Date.now()) { statusText = '已开始'; tone = 'info' }
    const timeText = util.startLabel(a.startTime)
    // 颜色不在这里拼：行里挂 cat="<type>"，色值全部由 .cat-<key> 的 token 给
    return Object.assign({}, a, {
      typeName: t.name,
      rowTitle: a.title || '未命名组局',
      rowSub: fmtDist(a.distance) + (timeText ? ' · ' + timeText : ''),
      rowTag: statusText,
      rowTone: tone
    })
  },

  // 标记：每个类型一个颜色的圆点，选中放大并常显标题气泡
  buildMarkers(list, activeId) {
    return list.map((a, i) => {
      const active = a._id === activeId
      const hasType = !!config.TYPE_MAP[a.type]
      return {
        id: i,
        latitude: a.lat,
        longitude: a.lng,
        iconPath: '/images/pins/pin-' + (hasType ? a.type : 'default') + '.png',
        width: active ? 44 : 30,
        height: active ? 44 : 30,
        anchor: { x: 0.5, y: 0.5 },
        zIndex: active ? 99 : 1,
        callout: {
          content: a.title,
          // 原生地图由原生层绘制，读不到 WXSS 的 token，所以气泡色走
          // utils/platform-color.js 的字面量镜像（白底 + 墨色字），不写死在这里。
          color: pc.label,
          bgColor: pc.surface,
          fontSize: 12,
          borderRadius: 10,
          borderWidth: 0,
          padding: 6,
          textAlign: 'center',
          display: active ? 'ALWAYS' : 'BYCLICK'
        }
      }
    })
  },

  // ---------- 交互 ----------
  onMarkerTap(e) {
    const item = this.data.list[e.markerId]
    if (!item) return
    this.select(item)
  },

  // 点行 = 在地图上把它选中并居中（不跳页），跳详情走行尾的「详情」
  focusItem(e) {
    const id = e.currentTarget.dataset.id
    const item = this.data.list.find((x) => x._id === id)
    if (item) this.select(item)
  },

  select(item) {
    this.setData({
      activeId: item._id,
      markers: this.buildMarkers(this.data.list, item._id)
    })
    if (!this.data.sheetOpen) {
      this.setData({ sheetOpen: true })
      // 抽屉展开会改变可视区域，等布局落定再算偏移
      setTimeout(() => this.focusMarker(item), 60)
    } else {
      this.focusMarker(item)
    }
  },

  onRadius(e) {
    const v = Number(e.currentTarget.dataset.v)
    if (!v || v === this.data.radius) return
    this.setData({ radius: v })
    this.loadList()
  },

  // 点击头部切换（保留点击操作）
  toggleSheet() {
    this.setSheet(!this.data.sheetOpen)
  },

  // WXS 手势松手后的回调：视图层已经改好位置，这里只落数据 + 重算地图可视范围。
  // 整个拖拽过程逻辑层不参与，所以跟手。
  onSheetSettle(open) {
    this.setData({
      sheetOpen: !!open,
      sheetOffset: open ? 0 : this.data.sheetMax
    })
    setTimeout(() => this.fitPoints(), 60)
  },

  // ---------- 抽屉拖动 ----------
  // 教训（真机反馈过两次）：
  //   ① 绑在整块抽屉上 → 和列表滚动抢手势，表现为「划不动」；
  //   ② 拖动途中还要先 setData 一次 dragging → 手势第一帧就慢半拍。
  // 所以：只绑头部 + catchtouchmove 吃掉滚动 + **拖动中不再做任何额外 setData**，
  //       每帧只更新 dragOffset 一个数值（payload 最小化）。
  onHeadTouchStart(e) {
    const t = (e.touches && e.touches[0]) || {}
    this._drag = {
      startY: Number(t.clientY) || 0,
      base: this.data.sheetOpen ? 0 : this.data.sheetMax,
      max: this.data.sheetMax,
      latest: this.data.sheetOffset,
      moved: false,
      // 速度采样：原生手感来自「甩一下就往那个方向吸附」，而不是死卡 50%
      lastY: Number(t.clientY) || 0,
      lastAt: Date.now(),
      v: 0
    }
    // 一次 setData 同时开拖动标志与起点，避免两次渲染
    this.setData({ dragging: true, dragOffset: this.data.sheetOffset })
  },

  onHeadTouchMove(e) {
    const d = this._drag
    if (!d) return
    const t = (e.touches && e.touches[0]) || {}
    const y = Number(t.clientY) || 0
    let next = d.base + (y - d.startY)
    if (next < 0) next = 0
    if (next > d.max) next = d.max
    if (Math.abs(y - d.startY) > 4) d.moved = true
    d.latest = next
    // 指数平滑的瞬时速度（px/ms，向下为正）
    const now = Date.now()
    const dt = now - d.lastAt
    if (dt > 0) {
      const v = (y - d.lastY) / dt
      d.v = d.v * 0.6 + v * 0.4
      d.lastY = y
      d.lastAt = now
    }
    // 不做时间限流：限流会让画面落后于手指（表现为「呆滞」）。
    // setData 由框架合并到下一帧，payload 只有一个 number，已经是最小成本。
    this.setData({ dragOffset: next })
  },

  onHeadTouchEnd() {
    const d = this._drag
    this._drag = null
    if (!d) return
    // 位移小于阈值 = 点击，交给 bindtap 处理，位置还原
    if (!d.moved) {
      this.setData({ dragging: false, dragOffset: this.data.sheetOffset })
      return
    }
    // 甩动判定：速度够大就按方向吸附；否则看是否过半
    const V_TRIGGER = 0.35 // px/ms ≈ 350px/s
    let open
    if (d.v > V_TRIGGER) open = false      // 往下甩 → 收起
    else if (d.v < -V_TRIGGER) open = true // 往上甩 → 展开
    else open = d.latest < d.max / 2
    this.setSheet(open)
  },

  setSheet(open) {
    this.setData({
      sheetOpen: !!open,
      dragging: false,
      sheetOffset: open ? 0 : this.data.sheetMax,
      dragOffset: open ? 0 : this.data.sheetMax
    })
    setTimeout(() => this.fitPoints(), 60)
  },

  relocate() {
    this.locate()
  },

  // 地图被拖动过 → 提供「在此区域搜索」
  onRegionChange(e) {
    if (!e || e.type !== 'end' || e.causedBy === 'update') return
    if (!this.mapCtx) return
    this.mapCtx.getCenterLocation({
      success: (res) => {
        this._pending = { lng: res.longitude, lat: res.latitude }
        if (!this.data.mapMoved) this.setData({ mapMoved: true })
      }
    })
  },

  searchHere() {
    if (!this._pending) return
    this.setData({ center: this._pending, locationText: '按地图中心搜索', mapMoved: false })
    this.loadList()
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id
    if (id) wx.navigateTo({ url: '/pages/detail/detail?id=' + id })
  },

  goPublish() {
    wx.navigateTo({ url: '/pages/publish/publish' })
  },

  onShareAppMessage() {
    return share.pageShare('看看附近有什么局可以拼', '/pages/nearby/nearby')
  },

  onShareTimeline() {
    return share.pageTimeline('看看附近有什么局可以拼', '')
  }
})
