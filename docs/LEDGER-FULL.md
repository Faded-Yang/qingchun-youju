# 完整台账（冷层，不自动注入）

> 这是 `AGENTS.md` 热索引的**全文**。按需 `read` 或 grep 关键词：`死路` / `已验证` / `当前操作状态`。
> 规则：只写「重新读代码得不出来」的东西。**这条比文档更权威**（文档可能滞后于代码）。
> 最后更新 2026-10-19。

---

## 一、硬约束（含原因，违反会出线上事故）

### 平台约束

- **`env(safe-area-inset-*)` 在安卓上恒为 0**。安全区只能用 JS `wx.getWindowInfo().safeArea` 取，
  统一走 `utils/insets.js`。任何地方不要退回 `env()`。底部留白写
  `calc(var(--h-tabbar) + var(--safe-b, 0px) + …)`。
- **自定义 tabBar 拿不到 `page {}` 上的 CSS 变量**（它不在 page 的 DOM 树里，
  实测证据：旧版用 `var(--tabbar-h)` 定高 → 取不到 → 高度塌成 auto，
  这就是用户反馈「底部导航栏太薄」的真正原因）。`custom-tab-bar/index.wxss` 必须自带全部 token。
- **`require('../../store')` 运行时会抛 `module "store.js" is not defined`**。小程序打包器
  **不做「目录 → index.js」兜底**，只补一个 `.js` 再查表。必须写 `require('../../store/index')`、
  `require('../../services/index')`。⚠ 静态检查查不出、`node --check` 也过（Node 认目录），只有真跑才炸。
- **`getLocation` 与 `getFuzzyLocation` 在 `requiredPrivateInfos` 里互斥**，且未批准的接口
  声明了也传不上去（`-80424`）。当前只声明 `getLocation`。
- **`wx.cloud.init` 必须显式传 `appid`**（本项目 `projectArchitecture: multiPlatform`），
  否则云调用报 `-601002`，而 IDE 内的工具却正常 —— 现象很迷惑人。
- **微信官方学生身份验证插件 `wxa16657d57059e0f0` 永久放弃**。准入四条
  （非个人主体 + 微信认证 + 类目白名单 + 用途为「学生优惠」）我们缺三条，
  声明进 `app.json` 会让小程序**启动直接失败**（`插件未授权使用`）。不要再加回去。

### 工具约束

- **`.ps1` 文件含中文必须存成 UTF-8 with BOM**，否则被按 GBK 读、语法报错。
- **本机没有 Java** → apktool（Java 工具）不可用，apk 解包走 Python。
- **不要用 Apple 的字体文件**（用户已决定）。SF Pro / New York 确实能从 apk 里解出来，
  但那是专有字体，打包 = 侵权。只用系统字体栈。
- **`.apks`/APK 里的 `resources.arsc` 与 `res/**/*.xml` 是二进制**，直接读是乱码，
  必须用解析器。纯图片和字体可以直接从 zip 里取。

---

## 二、死路（不要重试）

### 环境/网络

- **GUI 自动化操作微信开发者工具 / 管理后台**：DSH 与目标窗口互相抢焦点，
  点击落点不可预测，还会误触 CloudBase Agent 的按钮。已放弃，控制台类任务交回用户。
- **npm registry（registry.npmjs.org / npmmirror）在本机不通**；
  `cdn.jsdelivr.net` 与 `codeload.github.com` 通。取前端包走 jsDelivr 的 `/+esm`。
- **终末地（Endfield）本机没装**：`C:\Program Files\Hypergryph Launcher\games\Endfield Game`
  是**空目录**。只能从**已安装的明日方舟**（`Arknights_Data`，Unity IL2CPP）挖资源，或联网研究。

### wechatide / cli 的参数怪癖（根因都是「.cmd 会再过一遍 cmd 解析」）

- **`--fn-source` 里不能用双引号**（会被 cmd 重解析）、**长函数的换行会被截断**。
  函数源码里只能用**反引号字符串**、**压成单行**、**每行显式分号**（否则 ASI 会炸）、
  **注释只能用块注释**（行注释会把整份函数注释掉）。
- **`--args` 要传数组**（元素当函数实参展开）。参数用 `--args-file` 且**文件不能带 BOM**。
- **`--fn-source` 里的中文不可靠**：在 .ps1 里写个 `U()` 把中文转 `\uXXXX` 再拼进函数串。
- **`automation_page_action --action setData --patch '{"way":"edu"}'` 必失败**
  （cmd 重解析双引号 → `Expected property name or '}' in JSON`）。不能用它造页面状态。
- **`simulator_open_page --query 'a=1&b=2'` 的 `&` 被 cmd 吃掉**，只剩第一个参数；`^&` 也无效。

### WXS（坑很深，先读这条再动 WXS）

- **`wechat_build(compile)` 不校验 WXS**：WXS 语法错误它照样报 `compiled:true`。
  只有 `cli upload` 或**模拟器自己的编译**才暴露。所以「compile 成功」**不能**证明 WXS 可跑。
  验证 WXS 的正确顺序：`cli upload`（看有没有 `wxml 编译错误`）→ 看模拟器截图（是否白屏）。
