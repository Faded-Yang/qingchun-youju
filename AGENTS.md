# 青春有局 · 热索引

接手先读 `docs/HANDOFF.md`；完整台账 `docs/LEDGER-FULL.md`（死路/已验证事实，按需 grep）。
报告 `docs/report/`；改 UI 读 `_research/DESIGN-SPEC.md`，改架构读 `_research/ARCHITECTURE.md`。

## 坐标
- 根 `C:\Users\95959\WeChatProjects`，小程序 `miniprogram-1/`；AppID `wxeabbdc7f0a798380`
- 云环境 `cloud1-d6gsbkl7h65486073`｜单入口云函数 `gateway`（38 action）
- 上传 **1.15.9**；⚠ 体验版仍指向 1.14.2（换版本只能后台「版本管理→选为体验版」，CLI 无接口）
- 凭据 `gateway/config.local.js`（gitignore）；改主题 `node _tools/gen-tokens.js`

## 验证
```
pwsh -File _tools\check-all.ps1         # 静态门禁 5 项
pwsh -File _tools\gwtest\run.ps1       # 云函数差分 178 用例
pwsh -File _tools\shots.ps1 _shots\now  # 12 页截图（串行）
```

## 硬约束（细则见 LEDGER-FULL §一）
1. 安卓 `env(safe-area-*)` 恒为 0 → 只用 `utils/insets.js`
2. 自定义 tabBar 拿不到 `page{}` 变量 → 它的 wxss 自带 token
3. `require('../../store')` 会炸 → 必须写 `/index`
4. 改自定义组件的 wxml/wxss 必须硬重载（close+open_project_window），否则非 tab 页纯空白
5. 云函数只能 `inc-deploy --file <子目录>`（完整 deploy 会传坏路径，线上挂过）
6. 多 agent 并行时不要让它们截图（共享模拟器）
7. 样式里不写 `--md-*`：v3 兼容桥已删，只有 v4 token
8. 改 WXS 必须 `cli upload` 验证（`compile` 不校验）。WXS 仅 ES5 子集：不能 `Number()`/`parseInt`/
   `Math.*`，不能 `new Date()`（用 `getDate()`，否则整页白屏）
9. 页面级 WXS 的 `ownerInstance` **没有 `setState/getState`**，调用会静默中断处理器
   → 状态用 WXS 模块级变量；验证触摸用 `automation_element_action --action longpress`

## 待办（P0）
1. 1.15.9 真机验收：WXS 抽屉拖动、消息面板、认证审核弹层、深色模式
2. `docs/report/` mermaid 图未渲染，答辩前用 mermaid.live 过一遍
3. 真云 e2e（`gwtest/e2e-*.js`）未复跑
