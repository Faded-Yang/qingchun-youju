# 组内参考包 · 作业第 4–8 题

> 用途：给负责「用例图 / 活动图 / 需求优先级 / 体系结构 / 界面设计」的同学，直接从这里取**本项目真实内容**，
> 不用重新调研、也不要编造。每条结论都能在上表列出的文件里找到出处。
> 生成时间：2025-11-20　对应代码版本：小程序 1.15.14 / 云函数 39 action。

## 0. 素材索引（先看这里）

| 需要什么 | 一手素材位置 | 说明 |
| --- | --- | --- |
| 真实界面截图 | `_shots/` 目录 | `home-*.png`、`admin-*.png`、`publish-place.jpg`、`picker5.jpg` 等；建议统一用 iOS 模拟器截图 |
| 接口设计表（39 个 action） | `docs/report/INTERFACE.md` | **脚本生成**，入参/出参/错误码/频控齐全，可直接引 |
| 数据库与索引 | `docs/report/DATABASE.md` | 集合、字段、索引 |
| 用例清单（已有初稿） | `docs/report/USECASES.md` | 可在此基础上改写为 UML 图 |
| 测试用例（178 条） | `docs/report/TESTCASES.md` | 做「验收标准」或附录很有用 |
| 设计说明 | `docs/report/DESIGN.md` | 分层、模块、取舍记录 |
| 问卷与统计 | `docs/report/SURVEY.md` + `校园组局小程序需求调查报告.docx` | 15 份有效问卷，所有百分比可直接引用 |
| 代码 | `miniprogram-1/` | 页面 15 个、云函数单入口 `gateway` |

渲染 mermaid：把下面的代码块贴到 <https://mermaid.live> 即可导出 PNG/SVG。

---

## 1.（作业第 4 题）用例图 + 核心用例详述

### 1.1 参与者（Actor）

| 参与者 | 说明 | 身份判定方式 |
| --- | --- | --- |
| **访客** | 未登录/未认证用户，只能浏览公开列表与详情（受限组局会显示锁定卡） | 无 openid 或 `verifyStatus != verified` |
| **认证学生** | 完成校园认证的学生，可发布、报名、退出、聊天 | `users.verifyStatus = verified` |
| **组局发起者** | 认证学生中「某条组局的 owner」 | `activities.owner.openid` |
| **管理员** | 审核认证、下架组局、禁言、查看运营数据 | `admins` 集合成员或 `ADMIN_PASSCODE` 激活 |

> 注意：**发起者不是独立 Actor**，而是认证学生在特定组局上的角色——画图时用「泛化」或直接标注，别画成并列参与者。

### 1.2 用例清单（全部对应真实功能）

| 用例 | 入口页面 | 对应云函数 action | 关键错误码 |
| --- | --- | --- | --- |
| 浏览组局广场 / 本校列表 | `pages/home` | `list` | — |
| 查看组局详情（含受限遮罩） | `pages/detail` | `detail` | `NOT_FOUND` |
| **报名参加组局** | `pages/detail` | `join` | `LOCKED` / `ACT_CLOSED` / `OWN_ACT` / `ACT_STARTED` / `DUP_JOIN` |
| 退出组局 | `pages/detail` | `quit` | `NOT_JOINED` |
| 取消组局（发起者） | `pages/detail` | `cancel` | `NO_PERM` |
| 发布组局（地图选点） | `pages/publish` → `pages/place-picker` | `publish` | `NOT_VERIFIED` |
| 附近组局（地图 + 距离排序） | `pages/nearby` | `nearbyActs` | — |
| 我的组局 | `pages/mylist` | `myActs` | — |
| 组局内聊天 | `pages/chat` | `chatList` / `chatSend` | `BANNED` |
| 校园认证（学生证 / 校园邮箱） | `pages/verify-form` | `issueCode` / `verify` | `CODE_INVALID` / `BAD_STUDENT_NO` / `MAIL_MISMATCH` / `EDU_NOT_SUPPORT` |
| 审核认证申请 | `pages/admin` | `adminVerifications` / `adminReview` | `NOT_ADMIN` |
| 下架组局 / 禁言 | `pages/admin` | `adminCancelAct` / `adminBan` | `NOT_ADMIN` |
| 接收通知 | `pages/messages` | `messages` / `readMsg` | — |

### 1.3 用例图（mermaid 源）

