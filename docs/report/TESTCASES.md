# 测试用例表 · 青春有局（gateway 网关 + 前端服务层）

> **2026-12-20 更新**：差分用例已从 170 增至 **178**（新增 8 条学号 / MAIL_MISMATCH 用例）；本文 §0 的实跑快照与 §2 的用例表仍是 170 条时的旧快照，以 `第7-13题/第11题-单元测试.md` 的实跑 **178/178** 为准。

> 课程报告「测试」章节素材。用例的**编号、名称、数量全部来自仓库里的测试脚本本身**，不是事后回忆；
> 本次会话的实跑结果贴在 §0，没跑的项在 §5 / §6 里明确标注「本次未复跑」。

| 文件 | 作用 |
|---|---|
| `_tools/gwtest/diff.js` | 网关重构差分测试（170 条）：同一串调用分别打给冻结副本与重构后代码 |
| `_tools/gwtest/gwref/` | 重构前的冻结副本（`lib/common.js` + 6 个 `actions/*.js` + 扁平表 `index.js`） |
| `_tools/gwtest/node_modules/wx-server-sdk/index.js` | 内存版云开发桩：固定时钟、确定性随机、可快照落库 |
| `_tools/gwtest/routes.js` | 路由表冒烟测试（把「声明本身」当断言对象） |
| `_tools/gwtest/ratelimit.js` | 频控中间件单测（注入 `ctx.now`，不真等窗口） |
| `_tools/gwtest/real-cases.js` + `real-check.js` | 真云只读回归（49 条），在模拟器运行时里跑 |
| `_tools/gwtest/e2e-a~d.js` | 真云写路径 e2e（publish / chat / cancel / 线上频控） |
| `miniprogram-1/_tools/check-services.js` | services / store / 错误码的静态对账 |

## 0. 本次实跑记录

跑法（项目根 PowerShell；`run.ps1` 会自己设 NODE_PATH 指向 `_tools/gwtest/node_modules`）：

```powershell
pwsh -File _tools\gwtest\run.ps1            # 差分测试 170 条
node _tools/gwtest/routes.js                 # 路由表冒烟
node _tools/gwtest/ratelimit.js              # 限流单测
node miniprogram-1/_tools/check-services.js  # 服务层对账
```

| 层级 | 脚本 | 用例 / 断言数 | 本次实跑结果 |
|---|---|---|---|
| L1 差分测试 | `diff.js` | **170 条**（另比 1 份最终落库快照） | ✅ **不一致 0**，退出码 0 |
| L2 路由表冒烟 | `routes.js` | **8 条**断言 / 7 组 | ✅ 全部通过，退出码 0 |
| L3 限流单测 | `ratelimit.js` | **17 条**断言 / 8 组 | ✅ 全部通过，退出码 0 |
| L4 服务层对账 | `check-services.js` | 5 组检查（含 6 条冒烟断言） | ✅ 全部通过，退出码 0 |
| L5 真云只读回归 | `real-cases.js` | **49 条** | ⏸ 本次未复跑（见 §5） |
| L6 真云写路径 e2e | `e2e-a~d.js` | 4 段共 **19 个断言点** | ⏸ 本次未复跑（见 §6） |

本次实跑并全部通过：**170 + 8 + 17 = 195 条**（另有 L4 的 5 组检查）。
本次未复跑：**49 + 19 = 68 条**（L5 / L6，原因见 §5 开头）。

差分测试原始输出（逐字保留）：

```
[gwtest] 跑 gwref（重构前）… 171 条
[gwtest] 跑 gateway（重构后）… 171 条

用例总数 : 170
不一致   : 0

✅ 重构前后完全一致（响应 + 落库 + 外呼）
```

> 「170 条用例为什么跑出 171 条」：脚本在 170 条用例之后额外压入一条 `@STORE`（最终落库快照）作为第 171 次比较，
> `用例总数` 统计的是 `n - 1`，即纯用例条数 170。

## 1. 六层测试各自在证什么（判据不同，不能互相替代）

| 层级 | 判据（oracle） | 能发现什么 | 不能发现什么 |
|---|---|---|---|
| L1 差分 | 与冻结副本**逐字节相等**（响应 + 落库 + 订阅消息外呼 + 邮件外呼 + 内容安全外呼） | 重构引入的任何行为漂移；包括「错误码从 BAD_PARAM 漂成 SERVER_ERROR」这类静态检查看不见的 bug | 重构前就错的逻辑；新增的限流能力本身对不对 |
| L2 路由冒烟 | 对路由表声明做硬断言 | auth 档位被改、schema 顺序被调换、该限流的没限 | 行为是否与老代码一致（L1 的事） |
| L3 限流单测 | 注入 `ctx.now` 的确定性窗口边界 | 滑动窗口边界、分桶维度、global 聚合、shadow 不拦截 | 多实例部署下的真实阈值 |
| L4 静态对账 | services 用到的 action 是否存在 / 码表是否登记 / CommonJS 能否加载 | 抽取层（services、错误码表）与云函数之间的「对不上」 | 运行时行为 |
| L5 真云只读 | 线上返回的 `code` / `data` 形状 | 本地桩与真云的差异（权限、索引、集合不存在） | 写路径的真实落库 |
| L6 真云写路径 | 真实写入后能否读回、事务、内容安全 API、集合自动创建 | 内存桩测不到的东西 | 并发与压力 |

