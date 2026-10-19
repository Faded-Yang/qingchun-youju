// =============================================================
// 统一调用云函数 gateway 的封装
//
// 两件事在这里收敛掉，页面只关心业务错误码：
//  1. 业务错误：{ ok:false, code, msg } → 抛出带 code 的 Error，页面按 code 处理
//  2. 基础设施错误：网络 / 云环境不可用 / 超时 → 原始 errMsg 又长又是英文，
//     直接 toast 给用户看不懂，这里翻译成人话（原始信息仍打到 console 便于排查）
// =============================================================

// 云开发的基础设施错误码 → 人话
// -601002 / -601034：云环境不可用或小程序没有云开发权限
// -502005：集合不存在（首次使用新集合时可能出现）
function infraMessage(raw) {
  const s = String(raw || '')
  if (s.indexOf('-601002') !== -1 || s.indexOf('-601034') !== -1) {
    return '云服务暂时不可用，请稍后再试'
  }
  if (s.indexOf('-502005') !== -1) return '数据正在初始化，请稍后再试'
  if (s.indexOf('-502003') !== -1) return '数据权限不足，请联系管理员'
  if (/timeout|timed out|超时/i.test(s)) return '请求超时了，请重试'
  if (/network|ERR_|网络|fail dns|fail connect/i.test(s)) return '网络不太好，检查一下网络'
  if (s.indexOf('cloud.callFunction:fail') !== -1) return '服务暂时不可用，请稍后再试'
  if (s.indexOf('cloud.uploadFile:fail') !== -1) return '图片上传失败，请重试'
  return ''
}

function isInfraError(err) {
  const raw = String((err && (err.errMsg || err.message)) || '')
  return !!infraMessage(raw)
}

function call(action, data) {
  return wx.cloud
    .callFunction({
      name: 'gateway',
      data: Object.assign({ action: action }, data || {})
    })
    .then(function (res) {
      const r = res.result || {}
      if (r.ok === false) {
        const err = new Error(r.msg || '操作失败')
        err.code = r.code || -1
        throw err
      }
      return r.data || {}
    })
    .catch(function (err) {
      console.error('[gateway.' + action + ']', err)
      const friendly = infraMessage(err && (err.errMsg || err.message))
      if (friendly) {
        // 保留原始信息用于排查，把 message 换成用户能看懂的
        err.raw = err.errMsg || err.message
        err.message = friendly
        err.infra = true
      }
      throw err
    })
}

function toastError(err, fallback) {
  const msg = (err && err.message) || fallback || '出错了，请重试'
  wx.showToast({ title: msg.length > 20 ? msg.slice(0, 20) : msg, icon: 'none' })
}

// 收集一次性订阅消息授权；返回 accept 的模板 ID 数组（模板未配置时跳过）
function requestSubs(tmplIds) {
  const ids = (tmplIds || []).filter(Boolean)
  if (!ids.length) return Promise.resolve([])
  return new Promise(function (resolve) {
    wx.requestSubscribeMessage({
      tmplIds: ids,
      success: function (res) {
        resolve(ids.filter(function (id) { return res[id] === 'accept' }))
      },
      fail: function () { resolve([]) }
    })
  })
}

module.exports = { call: call, toastError: toastError, requestSubs: requestSubs, infraMessage: infraMessage, isInfraError: isInfraError }
