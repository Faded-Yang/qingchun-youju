# Apple Music / Apple Classical for Android —— 设计模式逆向报告

> **数据来源**：`_research/apk/{apple-music,apple-classical}/`，全部数值实测自 `resources.arsc`
> 与 `res/**/*.xml`（二进制 XML 已解码为可读 XML，资源 ID 已全部解析为 `type/name=字面值`）。
>
> **方法**：本轮为完成本报告另写了三个工具（放在 `_research/apk/`）：
> - `arsc_decode.py` —— 自己实现的 `resources.arsc` 解码器。andrguard 4.1.4 的 `get_*_resources()`
>   在这个 APK 上全部抛异常，且会把**引用类型的值**错读成尺寸（例如把 `favorite_icon_width_16`
>   读成 `254.0547097690112sp`，真值是 `@dimen/default_padding` = **16dp**）。自写解码器正确解析
>   `Res_value` 的 8 种数据类型、递归解开引用链、并按 `uiMode` 分离 **day / night 两套值**。
> - `expand_all.py` —— 把 4947 个 XML 里的数字 ID 展开成可读形式（解析率 >99%，仅 388/390 处
>   非 public 图标 drawable 无法命名）。
> - `extract_anim_drawable.py` —— 动效与 shape drawable 的批量抽取。
> - 框架属性名取自 AOSP `public.xml`（`_research/apk/fw_public.xml`），因此 style 里的
>   `android:textSize` / `android:textColor` / `android:textAllCaps` 等都能确认而非猜测。
>
> **约定**：`dp` 与 `sp` 保留 Android 原值。**rpx = dp × 2**（375dp 设计宽 → 750rpx），
> 文末迁移结论里给出换算后的值。**未找到** = 该属性在文件中不存在或不适用。

---

## 0. 先说结论：他们的设计系统长什么样

Apple 这两个 app **确实建在 AndroidX Material 3 上**（`com.google.android.material.*`、M3 颜色前缀
674 条、`material` 175 条），所以「苹果味」完全来自他们自己叠加的那一层。这一层有四个特征：

1. **语义化颜色名 + 单一墨色 × 透明度**。文字层级不是调 4 个不同的灰，而是**同一个墨色**亮色
   `#3C3C43` / 暗色 `#EBEBF5`，靠 60% / 30% / 18% 三档透明度分层；填充色是 `#787880` 的
   8% / 12% / 16% / 20% 四档。这套值与本机 iOS 的 `secondaryLabel/tertiaryLabel/quaternaryLabel`
   **逐位相同** —— 他们把 iOS 的语义色体系原样移植到了 Android。
2. **一套 7 档圆角刻度**（3/5/7/10/14/24/80dp）**但并未被贯彻**：实测自有 shape drawable 里
   **字面 dp 值的使用次数远多于 token**（80dp 26 次、10dp 20 次、16dp 18 次，而 token
   `corner_radius_l` 仅 14 次）。token 存在，但很多 drawable 直接写死。
3. **分隔线是 0.25dp 的「发丝线」**，且用**半透明墨色**（`translucent_separator_color` = `#4a3c3c43`），
   不是 Material 的 1dp 实线。但在 toolbar / bottom nav 上他们又退回 **1dp 实色**（`separator_color`）。
   ——**同一个视觉元素有两套实现，这是刻意的：列表内发丝线，容器边界实线。**
4. **列表项按「信息密度」而非「页面」分变体**。a/b/c/d/e 不是五套设计，而是**五种信息槽位数**：
   纯文字 / 文字+64dp 封面+4 行 / 圆形头像+单标题 / 比例驱动的英雄行 / 2:3 海报+书签。
   选哪个由**这一行有几条元数据**决定，与它出现在哪个页面无关。

---

## 1. 列表项解剖

### 1.1 总表：尺寸与圆角

| 布局 | 封面尺寸 | 封面圆角 | 标题字号 | 副标题字号 | 行高 | 左/右内边距 | 垂直内边距 |
|---|---|---|---|---|---|---|---|
| `large_list_a_item` | 无 | — | `LargeListAText`（**未找到** textSize，继承） | 无 | 内容驱动，≥ 2×13dp + 1 行 | 0dp / 20dp | top 13dp, bottom 13dp |
| `large_list_a_item_library` | 无 | — | 同 a | 无 | 同上 | 同 a | 同 a |
| `large_list_b_item` | **64dp** | `corner_radius_s` **5dp** | `MediumListTitleStyle`（**未找到** textSize，仅 maxLines=1） | 12sp（`LargeListSecondaryTitle`，**全大写**）+ 15sp（`Subhead`）×2 | 64 + 8 + 4 = **76dp** | 0dp / 16dp（`paddingEnd`），文字块 `marginStart` 16dp | top 8dp, bottom 4dp |
| `large_list_c_item` | **48dp 圆形**（`circularImage=true`） | 圆形 | `SmallListATitleStyle` **17sp** | 无 | 48 + 4 + 4 = **56dp** | `paddingStart` `endMargin` **16dp** / 16dp | top 4dp, bottom 4dp |
| `large_list_c2_item` | **48dp 圆形** + 16dp 收藏图标 | 圆形 | `SmallListATitleStyle` **17sp** | 无 | 48 + 4 + 4 = **56dp** | 0dp / `endMargin` **16dp** | top 4dp, bottom 4dp |
| `large_list_d3` | **1:1 由高度反推**（`constraintDimensionRatio="W,1:1"`），`roundedBackground=true` | `corner_radius_s` **5dp** | `Subhead` **15sp** | caption 11sp `Caption2Emphasized` **全大写** + description 15sp + provider 13sp | **width/3.5 + 16dp**（guideline 8dp×2） | 文字块 `marginStart` 16dp ×2（图/文间距 16dp、右边距 16dp） | guideline 8dp / 8dp |
| `large_list_d2_station` | **1:1 由高度反推**（同 `height_calculation`） | **未找到**（未声明圆角） | `Body` **17sp** | caption 11sp + description 13sp（maxLines=3）+ provider 13sp | **width/3 + 16dp** | `marginStart/End` `endMargin` **16dp** | guideline 8dp / 8dp |
| `large_list_d_multiroom` | **64dp** | **未找到** | `MediumListTitleStyle`（maxLines 被覆盖为 2） | 15sp gray + 13sp + 15sp | 64 + 4 + 4 = **72dp**（另 `marginBottom` 16dp） | `paddingStart/End` **12dp** / 16dp | top 0dp |
| `large_list_e_item` | **100dp 宽**，`aspectRatio=0.666660`（**2:3**） | **未找到** | `Body` **17sp** | `FootnoteEmphasizedGray`（**未找到** textSize，继承 label 色） | 内容驱动（100dp 宽海报，高≈150dp） | 0dp / `smaller_margin_12` **12dp** | top 12dp, bottom 12dp |
| `small_list_a_item` | 无（有 28dp 序号条 + 28dp TV 图标） | — | `SmallListATitleStyle` **17sp** | `SmallListASubTitleStyle` **12sp** | `minHeight` = **48dp**（`small_list_image_height`），实际 48+4+4 = **56dp** | `popularity_frame` 宽 `endMargin` **16dp** / — | 文字块 top 4dp, bottom 4dp |
| `small_list_c_item` | **48dp** | **未找到** | `Body` **17sp** | `Footnote` **13sp**（默认 `gone`） | 48 + 4 + 4 = **56dp** | 0dp / 0dp（`marginStart` 16dp） | 图 top 4dp bottom 4dp；文字区 top **10dp** bottom **8dp** |
| `small_list_d_item` | **48dp**（外层 `paddingTop/Bottom` 8dp） | **未找到** | `SmallListATitleStyle` **17sp** | `SmallListASubTitleStyle` **12sp** | 48 + 8 + 8 = **64dp** | 文字块 `marginStart/End` **16dp** | 图容器 top 8dp, bottom 8dp |
| `small_list_h_item` | 无（左侧图标） | — | `Body` **17sp** | `Footnote` **13sp** | 内容驱动 | `paddingStart/End` **16dp** | 标题块 top 14dp bottom 14dp；副标题 top 16dp bottom 14dp |
| `medium_list_item` | **64dp**（可叠 `Monogram`，`initialsSize=25dp`） | **未找到** | `MediumListTitleStyle`（**未找到** textSize，maxLines=1） | `MediumListSubTitleStyle` **13sp** ×3（`paddingTop=2dp`） | 64 + 12 + 12 = **88dp** | 文字块 `paddingEnd` 16dp / — | top 12dp, bottom 12dp |
| `collection_page_list_item` | 无 | — | `SmallListATitleStyle` **17sp** | `SmallListASubTitleStyle` **12sp**（默认 `gone`） | **固定 48dp**（`default_list_item_height`） | `marginStart` 8dp（标题）/ `end_padding` **10dp** | 无（固定高，竖向居中链） |
| `collection_page_list_item_with_artwork` | **48dp** | `corner_radius_s` **5dp** | `SmallListATitleStyle` **17sp** | `ListFooterText` **12sp**（`system_gray`，`paddingBottom=3dp`） | **minHeight 56dp** | 图后 `marginEnd` 6dp，标题 `marginStart` 6dp | 无（56dp 固定） |
| `profile_list_item` | **48dp 圆形**（`Monogram` `radius=24dp`, `initialsSize=20dp`） | 圆形 | `Body` **17sp** | `Footnote` **13sp**（`system_gray`） | 48 + 8 + 8 = **64dp** | `marginStart/End` `endMargin` **16dp** | 图 top 8dp, bottom 8dp |

