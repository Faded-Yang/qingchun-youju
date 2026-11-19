# 云端接口设计表 · gateway（39 个 action）

> **本文件由脚本生成，请勿手工编辑。** 重新生成：`node _tools/gen-report.js`
> 生成器：`_tools/gen-report.js`；生成时间：`2026-11-19 18:41:49 (UTC)`

数据来源（生成器实际读取的文件，全部按需 require 或按行解析，无一列手抄）：

| 来源 | 提供了什么 |
|---|---|
| `cloudfunctions/gateway/router.js` | action 清单、auth 档位、authMsg、schema 声明、频控档位、legacy 标记 |
| `cloudfunctions/gateway/actions/*.js` | 每个 action 函数体里 bad() / fail() 抛出的错误码、内联读取的入参 |
| `cloudfunctions/gateway/middleware/*.js` | 中间件注入的错误码（NO_AUTH / NOT_VERIFIED / NOT_ADMIN / TOO_FAST）与 schema 默认码 BAD_PARAM |
| `cloudfunctions/gateway/lib/amap.js` | 上游高德透传的错误码（AMAP_* / NO_AMAP_KEY） |
| `cloudfunctions/gateway/config.js` | 玩法类型白名单 ACT_TYPES（8 类） |
| `cloudfunctions/gateway/errors.js` | 错误码表（规范码 / 历史码）与统一响应信封 |

## 0. 统计

