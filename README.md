# 青春有局 · 校园线下活动组局小程序

<div align="center">
  <img alt="Tests: local checks only (no CI)" src="https://img.shields.io/badge/Tests-local%20checks%20only%20(no%20CI)-lightgrey">
  <img alt="License: not declared (TBC)" src="https://img.shields.io/badge/License-not%20declared%20(TBC)-lightgrey">
  <img alt="Version: 1.16.0" src="https://img.shields.io/badge/Version-1.16.0-blue">
  <img alt="Language: JavaScript / WXML / WXSS" src="https://img.shields.io/badge/Language-JavaScript%20%7C%20WXML%20%7C%20WXSS-f7df1e">
</div>

> 微信原生小程序 + 云开发（CloudBase）实现的**校园线下活动组局平台**。学生完成校园身份认证后，可以发布 / 报名打球、自习、桌游等线下活动，进活动群聊，看附近的活动。
>
> **软件工程导论课程小组项目** —— 代码、工程文档、测试与课程报告素材都在这个仓库里。

> [!IMPORTANT]
> **当前状态**：这是一个课程项目，**未正式发布上线**。客户端版本为 `1.16.0`，已上传为**体验版**；正式版审核受个人主体不能做 UGC 类目限制，待主体变更后重新提交。仓库根目录另有 [`体验版二维码.png`](体验版二维码.png)，可能随体验版权限或版本变更失效。本文档不把「体验版可访问」表述为「已上线」。

## 目录

