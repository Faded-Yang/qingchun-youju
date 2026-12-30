# gateway —— 单入口云函数网关

所有小程序请求都打到这一个云函数，用 `action` 参数路由：

```js
wx.cloud.callFunction({ name: 'gateway', data: { action: 'login' } })
```

---

## 1. 分层

```
gateway/
├── index.js            入口，只有一行转发（20 行以内）
├── router.js           路由表：39 个 action 的 { handler, auth, schema, rate }
├── errors.js           错误码表 + AppError + 响应信封（唯一出口）
├── middleware/
│   ├── index.js        compose() + 按路由声明装链
│   ├── context.js      建 ctx：openid / payload / db / now / traceId
│   ├── auth.js         按 auth 档位注入 ctx.openid / ctx.user / ctx.isAdmin
│   ├── validate.js     声明式参数校验（有序规则数组）
│   ├── ratelimit.js    按 openid+action 滑动窗口频控
│   └── logger.js       结构化日志 + 耗时
├── actions/*.js        只写业务，签名统一 (ctx, payload) => data
└── lib/
    ├── db.js           云开发句柄 / 集合名 re-export / 「集合不存在」兜底（withColl / onceColl）
    ├── schema.js       数据库 schema 单一来源：11 集合名 / 索引 / 字段清单 / 枚举 / 默认值（纯常量）
    ├── repo.js         读模型组装：activity_participants + users → owner / participants 旧形状
    ├── user.js         身份 / 建档 / 认证记录（verifications 集合）/ 学校计数 / 管理员判定
    ├── notify.js       站内消息 + 订阅消息
    ├── format.js       可见性门禁 / 出参投影 / 时间格式化（纯函数）
    ├── amap.js         高德 Web 服务封装
    └── mailer.js       SMTP 发信
```

### 一次请求的生命周期

```
dispatch(event)
  ├─ 查路由表；查不到 → NO_ACTION
  ├─ context  建 ctx（openid / payload / now / traceId）
  ├─ logger   计时，包住后面所有中间件
  ├─ ratelimit（只有声明了 rate 的 action）
  ├─ auth     （只有声明了 auth 的 action）
  ├─ validate （只有声明了 schema 的 action）
  ├─ handler  (ctx, payload) => data          → 放进 ctx.data
  └─ 信封     成功 { ok:true, data } / 失败 { ok:false, code, msg, hint? }
```

**为什么要重构**：重构前是「扁平 action 表 + 一个大 try/catch」，`index.js` 25 行，
而「这个 action 要不要登录 / 要不要认证 / 谁才能调 / 参数长什么样」这些信息
**只存在于每个函数体的第一行**，读代码得点进去才知道，也没法机械检查。
现在它们是路由表上的字段，一眼扫完，也能被工具消费。

响应信封**一个字节都没变**（前端 `utils/api.js` 依赖它）：

| | |
|---|---|
| 成功 | `{ ok: true, data: {...} }` |
| 失败 | `{ ok: false, code, msg }`（`hint` 可选，老代码不产生） |

---

## 2. 路由表字段

```js
publish: {
  module: 'activity',
  auth: 'verified',                       // 见下表
  authMsg: '请先完成校园认证后再发布组局',   // 可选：NOT_VERIFIED 时的文案
  schema: PUBLISH_SCHEMA,                 // 可选：声明式校验
  rate: false,                            // 可选：频控（默认关，见 §5）
  handler: actions.activity.publish
}
```

### `auth` 五档 —— 别随手改成 `'user'`

这几档不是「权限等级越高越好」，而是**精确对齐重构前每个 action 的真实写法**：

| 档位 | 行为 | 用在哪 |
|---|---|---|
| `none` | 完全不碰身份 | `geoCode` / `regeo` / `poiAround`（老代码根本没取 openid） |
| `openid` | 必须有 openid，**不读也不建**档案 | `leave` / `cancel` / `chatPull` / `updateProfile` / `reportSubs` |
| `user` | 有 openid，并 `ensureUser()` → `ctx.user` | 大多数读接口 |
| `verified` | 在 `user` 之上要求已认证 | `publish` / `join` |
| `admin` | 只校验管理员，**不建档** → `ctx.isAdmin` | 10 个 `admin*` 写接口 |

**为什么 `openid` 和 `user` 必须分开**：`ensureUser` 在档案不存在时会**建档**（一次写库）。
老代码里 `leave` / `cancel` / `updateProfile` / `reportSubs` / `chatPull` 只调了
`getOpenId()`，统一按 `user` 处理就会给这些路径**凭空加一次写库**。