| 指标 | 数值 | 出处 |
|---|---|---|
| action 总数 | **39** | router.actionNames() |
| 模块数 | **6** | route.module |
| 走 legacy 兜底路径的 action | **0** | route.legacy |
| 声明式校验（schema）的 action | **16** | route.schema |
| 开启频控的 action | **15** | route.rate |
| 频控档位数 | **6** | router.js 的 RATE 常量 |
| 本文出现的不同错误码 | **38** | actions/*.js + 中间件 + lib/amap.js |
| errors.js 错误码表条目 | **50**（规范码 19 + 历史码 31） | errors.js |

各模块 action 数：user 8 · activity 7 · msg 4 · geo 4 · chat 3 · admin 13

## 1. 统一响应信封

网关是**唯一**产出响应的地方（router.js#dispatch），前端只认这一种形状 ——
页面里没有一处分散的 res.ok 判断，全部由 utils/api.js 收敛成异常。

```json
// 成功：router.js#okEnvelope
{ "ok": true, "data": { } }

// 失败：errors.js#toEnvelope
{ "ok": false, "code": "NOT_VERIFIED", "msg": "请先完成校园认证后再发布组局", "hint": "等 57 秒再试" }
```

| 字段 | 出现条件 | 说明 |
|---|---|---|
| ok | 必有 | true / false |
| data | ok === true 时必有 | 对象；handler 无返回值时兜底为 {} |
| code | ok === false 时必有 | 错误码；错误对象没有 code 时兜底 SERVER_ERROR |
| msg | ok === false 时必有 | 面向用户的文案；没有 message 时兜底「服务器开小差了，请稍后再试」 |
| hint | 可选 | 面向用户的「那该怎么办」，目前只有频控会带（等 N 秒再试） |

三条与实现绑定的约定：

1. **兜底文案是全表统一的**，不按码给默认文案 —— toEnvelope 的逻辑与重构前的 index.js 逐字节一致，
   TABLE 里的 msg 只在「构造错误时省略 message」和日志里用。
2. **未知 action 也走同一个信封**：{ ok:false, code:'NO_ACTION', msg:'未知操作：xxx' }，不进业务日志。
3. **前端优先用服务端的 msg**：utils/error.js 里服务端 msg 只要能上屏就用它（静态码表只兜底），
   所以本表里每一条校验文案的改动都会直接改变用户看到的东西。

## 2. 鉴权档位（auth）

auth 分 5 档而不只是「要不要登录」，是因为老代码里 getOpenId() 与 ensureUser() **不等价**：
后者在档案不存在时会建档（一次写库）。openid 档的 5 个 action 当年都只调了 getOpenId()，
统一按登录用户处理会凭空给这些路径加上一次建档写入。

| 档位 | 含义 | 缺身份时 | 数量 |
|---|---|---|---|
| none | 完全不碰身份 | 不报错 | 3 |
| openid | 必须有 openid，但**不读也不建**档案 | NO_AUTH | 5 |
| user | 必须有 openid，并确保档案存在（ctx.user） | NO_AUTH | 18 |
| verified | 在 user 之上要求已认证 | NO_AUTH / NOT_VERIFIED | 2 |
| admin | 只校验管理员，**不建档**（ctx.isAdmin） | NO_AUTH / NOT_ADMIN | 11 |

**none**（3 个）：`geoCode`、`regeo`、`poiAround`

**openid**（5 个）：`updateProfile`、`reportSubs`、`leave`、`cancel`、`chatPull`

**user**（18 个）：`login`、`getProfile`、`verifyOptions`、`sendEduCode`、`schoolCircles`、`verify`、`list`、`detail`、`mine`、`myMessages`、`unreadCount`、`readMessages`、`schoolStats`、`nearbyActs`、`chatRoom`、`chatSend`、`adminMe`、`adminActivate`

**verified**（2 个）：`publish`、`join`

**admin**（11 个）：`adminOverview`、`adminVerifications`、`adminFileUrl`、`adminSubCheck`、`adminReview`、`adminActs`、`adminCancelAct`、`adminFlags`、`adminBans`、`adminBan`、`adminUnban`

NOT_VERIFIED 的文案逐 action 不同（前端会直接展示），由 route.authMsg 声明：

| action | authMsg |
|---|---|
| `publish` | 请先完成校园认证后再发布组局 |
| `join` | 请先完成校园认证再报名 |

## 3. 频控档位（RATE）

频控只限**「猜中就有收益」**和**「写」**两类；读接口一律不限 —— 校园晚高峰所有人同时刷列表是正常流量，
限了只会误伤。实现是 openid + action 的**滑动窗口**（不是固定窗口：固定窗口在边界处允许 2 倍 max 的突发）。

| 档位 | 阈值 | 分桶 | 设计理由（源码注释原文） | 使用它的 action |
|---|---|---|---|---|
| `passcode` | 5 次 / 5 分钟 | **按 action 全局聚合** | 只要猜中就有收益，且攻击者手里的号是无限的 → 必须 global（按 action 聚合） | `adminActivate` |
| `verify` | 10 次 / 1 分钟 | 按 openid | 验证码是绑定 openid 存的，攻击者必须用同一个号去试 → 按 openid 分桶就有效 | `verify` |
| `codeSend` | 3 次 / 1 分钟 | 按 openid | — | `sendEduCode` |
| `write` | 10 次 / 1 分钟 | 按 openid | 普通写接口防刷 | `updateProfile`、`reportSubs`、`publish`、`join`、`leave`、`cancel`、`adminReview`、`adminCancelAct`、`adminBan`、`adminUnban` |
| `chat` | 15 次 / 10 秒 | 按 openid | 群聊是高频正常行为（连发几条消息很常见），阈值必须宽松 | `chatSend` |
| `notify` | 5 次 / 1 分钟 | 按 openid | 真会往外发订阅消息的接口 | `adminSubCheck` |

global: true 只有一个：adminActivate（口令档位）。口令不绑 openid，攻击者手里的号是无限的，
按 openid 分桶等于没限 —— 换号接着猜就绕过去了，所以只能按 action 聚合。

⚠ 已知局限（源码注释原文）：桶在**进程内存**里，云函数多实例部署时每个实例各算一份，实际阈值约为 max × 实例数。
挡脚本狂点足够；要精确计费得落库或上 Redis，代价是每次请求多一次写。

## 4. 接口总表（按模块分组）

列说明：**auth** 见 §2；**频控** 见 §3（— 表示不限流）；**参数** 中 * 表示 required；
**错误码** 是「可能返回」的并集（中间件 + schema + handler 自身 bad() + 同文件助手 + 上游透传），
另外**任何 action 都可能因未预期异常返回 SERVER_ERROR**（toEnvelope 的兜底码），下表不逐行重复。

### 4.1 user · 用户与校园认证（8 个）

| action | auth | legacy 兜底 | 参数 | 频控 | 可能返回的错误码 |
|---|---|---|---|---|---|
| `login` | `user` | 否 | — | — | `NO_AUTH` |
| `getProfile` | `user` | 否 | — | — | `NO_AUTH` |
| `updateProfile` | `openid` | 否 | nick、avatar、gender、bio | `write` 10 次/1 分钟 | `BAD_PARAM` `NO_AUTH` `TOO_FAST` |
| `reportSubs` | `openid` | 否 | tmpls | `write` 10 次/1 分钟 | `NO_AUTH` `TOO_FAST` |
| `verifyOptions` | `user` | 否 | school | — | `NO_AUTH` |
| `sendEduCode` | `user` | 否 | email、school | `codeSend` 3 次/1 分钟 | `BAD_PARAM` `MAIL_MISMATCH` `NOT_EDU_MAIL` `NOT_SCHOOL_MAIL` `NO_AUTH` `NO_SMTP` `TOO_FAST` `TOO_FREQUENT` |
| `schoolCircles` | `user` | 否 | limit | — | `NO_AUTH` |
| `verify` | `user` | 否 | name、school、major、studentNo、code、verifyPhoto、eduMail、eduCode、way | `verify` 10 次/1 分钟 | `BAD_EDU_CODE` `BAD_PARAM` `BAD_STUDENT_NO` `BAD_WAY` `CODE_EXPIRED` `DUPLICATE_STUDENT_NO` `MAIL_MISMATCH` `NEED_EVIDENCE` `NOT_SCHOOL_MAIL` `NO_AUTH` `SCHOOL_NO_MAIL` `TOO_FAST` |

### 4.2 activity · 组局（7 个）

| action | auth | legacy 兜底 | 参数 | 频控 | 可能返回的错误码 |
|---|---|---|---|---|---|
| `publish` | `verified` | 否 | type、title*、location*、startTime、needNum；内联读取 desc、costMode、costAmount、tags、subs、lng、lat、visibility | `write` 10 次/1 分钟 | `BAD_PARAM` `NOT_VERIFIED` `NO_AUTH` `TOO_FAST` |
| `list` | `user` | 否 | page、pageSize、type、scope、school、keyword、sort | — | `NO_AUTH` |
| `detail` | `user` | 否 | id* | — | `BAD_PARAM` `NOT_FOUND` `NO_AUTH` |
| `join` | `verified` | 否 | id*；内联读取 subs | `write` 10 次/1 分钟 | `ACT_CLOSED` `ACT_STARTED` `BAD_PARAM` `DUP_JOIN` `LOCKED` `NOT_FOUND` `NOT_VERIFIED` `NO_AUTH` `OWN_ACT` `TOO_FAST` |
| `leave` | `openid` | 否 | id* | `write` 10 次/1 分钟 | `BAD_PARAM` `NOT_FOUND` `NOT_JOINED` `NO_AUTH` `TOO_FAST` |
| `cancel` | `openid` | 否 | id*；内联读取 reason | `write` 10 次/1 分钟 | `BAD_PARAM` `NOT_FOUND` `NO_AUTH` `NO_PERM` `TOO_FAST` |
| `mine` | `user` | 否 | kind、page、pageSize | — | `NO_AUTH` |

### 4.3 msg · 站内消息（4 个）

| action | auth | legacy 兜底 | 参数 | 频控 | 可能返回的错误码 |
|---|---|---|---|---|---|
| `myMessages` | `user` | 否 | page | — | `NO_AUTH` |
| `unreadCount` | `user` | 否 | — | — | `NO_AUTH` |
| `readMessages` | `user` | 否 | — | — | `NO_AUTH` |
| `schoolStats` | `user` | 否 | school | — | `NO_AUTH` |

### 4.4 geo · 位置与地图（4 个）

| action | auth | legacy 兜底 | 参数 | 频控 | 可能返回的错误码 |
|---|---|---|---|---|---|
| `geoCode` | `none` | 否 | address*；内联读取 city | — | `AMAP_FAIL` `AMAP_KEY_INVALID` `AMAP_NET` `AMAP_PARSE` `AMAP_TIMEOUT` `BAD_PARAM` `NO_AMAP_KEY` |
| `regeo` | `none` | 否 | lng、lat | — | `AMAP_FAIL` `AMAP_KEY_INVALID` `AMAP_NET` `AMAP_PARSE` `AMAP_TIMEOUT` `BAD_PARAM` `NO_AMAP_KEY` |
| `poiAround` | `none` | 否 | lng、lat；内联读取 keyword、radius | — | `AMAP_FAIL` `AMAP_KEY_INVALID` `AMAP_NET` `AMAP_PARSE` `AMAP_TIMEOUT` `BAD_PARAM` `NO_AMAP_KEY` |
| `nearbyActs` | `user` | 否 | lng、lat；内联读取 radius、type | — | `BAD_LOCATION` `NO_AUTH` |

### 4.5 chat · 组局群聊（3 个）

| action | auth | legacy 兜底 | 参数 | 频控 | 可能返回的错误码 |
|---|---|---|---|---|---|
| `chatRoom` | `user` | 否 | actId* | — | `BAD_PARAM` `NOT_FOUND` `NOT_MEMBER` `NO_AUTH` |
| `chatPull` | `openid` | 否 | actId*；内联读取 since | — | `BAD_PARAM` `NOT_FOUND` `NOT_MEMBER` `NO_AUTH` |
| `chatSend` | `user` | 否 | actId*、text* | `chat` 15 次/10 秒 | `BAD_PARAM` `BANNED` `NOT_FOUND` `NOT_MEMBER` `NO_AUTH` `RISKY_CONTENT` `TOO_FAST` |

### 4.6 admin · 管理端（13 个）

| action | auth | legacy 兜底 | 参数 | 频控 | 可能返回的错误码 |
|---|---|---|---|---|---|
| `adminMe` | `user` | 否 | — | — | `NO_AUTH` |
| `adminActivate` | `user` | 否 | passcode | `passcode` 5 次/5 分钟（全局） | `BAD_PARAM` `BAD_PASSCODE` `NO_AUTH` `NO_PASSCODE` `TOO_FAST` |
| `adminOverview` | `admin` | 否 | — | — | `NOT_ADMIN` `NO_AUTH` |
| `adminVerifications` | `admin` | 否 | status、page | — | `NOT_ADMIN` `NO_AUTH` |
| `adminFileUrl` | `admin` | 否 | fileID | — | `BAD_PARAM` `NOT_ADMIN` `NO_AUTH` |
| `adminSubCheck` | `admin` | 否 | which、tmplId | `notify` 5 次/1 分钟 | `NOT_ADMIN` `NO_AUTH` `NO_TMPL` `TOO_FAST` |
| `adminReview` | `admin` | 否 | openid*；内联读取 approve、reason、school | `write` 10 次/1 分钟 | `BAD_PARAM` `NOT_ADMIN` `NOT_FOUND` `NO_AUTH` `TOO_FAST` |
| `adminActs` | `admin` | 否 | status、page | — | `NOT_ADMIN` `NO_AUTH` |
| `adminCancelAct` | `admin` | 否 | id*；内联读取 reason | `write` 10 次/1 分钟 | `BAD_PARAM` `NOT_ADMIN` `NOT_FOUND` `NO_AUTH` `TOO_FAST` |
| `adminFlags` | `admin` | 否 | page | — | `NOT_ADMIN` `NO_AUTH` |
| `adminBans` | `admin` | 否 | — | — | `NOT_ADMIN` `NO_AUTH` |
| `adminBan` | `admin` | 否 | openid*；内联读取 days、reason | `write` 10 次/1 分钟 | `BAD_PARAM` `NOT_ADMIN` `NO_AUTH` `TOO_FAST` |
| `adminUnban` | `admin` | 否 | openid* | `write` 10 次/1 分钟 | `BAD_PARAM` `NOT_ADMIN` `NO_AUTH` `TOO_FAST` |

## 5. 参数校验规则明细（16 个声明了 schema 的 action）

schema 是**有序数组，顺序即报错优先级** —— 必须与重构前每个 action 开头那串 if 的顺序一致，
否则「同时有两个参数不对」时会报出不同的那个错。这是**有差分测试覆盖的行为**（见 TESTCASES.md 的报错优先级用例）。

归一化后的值会写回 payload，handler 直接读 ctx.payload，不再自己 String()/trim()/Number() 一遍。

### 5.1 `publish`

声明位置：router.js；auth = `verified`（authMsg：请先完成校园认证后再发布组局）

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `type` | string | 否 | ∈ cfg.ACT_TYPES（8 类：script/escape/esports/sport/meal/travel/study/other） | 「请选择组局类型」 → `BAD_PARAM` |
| 2 | `title` | string + trim | 是 | 长度 ≤ 24 | 「请填写组局标题」<br>「标题最多 24 个字」 → `BAD_PARAM` |
| 3 | `location` | string + trim | 是 | — | 「请填写集合地点」 → `BAD_PARAM` |
| 4 | `startTime` | number | 否 | 自定义 check（否则「开始时间需晚于当前时间」） | 「开始时间需晚于当前时间」 → `BAD_PARAM` |
| 5 | `needNum` | int | 否 | 数值 2~50 | 「人数需在 2~50 之间」 → `BAD_PARAM` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`desc`、`costMode`、`costAmount`、`tags`、`subs`、`lng`、`lat`、`visibility`

### 5.2 `detail`

声明位置：router.js；auth = `user`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `id` | string | 是 | — | 「缺少组局 ID」 → `BAD_PARAM` |

### 5.3 `join`

声明位置：router.js；auth = `verified`（authMsg：请先完成校园认证再报名）

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `id` | string | 是 | — | 「缺少组局 ID」 → `BAD_PARAM` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`subs`

### 5.4 `leave`

声明位置：router.js；auth = `openid`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `id` | string | 是 | — | 「缺少组局 ID」 → `BAD_PARAM` |

### 5.5 `cancel`

声明位置：router.js；auth = `openid`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `id` | string | 是 | — | 「缺少组局 ID」 → `BAD_PARAM` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`reason`

### 5.6 `geoCode`

声明位置：router.js；auth = `none`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `address` | string + trim | 是 | — | 「请填写地址」 → `BAD_PARAM` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`city`

### 5.7 `regeo`

声明位置：router.js；auth = `none`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `lng` | number | 否 | 自定义 check（否则「缺少坐标」） | 「缺少坐标」 → `BAD_PARAM` |
| 2 | `lat` | number | 否 | 自定义 check（否则「缺少坐标」） | 「缺少坐标」 → `BAD_PARAM` |

### 5.8 `poiAround`

声明位置：router.js；auth = `none`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `lng` | number | 否 | 自定义 check（否则「缺少坐标」） | 「缺少坐标」 → `BAD_PARAM` |
| 2 | `lat` | number | 否 | 自定义 check（否则「缺少坐标」） | 「缺少坐标」 → `BAD_PARAM` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`keyword`、`radius`

### 5.9 `nearbyActs`

声明位置：router.js；auth = `user`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `lng` | number | 否 | 自定义 check（否则「缺少定位坐标」） | 「缺少定位坐标」 → `BAD_LOCATION` |
| 2 | `lat` | number | 否 | 自定义 check（否则「缺少定位坐标」） | 「缺少定位坐标」 → `BAD_LOCATION` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`radius`、`type`

### 5.10 `chatRoom`

声明位置：router.js；auth = `user`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `actId` | string | 是 | — | 「缺少组局 id」 → `BAD_PARAM` |

### 5.11 `chatPull`

声明位置：router.js；auth = `openid`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `actId` | string | 是 | — | 「缺少组局 id」 → `BAD_PARAM` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`since`

### 5.12 `chatSend`

声明位置：router.js；auth = `user`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `actId` | string | 是 | — | 「缺少组局 id」 → `BAD_PARAM` |
| 2 | `text` | string + trim + 截断至 200 | 是 | — | 「说点什么吧」 → `BAD_PARAM` |

### 5.13 `adminReview`

声明位置：router.js；auth = `admin`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `openid` | string | 是 | — | 「缺少用户标识」 → `BAD_PARAM` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`approve`、`reason`、`school`

### 5.14 `adminCancelAct`

声明位置：router.js；auth = `admin`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `id` | string | 是 | — | 「缺少组局 id」 → `BAD_PARAM` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`reason`

### 5.15 `adminBan`

声明位置：router.js；auth = `admin`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `openid` | string | 是 | — | 「缺少用户标识」 → `BAD_PARAM` |

除此之外，函数体内还直接读取（未纳入声明式校验）：`days`、`reason`

### 5.16 `adminUnban`

声明位置：router.js；auth = `admin`

| 序 | 参数 | 类型 / 归一化 | 必填 | 约束 | 失败文案 → 错误码 |
|---|---|---|---|---|---|
| 1 | `openid` | string | 是 | — | 「缺少用户标识」 → `BAD_PARAM` |

## 6. 错误码来源与统计

### 6.1 归纳规则（可复现）

| 来源 | 抽取方式 | 计入的码 |
|---|---|---|
| 中间件 auth | route.auth 档位 | NO_AUTH（非 none）/ NOT_VERIFIED（verified）/ NOT_ADMIN（admin） |
| 中间件 ratelimit | route.rate 存在即计入 | TOO_FAST |
| 中间件 validate | route.schema 每条规则 | rule.code，未声明时 BAD_PARAM |
| handler 自身 | 函数体内 bad() / fail()，括号+引号匹配后按顶层逗号取 code | 字面量码；bad(msg) 省略码时按 errors.js#bad() 的默认值 BAD_PARAM |
| 同文件助手 | 函数体内调用到的模块级函数（如 chat.js#roomOf） | 该助手抛出的码（否则 chatRoom 会漏掉 NOT_FOUND / NOT_MEMBER） |
| 上游 lib/amap.js | 函数体内 amap.* 调用**不在 try 块内** | NO_AMAP_KEY / AMAP_KEY_INVALID / AMAP_FAIL / AMAP_TIMEOUT / AMAP_NET / AMAP_PARSE |
| 信封兜底 | 全局 | SERVER_ERROR（任何 action 都可能，表内不重复） |

### 6.2 逐 action 来源拆解

| action | 中间件注入 | handler bad() | 同文件助手 | 上游 amap | 合计码数 |
|---|---|---|---|---|---|
| `login` | `NO_AUTH` | — | — | — | 1 |
| `getProfile` | `NO_AUTH` | — | — | — | 1 |
| `updateProfile` | `NO_AUTH` `TOO_FAST` | `BAD_PARAM` | — | — | 3 |
| `reportSubs` | `NO_AUTH` `TOO_FAST` | — | — | — | 2 |
| `verifyOptions` | `NO_AUTH` | — | — | — | 1 |
| `sendEduCode` | `NO_AUTH` `TOO_FAST` | `NO_SMTP` `BAD_PARAM` `MAIL_MISMATCH` `NOT_SCHOOL_MAIL` `NOT_EDU_MAIL` `TOO_FREQUENT` | — | — | 8 |
| `schoolCircles` | `NO_AUTH` | — | — | — | 1 |
| `verify` | `NO_AUTH` `TOO_FAST` | `BAD_PARAM` `BAD_STUDENT_NO` `DUPLICATE_STUDENT_NO` `SCHOOL_NO_MAIL` `NOT_SCHOOL_MAIL` `BAD_EDU_CODE` `CODE_EXPIRED` `MAIL_MISMATCH` `BAD_WAY` `NEED_EVIDENCE` | — | — | 12 |
| `publish` | `NO_AUTH` `NOT_VERIFIED` `TOO_FAST` `BAD_PARAM` | — | — | — | 4 |
| `list` | `NO_AUTH` | — | — | — | 1 |
| `detail` | `NO_AUTH` `BAD_PARAM` | `NOT_FOUND` | — | — | 3 |
| `join` | `NO_AUTH` `NOT_VERIFIED` `TOO_FAST` `BAD_PARAM` | `NOT_FOUND` `LOCKED` `ACT_CLOSED` `OWN_ACT` `ACT_STARTED` `DUP_JOIN` | — | — | 10 |
| `leave` | `NO_AUTH` `TOO_FAST` `BAD_PARAM` | `NOT_FOUND` `NOT_JOINED` | — | — | 5 |
| `cancel` | `NO_AUTH` `TOO_FAST` `BAD_PARAM` | `NOT_FOUND` `NO_PERM` | — | — | 5 |
| `mine` | `NO_AUTH` | — | — | — | 1 |
| `myMessages` | `NO_AUTH` | — | — | — | 1 |
| `unreadCount` | `NO_AUTH` | — | — | — | 1 |
| `readMessages` | `NO_AUTH` | — | — | — | 1 |
| `schoolStats` | `NO_AUTH` | — | — | — | 1 |
| `geoCode` | `BAD_PARAM` | — | — | `NO_AMAP_KEY` `AMAP_KEY_INVALID` `AMAP_FAIL` `AMAP_TIMEOUT` `AMAP_NET` `AMAP_PARSE` | 7 |
| `regeo` | `BAD_PARAM` | — | — | `NO_AMAP_KEY` `AMAP_KEY_INVALID` `AMAP_FAIL` `AMAP_TIMEOUT` `AMAP_NET` `AMAP_PARSE` | 7 |
| `poiAround` | `BAD_PARAM` | — | — | `NO_AMAP_KEY` `AMAP_KEY_INVALID` `AMAP_FAIL` `AMAP_TIMEOUT` `AMAP_NET` `AMAP_PARSE` | 7 |
| `nearbyActs` | `NO_AUTH` `BAD_LOCATION` | — | — | — | 2 |
| `chatRoom` | `NO_AUTH` `BAD_PARAM` | — | `NOT_FOUND` `NOT_MEMBER` | — | 4 |
| `chatPull` | `NO_AUTH` `BAD_PARAM` | — | `NOT_FOUND` `NOT_MEMBER` | — | 4 |
| `chatSend` | `NO_AUTH` `TOO_FAST` `BAD_PARAM` | `BANNED` `RISKY_CONTENT` | `NOT_FOUND` `NOT_MEMBER` | — | 7 |
| `adminMe` | `NO_AUTH` | — | — | — | 1 |
| `adminActivate` | `NO_AUTH` `TOO_FAST` | `NO_PASSCODE` `BAD_PARAM` `BAD_PASSCODE` | — | — | 5 |
| `adminOverview` | `NO_AUTH` `NOT_ADMIN` | — | — | — | 2 |
| `adminVerifications` | `NO_AUTH` `NOT_ADMIN` | — | — | — | 2 |
| `adminFileUrl` | `NO_AUTH` `NOT_ADMIN` | `BAD_PARAM` | — | — | 3 |
| `adminSubCheck` | `NO_AUTH` `NOT_ADMIN` `TOO_FAST` | `NO_TMPL` | — | — | 4 |
| `adminReview` | `NO_AUTH` `NOT_ADMIN` `TOO_FAST` `BAD_PARAM` | `NOT_FOUND` | — | — | 5 |
| `adminActs` | `NO_AUTH` `NOT_ADMIN` | — | — | — | 2 |
| `adminCancelAct` | `NO_AUTH` `NOT_ADMIN` `TOO_FAST` `BAD_PARAM` | `NOT_FOUND` | — | — | 5 |
| `adminFlags` | `NO_AUTH` `NOT_ADMIN` | — | — | — | 2 |
| `adminBans` | `NO_AUTH` `NOT_ADMIN` | — | — | — | 2 |
| `adminBan` | `NO_AUTH` `NOT_ADMIN` `TOO_FAST` `BAD_PARAM` | `BAD_PARAM` | — | — | 5 |
| `adminUnban` | `NO_AUTH` `NOT_ADMIN` `TOO_FAST` `BAD_PARAM` | — | — | — | 4 |

### 6.3 错误码全集（本文出现 38 个）

```
ACT_CLOSED  ACT_STARTED  AMAP_FAIL  AMAP_KEY_INVALID  AMAP_NET  AMAP_PARSE  AMAP_TIMEOUT  BAD_EDU_CODE  BAD_LOCATION  BAD_PARAM  BAD_PASSCODE  BAD_STUDENT_NO  BAD_WAY  BANNED  CODE_EXPIRED  DUPLICATE_STUDENT_NO  DUP_JOIN  LOCKED  MAIL_MISMATCH  NEED_EVIDENCE  NOT_ADMIN  NOT_EDU_MAIL  NOT_FOUND  NOT_JOINED  NOT_MEMBER  NOT_SCHOOL_MAIL  NOT_VERIFIED  NO_AMAP_KEY  NO_AUTH  NO_PASSCODE  NO_PERM  NO_SMTP  NO_TMPL  OWN_ACT  RISKY_CONTENT  SCHOOL_NO_MAIL  TOO_FAST  TOO_FREQUENT
```

与 errors.js 的关系：errors.js 的 TABLE 共 50 条（规范码 CANON 19 + 历史码 LEGACY 31）。
历史码**一个都不能改**：前端 utils/error.js 与页面已经在按码分支（BANNED / NOT_VERIFIED / NOT_FOUND / NO_AMAP_KEY / AMAP_KEY_INVALID），改码就是破坏兼容。
新代码只用规范码；历史码用 canonical 字段标注对应关系，将来收敛时照着改。

本文归纳出的 38 个码**全部**在 errors.js 的码表里（脚本已核对）。

## 7. 生成器自检项

`node _tools/gen-report.js` 在写文件前会断言下面这些；任何一条不满足就 **报错退出、不生成文件**：

| 检查 | 期望 |
|---|---|
| action 总数 | 39（与 router 的期望一致） |
| legacy 兜底 | 0（说明 39/39 全部登记进路由表，没有漏网 action 走「无鉴权 / 无校验」老路径） |
| 每个 action 的错误码 | 非空（归纳不出来说明解析漂移了） |
| 每个开了频控的 action | 能解析出 RATE 档位名，且阈值与该档位一致 |
| 源码解析 vs 运行期 | auth / schema 对得上（防止文本解析与真实声明漂移） |
| 每个 action 的 schema 规则 | 都有 name |

本次运行全部通过：39 个 action、16 个声明式校验、15 个频控、0 个 legacy 兜底、38 个错误码。