```mermaid
graph LR
  V(("访客"))
  S(("认证学生"))
  A(("管理员"))
  O(("组局发起者"))

  S -.泛化.-> V
  O -.泛化.-> S

  V --> UC1[浏览组局列表]
  V --> UC2[查看组局详情]
  S --> UC3[发布组局]
  S --> UC4[报名参加组局]
  S --> UC5[退出组局]
  S --> UC7[附近组局]
  S --> UC8[组局内聊天]
  S --> UC9[校园认证]
  S --> UC10[接收通知]
  O --> UC6[取消组局]
  A --> UC11[审核认证申请]
  A --> UC12[下架组局]
  A --> UC13[禁言用户]

  UC3 -.include.-> UC9
  UC4 -.include.-> UC14[校验认证与名额]
  UC3 -.extend.-> UC15[地图选点]
  UC10 -.extend.-> UC16[订阅消息推送]
```

### 1.4 核心用例详述（按课本 114 页例 4.8 的写法）

**用例名称**：报名参加组局
**参与者**：认证学生（主）、组局发起者（次）
**触发条件**：用户在组局详情页点击「立即报名」

**前置条件**
1. 用户已登录（有 openid）；
2. 组局存在且未删除；
3. 用户已完成校园认证（未认证时按钮引导去认证）。

**后置条件**
- 成功：`activities.participants` 追加该用户、`count` +1；若达到 `needNum` 则 `status` 改为 `matched` 并写入 `matchedAt`；给用户与发起者各写一条站内消息，并在授权的情况下发订阅消息；
- 失败：组局数据不发生任何变化（服务端先校验、后单次写）。

**主事件流**
1. 用户在详情页点击「报名」；
2. 客户端调用 `join` action，携带组局 id；
3. 服务端按中间件链校验：登录态 → 频控 → 参数 schema → 业务规则；
4. 服务端读取组局，逐条校验（见备选流）；
5. 服务端构造新的参与者数组与人数，计算是否成团；
6. 服务端**一次性**更新组局文档（人数、状态、成团时间）；
7. 服务端写站内消息（「你已报名…当前 n/N 人」），若成团则改为「已满员组队成功」；
8. 返回最新组局与 `matched` 标志，客户端刷新按钮状态与人数。

**备选流（全部有真实错误码，写在 `actions/activity.js`）**

| 编号 | 条件 | 处理 | 错误码 |
| --- | --- | --- | --- |
| A1 | 组局不存在/已删除 | 中止，提示「组局不存在或已删除」 | `NOT_FOUND` |
| A2 | 组局仅对本校认证用户开放且用户不满足 | 中止 | `LOCKED` |
| A3 | 组局状态不是 `recruiting`（已满员/已结束） | 中止，提示已满员或已结束 | `ACT_CLOSED` |
| A4 | 报名自己的组局 | 中止 | `OWN_ACT` |
| A5 | 已过开始时间 | 中止 | `ACT_STARTED` |
| A6 | 重复报名 | 中止 | `DUP_JOIN` |
| A7 | 未完成认证 | 中止并引导认证（发布路径同规则） | `NOT_VERIFIED` |

**业务规则**
- 成团判定：`count >= needNum` → `status = matched`；
- 报名与成团在**同一次文档更新**中完成，避免「人数到了但状态没改」；
- 通知分两层：站内消息（一定写）+ 订阅消息（用户授权过才发）。

**相关数据**：`activities`（title / needNum / count / participants[] / status / matchedAt）、`users`（verifyStatus / nick）、`messages`。

---

## 2.（作业第 5 题）活动图：报名 → 成团

```mermaid
flowchart TD
  A([开始：用户点击报名]) --> B{已登录?}
  B -- 否 --> B1[跳转登录/授权] --> Z([结束：未报名])
  B -- 是 --> C{已校园认证?}
  C -- 否 --> C1[提示去认证 NOT_VERIFIED] --> Z
  C -- 是 --> D[读取组局详情]
  D --> E{组局存在?}
  E -- 否 --> E1[提示组局不存在 NOT_FOUND] --> Z
  E -- 是 --> F{仅本校可见且不满足?}
  F -- 是 --> F1[提示 LOCKED] --> Z
  F -- 否 --> G{状态 recruiting?}
  G -- 否 --> G1[提示已满员/已结束 ACT_CLOSED] --> Z
  G -- 是 --> H{是自己的组局?}
  H -- 是 --> H1[提示 OWN_ACT] --> Z
  H -- 否 --> I{已过开始时间?}
  I -- 是 --> I1[提示 ACT_STARTED] --> Z
  I -- 否 --> J{已在参与者中?}
  J -- 是 --> J1[提示 DUP_JOIN] --> Z
  J -- 否 --> K[追加参与者，count + 1]
  K --> L{count >= needNum?}
  L -- 是 --> M[status = matched，记录 matchedAt]
  L -- 否 --> N[status 保持 recruiting]
  M --> O[写站内消息：报名成功 / 已满员成团]
  N --> O
  O --> P{用户授权过订阅消息?}
  P -- 是 --> Q[发送订阅消息]
  P -- 否 --> R[仅站内消息]
  Q --> S[返回最新组局给客户端]
  R --> S
  S --> T([结束：报名成功])
```

