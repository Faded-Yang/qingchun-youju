# 页面改写方案

> 14 个页面从「M3 + 一页一写」改成「Apple 系 + 用内容块拼装」。
> 每页都标出：**改用哪些块**、**M3 残留要删什么**、**验证点**。
> 分四波推进，每波做完必须截图验证再进下一波。

---

## 0. 所有页面共同的改动

| 项 | 从（M3） | 到（Apple） |
|---|---|---|
| 页面底 | `--c-bg`（#FDF7FF 淡紫白） | **`--c-bg-grouped`（#F2F2F7 冷灰）** + 白卡分组 |
| 卡片 | 一张卡一个圆角矩形 + 彩色容器底 | **分组内嵌列表**：整组一个白容器 + 行间发丝线 |
| 卡片圆角 | 12dp（`--md-shape-md`） | **10dp（`--r-m`）** |
| 按钮 | 全圆角胶囊、56dp | **10dp 圆角、50dp** |
| 正文 | 14sp | **17sp（`--t-body`）** |
| 强调色面积 | 大面积（primary-container 铺满卡片） | **只出现在按钮/选中/链接**，一屏 ≤10% |
| 分类色 | container/on-container 配对铺底 | **tint 底（12%）+ 实色文字/图标** |
| 阴影 | 6 级、明显 | **3 级、极淡**；层级主要靠背景色差 |
| 取档案 | `app.ensureUser(true)` | **`await store.ready`** |
| 调接口 | `api.call('action', …)` | **`services/<域>.<语义函数>()`** |
| 错误处理 | 各页 if-else `e.code` | **`utils/error.js` 的 `describe/toast`** |
| 底部留白 | `calc(var(--tabbar-h) + var(--safe-b))` | `calc(var(--h-tabbar) + var(--safe-b, 0px))` |

---

## 1. 内容块组件库（`blocks/`）——先建这个，再改页面

给 `list-item` 一个 `variant` 属性（按**信息槽位**分，不按视觉命名，理由见 DESIGN-SPEC §2.1b）：

| variant | 槽位 | 用在哪 |
|---|---|---|
| `text` | 主文字 + 右侧值/箭头，无图 | 设置项、消息列表、学校列表 |
| `thumb` | 48rpx 缩略图 + 两行文字 | 活动列表（feed）、消息列表 |
| `cover` | 大封面 + 标题 + 元信息 | 我的组局、圈子动态 |
| `action` | 图标 + 主文字 + 箭头/开关 | 我的页菜单、管理后台 |
| `select` | 图标 + 主文字 + 右侧勾选 | 认证方式、学校选择 |

其它块：
- `section-header` —— 分组标题（footnote 全大写 + `--c-label-2`）／大区块头（`--t-title-2`）
- `page-header` —— 页面大标题区（可选：大标题 + 副标题 + 操作）
- `chip-row` —— 横滑筛选条
- `empty-state` —— 空态（图标 + 标题 + 说明 + 可选按钮）
- `action-bar` —— 底部固定操作栏（安全区已处理）
- `media-tile` —— 封面/头像（含圆形、圆角两种，圆角值按 10rpx）

---

## 2. 分波次

### 第一波：骨架页（tabBar 四页，曝光最高）
| 页面 | 主要改动 | 用什么块 |
|---|---|---|
| `home` | 去掉淡紫白底 → 冷灰；chip 选中态改 tint；FAB 改 10dp 圆角；搜索框改 iOS 搜索栏（`--c-fill-2` 底，无描边） | `chip-row` `list-item(thumb)` `empty-state` |
| `nearby` | 抽屉顶角 16dp（`--r-l`）；列表项换 `list-item(thumb)`；「回定位」改成 iOS 圆形按钮 | `list-item(thumb)` `empty-state` |
| `circles` | hero 从渐变 → **白色分组卡 + 大标题**；统计行改成三格等分的分组行 | `page-header` `section-header` `list-item(cover)` |
| `me` | hero 同上；菜单改成**标准分组内嵌列表**（这是 iOS 最典型的页面） | `page-header` `list-item(action)` |

### 第二波：内容流
| 页面 | 主要改动 |
|---|---|
| `detail` | 大图去圆角（全宽直角）；信息行改分组列表；底部栏改 `action-bar` |
| `publish` | 表单改成**分组内嵌列表 + iOS 输入框**（`--c-fill-2` 底、10dp 圆角、聚焦加 2rpx 强调色描边） |
| `chat` | 气泡：我方 = `--c-accent` + 白字；对方 = `--c-fill` + `--c-label`；贴发送方那侧圆角 5dp、另一侧 16dp；输入栏改 iOS 风格 |
| `mylist` | 分段控件改 iOS 风格（已在 components.wxss）；列表用 `list-item(cover)` |

### 第三波：流程页
| 页面 | 主要改动 |
|---|---|
| `verify` | 卡片列表；状态标签用 `--c-success` / `--c-warning` 的 tint |
| `verify-form` | 同 publish 的表单规范；**删掉页面自带的 11 条「码→文案」map**，改用 `utils/error.js` |
| `school-picker` | 搜索栏 + 分组内嵌列表（`list-item(text)`），去掉卡片式分块 |
| `profile-edit` | 同表单规范；头像改圆形 + 底部居中 |
| `messages` | `list-item(thumb)`，未读用左侧小圆点 |
| `admin` | 分段控件 + 分组列表；大数字改 `--t-title-1`（30sp） |

### 第四波：收尾
- 全项目 grep：确认无裸 hex/rgba、无 `--md-*` 残留、无 `api.call(` 直调
- 14 页批量截图比对
- 真机验证清单

---

## 3. 每页必经的验证（不许跳）

1. `node --check` 改过的 js
2. **截图**（改过 wxss 必须 `close_project_window` + `open_project_window` 硬重载）：
   ```
   wechatide -c DSH simulator_open_page --project <p> --page "pages/xxx/xxx"
   wechatide -c DSH simulator_screenshot --project <p>
   ```
   tabBar 页要用 `automation_evaluate` 调 `wx.switchTab` 切
3. 截图分辨率会随开发者工具窗口大小变（见过 225×483 到 546×1179），**看细节先放大**：
   `python _tools/zoom.py <src> <dst> [x0,y0,x1,y1] [scale]`
4. 关键交互真跑一遍（发布 / 报名 / 认证 / 聊天）

---

## 4. 已知会踩的坑（前几轮踩过的，直接避开）

| 坑 | 规避 |
|---|---|
| 改了自定义组件的 wxss/wxml 但**没硬重载** → 看到的还是旧样式 | `close_project_window` + `open_project_window` |
| 自定义 tabBar 拿不到 `page{}` 的 CSS 变量 | 它的 wxss 自带全部 token（已处理） |
| 安卓上 `env(safe-area-inset-*)` 恒为 0 | 一律 `--safe-b` + `utils/insets.js` |
| `.sl` 状态层用 `::after`，页面里再用 `::after` 画分隔线会打架 | 分隔线用 `::before` 或独立 view |
| 页面级 `.press { background }` 会污染全局 `.btn.press` | 不要定义页面级 `.press` |
| `.btn.disabled` 带 `pointer-events:none` | 该可点的按钮**不要随便加 disabled** |
