# 设计逆向研究 · 原始数据

> 本文件只放**从文件里挖出来的硬数据**，不放推论。推论在 `开发文档.md` 第十一章。
> 深挖报告见 `APPLE-DESIGN.md`（Apple 组件解剖）与 `HYPERGRYPH-DESIGN.md`（鹰角设计语言）。

---

## 一、解包产物位置

```
_research/apk/apple-music/base/          # res/ assets/ resources.arsc AndroidManifest.xml
_research/apk/apple-music/xml/arsc/      # color.xml dimen.xml string.xml public.xml id.xml integer.xml
_research/apk/apple-music/xml/files/     # ~4000 个解码后的 layout_*.xml / drawable_*.xml / anim_*.xml
_research/apk/apple-classical/…          # 同上，975 个文件
```

工具（都在 `_tools/`）：
- `unpack_apks.py` —— 拆 `.apks`（zip）→ `base.apk`（zip）→ 只留 res/assets/arsc/manifest
- `decode_xml.py arsc <key>` —— 解 resources.arsc 里各资源类型（**注意：androguard 的 `get_*_resources(pkg)` 返回的已经是解码好的 XML 字节**，只有 `res/**/*.xml` 才是真二进制 AXML）
- `decode_xml.py files <key>` —— 批量解 `res/**/*.xml`

依赖：`pip install androguard`（4.1.4，PyPI 可达）。

---

## 二、最重要的结构性发现

> **Apple 的安卓版 app 是直接建在 AndroidX Material 3 组件库上的。**

颜色资源名前缀统计（Apple Classical）：
`m3: 674 · material: 175 · mtrl: 55 · design: 38 · abc: 25 · cast: 21 · mr: 17 · common: 11 · primary: 9 · m3expressive: 8`

其中 `glance_colorPrimary = #FF6750A4` —— **就是 M3 baseline 紫**。

**结论**：所谓「苹果味」不在组件库里。苹果是在 Google 的 M3 组件之上，**用自己的 token 覆盖掉了 M3 的尺寸与色彩决策**。真正要学的是那层覆盖，不是组件本身。

---

## 三、Apple 自有色彩体系（从 arsc/color.xml 提取）

他们**没有用 M3 的 tonal palette**，而是用一套**「单一基色 + 多档透明度」**的语义色。

### 亮色

| token | 值 | 含义 |
|---|---|---|
| `secondaryLabel` | `#99 3C3C43` (60%) | 次级文字 |
| `tertiaryLabel` | `#4D 3C3C43` (30%) | 三级文字 |
| `quaternaryLabel` | `#2E 3C3C43` (18%) | 四级文字 |
| `secondaryFill` | `#29 787880` (16%) | 次级填充 |
| `tertiaryFill` | `#1F 767680` (12%) | 三级填充 |
| `system_gray` | `#FF8E8E93` | iOS systemGray |
| `lightGrey` | `#FFF2F2F2` | 分组背景 |
| `light_gray` | `#FFC4C4C4` | 分隔线 |
| `popUpViewBackground` | `#FFFFFFFF` | 弹层底 |

### 暗色（注意：**base 色从 #3C3C43 换成 #EBEBF5**，不是简单反色）

| token | 值 |
|---|---|
| `secondaryLabel` | `#99 EBEBF5` (60%) |
| `tertiaryLabel` | `#4D EBEBF5` (30%) |
| `quaternaryLabel` | `#2E EBEBF5` (18%) |
| `secondaryFill` | `#52 787880` (32%) |
| `tertiaryFill` | `#3D 767680` (24%) |
| `quaternaryFill` | `#2E 747480` (18%) |
| `popUpViewBackground` | `#FF1C1C1E` |
| `black` | `#FFFFFFFF`（字面反转） |
| `white` | `#FF000000`（字面反转） |

> **可迁移的核心洞察**：Apple 用**同一个基色的不同 alpha** 造层级，M3 用**离散的 tonal 色阶**。
> 前者过渡更细腻、换主题只改基色；后者在深色模式下不用重新配 alpha。
> 两者的代价正好互补 —— 详细取舍写在开发文档里。

### 品牌色

| app | token | 值 |
|---|---|---|
| Apple Music | `color_primary` | `#FFFA233B` |
| Apple Music | `color_primary_gradient_start` | `#FFFB5C74` |
| Apple Music | `color_primary_pressed` | `#FFE00921` |
| Apple Music | `color_primary_rollover` | `#FFC60007` |
| Apple Music | `color_primary_disabled` | `#FFFA233B` |
| Apple Music | `color_primary_disabled_track` | `#33FA233B` |
| Apple Classical | `color_primary` | `#FFFF2D55`（iOS systemPink） |
| Apple Classical | `pink` | `#FFFA233B` |

两者都是「红/粉」系，但**明度不同**：Classical 用 `#FF2D55`，Music 用 `#FA233B`。

其他状态色：`call_notification_answer_color #FF1D873B`（绿）、`call_notification_decline_color #FFD93025`（红）、`carColorBlue #FF669DF6` / `Green #FF61AC70` / `Red #FFEE675C` / `Yellow #FFE9A240`。

透明度工具色一整套都有：`black_alpha_0/5/7/8/10/12/14/15/20/25/30/32/35/40/50/60/70/80/90`、`white_alpha_25/70`。

---

## 四、Apple 自有尺寸体系（从 arsc/dimen.xml 提取，滤掉了库资源）

### 圆角刻度 —— 对比 M3

