// =============================================================
// 位置能力：地理编码 / 逆地理 / 周边 POI / 附近组局
// 所有高德调用都在云函数侧完成，小程序端只跟网关打交道。
// =============================================================
const { db, _, getOpenId, ensureUser, lockOf } = require('../lib/common')
const amap = require('../lib/amap')

const COLL_ACTS = 'activities'
const CANDIDATE_LIMIT = 100   // 参与距离计算的候选条数（学生项目量级足够；量大应改用云开发地理索引）
const BACKFILL_PER_CALL = 3   // 每次请求顺带补全几条历史数据的坐标，避免一次性打爆配额

function bad(msg, code) {
  return Object.assign(new Error(msg), { code: code || 'BAD_PARAM' })
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n))
}

function hasGeo(a) {
  return !!(a && Number(a.lng) && Number(a.lat))
}

// 老数据没有坐标：就地补全（写回库 + 同步改内存里的对象）
// deadline：云函数默认超时只有 3s，补全只是「顺手做的好事」，绝不能把主请求拖超时
async function backfill(list, deadline) {
  for (let i = 0; i < list.length; i++) {
    if (Date.now() > deadline) break
    const a = list[i]
    try {
      const city = await amap.cityOf(a.school)
      const g = await amap.geocode(a.location, city)
      if (!g) continue
      a.lng = g.lng
      a.lat = g.lat
      await db
        .collection(COLL_ACTS)
        .doc(a._id)
        .update({ data: { lng: g.lng, lat: g.lat, geoAt: Date.now(), geoFrom: 'amap' } })
        .catch(() => {})
    } catch (e) {
      // 单条失败不影响其它条
    }
  }
}

// 只把地图需要的字段发出去，别把整份文档（含参与者 openid）丢给前端
function project(a, distance) {
  const count = a.count != null ? a.count : (a.participants || []).length
  const owner = a.owner || {}
  return {
    _id: a._id,
    type: a.type,
    title: a.title,
    location: a.location,
    startTime: a.startTime,
    needNum: a.needNum,
    count,
    status: a.status,
    cost: a.cost || { mode: 'free', amount: 0 },
    lng: a.lng,
    lat: a.lat,
    school: a.school || '',
    owner: { nick: owner.nick || '', avatar: owner.avatar || '' },
    distance
  }
}

module.exports = {
  // 地址 -> 坐标（发布页用来即时校验/预览地点能不能定位到）
  async geoCode(event) {
    const address = String(event.address || '').trim()
    if (!address) throw bad('请填写地址')
    const city = String(event.city || '').trim()
    const hit = await amap.geocode(address, city)
    return { hit }
  },

  // 坐标 -> 地址描述
  async regeo(event) {
    const lng = Number(event.lng)
    const lat = Number(event.lat)
    if (!lng || !lat) throw bad('缺少坐标')
    const hit = await amap.regeo(lng, lat)
    return { hit }
  },

  // 周边 POI
  async poiAround(event) {
    const lng = Number(event.lng)
    const lat = Number(event.lat)
    if (!lng || !lat) throw bad('缺少坐标')
    const list = await amap.poiAround(lng, lat, String(event.keyword || ''), event.radius)
    return { list }
  },

  // 附近组局：以 (lng, lat) 为中心，按直线距离升序返回半径内的组局
  async nearbyActs(event) {
    await ensureUser(getOpenId())

    const lng = Number(event.lng)
    const lat = Number(event.lat)
    if (!lng || !lat || !isFinite(lng) || !isFinite(lat)) throw bad('缺少定位坐标', 'BAD_LOCATION')

    const openid = getOpenId()
    const me = await ensureUser(openid)

    const radius = clamp(Math.round(Number(event.radius) || 5000), 500, 50000)
    const type = String(event.type || '')
    const now = Date.now()
    const startedAt = Date.now()

    // 候选集：还能报名的组局（招募中 / 已成团），并且还没开始
    const where = { status: _.in(['recruiting', 'matched']), startTime: _.gt(now - 3600 * 1000) }
    if (type) where.type = type

    const snap = await db
      .collection(COLL_ACTS)
      .where(where)
      .limit(CANDIDATE_LIMIT)
      .get()
    const all = snap.data || []

    // 顺手补全历史数据的坐标（自愈；本轮的补全结果直接参与下面算距离）
    // 预算 1600ms：留出余量给 DB 查询与响应序列化，超了就这轮不补
    const missing = all.filter((a) => !hasGeo(a)).slice(0, BACKFILL_PER_CALL)
    if (missing.length) await backfill(missing, startedAt + 1600)

    const items = all
      .filter(hasGeo)
      // 「仅本校认证可见」的局不进地图：地图天然会暴露精确位置，
      // 而位置本身就是这类局最敏感的信息，所以整条排除（不是打码坐标）。
      .filter((a) => !lockOf(a, me))
      .map((a) => project(a, amap.distance(lng, lat, Number(a.lng), Number(a.lat))))
      .filter((a) => a.distance <= radius)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 50)

    return {
      list: items,
      total: items.length,
      radius,
      // 有组局但都没坐标，说明历史数据还没补全，前端可以给个更准确的空状态文案
      pendingGeo: items.length === 0 && all.length > 0
    }
  }
}