## 2. 差分测试用例（170 条）

### 2.1 前置与步骤（170 条完全相同，所以提到组标题、不在每行重复）

**前置**

1. 冻结副本 `_tools/gwtest/gwref/`（重构前）与 `miniprogram-1/cloudfunctions/gateway/`（重构后）各加载一次，**共用同一份**内存桩；
2. 种子集合 `users / activities / messages / schools / verifies`，预置 2 条 schools（北京大学、清华大学）；
3. 四个测试身份 `A / B / C / D`（`oAAAAAAA` 等），由用例逐步把 A、B、D 认证成已认证学生，C 保持未认证；
4. 接管 `Date`：虚拟时钟从 `T0 = 1700000000000` 起，**每个用例 +1000ms**（`startTime`、窗口过期这类判定因此是确定的）；
5. 接管 `Math.random` 为确定性 LCG（让 `sendEduCode` 的 6 位验证码可复现）；
6. 接管 `https.get`：高德接口返回固定 JSON（含 `INVALID_USER_KEY` 与空结果两个特殊地址）。

**步骤**

1. 按源码顺序遍历 170 个用例 —— **编号即执行顺序，是一条有状态的序列**（后一个用例依赖前一个造成的落库变化）；
2. 每个用例开始前：清空频控桶（`ratelimit.__reset()`）、重置副作用注入（`subSendError` / `secCheck`）、记录外呼游标；
3. 同一份调用分别打给 gwref 与 gateway；
4. 逐用例比较 **4 项**：响应体、订阅消息外呼、邮件外呼、内容安全外呼；
5. 170 条跑完后比较第 171 项：**最终落库快照**（`@STORE`，用 `sdk.__stable` 稳定序列化）。

**结论**：170 条用例 + 1 份落库快照**全部一致**，`不一致 : 0`，退出码 0。

> 下表每行的「结论」即该用例在本次实跑中的判定；`不一致` 计数为 0 意味着 170 行全部为「一致」。
> 「用例名」列是脚本里的 `note` 原文（没有 note 的用例是「推进状态」类，例如先登录建档）；`→` 右边是 note 里声明的预期错误码。

### 2.2 user · 用户与校园认证（40 条）

| 编号 | action | 用例名（note 原文） | 预期要点 | 结论 |
|---|---|---|---|---|
| D-001 | `login` | A 首次登录建档 | 与冻结副本逐字节一致 | 一致 |
| D-002 | `getProfile` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-003 | `updateProfile` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-004 | `updateProfile` | 空昵称 | BAD_PARAM | 一致 |
| D-005 | `updateProfile` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-006 | `updateProfile` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-007 | `reportSubs` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-008 | `reportSubs` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-009 | `verifyOptions` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-010 | `verifyOptions` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-011 | `sendEduCode` | 邮箱格式 | BAD_PARAM | 一致 |
| D-012 | `sendEduCode` | 非本校域名 | NOT_SCHOOL_MAIL | 一致 |
| D-013 | `sendEduCode` | 非教育后缀 | NOT_EDU_MAIL | 一致 |
| D-014 | `sendEduCode` | 成功发码（走 nodemailer 桩） | 与冻结副本逐字节一致 | 一致 |
| D-015 | `sendEduCode` | 紧接重发 | TOO_FREQUENT | 一致 |
| D-016 | `verify` | 错码 | BAD_EDU_CODE | 一致 |
| D-017 | `verify` | 空提交 | BAD_PARAM | 一致 |
| D-018 | `verify` | 姓名过短 | 与冻结副本逐字节一致 | 一致 |
| D-019 | `verify` | 纯数字姓名 | 与冻结副本逐字节一致 | 一致 |
| D-020 | `verify` | 学校名过短 | 与冻结副本逐字节一致 | 一致 |
| D-021 | `verify` | 学号过短 | 与冻结副本逐字节一致 | 一致 |
| D-022 | `verify` | 选了证件但没传照片 | NEED_EVIDENCE | 一致 |
| D-023 | `verify` | 非法方式 | BAD_WAY | 一致 |
| D-024 | `verify` | 证件路径 | pending，写 verifies | 一致 |
| D-025 | `verify` | 北大未配邮箱域名 | SCHOOL_NO_MAIL | 一致 |
| D-026 | `verify` | 邮箱认证成功 | verified（码= | 一致 |
| D-027 | `login` | 二次登录：lastLoginAt 应更新 | 与冻结副本逐字节一致 | 一致 |
| D-028 | `getProfile` | 认证后 profile | 与冻结副本逐字节一致 | 一致 |
| D-029 | `schoolCircles` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-030 | `schoolCircles` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-031 | `schoolCircles` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-051 | `verify` | 顺序：三缺一优先于格式 | 与冻结副本逐字节一致 | 一致 |
| D-056 | `sendEduCode` | 空邮箱 | 格式错 | 一致 |
| D-079 | `login` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-080 | `updateProfile` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-081 | `sendEduCode` | 前置发码：给 B（清华大学）发教育邮箱验证码 | 与冻结副本逐字节一致 | 一致 |
| D-082 | `verify` | B 认证成功 | 与冻结副本逐字节一致 | 一致 |
| D-093 | `login` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-094 | `sendEduCode` | 前置发码：给 D（清华大学）发教育邮箱验证码 | 与冻结副本逐字节一致 | 一致 |
| D-095 | `verify` | D 认证成功 | 与冻结副本逐字节一致 | 一致 |

