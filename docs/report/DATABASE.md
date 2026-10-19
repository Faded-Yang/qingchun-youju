# 数据库设计 · 青春有局

> 本文的集合名、字段名、取值范围**全部来自云函数源码**，不是设计稿里的「应该长什么样」。
> 出处集中在 `miniprogram-1/cloudfunctions/gateway/lib/db.js`、`lib/user.js`、`lib/notify.js` 与 `actions/*.js`。
> 云开发（CloudBase）是**文档型数据库**：没有建表语句、没有外键、没有 schema 约束 —— 所以这份「表结构」是**从写入代码里反推**出来的契约。

## 1. 存储选型与五条全局约定

| 约定 | 内容 | 出处 / 理由 |
|---|---|---|
| 集合名常量 | 核心 4 个集合名收敛到 `lib/db.js` 的 `COLL_*` 常量；其余集合名散落在各 action / lib 里 | 改集合名时只改一处 |
| `_id` 约定 | `users` / `admins` / `chat_bans` 用 **openid 当 `_id`，`schools` 用**学校全称当 `_id` | 用 `doc(id)` 直取，省一次 where 查询；这四张表都是「按身份/名称唯一」 |
| 时间字段 | 全部存**毫秒时间戳 number**（`createdAt` / `updatedAt` / `startTime` / `until` …），不存 Date 对象 | 跨端比较简单；差分测试能接管 `Date.now()` 做确定性回放 |
| 无 join | 允许冗余：`activities.owner` 是发布者快照、`participants` 是参与者快照、`activities.count` 是数组长度冗余 | 小程序端一次请求就要渲染整行，云端 join 成本远高于一次冗余写 |
| 索引 | **代码里不建索引**，索引只能在云开发控制台手工建 | 见 §6 的查询模式与建议索引 |

## 2. 集合清单（10 个）

| 集合 | 常量 / 字面量 | 用途 | `_id` 形态 | 建表方式 | 主要写入点 |
|---|---|---|---|---|---|
| `users` | `COLL_USERS` | 用户档案 + 认证结果的扁平派生字段 | openid | 预建 | `lib/user.js#ensureUser`（建档）、`actions/user.js#updateProfile/verify`、`lib/notify.js`、`actions/admin.js#adminReview` |
| `activities` | `COLL_ACTS` | 组局（含参与者数组与成团状态） | 自动 | 预建 | `actions/activity.js#publish/join/leave/cancel`、`actions/admin.js#adminCancelAct`、`actions/geo.js#backfill` |
| `messages` | `COLL_MSGS` | 站内通知中心 | 自动 | 预建 | `lib/notify.js#addMessage`、`actions/msg.js#readMessages`（只改 read） |
| `schools` | `COLL_SCHOOLS` | 学校维度的计数器（人数 / 局数） | **学校全称** | 预建 | `lib/user.js#schoolIncr` |
| `chat` | `'chat'` | 组局群聊消息 | 自动 | `withColl` 懒建 | `actions/chat.js#chatSend` |
| `chat_bans` | `'chat_bans'` | 禁言（小黑屋） | **被禁言者 openid** | `withColl` 懒建 | `actions/admin.js#adminBan`（`adminUnban` 删除） |
| `chat_flags` | `'chat_flags'` | 内容安全未通过的消息留痕 | 自动 | `withColl` 懒建 | `actions/chat.js#chatSend` |
| `verify_codes` | `'verify_codes'` | 教育邮箱验证码 | 自动 | `withColl` 懒建 | `actions/user.js#sendEduCode`（`verify` 改 `used`） |
| `verifies` | `'verifies'` | 人工审核队列（证件认证申请） | 自动 | **预建（见 §5.4 风险）** | `actions/user.js#verify` |
| `admins` | `'admins'` | 口令自助激活的管理员 | **openid** | `withColl` 懒建 | `actions/admin.js#adminActivate` |