**说明（写报告时可展开）**
- 这道题的关键不是画对箭头，而是**说明分支从哪来**：A1–A7 每条都对应代码里一行校验，报告里可以贴 `actions/activity.js` 的片段作为依据；
- 「成团」是本业务的核心状态跃迁（`recruiting → matched`），它触发通知，也是订阅消息的挂载点——这一点在问卷里得到印证：73.3% 的人希望「有人报名」时收到提醒，53.3% 希望「成团」时收到提醒；
- 备选：如果要画「发布组局」的活动图，分支包括：未认证拦截、标题/时间校验、地图选点回填、经纬度透传、地理编码失败降级。

---

## 3.（作业第 6 题）需求优先级分析

### 3.1 数据来源

15 份有效问卷（大一至研究生，全部在读学生），5 级量表均值 + 多选题占比。完整数据见 `docs/report/SURVEY.md`。

### 3.2 方法：影响 × 成本 四象限

- **影响**：问卷里的功能重要性均值（1–5）或痛点占比；
- **成本**：本项目实际实现成本（人日，按已完成的真实工作量估：云函数改造 / 页面开发 / 第三方接入分级）。

| 需求 | 影响（数据） | 成本 | 象限 | 决策 |
| --- | --- | --- | --- | --- |
| 按时间筛选（今天/明天/本周） | 重要性 **3.93（第 1）** | 低（列表加筛选参数） | **先做** | 已排期（首页 chips 可复用） |
| 校园实名认证 | 重要性 **3.87**；73.3% 支持 | 高（证件上传 + 人工审核 + 邮箱验证码） | **重投** | 已实现（含人工审核通道） |
| 按距离排序 / 附近地图 | 重要性 **3.73** | 中（地图 + 定位 + 距离计算） | **先做** | 已实现（附近页） |
| 报名/成团通知 | 重要性 3.53；73.3% 要「有人报名」提醒 | 中（订阅消息模板 + 授权） | **先做** | 已实现 |
| 一键分享到微信群 | 3.47 | 低 | 先做 | 已实现（转发/朋友圈） |
| 活动内群聊 | 3.47；且 20% 建议「完善程序内沟通」 | 中（消息列表 + 订阅推送） | 随后 | 已实现 |
| 发起人历史组织记录 | 3.47 | 低（按 owner 聚合） | 随后 | 待做 |
| 仅本校可见（强制） | **3.33（最低）** | 低 | **降级** | 改为**可选**可见范围，不强制 |

### 3.3 MoSCoW 汇总（可直接放报告）

| 级别 | 内容 | 依据 |
| --- | --- | --- |
| **Must** | 发布、报名、退出、校园认证、本校/公开可见范围、通知 | 无此则业务不成立；认证是安全的底线（66.7% 担心信息泄露） |
| **Should** | 附近地图、时间筛选、分享、聊天、发起人记录 | 问卷重要性 3.47–3.93，且能显著降低沟通成本 |
| **Could** | 活动后互评、同院系优先推荐、紧急联系人 | 46.7% / 26.7% / 13.3% 选择，价值明确但可延后 |
| **Won't（本期）** | 支付/AA 收款、陌生人 1v1 社交、跨校组局 | 60% 只接受 AA 但无支付诉求；且跨校与安全模型冲突 |

### 3.4 一段可抄的结论

> 调查推翻了我们最初的一个假设：原以为「只对本校可见」是最重要的信任机制，但它在 8 项功能里排最后（3.33），
> 而「显示对方院系和年级」（60%）比「校园实名认证」（46.7%）更能提升参与意愿。
> 这说明用户要的不是「隔离」，而是「可判断」——因此我们把可见范围改为可选，并在详情页展示院系/年级。

---

