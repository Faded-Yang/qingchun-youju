// =============================================================
// 私有凭据模板 —— 复制为 config.local.js 后填真实值
//
//   cp config.local.example.js config.local.js
//
// config.local.js 已被 .gitignore 忽略，**不会进版本控制**。
// 取值优先级：环境变量 > config.local.js > 空值（对应功能优雅降级）
// 具体降级行为见 config.js 顶部的说明。
// =============================================================
module.exports = {
  // QQ 邮箱 SMTP 授权码（不是登录密码）
  // 邮箱设置 → 账户 → 开启 SMTP 服务 → 生成授权码
  SMTP_PASS: '',

  // 「我的 → 管理中心」自助激活管理员的口令
  // 建议改成只有你们小组知道的值；留空则关闭口令激活
  ADMIN_PASSCODE: '',

  // 高德「Web 服务」类型 Key（不是小程序 Key）
  // https://console.amap.com/dev/key/app → 新建应用 → 添加 Key → 服务平台选「Web 服务」
  AMAP_KEY: ''
}