> 「懒建」= 云开发有个坑：集合不存在时读写不是返回空，而是抛 `DATABASE_COLLECTION_NOT_EXIST (-502005)`；
> `lib/db.js#withColl` 命中这个错误就 `createCollection` 一次再重试，所以「第一个使用者」不会踩到。
> 新加的 5 个集合（chat / chat_bans / chat_flags / verify_codes / admins）都走了这条兜底。

## 3. 各集合字段表

### 3.1 `users` —— 用户与认证

| 字段 | 类型 | 说明 | 写入点 / 约束 |
|---|---|---|---|
| `_id` | string | 等于 openid | `ensureUser` 建档时写入 |
| `openid` | string | 与 `_id` 同值（便于统一取用） | `ensureUser` |
| `nick` | string | 昵称，默认 `'同学' + openid 后 4 位` | `updateProfile` 截断 20 字；空则报「昵称不能为空」 |
| `avatar` | string | 头像 URL | `updateProfile` |
| `gender` | number | 0 未知 / 1 男 / 2 女 | `updateProfile` 只接受 0/1/2，其它值忽略 |
| `bio` | string | 简介 | `updateProfile` 截断 60 字 |
| `school` | string | **派生字段**：最近一次认证的学校 | `deriveVerify`（见 §5.1） |
| `major` | string | 派生：专业 | `deriveVerify` |
| `studentNo` | string | 派生：学号 | `deriveVerify` |
| `name` | string | 派生：真实姓名 | `deriveVerify` |
| `verifyStatus` | string | 派生：`none` \| `pending` \| `verified` \| `rejected` | `deriveVerify`；新建档为 `'none'` |
| `verifyWay` | string | 派生：认证方式 key（`edu`/`chsi`/`student-card`/`admission`/`campus-card`/`diploma`） | `deriveVerify` |
| `verifyWayText` | string | 派生：认证方式中文名（「邮箱认证」等） | `deriveVerify` |
| `verifyPhoto` | string | 派生：证件照 URL | `deriveVerify` |
| `rejectReason` | string | 派生：驳回理由 | `adminReview` |
| `submittedAt` | number | 派生：本次提交时间 | `deriveVerify` |
| `verifiedAt` | number | 派生：通过时间（未通过为 0） | `deriveVerify` |
| `eduMail` | string | 教育邮箱（走邮箱认证时才有） | `verify` |
| `verifications` | array | **认证记录列表，唯一事实来源**，元素见 §3.1.1 | `upsertVerification` / `adminReview` |
| `subMap` | object | `{ [模板ID]: 剩余可发订阅次数 }` | `lib/notify.js#reportSubs`（+1）、`sendSub`（−1，收到 43101 时清 0） |
| `createdAt` | number | 建档时间 | `ensureUser` |
| `lastLoginAt` | number | 最近登录时间 | `actions/user.js#login` |
| `updatedAt` | number | 最近一次认证相关写入 | `verify` |
| `reviewedAt` / `reviewedBy` | number / string | 审核时间 / 审核人 openid | `adminReview` |
| `verifyCode` | string | **只读不写的历史字段**：`admin.js#pickUser` 会读它，但当前代码没有任何写入点 | 迁移遗留，保留兼容 |

#### 3.1.1 `users.verifications[]` 元素（多校认证）

| 字段 | 类型 | 说明 |
|---|---|---|
| `school` | string | 学校全称（同校内唯一：`upsertVerification` 按 school 覆盖同一条） |
| `studentNo` | string | 学号（同校唯一：`verify` 会查重，已认证则报 `DUPLICATE_STUDENT_NO`） |
| `name` / `major` | string | 姓名 / 专业 |
| `way` / `wayText` | string | 认证方式 key / 中文名 |
| `photo` | string | 证件照 URL |
| `status` | string | `pending` \| `verified` \| `rejected` |
| `at` / `verifiedAt` | number | 提交时间 / 通过时间 |
| `rejectReason` | string | 驳回理由 |

### 3.2 `activities` —— 组局

