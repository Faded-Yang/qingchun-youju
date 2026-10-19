// =============================================================
// 平台原生色值镜像 —— 只给「读不到 CSS 变量」的原生能力用
//
// 为什么需要单独一份：以下几处是**原生层**绘制的，页面里写 var(--*) 它们不认：
//   · 地图 marker 的 callout.color / callout.bgColor（原生地图气泡）
//   · wx.showModal 的 confirmColor（原生对话框）
// 这些值必须和 `styles/tokens.wxss` 里的语义 token 一一对应，所以集中在这里维护。
//
// ⚠ 改 token 时这里要跟着改（它是唯一一处「没法用 var() 只能抄字面量」的地方）。
//   来源：_tools/gen-tokens.js 的 ACCENT / SYSTEM / LABEL_BASE 配置。
// 命名规则：和 token 的语义名对齐，而不是和 CSS 变量名对齐。
// =============================================================

module.exports = {
  // --c-label（iOS 文字基色）→ 地图气泡的文字色
  label: '#3c3c43',
  // 地图气泡底色。亮色下就是纯白，也是分离的卡片面
  surface: '#ffffff',
  // --c-danger → 破坏性操作的确认色（原生 modal 不接受 var()）
  danger: '#ff3b30',
  // --c-accent → 需要给原生绘制强调色的场合
  accent: '#5856d6',
  // iOS systemGray5 → 原生滑块的轨道底色
  track: '#e5e5ea'
}
