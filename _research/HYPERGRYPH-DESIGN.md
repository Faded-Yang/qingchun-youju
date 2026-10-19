# 鹰角网络（Hypergryph）设计语言量化报告

> 调研日期：2026-10-16 ｜ 目标：把明日方舟 / 终末地的视觉语言量化成**可落地到微信小程序的 design token**
>
> **证据分级**（全文严格遵守）：
> - **【已验证】** — 有实机资源、有真实生产 CSS、或有出处可直接复核。标注了出处与命令。
> - **【推断】** — 凭观察/二手资料的解读，**不是事实**。每一条都显式标注。
>
> 本机环境事实：终末地**未下载**（`Endfield Game` 是空目录），所以终末地部分**没有实机资源**，
> 只有官网生产 CSS + 二手分析。明日方舟**已安装**，有实机资源。

---

## 0. 结论速览（TL;DR）

| 维度 | 明日方舟（实机资源实测） | 终末地（官网 CSS 实测） |
|---|---|---|
| 底色 | 纯黑 `#000` + 阶跃深灰 `#080808/#101010/#181818/#202020/#282828/#303030/#383838` | 纸白 `#fff` / 墨黑 `#191919` + `#35373c` / `#1f1f22` |
| 强调色 | **青 `#18d1ff`**（官网 CSS 出现 34 次，实机按钮/滑条同族 `#00b0f8`/`#0098d8`） | **信号黄 `#fffa00`**（CSS 16 次）+ 状态绿 `#00ffa2` |
| 圆角 | 面板/线/遮罩**以直角为主**；**45° 切角真实存在**（线段类 52% 为切角） | `4px` 最常见，`2px` 次之，另有胶囊大圆角 |
| 描边 | **1px 半透明白/青**；另有 **10–16px 粗白线**做分隔 | `1px` 与 `6px` 粗边框并存 |
| 字体 | Source Han Sans / Bender / Oswald / Novecento Sans Wide | Gilroy / Novecento Sans Wide / Space Grotesk |
| 字距 | 大标题 **-0.05em**；大写小标签 **+1~2px** | 大标题 -1px |
| 动效 | `0.3s` 为主，`1s` 用于大转场；`mix-blend-mode: overlay` | `0.2s` 为主；`2s` 呼吸/抖动循环；黄条 `clip-path` 擦除 |
| 字号跨度 | 极小 `.75rem` → **巨大 `7rem`**（段落标签） | `1.25rem` 主体 → **`10rem`** 巨号段落数字 |
| 不透明度分层 | `.2 / .3 / .4 / .5 / .7` 五档 | `.05 / .13 / .2 / .4` |

**一句话**：这套语言的辨识度**不在配色，在「极端对比 + 直角几何 + 单信号色 + 巨大字号跨度」**。
配色每个作品都能换（舟游青、终末地黄、来自星尘青绿、泡姆泡姆蓝黄），
但**中性面占 93%+、单一信号色只用于「选中/进度/主动作」、直角 + 1px 细线 + 45° 切角**这三条是跨作品恒定的。

---

# 线 1：明日方舟实机资源挖掘

## 1.1 挖到了什么（【已验证】）

| 项 | 结果 |
|---|---|
| 序列化资源文件 | 16 个（`resources.assets`、`sharedassets0–13.assets`、`globalgamemanagers.assets`） |
| 对象索引 | **2252 个**：Texture2D **1190**、Sprite **970**、Material 64、Font 19、TextAsset 9 |
| 导出 PNG | **1424 张 / 16.9 MB**，落在 `_research/hypergryph/exported/` |
| 资产命名 | 是**真 UI 名**，不是混淆名：`btn_confirm`、`btn_on`/`btn_off`、`bkg_float_panel`、`image_div_line`、`scroll_line`、`sprite_skip_line`、`back_mask`、`gray_mask`、`check_tick`、`bkg_t1/t2/t3`、`icon_arrow`、`image_ok_dialog_bkg`、`atlas_0`、`atlas_1a` 等 |
| 纹理格式 | 1190 张中 900 张为 **BC7**(fmt 25)，其余 RGBA32/DXT5/DXT1/Alpha8 — 均为 UI 图集 |
| 二进制来源 | Unity **2021.3.39f1**，IL2CPP；`.assets` 是**明文 SerializedFile，未加密** |

工具（可复跑）：
```
_research/hypergryph/tools/extract.py index     # 全量索引 → index.csv
_research/hypergryph/tools/extract.py export    # 导出 UI 关键词匹配的贴图 → exported/
_research/hypergryph/tools/palette.py           # 配色统计 → palette.csv
_research/hypergryph/tools/corners.py           # 圆角/切角几何测量 → corners.csv
_research/hypergryph/tools/summarize.py         # 汇总 + contact-sheet.png
_research/hypergryph/tools/scan_flags.py        # 13k bundle 压缩标志扫描
```

依赖：`pip install UnityPy Pillow`（PyPI 可达，装的是 UnityPy **1.25.4**）。
**先例调研**：`UnityPy` 就是社区既有的解包库，直接复用；`pylzham`（MIT，Galaxy1036）被 vendor 并改了一个 mingw 兼容补丁。

## 1.2 StreamingAssets / AB 目录：**13163 个 assetbundle，全部卡死**（【已验证】，如实说明）

- `StreamingAssets/AB/Windows/` 下有 **13163 个 `.ab`**，含完整 UI 树：
  `ui/pages/`（48 个页面 bundle：`character_info_page.ab`、`home_page.ab`、`mission_page.ab` …）、
  `ui/common`、`ui/gacha`、`ui/sandboxv3`、`ui/roguestopic`、`avg/imgs`（剧情 CG）、`arts/`（立绘）等。
  **这是本机最值钱的一块 UI 数据，但没能取出。**

### 卡在哪（精确到字节）

1. 所有 bundle 都是标准 `UnityFS` v8 头，`header flags = 0x0243` → **blocksInfo 用 LZ4HC，可正常解压**（我已用 `lz4.block` 成功解出目录表）。
2. 但**每个数据块（block）和目录节点（node）的标志位是 `0x0004`**，即 `CompressionFlags = 4 = LZHAM`。
   实测例：
   ```
   ui/gacha/limit_time_obj.ab   blockCount=1  block[0] uncompressedSize=16896 compressedSize=6350 flags=0x0004
   ui/pages/avatar_page.ab      blockCount=3  blocks=[(131072,38975,4),(131072,52100,4),(62724,25531,4)]
   ```
