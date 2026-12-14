// =============================================================
// 活动物资收货地址
//
// 为什么需要 wx.chooseAddress：
//   组局需要代买饮用水 / 桌游道具 / 运动器材时，物资要寄到用户指定的收货点。
//   手填地址容易出现「省市区缺失、错别字、格式不统一」，导致快递下单失败；
//   wx.chooseAddress 由微信提供标准化的收货人 + 电话 + 省市区 + 详细地址，
//   一次授权即可拿到结构化数据，减少用户输入与后续人工核对成本。
//
// 权限边界：本页只在用户主动点击「选择收货地址」时调用一次，
//   拿到后仅本地保存、随该组局的物资寄送流程使用，不用于其他业务。
// =============================================================
const insets = require('../../utils/insets')

const KEY = 'meetup_address'

// 直辖市（北京/上海/天津/重庆）微信返回的 provinceName 与 cityName 相同，
// 直接拼会出现「北京市北京市海淀区」，这里去一次重
function joinAddress(a) {
  if (!a) return ''
  const parts = []
  const push = (v) => {
    const s = String(v || '').trim()
    if (s && parts.indexOf(s) === -1 && parts.join('').indexOf(s) === -1) parts.push(s)
  }
  push(a.provinceName)
  push(a.cityName)
  push(a.countyName)
  return parts.join('') + String(a.detailInfo || '').trim()
}

Page({
  data: {
    safeBottom: 0,
    addr: null,
    manualMode: false,
    form: { name: '', phone: '', detail: '' }
  },

  onLoad() {
    this.setData({ safeBottom: insets.bottom() })
    const saved = wx.getStorageSync(KEY)
    if (saved && saved.userName) {
      this.setData({ addr: Object.assign({}, saved, { fullAddress: saved.fullAddress || joinAddress(saved) }) })
    }
  },

  // 调起微信收货地址（用户主动触发，仅此一次）
  choose() {
    if (this._choosing) return
    this._choosing = true
    wx.chooseAddress({
      success: (res) => {
        this._choosing = false
        const addr = {
          userName: res.userName || '',
          telNumber: res.telNumber || '',
          provinceName: res.provinceName || '',
          cityName: res.cityName || '',
          countyName: res.countyName || '',
          detailInfo: res.detailInfo || '',
          fullAddress: joinAddress(res)
        }
        this.save(addr)
      },
      fail: (e) => {
        this._choosing = false
        const msg = String((e && e.errMsg) || '')
        // 用户取消不打扰；其余情况给出手动填写兜底
        if (msg.indexOf('cancel') === -1) {
          this.setData({ manualMode: true })
          wx.showToast({ title: '地址选择未完成，可手动填写', icon: 'none' })
        }
      }
    })
  },

  save(addr) {
    try { wx.setStorageSync(KEY, addr) } catch (e) {}
    this.setData({ addr: addr, manualMode: false })
    wx.showToast({ title: '地址已保存', icon: 'success' })
  },

  manual() {
    const a = this.data.addr || {}
    this.setData({
      manualMode: true,
      form: { name: a.userName || '', phone: a.telNumber || '', detail: a.fullAddress || '' }
    })
  },

  onInput(e) {
    const k = e.currentTarget.dataset.k
    const form = Object.assign({}, this.data.form)
    form[k] = e.detail.value
    this.setData({ form: form })
  },

  saveManual() {
    const f = this.data.form
    if (!(f.name || '').trim()) return wx.showToast({ title: '请填写收货人', icon: 'none' })
    if (!/^1\d{10}$/.test((f.phone || '').trim())) return wx.showToast({ title: '请填写正确手机号', icon: 'none' })
    if (!(f.detail || '').trim()) return wx.showToast({ title: '请填写详细地址', icon: 'none' })
    this.save({
      userName: f.name.trim(),
      telNumber: f.phone.trim(),
      provinceName: '', cityName: '', countyName: '',
      detailInfo: f.detail.trim(),
      fullAddress: f.detail.trim()
    })
  }
})
