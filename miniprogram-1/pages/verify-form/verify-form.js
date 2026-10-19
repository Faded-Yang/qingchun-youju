// ⚠ store / services 的引用路径都要写全（'../../store/index'）：
// 打包器不做「目录 → index.js」兜底，只会在路径后补 .js，写成 '../../store'
// 运行时会抛 module 'store.js' is not defined。
const store = require('../../store/index')
const user = require('../../services/user')
const schools = require('../../data/schools')
const error = require('../../utils/error')
const insets = require('../../utils/insets')

// 认证方式：edu 走邮箱验证码（可自动通过），其余为证件照片，走人工审核
const ALL_WAYS = [
  { key: 'chsi', name: '学信网截图' },
  { key: 'student-card', name: '学生证' },
  { key: 'admission', name: '录取通知书' },
  { key: 'campus-card', name: '学生卡' },
  { key: 'diploma', name: '毕业证' },
  { key: 'edu', name: '教育邮箱验证' }
]

const UPLOAD_HINT = {
  chsi: '上传学信网「学籍在线验证报告」截图，需看清姓名与学校',
  'student-card': '上传学生证内页照片，需看清姓名、学校与学号',
  admission: '上传录取通知书照片，需看清姓名与学校',
  'campus-card': '上传校园卡正面照片，需看清姓名、学校与学号',
  diploma: '上传毕业证照片，需看清姓名与学校'
}