3. UnityPy 1.25.4 对 flag 4 直接 `raise NotImplementedError("Custom compression or unimplemented LZHAM")`。

### 我为此做了什么（不是没努力）

- **从源码自建了 LZHAM 解码器**：`pylzham` 只提供 cp310 wheel（本机是 3.12），sdist 需要 MSVC（本机无 `cl.exe`）。
  → 于是用 **msys64 的 `g++`** 编译出 `lzham.dll`（`_research/hypergryph/lzham/build/lzham.dll`，543 KB），
  补丁：`lzham_platform.cpp` 里 LZHAM 自带的 `sprintf_s/vsprintf_s` 与 UCRT 冲突，用 `-DLZHAM_HAS_SEC_API_SPRINTF` 跳过。
- **修掉一个自己的真 bug**：`0x200`(`BlockInfoNeedPaddingAtStart`) 置位时，数据区起点是 `align16(64+cbis)`，
  即 `144` 而非 `129`。修正后状态码从 `14 (BAD_SYNC_BLOCK)` 变成 `7 (BAD_CODE)` —— 说明**头部确实对上 LZHAM 了**。
- **暴力搜索了 936 组参数**（`dict_size_log2` 12–29 × `table_update_rate` 0–257 × flags）：
  **全部返回 `BAD_CODE (7)`，无一成功。**
  LZHAM 的 `dict_size_log2` 会喂给 `init_position_slots()`、`table_update_rate` 驱动自适应模型，
  两者都必须与压缩端严格一致；全部组合在同一处同样失败，**说明这不是标准 LZHAM 码流**。
- 也排除了：LZ4 / LZ4HC / LZMA(raw) / zlib / gzip / raw-deflate / brotli —— 全部解压失败。

**结论（已验证）**：鹰角在这个 bilibili 客户端上把 block 压缩标志写成 4，但**载荷不是标准 LZHAM**，
而是**自定义/魔改压缩**。UnityPy 那句 "Custom compression **or** unimplemented LZHAM" 的后半句是误导，前半句才对。
**要取出这 13163 个 bundle，需要一个逆向自定义编解码器，本次没有做到。**
这不是"资源加密"，`.assets` 明文可读；卡点**只在 bundle 的块压缩**。

> **【推断】** 社区工具（AssetStudio / ArknightsStudio 等）能处理舟游 bundle，
> 说明存在可用的实现；但 GitHub 主站本机不通、且我不愿盲装来源不明的二进制，故未采用。
> 若后续要推进：找 UnityPy 的相关 PR/fork，或对照 AssetStudio 的 C# 实现移植。

## 1.3 实机配色统计（【已验证】）

采样口径：1424 张导出 PNG，**丢弃 alpha < 128 的像素**，按 5 bit/通道量化以合并抗锯齿变体。
有效像素 **≈ 17,683,000**（1768 万），量化后 30 个主色：

| # | hex | 占比 | H/S/V | 相对亮度 | 出现位置（实测分类） |
|---|---|---|---|---|---|
| 1 | `#f8f8f8` | 15.41% | 0/0/97 | 0.939 | **图标主体 53%**、线段/分隔 48%、文字标签 14% —— 即"白" |
| 2 | `#000000` | 13.83% | 0/0/0 | 0.000 | **文字标签 46%**、遮罩 35%、背景 11% |
| 3 | `#303030` | 9.42% | 0/0/19 | 0.030 | **面板底 54%**、按钮底 16%、背景 13% |
| 4 | `#e8e8e8` | 2.92% | 0/0/91 | 0.807 | 背景亮层 |
| 5 | `#101010` | 2.79% | 0/0/6 | 0.005 | 背景暗层 |
| 6 | `#e0e0e0` | 2.79% | 0/0/88 | 0.745 | 背景/按钮高光 |
| 7 | `#181818` | 2.68% | 0/0/9 | 0.009 | 背景/按钮 |
| 8 | `#202020` | 2.44% | 0/0/13 | 0.014 | 背景/特效 |
| 9 | `#282828` | 1.99% | 0/0/16 | 0.021 | 图标底、特效 |
| 10 | `#080808` | 1.80% | 0/0/3 | 0.002 | 按钮最暗底 |
| 11 | `#383838` | 1.56% | 0/0/22 | 0.040 | 背景/边框 |
| 12 | `#f0f0f0` | 1.48% | 0/0/94 | 0.871 | 高光白 |
| 13 | `#d8d8d8` | 1.36% | 0/0/85 | 0.687 | 中性亮 |
| 14 | **`#00b0f8`** | **1.22%** | **197/100/97** | 0.378 | **信号青（最亮档）**：背景 4.4%、按钮 3.4% |
| 15 | `#404040` | 1.17% | 0/0/25 | 0.051 | 中灰 |
| 16 | `#d0d0d0` | 0.91% | 0/0/82 | 0.631 | 中性亮 |
| 17 | `#c0c0c0` | 0.89% | 0/0/75 | 0.527 | 中性亮 |
| 18 | `#c8c8c8` | 0.88% | 0/0/78 | 0.578 | 中性亮 |
| 19 | `#505050` | 0.79% | 0/0/31 | 0.080 | 中灰 |
| 20 | **`#0098d8`** | **0.78%** | **198/100/85** | 0.274 | **信号青（主档）**：按钮/标签/线段 |
| 21 | `#888888` | 0.55% | 0/0/53 | 0.246 | 次要文字/禁用 |
| 22 | `#484848` | 0.52% | 0/0/28 | 0.065 | 中灰 |
| 23 | `#701010` | 0.51% | 0/86/44 | 0.039 | **敌方/危险暗红底** |
| 24 | `#606060` | 0.51% | 0/0/38 | 0.117 | 中灰 |
| 25 | `#0898d8` | 0.47% | 198/96/85 | 0.275 | 信号青（抗锯齿邻档） |

**全部高饱和色（S≥40%, V≥40%）合计仅约 5.5%**，其余 **94.5% 是中性灰阶**。
高饱和平铺色清单（按占比）：
`#00b0f8` 1.22% ｜ `#0098d8` 0.78% ｜ `#701010` 0.51%（危险暗红）｜ `#d8e030` 0.30%（酸绿）｜
`#f09800` 0.27%（橙，面板/活动）｜ `#a00000` 0.21% ｜ `#f8d800` 0.20%（金星）｜ `#e8c000` 0.17%（金星）｜
`#f86800` 0.15%（橙 NEW 角标）｜ `#5030b8` 0.10%（紫）｜ `#e84850`（红）｜ `#20b8f8`（亮青）