### 2.3 activity · 组局（53 条）

| 编号 | action | 用例名（note 原文） | 预期要点 | 结论 |
|---|---|---|---|---|
| D-038 | `publish` | 缺类型 | BAD_PARAM | 一致 |
| D-039 | `publish` | 缺标题 | 与冻结副本逐字节一致 | 一致 |
| D-040 | `publish` | 标题过长 | 与冻结副本逐字节一致 | 一致 |
| D-041 | `publish` | 缺地点 | 与冻结副本逐字节一致 | 一致 |
| D-042 | `publish` | 时间在过去 | 与冻结副本逐字节一致 | 一致 |
| D-043 | `publish` | 人数越界 | 与冻结副本逐字节一致 | 一致 |
| D-044 | `publish` | 人数越界(大) | 与冻结副本逐字节一致 | 一致 |
| D-045 | `publish` | 顺序：type 优先于 title/location | 与冻结副本逐字节一致 | 一致 |
| D-046 | `publish` | 顺序：title 优先于 location | 与冻结副本逐字节一致 | 一致 |
| D-047 | `publish` | 顺序：location 优先于 time/人数 | 与冻结副本逐字节一致 | 一致 |
| D-048 | `publish` | 顺序：startTime 优先于 needNum（关键） | 与冻结副本逐字节一致 | 一致 |
| D-049 | `publish` | 顺序：时间为 0 也算错 | 与冻结副本逐字节一致 | 一致 |
| D-050 | `publish` | 顺序：标题长度优先于 location | 与冻结副本逐字节一致 | 一致 |
| D-057 | `publish` | 公开局，客户端给坐标 | 与冻结副本逐字节一致 | 一致 |
| D-058 | `publish` | 仅本校可见，服务端地理编码 | 与冻结副本逐字节一致 | 一致 |
| D-059 | `publish` | 非法 costMode 回落 free | 与冻结副本逐字节一致 | 一致 |
| D-060 | `publish` | 给 adminCancelAct 用 | 与冻结副本逐字节一致 | 一致 |
| D-061 | `list` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-062 | `list` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-063 | `list` | 非法类型被忽略 | 与冻结副本逐字节一致 | 一致 |
| D-064 | `list` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-065 | `list` | 正则元字符转义 | 与冻结副本逐字节一致 | 一致 |
| D-066 | `list` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-067 | `list` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-068 | `list` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-069 | `list` | B（未认证）看列表 | 锁定打码 | 一致 |
| D-070 | `detail` | 公开局详情（发起人） | 与冻结副本逐字节一致 | 一致 |
| D-071 | `detail` | 公开局详情（他人） | 与冻结副本逐字节一致 | 一致 |
| D-072 | `detail` | 仅本校局 | 锁定卡 | 一致 |
| D-073 | `detail` | 仅本校局（发起人） | 可见 | 一致 |
| D-074 | `detail` | 缺 id | BAD_PARAM | 一致 |
| D-075 | `detail` | NOT_FOUND | 与冻结副本逐字节一致 | 一致 |
| D-076 | `mine` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-077 | `mine` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-078 | `mine` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-083 | `join` | B 报名公开局 | 与冻结副本逐字节一致 | 一致 |
| D-084 | `join` | 重复报名 | DUP_JOIN | 一致 |
| D-085 | `detail` | 报名后 joined=true | 与冻结副本逐字节一致 | 一致 |
| D-086 | `leave` | B 退出 | 与冻结副本逐字节一致 | 一致 |
| D-087 | `leave` | 再退 | NOT_JOINED | 一致 |
| D-088 | `join` | 报自己的局 | OWN_ACT | 一致 |
| D-089 | `join` | 缺 id | 与冻结副本逐字节一致 | 一致 |
| D-090 | `join` | NOT_FOUND | 与冻结副本逐字节一致 | 一致 |
| D-091 | `join` | C 未认证 | NOT_VERIFIED | 一致 |
| D-092 | `join` | B 报名满员局（1/2） | 与冻结副本逐字节一致 | 一致 |
| D-096 | `join` | D 报名 | 满员成团 + 群发通知 | 一致 |
| D-097 | `detail` | 成团后状态 matched | 与冻结副本逐字节一致 | 一致 |
| D-098 | `leave` | 缺 id | 与冻结副本逐字节一致 | 一致 |
| D-099 | `cancel` | 缺 id | 与冻结副本逐字节一致 | 一致 |
| D-100 | `cancel` | NOT_FOUND | 与冻结副本逐字节一致 | 一致 |
| D-101 | `cancel` | 非发起人取消 | NO_PERM | 一致 |
| D-102 | `leave` | 成团后退出 | 重新开放招募 | 一致 |
| D-103 | `cancel` | 发起人取消 | 与冻结副本逐字节一致 | 一致 |