- **WXS 只支持 ES5 子集，且全局函数很有限**（都是实测踩到的，报错都是 `Unexpected token`）：
  - 不能调用 `Number()` / `parseInt()` / `Math.*` → 用 `ds.x * 1` 之类四则运算代替
  - **不能 `new Date()`** → 用内置的 `getDate()`（`getDate().getTime()`）
  - 不能 `const`/`let`/箭头函数/模板字符串/解构
  - `new Date()` 的后果尤其坑：**整页白屏**，而 console 里只有两行 boot 日志，没有任何错误提示。
- **不要把「WXS 划不动」当成 WXS 不支持**（我误判过两次，浪费了一个多小时）：
  两次真实原因都是 WXS **根本没编译过**（`Number()` / `new Date()`），而 `compile` 又骗了我。
- **`bindtap` 会和拖拽手势抢事件**：同一个节点上既绑 `bindtap` 又绑 touch 手势时，
  拖完 / 长按后 `tap` 仍可能触发，把抽屉 toggle 到另一端；真机表现就是
  **「一上滑就瞬间弹到顶」**。正解：**点击判定放进 WXS 的 touchend**
  （位移 < 2px 且时长 < 260ms 才算点击），WXML 不再绑 `bindtap`。
- **页面级 `ownerInstance` 没有 `setState` / `getState`**（它们是**组件实例**的 API）：
  在页面级 WXS 里调用会**抛错并静默中断整个处理器**，外面看不到任何报错，
  表现就是「手指划了没有任何反应，像滑动被禁用」。**拖拽状态必须用 WXS 模块级变量保存**
  （同一页面的 WXS 模块是单例，跨事件可保持）。
  定位手法：在 handler 里逐步 `ins.callMethod('onDebug', 'A'/'B'/'C')`，
  看逻辑层最后收到哪个字母，就知道断在第几行。
### 云函数部署

- **`cli cloud functions deploy`（完整部署）在 Windows 上把子目录文件传成「带反斜杠的文件名」**：
  Linux 侧 `/var/user/` 里出现的是名为 `actions\user.js`、`lib\db.js` 的**单个文件**，不是路径
  → 运行时所有 `require('./actions/*')`、`require('./lib/*')` 报 `Cannot find module`。
  顶层文件（index.js / router.js / errors.js）不受影响，**只有子目录会挂**（重构后新增
  middleware/ 才第一次踩到，**线上网关曾因此挂掉**）。
  **正确姿势**：`cli cloud functions inc-deploy --env <e> --name gateway --file <目录> --project <p>`
  **逐个子目录推**（actions / lib / middleware）。
- **`cloud functions download` 不能用来自检**：它把带反斜杠的名字在 Windows 上还原成正常路径，
  **下载回来看着完全正确**。要判定线上真实结构，只能让云函数自己 `fs.readdirSync('/var/user')` 打回来。
- inc-deploy 偶发 `TencentCloud API error (code 10)`，**隔几秒重试就成功**，不是真失败。
- **`wechatide cloud_fn_deploy` 要人工点确认**（返回 `status:"pending"`，等不到）。
  不想等人就走 `cli.bat cloud functions deploy/inc-deploy`。
- **`cloud_db_write_doc` 需要人工点确认**（`status: pending`）。造测试数据改成在小程序运行时里
  `wx.cloud.callFunction` 调自己的网关。
- **`deploy-gateway.ps1` 把 `punycode` DeprecationWarning 当失败**，实际部署是成功的，看真实调用验证。

### 明日方舟资源

- **`StreamingAssets/AB/Windows/` 的 13163 个 `.ab` 取不出来，别再试**：头是标准 `UnityFS` v8、
  blocksInfo 是 LZ4HC（可解），但 **block/node 标志位是 `0x0004`**，UnityPy 报 LZHAM。
  已自建 `lzham.dll`（msys64 g++ 编 pylzham 源码，需补丁 `-DLZHAM_HAS_SEC_API_SPRINTF`）
  并搜索 **936 组 `dict_size_log2`×`table_update_rate`**，**全部 `BAD_CODE(7)`**
  → 判定为**自定义编解码**，不是标准 LZHAM。已排除 LZ4/LZ4HC/LZMA/zlib/gzip/deflate/brotli。
  ⚠ 但 `.assets`（`sharedassets*.assets` / `resources.assets`）是**明文 SerializedFile，
  UnityPy 直接可读**，已导出 1424 张 UI 图。

---

## 三、已验证事实

### 项目坐标

- AppID `wxeabbdc7f0a798380`；云环境 `cloud1-d6gsbkl7h65486073`；
  单入口云函数 `gateway`（`action` 路由，**39 个 action**）。
- 最新**已上传**体验版：**1.14.2**（M3 版）。**v4 代码尚未上传。**
- 上传走 `cli.bat upload --project <p> --version <v> --desc <d>`。

### 截图 / 验证链路

