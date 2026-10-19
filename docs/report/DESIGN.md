# 总体设计 · 青春有局（微信小程序 + 云开发）

> 本文所有结构、数字、依赖关系都从仓库代码里读出（统计方式见各表脚注），不是设计稿里的设想。
> 代码规模按「wc -l 等价方式」统计（含空行与行尾），因此与较早文档里的数字可能有 ±5% 的出入 —— 以本文为准。
> **数据快照：2026-10-19 12:30（本地）**。UI 层（styles / pages / components / custom-tab-bar）当时仍有并行改动，
> 本文的规模数字以该时刻为准；云函数层的 router / actions / lib / middleware 自 10-16 起未变（只有 config.js 改过，已按最新版统计）。
> 接口细节见 `INTERFACE.md`，数据模型见 `DATABASE.md`，用例见 `USECASES.md`。

## 1. 四条架构纪律

| 纪律 | 内容 | 不这么做会怎样 |
|---|---|---|
| **单向依赖** | 依赖方向固定为 `pages → blocks/components → services → utils/api → 云函数`，不允许反向 | 页面直接写 `wx.cloud.callFunction` 时，action 名会漏进 wxml 层，改云函数就要改页面 |
| **单入口云函数** | 全站只有 `gateway` 一个云函数，38 个 action 由路由表分发 | 多函数部署要付多次冷启动代价，且鉴权/校验代码会复制 N 份 |
| **声明式而非 if 串** | 「要不要登录 / 参数长什么样 / 限不限流」是路由表上的**字段**，不是每个函数体第一行的 if | 这些信息只能点进函数看，也没法机械检查（例如「有多少 action 是管理员专属」） |
| **单一事实源** | 设计 token 由 `_tools/gen-tokens.js` 生成；分类白名单在 `config.js`；错误码表在 `errors.js` / `utils/error.js` | 同一个值抄 N 份，改一处必然漏几处 |

## 2. 小程序端分层

### 2.1 分层与规模

| 层 | 目录 | 职责 | 文件数 | 行数 |
|---|---|---|---|---|
| 页面 | `pages/` | **只做编排**：取数、拼装组件属性、处理交互 | 56 | 7326 |
| 内容块 | `blocks/` | 7 个**内容块组件**（按信息槽位数分 variant，不按视觉命名） | 28 | 647 |
| 功能组件 | `components/` | 导航栏、隐私弹窗 | 8 | 566 |
| 领域服务 | `services/` | 把 38 个 action 包装成业务语义函数，页面只认函数名不认 action 名 | 8 | 411 |
| 全局状态 | `store/` | 极简响应式 store（零依赖、无 Proxy） | 1 | 170 |
| 传输层 | `utils/api.js` | 唯一调用 `wx.cloud.callFunction` 的地方；把基础设施错误翻成人话 | 1（共 6 个工具文件） | 493 |
| 设计系统 | `styles/` | `tokens.wxss`（自动生成）+ `base.wxss`（重置/排版/42 个图标/状态层）+ `components.wxss`（组件样式） | 3 | 1227 |
| 自定义 tabBar | `custom-tab-bar/` | 4 个 tab 的自绘导航；**自带全部 token**（见 §5.5） | 4 | 250 |
| 静态数据 | `data/schools.js` | 242 所学校（本地静态，省一次网络往返） | 1 | 319 |

### 2.2 依赖方向图

```mermaid
flowchart TB
    subgraph P["pages · 14 页 · 只做编排"]
        P1["tabBar 4 页 home / nearby / circles / me"]
        P2["流程 6 页 publish / detail / chat / verify / verify-form / school-picker"]
        P3["其余 4 页 mylist / messages / profile-edit / admin"]
    end
    subgraph B["blocks · 7 个内容块"]
        B1["list-item / section-header / page-header"]
        B2["chip-row / empty-state / action-bar / media-tile"]
    end
    subgraph C["components · 功能组件"]
        C1["navigation-bar / privacy-popup"]
    end
    S["store 全局状态 · 5 个字段"]
    SV["services · 6 个领域服务 · 38 个函数"]
    API["utils/api · 唯一调用云函数的地方"]
    CF["云函数 gateway · 38 action"]
    ST["styles 设计系统 · tokens + base + components"]
    P --> B
    P --> C
    P --> SV
    P -.订阅/读取.-> S
    S --> SV
    SV --> API
    API --> CF
    B --> ST
    C --> ST
    P --> ST
```

> 图里 `scripts` 方向的实线是 `require`；虚线是运行时的 `subscribe` 关系（页面不 require store 的字段，只注册回调）。