### 2.4 msg · 站内消息（6 条）

| 编号 | action | 用例名（note 原文） | 预期要点 | 结论 |
|---|---|---|---|---|
| D-032 | `schoolStats` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-033 | `schoolStats` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-034 | `unreadCount` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-035 | `myMessages` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-036 | `myMessages` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-037 | `readMessages` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |

### 2.5 geo · 位置与地图（14 条）

| 编号 | action | 用例名（note 原文） | 预期要点 | 结论 |
|---|---|---|---|---|
| D-054 | `regeo` | 坐标 0 视为缺失 | 与冻结副本逐字节一致 | 一致 |
| D-055 | `nearbyActs` | nearby 用 BAD_LOCATION | 与冻结副本逐字节一致 | 一致 |
| D-104 | `geoCode` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-105 | `geoCode` | hit=null | 与冻结副本逐字节一致 | 一致 |
| D-106 | `geoCode` | AMAP_KEY_INVALID | 与冻结副本逐字节一致 | 一致 |
| D-107 | `geoCode` | 缺地址 | BAD_PARAM | 一致 |
| D-108 | `regeo` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-109 | `regeo` | 缺坐标 | 与冻结副本逐字节一致 | 一致 |
| D-110 | `poiAround` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-111 | `poiAround` | 缺坐标 | 与冻结副本逐字节一致 | 一致 |
| D-112 | `nearbyActs` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-113 | `nearbyActs` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-114 | `nearbyActs` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-115 | `nearbyActs` | 缺坐标 | BAD_LOCATION | 一致 |

### 2.6 chat · 组局群聊（19 条）

| 编号 | action | 用例名（note 原文） | 预期要点 | 结论 |
|---|---|---|---|---|
| D-052 | `chatSend` | 顺序：actId 优先于 text | 与冻结副本逐字节一致 | 一致 |
| D-053 | `chatSend` | 顺序：text 非空优先于房间校验 | 与冻结副本逐字节一致 | 一致 |
| D-116 | `chatRoom` | chat 集合不存在 | withColl 建表 | 一致 |
| D-117 | `chatRoom` | 缺 actId | 与冻结副本逐字节一致 | 一致 |
| D-118 | `chatRoom` | NOT_FOUND | 与冻结副本逐字节一致 | 一致 |
| D-119 | `chatRoom` | 非成员 | NOT_MEMBER | 一致 |
| D-120 | `chatSend` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-121 | `chatSend` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-122 | `chatSend` | 空消息 | BAD_PARAM | 一致 |
| D-123 | `chatSend` | 超长截断到 200 | 与冻结副本逐字节一致 | 一致 |
| D-124 | `chatSend` | 缺 text | 与冻结副本逐字节一致 | 一致 |
| D-125 | `chatPull` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-126 | `chatPull` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-127 | `chatPull` | NOT_FOUND | 与冻结副本逐字节一致 | 一致 |
| D-128 | `chatPull` | 缺 actId | 与冻结副本逐字节一致 | 一致 |
| D-129 | `chatSend` | secCheck 拦截 | RISKY_CONTENT + 留痕 | 一致 |
| D-130 | `chatSend` | secCheck 异常 | 放行 | 一致 |
| D-150 | `chatSend` | B 被禁言 | BANNED | 一致 |
| D-152 | `chatSend` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |

### 2.7 admin · 管理端（36 条）

