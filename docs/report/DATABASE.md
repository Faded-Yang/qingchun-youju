# 数据库设计 · 青春有局（规范化重构版）

> 本文描述 **2026-12 数据库重构落地后**的真实结构：10 个集合 → **11 个集合**，报名关系与认证记录从「内嵌数组 / 快照」拆成独立关联实体。
> 集合名、字段、索引声明的**单一来源**是 `miniprogram-1/cloudfunctions/gateway/lib/schema.js`；`_tools/db-schema.js` 是它的对外入口与静态对账工具（`node _tools/db-schema.js --check`）。
> 旧结构（10 集合 + `activities.participants[]` + `activities.owner` 快照 + `users.verifications[]`）的迁移见 §5 与 `_tools/migrate-db.js`。
> 云开发（CloudBase）是**文档型数据库**：没有建表语句、没有物理外键、没有 schema 强制约束 —— 「表结构」是从写入/读取代码与 schema 常量里反推出的契约。

## 1. 重构概览与全局约定

### 1.1 改了什么（10 → 11）

| 动作 | 集合 / 字段 | 说明 |
|---|---|---|
| **新增** | `activity_participants` | 组局报名关系（M:N 的关联实体）。`_id = activityId + '_' + openid`，字段 `activityId / openid / joinedAt`；**不再在 `activities.participants` 内嵌报名者数组** |
| **新增** | `verifications` | 认证记录（原 `users.verifications[]` + `verifies` 审核队列合并）。`_id = openid + '_' + school`，`status` ∈ pending/verified/rejected，含 `reviewedAt / reviewedBy` |
| **删除** | `verifies` | 旧人工审核队列只写不读；新代码不再读写它（云开发 SDK 无 drop collection，迁移后可在控制台手工删） |
| **改** | `activities` | 去掉 `owner` 快照与 `participants` 数组；新增 `ownerOpenid`（= 原 `owner.openid`），保留 `_openid` 给 `mine` 查询；保留受控冗余 `count`（= `activity_participants` 条数，缺省视为 0） |
| **改** | `chat` | 只存 `roomId / from / text / createdAt`；去掉 `members / nick / avatar` 快照；成员资格实时由 `activity_participants + activities.ownerOpenid` 推导，昵称/头像读时从 `users` 组装 |
| **改** | `chat_flags` | 去掉 `nick` 快照；`adminFlags` 展示时按 `from` 从 `users` 组装 |
| **改** | `users` | 去掉 `verifications` 数组（事实来源移到 `verifications` 集合）；**保留**扁平派生摘要字段（`verifyStatus / school / studentNo / name / major / verifyWay / verifyWayText / verifyPhoto / rejectReason / submittedAt / verifiedAt`），继续由 `verifications` 维护；login/getProfile/updateProfile 响应里的 `verifications[]` 由集合查询组装回旧形状 |
| **不变** | `messages / schools / verify_codes / admins / chat_bans` | 字段与写入点不变；`schools.users / acts` 是受控冗余（物化聚合计数器） |

### 1.2 11 个集合清单

| # | 集合 | 用途 | `_id` 形态 | 建表方式 | 主要写入点 |
|---|---|---|---|---|---|
| 1 | `users` | 用户档案 + 认证扁平派生摘要 | openid | 预建 | `lib/user.js#ensureUser`、`actions/user.js#updateProfile/verify`、`lib/notify.js`、`actions/admin.js#adminReview` |
| 2 | `activities` | 组局（不含 participants 数组与 owner 快照） | 自动生成 | 预建 | `actions/activity.js#publish/join/leave/cancel`、`actions/admin.js#adminCancelAct`、`actions/geo.js#backfill` |
| 3 | `activity_participants` | 报名关系（M:N 关联实体） | `activityId + '_' + openid` | `onceColl` 预热后事务写入（首次自动建） | `actions/activity.js#join/leave` |
| 4 | `messages` | 站内通知中心 | 自动生成 | 预建 | `lib/notify.js#addMessage`、`actions/msg.js#readMessages` |
| 5 | `schools` | 学校维度物化计数器（users / acts） | 学校全称 | 预建 | `lib/user.js#schoolIncr` |
| 6 | `chat` | 组局群聊消息（仅消息本体） | 自动生成 | `withColl` 懒建 | `actions/chat.js#chatSend` |
| 7 | `chat_bans` | 禁言（小黑屋） | 被禁言者 openid | `withColl` 懒建 | `actions/admin.js#adminBan`（`adminUnban` 删除） |
| 8 | `chat_flags` | 内容安全未通过的消息留痕 | 自动生成 | `withColl` 懒建 | `actions/chat.js#chatSend` |
| 9 | `verify_codes` | 教育邮箱验证码 | 自动生成 | `withColl` 懒建 | `actions/user.js#sendEduCode`（`verify` 改 used） |
| 10 | `verifications` | 认证记录 / 审核队列 | `openid + '_' + school` | `withColl` 懒建（首次 add 自动建） | `actions/user.js#verify`、`actions/admin.js#adminReview` |
| 11 | `admins` | 口令自助激活的管理员 | openid | `withColl` 懒建 | `actions/admin.js#adminActivate` |

> **集合不存在兜底**：云开发读写不存在的集合会抛 `DATABASE_COLLECTION_NOT_EXIST (-502005)`。`lib/db.js#withColl` 命中就 `createCollection` 一次再重试；`onceColl` 在开事务前预热 `activity_participants`（事务内不能建集合）。
> 本次重构新增的 2 个集合（`activity_participants / verifications`）都走了这条兜底，差分测试里故意不预建它们来覆盖「第一个使用者」路径。

### 1.3 五条全局约定

