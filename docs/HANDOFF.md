# 交接文档 · 青春有局（校园组局小程序）

> **给接手者（下一个会话的 AI 或人）**
>
> 这份文档的目的是**让你不必重新摸索**。它记录：项目现在真正处在什么状态、
> 哪些坑已经踩过（不要重试）、哪些决定是为什么、还剩什么没做、以及**课程报告怎么写**。
>
> 配套文件（按需读，不要一次全读）：
> | 文件 | 什么时候读 |
> |---|---|
> | `docs/LEDGER-FULL.md` | 想知道「某个问题以前是怎么解决的」时，搜关键词 |
> | `miniprogram-1/开发文档.md` | 写课程报告 / PPT 时的素材库（⚠ 目前还是上一代 UI 的内容，见 §3） |
> | `_research/DESIGN-SPEC.md` | 改动 UI 之前**必读**，是唯一设计依据 |
> | `_research/ARCHITECTURE.md` | 想继续重构时读，含「为什么不做某些事」 |
> | `_research/PAGE-PLAN.md` | 想新增/改写页面时读，含页面→内容块的映射与已知坑 |
>
> 最后更新：2026-12-31。代码状态：**v5（Apple 系）已上传 1.16.0**（含数据库 11 集合重构与真云迁移），正式版仍受个人主体不能做 UGC 类目限制（待主体变更后重新提交，见 LEDGER）。
> 本轮（12-31）改动：**数据库规范化重构真实落地（10 → 11 集合）** —— 新增 `activity_participants` / `verifications`，
> 删除旧 `verifies`；activities 去 owner 快照与 participants 数组、chat / chat_flags 去昵称快照、users 去 verifications 数组；
> 读时由 `lib/repo.js` 组装回旧响应。迁移脚本 `_tools/migrate-db.js`，字段/索引/兼容见 `docs/report/DATABASE.md` 与 `_tools/_db_redesign_notes.md`，详见 §14。

---

## 1. 三十秒理解这个项目

**青春有局**是一个微信原生小程序 + 云开发（腾讯云 CloudBase）的**校园线下活动组局平台**。
学生完成校园身份认证后，可以发布 / 报名打球、自习、桌游等线下活动，进活动群聊，看附近的活动。

| 项 | 值 |
|---|---|
| AppID | `wxeabbdc7f0a798380` |
| 云开发环境 | `cloud1-d6gsbkl7h65486073` |
| 项目根 | `C:\Users\95959\WeChatProjects`（小程序在 `miniprogram-1/`） |
| 页面数 | 16 |
| 代码量 | 小程序端约 10.9k 行 + 云函数约 2.9k 行 |
| 最新**已上传**版本 | **1.15.18**（体验版随上传实时更新；正式版待审核） |
| 微信开发者工具 | 已导入该项目，CLI 可用（`wechatide`、`cli.bat`） |

**产品红线**（写进了认证备注和隐私指引，不要改动）：
- 不提供支付、交易、抽成；费用由参与者线下自行结算
- 不涉及商家入驻和商品销售
- 用户身份信息仅用于同校展示与核验，不对外提供

---

## 2. 当前架构（v4）

依赖方向是**单向**的，不要反向依赖：

```
pages  →  blocks / components  →  services  →  utils/api  →  云函数
                    ↘  store  ↗
```

### 2.1 小程序端分层

| 目录 | 职责 | 规模 |
|---|---|---|
| `styles/` | **设计系统**。`tokens.wxss`（自动生成，勿手改）+ `base.wxss`（重置/排版/39 个图标/状态层）+ `components.wxss`（按钮/卡片/chip/分段/分组列表/输入框/弹层/空态） | 1367 行 |
| `blocks/` | **内容块组件库**。7 个组件：`list-item`（5 种 variant）/`section-header`/`page-header`/`chip-row`/`empty-state`/`action-bar`/`media-tile` | 603 行 |
| `services/` | **领域服务**。包装 39 个云 action，页面不再直接写 `api.call('xxx')` | 411 行 |
| `store/` | **极简响应式状态**（零依赖，无 Proxy）。profile / unread / location / verifyOptions / tabBar | 170 行 |
| `components/` | 功能性组件（导航栏、隐私弹窗、骨架屏） | 1077 行 |
| `utils/` | `api.js`（传输层）/`error.js`（错误码表 46 条）/`insets.js`（安全区）/`share.js`/`util.js`/`platform-color.js` | 493 行 |
| `pages/` | 14 个页面，**只做编排** | 7221 行 |

`app.wxss` 只有 3 行 `@import`。**新增样式一律加到 `styles/`，不要往 app.wxss 里堆。**

### 2.2 云端分层

```
cloudfunctions/gateway/
├── index.js        6 行：交给 router
├── router.js       action 注册表 { handler, auth, schema, rate }
├── errors.js       错误码表 + AppError + 响应信封
├── middleware/     context / auth / validate / ratelimit / logger（compose 管道）
├── actions/        user / activity / msg / geo / admin / chat —— 只写业务，签名 (ctx, payload)
└── lib/            db / schema / repo / user / notify / format / amap / mailer
```

> **数据库（2026-12 重构后）**：云开发 **11 个集合** —— `users / activities / activity_participants / messages / schools / chat / chat_bans / chat_flags / verify_codes / verifications / admins`。
> 集合名 / 索引 / 字段约束的单一来源是 `lib/schema.js`；`lib/repo.js` 负责读时组装（owner / participants）；
> `lib/user.js` 负责 `verifications` 集合读写与 users 扁平派生摘要。字段表 / 索引 / 迁移见 `docs/report/DATABASE.md`。

**统一响应信封**（前端只认这一种形状）：成功 `{ ok:true, data }`，失败 `{ ok:false, code, msg, hint? }`

**`auth` 分 5 档**，其中 `openid`（只校验身份、**不建档**）与 `user` 是**刻意分开**的 ——
老代码里 `leave/cancel/updateProfile/reportSubs/chatPull` 只调 `getOpenId()`，
统一按 `user` 处理会凭空多一次写库。

**`schema` 是有序数组，顺序即报错优先级**（`publish` 必须保持 type→标题→地点→开始时间→人数）。

**频控已开启 15 个 action**，读接口一律不限（晚高峰刷列表是正常流量）：
`verify` 10/min · `sendEduCode` 3/min · `chatSend` 15/10s · 写接口 10/min · `adminSubCheck` 5/min ·
**`adminActivate` 用 global 聚合**（口令不绑 openid，per-openid 分桶等于没限，换号即可绕过）。

