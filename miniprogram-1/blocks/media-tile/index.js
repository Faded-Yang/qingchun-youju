// size 支持两种写法：
//   's' | 'l' | 'xl'  → 映射到 --h-icon-s / --h-icon-l / --h-icon-xl（全 token）
//   数字（rpx）        → 内联宽高，供非标准尺寸的封面用
// 这是唯一一处把尺寸写成内联样式的地方：调用方给的是显式像素尺寸，
// 没有对应的设计 token 可引用。
function toSizeStyle(v) {
  if (v === undefined || v === null || v === '') return ''
  const named = { s: '--h-icon-s', l: '--h-icon-l', xl: '--h-icon-xl' }
  const token = named[v]
  if (token) return `width: var(${token}); height: var(${token});`
  const n = Number(v)
  if (!n || Number.isNaN(n)) return ''
  return `width: ${n}rpx; height: ${n}rpx;`
}

function firstChar(v) {
  const s = String(v == null ? '' : v)
  return s ? s.slice(0, 1) : ''
}

Component({
  options: { addGlobalClass: true },

  properties: {
    src: { type: String, value: '' },
    // 无图时显示的文字。传全名即可，组件取首字
    text: { type: String, value: '' },
    icon: { type: String, value: '' },
    // type: null = 不限类型，既能收 '96' 也能收 96（不写 type 会被框架报 illegal）
    size: { type: null, value: '' },
    round: { type: Boolean, value: false },
    cat: { type: String, value: '' },
    extClass: { type: String, value: '' }
  },

  data: {
    char: '',
    sizeStyle: ''
  },

  observers: {
    // 写进独立字段而不是回写属性：setData 到属性上会重入自己的 observer
    text(v) {
      this.setData({ char: firstChar(v) })
    },
    size(v) {
      this.setData({ sizeStyle: toSizeStyle(v) })
    }
  }
})