### 1.2 结构层次（从上到下）

```
large_list_a_item        Divider → [可选 checkbox(ViewStub→button_checkbox, marginEnd 16dp)]
                         → 标题 → Space(weight 1) → 右侧图标 26dp×26dp   ← 纯文字/操作行

large_list_b_item        [顶部 Divider(可选)] → 收藏图标 16dp → 封面 64dp(圆角 5dp)
                         → 文字块[次要标题 12sp 全大写 / 标题 / 副标题 ×2]  ← 最富的信息行
                         （封面与文字之间有 16dp 内缩 Divider）

large_list_c_item        封面 48dp 圆形 → [Divider] → 标题 17sp → 可染色图标    ← 紧凑导航行
large_list_c2_item       收藏图标 16dp → 封面 48dp 圆形 → [Divider] → 标题（居中）

large_list_d3            上 guideline 8dp / 下 guideline 8dp
                         → height_calculation Space (ratio H,3.5:1) → 封面 1:1
                         → [图-文间距 16dp] → [caption 全大写 / title / description / provider]
                         → 右边距 16dp → Divider（从图文交界处起，避让封面）

large_list_*_multiroom/room/artist   64dp 封面 → 4 行文字 → Divider(marginStart 12dp)

large_list_e_item        收藏图标 20dp → FrameLayout[海报 100dp 宽 2:3 + shows_bookmark_bar]
                         → [Body 17sp / FootnoteEmphasizedGray] → TrackActionButton
                         → TintableImageView(更多)  ← 视频/节目行

small_list_a_item        Divider(对齐 track_content) → popularity_frame 16dp 宽
                         → [序号条 28dp / DownloadProgressButton 可替换]
                         → [TV 图标 28dp] → [标题 17sp / 副标题 12sp]
                         → TrackActionButton  ← 曲目行

small_list_c_item        checkbox 28dp(marginEnd 12dp) → 封面 48dp → [Divider 对齐 title_area]
                         → [Body 17sp / Footnote 13sp] → 右侧图标   ← 选择行

small_list_d_item        Divider → checkbox 28dp → 收藏图标 16dp → 封面 48dp(+好友混音叠层)
                         → 榜位序号(minWidth 32dp) → [标题 17sp / 副标题 12sp]
                         → [下载按钮 32dp + 更多图标] (marginEnd 10dp)   ← 全功能曲目行

small_list_h_item        左侧图标 → [标题 17sp / 次要标题 13sp] → 副标题 17sp
                         → [勾选 / 前进箭头 / chevron]  ← 菜单·设置行

medium_list_item         收藏图标 20dp → 封面 64dp(+Monogram+社交徽章 35dp)
                         → [标题 / 副标题 13sp ×3] → TrackActionButton   ← 人物/电台行
```

### 1.3 为什么分成 a / b / c / d / e

不是五套视觉，而是**按「这一行携带几条元数据 + 封面是不是主视觉」分类**：

| 字母 | 定位 | 判据（来自文件） |
|---|---|---|
| **a** | **纯文字行 / 操作行** | 没有封面容器（`CustomImageView` 缺席），只有 `text + Space(weight=1) + 右侧 26dp 图标`，且用 `ViewStub` 可选插入 checkbox。用于「显示全部」「排序方式」这类不需要图像的行。 |
| **b** | **富信息行（封面 + 4 行文字）** | 唯一同时有 `large_list_playlist_image_height=64dp`、**16dp 小收藏标记**、以及 **4 个 `CustomTextView`**（含一个 12sp 全大写小标题）的变体。给歌单/专辑用。 |
| **c** | **紧凑导航行（圆形封面 + 单标题）** | 封面强制 `circularImage=true`（艺人/流派），且**只有一个标题**，`maxLines=1`。`c2` 只是多一个前置 16dp 收藏图标。 |
| **d** | **英雄行（比例驱动的封面）** | **只有 d 系列用 `Guideline` + `layout_constraintDimensionRatio` 把行高交给屏宽**（d3 用 `H,3.5:1`，d2_station 用 `H,3:1`），封面再按 `W,1:1` 反推成正方形。也就是说 d 的封面尺寸是**屏幕宽度的函数**，其余变体都是固定 dp。`d_multiroom` 是例外（退回固定 64dp）。 |
| **e** | **海报行（2:3 + 书签叠加）** | 唯一用 `aspectRatio=0.666660`（**2:3 竖版海报**）并 `include shows_bookmark_bar` 的变体；宽度固定 100dp。给 MV / 演唱会视频用。 |

**`small_list` 的字母含义与 `large_list` 不同**（同名 a/c/d 指代完全不同的槽位组合）——
`small_list_a` 是曲目行、`small_list_c` 是选择行、`small_list_d` 是全功能曲目行、
`small_list_h` 是菜单行。**两套字母表互不相通，这是他们命名体系里最容易被误读的地方。**

---

## 2. 页面头部解剖

### 2.1 头部形态分类

| 形态 | 布局 | 封面 | 标题 | 适用 |
|---|---|---|---|---|
| **A：水平缩略图 + 描述** | `header_page_a` = `[include single_image] + [include description]` | 由子布局决定，`paddingTop/Bottom` 16dp | **17sp**（`header_page_a_title_text_size`），`BodyEmphasized` | 编辑型歌单页（标题可编辑，含 `CustomEditText` hint "Add Title"） |
| **B：封面 + 大标题** | `header_page_b_artwork` = 封面(`aspectRatio=1.56`) + `header_page_b_common`(marginTop 18dp) | 全宽，比例 1.56；左下叠 64dp 副图 | **AutosizeTextView 32–36sp**（基准 `SystemFont40dp` 34sp），`minHeight=78dp`，maxLines 2 | 专辑/歌单页 |
| **B′：无封面** | `header_page_b_no_artwork`（418 字节，仅标题区） | 无 | 同上 | 纯文字页 |
| **C：大标题 + 右侧链接** | `header_page_c_a` | 无 | **32–36sp**（基准 34sp），`paddingTop=16dp` | 资料库顶层 |
| **D：全宽封面 + 播放键 + 3 行元数据** | `header_page_d` | 全宽 `aspectRatio=1.562`，中央播放键，右下 `duration`（白字 15sp，`paddingEnd/Bottom` 16dp） | **30sp**（`SystemFont32dp`） | 专辑/影片 |
| **E：全宽封面 + 可展开简介** | `header_page_e` | 全宽 1.562，`Space` 占位 actionBarSize | `ExpandCollapseTextView` 15sp，`maxCollapseLines=3`，`moreColor=color_primary` | 剧集 |
| **F：全宽封面 + 播放键 + 书签 + 双按钮** | `header_page_f` | 全宽 1.562 + `shows_bookmark_bar` | `PageHeader3`（**未找到** textSize）+ 11sp 全大写 + `Title2Pink` | 单集/影片 |
| **H：全宽封面 + 叠加标题 + 圆形播放钮** | `header_page_h` | `aspectRatio=1`（**正方形**） | `Title0Emphasized`（**未找到** textSize，仅 bold 字体） | 艺人页 |
| **UBER：纯图片条** | `header_page_uber` | 全宽 `aspectRatio=1.562`，**无圆角**，无标题 | 无 | 内容流顶部横幅 |

### 2.2 关键数值

| 项 | 值 | 来源 |
|---|---|---|
| 大标题字号 | **34sp 基准，Autosize 32–36sp** | `SystemFont40dp` + `as_minTextSize=32sp` / `as_maxTextSize=36sp` |
| 次级大标题 | **30sp** | `SystemFont32dp` |
| 标题副标题 | **20sp**（`SystemFont22dpGray`） | `header_page_b_common` |
| 小标题 | **17sp / 15sp** | `header_page_a_title_text_size` / `_subtitle_text_size` |
| 封面比例 | **1.562**（uber/d/e/f）、**1.56**（b）、**1.0**（h） | `header_page_uber_ratio` / `header_page_b_aspect_ratio` / `header_page_h_aspect_ratio` |
| 封面圆角 | **未找到**（`roundedBackground="false"`，全宽封面一律**直角**） | 各 header 布局 |
| 叠加副图 | **64dp**（`medium_list_image_height`），距左 16dp、距底 16dp | `header_page_b_artwork` |
| 迷你页头封面 | **102dp**，圆角 **5dp**（`corner_radius_s`），左内边距 **20dp** | `added_music_collection_page_header` |
| 圆形播放钮 | **36dp**（`header_play_button_size`） | `header_page_h` |
| 标题上/下边距 | **16dp / 7dp** | `top_level_page_title_top_margin` / `_bottom_margin` |
| 页脚上/下内边距 | **20dp / 24dp** | `collection_footer_top_padding` / `_bottom_padding` |
| 空态垂直留白 | **32dp** | `default_top_margin` / `larger_margin` |

