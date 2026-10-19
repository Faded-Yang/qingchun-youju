// 自定义 tabBar —— 对齐**微信原生 tabBar**
// 几何：高 100rpx(50dp，不含底部安全区) / 图标 50rpx / 文字 20rpx / 图文间距 2rpx
// 未选中色 #7A7E83（微信原生取值，不是 iOS 的 60% 黑）
// 选中态：**图标换实心 + 换成强调色**，没有药丸指示器（那是 Material 的语汇）
Component({
  data: {
    selected: 0,
    unread: 0,
    // 底部安全区（系统手势条高度）。
    // 不能用 CSS 的 env(safe-area-inset-bottom) —— 那是 iOS 机制，安卓上恒为 0，
    // 结果 tab 文字贴到系统手势条上被裁掉（真机实测三星 S25 Ultra）。
    safeBottom: 0,
    list: [
      { pagePath: '/pages/home/home', text: '组局', icon: 'i-tb-home', iconOn: 'i-tb-home-f' },
      { pagePath: '/pages/nearby/nearby', text: '附近', icon: 'i-map', iconOn: 'i-map-f' },
      { pagePath: '/pages/circles/circles', text: '圈子', icon: 'i-people', iconOn: 'i-people-f' },
      { pagePath: '/pages/me/me', text: '我的', icon: 'i-person', iconOn: 'i-person-f' }
    ]
  },

  lifetimes: {
    attached() {
      // 底部安全区统一走 utils/insets（安卓上 env() 恒为 0，且有兜底下限）
      const insets = require('../utils/insets')
      this.setData({ safeBottom: insets.bottom() })
    }
  },

  methods: {
    switchTab(e) {
      const index = Number(e.currentTarget.dataset.index)
      const item = this.data.list[index]
      if (!item) return
      if (index !== this.data.selected) this.setData({ selected: index })
      wx.switchTab({ url: item.pagePath })
    },

    // 页面 onShow 时同步高亮（从其它入口返回也能对上）
    setSelected(index) {
      const i = Number(index)
      if (!isNaN(i) && i !== this.data.selected) this.setData({ selected: i })
    },

    // 未读消息数：显示在「我的」上
    setUnread(count) {
      const n = Number(count) || 0
      if (n !== this.data.unread) this.setData({ unread: n })
    }
  }
})