### `schema` 是**有序数组**，顺序 = 报错优先级

单个参数错怎么报都对，**两个一起错**才暴露顺序问题。例如 `publish`：

```
type → 标题非空 → 标题长度 → 地点 → 开始时间 → 人数
```

若把「人数」写在「开始时间」前面，那么「开始时间在过去 + 人数填 1」就会报
「人数需在 2~50 之间」而不是「开始时间需晚于当前时间」—— 用户看到的提示就错了。
`_tools/gwtest` 专门有一组用例盯着这个（见 §4）。

规则字段：`string/number/int/bool/array`、`trim/lower/slice`、`default`、
`required`、`enum`（`soft:true` 时回落 `default` 不报错）、`min/max`、
`clampMin/clampMax`（夹取不报错）、`check(v, ctx)`、`code`、`msg`、`out`。
校验后的值会**写回 `payload`**，handler 直接用，不用自己再 `String()/trim()` 一遍。

> 数字字段的「没给」按**假值**判定（`0` 算没给），因为老代码到处是
> `Math.floor(Number(x) || DEFAULT)`。这是刻意对齐，别改成「0 算给了」。

---

## 3. 新增一个 action（10 行示例）

```js
// ① actions/activity.js —— 只写业务。身份从 ctx 取，不要自己调 getOpenId()
async favorite(ctx, p) {
  await db.collection('favorites').add({ data: { openid: ctx.openid, actId: p.id, at: Date.now() } })
  return { done: true }
}

// ② router.js 的 MIGRATED 里登记 —— auth / schema 都在这
favorite: {
  module: 'activity', auth: 'user',
  schema: [{ name: 'id', string: true, required: true, msg: '缺少组局 ID' }],
  handler: actions.activity.favorite
}
```

然后：

```powershell
node --check cloudfunctions/gateway/actions/activity.js      # 语法
node _tools/check-services.js                                # action / 错误码对账
node _tools/gwtest/run.ps1                                   # 差分测试（见 §4）
wechatide -c DSH cloud_fn_deploy --appid wxeabbdc7f0a798380 `
  --env cloud1-d6gsbkl7h65486073 `
  --path <项目绝对路径>\cloudfunctions\gateway --remote-npm-install
```

最后在 `services/` 里加一层包装（前端页面只认 `services`）。

**别忘的两件事**：
- 抛错用 `bad('人话', 'CODE')` 或 `fail('CODE', '人话')`。用新码前先在
  `miniprogram-1/utils/error.js` 的码表里登记，否则用户只会看到兜底文案 ——
  `check-services.js` 会提醒你。
- **在 action 内部不要用 `p` 当循环变量**（`p` 是 payload 形参）。
  参与者一律叫 `part`。这类遮蔽 bug 静态检查查不出来（见开发文档 §5.2）。

---

## 4. 怎么验证

### 差分测试（最重要）

`_tools/gwtest/` 把**重构前的 gateway 冻结副本**（`gwref/`）和当前代码
放在**同一个内存版 `wx-server-sdk`** 上，喂同一份初始数据和同一串调用
（178 个用例，覆盖全部 39 个 action + 报错优先级 + 权限分支），
逐用例比对**响应 + 外呼（订阅消息 / 邮件 / 内容安全）**，必须逐字节一致。

> **数据库重构后（2026-12）**：最终落库快照 `@STORE`（第 179 条参考项）默认不参与判分 ——
> 新 schema（activities 去内嵌数组、新增 activity_participants / verifications 等）落库形状
> 必然与冻结副本不同。178 个业务用例一个不少；加 `--db` 可显式把落库快照纳入比对做人工审查。

```powershell
node _tools/gwtest/run.ps1              # 全量
node _tools/gwtest/run.ps1 --case 45    # 只看第 45 个用例的结果
```

它离线、确定（虚拟时钟 + 确定性随机 + 高德/nodemailer 打桩，**不会真发邮件**）、
秒级完成。重构期间它抓出过一个真 bug：`bad(msg)` 省略 code 时默认码从
`BAD_PARAM` 漂成了 `SERVER_ERROR` —— 文案没变、9 处响应信封的 code 全错了。