### 2.3 每层的「不许做什么」

| 层 | 不许做的事 | 依据 |
|---|---|---|
| pages | 不许写 `api.call('xxx')` 直调云函数；不许在 wxss 里堆业务样式 | `services/_invoke.js` 顶部注释、`"新增样式一律加到 styles/` |
| blocks | 不许在页面里另写一套行：新形态加到 `list-item` 的 variant | `blocks/list-item/index.wxml` 顶部注释 |
| services | 不许做缓存（缓存会造出「服务端已读、界面还是旧数字」的 bug）；缓存策略属于 store | `services/message.js` 顶部注释 |
| store | 不许存页面列表数据（全局单例存列表，返回页面就会看到上次的残留） | `store/index.js` 顶部注释 |
| utils/api | 不许做业务判断，只做「信封拆包 + 基础设施错误翻译」 | `utils/api.js` |

### 2.4 仅有的两处例外（都是刻意的）

| 例外 | 位置 | 为什么可以接受 |
|---|---|---|
| 页面直接 `require('../../utils/api')` | 只有 `pages/publish` 与 `pages/detail` | 它们**只**用 `api.requestSubs()`（客户端一次性订阅授权，不是云调用）；注释里明确写了「业务调用一律走 services」 |
| `app.js` 直接 `api.call('login')` | `app.js#ensureUser` | 全局兜底路径，且 store 已把「14 个页面各调一次 login」收敛成 30 秒 TTL + inflight 去重 |

> 顺便记一笔：`"pages 不许 import utils/api"` 这条纪律在 13 个页面里是守住了的 —— 只有上面两处，且用途限定在 `requestSubs`。

## 3. 云端架构

### 3.1 目录职责

| 路径 | 行数 | 职责 |
|---|---|---|
| `index.js` | 6 | 只留一行转发给 `router.dispatch`，入口不承载任何业务判断 |
| `router.js` | 221 | 路由表 `{ handler, auth, schema, rate, authMsg }` + 分发 + 唯一响应出口 |
| `errors.js` | 171 | 错误码表（规范码 17 + 历史码 31 = 48）+ `AppError` + `toEnvelope/okEnvelope` |
| `config.js` | 333 | 学校邮箱域名表（231 所）、玩法白名单、订阅消息模板、超时/重试参数；**凭据不写在这里**（SMTP 授权码 / 管理员口令 / 高德 Key 走环境变量或 `config.local.js`） |
| `middleware/` | 453 | `context / logger / auth / validate / ratelimit` + 组合器 `compose`（改编自 koa-compose） |
| `actions/` | 1238 | 6 个模块 38 个业务函数，签名统一 `(ctx, payload) => data` |
| `lib/` | 531 | `db / user / notify / format / amap / mailer` 六个基础设施/领域工具 |

### 3.2 请求管道（一次 dispatch 的完整路径）

```mermaid
flowchart LR
    EV["event = { action, ...payload }"] --> DISP["router.dispatch"]
    DISP -->|"路由表里没有"| NOA["toEnvelope NO_ACTION"]
    DISP --> CTX["createContext · 取 OPENID / 打 traceId / 提升 payload"]
    CTX --> LG["logger · 计时 + 结构化日志"]
    LG --> RQ{"route.rate ?"}
    RQ -->|"有"| RL["ratelimit · 滑动窗口 · 超限 TOO_FAST"]
    RQ -->|"无"| AQ{"route.auth ?"}
    RL --> AQ
    AQ -->|"非 none"| AU["auth · 五档"]
    AQ -->|"none"| VQ{"route.schema ?"}
    AU --> VQ
    VQ -->|"有"| VA["validate · 有序规则数组 · 失败 BAD_PARAM"]
    VQ -->|"无"| TM["terminal · 调 handler"]
    VA --> TM
    TM --> ENV["okEnvelope / toEnvelope · 唯一出口"]
```

### 3.3 管道顺序为什么是「限流 → 鉴权 → 校验」

管道由 `middleware/index.js#pipelineFor` 按路由声明拼装，顺序写死在代码里：

1. **logger 最外层** —— 它要包住整条链，才能连「被限流拒掉」的请求也记上耗时；
2. **ratelimit 在 auth 之前** —— 它只需要 `ctx.openid`（由 `createContext` 从 `getWXContext()` 取，不依赖 auth），
   放在前面意味着**未认证/未建档的请求也计入额度**，对「爆破口令」「换号刷验证码」这类攻击是必要的；
   真云 e2e 的 D 段就是利用这一点，用 `sendEduCode` 在**不写库**的前提下验证线上频控（见 TESTCASES.md §6）；