| 约定 | 内容 | 出处 / 理由 |
|---|---|---|
| 集合名常量 | 11 个集合名统一在 `gateway/lib/schema.js`（`COLLECTIONS`）；`lib/db.js` re-export 成 `COLL_*`；`_tools/db-schema.js` 引用同一份 | 改集合名只改一处；`check-services.js` 第 6 节做静态对账 |
| 确定性主键 | `activity_participants._id = activityId + '_' + openid`；`verifications._id = openid + '_' + school` | 用 `doc(id).get/set/remove` 直取；天然防重复报名 / 同校 upsert；事务里只做单文档操作 |
| 时间字段 | 全部存**毫秒时间戳 number**（createdAt / updatedAt / startTime / at / verifiedAt / joinedAt …），不存 Date 对象 | 跨端比较简单；差分测试能接管 `Date.now()` 做确定性回放 |
| 逻辑外键、无物理外键 | 关系靠 `ownerOpenid / activityId / openid / from / to / roomId` 等逻辑外键 + action 层校验维持；删除不级联 | 云开发不强制外键；迁移脚本与测试保证等价 |
| 读时组装 | 组局 / 群聊 / 违规留痕的 `owner / participants / members / nick / avatar` 由 `lib/repo.js` 批量查 `activity_participants + users` 组装，**响应形状与重构前逐字节一致** | 前端页面与 services 不感知字段改名；差分测试 178 用例 0 差异 |

### 1.4 受控冗余（物化聚合）声明

| 冗余字段 | 事实来源 | 维护方式 | 一致性保证 |
|---|---|---|---|
| `activities.count` | `activity_participants` 中该 `activityId` 的条数 | `join / leave` 在**同一事务**内与关联关系一起写 | 事务原子；发布时不写（缺省视为 0，与旧响应字段集合一致）；迁移脚本对旧数据按报名数回填，从未有报名者的旧局保持缺省 |
| `activities.status / matchedAt` | 由 `count` 与 `needNum` 推导 | `join` 满员置 matched；`leave` 从 matched 回 recruiting 并清 matchedAt；`cancel / adminCancelAct` 置 cancelled | 与 count 同事务写 |
| `users` 认证摘要字段 | `verifications` 集合中「`at` 最大，并列取最早插入」的那条 | `verify / adminReview` 写完记录后整体重新派生 | 同一次请求内顺序写；读取以 `verifications` 为准（profile 的 `verifications[]` 也是从集合组装） |
| `schools.users / acts` | 认证通过次数 / 发布次数的累计近似值 | `schoolIncr` 用 `_.inc(1)` | 只用于圈子页排序与展示，不参与任何业务判定；退出认证不退、重复计数不纠（历史既有设计） |

## 2. 各集合字段表

### 2.1 `users` —— 用户与认证摘要

| 字段 | 类型 | 说明 | 写入点 / 约束 |
|---|---|---|---|
| `_id` | string | 等于 openid | `ensureUser` 建档 |
| `openid` | string | 与 `_id` 同值 | `ensureUser` |
| `nick` | string | 昵称，默认 `'同学' + openid 后 4 位` | `updateProfile` 截断 20 字；空则报「昵称不能为空」 |
| `avatar` / `gender` / `bio` | string / number / string | 头像 / 0 未知 1 男 2 女 / 简介（≤60） | `updateProfile` |
| `school / major / studentNo / name` | string | **派生摘要**：主认证（最近提交）的学校 / 专业 / 学号 / 姓名 | `verify` / `adminReview` 按 `verifications` 重新派生 |
| `verifyStatus` | string | 派生：`none \| pending \| verified \| rejected` | 新建档 `'none'`；`deriveVerifyFromList` |
| `verifyWay / verifyWayText / verifyPhoto / rejectReason` | string | 派生：认证方式 key / 中文名 / 证件照 / 驳回理由 | 同上 |
| `submittedAt / verifiedAt` | number | 派生：本次提交时间 / 通过时间（未通过 0） | 同上 |
| `eduMail` | string | 教育邮箱（邮箱认证时写） | `verify` |
| `mailBlocked` | array\<string\> | 被判「邮箱账号 ↔ 学号不符」的地址黑名单（≤20） | `actions/user.js#blockMail` |
| `subMap` | object | `{ [模板ID]: 剩余可发订阅次数 }` | `lib/notify.js#reportSubs / sendSub` |
| `createdAt / lastLoginAt / updatedAt` | number | 建档 / 最近登录 / 最近认证写入 | `ensureUser` / `login` / `verify` |
| `reviewedAt / reviewedBy` | number / string | 最近一次审核时间 / 审核人 openid | `adminReview`（与旧实现一致仍写在 users 上；`verifications` 记录里也有） |
| `verifyCode` | string | **只读不写的历史字段**（`pickUser` 会读） | 迁移遗留，保留兼容 |
| ~~`verifications`~~ | — | **已删除**：事实来源在 `verifications` 集合；旧文档（未迁移）只读兜底 | 迁移脚本删除该字段；新代码不再写 |

> 认证摘要派生规则（`lib/user.js#deriveVerifyFromList`）：按 `createdAt` 升序还原旧数组插入顺序，取 `at` 最大的一条；`at` 并列时保留最早插入的那条（与旧 `deriveVerify` 逐字节等价）。
> `verifiedAt`：新建档时是 `null`（旧 `ensureUser`），认证派生后为 0 或时间戳。

### 2.2 `verifications` —— 认证记录 / 审核队列（新增）

| 字段 | 类型 | 说明 |
|---|---|---|
| `_id` | string | **`openid + '_' + school`**（确定性主键；同校 upsert） |
| `openid` | string | 用户 openid（逻辑外键 → `users._id`） |
| `school` | string | 学校全称（逻辑外键 → `schools._id`，可空学校不存在） |
| `studentNo / name / major` | string | 学号 / 真实姓名 / 专业 |
| `way / wayText` | string | 认证方式 key（`edu/chsi/student-card/admission/campus-card/diploma`）/ 中文名 |
| `photo` | string | 证件照 fileID / URL |
| `status` | string | `pending \| verified \| rejected`（审核结果写在本记录上） |
| `at` | number | 本次提交时间；`adminReview` 补录老数据时沿用 `users.submittedAt` |
| `verifiedAt` | number | 通过时间；未通过为 0 |
| `rejectReason` | string | 驳回理由（≤60） |
| `reviewedAt / reviewedBy` | number / string | 审核时间 / 审核人 openid |
| `createdAt` | number | **内部排序字段**：还原旧 `users.verifications[]` 的 append 顺序（`adminReview` 补录时 `at` 可能更早，但 `createdAt` 在最后；迁移时按旧数组下标编码） |

