// =============================================================
// 领域服务的统一出口（内部模块，页面不要直接 require 它）
//
// 为什么单独一层而不是每个 service 各写一遍 try/catch：
//   错误只有「转成 AppError 再抛」这一种正确写法，复制 6 份就会有 6 个
//   慢慢跑偏的版本（有人忘了带 code、有人把 infra 吞了）。
//   更关键的是：页面从此只 import services/*，不 import utils/api，
//   「谁在调云函数」就只有一个答案。
// =============================================================
const api = require('../utils/api')
const AppError = require('../utils/error').AppError

async function invoke(action, payload) {
  try {
    return await api.call(action, payload || {})
  } catch (e) {
    // 这里必须 throw：调用方（页面）靠 catch 决定弹窗还是 toast，
    // 吞掉错误会让页面停在 loading 态。
    throw AppError.from(e)
  }
}

module.exports = { invoke: invoke }