## 4.（作业第 7 题）体系结构设计

### 4.1 逻辑视图（必做）

**分层与单向依赖**（页面不允许直接调 `utils/api`，更不允许直接调云函数）：

```mermaid
graph TD
  P["pages/ · 15 个页面<br/>只做交互与渲染"] --> B["blocks/ · 复用块<br/>list-item / chip-row / empty-state…"]
  P --> C["components/ · 基础组件<br/>navigation-bar / privacy-popup / tab-bar"]
  P --> S["services/ · 领域服务<br/>activity / user / admin / geo / message / circle"]
  S --> U["utils/api.js · 唯一调用云函数的地方"]
  S --> E["utils/error.js · AppError + 码表"]
  P --> ST["store/ · 全局状态<br/>profile / unread / TTL 缓存"]
  U --> CF["云函数 gateway"]
  CF --> MW["middleware · logger → ratelimit → auth → validate"]
  MW --> R["router.js · 39 action + auth 档位 + schema + 频控"]
  R --> ACT["actions/ · 6 个业务模块"]
  ACT --> LIB["lib/ · db / user / amap / mailer / notify / studentno"]
```

**各层职责（报告里逐层写一段）**

| 层 | 职责 | 约束 |
| --- | --- | --- |
| `pages/` | 交互、渲染、页面级状态 | 只能调 `services/` |
| `services/` | 业务语义封装（如 `publishActivity`）、统一错误转换 | 不写 UI，不直接拼 action 名到页面 |
| `utils/api.js` | 云函数调用、统一信封解包 | 全站唯一出口 |
| `middleware/` | 日志、频控、鉴权、参数校验 | 顺序固定，路由声明式挂载 |
| `router.js` | 39 个 action 的路由表 | auth 档位：`none` / `openid` / `user` / `admin` |
| `actions/` | 业务逻辑（`(ctx, payload) => data`） | 统一 `bad(msg, code)` 抛错 |
| `lib/` | 可复用基础设施 | 纯函数优先，便于差分测试 |

### 4.2 开发视图（必做）

**目录结构**（写报告时贴树状图，只到二级）

```text
WeChatProjects/
├─ miniprogram-1/                 # 小程序工程（开发者工具导入这个目录）
│  ├─ pages/ (15)                 # 页面
│  ├─ blocks/ components/         # 复用块与基础组件
│  ├─ services/                   # 领域服务
│  ├─ utils/                      # api / error / insets / platform-color / share
│  ├─ store/                      # 全局状态
│  ├─ styles/                     # tokens.wxss（脚本生成）+ base/components
│  ├─ cloudfunctions/gateway/     # 单入口云函数：router + middleware + actions + lib
│  └─ _tools/                     # check-*.js（静态门禁）、gwtest（差分测试）
├─ docs/                          # HANDOFF / LEDGER-FULL / report
└─ _tools/                        # gen-tokens.js / gen-report.js / shots.ps1
```

**工具链与质量门禁（这是加分项，务必写）**

1. **设计令牌单一来源**：`_tools/gen-tokens.js` → 生成 `styles/tokens.wxss`，颜色/字号/间距/圆角全部由脚本产出，避免手写魔法数字；
2. **静态门禁** `_tools/check-all.ps1`（5 项）：class 未定义检查、`wx:if` 配对、WXML 绑定与组件声明、服务层规范、学号规则单测，外加 `node --check` 全量语法；
3. **云函数差分测试** `_tools/gwtest/`：保留重构前的冻结副本，对 178 个用例比对「响应 + 落库 + 外呼」，重构期间**0 不一致**；
4. **接口文档自动生成**：`_tools/gen-report.js` 从 `router.js` 生成 `docs/report/INTERFACE.md`（39 action / 16 个 schema / 15 个频控），自检不通过就不出文件；
5. **版本管理**：git，提交按「功能/修复/文档」分块，凭据放 `config.local.js` 并 gitignore。

### 4.3 物理视图（必做）

```mermaid
graph LR
  U["微信客户端<br/>iOS / Android"] -->|HTTPS| CB["微信云开发 · 云函数 gateway<br/>Node.js 运行时"]
  U -->|wx.cloud.callFunction| CB
  CB --> DB[("云数据库（10 个集合）<br/>users / activities / messages / favorites<br/>admins / chat_flags / chat_bans<br/>schools / verifies / verify_codes")]
  CB --> CS[("云存储<br/>verify/ · avatar/")]
  CB --> SMTP["QQ 邮箱 SMTP<br/>（校园邮箱验证码）"]
  CB --> AMAP["高德 Web 服务<br/>geocode / regeo / poiAround"]
  CB --> SUB["微信订阅消息<br/>报名 / 成团 模板"]
  U -->|原生能力| MAP["微信内置地图<br/>（附近页 / 选点页）"]
```