**约束/索引**：
- 唯一 `(openid, school)`（`_id` 确定性主键 + 控制台唯一索引双保险）；
- `(status, at)`：待审队列按提交时间倒序；
- `(openid, createdAt)`：组装 `verifications[]` 与派生摘要。

**与旧结构的映射**：旧 `users.verifications[]` 的每个元素（`school / studentNo / name / major / way / wayText / photo / status / at / verifiedAt / rejectReason`）一一对应；旧 `verifies` 队列的 `openid / name / school / major / studentNo / photo / way / status / createdAt` 合并进同一集合（孤儿申请按 `pending` 补录，`wayText` 按方式映射；旧 `code` 字段无人读取，**已废弃不迁移**）。

**adminVerifications 队列语义**：
- `status='pending'`：**查 `verifications` 中 `status='pending'` 的记录**，按 `at` 倒序（同 `at` 按 `createdAt` 倒序）分页，再把每条记录映射回旧 `pickUser` 行形状（openid / nick / avatar / name / school / major / studentNo / eduMail / verifyCode / verifyPhoto / verifyStatus / verifyWay / verifyWayText / submittedAt / rejectReason / createdAt）；
- `status='all' | 'verified' | 'rejected'`：仍按 `users` 派生摘要查询（排序/分页与原实现一致）；
- **兼容历史数据**：`verifications` 里没有任何 pending 记录时，pending 列表与计数回退 `users.verifyStatus='pending'`（未迁移数据也能看到待审）；`adminOverview.pending` 同理（先查 `verifications(status='pending')`，为 0 时回退 users）。

### 2.3 `activities` —— 组局

| 字段 | 类型 | 说明 | 写入点 / 约束 |
|---|---|---|---|
| `_id` | string | 自动生成；前端「组局 ID」 | `publish` 返回 |
| `_openid` | string | 发布者 openid（保留给 `mine(kind=publish)` 查询，兼容旧数据与索引） | `publish` |
| `ownerOpenid` | string | 发布者 openid（**取代 `owner` 快照**；逻辑外键 → `users._id`） | `publish`；`ownerOpenid === _openid` |
| `type` | string | 玩法类型，8 类：script / escape / esports / sport / meal / travel / study / other | schema enum = `cfg.ACT_TYPES` |
| `title` | string | 标题（≤24） | schema |
| `desc` | string | 描述（≤500） | `publish` |
| `location / lng / lat / geoFrom / geoAt` | string / number / string / number|null | 地点文本 / 坐标 / 来源（client/amap/''）/ 取坐标时间 | `publish`；`geo.js#backfill` 补历史坐标 |
| `startTime` | number | 开始时间（毫秒） | schema：> `ctx.now` |
| `needNum` | number | 需要人数 2~50 | schema |
| `cost` | object | `{ mode: 'free' \| 'aa' \| 'fixed', amount }` | `publish` |
| `tags` | array\<string\> | 标签（≤5） | `publish` |
| `school` | string | 发起者学校（仅本校可见的比较基准；逻辑外键 → `schools._id`） | `publish` 取 `me.school` |
| `visibility` | string | `public \| school` | `publish`；判定在 `lib/format.js#lockOf` |
| ~~`owner`~~ | — | **已删除**：读时由 `ownerOpenid` 查 users 组装 `{ openid, nick, avatar, school }` | 迁移脚本删除 |
| ~~`participants`~~ | — | **已删除**：报名关系在 `activity_participants`；读时按 `joinedAt` 排序组装 `[{ openid, nick, avatar, school, joinedAt }]` | 迁移脚本删除 |
| `count` | number | 受控冗余 = `activity_participants` 条数（缺省视为 0） | `join / leave` 事务内维护；**`publish` 不写**（与旧响应字段集合一致） |
| `status` | string | `recruiting \| matched \| cancelled`（`done` 为预留值，无写入路径） | join 满员 matched；leave 回 recruiting；cancel/adminCancelAct 置 cancelled |
| `cancelledReason / cancelledBy` | string | 取消理由 / 管理员下架时写 `'admin'` | `cancel` / `adminCancelAct` |
| `matchedAt` | number | null | 成团时间；退出回 recruiting 时清 null | `join / leave` |
| `createdAt / updatedAt` | number | 创建 / 更新 | 各写入点 |

> **返回给前端的组局对象**始终由 `lib/repo.js#hydrateActivities` 组装：`owner { openid, nick, avatar, school }`、`participants [{ openid, nick, avatar, school, joinedAt }]`（按 `joinedAt` 升序）；不暴露 `ownerOpenid`；没有报名的局不出现 `count`（旧响应也没有）。缺失用户时 owner 用 `''`、参与者 nick 用 `'同学'`、avatar 用 `''`、school 用 `''`（沿用旧默认值）。

### 2.4 `activity_participants` —— 报名关系（新增）

| 字段 | 类型 | 说明 |
|---|---|---|
| `_id` | string | **`activityId + '_' + openid`**（确定性主键，同一用户同一组局只能有一条） |
| `activityId` | string | 组局 `_id`（逻辑外键 → `activities._id`） |
| `openid` | string | 报名者 openid（逻辑外键 → `users._id`） |
| `joinedAt` | number | 报名时间（毫秒）；读取按它升序，同毫秒按 `_id` 兜底保证可复现 |

**约束/索引**：
- `(activityId, joinedAt)`：按组局读参与者并按报名时间排序（`hydrateActivities` / `chatRoom`）；
- `(openid, joinedAt)`：`mine(kind=join)` 按 openid 查我参与过的组局。

**写路径**：`join` / `leave` 事务内 `doc(id).get/set/remove`；`count / status / matchedAt / updatedAt` 同事务写 `activities`。事务内**不执行 where 查询**（真实云开发事务只支持单文档操作），判重靠确定性 `_id` 的 `doc.get`。

