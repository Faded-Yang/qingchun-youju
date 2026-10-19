# 架构重设计方案

> 目标：把「一页一写、一个 action 一个样」的现状，换成**有分层、有约定、可扩展**的结构。
> 原则：**能增量迁移就增量迁移**，不做一次性大爆炸重写（37 个 action 全在跑，不能一起崩）。

---

## 一、现状诊断（先承认问题）

| # | 问题 | 证据 |
|---|---|---|
| 1 | `app.wxss` 是 **1135 行单体**，token 与组件样式混在一起 | 文件行数 |
| 2 | **没有服务层**：14 个页面各自直接写 `api.call('xxx')`，action 名字散落各处 | `pages/*/*.js` |
| 3 | **没有共享状态**：每个页面各自 `app.ensureUser()` / `loadUnread()`，同一份数据反复拉 | `pages/home/home.js` 与 `pages/me/me.js` 各写一遍 |
| 4 | **没有内容块组件库**：列表行、区块头、空态在每个页面各手写一遍 | 14 个页面共约 7000 行，其中大半是重复的行结构 |
| 5 | 网关是**扁平 action 表 + 一个大 try/catch**，没有中间件 | `gateway/index.js` 只有 25 行 |
| 6 | **每个 action 自己取 openid、自己建档、自己校验参数、自己包错误** | `actions/*.js` 里 `ensureUser(getOpenId())` 出现几十次 |
| 7 | **没有错误码表**：错误码是散落的字符串字面量，前端靠 if-else 猜 | `utils/api.js` 里映射了一串 magic string |
| 8 | `lib/common.js` 把 **DB 访问 + 用户领域逻辑 + 消息发送 + 订阅消息** 混在一个文件 | 203 行 |
| 9 | **没有频控**，没有请求追踪，日志只有 `console.error` | — |

---

## 二、前端目标架构

```
miniprogram-1/
├── app.js / app.json
├── app.wxss                    ← 只剩 @import 汇总（5 行）
├── styles/                     ← 【新】设计系统分层
│   ├── tokens.wxss             ←   只有 token，没有选择器逻辑
│   ├── base.wxss               ←   重置 / 页面骨架 / 排版类 / 图标
│   └── components.wxss         ←   按钮 / chip / 卡片 / 列表 / 输入 / 抽屉 / 对话框
├── blocks/                     ← 【新】内容块组件库（对标 Apple 的 header_page_* / large_list_*）
│   ├── list-item/              ←   一个组件，variant 属性切 大/中/小 三态
│   ├── section-header/
│   ├── page-header/
│   ├── stat-row/
│   ├── chip-row/
│   ├── empty-state/
│   ├── action-bar/
│   └── media-tile/
├── components/                 ← 保留功能性组件
│   ├── navigation-bar/  privacy-popup/  feed-skeleton/  page-shell/
├── services/                   ← 【新】领域服务，页面不再直接写 action 名
│   ├── user.js  activity.js  verify.js  chat.js  geo.js  admin.js  message.js
├── store/                      ← 【新】极简响应式 store
│   └── index.js                ←   profile / unread / location / 草稿，一份数据一处维护
├── utils/                      ← api.js（传输层）insets.js util.js format.js
├── data/schools.js
└── pages/                      ← 变薄，只做编排
```

### 分层职责（一条铁律：只能向下依赖）

```
pages  →  blocks / components  →  services  →  utils/api  →  云函数
                     ↘  store  ↗
```

- **pages** 不出现 `api.call`，只调 `services.*`
- **services** 不认识 UI，只返回纯数据；错误在这里被规范化成 `AppError`
- **store** 只存「跨页面共享 + 需要响应式」的东西（profile、unread、定位），页面私有状态仍用 `data`
- **blocks** 无业务，只吃 props
- **utils/api** 只管传输：云函数调用、超时、重试、infra 错误识别

### 内容块组件库（最重要的一步）
现在「大列表行 / 小列表行 / 区块头 / 空态」在 14 个页面里各写一遍。改成：

```
<list-item variant="activity" activity="{{item}}" />
<list-item variant="school"   title="北京大学" sub="北京 · 985" />
<list-item variant="action"   icon="i-edit" title="编辑资料" arrow />
```

