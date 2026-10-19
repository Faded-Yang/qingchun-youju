# 用例规格说明 · 青春有局

> 本文件的**每个用例都对应真实存在的 action**（见 `miniprogram-1/cloudfunctions/gateway/router.js`），
> 异常流里列的错误码全部来自 `actions/*.js` 的 `bad(...)` 与中间件；没有「设想中的功能」。
> 接口细节（参数 / 频控 / 错误码全集）见 `INTERFACE.md`；测试见 `TESTCASES.md`。

## 1. 角色定义

| 角色 | 判定条件（代码里怎么认出来的） | 依据 |
|---|---|---|
| **未认证学生** R1 | 已登录（拿得到 openid、`users` 里有档案），但 `verifyStatus !== 'verified'` | `middleware/auth.js` 的 `user` 档 + `lib/user.js#isVerified` |
| **已认证学生** R2 | `verifyStatus === 'verified'` | `middleware/auth.js` 的 `verified` 档 |
| **发起者** R3 | 不是独立身份，而是「已认证学生 + 某条 `activities.owner.openid` 等于自己」的**上下文角色** | `lib/format.js#lockOf`、`actions/activity.js#cancel`、`actions/chat.js#roomOf` |
| **管理员** R4 | `config.ADMINS` 白名单命中，**或** `admins` 集合里有自己的 openid | `lib/user.js#isAdmin`，被 `middleware/auth.js` 的 `admin` 档调用 |

两个容易搞错的地方（都是代码里刻意区分的）：

1. **「登录」不是一个独立角色**。`auth` 有五档，其中 `openid` 档只校验身份、**不建档**（`updateProfile` / `reportSubs` / `leave` / `cancel` / `chatPull`）；
   `user` 档才确保档案存在。这不是凑数，见 `INTERFACE.md` §2。
2. **发起者 ≠ 管理员**。发起者只能动自己的局；下架别人的局要走管理员用例 UC-28。

## 2. 用例总览

| 编号 | 用例名 | 主参与者 | 对应 action | auth 档位 |
|---|---|---|---|---|
| UC-01 | 首次进入与自动建档 | R1 | `login` | user |
| UC-02 | 完善个人资料 | R1/R2 | `updateProfile` | openid |
| UC-03 | 浏览组局广场 | R1/R2 | `list` | user |
| UC-04 | 查看公开组局详情 | R1/R2 | `detail` | user |
| UC-05 | 查看被锁定的仅本校组局 | R1 | `detail`（返回锁定卡，不是报错） | user |
| UC-06 | 查看附近组局 | R1/R2 | `nearbyActs` | user |
| UC-07 | 查看学校圈子与统计 | R1/R2 | `schoolCircles` / `schoolStats` | user |
| UC-08 | 查询可用的认证入口 | R1 | `verifyOptions` | user |
| UC-09 | 教育邮箱认证 | R1 | `sendEduCode` → `verify` | user |
| UC-10 | 证件照片人工认证 | R1 | `verify` | user |
| UC-11 | 查看与阅读站内消息 | R1/R2 | `myMessages` / `unreadCount` / `readMessages` | user |
| UC-12 | 上报订阅消息授权 | R1/R2 | `reportSubs` | openid |
| UC-13 | 报名组局 | R2 | `join` | verified |
| UC-14 | 退出组局 | R2 | `leave` | openid |
| UC-15 | 查看我参与的组局 | R2 | `mine`（kind=join） | user |
| UC-16 | 进入组局群聊 | R2/R3 | `chatRoom` | user |
| UC-17 | 发送群聊消息 | R2/R3 | `chatSend` | user |
| UC-18 | 轮询群聊新消息 | R2/R3 | `chatPull` | openid |
| UC-19 | 浏览本校专属组局 | R2 | `list`（scope=school）/ `detail` | user |
| UC-20 | 发布组局 | R3 | `publish` | verified |
| UC-21 | 取消自己发布的组局 | R3 | `cancel` | openid |
| UC-22 | 查看我发布的组局 | R3 | `mine`（kind=publish） | user |
| UC-23 | 成团通知（系统触发的副作用） | R3 + R2 | `join` 满员时内部触发 | — |
| UC-24 | 以发起人身份管理群聊成员边界 | R3 | `chatRoom`（isOwner=true） | user |
| UC-25 | 激活管理员身份 | R4 | `adminMe` / `adminActivate` | user |
| UC-26 | 查看运营数据概览 | R4 | `adminOverview` | admin |
| UC-27 | 审核校园认证 | R4 | `adminVerifications` / `adminReview` | admin |
| UC-28 | 下架违规组局 | R4 | `adminActs` / `adminCancelAct` | admin |
| UC-29 | 查看违规内容留痕 | R4 | `adminFlags` | admin |
| UC-30 | 禁言与解禁 | R4 | `adminBans` / `adminBan` / `adminUnban` | admin |
| UC-31 | 订阅消息模板自检 | R4 | `adminSubCheck` | admin |

## 3. 用例图