| 字段 | 类型 | 说明 | 写入点 / 约束 |
|---|---|---|---|
| `_id` | string | 自动生成；前端「组局 ID」 | `publish` 返回 |
| `_openid` | string | 发布者 openid（**服务端 add 不会自动加这个字段，是 publish 显式写的**） | `publish`；`mine(kind=publish)` 按它查 |
| `type` | string | 玩法类型，8 类：`script/escape/esports/sport/meal/travel/study/other` | schema `enum = cfg.ACT_TYPES` |
| `title` | string | 标题 | schema required，最长 24 |
| `desc` | string | 描述 | 截断 500 |
| `location` | string | 集合地点（文字） | schema required |
| `lng` / `lat` | number | 坐标 | 客户端给了就用；否则 publish 尽力地理编码；`geo.js#backfill` 会补历史数据 |
| `geoFrom` | string | 坐标来源：`client` \| `amap` \| `''` | `publish` / `backfill` |
| `geoAt` | number \| null | 坐标获取时间 | 同上 |
| `startTime` | number | 开始时间（毫秒） | schema check：必须 > `ctx.now` |
| `needNum` | number | 需要人数 2~50 | schema min/max |
| `cost` | object | `{ mode: 'free'\|'aa'\|'fixed', amount: number }`；非 fixed 时 amount 强制 0 | `publish` |
| `tags` | array\<string\> | 标签，最多 5 个 | `publish` slice(0,5) |
| `school` | string | 发起者学校（决定「仅本校可见」的比较基准） | `publish` 取 `me.school` |
| `visibility` | string | `public` \| `school`（仅同校已认证可见） | `publish`；判定在 `lib/format.js#lockOf` |
| `owner` | object | `{ openid, nick, avatar, school }` 快照 | `publish` |
| `participants` | array | `[{ openid, nick, avatar, school, joinedAt }]` 快照 | `join` / `leave` |
| `count` | number | 冗余字段 = `participants.length` | `join` / `leave` 写；读不到时用数组长度兜底 |
| `status` | string | `recruiting` \| `matched` \| `cancelled`（注释里还列了 `done`，**但代码没有任何写入 `done` 的路径**，属预留值） | `join` 满员置 matched；`leave` 从 matched 回 recruiting；`cancel` / `adminCancelAct` 置 cancelled |
| `cancelledReason` | string | 取消理由（≤30 字 / 管理员 ≤60 字） | `cancel` / `adminCancelAct` |
| `cancelledBy` | string | 只有管理员下架时写 `'admin'` | `adminCancelAct` |
| `matchedAt` | number \| null | 成团时间；退出回 recruiting 时清 null | `join` / `leave` |
| `createdAt` / `updatedAt` | number | 创建 / 更新 | 各写入点 |

### 3.3 `messages` —— 站内消息

| 字段 | 类型 | 说明 | 写入点 / 约束 |
|---|---|---|---|
| `to` | string | 接收者 openid | `lib/notify.js#addMessage` |
| `title` | string | 标题 | 截断 40 |
| `content` | string | 正文 | 截断 120 |
| `actId` | string | 关联组局 ID（可空） | — |
| `read` | boolean | 已读标记 | 新建 false；`readMessages` 批量置 true |
| `createdAt` | number | 创建时间 | — |

### 3.4 `schools` —— 学校计数器

| 字段 | 类型 | 说明 | 写入点 |
|---|---|---|---|
| `_id` | string | **学校全称**（如 `清华大学`） | `schoolIncr` |
| `school` | string | 与 `_id` 同值 | `schoolIncr` |
| `users` | number | 累计认证通过人数（`_.inc(1)`） | `schoolIncr(school,'users')` |
| `acts` | number | 累计发布局数（`_.inc(1)`） | `schoolIncr(school,'acts')` |

> 这两个数是**累计近似值**（退出认证不会减），用途只是「圈子页按人数排序」和「头部展示」，不参与任何业务判定。

### 3.5 `chat` —— 组局群聊消息

| 字段 | 类型 | 说明 |
|---|---|---|
| `roomId` | string | 组局 `_id`（一个组局一个房间） |
| `members` | array\<string\> | 房间成员 openid 列表；**每条消息都带**，是为了将来在控制台配安全规则 `auth.openid in doc.members` 后前端能换成 `watch()` 实时推送（现在走 3 秒轮询） |
| `from` | string | 发送者 openid |
| `nick` / `avatar` | string | 发送时快照（默认 `'同学'`） |
| `text` | string | 正文，≤200（schema 就 `slice:200` 截断） |
| `createdAt` | number | 发送时间（增量拉取的游标） |