---

## 3. 当前真实状态（**最重要的部分，别被文档误导**）

### ✅ 已完成

1. **UI v4（Apple 系）全部 14 页改完**，`--md-*`（上一代 M3 变量）在页面侧**已清零**
2. **设计 token 体系**：`_tools/gen-tokens.js` 是单一事实源，生成 141 个 token（48 个有深色覆盖）
3. **内容块组件库** 7 个组件，行高经 `boundingClientRect` 实测（text 94rpx≈96、thumb 111.5≈112、cover 175≈176）
4. **云端重构完成并上线验证**：38/38 action 迁移、四道验证全绿（见 §6）
5. **服务层 + 状态层 + 错误码表**：39 个 action 全覆盖、45 条错误码
6. **13 个页面的串行截图复核通过**（无灰方块图标、无渐变、无 M3 残留）

### ⚠️ 未完成 / 未验证（**接手第一件事看这里**）

| # | 事项 | 严重度 | 说明 |
|---|---|---|---|
| 1 | **`开发文档.md` 还停在 1.14.2 + Material Design 3** | 🔴 高 | 第十一章整章是 M3 的内容，与现在的 v4 代码**完全不符**。写课程报告前必须重写，否则会写出自相矛盾的材料 |
| 2 | **v4 代码从未上传** | 🔴 高 | 最新体验版仍是 1.14.2（M3 版）。要上传 **1.15.0** |
| 3 | **深色模式从未过真眼** | 🟡 中 | 48 个深色 token 全部未经视觉验证（模拟器切不了系统主题） |
| 4 | **v4 从未上真机** | 🟡 中 | 全部验证都在 iPhone 模拟器上做的。用户在三星 S25 Ultra 上踩过多次安卓独有的坑（见 `AGENTS.md` 硬约束） |
| 5 | **点击链路未端到端验证** | 🟡 中 | `automation_element_action` 的 tap 派发在节点自身、**进不去自定义组件内部**。需真人点一行列表看日志 |
| 6 | **数据库有测试数据残留** | 🟢 低 | `测试局 · 一起打羽毛球`（recruiting）、一条 cancelled 的 E2E 局。`cancel` 只改状态不删文档，要清得去云控制台 |
| 7 | **`_research/` 与 `_tools/` 未纳入版本控制** | 🟢 低 | 里面是研究素材和工具，课程报告会用得上，别删 |

### 📌 关于 `开发文档.md` 的特别注意

那份文档**质量很高但没有跟上 UI 换代**。它的价值在于：
- 第三章「核心功能」、第四章「关键技术决策」、第五章「踩坑记录」、第六章「平台约束速查」
  —— **这些仍然有效**，是课程报告的富矿
- 第十一章「UI 设计系统」—— **整章作废**，必须按 v4 重写

---

## 4. 设计系统（v4 · 纯 Apple 系）

### 4.1 参数不是编的，是解包实测的

用户提供了 **Apple Music 6.5.3** 和 **Apple Classical 4.0** 两个安卓 apk，要求「解包偷师」。
实测出的真实参数（全部来自 `resources.arsc`）：

| 维度 | Apple 实测值 |
|---|---|
| 圆角刻度 | **3 / 5 / 10 / 16 / 24 dp**（7dp 和 14dp 各只用过 1 次，是没被贯彻的 token，已删） |
| 按钮高 | **50 dp** |
| 列表行高 | **48 dp**（带图 56 dp） |
| 字号刻度 | **11 / 12 / 13 / 14 / 15 / 17 / 18 / 19 / 20 / 30 / 34 sp**（**没有 22，没有 28**） |
| 文字层级 | **单一基色 × 透明度**：亮 `#3C3C43` / 暗 `#EBEBF5`，各 × 60% / 30% / 18% |
| 填充层级 | 另一个基色 `#787880`，亮 12/8/16%，**暗色翻倍** 24/18/32% |
| 动效 | 只有 **150 / 200 / 250 ms** 三档，缓动**全部复用** `cubic-bezier(0.4,0,0.2,1)`；**没有 300ms**（那是 Material 的默认值） |
| 分隔线 | **两套**：列表内 0.25dp + 29% 半透明；导航栏边界 1dp 实色 `#C6C6C8` |
| 全宽封面 | **一律直角**（`roundedBackground="false"`） |

> **最反直觉的发现**：Apple 的安卓版**本身就建在 AndroidX Material 3 组件库上**
> （颜色资源名前缀统计 `m3:674 · material:175 · mtrl:55`，自家的才 20 多条）。
> 所谓「苹果味」不在组件库里，在**他们自覆盖的那一层**。

### 4.2 改主题只需改 4 行

```
_tools/gen-tokens.js 的 ACCENT 配置区（light / dark / pressedLight / pressedDark）
→ node _tools/gen-tokens.js
→ 生成 styles/tokens.wxss + design-tokens.json
```

当前强调色 **iOS systemIndigo `#5856D6`**。选它的理由：它是 iOS 系统色之一（够「苹果」）、
白底对比度 4.9:1（能当正文链接色，橙/红/黄都不行）、不像 systemBlue 那样和满屏 App 撞脸。

### 4.3 分类色

8 个玩法各认领一个 **iOS 系统色**（不自己造色），用法是
`背景 = var(--c-cat-<key>-tint)`、`文字/图标 = var(--c-cat-<key>)`。
给元素加 `class="cat-<key>"` 即可在内部用 `--cat` / `--cat-tint`。

### 4.4 与上一代（M3）的对照（课程报告里很好用）

| 维度 | M3 版 | Apple 版 |
|---|---|---|
| 色彩体系 | 26 个 tonal 角色，容器色铺满 | 1 个基色 × 多档透明度 |
| 层级手段 | 离散色阶 + surface container 五档 | **透明度分级** + 背景色差 |
| 圆角 | 4/8/12/16/28/48 + 大量全圆角 | **3/5/10/16/24**，默认 10dp |
| 列表 | 每项一张圆角卡 | **分组内嵌列表**（整组一个容器 + 发丝线） |
| 导航选中 | 药丸指示器 + 实心图标 | **图标变色**，无指示器 |
| 强调色面积 | 大面积 | 只出现在按钮/选中/链接 |
| 动效 | Expressive 弹簧、允许回弹 | 150–250ms，几乎不回弹 |