> ⚠ 差分测试**每个用例前会清一次频控桶**（`ratelimit.__reset()`）。这是刻意的：
> 它要证明的是「业务逻辑与重构前一致」，而限流是本轮新增的行为；
> 不清桶的话，同一 action 在 178 个用例里被多次调用就会撞限额，把真实差异埋在假差异里。

### 另外两个必跑的关

```powershell
node _tools/gwtest/routes.js      # 路由表断言：39 个 action 的 auth / schema 顺序 / 频控档位
node _tools/gwtest/ratelimit.js   # 限流单元测试：滑动窗口 / 分桶 / global / shadow（8 组）
node _tools/check-services.js     # action 与错误码对账（在 miniprogram-1 根目录跑）
```

`routes.js` 会把「哪个 action 该限流、哪个读接口不该限」钉死 —— 误给读接口挂限流
在晚高峰会直接误伤用户，而那种改动在 review 里极容易滑过去。

### 数据库专项（2026-12 规范化重构：10 → 11 集合）

```powershell
node _tools/db-schema.js --check        # schema 对账：11 集合 / 要求索引 / 旧集合 verifies 不再被访问
node _tools/db-migrate-test.js          # 旧网关(旧结构) vs 新网关(迁移后) 等价 + 迁移断言（内存桩）
node _tools/db-redesign-test.js         # 纯新代码路径：新 schema 真实落库 + 读回旧响应
node _tools/migrate-db.js --mock --seed _tools/migrate-seed-example.json --dry-run  # 迁移离线演练
```

- 集合名 / 索引 / 字段约束的单一来源：`lib/schema.js`（`_tools/db-schema.js` 对外导出并做静态对账）；
- 读模型组装在 `lib/repo.js`；认证记录读写/派生在 `lib/user.js`；
- 完整字段表、索引建议、迁移步骤与已知残留见 `docs/report/DATABASE.md` 与 `_tools/_db_redesign_notes.md`。

### 真实链路

```powershell
node _tools/check-services.js          # action / 错误码对账
wechatide -c DSH automation_evaluate --project <p> `
  --fn-source 'async function () { var r = await wx.cloud.callFunction({ name: `gateway`, data: { action: `login` } }); return JSON.stringify(r.result) }'