### 3.6 `chat_bans` —— 禁言

| 字段 | 类型 | 说明 |
|---|---|---|
| `_id` | string | 被禁言者 openid（`doc(openid)` 直取） |
| `openid` | string | 同 `_id` |
| `until` | number | 解禁时间戳（毫秒）；`checkBan` 只在 `until > now` 时算禁言 |
| `reason` | string | 理由（≤60 字，默认「违反社区规范」） |
| `by` | string | 操作管理员 openid |
| `updatedAt` | number | 最近一次操作时间 |

### 3.7 `chat_flags` —— 违规内容留痕

| 字段 | 类型 | 说明 |
|---|---|---|
| `roomId` | string | 组局 ID |
| `from` | string | 发送者 openid |
| `nick` | string | 昵称快照 |
| `text` | string | 被拦下的正文（**不落 `chat`，只落这里**） |
| `label` | number | 内容安全接口返回的违规类别 |
| `suggest` | string | 内容安全接口返回的建议（如 `risky`） |
| `createdAt` | number | 时间 |

### 3.8 `verify_codes` —— 教育邮箱验证码

| 字段 | 类型 | 说明 |
|---|---|---|
| `openid` | string | 申请者 |
| `email` | string | 目标邮箱（小写） |
| `code` | string | 6 位数字（`100000 + random*900000`） |
| `used` | boolean | 是否已消费（`verify` 成功后置 true，防重放） |
| `createdAt` | number | 生成时间；重发间隔 `CODE_RESEND_GAP`（60s）、有效期 `CODE_TTL`（10 分钟） |
| `usedAt` | number | 消费时间 |

### 3.9 `verifies` —— 人工审核队列

| 字段 | 类型 | 说明 |
|---|---|---|
| `openid` | string | 申请者 |
| `name` / `school` / `major` / `studentNo` | string | 与提交内容一致 |
| `code` | string | 表单里的备用码（历史字段，原样存） |
| `photo` | string | 证件照 URL |
| `way` | string | 认证方式 key |
| `status` | string | 固定 `'pending'`（审核结果写在 `users.verifications` 上，不回写这里） |
| `createdAt` | number | 提交时间 |

### 3.10 `admins` —— 管理员

| 字段 | 类型 | 说明 |
|---|---|---|
| `_id` | string | openid |
| `openid` | string | 同 `_id` |
| `nick` | string | 激活时的昵称快照 |
| `activatedAt` | number | 激活时间 |

> 管理员判定 = `config.ADMINS` 白名单（超级管理员，不可撤销）**或** `admins` 集合里有这条记录（`lib/user.js#isAdmin`）。

## 4. ER 图

说明：文档型数据库没有真外键，虚线表示「逻辑引用」（靠写代码时约定，不靠数据库约束）。