3. **auth 之后才 validate** —— 参数校验失败不该泄漏「这个接口存在且参数长什么样」给匿名调用方；
   同时 `schema` 里的 `check(v, ctx)` 可以依赖 `ctx.now`（时间类规则）；
4. **terminal 在最后** —— 它把 handler 的返回值放进 `ctx.data`，这样中间件怎么包都不关心返回值形态；
   对 `legacy:true` 的 action 会改传完整 `event`，保持老签名。

### 3.4 响应信封：唯一出口

全站只有两个函数能产出响应：`okEnvelope(ctx.data)`（成功）与 `toEnvelope(e)`（失败）。
好处是「信封形状」不可能被某个 action 私自改掉 —— 差分测试能逐字节比对响应，前提正是这一点。

```json
{ "ok": true,  "data": { } }
{ "ok": false, "code": "TOO_FAST", "msg": "操作太频繁，请稍后再试", "hint": "等 57 秒再试" }
```

### 3.5 legacy 兜底（现在是空集，但机制保留）

`router.js` 末尾会遍历 6 个 actions 模块，把「导出了但没在 `MIGRATED` 里登记」的函数以
`auth:'none' / 无 schema / 无限流` 兜底注册，并打一行 `console.warn`。

- 现状：**0 个**（38 个 action 全部显式登记，`routes.js` 第 3 组断言也钉死了这一条）；
- 为什么还留着：万一有人加了 action 忘了登记，功能不会静默 404，而是「能用但没鉴权 + 启动时有 warn」。
  这个兜底是那道缺口唯一的防线（`/api` 工具链只检查 services 用到的 action 在 `actions/*.js` 里存在，它不读 router.js）。

## 4. 前端状态层（store）

### 4.1 只放 5 个字段

`store/index.js` 的 `initialState` 只有：

| 字段 | 类型 | 用途 |
|---|---|---|
| `profile` | object \| null | 当前用户档案（昵称/头像/认证状态/学校） |
| `unread` | number | tabBar 角标 |
| `location` | object \| null | `{ lng, lat, address }`，附近页与发布页共用 |
| `verifyOptions` | object \| null | 认证入口开关（避免两个页面各拉一次） |
| `tabBar` | object | `{ selected }` 自定义 tabBar 的选中态 |

**列表数据一律不进 store**：全局单例存页面数据，返回页面时就会看到上一次的残留，这类 bug 极难复现。

### 4.2 为什么不用 Proxy

小程序基础库对 `Proxy` 的支持不一致（低版本基础库、部分安卓内核行为不同），
**一个静默失效的响应式比没有响应式更难查**。所以用最笨的「脏值比较 + 全量通知」：
在任何基础库上行为都一样；订阅者只有个位数，全量通知开销可忽略。

### 4.3 订阅模型

```mermaid
sequenceDiagram
    participant PG as 页面
    participant ST as store
    participant SV as services
    participant CF as 云函数 gateway
    PG->>ST: subscribe(fn) 返回 off
    ST->>SV: loadProfile()
    SV->>CF: login
    CF-->>SV: { profile }
    SV-->>ST: profile
    ST->>ST: setState 浅比较脏值
    ST-->>PG: notify(fn(state))
    PG->>PG: this.setData(...)
    PG->>ST: onUnload 时调用 off()
    Note over ST,PG: 一个订阅者抛错不会连累其它页面（notify 里逐个 try/catch）
```

三条实现细节（都在 `store/index.js` 里）：

- `notify()` 先 `listeners.slice()` 再遍历 —— 订阅者可能在回调里取消订阅，直接遍历会漏掉后面的订阅者；
- `subscribe` 返回取消函数，页面 **`onUnload` 必须调用**，否则页面销毁后 setData 会报错；
- `store.ready` 是**永不 reject** 的 Promise，用来替代各页面自己的 `app.ensureUser(true)`。

### 4.4 三个去重机制（都在 store 里，不在页面里）

| 机制 | 解决什么 | 代码 |
|---|---|---|
| `PROFILE_TTL = 30s` | 14 个页面各自 `app.ensureUser(true)` 是当时最大的重复请求来源，切几个 tab 能打出十几次 login | `loadProfile(force)` |
| `inflight` 单飞 | 三个页面同时 onLoad 也只发一次 login | `if (inflight) return inflight` |
| 脏值浅比较 | 值没变就不 notify，避免订阅者空 setData | `setState` 里逐 key 比较 |