| 编号 | action | 用例名（note 原文） | 预期要点 | 结论 |
|---|---|---|---|---|
| D-131 | `adminMe` | 非管理员 | 与冻结副本逐字节一致 | 一致 |
| D-132 | `adminOverview` | 非管理员 | NOT_ADMIN | 一致 |
| D-133 | `adminActivate` | BAD_PASSCODE | 与冻结副本逐字节一致 | 一致 |
| D-134 | `adminActivate` | 空口令 | BAD_PARAM | 一致 |
| D-135 | `adminActivate` | 激活（withColl 建 admins） | 与冻结副本逐字节一致 | 一致 |
| D-136 | `adminMe` | 激活后 isAdmin=true | 与冻结副本逐字节一致 | 一致 |
| D-137 | `adminOverview` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-138 | `adminVerifications` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-139 | `adminVerifications` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-140 | `adminVerifications` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-141 | `adminActs` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-142 | `adminActs` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-143 | `adminActs` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-144 | `adminFlags` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-145 | `adminBans` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-146 | `adminBan` | 禁言自己 | BAD_PARAM | 一致 |
| D-147 | `adminBan` | 缺目标 | BAD_PARAM | 一致 |
| D-148 | `adminBan` | 天数夹到 1，理由给默认值 | 与冻结副本逐字节一致 | 一致 |
| D-149 | `adminBans` | B 已在禁言名单 | 与冻结副本逐字节一致 | 一致 |
| D-151 | `adminUnban` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-153 | `adminReview` | 缺目标 | BAD_PARAM | 一致 |
| D-154 | `adminReview` | NOT_FOUND | 与冻结副本逐字节一致 | 一致 |
| D-155 | `adminReview` | 驳回（补一条老数据记录） | 与冻结副本逐字节一致 | 一致 |
| D-156 | `adminReview` | 改判通过 | 与冻结副本逐字节一致 | 一致 |
| D-157 | `adminSubCheck` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-158 | `adminSubCheck` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-159 | `adminSubCheck` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-160 | `adminSubCheck` | 43101 | 用户未授权 hint | 一致 |
| D-161 | `adminSubCheck` | 47003 | 字段名 hint | 一致 |
| D-162 | `adminSubCheck` | 40037 hint | 与冻结副本逐字节一致 | 一致 |
| D-163 | `adminSubCheck` | 41030 hint | 与冻结副本逐字节一致 | 一致 |
| D-164 | `adminCancelAct` | （无 note：状态推进） | 与冻结副本逐字节一致 | 一致 |
| D-165 | `adminCancelAct` | 已取消 | 幂等 done | 一致 |
| D-166 | `adminCancelAct` | 缺 id | 与冻结副本逐字节一致 | 一致 |
| D-167 | `adminCancelAct` | NOT_FOUND | 与冻结副本逐字节一致 | 一致 |
| D-168 | `adminBan` | 天数夹到 365、理由截断 | 与冻结副本逐字节一致 | 一致 |

### 2.8 GATEWAY · 网关兜底（2 条）

| 编号 | action | 用例名（note 原文） | 预期要点 | 结论 |
|---|---|---|---|---|
| D-169 | `noSuchAction` | NO_ACTION | 与冻结副本逐字节一致 | 一致 |
| D-170 | `(空)` | 空 action | NO_ACTION | 一致 |

## 3. 路由表冒烟测试（8 条断言 / 7 组）

**前置**：能 `require` 到 `router.js` 与 `config.js`（wx-server-sdk 用内存桩）；**不碰数据库**。
**步骤**：读 `router.routes` 的声明，与脚本里手写的期望表逐项比对。
**判据**：任一条不符即 `failed++`，末尾非 0 退出。

| 编号 | 检查组 | 断言内容 | 预期 | 实测 | 结论 |
|---|---|---|---|---|---|
| R-01 | 1) action 清单 | 路由表 action 数量与清单一致，无多无少 | 39 个完全对齐 | ✓ 39 个 action 完全对齐 | 通过 |
| R-02 | 2) auth 档位 | 39 个 action 的 auth 与期望表逐一相等 | 全部相等 | ✓ 39 个 action 的 auth 档位全部符合预期 | 通过 |
| R-03 | 3) handler / module / legacy | handler 是函数、module 有值、且无 legacy 残留 | 全部满足 | ✓ 全部 handler 都是函数，且没有残留的 legacy 老路径 | 通过 |
| R-04 | 4) schema 声明 | 16 个 action 的 schema 存在且是数组（顺序即优先级，必须是数组） | 16 个正常 | ✓ 16 个 action 的 schema 声明正常 | 通过 |
| R-05 | 5) publish 规则顺序 | 规则顺序必须是 type,title,location,startTime,needNum | 与重构前 if 串一致 | ✓ 顺序与重构前的 if 串一致 | 通过 |
| R-06 | 6) 类型白名单唯一来源 | publish.schema[0].enum 与 cfg.ACT_TYPES 是同一个数组 | 同一来源（8 类） | ✓ schema.enum === cfg.ACT_TYPES（8 类） | 通过 |
| R-07 | 7) 频控集合 | 开启频控的 15 个 action 与期望集合完全一致；读接口一律不限 | 集合一致 | ✓ 开启频控的 action 集合与预期完全一致 | 通过 |
| R-08 | 7) global 频控 | adminActivate 的频控必须是 global（按 action 聚合） | global:true | ✓ adminActivate 用 global 频控（5 次 / 5 分钟）挡住换号刷口令 | 通过 |

此外第 3 组还会兜住「新增 action 忘了登记进路由表」—— 那种情况会走 `auth:'none'` 的无鉴权兜底路径，
在 L1 的 170 条里不一定有对应用例，所以由这里单独钉死。

## 4. 频控中间件单元测试（8 组 / 17 条断言）

**前置**：直接 `require` `middleware/ratelimit.js`；时间用 `ctx.now` 注入（中间件优先读它），所以**不需要真等窗口过期**。
**步骤**：构造 `{ action, openid, now }` 的 ctx，跑中间件，捕获 `passed / code / hint`。