```mermaid
erDiagram
    USERS ||--o{ ACTIVITIES : "发布 owner.openid"
    USERS }o--o{ ACTIVITIES : "报名 participants"
    USERS ||--o{ MESSAGES : "接收 to"
    USERS ||--o{ CHAT : "发言 from"
    USERS ||--o{ CHAT_FLAGS : "违规留痕 from"
    USERS ||--o| CHAT_BANS : "被禁言 id"
    USERS ||--o{ VERIFY_CODES : "申请验证码 openid"
    USERS ||--o{ VERIFIES : "提交审核 openid"
    USERS ||--o| ADMINS : "成为管理员 id"
    ACTIVITIES ||--o{ CHAT : "房间 roomId"
    ACTIVITIES ||--o{ CHAT_FLAGS : "房间 roomId"
    SCHOOLS ||--o{ USERS : "所属 school"
    SCHOOLS ||--o{ ACTIVITIES : "同校 school"

    USERS {
        string _id PK
        string openid
        string nick
        string avatar
        number gender
        string bio
        string school
        string major
        string studentNo
        string name
        string verifyStatus
        string verifyWay
        string verifyWayText
        string verifyPhoto
        string rejectReason
        number submittedAt
        number verifiedAt
        string eduMail
        array verifications
        object subMap
        number createdAt
        number lastLoginAt
    }

    ACTIVITIES {
        string _id PK
        string _openid FK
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
        object owner
        array participants
        number count
        string status
        string cancelledReason
        string cancelledBy
        number matchedAt
        number createdAt
        number updatedAt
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
        string _id PK
        string school
        number users
        number acts
    }

    CHAT {
        string _id PK
        string roomId FK
        array members
        string from FK
        string nick
        string avatar
        string text
        number createdAt
    }

    CHAT_BANS {
        string _id PK
        string openid FK
        number until
        string reason
        string by
        number updatedAt
    }

    CHAT_FLAGS {
        string _id PK
        string roomId FK
        string from FK
        string nick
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

    VERIFIES {
        string _id PK
        string openid FK
        string name
        string school
        string major
        string studentNo
        string code
        string photo
        string way
        string status
        number createdAt
    }

    ADMINS {
        string _id PK
        string openid FK
        string nick
        number activatedAt
    }
```

## 5. 一致性与冗余设计（关键决策）

### 5.1 `verifications` 是唯一事实来源，扁平字段是派生

一个用户可以认证多所学校（对标校园墙的「+ 添加认证」）。设计是：

- 真数据只存在 `users.verifications[]`（按 `school` 做 upsert）；
- `school / verifyStatus / verifyWay / ...` 这些**扁平字段**由 `deriveVerify()` 从「最近一次提交的那条」派生出来；
- 这样 `circles` / `publish` / `detail` 等既有模块不用改就能继续工作。

> 为什么要这么绕：原来是直接改扁平字段，管理员审核 A 学校的申请会把 B 学校的认证状态一起改脏。
> 改成「数组存事实 + 派生扁平字段」后，`adminReview` 只更新「这所学校」那一条，再整体重新派生一次。

### 5.2 `participants` 数组 + `count` 冗余

`count` 就是 `participants.length`。冗余的理由是：列表卡片要显示「3/6 人」，如果每次读都要展开数组算长度，
多一个字段比多一次遍历便宜。**写的时候两者必须一起写**（`join` / `leave` 都写在同一次 `update` 里），
读的时候（`geo.js#project`、`admin.js#pickAct`）用 `a.count != null ? a.count : participants.length` 兜底历史数据。

### 5.3 快照字段（`owner` / `participants[].nick` / `chat.nick`）

发布者改名或换头像后，历史组局/历史消息里仍然显示**当时的昵称**。这是有意的：
组局详情与聊天记录属于「已经发生的事实」，不该被后来的资料修改倒着改。

### 5.4 事务边界

| 操作 | 是否事务 | 原因 |
|---|---|---|
| `join` | ✅ `db.startTransaction()` | 读 participants → 判重 → 写回，中间可能被并发报名，必须原子的「读-改-写」 |
| `leave` | ✅ 同上 | 同上 |
| `publish` / `cancel` / `adminCancelAct` | ❌ | 单文档写，本身原子 |
| `verify` | ❌ | `users` 与 `verifies` 两次写；先写 `users` 再入队，最坏情况是「档案已更新但审核队列没进」——比反过来安全 |

> ⚠ **已知风险（发现但未修）**：`actions/user.js#verify` 写 `verifies` 时用的是 `db.collection('verifies').add()`，
> **没有走 `withColl` 兜底**。而 `verifies` 不在「懒建」名单里（见 §2）—— 如果线上环境没有预先创建这个集合，
> 证件认证提交会抛 `-502005` 并以 `SERVER_ERROR` 返回。差分测试的种子集合里带了 `verifies`，所以测试照不出来。

### 5.5 集合不存在兜底（`withColl`）