另外 `setLocation` 还做了一次坐标去重：`wx.onLocationChange` 会反复触发，坐标没变就不通知，否则附近页会跟着重新请求。

## 5. 组件与样式体系

### 5.1 设计 token 三层

```
_tools/gen-tokens.js   配置区（人维护：强调色 4 行 + 文字基色 + 填充基色 + 8 个玩法分类色）
        │  node _tools/gen-tokens.js
        ▼
styles/tokens.wxss     141 个 token（48 个在深色媒体查询里有覆盖）
        │
        ▼
styles/base.wxss       基元：重置 / 排版 / 42 个图标类 / 状态层
styles/components.wxss 组件层：按钮 / 卡片 / chip / 分段 / 分组列表 / 输入框 / 弹层 / 空态
        │
        ▼
blocks/ · components/ · pages/ 只能引用 var(--*)，不写裸值
```

实测数字（全部可从 `styles/tokens.wxss` 数出来）：

| 项 | 数值 | 说明 |
|---|---|---|
| token 声明总数 | 189 | 141 个亮色 + 48 个深色覆盖 |
| 不同 token 名 | 141 | 前缀分布：`t-` 53（字体）、`c-` 50（颜色）、`h-` 12（高度）、`s-` 10（间距）、`r-` 7（圆角）、`e-` 4（阴影）、`dur-` 3（时长）、`ease-` 2（缓动） |
| 深色覆盖 | 48 | 在 `prefers-color-scheme: dark` 里重定义，**深色从未过真眼**（HANDOFF §3） |
| 图标类 | 42 | `styles/base.wxss` 里的 `.i-*` |
| 玩法分类色 | 8 | 每个玩法认领一个 iOS 系统色（不自己造色） |

### 5.2 内容块 7 个与功能组件

| 组件 | 类型 | 被多少页面引用 | 形态 |
|---|---|---|---|
| `list-item` | block | 10 | **5 种 variant**：text / thumb / cover / action / select（按信息槽位数命名，不按视觉命名） |
| `empty-state` | block | 11 | 空态 |
| `section-header` | block | 7 | 分组标题 |
| `action-bar` | block | 4 | 底部主操作条 |
| `chip-row` | block | 3 | 横向筛选 chip |
| `page-header` | block | 1 | 大标题头 |
| `media-tile` | block | 1 | 封面瓦片（头像编辑等） |
| `navigation-bar` | component | 14 | 自定义导航栏（全部页面都用，因为 `navigationStyle: custom`） |
| `privacy-popup` | component | 4 | 隐私协议弹窗 |

### 5.3 组件依赖图

```mermaid
flowchart LR
    A14["14 个页面"] --> NAV["navigation-bar"]
    A11["11 个页面"] --> ES["empty-state"]
    A10["10 个页面"] --> LI["list-item"]
    A7["7 个页面"] --> SH["section-header"]
    A4a["4 个页面"] --> PP["privacy-popup"]
    A4b["4 个页面"] --> AB["action-bar"]
    A3["3 个页面"] --> CR["chip-row"]
    A1a["circles"] --> PH["page-header"]
    A1b["profile-edit"] --> MT["media-tile"]
    LI --> STY["styles · tokens + base + components"]
    ES --> STY
    SH --> STY
    AB --> STY
    CR --> STY
    PH --> STY
    MT --> STY
    NAV --> STY
    PP --> STY
    TAB["custom-tab-bar"] --> TABWXSS["自带全部 token"]
```

精确到页面的映射（来自每个 `pages/*/ *.json` 的 `usingComponents`）：

| 页面 | 引用的内容块 / 组件 |
|---|---|
| home | navigation-bar, list-item, empty-state, chip-row |
| nearby | navigation-bar, list-item, empty-state, privacy-popup |
| circles | navigation-bar, page-header, section-header, list-item, empty-state |
| me | navigation-bar, section-header, list-item |
| publish | navigation-bar, section-header, chip-row, action-bar, empty-state |
| detail | navigation-bar, list-item, empty-state, action-bar |
| verify | navigation-bar, section-header, list-item, empty-state, privacy-popup |
| verify-form | navigation-bar, section-header, action-bar, privacy-popup |
| school-picker | navigation-bar, section-header, list-item, empty-state |
| profile-edit | navigation-bar, media-tile, action-bar, privacy-popup |
| messages | navigation-bar, list-item, empty-state |
| mylist | navigation-bar, list-item, empty-state |
| admin | navigation-bar, section-header, list-item, empty-state, chip-row |
| chat | navigation-bar, empty-state |