| 编号 | 组 | 断言内容 | 预期 | 实测 | 结论 |
|---|---|---|---|---|---|
| L-01 | 1) 未声明 rate | rate:false 连调 100 次全部通过 | 100 次通过 | ✓ 100 次全部通过（读接口不该被限） | 通过 |
| L-02 | 1) 未声明 rate | rate:undefined 省略 === 关闭（50 次） | 全部通过 | ✓ rate 省略 === 关闭 | 通过 |
| L-03 | 2) 滑动窗口边界 | max=3 / 60s：第 1~3 次通过（等于 max） | 通过 | ✓ 第 1~3 次通过（= max） | 通过 |
| L-04 | 2) 滑动窗口边界 | 第 4 次被拒且 code=TOO_FAST | TOO_FAST | ✓ 第 4 次被拒，code=TOO_FAST | 通过 |
| L-05 | 2) 滑动窗口边界 | 被拒时带可操作 hint「等 N 秒再试」 | hint 匹配 /等 \d+ 秒再试/ | ✓ 带可操作的 hint：等 57 秒再试 | 通过 |
| L-06 | 3) 窗口过期 | 窗口内（+30s）仍然拒绝 | 拒绝 | ✓ 窗口内（+30s）仍然拒绝 | 通过 |
| L-07 | 3) 窗口过期 | 最老一次滑出窗口后（+60.001s）放行 | 放行 | ✓ +60s 后放行 | 通过 |
| L-08 | 4) 按 openid 分桶 | oA 打满后被拒 | 拒绝 | ✓ oA 打满后被拒 | 通过 |
| L-09 | 4) 按 openid 分桶 | oB 不受 oA 影响（各算各的） | 通过 | ✓ oB 不受 oA 影响 | 通过 |
| L-10 | 5) 按 action 分桶 | 同一 openid 的另一 action 不受影响 | 通过 | ✓ 同一 openid 的另一 action 不受影响 | 通过 |
| L-11 | 6) global 聚合 | 前两次（不同 openid）通过 | 通过 | ✓ 前两次（不同 openid）通过 | 通过 |
| L-12 | 6) global 聚合 | 换第三个号也被拦 —— 口令爆破被挡住 | TOO_FAST | ✓ 换第三个号也被拦 | 通过 |
| L-13 | 7) shadow 模式 | shadow 下超限也放行（只记日志不拦截） | 通过 | ✓ shadow 模式下超限也放行 | 通过 |
| L-14 | 7) shadow 模式 | 但会在 ctx 上标记 rateLimited / rateWaitSec（日志可用） | 标记存在 | ✓ 但会在 ctx 上标记 rateLimited | 通过 |
| L-15 | 8) 配置归一化 | rate:true → 30 次/分钟，默认码 TOO_FAST，非 global | 30 / TOO_FAST | ✓ rate:true 归一化正确 | 通过 |
| L-16 | 8) 配置归一化 | rate:5（数字写法）→ 5 次/分钟 | max=5, windowMs=60000 | ✓ rate:5 → 5 次/分钟 | 通过 |
| L-17 | 8) 配置归一化 | max:0 → 视为关闭 | normalize 返回 null | ✓ max:0 视为关闭 | 通过 |

> 为什么限流要单独测、不并进差分：差分证明的是「业务逻辑与重构前一致」，而限流是这一轮**有意新增**的行为；
> 混在一起会让「同一 action 被调用多次」撞上额度，把真实差异埋在假差异里（`diff.js` 每个用例前都 `__reset()` 就是因为这个）。

## 5. 真云只读回归（49 条）

> ⏸ **本次会话未复跑。** 这 49 条必须跑在微信开发者工具的小程序运行时里（`wechatide -c DSH automation_evaluate`），
> 而开发者工具是**全组共享的独占资源**，本会话按分工被明确禁止驱动它（多进程同时驱动会拍到错误的帧）。
> 表中「预期」一列是按 `router.js` 的 schema / auth 声明**机械推导**的：按 schema 顺序逐条规则模拟 `middleware/validate.js` 的判断（归一化 → required → enum → min/max → check），
> **第一条失败的规则即该响应**（顺序即报错优先级）；schema 全过再看 auth（admin → `NOT_ADMIN`、verified → `NOT_VERIFIED`）；
> 「本次结论」一列如实写「未复跑」，不代替实跑结论。

**前置**：真云环境 `cloud1-d6gsbkl7h65486073` 已部署 gateway；调用账号是普通学生账号（多半不是管理员）。
**步骤**：批跑 `mkargs.js 0 9` 生成 `--args-file`（无 BOM），在模拟器运行时里逐条 `wx.cloud.callFunction`，逐行打印 `code` / `msg`。
**为什么只调只读接口 + 错误分支**：写接口的真实写入已由 L1 在内存库上覆盖，不往线上真库塞测试数据。

