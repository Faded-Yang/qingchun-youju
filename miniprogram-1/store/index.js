// =============================================================
// 极简响应式 store（零依赖，手写）
//
// 只管「跨页面共享 + 需要自动刷新」的 5 个东西：profile / unread / location /
// verifyOptions / tabBar。**页面的列表数据一律不要塞进来** —— 全局单例存页面
// 数据，返回页面时就会看到上一次的残留，这类 bug 极难复现。
//
// 为什么不用 Proxy：小程序基础库对 Proxy 的支持不一致（低版本基础库、部分
// 安卓内核行为不同），一个**静默失效**的响应式比没有响应式更难查。这里用最笨的
// 「脏值比较 + 全量通知」，在任何基础库上行为都一样；订阅者只有个位数，
// 全量通知的开销可以忽略。
//
// 用法：
//   const store = require('../../store/index')   // ← /index 必须写全！
//   const off = store.subscribe(s => this.setData({ unread: s.unread }))
//   onLoad() { store.refreshUnread() }
//   onUnload() { off() }            // 必须取消，否则页面销毁后 setData 会报错
//
// ⚠ **不能写 `require('../../store')`**：小程序的打包器**不做「目录 → index.js」兜底**，
//   只会补一个 `.js` 再去查表，于是运行时抛 `module "store.js" is not defined`。
//   同理 services/ 下的子模块写 `require('../../services/activity')`，
//   而整个 services 包要写 `require('../../services/index')`。
// =============================================================
const user = require('../services/user')
const message = require('../services/message')

// 档案 30 秒内不重复拉：14 个页面各自 app.ensureUser(true) 是当前最主要的
// 重复请求来源，切几个 tab 就能打出十几次 login
const PROFILE_TTL = 30 * 1000

const initialState = {
  profile: null, // { _id, nick, avatar, verifyStatus, school, ... }
  unread: 0,
  location: null, // { lng, lat, address }
  verifyOptions: null, // 由页面通过 setState 写入，避免两个页面各拉一次
  tabBar: { selected: 0 }
}

let state = Object.assign({}, initialState)
let listeners = []
let profileFetchedAt = 0
let inflight = null

// store.ready：页面 await 它来替代各自的 app.ensureUser(true)。
// 永不 reject —— 档案拉失败只是没头像，不该打断页面初始化流程。
let resolveReady = null
const ready = new Promise(function (r) { resolveReady = r })

function getState() {
  return state
}

// 脏值比较：浅比较，够用且可预测（深层比较会掩盖「新对象但内容相同」的写入）
function setState(patch) {
  if (!patch) return state
  const keys = Object.keys(patch)
  let dirty = false
  for (let i = 0; i < keys.length; i++) {
    if (state[keys[i]] !== patch[keys[i]]) { dirty = true; break }
  }
  if (!dirty) return state // 值没变就不通知，避免订阅者空 setData
  state = Object.assign({}, state, patch)
  notify()
  return state
}

function notify() {
  // 先 copy：订阅者可能在回调里 unsubscribe，直接遍历会漏掉后面的订阅者
  const arr = listeners.slice()
  for (let i = 0; i < arr.length; i++) {
    try {
      arr[i](state)
    } catch (e) {
      // 一个页面订阅者炸了不能连累其它页面
      console.error('[store] listener error', e)
    }
  }
}

// 返回取消订阅函数（页面 onUnload 里必须调用）
function subscribe(fn) {
  if (typeof fn !== 'function') return function () {}
  listeners.push(fn)
  return function unsubscribe() {
    listeners = listeners.filter(function (f) { return f !== fn })
  }
}

// =============================================================
// 语义化 action
// =============================================================

// force = true 表示跳过 TTL（改完资料、认证通过后立刻要新数据时用）
function loadProfile(force) {
  if (!force && state.profile && Date.now() - profileFetchedAt < PROFILE_TTL) {
    return Promise.resolve(state.profile)
  }
  // 并发去重：三个页面同时 onLoad 也只发一次 login
  if (inflight) return inflight

  inflight = user
    .login()
    .then(function (res) {
      profileFetchedAt = Date.now()
      setState({ profile: (res && res.profile) || null })
      return state.profile
    })
    .catch(function (e) {
      console.error('[store] loadProfile failed:', e && e.message)
      return state.profile
    })
    .then(function (p) {
      inflight = null
      return p
    })
  return inflight
}

function refreshUnread() {
  return message
    .unreadCount()
    .then(function (r) {
      setState({ unread: Number(r && r.count) || 0 })
      return state.unread
    })
    .catch(function () {
      // 角标不是关键路径：失败就保留旧值，不要弹错误打断用户
      return state.unread
    })
}

// 定位回调和 wx.onLocationChange 会反复触发，坐标没变就不通知 ——
// 否则附近页会跟着重新请求一次接口
function setLocation(loc) {
  if (!loc || !loc.lng || !loc.lat) return state.location
  const next = { lng: Number(loc.lng), lat: Number(loc.lat), address: loc.address || '' }
  const prev = state.location
  if (prev && prev.lng === next.lng && prev.lat === next.lat && prev.address === next.address) {
    return prev
  }
  setState({ location: next })
  return state.location
}

// 自定义 tabBar 每个页面都要在 onShow 里同步选中态，收敛成一个 action
function setTabBarSelected(i) {
  const n = Math.max(0, Math.floor(Number(i) || 0))
  if (state.tabBar.selected === n) return n
  setState({ tabBar: { selected: n } })
  return n
}

const store = {
  getState: getState,
  setState: setState,
  subscribe: subscribe,
  loadProfile: loadProfile,
  refreshUnread: refreshUnread,
  setLocation: setLocation,
  setTabBarSelected: setTabBarSelected,
  ready: ready
}

// 模块加载即启动：页面 require 到它的时候档案已经在路上了。
// 前提是 wx.cloud.init 已经跑过（app.js onLaunch 里），而页面模块的求值
// 一定发生在 onLaunch 之后，所以顺序是安全的。
loadProfile().then(function () { resolveReady(store.getState()) })

module.exports = store