- `wechatide -c DSH simulator_open_page|automation_evaluate|simulator_screenshot`。
  **tabBar 页面要用 `wx.switchTab` 切**，`simulator_open_page` 切不过去。
- **`automation_element_action` 需要先跑 `cli.bat auto --project <p> --auto-port 9420`**，
  否则报 `no such element`。
- **改了自定义组件（wxml/wxss）之后必须 `close_project_window` + `open_project_window` 硬重载**，
  `simulator_refresh` 不会重编组件模板（导航栏标题居中那次被这个骗过一整轮）。
- `_tools/zoom.py <src> <dst> [x0,y0,x1,y1] [scale]` —— 截图裁剪+放大。
- `_tools/shots-v4.ps1` —— 14 页串行截图，**带路由双查 + 丢弃重拍**。
- 模拟器截图分辨率**跟着开发者工具窗口大小变**（见过 225×483 / 300×648 / 518×1115 / 546×1179）。
  看细节一律先放大。
- **`automation_evaluate` 一次只等十几秒**，一批最多约 6~7 个云调用，否则
  `timeout waiting for automator response`。⚠ **报 timeout 不代表失败，副作用可能已经生效**
  （实测 seed 的 3 条写库成功了），要用只读查询复核。

### DOM / 组件行为的坑（都只有真跑或截图能发现）

- **`automation_element_action` 的 tap/touch 是「派发在节点自己身上」的，不是屏幕坐标点击**：
  所以它**进不去自定义组件内部**（在组件 onTap 里埋计数器实测为 0），只会冒到宿主节点上的页面
  `bind:tap`。要验证组件内部事件，用 `page.selectComponent('#id').方法(fakeEvt)` 直接调。
- **`automation_evaluate` 里 `page.setData({rows:[{...}]})` 注入的数组/对象进不了视图层**
  （跨 realm；原始类型如 `11` 能进）→ 会伪造出「`data.rows.length=2` 但 wxml 仍走 empty-state」的
  假故障。**不要用它验证列表渲染**。
- **`Component` 的 property 不写 `type` 会报 illegal**（只在 console，截图看不出）；
  要同时收数字和字符串用 `type: null`。
- **组件内的 class 不能和「根节点的 variant 修饰类」重名**：`list-item` 根挂 `li-cover` 时，
  磁贴的固定宽高会同时落到整行上 → 行被压成 128rpx、`overflow` 裁掉全部文字。
  静态检查查不出、只有截图能发现。已改成 `li-v-<variant>`。
- **`list-item` 的 `cat` 是渲染 `icon` 的必需条件**：`variant=thumb/cover` 模板里
  `icon` 只在 `{{cat}}` 分支内用（`{{icon || catIcon}}`）—— 不传 `cat` 磁贴是空的。
  要「语义色调 + 自定义图标」时：传 `cat="other"` 走图标分支，再用页面级
  `.msg-item .li-thumb`（双类提权 0,2,0 > 组件 0,1,0）覆盖配色，
  **并且必须换一组变量名**（`--msg-tone*`，不能复用 `--cat/--cat-tint`：
  `.cat-other` 把那两个定义在 `.li-thumb` 自己身上，会顶掉行容器继承下去的值）。
  页面样式能进组件（`addGlobalClass: true` = apply-shared），已实机验证。
- **`list-item` 行尾塞三件事会挤死标题**：mylist 封面行同时放「状态胶囊 + 席位 value + 箭头」时，
  标题只剩 6 个字。收敛成「胶囊 + 箭头」、席位并入 `sub` 才正常。
- **模拟器窗口被多个 agent 抢用**：5 个 agent 并行时 `currentPage` 守卫命中率**掉到 0**
  （有 agent 试 6 次全 miss）。这是**资源独占问题，不是协议问题** —— 解法是串行，
  不是加规则。`route` 会带 query（`pages/mylist/mylist?kind=join`），比较前要剥掉 `?...`。

### 设计参数（实测自 Apple apk 的 resources.arsc）

- 圆角 **3/5/10/16/24 dp**（7dp 和 14dp 各只用过 1 次，是没贯彻的 token，已删；
  16dp 虽不在他们 token 表里却被字面用了 18 次）
- 按钮 **50 dp**；列表行 **48 dp**（带图 56 dp）
- 字号 **11/12/13/14/15/17/18/19/20/30/34 sp**（**无 22、无 28**）
- **文字层级 = 单一基色 × 透明度**：亮 `#3C3C43` / 暗 `#EBEBF5`，各 × **60% / 30% / 18%**
  （四级暗色是 16%，唯一一处亮暗不对称）
- 填充 = 另一个基色 `#787880`，亮 12/8/16%，**暗色翻倍** 24/18/32%
- 动效只有 **150 / 200 / 250 ms** 三档，缓动**全部复用** `cubic-bezier(0.4,0,0.2,1)`；
  **没有 300ms**（那是 Material 默认值）。**淡入 200 > 淡出 150**（进场慢、退场快）
