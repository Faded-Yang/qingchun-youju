// tone 名 → components.wxss 里已有的标签类。不在这里重造颜色规则，
// 页面传语义化的 tone（success/warning/…），组件负责映射到设计系统的那套类。
const TONE = {
  success: 'tag-green',
  warning: 'tag-orange',
  danger: 'tag-red',
  info: 'tag-blue',
  accent: 'tag-primary',
  gray: 'tag-gray'
}

// 分类 → 默认图标。图标体系里 i-script / i-other 是不存在的，
// 直接拼 'i-' + cat 会得到一个「有尺寸但没 mask」的隐形方块 ——
// 静态检查看不出来，只有截图能发现。所以在这里显式映射一遍。
const CAT_ICON = {
  script: 'i-drama',
  escape: 'i-escape',
  esports: 'i-esports',
  sport: 'i-sport',
  meal: 'i-meal',
  travel: 'i-travel',
  study: 'i-study',
  other: 'i-party'
}

function firstChar(v) {
  const s = String(v == null ? '' : v)
  return s ? s.slice(0, 1) : ''
}

Component({
  options: {
    // 复用 app.wxss 里的全局类（.cell / .tag / .i-* / .t-*）。项目已实测可用，
    // 显式声明是为了不依赖「组件样式默认能命中全局类」这个隐含行为。
    addGlobalClass: true,
    multipleSlots: true
  },

  properties: {
    variant: { type: String, value: 'text' },
    // 行序号。页面在外面拿 e.detail.index，不用自己数 wx:for 的下标
    index: { type: Number, value: -1 },
    title: { type: String, value: '' },
    sub: { type: String, value: '' },
    value: { type: String, value: '' },
    // action/select 的左侧图标类名；thumb/cover 的 cat 图标也用它覆盖
    icon: { type: String, value: '' },
    thumb: { type: String, value: '' },
    cover: { type: String, value: '' },
    // 无图时的文字占位。传全名即可，组件取首字（学校名 / 昵称）
    thumbText: { type: String, value: '' },
    cat: { type: String, value: '' },
    tagText: { type: String, value: '' },
    tagTone: { type: String, value: 'gray' },
    arrow: { type: Boolean, value: false },
    checked: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false },
    // 最后一行不画分隔线
    last: { type: Boolean, value: false },
    extClass: { type: String, value: '' }
  },

  data: {
    tagClass: TONE.gray,
    catIcon: 'i-tag',
    // 占位文字刻意写进另一个字段而不是回写 thumbText：
    // setData 到属性上会再触发一次自己的 observer，值相同也不保证不重入，
    // 那是个能把自己转死的写法。
    thumbChar: ''
  },

  observers: {
    tagTone(tone) {
      this.setData({ tagClass: TONE[tone] || TONE.gray })
    },
    cat(cat) {
      this.setData({ catIcon: CAT_ICON[cat] || 'i-tag' })
    },
    thumbText(v) {
      this.setData({ thumbChar: firstChar(v) })
    }
  },

  methods: {
    onTap(e) {
      if (this.data.disabled) return
      // 页面写在 <list-item data-xxx> 上的 data-* 会被小程序原样挂到组件节点上，
      // 页面在 bind:tap 里用 e.currentTarget.dataset 就能拿到（这是 triggerEvent
      // 的固有行为，不用我们搬）。这里额外把组件内部节点的 dataset 并进 detail，
      // 让 detail 也自成一份完整数据。
      const ds = (e && e.currentTarget && e.currentTarget.dataset) || {}
      this.triggerEvent('tap', { index: this.data.index, dataset: ds })
    }
  }
})
