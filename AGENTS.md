# 青春有局 · 热索引

接手先读 `docs/HANDOFF.md`；台账 `docs/LEDGER-FULL.md`（死路/已验证事实，按需 grep）。
改 UI 读 `_research/DESIGN-SPEC.md`；报告素材 `docs/report/`。

## 坐标
- 根 `C:\Users\95959\WeChatProjects`，小程序 `miniprogram-1/`；AppID `wxeabbdc7f0a798380`
- 云环境 `cloud1-d6gsbkl7h65486073`｜单入口云函数 `gateway`（39 action）
- 上传 **1.16.0**（2026-12-31，数据库重构为 11 集合）；正式版待主体变更后重新提交审核；体验版随上传实时更新（用户反馈）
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
8. WXS 仅 ES5 子集（无 Number/parseInt/Math/new Date、不能嵌套 function）；改 WXS 必须
   `cli upload` 验证（`compile` 不校验）；页面级无 `setState/getState` → 用模块级变量；
   验触摸用 `automation_element_action --action longpress`
9. 同一节点别同时绑 `bindtap` 和 touch 手势：tap 抢事件会把抽屉 toggle 到另一端（一滑就弹顶）；
   点击判定放 WXS touchend（位移<2px 且时长<260ms）
10. 定位隐私接口必须与 `app.json` 的 `requiredPrivateInfos` 一致：
    `getLocation` 与 `getFuzzyLocation` 互斥（不能同时声明）；**代码里已删掉 getFuzzyLocation 调用**，
    现在声明 6 项（getLocation / chooseLocation / choosePoi / chooseAddress / startLocationUpdate / onLocationChange）。
    再调用未声明接口，提交审核会弹「接口未正确配置在 app.json」；不声明则线上能力不可用。

## 待办（P0）
1. **正式版被驳回（个人主体不能做「社交-笔记」UGC）**：1.16.0 已上传体验版；需企业/个体工商户主体（主体变更 或 新注册）后重新提交审核；见 LEDGER 2026-12-18
2. **第 7–13 题交付在 `docs/report/第7-13题/`**（README 为索引）；13 题互评表姓名已填（4 人），待补学号/角色
3. 真云 e2e（`gwtest/e2e-*.js`）未复跑
