# draw.io 源文件（app.diagrams.net 可用）

本目录是**可编辑的 draw.io 文件**，不是图片——导入后每个小人、椭圆、箭头都是独立图形，
可以拖动、改字、改颜色、复制到答辩 PPT。

## 文件

| 文件 | 内容 |
| --- | --- |
| `校园组局-五张图.drawio` | 一个文件 **5 页**（底部页签切换）：用例图 / 活动图 / 逻辑视图 / 物理视图 / 运行时序图 |

## 怎么打开

1. 浏览器打开 <https://app.diagrams.net>（无需登录，也可以先存到本地）
2. 首页点 **Open Existing Diagram** → 选择本目录的 `.drawio` 文件（或直接把它拖进页面）
3. 底部出现 5 个页签，逐页查看
4. 想导出图片：**File → Export as → PNG / SVG / PDF**（SVG/PDF 是矢量，放 PPT/Word 不糊）

> 也可以 `File → Save As` 存到 Google Drive / OneDrive / 本地，方便和组员协作。

## 如果需要「粘贴代码」而不是导入文件

- 单页粘贴：在 draw.io 里 **Extras → Edit Diagram**，粘贴某一页 `<mxGraphModel>…</mxGraphModel>` 的内容即可；
- 也可以把本文件当纯文本打开，复制对应 `<diagram>` 里的 `<mxGraphModel>` 整段。

## 五页分别对应

| 页 | 对应作业 | 画法 |
| --- | --- | --- |
| 图1-用例图 | 第 4 题 | 标准 UML：小人（`shape=umlActor`）+ 椭圆 + 虚线箭头 `<<include>>` / `<<extend>>` + 系统边界框 |
| 图2-报名成团活动图 | 第 5 题 | 圆角矩形=动作、菱形=判定、椭圆=起止；异常分支汇总到「结束：未报名」并标注 7 个真实错误码 |
| 图3-逻辑视图 | 第 7 题 | 分层：pages → blocks/components/services/store → utils/api → 云函数 → middleware → router → actions → lib |
| 图4-物理视图 | 第 7 题 | 客户端 / 云函数 / 云数据库（10 集合）/ 云存储 / SMTP / 高德 / 订阅消息 |
| 图5-运行视图-报名时序 | 第 7 题（选做） | 7 条生命线 + 13 条消息（含中间件链、写库、外呼） |

## 改图

这些文件由 `_tools/gen-drawio.py` 生成（坐标写死在脚本里，便于和 SVG 版保持一致）。
两种改法：

1. **直接在 draw.io 里改**（推荐）——改完另存，不回写脚本；
2. **改脚本重生成**——改坐标或用例/节点表，跑：

```
python _tools/gen-drawio.py
```

## 相关文件

- 同内容的 PNG：`docs/report/figs/`（Word 用）
- 同内容的 SVG（图1）：`docs/report/figs/图1-用例图.svg`
- 说明文档：`docs/report/组内分工参考包.md`