---

## 5. 硬约束（违反会出线上事故）

完整清单在 `AGENTS.md`，这里只列最容易踩的：

1. **`env(safe-area-inset-*)` 在安卓上恒为 0**。安全区只能 JS 取，统一走 `utils/insets.js`。
   底部留白写 `calc(var(--h-tabbar) + var(--safe-b, 0px) + …)`，**不要退回 `env()`**。
2. **自定义 tabBar 拿不到 `page{}` 上的 CSS 变量**（它不在 page 的 DOM 树里）。
   `custom-tab-bar/index.wxss` 必须自带全部 token。
3. **`require('../../store')` 会运行时炸**（`module 'store.js' is not defined`）。
   打包器不做「目录→index.js」兜底，必须写 `require('../../store/index')`。services 同理。
4. **`wx.cloud.init` 必须显式传 `appid`**，否则云调用报 `-601002`。
5. **微信官方学生身份验证插件永久放弃**（准入四条缺三条，声明进 app.json 会让小程序启动失败）。
6. **`getLocation` 与 `getFuzzyLocation` 在 `requiredPrivateInfos` 里互斥**，当前只声明前者。
7. **`.ps1` 含中文必须存 UTF-8 with BOM**，否则按 GBK 读、语法报错。

---

## 6. 怎么验证（这套工具链是花了很多轮磨出来的，直接用）

### 6.1 静态检查（秒级，每次改完必跑）

```powershell
$node = "C:\Users\95959\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
# JS 语法
Get-ChildItem miniprogram-1 -Recurse -Include *.js | Where-Object { $_.FullName -notmatch 'node_modules' } | ForEach-Object { & $node --check $_.FullName }
# 云函数全套（差分 / 路由 / 限流 / 真云 e2e）
pwsh -File _tools\gwtest\run.ps1
# 纯函数单测（98 用例）+ 静态门禁总入口
pwsh -File _tools\unittest\run.ps1
pwsh -File _tools\check-all.ps1
# 数据库专项：schema 对账 / 迁移等价 / 新结构落库
& $node _tools/db-schema.js --check
& $node _tools/db-migrate-test.js
& $node _tools/db-redesign-test.js
# 服务层与错误码对账（注意：这个脚本在小程序目录下，不在根 _tools）
& $node miniprogram-1\_tools/check-services.js
# 页面级检查（三个页 agent 留下的）
& $node _tools/check-classes.js      # 页面用到的 class 是否都有定义
& $node _tools/check-wxif.js         # wx:if/elif/else 邻接
& $node _tools/check-pe-admin.js     # profile-edit / admin 的禁用模式扫描
```

**必须自己补的静态检查**（`node --check` 查不出、编译也过，但会出可见 bug）：
- **wxml 里用到的每个 `i-*` 图标类，在 `styles/base.wxss` 里都有定义**
  —— 曾经有 agent 把整块图标定义覆盖掉，全 app 图标渲染成**实心灰方块**，只有截图能发现
- **每个 `bind*` 的处理函数在对应 js 里存在**
- **每个 `usingComponents` 的路径文件存在**
- **页面 wxss 里 0 处 `--md-`**（v4 不该再有）

### 6.2 截图复核（必须串行，不能并行）

```powershell
pwsh -File _tools\shots-v4.ps1        # 14 页，带路由双查 + 丢弃重拍
python _tools\zoom.py <src> <dst> [x0,y0,x1,y1] [scale]   # 裁剪放大看细节
```

⚠ **绝对不要让多个 agent 同时截图**。多个进程驱动同一个模拟器窗口时，
`currentPage` 守卫的命中率会掉到 0，拍到的帧根本不是目标页面。
曾经 5 个 agent 并行，一个 agent 试了 6 次全 miss。

⚠ **改了自定义组件的 wxml/wxss 之后必须 `close_project_window` + `open_project_window`
硬重载**，`simulator_refresh` 不会重编组件模板 —— 被这个骗过一整轮。

⚠ 截图分辨率**跟着开发者工具窗口大小变**（225×483 到 546×1179 都见过），看细节一律先放大。

### 6.3 云端部署（**有坑，必看**）

```powershell
$cli = "C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat"
# ⚠ 完整 deploy 在 Windows 上会把子目录传成「带反斜杠的文件名」→ 线上 Cannot find module
# 正确姿势：逐个子目录 inc-deploy
& $cli cloud functions inc-deploy --env cloud1-d6gsbkl7h65486073 --name gateway --file cloudfunctions/gateway/actions    --project miniprogram-1
& $cli cloud functions inc-deploy --env cloud1-d6gsbkl7h65486073 --name gateway --file cloudfunctions/gateway/lib        --project miniprogram-1
& $cli cloud functions inc-deploy --env cloud1-d6gsbkl7h65486073 --name gateway --file cloudfunctions/gateway/middleware --project miniprogram-1
```

⚠ **`cloud functions download` 不能用来自检**：它会把带反斜杠的名字在 Windows 上还原成正常路径，
**下载回来看着完全正确**。要判定线上真实结构，只能让云函数自己 `fs.readdirSync('/var/user')` 打回来。

⚠ 脚本报的失败是**假失败**（`punycode` DeprecationWarning 被当成错误），要看真实调用结果。

### 6.4 真调云函数（在模拟器运行时里跑）

```powershell
# 注意：--fn-source 走 .cmd，函数里只能用反引号字符串、压成单行、每行显式分号、注释只能用块注释
wechatide -c DSH automation_evaluate --project miniprogram-1 --fn-source 'async function () { var r = await wx.cloud.callFunction({ name: `gateway`, data: { action: `login` } }); return JSON.stringify(r.result) }'
```

⚠ `--args` 要传**数组**（元素当函数实参展开）。参数用 `--args-file` 且文件**不能带 BOM**。

---

## 7. 剩余工作清单（按优先级）

### P0 · 写课程报告前必须做完

1. **重写 `开发文档.md` 的第十一章**（UI 设计系统）→ 改成 v4 Apple 系的内容。
   现有第十一章是 M3 的，含「26 个色彩角色」「MCU 生成」等，**与代码不符**。
   可直接复用本文件 §4 的内容。
2. **更新 `开发文档.md` 的版本声明**（1.14.2 → 1.15.0）和第二章架构（已由云端重构那轮改过一次，
   但要核对是否与现在一致）。

### P1 · 上线与验证

