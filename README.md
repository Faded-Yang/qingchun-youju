# 青春有局 · 校园线下活动组局小程序

微信原生小程序 + 云开发（CloudBase）实现的**校园线下活动组局平台**。
学生完成校园身份认证后，可以发布 / 报名打球、自习、桌游等线下活动，
进活动群聊，看附近的活动。

> 软件工程导论课程小组项目。代码、文档、测试、报告素材都在这个仓库里。

---

## 1. 基本信息

| 项 | 值 |
|---|---|
| AppID | `wxeabbdc7f0a798380` |
| 云开发环境 | `cloud1-d6gsbkl7h65486073` |
| 小程序目录 | `miniprogram-1/`（微信开发者工具导入这一个目录） |
| 云函数 | 单入口 `gateway`（39 个 action，router + middleware 管道） |
| 数据库 | 云开发 **11 个集合**（规范化重构：`activity_participants` 报名关系 / `verifications` 认证记录；字段与索引见 `docs/report/DATABASE.md`） |
| 页面 | 14 个 |
| 规模 | 小程序端 ≈ 11k 行 + 云函数 ≈ 3k 行 |

**产品红线**（写进了认证备注和隐私指引，不要改动）
- 不提供支付、交易、抽成；费用由参与者线下自行结算
- 不涉及商家入驻和商品销售
- 用户身份信息仅用于同校展示与核验，不对外提供

---

## 2. 目录结构

```
WeChatProjects/
├── miniprogram-1/               小程序项目（开发者工具导入这个目录）
│   ├── app.{js,json,wxss}       app.wxss 只有 3 行 @import
│   ├── styles/                  ★ 设计系统：tokens(生成) / base / components
│   ├── blocks/                  ★ 内容块组件库（7 个，列表行等版式骨架）
│   ├── components/              功能组件（navigation-bar / privacy-popup）
│   ├── custom-tab-bar/          自定义 tabBar（拿不到 page 变量，自带 token）
│   ├── services/                ★ 领域服务（页面不再直接调云函数）
│   ├── store/                   ★ 极简响应式状态（零依赖）
│   ├── utils/                   api / error 码表 / insets 安全区 / share / util
│   ├── pages/                   14 个页面，只做编排
│   ├── data/schools.js          242 所学校（本地静态，省一次网络往返）
│   ├── cloudfunctions/gateway/  单入口云函数
│   └── 开发文档.md              ★ 课程报告素材库（1400+ 行）
├── docs/
│   ├── HANDOFF.md               接手文档：状态 / 坑 / 剩余工作
│   ├── LEDGER-FULL.md           完整台账（死路 / 已验证事实 / 时间线）
│   └── report/                  ★ 课程报告工程制品
│       ├── INTERFACE.md         39 个云 action 接口表（脚本生成）
│       ├── DATABASE.md          11 集合字段 / 索引 / ER 图 / 迁移与兼容
│       ├── USECASES.md          4 角色 / 31 用例 + 用例图
│       ├── TESTCASES.md         测试用例表（差分 / 路由 / 限流 / 真云 e2e）
│       └── DESIGN.md            分层图 / 管道图 / 组件依赖图
├── _tools/                      工具链（token 生成 / 静态检查 / 截图 / 报告生成）
└── _research/                   设计研究素材（apk 解包实测、规范）
```

**分层铁律（只能向下依赖）**

```
pages → blocks / components → services → utils/api → 云函数
                  ↘ store ↗
```

---

## 3. 本地运行

1. 用**微信开发者工具**导入 `miniprogram-1/`（不是仓库根目录）
2. 云函数 `gateway` 需要 Node 依赖：在开发者工具里对 `cloudfunctions/gateway`
   点「上传并部署：云端安装依赖」
3. 首次运行前复制私有凭据文件：

```bash
cp miniprogram-1/cloudfunctions/gateway/config.local.example.js \
   miniprogram-1/cloudfunctions/gateway/config.local.js
# 然后把 SMTP_PASS / ADMIN_PASSCODE / AMAP_KEY 填进去
```

> ⚠ `config.local.js` 在 `.gitignore` 里，**不会进版本控制**。
> 没填也能跑：对应功能会优雅降级（邮箱认证入口隐藏、管理员口令关闭、定位类接口报 `NO_AMAP_KEY`）。
> 云端部署时它必须随函数一起上传，否则线上取到的是空值。

---

## 4. 质量门禁