```

> `--fn-source` 走 `.cmd`：**只能用反引号字符串、必须压成单行**，双引号会被 cmd 重解析。
> `automation_evaluate` 一次只等十几秒，**一批最多 6~7 个云调用**，否则会
> `timeout waiting for automator response`。现成的分批驱动见 `_tools/gwtest/real-check.js`
> + `mkargs.js`（用例表在 `real-cases.js`）。
>
> ⚠ 压单行的两个坑：**每行必须显式写分号**（没有换行，靠 ASI 自动补分号会直接语法错误）；
> **注释只能用块注释**（行注释会把整份函数注释掉）。

### 真实链路 · 写路径端到端（`e2e-a/b/c/d.js`）

读接口的回归用 `real-check.js` 跑就够了，但**写路径**（事务、内容安全、订阅消息、
计数落库）在内存桩上只能算近似，必须在真云环境跑一遍。四个现成驱动：

| 驱动 | 覆盖 |
|---|---|
| `e2e-a.js` | `publish` 真写库 → `detail` → `list` 能搜到 → `join` 自己的局报 `OWN_ACT`（**真开事务**） |
| `e2e-b.js` | `mine` → `chatRoom`（**真建 chat 集合**）→ `chatSend`（**真调内容安全 API**）→ `chatPull` → `cancel` |
| `e2e-c.js` | 取消后 `list` 不再出现、`mine` 仍能看到 |
| `e2e-d.js` | 确认 `status=cancelled` 落库；顺带**实测限流生效**（返回 `TOO_FAST` + hint） |

实测结论（2026-10）：`publish` 拿到真 `_id`、`schoolIncr` 让 `schoolCircles` 的 acts 从 6 变 7、
`chatRoom`/`chatSend`/`chatPull` 全通、`cancel` 后 `list` 立刻搜不到、
`join` 自己的局返回 `OWN_ACT`（说明真事务真的开起来了）。

> 这些驱动会往真库写数据。`e2e-a/b` 跑完会把局 `cancel` 掉（列表里不可见，
> 只在那个测试号的「我的组局」里留一条 cancelled 记录）—— 这是项目既有的造测试数据方式。

### ⚠ 部署：必须逐个子目录用 `inc-deploy`，否则子目录会挂

**这是一个真实的坑，踩过一次，别重踩。** `cli cloud functions deploy`（完整部署）在
Windows 上会把子目录文件上传成「**带反斜杠的文件名**」：Linux 侧 `/var/user/` 下出现的是
名为 `actions\user.js`、`lib\db.js` 的**单个文件**，而不是 `actions/user.js` 路径。
于是运行时报 `Cannot find module './actions/user'`。顶层文件不受影响，**只有子目录会挂**。

```powershell
$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$p   = '<项目绝对路径>'
# 顶层文件：普通 inc-deploy 即可
& $cli cloud functions inc-deploy -e cloud1-d6gsbkl7h65486073 -n gateway -f index.js --project $p
# 子目录：必须逐个推，Linux 侧才会建成真目录
& $cli cloud functions inc-deploy -e cloud1-d6gsbkl7h65486073 -n gateway -f actions   --project $p
& $cli cloud functions inc-deploy -e cloud1-d6gsbkl7h65486073 -n gateway -f lib       --project $p
& $cli cloud functions inc-deploy -e cloud1-d6gsbkl7h65486073 -n gateway -f middleware --project $p
```

- `inc-deploy` 偶发 `TencentCloud API error (code 10)`，**隔几秒重试就成功**，不是真失败。
- ⚠ **`cloud functions download` 不能用来判断线上是否正常**：它把带反斜杠的名字在
  Windows 上还原成正常路径，**下载回来看着完全正确**。要判定线上真实结构，只能让云函数
  自己 `fs.readdirSync('/var/user')` 把结果打回来（临时把 `index.js` 换成诊断入口即可）。
- `wechatide cloud_fn_deploy` 那条路要**人工在 IDE 里点确认**（返回 `status:"pending"`，
  `polling_task_result` 会一直 pending）。

---

## 5. 频控：**已开启（15 个 action）**

`ratelimit.js` 是滑动窗口限流。**只限「猜中就有收益」和「写」这两类，
读接口一律不限** —— 校园场景晚高峰所有人同时刷列表是正常流量，限了只会误伤。

| 档 | 阈值 | 用在 |
|---|---|---|
| `RATE.passcode` | 5 次 / 5 分钟，**global** | `adminActivate` |
| `RATE.verify` | 10 次 / 分钟 | `verify` |
| `RATE.codeSend` | 3 次 / 分钟 | `sendEduCode` |
| `RATE.write` | 10 次 / 分钟 | `publish` `join` `leave` `cancel` `updateProfile` `reportSubs` `adminReview` `adminCancelAct` `adminBan` `adminUnban` |
| `RATE.chat` | 15 次 / 10 秒 | `chatSend` |
| `RATE.notify` | 5 次 / 分钟 | `adminSubCheck`（真会发订阅消息） |

**`global` 是关键的一档**：`adminActivate` 的口令是全局的、不绑 openid，
按 openid 分桶等于没限 —— 攻击者手里的号是无限的。所以这一档按 **action** 聚合，
「换个号接着猜」也一样被拦。`verify` / `sendEduCode` 则不需要 global：
验证码是**绑 openid 存的**，攻击者必须用同一个号去试，per-openid 分桶就有效。

```js
// 加/改限流：在 router.js 里挂上 rate 即可
publish: { ..., rate: RATE.write },
someRead: { ..., rate: { max: 30, windowMs: 60000, shadow: true } },  // 只记日志不拦，先观察
```

⚠ **加新错误码要同步登记 `utils/error.js` 码表**，否则 `check-services.js` 会报「码表缺 XXX」。
限流默认用规范码 `TOO_FAST`（已登记，文案「操作太频繁了 / 等几秒再试」）。

已知局限：桶在**进程内存**里，多实例部署时每个实例各算一份，实际阈值 ≈ `max × 实例数`。
挡脚本狂点够用；要精确计费得落库或上 Redis，代价是每次请求多一次写，不划算。

限流有**独立的单元测试**（`_tools/gwtest/ratelimit.js`）：滑动窗口边界、窗口过期恢复、
per-openid 分桶、global 聚合、shadow 只记不拦 —— 共 8 组。它不并进差分测试，
因为限流是本轮**有意新增**的行为，混进去会把真实差异埋在假差异里。

---

## 6. 错误码表

### 规范码（新代码只用这些）

| 分组 | 码 |
|---|---|
| 认证 | `NO_AUTH` `NOT_VERIFIED` `NEED_SCHOOL` |
| 权限 | `LOCKED` `FORBIDDEN` `ADMIN_ONLY` |
| 参数 | `BAD_PARAM` `TOO_LONG` `BAD_ENUM` |
| 资源 | `NOT_FOUND` `GONE` `ALREADY_JOINED` `FULL` |
| 频控 | `TOO_FAST` |
| 系统 | `SERVER_ERROR` `UPSTREAM_FAIL` `DB_FAIL` |

### 历史码：**原样保留，一个都不能改**

前端 `utils/api.js` 与页面已经在按码分支，`utils/error.js` 的码表也是按这些码建的。
`errors.js` 里每个历史码都标了 `canonical`（对应的规范码），将来要收敛时照着改，
**但不要直接删**：

| 历史码 | → 规范码 | 说明 |
|---|---|---|
| `NOT_ADMIN` | `ADMIN_ONLY` | 管理员专属接口 |
| `NO_PERM` | `FORBIDDEN` | 非发布者操作 |
| `NOT_MEMBER` | `FORBIDDEN` | 非群成员进群聊 |
| `BANNED` | `FORBIDDEN` | 被禁言 |
| `DUP_JOIN` | `ALREADY_JOINED` | 重复报名 |
| `ACT_CLOSED` | `GONE` | 已满员 / 已结束 |
| `ACT_STARTED` | `GONE` | 已过开始时间 |
| `OWN_ACT` | `FORBIDDEN` | 报自己的局 |
| `NOT_JOINED` | `NOT_FOUND` | 没报名就退 |
| `DUPLICATE_STUDENT_NO` | `ALREADY_JOINED` | 一学号只认证一个号 |
| `CODE_EXPIRED` | `GONE` | 验证码过期 |
| `TOO_FREQUENT` | `TOO_FAST` | 频控 |
| `NO_SMTP` `NO_TMPL` | `SERVER_ERROR` | 部署没配好 |
| `NOT_SCHOOL_MAIL` `NOT_EDU_MAIL` `SCHOOL_NO_MAIL` `BAD_EDU_CODE` `BAD_WAY` `NEED_EVIDENCE` `RISKY_CONTENT` | `BAD_PARAM` | 认证 / 内容 |
| `NO_AMAP_KEY` `AMAP_KEY_INVALID` `AMAP_FAIL` `AMAP_TIMEOUT` `AMAP_NET` `AMAP_PARSE` | `UPSTREAM_FAIL` | 高德 |
| `BAD_LOCATION` | `BAD_PARAM` | 缺定位坐标 |
| `NO_ACTION` | `BAD_PARAM` | 未知 action |

> 需求里提到的 `FULL` / `ALREADY_JOINED` / `ADMIN_ONLY` 在本仓库**从来没出现过**
> （前端 `utils/error.js` 的注释也写了这一点），实际用的是
> `ACT_CLOSED` / `DUP_JOIN` / `NOT_ADMIN`。这次按需求把规范码**定义**进了
> `errors.js`，但没有把任何现有抛错点改名 —— 改名就是破坏兼容。

### 信封约定（`toEnvelope`，唯一出口）

```js
{ ok: false, code: e.code || 'SERVER_ERROR', msg: e.message || '服务器开小差了，请稍后再试' }
```

**兜底文案是全表统一的，不按码给默认文案** —— 与重构前逐字节一致。
`TABLE` 里的 `msg` 只用于「构造时省略 message」和日志，不参与信封兜底。

---

## 7. 这次刻意**没做**的事

| 没做 | 原因 |
|---|---|
| 把历史码改名成规范码 | 前端 `utils/error.js` 的码表、`pages/verify-form` 的本地码表（11 条）、`pages/chat` 的 `BANNED` 分支全是按老码写的；改名要同时改 3 个前端文件，还会**弄挂在线的 1.14.x 老版本客户端**。规范码已在 `errors.js` 里登记为收敛目标，等前端迁完再一次性改 |
| `detail` 的报错顺序做到与老代码完全相同 | 老代码先查 id 再 `ensureUser`；新代码 auth 先跑。差别只在「openid 与 id 同时缺失」时报哪个错，而小程序调云函数必然带 `OPENID`，该路径不可达 |
| 频控落库 / 上 Redis | 每次请求多一次写，不划算；进程内滑动窗口挡脚本狂点已够（见 §5） |

> `lib/common.js` 兼容转发层**已删除**（确认全仓无引用后）。
> ⚠ 云端仍残留一个孤立的 `lib/common.js`（inc-deploy 只增不删），无人 require，无害。
