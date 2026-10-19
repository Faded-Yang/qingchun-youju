Component({
  options: { addGlobalClass: true },

  properties: {
    title: { type: String, value: '' },
    // 右侧「全部 ›」。空字符串则不渲染
    more: { type: String, value: '' },
    // 切成 --t-title-2 的大区块标题（页面内分区用，不是分组列表的组标题）
    big: { type: Boolean, value: false },
    extClass: { type: String, value: '' }
  },

  methods: {
    onMore() {
      this.triggerEvent('more', {})
    }
  }
})
