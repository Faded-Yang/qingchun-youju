Component({
  options: {
    multipleSlots: true // 在组件定义时的选项中启用多slot支持
  },

  properties: {
    extClass: { type: String, value: '' },
    title: { type: String, value: '' },
    // 兼容旧用法：传了就用内联色，不传则走主题 token（深色模式友好）
    background: { type: String, value: '' },
    color: { type: String, value: '' },
    // 透明导航：让页面顶部的渐变 hero 透上来
    transparent: { type: Boolean, value: false },
    // 内容滚动后出现发丝线与更实的玻璃底
    scrolled: { type: Boolean, value: false },
    back: { type: Boolean, value: true },
    loading: { type: Boolean, value: false },
    homeButton: { type: Boolean, value: false },
    animated: { type: Boolean, value: true },
    show: {
      type: Boolean,
      value: true,
      observer: '_showChange'
    },
    // back 为 true 的时候，返回的页面深度
    delta: { type: Number, value: 1 }
  },

  data: {
    displayStyle: '',
    tint: '',
    ios: true,
    innerPaddingRight: '',
    leftWidth: '',
    // 下面三个由 JS 算出后写成内联样式。
    // 为什么不用 CSS 的 env(safe-area-inset-top)：
    //   那是 iOS 刘海屏的机制，在安卓上恒为 0 —— 结果就是导航栏没有顶部
    //   内边距，返回箭头直接压在状态栏的时间上（真机实测三星 S25 Ultra）。
    //   所以这里统一用 JS 取真实数值，两端一致。
    navHeight: 64,
    navPadTop: 20,
    navContentH: 44,
    // 标题最大宽度（按胶囊位置算，保证屏幕居中时不压到胶囊）
    titleMaxW: 200
  },

  lifetimes: {
    attached() {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      const rect = wx.getMenuButtonBoundingClientRect()
      const platform = (wx.getDeviceInfo ? wx.getDeviceInfo() : info).platform
      const isAndroid = platform === 'android'
      const windowWidth = info.windowWidth

      const statusBarHeight = info.statusBarHeight || 20

      // 导航内容区（放标题和返回键的那一行）的高度，用胶囊的位置反推：
      //   内容高度 = 胶囊高度 + 胶囊上边距状态栏的间隙 × 2
      // 这是微信官方自定义导航栏推荐算法 —— 各机型胶囊位置不同，
      // 写死 44/48 在某些机型上会挤到胶囊。
      const gap = Math.max(rect.top - statusBarHeight, 0)
      const capsuleH = rect.height + gap * 2

      // 内容区高度**只按胶囊位置反推**（微信官方推荐算法）。
      //
      // 历史坑：这里原来还有一条「至少 64dp」的下限（照抄 Material 的
      // AppBarSmall 规格）。结果导航栏比微信原生高出一大截：标题偏下、
      // 标题下方多出一条死白、整页重心被压低 —— 这是"不像小程序"最明显的
      // 一处。微信小程序导航栏内容高就是 44~46px，各机型由胶囊反推即可。
      const contentH = Math.round(capsuleH)

      // 兼容旧用法：传了 background/color 就用内联色
      const d = this.data
      let tint = ''
      if (d.background) tint += `background: ${d.background};`
      if (d.color) tint += `color: ${d.color};`

      // 标题要「屏幕居中」且不能压到胶囊。
      // 可用半宽 = 胶囊左边缘 - 屏幕中心；标题最大宽度就是这个半宽的两倍。
      // 原来的做法是把标题放在「扣掉胶囊占位后的剩余空间」里居中，
      // 结果标题整体偏左，长标题还会跟胶囊重合。
      const half = Math.max(rect.left - windowWidth / 2, 44)
      const titleMaxW = Math.max(Math.round(half * 2 - 24), 80)

      this.setData({
        tint,
        ios: !isAndroid,
        navPadTop: statusBarHeight,
        navContentH: contentH,
        navHeight: statusBarHeight + contentH,
        titleMaxW: titleMaxW,
        // 右侧给胶囊留位（胶囊本身由微信绘制，我们不能覆盖它）。
        // 【必须加在 .nav-right 上，不能加在 .nav-inner 上】
        // 原因：绝对定位的 .nav-center 用 left:0 / right:0 铺满时，参照的是
        // 包含块的 **padding box**。如果 padding-right 加在 .nav-inner 上，
        // 它的 padding box 就比屏幕宽出一个胶囊的距离，标题会在「屏幕+胶囊」
        // 这个更宽的盒子里居中 → 整体右移半个胶囊宽，看起来没居中、还压到胶囊。
        // 加在 .nav-right 上则只是把右侧插槽往里推，不影响 .nav-center 的参照系。
        innerPaddingRight: `padding-right: ${Math.max(windowWidth - rect.left, 0)}px`,
        leftWidth: `width: ${Math.max(windowWidth - rect.left, 0)}px`,
        safeAreaTop: ''
      })
    }
  },

  methods: {
    _showChange(show) {
      const animated = this.data.animated
      let displayStyle = ''
      if (animated) {
        displayStyle = `opacity: ${show ? '1' : '0'};transition: opacity 0.3s cubic-bezier(0.23, 1, 0.32, 1);`
      } else {
        displayStyle = `display: ${show ? '' : 'none'}`
      }
      this.setData({ displayStyle })
    },

    back() {
      const data = this.data
      if (data.delta) {
        wx.navigateBack({ delta: data.delta })
      }
      this.triggerEvent('back', { delta: data.delta }, {})
    },

    home() {
      wx.switchTab({ url: '/pages/home/home' })
      this.triggerEvent('home', {}, {})
    }
  }
})
