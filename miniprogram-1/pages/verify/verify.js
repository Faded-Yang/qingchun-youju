// ⚠ store 必须写全 '../../store/index'：开发者工具的打包器不做「目录 → index.js」
// 兜底（它只会在路径后补 .js 再查表），写成 '../../store' 运行时会报
// module 'store.js' is not defined。services 同理。
const store = require('../../store/index')
const user = require('../../services/user')
const schools = require('../../data/schools')
const insets = require('../../utils/insets')

// 认证状态 → 行尾标签。页面只给语义（success / warning / danger / gray），
// 由 list-item 映射到设计系统那套 tag-* 类 —— 页面不再自己维护
// .vf-vbadge.verified / .pending / .rejected 三块颜色（v3 的写法）。
const STATUS = {
  verified: { text: '已认证', tone: 'success' },
  pending: { text: '审核中', tone: 'warning' },
  rejected: { text: '未通过', tone: 'danger' },
  none: { text: '未认证', tone: 'gray' }
}

function statusMeta(status) {
  return STATUS[status] || STATUS.none
}

// 认证方式的中文名：老数据可能只有 way 没有 wayText，这里补一次
function wayText(v) {
  if (v.wayText) return v.wayText
  if (v.way === 'edu') return '邮箱认证'
  return '证件照片'
}

