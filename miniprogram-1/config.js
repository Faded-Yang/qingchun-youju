// =============================================================
// 全局配置（可自行修改）
// =============================================================
const config = {
  // 云开发环境 ID。留空 = 使用小程序默认绑定的云环境
  CLOUD_ENV: 'cloud1-d6gsbkl7h65486073',

  // 小程序 AppID。
  // 为什么必须显式写在这里：开发者工具切到「多端应用模式」时，运行时身份会变成
  // wxext 开头的外部标识，不再是小程序 AppID，此时 wx.cloud.init 必须显式传 appid
  // 才能连上本小程序的云环境；不传就会报 -601002（云服务不可用），
  // 而切回小程序模式又正常 —— 现象很迷惑人，所以这里固定写死。
  // 参考：https://dev.weixin.qq.com/docs/framework/dev/cloud
  APPID: 'wxeabbdc7f0a798380',

  // 客户端展示用版本号（页脚/关于）。发版时改这一处。
  VERSION: '1.15.20',

  // ---- 订阅消息模板 ID（与云端 cloudfunctions/gateway/config.js 保持一致）----
  // 字段名规则：编号 = 关键词在模板中的位置，前缀 = 类型 → thing1 / time2 / thing3
  // ①「报名成功通知」发给报名者
  NOTICE_JOIN_TMPL: 'KU5lKr51iuLjgbse99UXt5m5V6Va5MxKEc93LJrU7tI',
  // ②「报名结果通知」发给发布者与全部参与者（成团时）
  NOTICE_GROUP_TMPL: 'K9Y3ck1Mv4O8QeMrx1HSw_d6jwEwU7EpnjkMvYNPS2I',

  // 注意：认证是否「提交即通过」由【云端】配置决定，不在这里配。
  // 见 cloudfunctions/gateway/config.js 的 AUTO_VERIFY（false = 走真实核验：
  // 教育邮箱验证码 或 证件照片 + 管理员审核）。
  // 这里原来有一个同名 AUTO_VERIFY，但全项目没有任何地方读它，已删除以免误导。

  // 组局分类（ico 为 app.wxss 里的线性图标类名，不再使用 emoji）
  //
  // ⚠ c1/c2 字段是历史遗留，**已经不参与任何渲染**，改它们不会改变 App 的任何颜色。
  // 8 个玩法真正用的颜色由 _tools/gen-tokens.js 的 CATEGORY 配置决定
  // （每个玩法认领一个 iOS 系统色），生成到 styles/tokens.wxss 的
  // --c-cat-<key> / --c-cat-<key>-tint。
  // 页面里要上色就写 class="cat-<key>"，然后用 var(--cat) / var(--cat-tint)。
  // 想改玩法颜色：改 gen-tokens.js 的 CATEGORY，然后 node _tools/gen-tokens.js。
  ACTIVITY_TYPES: [
    { key: 'script',  name: '剧本杀',  ico: 'i-drama',   c1: '#7C6BFF', c2: '#5146D6', tags: '硬核推理 · 欢乐本' },
    { key: 'escape',  name: '密室逃脱', ico: 'i-escape',  c1: '#7C3AED', c2: '#4C1D95', tags: '机械 · 恐怖 · 沉浸' },
    { key: 'esports', name: '电竞开黑', ico: 'i-esports', c1: '#2F80ED', c2: '#0F4C9E', tags: '王者 · 英雄联盟 · 吃鸡' },
    { key: 'sport',   name: '打球运动', ico: 'i-sport',   c1: '#27AE60', c2: '#14683B', tags: '篮球 · 羽毛球 · 跑步' },
    { key: 'meal',    name: '约饭探店', ico: 'i-meal',    c1: '#FF8A3D', c2: '#D95D19', tags: '火锅 · 日料 · 新店' },
    { key: 'travel',  name: '出游搭子', ico: 'i-travel',  c1: '#00B8A9', c2: '#00706A', tags: '爬山 · 露营 · 逛展' },
    { key: 'study',   name: '学习组队', ico: 'i-study',   c1: '#EB5E7C', c2: '#A93254', tags: '自习 · 期末 · 竞赛' },
    { key: 'other',   name: '其他玩乐', ico: 'i-party',   c1: '#5D6D7E', c2: '#34495E', tags: '桌游 · K歌 · 电影' }
  ]
}

// key -> 分类详情
config.TYPE_MAP = config.ACTIVITY_TYPES.reduce((m, t) => {
  m[t.key] = t
  return m
}, {})

module.exports = config