### 2.3 操作按钮怎么排

三种排法，**互不混用**：

1. **单个 `PageHeaderActionButton` 居中**（`header_page_d`）：`FrameLayout` 里
   `PageHeaderActionButton`(`layout_gravity=0x00800013` 中央偏下) + 更多图标(`0x00800015` 右下)，
   外层上下各 16dp。
2. **左侧播放键 + 文案 + 右侧更多**（`header_page_e` / `f`）：
   `[播放键 8dp][文案 weight=1][更多 更多 marginEnd 8dp]`，`paddingStart` 16dp。
3. **等权双按钮**（`header_page_f`）：`PageHeaderActionButton` 宽 0dp `weight=1`
   + `TintableImageView`(更多) `marginEnd=8dp`。

`header_section_a/b/e` 是**区块标题**，不是页头：`header_section_a` 顶部先画 Divider，
再 `paddingTop 13dp / paddingBottom 10dp`，主标题 `MusicTitle2` **20sp**，
右侧「See All」`SubheadSystemPink`（`color_primary`）`marginStart 16dp`；
`header_section_b` 用 `minHeight 48dp` + `marginTop 12dp` + **1dp 实色** divider（`system_light_gray_2` = `#ffd1d1d6`）；
`header_section_e` 更接近缩进式：标题 `marginStart **64dp**`、上下 7dp/5dp，`BodyEmphasized` **17sp**。

`album_page_footer`：`paddingTop 20dp / paddingBottom 24dp / paddingStart/End 16dp`，
内含 `epoxy_layout_collection_page_footer` 与 11sp 全大写的 `collection_record_label`。

---

## 3. 按钮体系

### 3.1 对照表

| 按钮 | 高度 | 圆角 | 填充 / 描边 | 文字 | 按下态 |
|---|---|---|---|---|---|
| `button_a` | **50dp**（`buttona_height`） | **`corner_radius_pill` 80dp（全胶囊）** | 实心 `color_primary`（`#fffa233b` 亮 / `#fffa2d48` 暗）；**无描边** | `ButtonAStyle`，`textColor=button_a_text_color`（白），`singleLine` | 底变 `color_primary_pressed`（`#ffe00921` / `#ffff4661`），**文字降到 `white_alpha_25` = `#40ffffff`** |
| `button_a_inverse` | **50dp** | **80dp** | 默认 `inverse_button_a_background` = `tertiary_fill_color`(`#1f767680`)/暗色 `tertiary_background_color`；**无描边** | 同 button_a，用 `button_a_inverse_text_color` | **反相：底变 `color_primary`** |
| `button_a_inverse_subtext` | 50dp + 8dp 上边距 | 80dp | 同 inverse | 同上 + 下方 13sp `Footnote` 说明（`marginTop 8dp`，`secondary_label_color`） | 同 inverse |
| `button_b` | **minHeight 48dp**（`minimum_button_height`），label 高 44dp | **无（无背景 shape，靠 ripple）** | 无填充；`paddingLeft/Right 8dp`，label `paddingStart 5dp` | `ButtonB` **18sp**，`textColor=button_b_text_color`（state list），`ellipsize=2` | Material ripple（`?selectableItemBackground` 系列） |
| `button_b_knockout` | 同 b（48dp） | 无 | 同 b，但控件换成 `KnockoutButton` | `ButtonB` 18sp，**显式覆写 `textColor=#ff000000`** | 同上 |
| `button_c` | **48dp×48dp**（`minimum_button_height`） | 无（纯图标容器） | 无 | 无文字 | `ImageView` 用 `duplicateParentState="true"` —— **图标随父容器 pressed 态换 tint** |
| `button_checkbox` | wrap | 由 `addtomusic_checkbox` 决定（**未找到** 该 drawable 的圆角，因 ID 未在 public 表内） | `buttonTint=selector_color_primary` | — | `FuseCheckBox` 主题：`colorControlActivated/Normal = color_primary` |
| 播放/随机组 | play 按钮 **160dp 宽** | play 用 knockout（无圆角），两侧 shuffle/action 用 `button_c` | 上方 Divider（`marginStart 16dp`），外层 `paddingTop/Bottom 16dp`（collection 变体是 `padding 16dp`） | — | 各子按钮各自 |
| `download_progress_button` | 用作 32dp 宽（`download_item_image_size`），`collection_page_list_item` 里 `minWidth 24dp` | **未找到**（未读该布局内部） | — | — | — |

### 3.2 为什么这么分

- **button_a 是唯一「实心 + 胶囊」**，因此它是**页面级主操作**（订阅、登录、错误页重试）。
  注意：`error_page` 的重试按钮直接用 `ButtonAStyle` + 50dp —— 印证这个判断。
- **button_b 是「文字 + 图标」的次级操作**，靠 ripple 而不是底色表达可点，并且
  **压扁到 44dp 的 label 高度塞进 48dp 容器**，让文字在 48dp 里视觉居中。
  `knockout` 变体只是把文字强制成纯黑 —— 用在有色底上（`button_group_play_shuffle_action_buttons` 的播放键）。
- **button_c 是纯图标按钮**，所以它唯一的设计点就是 `duplicateParentState`：
  **按下态不是换背景，而是换图标 tint。** 这跟 Material 的 icon button（有水波纹容器）不同。
- **按下态在 a 上是「底色变深 + 文字变透」双向变化**（文字白 → 25% 白），这是很「物理」的做法：
  模拟按下时被压暗，而不是 Material 的 overlay 叠加。

### 3.3 两个 app 的按钮形状不一致（重要）

| | Apple Music | Apple Classical |
|---|---|---|
| `button_a_background` 圆角 | **`corner_radius_pill` = 80dp**（胶囊） | **8dp**（圆角矩形） |
| 品牌色 | `#fffa233b`（`key_color`） | `#ffff2d55`（`color_primary`）；另有 `pink` = `#fffa233b` |
| 按下态色 | `color_primary_pressed` = `#ffe00921` | `primary_accent_50` = `#80ff2d55`（50% alpha） |
| 禁用态 | `tertiary_fill_color` = `#1f767680` | `primary_accent_50` = `#80ff2d55`（**与按下态同色**） |

**结论：胶囊 vs 8dp 圆角是两个 app 各自的选择，不是 Apple 的统一规范。** 若要二选一，
Music 的胶囊 + 50dp 高更接近 iOS 观感。

---

## 4. 导航

### 4.1 底部导航 `bottom_navigation`

| 项 | 值 | 来源 |
|---|---|---|
| 控件 | `com.google.android.material.bottomnavigation.BottomNavigationView` | 是 **Material 组件**，非自研 |
| 背景 | `background_color_layer1` = `#ffffffff` 亮 / `#ff1c1c1e` 暗 | 注意暗色是 `#1C1C1E`（iOS 的 secondarySystemBackground 暗色），**不是纯黑** |
| 容器 elevation | **4dp**（`player_container_elevation`） | 加在 `bottom_navigation_tabs_frame` 上 |
| 控件自身 elevation | **0dp**（显式关掉 Material 默认阴影） | `app:elevation="0.0dip"` |
| 图标/文字选中态 | `itemIconTint` + `itemTextColor` 共用 `selector_bottom_navigation_text`（ColorStateList） | 选中 = 变色，**无药丸形指示器** |
| 文字外观 | `itemTextAppearanceActive` = `BottomNavigationView.Active`、`Inactive` = `BottomNavigationView`，两者 `fontFamily = @font/medium` | 选中态靠 weight 而非字号 |
| 文字字号 | `bottom_navigation_view_textsize` = **11dp**；备用 `_alt` = **9dp** | ⚠ **单位是 dp 不是 sp**（他们自己的写法） |
| 标签可见性 | `app:labelVisibilityMode="1"` = **LABELED**（图标 + 文字常显） | |
| 顶部连线 | 1dp 实色 `separator_color`（`#ffc6c6c8` / `#ff38383a`） | 独于列表的 0.25dp 发丝线 |
| 高度 | **未找到** 显式的 bottom nav 高度 dimen（走 Material 默认） | |
| 图标尺寸 | **未找到** 显式 dimen（走 Material 默认 24dp） | |

下方还叠了一个 `CoordinatorLayout` 装 `player`，所以底部导航 + 迷你播放器是**分层叠加**关系。

### 4.2 顶部栏：滚动前后