Page({
  data: {
    loading: true,
    loadError: false,   // 拉档案失败（区别于「真的没认证」，见 init 的注释）
    profile: null,

    // 多校认证：一个用户可以认证多所学校，每所学校一个分组
    verifications: [],
    anyVerified: false,

    // 本次要认证的学校
    school: '',
    schoolInfo: null,

    // 这所学校能不能走「学校邮箱认证」——由服务端按学校配置决定
    schoolMailEnabled: false,
    schoolMailDomains: [],

    eduEnabled: true,

    // 底部安全区：安卓上 env() 恒为 0，统一由 utils/insets.js 注入
    safeBottom: 0,
    navScrolled: false
  },

  onLoad() {
    this.setData({ safeBottom: insets.bottom() })
    this.init()
  },

  onShow() {
    if (this._needRefresh) {
      this._needRefresh = false
      this.init()
    }
  },

  // 档案统一走 store.ready（内部有 30s TTL + 并发去重）。
  // 它**永不 reject**：云端不可用时 profile 是 null。
  //
  // ⚠ 但不能就此把它当成「未认证」渲染 —— 那会让**已认证的用户**看到自己掉了认证，
  //   甚至因此重新提交一份材料。所以这里区分「真的没认证」和「压根没拉到」：
  //   拉不到就强制重试一次，仍失败则进错误态，不猜。
  async init() {
    this.setData({ loading: true, loadError: false })
    await store.ready
    let profile = store.getState().profile
    if (!profile) {
      await store.loadProfile(true).catch(function () {})
      profile = store.getState().profile
    }
    if (!profile) {
      this.setData({ loading: false, loadError: true })
      return
    }
    const list = this.normalize(profile)
    const schoolName = (profile && profile.school) || ''
    this.setData({
      loading: false,
      loadError: false,
      profile: profile,
      verifications: list,
      anyVerified: list.some(function (v) { return v.status === 'verified' }),
      school: schoolName,
      schoolInfo: schoolName ? (schools.byName(schoolName) || { name: schoolName, city: '', tag: '' }) : null
    })
    this.loadOptions(schoolName)
  },

  // 兼容老数据：没有 verifications 数组的账号用扁平字段补一条，界面才不会空
  normalize(profile) {
    const list = ((profile && profile.verifications) || []).slice()
    const status = (profile && profile.verifyStatus) || 'none'
    if (!list.length && profile && profile.school && status !== 'none') {
      list.push({
        school: profile.school,
        studentNo: profile.studentNo || '',
        name: profile.name || '',
        way: profile.verifyWay || '',
        wayText: profile.verifyWayText || '',
        status: status,
        at: profile.submittedAt || 0,
        rejectReason: profile.rejectReason || ''
      })
    }
    // 已认证的排前面，其次按提交时间倒序
    const rank = { verified: 0, pending: 1, rejected: 2 }
    return list
      .map((v) => {
        const meta = statusMeta(v.status)
        return Object.assign({}, v, {
          statusText: meta.text,
          statusTone: meta.tone,
          wayText: wayText(v)
        })
      })
      .sort((a, b) => {
        const ra = rank[a.status] == null ? 3 : rank[a.status]
        const rb = rank[b.status] == null ? 3 : rank[b.status]
        return ra - rb || (b.at || 0) - (a.at || 0)
      })
  },

  // 认证入口由服务端决定：传学校过去，才知道这所学校开不开邮箱认证
  async loadOptions(school) {
    try {
      const r = await user.verifyOptions(school)
      this.setData({
        eduEnabled: !!r.eduMailEnabled,
        schoolMailEnabled: !!r.schoolMailEnabled,
        schoolMailDomains: r.schoolMailDomains || []
      })
    } catch (e) {
      this.setData({ eduEnabled: false, schoolMailEnabled: false, schoolMailDomains: [] })
    }
  },

  onScroll(e) {
    const next = e.detail.scrollTop > 24
    if (next !== this.data.navScrolled) this.setData({ navScrolled: next })
  },

  // ---------- 选学校 ----------
  goPickSchool() {
    wx.navigateTo({ url: '/pages/school-picker/school-picker' })
  },

  onSchoolPicked(s) {
    if (!s || !s.name) return false
    this.setData({ school: s.name, schoolInfo: s })
    // 换了学校，「学校邮箱认证」入口可能跟着出现/消失，重新问一次服务端
    this.loadOptions(s.name)
    // 从「添加认证」进来的：选完学校直接进表单，少一步点击。
    // 用 redirectTo 而不是 navigateTo —— 此时选择页还在栈顶，
    // redirect 会把「选择学校」这一页替换成表单页，返回时直接回到认证页，
    // 不会留下「认证页 → 选择学校 → 表单」这种多余的一层。
    // 返回 true 告诉选择页：导航我已经接管了，你**不要**再 navigateBack
    //（否则会把刚打开的表单页又弹掉，用户看到的就是「点了没反应」）。
    if (this._afterPick) {
      this._afterPick = false
      this.goForm(true)
      return true
    }
    return false
  },

  // 走学校邮箱认证：直接进表单并预选「教育邮箱」这条方式
  goMailVerify() {
    if (!this.data.school) {
      wx.showToast({ title: '请先选择学校', icon: 'none' })
      return
    }
    this._needRefresh = true
    wx.navigateTo({
      url: '/pages/verify-form/verify-form?school=' + encodeURIComponent(this.data.school) + '&way=edu'
    })
  },

  // ---------- 去认证 ----------
  // 添加认证：当前选中的学校如果已经认证过，先去换一所
  addVerify() {
    const done = this.data.verifications.map(function (v) { return v.school })
    if (!this.data.school || done.indexOf(this.data.school) !== -1) {
      this._afterPick = true
      this.goPickSchool()
      return
    }
    this.goForm()
  },

  // redirect=true 时用 redirectTo（替换当前页），否则 navigateTo（压栈）。
  // 注意必须严格判断 === true：WXML 里 bindtap="goForm" 会把**事件对象**当第一个参数传进来，
  // 写成 if (redirect) 的话事件对象是 truthy，会误走 redirectTo。
  goForm(redirect) {
    if (!this.data.school) {
      wx.showToast({ title: '请先选择学校', icon: 'none' })
      return
    }
    const name = encodeURIComponent(this.data.school)
    this._needRefresh = true
    const url = '/pages/verify-form/verify-form?school=' + name
    if (redirect === true) wx.redirectTo({ url: url })
    else wx.navigateTo({ url: url })
  }
})