### 2.5 `messages` —— 站内消息（不变）

| 字段 | 类型 | 说明 |
|---|---|---|
| `to` | string | 接收者 openid |
| `title / content` | string | 标题（截 40）/ 正文（截 120） |
| `actId` | string | 关联组局 ID（可空） |
| `read` | boolean | 已读标记（新建 false；`readMessages` 批量置 true） |
| `createdAt` | number | 创建时间 |

### 2.6 `schools` —— 学校计数器（不变，受控冗余）

| 字段 | 类型 | 说明 |
|---|---|---|
| `_id` | string | 学校全称 |
| `school` | string | 与 `_id` 同值 |
| `users` | number | 累计认证通过人数（`_.inc(1)`） |
| `acts` | number | 累计发布局数（`_.inc(1)`） |

> 累计近似值（退出认证不减），只用于圈子页排序与展示，不参与业务判定；属于「受控冗余 / 物化聚合」，见 §1.4。

### 2.7 `chat` —— 组局群聊消息

| 字段 | 类型 | 说明 |
|---|---|---|
| `roomId` | string | 组局 `_id`（一个组局一个房间；逻辑外键 → `activities._id`） |
| `from` | string | 发送者 openid（逻辑外键 → `users._id`） |
| `text` | string | 正文，≤200（schema `slice:200` 截断） |
| `createdAt` | number | 发送时间（增量拉取游标） |
| ~~`members` / `nick` / `avatar`~~ | — | **已删除**：成员资格实时由 `ownerOpenid + activity_participants` 推导（`roomOf`）；昵称/头像读取时从 `users` 组装（用户缺失时，未迁移旧消息用旧快照兜底，否则 `'同学'` / `''`） |

> 返回形状仍为 `{ _id, mine, nick, avatar, text, timeText, createdAt }`；`chatRoom` 仍返回 `act { _id, title, status, needNum, count, ownerOpenid, ownerNick }`、`isOwner`、`memberCount`、`list`、`banned`。

### 2.8 `chat_bans` —— 禁言（不变）

| 字段 | 类型 | 说明 |
|---|---|---|
| `_id` | string | 被禁言者 openid |
| `openid` | string | 同 `_id` |
| `until` | number | 解禁时间戳；`checkBan` 只在 `until > now` 时算禁言 |
| `reason` | string | 理由（≤60，默认「违反社区规范」） |
| `by` | string | 操作管理员 openid |
| `updatedAt` | number | 最近操作时间 |

### 2.9 `chat_flags` —— 违规内容留痕

| 字段 | 类型 | 说明 |
|---|---|---|
| `roomId` | string | 组局 ID（逻辑外键 → `activities._id`） |
| `from` | string | 发送者 openid（逻辑外键 → `users._id`） |
| `text` | string | 被拦下的正文（不落 `chat`，只落这里） |
| `label` | number | 内容安全接口返回的违规类别 |
| `suggest` | string | 建议（如 `risky`） |
| `createdAt` | number | 时间 |
| ~~`nick`~~ | — | **已删除**：`adminFlags` 展示时按 `from` 从 `users` 组装（缺失时未迁移旧记录退回旧快照，否则 `'同学'`） |

### 2.10 `verify_codes` —— 教育邮箱验证码（不变）

| 字段 | 类型 | 说明 |
|---|---|---|
| `openid` | string | 申请者 |
| `email` | string | 目标邮箱（小写） |
| `code` | string | 6 位数字 |
| `used` | boolean | 是否已消费（成功后置 true，防重放） |
| `createdAt / usedAt` | number | 生成 / 消费时间；重发间隔 60s、有效期 10 分钟 |
| `mismatch` | boolean | 邮箱账号与学号不符时置 true（失败也消费） |

### 2.11 `admins` —— 管理员（不变）

| 字段 | 类型 | 说明 |
|---|---|---|
| `_id / openid` | string | openid |
| `nick` | string | 激活时的昵称快照 |
| `activatedAt` | number | 激活时间 |

> 管理员判定 = `config.ADMINS` 白名单（超级管理员）**或** `admins` 集合里有记录（`lib/user.js#isAdmin`）。

## 3. ER 图（11 个实体）

说明：文档型数据库没有物理外键；连线表示逻辑引用，完整性靠 action 层校验、事务与迁移脚本保证。`activity_participants`、`verifications` 是本次重构拆出的关联 / 记录实体。