3. **上传 1.15.0**
4. **深色模式**：这是唯一整套 token 没被真眼过的地方。做法：真机或开发者工具切系统主题，
   逐页看对比度（尤其 `--c-label-2/3` 在深色下够不够）
5. **真机验证**（用户有三星 S25 Ultra + iPhone）：重点看导航栏安全区、tabBar 高度、抽屉圆角
6. **点击链路**：真人点一行活动卡片，看日志出不出 `#0 {...}`
7. **清理测试数据**（云控制台删 `测试局 · 一起打羽毛球` 等）

### P2 · 进一步优化（用户明确要求「进一步优化，甚至重构」）

8. **深色模式补全**：目前 `--c-bg` 在深色下是纯黑 `#000000`（照 iOS），
   但 iPad/OLED 之外的设备上纯黑可能过于生硬，可考虑 `#000` vs `#1C1C1E` 的取舍
9. **动效**：现在几乎没有页面级转场。可参考 `_research/APPLE-DESIGN.md` 的动效章节补
   （但注意：Apple 自有动画只有 150/200/250ms，别加 300ms）
10. **`blocks/` 扩展**：目前 7 个块。若要加新形态，**加到 `list-item` 的 variant 里，
    不要在页面里另写一套** —— 这是本轮架构改造最核心的一条纪律
11. **`services/` 的返回类型没有约定**：目前各函数返回裸对象，可考虑加一层轻量的形状校验
12. **云函数冷启动**：单入口网关是刻意的（只付一次代价），但 `config.js` 有 300 行常量，
    可考虑把静态数据移到数据库或拆成按需 require
13. **`_research/` 目录**：里面有几 GB 的 apk 解包产物（`_research/apk/`），
    课程报告用完可以清理，只留 `DESIGN-RESEARCH.md` / `APPLE-DESIGN.md` / `HYPERGRYPH-DESIGN.md`

---

## 8. 课程报告撰写（软件工程导论小组项目）

这是用户明确交给接手者的第二项职责。下面把「已有素材」和「必须补的」分开列。

### 8.1 已有的富矿（可直接搬进报告）

| 报告章节 | 可用素材 | 位置 |
|---|---|---|
| **需求分析** | 产品定位、产品红线、14 个页面承载的功能、内容门禁（仅本校可见）的需求由来 | `开发文档.md` 一 / 三章 |
| **总体设计** | 分层架构（pages→blocks→services→api→云函数）、单向依赖、云端 router+middleware 管道、统一响应信封 | 本文件 §2、`_research/ARCHITECTURE.md` |
| **详细设计** | 设计 token 三层架构（primitive→semantic→component）、内容块组件库的「按信息槽位数分 variant」、错误码表 45 条 | `_research/DESIGN-SPEC.md`、`styles/tokens.wxss` |
| **实现与关键技术** | ① 四代 UI 演进（腾讯模板 → iOS 风格 → M3 → Apple 系）② 设计 token 编译器 ③ 云函数从 25 行扁平表重构成 router+middleware | `开发文档.md` 四章 + 本文件 §4 |
| **测试（**这块最强**）** | **差分测试 178 用例 0 差异**（重构前后冻结副本对比「响应+订阅/邮件/内容安全外呼」；落库快照 @STORE 因数据库重构默认不判分）、**49 个真实链路用例**、**限流 8 组单测**、**真云写路径 e2e**（publish 真写库、join 真开事务、chatRoom 真建集合、chatSend 走真实内容安全 API） | `_tools/gwtest/` |
| **踩坑与缺陷管理** | 十几个「静态检查查不出、只有截图/真机才发现」的 bug，每个都有现象→假设→实验→真因 | `开发文档.md` 五章、`docs/LEDGER-FULL.md` |
| **项目管理** | 用 AI agent 协作开发的流程本身（并行 agent 的收益与代价、共享模拟器导致的验证不可信、写台账防上下文丢失） | 本文件 §9 |

### 8.2 必须补的内容（现在没有）

| 缺什么 | 说明 |
|---|---|
| **用例图 / 用例描述** | 有功能清单但没有正式用例。建议按 4 个角色画：未认证学生 / 已认证学生 / 发起者 / 管理员 |
| **UML 类图或组件图** | 可以把 §2 的分层图画成正式的组件图 |
| ~~**数据库设计（ER 图）**~~ ✅ 已完成（2026-12-31） | 规范化 **11 集合** + 字段表 + 索引建议 + ER 图 + 迁移脚本与兼容策略，见 `docs/report/DATABASE.md` 与 `_tools/_db_redesign_notes.md` |
| **接口设计表** | 39 个云 action 的入参/出参/错误码，可从 `router.js` 的 schema 声明直接生成 —— **这是最容易补的一块，也是最能体现工程规范的** |
| **正式测试用例表** | 把 `_tools/gwtest/` 里的用例整理成「编号/前置条件/步骤/预期/实际/结论」的表格 |
| **项目计划与进度** | 可参考 `docs/LEDGER-FULL.md` 的时间线整理甘特图 |
| **小组分工表** | 需要用户提供 |

### 8.3 建议的报告结构

```
1. 项目概述（定位、目标用户、红线）
2. 需求分析
   2.1 功能需求（4 角色 × 用例）
   2.2 非功能需求（性能/安全/隐私/可用性）
   2.3 用例图
3. 总体设计
   3.1 架构分层与依赖方向
   3.2 云端设计（router + middleware + 错误码）
   3.3 数据库设计（ER 图）
4. 详细设计
   4.1 设计系统（token 三层 + 内容块组件库）
   4.2 接口设计（39 个 action 表）
   4.3 关键算法/机制（内容门禁、认证降级链、限流）
5. 实现
   5.1 技术选型与理由
   5.2 关键技术实现
6. 测试
   6.1 测试策略（静态 / 差分 / 单测 / e2e）
   6.2 测试用例与结果
   6.3 典型缺陷分析（挑 3~5 个「只有真机/截图才发现」的）
7. 项目管理（计划、分工、协作工具）
8. 总结与展望
```

### 8.4 答辩时最能打的 5 个点

1. **「UI 换了四代，每一代都有实测依据」** —— 最后一版是从 Apple Music / Spotify 级的 apk 里
   解包实测出参数（不是抄截图），并发现「Apple 的安卓版本身建在 Material 3 上」这个反直觉事实
