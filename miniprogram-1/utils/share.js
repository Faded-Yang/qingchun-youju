// =============================================================
// 统一的分享配置（对照微信官方文档）
//
//   转发给朋友  onShareAppMessage  → { title, path,   imageUrl }
//   分享到朋友圈 onShareTimeline    → { title, query,  imageUrl }   ← 是 query 不是 path
//   收藏        onAddToFavorites   → { title, query,  imageUrl }
//
// 两个容易踩的点：
//  1. 朋友圈分享返回的字段叫 query（形如 'id=xxx'），不是 path，写错会丢失参数
//  2. 不指定 imageUrl 时微信会截取页面顶部当卡片图，观感不可控；
//     官方建议 5:4，所以统一用项目里的 share-card.png
// =============================================================

const SHARE_IMG = '/images/share-card.png'

// 让右上角菜单同时出现「转发」和「分享到朋友圈」（建议在页面 onShow 调用）
function enableMenu() {
  if (!wx.showShareMenu) return
  wx.showShareMenu({
    menus: ['shareAppMessage', 'shareTimeline']
  })
}

// 普通页面：转发给朋友
function pageShare(title, path) {
  return { title: title, path: path, imageUrl: SHARE_IMG }
}

// 普通页面：分享到朋友圈
function pageTimeline(title, query) {
  return { title: title, query: query || '', imageUrl: SHARE_IMG }
}

// 组局分享标题：把玩法、人数摊进标题，群里一眼能看懂是什么局
function activityTitle(act, typeName, count) {
  // 详情页还没拉到数据时这里会传 {} 或 null：统一退回到通用文案，
  // 否则会转发出「校园组局，快来一起」这种没信息量的卡片。
  if (!act || !act.title) return '校园组局｜同校同学，一起玩点什么'
  const meta = []
  if (typeName) meta.push(typeName)
  if (act.needNum) meta.push((count || 0) + '/' + act.needNum + '人')
  return act.title + (meta.length ? '｜' + meta.join(' ') : '') + '，快来一起'
}

module.exports = { SHARE_IMG, enableMenu, pageShare, pageTimeline, activityTitle }