```mermaid
erDiagram
    USERS ||--o{ ACTIVITIES : "发布 ownerOpenid / _openid"
    USERS ||--o{ ACTIVITY_PARTICIPANTS : "报名 openid"
    ACTIVITIES ||--o{ ACTIVITY_PARTICIPANTS : "包含 activityId"
    USERS ||--o{ VERIFICATIONS : "认证 openid"
    SCHOOLS ||--o{ VERIFICATIONS : "学校 school"
    USERS ||--o{ MESSAGES : "接收 to"
    USERS ||--o{ CHAT : "发言 from"
    ACTIVITIES ||--o{ CHAT : "房间 roomId"
    USERS ||--o{ CHAT_FLAGS : "违规留痕 from"
    ACTIVITIES ||--o{ CHAT_FLAGS : "房间 roomId"
    USERS ||--o| CHAT_BANS : "被禁言 _id"
    USERS ||--o{ VERIFY_CODES : "申请验证码 openid"
    USERS ||--o| ADMINS : "成为管理员 _id"
    SCHOOLS ||--o{ USERS : "所属 school"
    SCHOOLS ||--o{ ACTIVITIES : "同校 school"

    USERS {
        string _id PK "= openid"
        string openid
        string nick
        string avatar
        string school "派生摘要"
        string verifyStatus "派生摘要"
        string verifyWay
        string verifyWayText
        string verifyPhoto
        string rejectReason
        number submittedAt
        number verifiedAt
        string eduMail
        array mailBlocked
        object subMap
        number reviewedAt
        string reviewedBy
        number createdAt
        number lastLoginAt
    }

    ACTIVITIES {
        string _id PK
        string _openid "发布者（mine 查询兼容）"
        string ownerOpenid FK "→ users._id"
        string type
        string title
        string desc
        string location
        number lng
        number lat
        string geoFrom
        number geoAt
        number startTime
        number needNum
        object cost
        array tags
        string school FK
        string visibility
        number count "= activity_participants 条数"
        string status
        string cancelledReason
        string cancelledBy
        number matchedAt
        number createdAt
        number updatedAt
    }

    ACTIVITY_PARTICIPANTS {
        string _id PK "activityId + '_' + openid"
        string activityId FK "→ activities._id"
        string openid FK "→ users._id"
        number joinedAt
    }

    VERIFICATIONS {
        string _id PK "openid + '_' + school"
        string openid FK "→ users._id"
        string school FK "→ schools._id"
        string studentNo
        string name
        string major
        string way
        string wayText
        string photo
        string status "pending|verified|rejected"
        number at
        number verifiedAt
        string rejectReason
        number reviewedAt
        string reviewedBy
        number createdAt "内部排序"
    }

    MESSAGES {
        string _id PK
        string to FK
        string title
        string content
        string actId
        boolean read
        number createdAt
    }

    SCHOOLS {
        string _id PK "校名"
        string school
        number users "物化聚合"
        number acts "物化聚合"
    }

    CHAT {
        string _id PK
        string roomId FK
        string from FK
        string text
        number createdAt
    }

    CHAT_BANS {
        string _id PK "openid"
        string openid
        number until
        string reason
        string by
        number updatedAt
    }

    CHAT_FLAGS {
        string _id PK
        string roomId FK
        string from FK
        string text
        number label
        string suggest
        number createdAt
    }

    VERIFY_CODES {
        string _id PK
        string openid FK
        string email
        string code
        boolean used
        number createdAt
        number usedAt
    }

    ADMINS {
        string _id PK "openid"
        string openid
        string nick
        number activatedAt
    }
```

## 4. 一致性与冗余设计（关键决策）

### 4.1 `verifications` 是认证事实来源，`users` 扁平字段是派生摘要

- 事实只存在 `verifications`（`_id = openid + '_' + school`，同校 upsert → 覆盖写 `doc(id).set`；首次创建用 `add({ data: { _id }}）` 以对齐旧 `verifies` 的 id 副作用）；
- `users` 的 `school / verifyStatus / verifyWay / ...` 由 `deriveVerifyFromList` 从记录列表派生：「`at` 最大，并列取 `createdAt` 最早（旧数组顺序靠前）那条」；
- 读取 `verifications[]`（login / getProfile / updateProfile）与派生摘要都按 `createdAt` 升序还原旧数组顺序（迁移时把旧数组下标编码进 `createdAt`；`adminReview` 补录老数据时 `at` 沿用 `submittedAt` 但 `createdAt` 取当前时间，等价于旧实现 append 到数组末尾）；
- `adminReview` 只更新 `openid + school` 那一条记录（`p.school` 未传时用 `u.school`；管理页已把行上的 `school` 一并传上来，多校待审记录精确命中），然后重新派生 `users` 的摘要字段并写 `reviewedAt / reviewedBy`；
- 待审队列（`adminVerifications` pending）查 `verifications(status='pending')`；待审计数（`adminOverview.pending`）同理，为 0 时回退 users 兼容历史数据。

> 为什么把 `createdAt` 单独列出来：旧 `users.verifications[]` 是 append 数组。`adminReview` 对「老数据没有该学校记录」的情况会补一条，并把 `at` 设为旧的 `submittedAt`（可能早于已有记录），但新记录在数组**末尾**。如果只按 `at` 排序，`verifications[]` 顺序与「最近提交」的 tie-break 都会漂。`createdAt` 记录了进入列表的顺序，派生与投影才能与旧实现逐字节一致。

### 4.2 报名关系 + `count` 的事务边界

| 操作 | 是否事务 | 写法 / 原因 |
|---|---|---|
| `join` | ✅ `db.startTransaction()` | 事务内 `activities.doc(id).get` 校验 → `activity_participants.doc(pid).get` 判重 → `doc(pid).set` 落报名关系 → `activities.doc(id).update({ count, status, matchedAt, updatedAt })` → commit。**只做单文档操作**（真实云开发事务不支持 where 查询，内存桩支持但代码不依赖）；新集合 `activity_participants` 在开事务前 `onceColl` 预热（事务内不能 `createCollection`） |
| `leave` | ✅ 同上 | 事务内 `activity_participants.doc(pid).get` 判存在 → `remove` → 更新 `count / status / matchedAt / updatedAt` → commit |
| `publish` | ❌ | 单文档 `add`（写 `ownerOpenid`，不写 `participants` / `count`） |
| `cancel / adminCancelAct` | ❌ | 单文档 `update status='cancelled'` |
| `verify` | ❌ | 先写 `verifications`（确定性 doc）、再更新 `users` 扁平摘要；两步非事务 —— 失败窗口是「记录已写但 users 摘要未刷新」，下次 verify / adminReview 会重新派生，且 profile 的 `verifications[]` 以集合为准 |
| `adminReview` | ❌ | 先更新/补录 `verifications` 记录，再更新 `users` 摘要；同样由读取路径与下一次审核自愈 |

> **并发窗口**：旧实现是「读 participants 数组 → 判重 → 整数组写回」；新实现用确定性主键 `activityId_openid` + 事务内 `doc.get/set` 消除重复报名窗口；`count` 与 `status / matchedAt` 和报名关系同事务提交，不存在「关系写进去了但 count 没加」的中间态。
> **已知边界（沿用旧设计）**：`publish` 不在事务里（先 `activities.add` 再 `schoolIncr`），重试可能重复发布 / 两步间失败漏计；`cancel` 不清 `matchedAt`（已取消局残留成团时间）。

### 4.3 读取组装（`lib/repo.js`）

