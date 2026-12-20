# -*- coding: utf-8 -*-
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

OUT = r'C:\Users\95959\WeChatProjects\docs\report\第7-13题\第13题-组内互评表.xlsx'
wb = openpyxl.Workbook()
th = Font(bold=True, color='FFFFFF', size=11)
fill = PatternFill('solid', fgColor='5856D6')
sub = PatternFill('solid', fgColor='EDEBFF')
thin = Side(style='thin', color='C9C7E8')
bd = Border(left=thin, right=thin, top=thin, bottom=thin)
center = Alignment(horizontal='center', vertical='center', wrap_text=True)
left = Alignment(horizontal='left', vertical='center', wrap_text=True)

def head(ws, row, values, widths=None):
    for i, v in enumerate(values, 1):
        c = ws.cell(row=row, column=i, value=v); c.font = th; c.fill = fill; c.border = bd; c.alignment = center
    if widths:
        for i, w in enumerate(widths, 1): ws.column_dimensions[get_column_letter(i)].width = w

# ---- Sheet 1 说明 ----
ws = wb.active; ws.title = '1-填写说明'
ws['A1'] = '软件工程导论 · 小组项目 组内互评表（第 13 题）'
ws['A1'].font = Font(bold=True, size=16, color='222222')
ws['A2'] = '青春有局 · 校园组局小程序 ｜ 第 16 组 ｜ 2026-12'
ws['A2'].font = Font(size=11, color='666666')
rows = [
 ('题目要求', '完成组内互评，互评要体现差异性，每个人给其他人打分不可分数相同。'),
 ('怎么用', '① 在「2-组员名单」填 5 位组员的姓名 / 学号 / 角色 → ② 在「3-互评打分」每个评分人给其他组员逐项打分（总分自动算） → ③ 在「4-汇总」看每人平均分 → ④ 把本文件另存为「第13题-组内互评表-填好的.xlsx」提交。'),
 ('硬规则', '同一评分人给其他组员的总分必须互不相同（建议相邻两人至少差 2 分）。自评不打分，不计入汇总。'),
 ('评分维度（合计 100）', '贡献度 15 ｜ 任务完成度 30 ｜ 代码 / 文档质量 25 ｜ 协作沟通 20 ｜ 态度与责任感 10'),
 ('打分建议', '优秀 85–100 ｜ 良好 75–84 ｜ 合格 60–74。先按「谁干得多、谁干得好」排出顺序，再给分数；不要全部给 90 分。'),
 ('示例', '见「5-打分示例」：同一评分人（示例-甲）给 乙 / 丙 / 丁 / 戊 的分数分别为 92 / 86 / 78 / 70，互不相同。'),
]
r = 4
for k, v in rows:
    ws.cell(row=r, column=1, value=k).font = Font(bold=True, size=11)
    ws.cell(row=r, column=2, value=v).alignment = Alignment(wrap_text=True, vertical='top')
    r += 1
ws.column_dimensions['A'].width = 22; ws.column_dimensions['B'].width = 110

# ---- Sheet 2 组员名单 ----
ws2 = wb.create_sheet('2-组员名单')
ws2['A1'] = '① 组员名单（把占位文字换成真实姓名 / 学号）'
ws2['A1'].font = Font(bold=True, size=14)
head(ws2, 3, ['序号', '姓名', '学号', '组内角色', '主要分工'], [8, 16, 18, 16, 46])
names = ['成员A', '成员B', '成员C', '成员D', '成员E']
roles = ['组长 / 产品', '前端开发', '前端开发', '云函数 / 后端', '测试 / 文档']
for i in range(5):
    ws2.append([])
    rr = 4 + i
    ws2.cell(row=rr, column=1, value=i+1)
    ws2.cell(row=rr, column=2, value=names[i])
    ws2.cell(row=rr, column=3, value='（待填）')
    ws2.cell(row=rr, column=4, value=roles[i])
    ws2.cell(row=rr, column=5, value='（待填：具体负责的模块 / 任务）')
    for c in range(1, 6): ws2.cell(row=rr, column=c).border = bd; ws2.cell(row=rr, column=c).alignment = center if c < 5 else left