| 编号 | action | 入参 | 预期 | 本次结论 |
|---|---|---|---|---|
| Q-01 | `login` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-02 | `list` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-03 | `detail` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少组局 ID' }（缺必填 id） | ⏸ 未复跑 |
| Q-04 | `publish` | `{}` | { ok:false, code:'BAD_PARAM', msg:'请选择组局类型' }（enum 不通过：type） | ⏸ 未复跑 |
| Q-05 | `join` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少组局 ID' }（缺必填 id） | ⏸ 未复跑 |
| Q-06 | `schoolCircles` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-07 | `verifyOptions` | `{"school":"清华大学"}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-08 | `unreadCount` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-09 | `adminSubCheck` | `{"which":"join"}` | 非管理员 → { ok:false, code:'NOT_ADMIN' }；管理员 → { ok:true, data } | ⏸ 未复跑 |
| Q-10 | `getProfile` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-11 | `verifyOptions` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-12 | `schoolCircles` | `{"limit":3}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-13 | `myMessages` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-14 | `readMessages` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-15 | `schoolStats` | `{"school":"清华大学"}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-16 | `list` | `{"pageSize":2,"sort":"new"}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-17 | `list` | `{"keyword":"a","type":"script"}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-18 | `mine` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-19 | `mine` | `{"kind":"join"}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-20 | `reportSubs` | `{"tmpls":[]}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-21 | `updateProfile` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-22 | `geoCode` | `{}` | { ok:false, code:'BAD_PARAM', msg:'请填写地址' }（缺必填 address） | ⏸ 未复跑 |
| Q-23 | `geoCode` | `{"address":"清华大学"}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-24 | `regeo` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少坐标' }（check 未通过：lng） | ⏸ 未复跑 |
| Q-25 | `poiAround` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少坐标' }（check 未通过：lng） | ⏸ 未复跑 |
| Q-26 | `nearbyActs` | `{}` | { ok:false, code:'BAD_LOCATION', msg:'缺少定位坐标' }（check 未通过：lng） | ⏸ 未复跑 |
| Q-27 | `nearbyActs` | `{"lng":116.3,"lat":39.9,"radius":5000}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-28 | `detail` | `{"id":"__no_such_id__"}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-29 | `publish` | `{"type":"script","title":"ok","location":"L","startTime":1,"needNum":1}` | { ok:false, code:'BAD_PARAM', msg:'开始时间需晚于当前时间' }（check 未通过：startTime） | ⏸ 未复跑 |
| Q-30 | `leave` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少组局 ID' }（缺必填 id） | ⏸ 未复跑 |
| Q-31 | `cancel` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少组局 ID' }（缺必填 id） | ⏸ 未复跑 |
| Q-32 | `chatRoom` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少组局 id' }（缺必填 actId） | ⏸ 未复跑 |
| Q-33 | `chatPull` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少组局 id' }（缺必填 actId） | ⏸ 未复跑 |
| Q-34 | `chatSend` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少组局 id' }（缺必填 actId） | ⏸ 未复跑 |
| Q-35 | `sendEduCode` | `{"email":"x","school":"清华大学"}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-36 | `verify` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-37 | `adminMe` | `{}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-38 | `adminOverview` | `{}` | 非管理员 → { ok:false, code:'NOT_ADMIN' }；管理员 → { ok:true, data } | ⏸ 未复跑 |
| Q-39 | `adminVerifications` | `{}` | 非管理员 → { ok:false, code:'NOT_ADMIN' }；管理员 → { ok:true, data } | ⏸ 未复跑 |
| Q-40 | `adminActs` | `{}` | 非管理员 → { ok:false, code:'NOT_ADMIN' }；管理员 → { ok:true, data } | ⏸ 未复跑 |
| Q-41 | `adminFlags` | `{}` | 非管理员 → { ok:false, code:'NOT_ADMIN' }；管理员 → { ok:true, data } | ⏸ 未复跑 |
| Q-42 | `adminBans` | `{}` | 非管理员 → { ok:false, code:'NOT_ADMIN' }；管理员 → { ok:true, data } | ⏸ 未复跑 |
| Q-43 | `adminBan` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少用户标识' }（缺必填 openid） | ⏸ 未复跑 |
| Q-44 | `adminUnban` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少用户标识' }（缺必填 openid） | ⏸ 未复跑 |
| Q-45 | `adminReview` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少用户标识' }（缺必填 openid） | ⏸ 未复跑 |
| Q-46 | `adminCancelAct` | `{}` | { ok:false, code:'BAD_PARAM', msg:'缺少组局 id' }（缺必填 id） | ⏸ 未复跑 |
| Q-47 | `adminActivate` | `{"passcode":"definitely-wrong"}` | { ok:true, data }（参数合法） | ⏸ 未复跑 |
| Q-48 | `noSuchAction` | `{}` | { ok:false, code:'NO_ACTION', msg:'未知操作：…' } | ⏸ 未复跑 |
| Q-49 | `(空 action)` | `{}` | { ok:false, code:'NO_ACTION', msg:'未知操作：…' } | ⏸ 未复跑 |

用例表本身（`real-cases.js`）的顺序是刻意的：**前 9 条是关键回归用例**，这样分批跑时第一批就是最重要的那几条。

## 6. 真云写路径 e2e（4 段 / 19 个断言点）

> ⏸ **本次会话未复跑**（同上：需要独占的微信开发者工具）。

**前置**：真云环境；一个**已认证**的测试账号；`--fn-source` 传驱动函数（压成单行、每行显式分号、只用块注释、全 ASCII），参数走无 BOM 的 `--args-file`。

