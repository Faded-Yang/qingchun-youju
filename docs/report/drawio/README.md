# draw.io 源文件（app.diagrams.net 可用）

**每张图都同时提供「单页文件」和「合并文件」**：
如果你打开合并文件只看到一页，直接用下面**单页文件**即可（一张图一个文件，最省事）。

## 文件清单

| 文件 | 内容 |
| --- | --- |
| `图1-用例图.drawio` | 标准 UML：小人 + 椭圆 + `<<include>>` / `<<extend>>` + 系统边界 |
| `图2-报名成团活动图.drawio` | 动作/判定/起止，7 个真实错误码 |
| `图3-逻辑视图.drawio` | 分层视图 |
| `图4-物理视图.drawio` | 部署视图（含云数据库 10 集合） |
| `图5-运行视图-报名时序.drawio` | 7 条生命线 + 13 条消息 |
| `校园组局-五张图.drawio` | 上面 5 页合并成 1 个文件（draw.io 底部页签切换） |

> ⚠ 合并文件打开后**页面在底部页签**（不是滚动到下面）。看不到页签就用单页文件。

## 怎么打开

1. 浏览器打开 <https://app.diagrams.net>（免登录）
2. **Open Existing Diagram** → 选 `.drawio` 文件（或直接把文件拖进页面）
3. 想导出图片：**File → Export as → PNG / SVG / PDF**（SVG/PDF 是矢量，放 Word/PPT 不糊）

## 如果需要「粘贴代码」而不是导入文件

在 draw.io 里 **Extras → Edit Diagram**，粘贴文件里 `<mxGraphModel>…</mxGraphModel>` 的整段内容即可。

## 图元对应（方便你改）

| 元素 | draw.io 样式 |
| --- | --- |
| 参与者（小人） | `shape=umlActor` |
| 用例 / 起止 | `ellipse` |
| 判定 | `rhombus` |
| 动作 | `rounded=1` 圆角矩形 |
| 数据库 | `shape=cylinder3` 圆柱 |
| include/extend | `endArrow=open;dashed=1` 虚线箭头 |
| 系统边界 | `dashed=1` 虚线框 |

## 改图

两种方式：

1. **直接在 draw.io 里改**（推荐）——改完另存，不回写脚本；
2. **改脚本重生成**——`_tools/gen-drawio.py` 里的坐标和节点表，改完跑：

```
python _tools/gen-drawio.py
```

## 相关文件

- 同内容 PNG：`docs/report/figs/`（Word 用）
- 同内容 SVG（图1）：`docs/report/figs/图1-用例图.svg`
- 说明文档：`docs/report/组内分工参考包.md`