> Mermaid 没有官方「用例图」语法，这里用 `flowchart` 表达「参与者 → 用例」的关联（等价于用例图里的连线）。
> 拆成 4 张图而不是一张 31 节点的大图，是为了可读；图 5 表达角色之间的能力叠加关系。

**图 1 · 未认证学生（R1）**

```mermaid
flowchart LR
    R1["未认证学生 R1"]
    R1 --> UC01["UC-01 首次进入与自动建档"]
    R1 --> UC02["UC-02 完善个人资料"]
    R1 --> UC03["UC-03 浏览组局广场"]
    R1 --> UC04["UC-04 查看公开组局详情"]
    R1 --> UC05["UC-05 看到仅本校组的锁定卡"]
    R1 --> UC06["UC-06 查看附近组局"]
    R1 --> UC07["UC-07 查看学校圈子"]
    R1 --> UC08["UC-08 查询认证入口"]
    R1 --> UC09["UC-09 教育邮箱认证"]
    R1 --> UC10["UC-10 证件照片人工认证"]
    R1 --> UC11["UC-11 查看站内消息"]
    R1 --> UC12["UC-12 上报订阅授权"]
```

**图 2 · 已认证学生（R2）**

```mermaid
flowchart LR
    R2["已认证学生 R2"]
    R2 --> UC03b["UC-03 浏览组局广场"]
    R2 --> UC13["UC-13 报名组局"]
    R2 --> UC14["UC-14 退出组局"]
    R2 --> UC15["UC-15 查看我参与的组局"]
    R2 --> UC16["UC-16 进入组局群聊"]
    R2 --> UC17["UC-17 发送群聊消息"]
    R2 --> UC18["UC-18 轮询群聊新消息"]
    R2 --> UC19["UC-19 浏览本校专属组局"]
    R2 --> UC11b["UC-11 查看站内消息"]
```

**图 3 · 发起者（R3，已认证学生 + 所有权）**

```mermaid
flowchart LR
    R3["发起者 R3"]
    R3 --> UC20["UC-20 发布组局"]
    R3 --> UC22["UC-22 查看我发布的组局"]
    R3 --> UC21["UC-21 取消自己发布的组局"]
    R3 --> UC24["UC-24 以发起人身份进群"]
    UC20 -.-> UC23["UC-23 成团通知"]
    UC13x["UC-13 报名组局"] -.-> UC23
```

**图 4 · 管理员（R4）**

```mermaid
flowchart LR
    R4["管理员 R4"]
    R4 --> UC25["UC-25 激活管理员身份"]
    R4 --> UC26["UC-26 查看运营数据概览"]
    R4 --> UC27["UC-27 审核校园认证"]
    R4 --> UC28["UC-28 下架违规组局"]
    R4 --> UC29["UC-29 查看违规内容留痕"]
    R4 --> UC30["UC-30 禁言与解禁"]
    R4 --> UC31["UC-31 订阅消息模板自检"]
```

**图 5 · 角色能力叠加关系**

```mermaid
flowchart TD
    R1["未认证学生 R1"] -->|"完成校园认证 UC-09 或 UC-10"| R2["已认证学生 R2"]
    R2 -->|"发布组局 UC-20 后获得所有权"| R3["发起者 R3"]
    R4["管理员 R4"]
    R2 -.->|"身份可叠加：口令激活 UC-25 后同时是管理员，不需要先认证"| R4
```

## 4. 用例详述

> 每条用例的固定六项：参与者 / 前置条件 / 基本流 / 异常流 / 后置条件 / 对应 action。
> 异常流里的错误码即用户会看到的提示来源；前端 `utils/error.js` 会把它们翻成中文并按码分支。

### 4.1 未认证学生（R1）

#### UC-01 首次进入与自动建档

| 项 | 内容 |
|---|---|
| 参与者 | 未认证学生（主） |
| 前置条件 | 小程序已 `wx.cloud.init`（app.js onLaunch 显式传 appid），能取到 openid |
| 基本流 | 1. 页面 require 到 `store/index`，模块求值即触发 `loadProfile()`<br>2. `store` 调 `services/user.login()` → action `login`<br>3. 云端 auth=user 档 → `ensureUser(openid)`：档案不存在则**自动建档**（默认昵称「同学+后 4 位」）<br>4. `login` 更新 `lastLoginAt`，返回 `{ profile }`<br>5. `store` 写入 state 并通知订阅者；`store.ready` resolve |
| 异常流 | 取不到 openid → `NO_AUTH`「无法获取用户身份」；云环境不可用 → 前端 `utils/api.js` 把 `-601002` 翻成「云服务暂时不可用」；档案拉取失败**不阻断页面**（`store.loadProfile` 内部 catch，保留 null） |
| 后置条件 | `users` 里有一条以 openid 为 `_id` 的档案；30 秒内不重复拉（`PROFILE_TTL`） |
| 对应 action | `login`（auth=user） |

#### UC-02 完善个人资料