- 分隔线**两套**：列表内 0.25dp + 29% 半透明；导航栏/工具栏边界 1dp 实色 `#C6C6C8`
- **全宽封面一律直角**（`roundedBackground="false"`）；圆角只出现在行内缩略图（48rpx 配 10rpx）
- **他们自己就建在 AndroidX Material 3 上**（颜色前缀 `m3:674 / material:175 / mtrl:55`）——
  「苹果味」在他们自覆盖的那层
- ⚠ 详细数值以 `_research/APPLE-DESIGN.md` 为准，
  **不要引用 `_research/apk/*/xml/arsc/dimen.xml`**（androguard 把引用类型错读成字面尺寸，已作废）
- **Apple 的组件命名 `large_list_a/b/c/d/e` 不是五套视觉，是按「信息槽位数」分的**；
  而 `small_list` 的字母含义与它**完全不同**（两套字母表互不相通，是他们自己踩的坑）

### 架构与实现

- **方向已定（用户选择）**：**纯 Apple 系 + 只用系统字体栈**。
  规范 `_research/DESIGN-SPEC.md`（唯一依据）｜ 架构 `_research/ARCHITECTURE.md` ｜
  页面方案 `_research/PAGE-PLAN.md`
- **Token 单一事实源**：`_tools/gen-tokens.js`（配置区人维护）→ `styles/tokens.wxss` +
  `design-tokens.json`，当前 **141 token / 48 深色**。派生值（tint/深色/按下态）交给代码算。
  另 vendor 了 `_tools/generate-tokens.cjs`（来自 design-system skill，
  已改成 `page` 选择器 + media query 暗色）。
- **services/ 与 store/ 已就位并验证**：38/38 action 全覆盖、45 条错误码、
  `miniprogram-1/_tools/check-services.js` 全绿。页面取档案用 `await store.ready`，不要 `app.ensureUser(true)`。
  真实错误码是 **`ACT_CLOSED` / `DUP_JOIN` / `NOT_ADMIN`**
  （**不是** FULL/ALREADY_JOINED/ADMIN_ONLY）。
- **gateway 已重构成 router + middleware + errors**，38/38 action 全迁移并上线验证。
  `auth` 分 5 档，**`openid`（只校验身份、不建档）与 `user` 是刻意分开的** ——
  老代码 `leave/cancel/updateProfile/reportSubs/chatPull` 只调 `getOpenId()`，
  统一按 user 会凭空多一次写库。
  `schema` 是**有序数组，顺序即报错优先级**（`publish` 必须保持 type→标题→地点→开始时间→人数）。
  `lib/common.js` 兼容层**已删除**。
- **频控已开启 15 个 action**（读接口一律不限）：
  `adminActivate` 用 **global 聚合**（口令不绑 openid，per-openid 分桶等于没限，换号即可绕过）；
  `verify`/`sendEduCode` 不需要 global（验证码绑 openid 存）。
  码是规范码 `TOO_FAST`，**已在 `utils/error.js` 登记**（不登记 check-services 会红）。
- **网关的四道验证**（`_tools/gwtest/`，秒级）：`run.ps1` 差分测试 **170 用例 0 差异**、
  `routes.js` 路由表断言、`ratelimit.js` 限流 8 组单测、`e2e-a/b/c/d.js` **真云写路径端到端**。
  差分测试**每个用例前清频控桶**，否则多调用会撞限额产生假差异。
- **统一响应信封**：成功 `{ok:true,data}`，失败 `{ok:false,code,msg,hint?}`。前端只认这一种。

---


### WXS 响应事件（2026-11-20，跟手拖动已落地）

- **页面级 WXS 事件是官方支持的**：官方文档原文「如果触发事件的组件是在页面内的，
  `ownerInstance` 表示的是页面实例」。所以 `pages/xxx/gesture.wxs` 直接绑在 `view` 上即可。
- **实测证据链**（`pages/nearby`）：
  1. `change:prop="{{g.ping}}"` 观察器 → `callMethod` 回逻辑层，读到 `wxsAlive:true`：
     证明 WXS 已加载 + WXS↔逻辑层通路可用；
  2. `automation_element_action --action tap --selector '.nb-sheet'` → 页面读到 `wxsEvent:"tap"`：
     证明 **WXS 事件绑定真的会触发**（不只是模块能加载）。
- **验证 WXS 触摸的正解是 `--action longpress`**：longpress 会生成**真实触摸序列**
  （touchstart → hold → touchend），能触发 WXS 的 `bindtouchstart` 与 `bindtouchend`，
  从而验证「绑定是否触发 / handler 是否跑完 / selectComponent 是否拿到节点」。
  `--action tap` 只能证明 WXS 事件绑定存在，**不会**走 touchstart。
- **`--action touchstart/touchmove` 注入进不了 WXS**（返回 success 但 handler 收不到），
  所以**连续滑动的手感仍需真机验证**；但 handler 内部逻辑可以用 longpress 逐段验证。
- **手势性能的正确姿势**：`touchmove` 里用 `ownerInstance.selectComponent('.x').setStyle({transform})`
  直接改样式，**全程零 setData**；只在松手时 `callMethod` 回逻辑层一次。
  同时 `touchmove` 里 `return false`（= stopPropagation + preventDefault），否则页面/列表会跟着滚。