| 函数 | 作用 |
|---|---|
| `fetchUsers(openids)` | 按 `_id` 批量查 users（100 个一片 `_.in`） |
| `fetchParticipantDocs(activityIds)` | 按 `activityId` 批量查 `activity_participants`，按 `joinedAt` 升序（20 个组局一片，单次 `limit(1000)`） |
| `hydrateActivities(acts)` | 批量组装 `owner` 与 `participants`，删除 `ownerOpenid`；供 list / detail / mine / publish / join / leave 使用 |
| `withOwners(acts)` | 只组装 `owner`（geo nearbyActs / adminActs 只需 owner，不拉全部参与者） |
| `getActivityView(id)` | 读单个组局并组装 |
| `participantRowsOf(act)` | 取某组局的报名者 openid 列表（chat roomOf / cancel / adminCancelAct） |
| `joinedActivityIds(openid)` | 先查 `activity_participants(openid)`，再兜底旧 `activities.participants.openid` 查询（迁移窗口期） |

**迁移前只读兜底**：旧文档若还带 `owner` 快照 / `participants` 数组（且没有 `ownerOpenid` / 新关联记录），`hydrateActivities` 原样返回旧快照；`roomOf` / `participantRowsOf` 退回旧数组；`listVerificationsFor` 在集合为空或缺少某些学校时合并 `users.verifications[]`。迁移完成后这些分支不再触发。

### 4.4 快照字段为什么去掉

旧设计把 `owner / participants[].nick / chat.nick / chat_flags.nick / users.verifications[]` 都做成写时快照，好处是历史记录显示当时昵称，代价是改名/换头像后各集合冗余不一致、认证记录两份事实来源容易漂。新设计统一「**关系与事实只存一份，展示字段读时从 `users` 组装**」：
- 改名后历史消息 / 历史组局显示最新昵称（**行为变化**，属于本次重构的有意取舍；迁移等价测试里夹具用户的昵称与快照一致，所以旧→新响应一致）；
- 认证记录 / 报名关系不再有「数组内快照与用户档案不一致」的问题；
- 代价是读路径多 1~2 次批量查询（`activity_participants` + `users`），在校园项目量级可接受，且列表最多 20 条 / 候选 100 条，均为批量 `in` 查询。

### 4.5 集合不存在兜底

`lib/db.js#withColl` 命中 `-502005` 时建一次集合再重试；`onceColl` 在 `join / leave` 开事务前预热 `activity_participants`。`verifications` 的读写都走 `withColl`（首次 `add` / 查询自动建集合），差分测试的种子集合故意不预建这两个新集合来覆盖懒建路径。

## 5. 迁移方案（旧 → 新）

### 5.1 字段 / 数据映射

| 旧位置 | 新位置 | 规则 |
|---|---|---|
| `users.verifications[]` | `verifications` | 每元素一条记录；`_id = openid + '_' + school`；`at / verifiedAt / rejectReason / status / way / wayText / photo / studentNo / name / major` 原样；`createdAt` 按旧数组下标单调编码（`max(at, 前一条 createdAt + 1)`） |
| 扁平-only 老用户（无 `verifications` 数组但 `verifyStatus != 'none'` 且有 `school`） | `verifications` | 按扁平字段补一条（`at = submittedAt`，`createdAt = at`，`way/wayText/photo` 取 `verifyWay / verifyWayText / verifyPhoto`） |
| `verifies` 申请（`users.verifications` 里没有同校记录的孤儿） | `verifications` | `status='pending'`；`at / createdAt = createdAt`；`wayText` 按方式映射；`code` 废弃不迁移 |
| `users.verifications` 字段 | — | 迁移后删除（`_.remove()`） |
| `activities.owner.openid` | `activities.ownerOpenid` | 旧 `owner` 快照删除；`_openid` 保留（缺失时用 ownerOpenid 补） |
| `activities.participants[]` | `activity_participants` | 每人一条 `_id = activityId + '_' + openid`，`joinedAt = part.joinedAt \|\| activity.createdAt \|\| 0`；`activities.participants` 删除 |
| `activities.count` | `activities.count` | 有旧 count 或有报名者 → 写 `count = 报名数`；从未有报名者的旧局保持不写（等价缺省 0，保持旧响应字段集合） |
| `chat.members / nick / avatar` | — | 删除；成员实时查 `activity_participants + ownerOpenid`，昵称/头像查 `users` |
| `chat_flags.nick` | — | 删除；`adminFlags` 查 `users` |
| `verifies` 集合 | — | 迁移后不再被代码读写；云开发 SDK 无 drop collection API，可在控制台手工删除（不删也不影响运行） |

### 5.2 脚本用法

`_tools/migrate-db.js`（可复跑、幂等；读全量快照 → 纯函数生成计划 → 可选执行）：

```bash
# 1) 离线演练：用 JSON 种子在内存桩里跑，不连真云（--mock 默认只读）
node _tools/migrate-db.js --mock --seed _tools/migrate-seed-example.json --dry-run
# 2) 真云 dry-run（只读；需要能 require('wx-server-sdk') 且有凭据）
node _tools/migrate-db.js --dry-run
# 3) 真云正式迁移（默认仍是 dry-run，加 --apply 才写）
node _tools/migrate-db.js --apply --env cloud1-d6gsbkl7h65486073
# 4) 复跑校验：再加 --apply 应输出「已执行：0 条 / 幂等校验：复跑剩余 0 条」
# 可选：--json 输出计划供审计
```

- **安全默认**：不加 `--apply` 一律只读；`--dry-run` 可显式声明。真云连接：优先环境变量 `TENCENTCLOUD_SECRETID / TENCENTCLOUD_SECRETKEY`（可选 `CLOUD_ENV`），或在已安装 `wx-server-sdk` 的环境 / 云函数目录运行；连不上时会给出明确提示，不会静默写库。**本轮未对真云执行迁移**（无凭据；仅内存桩验证），上线前请先 `--dry-run` 核对 stats、备份数据，再 `--apply`。
- **幂等**：已存在的 `verifications / activity_participants` 记录跳过；旧字段已删则不再产生 update；`verifies` 孤儿已补录则跳过；复跑计划为 0 条（脚本 apply 后自动复跑校验，非 0 则退出码 1）。
- **建议上线顺序**：备份 → 真云 `--dry-run` 核对 → `--apply` → 部署 gateway → 抽查 login/getProfile/list/detail/adminVerifications → 在控制台手工删除 `verifies`（可选）。新代码对未迁移数据保留只读兜底，但 `join / leave` 依赖 `activity_participants`（旧报名者必须先迁移），所以**先迁移再部署**。