**部署形态**：单入口云函数（39 action 共用一份代码，冷启动更省）；云数据库 10 个集合
（users / activities / messages / favorites / admins / chat_flags / chat_bans / schools / verifies / verify_codes）；
云存储 2 个业务目录（`verify/`、`avatar/`）；
外部依赖 3 个（SMTP、高德、订阅消息），全部做了失败降级（如高德不可用时发布退回「仅文本地点」）。

### 4.4 运行视图（选做，但建议写，很好拿分）

**一次「报名」请求的时序**

```mermaid
sequenceDiagram
  participant P as 页面 pages/detail
  participant S as services/activity
  participant A as utils/api
  participant G as 云函数 gateway
  participant W as middleware
  participant D as 云数据库
  participant N as 站内消息/订阅消息

  P->>S: join(id)
  S->>A: call('join', {id})
  A->>G: wx.cloud.callFunction
  G->>W: logger → ratelimit → auth(user) → validate(schema)
  W-->>G: ctx（openid / user 档案）
  G->>D: 读 activities.doc(id)
  D-->>G: 组局文档
  G->>G: 业务校验（7 条备选流）
  G->>D: 更新 participants / count / status（一次写）
  D-->>G: ok
  G->>N: addMessage（报名成功 / 成团）
  G->>N: 订阅消息（已授权时）
  G-->>A: {ok:true, data:{activity, matched}}
  A-->>S: data
  S-->>P: 刷新人数与按钮
```

**运行时要说明的四点**
1. **中间件顺序固定**：`logger → ratelimit → auth → validate → terminal`，路由用声明式字段挂载（`auth` / `schema` / `rate`）；
2. **鉴权分四档**：`none`（地址服务）、`openid`（匿名可用，如登录）、`user`（需档案）、`admin`（管理端）；
3. **频控**：15 个 action 挂了频控（如发验证码），限制在 `router.js` 声明，中间件统一执行；
4. **失败语义统一**：业务错误一律 `{ok:false, code, msg, hint?}`，客户端 `AppError` 按码表给出人话提示与跳转目标——这份码表就是 `utils/error.js`。

---

## 5.（作业第 8 题）界面设计

### 5.1 设计系统（先讲规则，再讲界面，老师要的是后者但前者支撑后者）

| 维度 | 规则 | 出处 |
| --- | --- | --- |
| 设计语言 | iOS 拟物化之外的「平面 + 大圆角 + 细分割线」，对齐 iOS HIG 的层级与留白 | `_research/DESIGN-SPEC.md` |
| 颜色 | 主色 `#5856D6`；背景 `#F2F2F7` / 深色 `#000000`；文字三级灰阶 | `styles/tokens.wxss` |
| 字号 | 5 级（title/large/headline/subhead/caption），行高与字距成对定义 | 同上 |
| 间距 | 8pt 栅格（`--s-4/8/12/16/20`），页面统一 16 边距 | 同上 |
| 圆角 | 卡片 16、按钮 12、标签 8、胶囊全圆 | 同上 |
| 深色模式 | 通过 `theme.json` 的 `@bgColor` 变量切换，token 层不写死颜色 | `theme.json` |
| 图标 | 统一 24×24 矢量 mask（`i-*` 类），线宽与视觉重心一致 | `styles/base.wxss` |

### 5.2 界面设计基本原则 → 本项目做法 → 截图（**一一说明**，这是题目硬要求）

