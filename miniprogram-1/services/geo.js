// =============================================================
// 领域服务：地理（地址 ↔ 坐标、附近组局）
//
// 这一层的价值是**把高德的失败和业务的失败分开**：AMAP_* / NO_AMAP_KEY 是部署问题，
// 用户做什么都没用；BAD_LOCATION 是权限问题，用户能自己修。
// 页面靠 AppError.code 就能给出完全不同的提示，不用再逐页写 if-else。
// =============================================================
const invoke = require('./_invoke').invoke

// 地址 → 坐标。city 传学校所在城市可以显著减少重名地点误判（服务端也可以自己补）
function geocode(p) {
  const d = p || {}
  return invoke('geoCode', { address: d.address, city: d.city || '' })
}

// 坐标 → 地址描述（「我在哪」用）
function regeocode(p) {
  const d = p || {}
  return invoke('regeo', { lng: d.lng, lat: d.lat })
}

// 周边 POI，选集合地点时用
function poiAround(p) {
  const d = p || {}
  return invoke('poiAround', { lng: d.lng, lat: d.lat, keyword: d.keyword || '', radius: d.radius })
}

// 附近组局。radius 单位米，服务端会夹到 500~50000；
// 返回里的 pendingGeo = 「有局但都没坐标」，是比「附近没有局」更准确的空状态
function nearbyActivities(p) {
  const d = p || {}
  return invoke('nearbyActs', { lng: d.lng, lat: d.lat, radius: d.radius, type: d.type || '' })
}

module.exports = {
  geocode: geocode,
  regeocode: regeocode,
  poiAround: poiAround,
  nearbyActivities: nearbyActivities
}