| 项 | 内容 |
|---|---|
| 参与者 | 未认证 / 已认证学生 |
| 前置条件 | 已登录（只要有 openid 即可，**不要求档案存在** —— 这是 `openid` 档的意义） |
| 基本流 | 1. 资料编辑页提交 `nick / avatar / gender / bio`<br>2. auth=openid 档校验身份但不建档<br>3. handler 逐个字段判断：字符串才截断（nick 20 / bio 60），gender 只接受 0/1/2<br>4. 写 `users`，返回最新 `profile` |
| 异常流 | `nick` 为空 → `BAD_PARAM`「昵称不能为空」；超 10 次/分钟 → `TOO_FAST`（带 hint「等 N 秒再试」） |
| 后置条件 | `users` 对应字段被覆盖；`store` 需 `loadProfile(true)` 强刷才更新 |
| 对应 action | `updateProfile`（auth=openid，rate=write） |

#### UC-03 浏览组局广场

| 项 | 内容 |
|---|---|
| 参与者 | 未认证 / 已认证学生 |
| 前置条件 | 已登录 |
| 基本流 | 1. 首页按分类/关键词/排序翻页<br>2. `services/activity.listActivities` → `list`<br>3. 云端固定条件：`status ∈ {recruiting, matched}` 且 `startTime > now`<br>4. 逐个结果过 `lockOf`：不可见的只出 `maskAct` 锁定卡<br>5. 返回 `{ list, page, hasMore, profile }` |
| 异常流 | 参数非法不报错（`type` 不在白名单则忽略；`pageSize` 夹到 1~20；`page` 负数归 0）；读接口**不限流**（晚高峰刷列表是正常流量） |
| 后置条件 | 无写入 |
| 对应 action | `list`（auth=user） |

#### UC-04 查看公开组局详情

| 项 | 内容 |
|---|---|
| 参与者 | 未认证 / 已认证学生 |
| 前置条件 | 已登录；知道组局 ID |
| 基本流 | 1. 点击列表项 → `detail(id)`<br>2. `id` 缺失 → 校验层先报错<br>3. 查 `activities.doc(id)`；不存在则 NOT_FOUND<br>4. 过 `lockOf`（公开局直接放行）<br>5. 返回 `{ activity, mine, joined, profile }`；`publicAct` 会删掉 `studentNo` 等敏感字段 |
| 异常流 | 缺 `id` → `BAD_PARAM`「缺少组局 ID」；文档不存在/已删 → `NOT_FOUND`「组局不存在或已删除」 |
| 后置条件 | 无写入 |
| 对应 action | `detail`（auth=user） |

#### UC-05 查看被锁定的仅本校组局

| 项 | 内容 |
|---|---|
| 参与者 | 未认证学生（主） |
| 前置条件 | 目标组局 `visibility === 'school'`，且自己不满足「同校 + 已认证」 |
| 基本流 | 1. 列表/详情/地图三处都会过 `lib/format.js#lockOf`<br>2. 锁定**不是报错**：返回 `{ activity: maskAct(act), locked: true, mine:false, joined:false }`<br>3. 前端渲染一张锁定卡（只有类型/学校/时间/发起人昵称）<br>4. 引导去认证（`utils/error.js` 里 `NOT_VERIFIED` 带 route `/pages/verify/verify`） |
| 异常流 | 若绕过 UI 直接调 `join` → `LOCKED`「这个组局仅对本校认证用户开放」（服务端二次门禁）；地图页则**整条排除**该局（地图天然暴露精确位置） |
| 后置条件 | 无写入 |
| 对应 action | `detail` / `list`（auth=user，锁定态由 `lockOf` 决定） |

#### UC-06 查看附近组局

| 项 | 内容 |
|---|---|
| 参与者 | 未认证 / 已认证学生 |
| 前置条件 | 拿到定位坐标（小程序端 `getLocation`，失败则走 privacy-popup 引导） |
| 基本流 | 1. 附近页传 `lng/lat/radius`<br>2. 云端取候选集（`status ∈ {recruiting,matched}`、`startTime > now-1h`，最多 100 条）<br>3. 缺坐标的历史数据**顺手补全**（每次最多 3 条，预算 1600ms，防拖超时）<br>4. 排除锁定局 → 算直线距离（Haversine）→ 半径过滤 → 按距离升序 → 最多 50 条<br>5. 返回 `{ list, total, radius, pendingGeo }` |
| 异常流 | 缺坐标 → `BAD_LOCATION`「缺少定位坐标」（走独立码，前端据此引导开定位权限）；高德 Key 未配 → `NO_AMAP_KEY`；Key 无效/配额用尽 → `AMAP_KEY_INVALID`；超时/网络/解析 → `AMAP_TIMEOUT` / `AMAP_NET` / `AMAP_PARSE` |
| 后置条件 | 可能写回 `activities.lng/lat/geoAt/geoFrom`（自愈补全） |
| 对应 action | `nearbyActs`（auth=user） |

#### UC-07 查看学校圈子与统计

| 项 | 内容 |
|---|---|
| 参与者 | 未认证 / 已认证学生 |
| 前置条件 | 已登录 |
| 基本流 | 1. 学校选择页拉 `schoolCircles(limit)` → 按 `users` 降序取前 N（limit 夹到 1~20）<br>2. 圈子页拉 `schoolStats(school)` → 返回该校 `users/acts` 计数 + 我的学校与认证状态 |
| 异常流 | 集合不存在/查询失败时 `schoolCircles` **吞掉错误返回空数组**（不阻断页面）；`schoolStats` 无 `school` 参数时返回 0/0 |
| 后置条件 | 无写入（计数由 UC-09/UC-20 的副作用累加） |
| 对应 action | `schoolCircles` / `schoolStats`（auth=user） |