### 5.3 迁移自测（离线）

- `node _tools/db-migrate-test.js`：同一内存桩上「旧网关 @ gwref + 旧结构」vs「新网关 + 迁移后的新结构」跑 48 个动作（login/getProfile/list/detail/mine/chatRoom/chatPull/adminVerifications/adminOverview/adminActs/adminFlags/adminReview/chatSend/join/leave/myMessages/cancel 等），**响应 + 订阅外呼逐字节一致 0 处差异**；另断言旧字段清理、新集合内容、主键形态、`count` 与关联表一致、`adminReview` 写回、扁平-only/孤儿/缺 joinedAt 的迁移计划、两次 apply 幂等。
- `node _tools/db-redesign-test.js`：纯新代码路径从空库跑 51 条断言，验证真实落库为新结构并能读回旧响应（详见 `_tools/_db_redesign_notes.md`）。

### 5.4 迁移前后兼容策略与已知残留

1. **先迁移再部署**；窗口期内新代码对旧结构有只读兜底（`owner / participants` 快照、`users.verifications[]`、旧 `chat.nick` / `chat_flags.nick`），但 **join / leave 不会回写旧数组**，未迁移数据不要走报名/退出。
2. **旧 `users.verifications: []` 空数组**（仅旧 `adminReview` 对没有任何认证记录的用户会写出）：迁移后该字段被删除，`login / getProfile` 不再返回 `verifications: []`（正常认证过的用户数组非空，形状不变）。
3. **扁平-only 老用户**：迁移补出认证记录后，profile 会多出 `verifications[]`（旧实现没有该键）—— 与旧 `adminReview` 补录后的行为一致，属于迁移带来的可见差异。
4. **历史昵称 / 头像变为动态**：`chat / chat_flags / activities.owner / participants` 的快照已删，历史记录展示的是 `users` 当前昵称头像（改名会「回写」历史）；迁移测试里夹具用户的快照与 users 一致，故旧→新响应逐字节相同。
5. **`verifies.code` 废弃**：旧队列里的备用码无人读取，未迁移；`verifications` 不存 `code`。
6. **`verifies` 集合本身**：迁移后代码不再访问；集合需在控制台手工删除（SDK 不支持 drop）。
7. **旧 `participants` 缺 `joinedAt`**：迁移用组局 `createdAt` 回填，读出的参与者会多一个 `joinedAt` 字段（旧快照没有）—— 仅影响历史手工导入数据；正常 `join` 写出的快照都有 `joinedAt`。
8. **旧 `mine(kind=join)` 查询**：旧实现用 `where({'participants.openid': openid})`（真实云支持数组内字段查询；差分测试的内存桩不支持，旧代码在桩上恒返回空）。新实现走 `activity_participants(openid)`，内存桩与真实云行为一致。`_tools/db-migrate-test.js` 因此把 `mine(join)` 单独断言新实现结果（旧桩结果不可作为 oracle）。
9. **待审队列的旧孤儿申请**：旧 `verifies` 里存在、但 `users.verifications` 没有对应记录的申请会补成 `pending` 记录，从而出现在新 `adminVerifications(pending)` 中；旧 users 视图不会显示它们（旧代码从未读过 `verifies`）。这是把「只写不读的死队列」真正接入审核流的必然结果。
10. **多校待审的精确审核**：旧管理页只传 openid，`adminReview` 按 `u.school`（主认证）定位；新管理页把行上的 `school` 传给服务端后可以精确审到待审那一条（`pages/admin/admin.js` 的 `data-school`）。不传 `school` 时仍退回 `u.school`，与旧行为一致。
11. **未在真云执行迁移 / 未做真云 e2e**：本环境无云开发凭据；全部验证基于 `_tools/gwtest/node_modules/wx-server-sdk` 内存桩（与 178 用例差分同一套桩）。真云上线前需按 §5.2 执行并抽查。

## 6. 查询模式与索引建议

索引声明在 `gateway/lib/schema.js#INDEXES`（20 条），`node _tools/db-schema.js --check` 会校验任务要求的 12 条是否齐全。云开发索引只能在控制台手工建（仓库里没有建索引代码）；学生项目数据量下不建也能跑，写报告可如实列为「已知优化项 / 待控制台补齐」。