组件内部按 variant 分支，样式集中在组件 wxss。这样**改一次全 app 生效**，
而且新增页面时不用再造一遍轮子 —— 这正是 Apple 用 `large_list_a/b/c/d/e` 做的事。

---

## 三、云端目标架构

```
cloudfunctions/gateway/
├── index.js            ← 20 行：交给 router
├── router.js           ← 【新】action 注册表：{ handler, auth, schema, rate }
├── errors.js           ← 【新】错误码表 + AppError
├── middleware/         ← 【新】
│   ├── index.js        ←   compose()
│   ├── context.js      ←   建 ctx：openid / db / now / traceId
│   ├── auth.js         ←   声明了 auth 的 action 自动 ensureUser 并注入 ctx.user
│   ├── validate.js     ←   声明式参数校验（类型 / 必填 / 长度 / 枚举）
│   ├── ratelimit.js    ←   按 openid + action 的滑动窗口频控
│   └── logger.js       ←   结构化日志 + 耗时
├── actions/            ← 只写业务，签名统一为 (ctx, payload)
│   ├── user.js  activity.js  msg.js  geo.js  admin.js  chat.js
└── lib/                ← 纯工具，无领域逻辑
    ├── db.js           ←   集合名 + withColl + 通用查询助手
    ├── user.js         ←   用户档案领域逻辑
    ├── notify.js       ←   站内信 + 订阅消息
    ├── amap.js  mailer.js  format.js
```

### 统一响应信封（前端只认这一种形状）

```js
// 成功
{ ok: true, data: {...} }
// 失败
{ ok: false, code: 'NOT_VERIFIED', msg: '完成校园认证后才能发布组局', hint: '可选的可操作提示' }
```

### 错误码表（从前端散落的 magic string 收敛回来）

| 分组 | 码 | 含义 |
|---|---|---|
| 认证 | `NO_AUTH` `NOT_VERIFIED` `NEED_SCHOOL` | 未登录 / 未认证 / 未选学校 |
| 权限 | `LOCKED` `FORBIDDEN` `ADMIN_ONLY` | 内容门禁 / 无权限 / 非管理员 |
| 参数 | `BAD_PARAM` `TOO_LONG` `BAD_ENUM` | 参数错 |
| 资源 | `NOT_FOUND` `GONE` `ALREADY_JOINED` `FULL` | 不存在 / 已失效 / 重复报名 / 已满 |
| 频控 | `TOO_FAST` | 操作过于频繁 |
| 系统 | `SERVER_ERROR` `UPSTREAM_FAIL` `DB_FAIL` | 兜底 |

前端 `services` 把 code 映射成「人话 + 建议动作」，页面不再 if-else 字符串。

---

## 四、迁移策略（分四步，每步都可独立验证）

| 步 | 做什么 | 风险 | 验证 |
|---|---|---|---|
| **1** | 云函数加 `router / errors / middleware`，**旧 action 原样能跑**（不声明 auth 的走老路径） | 低 | 逐个 action 真调一遍，比对返回 |
| **2** | `lib/common.js` 拆成 `db / user / notify`，action 改 import | 中 | 静态检查 + 关键链路（认证/发布/报名）真调 |
| **3** | 前端加 `services` + `store`，页面改调 service | 中 | 每个页面截图 + 关键交互真跑 |
| **4** | `app.wxss` 拆 `styles/`，抽 `blocks/` 组件库，页面改用块 | 高（视觉回归） | 14 页截图逐页比对 |

---

## 五、这次不做（说明理由，免得被问）

- **不拆多个云函数**：单入口网关冷启动只付一次代价；拆开会让「一次页面加载要串 3 个函数」变慢。域内分模块已经够。
- **不引第三方状态库**：小程序里 `mobx-miniprogram` 之类要额外 npm 构建；手写 60 行的 store 足够，且零依赖。
- **不做 SSR / 分包**：当前 450KB 主包远未到 2MB 上限，分包只会增加复杂度。
- **不把 `data/schools.js`（319 行）挪到云端**：它是纯静态数据，放本地免一次网络往返；等它超过 100KB 再说。
