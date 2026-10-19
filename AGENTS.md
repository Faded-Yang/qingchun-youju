# 青春有局 · 热索引

**接手先读 `docs/HANDOFF.md`**（状态/架构/剩余工作/报告方案）。
完整台账 `docs/LEDGER-FULL.md`（死路、已验证事实、时间线）—— 按需 grep，不自动注入。
课程报告素材在 `docs/report/`（接口表/ER/用例/测试用例/设计图）。

## 坐标
- 项目根 `C:\Users\95959\WeChatProjects`，小程序 `miniprogram-1/`（开发者工具导入这个）
- AppID `wxeabbdc7f0a798380`｜云环境 `cloud1-d6gsbkl7h65486073`｜单入口云函数 `gateway`（38 action）
- 已上传 1.14.2；当前代码（v5 UI）**未上传**
- **版本控制已建立**（2026-10-19 首个提交）；凭据在 `gateway/config.local.js`（已 gitignore）
- 改 UI 前读 `_research/DESIGN-SPEC.md`；改架构前读 `_research/ARCHITECTURE.md`
- 改主题：改 `_tools/gen-tokens.js` 配置区 → `node` 它 → `styles/tokens.wxss`

## 验证（三条，按顺序）
```
pwsh -File _tools\check-all.ps1        # 静态门禁 5 项（24 wxml + 67 js）
pwsh -File _tools\gwtest\run.ps1      # 云函数差分 170 用例 / 路由 / 限流
pwsh -File _tools\shots.ps1 _shots\now # 12 页截图（必须串行）
```

## 硬约束（细则见 LEDGER-FULL §一）
1. 安卓 `env(safe-area-*)` 恒为 0 → 只用 `utils/insets.js`
2. 自定义 tabBar 拿不到 `page{}` 变量 → 它的 wxss 自带 token
3. `require('../../store')` 会炸 → 必须写 `/index`
4. 改了**自定义组件**的 wxml/wxss 必须 `close_project_window`+`open_project_window` 硬重载
   （不重载时非 tab 页会渲染成**纯空白**，且 JS 语法检查全过 —— 本轮又踩了一次）
5. 云函数部署只能 `inc-deploy --file <子目录>`（完整 deploy 会传坏路径）
6. 多个 agent 并行时**不要让它们截图**（共享模拟器，守卫命中率 0）
7. 别再往样式里写 `--md-*`：v3 兼容桥已删除，现在只有 v4 token

## 待办（P0）
1. 上传 1.15.0（真机 + 深色模式均未验证）
2. `docs/report/` 的 12 个 mermaid 图未真正渲染过（无 mmdc），答辩前用 mermaid.live 过一遍
3. 真云 e2e（`gwtest/e2e-*.js`）本轮未复跑