改完代码**先跑这两条**，都绿了再截图：

```powershell
# ① 小程序端静态检查（class 定义 / wx:if 邻接 / 事件绑定 / 组件路径 /
#    图标 mask / --md- 残留 / services 对账 / 全部 js 语法）
pwsh -File _tools\check-all.ps1

# ② 云函数四道验证（差分 178 用例 / 路由断言 / 限流单测 / 真云 e2e）
pwsh -File _tools\gwtest\run.ps1

# ③ 纯函数单测（98 用例）+ 数据库专项（schema 对账 / 迁移等价 / 新结构落库）
pwsh -File _tools\unittest\run.ps1
node _tools\db-schema.js --check
node _tools\db-migrate-test.js
node _tools\db-redesign-test.js
```

> 数据库迁移脚本：`node _tools\migrate-db.js --dry-run`（只读计划）→ 核对后 `--apply`；
> 离线演练 `--mock --seed _tools\migrate-seed-example.json`。字段 / 索引 / 兼容策略见 `docs/report/DATABASE.md` 与 `_tools/_db_redesign_notes.md`。

为什么需要 ①：这个项目多次出现「`node --check` 过、微信编译也过，但运行时是坏的、
只有截图才发现」的事故 —— 典型的是**整块 `.i-*` 图标定义被覆盖，全 app 图标变实心灰方块**。
这些检查就是把那类盲区变成机器门禁。

**截图复核**（一次跑 12 个页面，必须串行，不要多进程并行驱动模拟器）：

```powershell
pwsh -File _tools\shots.ps1 _shots\now
```

⚠ 改了**自定义组件**的 wxml/wxss 之后必须 `close_project_window` + `open_project_window`
硬重载，`simulator_refresh` 不会重编组件模板（被这个骗过一整轮：所有非 tab 页渲染成空白）。

---

## 5. 改主题

设计 token 的**单一事实源**是 `_tools/gen-tokens.js`（配置区），不要手改 CSS。

```bash
node _tools/gen-tokens.js     # → miniprogram-1/styles/tokens.wxss + design-tokens.json
```

换强调色只改 `gen-tokens.js` 的 `ACCENT` 四行；换某个玩法的颜色改 `CATEGORY`。

---

## 6. 云函数部署

⚠ 完整 `deploy` 在 Windows 上会把子目录传成「带反斜杠的文件名」→ 线上 `Cannot find module`。
**必须逐个子目录 inc-deploy**：

```powershell
$cli = "C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat"
& $cli cloud functions inc-deploy --env cloud1-d6gsbkl7h65486073 --name gateway `
    --file cloudfunctions/gateway/actions --project miniprogram-1
# 同样再推 lib / middleware
```

---

## 7. 文档地图

| 想干什么 | 读哪个 |
|---|---|
| 接手这个项目 | [docs/HANDOFF.md](docs/HANDOFF.md) |
| 某个坑以前怎么解决的 | [docs/LEDGER-FULL.md](docs/LEDGER-FULL.md)（按关键词搜） |
| 写课程报告 / 做 PPT | [miniprogram-1/开发文档.md](miniprogram-1/开发文档.md) + [docs/report/](docs/report/) |
| **汇报分包（4 人）** | [docs/report/汇报分包/](docs/report/汇报分包/)（总览 + 4 份：封面 / 讲稿 / Q&A / 原文页） |
| **完整项目报告（PDF，终验版）** | [docs/report/青春有局-小组项目报告.pdf](docs/report/青春有局-小组项目报告.pdf)（47 页；按 GB/T 7713.2—2022《学术论文编写规则》与 GB/T 7714—2015 排版，全黑白、三线表；含摘要 / Abstract / 参考文献；第 6 章为数据库规范化再设计） |
| **第 7–13 题作业交付** | [docs/report/第7-13题/README.md](docs/report/第7-13题/README.md)（体系结构 / 界面设计 / 详细设计 / 数据模型 / 单元测试 / git / 组内互评） |
| 数据库字段 / 索引 / 迁移 | [docs/report/DATABASE.md](docs/report/DATABASE.md) + [_tools/_db_redesign_notes.md](_tools/_db_redesign_notes.md) |
| 改 UI 前 | [_research/DESIGN-SPEC.md](_research/DESIGN-SPEC.md) |
| 改架构前 | [_research/ARCHITECTURE.md](_research/ARCHITECTURE.md)（含「为什么不做某些事」） |