| 集合 | 实际查询（出处） | 建议索引（字段顺序即联合索引顺序） | 来源 |
|---|---|---|---|
| `activity_participants` | 按组局读参与者并排序（`repo.fetchParticipantDocs`） | `(activityId, joinedAt)` | 任务要求 |
| `activity_participants` | `mine(kind=join)` 按人查（`repo.joinedActivityIds`） | `(openid, joinedAt)` | 任务要求 |
| `verifications` | 同校 upsert / 查某人记录（`actions/user.js`、`lib/user.js`） | `(openid, school)` **UNIQUE** | 任务要求 |
| `verifications` | 待审队列（`adminVerifications pending`） | `(status, at)` | 任务要求 |
| `verifications` | 组装 `verifications[]` / 派生摘要（`listVerificationsFor`） | `(openid, createdAt)` | 新增 |
| `activities` | `list / nearbyActs`：`status in + startTime gt`，按 `startTime` 升序 | `(status, startTime)` | 任务要求 |
| `activities` | `list(scope=school)` / `nearbyActs` 学校过滤 | `(school, status)` | 任务要求 |
| `activities` | `mine(kind=publish)`：`_openid + createdAt desc` | `(_openid, createdAt)` | 任务要求 |
| `activities` | 按发起人查 / 新查询模式 | `(ownerOpenid, createdAt)` | 任务要求 |
| `activities` | `adminActs`、`adminOverview` 当日新增 | `(createdAt)` | 辅助 |
| `messages` | `myMessages / unreadCount / readMessages` | `(to, read, createdAt)` | 任务要求 |
| `chat` | `chatRoom / chatPull`：`roomId + createdAt` | `(roomId, createdAt)` | 任务要求 |
| `verify_codes` | `sendEduCode` 重发间隔 / 取最近码 | `(openid, email, createdAt)`、`(openid, createdAt)` | 任务要求 |
| `chat_flags` | `adminFlags` 按时间倒序分页 | `(createdAt)` | 任务要求 |
| `chat_bans` | `adminBans` 按 `updatedAt desc` | `(updatedAt)` | 辅助 |
| `users` | `adminVerifications`（all/verified/rejected 派生摘要视图） | `(verifyStatus, submittedAt)` | 既有 |
| `users` | `verify` 同学号查重 | `(school, studentNo)` | 既有 |
| `users` | `adminOverview` 当日新增 | `(createdAt)` | 既有 |
| `schools` | `schoolCircles` 按 `users desc` | `(users)` | 既有 |

> 说明：`verifications.status='pending'` 的列表查询在代码里取最多 1000 条后在内存按 `at desc / createdAt desc` 排序分页（与旧 `users` 队列分页语义一致；学生项目待审量级远小于 1000）。`mine(kind=join)` 的 `_.in(ids)` 查询走 `activities` 主键，关联表侧由 `(openid, joinedAt)` 支撑。

## 7. 数据生命周期与已知残留

| 事实 | 说明 | 出处 |
|---|---|---|
| 组局不删除，只改 `status` | `cancel / adminCancelAct` 都是 `update status='cancelled'`，文档永久保留；`matchedAt` 不清理（旧设计） | `actions/activity.js#cancel`、`actions/admin.js#adminCancelAct` |
| 报名关系随 leave 删除 | `activity_participants.doc(pid).remove()`；重新报名会重新写 `joinedAt` | `actions/activity.js#leave/join` |
| 消息不删除 | 只有 `read` 从 false 改 true | `actions/msg.js#readMessages` |
| 验证码不删除 | `used=true` 标记消费，不清理 | `actions/user.js#verify` |
| 禁言会删除 | `adminUnban` 直接 `remove()` | `actions/admin.js#adminUnban` |
| 认证记录不删除 | 同校覆盖写 `doc(id).set`；不同学校并存（一条 `_id` 一个学校） | `actions/user.js#verify`、`actions/admin.js#adminReview` |
| `verifies` 旧集合残留 | 迁移后不再访问，可在控制台删除 | §5 |
| 线上有测试数据残留 | `测试局 · 一起打羽毛球`（recruiting）与一条 cancelled 的 E2E 局 | `docs/HANDOFF.md` §3 |

## 8. 与前端的关系（为什么字段名不能随便改）

| 前端位置 | 依赖的字段 / 行为 | 出处 |
|---|---|---|
| `services/*.js` | 只传业务语义参数；`adminReview` 已支持传 `school` | `miniprogram-1/services/` |
| `pages/detail` | `activity.participants` / `owner` / `locked` / `mine` / `joined` / `count` | `actions/activity.js#detail`（组装后的视图字段不变） |
| `pages/verify`、`pages/school-picker` | `profile.verifications` 数组（按 school 展示多校认证） | `login / getProfile / updateProfile` 从 `verifications` 集合组装回原形状 |
| `pages/admin` | 待审/已审列表行（pickUser 形状）、`data-school` 精确审核多校待审记录 | `adminVerifications`、`adminReview`、`pages/admin/admin.{js,wxml}` |
| `pages/chat` / `utils/error.js` | 群聊消息 `nick / avatar / text / timeText`；错误码分支 | `actions/chat.js`、码表不变 |

> 结论：**改数据库字段 ≠ 改接口契约**。本次重构把出参组装集中在 `lib/repo.js`、`lib/user.js`（`withVerifications` / `toLegacyVerification`）、`actions/chat.js#shape`、`actions/admin.js#pendingRowOf`，页面与 services 除管理页多传一个 `school` 外**零改动**；178 个差分用例响应逐字节一致。

## 9. 自检与测试

| 命令 | 说明 | 最近一次真实结果 |
|---|---|---|
| `pwsh -File _tools\gwtest\run.ps1` | 178 业务用例差分（响应 + 订阅/邮件/内容安全外呼逐字节比对；`@STORE` 落库快照默认不判分，`--db` 可显式对比） | 用例总数 178 / 不一致 **0** |
| `pwsh -File _tools\check-all.ps1` | 5 个静态门禁脚本 + 全部 `.js` 语法；`check-services.js` 第 5 节为 DB schema 对账 | PASS（74 个 .js 语法通过） |
| `pwsh -File _tools\unittest\run.ps1` | 核心纯函数单测 | 98 / 98 通过，断言 265 |
| `node _tools\gwtest\routes.js` | 39 个 action 的 auth / schema / 频控声明 | 全部通过 |
| `node _tools\gwtest\ratelimit.js` | 限流中间件 8 组单测 | 全部通过 |
| `node _tools\db-schema.js --check` | 11 集合 / 索引 / 旧字段 / gateway 集合引用对账 | 全部通过（80 处引用 ∈ 11 集合） |
| `node _tools\db-migrate-test.js` | 旧网关(旧结构) vs 新网关(迁移后) 48 动作等价 + 迁移断言 | 48 动作不一致 0，断言全过 |
| `node _tools\db-redesign-test.js` | 纯新代码路径真实落库 + 读回 | 51 / 51 断言通过 |

> 注：`_tools/gwtest/diff.js` 的 `--db` 会显式把最终落库快照 `@STORE` 纳入比对，预期报差异（新旧 schema 不同），仅用于人工审查迁移 / 落库形状，不作为验收判据。