| 布局 | 高度 | 背景 | 标题 | 滚动行为 |
|---|---|---|---|---|
| `basic_toolbar` | `?attr/actionBarSize`（标准 56dp），elevation 0 | `background_color`（白/黑） | `ToolBarStyleText` **19sp**，`maxLines=1`，`selector_toolbar_text` | **不滚动**；底部 1dp 实色 `separator_color` |
| `toolbar_actionbar` | 同上 | 同上 | 同上 + 右侧 `right_text_view`（同 19sp，默认 `gone`） | **不滚动**；`contentInset` 四边均 **16dp** |
| `toolbar_collapsing_actionbar` | `WRAP_CONTENT`，elevation 0 | 无显式背景 | 同 19sp，另加中央 `center_text_view`（11sp 全大写灰） | `layout_scrollFlags=0x3`（**scroll + enterAlways**）；`Toolbar` `layout_collapseMode=1`（**pin 固定**）；`app_bar_view_container` `layout_collapseMode=2`（**parallax**，`collapseParallaxMultiplier=1.0`） |

折叠页头内部：`header_page_layout` `paddingTop 4dp / marginBottom 5dp / marginStart&End 16dp`；
大标题 `SystemFont40dp` 34sp、Autosize 32–36sp、`maxLines 2`；
右侧副标题**显式 14sp**（默认15sp）`system_gray`，`paddingTop/Bottom 16dp`、`paddingStart 16dp`。

**滚动后的行为**：Toolbar 用 `collapseMode=pin` **钉在顶部**，页头内容用 `parallax` 以 1:1 速率
被推走 —— 所以滚起来的效果是「标题栏先露出，大标题同速上移」，**不是 iOS 那种标题缩小变形**。
（`AutosizeTextView` 只处理**换行时**的 32↔36sp 自适应，与滚动无关。）

### 4.3 分段控件

| 布局 | 值 |
|---|---|
| `custom_sliding_tab_layout` | `CustomTextView`，`textSize="16.0dip"`（⚠ 写死为 **dip**），`singleLine`，`textColor=@drawable/custom_sliding_tab_textcolor`（state list），背景 `?selectableItemBackground`，style `DefaultTitle` 17sp —— **显式 16dip 覆盖 style 的 17sp**，实际取 **16dp** |
| `tab_header_item` | `CustomTextView`，`gravity=center`，**`paddingTop 4dp` / `paddingBottom 12dp`**，**`textAllCaps=true`**，style `DefaultFontMedium`（`fontFamily=@font/medium`）；文字**字号未找到**（继承） |

---

## 5. 气泡 / 提示 / 空态

### 5.1 Bubble tip

| 变体 | 结构 | 圆角 | 阴影 | 内边距 | 文字 | 说明 |
|---|---|---|---|---|---|---|
| `bubble_tip_standard` | `MaterialCardView` → `ConstraintLayout`（4 条 Guideline）→ 符号 / 标题 / 副标题 / 关闭 | **`corner_radius_l` = 10dp** | **`tooltip_shadow_elevation` = 6dp** | 上下 **11dp**（`tooltip_margin_vertical`）、左右 **13dp**（`tooltip_margin_horizontal`）、文字距符号 **11dp**（`tooltip_margin_text_horizontal`） | 标题 `BodyEmphasized` **17sp**；副标题 `Subhead` **15sp** + `marginTop 4dp`（`secondary_label_color`） | 关闭图标 tint = `quaternary_label_color`，自身 padding 13dp/11dp（**放大热区**） |
| `bubble_tip_actionable` | 同上，另加 `Barrier` + **`androidx.compose.ui.platform.ComposeView`** | 同 | 同 | 同 + ComposeView `paddingHorizontal 13dp` | 同 | **操作区用 Jetpack Compose 实现**，与 XML 混排 |
| `bubble_tip_empty` | 仅一个 `MaterialCardView`，`WRAP_CONTENT` | **未找到**（未声明 `cardCornerRadius`） | 6dp | — | — | 空壳容器 |

卡片底色 `tooltip_background_color`：亮色 = `background_color`（白），
暗色 = `secondary_background_color`（`#fff2f2f7`）—— **暗色下气泡离屏方向反了**，
说明这个 token 的组合是亮色思路的产物。
另有 `tooltip_corner_radius` = 2dp、`tooltip_arrow_height` = 13dp、`tooltip_image_width/height` = 64dp、
`tooltip_symbol_width/height` = 45dp/50dp、`tooltip_width_percent` = 1、`tooltip_y_offset_touch` = 16dp
等一整套 tooltip 尺寸（多数供 AndroidX Tooltip 用）。

### 5.2 空态

| 布局 | 实现 | 关键值 |
|---|---|---|
| `empty_layout` | **只有一个 `<Space>`，0dp × 0dp** | 字面意义上的空布局 —— 用来在 RecyclerView 里「占位但不显示」 |
| `empty_item` | `CustomTextView`，`layout_height="0.0dip"`，`gravity=center`，`DefaultFont` | 高 0dp，纯占位 |
| `empty_large_list_item` | 高 **48dp**（`small_list_image_height`）的 `LinearLayout`，`marginTop/Bottom 4dp`，`paddingStart 16dp`，内含 Divider | 用来**保持列表分隔线连续**而不显示内容 |
| `error_page` | 垂直居中：Logo（`apple_music_logo_text`，`scaleX/Y = 2.5`，`paddingBottom 60dp`）→ 标题 `MusicTitle2` **20sp** → 描述 `SystemFont22dpGray` **20sp** → 按钮 | 文字左右 `larger_margin` = **32dp**；标题/描述 `paddingBottom 16dp`；按钮区 `paddingTop` `default_top_margin` = **32dp**；按钮 = `ButtonAStyle` **50dp** |
| `search_no_results` | 垂直+水平居中，`paddingStart/End 16dp` | 标题 `Title2Emphasized`（**bold 字体**，字号未找到），`marginBottom` `search_no_results_padding` = **9dp**；正文 `Body` **17sp**；`visibility=gone` 默认 |

**空态设计的一致性**：四个空态（`empty_layout` / `empty_item` / `empty_large_list_item`）里
**三个是纯占位器**（0dp 或 48dp 的分隔线保持器），只有 `error_page` 与 `search_no_results`
才是真正的「可见空态」。也就是说 Apple 的策略是：**列表内不显示空文案，只在整页无内容时讲话。**

---

## 6. 动效

### 6.1 文件数量

| app | `anim_*.xml` | `animator_*.xml` | 合计 | `interpolator_*.xml` |
|---|---|---|---|---|
| Apple Music | 67 | 35 | **102** | 16 |
| Apple Classical | 47 | 44 | **91** | 20 |

### 6.2 时长直方图 —— 关键区分

我把动画按文件名前缀分成「AndroidX/Material 库自带」与「Apple 自有」两类
（库前缀：`abc_ / mtrl_ / m3_ / material_ / design_ / nav_ / fragment_ / btn_ / glance_ / mr_ / exo_ /
cast_ / linear_indeterminate_` 等）。

**Apple 自有动画的时长（全部）：**

| 时长 | 出现次数 | 用在哪 |
|---|---|---|
| **50 ms** | 1 | `anim_share_lyrics_sheet_fade_in`（歌词分享面板淡入） |
| **150 ms** | 1 | `anim_activity_fade_out` |
| **200 ms** | 1 | `anim_activity_fade_in` |
| **250 ms** | **6** | 全部 6 个 `anim_activity_slide_*`（左/右/上/下 进出台） |
| **300 ms** | 1 | `anim_activity_slide_down` |
| **500 ms** | 1 | `anim_rotation_anim`（0→360° 旋转） |
| **2000 ms** | 4 | `anim_progress_indeterminate_horizontal_rect1/2`（不确定进度条循环） |
| `@android:integer/config_shortAnimTime` | 2 | 解析后指向框架 `config_shortAnimTime` |

**库自带动画的时长（前几名）：** `0`(66)、`150`(57)、`100`(46)、`300`(45)、`200`(39)、
`166`(36)、`16`(30)、`33`(14)、`183`(15)、`316`(15)、`120`(12)、`50`(12)…

**结论 —— 这是全报告最有价值的一条：**

- **Apple 自有的转场只有三档：150 / 200 / 250 ms，活动转场统一 250 ms。**
  这跟 iOS 的观感一致（iOS 标准转场 ≈ 250–350 ms），而且**没有一档落在 Material 最爱的
  `300 ms` 上**（300ms 在他们这里只出现 1 次，是 `slide_down`）。
- **他们**没有**定义一档自定义缓动**：自有转场全部引用框架的
  `@android:anim/...` 或 `fast_out_slow_in`（`cubic-bezier(0.4, 0, 0.2, 1)`），
  只有 `anim_activity_hold` 完全没写插值器。
- **160/180 ms 这一档完全是 Material 库带来的**（ripple / state-list / checkbox 动画）。
  即：**「苹果的节奏」= 250ms 转场；「Material 的节奏」= 100–200ms 状态切换。**

### 6.3 插值器：控制点原文

全部 `interpolator_*.xml` 都是 `pathInterpolator`（除一个 `linearInterpolator`）：