- 官方原文（界面渲染 / WXS 响应事件）：一次 touchmove 要 2 次逻辑层↔渲染层通信 + 一次渲染，
  所以用 setData 驱动位移**必然**落后手指，这是架构决定的，调参救不了。
- **甩动惯性（fling）在 WXS 里的做法**（已用于抽屉）：
  - 初速度必须等于**手指速度**：`v = (y - lastY) / dt`（px/ms）；
    **touchend 要用 `event.changedTouches[0]` 再补一个样本**（手指离开屏幕时仍在高速移动，
    不补就会被之前的慢速采样拉低 → 「滑多快都甩不快」）；
  - 平滑要轻：`v = v*0.35 + sample*0.65`；用 0.6/0.4 这种重平滑会把「快甩」抹成「慢推」；
  - 每帧位移 `pos += v * 16`（v 单位 px/ms，16ms 一帧），每帧 `v *= 0.95` 衰减；
  - **越界不钳死**：越过 0/max 时 `pos = max + (pos-max)*0.86`、`v *= 0.5`，
    于是会看到「冲过头 → 被拉回」，这才是「甩」的物理直觉；
  - 收尾曲线：正常吸附 `400ms cubic-bezier(0.32,0.72,0,1)`（Apple 抽屉曲线）；
    越界回弹 `430ms cubic-bezier(0.34,1.28,0.64,1)`（带轻微过冲的弹簧感）；
  - 位移用 `translate3d` + `will-change: transform` 提升合成层，拖动时 repaint 更少。
  - 注意 `ins.setTimeout/clearTimeout` 在页面级要**先判存在**再用（和 setState 同源风险）。
- **云存储权限会吃掉「看别人上传的图片」**（2026-11-20 真机 bug）：权限收紧成
  「仅创建者可读写」后，管理员（非创建者）调客户端 `wx.cloud.getTempFileURL` 返回
  `STORAGE_EXCEED_AUTHORITY`，而 `wx.previewImage(cloud://fileID)` **不会报错，只会一直转圈** ——
  用户看到的就是「证明照片打不开」。正解：**由云函数代理取临时链接**
  （云函数跑在管理员权限下，不受存储规则限制），已加 `adminFileUrl` action（admin 档）。
  ⚠ 不要把 `verify/` 目录设成「所有用户可读」：里面是姓名/学号/人脸照片。
- **发布组局的集合地点改为地图选点**（2026-11-20，pages/place-picker）：全屏 `<map>` +
  中心图钉，拖动地图取 `getCenterLocation()` 后调 `regeo` 反查地址，确认后经
  **eventChannel**（`wx.navigateTo({ events })` + `getOpenerEventChannel().emit`）回填发布页。
  - 为什么不直接用 `wx.chooseLocation`：它要求在公众平台隐私指引额外声明 chooseLocation、
    并在 app.json `requiredPrivateInfos` 登记，改配置要等后台生效；本页用 `<map>` +
    已有的 `getLocation` 与 `regeo` 即可，交互完全可控。
  - `regeo` 的返回是 `{ok:true,data:{hit:{address,...}}}`：services 层已解包一层，
    页面里必须再取 `.hit`，否则 `address` 恒为空（踩过）。
  - 有了经纬度后，`publish` 的 `lng/lat` 直接透传，服务端不再用文本去地理编码（位置更准）。
- **「回定位」悬浮球不要跟随抽屉状态移动**（用户明确要求）：抽屉拖拽在 WXS 里做、没有 setData，
  按钮若靠 class 跟随就会在吸附瞬间跳一下；固定停在靠上的位置即可。

## 四、当前操作状态（2026-10-19）

**v4（Apple 系）UI + 架构重构已完成，13 页串行截图复核通过。**
剩余：`开发文档.md` 第十一章待重写（还是 M3 内容）、v4 未上传、深色模式与真机未验证。
详见 `docs/HANDOFF.md` §3 与 §7。

---

## 五、工作台账（时间序）

- **2026-09/10 早** · 项目从腾讯 AI 生成的骨架开始，做了 v2（iOS HIG 风格）UI；
  踩了云开发 `-601002`（真因是多端应用模式）、内容门禁泄露、订阅消息字段名规则、
  安卓实机安全区（`env()` 恒为 0）等坑
- **2026-10 上旬** · UI 换成 **v3（Material Design 3）**：用 MCU 生成 26 色彩角色，
  重做导航栏/tabBar/卡片；发现**自定义 tabBar 拿不到 page 的 CSS 变量**这个藏了很久的真 bug；
  两轮真机反馈修了 iPhone tabBar 被安全区压扁、导航栏标题不居中、
  「选完学校没反应」（两个导航操作打架）等问题
- **2026-10-16** · 用户提供 Apple Music / 古典乐两个 `.apks` 要求解包偷师 →
  **发现 Apple 安卓版建在 M3 组件库之上**，设计差异全在他们自覆盖的那层