`lib/db.js#withColl` 命中「集合不存在」错误时 `createCollection` 一次再重试。
「第一个使用者必然踩到」这件事只在懒建的 5 个集合上被解决了（chat / chat_bans / chat_flags / verify_codes / admins）。
其余集合（users / activities / messages / schools / verifies）依赖环境初始化时手工创建。

## 6. 查询模式与索引建议

| 集合 | 实际查询（出处） | 需要的索引 | 现状 |
|---|---|---|---|
| `users` | `doc(openid)` 直取（绝大多数） | 主键自带 | ✅ |
| `users` | `where({verifyStatus})` + `orderBy('submittedAt','desc')`（`adminVerifications`） | `verifyStatus + submittedAt` | ❌ 未建（控制台手工） |
| `users` | `where({createdAt: gt(dayStart)})` 计数（`adminOverview`） | `createdAt` | ❌ |
| `users` | `where({school, studentNo})` 查重（`verify`） | `school + studentNo` | ❌ |
| `activities` | `where({status: in([...]), startTime: gt(now)})` + `orderBy('startTime')`（`list`） | `status + startTime` | ❌ |
| `activities` | `where({_openid})` + `orderBy('createdAt','desc')`（`mine`） | `_openid + createdAt` | ❌ |
| `activities` | `where({'participants.openid': openid})`（`mine kind=join`） | 数组内字段索引 `participants.openid` | ❌ |
| `messages` | `where({to, read:false})` + `orderBy('createdAt','desc')`（`myMessages`/`unreadCount`） | `to + read + createdAt` | ❌ |
| `chat` | `where({roomId, createdAt: gt(since)})` + `orderBy('createdAt','asc')`（`chatPull`） | `roomId + createdAt` | ❌ |
| `schools` | `orderBy('users','desc')`（`schoolCircles`） | `users` | ❌ |
| `chat_bans` | `doc(openid)` 直取 + `orderBy('updatedAt','desc')`（`adminBans`） | 主键 + `updatedAt` | ❌ |
| `chat_flags` | `orderBy('createdAt','desc')`（`adminFlags`） | `createdAt` | ❌ |

> 上表「现状」一列是**代码层面**的结论：仓库里没有任何建索引的代码/配置，云开发索引只能在控制台建。
> 学生项目的数据量下不建索引也能跑；写进报告时可以如实写成「已知优化项」。

## 7. 数据生命周期与已知残留

| 事实 | 说明 | 出处 |
|---|---|---|
| 组局**不删除**，只改 `status` | `cancel` / `adminCancelAct` 都是 `update status='cancelled'`，文档永久保留 | `actions/activity.js#cancel` |
| 消息不删除 | 只有 `read` 从 false 改 true | `actions/msg.js#readMessages` |
| 验证码不删除 | `used=true` 标记消费，不清理 | `actions/user.js#verify` |
| 禁言**会删除** | `adminUnban` 直接 `remove()` 文档 | `actions/admin.js#adminUnban` |
| 线上有测试数据残留 | `测试局 · 一起打羽毛球`（recruiting）与一条 cancelled 的 E2E 局 | `docs/HANDOFF.md` §3 第 6 条 |

## 8. 与前端的关系（为什么字段名不能随便改）

| 前端位置 | 依赖的字段 | 出处 |
|---|---|---|
| `services/*.js` | 只传业务语义参数，不透传字段名 | `miniprogram-1/services/` |
| `blocks/list-item` | 通过页面传 `title/sub/thumb/tagText/cat` 等**组件属性**渲染，不直接读数据库字段 | `blocks/list-item/index.js` |
| `pages/detail` | 读 `activity.participants`@ / `locked` / `mine` / `joined` | `actions/activity.js#detail` |
| `utils/error.js` | 按 `code` 分支（`BANNED` / `NOT_VERIFIED` / `NOT_FOUND` / `NO_AMAP_KEY` / `AMAP_KEY_INVALID`） | `miniprogram-1/utils/error.js` |

> 结论：**改字段名 = 改接口契约**。真要改，路径是「云函数出参映射层（`lib/format.js#publicAct/maskAct/pickUser/pickAct`）→ 页面」，而不是直接改库里的字段名。