| 文件 | 类型 | 控制点 / pathData |
|---|---|---|
| `fast_out_slow_in` | pathInterpolator | `controlX1=0.4, controlY1=0.0, controlX2=0.2, controlY2=1.0` |
| `mr_fast_out_slow_in` | pathInterpolator | 同上（重复定义） |
| `mr_linear_out_slow_in` | pathInterpolator | `0.0, 0.0, 0.2, 1.0` |
| `mtrl_fast_out_slow_in`（仅 classical） | pathInterpolator | `0.4, 0.0, 0.2, 1.0` |
| `mtrl_fast_out_linear_in`（仅 classical） | pathInterpolator | `0.4, 0.0, 1.0, 1.0` |
| `mtrl_linear_out_slow_in`（仅 classical） | pathInterpolator | `0.0, 0.0, 0.2, 1.0` |
| `mtrl_linear` | linearInterpolator | — |
| `btn_radio_to_{on,off}_mtrl_animation_interpolator_0` | pathInterpolator | `M 0,0 c 0.4,0 0.4,1 1,1` |
| `btn_checkbox_{checked,unchecked}_..._interpolator_0` | pathInterpolator | `M 0,0 l 1,0 l 0,1`（= 阶跃） |
| `btn_checkbox_{checked,unchecked}_..._interpolator_1` | pathInterpolator | `M 0,0 c 0.33333333,0 0,1 1,1` |
| `glance_*`（8 个，两 app 各 4） | pathInterpolator | 与对应 `btn_*` 相同 |
| `m3_sys_motion_easing_emphasized` | pathInterpolator | `pathData` 字符串：`M 0,0 C 0.05,0 0.133333,0.06 0.166666,0.4 C 0.208333,0.82 0.25…` |
| `m3_sys_motion_easing_emphasized_accelerate` | pathInterpolator | `0.3, 0, 0.8, …`（x2/y2 被截断，来自 `@dimen/m3_sys_motion_easing_*`） |
| `m3_sys_motion_easing_emphasized_decelerate` | pathInterpolator | `0.1, 0.7, 0.1, …` |
| `m3_sys_motion_easing_linear` | pathInterpolator | `0, 0, 1, 1` |
| `m3_sys_motion_easing_standard` | pathInterpolator | `0.2, 0, 0, 1` |
| `m3_sys_motion_easing_standard_accelerate` | pathInterpolator | `0.3, 0, 1, …` |
| `m3_sys_motion_easing_standard_decelerate` | pathInterpolator | `0, 0, 0, 1` |

**写在动画文件内部的 pathInterpolator**（不是独立文件）：

| 文件 | 控制点 |
|---|---|
| `anim_mtrl_card_lowers_interpolator`（两 app） | `0.4, 0.0, 0.6, 1.0` |
| `animator_linear_indeterminate_line1_head_interpolator` | `0.2, 0.0, 0.8, 1.0` |
| `animator_linear_indeterminate_line1_tail_interpolator` | `0.4, 0.0, 1.0, 1.0` |
| `animator_linear_indeterminate_line2_head_interpolator` | `0.0, 0.0, 0.65, 1.0` |
| `animator_linear_indeterminate_line2_tail_interpolator` | `0.1, 0.0, 0.45, 1.0` |
| `anim_progress_indeterminate_horizontal_rect1_scalex` | `M 0 0 L 0.3665 0 C 0.47252618112021,0.062409910275 0.61541608570164,0.5 0.68325,0.5 C 0.75475061236836,0.5 0.75725829093844,0.814510098964 1.0,1.0` |
| `anim_progress_indeterminate_horizontal_rect1_translatex` | `M 0.0,0.0 L 0.2 0 C 0.3958333333336,0.0 0.474845090492,0.206797621729 0.5916666666664,0.417082932942 C 0.7151610251224,0.639379624869 0.81625,0.974556908664 1.0,1.0` |

**归纳他们的动效节奏：**

1. **转场 250 ms + `fast_out_slow_in`（0.4,0,0.2,1）** —— 这就是「苹果味」的全部配方。
2. **淡入比淡出慢**：`activity_fade_in` 200ms vs `activity_fade_out` 150ms。**进场慢、退场快。**
3. **滑动转场一律 250ms**，不区分方向。
4. **进度/循环动画才用长时长**（2000ms）与线性插值 —— 功能性动画不做缓动。
5. 状态切换类（checkbox/radio）全部 **166/183/316 ms + 自定义 pathInterpolator**，
   这是 Material 库带来的、**不是** Apple 的设计。

---

## 7. 图标 / 矢量图形：shape drawable 如何表达卡片 / 胶囊 / 分隔线

### 7.1 数量与构成

| app | `drawable_*.xml` 总数 | 含 shape/ripple/inset/layer-list | 根元素分布 |
|---|---|---|---|
| Apple Music | **1477** | **226** | `pathInterpolator` 616、`vector` 460、**`shape` 140**、`selector` 105、`item` 56、`bitmap` 25、`set` 21、`target` 17、`gradient` 11、`ripple` 9、`objectAnimator` 6、`inset` 5 |
| Apple Classical | **403** | **65** | `vector` 174、`selector` 51、**`shape` 37**、`objectAnimator` 36、`item` 32、`bitmap` 25、`target` 20、`gradient` 15、`inset` 3、`ripple` 3 |

> ⚠ **`pathInterpolator` 616 个（Music）不是图标** —— 是每个 vector 图标的
> `animated-vector` 配套插值器文件被平铺进 `drawable/`。实际图标是 460 个 `vector`。

### 7.2 圆角 token vs 字面值（**关键发现**）

| 用法 | Music 中出现次数 |
|---|---|
| `corner_radius_l`（10dp） | 14 |
| `corner_radius_pill`（80dp） | 9 |
| `corner_radius_s`（5dp） | 3 |
| `corner_radius_xl`（14dp） | 1 |
| `corner_radius_m`（7dp） | 1 |
| `corner_radius_xs` / `corner_radius_xxl` | **0** |

**字面 `android:radius` 值的使用次数（Music）：**

| 值 | 次数 | | 值 | 次数 |
|---|---|---|---|---|
| **80dp** | **26** | | 6.0dip | 6 |
| **10dp** | **20** | | 4.0dip | 6 |
| **16dp** | **18** | | 1.75dp | 6 |
| 0.75dp | 9 | | 5.0dip | 5 |
| 40.0dip | 8 | | 8.0dip | 5 |
| 17.0dip | 8 | | 2dp | 4 |
| 24dp | 3 | | 12dp | 2 |
| 2.0dip | 6 | | `corner_radius_s` | 2 |

**结论：它们的圆角 token 覆盖不全。** `80dp` 出现 26 次（远超 `corner_radius_pill` 的 9 次）、
`16dp` 出现 18 次（**刻度里根本没有 16dp**）、`40dp` / `17dp` / `1.75dp` / `0.75dp` 都是刻度外的值。
Classical 更彻底 —— **一个 `corner_radius_*` token 都没用**，全部字面值
（`2dip`×6、`2dp`×4、`10dip`×4、`8dip`×3、`16dip`×2、`100dip`×2、`5dip`、`4dip`、`4dp`、`16dp`、`0dp`）。

### 7.3 代表性 shape drawable（Music）