### 5.4 曾有两个未被引用的组件（本会话期间已被清理）

本次做组件依赖盘点时发现 `components/activity-card/` 与 `components/feed-skeleton/` 两个组件
**没有被任何页面 / 组件引用**（`usingComponents` 里没有，wxml 里也没有标签），属于死代码：

| 组件 | 发现时的状态 | 处理 |
|---|---|---|
| `components/activity-card/` | 已被 `blocks/list-item` 的 cover variant 取代，无人引用 | 已被**并行工作的一方删除**（非本文件作者所为） |
| `components/feed-skeleton/` | 骨架屏，从未接入 | 同上 |

清理后 `components/` 只剩 `navigation-bar`（14 页全用）与 `privacy-popup`（4 页），共 8 个文件 566 行。
⚠ **残留**：`pages/mylist/mylist.wxss` 第 11 行还留着一条提到 `activity-card` 的历史注释，`开发文档.md` 里也还有引用 —— 这两处是文字，不影响运行。

### 5.5 custom-tab-bar 的特殊处理

自定义 tabBar **不在 page 的 DOM 树里**，所以拿不到 `page { --c-* }` 上定义的 CSS 变量。
因此 `custom-tab-bar/index.wxss` **自带全部 token**（不 `import styles/tokens.wxss`）。
这条是硬约束，改 tabBar 样式时必须遵守。

## 6. 一次真实请求的完整路径（以「报名」为例）

```mermaid
sequenceDiagram
    participant U as 用户
    participant PG as pages/detail
    participant SV as services/activity
    participant API as utils/api
    participant RT as router.js
    participant MW as 中间件管道
    participant AC as actions/activity.js
    participant DB as 云数据库
    U->>PG: 点「报名」
    PG->>SV: joinActivity({ id, subs })
    SV->>API: invoke('join', payload)
    API->>RT: wx.cloud.callFunction gateway
    RT->>MW: pipelineFor(route) · 已缓存
    MW->>MW: logger → ratelimit → auth(verified) → validate(id)
    MW->>AC: handler(ctx, payload)
    AC->>DB: startTransaction
    AC->>DB: 读文档 → 复查门禁 → update participants/count
    AC->>DB: commit
    AC->>DB: addMessage ×2 + sendSub
    AC-->>MW: { activity, matched }
    MW-->>RT: ctx.data
    RT-->>API: { ok:true, data }
    API-->>PG: data
    PG->>U: setData 刷新 UI（未满员则提示「满员后自动成团」）
```

配套的 14 个页面 → 服务 → action 映射：

| 页面 | 依赖的 services | 主要 action |
|---|---|---|
| home | activity, store, config | list |
| nearby | geo, store, config | nearbyActs / regeo |
| circles | activity, user, store | list(scope=school) / schoolCircles / schoolStats |
| me | admin, store | adminMe |
| publish | activity, store, config, utils/api | publish / reportSubs |
| detail | activity, store, config, utils/api | detail / join / leave / cancel |
| verify | user, store | verifyOptions / schoolCircles |
| verify-form | user, store | sendEduCode / verify |
| school-picker | user, store | schoolCircles |
| profile-edit | user, store | updateProfile |
| messages | message, store | myMessages / readMessages |
| mylist | activity, store | mine |
| admin | admin, config | 12 个 admin action |
| chat | chat, store | chatRoom / chatPull / chatSend |

> `admin` 是唯一不 require store 的页面（管理端不需要档案/角标状态），其余 13 个页面都订阅了 store。

## 7. 已知设计债（诚实记录）

| # | 问题 | 影响 | 出处 |
|---|---|---|---|
| 1 | `components/activity-card` / `feed-skeleton` 曾是死代码，本会话期间已被清理；但 `mylist.wxss` 与 `开发文档.md` 里仍有提到它们的注释 | 只是文档噪音 | §5.4 |
| 2 | 深色模式 48 个覆盖 token **从未视觉验证** | 深色下对比度可能不达标 | HANDOFF §3 |
| 3 | `verifies` 集合没走 `withColl` 懒建 | 集合不存在时证件认证会 500 | DATABASE.md §5.4 |
| 4 | 频控桶在进程内存 | 多实例实际阈值 ≈ max × 实例数 | middleware/ratelimit.js 注释 |
| 5 | 前端没有自动化测试，视觉验收靠串行截图人工比对 | 无可重复的机器判据 | HANDOFF §6.2 |
| 6 | `config.js` 有 333 行常量（含 231 所学校的邮箱域名） | 云函数包体积与冷启动 | HANDOFF §7 第 12 条 |