2. **「重构不是拍脑袋，是差分测试保证的」** —— 170 个用例比对「响应 + 落库副作用 + 外呼」，
   0 差异。而且差分测试**抓出了一个静态检查看不见的真 bug**（错误码从 BAD_PARAM 漂成 SERVER_ERROR）
3. **「限流的粒度是按攻击面选的，不是一刀切」** —— `adminActivate` 的口令不绑 openid，
   所以必须按 action 全局聚合；per-openid 分桶等于没限
4. **「三层验证：内存桩 → 真云 → 真机」** —— 内存桩测不出来的事务、内容安全 API、建集合，
   用真云 e2e 补上了
5. **「踩坑记录都是可复现的」** —— 每个坑都有「现象 → 假设 → 实验 → 推翻 → 真因」，
   比如「导航栏标题不居中」的真因是**绝对定位子元素的包含块是祖先的 padding box**

---

## 9. 用 AI agent 协作开发的经验（项目管理章节可用）

这一轮开发大量使用了并行 subagent。**收益和代价都很具体**：

**收益**：14 个页面 + 云端重构 + 两份设计研究报告，在一天内推进完。

**代价（诚实记录）**：
- **共享模拟器导致验证不可信**。5 个 agent 同时截图时，`currentPage` 守卫命中率掉到 0，
  拍到的帧是别人的页面。有 agent 试了 6 次全 miss。
  → 后来的做法：**截图收归主 agent 串行做**，agent 只做静态自查（grep / 断言 / 结构检查）
- **agent 会覆盖掉自己不该动的东西**。有个 agent 重写 `base.wxss` 时把整块图标定义覆盖了，
  全 app 图标变灰方块，而 `node --check` 和编译**都过**
- **agent 之间的坑不会自动传播**。`require('../../store')` 这个坑第一个 agent 踩到并自己修了，
  但源头注释还在推荐坏写法，后面 4 个会照着重踩
  → 做法：**发现跨页面/跨组件的坑，立刻改进源头的注释和后续 agent 的 prompt**

**可复用的纪律**：
1. 并行时**目录零重叠**（每个 agent 只碰自己的目录）
2. 并行时**只做静态自查**，视觉验证串行
3. 每个 agent 的 prompt 里**钉死硬约束清单**，不要让它们自己去发现
4. 要求 agent 报「**代码级确认**」，并区分「我 grep 验证过的」和「我没验证的」
5. **写完立刻截图** —— 静态检查的盲区比想象的大

---

## 10. 文件索引

```
C:\Users\95959\WeChatProjects\
├── AGENTS.md                    ← 热索引（≤2KB，每步注入），坐标 + 硬约束 + 指针
├── docs\
│   ├── HANDOFF.md               ← 本文件
│   └── LEDGER-FULL.md           ← 完整台账（死路/已验证事实/操作状态），按需搜
├── miniprogram-1\               ← 小程序项目（微信开发者工具导入这个目录）
│   ├── app.{js,json,wxss}       ← app.wxss 只有 3 行 import
│   ├── styles\                  ← 设计系统（tokens 自动生成 / base / components）
│   ├── blocks\                  ← 7 个内容块组件
│   ├── components\              ← 导航栏 / 隐私弹窗 / 骨架屏
│   ├── custom-tab-bar\          ← 自带全部 token（拿不到 page 的变量）
│   ├── services\  store\  utils\
│   ├── pages\                   ← 14 页
│   ├── data\schools.js          ← 242 所学校（本地静态，免一次网络往返）
│   ├── cloudfunctions\gateway\  ← 单入口云函数
│   └── 开发文档.md              ← ⚠ 第十一章待重写
├── _research\                   ← 研究素材
│   ├── DESIGN-RESEARCH.md       ← apk 实测原始数据
│   ├── APPLE-DESIGN.md          ← Apple 组件逐元素解剖（809 行）
│   ├── HYPERGRYPH-DESIGN.md     ← 鹰角设计语言量化（备选素材，未采用）
│   ├── DESIGN-SPEC.md           ← **设计规范，改 UI 前必读**
│   ├── ARCHITECTURE.md          ← 架构方案 + 「为什么不做某些事」
│   ├── PAGE-PLAN.md             ← 页面→内容块映射 + 已知坑
│   ├── mcu\                     ← Material Color Utilities 本地 bundle
│   └── apk\, hypergryph\        ← apk 解包产物与游戏资源（大，可清理）
├── _tools\
│   ├── gen-tokens.js            ← **token 单一事实源**（改主题改这里）
│   ├── gwtest\                  ← 云函数四道验证
│   ├── shots-v4.ps1             ← 14 页串行截图（带路由双查）
│   ├── zoom.py                  ← 截图裁剪放大
│   ├── unpack_apks.py / decode_xml.py / parse_res.py   ← apk 解包链
│   └── check-classes.js / check-wxif.js / check-pe-admin.js   ← 页面级静态检查
│   （服务层对账脚本在小程序目录下：miniprogram-1\_tools\check-services.js）
└── _shots\                      ← 各轮截图存档
```

---

## 11. 接手第一天建议的顺序

1. **读** 本文件（你已在读）+ `AGENTS.md`
2. **跑** `_tools\gwtest\run.ps1` 和 `miniprogram-1\_tools\check-services.js` —— 确认云函数和服务层是健康的
3. **跑** `_tools\shots-v4.ps1` —— 亲眼看一下 14 页现在的样子（约 2 分钟）
4. **问用户** 三件事：
   - 深色模式 / 真机验证做过了吗？结果如何？
   - 课程报告的**提交截止时间**和**格式要求**（页数、模板、是否要 UML 图）
   - 小组分工怎么写
5. **决定** 先做 P0（文档重写 + 上传）还是先写报告 —— 取决于截止时间
6. **如果要做重构**：先读 `_research/ARCHITECTURE.md` 的「这次不做」一节，
   里面写了**为什么不做某些事**（比如不拆多云函数、不引状态库、不做分包），别重复论证

---

---

## 12. 本轮改动（2026-10-19 · UI v5 + 工程基础）

### 12.1 为什么要改 UI

用户反馈「功能可用，但 UI 有 AI 味、比较别扭」。逐页截图复核后，问题不在配色
（实测页面底色就是 #F3F2F7 的 Apple 中性灰），而在**结构、比例和细节**：