| 原则 | 本项目的具体做法 | 截图 |
| --- | --- | --- |
| **一致性** | 全站同一套 token；列表行统一「图标 + 主文 + 副文 + chevron」结构；主按钮样式只有一种 | `home-*.png`、`admin-3.png` |
| **层级与主次** | 首页头区三行压缩为两行（搜索 + 铃铛），标签从「卡片式」改为纯文字 chips，让信息密度下降一档 | `home-8.png` |
| **就近原则（拇指热区）** | 主操作固定在底部（发布 FAB、详情底栏、抽屉底部按钮），危险操作（取消/退出）用红色文字按钮并右置 | `drag-live.png`、`admin-sheet.png` |
| **可见性（状态可见）** | 未认证时首页出现引导条；报名后按钮变「已报名/退出」；成团后显示「已成团」标签；空状态给出下一步动作而不是空白 | `home-degraded.png` |
| **容错与恢复** | 「附近页」定位失败给出原因 + 重试；图片加载失败有占位；管理端审核弹层可查看完整资料再决定 | `admin-sheet.png` |
| **减少认知负担** | 发布表单拆成「玩法 / 时间 / 地点 / 人数 / 费用」五段，每段一个决策；地点从「手打地址」改为地图选点（本轮改动） | `publish-place.jpg`、`picker5.jpg` |
| **反馈与动效** | 抽屉拖动手势在视图层处理（WXS），松手按甩动速度吸附，带过界回弹；跳动处均有过渡 | `drag-live.png` |
| **可达性** | 最小可点区域 44×44pt；正文对比度 ≥ 4.5:1；不使用纯色彩传达状态（同时有文字标签） | 设计说明 |

### 5.3 AI 参与设计的迭代过程（题目要求写清「如何使用 AI 迭代」）

可以按这个真实过程写（每个版本都有落地依据）：

| 阶段 | 问题 | 做法 | 验证方式 |
| --- | --- | --- | --- |
| v3 | 早期套 Material 3 组件，视觉「像模板」 | 拆掉 M3 的色彩与形状语汇，建立自有 token 体系 | 截图对比 |
| v4 | 颜色/圆角过多、层级不清 | 统一 5 级字号 + 8pt 栅格 + 单一主色 | `_shots/before-after.png` |
| v5 | 仍有「AI 味」：卡片阴影重、标签像按钮 | 卡片去阴影、标签改纯文字、FAB 改圆形、导航去掉 Material 的 64dp 下限 | 逐页截图回归（12 页） |
| v5.1 | 组件改了但页面空白 | 发现是「自定义组件 wxml/wxss 改动后必须硬重载」，写进约束 | 关闭/重开项目窗口后复验 |
| 1.15.9+ | 抽屉「不跟手 / 划不动」 | 定位到：绑定范围过大、每帧 setData、页面级 WXS 无 `setState`、`bindtap` 抢事件；逐条修 | 模拟器注入手势 + 截图验证 |

> 写报告时的建议表述：**「AI 负责生成初版并做像素级回归，人负责判断审美与交互是否成立；每一次改动都对应一条可验证的现象」**。
> 不要写「AI 一键生成了整个 UI」——那不真实，也不符合课程要求。

### 5.4 界面清单（截图对照表，做 PPT 直接用）

| 界面 | 页面 | 截图 |
| --- | --- | --- |
| 组局广场 | `pages/home` | `home-*.png` |
| 附近组局（地图 + 抽屉） | `pages/nearby` | `drag-live.png` |
| 圈子 | `pages/circles` | `circles-3.png` |
| 我的 | `pages/me` | 重新截图 |
| 发布组局 | `pages/publish` | `publish-place.jpg` |
| 地图选点 | `pages/place-picker` | `picker5.jpg` |
| 组局详情 | `pages/detail` | 重新截图 |
| 校园认证 | `pages/verify*` | 重新截图 |
| 消息通知 | `pages/messages` | `msg-sheet.png` |
| 管理端（认证审核） | `pages/admin` | `admin-sheet.png` |

> 统一重截：`pwsh -File _toolsshots.ps1 _shots
ow`（必须串行，模拟器只有一个）。

---

## 6. 写报告时的注意事项（避免踩坑）

1. **数字要有出处**：本包里所有百分比都来自 `SURVEY.md`，功能/接口来自 `INTERFACE.md`，别自己编；
2. **不要虚构未实现的功能**：例如支付、跨校组局、互评都**没做**，只能写进「Could/Won't」或「后续规划」；
3. **用例图别画成功能清单**：`include`/`extend` 的关系要少而准（本项目里 `发布组局 include 校园认证`、`地图选点 extend 发布` 是站得住的）；
4. **活动图要画分支**：老师看的是「异常路径」，本项目 7 条备选流都是真实代码，照抄即可；
5. **四视图各有侧重**：逻辑视图讲「分层与依赖方向」，开发视图讲「代码组织与构建」，物理视图讲「部署与外部依赖」，运行视图讲「一次请求怎么走」——不要四个图都画成同一张分层图；
6. **AI 使用说明是硬要求**：截图 + 分工 + 你的判断体现在哪，三样都要有。
