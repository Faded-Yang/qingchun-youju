const config = require('../config')

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function fmtTs(ts, fmt) {
  if (!ts) return ''
  const d = new Date(ts)
  const map = {
    YYYY: d.getFullYear(),
    MM: pad(d.getMonth() + 1),
    DD: pad(d.getDate()),
    HH: pad(d.getHours()),
    mm: pad(d.getMinutes())
  }
  return (fmt || 'MM-DD HH:mm').replace(/YYYY|MM|DD|HH|mm/g, (k) => map[k])
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

// 把开始时间显示成「今天 18:30 / 明天 14:00 / 周五 20:00」等
function startLabel(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes())
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((day - today) / 86400000)
  if (diff === 0) return '今天 ' + hm
  if (diff === 1) return '明天 ' + hm
  if (diff === 2) return '后天 ' + hm
  const sameYear = d.getFullYear() === now.getFullYear()
  return WEEK[d.getDay()] + ' ' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + (sameYear ? '' : ' ' + d.getFullYear()) + ' ' + hm
}

function timeAgo(ts) {
  if (!ts) return ''
  const diff = Date.now() - ts
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return min + ' 分钟前'
  const h = Math.floor(min / 60)
  if (h < 24) return h + ' 小时前'
  const d = Math.floor(h / 24)
  if (d < 7) return d + ' 天前'
  return fmtTs(ts, 'MM-DD')
}

// 日期选择器字符串 -> 时间戳
function dateTimeToTs(dateStr, timeStr) {
  const d = new Date(dateStr + 'T' + timeStr + ':00')
  return d.getTime()
}

// 学校名 -> 稳定哈希：同一所学校在圈子页/我的页永远命中同一组颜色
function hashHue(str) {
  const s = String(str || '校园')
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360
  return h
}

// 学校名 -> M3 hero 角色对。app.wxss 里已经定义好 .hero-0 ~ .hero-9，
// 每个类都是「container 平涂 + on-container 文字」的配对（没有渐变 ——
// 渐变不属于 M3 色彩系统）。复用 hashHue，同一所学校仍然稳定命中同一组；
// 没学校时落到中性的 hero-9。
//
// 历史：这里原来还有一份 HERO_PALETTE + heroGrad()，返回 HSL 双色渐变串。
// 换成 M3 后页面全部改走 .hero-N 类，渐变串已无人引用，故随 UI 改版一起删除。
function heroClass(name) {
  if (!name) return 'hero-9'
  return 'hero-' + (hashHue(name) % 10)
}

// 玩法类型 → 展示所需的派生字段。
// 颜色不在这里算：分类色走 app.wxss 的 .cat-<key> + var(--cat / --cat-c / --cat-o)，
// 用 cat 字段拼类名即可。这里只给「文案 + 图标 + 类名」。
function typeMeta(type) {
  const key = config.TYPE_MAP[type] ? type : 'other'
  const t = config.TYPE_MAP[key]
  return {
    name: t.name,
    ico: t.ico,
    cat: 'cat-' + key
  }
}

module.exports = {
  pad, fmtTs, startLabel, timeAgo, dateTimeToTs, hashHue, heroClass, typeMeta
}