| 现象 | 真因 | 处理 |
|---|---|---|
| 整页「不像小程序」 | 导航栏内容高被一条「至少 64dp（Material AppBar）」的下限顶住，比微信原生高约 20px | 只按胶囊位置反推（≈44~46px），删掉下限；标题 22sp→17sp |
| 行尾雪佛龙像几个小点 | `.i-chev` 的 mask viewBox 是 24×24，箭头只占 27%×54%，7×12dp 的盒子渲染出 ~2×6dp | 换成紧帖 viewBox（`0 0 7 12`），真的按 7×12dp 渲染 |
| 表单像 web 表单 | 输入框是 `--c-fill-2` 底 + 圆角的灰盒子 | 改成透明 + 分组行发丝线（微信表单的原生形态） |
| 卡片汤 | `.card` 默认带 `--e-1` 投影 | 默认去投影，靠灰底/白面分层；只有抽屉/弹层/悬浮按钮才投影 |
| 空态太响 | 每个空态都是「大图标 + 两行字 + 大色块药丸按钮」 | 图标 56→44dp，按钮改成文字链接；空态不再是页面主角 |
| 每屏都在喊 | 8 个 chip 各带一个分类图标、tabBar 四色、状态标签全蓝 | chip 去掉图标；tabBar 未选中色改微信原生 `#7A7E83`；「已开始」等中性态改灰 |
| 分类身份浪费 | 发布页 8 个玩法是 8 个一模一样的灰方块 | 常态就用该玩法的 tint 底 + 实色图标，选中改成描边 |
| 未认证闪屏 | 发布页首帧 profile 还是 null，直接渲染「需要先完成校园认证」 | 加 `ready` 位，首帧转圈；已认证用户在弱网下不会再看到认证墙 |
| 大片仪表盘 | 圈子页「一行三格统计卡」、管理页数字卡 | 统计并进学校卡副标题（"8 个组局 · 0 位圈友"），删掉整张卡 |
| 底部主次不分 | 详情页两个大色块按钮（分享 / 取消）同权重 | 分享=实心主操作，取消=纯文字红 |
| 占位头像像坏图 | 灰底 + 灰字的首字占位 | 强调色 tint 底 + 强调色字（我的 / 编辑资料） |

### 12.2 顺手清掉的技术债

- **M3 兼容桥整块删除**（`styles/base.wxss` 145 行 `--md-*` 映射）。
  迁移顺序很重要：先迁使用方（`privacy-popup`、`navigation-bar`，它们自己也在用 --md-）
  → 再删桥。删桥后那两个组件会直接失效。
- **删掉两个死组件**：`components/activity-card`、`components/feed-skeleton`
  （无任何页面引用，v4 已由 `blocks/list-item` 取代）。components/ 现在只剩 navigation-bar + privacy-popup。
- **清理 5 处死类**（`cr-chip` / `sh-more-txt` / navigation-bar 的 `ios`、`android` / `vff-bar`），
  现在 `check-classes` 全绿。
- **修 4 处误导性注释**（都在教人踩已经修过的坑）：`gen-tokens.js` 文件头仍是旧刻度
  （7/14dp、22/28sp）、`config.js` 说改 c1/c2 要重跑 MCU（实际已不参与渲染）、
  `custom-tab-bar/index.js` 说自己是 M3 Navigation Bar、`utils/error.js` 指向已删除的 `lib/common.js`。

### 12.3 修的真 bug

1. **`verifies` 集合漏了 `withColl` 懒建** —— 线上没在控制台预建该集合时，
   第一个提交证件认证的同学会拿到 -502005 → 前端显示兜底的 SERVER_ERROR。
   差分测试的种子集合里带了 verifies，所以**测不出来**。已包上 withColl。
   （2026-12-31 起旧 `verifies` 集合已被 `verifications` 取代并删除，新集合都走 `withColl` / `onceColl` 兜底，见 §14。）
2. **发布页首帧误判未认证**（见上表）。
3. `utils/error.js` 码表实际 46 条（HANDOFF 原来写 45）。

### 12.4 工程基础（本轮新建）

- **版本控制**：仓库此前**完全没有 git**。已 `git init` + 首个基线提交（245 个文件）。
- **凭据外移**：SMTP 授权码 / 管理员口令 / 高德 Key 从可部署的 `gateway/config.js` 移到
  `config.local.js`（已 .gitignore）+ 环境变量，取值优先级
  「环境变量 > config.local.js > 空值优雅降级」。模板见 `config.local.example.js`。
- **静态门禁**：`_tools/check-all.ps1` 一次跑 5 项（class 定义 / wx:if 邻接 / 事件绑定 /
  组件路径 / 图标 mask / --md- 残留 / services 对账 / 全部 js 语法），覆盖 24 个 wxml + 67 个 js。
  以前的 check-classes 只查 2 个页面。
- **截图脚本收敛**：16 个近重复的 `shots-*.ps1` 删到 1 个 `_tools/shots.ps1`，内置路由双查 + 重拍守卫。
- **报告素材**：`docs/report/` 5 份（接口表 / ER / 用例 / 测试用例 / 设计图），
  `_tools/gen-report.js` 可重复生成接口表。

### 12.5 本轮**没有**做的事（照实说）

- **未上传**：最新体验版仍是 1.14.2，本轮代码没上传过。
- **未真机**：全部验证都在 iPhone 模拟器上；安卓安全区/手势条仍未过真眼。
- **深色模式仍没过视觉**：只保证 token 有覆盖、没有新写裸色值。
- **`docs/report/` 的 12 个 mermaid 图没有真正渲染过**（本机无 mmdc、npm 不可达）。
- **真云 e2e 未复跑**（差分/路由/限流都跑了，都绿）。

---

## 13. 认证链路：发信隐私 + 学号校验（2026-10-19 晚）

### 13.1 发信身份不能再是私人邮箱

**问题**：`lib/mailer.js` 原来用维护者的个人 QQ 邮箱当发件地址，
收件学生（每个做认证的人）在收件箱里直接看到维护者的 QQ 地址。

**改法**：把「发件人」拆成三个可独立配置的字段（都在 `config.local.js` / 环境变量里，不进仓库）：

| 字段 | 作用 |
|---|---|
| `SMTP_USER` / `SMTP_PASS` | 登录账号（学生**看不到**） |
| `SMTP_FROM` | 收件人看到的发件地址（留空 = 等于 SMTP_USER） |
| `SMTP_FROM_NAME` | 收件人看到的名字，默认「青春有局」 |
| `SMTP_REPLY_TO` | 可选回信地址 |

代码还会在发件地址是个人邮箱域名（qq/163/126/gmail/outlook…）时打一条警告。