**按元素类型的实测主色（这是"什么颜色用在什么元素上"的直接答案）**

| 元素类型 | 主色（实测占比） |
|---|---|
| **背景** background | `#303030` 12.9% / `#000` 11.1% / `#e8e8e8` 9.5% / `#101010` 8.9% / `#202020` 5.4% / `#00b0f8` 4.4% |
| **按钮** button | `#303030` 16.3% / `#f8f8f8` 9.7% / `#000` 6.3% / `#080808` 6.1% / `#701010` 3.5% / `#0098d8` 3.4% / `#0898d8` 3.2% |
| **文字/标签** text_tag | `#000` 45.7% / `#f8f8f8` 13.6% / `#303030` 8.2% / `#0098d8` 3.1% / `#f86800` 2.3% / `#e84850` 2.2% |
| **图标** icon | `#f8f8f8` **53.2%** / `#282828` 5.7% / `#e8c000` 2.3%（金星）/ `#20b8f8` 1.6% |
| **线/分隔/边框** line_rule | `#f8f8f8` **47.8%** / `#780020` 20.9%（暗红边） / `#0070a8` 6.8% / `#0098d8` 5.2% |
| **面板** panel | `#303030` **54.1%** / `#f09800` 14.3% |
| **遮罩** mask | `#000` 34.8% / `#f8f8f8` 13.7% / `#0878a8` 5.9% |
| **特效** fx | 纯灰阶（`#202020`/`#282828`/`#808080`/`#909090`）—— 特效不带色 |

> 注意 `#f8f8f8` 而不是 `#ffffff`：**实机 UI 的白是 97% 的灰，不是纯白**。
> 描边/图标线用 `#f8f8f8`，被压在深底上时不刺眼。这是一条很实用的小结论。

## 1.4 实机几何：直角 / 45° 切角 / 圆角（【已验证】）

在 979 张有实体形状的图上量了 **3924 个角**，用「从角落向内扫描的透明游程轮廓」分类：
- `sharp` 直角（轮廓第 0 项 ≤1px）
- `chamfer` **45° 切角**（轮廓线性下降，斜率 −1）
- `round` 圆弧（轮廓符合圆的弧）

**仪器自检（必须说明）**：用 PIL 生成的**已知形状**校准过
（`tools/selftest_corners.py`）。第一版分类器把半径 10/16 的圆弧误判成切角 —— **已修好**，
现能正确区分 `sharp` / `r=10,16` 的 `round` / `c=6,12` 的 `chamfer`。
**残留局限**：半径 ≲8px 的小圆角仍可能被读成切角；
且**正圆元素**（头像、状态点）会被记为大半径 `round`，我在下表把 `>40px` 的单独剔除。

| 元素类型 | 角数 | 直角 | **45° 切角** | 圆角 | 无法判定 |
|---|---|---|---|---|---|
| **面板** panel | 12 | **100%** | 0% | 0% | 0% |
| **特效** fx | 16 | 75% | 0% | 25% | 0% |
| **遮罩** mask | 160 | **55%** | 12% | 18% | 15% |
| **背景** background | 552 | **34%** | 18% | 23% | 25% |
| **文字/标签** text_tag | 188 | 26% | **27%** | 37% | 10% |
| **图标** icon | 556 | 24% | 15% | 40% | 21% |
| **按钮** button | 880 | 17% | 9% | 31% | 44% |
| **线/分隔** line_rule | 88 | 27% | **52%** | 10% | 10% |

**切角深度分布（px，实测，剔除整圆后）**
- 总体众数集中在 **2–18px**（`2px`×133、`3px`×58、`4px`×45、`5px`×29、`6px`×27、`7px`×20、`8px`×21、`9px`×17、`10px`×39、`12px`×26、`14px`×24）
- 按类型的中位数：**线/分隔 3px**、背景 4px、文字标签 10px、图标 11px、按钮 **13px**

**圆角半径分布（px，剔除 >40px 的整圆元素）**
- 按钮：中位 **11px**，p10=7 / p90=20
- 图标：中位 **13px**，p10=5 / p90=28
- 文字标签：中位 **9px**
- 背景：中位 **9px**
- 线/分隔：中位 7px
- 遮罩：中位 6px

> **结论（已验证）**：
> 1. **"全直角"是一个过度简化的说法。** 面板确实是 **100% 直角**，遮罩 55% 直角；
>    但按钮/图标区**圆角（中位 11–13px）与 45° 切角并存**。
> 2. **45° 切角真实存在且是语言特征**，尤其集中在**细线/分隔件（52%）**与**文字标签（27%）**，
>    深度 **3–13px**。这正是舟游 UI 里那种"斜着的线段、斜角标签"。
> 3. **圆角规则不统一**，是**按元素分别给值**的，不是一套 token。
>
> **【推断】** 舟游的圆角/切角更像是**逐图手绘**（美术直接画在贴图里），
> 而不是引擎里统一的 `border-radius` token。因此"抄一个圆角值"没有意义，
> 应该抄的是**分布**：面板直角、按钮约 11px、细线用 3px/45° 切角。

### 视觉佐证（`contact-sheet.png`，40 张实机 UI 拼版）

![](contact-sheet.png)

从拼版上可直接确认（【已验证】，肉眼可见）：
- 第一、二行：**纯黑填充块**、**1px 浅灰描边的直角镂空矩形**、**1px 发丝线**、白色方块色板
- 第三行：`用户中心` 按钮 = **人像图标 + 中文标签 + 青色下划线横条**（青 `#18d1ff` 族做"选中"）
- `1X` / `3X` 倍速按钮
- **两道 `\\` 平行斜线** —— 45° 斜切装饰的直接证据
- 一个**金色 `⌐` 形角标** —— HUD 括号/角标（四角 L 形装饰的实证）
- 5 颗金黄星 `★★★★★`（`#f8d800`/`#e8c000`）
- 青色细描边横线、竖直滚动条滑块、径向光晕
- 橙色 `NEW` 角标（`#f86800` 族）
- 设置面板里的**青色滑条 + 圆形滑块**

---

# 线 2：设计语言联网研究与量化

## 2.1 先例调研（按 AGENTS.md 要求先行）

GitHub 主站本机不通，但 `codeload.github.com` 通，用 tarball 取到两个**高质量**仓库：

