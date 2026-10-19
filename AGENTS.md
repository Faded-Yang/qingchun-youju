# 青春有局 · 热索引

**接手先读 `docs/HANDOFF.md`**（完整交接：状态/架构/剩余工作/课程报告方案）。
完整台账在 `docs/LEDGER-FULL.md`（死路、已验证事实、时间线）—— 按需 grep，不自动注入。

## 坐标
- 项目根 `C:\Users\95959\WeChatProjects`，小程序 `miniprogram-1/`（开发者工具导入这个）
- AppID `wxeabbdc7f0a798380`｜云环境 `cloud1-d6gsbkl7h65486073`｜单入口云函数 `gateway`（38 action）
- 已上传 **1.14.2**（M3 版）；v4 代码**未上传**
- 改 UI 前必读 `_research/DESIGN-SPEC.md`；改架构前读 `_research/ARCHITECTURE.md`
- 改主题：`_tools/gen-tokens.js` → `node` 它 → `styles/tokens.wxss`
- 验证：`_tools\gwtest\run.ps1`、`miniprogram-1\_tools\check-services.js`、`_tools\shots-v4.ps1`（串行）

## 硬约束（细则见 LEDGER-FULL §一）
1. 安卓 `env(safe-area-*)` 恒为 0 → 只用 `utils/insets.js`
2. 自定义 tabBar 拿不到 `page{}` 变量 → 它的 wxss 自带 token
3. `require('../../store')` 会炸 → 必须写 `/index`
4. 组件改了 wxml/wxss 必须 `close_project_window`+`open_project_window` 硬重载
5. 云函数部署只能 `inc-deploy --file <子目录>`（完整 deploy 会传坏路径）
6. 多个 agent 并行时**不要让它们截图**（共享模拟器，守卫命中率 0）

## 待办（P0）
1. 重写 `开发文档.md` 第十一章（现在是 M3 内容，与 v4 代码不符）
2. 上传 1.15.0
3. 深色模式 / 真机未验证；课程报告见 HANDOFF §8