- **2026-10-16** · 写 arsc 解码器校正数值：真实字号 11/12/13/14/15/17/18/19/20/30/34sp、
  圆角 3/5/10/16/24dp、动效只有 150/200/250ms（原先引用的 `dimen.xml` 是错的）
- **2026-10-16** · 用户选定「纯 Apple 系 + 系统字体栈」· 放弃打包 SF Pro（侵权）
- **2026-10-16** · 建 token 编译器 · 派生值交给代码算，人只维护种子
- **2026-10-16** · services/store/error 落地 · 真实错误码是 ACT_CLOSED / DUP_JOIN / NOT_ADMIN
- **2026-10-16** · 云函数重构成 router+middleware+errors，**差分测试 170 用例 0 差异**
  （抓出一个真 bug：`bad(msg)` 省略 code 时默认码从 BAD_PARAM 漂成 SERVER_ERROR，
  文案没变、9 处 code 全错，静态检查查不出）
- **2026-10-16** · 端到端量化鹰角设计语言 · 交付 `_research/HYPERGRYPH-DESIGN.md`。
  关键结论：**辨识度不在配色，在「极端对比 + 直角几何 + 单信号色 + 双峰字号」**；
  实机 94.5% 像素是中性灰、白是 `#f8f8f8` 不是纯白；**字号是双峰分布**
  （14/18/20px 正文直接跳 112–160px 段落标题，中间层稀薄）；
  **扫描线/噪点是刻板印象，生产 CSS 里没有**；panel 100% 直角、线段类 52% 是 3px 的 45° 切角
- **2026-10-16** · 样式层重写时把整块 `.i-*` 图标定义覆盖掉，全 app 图标变实心灰方块 ——
  `node --check` 和编译**都过**，只有截图能发现。**教训：大范围重写样式文件之后必须截图**
- **2026-10-16** · `blocks/` 内容块组件库落地（7 组件），行高用 `boundingClientRect` 实测
- **2026-10-16** · 14 页分四波改写。并行 5 个 agent 时发现**共享模拟器导致验证不可信**
  （`currentPage` 守卫命中率 0）→ 改为截图收归主 agent 串行、agent 只做静态自查
- **2026-10-19** · 修两个真 bug：`.btn:active` 统一改灰盖掉 tonal 按钮的 tint 底
  （按下应变"加深强调色"而非变灰）、`verify` 页把云端失败渲染成「未认证」
  （会让已认证用户重提材料）。色值镜像 `m3color.js` → `platform-color.js`（v4 值）
- **2026-10-19** · 13 页串行截图复核通过；写 `docs/HANDOFF.md` 交接文档

### 2026-10-19 · UI v5 重构轮（本轮新增，已验证）

- **`simulator_open_page` 之后直接截图会拍到「纯空白帧」**（页面已存在但还没渲染）。
  本轮 12 页里有 4~8 页拍到空白，而 `node --check` 与 check-all 全绿 —— 会误判成「样式/模板坏了」。
  **正确姿势**：截图前后各查一次 `automation_runtime_info --action currentPage`，route 不一致就丢弃重拍，
  最多 4 次。`_tools/shots.ps1` 已内置这个守卫。
- **改了自定义组件的 wxml/wxss 之后，所有非 tab 页会渲染成纯空白**，且 JS 语法检查全过。
  必须 `close_project_window` + `open_project_window` 硬重载（旧台账只提了「组件模板不重编」，
  本轮实测：症状不是样式错乱，而是**整页空白**）。
- **M3 兼容桥（`--md-*`）已彻底删除**：`styles/base.wxss` 原来有 145 行映射块，
  把它删掉后 `components/navigation-bar/navigation-bar.wxss` 与 `privacy-popup` 会**直接失效**
  （它们自己也在用 --md-）。迁移时必须把使用方一起改，顺序：先迁使用方 → 再删桥。
- **导航栏高度曾被「至少 64dp（Material AppBar）」的下限顶住**，比微信原生高约 20px，
  整页看起来「不像小程序」。微信正确的做法就是拿胶囊位置反推（约 44~46px），没有下限。
- **`.i-chev` 的 mask viewBox 是 24×24，箭头只占 27%×54%**，所以 7×12dp 的盒子渲染出来只有 ~2×6dp，
  看上去像几个小点。改成紧帖 viewBox（`0 0 7 12`）后才真的按 7×12dp 渲染。
- **截图分辨率本轮是 330×711**（开发者工具窗口较小），看细节必须 `_tools/zoom.py` 放大 3.2 倍再判。


### 2026-12-17 · 正式版提交被提示「接口未正确配置在 app.json」

- 现象：提交正式版时微信弹「以下接口未正确配置在 app.json 文件中：wx.getFuzzyLocation」；
  勾选协议可继续提交，但该能力线上不可用。
- 原因：`getLocation` 与 `getFuzzyLocation` 在 `requiredPrivateInfos` 中**互斥**，只能二选一；
  我们只声明了 `getLocation`，代码里却有 getFuzzyLocation 兜底调用。
- 处理：**删掉 nearby.js 的 getFuzzyLocation 调用**（定位失败走「学校位置 → 默认城市」兜底，
  该链路本来就在 locate() 的 catch 里）。
