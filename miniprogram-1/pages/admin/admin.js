// =============================================================
// 管理中心 · Apple 系 v4
//
// 接口一律走 services/admin（页面不再直连云函数 action），
// 错误文案走 utils/error 的码表，页面只决定「怎么展示」。
// 原生 wx.showModal 读不到 WXSS 的 CSS 变量，破坏性操作的确认色
// 只能用色值表里的镜像。
// =============================================================
const admin = require('../../services/admin')
const config = require('../../config')
const util = require('../../utils/util')
const error = require('../../utils/error')
const insets = require('../../utils/insets')
const pc = require('../../utils/platform-color')

const V_TABS = [
  { key: 'pending', name: '待审核' },
  { key: 'verified', name: '已通过' },
  { key: 'rejected', name: '已驳回' }
]
const A_TABS = [
  { key: 'all', name: '全部' },
  { key: 'recruiting', name: '招募中' },
  { key: 'matched', name: '已成团' },
  { key: 'cancelled', name: '已取消' }
]

// 状态 → 行尾标签（list-item 的 tagTone 映射到设计系统那套 tag-* 类，
// 页面不再自己维护颜色类名）
const V_META = {
  pending: { text: '待审核', tone: 'warning' },
  verified: { text: '已通过', tone: 'success' },
  rejected: { text: '已驳回', tone: 'danger' }
}
const A_META = {
  recruiting: { text: '招募中', tone: 'warning' },
  matched: { text: '已成团', tone: 'success' },
  cancelled: { text: '已取消', tone: 'gray' },
  done: { text: '已结束', tone: 'gray' }
}

// 认证方式：优先用服务端存的中文名（学信网截图 / 学生证 / 教育邮箱 …）
const WAY_FALLBACK = {
  edu: '邮箱认证',
  chsi: '学信网截图',
  'student-card': '学生证',
  admission: '录取通知书',
  'campus-card': '学生卡',
  diploma: '毕业证',
  manual: '证件照片'
}

// 待审核数量挂在 chip 文字上（chip-row 只渲染 name，没有角标位）
function vTabsWith(counts) {
  const n = Number((counts && counts.pending) || 0)
  return V_TABS.map(function (t) {
    return { key: t.key, name: t.key === 'pending' && n ? t.name + ' ' + n : t.name }
  })
}