#### UC-08 查询可用的认证入口

| 项 | 内容 |
|---|---|
| 参与者 | 未认证学生 |
| 前置条件 | 已登录且档案存在 |
| 基本流 | 1. 认证页先调 `verifyOptions(school)`<br>2. 云端返回：当前认证状态、是否演示模式（`AUTO_VERIFY`）、服务端有没有配发信邮箱（`mailer.enabled()`）、**这所学校能不能走邮箱认证**（`EDU_SCHOOL_MAIL[school]` 非空）、允许的邮箱后缀、`EDU_AUTO_PASS`<br>3. 页面按返回结果决定显示哪些入口 |
| 异常流 | 未选择学校时用档案里的学校兜底；学校没配域名 → `schoolMailEnabled=false`，页面只显示证件通道（这不是错误，是配置驱动的降级） |
| 后置条件 | 无写入 |
| 对应 action | `verifyOptions`（auth=user） |

#### UC-09 教育邮箱认证

| 项 | 内容 |
|---|---|
| 参与者 | 未认证学生（主）、学校邮箱服务（被调用） |
| 前置条件 | 服务端已配 SMTP；所选学校在 `EDU_SCHOOL_MAIL` 里有域名 |
| 基本流 | 1. 输入姓名/学校/学号/教育邮箱 → `sendEduCode(email, school)`<br>2. 云端校验邮箱格式 → 校验域名归属该校 → 查 60 秒内是否刚发过<br>3. 生成 6 位数字码写 `verify_codes`，用 nodemailer 发信<br>4. 用户填码提交 `verify({way:'edu', eduMail, eduCode, ...})`<br>5. 云端再校验一次域名 → 查未消费且匹配的码 → 校验 10 分钟有效期 → 标记 `used`<br>6. 写 `users.verifications` 并派生扁平字段；`EDU_AUTO_PASS` 为真则直接 `verified`<br>7. 累加 `schools.users` 计数 |
| 异常流 | 邮箱格式错 → `BAD_PARAM`「邮箱格式不正确」；不是本校域名 → `NOT_SCHOOL_MAIL`；不是教育后缀 → `NOT_EDU_MAIL`；该校没开邮箱认证 → `SCHOOL_NO_MAIL`；60 秒内重发 → `TOO_FREQUENT`；码错 → `BAD_EDU_CODE`；码过期 → `CODE_EXPIRED`；同校同学号已被别人认证 → `DUPLICATE_STUDENT_NO`；未配发信邮箱 → `NO_SMTP`；超 3 次/分钟 → `TOO_FAST` |
| 后置条件 | `users.verifyStatus='verified'`（或 pending）；`schools.users +1`；验证码被标记已用 |
| 对应 action | `sendEduCode`（rate=codeSend）→ `verify`（rate=verify） |

#### UC-10 证件照片人工认证

| 项 | 内容 |
|---|---|
| 参与者 | 未认证学生（主）、管理员（UC-27 审核） |
| 前置条件 | 已登录；手上有一张学信网截图/学生证/录取通知书/学生卡/毕业证照片 |
| 基本流 | 1. 选择认证方式（`chsi / student-card / admission / campus-card / diploma`）+ 上传照片<br>2. `verify({way, verifyPhoto, name, school, studentNo, major})`<br>3. 云端做基础校验：三缺一、姓名格式（2~20 个中文/字母，不能纯数字）、学校全称 ≥4 字、学号 ≥4 位<br>4. 同校同学号查重<br>5. 写 `users.verifications`（status=pending）+ 入队 `verifies`<br>6. 返回「资料已提交，管理员审核通过后即可发布和报名」 |
| 异常流 | 未选方式 → `BAD_WAY`；未传照片 → `NEED_EVIDENCE`；姓名/学校/学号不合规 → `BAD_PARAM` 各带具体文案；重复学号 → `DUPLICATE_STUDENT_NO`；超 10 次/分钟 → `TOO_FAST` |
| 后置条件 | `verifyStatus='pending'`；`verifies` 多一条待审记录（**此路径仍不能发布/报名**，auth=verified 会拦） |
| 对应 action | `verify`（auth=user，rate=verify） |

#### UC-11 查看与阅读站内消息

| 项 | 内容 |
|---|---|
| 参与者 | 未认证 / 已认证学生 |
| 前置条件 | 已登录 |
| 基本流 | 1. `store.refreshUnread()` → `unreadCount` → tabBar 角标<br>2. 消息中心 `myMessages(page)`（每页 20，同时带回未读数，省一次请求）<br>3. 进入即批量 `readMessages` 把未读置 true |
| 异常流 | 角标不是关键路径：失败**保留旧值不弹错**（`store.refreshUnread` 内部 catch） |
| 后置条件 | `messages.read` 被置 true；`store.unread` 归零 |
| 对应 action | `myMessages` / `unreadCount` / `readMessages`（auth=user，均不限流） |

