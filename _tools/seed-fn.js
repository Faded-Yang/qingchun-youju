async function () {
  const mk = (type, title, desc, location, needNum, days, costMode, costAmount) => ({
    type: type, title: title, desc: desc, location: location,
    startTime: Date.now() + days * 86400000,
    needNum: needNum, costMode: costMode, costAmount: costAmount,
    visibility: 'public', subs: false
  })
  const list = [
    mk('sport', '东区体育馆打羽毛球，缺 2 人', '每周三固定局，新手也欢迎，拍子可以借。', '清华大学东区体育馆', 6, 1, 'aa', 0),
    mk('meal', '五道口新开的日料，AA 探店', '人均 80 左右，晚上 7 点店里见。', '五道口购物中心 3F', 4, 2, 'aa', 0),
    mk('script', '周末硬核推理本，就差一位', '《年轮》六人本，缺一个逻辑担当。', '中关村大街 27 号剧本杀店', 6, 3, 'fixed', 128)
  ]
  const out = []
  for (let i = 0; i < list.length; i++) {
    try {
      const r = await wx.cloud.callFunction({ name: 'gateway', data: Object.assign({ action: 'publish' }, list[i]) })
      out.push(r.result && r.result.ok ? 'ok' : JSON.stringify(r.result))
    } catch (e) {
      out.push('ERR ' + (e && e.errMsg))
    }
  }
  return JSON.stringify(out)
}