Page({
  data: {
    checking: true,
    isAdmin: false,
    passcodeEnabled: true,
    passcode: '',
    activating: false,
    focusKey: '',

    tab: 0,
    loading: false,

    overview: null,

    vTabs: vTabsWith(null),
    vStatus: 'pending',
    vCounts: { pending: 0, verified: 0, rejected: 0 },
    vList: [],
    // 认证资料弹层当前选中项；null = 不显示
    vDetail: null,
    vPage: 0,
    vHasMore: false,

    aTabs: A_TABS,
    aStatus: 'all',
    aList: [],
    aPage: 0,
    aHasMore: false,

    fList: [],
    fPage: 0,
    fHasMore: false,
    bList: [],

    navScrolled: false,
    safeBottom: 0
  },

  onLoad() {
    this.setData({ safeBottom: insets.bottom() })
    this.checkAdmin()
  },

  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  },

  async checkAdmin() {
    try {
      const r = await admin.adminMe()
      this.setData({
        checking: false,
        isAdmin: !!r.isAdmin,
        passcodeEnabled: r.passcodeEnabled !== false
      })
      if (r.isAdmin) this.loadTab(0)
    } catch (e) {
      this.setData({ checking: false })
      // NOT_ADMIN 是「还没激活」的正常分支，本页就是激活入口，不用再弹一句错误
      if (error.AppError.from(e).code !== 'NOT_ADMIN') error.toast(e)
    }
  },

  onFocus(e) {
    this.setData({ focusKey: e.currentTarget.dataset.k || '' })
  },

  onBlur() {
    this.setData({ focusKey: '' })
  },

  onPasscode(e) {
    this.setData({ passcode: e.detail.value })
  },

  async activate() {
    const pass = (this.data.passcode || '').trim()
    if (!pass) return wx.showToast({ title: '请输入口令', icon: 'none' })
    if (this.data.activating) return
    this.setData({ activating: true })
    try {
      await admin.adminActivate(pass)
      wx.showToast({ title: '已激活管理员', icon: 'success' })
      this.setData({ isAdmin: true, passcode: '' })
      this.loadTab(0)
    } catch (e) {
      error.toast(e)
    } finally {
      this.setData({ activating: false })
    }
  },

  // ---------- 页签 ----------
  onTab(e) {
    const tab = Number(e.currentTarget.dataset.tab)
    if (tab === this.data.tab) return
    // 切页签顺手关掉资料弹层，否则遮罩会留在新页签上
    this.setData({ tab, vDetail: null })
    this.loadTab(tab)
  },

  loadTab(tab) {
    const t = tab === undefined ? this.data.tab : tab
    if (t === 0) this.loadOverview()
    else if (t === 1) this.loadVerifications(0, false)
    else if (t === 2) this.loadActs(0, false)
    else this.loadGovernance()
  },

  onPull() {
    this.loadTab()
  },

  // 订阅消息自检：直接调微信发送接口，把原始响应打出来。
  // 模板 ID 或字段名配错，光看配置看不出来，只有真机收到消息才发现；
  // 这里能把错误码和原因当场显示出来。
  async subCheck() {
    wx.showLoading({ title: '检查中…', mask: true })
    try {
      const r = await admin.adminSubCheck('join')
      wx.hideLoading()
      if (r && r.ok) {
        wx.showModal({
          title: '配置正确',
          content: '测试消息已发出，去微信「服务通知」里看看有没有收到。',
          showCancel: false
        })
      } else {
        wx.showModal({
          title: '没发出去（' + ((r && r.errCode) || '未知') + '）',
          content: ((r && r.hint) || (r && r.errMsg) || '未知错误').slice(0, 300),
          showCancel: false
        })
      }
    } catch (e) {
      wx.hideLoading()
      error.toast(e)
    }
  },

  // ---------- 概览 ----------
  async loadOverview() {
    this.setData({ loading: true })
    try {
      const r = await admin.adminOverview()
      this.setData({ overview: r })
    } catch (e) {
      error.toast(e)
    } finally {
      this.setData({ loading: false })
    }
  },

  // ---------- 认证审核 ----------
  async loadVerifications(page, append) {
    if (this.data.loading) return
    this.setData({ loading: true })
    try {
      const r = await admin.adminVerifications({ status: this.data.vStatus, page })
      const list = (r.list || []).map((u) => this.decorateUser(u))
      const counts = r.counts || this.data.vCounts
      this.setData({
        vList: append ? this.data.vList.concat(list) : list,
        vPage: page,
        vHasMore: !!r.hasMore,
        vCounts: counts,
        vTabs: vTabsWith(counts)
      })
    } catch (e) {
      error.toast(e)
    } finally {
      this.setData({ loading: false })
    }
  },

  decorateUser(u) {
    const wayText = u.verifyWayText || WAY_FALLBACK[u.verifyWay] || '未标注'
    // 状态优先用条目自己的，列表接口按 status 过滤时不回传就退回当前筛选值
    const meta = V_META[u.verifyStatus] || V_META[this.data.vStatus] || V_META.pending
    // 学号与教育邮箱共用同一个信息槽位：edu 方式的凭证就是邮箱，其余看学号。
    // 行尾只放「状态标签 + 可选 chevron」两件东西（塞三件会把主文字挤没），
    // 所以时间并进 sub；sub 单行截断，顺序 = 重要性：先时间、凭证，后学校专业。
    const idLine = u.eduMail || (u.studentNo ? '学号 ' + u.studentNo : '')
    const timeText = u.submittedAt ? util.timeAgo(u.submittedAt) : (u.createdAt ? util.timeAgo(u.createdAt) : '')
    return Object.assign({}, u, {
      timeText: timeText,
      subText: [timeText, idLine, u.school, u.major, wayText].filter(Boolean).join(' · '),
      statusText: meta.text,
      statusTone: meta.tone,
      hasPhoto: !!u.verifyPhoto,
      // 弹层里显示用的字段别名
      wayText: wayText
    })
  },

  // chip-row 只抛 key，不抛整个 dataset
  onVStatus(e) {
    const key = e.detail.key
    if (!key || key === this.data.vStatus) return
    this.setData({ vStatus: key, vList: [], vPage: 0, vDetail: null })
    this.loadVerifications(0, false)
  },

  // 点一行 = 打开资料弹层（原来这里是直接 wx.previewImage，
  // 结果管理员还没看到学号就被证件照盖住了 —— 真机反馈的原话）
  openVDetail(e) {
    const cur = (e && e.currentTarget && e.currentTarget.dataset) || {}
    const det = (e && e.detail && e.detail.dataset) || {}
    const idx = Number(cur.idx != null ? cur.idx : det.idx)
    const item = this.data.vList[idx]
    if (!item) return
    this.setData({ vDetail: item })
  },

  closeVDetail() {
    this.setData({ vDetail: null })
  },

  // 证件照单独点开（和资料分开，看资料时不会被图片挡住）。
  //
  // 坑：verifyPhoto 是**云文件 ID**（cloud://...），而云存储权限收紧后
  // 管理员（非创建者）取不到它 —— 直接 previewImage 会一直转圈（真机反馈）。
  // 所以先让云函数换临时链接（云函数有管理员权限），再预览。
  async previewVPhoto() {
    const d = this.data.vDetail
    if (!d || !d.verifyPhoto) return
    const fileID = d.verifyPhoto
    if (String(fileID).indexOf('cloud://') !== 0) {
      wx.previewImage({ urls: [fileID] })
      return
    }
    wx.showLoading({ title: '加载照片…', mask: true })
    try {
      const r = await admin.fileUrl(fileID)
      wx.hideLoading()
      const url = r && r.url
      if (!url) return wx.showToast({ title: '照片链接不可用', icon: 'none' })
      wx.previewImage({
        urls: [url],
        fail: () => wx.showToast({ title: '照片打不开，可能已删除', icon: 'none' })
      })
    } catch (e) {
      wx.hideLoading()
      error.toast(e, '照片加载失败')
    }
  },

  detailApprove() { this._detailReview('approve') },
  detailReject() { this._detailReview('reject') },

  _detailReview(kind) {
    const d = this.data.vDetail
    if (!d) return
    this.setData({ vDetail: null })
    // 复用列表行那套：approve/reject 只依赖 currentTarget.dataset
    //（data-school 用于多校认证时精确审核到待审那条记录）
    const fake = { currentTarget: { dataset: { openid: d.openid, nick: d.name || d.nick, school: d.school || '' } } }
    if (kind === 'approve') this.approve(fake)
    else this.reject(fake)
  },

  noop() {},

  approve(e) {
    const openid = e.currentTarget.dataset.openid
    const school = e.currentTarget.dataset.school || ''
    const nick = e.currentTarget.dataset.nick || '该同学'
    wx.showModal({
      title: '通过认证',
      content: `确认通过「${nick}」的校园认证？通过后对方会收到通知。`,
      confirmText: '通过',
      success: async (res) => {
        if (!res.confirm) return
        await this.review(openid, true, '', school)
      }
    })
  },

  reject(e) {
    const openid = e.currentTarget.dataset.openid
    const school = e.currentTarget.dataset.school || ''
    wx.showModal({
      title: '驳回认证',
      editable: true,
      placeholderText: '填写驳回原因（会发给对方）',
      confirmText: '驳回',
      confirmColor: pc.danger,
      success: async (res) => {
        if (!res.confirm) return
        await this.review(openid, false, (res.content || '').trim() || '资料不清晰，请重新提交', school)
      }
    })
  },

  async review(openid, approve, reason, school) {
    if (!openid || this.data.loading) return
    this.setData({ loading: true })
    wx.showLoading({ title: approve ? '通过中…' : '驳回中…', mask: true })
    try {
      // school：多校认证时把行上的学校传给服务端，精准审到待审的那条记录
      await admin.adminReview({ openid, approve, reason, school: school || '' })
      wx.hideLoading()
      wx.showToast({ title: approve ? '已通过' : '已驳回', icon: 'success' })
      this.loadVerifications(0, false)
      this.loadOverview()
    } catch (e) {
      wx.hideLoading()
      error.toast(e)
    } finally {
      this.setData({ loading: false })
    }
  },

  // ---------- 组局管理 ----------
  async loadActs(page, append) {
    if (this.data.loading) return
    this.setData({ loading: true })
    try {
      const r = await admin.adminActs({ status: this.data.aStatus, page })
      const list = (r.list || []).map((a) => this.decorateAct(a))
      this.setData({
        aList: append ? this.data.aList.concat(list) : list,
        aPage: page,
        aHasMore: !!r.hasMore
      })
    } catch (e) {
      error.toast(e)
    } finally {
      this.setData({ loading: false })
    }
  },

  decorateAct(a) {
    const t = config.TYPE_MAP[a.type] || { name: '玩乐', ico: 'i-party' }
    const meta = A_META[a.status] || A_META.recruiting
    return Object.assign({}, a, {
      ico: t.ico,
      // 分类色身份交给 components.wxss 的 .cat-<key>（--cat / --cat-tint），
      // list-item 拿 cat 摆缩略图底色，不再把 hex 透传到 WXML 的 inline style
      cat: config.TYPE_MAP[a.type] ? a.type : 'other',
      typeName: t.name,
      statusText: meta.text,
      statusTone: meta.tone,
      canCancel: a.status !== 'cancelled' && a.status !== 'done',
      timeText: util.startLabel(a.startTime),
      seatText: a.count + '/' + a.needNum + ' 人',
      subText: [t.name, util.startLabel(a.startTime), a.location, a.count + '/' + a.needNum + ' 人']
        .filter(Boolean)
        .join(' · ')
    })
  },

  onAStatus(e) {
    const key = e.detail.key
    if (!key || key === this.data.aStatus) return
    this.setData({ aStatus: key, aList: [], aPage: 0 })
    this.loadActs(0, false)
  },

  goDetail(e) {
    const detail = (e && e.detail && e.detail.dataset) || {}
    const current = (e && e.currentTarget && e.currentTarget.dataset) || {}
    const id = current.id || detail.id
    if (id) wx.navigateTo({ url: '/pages/detail/detail?id=' + id })
  },

  cancelAct(e) {
    const id = e.currentTarget.dataset.id
    const title = e.currentTarget.dataset.title || '该组局'
    wx.showModal({
      title: '下架组局',
      content: '确认下架「' + title + '」？发起人和全部参与者都会收到通知。',
      editable: true,
      placeholderText: '下架原因（会通知发起人和参与者）',
      confirmText: '下架',
      confirmColor: pc.danger,
      success: async (res) => {
        if (!res.confirm) return
        const reason = (res.content || '').trim() || '违反社区规范'
        wx.showLoading({ title: '下架中…', mask: true })
        try {
          await admin.adminCancelAct({ id, reason })
          wx.hideLoading()
          wx.showToast({ title: '已下架', icon: 'success' })
          this.loadActs(0, false)
        } catch (err) {
          wx.hideLoading()
          error.toast(err)
        }
      }
    })
  },

  onMore() {
    if (this.data.loading) return
    if (this.data.tab === 1 && this.data.vHasMore) this.loadVerifications(this.data.vPage + 1, true)
    else if (this.data.tab === 2 && this.data.aHasMore) this.loadActs(this.data.aPage + 1, true)
    else if (this.data.tab === 3 && this.data.fHasMore) this.loadFlags(this.data.fPage + 1, true)
  },

  // ---------- 聊天治理 ----------
  async loadGovernance() {
    await Promise.all([this.loadFlags(0, false), this.loadBans()])
  },

  async loadFlags(page, append) {
    if (this.data.loading) return
    this.setData({ loading: true })
    try {
      const r = await admin.adminFlags(page)
      const list = (r.list || []).map((f) => Object.assign({}, f, {
        timeText: f.createdAt ? util.timeAgo(f.createdAt) : ''
      }))
      this.setData({
        fList: append ? this.data.fList.concat(list) : list,
        fPage: page,
        fHasMore: !!r.hasMore
      })
    } catch (e) {
      error.toast(e)
    } finally {
      this.setData({ loading: false })
    }
  },

  async loadBans() {
    try {
      const r = await admin.adminBans()
      const list = (r.list || []).map((b) => Object.assign({}, b, {
        nick: b.openid ? b.openid.slice(-6) : ''
      }))
      this.setData({ bList: list })
    } catch (e) {}
  },

  banUser(e) {
    const openid = e.currentTarget.dataset.openid
    const nick = e.currentTarget.dataset.nick || '该用户'
    if (!openid) return
    wx.showActionSheet({
      itemList: ['禁言 1 天', '禁言 3 天', '禁言 7 天', '禁言 30 天'],
      success: async (res) => {
        const days = [1, 3, 7, 30][res.tapIndex] || 1
        wx.showLoading({ title: '处理中…', mask: true })
        try {
          await admin.adminBan({ openid, days, reason: '发送违规内容' })
          wx.hideLoading()
          wx.showToast({ title: '已禁言 ' + days + ' 天', icon: 'success' })
          this.loadGovernance()
        } catch (err) {
          wx.hideLoading()
          error.toast(err)
        }
      }
    })
  },

  unban(e) {
    const openid = e.currentTarget.dataset.openid
    if (!openid) return
    wx.showModal({
      title: '解除禁言',
      content: '确认解除该用户的禁言？',
      confirmText: '解除',
      success: async (res) => {
        if (!res.confirm) return
        try {
          await admin.adminUnban(openid)
          wx.showToast({ title: '已解除', icon: 'success' })
          this.loadGovernance()
        } catch (err) {
          error.toast(err)
        }
      }
    })
  }
})