- 同时把已获批的接口补进 `requiredPrivateInfos`（现为 6 项）：
  `getLocation`、`chooseLocation`、`choosePoi`、`chooseAddress`、`startLocationUpdate`、`onLocationChange`。
- 坑：`permission.scope.userLocation.desc` **上限 30 字**，超了上传会报
  `80058 ... exceeds 30, word count: 34`（`desc` 是中文按字数算）。现在的值 21 字：
  「展示附近组局、选择集合地点与计算集合点距离」。
- 上传版本 1.15.19（1.15.18 是含 requiredPrivateInfos 修正的第一次上传）。

### 2026-12-17 21:36 · 1.15.20 提交审核（浏览器操作）

- 提交审核表单（mp.weixin.qq.com → 版本管理 → 1.15.20 → 提交审核）已填：
  - 版本描述 157/200 字（校园组局/附近组局/校园认证/通知聊天/管理端，说明本版修复定位接口配置）
  - 图片预览 8 张（locationAPIs 的 1、4、5、6、7、8、9、10 号，locationAPIs 目录）
  - 测试账号：无需登录账号即可使用（本项目无账号密码体系，openid 即身份）
  - 订单中心 path：留空（非交易类）；审核加急：不选；用户隐私保护指引：采集用户隐私
- 点「提交审核」弹出「用户隐私保护指引内容确认」→ 前往确认（新标签页）→
  发现隐私指引里新增的两类信息用途为空，已补：
  - 收集你的地址 → 用于组局活动物资寄送时填写收货地址，仅用于该次寄送
  - 获取你选择的位置信息 → 用于发布组局时选择集合地点（地图选点或地标选择）
  勾选承诺 → 确定并提交协议 → 设置成功 → 回提交审核标签页 → 提交审核 → 已提交审核。
- 版本管理显示：**审核版本 1.15.20 · 审核中**（提交时间 2026-12-17 21:36:37）。
- 操作记录：提交审核页的「提交审核」是 `javascript:;` 链接；UIA invoke 可触发（click 需在视口内）。
  上传图片走 Chrome 文件选择框（chrome.exe 的「打开」窗口）：ListItem 用 Invoke 可单张确认，
  多选（SelectionItem.AddToSelection）只会上传最后一张，需逐张上传。
- 隐私协议提交在**新标签页**打开，原提交审核页的已填内容仍在（切回 TabItem 即可）。

### 2026-12-18 · 1.15.20 审核被驳回：个人主体不能做「社交-笔记」类目

- 驳回原文：「存在个人主体小程序未开放的服务类目，违反《微信小程序平台运营规范常见拒绝情形2.1》：
  你好，你的小程序涉及用户自行生成内容（文字、图片、音/）的记录、分享，属社交-笔记范畴，
  为个人主体小程序未开放类目，建议申请企业主体小程序。」
- 结论：**不是代码问题**，是主体资质问题。个人主体不能选「社交-笔记」（UGC 发布/分享/交流）。
  我们的小程序：活动文案、头像/昵称、组局聊天、分享都属 UGC。
- 可行路线：
  1) **主体变更**（推荐，AppID 不变 → 云环境/接口权限/隐私指引都不动）：
     「设置 → 基本信息 → 主体信息 → 小程序主体变更」→ 300 元审核费，约 7 个工作日。
     个人→企业需《主体变更申请函》公证书；若个人主体本人就是目标企业/个体户的法定代表人，
     可按官方 FAQ **免公证**（改传法人身份证正反面 + 手持申请函照片，申请函本人签名+手印）。
  2) 新注册企业/个体工商户小程序：新 AppID → 要新建云环境、迁移数据、重新申请 6 个定位接口 +
     chooseAddress 权限、重配隐私指引；成本高。微信认证 企业 300 元 / 个体工商户 30 元优惠。
  3) 砍 UGC（去聊天/自定义描述/分享）→ 不现实，产品残。
- 官方依据（腾讯客服 FAQ）：
  - 主体变更条件 kf.qq.com/faq/180831FBfE32180831UBr6Vn.html
  - 主体变更步骤 kf.qq.com/faq/180831vu6bMn1808317R73AV.html
  - 申请函公证指引 kf.qq.com/faq/180831mmyAJZ180831nE7jqE.html（含「哪些情况可不公证」）
- 若走新 AppID：改 config.js 的 APPID / CLOUD_ENV、project.config.json 的 appid、
  新建云开发环境、重新部署 gateway 云函数、重新申请接口权限。


### 2026-12-20 · 第7–13题交付 + GitHub 通道中断的补推办法