#### UC-12 上报订阅消息授权

| 项 | 内容 |
|---|---|
| 参与者 | 未认证 / 已认证学生 |
| 前置条件 | 用户在 `wx.requestSubscribeMessage` 里点了「允许」 |
| 基本流 | 1. 页面拿到 accept 的模板 ID 数组<br>2. `reportSubs(tmpls)` → 云端 `subMap[tmplId] += 1`（空串/空值被过滤）<br>3. 后续 `sendSub` 发一条扣一次 |
| 异常流 | 用户拒绝（43101）时 `sendSub` 把该模板计数清 0，避免一直扣失败；超 10 次/分钟 → `TOO_FAST` |
| 后置条件 | `users.subMap` 里对应模板可用次数 +1 |
| 对应 action | `reportSubs`（auth=openid，rate=write） |

### 4.2 已认证学生（R2）

#### UC-13 报名组局

| 项 | 内容 |
|---|---|
| 参与者 | 已认证学生（主）、发起者（被通知） |
| 前置条件 | `verifyStatus='verified'`；目标局 `status='recruiting'`、未过开始时间、非自己的局、未重复报名、通过可见性门禁 |
| 基本流 | 1. 详情页点「报名」→ `services/activity.joinActivity` → `join({id, subs})`<br>2. 记录本次订阅授权<br>3. **开事务**：读组局 → 复查门禁 → 追加 `participants` → 算 `count`<br>4. 满员则置 `status='matched'` + `matchedAt`<br>5. 提交事务；未满则给报名者发「报名成功」、给发起者发「有人报名」，并尝试发订阅消息<br>6. 返回 `{ activity, matched }` |
| 异常流 | 未认证 → `NOT_VERIFIED`「请先完成校园认证再报名」；已满/已结束 → `ACT_CLOSED`；已过时间 → `ACT_STARTED`；自己的局 → `OWN_ACT`；重复 → `DUP_JOIN`；仅本校可见 → `LOCKED`；不存在 → `NOT_FOUND`；超 10 次/分钟 → `TOO_FAST` |
| 后置条件 | `participants` +1、`count` +1；满员触发 UC-23；事务失败自动回滚 |
| 对应 action | `join`（auth=verified，rate=write） |

#### UC-14 退出组局

| 项 | 内容 |
|---|---|
| 参与者 | 已认证学生（主）、发起者（被通知） |
| 前置条件 | 自己在 `participants` 里 |
| 基本流 | 1. 「我的组局」或详情页点退出 → `leave(id)`<br>2. **开事务**：读组局 → 定位自己的下标 → 数组 splice<br>3. 若原本已 `matched` 且退出后不足 `needNum` → 状态回 `recruiting`、`matchedAt=null`<br>4. 提交事务；给自己发「已退出组局」，若重新开放招募则通知发起者 |
| 异常流 | 没报名 → `NOT_JOINED`「你没有报名该组局」；不存在 → `NOT_FOUND`；缺 id → `BAD_PARAM`；超 10 次/分钟 → `TOO_FAST` |
| 后置条件 | `participants` −1、`count` −1；可能从 matched 回 recruiting |
| 对应 action | `leave`（auth=openid，rate=write） |

#### UC-15 查看我参与的组局

| 项 | 内容 |
|---|---|
| 参与者 | 已认证学生 |
| 前置条件 | 已登录 |
| 基本流 | 1. 「我的组局」切到「我参与的」→ `mine({kind:'join'})`<br>2. 云端按 `participants.openid` 查（数组内字段）→ 按 `createdAt` 倒序分页（每页 ≤20）<br>3. 返回 `{ list, page, hasMore }` |
| 异常流 | `kind` 非 `'join'` 一律当 `'publish'`（不报错）；读接口不限流 |
| 后置条件 | 无写入 |
| 对应 action | `mine`（auth=user） |

#### UC-16 进入组局群聊

| 项 | 内容 |
|---|---|
| 参与者 | 已认证学生（参与者）、发起者 |
| 前置条件 | 自己是该局发起人或已报名参与者 |
| 基本流 | 1. 详情页/消息页点进群聊 → `chatRoom(actId)`<br>2. 云端 `roomOf`：查组局 → 校验成员身份 → 算出 `members`<br>3. 读 `chat` 最近 50 条（集合不存在时 `withColl` 自动建表）<br>4. 返回 `{ act 摘要, isOwner, memberCount, list, banned }`；`banned` 非空则前端禁用输入框 |
| 异常流 | 不是成员 → `NOT_MEMBER`「只有发起人和已报名的同学能进群聊」；组局不存在 → `NOT_FOUND`；缺 actId → `BAD_PARAM` |
| 后置条件 | 可能触发 `createCollection('chat')` |
| 对应 action | `chatRoom`（auth=user） |

#### UC-17 发送群聊消息

