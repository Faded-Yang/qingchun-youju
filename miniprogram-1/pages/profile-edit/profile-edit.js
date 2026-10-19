// =============================================================
// 编辑资料
//
// 取档案走 store（require 必须写全 /index：小程序的打包器不做
// 「目录 → index.js」兜底，写 '../../store' 会抛 module 'store.js' is not defined），
// 提交走 services/user —— 页面不再直连云函数 action。
// =============================================================
const store = require('../../store/index')
const user = require('../../services/user')
const error = require('../../utils/error')
const insets = require('../../utils/insets')

Page({
  data: {
    avatar: '',
    nick: '',
    genderIndex: 0,
    genders: ['保密', '男', '女'],
    bio: '',
    focusKey: '',
    saving: false,
    uploading: false,
    // 底部安全区由页面根节点注入（action-bar 用 var(--safe-b) 让开系统手势条）
    safeBottom: 0
  },

  onLoad() {
    this.setData({ safeBottom: insets.bottom() })
    this.init()
  },

  async init() {
    // store.ready 永不 reject：档案没拉到只是没头像，不该卡住整个表单
    await store.ready
    const profile = store.getState().profile || {}
    this.setData({
      avatar: profile.avatar || '',
      nick: profile.nick || '',
      genderIndex: profile.gender == null ? 0 : profile.gender,
      bio: profile.bio || ''
    })
  },

  onFocus(e) {
    this.setData({ focusKey: e.currentTarget.dataset.k || '' })
  },

  onBlur() {
    this.setData({ focusKey: '' })
  },

  onNick(e) { this.setData({ nick: e.detail.value }) },
  onGender(e) { this.setData({ genderIndex: Number(e.detail.value) }) },
  onBio(e) { this.setData({ bio: e.detail.value }) },

  // 选择并上传头像到云存储
  async chooseAvatar() {
    if (this.data.uploading) return
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: async (res) => {
        const file = res.tempFiles[0]
        if (!file || !file.tempFilePath) return
        wx.showLoading({ title: '上传中…', mask: true })
        this.setData({ uploading: true })
        try {
          const profile = store.getState().profile || {}
          const openid = profile.openid || Date.now()
          const ext = (file.tempFilePath.match(/\.(\w+)$/) || [])[1] || 'jpg'
          const up = await wx.cloud.uploadFile({
            cloudPath: `avatars/${openid}/${Date.now()}.${ext}`,
            filePath: file.tempFilePath
          })
          this.setData({ avatar: up.fileID })
          wx.hideLoading()
          wx.showToast({ title: '头像已更新', icon: 'success' })
        } catch (e) {
          wx.hideLoading()
          error.toast(e, '上传失败')
        } finally {
          this.setData({ uploading: false })
        }
      }
    })
  },

  async save() {
    const d = this.data
    if (!d.nick.trim()) return wx.showToast({ title: '昵称不能为空', icon: 'none' })
    if (d.saving) return
    this.setData({ saving: true })
    wx.showLoading({ title: '保存中…', mask: true })
    try {
      await user.updateProfile({
        nick: d.nick.trim(),
        avatar: d.avatar,
        gender: d.genderIndex,
        bio: d.bio.trim()
      })
      // 强制刷一次档案：返回「我的」页立刻就是新昵称/头像（跳过 store 的 30s TTL）
      await store.loadProfile(true)
      wx.hideLoading()
      wx.showToast({ title: '已保存', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 700)
    } catch (e) {
      wx.hideLoading()
      error.toast(e)
    } finally {
      this.setData({ saving: false })
    }
  }
})