| Apple token | dp | M3 对应 | M3 dp |
|---|---|---|---|
| `corner_radius_xs` | **3** | extra small | 4 |
| `corner_radius_s` | **5** | small | 8 |
| `corner_radius_m` | **7** | medium | 12 |
| `corner_radius_l` | **10** | large | 16 |
| `corner_radius_xl` | **14** | extra large | 28 |
| `corner_radius_xxl` | **24** | extra extra large | 48 |
| `corner_radius_pill` | **80**（=全圆） | full | full |

> **Apple 的刻度整体比 M3 紧一档多**，而且中段几乎没有跳变（5→7→10→14 是等差递增），
> M3 则是 4→8→12→16→28→48 的跳跃式。这是「苹果更克制、Google 更外放」的量化证据。
> 同时注意：**Apple 没有 28dp/48dp 这种大圆角**，需要圆就一路做到 pill。

其他圆角：`action_sheet_dialog_corner_radius 10`、`collab_pill_radius 12`、`library_pin_item_corner 10`、`foryou_mixes_corner_radius 6`、`default_monogram_radius 30`。

### 组件尺寸 —— 比 M3 更密

| 用途 | Apple | M3 |
|---|---|---|
| 主按钮高 | `button_a_height` **50dp** | 56dp |
| 列表行高 | `default_list_item_height` **48dp** | 56dp |
| 触控图标按钮 | `action_bar_button_size` **48dp** | 48dp（一致） |
| 头像 | `account_page_image_size` **48dp** | 40dp |
| 迷你播放器 | `compact_player_height` **88dp** | — |
| 表情条 | `emoji_bar_height` **52dp** | — |
| 徽标（大） | `calendar_badge_large_size` **48dp** | — |

### 排版刻度（sp）

```
11  ← default_min_text_size / minimum_font_size / lossless_badge_text_size / reactions_font_size
13  ← power_swoosh_footnote_text_size / ellipsize_more_text_size
15  ← header_page_a_subtitle_text_size / power_swoosh_subhead_text_size
17  ← header_page_a_title_text_size / lyrics_translations_menu_item_text_size
22  ← lyrics_line_secondary_text_size / lyrics_line_writers_credits_text_size
34  ← lyrics_line_text_size（歌词主行，是一个「展示级」尺寸）
```

> 工作区间是 **11 / 13 / 15 / 17**，比 M3 的 12 / 14 / 16 / 22 更小更密。
> **列表主标题只有 17sp**（M3 是 title-medium 16sp 或 title-large 22sp），
> 苹果靠 17sp + 字重差异撑层级，不靠大字号。

### 间距

```
4    ← connect_item_text_spacing_small
8    ← connect_item_view_padding / super_hero_social_badge_no_text_margin_bottom
10   ← dynamic_grid_item_spacing_gutter / app_grid_end_spacing
12   ← connect_item_text_spacing_large
14   ← action_button_space_margin_bottom / double_reactions_margin
16   ← default_padding / connect_view_padding / app_name_margin_horiz
20   ← dialog_padding / covers_padding_top / collection_footer_top_padding
24   ← collection_footer_bottom_padding
32   ← default_top_margin / current_player_margin_top
40   ← control_buttons_distance_padding
```

> 4dp 栅格 + **10/14 两个非 8 倍数的值**（网格间距用 10，按钮下边距用 14）。

---

## 五、Apple 的组件变体命名法（结构层面的最大启发）

他们的 layout 文件名暴露了一套**有限、命名的内容块词表**，页面由这些块拼装而成：

| 家族 | 变体 |
|---|---|
| 页面头部 | `header_page_a` `_b` `_b_artwork` `_b_common` `_b_no_artwork` `_c_a` `_c_b` `_c_c_d` `_c2` `_d` `_e` `_f` `_h` `_uber` |
| 区块头部 | `header_section_a` `_a3` `_b` `_b2` `_e` `_e2` `_e3` |
| 大列表行 | `large_list_a_item` `_b_item` `_c_item` `_c2_item` `_d*` `_e_item` |
| 小列表行 | `small_list_a_item` `_c_item` `_d_item` `_e_item` `_f_item` `_h_item` |
| 中列表行 | `medium_list_item` `medium_list_c3_item` |
| 网格 | `grid_a_c` `grid_b` `grid_b_square` `grid_d` `grid_d2` `grid_e` |
| 横滑网格 | `swiping_grid_a_c` `_b_standard` `_d` `_e` `_e7` `_l_friend` |
| 堆叠网格 | `stacked_grid_b` `_f` `_f4` |
| 按钮 | `button_a` `_a_inverse` `_a_inverse_subtext` `_a_multiroom` `_b` `_b_knockout` `_c` |
| 文字块 | `text_block_d` `_e`；`paragraph_a` `_a2` `_b` `_b2` `_c` |
| 气泡提示 | `bubble_tip_standard` `_actionable` `_empty` |
| 精选位 | `feature_b` `_b_vertical` `_j`；`power_swoosh_container_a` `_b` |
| 其它 | `mini_player` `artwork_view` `fastscroller` `expand_button` `view_badge_monogram` `view_motion_container` |

> **可迁移结论**：他们不是「一页一写」，而是**先穷举内容块的形态，再组合出页面**。
> 数量是有限的（大列表 5 种、小列表 6 种、头部 14 种），所以能保证全 app 一致。
> 我们的 mini program 现在正是「一页一写」——这是要改的核心。

---

## 六、待补

- [ ] Apple 列表项/头部的**逐元素解剖**（子 agent 产出 `APPLE-DESIGN.md`）
- [ ] Apple 的**动效时长与插值器**（`anim_*.xml` / `interpolator_*.xml`）
- [ ] Apple 的**矢量 shape 写法**（圆角/描边/内边距参数怎么落）
- [ ] 鹰角（明日方舟/终末地）的设计语言量化（子 agent 产出 `HYPERGRYPH-DESIGN.md`）
