# 软件工程导论 · 小组项目 · 第 7–13 题交付索引

> **汇报分包（4 人，各一份独立 PDF）**：`docs/report/汇报分包/`（`00-汇报分工总览.pdf` + 四份 `01-…`~`04-…`；含封面、讲稿、Q&A、原文对应页）
>
> **终验版完整报告（PDF，47 页）**：`docs/report/青春有局-小组项目报告.pdf`（封面 / 摘要 / Abstract / 目录 / 9 章 / 参考文献 / 附录；按 GB/T 7713.2—2022《学术论文编写规则》与 GB/T 7714—2015 排版，全黑白、三线表；docx 源文件在同目录，可用 `_tools/gen-report-pdf.py` 重生成）。
>
> **数据库已按终验要求重构**：10 个集合 → **11 个集合**（新增 `activity_participants`、`verifications`，删除 `verifies`，去掉内嵌数组与跨表快照；代码、迁移脚本与测试见 `_tools/db-schema.js`、`_tools/migrate-db.js`、`_tools/db-migrate-test.js`、`_tools/db-redesign-test.js`）。第 7 题、第 10 题等初验文档中「10 个集合 + 内嵌数组 / 快照」为初验版本描述，以 `docs/report/DATABASE.md` 与主报告第 6 章为准。

> 项目：**青春有局**（校园组局微信小程序）｜ 微信原生小程序 + 微信云开发
> 本文件夹是作业第 7–13 题的完整答题材料；第 1–6 题的材料在上一级 `docs/report/`（需求调查报告、用例图、活动图、优先级分析等）。

## 一、按题号找答案

| 题 | 题目要求 | 交付文件 | 附图 |
| --- | --- | --- | --- |
| 7 | 体系结构设计：逻辑视图、开发视图、物理视图、运行视图（选做） | [`第7题-体系结构设计.md`](第7题-体系结构设计.md) | `../figs/图3-逻辑视图.png`、`figs/图6-开发视图.png`、`../figs/图4-物理视图.png`、`../figs/图5-运行视图-报名时序.png` |
| 8 | 界面设计（按原型一一说明；写清 AI 迭代） | [`第8题-界面设计.md`](第8题-界面设计.md) | `截图/`（13 张） |
| 9 | 详细设计（典型模块） | [`第9题-详细设计.md`](第9题-详细设计.md) | 引用 `../figs/图2`、`图5`；文内 2 张 mermaid |
| 10 | 数据模型分析：类图、E-R 图 | [`第10题-数据模型分析.md`](第10题-数据模型分析.md) | `figs/图7-数据模型类图.png`、`figs/图8-ER图.png` |
| 11 | 单元测试：用例 + 代码 + 结果 | [`第11题-单元测试.md`](第11题-单元测试.md) | 代码 `_tools/unittest/`（新增 98 用例）+ `_tools/gwtest/`（178 差分） |
| 12 | 原型代码传 git + 系统截图 + 核心流程细节 | [`第12题-代码仓库与核心流程验收.md`](第12题-代码仓库与核心流程验收.md) | <https://github.com/Faded-Yang/qingchun-youju> ；`截图/` |
| 13 | 组内互评（要有差异、不可同分） | [`第13题-组内互评.md`](第13题-组内互评.md) + `第13题-组内互评表.xlsx` | xlsx 内含自动汇总与示例 |

## 二、一次跑完的验证命令

```powershell
pwsh -ExecutionPolicy Bypass -File _tools\check-all.ps1   # 静态门禁 5 项（26 wxml / 741 class / 193 绑定 / 39 action / 72 js）
node _tools\unittest\run-tests.js                        # 新增纯函数单测 98 / 98
node miniprogram-1\_tools\check-studentno.js              # 学号规则 43 / 43 断言
pwsh -ExecutionPolicy Bypass -File _tools\gwtest\run.ps1   # 云函数差分 178 / 178，不一致 0
```

## 三、图与脚本（可复现）

| 文件 | 生成方式 |
| --- | --- |
| `figs/图6-开发视图.png` | `_tools/render-assignment-figs.py`（读 `.mmd`，Chrome headless + mermaid@10 渲染） |
| `figs/图7-数据模型类图.png`、`figs/图8-ER图.png` | 同上（源在 `figs/*.mmd`） |
| `../figs/图2~图5` | `_tools/render-report-figs.py`（源在 `../组内分工参考包.md` 的 mermaid 块） |
| `../figs/图1-用例图` | `_tools/gen-usecase-svg.py`（手排 SVG） |
| `第13题-组内互评表.xlsx` | `_tools/gen-peer-review-xlsx.py` |
| `..\drawio\*.drawio` | `_tools/gen-drawio.py`（可编辑的 drawio 源） |

## 四、提交前还需你补的 2 件事

1. **第 13 题：学号 / 角色** — 4 位组员姓名已回填（韩春晓、张颖、沈绍涵、廖袁琳）；还差学号与角色分工；
2. **第 12 题：确认 Git 地址** — 当前是 GitHub 公开仓库 <https://github.com/Faded-Yang/qingchun-youju>；
   如果老师要求必须码云，可在 gitee.com「从 GitHub 导入」这个仓库，再把新地址替换到第 12 题文档第一行。

## 五、与既有材料的关系

- 第 1–6 题：`../需求调查报告.md`、`../USECASES.md`、`../DATABASE.md`、`../INTERFACE.md`、`../DESIGN.md`、`../TESTCASES.md`、`../figs/`（图1 用例图 / 图2 活动图）；
- 第 7 题四视图的旧版讲解在 `../组内分工参考包.md` §4；第 8 题旧版讲解在其 §5；本文件夹的是**定稿版**；
- `../答辩PPT大纲.md`、`../交付说明.md` 可继续用于答辩。