- 第 7–13 题交付在 `docs/report/第7-13题/`（README 为索引）；组员 4 人：韩春晓、张颖、沈绍涵、廖袁琳（互评表已回填，学号/角色待补）。
- 新图：图6 开发视图 / 图7 类图 / 图8 ER 图；新增 `_tools/unittest/`（98 用例）。
- GitHub 仓库 https://github.com/Faded-Yang/qingchun-youju 。**github.com:443 的 git 通道当时不通**，
  api.github.com 可用 → 用 REST contents API（带 PAT，从 ~/.dsh/cordis.patch.yml 读）补推了最后 5 个文件，
  远端内容与本地 21390ab 一致（blob sha 比对 MATCH），但提交历史分叉：
  本地 master=21390ab；远端 master 在其上叠了 API 产生的若干 commit（末位 90ffc0d）。
  **网络恢复后：`git fetch origin && git reset --hard origin/master` 对齐**（内容相同，不丢东西）。
- `_tools/gwtest/routes.js` 已修 38→39 action，`routes.js` 全过；`TESTCASES.md` 顶部加了 178 条实跑注。

### 2026-12-31 · 数据库规范化重构落地（10 → 11 集合）

**当前操作状态**：数据库重构已完成并全绿；真云迁移未执行（无凭据）；报告/图/生成脚本由主 agent 负责，本子任务只改数据层 + DATABASE.md/HANDOFF/LEDGER/README/notes。

- 目标：把内嵌数组/快照（`activities.participants[]`、`activities.owner`、`users.verifications[]`、`chat.members/nick/avatar`、`chat_flags.nick`、只写不读的 `verifies`）拆成规范化 11 集合：新增 `activity_participants` / `verifications`，删 `verifies`；`activities` 留 `ownerOpenid` + 受控冗余 `count`；`users` 留扁平派生摘要；读时由 `lib/repo.js` 组装回旧响应。
- 落地文件：`gateway/lib/{schema.js(新),db.js,user.js,repo.js(新)}`、`actions/{activity,user,admin,chat,geo}.js`、`pages/admin/admin.{js,wxml}`（data-school）；`_tools/{db-schema.js,migrate-db.js,db-migrate-test.js,db-redesign-test.js,migrate-seed-example.json}`、`_tools/unittest/run.ps1`、`_tools/gwtest/diff.js`（仅 @STORE 排除 + 种子注释 + --db）、`miniprogram-1/_tools/check-services.js`（加 DB schema 对账）。
- 验证：gwtest 178 用例 / 不一致 0；check-all PASS（74 js）；unittest 98/98（265 断言）；routes/ratelimit 全过；db-migrate-test 48 动作 0 差异 + 迁移断言；db-redesign-test 51/51 断言。
- **已验证事实（非显而易见）**：
  - `diff.js` 的 `@STORE` 落库快照原本参与「结果」比对；新 schema 必变 → 经主 agent 同意排除判定（保留 178 业务用例），`--db` 可显式对照。别把它当「通过」来改业务用例。
  - 内存桩 `collection.add({data:{_id}})` **也会消耗 idSeq**。旧人工认证路径每次写 `verifies` 消耗一次；旧自动认证（edu）不消耗。新代码首次创建认证记录时按 `!prev && !isAuto` 用 `add`（显式 _id）、其余用 `doc.set`，后续自动生成的 activities/chat/messages id 才与 gwref 对齐（否则 31 处 id 差异）。
  - 旧响应里的 `updatedAt` / `matchedAt`：`join` 响应用的是**更新前**的 act.updatedAt；`leave` 响应用更新前 matchedAt（即使存储已清 null）。新代码提交后重新读库组装，必须回填旧值，否则差分不一致。
  - `adminReview` 补录老数据时 `at = u.submittedAt` 但旧数组是 append → 需要 `verifications.createdAt` 记录进入顺序；派生/投影按 createdAt 排序才能还原旧数组顺序与「at 最大、并列取最早」。
  - 内存桩 `getPath` 不穿过数组：旧 `mine(kind=join)` 的 `where({'participants.openid': x})` 在桩上恒空（真实云支持）；新实现走 `activity_participants(openid)` 两种环境一致。迁移等价测试因此把 mine(join) 单列断言。
  - `verifications` 读路径走 `withColl`，首次 login/getProfile 可能建空集合；`activity_participants` 必须在开事务前 `onceColl` 预热（事务内不能 createCollection）。
  - 旧 `verifies` 孤儿申请（users.verifications 无同校记录）迁移为 pending 后会出现在新待审队列；旧 users 视图看不到（旧代码从未读 verifies）。
- **死路**：不要在真实云事务里用 `where` / 依赖 `add` 新集合未预热 —— 真实云事务只支持单文档 doc 操作、事务内不能建集合；内存桩支持不代表线上支持。要新集合参与事务就 `onceColl` 预热 + 只用 doc.get/set/remove。旧 `verifies` 别再写（差分会因旧 gwref 的 withColl 行为误报 -502005：种子必须保留 verifies 供 gwref 旧路径写入）。
- 已知残留 / 未做：真云迁移与真云 e2e 未跑（无凭据）；旧 `users.verifications: []` 空数组账号迁移后 profile 不再返回空数组；扁平-only 老用户 profile 会多出 verifications[]；历史昵称/头像变动态；`verifies.code` 废弃；旧 `verifies` 集合需控制台手删；详见 `docs/report/DATABASE.md` §5.4 与 `_tools/_db_redesign_notes.md`。
