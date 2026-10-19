// =============================================================
// 高德 Web 服务 API 的最小封装（云函数侧调用）
//
// 接口契约参考高德开放平台官方文档：
//   地理/逆地理编码  https://lbs.amap.com/api/webservice/guide/api/georegeo
//   搜索 POI         https://lbs.amap.com/api/webservice/guide/api-advanced/search
//
// 为什么放在云函数里而不是小程序端：
//   1. Key 不下发到客户端，避免被抓包盗用配额
//   2. 云函数出网不受小程序「request 合法域名」限制，上线时不用配 restapi.amap.com
//   3. 网络失败 / 配额用尽可以在服务端统一降级
// 只依赖 Node 内置 https，不引入额外 npm 依赖。
// =============================================================
const https = require('https')
const cfg = require('../config')

const HOST = 'restapi.amap.com'

function noKey() {
  return Object.assign(new Error('服务端未配置高德 Key'), { code: 'NO_AMAP_KEY' })
}

// 高德有些字段在直辖市会返回数组（如 city: []），统一取首个字符串
function str(v) {
  if (Array.isArray(v)) return v.length ? String(v[0]) : ''
  return v === undefined || v === null ? '' : String(v)
}

function parseLocation(loc) {
  const parts = String(loc || '').split(',')
  const lng = Number(parts[0])
  const lat = Number(parts[1])
  if (!isFinite(lng) || !isFinite(lat) || lng === 0 || lat === 0) return null
  return { lng, lat }
}

function get(path, params) {
  const key = cfg.AMAP_KEY
  if (!key) return Promise.reject(noKey())

  const qs = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(params[k]))
    .join('&')
  const url = 'https://' + HOST + path + '?key=' + encodeURIComponent(key) + '&' + qs

  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 2500 }, (res) => {
      let buf = ''
      res.setEncoding('utf8')
      res.on('data', (c) => { buf += c })
      res.on('end', () => {
        let j
        try {
          j = JSON.parse(buf)
        } catch (e) {
          return reject(Object.assign(new Error('高德返回内容无法解析'), { code: 'AMAP_PARSE' }))
        }
        if (j.status !== '1') {
          const info = str(j.info) || '未知错误'
          // 配额/权限类错误单独给码，方便前端区分「Key 没配好」和「地址找不到」
          const code = j.infocode === '10001' || j.infocode === '10003' ? 'AMAP_KEY_INVALID' : 'AMAP_FAIL'
          return reject(Object.assign(new Error('高德接口返回：' + info), { code, info, infocode: str(j.infocode) }))
        }
        resolve(j)
      })
    })
    req.on('timeout', () => {
      req.destroy()
      reject(Object.assign(new Error('高德接口超时'), { code: 'AMAP_TIMEOUT' }))
    })
    req.on('error', (e) => {
      reject(Object.assign(new Error('高德接口请求失败：' + (e && e.message)), { code: 'AMAP_NET' }))
    })
  })
}

// 结构化地址 -> 经纬度。city 可选，用于消歧：
// 实测「清华大学」不加城市会命中江苏镇江的同名点，带上城市才稳定。
async function geocode(address, city) {
  const j = await get('/v3/geocode/geo', { address, city })
  const list = Array.isArray(j.geocodes) ? j.geocodes : []
  if (!list.length) return null

  let hit = list[0]
  if (city) {
    const m = list.find((g) => str(g.city).indexOf(city) >= 0 || str(g.province).indexOf(city) >= 0)
    if (m) hit = m
  }
  const p = parseLocation(hit.location)
  if (!p) return null
  return {
    lng: p.lng,
    lat: p.lat,
    formatted: str(hit.formatted_address),
    city: str(hit.city) || str(hit.province),
    province: str(hit.province),
    district: str(hit.district),
    level: str(hit.level)
  }
}

// 经纬度 -> 地址描述（附近组局页用来显示「你在 XX 附近」）
async function regeo(lng, lat) {
  const j = await get('/v3/geocode/regeo', { location: lng + ',' + lat })
  const r = j.regeocode || {}
  const c = r.addressComponent || {}
  return {
    address: str(r.formatted_address),
    province: str(c.province),
    city: str(c.city) || str(c.province),
    district: str(c.district),
    township: str(c.township)
  }
}

// 周边 POI 搜索
async function poiAround(lng, lat, keyword, radius) {
  const j = await get('/v3/place/around', {
    location: lng + ',' + lat,
    keywords: keyword || '',
    radius: Math.min(50000, Math.max(100, Number(radius) || 2000)),
    offset: 20,
    page: 1,
    extensions: 'base'
  })
  const pois = Array.isArray(j.pois) ? j.pois : []
  return pois
    .map((p) => {
      const loc = parseLocation(p.location)
      return {
        id: str(p.id),
        name: str(p.name),
        address: str(p.address),
        type: str(p.type),
        distance: Number(p.distance) || 0,
        lng: loc ? loc.lng : 0,
        lat: loc ? loc.lat : 0
      }
    })
    .filter((p) => p.lng && p.lat)
}

// 两个经纬度之间的直线距离（米）——Haversine
function distance(aLng, aLat, bLng, bLat) {
  const R = 6371000
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(bLat - aLat)
  const dLng = rad(bLng - aLng)
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(s))))
}

// 机构名（学校）-> 城市。用于给地址消歧：「清华大学」不指定城市会命中江苏镇江的同名点。
// 进程内缓存，云函数实例复用期间有效。
const cityCache = {}
const CITY_TTL = 6 * 3600 * 1000

async function cityOf(name) {
  if (!name) return ''
  const hit = cityCache[name]
  if (hit && Date.now() - hit.at < CITY_TTL) return hit.city
  let city = ''
  try {
    const g = await geocode(name)
    if (g) city = g.city || g.province || ''
  } catch (e) {
    // 解析不出来就放弃消歧，不影响主流程
  }
  cityCache[name] = { city, at: Date.now() }
  return city
}

// 只读缓存版本：给「预算很紧、不能再多发一次外部请求」的路径用（例如发布时只有 3s 超时）
function cachedCity(name) {
  if (!name) return ''
  const hit = cityCache[name]
  return hit && Date.now() - hit.at < CITY_TTL ? hit.city : ''
}

module.exports = { geocode, regeo, poiAround, distance, parseLocation, cityOf, cachedCity }