| 编号 | 段 | 步骤 / 断言点 | 预期 | 本次结论 |
|---|---|---|---|---|
| E-A1 | A | publish(真实 payload) | ok:true，返回 data.id | ⏸ 未复跑 |
| E-A2 | A | detail(id) | ok:true，activity 与 publish 入参一致 | ⏸ 未复跑 |
| E-A3 | A | list(keyword=标题) | ok:true，列表中能查到这条 | ⏸ 未复跑 |
| E-A4 | A | join(自己发布的局) | ok:false，code=OWN_ACT（业务门禁在真云也生效） | ⏸ 未复跑 |
| E-A5 | A | 回传 PUBLISHED_ID | 拿到真实 _id，供 B/C 段复用 | ⏸ 未复跑 |
| E-B1 | B | mine(kind=publish)（id 为空时自动取最新一条） | ok:true，list.length≥1 | ⏸ 未复跑 |
| E-B2 | B | chatRoom(actId) | ok:true；chat 集合不存在时由 withColl **自动建表**后返回空房间 | ⏸ 未复跑 |
| E-B3 | B | chatSend(text='E2E hello') | ok:true，走真实内容安全 API 后落库 | ⏸ 未复跑 |
| E-B4 | B | chatPull(since=0) | ok:true，能拉回刚发的那条 | ⏸ 未复跑 |
| E-B5 | B | cancel(id, reason='E2E cleanup') | ok:true，状态置 cancelled | ⏸ 未复跑 |
| E-B6 | B | 回传 CANCELLED_ID | 供 C/D 段复用 | ⏸ 未复跑 |
| E-C1 | C | detail(id)（取消后） | activity.status === 'cancelled'，cancelledReason 落库 | ⏸ 未复跑 |
| E-C2 | C | list(keyword=标题) | 已取消的局**不再出现**在列表里（list 只查 recruiting/matched） | ⏸ 未复跑 |
| E-C3 | C | mine(kind=publish) | 仍能查到自己这条（取消只改状态、不删文档） | ⏸ 未复跑 |
| E-D1 | D | detail(id) → 读 status / cancelledReason | cancelled 且理由 = E2E cleanup | ⏸ 未复跑 |
| E-D2 | D | sendEduCode 第 1 次（故意错的邮箱格式） | ok:false，code=BAD_PARAM「邮箱格式不正确」 | ⏸ 未复跑 |
| E-D3 | D | sendEduCode 第 2 次 | 同上（限流额度 3 次/分钟） | ⏸ 未复跑 |
| E-D4 | D | sendEduCode 第 3 次 | 同上 | ⏸ 未复跑 |
| E-D5 | D | sendEduCode 第 4 次 | **ok:false，code=TOO_FAST** —— 线上实测频控生效 | ⏸ 未复跑 |

> D 段为什么选 `sendEduCode` 来验线上频控：它的限流在 auth 之前跑，且邮箱格式错会在**任何写库之前**抛出 ——
> 所以既不会污染数据，也只会影响测试号自己的额度。

## 7. 统计与测试盲区（诚实记录）

| 项 | 数量 | 本次是否实跑 |
|---|---|---|
| 差分测试用例 | 170 | ✅ |
| 路由表冒烟断言 | 8 | ✅ |
| 限流单测断言 | 17 | ✅ |
| 服务层对账检查组 | 5（含 6 条冒烟断言） | ✅ |
| 真云只读回归用例 | 49 | ⏸ |
| 真云写路径 e2e 断言点 | 19 | ⏸ |
| **合计（含未复跑）** | **263 条 + 5 组** | 实跑 195 条 / 未跑 68 条 |

已知盲区（写在报告里比藏起来更可信）：

1. **L1 拿「重构前代码」当判据**，所以重构前就错的行为不会被发现；它只证明「没变」，不证明「对」。
   对的部分由 L2（声明正确性）、L3（新增限流的正确性）、L5/L6（真云行为）分担。
2. **内存桩不是真云**：事务、集合不存在（`-502005`）、内容安全 API、订阅消息真实投递在桩里都是模拟的。
   这一块只能由 L5/L6 补，而 **L5/L6 本次未复跑**，所以「真云行为」在本次会话里是没有新证据的。
3. **频控阈值在线上只是近似**：桶在进程内存里，多实例部署时每个实例各算一份，实际阈值约为 `max × 实例数`。
   L3 证明的是算法正确，不是线上真实拦截率。
4. **前端 UI 没有自动化判据**：14 个页面的视觉验收是「串行截图 + 人工比对」，
   点击链路的端到端验证也还没做（见 `docs/HANDOFF.md` §3 第 5 条）。这一层目前**没有可重复的机器判据**。
5. **L4 的对账有小缺口**：`TOO_FAST` 由 `ratelimit.js` 用变量传码（`bad(conf.msg, conf.code)`），
   静态扫描器看不见，所以它在 `check-services.js` 的输出里被列为「码表里没人用的条目」。这是扫描器的盲区，不是代码缺码。