| 文件 | 根 | 形状 | 圆角 | solid | stroke 宽/色 | padding | size | 用途推断 |
|---|---|---|---|---|---|---|---|---|
| `button_a_background` | selector | rect | **`corner_radius_pill` 80dp**（3 个 item 同值） | 常态 `color_primary` `#fffa233b`；按下 `color_primary_pressed` `#ffe00921`；禁用 `tertiary_fill_color` `#1f767680` | 无 | — | — | **主按钮 = 胶囊**；三态各自一个 shape |
| `button_a_inverse_background` | selector | rect | **80dp** | 按下 `color_primary`；其余 `inverse_button_a_background`(`tertiary_fill_color`) | 无 | — | — | 反相按钮：**按下才上品牌色** |
| `follow_button_shape` | selector | rect | **80dp** | `state_checked=false` → `color_primary`；`=true` → `tertiary_fill_color`；`state_pressed` → `color_primary_pressed` | 无 | — | — | 关注按钮，**用 checked 而不是 pressed 表达已关注** |
| `artwork_background_rectangle` | shape | rect | **`corner_radius_s` 5dp** | `secondary_background_color` `#fff2f2f7` / 暗 `#ff1c1c1e` | **`image_border_stroke_width` 0.25dp**，色 `rounded_image_stroke_color` `#1a000000` / 暗 `tertiary_label_color` `#4d3c3c43` | — | — | **封面占位底 + 0.25dp 描边** |
| `bg_collaborator_pill` | shape | rect | `collab_pill_radius` **12dp**（**名字叫 pill 但不是 80dp**） | `white_alpha_10` `#1affffff` | **0.25dp**，色 `white_alpha_4` `#0affffff` | — | — | 协作者标签：**极低对比度**（4% 白描边） |
| `bg_entitled_live_badge` | shape | rect | **10dp** 字面 | `key_color` `#fffa233b` | 无 | — | — | LIVE 徽标，与气泡同圆角 |
| `bg_entitled_upcoming_badge` | shape | rect | **10dp** | `#ffefeff4` | 无 | — | — | 预告徽标 |
| `bg_lossless_audio_badge` | selector | rect | `corner_radius_s` **5dp** ×2 | `#0dffffff` / `#14ffffff` | 无 | — | — | 无损音频徽标，**5% / 8% 白**，几乎不可见 |
| `auc_content_badge_shape` | shape | rect | `8.0dip` | `#ffffffff` | `1.0px`，色 `#ffffffff` | — | — | 角标 |
| `badge_background_rectangle` | shape | rect | `2.0dip` | 透明 | `1.0dip`，色 `gray_4d` `#ff4d4d4d` | — | — | 显式标签（E 标） |
| `nav_head_monogram_gradient` | shape | **oval** | — | — | — | — | — | `<gradient startColor=#ff848993 endColor=#ffa5abb8 angle=90 type=linear>`，**首字母头像的渐变底** |
| `artwork_background_circle` | shape | **oval** | — | `#ff1c1c1e` | 无 | — | — | 圆形播放钮底色 |
| `artwork_foreground_ripple_circle` | ripple | oval | — | `#ff1c1c1e` | — | — | — | 圆形 ripple 前景（配合上一行） |
| `appwidget_background` | shape | rect | **16dp** 字面 | — | — | — | — | `<gradient angle=270>` |
| `appwidget_image_container_background` | shape | rect | `6.0dip` | `#33ffffff`（20% 白） | 无 | — | `width=100.0dip` | 小组件图容器 |
| `appwidget_imageview_background` | shape | rect | `5.0dip` | `#26ffffff`（15% 白） | 无 | — | — | 小组件图片底 |
| `appwidget_empty_text_shape` | shape | rect | `3.0dip` | `#26ffffff` | 无 | — | — | 空文本占位 |
| `appwidget_listening_activity_platter` | shape | rect | `16.0dip` | `#33ffffff` | 无 | — | — | 正在收听卡片 |
| `appwidget_pins_action_platter` | shape | **oval** | — | `#b3000000`（70% 黑） | 无 | — | — | 圆形操作底 |
| `bg_classical_tooltip`（出现在 Music 目录，属古典乐资源） | shape | rect | `10.0dip` | `#ff2c2c2e` | **`3.0dip`**，色 `tooltip_classical_background_color` | 四边 `0.0dip` | — | ⚠ **3dp 描边**是极少数粗描边之一 |
| `bg_multiply_radio_full_schedule_platter` | ripple | oval | — | `#2e767680`（`quaternary_fill`） | — | — | `width=38dp` | 电台排期圆钮 |
| `bg_lyrics_line_ripple` | ripple | rect | `16dp` ×2 | 透明 | — | — | — | 歌词行点击 |
| `artist_legibility_gradient_top` / `_bottom` | shape | — | — | — | — | — | — | `<gradient angle=270>`，**艺人页可读性蒙版** |

### 7.4 分隔线的画法（3 种，别混用）

| 场景 | 实现 | 值 |
|---|---|---|
| 列表行内 | `style="@style/Divider"` → `<View>` + `android:background=translucent_separator_color` | 高 **0.25dp**，色 **`#4a3c3c43`（29% 墨）** / 暗 `#a6545458` |
| Toolbar / 底部导航边界 | 直接 `<View>`，**不用 `Divider` style** | 高 **1dp**，色 `separator_color` = **`#ffc6c6c8`（不透明）** / 暗 `#ff38383a` |
| 区块标题分隔（`header_section_b`） | 直接 `<View>` | 高 **0.25dp**，色 **`system_light_gray_2` = `#ffd1d1d6`（不透明）** |

**规律**：**细线用半透明、粗线用不透明。** 0.25dp 配 29% 墨色在视觉上等效于实色发丝线；
1dp 若也用半透明会显脏，所以换成实色。

### 7.5 阴影 / 层次

Apple 基本不用 `elevation`：

| 位置 | elevation |
|---|---|
| `AppBarLayout`（全部三个 toolbar） | **0dp**（显式关闭） |
| `BottomNavigationView`（控件自身） | **0dp**（显式关闭） |
| `bottom_navigation_tabs_frame`（外层容器） | **4dp**（`player_container_elevation`） |
| `MaterialCardView`（bubble tip） | **6dp**（`tooltip_shadow_elevation`） |
| `SocialBadge`（style） | **6dp** |
| 其他 | 全部靠 **1dp/0.25dp 分隔线** 而非阴影分层 |

`shadow_start_color` = `#37000000`（21% 黑）、`shadow_end_color` = `#00000000` 是自定义渐隐阴影用的两端色。

---

## 8. 配色与透明度体系

### 8.1 核心机制：单一墨色 × 透明度

这是全报告最重要的结构发现。**亮色与暗色的 RGB 基准是同一个「墨色」，只改透明度：**

| 语义 | 亮色 ARGB | 亮色 α | 亮色 RGB | 暗色 ARGB | 暗色 α | 暗色 RGB |
|---|---|---|---|---|---|---|
| `label_color`（一级） | `@android:color/black` | 100% | `#000000` | `@android:color/white` | 100% | `#FFFFFF` |
| `secondary_label_color`（二级） | `#993c3c43` | **60%** (0x99) | `#3C3C43` | `#99ebebf5` | **60%** | `#EBEBF5` |
| `tertiary_label_color`（三级） | `#4d3c3c43` | **30%** (0x4d) | `#3C3C43` | `#4debebf5` | **30%** | `#EBEBF5` |
| `quaternary_label_color`（四级） | `#2e3c3c43` | **18%** (0x2e) | `#3C3C43` | `#29ebebf5` | **16%** (0x29) | `#EBEBF5` |

**亮色墨色基准 = `#3C3C43`，暗色墨色基准 = `#EBEBF5`，两者在三档里逐位一致**（除四级暗色是 16% 而非 18%）。
这与 iOS 的 `secondaryLabel`(60%) / `tertiaryLabel`(30%) / `quaternaryLabel`(18%) 完全对应。

**填充色是另一条基准轴：**

| 语义 | 亮色 ARGB | 亮色 α | 暗色 ARGB | 暗色 α | 基准 RGB |
|---|---|---|---|---|---|
| `quaternary_fill_color` | `#14747480` | **8%** (0x14) | `#2e767680` | **18%** (0x2e) | `#747480` / `#767680` |
| `tertiary_fill_color` | `#1f767680` | **12%** (0x1f) | `#3d767680` | **24%** (0x3d) | `#767680` |
| `secondary_fill_color` | `#29787880` | **16%** (0x29) | `#52787880` | **32%** (0x52) | `#787880` |
| `primary_fill_color` | `#33787880` | **20%** (0x33) | `#5c787880` | **36%** (0x5c) | `#787880` |

**规律：暗色的填充透明度是亮色的 2 倍**（8→18≈2.25×、12→24=2×、16→32=2×、20→36=1.8×）。
填充基准集中在 `#767680`/`#787880`（一个略带蓝的灰），**与文字墨色 `#3C3C43` 是两个不同的基准**。

### 8.2 完整语义色清单（Apple Music）

#### (a) label 层级

| 名称 | 亮 | 暗 | 用途 |
|---|---|---|---|
| `label_color` | `@android:color/black` | `@android:color/white` | 一级文字 |
| `secondary_label_color` | `#993c3c43` | `#99ebebf5` | 二级文字（副标题） |
| `tertiary_label_color` | `#4d3c3c43` | `#4debebf5` | 三级文字 / 禁用 / 图片描边（暗） |
| `quaternary_label_color` | `#2e3c3c43` | `#29ebebf5` | 四级（关闭图标、占位） |
| `alt_label_color` | `#f9000000` | `#f9ffffff` | 98% 文字（近似纯色） |
| `label_color_alpha_70` | `#b3000000` | `#b3ffffff` | 70% 文字 |
| `label_color_alpha_90` | `#e6000000` | `#e6ffffff` | 90% 文字 |
| `label_alpha_20` | `#33000000` | `#33ffffff` | 20% 文字 |
| `secondary_label_color_dim_20` | `#1f3c3c43` | `#1febebf5` | 12% 文字（**不随主题变透明度**） |
| `secondary_label_color_dim_70` | `#6b3c3c43` | `#6bebebf5` | 42% 文字 |
| `secondary_vibrant_label_color` | `#e63c3c43` | `#d9ebebf5` | 90%/85% 高对比文字（有色底上） |
| `gray_text` | `#ff8e8e93` | — | 与 `system_gray` 同值 |

#### (b) fill 层级

| 名称 | 亮 | 暗 | 用途 |
|---|---|---|---|
| `primary_fill_color` | `#33787880` | `#5c787880` | 20% / 36% 填充 |
| `secondary_fill_color` | `#29787880` | `#52787880` | 16% / 32% 填充 |
| `tertiary_fill_color` | `#1f767680` | `#3d767680` | 12% / 24% 填充（**按钮禁用态**） |
| `tertiary_fill_color_opaque` | `#ffeeeeef` | `#ff3e3e41` | 不透明版 |
| `quaternary_fill_color` | `#14747480` | `#2e767680` | 8% / 18% 填充 |
| `dark_quaternary_fill` | — | `#2e747480` | 暗色专用 |
| `light_quaternary_fill` | `#14747480` | — | 亮色专用 |