# ---- Sheet 3 互评打分 ----
ws3 = wb.create_sheet('3-互评打分')
ws3['A1'] = '② 互评打分（每位评分人给其他 4 位组员各打一行；总分 = 五个维度之和，自动计算）'
ws3['A1'].font = Font(bold=True, size=14)
heads = ['评分人', '被评人', '被评人学号', '贡献度\n(15)', '任务完成\n(30)', '代码/文档\n(25)', '协作沟通\n(20)', '态度责任\n(10)', '总分\n(100)', '评语 / 建议（必填，至少 10 字）']
head(ws3, 3, heads, [12, 12, 16, 9, 9, 10, 9, 9, 9, 42])
rr = 4
for i in range(5):
    for j in range(5):
        if i == j: continue
        ws3.cell(row=rr, column=1, value=names[i])
        ws3.cell(row=rr, column=2, value=names[j])
        ws3.cell(row=rr, column=3, value='')
        ws3.cell(row=rr, column=9, value='=IF(COUNT(D%d:H%d)=5,SUM(D%d:H%d),"")' % (rr, rr, rr, rr))
        for c in range(1, 11):
            cell = ws3.cell(row=rr, column=c); cell.border = bd
            cell.alignment = left if c == 10 else center
            if c == 9: cell.font = Font(bold=True)
        rr += 1
ws3.freeze_panes = 'A4'

# ---- Sheet 4 汇总 ----
ws4 = wb.create_sheet('4-汇总')
ws4['A1'] = '③ 汇总（自动：收到评分条数 / 平均分 / 排名）'; ws4['A1'].font = Font(bold=True, size=14)
head(ws4, 3, ['姓名', '学号', '收到评分条数', '平均分', '组内排名', '最高 / 最低分'], [16, 18, 14, 12, 10, 14])
for i in range(5):
    rr = 4 + i
    ws4.cell(row=rr, column=1, value=names[i])
    ws4.cell(row=rr, column=2, value='')
    ws4.cell(row=rr, column=3, value='=COUNTIF(\'3-互评打分\'!$B$4:$B$23,A%d)' % rr)
    ws4.cell(row=rr, column=4, value='=IFERROR(ROUND(AVERAGEIF(\'3-互评打分\'!$B$4:$B$23,A%d,\'3-互评打分\'!$I$4:$I$23),2),"")' % rr)
    ws4.cell(row=rr, column=5, value='=IF(D%d="","",RANK(D%d,$D$4:$D$8))' % (rr, rr))
    ws4.cell(row=rr, column=6, value='=IF(C%d=0,"",MAXIFS(\'3-互评打分\'!$I$4:$I$23,\'3-互评打分\'!$B$4:$B$23,A%d)&" / "&MINIFS(\'3-互评打分\'!$I$4:$I$23,\'3-互评打分\'!$B$4:$B$23,A%d))' % (rr, rr, rr))
    for c in range(1, 7): ws4.cell(row=rr, column=c).border = bd; ws4.cell(row=rr, column=c).alignment = center
ws4.cell(row=10, column=1, value='提示：填完「3-互评打分」后本页自动更新。也可以改为按「去掉最高最低取平均」。')

# ---- Sheet 5 示例 ----
ws5 = wb.create_sheet('5-打分示例')
ws5['A1'] = '④ 打分示例（同一评分人给出的总分互不相同 —— 这是题目硬要求）'; ws5['A1'].font = Font(bold=True, size=14)
head(ws5, 3, ['评分人', '被评人', '贡献度(15)', '任务完成(30)', '代码/文档(25)', '协作沟通(20)', '态度责任(10)', '总分(100)', '评语示例'], [10, 10, 10, 10, 12, 10, 10, 10, 40])
ex = [
 ('示例-甲', '示例-乙', 15, 30, 25, 20, 10, 100, '示例：核心模块全包，代码质量高，主动帮别人联调。'),
 ('示例-甲', '示例-丙', 13, 26, 20, 17, 8, 84, '示例：按时完成文档与测试用例，沟通及时。'),
 ('示例-甲', '示例-丁', 11, 21, 17, 15, 7, 71, '示例：做完了分内的事，但响应稍慢。'),
 ('示例-甲', '示例-戊', 9, 17, 14, 12, 6, 58, '示例：参与度较低，多次需要催进度。'),
]
for i, row in enumerate(ex):
    for c, v in enumerate(row, 1): ws5.cell(row=4+i, column=c, value=v)
ws5.cell(row=9, column=1, value='↑ 同一评分人（示例-甲）给 4 人的总分 = 100 / 84 / 71 / 58，互不相同。')

wb.save(OUT)
print('saved', OUT)