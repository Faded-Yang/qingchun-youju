// =============================================================
// 领域服务汇总出口
//
// 页面按需具名引入：const activity = require('../../services/activity')
// 也可以整体引入：const services = require('../../services/index')   // ← /index 必须写全
//
// ⚠ **不能写 `require('../../services')`**：打包器不做「目录 → index.js」兜底，只补 `.js`
//   再查表，于是运行时抛 `module "services.js" is not defined`。（store/ 同理。）
//
// 为什么两套都留着：整体引入读起来短（services.activity.listActivities），
// 但小程序是按文件打包的，只 require 一个子模块时不该把 admin 那 12 个函数
// 也拖进页面包 —— 管理端页面很少，没必要让每个用户都下载。
// =============================================================
module.exports = {
  user: require('./user'),
  activity: require('./activity'),
  geo: require('./geo'),
  message: require('./message'),
  chat: require('./chat'),
  admin: require('./admin')
}
