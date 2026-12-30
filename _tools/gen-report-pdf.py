# -*- coding: utf-8 -*-
"""把第7–13题与既有报告素材排成一份《青春有局 · 小组项目报告》DOCX。
运行：python _tools/gen-report-pdf.py   → docs/report/青春有局-小组项目报告.docx
再经 office document_convert 转 PDF（见会话脚本）。
目录页码来自 _tools/_toc_pages.json（第一遍转换后由 pypdf 计算）。
"""
import os, json, re
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.section import WD_SECTION, WD_ORIENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

BASE = r'C:\Users\95959\WeChatProjects'
REP = os.path.join(BASE, 'docs', 'report')
FIG = os.path.join(REP, 'figs')
FIG2 = os.path.join(REP, '第7-13题', 'figs')
SHOT = os.path.join(REP, '第7-13题', '截图')
OUT_DOCX = os.path.join(REP, '青春有局-小组项目报告.docx')

TOC = [
    ('摘要', '摘　要'), ('Abstract', 'Abstract'),
    ('1', '1　项目概述'), ('2', '2　需求分析'), ('3', '3　体系结构设计'), ('4', '4　系统界面实现'),
    ('5', '5　详细设计'), ('6', '6　数据模型分析'), ('7', '7　单元测试'), ('8', '8　系统测试'),
    ('9', '9　总结'), ('参考文献', '参考文献'), ('附录 A', '附录 A　代码仓库与交付清单'),
]
try:
    PAGE_MAP = json.load(open(os.path.join(BASE, '_tools', '_toc_pages.json'), encoding='utf-8'))
except Exception:
    PAGE_MAP = {}

BLACK = RGBColor(0, 0, 0)
DARK = BLACK
ACCENT = BLACK
GREY = BLACK
TEXT_W = 16.0   # 正文版心宽度（cm）：A4 宽 21 − 左右各 2.5

doc = Document()

# ---------- 默认样式 ----------
st = doc.styles['Normal']
st.font.name = '宋体'
st.font.size = Pt(12)
st.element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
st.paragraph_format.line_spacing = 1.5
st.paragraph_format.space_after = Pt(0)

sec0 = doc.sections[0]
sec0.page_width, sec0.page_height = Cm(21), Cm(29.7)
sec0.top_margin = Cm(2.5); sec0.bottom_margin = Cm(2.5)
sec0.left_margin = Cm(2.5); sec0.right_margin = Cm(2.5)

# ---------- 小工具 ----------
def _cn(run, name='宋体', size=None, bold=None, color=None):
    run.font.name = name
    run._element.rPr.rFonts.set(qn('w:eastAsia'), name)
    if size is not None: run.font.size = Pt(size)
    if bold is not None: run.bold = bold
    if color is not None: run.font.color.rgb = color
    return run

_GAP = [False]
def _take_gap():
    if _GAP[0]:
        _GAP[0] = False
        return True
    return False

def heading(text, level=1, newpage=True, size=None, before=None, after=None):
    gap = _take_gap()
    h = doc.add_heading('', level=level)
    if newpage and level == 1: h.paragraph_format.page_break_before = True
    r = h.add_run(text)
    if level == 1:
        _cn(r, '黑体', size or 16, False, DARK)
        h.alignment = WD_ALIGN_PARAGRAPH.CENTER
        h.paragraph_format.space_before = Pt(before if before is not None else (6 if gap else 0))
        h.paragraph_format.space_after = Pt(after if after is not None else 12)
        h.paragraph_format.line_spacing = 1.5
    elif level == 2:
        _cn(r, '黑体', size or 14, False, DARK)
        h.alignment = WD_ALIGN_PARAGRAPH.LEFT
        h.paragraph_format.space_before = Pt(before if before is not None else 14)
        h.paragraph_format.space_after = Pt(after if after is not None else 6)
        h.paragraph_format.line_spacing = 1.4
    else:
        _cn(r, '黑体', size or 12, False, ACCENT)
        h.alignment = WD_ALIGN_PARAGRAPH.LEFT
        h.paragraph_format.space_before = Pt(before if before is not None else 8)
        h.paragraph_format.space_after = Pt(after if after is not None else 4)
        h.paragraph_format.line_spacing = 1.4
    return h

_CITE_RE = re.compile(r'(\[\d+(?:[-,]\d+)*\])')
def _add_runs(p, text, name='宋体', size=12, bold=False, color=None):
    for seg in _CITE_RE.split(text):
        if not seg: continue
        if _CITE_RE.fullmatch(seg):
            r = p.add_run(seg)
            _cn(r, '宋体', size, False, color)
            r.font.superscript = True
        else:
            r = p.add_run(seg)
            _cn(r, name, size, bold, color)
    return p

def para(text='', size=12, bold=False, align=None, indent=True, after=3, before=0, color=None, italic=False):
    gap = _take_gap()
    p = doc.add_paragraph()
    if text:
        _add_runs(p, text, '宋体', size, bold, color)
    if align == 'center': p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if indent: p.paragraph_format.first_line_indent = Pt(size * 2)
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.space_before = Pt(before if before else (6 if gap else 0))
    return p

def rich(parts, size=12, indent=True, after=3):
    """parts: list of (text, bold) tuples"""
    gap = _take_gap()
    p = doc.add_paragraph()
    for txt, b in parts:
        _add_runs(p, txt, '宋体', size, b)
    if indent: p.paragraph_format.first_line_indent = Pt(size * 2)
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.space_before = Pt(6 if gap else 0)
    return p

def bullets(items, size=12, after=2):
    gap = _take_gap()
    for bi, it in enumerate(items):
        p = doc.add_paragraph()
        r = p.add_run('· ' + it); _cn(r, '宋体', size)
        p.paragraph_format.left_indent = Pt(14)
        p.paragraph_format.first_line_indent = Pt(-9)
        p.paragraph_format.space_after = Pt(after)
        if bi == 0 and gap: p.paragraph_format.space_before = Pt(6)

def caption(text, size=10.5, keep=False):
    gap = _take_gap()
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(text); _cn(r, '宋体', size, False, GREY)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.space_before = Pt(6 if gap else 3)
    p.paragraph_format.line_spacing = 1.2
    if keep: p.paragraph_format.keep_with_next = True
    return p

def _shade(cell, hexcolor):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd'); shd.set(qn('w:val'), 'clear'); shd.set(qn('w:color'), 'auto'); shd.set(qn('w:fill'), hexcolor)
    tcPr.append(shd)

def set_cell_margins(table, top=40, bottom=40, left=70, right=70):
    tblPr = table._tbl.tblPr
    mar = OxmlElement('w:tblCellMar')
    for k, v in (('top', top), ('left', left), ('bottom', bottom), ('right', right)):
        e = OxmlElement('w:' + k); e.set(qn('w:w'), str(v)); e.set(qn('w:type'), 'dxa'); mar.append(e)
    tblPr.append(mar)

def _set_three_line(t):
    tblPr = t._tbl.tblPr
    for e in tblPr.findall(qn('w:tblBorders')):
        tblPr.remove(e)
    borders = OxmlElement('w:tblBorders')
    for tag, sz, val in (('top', 12, 'single'), ('left', 0, 'none'), ('bottom', 12, 'single'), ('right', 0, 'none'), ('insideH', 0, 'none'), ('insideV', 0, 'none')):
        e = OxmlElement('w:' + tag); e.set(qn('w:val'), val)
        if val != 'none':
            e.set(qn('w:sz'), str(sz)); e.set(qn('w:space'), '0'); e.set(qn('w:color'), '000000')
        borders.append(e)
    tblPr.append(borders)

def _cell_bottom(cell, sz=6):
    tcPr = cell._tc.get_or_add_tcPr()
    tcB = OxmlElement('w:tcBorders')
    b = OxmlElement('w:bottom'); b.set(qn('w:val'), 'single'); b.set(qn('w:sz'), str(sz)); b.set(qn('w:space'), '0'); b.set(qn('w:color'), '000000')
    tcB.append(b); tcPr.append(tcB)

def table(headers, rows, widths=None, size=9.0, header_size=None, first_col_left=True, keep_together=False):
    """三线表：顶线/底线 1.5pt、栏目线（表头下）0.75pt；无竖线、无底纹、全黑。"""
    size = 9.0 if size < 9.0 else size
    t = doc.add_table(rows=1, cols=len(headers))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    hdr = t.rows[0].cells
    for i, htxt in enumerate(headers):
        hdr[i].text = ''
        p = hdr[i].paragraphs[0]; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(str(htxt)); _cn(r, '宋体', header_size or size, True, BLACK)
        p.paragraph_format.space_after = Pt(0); p.paragraph_format.space_before = Pt(1); p.paragraph_format.line_spacing = 1.15
        _cell_bottom(hdr[i], 6)
    for row in rows:
        cells = t.add_row().cells
        for i, c in enumerate(row):
            cells[i].text = ''
            p = cells[i].paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT if i == 0 else WD_ALIGN_PARAGRAPH.CENTER
            r = p.add_run(str(c)); _cn(r, '宋体', size)
            p.paragraph_format.space_after = Pt(0); p.paragraph_format.space_before = Pt(1); p.paragraph_format.line_spacing = 1.15
    if widths:
        tot = sum(widths)
        if tot > TEXT_W + 0.01:
            widths = [w * TEXT_W / tot for w in widths]
        for row in t.rows:
            for i, w in enumerate(widths):
                row.cells[i].width = Cm(w)
    # 行不跨页；表头跨页重复；keep_together 时整表不拆开
    for ri, row in enumerate(t.rows):
        rp = row._tr.get_or_add_trPr()
        cs = OxmlElement('w:cantSplit'); cs.set(qn('w:val'), 'true'); rp.append(cs)
        if ri == 0:
            th = OxmlElement('w:tblHeader'); th.set(qn('w:val'), 'true'); rp.append(th)
        if keep_together and ri < len(t.rows) - 1:
            for c in row.cells:
                for p in c.paragraphs:
                    p.paragraph_format.keep_with_next = True
    _set_three_line(t)
    set_cell_margins(t, 30, 30, 70, 70)
    _GAP[0] = True
    return t

def figure(path, width_cm, cap=None):
    gap = _take_gap()
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6 if gap else 4); p.paragraph_format.space_after = Pt(2)
    p.add_run().add_picture(path, width=Cm(width_cm))
    if cap: caption(cap)

def code_block(lines, size=8.6):
    if isinstance(lines, str): lines = lines.split('\n')
    t = doc.add_table(rows=1, cols=1); t.style = 'Table Grid'; t.alignment = WD_TABLE_ALIGNMENT.CENTER; t.autofit = False
    cell = t.rows[0].cells[0]; cell.width = Cm(TEXT_W)
    cell.text = ''
    first = True
    for ln in lines:
        p = cell.paragraphs[0] if first else cell.add_paragraph()
        first = False
        r = p.add_run(ln if ln else ' ')
        r.font.name = 'Consolas'; r._element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
        r.font.size = Pt(size); r.font.color.rgb = BLACK
        p.paragraph_format.space_after = Pt(0); p.paragraph_format.line_spacing = 1.0
    set_cell_margins(t, 50, 50, 90, 90)
    _GAP[0] = True

def add_field(par, instr):
    r = par.add_run()
    f1 = OxmlElement('w:fldChar'); f1.set(qn('w:fldCharType'), 'begin')
    it = OxmlElement('w:instrText'); it.set(qn('xml:space'), 'preserve'); it.text = instr
    f2 = OxmlElement('w:fldChar'); f2.set(qn('w:fldCharType'), 'end')
    r._r.append(f1); r._r.append(it); r._r.append(f2)
    return r

def _para_border(p, color='C9CCD8'):
    pPr = p._p.get_or_add_pPr()
    pbdr = OxmlElement('w:pBdr')
    b = OxmlElement('w:bottom'); b.set(qn('w:val'), 'single'); b.set(qn('w:sz'), '4'); b.set(qn('w:space'), '2'); b.set(qn('w:color'), color)
    pbdr.append(b); pPr.append(pbdr)

