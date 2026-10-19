const app = getApp()

// =============================================================
// 用户隐私保护提示弹窗（微信官方隐私协议规范）
//
// 背景：基础库 2.32.3 起，调用 wx.getLocation / wx.chooseMedia 这类隐私接口时，
// 若用户尚未同意隐私协议，微信会回调 wx.onNeedPrivacyAuthorization。
// 开发者必须弹出自定义隐私弹窗，并在用户点击「同意」后 resolve。
// 关键点：同意按钮必须是 open-type="agreePrivacyAuthorization"，
// 微信只认这个按钮的点击，普通的 bindtap 不算数。
//
// 本组件挂在用到隐私接口的页面上（附近页 / 认证页 / 资料页），
// attached 时注册监听、detached 时注销，避免多页面同时注册互相覆盖。
// =============================================================
Component({
  data: {
    show: false
  },

  lifetimes: {
    attached() {
      if (!wx.onNeedPrivacyAuthorization) return   // 低版本基础库没有隐私接口，静默跳过
      this._listener = (resolve) => {
        this._resolve = resolve
        this.setData({ show: true })
      }
      wx.onNeedPrivacyAuthorization(this._listener)
    },

    detached() {
      if (this._listener && wx.offNeedPrivacyAuthorization) {
        wx.offNeedPrivacyAuthorization(this._listener)
      }
      this._listener = null
      this._resolve = null
    }
  },

  methods: {
    // 用户点「同意」：微信在 agreePrivacyAuthorization 事件触发后才认可
    onAgree() {
      if (this._resolve) {
        this._resolve({ event: 'agree', buttonId: 'agree-btn' })
        this._resolve = null
      }
      this.setData({ show: false })
    },

    onDisagree() {
      if (this._resolve) {
        this._resolve({ event: 'disagree' })
        this._resolve = null
      }
      this.setData({ show: false })
    },

    // 查看完整的用户隐私保护指引
    openPrivacy() {
      if (!wx.openPrivacyContract) return
      wx.openPrivacyContract({
        fail: () => {
          wx.showToast({ title: '暂时打不开，请稍后再试', icon: 'none' })
        }
      })
    },

    noop() {}
  }
})