| 项 | 内容 |
|---|---|
| 参与者 | 已认证学生 / 发起者 |
| 前置条件 | 在房间里；未被禁言 |
| 基本流 | 1. 输入文本（schema 先 trim，超 200 截断）→ `chatSend({actId, text})`<br>2. `roomOf` 复查成员身份<br>3. `checkBan` 查 `chat_bans`<br>4. 调微信内容安全 `msgSecCheck`（v2，scene=2）<br>5. 通过则写 `chat`（每条都带 `members` 供将来换 `watch()` 用），返回本条消息 |
| 异常流 | 空文本 → `BAD_PARAM`「说点什么吧」；被禁言 → `BANNED`「你被暂时禁言了，还有 N 天解除（理由）」；内容违规 → `RISKY_CONTENT`「消息可能包含违规内容，发送失败」（**不落 chat，只落 chat_flags 留痕**）；内容安全接口自身异常 → **放行**（记日志，不误伤正常用户）；超 15 条/10 秒 → `TOO_FAST` |
| 后置条件 | `chat` +1 或 `chat_flags` +1 |
| 对应 action | `chatSend`（auth=user，rate=chat） |

#### UC-18 轮询群聊新消息

| 项 | 内容 |
|---|---|
| 参与者 | 已认证学生 / 发起者 |
| 前置条件 | 已在房间内（页面持有上一批最后一条的 `createdAt`） |
| 基本流 | 1. 页面每 3 秒 `chatPull({actId, since})`<br>2. 云端复查成员身份 → 按 `createdAt > since` 升序取最多 50 条<br>3. 返回 `{ list }`（`mine` 由服务端按当前 openid 算） |
| 异常流 | 不是成员 → `NOT_MEMBER`；组局被删 → `NOT_FOUND`；读取失败时返回空列表（不打断轮询） |
| 后置条件 | 无写入 |
| 对应 action | `chatPull`（auth=openid） |

#### UC-19 浏览本校专属组局

| 项 | 内容 |
|---|---|
| 参与者 | 已认证学生 |
| 前置条件 | `verifyStatus='verified'` 且档案里 `school` 非空 |
| 基本流 | 1. 圈子页传 `scope='school'` + `school` → `list`<br>2. 云端加 `cond.school = 学校` 条件<br>3. 逐条过 `lockOf`：同校且已认证 → 可见；否则锁定卡 |
| 异常流 | 缺 `school` 时 `scope='school'` 被忽略（退化成公开列表，不报错）；未认证用户只能看到锁定卡 |
| 后置条件 | 无写入 |
| 对应 action | `list` / `detail`（auth=user，可见性由 `lockOf` 判定） |

### 4.3 发起者（R3）

#### UC-20 发布组局

| 项 | 内容 |
|---|---|
| 参与者 | 发起者（已认证学生） |
| 前置条件 | auth=verified；参数通过声明式校验（**顺序即报错优先级**：type → 标题非空 → 标题长度 → 地点 → 开始时间 → 人数） |
| 基本流 | 1. 发布页填写类型/标题/描述/地点/开始时间/人数/费用/标签/可见性 → `services/activity.publishActivity`<br>2. 记录订阅授权（`subs`）<br>3. 坐标：客户端给了就用；没给则服务端尽力地理编码（失败不阻断）<br>4. 组装文档（含 `owner` 快照、空 `participants`、`status='recruiting'`）写入 `activities`<br>5. 累加 `schools.acts` 计数，返回 `{ id, activity }` |
| 异常流 | 缺类型 → `BAD_PARAM`「请选择组局类型」；标题空 → 「请填写组局标题」；标题 >24 → 「标题最多 24 个字」；缺地点 → 「请填写集合地点」；开始时间不晚于现在 → 「开始时间需晚于当前时间」；人数不在 2~50 → 「人数需在 2~50 之间」；未认证 → `NOT_VERIFIED`「请先完成校园认证后再发布组局」；超 10 次/分钟 → `TOO_FAST` |
| 后置条件 | `activities` +1；`schools.acts` +1；发起者可进群聊（UC-24） |
| 对应 action | `publish`（auth=verified，rate=write） |

#### UC-21 取消自己发布的组局

| 项 | 内容 |
|---|---|
| 参与者 | 发起者（主）、全部参与者（被通知） |
| 前置条件 | 是该局 `owner.openid` |
| 基本流 | 1. 「我发布的」里点取消，可填理由（≤30 字）→ `cancel({id, reason})`<br>2. 云端校验所有权<br>3. 置 `status='cancelled'` + `cancelledReason`（**不删文档**）<br>4. 给每个参与者发「组局已取消」站内消息 |
| 异常流 | 不是发起人 → `NO_PERM`「只有发布者可以取消组局」；不存在 → `NOT_FOUND`；超 10 次/分钟 → `TOO_FAST` |
| 后置条件 | 该局从列表/地图消失（list 只查 recruiting/matched）；「我发布的」仍能查到（历史保留） |
| 对应 action | `cancel`（auth=openid，rate=write） |

#### UC-22 查看我发布的组局