def setup_hf():
    sec0.different_first_page_header_footer = True
    hdr = sec0.header.paragraphs[0]
    hdr.text = ''
    r = hdr.add_run('中央民族大学 · 软件工程导论课程项目报告')
    _cn(r, '宋体', 9, False, BLACK)
    hdr.alignment = WD_ALIGN_PARAGRAPH.CENTER
    _para_border(hdr, '000000')
    ftr = sec0.footer.paragraphs[0]
    ftr.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = ftr.add_run('— '); _cn(r, '宋体', 9, False, BLACK)
    fr = add_field(ftr, 'PAGE'); _cn(fr, '宋体', 9, False, BLACK)
    r = ftr.add_run(' —'); _cn(r, '宋体', 9, False, BLACK)


setup_hf()

# ============================ 封面 ============================
for _ in range(3):
    doc.add_paragraph()
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('中央民族大学'); _cn(r, '黑体', 22, False, BLACK)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(4)
r = p.add_run('软件工程导论课程项目报告'); _cn(r, '宋体', 16, False, BLACK)

for _ in range(3):
    doc.add_paragraph()
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('青春有局'); _cn(r, '黑体', 36, True, BLACK)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(6)
r = p.add_run('—— 校园组局小程序的设计与实现'); _cn(r, '黑体', 18, False, BLACK)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(10)
r = p.add_run('微信小程序 · 微信云开发 · 39 个云函数 action · 16 个页面 · 11 个数据库集合'); _cn(r, '宋体', 11, False, BLACK)

for _ in range(4):
    doc.add_paragraph()
info = [
    ('小组成员', '韩春晓　张颖　沈绍涵　廖袁琳'),
    ('学　　院', '信息工程学院'),
    ('指导教师', '孙　娜'),
    ('项目地址', 'https://github.com/Faded-Yang/qingchun-youju'),
    ('项目版本', 'v1.16.0'),
    ('完成日期', '2026 年 12 月'),
]
t = doc.add_table(rows=0, cols=2); t.alignment = WD_TABLE_ALIGNMENT.CENTER
for k, v in info:
    cells = t.add_row().cells
    cells[0].width = Cm(3.2); cells[1].width = Cm(10.5)
    p0 = cells[0].paragraphs[0]; p0.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r0 = p0.add_run(k + '：'); _cn(r0, '宋体', 12, True, BLACK)
    p1 = cells[1].paragraphs[0]
    r1 = p1.add_run(v); _cn(r1, '宋体', 12, False, BLACK)

doc.add_page_break()

# ============================ 摘要 ============================
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('摘　　要'); _cn(r, '黑体', 16, False, BLACK)
p.paragraph_format.space_after = Pt(14)

p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('青春有局——校园组局小程序的设计与实现'); _cn(r, '黑体', 15, False, BLACK)
p.paragraph_format.space_after = Pt(4)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('韩春晓　张颖　沈绍涵　廖袁琳'); _cn(r, '宋体', 12, False, BLACK)
p.paragraph_format.space_after = Pt(2)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('（中央民族大学 信息工程学院，北京　100081）'); _cn(r, '宋体', 10.5, False, BLACK)
p.paragraph_format.space_after = Pt(12)

ABS_CN = (
    '针对高校学生线下活动“想组局却凑不齐人”、现有社交渠道身份约束弱、信息分散等问题，本文设计并实现了面向在校大学生的校园组局微信小程序“青春有局”。'
    '系统采用微信原生小程序与微信云开发技术：前端按“页面—复用块—领域服务—统一接口出口”分层，云端以单入口云函数 gateway 承载 39 个业务 action，'
    '借助声明式路由、中间件管道、参数校验、频控与数据库事务保障安全性与一致性。需求分析阶段结合 15 份有效问卷、用例规约、活动图与 MoSCoW 优先级分析确定功能边界；'
    '体系结构设计以 4+1 视图描述逻辑、开发、物理与运行视图；详细设计以“报名成团”为主线给出状态模型、校验顺序与事务实现。'
    '针对原有数据模型将报名者、认证记录内嵌于文档并保存多处快照所带来的冗余与一致性风险，本文对数据库进行了规范化再设计：将 10 个集合重构为 11 个集合，'
    '拆分报名关系与认证记录，消除跨集合快照，保留并界定受控冗余，补充主键、逻辑外键、索引与迁移方案，并同步改造云函数与接口。'
    '系统经静态门禁、98 条单元测试、43 条学号规则断言、178 条差分回归测试与手工走查验证，主要业务流程闭环完整，响应与重构前保持一致。'
)
p = para(ABS_CN, 12, after=8)
p = doc.add_paragraph()
r = p.add_run('关键词：'); _cn(r, '黑体', 12, False, BLACK)
r = p.add_run('校园组局；微信小程序；微信云开发；软件工程；数据库规范化；系统测试'); _cn(r, '宋体', 12, False, BLACK)
p.paragraph_format.space_before = Pt(6); p.paragraph_format.space_after = Pt(4)
p = doc.add_paragraph()
r = p.add_run('中图分类号：'); _cn(r, '黑体', 10.5, False, BLACK)
r = p.add_run('TP311.5　　'); _cn(r, '宋体', 10.5, False, BLACK)
r = p.add_run('文献标识码：'); _cn(r, '黑体', 10.5, False, BLACK)
r = p.add_run('A'); _cn(r, '宋体', 10.5, False, BLACK)

doc.add_page_break()

# ============================ Abstract ============================
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('Abstract'); _cn(r, 'Times New Roman', 16, True, BLACK)
p.paragraph_format.space_after = Pt(14)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('Qingchun Youju: Design and Implementation of a Campus Activity Organization WeChat Mini Program'); _cn(r, 'Times New Roman', 14, True, BLACK)
p.paragraph_format.space_after = Pt(6)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('HAN Chunxiao, ZHANG Ying, SHEN Shaohan, LIAO Yuanlin'); _cn(r, 'Times New Roman', 12, False, BLACK)
p.paragraph_format.space_after = Pt(2)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('(School of Information Engineering, Minzu University of China, Beijing 100081, China)'); _cn(r, 'Times New Roman', 10.5, False, BLACK)
p.paragraph_format.space_after = Pt(12)
ABS_EN = (
    'To address the difficulty of finding enough partners for on-campus offline activities and the weak identity constraints of existing social channels, this paper designs and implements Qingchun Youju, a WeChat mini program for campus activity organization. '
    'The system is built on the native WeChat mini program framework and WeChat Cloud Development. The front end is layered into pages, reusable blocks, domain services and a unified API client, while the back end uses a single-entry cloud function with 39 actions, declarative routing, a middleware pipeline, schema validation, rate limiting and database transactions. '
    'Requirements are derived from 15 valid questionnaires, use-case specifications, an activity diagram and MoSCoW prioritization; the architecture is described with the 4+1 view model; and the "join and match" flow is detailed with state transitions, validation order and transaction boundaries. '
    'To remove the redundancy and consistency risks caused by embedded participant/verification arrays and cross-collection snapshots, the database is redesigned into 11 normalized collections: participation and verification records are split out, snapshots are replaced by references, controlled redundancy is explicitly bounded, and keys, logical foreign keys, indexes and a migration plan are specified. '
    'Static gates, 98 unit tests, 43 student-number assertions, 178 differential regression cases and manual walkthroughs verify that the main business flow works end to end and remains response-compatible with the previous implementation.'
)
p = doc.add_paragraph()
r = p.add_run(ABS_EN); _cn(r, 'Times New Roman', 12, False, BLACK)
p.paragraph_format.first_line_indent = Pt(24)
p.paragraph_format.line_spacing = 1.5
p.paragraph_format.space_after = Pt(8)
p = doc.add_paragraph()
r = p.add_run('Key words: '); _cn(r, 'Times New Roman', 12, True, BLACK)
r = p.add_run('campus activity organization; WeChat mini program; WeChat Cloud Development; software engineering; database normalization; system testing'); _cn(r, 'Times New Roman', 12, False, BLACK)

doc.add_page_break()

# ============================ 目录 ============================
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('目　　录'); _cn(r, '黑体', 16, False, BLACK)
p.paragraph_format.space_after = Pt(18)

