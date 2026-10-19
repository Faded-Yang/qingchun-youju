Component({
  options: { addGlobalClass: true },

  properties: {
    // [{ key, name, icon?, cat? }]
    items: { type: Array, value: [] },
    active: { type: String, value: '' },
    extClass: { type: String, value: '' }
  },

  methods: {
    onTap(e) {
      const key = e.currentTarget.dataset.key
      // 点已选中的那颗不重复抛事件：页面监听里通常会重新拉一次列表
      if (key === this.data.active) return
      this.triggerEvent('change', { key })
    }
  }
})