Page({
  data: {
    school: '',
    schoolInfo: null,
    name: '',
    studentNo: '',

    way: '',
    wayName: '',
    wayList: [],

    photo: '',
    uploadHint: '',

    eduEnabled: false,
    eduMail: '',
    eduCode: '',
    suffixText: 'edu.cn',
    countdown: 0,

    // 邮箱账号看着是学号、但和当前学号不一致（提交前先提示，避免被硬拒一次）
    mailMismatch: false,

    agreed: false,
    uploading: false,
    submitting: false,

    // 哪个输入框聚焦（wxml 里用来挂 .tf-focus 的 2rpx 强调色描边）
    focusKey: '',
    // 底部安全区：安卓上 env() 恒为 0，统一由 utils/insets.js 注入
    safeBottom: 0
  },

  onLoad(options) {
    const schoolName = decodeURIComponent(options.school || '')
    // 从「学校邮箱认证」入口进来会带 way=edu，这里记住，等下自动选好
    this._wantWay = String(options.way || '').trim()
    this.setData({
      school: schoolName,
      schoolInfo: schoolName ? (schools.byName(schoolName) || { name: schoolName }) : null,
      safeBottom: insets.bottom()
    })
    this.prefill()
  },

  onUnload() {
    this.clearTimer()
  },

  // 预填姓名/学号：档案统一走 store.ready（永不 reject，不再 app.getProfile()）
  async prefill() {
    await store.ready
    const p = store.getState().profile || {}
    this.setData({ name: p.name || '', studentNo: p.studentNo || '' })
    this.loadOptions()
  },

  // 认证方式随学校变化：服务端没给该校配邮箱域名的，连「教育邮箱」这一项都不出现
  async loadOptions() {
    let suffixText = 'edu.cn'
    let wayList = ALL_WAYS.filter((w) => w.key !== 'edu')
    try {
      const r = await user.verifyOptions(this.data.school)
      if (r.schoolMailEnabled) {
        wayList = ALL_WAYS.slice()
        const d = (r.schoolMailDomains || [])[0]
        if (d) suffixText = d
      }
      if (r.suffix && r.suffix[0] && !r.schoolMailDomains) suffixText = r.suffix[0]
    } catch (e) {
      // 拿不到就用「只能传证件」，宁可少给入口也不要给个用不了的
    }
    this.setData({
      wayList: wayList,
      suffixText: suffixText,
      eduEnabled: wayList.some((w) => w.key === 'edu')
    })
    // 从「学校邮箱认证」卡片进来的：直接选中，省一次点击
    const want = this._wantWay
    this._wantWay = ''
    if (want && wayList.some((w) => w.key === want)) {
      const w = wayList.filter((x) => x.key === want)[0]
      this.setData({ way: w.key, wayName: w.name, uploadHint: UPLOAD_HINT[w.key] || '' })
    }
  },

  // ---------- 输入 ----------
  onName(e) { this.setData({ name: e.detail.value }) },
  onStudentNo(e) {
    this.setData({ studentNo: e.detail.value })
    this._recalcMailMismatch()
  },
  // 填学校邮箱时顺手把学号带出来：
  // 很多学校的教育邮箱就是「学号@学校域名」，让用户再手打一遍纯属添乱，
  // 而且手打错了还会被服务端的「邮箱账号 ↔ 学号」交叉校验挡回来。
  // 只在「学号还是空的」时候回填，不覆盖用户自己填过的值。
  onEduMail(e) {
    const email = String(e.detail.value || '')
    const patch = { eduMail: email }
    if (!String(this.data.studentNo || '').trim()) {
      const local = email.split('@')[0].toLowerCase()
      if (/^\d{6,14}$/.test(local) || /^[a-z]{1,3}\d{6,}$/.test(local)) patch.studentNo = local
    }
    this.setData(patch)
    this._recalcMailMismatch()
  },
  onEduCode(e) { this.setData({ eduCode: e.detail.value }) },
  toggleAgree() { this.setData({ agreed: !this.data.agreed }) },

  // 聚焦态：iOS 的做法是底色不变、加一圈 2rpx 强调色描边（不是下划线）
  onFocus(e) {
    const key = (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key) || ''
    if (key !== this.data.focusKey) this.setData({ focusKey: key })
  },
  onBlur() {
    if (this.data.focusKey) this.setData({ focusKey: '' })
  },

  openPrivacy() {
    if (!wx.openPrivacyContract) return
    wx.openPrivacyContract({ fail: () => wx.showToast({ title: '暂时打不开', icon: 'none' }) })
  },

  // ---------- 学校 ----------
  goPickSchool() {
    wx.navigateTo({ url: '/pages/school-picker/school-picker' })
  },
  onSchoolPicked(s) {
    if (!s || !s.name) return
    this.setData({ school: s.name, schoolInfo: s })
    // 换了学校，认证方式可能跟着变（教育邮箱入口由服务端按校配置决定）
    this.loadOptions()
  },

  // ---------- 认证方式 ----------
  pickWay() {
    const list = this.data.wayList
    if (!list.length) return
    wx.showActionSheet({
      itemList: list.map((w) => w.name),
      success: (res) => {
        const w = list[res.tapIndex]
        if (!w) return
        this.setData({
          way: w.key,
          wayName: w.name,
          photo: w.key === 'edu' ? '' : this.data.photo,
          uploadHint: UPLOAD_HINT[w.key] || ''
        })
      }
    })
  },

  // ---------- 照片 ----------
  choosePhoto() {
    if (!this.data.way) return wx.showToast({ title: '请先选择认证方式', icon: 'none' })
    if (this.data.way === 'edu') return
    if (this.data.uploading) return
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0]
        if (!file || !file.tempFilePath) return
        wx.showLoading({ title: '上传中…', mask: true })
        this.setData({ uploading: true })
        try {
          const p = store.getState().profile
          const openid = (p && p._id) || Date.now()
          const ext = (file.tempFilePath.match(/\.(\w+)$/) || [])[1] || 'jpg'
          const up = await wx.cloud.uploadFile({
            cloudPath: `verify/${openid}/${Date.now()}.${ext}`,
            filePath: file.tempFilePath
          })
          this.setData({ photo: up.fileID })
          wx.hideLoading()
        } catch (e) {
          wx.hideLoading()
          error.toast(e, '上传失败')
        } finally {
          this.setData({ uploading: false })
        }
      }
    })
  },

  previewPhoto() {
    if (this.data.photo) wx.previewImage({ urls: [this.data.photo] })
  },

  removePhoto() {
    this.setData({ photo: '' })
  },

  // ---------- 邮箱验证码 ----------
  async sendCode() {
    const email = (this.data.eduMail || '').trim()
    if (!email) return wx.showToast({ title: '先填教育邮箱', icon: 'none' })
    if (this.data.countdown > 0) return
    wx.showLoading({ title: '发送中…', mask: true })
    try {
      const r = await user.sendEduCode({ email: email, school: this.data.school })
      wx.hideLoading()
      wx.showToast({ title: '验证码已发送', icon: 'none' })
      this.startCountdown(60)
      if (r && r.ttlMinutes) {
        setTimeout(() => wx.showToast({ title: '验证码 ' + r.ttlMinutes + ' 分钟内有效', icon: 'none' }), 1400)
      }
    } catch (e) {
      wx.hideLoading()
      error.toast(e)
    }
  },

  startCountdown(sec) {
    this.clearTimer()
    this.setData({ countdown: sec })
    this._timer = setInterval(() => {
      const n = this.data.countdown - 1
      if (n <= 0) {
        this.clearTimer()
        this.setData({ countdown: 0 })
      } else {
        this.setData({ countdown: n })
      }
    }, 1000)
  },

  // 邮箱认证被关掉之后，主动把用户送到人工审核：
  // 选中最常用的「学生证」，清掉已经无效的邮箱/验证码，并把页面滚到上传区。
  _switchToManualReview(err) {
    const list = this.data.wayList || []
    const target = list.filter((w) => w.key === 'student-card')[0] || list.filter((w) => w.key !== 'edu')[0]
    wx.showModal({
      title: '这个邮箱不能用于认证',
      content: (err && err.text ? err.text + '。' : '') + '\n\n邮箱账号和你填的学号对不上，可能有一处填错了。请改用证件照片人工审核，由管理员核对。',
      confirmText: '去传证件',
      cancelText: '先不改',
      success: (r) => {
        if (!r.confirm) return
        this.setData({
          way: target ? target.key : 'student-card',
          wayName: target ? target.name : '学生证',
          uploadHint: (target && UPLOAD_HINT[target.key]) || '',
          eduCode: '',
          mailMismatch: false
        })
      }
    })
  },

  // 提交前的即时提示：邮箱账号看着是学号、但和当前学号不一致时先提醒，
  // 免得用户点提交才被「邮箱认证已被关掉」撞一下。
  _recalcMailMismatch() {
    const email = String(this.data.eduMail || '').trim().toLowerCase()
    const local = email.split('@')[0]
    const sn = String(this.data.studentNo || '').trim()
    let next = false
    if (local && sn) {
      const looksLikeNo = /^\d{6,14}$/.test(local) || /^[a-z]{1,3}\d{6,}$/.test(local)
      if (looksLikeNo) {
        const a = local
        const b = sn.toLowerCase()
        next = !(a === b || (a.length >= 6 && b.indexOf(a) >= 0) || (b.length >= 6 && a.indexOf(b) >= 0))
      }
    }
    if (next !== this.data.mailMismatch) this.setData({ mailMismatch: next })
  },

  clearTimer() {
    if (this._timer) {
      clearInterval(this._timer)
      this._timer = null
    }
  },

  // ---------- 提交 ----------
  async submit() {
    const d = this.data
    if (!d.school) return wx.showToast({ title: '请选择学校', icon: 'none' })
    if (!d.name.trim()) return wx.showToast({ title: '请填写真实姓名', icon: 'none' })
    if (!d.studentNo.trim() || d.studentNo.trim().length < 4) return wx.showToast({ title: '学号至少 4 位', icon: 'none' })
    if (!d.way) return wx.showToast({ title: '请选择认证方式', icon: 'none' })

    const isEdu = d.way === 'edu'
    if (isEdu) {
      if (!d.eduMail.trim()) return wx.showToast({ title: '请填写教育邮箱', icon: 'none' })
      if (!d.eduCode.trim()) return wx.showToast({ title: '请填写验证码', icon: 'none' })
    } else if (!d.photo) {
      return wx.showToast({ title: '请上传' + d.wayName + '照片', icon: 'none' })
    }
    if (!d.agreed) return wx.showToast({ title: '请先阅读并同意隐私协议', icon: 'none' })

    if (d.submitting) return
    this.setData({ submitting: true })
    wx.showLoading({ title: '提交中…', mask: true })

    try {
      const res = await user.verify({
        name: d.name.trim(),
        school: d.school,
        studentNo: d.studentNo.trim(),
        way: d.way,
        verifyPhoto: isEdu ? '' : d.photo,
        eduMail: isEdu ? d.eduMail.trim() : '',
        eduCode: isEdu ? d.eduCode.trim() : ''
      })
      await store.loadProfile(true)
      wx.hideLoading()
      if (res.verifyStatus === 'verified') {
        wx.showModal({
          title: '认证成功',
          content: '教育邮箱验证通过，现在可以发布和报名组局了',
          showCancel: false,
          confirmText: '开始玩耍',
          success: () => wx.navigateBack()
        })
      } else {
        wx.showModal({
          title: '资料已提交',
          content: res.message || '管理员审核通过后即可发布和报名',
          showCancel: false,
          success: () => wx.navigateBack()
        })
      }
    } catch (e) {
      wx.hideLoading()
      // 文案唯一事实来源是 utils/error.js 的码表（原来这里有一张 11 条的私有 map，
      // 和码表重复维护，必然漏改）；这里只决定「怎么展示」。
      const err = error.AppError.from(e)

      // 邮箱账号与学号对不上：这个地址的邮箱通道已经被服务端关掉了，
      // 再试同一个邮箱没有意义 —— 直接把用户切到证件照片人工审核。
      if (err.code === 'MAIL_MISMATCH') {
        this._switchToManualReview(err)
        return
      }

      wx.showModal({
        title: '提交失败',
        content: err.hint ? err.text + '\n' + err.hint : err.text,
        showCancel: false
      })
    } finally {
      this.setData({ submitting: false })
    }
  }
})