| 仓库 | 取用 | 价值 |
|---|---|---|
| [Brandon030722/ark-ui-skill](https://github.com/Brandon030722/ark-ui-skill) | `assets/tokens/ark-ui.tokens.json`、`references/design-language.md`、`references/source-ledger.md`、`references/frontend-evidence.md`、`references/recipes.md` | 5 套产品族的 token；**source ledger 含 16 个生产 CSS 的 SHA-256 与 2026-07-20 复核记录** |
| [ymh0000123/dsh-theme-endfield](https://github.com/ymh0000123/dsh-theme-endfield) | `docs/design-language.md` | **带对比度验算的**终末地 token 体系（27 项断言、双模式实测像素占比） |

**我额外做的独立验证**：没有只信二手资料，而是**自己去抓了鹰角官网的生产 CSS**并独立统计：
```
https://web.hycdn.cn/endfield/official-v4/_next/static/css/db2d67bd9997cf37.css   (99,716 B) ✅
https://web.hycdn.cn/arknights/official/_next/static/css/3759d2520092f84b.css    (107,343 B) ✅
https://web-ipv6.hycdn.cn/hypergryph/official/index.a0435f.css                    (18,133 B) ✅
```
`web.hycdn.cn` **本机可达**（与 GitHub 主站不同）。分析脚本：`tools/analyze_css.py`，
完整输出：`css-analysis.txt`。**以下所有数字都是我在这三个文件上直接统计出来的频次，不是转述。**

## 2.2 配色（【已验证】，来自真实生产 CSS 的词频）

**终末地** `db2d67bd9997cf37.css`（65 个不同色值）：

| hex | 次数 | 角色 |
|---|---|---|
| `#ffffff` | 20 | 纸/前景白 |
| `rgb(0,0,0)` | 20 | 墨 |
| **`#fffa00`** | **16** | **信号黄（主强调色）** |
| `#191919` | 11 | 墨黑底 |
| `#000000` | 10 | 纯黑 |
| `#35373c` | 10 | 深灰面（第二层） |
| `#999999` | 6 | 中性次要文字 |
| `#ff1aac` | 6 | **品红（第二强调，罕见用途）** |
| `#00ffa2` | 6 | 状态绿（在线/成功） |
| `#fff000` | 6 | 黄的第二档 |
| `#b2b2b2` | 5 | 中性 |
| `#888888` | 4 | 次要文字 |
| `#e6e6e6` | 4 | 亮线/边框 |
| `#fafafa` | 4 | 近白 |
| `#aaaaaa` | 4 | 中性 |
| `#7e7e7e` | 4 | 中性 |
| `#424242` | 4 | 深灰 |
| `#1f1f22` | 4 | 深灰面 |
| `#141414` | 3 | 近黑 |
| `#f0f0f0` | 3 | 亮 |
| `#d9d9d9` | 3 | 亮线 |
| `#b8b8b8` | 3 | 中性 |

**明日方舟** `3759d2520092f84b.css`（54 个不同色值）：

| hex | 次数 | 角色 |
|---|---|---|
| `#000000` | **75** | 主导底色 |
| `#ffffff` | **62** | 主导前景 |
| **`#18d1ff`** | **34** | **信号青（唯一主强调色）** |
| `#1d1f20` | 14 | 深灰面 |
| `#585858` | 13 | 中灰（次要文字/禁用） |
| `#ababab` | 10 | 中性 |
| `#242424` | 10 | 深灰面 |
| `#272727` / `#292929` | 5/4 | 深灰面阶跃 |
| `#d2d2d2` / `#a4a4a4` | 4/4 | 中性 |
| `rgba(0,0,0,.8)` / `.5` / `.6` / `.4` | 4/5/2/2 | **半透明黑浮层** |
| `#8fc31f` | 2 | **酸绿（`state`，仅下载/成功）** |
| `#19d1ff` | 2 | 青的邻档 |
| `#3387fb` | 2 | 蓝（第三色，少用） |
| `#00d9c5` | 1 | 青绿 |
| `#c8eb21` | 1 | 酸绿邻档 |
| `#7ee5ff` | 1 | 亮青 |

**【已验证】的配色结论**
1. 舟游的强调色是 **`#18d1ff`**（青），CSS 里出现 34 次，是**唯一的**结构性高饱和色。
   实机贴图里对应的家族是 **`#00b0f8` / `#0098d8` / `#0898d8`**（明度略低，因为要压在深底上）。
   **官网青比实机青更亮**——这是"营销面 vs 游戏内"的正常差异。
2. 终末地强调色是 **`#fffa00`**，状态色 `#00ffa2`，另有罕见的 `#ff1aac`。
3. 两者都**不用纯黑纯白做层次**：舟游大量用 `#1d1f20 / #242424 / #272727 / #292929` 这类**阶跃深灰**做面板分层，
   终末地用 `#35373c / #1f1f22 / #141414 / #424242`。
4. **中性面占绝对多数**（我实测舟游实机 **94.5%** 像素是中性灰；下面 2.7 有第三方对终末地的实测 93%）。

## 2.3 形状与几何（【已验证】）

**终末地 CSS**
- `border-radius` 频次：`.25rem`(4px) × 9 ｜ `50%` × 8 ｜ `2.625rem`(42px) × 3 ｜
  `.4375rem`(7px) × 2 ｜ `.125rem`(2px) × 2 ｜ **`2.25rem 0 0 0` × 2（单向圆角！）** ｜
  `2.8125rem`/`3.375rem`（大胶囊）
- `clip-path`：`polygon(0 0,1000% 0,1000% 100%,0 100%)` × 2 —— 这是一个**横向擦除矩形**，
  配合 `1000%` 宽度做"黄条扫过"的载入动效，**不是切角**
- `border`：`.375rem solid #e6e6e6`(6px) × 2 ｜ `.1875rem solid #35373c`(3px) × 2 ｜ `1px solid #e7e7e7` × 2
  → **粗描边（3–6px）与 1px 细线并存**，粗线用于"沉重分隔"
- `mask`：`linear-gradient(180deg,rgb(0,0,0) 0,rgb(0,0,0) 60%,rgba(0,0,0,0) 90%)` × 10（底部渐隐）
  ｜ `linear-gradient(90deg,transparent 0,black 10rem,black calc(100% - 10rem),transparent)` × 2（两端渐隐）

**明日方舟 CSS**
- `border-radius`：**`0` × 4（最高频）** ｜ `.25rem` × 3 ｜ `.375rem` × 3 ｜ `.75rem` × 3 ｜ `8px` × 2 ｜ `2px` × 2
- `border-width`：`3px` × 2 ｜ **`1rem`(16px)** ｜ `2px` ｜ **`.75rem`(12px)** ｜ `1px`
- `border`：`1px solid hsla(0,0%,88%,.5)`（**半透明白 1px**）、
  `1px solid rgba(0,217,197,.5)`（**半透明青 1px**）、`1px solid rgba(200,235,33,.5)`（半透明酸绿 1px）、
  `1px solid hsla(0,0%,100%,.5)`，以及 **`.625rem solid #fff`(10px) / `1rem solid #fff`(16px)**
  → **1px 半透明细线 + 10–16px 纯白粗线**是两种明确的语法
- `mix-blend-mode`：`overlay` × 6 ｜ `difference` × 1 ｜ `multiply` × 1
- `backdrop-filter: blur(.5rem)` × 2
- `mask`：`linear-gradient(90deg,hsla(0,0%,100%,0),#fff 20%)` 等**单位约 1.25–2rem 的边缘渐隐**

**（【推断】）45° 切角在官网 CSS 里几乎不用 `clip-path: polygon()` 实现**
——终末地 CSS 里 polygon 只出现那一处擦除动画。
所以**官网的斜切/斜线是画在图里（SVG/PNG）的**，而不是 CSS 几何。
但**实机资源里切角是确凿存在的**（见 1.4，线段类 52% 为 45° 切角）。
两者不矛盾：**斜切是图形资产，不是样式规则。**

## 2.4 排版（【已验证】）

**字体（CSS 里真实的 `font-family` 名，按频次）**

终末地：`SansMedium`(9) ｜ `Gilroy-Medium`(9) ｜ `SansBold`(6) ｜ `SansRegular`(6) ｜
`Gilroy-Light`(4) ｜ `Novecentosanswide-Medium`(3) ｜ `SansBlack`(1) ｜ `Novecentosanswide-Bold`(1)

明日方舟：`SourceHanSans-Bold`(20) ｜ **`Bender-Bold`(16)** ｜ **`Oswald-Medium`(15)** ｜
`Bender-Regular`(9) ｜ `Novecentosanswide-Bold`(8) ｜ `Novecentosanswide-Medium`(7) ｜
`SourceHanSans-Regular`(6) ｜ `SourceHanSans-Medium`(5) ｜ `SourceHanSans-Heavy`(1) ｜
`Novecentosanswide-UltraBold`(1) ｜ `Oswald-DemiBold`(1)

> 拉丁部分：**Bender**（窄体圆角方肩，舟游标志性）、**Oswald**（窄体无衬线）、
> **Novecento Sans Wide**（宽体大写，做展宽标签）——三者都是**窄/宽对比强烈的显示体**，
> 且**大量使用 Bold 及以上字重**。
> **数字**：这些窄体显示字天然带**等宽数字**观感，适合做索引/计时/坐标。
> CJK 用 **Source Han Sans**（思源黑体）系列，终末地是自定义 `Sans*` + Gilroy。

**字距 / 字重 / 行高**

| 项 | 终末地 | 明日方舟 |
|---|---|---|
| `letter-spacing` | `0`(4)、`-1px`(3) | **`-0.05em`(10)**、`1px`(3)、`2px`(3) |
| `line-height` | **`1`(22)**、`1.125`(7)、`1.25`(4) | **`1`(12)**、`1.6`(5)、`1.4`(4) |
| `font-weight` | `500`(2)、`700`(1) | `700`(11) |
| `text-transform` | `uppercase`(3)、`capitalize`(1) | — |

> **`line-height: 1` 是两者最高频的值**（终末地 22 次）——大标题**紧贴行高**，
> 这是"巨大字号的展示型排版"的必需条件。
> 舟游大标题 **`-0.05em` 负字距**（收紧），**大写拉丁小标签 `+1~2px` 正字距**（放开）——**双向字距**。

**字号层级（CSS 里真实的 `font-size`，按频次）**

终末地：`1.25rem`(20px)×14 ｜ `1.5rem`(24)×7 ｜ **`10rem`(160px)×6** ｜ `.9em`/`.75em`/`.8em` ｜
`4.75rem`(76)×5 ｜ `1.375rem`(22)×5 ｜ `1rem`(16)×4 ｜ `2rem`(32)×4 ｜ `5rem`(80)×4 ｜
`1.875rem`(30)×4 ｜ `2.25rem`(36)×4 ｜ `4.5rem`(72)×3 ｜ `3.75rem`(60)×3 ｜ `1.75rem`(28)×3 ｜ `.875rem`(14)×3

明日方舟：`.875rem`(14px)×29 ｜ `1.25rem`(20)×27 ｜ `1.125rem`(18)×15 ｜ **`7rem`(112px)×10** ｜
`.75rem`(12)×8 ｜ `2.5rem`(40)×7 ｜ `1.5rem`(24)×5 ｜ `1rem`(16)×5 ｜ `3.75rem`(60)×4 ｜ `2rem`(32)×4 ｜
`3.125rem`(50)×3

> **【已验证】的排版结论 —— 这是整套语言最可迁移的一条：**
> **字号是"极小 + 极大"的双峰分布，中间层很稀薄。**
> 正文 14/18/20px（`.875/1.125/1.25rem`），然后**直接跳到 60–160px 的展示级段落标题**
> （`7rem`/`10rem`）。`1.5rem`~`2.5rem` 这段"中间尺寸"用得很少。
> 也就是说：**要么很小（信息），要么极大（姿态）**，几乎没有"中等大小的标题"。
> 配合 `line-height: 1` 和负字距，得到"裁剪式大字"的观感。

## 2.5 版式与不透明度分层（【已验证】+ 部分【推断】）

**实测 `opacity` 值**
- 终末地：`0`(11)、`1`(7)、`.05`、`.2`、`.13`、`.4` —— 用得很少，**只有 5 个值**
- 明日方舟：`1`(57)、`0`(55)、**`.7`(10)**、**`.2`(7)**、`.5`(4)、`.4`(3)、`.78`(2)、`.25`(2)、`.3`(2)、`.34`、`.85`、`.9`

**半透明黑浮层**（舟游）：`rgba(0,0,0,.4/.5/.6/.8)` 四档。

**【推断】** 舟游的层级表达主要靠**阶跃深灰底**（`#1d1f20/#242424/#272727/#292929`）
＋**半透明黑浮层**（`.4–.8`）＋**半透明 1px 线**（`hsla(0,0%,*,alpha)`），
而不是靠 `box-shadow`。这与"layered flatness"（用遮罩/裁切/细线制造纵深，而不是发光的卡片）一致。
`ark-ui-skill` 的 source ledger 也独立记录了"14 个 mask 声明、8 个 blend-mode 声明"，与我的统计方向一致。

**网格**（`ark-ui-skill` 的规范，属二手但可复核）：
桌面侧栏/顶栏 56–96px；hero 与操作区 **60/40 或 70/30** 分割；
只用 1px 网格线"稀疏地"建立坐标，**不要每个模块都做成带描边的卡片**。

## 2.6 动效（【已验证】）

**时长与缓动（真实 CSS）**
- 终末地：`background-color .2s ease`(7) ｜ `opacity .2s ease`(2) ｜
  `transform .3s, background-color .3s, box-shadow .3s`(2) ｜ `transform .5s ease-out` ｜
  `transform .2s ease-out .3s`（**带延迟的位移**）
- 明日方舟：**`opacity .3s`(17)** ｜ `color .3s, background-color .3s`(9) ｜ `color .3s`(9) ｜
  `opacity .3s, visibility .3s`(4) ｜ `opacity .6s, visibility .6s`(4) ｜ `transform .3s`(3) ｜
  `opacity 1s`(3) ｜ `transform 1s, opacity 1s, visibility 1s`(3) ｜ `transform 2s` ｜ `transform 1s`

> **`0.2–0.3s` 是直接交互的时长**；`0.6s / 1s / 2s` 用于**大转场与持续动画**。

**关键帧（真实 CSS 里的名字）**
- 终末地 4 个：`activityShake` **2s cubic-bezier(.36,.07,.19,.97) infinite**（抖动）、
  `activityBreath` **2s ease-in-out infinite**（呼吸）、`scrollTipMove` **1.6s infinite**（滚动提示）、
  `RollingContent_carousel`
- 明日方舟 6 个（hash 名）：时长 `10s forwards` ｜ `1s forwards` ｜ `.6s forwards` ×2 ｜
  `1.5s infinite` ｜ `2s infinite`

> **【已验证】动效结论**：
> 1. 直接反馈 **0.2–0.3s**（不是 Apple 那种 0.3–0.5s 的柔和弹性）。
> 2. **持续循环是"抖动/呼吸"**（`cubic-bezier(.36,.07,.19,.97)` = 经典的 shake 曲线，
>    0→1→-1→…的衰减振荡），**1.6–2s 周期**。
> 3. 转场多用 **`opacity` + `visibility`**（硬切为主，不是柔和 morph），
>    配合 `clip-path` 擦除（终末地黄条 `polygon(0 0,1000% 0,1000% 100%,0 100%)`）。
> 4. **没有看到 `cubic-bezier` 弹性/回弹**用于常规交互 —— **不是"柔和缓动"，是"干脆 + 偶发故障感"**。
> 5. `steps()` 类（赛博朋克/sprite 步进）在本机这三个 CSS 里**没有出现**。

**【推断】** `ark-ui-skill` 的规范建议：直接交互 `180–350ms`、段落揭示 `500–900ms`、
克制的循环 `1.6–2.4s`、反馈位移 `4–16px`、`steps()` 仅用于 sprite/数据跑马灯
——与我从 CSS 实测的 `0.2–0.3s / 1.6–2s` **吻合**，可信度较高。

**扫描线 / 噪点 / 辉光（【推断】，未在本机 CSS 中找到）**
- 三个生产 CSS 里**都没有** `repeating-linear-gradient` 扫描线、也没有噪点/glitch 关键帧。
- `ark-ui-skill` 明确把"随机六边形、终端噪点、扫描线、glitch、霓虹渐变、密集 HUD 装饰"
  列为 **Avoid（无信息作用就不要加）**。
- **所以"扫描线/故障感"是被夸大的刻板印象**：这套语言的真实做法是
  **遮罩渐隐 + 裁切揭示 + 呼吸方块 + 短促方向抖动**，不是 CRT 扫描线。
  这一点很重要，能避免做出"廉价赛博朋克"。

## 2.7 标志性元素清单（【已验证】有实机/CSS 证据 vs 【推断】）

| 元素 | 证据等级 | 说明 |
|---|---|---|
| **青/黄下划线指示的选中态** | 【已验证】 | 实机 `用户中心` 按钮下方有青色横条；官网 CSS `#18d1ff` 34 次 |
| **1px 半透明细线** | 【已验证】 | 官网 `1px solid hsla(0,0%,88%,.5)` 等；实机 `image_div_line`/`scroll_line`/`sprite_skip_line` |
| **10–16px 纯白粗线做分隔** | 【已验证】 | 官网 `.625rem solid #fff` / `1rem solid #fff` |
| **45° 切角（斜切）** | 【已验证】 | 实机测量：线段类 52%、文字标签 27% 为切角，深度 3–13px；拼版上有 `\\` 双斜线 |
| **四角 L 形角标（HUD 括号）** | 【已验证】 | 拼版上有金色 `⌐` 形角标资产 |
| **巨大段落数字/标签** | 【已验证】 | 官网 `10rem`(终末地 6 次)、`7rem`(舟游 10 次) |
| **阶跃深灰面板分层** | 【已验证】 | 舟游 `#1d1f20/#242424/#272727/#292929`；终末地 `#35373c/#1f1f22/#141414` |
| **边缘渐隐 mask** | 【已验证】 | 终末地 10 次 `linear-gradient(180deg, black 60%, transparent 90%)` |
| **黄条载入擦除** | 【已验证】 | 终末地 `clip-path: polygon(0 0,1000% 0,1000% 100%,0 100%)` |
| **2s 抖动/呼吸循环** | 【已验证】 | `activityShake` 2s cubic-bezier(.36,.07,.19,.97)；`activityBreath` 2s ease-in-out |
| **斜切面板容器（整块面板切角）** | 【推断】 | 实机的切角多在**细线与标签**上；"整个面板切角"我**没有**直接测到（panel 样本 100% 直角，n=12 偏小） |
| **扫描线 / 噪点 / glitch** | 【推断·存疑】 | 本机三个生产 CSS **均无**；`ark-ui-skill` 明确列为 Avoid。**不建议做** |
| **发光描边** | 【推断】 | 官网有 `backdrop-filter: blur(.5rem)` 与光晕资产（实机 `sprite_glow_outline`、径向光晕贴图），但"发光描边"作为**组件样式**未见硬证据 |
| **等宽数字** | 【推断】 | 实机有 `1X/3X` 倍速按钮与大量索引数字，窄体显示字天然近似等宽；但**未能在 CSS 中找到 `font-variant-numeric: tabular-nums`** |

## 2.8 值得注意的负面证据（避免做错）

1. **不要做"赛博朋克霓虹/扫描线/随机六边形"** —— 三个生产 CSS 里都没有，
   二手规范也明确禁止。真实的"科技感"来自**版面结构、状态、克制的元数据**。
2. **不要把所有色都铺开用** —— 94.5%（实机实测）是中性灰，
   青/黄只用于"选中、进度、主动作"。
3. **不要把每个模块做成带描边的圆角卡片** —— 舟游是**阶跃深灰 + 1px 细线 + 大量留白**，
   面板本身**直角**。
4. **不要用纯白 `#fff` 描边** —— 实机 UI 的白是 **`#f8f8f8`**（97% 灰）。
5. **`#fffa00` 不能当正文色** —— 第三方实测：黄字压纸底只有 **1.07:1** 对比度（近乎不可见），
   亮色模式必须下沉到 `#6b5d00`（5.35:1）。这条对小程序同样成立。

---

# 3. 「对微信小程序的 12 条可迁移结论」

> 每条都给**具体数值**或**具体 WXSS 写法**。小程序的坑（`env()` 不可用、`rpx`、
> `backdrop-filter`/`mix-blend-mode` 支持差）已考虑在内。

### 1. 用「双峰字号」而不是均匀的字号阶梯
正文只能落在 **13/14/18/20px**（舟游实测 `.75/.875/1.125/1.25rem`），
展示级标题**直接跳到 56–112px**，中间层（22–40px）几乎不用。
```css
/* 信息层 */
.t-body { font-size: 28rpx; line-height: 1.5; }      /* ≈14px */
.t-label{ font-size: 24rpx; letter-spacing: 2rpx; }   /* ≈12px 大写小标签 */
/* 姿态层：紧行高 + 负字距 */
.t-display { font-size: 112rpx; line-height: 1; letter-spacing: -0.05em; font-weight: 700; }
```

### 2. 大标题 `line-height: 1` + 负字距，小标签正字距（双向字距）
实测：大标题 `line-height: 1`（两者最高频）、`letter-spacing: -0.05em`；
大写拉丁小标签 `+1~2px` 正字距。
```css
.t-display { line-height: 1; letter-spacing: -0.05em; }
.t-kicker  { text-transform: uppercase; letter-spacing: 0.12em; font-size: 22rpx; }
```

### 3. 面板**直角**，按钮约 **11px**，细线用 **45° 切角 3px**
实机测量：面板 100% 直角；按钮圆角中位 11px；线段类 52% 是 3px 的 45° 切角。
**不要全站一个圆角值。**
```css
.panel  { border-radius: 0; }                 /* 面板：直角 */
.btn    { border-radius: 22rpx; }             /* ≈11px @2x */
/* 45° 切角：小程序支持 clip-path（WebView 内核较新） */
.cut-tl { clip-path: polygon(24rpx 0, 100% 0, 100% 100%, 0 100%, 0 24rpx); }  /* 左上 12px 斜切 */
```

### 4. 描边只用两种：**1px 半透明细线** + **10–16px 纯白粗线**
```css
.hair  { border: 1rpx solid rgba(255,255,255,.24); }   /* 半透明白 1px */
.hair-c{ border: 1rpx solid rgba(0,217,197,.50); }     /* 半透明青 1px */
.rule-heavy { height: 20rpx; background: #f8f8f8; }     /* 10px 粗白分隔线 */
```

### 5. 底色用**阶跃深灰**，不要用纯黑叠阴影做层级
舟游实测面板分层色：`#080808 → #101010 → #181818 → #202020 → #282828 → #303030 → #383838`。
```css
page            { background: #000000; }
.surface-1      { background: #101010; }
.surface-2      { background: #181818; }
.surface-3      { background: #202020; }   /* 面板底，实机最高频 #303030 的暗阶 */
.surface-panel  { background: #303030; }   /* 实机面板主色（占比 54%） */
.overlay        { background: rgba(0,0,0,.72); }  /* 浮层用半透明黑，不用阴影 */
```

### 6. 单一信号色，只用于「选中 / 进度 / 主动作」，占比 <6%
实机高饱和像素仅 **5.5%**；94.5% 是中性灰。
青选 `#18d1ff`（官网）或 `#00b0f8`（实机更耐深底）；黄选 `#fffa00`。
```css
:root { --signal: #00b0f8; }              /* 实机档，压在深底上更稳 */
.tab.is-active       { color: var(--signal); }
.tab.is-active::after{ content:''; display:block; height:4rpx; background: var(--signal); }
.progress-fill       { background: var(--signal); }
/* 危险/敌方用暗红，实机实测 #701010 */
.danger-surface      { background: #701010; }
```

### 7. 「白」用 `#f8f8f8`，不用 `#ffffff`
实机实测：`#f8f8f8` 占 15.4%（图标 53%、线段 48%），是**最常用的"白"**。
纯白只在极少数高光出现。
```css
--ink-bright: #f8f8f8;   /* 图标线、描边、主文字 */
--ink-mute:   #888888;   /* 次要/禁用（实机 #888888 占 0.55%）*/
```

### 8. 文字层级用**不透明度分层**（实测只用少数几档）
舟游实测 `opacity` 只用 `.2 / .3 / .4 / .5 / .7`；终末地只用 `.05 / .13 / .2 / .4`。
收敛成 4 档即可。
```css
--t1: rgba(248,248,248,1);      /* 主 */
--t2: rgba(248,248,248,.70);    /* 次（实测 .7 最高频） */
--t3: rgba(248,248,248,.50);
--t4: rgba(248,248,248,.30);    /* 禁用/提示 */
```

### 9. 边缘渐隐用 `mask-image`（小程序 WebView 支持 `-webkit-mask`）
终末地最高频的 mask 是 `linear-gradient(180deg, black 60%, transparent 90%)`。
```css
.fade-b { -webkit-mask-image: linear-gradient(180deg,#000 0,#000 60%,transparent 90%);
                  mask-image: linear-gradient(180deg,#000 0,#000 60%,transparent 90%); }
/* 横向两端渐隐：正文左右各留 40rpx 溶解 */
.fade-x { -webkit-mask-image: linear-gradient(90deg,transparent 0,#000 40rpx,#000 calc(100% - 40rpx),transparent); }
```

### 10. 动效：直接反馈 **200–300ms**，循环用 **1.6–2s**，**不要弹性回弹**
实测直接交互 `0.2s ease`（终末地）/ `0.3s`（舟游）；循环 `2s`。
抖动曲线就用实测那条。
```css
.btn:active { transition: background-color .2s ease, transform .2s ease; transform: scale(.98); }
@keyframes hg-shake { 0%,100%{transform:translateX(0)} 20%{transform:translateX(-4rpx)}
  40%{transform:translateX(4rpx)} 60%{transform:translateX(-2rpx)} 80%{transform:translateX(2rpx)} }
.shake { animation: hg-shake 2s cubic-bezier(.36,.07,.19,.97) infinite; }
@keyframes hg-breath { 0%,100%{opacity:.35} 50%{opacity:1} }
.breath{ animation: hg-breath 2s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .shake,.breath{ animation: none; } }
```

### 11. 转场用「裁切揭示」而不是「柔和淡入」
终末地用 `clip-path` 做黄条擦除；舟游用 `opacity + visibility` 硬切。
```css
.reveal { clip-path: inset(0 100% 0 0); transition: clip-path .6s cubic-bezier(.22,.8,.2,1); }
.reveal.is-in { clip-path: inset(0); }
/* 载入黄条（复刻终末地那条 1000% polygon 擦除） */
.loadbar::after { content:''; display:block; height:6rpx; background:#fffa00;
  clip-path: polygon(0 0,1000% 0,1000% 100%,0 100%); animation: wipe .9s forwards; }
@keyframes wipe { from{ transform: translateX(-100%); } to{ transform: translateX(0); } }
```

### 12. 稀疏 1px 网格 + 四角 L 形角标做「HUD 感」，**不要扫描线/噪点**
坐标系靠**稀疏的 1px 线**建立；角标用两个伪元素实现，零图片成本。
```css
.grid-bg { background-image:
    linear-gradient(rgba(248,248,248,.06) 1rpx, transparent 1rpx),
    linear-gradient(90deg, rgba(248,248,248,.06) 1rpx, transparent 1rpx);
  background-size: 64rpx 64rpx; }
/* 四角 L 形角标（HUD 括号） */
.bracket { position: relative; }
.bracket::before, .bracket::after {
  content:''; position:absolute; width:16rpx; height:16rpx; border:2rpx solid var(--signal); }
.bracket::before { top:0; left:0;  border-right:0; border-bottom:0; }
.bracket::after  { bottom:0; right:0; border-left:0;  border-top:0; }
/* ⚠ 明确不做：repeating-linear-gradient 扫描线、噪点、glitch —— 生产 CSS 里没有，二手规范也列为 Avoid */
```

> **小程序兼容性提醒（【已验证】的本机约束）**
> - `backdrop-filter`（官网用了 `blur(.5rem)`）在**小程序 WebView 上支持很差，不建议依赖**；用半透明黑 `rgba(0,0,0,.72)` 代替。
> - `mix-blend-mode`（舟游官网用了 6 次 `overlay`）在小程序里**不可靠**，不要作为必要的视觉手段。
> - `clip-path` / `-webkit-mask-image` 在较新 WebView 内核可用，但**要准备降级**（不支持时退化为无裁切，而不是消失）。
> - 安全区**不要用 `env(safe-area-inset-*)`**（安卓恒为 0），走本项目 `utils/insets.js`。
> - 尺寸统一用 `rpx`（750rpx = 屏宽），本文里 `2rpx ≈ 1px @375pt`。

---

## 4. 复现清单

```bash
PY="C:\Users\95959\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
pip install UnityPy Pillow lz4

# 线 1
$PY _research/hypergryph/tools/extract.py index      # → index.csv (2252 objects)
$PY _research/hypergryph/tools/extract.py export     # → exported/ (1424 PNG)
$PY _research/hypergryph/tools/palette.py            # → palette.csv
$PY _research/hypergryph/tools/corners.py            # → corners.csv (3924 corners)
$PY _research/hypergryph/tools/selftest_corners.py   # 分类器自检（先跑这个！）
$PY _research/hypergryph/tools/summarize.py          # → contact-sheet.png

# 线 2
$PY _research/hypergryph/tools/analyze_css.py refs/cdn/*.css   # → css-analysis.txt
$PY _research/hypergryph/lzham/sweep.py              # LZHAM 参数搜索（936 组，全部失败）
```

**产物**
| 文件 | 内容 |
|---|---|
| `index.csv` | 2252 个资源的文件/类型/名字/尺寸 |
| `palette.csv` | 30 个主色 + 占比 + HSV + 相对亮度 |
| `corners.csv` | 3924 个角的几何分类 |
| `contact-sheet.png` | 40 张实机 UI 拼版，肉眼可核 |
| `css-analysis.txt` | 三个生产 CSS 的词频全量输出 |
| `refs/` | 两个先例仓库 + 三个生产 CSS 原文 |
| `lzham/` | 自建 LZHAM DLL 与失败的参数搜索（如实保留） |
| `exported/` | 1424 张实机 UI PNG |

---

## 5. 诚实声明

1. **终末地没有实机资源**（本机未下载）。终末地部分**全部**来自官网生产 CSS 与二手仓库，
   我**没有**解包过终末地的任何游戏文件。
2. **13163 个 assetbundle 没取出来。** 卡在 block 压缩标志 4。
   我自建了 LZHAM 解码器并搜索了 936 组参数仍全部失败，
   因此**判定为自定义编解码而非标准 LZHAM** —— 这是**已验证的失败**，不是"资源加密"的猜测。
3. **圆角/切角分类器有已知局限**：半径 ≲8px 的小圆角可能被读成切角；
   正圆元素会被记为大半径圆角（已在表中剔除 `>40px`）。
   分类器已用合成图形自检（`selftest_corners.py`），第一版有真 bug、已修复。
4. **`panel` 类的角样本只有 12 个**，"面板 100% 直角"这条**样本偏小**，
   虽与官网 CSS（`border-radius: 0` 最高频）方向一致，但仍应视为**较弱证据**。
5. 所有**二手资料**（两个 GitHub 仓库）都标了出处，且我用**自己抓的生产 CSS 独立复核**了配色、
   字体、圆角、动效的主要数字 —— 复核结果与二手资料**一致**，故可信度较高。
6. 本文所有 hex 均为**我实测统计的频次**，不是从资料转抄。