for num, title in TOC:
    pg = PAGE_MAP.get(num, '—')
    pp = doc.add_paragraph()
    pp.paragraph_format.tab_stops.add_tab_stop(Cm(TEXT_W - 0.1), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
    pp.paragraph_format.space_after = Pt(8)
    pp.paragraph_format.line_spacing = 1.3
    rr = pp.add_run(title); _cn(rr, '宋体', 12, False, BLACK)
    rr2 = pp.add_run('\t' + str(pg)); _cn(rr2, '宋体', 12, False, BLACK)

# ============================ 1 项目概述 ============================
heading('1　项目概述', 1)
heading('1.1　项目背景', 2, newpage=False)
para('在大学校园里，「想打一场羽毛球却凑不齐人」「想玩剧本杀但室友都没兴趣」是高频场景。这类需求单次价值不高、'
     '决策周期短，但对「人是否合适、是否值得信任」很敏感。现有的微信群、校园墙、朋友圈渠道要么触达不稳定，'
     '要么没有身份约束——谁都可以说自己是大二学生。微信小程序的普及为校园服务类应用提供了轻量载体[13]。')
para('「青春有局」是一个面向在校大学生的校园线下活动组局微信小程序[13]：学生完成校园身份认证后，可以发布、浏览、'
     '报名线下活动（打球运动、剧本杀、密室逃脱、电竞开黑、约饭探店、学习组队等），满员自动成团并发送通知，'
     '也可以在组局内聊天、在地图上查看附近的活动。')
para('产品红线（写进了认证备注与隐私指引）：不提供支付、交易和抽成，费用由参与者线下自行结算；不做商家入驻与商品销售；'
     '用户身份信息仅用于同校展示与核验，不对外提供。')

heading('1.2　主要功能', 2)
caption('表 1-1　主要功能模块', keep=True)
table(['模块', '用户可见功能'], [
    ['组局广场', '搜索、8 类玩法筛选、卡片流、空态引导、未认证引导条'],
    ['附近组局', '全屏地图 + 可拖抽屉；定位、按距离排序；定位失败时按学校 / 默认城市降级'],
    ['发布组局', '五段式表单：玩法 / 时间 / 集合地点（地图选点、地标）/ 人数 / 费用'],
    ['校园认证', '学生证照片（管理员人工审核）或教育邮箱验证码；学号形态校验 + 邮箱交叉核对'],
    ['组局详情', '名额进度条、成员列表、集合地点地图与导航、报名 / 退出 / 取消、分享、实时距离'],
    ['消息与聊天', '站内消息、微信订阅消息、组局群聊、禁言与违规留痕'],
    ['管理端', '认证审核、组局下架、禁言 / 解禁、运营数据概览'],
], widths=[2.8, 13.4], size=9.2)

heading('1.3　技术选型与工程规模', 2)
para('采用微信原生小程序（WXML / WXSS / JavaScript）[13]加微信云开发：前端不引入第三方框架；云端只有一个单入口云函数 '
     'gateway（39 个 action，router 声明式路由 + middleware 管道），数据在云数据库 11 个集合与云存储 2 个目录中；'
     '外部依赖为高德 Web 服务（地理编码 / 逆地理）、QQ 邮箱 SMTP（教育邮箱验证码）与微信订阅消息。')
caption('表 1-2　技术选型与工程规模', keep=True)
table(['维度', '规模 / 选型'], [
    ['页面', '16 个（首页、附近、圈子、我的、发布、选点、详情、认证、消息、管理端等）'],
    ['组件 / 服务', '7 个复用块 + 2 个基础组件；6 个领域服务（activity / user / admin / chat / geo / message）'],
    ['云函数', '单入口 gateway：39 个 action；middleware：logger → ratelimit → auth → validate'],
    ['数据', '云数据库 11 个集合（规范化设计，见第 6 章）；云存储 verify/、avatar/；无自建服务器'],
    ['代码量', '小程序端约 1.1 万行 + 云函数约 3 千行；当前版本 v1.16.0'],
    ['质量保障', '静态门禁 5 项 · 单元测试 98 新增 + 43 断言 · 差分测试 178 用例 · 路由 / 限流单测'],
], widths=[2.6, 13.6], size=9)

heading('1.4　报告结构', 2)
para('全文共 9 章 + 1 个附录，每章对应一组材料：')
caption('表 1-3　报告结构', keep=True)
table(['章', '内容', '对应材料'], [
    ['2 需求分析', '用例图与 4 个用例规约、活动图、MoSCoW 优先级', '图 2-1、2-2；表 2-1～2-6；需求调查报告'],
    ['3 体系结构设计', '4+1 视图：逻辑 / 开发 / 物理 / 运行', '图 3-1～3-4；表 3-1、3-2'],
    ['4 系统界面实现', '设计系统、设计原则、界面截图、AI 迭代', '图 4-1～4-14；表 4-1～4-3'],
    ['5 详细设计', '典型模块：报名成团（状态 / 事务 / 错误码 / 代码）', '图 2-2、3-4；表 5-1～5-3；代码'],
    ['6 数据模型分析', 'E-R 图、类图、关系模式、表设计、范式与冗余、重构迁移', '图 6-1、6-2；表 6-1～6-8'],
    ['7 单元测试', '98 新增用例 + 43 学号断言 + 178 差分', '表 7-1、7-2；_tools/unittest/、gwtest/'],
    ['8 系统测试', '测试执行与结果、缺陷与修复', '表 8-1、8-2'],
    ['9 总结 / 参考文献 / 附录', '收获与展望；文献；Git 仓库与交付清单', '表 A-1'],
], widths=[2.5, 7.6, 6.3], size=8.2)

# ============================ 2 需求分析 ============================
heading('2　需求分析', 1)
heading('2.1　用例模型', 2, newpage=False)
para('系统有三类主要参与者：访客（未认证，只能浏览）、认证学生（可发布、报名、退出、聊天）与管理员（审核认证、'
     '下架组局、禁言）。发起者是认证学生中的一种角色，而不是独立的参与者，图中用「取消组局」「查看报名者」'
     '等用例体现。依据软件工程需求分析与面向对象建模方法[7,9]，完整的用例图见 图 2-1。')
figure(os.path.join(FIG, 'bw', 'fig2-1-usecase.png'), 13.8, '图 2-1　青春有局用例图')
heading('2.1.1　核心用例详述', 3)
para('把图中四个核心用例展开成用例规约：发布组局、报名参加组局、接收通知，以及管理员的下架违规组局。每条写清业务目标、执行者、前置条件、基本流 / 扩展流、后置条件与可靠性需求。', after=2)
UC_W = [2.2, 14.2]
caption('表 2-1　发布组局用例规约', keep=True)
table(['项', '内容'], [
    ['用例名', '发布组局'],
    ['业务目标', '认证学生发布校园活动组局信息，通过校园身份校验后上架，让其他同学可以报名参与。'],
    ['执行者', '认证学生'],
    ['前置条件', '已登录并完成校园身份认证（路由声明 auth: verified，未认证会被拦截并提示先认证）。'],
    ['基本交互动作', '1. 认证学生在发布页填写玩法类型、标题、说明、时间、地点、人数与费用方式，提交发布；\n2. 云函数校验登录态与字段（标题、时间、人数上限、位置坐标等），坐标缺失时服务端尽力地理编码；\n3. 校验通过，写入 activities 集合并递增学校计数，组局状态为 recruiting（招募中），出现在广场与「我的组局」。'],
    ['扩展交互动作', '2a. 未登录 / 未认证 → 中止并提示先完成校园认证；\n2b. 字段缺失或人数、时间越界 → 校验失败，提示具体错误项（BAD_PARAM）；\n2c. 高德地理编码失败 → 不阻断发布，组局以无坐标保存，仍可按文字地点查看。'],
    ['后置条件', '发布成功：组局状态为招募中，可在广场、附近与「我的组局」看到；校验失败：不生成组局。'],
    ['可靠性需求', '写接口有频控；字段与权限双重校验，失败不落库；地理编码失败不阻断主流程。'],
], widths=UC_W, size=8.6)
caption('表 2-2　报名参加组局用例规约', keep=True)
table(['项', '内容'], [
    ['用例名', '报名参加组局'],
    ['业务目标', '认证学生对感兴趣的组局报名；系统校验名额与身份，报名成功并在满员时自动成团、发送通知。'],
    ['执行者', '认证学生'],
    ['前置条件', '已完成校园认证；组局为招募中、未过开始时间、不是自己发起、且本人尚未报名。'],
    ['基本交互动作', '1. 认证学生在组局详情页点击「报名」，可同时授权一次性订阅消息；\n2. 云函数开启事务，读取组局并依次校验：存在性、可见范围、状态、是否本人、开始时间、是否已报名、剩余名额；\n3. 校验通过，向 activity_participants 写入一条报名记录，并把 activities.count 加 1；\n4. 若 count 达到 needNum，状态置为 matched（已成团）并记录 matchedAt，给发起人与参与者发成团通知。'],
    ['扩展交互动作', '2a. 组局不存在 → NOT_FOUND；2b. 仅本校可见而用户不符 → LOCKED；\n2c. 状态不是招募中 → ACT_CLOSED；2d. 报名自己的局 → OWN_ACT；\n2e. 已过开始时间 → ACT_STARTED；2f. 重复报名 → DUP_JOIN；\n2g. 未认证 → NOT_VERIFIED，引导去认证。'],
    ['后置条件', '报名成功：activity_participants 新增一条记录，activities.count 加 1；满员则成团并通知。失败：不写入任何数据。'],
    ['可靠性需求', '并发报名在事务中串行落库，以库内 count 为唯一口径，防止超卖；状态与通知只触发一次。'],
], widths=UC_W, size=8.6)
caption('表 2-3　接收通知用例规约', keep=True)
table(['项', '内容'], [
    ['用例名', '接收通知'],
    ['业务目标', '用户接收组局相关通知（有人报名、成团、取消、被下架），并可在授权后收到微信订阅消息。'],
    ['执行者', '认证学生（发起人与参与者）'],
    ['前置条件', '用户已登录小程序；已发生过组局状态变更事件。'],
    ['基本交互动作', '1. 组局发生变更（报名、成团、退出、取消、被下架）时，系统向相关用户写入 messages 站内消息；\n2. 用户打开「消息」页查看列表与未读数，点击可跳转到对应组局；\n3. 用户在报名 / 发布时授权订阅消息，成团等关键事件同时下发微信订阅消息。'],
    ['扩展交互动作', '2a. 用户未授权订阅消息 → 仅保留站内消息，不影响报名与成团；\n2b. 通知已读 → 调用 readMessages 标记已读并更新未读角标。'],
    ['后置条件', '通知存入消息列表；订阅成功的用户在关键事件发生时收到微信推送。'],
    ['可靠性需求', '通知与业务状态变更一致；通知发送失败不阻断报名、成团等主流程。'],
], widths=UC_W, size=8.6)
caption('表 2-4　下架违规组局用例规约', keep=True)
table(['项', '内容'], [
    ['用例名', '下架违规组局'],
    ['业务目标', '管理员巡查平台组局，对违规或虚假组局执行下架，并通知发起人与已报名参与者。'],
    ['执行者', '管理员'],
    ['前置条件', '管理员已通过管理口令激活管理员身份（adminActivate）；存在违规组局。'],
    ['基本交互动作', '1. 管理员在「组局管理」页按状态查看平台全部组局，必要时查看认证材料与聊天留痕；\n2. 管理员核对内容，填写下架原因并提交下架；\n3. 系统把组局状态改为 cancelled，记录 cancelledBy=admin、原因与时间；\n4. 系统给发起人和全部已报名参与者发送「组局被下架」站内通知。'],
    ['扩展交互动作', '2a. 组局已是 cancelled → 直接返回成功，不重复发送通知（幂等）；\n2b. 组局不存在 → 提示 NOT_FOUND；\n2c. 未填原因 → 默认「违反社区规范」。'],
    ['后置条件', '违规组局下架、不可再报名；相关用户收到通知；其余组局不受影响。'],
    ['可靠性需求', '下架仅管理员可执行（auth: admin），原因与操作人留痕可追溯；重复下架幂等。'],
], widths=UC_W, size=8.6)
para('核心用例是「报名参加组局」，它的 7 条备选流都对应真实错误码：', after=2)
caption('表 2-5　报名参加组局的 7 条备选流', keep=True)
table(['编号', '条件', '处理 / 错误码'], [
    ['A1', '组局不存在或已删除', '中止，提示「组局不存在或已删除」 NOT_FOUND'],
    ['A2', '组局仅对本校认证用户开放且不满足', '中止 LOCKED'],
    ['A3', '组局状态不是 recruiting', '中止 ACT_CLOSED'],
    ['A4', '报名自己的组局', '中止 OWN_ACT'],
    ['A5', '已过开始时间', '中止 ACT_STARTED'],
    ['A6', '重复报名', '中止 DUP_JOIN'],
    ['A7', '未完成校园认证', '中止并引导认证 NOT_VERIFIED'],
], widths=[1.1, 6.6, 8.5], size=8.6)

heading('2.2　核心业务流程：报名成团', 2)
para('下图是「报名 → 满员成团」与退出重开的活动图。流程覆盖报名校验、满员成团、退出后名额重新开放等分支；'
     '它同时是第 5 章详细设计与第 8 章系统测试的主线。图中给出「多人同时报名 / 退出」的并发约定：请求在事务中串行落库、'
     '以库内 count 为唯一口径、状态回退与通知只触发一次；退出不会自动取消组局，是否取消由发起者决定。')
figure(os.path.join(FIG, 'bw', 'fig2-2-activity.png'), 11.2, '图 2-2　报名成团与退出重开活动图')

heading('2.3　需求优先级（问卷验证）', 2)
para('团队用一份 24 题的问卷（回收 15 份有效答卷）验证了需求[8]。几个关键结论：')
bullets([
    '需求真实且高频：80% 的同学每学期至少 3 次「想活动但找不到人」；',
    '三个主要痛点：不知道身边谁感兴趣 80%、不好意思开口 66.7%、和不熟的同学一起尴尬 66.7%；',
    '功能重要性排序（5 分制）：时间筛选 3.93 ≈ 实名认证 3.87 ≈ 距离排序 3.73 > 报名通知 3.53；',
    '73.3% 支持校园实名，93.3% 会先核实发起人可信度 —— 支撑了「实名 + 管理员审核 + 成员学校展示」的设计。',
])
para('优先级用「影响 × 成本」四象限与 MoSCoW 归类：登录注册、组局发布与浏览、报名与取消报名、消息通知归为 Must'
     '（跑通「发布—报名—成团」的最小集合）；我的组局管理、组局分享、管理员用户管理、管理员下架违规组局归为 Should（已实现），'
     '违规举报、发布前审核列为 Should 但未实现；信誉积分、跨校组局归为 Could（未实现）；后台数据统计只做了管理端概览，也归为 Could。')
caption('表 2-6　需求优先级分析表（MoSCoW）', keep=True)
table(['优先级', '需求名称', '需求说明', '本项目'], [
    ['Must have（必需）', '用户登录注册', '学生微信登录进入系统，是所有操作的前置基础', '已实现'],
    ['Must have（必需）', '组局信息发布', '填写活动类型、时间、地点、人数与要求，发布校园组局', '已实现'],
    ['Must have（必需）', '组局浏览与详情查看', '查看公开组局列表、活动详情与发起人信息', '已实现'],
    ['Must have（必需）', '组局报名与取消报名', '自由报名感兴趣的活动，也可在开始前取消报名', '已实现'],
    ['Must have（必需）', '消息通知基础功能', '报名成功、成团、取消等状态变更时推送通知', '已实现'],
    ['Should have（应做）', '我的组局管理', '统一查看自己发起、自己参与的全部组局记录', '已实现'],
    ['Should have（应做）', '组局分享', '把组局分享给微信好友或朋友圈，扩大校园传播', '已实现'],
    ['Should have（应做）', '管理员用户管理', '审核校园认证申请，封禁 / 解封违规用户', '已实现'],
    ['Should have（应做）', '管理员下架违规组局', '管理员查看组局并下架违规内容、通知相关用户', '已实现'],
    ['Should have（应做）', '违规举报', '为不良、虚假组局提供举报入口，维护平台秩序', '未实现（规划）'],
    ['Should have（应做）', '管理员组局审核', '组局发布前由管理员做合规审核', '未实现（规划）'],
    ['Could have（可选）', '用户信誉积分体系', '对放鸽子、恶意报名用户做积分管控，约束用户行为', '未实现'],
    ['Could have（可选）', '跨校组局', '同一组局向多所学校开放（当前为公开或仅本校可见）', '未实现'],
    ['Could have（可选）', '管理员数据统计', '统计用户数、组局数、今日新增等运营数据', '已实现（概览）'],
], widths=[2.5, 2.5, 8.7, 2.7], size=7.7)

# ============================ 3 体系结构设计 ============================
heading('3　体系结构设计', 1)
para('本章采用 Kruchten 提出的 4+1 视图模型描述系统[10]：逻辑视图讲「分几层、依赖怎么走」，开发视图讲「代码怎么组织、如何构建与测试」，'
     '物理视图讲「部署在哪些节点、依赖哪些外部服务」，运行视图讲「一次报名请求在运行期怎么走」。')

heading('3.1　逻辑视图', 2, newpage=False)
figure(os.path.join(FIG, 'bw', 'fig3-1-logical.png'), 16.0, '图 3-1　逻辑视图')
para('系统是严格单向分层：pages → blocks / components → services → utils/api.js → 云函数 gateway → router → '
     'actions → lib。页面只能调用 services，不能直接调 utils/api.js，更不能直接调云函数。')
caption('表 3-1　逻辑视图各层职责与约束', keep=True)
table(['层', '职责', '约束'], [
    ['pages/（16 个页面）', '交互、渲染、页面级状态', '只调 services/'],
    ['blocks/ + components/', '7 个复用块、导航栏、隐私弹窗', '无网络访问'],
    ['services/（6 个领域服务）', '业务语义封装、错误统一转换', '不写 UI、不直接拼 action 名'],
    ['utils/api.js', '云函数调用与响应信封解包', '全站唯一出口'],
    ['middleware/', 'logger → ratelimit → auth → validate', '顺序固定，不可乱插'],
    ['router.js', '39 个 action 的声明式路由', 'auth 档位 + schema + 频控'],
    ['actions/ · lib/', '业务逻辑与可复用基础设施', '统一 bad(msg, code) 抛错'],
], widths=[3.6, 6.6, 6.0], size=8.5)

heading('3.2　开发视图', 2)
figure(os.path.join(FIG, 'bw', 'fig3-2-dev.png'), 16.0, '图 3-2　开发视图')
para('代码按「小程序端 / 云函数 / 工程化」三块组织；工程上把重复的事都交给了脚本：设计令牌由 gen-tokens.js 生成，'
     '接口文档由 gen-report.js 从 router.js 自动生成，静态门禁 check-all.ps1 跑 5 项检查，云函数差分测试 gwtest 有 178 个用例。')
caption('表 3-2　工程设施与自动化检查', keep=True)
table(['工程设施', '做什么 / 结果'], [
    ['设计令牌单一来源', '_tools/gen-tokens.js → styles/tokens.wxss（颜色 / 字号 / 间距 / 圆角）'],
    ['静态门禁 5 项', 'class 定义、wx:if 邻接、WXML 绑定与组件路径、services↔actions 对账、学号单测 + node --check'],
    ['差分测试 178 用例', '_tools/gwtest/：与重构前冻结副本逐字节比对响应与订阅 / 邮件 / 外呼，0 不一致；落库结构由 schema 自检与迁移测试覆盖'],
    ['接口文档自动生成', '_tools/gen-report.js → INTERFACE.md（39 个 action，禁止手抄）'],
    ['版本管理', 'Git（github.com/Faded-Yang/qingchun-youju）；凭据放 config.local.js 并 gitignore'],
], widths=[3.2, 13.0], size=8.6)

heading('3.3　物理视图', 2)
figure(os.path.join(FIG, 'bw', 'fig3-3-physical.png'), 14.8, '图 3-3　物理视图')
para('所有服务托管在微信云开发，无自建服务器：微信客户端 → 云函数 gateway（Node.js 运行时）→ 云数据库 11 个集合、'
     '云存储 2 个目录；外部依赖 3 个（QQ 邮箱 SMTP、高德 Web 服务、微信订阅消息），全部做了失败降级——'
     '高德不可用时发布退回「仅文本地点」，SMTP 未配置时隐藏邮箱入口，订阅消息失败不阻断报名主流程。')

heading('3.4　运行视图', 2)
figure(os.path.join(FIG, 'bw', 'fig3-4-sequence.png'), 16.0, '图 3-4　运行视图：报名成团时序')
para('运行期的一次报名（也是本系统最典型、分支最多的一条流程）：')
bullets([
    '用户点「报名」→ services/activity.js 的 joinActivity → utils/api.js 的 call(\'join\', { id })；',
    'wx.cloud.callFunction({ name: \'gateway\' }) 到达云函数 index.js，依次经过 logger → ratelimit → auth → validate；',
    'router.js 按 action 的声明查 auth 档位、schema、频控后分发到 actions/activity.js 的 join；',
    'join 在数据库事务中校验，向 activity_participants 写入报名记录并更新 activities.count 与 status；满员时置为 matched 并通知全员，返回前再从 users 组装 owner / participants 视图；',
    '统一响应信封 { ok, code, msg, data } 回到页面，按钮变成「已报名 / 退出」。',
])
para('运行期关注点：并发与名额靠数据库事务保证不超卖；重复报名返回 DUP_JOIN；高频调用被 ratelimit 拦成 TOO_FAST；'
     '39 个 action 合一个云函数减少冷启动；定位隐私接口 6 项与 requiredPrivateInfos 逐项一致。')

heading('3.5　视图一致性', 2)
bullets([
    '逻辑视图的 16 个页面 = app.json 的 pages 长度 = 开发视图 pages/ 的规模；',
    '逻辑视图 39 个 action = router.js 声明 = INTERFACE.md 的标题；',
    '物理视图 11 个集合 = DATABASE.md = lib/schema.js；运行视图的时序与 actions/activity.js 的实际分支、错误码逐一对得上。',
])

# ============================ 4 系统界面实现 ============================
heading('4　系统界面实现', 1)
heading('4.1　设计系统', 2, newpage=False)
para('界面设计遵循人机交互与交互原型设计的一般原则[1]：没有用 Axure / 墨刀做静态线框，而是直接用 WXML + WXSS 写成可运行的高保真原型——这就是最终上线的小程序。'
     '样式来自一套设计令牌（design tokens）：')
caption('表 4-1　设计令牌与设计系统', keep=True)
table(['维度', '规则'], [
    ['设计语言', 'iOS 系：平面 + 大圆角 + 细分割线，靠层级与留白，不用重阴影和渐变'],
    ['色彩层级', '主色、背景色与三级文字灰阶构成语义色板，统一由 design tokens 管理；状态色只作辅助提示，不单独承载信息'],
    ['字号', '5 级：title / headline / subhead / footnote / caption；行高与字号成对定义'],
    ['间距 / 圆角', '8pt 栅格（4 / 8 / 12 / 16 / 20）；卡片 16、按钮 12、标签 8、胶囊全圆'],
    ['深色模式', 'theme.json + CSS 变量；token 层不写死色值，明暗主题可整体切换'],
    ['图标', '统一 i-* 类（mask-image 矢量图标，24×24 网格）'],
], widths=[2.6, 13.6], size=8.6)

heading('4.2　设计原则与界面做法', 2)
caption('表 4-2　设计原则与界面做法', keep=True)
table(['原则', '本项目的具体做法'], [
    ['一致性', '同一套 token；列表行统一「图标 + 主文 + 副文 + chevron」；主按钮只有一种样式'],
    ['层级与主次', '首页头区压缩为两行（搜索 + 铃铛）；分类筛选用纯文字标签；全页只有一个主操作按钮'],
    ['就近原则（拇指热区）', '主操作固定在底部：发布浮动按钮、详情底栏、选点页「就用这里」；危险操作弱化为文字按钮并右置'],
    ['状态可见', '未认证有引导条；报名后变「已报名 / 退出」；满员显示「已成团」；空态给「发起组局」'],
    ['容错与恢复', '附近页定位失败给「原因 + 重试」；选点可拖地图；管理端先看认证资料再决定'],
    ['减少认知负担', '发布表单拆五段；地点从手打地址改为地图选点（中心图钉，拖到哪就是哪）'],
    ['反馈与动效', '附近抽屉跟手拖动（WXS 逐帧 translate3d），松手按速度吸附，过界回弹'],
    ['可达性', '最小可点区 44×44pt；正文对比度 ≥ 4.5:1；状态除样式外另有文字标签，不单靠视觉差异区分'],
], widths=[2.7, 13.5], size=8.5)

heading('4.3　主要界面', 2)
para('下面按用户主路径给出主要界面的截图（同类小图按 3 列排布，标题在下方）：')
shots = [
    ('01-组局广场-首页.jpg', '组局广场（首页）'), ('02-附近组局-地图.jpg', '附近组局（地图）'),
    ('03-地图选点.jpg', '地图选点'), ('04-发布组局.jpg', '发布组局'),
    ('05-组局详情.jpg', '组局详情'), ('06-我的.jpg', '我的'),
    ('07-校园认证.jpg', '校园认证'), ('08-消息通知.png', '消息通知'),
    ('09-管理端-认证审核.png', '管理端 · 认证审核'), ('12-详情页-实时位置.jpg', '详情页 · 实时位置'),
    ('10-附近抽屉-拖动手势.png', '附近抽屉 · 拖动手势'), ('07b-选择学校.jpg', '选择学校'),
]
def shot_grid(items):
    rows = (len(items) + 2) // 3
    t = doc.add_table(rows=rows * 2, cols=3); t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    for i, (fn, cap) in enumerate(items):
        r0 = (i // 3) * 2
        c = i % 3
        cell = t.rows[r0].cells[c]
        p = cell.paragraphs[0]; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        p.add_run().add_picture(os.path.join(SHOT, fn), width=Cm(4.9))
        cc = t.rows[r0 + 1].cells[c]
        pc = cc.paragraphs[0]; pc.alignment = WD_ALIGN_PARAGRAPH.CENTER
        rr = pc.add_run('图 4-%d　%s' % (i + 1, cap)); _cn(rr, '宋体', 9, False, BLACK)
    for row in t.rows:
        for cell in row.cells: cell.width = Cm(5.4)
    set_cell_margins(t, 20, 20, 20, 20)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)

shot_grid(shots)

heading('4.4　AI 辅助设计的迭代过程', 2)
para('界面是「AI 生成初版 + 人判断与验收」一轮一轮改出来的[14-15]。每个阶段都对应一个能被截图验证的现象：')
caption('表 4-3　AI 辅助设计的迭代过程', keep=True)
table(['阶段', '问题', '改动', '验证'], [
    ['v3（Material 3）', '像模板：卡片重、色块多', '拆掉 M3 语汇，建立自有 token', '逐页截图对照'],
    ['v4', '颜色/圆角过多、层级不清', '统一 5 级字号 + 8pt 栅格 + 单一主色', '前后对比图'],
    ['v5', '阴影重、标签像按钮', '卡片去阴影、标签改纯文字、FAB 改圆形', '12 页截图回归'],
    ['v5.1', '改组件后页面一片空白', '定位：自定义组件必须硬重载；写进约束', '关/开项目窗口复验'],
    ['1.15.9+', '抽屉不跟手、一划就弹顶', '改为 WXS touchend 判定点击 + 逐帧 translate3d', '注入手势 + 截图验证'],
    ['1.15.14+', '手填地点没有坐标', '新增全屏地图选点页（图钉 + 反查地址）', '模拟器截图'],
], widths=[1.6, 3.2, 8.2, 3.2], size=8.2)
figure(os.path.join(SHOT, '11-设计迭代对比.png'), 7.2, '图 4-13　界面设计迭代前后对比')
figure(os.path.join(SHOT, '90-旧版-M3首页-迭代前.png'), 12.0, '图 4-14　旧版 Material 3 风格首页（迭代前）')
para('一句话概括：AI 负责出初版、做像素级截图回归，人负责判断审美与交互是否成立；'
     '每条改动都对应一个能被截图验证的现象，而不是「AI 一键生成了整个 UI」。')

# ============================ 5 详细设计 ============================
heading('5　详细设计', 1)
para('以「报名成团」为例，按照模块化与高内聚低耦合的设计原则[7]，从详情页的一次点击，一路写到云数据库文档的字段变化与通知副作用[9]。'
     '路径约定：pages/、services/、utils/ 相对 miniprogram-1/；actions/、lib/、middleware/、router.js 相对 '
     'miniprogram-1/cloudfunctions/gateway/。')

heading('5.1　模块边界与职责', 2, newpage=False)
caption('表 5-1　报名成团链路的模块边界与职责', keep=True)
table(['模块', '文件', '职责'], [
    ['详情页', 'pages/detail/detail.js', '预检认证状态、征求订阅授权、loading、toast / modal 反馈'],
    ['领域服务', 'services/activity.js', '封装 joinActivity({ id, subs }) → api.call(‘join’, …)'],
    ['唯一出口', 'utils/api.js', 'wx.cloud.callFunction 与统一响应信封解包'],
    ['鉴权等', 'middleware/*', 'logger → ratelimit → auth(verified) → validate'],
    ['路由声明', 'router.js', 'join 的 auth 档位 verified、schema、频控档'],
    ['业务逻辑', 'actions/activity.js#join', '事务内校验、写 activity_participants 与 activities.count / status、发通知'],
    ['基础设施', 'lib/db.js、lib/repo.js、lib/notify.js', '事务封装 / 组局视图组装（关联查询与快照还原） / addMessage / sendSub'],
], widths=[2.0, 4.5, 9.7], size=8.4)

heading('5.2　状态模型', 2)
para('activities.status 只有三个被写入的取值：recruiting（招募中）→ matched（满员成团）→ cancelled（已取消）。'
     '「已开始 / 已结束」是派生出来的视觉状态（按 startTime 与当前时间比较），不写库。')
caption('表 5-2　组局状态模型', keep=True)
table(['状态', '进入条件', '可执行的用户操作'], [
    ['recruiting', '发布成功（count = 0）；或 matched 后有人退出（count < needNum）', '报名 / 退出 / 取消（发起者）'],
    ['matched', 'count ≥ needNum（报名后立即判断）', '查看成员 / 退出（退出则回 recruiting）/ 取消'],
    ['cancelled', '发起者在详情页点「取消组局」', '只读（显示已取消）'],
], widths=[1.8, 7.6, 6.8], size=8.4)
para('报名状态由 activity_participants 中是否存在 (activityId, openid) 记录派生：未报名 → 已报名 → 可退出；重复报名由确定性主键与 DUP_JOIN 双重拦截。count 是 activity_participants 行数的物化计数，与报名记录在同一事务中维护。')

heading('5.3　关键算法与事务', 2)
para('join 的校验顺序本身就是契约——同时有两个问题时报哪个错由顺序决定，差分测试会钉死它：')
bullets([
    'NOT_FOUND（组局不存在）→ LOCKED（仅本校可见）→ ACT_CLOSED（状态非 recruiting）→ OWN_ACT（不能报自己的局）'
    '→ ACT_STARTED（已过开始时间）→ DUP_JOIN（重复报名）；',
    '以上全过后，以 participantId(id, openid)（即 activityId + "_" + openid）作为 activity_participants 的确定性主键判重，'
    '同一事务内 doc(pid).set 创建报名记录；count = activities.count + 1，matched = count ≥ needNum；',
    '整个「读 → 判 → 写」放在 db.startTransaction() 的同一个事务里：读 activities 与 activity_participants 文档，'
    '写关联记录并 update 组局的 count / status / matchedAt / updatedAt，最后 commit；任何异常 rollback 并原样抛出；',
    '事务提交后从库中重新组装视图（lib/repo.js：查 activity_participants、批量查 users，按 joinedAt 升序得到 participants，'
    'owner 由 ownerOpenid 关联 users 得到），再按 matched 分支发通知：未满员 → 报名者「报名成功」订阅 + 发起者「有人报名」站内信；'
    '满员 → 给所有参与者与发起者发「组队成功」站内信 + 订阅消息；',
    '退出（leave）在事务内删除 activity_participants 记录并 count−1；若原为 matched 且 count < needNum，回退为 recruiting 并通知发起者；'
    '退出不自动取消组局，是否取消由发起者决定。',
])

heading('5.4　异常与用户提示', 2)
caption('表 5-3　错误码与用户提示', keep=True)
table(['错误码', '触发条件', '用户看到的提示'], [
    ['NOT_VERIFIED', '未完成校园认证', '弹窗「需要先完成校园认证」→ 去认证'],
    ['NOT_FOUND', '组局不存在 / 已删除', '组局不存在或已删除'],
    ['LOCKED', '仅本校认证用户可见', '这个组局仅对本校认证用户开放'],
    ['ACT_CLOSED', '已满员 / 已结束 / 已取消', '该组局已满员组队成功 / 已结束'],
    ['OWN_ACT', '报名自己的组局', '不能报名自己发布的组局'],
    ['ACT_STARTED', '已过开始时间', '该组局已过开始时间'],
    ['DUP_JOIN', '已经报名过', '你已经报名过了'],
    ['TOO_FAST', '触发频控', '操作太频繁了'],
    ['NO_AUTH', '登录态失效', '登录状态失效了'],
    ['NO_PERM / NOT_JOINED', '非发起者取消 / 退出没报名的局', '只有发布者可以取消组局 / 你没有报名该组局'],
], widths=[6.2, 3.6, 6.6], size=8.4)
para('页面侧：业务错误优先用服务端 msg；toast 过长会截到 20 字；catch 里一定 wx.hideLoading() 并 error.toast(e, ‘报名失败’)；'
     '同时 this.load() 重新拉一次详情，保证状态与服务端一致。')

heading('5.5　关键代码', 2)
para('页面侧（pages/detail/detail.js#join，节选）：')
code_block([
    'async join() {',
    '  const d = this.data',
    '  if (!d.profile || d.profile.verifyStatus !== \'verified\') {',
    '    const info = error.describe(\'NOT_VERIFIED\')',
    '    wx.showModal({ title: info.text, content: info.hint, confirmText: \'去认证\',',
    '      success: (res) => { if (res.confirm) wx.navigateTo({ url: info.route }) } })',
    '    return',
    '  }',
    '  const accepted = await api.requestSubs([config.NOTICE_GROUP_TMPL, config.NOTICE_JOIN_TMPL])',
    '  wx.showLoading({ title: \'报名中…\', mask: true })',
    '  try {',
    '    const res = await activity.joinActivity({ id: d.id, subs: accepted })',
    '    wx.hideLoading()',
    '    if (res.matched) {',
    '      wx.showModal({ title: \'组队成功\', showCancel: false, confirmText: \'太棒了\',',
    '        content: \'你是最后一个加入的同学，组局已满员成团，大家都已收到通知，记得按时到场哦！\',',
    '        success: () => this.load() })',
    '    } else { wx.showToast({ title: \'报名成功\', icon: \'success\' }); this.load() }',
    '  } catch (e) { wx.hideLoading(); error.toast(e, \'报名失败\'); this.load() }',
    '}',
])
para('云函数侧（actions/activity.js#join 的事务核心，节选；读视图装配在 lib/repo.js）：')
code_block([
    'const tx = await db.startTransaction()',
    'try {',
    '  act = await tx.collection(\'activities\').doc(p.id).get().then(s => s.data).catch(() => null)',
    '  if (!act) throw bad(\'组局不存在或已删除\', \'NOT_FOUND\')',
    '  const ownerId = ownerOpenidOf(act)',
    '  if (lockOf(Object.assign({}, act, { owner: { openid: ownerId } }), me))',
    '    throw bad(\'这个组局仅对本校认证用户开放\', \'LOCKED\')',
    '  if (act.status !== \'recruiting\') throw bad(\'该组局已满员组队成功\', \'ACT_CLOSED\')',
    '  if (ownerId === openid) throw bad(\'不能报名自己发布的组局\', \'OWN_ACT\')',
    '  if (act.startTime <= Date.now()) throw bad(\'该组局已过开始时间\', \'ACT_STARTED\')',
    '  const pid = participantId(p.id, openid)',
    '  const old = await tx.collection(\'activity_participants\').doc(pid)',
    '    .get().then(s => s.data).catch(() => null)',
    '  if (old) throw bad(\'你已经报名过了\', \'DUP_JOIN\')',
    '  const count = act.count + 1',
    '  const matched = count >= act.needNum',
    '  await tx.collection(\'activity_participants\').doc(pid).set({',
    '    data: { activityId: p.id, openid, joinedAt: Date.now() } })',
    '  await tx.collection(\'activities\').doc(p.id).update({ data: {',
    '    count, status: matched ? \'matched\' : \'recruiting\',',
    '    matchedAt: matched ? Date.now() : null, updatedAt: Date.now() } })',
    '  await tx.commit()',
    '  // …提交后经 repo.hydrateActivities 组装视图，再按 matched 分支发通知…',
    '} catch (e) { await tx.rollback().catch(() => {}); throw e }',
])

heading('5.6　调试过程与不足', 2)
para('调试中真正花过时间的问题（也是这门课里最有价值的收获）：')
bullets([
    '并发超卖：最初「先读后写」在两个人几乎同时报名最后 1 个名额时会超员；改为把读与写放进同一事务后解决；',
    '重复点击：按钮没有防连点，会瞬间发两次 join——服务端 DUP_JOIN + 频控兜底，前端按钮也加上了 loading；',
    '「报名成功」toast 一闪就没了：因为紧接着 this.load() 覆盖了页面状态，改成先 toast 再 load；',
    '订阅消息授权被拒不能阻断报名：requestSubscribeMessage 返回空数组也照常提交（subs: accepted）。',
])
para('已知不足（诚实记录，可作后续改进）：')
bullets([
    'actions/activity.js 部分读取用 .catch(() => null) 吞掉数据库异常，故障会误报 NOT_FOUND；',
    'publish 未走事务（add 组局后才 schoolIncr），重试可能重复发布、两步间失败漏计；',
    'cancel 未清 matchedAt（已取消的局残留成团时间），且退出不自动取消空局，仍需发起者手动取消；',
    'services 注释称「都是幂等语义」，但 join 重放得 DUP_JOIN、cancel 重放会重复通知；',
    '读接口为保证响应兼容保留了一次性视图装配，规范化带来的查询次数增加尚未做缓存或聚合优化。',
])

# ============================ 6 数据模型分析 ============================
heading('6　数据模型分析', 1)
heading('6.1　数据模型总览', 2, newpage=False)
para('数据模型设计遵循“概念结构设计 → 逻辑结构设计 → 物理结构设计”的数据库设计方法[11]。初版实现把报名者 participants[]、'
     '认证记录 verifications[] 内嵌在文档中，并保存 owner、chat.nick 等多处快照，虽然读取方便，但存在数组字段不满足第一范式、'
     '同一事实多处保存、更新异常与双写队列（verifies 只写不读）等问题。应课程要求，本文对数据库进行了规范化再设计：'
     '把 10 个集合重构为 11 个集合，新增报名关联实体 activity_participants 与认证记录实体 verifications，删除冗余的 verifies 队列；'
     '所有集合均为独立文档集合，不设内嵌数组与跨集合快照，实体间通过逻辑外键引用，读接口在数据访问层装配出前端所需视图。')
caption('表 6-1　数据模型集合总览（11 个集合）', keep=True)
table(['集合', '类别', '用途', '主键 / 标识'], [
    ['users', '实体', '用户档案与认证摘要（认证明细在 verifications）', '_id = openid'],
    ['activities', '实体', '组局主体、状态与物化计数（ownerOpenid 引用 users）', '_id（自动）'],
    ['activity_participants', '关联实体', '用户—组局报名关系（M:N），一行 = 一次报名', '_id = activityId_openid'],
    ['verifications', '实体', '认证申请、审核结果与历史（同校唯一）', '_id = openid_school'],
    ['verify_codes', '实体', '教育邮箱验证码（带有效期与消费标记）', '_id（自动）'],
    ['messages', '实体', '站内消息（报名、成团、取消、下架等通知）', '_id（自动）'],
    ['schools', '统计实体', '学校维度物化计数（仅展示与排序）', '_id = 学校全称'],
    ['chat', '实体', '组局群聊消息本体', '_id（自动）'],
    ['chat_bans', '实体', '禁言记录', '_id = openid'],
    ['chat_flags', '实体', '内容安全拦截留痕', '_id（自动）'],
    ['admins', '实体', '口令自助激活的管理员', '_id = openid'],
], widths=[2.9, 1.7, 8.0, 3.4], size=8.8)
para('再设计的四条原则如下：', after=2)
bullets([
    '规范化：消除内嵌数组与传递依赖；用户与组局的 M:N 报名关系用关联实体 activity_participants 表达，主键为 (activityId, openid)；',
    '引用完整性：activities.ownerOpenid / _openid → users.openid，activity_participants.activityId → activities._id、openid → users.openid，'
    'verifications.openid → users.openid，messages.to / actId → users / activities，chat.roomId / from → activities / users，'
    'chat_flags 同理，chat_bans.openid / by → users / admins，users.school 与 activities.school → schools.school；',
    '受控冗余：仅保留 activities.count（事务内维护，等于该局报名记录数）、schools.users / acts（物化统计）与 users 的认证摘要字段'
    '（由 verifications 同步维护，供鉴权与列表快速读取），并在 6.5 节说明维护边界；',
    '索引与约束：在 lib/schema.js 中以声明方式集中定义 11 个集合、字段清单、枚举与 20 条索引建议，代码、迁移脚本、自检脚本与文档共用一份 schema。',
])

# ---------- 横向页：E-R 图 + 类图 ----------
ls = doc.add_section(WD_SECTION.NEW_PAGE)
ls.orientation = WD_ORIENT.LANDSCAPE
ls.page_width, ls.page_height = Cm(29.7), Cm(21)
ls.top_margin = Cm(1.8); ls.bottom_margin = Cm(1.8); ls.left_margin = Cm(2.0); ls.right_margin = Cm(2.0)

heading('6.2　E-R 图', 2, newpage=False)
para('概念结构设计采用 Chen 提出的实体-联系模型[12]：矩形为实体，菱形为联系，连线两端标注 1 / N / M 基数，下划线 PK 为主键。'
     '11 个集合对应 11 个实体；用户与组局之间通过“发布”（1:N）与经 activity_participants 的“报名”（M:N）两个联系关联，'
     '学校与用户、组局为 0..1:N 的归属与统计联系，认证记录、站内消息、群聊消息、违规留痕等均按 1:N 挂接在用户或组局之下。', indent=True)
figure(os.path.join(FIG, 'bw', 'fig6-1-er.png'), 20.2, '图 6-1　青春有局数据模型 E-R 图（11 个集合）')

heading('6.3　类图', 2)
para('领域类与集合、方法一一对应：User、Verification、Activity、ActivityParticipant、Message、ChatMessage、School、Admin 为核心类，方法名取自 actions / lib 的真实命名；VerifyCode、ChatBan、ChatFlag 三个治理类见 E-R 图与 6.4 节。')
figure(os.path.join(FIG, 'bw', 'fig6-2-class.png'), 21.4, '图 6-2　数据模型类图（属性 / 关系 / 方法）')

# ---------- 回到纵向 ----------
ps = doc.add_section(WD_SECTION.NEW_PAGE)
ps.orientation = WD_ORIENT.PORTRAIT
ps.page_width, ps.page_height = Cm(21), Cm(29.7)
ps.top_margin = Cm(2.5); ps.bottom_margin = Cm(2.5); ps.left_margin = Cm(2.5); ps.right_margin = Cm(2.5)

heading('6.4　关系模式与表设计', 2, newpage=False)
para('按关系模型把 E-R 图转换为 11 个关系模式如下（未特别注明者以 _id 或 openid 为主键；“→”表示逻辑外键）：', after=2)
REL_SCHEMAS = [
    'users（openid，nick，avatar，gender，bio，school→schools，verifyStatus，verifyWay，verifyWayText，studentNo，name，major，verifyPhoto，rejectReason，submittedAt，verifiedAt，eduMail，mailBlocked，subMap，createdAt，lastLoginAt，updatedAt，reviewedAt，reviewedBy）',
    'activity_participants（activityId→activities，openid→users，joinedAt）　主键：(activityId, openid)',
    'activities（_id，_openid→users，ownerOpenid→users，type，title，desc，location，lng，lat，geoFrom，geoAt，startTime，needNum，costMode，costAmount，tags，school→schools，visibility，count，status，matchedAt，cancelledReason，cancelledBy，createdAt，updatedAt）',
    'verifications（_id，openid→users，school→schools，studentNo，name，major，way，wayText，photo，status，at，verifiedAt，rejectReason，reviewedAt，reviewedBy，createdAt）　主键：(openid, school)',
    'verify_codes（_id，openid→users，email，code，used，mismatch，createdAt，usedAt）',
    'messages（_id，to→users，title，content，actId→activities，read，createdAt）',
    'schools（school，users，acts）',
    'chat（_id，roomId→activities，from→users，text，createdAt）',
    'chat_bans（openid→users，until，reason，by→admins，updatedAt）',
    'chat_flags（_id，roomId→activities，from→users，text，label，suggest，createdAt）',
    'admins（openid→users，nick，activatedAt）',
]
for _rs in REL_SCHEMAS:
    _p = doc.add_paragraph()
    _r = _p.add_run(_rs); _cn(_r, '宋体', 10.5, False, BLACK)
    _p.paragraph_format.left_indent = Pt(18)
    _p.paragraph_format.first_line_indent = Pt(-18)
    _p.paragraph_format.line_spacing = 1.25
    _p.paragraph_format.space_after = Pt(2)
para('受篇幅所限，下面给出 5 张核心表的字段设计与主要索引，其余集合的完整字段见 docs/report/DATABASE.md。', after=2)

caption('表 6-2　users（用户与认证摘要）', keep=True)
table(['字段', '类型', '说明'], [
    ['openid / _id', 'string', '用户唯一标识；_id = openid'],
    ['nick / avatar', 'string', '昵称（≤20 字）/ 头像 URL'],
    ['gender / bio', 'number / string', '0 未知、1 男、2 女 / 简介（≤60 字）'],
    ['school / verifyStatus', 'string', '认证摘要：当前学校（→schools）/ none、pending、verified、rejected'],
    ['studentNo / name / major', 'string', '认证摘要：学号 / 姓名 / 专业，由 verifications 同步维护'],
    ['verifyWay / verifyPhoto / rejectReason', 'string', '认证方式 key / 证件照 URL / 驳回理由（摘要）'],
    ['subMap', 'object', '{模板 ID: 剩余订阅消息次数}'],
    ['eduMail / mailBlocked', 'string / array', '教育邮箱 / 被判 mismatch 的邮箱黑名单（≤20）'],
    ['createdAt / lastLoginAt / updatedAt', 'number', '建档 / 最近登录 / 最近更新时间戳'],
    ['reviewedAt / reviewedBy', 'number / string', '最近一次审核时间 / 审核人 openid'],
], widths=[4.8, 2.5, 8.7], size=8.8)

caption('表 6-3　activities（组局）', keep=True)
table(['字段', '类型', '说明'], [
    ['_id / _openid / ownerOpenid', 'string', '组局 ID / 发布者 openid（兼容查询）/ 发起人 openid（→users）'],
    ['type / title / desc', 'string', '玩法类型（8 类）/ 标题（≤24 字）/ 说明（≤500 字）'],
    ['location / lng / lat / geoFrom', 'string / number', '集合地点文本 / 经纬度（gcj02）/ 坐标来源 client、amap 或空'],
    ['startTime / needNum', 'number', '开始时间（毫秒）/ 需要人数（2–50）'],
    ['costMode / costAmount', 'string / number', '费用方式 free、aa、fixed / 固定金额（非 fixed 时为 0）'],
    ['tags', 'array<string>', '标签，最多 5 个'],
    ['school / visibility', 'string', '发起者学校（→schools）/ public 或 school（仅本校认证可见）'],
    ['count', 'number', '物化计数 = 该局在 activity_participants 中的记录数（join/leave 事务内维护；publish 不写，缺省 0）'],
    ['status / matchedAt', 'string / number', 'recruiting、matched、cancelled / 成团时间（回退 recruiting 时清空）'],
    ['cancelledReason / cancelledBy', 'string', '取消原因（≤30 字，管理员下架 ≤60 字）/ 管理员下架时为 admin'],
    ['createdAt / updatedAt', 'number', '创建 / 更新时间戳'],
], widths=[4.6, 2.6, 8.8], size=8.8)

caption('表 6-4　activity_participants（组局报名关系）', keep=True)
table(['字段', '类型', '说明'], [
    ['_id', 'string', '确定性主键：activityId + "_" + openid，防止重复报名'],
    ['activityId', 'string', '组局 ID（逻辑外键 → activities._id，索引字段）'],
    ['openid', 'string', '报名者 openid（逻辑外键 → users.openid，索引字段）'],
    ['joinedAt', 'number', '报名时间；同一组局按 joinedAt 升序还原参与者顺序'],
], widths=[3.0, 2.2, 10.8], size=8.8)

caption('表 6-5　verifications（认证申请与结果）', keep=True)
table(['字段', '类型', '说明'], [
    ['_id', 'string', '确定性主键：openid + "_" + school；同校申请按 school 覆盖同一记录'],
    ['openid / school', 'string', '申请者 openid（→users）/ 学校全称（→schools）'],
    ['studentNo / name / major', 'string', '学号 / 姓名 / 专业'],
    ['way / wayText / photo', 'string', '认证方式 key 与中文名 / 证件照 fileID 或 URL'],
    ['status', 'string', 'pending、verified、rejected'],
    ['at / verifiedAt / createdAt', 'number', '提交时间 / 通过时间 / 建档时间'],
    ['rejectReason / reviewedBy / reviewedAt', 'string / string / number', '驳回理由 / 审核人 openid / 审核时间'],
], widths=[4.6, 2.5, 8.9], size=8.8)

caption('表 6-6　messages（站内消息）', keep=True)
table(['字段', '类型', '说明'], [
    ['_id', 'string', '消息 ID（自动生成）'],
    ['to', 'string', '接收者 openid（→users，索引字段）'],
    ['title / content', 'string', '标题（≤40 字）/ 正文（≤120 字）'],
    ['actId', 'string', '关联组局 ID（→activities，可空）'],
    ['read', 'boolean', '已读标记（默认 false）'],
    ['createdAt', 'number', '创建时间'],
], widths=[3.0, 2.2, 10.8], size=8.8)

caption('表 6-7　主要索引设计', keep=True)
table(['集合', '索引键', '类型', '用途'], [
    ['activity_participants', '(activityId, joinedAt)', '普通', '按组局读取报名者并按报名时间排序'],
    ['activity_participants', '(openid, joinedAt)', '普通', '“我参与的组局”查询'],
    ['verifications', '(openid, school)', '唯一', '同校认证记录唯一（与确定性 _id 双保险）'],
    ['verifications', '(status, at)', '普通', '待审核队列按提交时间倒序'],
    ['activities', '(status, startTime)', '普通', '广场 / 附近列表按状态与开始时间过滤'],
    ['activities', '(school, status)', '普通', '仅本校可见的列表过滤'],
    ['activities', '(_openid, createdAt) / (ownerOpenid, createdAt)', '普通', '“我发布的组局”与按发起人查询'],
    ['messages', '(to, read, createdAt)', '普通', '未读数统计与消息列表'],
    ['users', '(verifyStatus, submittedAt)', '普通', '管理端按审核状态查询用户'],
    ['chat', '(roomId, createdAt)', '普通', '群聊增量拉取（since 游标）'],
    ['verify_codes', '(openid, email, createdAt)', '普通', '验证码重发间隔与有效性校验'],
    ['chat_flags', '(createdAt)', '普通', '违规留痕按时间倒序分页'],
], widths=[2.6, 5.6, 1.2, 6.6], size=8.6)
para('说明：云开发文档数据库不提供 DDL 与物理外键；lib/schema.js 共声明 20 条索引建议（表 6-7 列出其中 12 条主要的，完整清单见 DATABASE.md），需在控制台按清单创建。'
     '主键确定性、逻辑外键与枚举约束由 lib/schema.js 约定、actions 的事务与参数校验保证，并由 _tools/db-schema.js --check 对账（gateway 中 80 处集合引用均在 11 个集合内）。', 10.5, after=4)

heading('6.5　范式与冗余取舍', 2)
para('按关系数据库规范化理论[11]检查 6.4 的关系模式：①第一范式（1NF）：所有字段均为原子值，原 participants[]、verifications[] 数组'
     '已拆为独立关系；subMap 为“模板 ID → 剩余次数”的映射，属于应用层配置型半结构化字段，不参与关系运算，单独保留。'
     '②第二范式（2NF）：各关系的主键均为单属性或二元复合键，非主属性完全函数依赖于主键，如 activity_participants 的 joinedAt '
     '依赖于完整的 (activityId, openid)，verifications 的 status、verifiedAt 依赖于 (openid, school)，不存在部分依赖。'
     '③第三范式（3NF）与 BCNF：消除了传递依赖——activities 不再保存 owner 的 nick / avatar / school，chat 不再保存发送者的 '
     'nick / avatar 与成员列表，认证明细不再冗余在 users 中，均通过外键引用获取；决定因素均为候选键，满足 BCNF。')
para('规范化不等于“零冗余”。为兼顾读性能与业务不变量，保留三类受控冗余：一是 activities.count，它是 activity_participants 行数的'
     '物化计数，报名、退出、下架都在同一数据库事务中维护，作为名额判定的唯一口径；二是 schools.users / acts，仅在发布与认证通过时递增，'
     '用于圈子页排序与展示，不参与权限判定；三是 users 的认证摘要字段（verifyStatus、school、studentNo 等），由 verifications 的写入统一刷新，'
     '供鉴权中间件与列表页快速读取。规范化前，修改一次昵称或学校需要回填组局、群聊、举报留痕等多处快照，存在漏改导致不一致的风险；'
     '规范化后，快照语义变为“读取时按当前用户信息组装”，写路径只需更新单条事实记录。')
para('需要说明的是，初版以内嵌数组换取“一次请求读整张卡片”的读性能；再设计后，读接口在 lib/repo.js 中对同一组局批量查询 '
     'activity_participants 与相关 users（按 openid 集合一次取回），仍保持一次云函数调用返回完整视图，代价是每次读多 1–2 次集合查询。'
     '考虑到本系统读多写少、单页数据量小（≤20 条），以少量读放大换取一致性与可维护性是合适的取舍。')

heading('6.6　数据库重构与迁移', 2)
para('数据库重构涉及 users、activities、chat、chat_flags 四个既有集合的读写路径改造，并新增 activity_participants、verifications 两个集合；接口响应保持不变（见 7.1 节差分测试）。'
     '新旧结构映射如表 6-8。')
caption('表 6-8　数据库再设计前后结构映射', keep=True)
table(['集合', '再设计前', '再设计后', '动作'], [
    ['users', '含 verifications[] 内嵌数组', '去数组，保留认证摘要字段', '拆分'],
    ['activities', '含 owner 快照与 participants[]', '去快照与数组，增 ownerOpenid；保留 count', '拆分 + 引用'],
    ['activity_participants', '无（内嵌于 activities）', '独立关联实体，主键 (activityId, openid)', '新增'],
    ['verifications', '无（分散在 users 与 verifies）', '认证申请、审核结果与历史，主键 (openid, school)', '新增 / 合并'],
    ['verifies', '人工审核队列（只写不读）', '删除，待审记录由 verifications.status=pending 查询', '删除'],
    ['chat', '每条消息带 members、nick、avatar', '只存 roomId、from、text、createdAt，读时组装', '去快照'],
    ['chat_flags', '带 nick 快照', '只存事件本体，读时按 from 关联 users', '去快照'],
    ['messages', '站内消息', '基本不变；明确 actId、to 外键与索引', '保留'],
    ['schools / verify_codes / chat_bans / admins', '计数、验证码、禁言、管理员', '基本不变；明确主键与索引', '保留'],
], widths=[3.0, 4.1, 5.9, 2.0], size=8.6)
para('迁移由 _tools/migrate-db.js 完成：从旧 users.verifications[] 与 verifies 队列生成 verifications（_id = openid_school，同校 upsert；扁平字段用户按 school 补录）；'
     '从 activities.participants[] 生成 activity_participants 并回填 ownerOpenid；重算 count 与状态；最后剔除旧字段；旧 verifies 集合不再被新代码访问，由控制台手工删除（SDK 无 drop API）。'
     '脚本支持 --dry-run 预演、幂等重跑与断点统计（离线演练：12 条写操作一次完成，复跑剩余 0 条），并在离线内存桩上完成旧数据 → 新数据的等价性测试。'
     '代码侧由 _tools/db-schema.js --check 核对 gateway 实际引用的集合名均属于 lib/schema.js 的 11 个集合，防止旧集合或旧字段残留。'
     '重构后的实跑结果见 7.3 节与 8.2 节：差分测试 178 用例响应与外部调用 0 不一致；迁移等价测试中，旧结构经迁移后 48 个动作的响应与外部调用逐字节一致；'
     '纯新代码路径 51 条断言全部通过，结构自检确认代码只引用 11 个集合中的集合。真云环境的迁移因缺少凭据未实际执行，仅以内存桩验证。')

# ============================ 7 单元测试 ============================
heading('7　单元测试', 1)
heading('7.1　测试策略', 2, newpage=False)
para('软件测试可按静态与动态、黑盒与白盒等不同层次组织[16]；本项目的测试分五层，每一层的判据（oracle）不同，不能互相替代：')
caption('表 7-1　测试分层策略', keep=True)
table(['层级', '入口', '测什么', '规模'], [
    ['单元测试（纯函数）', '_tools/unittest/run-tests.js；miniprogram-1/_tools/check-studentno.js',
     '一个纯函数在各种输入下的返回值 / 异常（等价类 + 边界值）', '98 用例 / 265 断言 + 43 断言'],
    ['差分测试（重构回归）', '_tools/gwtest/run.ps1 → diff.js',
     '39 个 action 的有状态调用，重构前后响应与订阅 / 邮件 / 外呼是否逐字节一致（落库快照由 --db 可选比对）', '178 用例'],
    ['静态门禁', '_tools/check-all.ps1', '声明与引用能否对上、语法是否合法、集合名是否都在 schema 内', '5 项检查（26 wxml / 74 js）'],
    ['路由 / 限流单测', '_tools/gwtest/routes.js、ratelimit.js', '路由声明的 auth / schema / 频控；限流窗口与计数', '39 action；17 断言 / 8 组'],
    ['数据库重构验证', '_tools/db-schema.js、migrate-db.js、db-migrate-test.js、db-redesign-test.js',
     'schema 对账；旧结构迁移后响应等价；纯新代码路径断言', '48 动作等价 + 51 断言'],
], widths=[2.2, 4.2, 6.4, 3.2], size=8.2)

heading('7.2　代表性测试用例', 2)
para('以下 14 条摘自 98 条新增单元测试与 43 条学号断言（全量见 docs/report/第7-13题/第11题-单元测试.md）：')
caption('表 7-2　代表性单元测试用例', keep=True)
table(['编号', '被测对象', '输入', '预期', '结论'], [
    ['U-01', 'format.pad', '0 / 5 / 9 / 10 / 59', '00 / 05 / 09 / 10 / 59', '通过'],
    ['U-02', 'format.slice20', '超过 20 字的标题', '截到 20 字', '通过'],
    ['U-03', 'format 时间', '2026-05-01 09:30', '2026年5月1日 09:30', '通过'],
    ['U-04', 'format 跨天 / 跨年', '次日 00:01', '显示前一天日期（不只看月日）', '通过'],
    ['U-05', 'validate.required', '只含空白的字符串', 'AppError / BAD_PARAM / 规则 msg', '通过'],
    ['U-06', 'validate.enum', '非法枚举值', 'BAD_PARAM + 规则 msg', '通过'],
    ['U-07', 'validate.default', 'int 字段传 0', '按「没给」回落 default', '通过'],
    ['U-08', 'validate.string', '带首尾空白的 title', 'trim 后写回 payload', '通过'],
    ['U-09', 'errors.bad（仅文案）', 'bad(\'x\') 不传码', '默认码是 BAD_PARAM（不是 SERVER_ERROR）', '通过'],
    ['U-10', 'errors.toEnvelope', 'AppError / 普通 Error / null', '{ok:false,code,msg} / SERVER_ERROR / 不崩', '通过'],
    ['U-11', 'errors.okEnvelope', '不传 data / 传入 data', '{} / 原样包在 data 下', '通过'],
    ['S-01', 'studentno.normalize', '２０２３１００１（全角）', '20231001', '通过'],
    ['S-02', 'studentno.isJunk', '2026test / 2026test01', '都是占位 → 拦截', '通过'],
    ['S-03', 'studentno 边界', '3 位 / 4 位 / 20 位 / 21 位', '3 位拒、4 位过、20 位过、21 位拒', '通过'],
], widths=[0.8, 2.4, 3.5, 6.7, 1.6], size=7.8)

heading('7.3　测试代码与运行结果', 2)
para('测试代码位置：_tools/unittest/（run-tests.js + harness.js + format / validate / errors / studentno-boundary 四个 test 文件），'
     '不依赖任何 npm 包、不加载云 SDK；原有学号单测在 miniprogram-1/_tools/check-studentno.js。')
code_block([
    '$ node _tools/unittest/run-tests.js            # 新增纯函数单测',
    '  汇总：通过 98 / 98 条用例，失败 0；断言 265 条   → PASS',
    '$ node miniprogram-1/_tools/check-studentno.js  # 学号规则单测',
    '  43 / 43 断言  → PASS',
    '$ pwsh -File _tools/gwtest/run.ps1             # 云函数差分',
    '  用例总数 : 178   不一致 : 0   ✅ 重构前后完全一致',
    '$ pwsh -File _tools/check-all.ps1              # 静态门禁 5 项（含 DB schema 对账）',
    '  结果：PASS —— 全部检查通过（26 wxml / 741 class / 193 绑定 / 39 action / 74 js）',
    '$ node _tools/gwtest/routes.js                 # 路由声明（39 个 action）→ 全部通过',
    '$ node _tools/gwtest/ratelimit.js              # 限流：17 断言 / 8 组 → 全过',
    '$ node _tools/db-schema.js --check             # 11 个集合 / 索引 / 代码引用对账 → PASS',
    '$ node _tools/db-migrate-test.js               # 旧结构迁移 → 48 个动作响应 + 外呼逐字节一致',
    '$ node _tools/db-redesign-test.js              # 纯新代码路径断言 → 51 / 51 PASS',
])
para('（上表前 6 项为 2026-12-20 实跑结果，后 3 项为 2026-12-31 数据库重构后复跑；Node v24.21、PowerShell 7。第一轮新增单测曾 97/98，'
     '失败是测试自身把 GROUPS 的中文值当 group 键用，修正后 98/98，不是生产 bug。）')

heading('7.4　缺陷复盘', 2)
bullets([
    '学号判错：用户用教育邮箱认证时学号填 2026test 居然通过 → 增加 isJunk 占位拦截、长度 4–20、至少两位数字、'
    '邮箱账号名与学号交叉核对，并新增 43 条学号断言；',
    '管理端证件照点开一直转圈：控制台报 STORAGE_EXCEED_AUTHORITY（云存储默认只有创建者可读，管理员不是创建者）'
    ' → 云函数新增 adminFileUrl（管理员鉴权 + getTempFileURL），前端改走临时 URL；',
    '正式版提交被提示「wx.getFuzzyLocation 未正确配置在 app.json」：getLocation 与 getFuzzyLocation 在 '
    'requiredPrivateInfos 互斥 → 删除模糊定位调用（保留学校位置 / 默认城市兜底），并补齐 6 个已获批接口声明；',
    '附近抽屉「一划就弹顶」：bindtap 抢走 touch 事件、每帧 setData 卡顿 → 改为 WXS 的 touchend 判点击 + '
    '逐帧 translate3d，配合松手速度吸附与过界回弹。',
])

# ============================ 8 系统测试 ============================
heading('8　系统测试', 1)
heading('8.1　测试方法', 2, newpage=False)
para('以黑盒功能测试为主、白盒与自动化测试为辅[16]：功能测试在微信开发者工具 iOS 模拟器与体验版上进行；'
     '自动化侧用静态门禁保证「声明与引用对得上」，用单元测试保证纯函数，用差分测试保证 39 个 action 行为不回归；'
     '运行环境为微信云开发环境 cloud1-d6gsbkl7h65486073，小程序 v1.16.0（2026-12-31 上传，含数据库重构）。数据库重构后另以结构自检、'
     '迁移等价测试与纯新代码路径断言验证数据层改造。')

heading('8.2　测试执行与结果', 2)
caption('表 8-1　测试执行与结果', keep=True)
table(['测试类型', '范围 / 规模', '结果'], [
    ['静态门禁 check-all', '26 wxml / 741 static class / 193 事件绑定 / 39 action / 74 js', 'PASS'],
    ['单元测试（新增）', '98 用例 / 265 断言', '通过 98 / 98'],
    ['学号规则单测', '43 断言', '通过 43 / 43'],
    ['云函数差分', '178 用例；响应 + 订阅 / 邮件 / 外呼（落库快照 --db 可选）', '不一致 0'],
    ['数据库结构自检', '11 个集合；代码引用的集合均属 schema，无旧集合残留', 'PASS'],
    ['迁移等价测试', '旧结构（旧网关）→ 迁移 → 新网关：48 个动作响应 + 外呼', '逐字节一致'],
    ['新路径断言', '纯新代码路径（不经旧结构兜底）：51 条断言', '51 / 51 通过'],
    ['路由表冒烟', '39 个 action 的 auth / schema / 频控声明', '全部通过'],
    ['限流单测', '17 断言 / 8 组', '全部通过'],
    ['核心流程手工走查', '报名 → 满员成团 → 退出 → 取消 → 通知', '通过'],
    ['真云只读 / 写路径 e2e', '49 条只读 + 19 个断言点', '本次未复跑（见下）'],
], widths=[2.6, 10.6, 3.2], size=8.1)
para('未复跑项如实标注：real-cases.js 49 条只读回归与 e2e-a~d 19 个断言点依赖真云种子数据，'
     '本轮未跑；覆盖率工具未接入，因此不报「行覆盖率百分比」，新增单测只覆盖 4 个纯函数模块，'
     'actions 层由差分测试与手工走查覆盖。')

heading('8.3　系统级缺陷与修复', 2)
caption('表 8-2　系统级缺陷与修复', keep=True)
table(['缺陷', '根因', '修复 / 验证'], [
    ['并发报名超员', '先读后写不是原子的', '把校验与写入放进同一事务；DUP_JOIN 兜底'],
    ['定位授权被拒后全空', '只走精确定位 → 失败无兜底', '学校位置 → 默认城市降级；提示原因并给重试'],
    ['重复提交订单式重复', '按钮可连点', '服务端 DUP_JOIN + 频控；前端 loading mask'],
    ['通知丢失 / 被拒', '订阅消息需用户授权、有次数上限', 'requestSubscribeMessage 拒绝不阻断；订阅量扣减与 43101 清 0'],
], widths=[2.7, 4.7, 9.0], size=8.2)

rich([('8.4　测试结论　', True), ('本轮 178 条差分用例 0 不一致、98 条新增单元测试全过、静态门禁 5 项全过、核心流程手工走查通过；'
     '系统在课程演示规模下运行稳定，主路径（浏览 → 认证 → 发布 → 报名 → 成团 → 通知）闭环完整。'
     '数据库再设计的迁移等价与 schema 对账同样通过；缺口：真云 e2e 与真云迁移未执行、无覆盖率统计、无并发压测——后续可补。', False)], indent=False)

# ============================ 9 总结 ============================
heading('9　总结', 1)
para('「青春有局」是一个从需求调研到上线准备的完整小项目：16 个页面、39 个云函数 action、11 个云数据库集合，'
     '做过问卷调查、用例 / 活动图 / 4+1 视图、详细设计、数据模型、单元测试与差分测试，也踩过定位隐私接口、'
     '小程序审核与主体资质的坑。')
para('最大的三点收获：')
bullets([
    '把「能跑」做成「可信」：静态门禁、差分测试、单元测试层层兜底，改完之后知道没有把旧行为改坏；',
    '合规是工程的一部分：隐私接口要一项项申请并和 app.json、用户隐私保护指引保持一致，任何一处漏了都过不了审核；'
    '个人主体不能做「社交-笔记」类目（UGC），这一课让我们意识到主体资质同样是系统设计约束；',
    'AI 是加速器而不是替身：它出一版、我们看截图、提问题、它再改——每一轮都要人判断「这样对不对、好不好」。',
])
para('后续展望：完成企业主体注册 / 主体变更后重新提交审核上线；再考虑信誉积分、跨校组局、违规举报、发布前审核等尚未实现的拓展项'
     '（不写进现有功能）。')

# ============================ 参考文献 ============================
heading('参考文献', 1)
for _r in [
    '[1] 卢勇, 李潜, 孙娜, 等. 人机交互技术[M]. 北京: 清华大学出版社, 2024.',
    '[2] SUN N, LU Y, CAO Y. Career age-aware scientific collaborator recommendation in scholarly big data[J]. IEEE Access, 2019, 7: 136036-136045. DOI:10.1109/ACCESS.2019.2941022.',
    '[3] WANG Y, SUN N, WANG C, et al. Online education recommendation algorithm based on relationship aware heterogeneous graph neural network[C]//Cognitive Computing – ICCC 2025. Cham: Springer, 2026: 36-48. DOI:10.1007/978-3-032-06310-6_3.',
    '[4] ZHAO L, FENG Z, SUN N, et al. ENER: Named entity recognition model for ethnic ancient books based on entity boundary detection[C]//Cognitive Computing – ICCC 2023. Cham: Springer, 2024: 47-59. DOI:10.1007/978-3-031-51671-9_4.',
    '[5] LU Y, SUN N. An effective task scheduling algorithm based on dynamic energy management and efficient resource utilization in green cloud computing environment[J]. Cluster Computing, 2019, 22(Suppl 1): 513-520. DOI:10.1007/s10586-017-1272-y.',
    '[6] SUN N, LI H. Super resolution reconstruction of images based on interpolation and full convolutional neural network and application in medical fields[J]. IEEE Access, 2019, 7: 186470-186479. DOI:10.1109/ACCESS.2019.2960828.',
    '[7] 张海藩, 牟永敏. 软件工程导论[M]. 6版. 北京: 清华大学出版社, 2013.',
    '[8] 普莱斯曼 R S, 马克西姆 B R. 软件工程: 实践者的研究方法[M]. 郑人杰, 马素霞, 等译. 8版. 北京: 机械工业出版社, 2016.',
    '[9] 邵维忠, 杨芙清. 面向对象的分析与设计[M]. 北京: 清华大学出版社, 2013.',
    '[10] KRÜCHTEN P B. The 4+1 view model of architecture[J]. IEEE Software, 1995, 12(6): 42-50. DOI:10.1109/52.469759.',
    '[11] 王珊, 萨师煊. 数据库系统概论[M]. 5版. 北京: 高等教育出版社, 2014.',
    '[12] CHEN P P. The entity-relationship model—toward a unified view of data[J]. ACM Transactions on Database Systems, 1976, 1(1): 9-36. DOI:10.1145/320434.320440.',
    '[13] 周文洁. 微信小程序开发零基础入门[M]. 2版. 北京: 清华大学出版社, 2023.',
    '[14] 董益宏, 姜雪, 钱家如, 等. 基于大语言模型智能体的代码生成综述[J]. 软件学报, 2026, 37(8): 3089-3115. DOI:10.13328/j.cnki.jos.007593.',
    '[15] ZIEGLER A, KALLIAMVAKOU E, LI X A, et al. Measuring GitHub Copilot\'s impact on productivity[J]. Communications of the ACM, 2024, 67(3): 54-63. DOI:10.1145/3633453.',
    '[16] 单锦辉, 姜瑛, 孙萍. 软件测试研究进展[J]. 北京大学学报(自然科学版), 2005, 41(1): 134-145. DOI:10.3321/j.issn:0479-8023.2005.01.020.',
    '[17] 全国信息与文献标准化技术委员会. 学术论文编写规则: GB/T 7713.2—2022[S]. 北京: 中国标准出版社, 2022.',
    '[18] 全国信息与文献标准化技术委员会. 信息与文献 参考文献著录规则: GB/T 7714—2015[S]. 北京: 中国标准出版社, 2015.',
]:
    _p = doc.add_paragraph()
    _r1 = _p.add_run(_r); _cn(_r1, '宋体', 10.5, False, BLACK)
    _p.paragraph_format.left_indent = Pt(24)
    _p.paragraph_format.first_line_indent = Pt(-24)
    _p.paragraph_format.line_spacing = 1.3
    _p.paragraph_format.space_after = Pt(3)
para('注：正文引用采用 GB/T 7714—2015 顺序编码制（上标方括号序号）；报告结构、摘要与关键词、图表与参考文献著录格式参照 GB/T 7713.2—2022《学术论文编写规则》[17-18]。', 10.5, after=4)

# ============================ 附录 ============================
heading('附录 A　代码仓库与交付清单', 1)
caption('表 A-1　代码仓库与交付清单', keep=True)
table(['项', '内容'], [
    ['Git 仓库（public）', 'https://github.com/Faded-Yang/qingchun-youju （master 分支）'],
    ['小程序工程', 'miniprogram-1/（微信开发者工具导入这个目录；AppID wxeabbdc7f0a798380）'],
    ['云函数', 'miniprogram-1/cloudfunctions/gateway/（单入口 39 action）'],
    ['源码压缩包', '青春有局-项目源码与文档.zip（含小程序工程、云函数、docs 与报告；_dist/）'],
    ['文档目录', 'docs/report/第7-13题/、docs/report/ 与 汇报分包/（需求调查报告、DATABASE、INTERFACE、TESTCASES、USECASES 等）'],
    ['可复现脚本', '_tools/gen-report-pdf.py（本报告）、render-assignment-figs.py（图6-8）、gwtest/、unittest/'],
    ['版本', 'v1.16.0（2026-12-31 已上传体验版；真云迁移 51 项完成；正式版仍受个人主体类目限制，待主体变更后重新提交审核）'],
], widths=[2.8, 13.6], size=8.6)
para('报告内所有数字均来自仓库脚本的实跑输出，未手工编造；详细版（Markdown）见 docs/report/第7-13题/。')
para('小组成员：韩春晓、张颖、沈绍涵、廖袁琳　　2026 年 12 月', size=10, bold=True)

doc.save(OUT_DOCX)
print('SAVED', OUT_DOCX)
print('PAGE_MAP_ENTRIES', len(PAGE_MAP))