- [项目简介](#项目简介)
- [功能特性](#功能特性)
- [技术架构](#技术架构)
- [目录结构](#目录结构)
- [安装与运行](#安装与运行)
- [使用指南](#使用指南)
- [数据模型](#数据模型)
- [接口参考](#接口参考)
- [测试与验证](#测试与验证)
- [课程项目与团队](#课程项目与团队)
- [已知局限与路线图](#已知局限与路线图)
- [贡献指南](#贡献指南)
- [许可证](#许可证)

---

## 项目简介

**青春有局**面向校园内的线下社交场景：学生用微信登录后，先完成**校园身份认证**，再发布或报名线下组局（打球、自习、桌游、剧本杀等），满员成团后进入活动群聊；也可以通过地图查看附近组局。

| 项 | 值（仓库内可核对） |
|---|---|
| 小程序目录 | `miniprogram-1/`（微信开发者工具导入这一个目录） |
| 客户端版本 | `1.16.0`（`miniprogram-1/config.js` 的 `VERSION`） |
| AppID（公开项目标识） | `wxeabbdc7f0a798380` |
| 云开发环境（公开项目标识） | `cloud1-d6gsbkl7h65486073` |
| 页面 | **16 个**（`app.json` 注册 16 个，`pages/` 下 16 个目录） |
| 云函数 | 单入口 `gateway`，**39 个 action**，6 个业务模块 |
| 数据库 | 云开发 **11 个集合**（2026-12 规范化重构：新增 `activity_participants`、`verifications`，删除旧 `verifies`） |
| 实测规模 | 小程序端（不含云函数）137 个 js/wxml/wxss/json/wxs 文件、约 12,631 行；`gateway` 云函数 26 个 `.js` 文件、3,787 行 |
| 许可证 | **未声明**（仓库无 `LICENSE`；见[许可证](#许可证)） |

> [!NOTE]
> 本 README 中的技术数字以当前仓库快照的代码为准；`docs/` 下部分早期文档仍残留旧数字（如 14 页、38 action、170 条用例），差异已在[已知局限与路线图](#已知局限与路线图)中列出。

**产品红线**（写进了认证备注和隐私指引，不要改动）：

- 不提供支付、交易、抽成；费用由参与者线下自行结算
- 不涉及商家入驻和商品销售
- 用户身份信息仅用于同校展示与核验，不对外提供

---

## 功能特性

| 模块 | 已实现能力（代码 / 文档可核对） |
|---|---|
| 校园认证 | 教育邮箱验证码（按学校配置可用邮箱域名，`EDU_SCHOOL_MAIL`）或学生证照片 + 管理员人工审核；学号做占位值、形态、邮箱账号交叉核对、可选的校内规则四层校验（`lib/studentno.js`）；邮箱账号与学号不符时将该地址转入人工审核路径 |
| 组局 | 8 类玩法（剧本杀 / 密室逃脱 / 电竞开黑 / 打球运动 / 约饭探店 / 出游搭子 / 学习组队 / 其他玩乐）；发布（标题、地点、开始时间、人数 2–50 等）、广场列表与筛选、详情、报名 / 退出 / 取消、满员成团；支持公开 / 仅本校可见 |
| 附近与地图 | 高德 Web 服务的地理编码、逆地理编码、周边 POI、附近组局；附近页地图 + 抽屉 + 拖动手势；全屏地图选点；详情页集合点与实时位置入口；未配置 `AMAP_KEY` 时定位类接口优雅降级 |
| 群聊 | 组局群聊、轮询拉取新消息、发送消息；发送前调用微信内容安全 `msgSecCheck`；违规记录与禁言（`chat_flags` / `chat_bans`） |
| 消息与订阅 | 站内消息中心（未读数、已读、完整内容弹层）；报名 / 成团订阅消息，一次性授权次数上报（`reportSubs`） |
| 圈子 | 本校圈子与统计（`schoolCircles` / `schoolStats`），内置 242 所学校供本地搜索与选择 |
| 管理端 | 认证审核、组局下架、用户封禁 / 解封、违规记录查看；口令自助激活管理员（`adminActivate` 带全局限流） |
| 设计系统 | `_tools/gen-tokens.js` 作为 token 单一事实源，生成 `styles/tokens.wxss` 与 `design-tokens.json`；7 个内容块组件（`blocks/`）、2 个功能组件、自定义 tabBar；深色模式 token 覆盖 |

**用户主流程**：微信进入（自动 `login` 建档）→ 完成校园认证（邮箱验证码或证件 + 人工审核）→ 浏览 / 发布 / 报名组局 → 满员成团 → 群聊与站内 / 订阅消息。

---

## 技术架构

**技术栈**

| 层 | 技术 |
|---|---|
| 客户端 | 微信原生小程序（JavaScript、WXML、WXSS、WXS；`glass-easel`、自定义 tabBar、`darkmode`） |
| 云端 | 腾讯云开发 CloudBase：单入口云函数 `gateway`（Node.js），依赖 `wx-server-sdk ~2.6.3`、`nodemailer ^6.9.14`；云数据库 11 集合 |
| 外部服务 | 高德 Web 服务（地理编码 / POI / 附近）、SMTP 发信、微信订阅消息 / 内容安全 / 位置 / 收货地址等 |
| 工程工具 | Node.js（本次核验使用 v24.21.0）+ Windows PowerShell 脚本；无根目录 npm 工程、无 GitHub Actions 工作流 |

**客户端单向依赖**（只能向下依赖）：

```text
pages → blocks / components → services → utils/api → cloudfunctions/gateway
                  ↘ store ↗
```

**云端请求管道**：`index.js → router.dispatch → context → logger → ratelimit（按需）→ auth（按需）→ validate（按需）→ handler → 统一响应信封`。所有请求都打到 `gateway`，用 `action` 字段路由；是否登录、是否要求已认证、参数 schema、是否限流都声明在 `router.js` 的路由表里。

<!-- Experimental: Mermaid 渲染依赖 GitHub 或本地 Markdown 预览器；如无法渲染，以本文的文字分层说明与 docs/report/DESIGN.md 为准。 -->
```mermaid
graph TD
    P["pages（16 页）"] --> B["blocks / components / custom-tab-bar"]
    P --> S["services（6 个领域服务）"]
    P -. 读取 .-> ST["store（全局状态）"]
    S --> API["utils/api.js（唯一云调用入口）"]
    API --> GW["云函数 gateway（39 个 action）"]
    GW --> MW["middleware：context / logger / ratelimit / auth / validate"]
    MW --> ACT["actions：user / activity / msg / geo / chat / admin"]
    ACT --> DB["云开发数据库（11 个集合）"]
    ACT --> EXT["高德 Web 服务 / SMTP / 订阅消息 / 内容安全"]
```

关键设计取舍：

- **单入口云函数**：全站只有一个 `gateway`，只付一次冷启动代价，鉴权 / 校验 / 错误信封集中在一处。
- **声明式路由**：`auth`、`schema`、`rate` 是路由表字段，可被测试与接口文档生成器直接消费；`schema` 是有序数组，顺序即报错优先级。
- **`auth` 五档**：`none` / `openid` / `user` / `verified` / `admin`，其中 `openid` 只校验身份、不建档，与 `user` 刻意分开。
- **单一事实源**：集合 / 字段 / 索引声明在 `lib/schema.js`，设计 token 由 `_tools/gen-tokens.js` 生成，错误码在 `errors.js` 与 `utils/error.js` 对账。

---

## 目录结构

```text
.
├── miniprogram-1/                     # 微信开发者工具导入这个目录
│   ├── app.js / app.json / app.wxss   # 云初始化、16 页路由、全局兜底；app.wxss 仅 @import
│   ├── config.js                      # CLOUD_ENV / APPID / VERSION / 8 类玩法
│   ├── styles/                        # tokens.wxss（生成）/ base.wxss / components.wxss
│   ├── blocks/                        # 7 个内容块组件
│   ├── components/                    # navigation-bar / privacy-popup
│   ├── custom-tab-bar/                # 自定义 tabBar（4 个 tab）
│   ├── services/                      # 6 个领域服务 + _invoke.js
│   ├── store/                         # 极简响应式状态（零依赖）
│   ├── utils/                         # api / error / insets / share / util / platform-color
│   ├── pages/                         # 16 个页面
│   ├── data/schools.js                # 242 所内置学校（本地静态）
│   ├── cloudfunctions/gateway/        # 单入口云函数：index/router/errors/middleware/actions/lib
│   ├── _tools/                        # check-services.js / check-studentno.js
│   └── 开发文档.md                    # 课程报告素材（部分章节为早期 UI 版本，见局限）
├── docs/
│   ├── HANDOFF.md                     # 接手文档：状态 / 坑 / 剩余工作
│   ├── LEDGER-FULL.md                 # 完整台账（死路 / 已验证事实 / 时间线）
│   └── report/                        # 课程报告工程制品
│       ├── DATABASE.md                # 11 集合字段 / 索引 / ER / 迁移与兼容
│       ├── INTERFACE.md               # 39 个 action 接口表（脚本生成）
│       ├── USECASES.md                # 4 类角色 / 31 个用例
│       ├── TESTCASES.md               # 测试用例表
│       ├── DESIGN.md                  # 分层图 / 管道图 / 组件依赖图
│       ├── 青春有局-小组项目报告.pdf  # 47 页完整报告（docx 源在同目录）
│       ├── 第7-13题/                  # 体系结构 / 界面 / 详细设计 / 数据模型 / 单测 / 互评
│       ├── 汇报分包/                  # 4 人汇报总览、讲稿与分包 PDF
│       └── figs/ drawio/ 截图/         # 图表源文件与界面截图
├── _tools/                            # check-all / gwtest / unittest / db-* / migrate-db / gen-tokens / shots.ps1 等
├── _research/                         # 设计研究笔记（文字）
├── 需求调研/                          # 问卷原始资料
├── deploy-gateway.ps1                 # gateway 部署脚本（完整 deploy + 逐项 inc-deploy 补目录）
├── design-tokens.json                 # token 生成产物（DTCG 格式）
├── 交付说明.md                        # 交付内容与运行说明
└── 体验版二维码.png                   # 体验版二维码（非正式版）
```

> [!NOTE]
> 图片、PDF、docx 等课程报告素材占用仓库主要体积；`_research/apk/`、`_shots/` 等大体积/临时产物已被 `.gitignore` 忽略，不在仓库内。

---

## 安装与运行

### 环境要求

- **微信开发者工具**（含云开发能力）与一个可用的**云开发环境**
- **Node.js**：用于本地校验脚本与工具链（本次快照实测 Node.js v24.21.0）
- **PowerShell**：仓库的部署 / 校验 / 截图脚本面向 Windows（脚本内使用中文，`.ps1` 文件请保持 UTF-8 with BOM）
- 可选：用于教育邮箱认证的 **SMTP 账号 / 授权码**；用于附近与地图能力的**高德 Web 服务 Key**

### 1. 导入小程序

用微信开发者工具导入 **`miniprogram-1/`**（不是仓库根目录）。`miniprogram-1/project.config.json` 的 `cloudfunctionRoot` 为 `cloudfunctions/`。

> [!CAUTION]
> 仓库中的 `APPID`（`wxeabbdc7f0a798380`）与云环境 `cloud1-d6gsbkl7h65486073` 是课程项目的**公开标识**，不是密钥；但你通常没有该环境的权限。请替换成**你自己的 AppID 与云环境**，否则无法连接云资源。

### 2. 替换为自己的 AppID 与云环境

编辑 `miniprogram-1/config.js`：

```js
const config = {
  CLOUD_ENV: '<YOUR_CLOUD_ENV_ID>',
  APPID: '<YOUR_APPID>',
  VERSION: '1.16.0',
  // ...
}
```

同时把 `miniprogram-1/project.config.json` 的 `appid` 改成你的 AppID，并在开发者工具中开通云开发、选择对应环境。`app.js` 中 `wx.cloud.init` 会显式传入 `appid`（多端应用模式下不传会报 `-601002`）。

### 3. 初始化云数据库

按 [`docs/report/DATABASE.md`](docs/report/DATABASE.md) 创建 **11 个集合**与所需索引；集合名、字段与索引的单一事实源是 `miniprogram-1/cloudfunctions/gateway/lib/schema.js`。

- 云开发是文档型数据库，没有 DDL / 物理外键；`schema.js` 是声明式约定，不变量靠事务与业务校验维护。
- 新代码对部分集合有 `withColl` / `onceColl` 懒建兜底（如 `activity_participants`、`verifications`），但**仍建议按 DATABASE.md 预建集合与索引**。
- 若沿用旧版（10 集合、内嵌数组 / 快照）数据，请先阅读 DATABASE.md §5 并**先迁移再部署新网关**。迁移脚本在 `_tools/migrate-db.js`：

```bash
# 离线演练（依赖 _tools/gwtest/node_modules 内存桩，见「测试与验证」）
node _tools/migrate-db.js --mock --seed _tools/migrate-seed-example.json --dry-run

# 连接真实云环境：默认只读，核对计划后再 --apply；执行前请备份
node _tools/migrate-db.js --dry-run --env <YOUR_CLOUD_ENV_ID>
node _tools/migrate-db.js --apply   --env <YOUR_CLOUD_ENV_ID>
```

> 不带 `--apply` 一律只读；真实迁移需要能在本机 `require('wx-server-sdk')` 并配置云环境凭据。

### 4. 配置云端凭据

凭据不要写进仓库。取值范围与优先级为：**云函数环境变量 > 同目录 `config.local.js` > 空值**（空值时对应功能优雅降级）。

推荐直接在「云开发控制台 → 云函数 → `gateway` → 配置 → 环境变量」中设置：

| 变量 | 用途 | 留空时 |
|---|---|---|
| `SMTP_USER` / `SMTP_PASS` | SMTP 登录账号 / 授权码（不是邮箱登录密码） | 教育邮箱认证入口隐藏（`NO_SMTP`） |
| `SMTP_FROM` | 收件人看到的发件地址（可选，留空 = `SMTP_USER`） | 使用登录账号 |
| `SMTP_REPLY_TO` | 可选回信地址 | 不设置 Reply-To |
| `ADMIN_PASSCODE` | 「我的 → 管理中心」口令自助激活管理员 | 口令激活关闭（`NO_PASSCODE`） |
| `AMAP_KEY` | 高德 **Web 服务** Key（不是小程序 Key） | 定位类 action 报 `NO_AMAP_KEY` |

也可以复制模板到 `config.local.js`（该文件已被 `.gitignore` 忽略）：

```bash
cp miniprogram-1/cloudfunctions/gateway/config.local.example.js \
   miniprogram-1/cloudfunctions/gateway/config.local.js
```

然后填入自己的值（示例占位，不是真实凭据）：

```js
module.exports = {
  SMTP_USER: '<YOUR_SMTP_USER>',
  SMTP_PASS: '<YOUR_SMTP_PASS>',
  ADMIN_PASSCODE: '<YOUR_ADMIN_PASSCODE>',
  AMAP_KEY: '<YOUR_AMAP_KEY>'
}
```

> [!WARNING]
> `config.local.js` 不会进版本控制；若使用它而不是环境变量，部署时必须确保它随 `gateway` 上传，否则线上取到空值。**更推荐使用云函数环境变量**，可避免把凭据文件带进部署包。

其他云端开关在 `miniprogram-1/cloudfunctions/gateway/config.js`：`AUTO_VERIFY: false`（默认真实核验）、`EDU_AUTO_PASS: true`、`EDU_SCHOOL_MAIL`（学校 → 可用教育邮箱域名表）、`ADMINS: []`（管理员白名单，也可通过口令激活写入 `admins` 集合）。其中 `EDU_AUTO_PASS: true` 意味着邮箱验证码通过即自动认证通过，详见[已知局限与路线图](#已知局限与路线图)。

### 5. 部署云函数 `gateway`

`gateway` 依赖 `wx-server-sdk` 与 `nodemailer`，需要在云端安装依赖（开发者工具「上传并部署：云端安装依赖」，或脚本中的 `--remote-npm-install`）。

<details>
<summary><b>方式 A：仓库自带脚本 deploy-gateway.ps1（推荐先看说明）</b></summary>

脚本会先做一次完整 `deploy`（含云端安装依赖），再逐项 `inc-deploy` 补 `actions`、`lib`、`index.js`、`config.js`、`config.json`、`package.json`。脚本内 `cli.bat` 路径与默认 `-Project` 为作者本机路径，**换机器必须传 `-Project`**（必要时修改 `$cli` 路径）：

```powershell
# Windows PowerShell 5.1
& .\deploy-gateway.ps1 -Project "<你的项目绝对路径>\miniprogram-1" -EnvId "<YOUR_CLOUD_ENV_ID>"

# 或 PowerShell 7
pwsh -File .\deploy-gateway.ps1 -Project "<你的项目绝对路径>\miniprogram-1" -EnvId "<YOUR_CLOUD_ENV_ID>"
```

脚本注释说明：完整部署已用 `cloud functions download` 拉回云端包核对过能保留 `actions/`、`lib/` 子目录；末尾的逐项 `inc-deploy` 是幂等冗余保险。脚本的逐项列表**不含 `middleware` 与 `config.local.js`**，且每次 `inc-deploy` 之间等待 8 秒以避开「函数正在更新中」。

</details>

<details>
<summary><b>方式 B：开发者工具「上传并部署：云端安装依赖」</b></summary>

在微信开发者工具中右键 `miniprogram-1/cloudfunctions/gateway` → 「上传并部署：云端安装依赖」。这是最简单的首次部署方式。部署完成后用开发者工具或真机验证 `login` 等读接口是否正常；若线上报 `Cannot find module`，请使用方式 C 逐项补推子目录。

</details>

<details>
<summary><b>方式 C：逐个子目录 inc-deploy（历史事故后的稳妥路径）</b></summary>

旧版 `cloudfunctions/gateway/README.md` 与仓库早期 README 记录过一次事故：**在 Windows 上用 `cli cloud functions deploy` 完整部署时，子目录文件被上传成带反斜杠的单个文件名**（例如 `actions\user.js`），线上随后报 `Cannot find module './actions/user'`，因此要求逐个子目录 `inc-deploy`。`deploy-gateway.ps1` 的注释则称后续实测完整部署已能保留子目录，两处口径不一致；若你遇到模块找不到或目录缺失，请按下面方式逐项推送（函数需已存在）：

```powershell
$cli   = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$p     = '<你的项目绝对路径>\miniprogram-1'
$envId = '<YOUR_CLOUD_ENV_ID>'

foreach ($f in 'index.js', 'actions', 'lib', 'middleware', 'config.js', 'config.json', 'package.json') {
  & $cli cloud functions inc-deploy -e $envId -n gateway -f $f --project $p
  Start-Sleep -Seconds 8   # 连续快速调用可能撞上「函数正在更新中」
}
```

- 若使用 `config.local.js` 提供凭据，还需要把它随函数上传；若用环境变量则不需要。
- `inc-deploy` 偶发 `TencentCloud API error (code 10)`，隔几秒重试通常成功。
- 不要用 `cloud functions download` 判断线上目录是否正常：它可能在 Windows 上把带反斜杠的名字还原成正常路径，看起来完全正确。要确认真实结构，可临时让云函数读取 `/var/user` 目录打回结果。

</details>

### 6. 打开调试

在微信开发者工具中编译预览即可；首次数据为空时列表为空态，完成认证后即可发布 / 报名。常见首次运行问题：云环境 ID / AppID 没换成自己的、集合未创建、`gateway` 依赖未在云端安装、或未配置高德 / SMTP 导致对应功能降级。

---

## 使用指南

### 页面地图（16 页）

| 页面 | 路径 | 作用 |
|---|---|---|
| 组局广场（首页） | `pages/home/home` | tab 页；组局列表、筛选 / 搜索入口 |
| 附近组局 | `pages/nearby/nearby` | tab 页；地图、抽屉与拖动手势、定位与附近活动 |
| 圈子 | `pages/circles/circles` | tab 页；本校圈子、组局与圈友统计 |
| 我的 | `pages/me/me` | tab 页；个人资料、我的组局 / 消息 / 管理中心 / 帮助入口 |
| 发布组局 | `pages/publish/publish` | 选择 8 类玩法、填写标题 / 地点 / 时间 / 人数等（需已认证） |
| 选集合地点 | `pages/place-picker/place-picker` | 全屏地图 + 中心图钉选点并回填 |
| 组局详情 | `pages/detail/detail` | 详情、报名 / 退出 / 取消、分享、集合点与实时位置、群聊入口；仅本校可见的局返回锁定卡 |
| 校园认证 | `pages/verify/verify` | 认证入口与状态 |
| 认证表单 | `pages/verify-form/verify-form` | 教育邮箱验证码 / 学生证材料提交；学号与邮箱交叉校验提示 |
| 选择学校 | `pages/school-picker/school-picker` | 242 所内置学校本地搜索、支持输入自定义学校全称 |
| 编辑资料 | `pages/profile-edit/profile-edit` | 昵称、头像等资料编辑 |
| 消息通知 | `pages/messages/messages` | 站内消息列表、未读、点击查看完整内容 |
| 我的组局 | `pages/mylist/mylist` | 我发布的 / 我参与的组局 |
| 管理中心 | `pages/admin/admin` | 认证审核（查看资料 / 证件照）、封禁 / 解封、违规记录、下架组局 |
| 群聊 | `pages/chat/chat` | 组局群聊、轮询新消息、发送消息（走内容安全） |
| 活动物资收货地址 | `pages/address/address` | `wx.chooseAddress` 选择标准化收货地址，失败时提供手动填写兜底 |

### 界面截图（节选，来自课程报告素材）

<details>
<summary>展开查看：组局广场 / 附近地图 / 发布组局 / 管理端审核</summary>

| 组局广场 | 附近组局 |
|---|---|
| ![组局广场首页](docs/report/第7-13题/截图/01-组局广场-首页.jpg) | ![附近组局地图](docs/report/第7-13题/截图/02-附近组局-地图.jpg) |

| 发布组局 | 管理端 · 认证审核 |
|---|---|
| ![发布组局](docs/report/第7-13题/截图/04-发布组局.jpg) | ![管理端认证审核](docs/report/第7-13题/截图/09-管理端-认证审核.png) |

更多截图见 [`docs/report/第7-13题/截图/`](docs/report/第7-13题/截图/) 与 `docs/report/locationAPIs/`、`docs/report/chooseAddress/`。

</details>

### 主题与设计 token

设计 token 的**单一事实源**是 `_tools/gen-tokens.js` 的配置区，不要手改 `styles/tokens.wxss`：

```bash
node _tools/gen-tokens.js
# 生成：miniprogram-1/styles/tokens.wxss + design-tokens.json（DTCG 格式）
```

- 换强调色：改 `gen-tokens.js` 的 `ACCENT` 配置（light / dark / pressedLight / pressedDark）。
- 换玩法分类色：改 `CATEGORY`；页面里用 `class="cat-<key>"` 搭配 `var(--cat)` / `var(--cat-tint)`。
- `config.js` 中 8 类玩法的 `c1` / `c2` 是历史遗留字段，已不参与渲染。

---

## 数据模型

云开发数据库当前为 **11 个集合**（2026-12 规范化重构：10 → 11）。旧结构中的 `activities.participants[]`、`activities.owner` 快照、`users.verifications[]`、`chat.members/nick/avatar`、`chat_flags.nick` 已拆出或改为读时组装；`verifies` 集合不再读写。

| # | 集合 | 用途 | 主键 / 约定 |
|---:|---|---|---|
| 1 | `users` | 用户档案 + 认证扁平派生摘要 | `openid` |
| 2 | `activities` | 组局（不含内嵌参与者数组与 owner 快照） | 自动生成；保留 `ownerOpenid`、受控冗余 `count` |
| 3 | `activity_participants` | 报名关系（M:N 关联实体） | `_id = activityId + '_' + openid`，防重复报名 |
| 4 | `messages` | 站内通知中心 | 自动生成 |
| 5 | `schools` | 学校圈子 + 聚合计数（`users` / `acts` 为受控冗余） | 学校全称 |
| 6 | `chat` | 群聊消息（`roomId` / `from` / `text` / `createdAt`） | 自动生成 |
| 7 | `chat_bans` | 被禁言记录 | 被禁言者 openid |
| 8 | `chat_flags` | 群聊违规留痕 | 自动生成 |
| 9 | `verify_codes` | 教育邮箱验证码 | 自动生成 |
| 10 | `verifications` | 认证记录 / 审核队列 | `_id = openid + '_' + school`，同校 upsert |
| 11 | `admins` | 通过口令自助激活的管理员 | openid |

- 集合名 / 索引 / 字段约束的单一来源：`miniprogram-1/cloudfunctions/gateway/lib/schema.js`。
- 读模型组装：`lib/repo.js`（`activity_participants + users → owner / participants` 旧形状）；认证读写：`lib/user.js`。
- 响应契约在重构后保持不变（`owner` / `participants` / `members` / `nick` / 规则文案兼容），前端与 `services/` 不感知底层字段变化。
- 完整字段表、索引建议、迁移步骤与已知残留见 [`docs/report/DATABASE.md`](docs/report/DATABASE.md)。

---

## 接口参考

### 调用方式与响应信封

所有小程序请求都调用同一个云函数 `gateway`，用 `action` 区分操作：

```js
wx.cloud.callFunction({
  name: 'gateway',
  data: {
    action: 'list',
    type: '',
    keyword: '',
    scope: '',
    school: '',
    sort: 'soon',
    page: 0,
    pageSize: 0
  }
}).then((res) => {
  const r = (res && res.result) || {}
  if (r.ok === false) {
    const err = new Error(r.msg || '操作失败')
    err.code = r.code || -1
    throw err
  }
  return r.data || {}
})
```

| 结果 | 信封 |
|---|---|
| 成功 | `{ "ok": true, "data": { ... } }` |
| 失败 | `{ "ok": false, "code": "BAD_PARAM", "msg": "可读提示", "hint": "可选补充" }` |

页面一般不直接调用 `wx.cloud.callFunction`，而是通过 `services/` 领域服务（如 `require('../../services/activity')`，路径必须写全 `/index` 时同理）。`utils/api.js` 是客户端唯一的云调用封装，会把基础设施错误（如 `-601002`、`-502005`）翻译成用户可读文案。

### 业务模块与 action（共 39 个）

| 模块 | 数量 | action 清单 |
|---|---:|---|
| `user` | 8 | `login` `getProfile` `updateProfile` `reportSubs` `verifyOptions` `sendEduCode` `schoolCircles` `verify` |
| `activity` | 7 | `publish` `list` `detail` `join` `leave` `cancel` `mine` |
| `msg` | 4 | `myMessages` `unreadCount` `readMessages` `schoolStats` |
| `geo` | 4 | `geoCode` `regeo` `poiAround` `nearbyActs` |
| `chat` | 3 | `chatRoom` `chatPull` `chatSend` |
| `admin` | 13 | `adminMe` `adminActivate` `adminOverview` `adminVerifications` `adminFileUrl` `adminSubCheck` `adminReview` `adminActs` `adminCancelAct` `adminFlags` `adminBans` `adminBan` `adminUnban` |

> 完整入参、出参、错误码与频控见 [`docs/report/INTERFACE.md`](docs/report/INTERFACE.md)（由 `_tools/gen-report.js` 从 `router.js` / `actions/*.js` / `errors.js` 生成）。路由表在 `miniprogram-1/cloudfunctions/gateway/router.js`；其中一处注释仍写「38 个 action」，以实际登记为准（39 个，[`INTERFACE.md`](docs/report/INTERFACE.md) 的统计同为 39）。

### `auth` 五档

| 档位 | 行为 | 典型 action |
|---|---|---|
| `none` | 完全不碰身份 | `geoCode` `regeo` `poiAround` |
| `openid` | 必须有 openid，**不读也不建档** | `leave` `cancel` `chatPull` `updateProfile` `reportSubs` |
| `user` | 有 openid，并 `ensureUser()` → `ctx.user` | 大多数读接口 |
| `verified` | 在 `user` 之上要求已认证 | `publish` `join` |
| `admin` | 只校验管理员，不建档 → `ctx.isAdmin` | `admin` 模块中除 `adminMe` / `adminActivate`（走 `user`）外的 11 个接口 |

### 频控（15 个 action）

| 档 | 阈值 | 作用 action |
|---|---|---|
| `RATE.passcode` | 5 次 / 5 分钟，**global**（按 action 聚合） | `adminActivate` |
| `RATE.verify` | 10 次 / 分钟 | `verify` |
| `RATE.codeSend` | 3 次 / 分钟 | `sendEduCode` |
| `RATE.write` | 10 次 / 分钟 | `publish` `join` `leave` `cancel` `updateProfile` `reportSubs` `adminReview` `adminCancelAct` `adminBan` `adminUnban` |
| `RATE.chat` | 15 次 / 10 秒 | `chatSend` |
| `RATE.notify` | 5 次 / 分钟 | `adminSubCheck` |

读接口一律不限流（校园晚高峰刷列表是正常流量）。限流桶在**进程内存**中，多实例部署时实际阈值约为 `max × 实例数`，只适合挡脚本狂点，不适合精确计费。`adminActivate` 的口令不绑 openid，所以必须用 `global` 按 action 聚合，否则换号即可绕过。

### 错误码

`gateway/errors.js` 定义规范码分组（认证：`NO_AUTH` `NOT_VERIFIED` `NEED_SCHOOL`；权限：`LOCKED` `FORBIDDEN` `ADMIN_ONLY`；参数：`BAD_PARAM` `TOO_LONG` `BAD_ENUM`；资源：`NOT_FOUND` `GONE` `ALREADY_JOINED` `FULL`；频控：`TOO_FAST`；系统：`SERVER_ERROR` `UPSTREAM_FAIL` `DB_FAIL`）。为兼容在线前端，历史码（如 `NOT_ADMIN`、`NO_PERM`、`DUP_JOIN`、`ACT_CLOSED`、`TOO_FREQUENT`、`NO_AMAP_KEY` 等）**原样保留**，没有改名。新增错误码时须同步登记 `miniprogram-1/utils/error.js`，`miniprogram-1/_tools/check-services.js` 会做对账。

### 客户端服务层

`miniprogram-1/services/index.js` 导出 6 个领域服务：`user`、`activity`、`geo`、`message`、`chat`、`admin`。以 `services/activity.js` 为例，对外函数为：

| 函数 | 说明 |
|---|---|
| `listActivities(params)` | 广场 / 圈子列表（`scope='school'` 时带 `school`） |
| `getActivityDetail(id)` | 详情；仅本校可见的局返回 `locked: true` 遮罩卡，不抛错 |
| `publishActivity(params)` | 发布组局（含 `subs` 订阅授权） |
| `joinActivity(params)` / `leaveActivity(id)` | 报名 / 退出（服务端事务，满员自动成团） |
| `cancelActivity(params)` | 发布者取消自己的局 |
| `myActivities(params)` | `kind: 'publish' \| 'join'` 我的组局 |

### 运行时配置速查

| 配置 | 位置 | 默认 / 说明 |
|---|---|---|
| `AUTO_VERIFY` | 云端 `gateway/config.js` | `false` = 真实核验（教育邮箱验证码或证件 + 管理员审核）；`true` = 演示模式，提交即通过 |
| `EDU_AUTO_PASS` | 云端 `gateway/config.js` | `true` = 邮箱验证码通过即自动认证通过 |
| `EDU_SCHOOL_MAIL` | 云端 `gateway/config.js` | 学校全称 → 允许的教育邮箱域名列表；不在表内的学校只走证件 + 人工审核 |
| `ADMINS` | 云端 `gateway/config.js` | 管理员 openid 白名单，默认 `[]`；也可通过 `adminActivate` 口令写入 `admins` 集合 |
| `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` / `SMTP_REPLY_TO` / `ADMIN_PASSCODE` / `AMAP_KEY` | 云函数环境变量或 `config.local.js` | 见[安装与运行](#安装与运行)；空值优雅降级 |

---

## 测试与验证

仓库的质量门禁是本地脚本（**没有配置 CI 工作流**，所以 Tests 徽章为 `not configured`）。本次在仓库快照上（2027-01-02，Node.js v24.21.0）实跑结果如下：

| 检查 | 命令 | 结果 |
|---|---|---|
| 静态门禁（5 项 + 全部 JS 语法） | `pwsh -File _tools\check-all.ps1` | ✅ PASS（check-classes / check-wxif / check-wxml / check-services / check-studentno + `node --check` 73 个文件） |
| 核心纯函数单测 | `pwsh -File _tools\unittest\run.ps1` | ✅ 98 / 98 用例、265 条断言，失败 0 |
| 学号规则断言 | `node miniprogram-1\_tools\check-studentno.js` | ✅ 43 条断言全部通过（已包含在 check-all 中） |
| 限流单元测试 | `node _tools\gwtest\ratelimit.js` | ✅ 通过（8 组：滑动窗口 / 分桶 / global / shadow） |
| Schema 静态对账 | `node _tools\db-schema.js --check` | ✅ 通过（11 个集合） |
| 网关差分测试 | `pwsh -File _tools\gwtest\run.ps1` | ⚠️ **本次快照未能复跑**：缺 `wx-server-sdk` 内存桩（见下）；文档记录 178 / 178、不一致 0 |
| 路由表断言 | `node _tools\gwtest\routes.js` | ⚠️ 同缺内存桩，未能复跑；文档记录全部通过 |
| DB 迁移 / 新结构落库专项 | `node _tools\db-migrate-test.js`、`node _tools\db-redesign-test.js` | ⚠️ 同缺内存桩，未能复跑；HANDOFF 记录 48 个 action 响应一致、51 条断言 |
| 真云只读回归 49 条 + 写路径 e2e a–d | `_tools\gwtest\real-check.js`、`e2e-a~d.js` | ⏸️ 需要真实云环境、开发者工具模拟器与凭据，且会写入真实数据；HANDOFF（2026-12-31）标注**真云 e2e 未复跑** |
| 页面截图复核 | `pwsh -File _tools\shots.ps1 _shots\now` | ⏸️ 需要本机 `wechatide` 与开发者工具模拟器；脚本当前覆盖 12 个页面（4 tab + 8 流程页），须串行执行 |

> 若本机 `node` 不在 `check-all.ps1` 默认查找的路径（`C:\Program Files\nodejs\node.exe` 或 DSH 运行时路径），请追加 `-NodePath "<node.exe 路径>"`。

> [!IMPORTANT]
> **为什么差分测试在原始克隆上跑不起来**：`_tools/gwtest/run.ps1` 把 `NODE_PATH` 指向 `_tools/gwtest/node_modules`，`diff.js` / `routes.js` / `db-migrate-test.js` / `db-redesign-test.js` 依赖其中的内存版 `wx-server-sdk` 桩（`_tools/gwtest/node_modules/wx-server-sdk/index.js`）。该目录被 `.gitignore` 的 `node_modules/` 规则排除，**当前 GitHub 仓库快照中不存在**，直接运行会报 `Cannot find module 'wx-server-sdk'`。要复跑这些测试，需要从作者提供的完整交付包取得该桩目录（或按 `_tools/gwtest/` 的引用补齐），再运行上面的命令。差分测试是离线的（虚拟时钟 + 确定性随机 + 高德/nodemailer 打桩，不会真发邮件）。

**为什么静态门禁不可省**：这个项目多次出现「`node --check` 过、微信编译也过，但运行时是坏的、只有截图才发现」的事故 —— 典型的是**整块 `.i-*` 图标定义被覆盖，全 app 图标变成实心灰方块**。`check-all.ps1` 把可机械检查的盲区（class 定义、`wx:if` 邻接、事件绑定、组件路径、图标 mask、`--md-` 残留、services 对账、全部 JS 语法）收成一条命令；改动后先跑它，再考虑截图。

**截图复核注意事项**（来自仓库文档）：

- 一次只跑一个截图进程，**不要多进程并行驱动模拟器**（`currentPage` 守卫会失效，拍到别的页面）。
- 改了自定义组件的 wxml / wxss 后必须 `close_project_window` + `open_project_window` 硬重载；`simulator_refresh` 不会重编组件模板，否则非 tab 页可能渲染成空白。
- `_tools/shots.ps1` 与 `_tools/gwtest/real-check.js` 内含有作者本机路径 / `wechatide` 调用假设，换机器需要按本机环境调整。

<details>
<summary>展开查看：课程文档记录的测试设计（未在本次快照复跑）</summary>

- **差分测试**：`_tools/gwtest/` 把重构前的 `gateway` 冻结副本（`gwref/`）与当前代码放在同一个内存版 `wx-server-sdk` 上，喂同一份初始数据与同一串调用（178 个用例，覆盖 39 个 action、报错优先级、权限分支），逐用例比对响应与外呼（订阅消息 / 邮件 / 内容安全）。数据库重构后，最终落库快照 `@STORE` 默认不参与判分，加 `--db` 可显式纳入人工审查。
- **限流单测**：滑动窗口边界、窗口过期恢复、per-openid 分桶、global 聚合、shadow 只记不拦，共 8 组；不并入差分测试（限流是本轮有意新增行为）。
- **数据库专项**：schema 对账、旧网关（旧结构）vs 新网关（迁移后）等价、纯新代码落库并读回旧响应。仓库文档记录的实跑结果见 `docs/HANDOFF.md` §14.4 与 `docs/report/第7-13题/第11题-单元测试.md`。
- **真云 e2e**：`e2e-a/b/c/d.js` 覆盖 publish 真写库与事务、chatRoom 真建集合、chatSend 真调内容安全 API、cancel、限流生效；会写入真实数据，跑完将测试局 `cancel`（仍在测试号「我的组局」中留 cancelled 记录）。

</details>

---

## 课程项目与团队

这是一个**软件工程导论课程小组项目**（4 人小组）。仓库同时是课程作业的第 7–13 题交付与完整项目报告素材库。

### 团队成员与汇报分工

据 [`docs/report/汇报分包/00-汇报分工总览.md`](docs/report/汇报分包/00-汇报分工总览.md)：

| 成员 | 汇报 / 负责章节 |
|---|---|
| 韩春晓 | 项目概述、需求分析、总结 |
| 张颖 | 体系结构设计、系统界面实现 |
| 沈绍涵 | 详细设计、单元测试 |
| 廖袁琳 | 数据模型分析、系统测试 |

> 表中为汇报分包所载的分工；更细的组内分工与互评见 [`docs/report/组内分工参考包.md`](docs/report/组内分工参考包.md)、[`docs/report/第7-13题/`](docs/report/第7-13题/README.md)。

### 文档地图

| 想干什么 | 读哪个 |
|---|---|
| 接手这个项目 | [`docs/HANDOFF.md`](docs/HANDOFF.md)（状态 / 坑 / 剩余工作） |
| 查某个坑以前怎么解决 | [`docs/LEDGER-FULL.md`](docs/LEDGER-FULL.md)（按关键词搜） |
| 看当前数据模型 / 迁移 | [`docs/report/DATABASE.md`](docs/report/DATABASE.md) + `_tools/migrate-db.js` |
| 看接口 / 用例 / 测试设计 | [`INTERFACE.md`](docs/report/INTERFACE.md) / [`USECASES.md`](docs/report/USECASES.md) / [`TESTCASES.md`](docs/report/TESTCASES.md) |
| 写课程报告 / 做 PPT | [`miniprogram-1/开发文档.md`](miniprogram-1/开发文档.md) + [`docs/report/`](docs/report/) |
| 完整项目报告（47 页 PDF） | [`docs/report/青春有局-小组项目报告.pdf`](docs/report/青春有局-小组项目报告.pdf) |
| 汇报分包（4 人） | [`docs/report/汇报分包/`](docs/report/汇报分包/)（总览 + 4 份：封面 / 讲稿 / Q&A / 原文页） |
| 第 7–13 题作业交付 | [`docs/report/第7-13题/README.md`](docs/report/第7-13题/README.md) |
| 改 UI / 改架构前 | [`_research/DESIGN-SPEC.md`](_research/DESIGN-SPEC.md) / [`_research/ARCHITECTURE.md`](_research/ARCHITECTURE.md)（含「为什么不做某些事」） |

### 致谢

- 微信开发者工具与腾讯云开发（CloudBase）提供小程序运行与云函数 / 数据库能力。
- 高德开放平台提供 Web 服务地理编码、POI 与附近能力。
- `nodemailer` 用于教育邮箱验证码发信。
- 课程指导教师、参与需求调研与答辩的老师与同学，以及仓库 `_research/` 中参考的公开设计资料（Apple、Material 等）。

---

## 已知局限与路线图

### 现状与局限

- **未正式上线**：`1.16.0` 已上传体验版；正式版受个人主体不能做 UGC 类目限制，待主体变更后重新提交审核。仓库根目录二维码仅为体验版。
- **许可证未声明**：仓库无 `LICENSE`，GitHub 元数据 `license: null`；在作者补充许可证前，默认保留全部权利。
- **没有 CI**：`check-all`、单测、差分、DB 专项都是本地脚本；没有 GitHub Actions 自动门禁。
- **部分测试依赖未入库的内存桩**：`_tools/gwtest/node_modules/wx-server-sdk` 被 `.gitignore` 排除，原始克隆无法直接跑差分 / 路由 / DB 迁移测试（本次快照已实测失败）；需从完整交付包获取。
- **真云迁移与真云 e2e 状态需复核**：`HANDOFF.md` 顶部（2026-12-31）称已含数据库重构与真云迁移，§14.3/§14.4 又写「真云迁移未执行 / 真云 e2e 未复跑」，两处记录不一致；此外 AGENTS 记录真云 e2e 未复跑。沿用旧数据前请先备份、`dry-run`，并在自己的云环境核实。
- **文档数字有残留**：`docs/report/DESIGN.md` 仍写 14 页 / 38 action（快照：16 页 / 39 action）；`TESTCASES.md` §0 仍是 170 条旧快照（最新记录与第 11 题文档为 178 条）；`HANDOFF.md` 部分段落沿用 14 页说法；`miniprogram-1/开发文档.md` 约 1,431 行，其中 UI 设计系统章节为早期 Material Design 3 版本，与当前 Apple 系 token 代码不一致。**以代码、`app.json`、`router.js`、`DATABASE.md` 与最新记录为准。**
- **认证安全取舍**：`EDU_AUTO_PASS: true` 意味着能收验证码即自动通过，姓名 / 学号没有外部权威核对；`lib/studentno.js` 的学号校验只能挡住明显垃圾值，不能证明身份。正式上线前建议评估是否改为人工抽查或更强的校内规则表。
- **限流为进程内滑动窗口**：多实例部署时实际阈值约为 `max × 实例数`；需要精确限流时应落库或使用 Redis（当前刻意未做）。
- **真机 / 深色模式 / 交互链路**：仓库文档记录全部验证主要在 iPhone 模拟器上完成，安卓安全区、深色模式真视觉与点击链路仍有待真机复核（见 HANDOFF）。
- **历史提交隐私**：HANDOFF §13.4 提到作者本地旧提交历史可能含私人邮箱；本快照不含 `.git`，无法核验；若仓库将移交或公开历史，建议重写历史或重新初始化。

### 路线图

- [x] 客户端 16 页 + 单入口 `gateway` 39 个 action 迁移完成
- [x] 数据库规范化重构（10 → 11 集合）：`activity_participants` / `verifications` 落地，读时组装兼容旧响应
- [x] 2026-12 上传 `1.16.0` 体验版
- [x] 静态门禁、98 条纯函数单测、学号 43 条断言、schema 对账、限流单测在本次快照实跑通过
- [ ] 主体变更后重新提交正式版审核
- [ ] 把 `_tools/gwtest/node_modules` 内存桩纳入交付包或改为可安装依赖，使差分 / 路由 / DB 专项可在干净克隆上复跑
- [ ] 在真实云环境复核数据库迁移状态，并复跑真云只读回归与写路径 e2e
- [ ] 修正 `DESIGN.md`、`TESTCASES.md` 等文档中的旧数字与 `/var/user` 相关残留说明；重写 `开发文档.md` 的 UI 章节
- [ ] 由作者为仓库补充明确的 `LICENSE`（如 MIT），并同步更新 README 徽章与许可说明
- [ ] 真机复核安卓安全区 / 深色模式 / 点击链路，清理测试数据

---

## 贡献指南

这是一个课程项目，但欢迎 issue / PR 与教学交流。修改前请先读 [`docs/HANDOFF.md`](docs/HANDOFF.md)、[`docs/LEDGER-FULL.md`](docs/LEDGER-FULL.md) 与 [`_research/ARCHITECTURE.md`](_research/ARCHITECTURE.md)。

**开发约束（违反会导致线上事故或结构失衡）**

1. **保持单向依赖**：`pages → blocks / components → services → utils/api → 云函数`；页面不直接写 `wx.cloud.callFunction`，不绕过 `services`。
2. **新增 action 三处同步**：在 `actions/*.js` 写业务 → 在 `router.js` 登记 `auth` / `schema` / `rate` → 在 `services/` 加包装；新错误码同步登记 `miniprogram-1/utils/error.js`（`check-services.js` 会对账）。
3. **`schema` 顺序即报错优先级**，修改时保持与前端文案 / 测试一致；不要随手改历史错误码。
4. **`auth` 五档不要合并**：`openid` 与 `user` 分开是为了避免给只读 openid 的路径凭空增加建档写库。
5. **UI 改动**：先读 `_research/DESIGN-SPEC.md` 与 `_research/PAGE-PLAN.md`；样式不写 `--md-*`（v4 token 之外无兼容桥）；token 由 `_tools/gen-tokens.js` 生成，不手改 `tokens.wxss`；WXS 仅用 ES5 子集（无 `Number` / `parseInt` / `Math` / `new Date`）。
6. **组件与调试**：改自定义组件的 wxml / wxss 后硬重载（`close_project_window` + `open_project_window`）；截图串行；`require` 目录必须写全 `/index`（`store` / `services` 同理）。
7. **安全**：不要提交 `config.local.js`、SMTP 授权码、管理员口令、高德 Key 或任何真实凭据；提交前检查 `.gitignore` 与 diff。

**提交前本地校验**

```powershell
pwsh -File _tools\check-all.ps1          # 静态门禁（5 项 + 全部 JS 语法）
pwsh -File _tools\unittest\run.ps1       # 纯函数单测 98 条
node _tools\db-schema.js --check         # schema 对账
node _tools\gwtest\ratelimit.js          # 限流单测
# 若已补齐 _tools/gwtest/node_modules 内存桩：
pwsh -File _tools\gwtest\run.ps1         # 差分 178 条
node _tools\gwtest\routes.js             # 路由断言
```

> [!NOTE]
> 仓库尚未声明许可证；在许可证明确之前，外部贡献的授权方式请先与仓库作者确认。

---

## 许可证

**未声明 / To be confirmed（TBC）**：本仓库根目录没有 `LICENSE`、`LICENCE` 或 `COPYING` 文件，GitHub 仓库元数据中的 `license` 为 `null`。因此不能按任何开源许可证使用、复制、分发或商用这些代码与文档；版权归作者及课程小组成员所有。若课程要求或作者希望开源，请由权利人添加 `LICENSE`（例如 MIT）并更新本节与徽章（`License-not declared (TBC)` 应改为实际许可证）。

---

<div align="center">
  <sub>青春有局 · 软件工程导论课程小组项目 · 2026</sub>
</div>