#### (c) system 色

| 名称 | 亮 | 暗 | 备注 |
|---|---|---|---|
| `system_gray` | `#ff8e8e93` | **无暗色变体** | = iOS systemGray |
| `system_gray_2` | `#ffaeaeb2` | `#ff636366` | = iOS systemGray2 |
| `system_light_gray` | `#ffe5e5ea` | `#ff2c2c2e` | |
| `system_light_gray_2` | `#ffd1d1d6` | **无** | `header_section_b` 的 divider |
| `system_ultra_light_gray` | `#fff9f9fe` | **无** | |
| `system_red` | `#ffff3b30` | **无** | = iOS systemRed |
| `system_green` | `#ff11d964` | **无** | |

#### (d) 品牌 / 强调色

| 名称 | 亮 | 暗 | 用途 |
|---|---|---|---|
| `key_color` | **`#fffa233b`** | **`#fffa2d48`** | 品牌主色（Apple Music 红） |
| `color_primary` | `@color/key_color` → `#fffa233b` | 继承 | 全局强调色 |
| `color_primary_pressed` | `#ffe00921` | `#ffff4661` | 按下 |
| `color_primary_rollover` | `#ffc60007` | `#ffff5f7a` | hover |
| `color_primary_disabled` | `#fffa233b` | `#fffa2d48` | 禁用（**与常态同值**） |
| `color_primary_disabled_track` | `#33fa233b` | — | 20% 品牌色 |
| `color_primary_gradient_start` | `#fffb5c74` | — | 渐变起 |
| `color_primary_crossfade_bottom` | `#60fb5c74` | — | 交叉淡出 |
| `pink`（Classical 目录） | `#fffa233b` | — | |

#### (e) 分隔线 / 描边

| 名称 | 亮 | 暗 | 用途 |
|---|---|---|---|
| `separator_color` | `#ffc6c6c8` | `#ff38383a` | **不透明**，toolbar / 底导边界，**1dp** |
| `translucent_separator_color` | `#4a3c3c43` | `#a6545458` | **29% / 65%**，列表行，**0.25dp** |
| `rounded_image_stroke_color` | `#1a000000` | `@color/tertiary_label_color` | 封面描边 **0.25dp** |
| `detail_page_header_image_stroke_color` | `#1a999999` | — | 页头封面描边 |
| `gray_divider` | `#ffefefef` | — | |

#### (f) 背景 / 表面

| 名称 | 亮 | 暗 | 用途 |
|---|---|---|---|
| `background_color` | `@android:color/white` | `@android:color/black` | 页面底色 |
| `background_color_layer1` | `@android:color/white` | `#ff1c1c1e` | **底导背景**（暗色不是纯黑） |
| `secondary_background_color` | `#fff2f2f7` | `#ff1c1c1e` | 次级表面（`artwork_background_rectangle`、暗色气泡） |
| `tertiary_background_color` | `@android:color/white` | `#ff2c2c2e` | 三级表面 |
| `tooltip_background_color` | `@color/background_color` | `@color/secondary_background_color` | 气泡 |
| `snack_bar_color` | `#ff2c2c2e` | `@android:color/black` | |
| `popUpViewBackground`（Classical） | `#ffffffff` | — | |
| `bottom_navigation_background` | `#fff9f9f9` | — | （被 `background_color_layer1` 覆盖） |
| `settings_background_color` | `@color/background_color` | — | |
| `artist_badge_background` | `@color/white_alpha_15` `#26ffffff` | — | |

#### (g) 状态色

| 名称 | 亮 | 暗 |
|---|---|---|
| `call_notification_answer_color` | `#ff1d873b` | — |
| `call_notification_decline_color` | `#ffd93025` | — |
| `error_color_material_light` | `#ffff5722` | — |
| `error_color_material_dark` | — | `#ffff7043` |
| `tryout` | `#ffff0000` | — |

> **注意**：这些「状态色」全是 **Material 遗留**（`*_material_*`），
> Apple **没有自建成功/警告/错误语义色**（`system_red` / `system_green` 是仅有的两个 system 色，
> 且无暗色变体）。**状态表达在他们的体系里是空白的。**

#### (h) 未归类 / 特殊

`player_vibrant_*` 系列（歌词/播放器在有色底上的白色层级）：
`primary` `#f0ffffff`(94%)、`secondary` `#73ffffff`(45%)、`tertiary` `#2effffff`(18%)、
`quarternary` `#14ffffff`(8%)、`35` `#59ffffff`(35%)；`player_motion_legibility_base` `#b3171717`(70%)。

`black_alpha_*` / `white_alpha_*` 全套刻度：
黑 0/5/7/8/10/12/14/15/20/25/30/32/35/40/50/60/70/80/90 %；
白 0/4/5/8/10/15/18/20/25/30/33/35/40/45/50/60/70/80/85/90/94 %。

### 8.3 亮 / 暗两套的对应关系（规律）

1. **文字：同一基色换基色值 + 保持透明度。** `#3C3C43@60%` ↔ `#EBEBF5@60%`。
2. **填充：同一基色保持 + 透明度翻倍。** `#767680@12%` ↔ `#767680@24%`。
3. **背景：纯色对调 + 暗色用 `#1C1C1E`/`#2C2C2E` 而非纯黑做层级。**
   `white` ↔ `black`（页面底），但 `white` ↔ `#1C1C1E`（底导、次级表面）。
4. **暗色的分隔线透明度大幅提高**：`#4a3c3c43`(29%) → `#a6545458`(65%)，
   因为暗底上低透明度线看不见。
5. **暗色的墨色带一点蓝**（`#EBEBF5` vs 亮色 `#3C3C43`），这是 iOS 的做法 ——
   暗色文字略偏冷以降低眩光。
6. **`system_gray` / `system_red` / `system_green` 没有暗色变体** —— 暗色下复用同一个值。

### 8.4 Apple Classical 的差异（重要）

Classical **同时存在两套命名**，而且**几乎只有亮色**（day 3954 条，night 仅 2 条）：

| 命名风格 | 例子 | 值 |
|---|---|---|
| **iOS camelCase** | `secondaryLabel` | `#993c3c43` |
| | `tertiaryLabel` | `#4d3c3c43` |
| | `quaternaryLabel` | `#2e3c3c43` |
| | `secondaryFill` | `#29787880` |
| | `tertiaryFill` | `#1f767680` |
| | `popUpViewBackground` | `#ffffffff` |
| | `whiteText` | `#ffffffff` |
| | `lightGrey` | `#fff2f2f2` |
| | `black80Percent` | `#cc000000` |
| **snake_case（与 Music 一致）** | `color_primary` | **`#ffff2d55`** |
| | `system_gray` | `#ff8e8e93` |
| | `primary_accent_50` | `#80ff2d55` |

**结论**：
- Classical 的语义色值（`secondaryLabel` 等）**与 Music 逐位相同** —— 同一套 iOS 色板。
- 但 Classical **没有做暗色适配**，且命名停留在 iOS 原生命名（`secondaryLabel`），
  说明它是**更早、更接近 iOS 直译**的版本；Music 后来把名字标准化为 snake_case 并补齐了暗色。
- **两个 app 的品牌色不同**：Music `#fffa233b`（偏红），Classical `#ffff2d55`（偏玫红）。

### 8.5 主题色总览：他们自己的颜色 vs Material 的

`colorPrimary` = `#ff3f51b5`（Material 靛蓝）、`colorAccent` = `#ffff4081`、
`glance_colorPrimary` = `#ff6750a4`（M3 默认紫）—— **这些都是库默认值，从未被使用**；
真正生效的是 `color_primary` = `key_color`。这印证了「Material 只是地基」的判断。

---

## 9. 对微信小程序的 10 条可迁移结论

> 换算基准 **1dp = 2rpx**（375dp 设计宽）。项目已定方向：**纯 Apple 系 + 系统字体栈**
> （不打包 SF Pro）。以下每条都给出可直接写进 `styles/tokens.wxss` 的数值。

**1. 列表行高分两档：纯文字行 96rpx，带图行 112rpx —— 不要用 M3 的 112rpx 一刀切。**
`default_list_item_height` = 48dp = **96rpx**（用于 `collection_page_list_item` 这类纯文字行，
`height: 96rpx` 固定）；而**带 48dp 封面的行实际是 56dp = 112rpx**
（`small_list_a_item` 的 `minHeight=48dp` + 上下各 4dp 文字外边距；
`collection_page_list_item_with_artwork` 更是直接写 `minHeight="56dp"`）。
所以：`.row-text { height: 96rpx }`、`.row-media { min-height: 112rpx }`。
**M3 的 112rpx 只对带图行是对的，用在纯文字行会偏高 16rpx。**

**2. 大行高用 152rpx / 176rpx 覆盖「封面 + 多行元数据」的场景。**
`large_list_b_item` = 64dp 封面 + 8dp 上 + 4dp 下 = **76dp = 152rpx**；
`medium_list_item` = 64dp + 12dp + 12dp = **88dp = 176rpx**。
**不要在排版时给封面加 `margin` 再叠 `padding`** —— Apple 的写法是
「封面自己带上下 margin，文字块居中」，所以行高 = 封面高 + 两个 margin。