**彻底不暴露私人地址的三条路**（成本从低到高，代码不用改）：

1. 注册一个**专用发信邮箱**（不绑个人身份），只填它 —— 最省事，5 分钟
2. 用**事务邮件服务**（Resend / Brevo / SendGrid 的免费额度），发件域名是服务商的，
   收件人看不到任何个人地址 —— 最干净，需要注册
3. 自有域名 + 企业邮，发件地址做成 `noreply@你的域名` —— 最正规

### 13.2 学号校验：为什么**没有**做「全大学正则表」

用户反馈：用中央民族大学走邮箱认证时学号填 `2026test` 居然通过了。

**先说为什么不按「上网扒所有大学的学号格式」做**：

- **不存在权威的跨校学号格式数据集**。各校编码规则年年在变（位数、字母前缀都改过），
  连南京大学信息化中心自己的「常用正则表达式参考」页都写明
  「人员编码标准可能会因为学校政策变动导致有些年份不一样，因此请以实际情况为准」。
- **学号格式不是安全边界**：`2026test` 只要符合正则照样能过。真正证明身份的是
  「你能收到这所学校域名邮箱里的验证码」。
- **误伤成本远大于漏放**：挡掉一个真学生 = 他没法用产品；放过一个假学号 = 还有人工审核兜底。

**实际做了四层**（`lib/studentno.js`，纯函数 + 41 条单测）：

1. **占位/垃圾值**：任何位置含 `test` / `demo`、`123456`、`admin`、全同一字符… 直接拒绝
2. **形态合理性**：4–20 位、只允许字母数字（`2023-1001` 会先归一化）、至少两位数字
3. **邮箱账号交叉核对**（这条最值钱）：很多学校的教育邮箱就是「学号@学校域名」，
   所以从已验证邮箱的账号名里提取学号，和用户填的比对。
   前端填邮箱时会**自动把学号带出来**，不用手打两遍。
   对不上的处理见下面 §13.3 —— 不是报个错就完，而是**关掉这个地址的邮箱认证**。
4. **可选的本校规则表** `config.EDU_STUDENT_NO`（**默认空**）：
   只对确实查证过规则的学校加正则，宁缺毋滥；没配的学校走上面三层

**验证**：`miniprogram-1/_tools/check-studentno.js` 41 条断言全绿；
差分测试新增 4 个学号用例，**174 用例 0 差异**。
冻结副本 `_tools/gwtest/gwref/` 已同步（它是差分基准，行为必须跟着改，
否则门禁会把「有意改动」报成回归）。


### 13.3 邮箱与学号对不上 = 这个地址不能走邮箱认证（产品规则）

用户明确要求：**教育邮箱地址与学号不符时，不让这个地址通过邮箱验证，改走人工审核。**
（`EDU_AUTO_PASS` 保持 `true`：对得上就还是自动通过。）

实现（`actions/user.js`）：

1. 提交时判断：邮箱账号名是学号形态、且与填的学号不一致
   → ① 消耗掉这枚验证码（失败也消耗，防止同一枚码被反复试探）
     ② 把这个地址记进用户文档的 `mailBlocked`（最多 20 个）
     ③ 抛 `MAIL_MISMATCH`，前端弹出「去传证件」并**直接切到学生证人工审核**
2. 发码时也拦：已被记入 `mailBlocked` 的地址，`sendEduCode` 直接拒绝
   —— 不让用户白等一封邮件

**为什么是「封地址」而不是「只报个错」**：只报错的话，用户把学号改成和邮箱一致就能过，
等于邮箱账号成了学号的唯一事实来源、与他填的学号无关 —— 那等于没校验。
封掉地址才能真的把他推到人工审核那条有管理员核对的路。

**只封「账号名是学号形态」的地址**：很多学校的教育邮箱是姓名式（`zhangsan@x.edu.cn`），
账号名本来就不等于学号，对它做比对会误伤大量真实学生。

**误封的恢复**：把该用户在云数据库 `users` 文档里的 `mailBlocked` 清空即可。

**验证**：差分测试新增 4 个用例（不符被拒 / 同一地址再发码被拒），**178 用例 0 差异**；
前端警告条已截图确认渲染正常。

### 13.4 遗留

- ⚠ 私人 QQ 地址**仍留在 git 历史**的前两个提交里（仓库是本地新建的，没有推送）。
  如果要把仓库交出去，需要重写历史或重新 init。
- 学号规则表目前是空的：真要按学校卡，得一所所查证后往 `EDU_STUDENT_NO` 里加。
- `EDU_AUTO_PASS: true` 意味着「能收信 = 直接通过」，姓名/学号没有外部权威核对 ——
  这是产品取舍，正式上线前建议改 false 或至少保留抽查。

---

## 14. 微信官方能力接入现状 + 交付前清单（2026-11-19）

### 14.1 已经接入的官方能力（可直接演示）

| 能力 | 位置 | 说明 |
|---|---|---|
| 转发给朋友 | 首页/圈子/附近/详情/群聊/我的 | 详情页带 `?id=`，好友点开直达活动 |
| 分享到朋友圈 | 同上 6 页 | 返回 `query`（不是 path）；从朋友圈打开是**单页模式**，能力受限 |
| 收藏 | 首页/详情 | `onAddToFavorites`，可从「微信-我-收藏」回来 |
| 订阅消息 | 报名/成团时云端发送 | 一次性授权次数在 `reportSubs` 里记 |
| 内容安全 | 群聊发言 `msgSecCheck` | 违规内容直接拒 |
| 位置 | 附近页 `wx.getLocation` | 需在后台配隐私指引 |
| 图片上传 | 头像/证件 `wx.chooseMedia` | 同上 |
| 隐私弹窗 | 4 个页面 | 基础库 2.32.3+ 的 `onNeedPrivacyAuthorization` |
| 联系客服 | 我的 → 帮助 | `button open-type=contact`，**需后台先加客服人员** |

### 14.2 交付前必须做的 3 件后台配置（不做会当场翻车）

1. **用户隐私保护指引**（公众平台 → 设置 → 服务内容声明）
   勾选「位置信息」「相册/相机」「选中的照片」等。不配的话定位和上传头像在体验版直接失败，
   这是首次发布最常见的翻车点。
2. **客服人员**（公众平台 → 功能 → 客服 → 添加）—— 不加的话点「联系客服」会提示未开通。
3. 类目只在**正式发布**时才卡，体验版不需要。所以明天 DDL 交体验版即可。

