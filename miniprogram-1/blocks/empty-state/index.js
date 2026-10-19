Component({
  options: { addGlobalClass: true },

  properties: {
    // 图标类名，如 'i-bell'
    icon: { type: String, value: 'i-bell' },
    title: { type: String, value: '' },
    desc: { type: String, value: '' },
    // 有值才渲染次要按钮
    btnText: { type: String, value: '' },
    extClass: { type: String, value: '' }
  },

  methods: {
    onAction() {
      this.triggerEvent('action', {})
    }
  }
})