**3. 文字层级：一个墨色 × 三档透明度，而不是四个灰。**
```css
--ink: #3C3C43;                    /* 亮色墨色 */
--ink-dark: #EBEBF5;               /* 暗色墨色 */
--label-1: #000000;  --label-1-d: #FFFFFF;
--label-2: rgba(60,60,67,.60);  --label-2-d: rgba(235,235,245,.60);
--label-3: rgba(60,60,67,.30);  --label-3-d: rgba(235,235,245,.30);
--label-4: rgba(60,60,67,.18);  --label-4-d: rgba(235,235,245,.16);
```
**好处**：暗色只需换基色，透明度完全复用；改主题时不用重算 4 个灰。
**注意四级暗色是 16% 不是 18%**（`#29`），这是 Apple 唯一一处亮暗不对称。

**4. 填充色用 `#787880` 基准，暗色透明度翻倍。**
```css
--fill-1: rgba(120,120,128,.20);  --fill-1-d: rgba(120,120,128,.36);
--fill-2: rgba(120,120,128,.16);  --fill-2-d: rgba(120,120,128,.32);
--fill-3: rgba(118,118,128,.12);  --fill-3-d: rgba(118,118,128,.24);
--fill-4: rgba(116,116,128,.08);  --fill-4-d: rgba(118,118,128,.18);
```
**按钮禁用态直接用 `--fill-3`**（`button_a_background` 的 disabled item 就是
`tertiary_fill_color` = `rgba(118,118,128,.12)`）。

**5. 分隔线分两种，别用一种画到底。**
```css
/* 列表行内：发丝线，半透明 */
.divider-row { height: 1rpx; background: rgba(60,60,67,.29); }
/* 容器边界（导航栏/工具栏）：实色 1px */
.divider-edge { height: 1px; background: #C6C6C8; }   /* 暗色 #38383A */
```
**为什么不用 1rpx**：0.25dp 在 2x 屏 = 0.5 物理像素，小程序里 `1rpx` 在窄屏会消失、
在宽屏会变粗。**列表行内用 `1rpx` + 29% 半透明**（视觉等效发丝线，且各屏一致）；
**容器边界改为 `1px` 实色**——因为 Apple 自己在这里就是 1dp 实色，不是 0.25dp。

**6. 圆角刻度 7 档，但只记住 4 个主力值。**
```css
--r-xs: 6rpx;   /* 3dp  —— 几乎没用（0 次 token 引用） */
--r-s: 10rpx;   /* 5dp  —— 封面圆角，用得最多 */
--r-m: 14rpx;   /* 7dp  —— 极少用（1 次） */
--r-l: 20rpx;   /* 10dp —— 徽标 / 气泡 / 卡片 */
--r-xl: 28rpx;  /* 14dp —— 极少用（1 次） */
--r-xxl: 48rpx; /* 24dp —— 24dp 字面值出现 3 次 */
--r-pill: 999rpx; /* 80dp —— 胶囊，用 999rpx 更稳 */
```
**实测：`5dp`（封面）与 `10dp`（卡片/徽标）占绝大多数**，
`7dp`/`14dp` 在整个 app 里各只用 1 次 —— **可以砍掉，只留 6/10/20/48/999 rpx 五档**。
另外记得 Apple 大量用**字面 16dp**（18 次），换算 **32rpx**，值得单独留一个 `--r-16: 32rpx`。

**7. 主按钮 = 100rpx 高的胶囊，按下态是「底色变深 + 文字变透」双向变化。**
```css
.btn-primary {
  height: 100rpx;              /* 50dp */
  border-radius: 999rpx;       /* corner_radius_pill */
  background: #FA233B;         /* key_color */
  color: #FFFFFF; font-size: 34rpx;
}
.btn-primary:active { background: #E00921; color: rgba(255,255,255,.25); }
.btn-primary[disabled] { background: rgba(118,118,128,.12); color: #FFFFFF; }
```
**关键**：按下时**文字白降到 25% 白**（`button_a_text_color` 的 pressed 项 = `white_alpha_25`）。
这比只改底色更有「被压暗」的物理感 —— 小程序里用 `:active` 同时改这两个属性即可。

**8. 次级按钮用 96rpx 高、无底色、靠 ripple/`:active` 表达，文字 36rpx。**
```css
.btn-secondary { min-height: 96rpx; padding: 0 16rpx; font-size: 36rpx; }
.btn-secondary .label { height: 88rpx; line-height: 88rpx; padding-left: 10rpx; }
```
来自 `button_b`：`minHeight=48dp`、label 高 **44dp**、`paddingLeft/Right 8dp`、
label `paddingStart 5dp`、`textSize **18sp**`。
**注意 18sp = 36rpx 比正文 34rpx 还大** —— 按钮文字比正文大 1 档是这个体系的特点。
图标按钮 `button_c` 是 **96rpx × 96rpx**（48dp），且**按下态换图标 tint 而不是换背景**。

**9. 页头大标题 68rpx 起，用 `min-width` 而非 `font-size` 做自适应；封面一律直角。**
```css
.page-title { font-size: 68rpx; line-height: 1.15; }  /* 34sp 基准 */
/* 短标题自动放大到 72rpx（36sp），长标题缩到 64rpx（32sp） */
```
来自 `SystemFont40dp` 34sp + `AutosizeTextView` `as_minTextSize=32sp` / `as_maxTextSize=36sp`。
小程序没有 autosize，**用「按字数切 class」实现**（≤6 字 → 72rpx，其余 → 64rpx）。
**页头封面比例 `1.562`（≈ 25:16），换算 `aspect-ratio: 1.562`、
高度 = 屏宽 ÷ 1.562**；`header_page_h` 用 `1.0`（正方形）；`header_page_b_artwork` 用 `1.56`。
**`roundedBackground="false"` —— 全宽页头封面是直角的，不要加圆角**；
圆角只出现在 **行内 48rpx 封面（10rpx）** 和 **102rpx 迷你页头（10rpx）**。

**10. 动效：转场 250ms + `cubic-bezier(.4,0,.2,1)`，退场比进场快，不要抄 Material 的 300ms。**
```css
--dur-enter: 200ms;  --dur-exit: 150ms;  --dur-transition: 250ms;
--ease-standard: cubic-bezier(.4, 0, .2, 1);   /* fast_out_slow_in */
```
实测：`activity_fade_in` **200ms** / `activity_fade_out` **150ms**（**进场慢、退场快**）；
6 个 `activity_slide_*` 转场**统一 250ms**；
Apple **自有动画里没有一档是 300ms**（库动画的时长出现共 492 次，其中 300ms 占 45 次，
全是他们没改的 Material 默认值）。
`--ease-standard` 对应 `fast_out_slow_in` 的 `controlX1=0.4, controlY1=0, controlX2=0.2, controlY2=1`
（**与 CSS `cubic-bezier(0.4, 0, 0.2, 1)` 逐位相同**）。
**长时长只留给循环/进度动画**（不确定进度条 2000ms + 线性插值）。

---

## 附：本报告用到的中间产物（可复查）

| 文件 | 内容 |
|---|---|
| `_research/apk/arsc_decode.py` | 自写 arsc 解码器（引用解析 + day/night 分离） |
| `_research/apk/expand_all.py` | 把 4947 个 XML 的数字 ID 展开为可读形式 |
| `_research/apk/extract_anim_drawable.py` | 动效 / shape drawable 批量抽取 |
| `_research/apk/fw_public.xml` | AOSP 框架资源表（用于解析 `android:` 属性名与 `@android:` 引用） |
| `_research/apk/apple-music/xml/full_values.tsv` | Music 全部 15348 条资源 → day/night 值 |
| `_research/apk/apple-classical/xml/full_values.tsv` | Classical 全部 6953 条资源 |
| `_research/apk/apple-music/xml/expanded/` | 3972 个已展开 XML |
| `_research/apk/apple-classical/xml/expanded/` | 975 个已展开 XML |
| `_research/apk/_anim_drawable.txt` | 动效 / drawable 抽取原始输出（432 行） |

**已知缺口（诚实列出）**：
- **251 个非 public 的 drawable ID 无法命名**（共 388 处引用）。它们全是图标类小 drawable
  （如 `@7F080309` 拖动把手、`@7F080300` 勾选、`@7F080304`/`@7F080303` 播放键），
  不在 `public.xml` 里，AOSP 与各版本 androguard 的 API 都取不到名字。**不影响任何设计数值。**
- `bottom_navigation` 的**显式高度与图标尺寸未找到**（走 Material 默认）。
- `download_progress_button` 的**内部结构未读取**（仅确认了它在列表里被用作 32dp 宽、
  `minWidth 24dp`）。
- `M3` 的 `m3_sys_motion_easing_*` 有若干 `controlX2/Y2` 因 `@dimen` 引用被截断，
  未逐条还原（它们属 Material 库，非 Apple 自有动效）。