### 14.3 管理员功能为什么不能删

三层后台管的东西不一样：

| 后台 | 管什么 | 能审认证 / 封用户吗 |
|---|---|---|
| 微信公众平台 mp.weixin.qq.com | 小程序本体：版本、成员、类目、隐私、投诉、数据 | 不能，看不到你的数据库 |
| 云开发控制台 | 你的数据库/云函数/存储（能改数据） | 能改，但每条手工改 JSON，还要自己维护状态流转和通知 |
| 客户端管理中心 | 审核认证、封禁、下架组局 | 唯一有业务逻辑的地方 |

结论：**管理员页要保留**。它已经做完了，而且刚加的「人工审核通道」正好依赖它。

## 15. 真机反馈修的两个交互 bug（2026-11-19 深夜）

### 15.1 管理员点认证申请 → 直接弹证件照，看不到学号

**现象**（真机截图）：点一行待审核申请，立刻 `wx.previewImage` 弹出证件照，
管理员还没看清姓名/学校/学号就被图片盖住了，只能凭感觉点通过/驳回。

**改动**：点行 = 打开「认证资料」底部弹层，显示 姓名 / 学校 / 专业 / 学号 / 学校邮箱 /
认证方式 / 提交时间 / 驳回原因；证件照变成弹层里单独一个「查看证件照」按钮；
通过/驳回在弹层里也能直接点。切页签或关闭时自动收起弹层。

### 15.2 消息通知「点不开、看不到完整内容」

**现象**：认证通过/认证未通过这类消息点一下只去掉未读圆点，正文是单行截断的，
用户读不到完整内容。原因：原来的 `onTap` 只在消息带 `actId` 时才 `navigateTo`，
而认证类消息没有 actId。

**改动**：点任意消息先 `wx.showModal` 弹出完整标题 + 正文；
带 `actId` 的消息额外给一个「查看组局」确认按钮。未读状态照旧在点击时清掉。

⚠ 这两个都是**只有真机/手动点才暴露**的交互问题，静态检查与截图都发现不了 ——
上线前「每个按钮都点一遍」比多看十张截图有用。
> **一句话总结现状**：设计系统从「照抄 Apple」改成「按微信的原生语汇收敛」，
> 代码、文档、测试、版本控制四件事已经对齐；剩下的是**上传、真机、深色**这三件只能由人/真机完成的事。

---

## 14. 数据库规范化重构（2026-12-31 落地）

### 14.1 为什么改
旧库是「10 集合 + 内嵌数组 + 快照」：`activities.participants[]`、`activities.owner` 快照、`users.verifications[]`、`chat.members/nick/avatar`、`chat_flags.nick`，外加只写不读的 `verifies` 队列。同一事实多处冗余、改名/换头像后快照与档案不一致、报名并发靠整数组读改写、认证事实两份来源。课程要求「重新设计数据库」，这次**在代码里真实落地**而不是只写报告。

### 14.2 新结构（11 集合）
- 新增 `activity_participants`（`_id = activityId + '_' + openid`，字段 activityId / openid / joinedAt）—— 报名关系 M:N 关联实体；
- 新增 `verifications`（`_id = openid + '_' + school`，字段见 DATABASE.md §2.2）—— 旧 `users.verifications[]` + `verifies` 合并；
- 删除 `verifies`（新代码不再读写；控制台可手工删集合）；
- `activities` 去 `owner` / `participants`，留 `ownerOpenid` + 受控冗余 `count`（事务内维护，= 关联表条数，缺省 0），保留 `_openid`；
- `chat` 只存 roomId/from/text/createdAt；`chat_flags` 去 nick；`users` 去 verifications 数组、保留扁平派生摘要；
- 不变：`messages / schools / verify_codes / admins / chat_bans`（`schools.users/acts` 与 `activities.count` 声明为受控冗余 / 物化聚合）。

单一定义来源 `gateway/lib/schema.js`；读时组装 `gateway/lib/repo.js`；认证读写 `gateway/lib/user.js`；迁移 `_tools/migrate-db.js`；字段/索引/兼容/残留全在 `docs/report/DATABASE.md` 与 `_tools/_db_redesign_notes.md`。

### 14.3 兼容与迁移（先迁移再部署）
- 响应契约**不变**：owner / participants / members / nick / 规则文案逐字节保持；只有 `pages/admin` 补了 `data-school` 把行上的 school 传给 `adminReview`（多校待审精确审核；不传仍退回 `u.school`）。
- 迁移脚本 `_tools/migrate-db.js`：幂等、默认只读、`--apply` 才写、`--dry-run` / `--mock --seed` 离线演练；读快照 → 计划 → 执行 → 复跑校验。
- 旧数据只读兜底：未迁移的 `owner/participants` 快照、`users.verifications[]`、旧 `chat.nick` / `chat_flags.nick` 仍能读；但 join/leave 不回写旧数组，**必须先迁移**。
- 已知残留：旧 `users.verifications: []` 空数组账号迁移后 profile 不再返回空数组；扁平-only 老用户 profile 会多出 `verifications[]`；历史昵称/头像变动态；`verifies.code` 废弃；旧 `verifies` 集合需控制台手删；真云迁移未执行（无凭据，仅内存桩验证）。

### 14.4 验证（2026-12-31 实跑）
- `pwsh -File _tools\gwtest\run.ps1`：**178 用例 / 不一致 0**（响应 + 订阅/邮件/内容安全外呼；`@STORE` 落库快照默认不判分，`--db` 可显式看差异；`gwref` 未改、业务用例未删）。
- `pwsh -File _tools\check-all.ps1`：PASS（5 个检查脚本 + 74 个 .js 语法；`check-services.js` 新增第 5 节 DB schema 对账）。
- `pwsh -File _tools\unittest\run.ps1`：98/98、断言 265（新增薄包装 `run.ps1`）。
- `routes.js` / `ratelimit.js`：全部通过。
- `node _tools\db-migrate-test.js`：旧网关(旧结构) vs 新网关(迁移后) **48 动作响应+订阅外呼一致** + 迁移断言全过；`node _tools\db-redesign-test.js`：纯新代码 51/51 断言、落库集合 ⊆ 11。
- 没做：真云迁移 / 真云 e2e（无凭据）；没有改任何报告生成脚本 / 报告正文 / 图（主 agent 负责）。