| 项 | 内容 |
|---|---|
| 参与者 | 发起者 |
| 前置条件 | 已登录 |
| 基本流 | 1. 「我的组局」默认页 → `mine({kind:'publish'})`<br>2. 云端按 `_openid` 查 → `createdAt` 倒序分页<br>3. 返回 `{ list, page, hasMore }` |
| 异常流 | 读接口不限流；分页超界返回空列表 |
| 后置条件 | 无写入 |
| 对应 action | `mine`（auth=user） |

#### UC-23 成团通知（系统触发的副作用）

| 项 | 内容 |
|---|---|
| 参与者 | 发起者 + 全部参与者（被通知方） |
| 前置条件 | UC-13 报名后 `participants.length === needNum` |
| 基本流 | 1. `join` 事务内把状态置 `matched`<br>2. 给发起者与**每个参与者**各写一条站内消息「组队成功」（含时间与人数）<br>3. 对每个参与者尝试发订阅消息（模板 `TMPL_GROUP`，字段 `thing1/time2/thing3`）<br>4. 发出即扣一次 `subMap` 额度 |
| 异常流 | 订阅消息发送失败不阻断主流程（`sendSub` 内部 catch）；用户已拒绝该模板（43101）→ 该模板计数清 0；模板未配 → 只发站内消息 |
| 后置条件 | `status='matched'` + `matchedAt`；`messages` 多条；可用订阅次数减少 |
| 对应 action | 由 `join` 内部触发（无独立 action） |

#### UC-24 以发起人身份管理群聊成员边界

| 项 | 内容 |
|---|---|
| 参与者 | 发起者 |
| 前置条件 | 是该局 `owner.openid` |
| 基本流 | 1. 发起人无需报名即可进群（`roomOf` 里 `isOwner` 单独判定）<br>2. `chatRoom` 返回 `isOwner=true`、`ownerOpenid`、`ownerNick`<br>3. 群成员 = 发起人 + 所有参与者 |
| 异常流 | 局不存在 → `NOT_FOUND`；非成员且非发起人 → `NOT_MEMBER` |
| 后置条件 | 无写入 |
| 对应 action | `chatRoom`（auth=user） |

### 4.4 管理员（R4）

#### UC-25 激活管理员身份

| 项 | 内容 |
|---|---|
| 参与者 | 管理员 |
| 前置条件 | 已登录；服务端配了 `ADMIN_PASSCODE`（为空则关闭口令激活） |
| 基本流 | 1. 「我的」页调 `adminMe` 决定是否显示「管理中心」入口（返回 `isAdmin` + `passcodeEnabled`）<br>2. 输入口令 → `adminActivate(passcode)`<br>3. 口令正确则写 `admins`（`_id=openid`），返回 `{ isAdmin: true }` |
| 异常流 | 服务端没开口令 → `NO_PASSCODE`；口令为空 → `BAD_PARAM`「请输入管理员口令」；口令错 → `BAD_PASSCODE`「口令不正确」；**超 5 次/5 分钟 → `TOO_FAST`，且该档位按 action 全局聚合**（口令不绑 openid，换号也必须被挡） |
| 后置条件 | `admins` 多一条；之后 10 个 admin 类 action 可调 |
| 对应 action | `adminMe` / `adminActivate`（auth=user，rate=passcode/global） |

#### UC-26 查看运营数据概览

| 项 | 内容 |
|---|---|
| 参与者 | 管理员 |
| 前置条件 | auth=admin 通过 |
| 基本流 | 1. 管理页首屏 → `adminOverview`<br>2. 云端并发 6 个计数：总用户、总局数、待审认证、进行中局、今日新增用户、今日新增局<br>3. 返回 `{ users, acts, pending, ongoing, newUsers, newActs }` |
| 异常流 | 单个计数量失败按 0 处理（`countOf` 内部 catch），不整体报错；非管理员 → `NOT_ADMIN`「需要管理员权限」 |
| 后置条件 | 无写入 |
| 对应 action | `adminOverview`（auth=admin） |

#### UC-27 审核校园认证

| 项 | 内容 |
|---|---|
| 参与者 | 管理员（主）、提交认证的学生（被通知） |
| 前置条件 | auth=admin；目标用户在 `users.verifyStatus='pending'` |
| 基本流 | 1. 拉待审列表 `adminVerifications({status:'pending', page})`（同时返回 pending/verified/rejected 三个计数）<br>2. 看学号/姓名/证件照（管理员场景**不脱敏**）<br>3. 通过或驳回 `adminReview({openid, approve, reason, school})`<br>4. 只改「这所学校」那条 `verifications` 记录，再整体重新派生扁平字段<br>5. 老数据没有 `verifications` 时按扁平字段补一条，保证平滑迁移<br>6. 给用户发「认证通过/认证未通过」站内消息 |
| 异常流 | 目标用户不存在 → `NOT_FOUND`「用户不存在」；缺 openid → `BAD_PARAM`「缺少用户标识」；超 10 次/分钟 → `TOO_FAST`；非管理员 → `NOT_ADMIN` |
| 后置条件 | `verifyStatus='verified'` 或 `'rejected'`；`reviewedAt/reviewedBy` 落库；用户获得/失去发布与报名能力 |
| 对应 action | `adminVerifications` / `adminReview`（auth=admin，review rate=write） |

#### UC-28 下架违规组局

| 项 | 内容 |
|---|---|
| 参与者 | 管理员（主）、发起者与参与者（被通知） |
| 前置条件 | auth=admin |
| 基本流 | 1. 组局管理列表 `adminActs({status, page})`（可按 all/recruiting/matched/cancelled 过滤）<br>2. 点下架，填理由（默认「违反社区规范」，≤60 字）→ `adminCancelAct({id, reason})`<br>3. 置 `status='cancelled'` + `cancelledReason` + `cancelledBy='admin'`<br>4. 通知发起者与全部参与者「你参与的「X」已被管理员下架：理由」 |
| 异常流 | 缺 id → `BAD_PARAM`「缺少组局 id」；不存在 → `NOT_FOUND`「组局不存在」；**已是 cancelled 则幂等返回 `{done:true}`**（不重复通知）；通知时跳过操作者自己 |
| 后置条件 | 状态落库；列表/地图不再出现 |
| 对应 action | `adminActs` / `adminCancelAct`（auth=admin，cancel rate=write） |

#### UC-29 查看违规内容留痕

| 项 | 内容 |
|---|---|
| 参与者 | 管理员 |
| 前置条件 | auth=admin；有被内容安全拦下的消息（UC-17 的异常分支产生） |
| 基本流 | 1. 聊天治理页 → `adminFlags({page})`<br>2. 云端按 `createdAt` 倒序分页读 `chat_flags`<br>3. 返回 `{ roomId, from, nick, text, label, suggest, createdAt }` |
| 异常流 | 集合不存在/读取失败 → 返回空列表（不报错）；非管理员 → `NOT_ADMIN` |
| 后置条件 | 无写入 |
| 对应 action | `adminFlags`（auth=admin） |

#### UC-30 禁言与解禁

| 项 | 内容 |
|---|---|
| 参与者 | 管理员（主）、被禁言学生（被通知） |
| 前置条件 | auth=admin；目标是群聊里的活跃用户 |
| 基本流 | 1. 拉当前禁言名单 `adminBans`（只返回 `until > now` 的，含剩余天数）<br>2. 禁言 `adminBan({openid, days, reason})`：days 夹到 1~365、理由截断 60、默认「违反社区规范」<br>3. 写 `chat_bans`（`_id=openid`，含 `until/ by / updatedAt`）并通知被禁言者<br>4. 解禁 `adminUnban(openid)` → 删除文档并通知 |
| 异常流 | 禁言自己 → `BAD_PARAM`「不能禁言自己」；缺 openid → `BAD_PARAM`「缺少用户标识」；超 10 次/分钟 → `TOO_FAST` |
| 后置条件 | 被禁言者在 UC-17 会拿到 `BANNED`；解禁后可正常发言 |
| 对应 action | `adminBans` / `adminBan` / `adminUnban`（auth=admin，ban/unban rate=write） |

#### UC-31 订阅消息模板自检

| 项 | 内容 |
|---|---|
| 参与者 | 管理员 |
| 前置条件 | auth=admin；已配模板 ID |
| 基本流 | 1. 传入 `which`（`join` 或 `group`，也可自定义 `tmplId`）→ `adminSubCheck`<br>2. 云端用**与真实业务完全一致**的字段结构（`thing1/time2/thing3`）真的调一次 `subscribeMessage.send` 发给管理员自己<br>3. 原样返回微信响应，配置对不对一目了然 |
| 异常流 | 未配模板 → `NO_TMPL`；`47003` → hint 提示检查关键词顺序 thing1/time2/thing3；`43101` → hint「用户未授权该模板」（正常现象）；`40037` → 模板 ID 无效；`41030` → page 路径不存在；超 5 次/分钟 → `TOO_FAST` |
| 后置条件 | 可能真的发出一条订阅消息给自己（自检专用，绕过授权次数检查） |
| 对应 action | `adminSubCheck`（auth=admin，rate=notify） |

## 5. 横切关注点（不属于单个用例，但每条用例都会遇到）

| 关注点 | 规则 | 出处 |
|---|---|---|
| 统一响应信封 | 成功 `{ok:true,data}` / 失败 `{ok:false,code,msg,hint?}` | `errors.js#toEnvelope` |
| 鉴权五档 | none / openid / user / verified / admin，逐 action 声明在路由表上 | `middleware/auth.js` |
| 频控 | 15 个 action 开启，读接口一律不限；`adminActivate` 用 global 聚合 | `router.js` 的 `RATE` |
| 参数校验顺序 | schema 是**有序数组**，顺序即报错优先级（有差分测试覆盖） | `middleware/validate.js` |
| 内容门禁 | `visibility='school'` 的局在列表/详情/地图三处统一走 `lockOf`；地图**整条排除**而不是打码坐标 | `lib/format.js#lockOf` |
| 通知尽力而为 | 站内消息与订阅消息失败只记日志，绝不阻断主业务 | `lib/notify.js` |
| 集合不存在兜底 | 懒建集合走 `withColl`；`verifies` 未覆盖（已知风险，见 DATABASE.md §5.4） | `lib/db.js#withColl` |

