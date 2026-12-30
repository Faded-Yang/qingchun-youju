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
    ('1', '项目概述'), ('2', '需求分析'), ('3', '体系结构设计'), ('4', '系统界面实现'),
    ('5', '详细设计'), ('6', '数据模型分析'), ('7', '单元测试'), ('8', '系统测试'),
    ('9', '总结'), ('附录 A', '代码仓库与交付清单'),
]
try:
    PAGE_MAP = json.load(open(os.path.join(BASE, '_tools', '_toc_pages.json'), encoding='utf-8'))
except Exception:
    PAGE_MAP = {}

DARK = RGBColor(0x1F, 0x2A, 0x44)
ACCENT = RGBColor(0x3A, 0x38, 0x9E)
GREY = RGBColor(0x59, 0x5A, 0x63)

doc = Document()

# ---------- 默认样式 ----------
st = doc.styles['Normal']
st.font.name = '宋体'
st.font.size = Pt(10.5)
st.element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
st.paragraph_format.line_spacing = 1.38
st.paragraph_format.space_after = Pt(3)

sec0 = doc.sections[0]
sec0.page_width, sec0.page_height = Cm(21), Cm(29.7)
sec0.top_margin = Cm(2.2); sec0.bottom_margin = Cm(2.0)
sec0.left_margin = Cm(2.3); sec0.right_margin = Cm(2.3)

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
        _cn(r, '黑体', size or 20, True, DARK)
        h.paragraph_format.space_before = Pt(before if before is not None else (6 if gap else 0))
        h.paragraph_format.space_after = Pt(after if after is not None else 10)
    elif level == 2:
        _cn(r, '黑体', size or 13.5, True, DARK)
        h.paragraph_format.space_before = Pt(before if before is not None else 10)
        h.paragraph_format.space_after = Pt(after if after is not None else 4)
    else:
        _cn(r, '黑体', size or 11.5, True, ACCENT)
        h.paragraph_format.space_before = Pt(before if before is not None else 6)
        h.paragraph_format.space_after = Pt(after if after is not None else 2)
    return h

def para(text='', size=10.5, bold=False, align=None, indent=True, after=3, before=0, color=None, italic=False):
    gap = _take_gap()
    p = doc.add_paragraph()
    if text:
        r = p.add_run(text)
        _cn(r, '宋体', size, bold, color)
        r.italic = italic
    if align == 'center': p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if indent: p.paragraph_format.first_line_indent = Pt(size * 2)
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.space_before = Pt(before if before else (6 if gap else 0))
    return p

def rich(parts, size=10.5, indent=True, after=3):
    """parts: list of (text, bold) tuples"""
    gap = _take_gap()
    p = doc.add_paragraph()
    for txt, b in parts:
        r = p.add_run(txt); _cn(r, '宋体', size, b)
    if indent: p.paragraph_format.first_line_indent = Pt(size * 2)
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.space_before = Pt(6 if gap else 0)
    return p

def bullets(items, size=10.5, after=2):
    gap = _take_gap()
    for bi, it in enumerate(items):
        p = doc.add_paragraph()
        r = p.add_run('· ' + it); _cn(r, '宋体', size)
        p.paragraph_format.left_indent = Pt(14)
        p.paragraph_format.first_line_indent = Pt(-9)
        p.paragraph_format.space_after = Pt(after)
        if bi == 0 and gap: p.paragraph_format.space_before = Pt(6)

def caption(text, size=9):
    gap = _take_gap()
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(text); _cn(r, '宋体', size, False, GREY)
    p.paragraph_format.space_after = Pt(8)
    if gap: p.paragraph_format.space_before = Pt(4)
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

def table(headers, rows, widths=None, size=8.8, header_size=None, first_col_left=True, keep_together=False):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    hdr = t.rows[0].cells
    for i, htxt in enumerate(headers):
        hdr[i].text = ''
        p = hdr[i].paragraphs[0]; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(str(htxt)); _cn(r, '黑体', header_size or size, True, RGBColor(0xFF, 0xFF, 0xFF))
        p.paragraph_format.space_after = Pt(0); p.paragraph_format.line_spacing = 1.05
        _shade(hdr[i], '2E3A59')
    for row in rows:
        cells = t.add_row().cells
        for i, c in enumerate(row):
            cells[i].text = ''
            p = cells[i].paragraphs[0]
            if not (i == 0 and first_col_left and len(str(c)) > 6):
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER if i > 0 else WD_ALIGN_PARAGRAPH.LEFT
            r = p.add_run(str(c)); _cn(r, '宋体', size)
            p.paragraph_format.space_after = Pt(0); p.paragraph_format.line_spacing = 1.08
        if len(t.rows) % 2 == 0:
            for c in cells: _shade(c, 'F4F5FA')
    if widths:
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
    set_cell_margins(t)
    _GAP[0] = True
    return t

def figure(path, width_cm, cap=None):
    gap = _take_gap()
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(6 if gap else 4); p.paragraph_format.space_after = Pt(2)
    p.add_run().add_picture(path, width=Cm(width_cm))
    if cap: caption(cap)

def code_block(lines, size=8.0):
    if isinstance(lines, str): lines = lines.split('\n')
    t = doc.add_table(rows=1, cols=1); t.style = 'Table Grid'; t.alignment = WD_TABLE_ALIGNMENT.CENTER; t.autofit = False
    cell = t.rows[0].cells[0]; cell.width = Cm(16.4); _shade(cell, 'F5F6FA')
    cell.text = ''
    first = True
    for ln in lines:
        p = cell.paragraphs[0] if first else cell.add_paragraph()
        first = False
        r = p.add_run(ln if ln else ' ')
        r.font.name = 'Consolas'; r._element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
        r.font.size = Pt(size); r.font.color.rgb = RGBColor(0x22, 0x25, 0x30)
        p.paragraph_format.space_after = Pt(0); p.paragraph_format.line_spacing = 1.0
    set_cell_margins(t, 60, 60, 100, 100)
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
    hdr = sec0.header.paragraphs[0]
    hdr.text = ''
    r = hdr.add_run('青春有局 · 校园组局小程序　|　软件工程导论 小组项目报告')
    _cn(r, '宋体', 8.5, False, GREY)
    hdr.alignment = WD_ALIGN_PARAGRAPH.LEFT
    _para_border(hdr)
    ftr = sec0.footer.paragraphs[0]
    ftr.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = ftr.add_run('— '); _cn(r, '宋体', 9, False, GREY)
    fr = add_field(ftr, 'PAGE'); _cn(fr, '宋体', 9, False, GREY)
    r = ftr.add_run(' —'); _cn(r, '宋体', 9, False, GREY)


setup_hf()

# ============================ 封面 ============================
for _ in range(5):
    doc.add_paragraph()
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('软件工程导论 · 小组项目报告'); _cn(r, '黑体', 14, False, GREY)

p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(26)
r = p.add_run('青春有局'); _cn(r, '黑体', 44, True, DARK)

p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('—— 校园组局小程序的设计与实现'); _cn(r, '黑体', 18, False, ACCENT)

p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(6)
r = p.add_run('微信小程序 · 微信云开发 · 39 个云函数 action · 16 个页面'); _cn(r, '宋体', 10.5, False, GREY)

for _ in range(4):
    doc.add_paragraph()

info = [
    ('小组成员', '韩春晓　张颖　沈绍涵　廖袁琳'),
    ('项目地址', 'https://github.com/Faded-Yang/qingchun-youju'),
    ('项目版本', 'v1.15.20'),
    ('完成日期', '2026 年 12 月'),
]
t = doc.add_table(rows=0, cols=2); t.alignment = WD_TABLE_ALIGNMENT.CENTER
for k, v in info:
    cells = t.add_row().cells
    cells[0].width = Cm(3.0); cells[1].width = Cm(10.5)
    p0 = cells[0].paragraphs[0]; p0.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r0 = p0.add_run(k + '　'); _cn(r0, '黑体', 10.5, True, DARK)
    p1 = cells[1].paragraphs[0]
    r1 = p1.add_run(v); _cn(r1, '宋体', 10.5)

doc.add_page_break()

# ============================ 目录 ============================
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('目　　录'); _cn(r, '黑体', 22, True, DARK)
p.paragraph_format.space_after = Pt(20)

for num, title in TOC:
    pg = PAGE_MAP.get(num, '—')
    pp = doc.add_paragraph()
    pp.paragraph_format.tab_stops.add_tab_stop(Cm(16.3), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
    pp.paragraph_format.space_after = Pt(9)
    rr = pp.add_run('%s　%s' % (num, title)); _cn(rr, '黑体', 12.5, False, DARK)
    rr2 = pp.add_run('\t' + str(pg)); _cn(rr2, '宋体', 11, False, GREY)

doc.add_paragraph()
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
r = p.add_run('（完整正文见后；图表编号按章编排）'); _cn(r, '宋体', 9, False, GREY)

# ============================ 1 项目概述 ============================
heading('1　项目概述', 1)
heading('1.1　项目背景', 2, newpage=False)
para('在大学校园里，「想打一场羽毛球却凑不齐人」「想玩剧本杀但室友都没兴趣」是高频场景。这类需求单次价值不高、'
     '决策周期短，但对「人是否合适、是否值得信任」很敏感。现有的微信群、校园墙、朋友圈渠道要么触达不稳定，'
     '要么没有身份约束——谁都可以说自己是大二学生。')
para('「青春有局」是一个面向在校大学生的校园线下活动组局微信小程序：学生完成校园身份认证后，可以发布、浏览、'
     '报名线下活动（打球运动、剧本杀、密室逃脱、电竞开黑、约饭探店、学习组队等），满员自动成团并发送通知，'
     '也可以在组局内聊天、在地图上查看附近的活动。')
para('产品红线（写进了认证备注与隐私指引）：不提供支付、交易和抽成，费用由参与者线下自行结算；不做商家入驻与商品销售；'
     '用户身份信息仅用于同校展示与核验，不对外提供。')

heading('1.2　主要功能', 2)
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
para('采用微信原生小程序（WXML / WXSS / JavaScript）加微信云开发：前端不引入第三方框架；云端只有一个单入口云函数 '
     'gateway（39 个 action，router 声明式路由 + middleware 管道），数据在云数据库 10 个集合与云存储 2 个目录中；'
     '外部依赖为高德 Web 服务（地理编码 / 逆地理）、QQ 邮箱 SMTP（教育邮箱验证码）与微信订阅消息。')
table(['维度', '规模 / 选型'], [
    ['页面', '16 个（首页、附近、圈子、我的、发布、选点、详情、认证、消息、管理端等）'],
    ['组件 / 服务', '7 个复用块 + 2 个基础组件；6 个领域服务（activity / user / admin / chat / geo / message）'],
    ['云函数', '单入口 gateway：39 个 action；middleware：logger → ratelimit → auth → validate'],
    ['数据', '云数据库 10 个集合；云存储 verify/、avatar/；无自建服务器'],
    ['代码量', '小程序端约 1.1 万行 + 云函数约 3 千行；当前版本 v1.15.20'],
    ['质量保障', '静态门禁 5 项 · 单元测试 98 新增 + 43 断言 · 差分测试 178 用例 · 路由 / 限流单测'],
], widths=[2.6, 13.6], size=9)

heading('1.4　报告结构', 2)
para('全文共 9 章 + 1 个附录，每章对应一组材料：')
table(['章', '内容', '对应材料'], [
    ['2 需求分析', '用例图与 4 个用例规约、活动图、MoSCoW 优先级', '图 2-1、2-2；表 2-1；需求调查报告'],
    ['3 体系结构设计', '4+1 视图：逻辑 / 开发 / 物理 / 运行', '图 3-1 ~ 3-4'],
    ['4 系统界面实现', '设计系统、设计原则、界面截图、AI 迭代', '截图 12 张；图 4-13 / 4-14'],
    ['5 详细设计', '典型模块：报名成团（状态 / 事务 / 错误码 / 代码）', '图 3-4、2-2；代码'],
    ['6 数据模型分析', 'E-R 图、类图、表设计、范式与冗余', '图 6-1、6-2；表 6-1 ~ 6-4'],
    ['7 单元测试', '98 新增用例 + 43 学号断言 + 178 差分', '_tools/unittest/、gwtest/'],
    ['8 系统测试', '测试执行与结果、缺陷与修复', '—'],
    ['9 总结 / 附录', '收获与展望；Git 仓库与交付清单', '—'],
], widths=[2.5, 7.6, 6.3], size=8.2)

# ============================ 2 需求分析 ============================
heading('2　需求分析', 1)
heading('2.1　用例模型', 2, newpage=False)
para('系统有三类主要参与者：访客（未认证，只能浏览）、认证学生（可发布、报名、退出、聊天）与管理员（审核认证、'
     '下架组局、禁言）。发起者是认证学生中的一种角色，而不是独立的参与者，图中用「取消组局」「查看报名者」'
     '等用例体现。完整的用例图见 图 2-1。')
figure(os.path.join(FIG, '图1-用例图-v2.png'), 14.8, '图 2-1　青春有局用例图')
heading('2.1.1　核心用例详述', 3)
para('把图中四个核心用例展开成用例规约：发布组局、报名参加组局、接收通知，以及管理员的下架违规组局。每条写清业务目标、执行者、前置条件、基本流 / 扩展流、后置条件与可靠性需求。', after=2)
UC_W = [2.2, 14.2]
table(['项', '内容'], [
    ['用例名', '发布组局'],
    ['业务目标', '认证学生发布校园活动组局信息，通过校园身份校验后上架，让其他同学可以报名参与。'],
    ['执行者', '认证学生'],
    ['前置条件', '已登录并完成校园身份认证（路由声明 auth: verified，未认证会被拦截并提示先认证）。'],
    ['基本交互动作', '1. 认证学生在发布页填写玩法类型、标题、说明、时间、地点、人数与费用方式，提交发布；\n2. 云函数校验登录态与字段（标题、时间、人数上限、位置坐标等），坐标缺失时服务端尽力地理编码；\n3. 校验通过，写入 activities 集合并递增学校计数，组局状态为 recruiting（招募中），出现在广场与「我的组局」。'],
    ['扩展交互动作', '2a. 未登录 / 未认证 → 中止并提示先完成校园认证；\n2b. 字段缺失或人数、时间越界 → 校验失败，提示具体错误项（BAD_PARAM）；\n2c. 高德地理编码失败 → 不阻断发布，组局以无坐标保存，仍可按文字地点查看。'],
    ['后置条件', '发布成功：组局状态为招募中，可在广场、附近与「我的组局」看到；校验失败：不生成组局。'],
    ['可靠性需求', '写接口有频控；字段与权限双重校验，失败不落库；地理编码失败不阻断主流程。'],
], widths=UC_W, size=8.2, keep_together=True)
table(['项', '内容'], [
    ['用例名', '报名参加组局'],
    ['业务目标', '认证学生对感兴趣的组局报名；系统校验名额与身份，报名成功并在满员时自动成团、发送通知。'],
    ['执行者', '认证学生'],
    ['前置条件', '已完成校园认证；组局为招募中、未过开始时间、不是自己发起、且本人尚未报名。'],
    ['基本交互动作', '1. 认证学生在组局详情页点击「报名」，可同时授权一次性订阅消息；\n2. 云函数开启事务，读取组局并依次校验：存在性、可见范围、状态、是否本人、开始时间、是否重复、剩余名额；\n3. 校验通过，把报名者快照追加到 participants，更新 count 与 updatedAt；\n4. 若 count 达到 needNum，状态置为 matched（已成团）并记录 matchedAt，给发起人与参与者发成团通知。'],
    ['扩展交互动作', '2a. 组局不存在 → NOT_FOUND；2b. 仅本校可见而用户不符 → LOCKED；\n2c. 状态不是招募中 → ACT_CLOSED；2d. 报名自己的局 → OWN_ACT；\n2e. 已过开始时间 → ACT_STARTED；2f. 重复报名 → DUP_JOIN；\n2g. 未认证 → NOT_VERIFIED，引导去认证。'],
    ['后置条件', '报名成功：用户出现在 participants 中，名额减少一人；满员则成团并通知。失败：不写入任何数据。'],
    ['可靠性需求', '并发报名在事务中串行落库，以库内 count 为唯一口径，防止超卖；状态与通知只触发一次。'],
], widths=UC_W, size=8.2, keep_together=True)
table(['项', '内容'], [
    ['用例名', '接收通知'],
    ['业务目标', '用户接收组局相关通知（有人报名、成团、取消、被下架），并可在授权后收到微信订阅消息。'],
    ['执行者', '认证学生（发起人与参与者）'],
    ['前置条件', '用户已登录小程序；已发生过组局状态变更事件。'],
    ['基本交互动作', '1. 组局发生变更（报名、成团、退出、取消、被下架）时，系统向相关用户写入 messages 站内消息；\n2. 用户打开「消息」页查看列表与未读数，点击可跳转到对应组局；\n3. 用户在报名 / 发布时授权订阅消息，成团等关键事件同时下发微信订阅消息。'],
    ['扩展交互动作', '2a. 用户未授权订阅消息 → 仅保留站内消息，不影响报名与成团；\n2b. 通知已读 → 调用 readMessages 标记已读并更新未读角标。'],
    ['后置条件', '通知存入消息列表；订阅成功的用户在关键事件发生时收到微信推送。'],
    ['可靠性需求', '通知与业务状态变更一致；通知发送失败不阻断报名、成团等主流程。'],
], widths=UC_W, size=8.2, keep_together=True)
table(['项', '内容'], [
    ['用例名', '下架违规组局'],
    ['业务目标', '管理员巡查平台组局，对违规或虚假组局执行下架，并通知发起人与已报名参与者。'],
    ['执行者', '管理员'],
    ['前置条件', '管理员已通过管理口令激活管理员身份（adminActivate）；存在违规组局。'],
    ['基本交互动作', '1. 管理员在「组局管理」页按状态查看平台全部组局，必要时查看认证材料与聊天留痕；\n2. 管理员核对内容，填写下架原因并提交下架；\n3. 系统把组局状态改为 cancelled，记录 cancelledBy=admin、原因与时间；\n4. 系统给发起人和全部已报名参与者发送「组局被下架」站内通知。'],
    ['扩展交互动作', '2a. 组局已是 cancelled → 直接返回成功，不重复发送通知（幂等）；\n2b. 组局不存在 → 提示 NOT_FOUND；\n2c. 未填原因 → 默认「违反社区规范」。'],
    ['后置条件', '违规组局下架、不可再报名；相关用户收到通知；其余组局不受影响。'],
    ['可靠性需求', '下架仅管理员可执行（auth: admin），原因与操作人留痕可追溯；重复下架幂等。'],
], widths=UC_W, size=8.2, keep_together=True)
para('核心用例是「报名参加组局」，它的 7 条备选流都对应真实错误码：', after=2)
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
para('下图是「报名 → 满员成团」的活动图。流程覆盖了报名、重复报名、满员、退出后重新开放、取消等分支；'
     '它同时是第 5 章详细设计与第 8 章系统测试的主线。图中后半段补出了参与者退出、名额重新开放与组局自动取消的完整分支，'
     '并给出「多人同时报名 / 退出」的并发约定：请求在事务中串行落库、以库内 count 为唯一口径、状态回退与通知只触发一次。')
figure(os.path.join(FIG, '图2-报名成团活动图-v2.png'), 9.8, '图 2-2　报名成团与退出重开活动图')

heading('2.3　需求优先级（问卷验证）', 2)
para('团队用一份 24 题的问卷（回收 15 份有效答卷）验证了需求。几个关键结论：')
bullets([
    '需求真实且高频：80% 的同学每学期至少 3 次「想活动但找不到人」；',
    '三个主要痛点：不知道身边谁感兴趣 80%、不好意思开口 66.7%、和不熟的同学一起尴尬 66.7%；',
    '功能重要性排序（5 分制）：时间筛选 3.93 ≈ 实名认证 3.87 ≈ 距离排序 3.73 > 报名通知 3.53；',
    '73.3% 支持校园实名，93.3% 会先核实发起人可信度 —— 支撑了「实名 + 管理员审核 + 成员学校展示」的设计。',
])
para('优先级用「影响 × 成本」四象限与 MoSCoW 归类：登录注册、组局发布与浏览、报名与取消报名、消息通知归为 Must'
     '（跑通「发布—报名—成团」的最小集合）；我的组局管理、组局分享、管理员用户管理、管理员下架违规组局归为 Should（已实现），'
     '违规举报、发布前审核列为 Should 但未实现；信誉积分、跨校组局归为 Could（未实现）；后台数据统计只做了管理端概览，也归为 Could。')
caption('表 2-1　需求优先级分析表（MoSCoW）')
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
para('本章用 4+1 视图描述系统：逻辑视图讲「分几层、依赖怎么走」，开发视图讲「代码怎么组织、如何构建与测试」，'
     '物理视图讲「部署在哪些节点、依赖哪些外部服务」，运行视图讲「一次报名请求在运行期怎么走」。')

heading('3.1　逻辑视图', 2, newpage=False)
figure(os.path.join(FIG, '图3-逻辑视图.png'), 15.5, '图 3-1　逻辑视图')
para('系统是严格单向分层：pages → blocks / components → services → utils/api.js → 云函数 gateway → router → '
     'actions → lib。页面只能调用 services，不能直接调 utils/api.js，更不能直接调云函数。')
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
figure(os.path.join(FIG2, '图6-开发视图.png'), 16.4, '图 3-2　开发视图')
para('代码按「小程序端 / 云函数 / 工程化」三块组织；工程上把重复的事都交给了脚本：设计令牌由 gen-tokens.js 生成，'
     '接口文档由 gen-report.js 从 router.js 自动生成，静态门禁 check-all.ps1 跑 5 项检查，云函数差分测试 gwtest 有 178 个用例。')
table(['工程设施', '做什么 / 结果'], [
    ['设计令牌单一来源', '_tools/gen-tokens.js → styles/tokens.wxss（颜色 / 字号 / 间距 / 圆角）'],
    ['静态门禁 5 项', 'class 定义、wx:if 邻接、WXML 绑定与组件路径、services↔actions 对账、学号单测 + node --check'],
    ['差分测试 178 用例', '_tools/gwtest/：与重构前冻结副本逐字节比对「响应 + 落库 + 外呼」，0 不一致'],
    ['接口文档自动生成', '_tools/gen-report.js → INTERFACE.md（39 个 action，禁止手抄）'],
    ['版本管理', 'Git（github.com/Faded-Yang/qingchun-youju）；凭据放 config.local.js 并 gitignore'],
], widths=[3.2, 13.0], size=8.6)

heading('3.3　物理视图', 2)
figure(os.path.join(FIG, '图4-物理视图.png'), 13.5, '图 3-3　物理视图')
para('所有服务托管在微信云开发，无自建服务器：微信客户端 → 云函数 gateway（Node.js 运行时）→ 云数据库 10 个集合、'
     '云存储 2 个目录；外部依赖 3 个（QQ 邮箱 SMTP、高德 Web 服务、微信订阅消息），全部做了失败降级——'
     '高德不可用时发布退回「仅文本地点」，SMTP 未配置时隐藏邮箱入口，订阅消息失败不阻断报名主流程。')

heading('3.4　运行视图', 2)
figure(os.path.join(FIG, '图5-运行视图-报名时序.png'), 15.2, '图 3-4　运行视图：报名成团时序')
para('运行期的一次报名（也是本系统最典型、分支最多的一条流程）：')
bullets([
    '用户点「报名」→ services/activity.js 的 joinActivity → utils/api.js 的 call(\'join\', { id })；',
    'wx.cloud.callFunction({ name: \'gateway\' }) 到达云函数 index.js，依次经过 logger → ratelimit → auth → validate；',
    'router.js 按 action 的声明查 auth 档位、schema、频控后分发到 actions/activity.js 的 join；',
    'join 在数据库事务中校验并写入 participants 与 count；满员时把 status 置为 matched 并通知全员；',
    '统一响应信封 { ok, code, msg, data } 回到页面，按钮变成「已报名 / 退出」。',
])
para('运行期关注点：并发与名额靠数据库事务保证不超卖；重复报名返回 DUP_JOIN；高频调用被 ratelimit 拦成 TOO_FAST；'
     '39 个 action 合一个云函数减少冷启动；定位隐私接口 6 项与 requiredPrivateInfos 逐项一致。')

heading('3.5　视图一致性', 2)
bullets([
    '逻辑视图的 16 个页面 = app.json 的 pages 长度 = 开发视图 pages/ 的规模；',
    '逻辑视图 39 个 action = router.js 声明 = INTERFACE.md 的标题；',
    '物理视图 10 个集合 = DATABASE.md；运行视图的时序与 actions/activity.js 的实际分支、错误码逐一对得上。',
])

# ============================ 4 系统界面实现 ============================
heading('4　系统界面实现', 1)
heading('4.1　设计系统', 2, newpage=False)
para('界面没有用 Axure / 墨刀做静态线框，而是直接用 WXML + WXSS 写成可运行的高保真原型——这就是最终上线的小程序。'
     '样式来自一套设计令牌（design tokens）：')
table(['维度', '规则'], [
    ['设计语言', 'iOS 系：平面 + 大圆角 + 细分割线，靠层级与留白，不用重阴影和渐变'],
    ['颜色', '主色 #5856D6；背景 #F2F2F7（深色 #000000）；三级文字灰阶；状态色只做点缀'],
    ['字号', '5 级：title / headline / subhead / footnote / caption；行高与字号成对定义'],
    ['间距 / 圆角', '8pt 栅格（4 / 8 / 12 / 16 / 20）；卡片 16、按钮 12、标签 8、胶囊全圆'],
    ['深色模式', 'theme.json + CSS 变量；token 层不写死颜色'],
    ['图标', '统一 i-* 类（mask-image 矢量图标，24×24 网格）'],
], widths=[2.6, 13.6], size=8.6)

heading('4.2　设计原则与界面做法', 2)
table(['原则', '本项目的具体做法'], [
    ['一致性', '同一套 token；列表行统一「图标 + 主文 + 副文 + chevron」；主按钮只有一种样式'],
    ['层级与主次', '首页头区压缩为两行（搜索 + 铃铛）；分类标签用纯文字 chips；全页只有一个主 CTA'],
    ['就近原则（拇指热区）', '主操作固定在底部：发布 FAB、详情底栏、选点页「就用这里」；危险操作用红色文字按钮右置'],
    ['状态可见', '未认证有引导条；报名后变「已报名 / 退出」；满员显示「已成团」；空态给「发起组局」'],
    ['容错与恢复', '附近页定位失败给「原因 + 重试」；选点可拖地图；管理端先看认证资料再决定'],
    ['减少认知负担', '发布表单拆五段；地点从手打地址改为地图选点（中心图钉，拖到哪就是哪）'],
    ['反馈与动效', '附近抽屉跟手拖动（WXS 逐帧 translate3d），松手按速度吸附，过界回弹'],
    ['可达性', '最小可点区 44×44pt；正文对比度 ≥ 4.5:1；状态不只靠颜色，另有文字标签'],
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
        rr = pc.add_run('图 4-%d　%s' % (i + 1, cap)); _cn(rr, '宋体', 8.0, False, GREY)
    for row in t.rows:
        for cell in row.cells: cell.width = Cm(5.4)
    set_cell_margins(t, 20, 20, 20, 20)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)

shot_grid(shots)

heading('4.4　AI 辅助设计的迭代过程', 2)
para('界面是「AI 生成初版 + 人判断与验收」一轮一轮改出来的。每个阶段都对应一个能被截图验证的现象：')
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
para('以「报名成团」为例，从详情页的一次点击，一路写到云数据库文档的字段变化与通知副作用。'
     '路径约定：pages/、services/、utils/ 相对 miniprogram-1/；actions/、lib/、middleware/、router.js 相对 '
     'miniprogram-1/cloudfunctions/gateway/。')

heading('5.1　模块边界与职责', 2, newpage=False)
table(['模块', '文件', '职责'], [
    ['详情页', 'pages/detail/detail.js', '预检认证状态、征求订阅授权、loading、toast / modal 反馈'],
    ['领域服务', 'services/activity.js', '封装 joinActivity({ id, subs }) → api.call(‘join’, …)'],
    ['唯一出口', 'utils/api.js', 'wx.cloud.callFunction 与统一响应信封解包'],
    ['鉴权等', 'middleware/*', 'logger → ratelimit → auth(verified) → validate'],
    ['路由声明', 'router.js', 'join 的 auth 档位 verified、schema、频控档'],
    ['业务逻辑', 'actions/activity.js#join', '事务内校验、写 participants / count / status、发通知'],
    ['基础设施', 'lib/db.js、lib/notify.js', 'startTransaction / addMessage / sendSub'],
], widths=[2.0, 4.5, 9.7], size=8.4)

heading('5.2　状态模型', 2)
para('activities.status 只有三个被写入的取值：recruiting（招募中）→ matched（满员成团）→ cancelled（已取消）。'
     '「已开始 / 已结束」是派生出来的视觉状态（按 startTime 与当前时间比较），不写库。')
table(['状态', '进入条件', '可执行的用户操作'], [
    ['recruiting', '发布成功（count = 0）；或 matched 后有人退出（count < needNum）', '报名 / 退出 / 取消（发起者）'],
    ['matched', 'count ≥ needNum（报名后立即判断）', '查看成员 / 退出（退出则回 recruiting）/ 取消'],
    ['cancelled', '发起者在详情页点「取消组局」', '只读（显示已取消）'],
], widths=[1.8, 7.6, 6.8], size=8.4)
para('报名状态由 (participants 中是否有该 openid) 派生：未报名 → 已报名 → 可退出；重复报名由 DUP_JOIN 拦截。')

heading('5.3　关键算法与事务', 2)
para('join 的校验顺序本身就是契约——同时有两个问题时报哪个错由顺序决定，差分测试会钉死它：')
bullets([
    'NOT_FOUND（组局不存在）→ LOCKED（仅本校可见）→ ACT_CLOSED（状态非 recruiting）→ OWN_ACT（不能报自己的局）'
    '→ ACT_STARTED（已过开始时间）→ DUP_JOIN（重复报名）；',
    '以上全过后：participants = participants ∪ {openid, nick, avatar, school, joinedAt}；count = 长度；'
    'matched = count ≥ needNum；',
    '整个「读 → 判 → 写」放在 db.startTransaction() 的同一个事务里：先 get 文档，再 update，最后 commit；'
    '任何异常 rollback 并原样抛出；',
    '事务提交后才发通知（尽力而为，不阻断主流程）：未满员 → 报名者「报名成功」订阅 + 发起者「有人报名」站内信；'
    '满员 → 给所有参与者与发起者发「组队成功」站内信 + 订阅消息；',
    '退出（leave）会从 participants 中删除并 count-1；若原为 matched 且 count < needNum，回退为 recruiting 并通知发起者。',
])

heading('5.4　异常与用户提示', 2)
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
para('云函数侧（actions/activity.js#join 的事务核心，节选）：')
code_block([
    'const tx = await db.startTransaction()',
    'try {',
    '  act = await tx.collection(\'activities\').doc(p.id).get().then(s => s.data).catch(() => null)',
    '  if (!act) throw bad(\'组局不存在或已删除\', \'NOT_FOUND\')',
    '  if (lockOf(act, me)) throw bad(\'这个组局仅对本校认证用户开放\', \'LOCKED\')',
    '  if (act.status !== \'recruiting\') throw bad(\'该组局已满员组队成功\', \'ACT_CLOSED\')',
    '  if (act.owner.openid === openid) throw bad(\'不能报名自己发布的组局\', \'OWN_ACT\')',
    '  if (act.startTime <= Date.now()) throw bad(\'该组局已过开始时间\', \'ACT_STARTED\')',
    '  if ((act.participants || []).some(part => part.openid === openid))',
    '    throw bad(\'你已经报名过了\', \'DUP_JOIN\')',
    '  const participants = (act.participants || []).concat(',
    '    [{ openid, nick: me.nick, avatar: me.avatar || \'\', school: me.school || \'\', joinedAt: Date.now() }])',
    '  const count = participants.length',
    '  const matched = count >= act.needNum',
    '  await tx.collection(\'activities\').doc(p.id).update({ data: {',
    '    participants, count, status: matched ? \'matched\' : \'recruiting\',',
    '    matchedAt: matched ? Date.now() : null, updatedAt: Date.now() } })',
    '  await tx.commit()',
    '  // …按 matched 分支发站内信 / 订阅消息…',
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
    'cancel 不清 matchedAt（已取消的局残留成团时间）；',
    'services 注释称「都是幂等语义」，但 join 重放得 DUP_JOIN、cancel 重放会重复通知。',
])

# ============================ 6 数据模型分析 ============================
heading('6　数据模型分析', 1)
heading('6.1　数据模型总览', 2, newpage=False)
para('数据全部存放在微信云数据库的文档型集合里：10 个集合 + 2 类内嵌值对象（participants[] 与 owner 快照）。'
     '没有物理外键，关系靠逻辑外键 + 不变量维持；没有 join，读多写少的数据用快照冗余换一次请求。')
table(['集合', '用途', '主键 / 标识'], [
    ['users', '用户与认证（含 verifications 记录）', '_id = openid'],
    ['activities', '组局（participants[] 内嵌、owner 快照）', '_id（自动）'],
    ['messages', '站内消息（报名 / 成团 / 取消）', '_id'],
    ['verifies', '人工认证审核队列', '_id'],
    ['verify_codes', '教育邮箱验证码（带过期）', 'mail'],
    ['schools', '学校计数（users / acts）', 'name'],
    ['chat', '组局群聊消息', '_id'],
    ['chat_bans', '禁言', '_id'],
    ['chat_flags', '违规内容留痕', '_id'],
    ['favorites', '收藏', '_id'],
    ['admins', '管理员（口令激活）', '_id'],
], widths=[1.9, 8.4, 5.5], size=8.3)

# ---------- 横向页：ER 图 + 类图 ----------
ls = doc.add_section(WD_SECTION.NEW_PAGE)
ls.orientation = WD_ORIENT.LANDSCAPE
ls.page_width, ls.page_height = Cm(29.7), Cm(21)
ls.top_margin = Cm(1.6); ls.bottom_margin = Cm(1.5); ls.left_margin = Cm(1.6); ls.right_margin = Cm(1.6)

heading('6.2　E-R 图', 2, newpage=False)
para('实体 10 个 + 2 个内嵌值对象（participants、owner 快照）。实线表示 1:N / N:1 联系；'
     '弱实体用虚线表示归属（如 chat → activities）；图中标注了逻辑外键与基数。', indent=True)
figure(os.path.join(FIG2, '图8-ER图.png'), 25.8, '图 6-1　数据模型 E-R 图（10 个集合 + 2 个内嵌值对象）')

heading('6.3　类图', 2)
para('领域类与集合、实际方法一一对应：User、Activity、Participant 快照、Message、ChatMessage、VerifyApplication、'
     'Admin、School 等。方法名取自 services / actions 的真实命名。')
figure(os.path.join(FIG2, '图7-数据模型类图-v2.png'), 24.0, '图 6-2　数据模型类图（属性 / 关系 / 方法）')

# ---------- 回到纵向 ----------
ps = doc.add_section(WD_SECTION.NEW_PAGE)
ps.orientation = WD_ORIENT.PORTRAIT
ps.page_width, ps.page_height = Cm(21), Cm(29.7)
ps.top_margin = Cm(2.2); ps.bottom_margin = Cm(2.0); ps.left_margin = Cm(2.3); ps.right_margin = Cm(2.3)

heading('6.4　数据库表设计（节选）', 2, newpage=False)
para('下面给出 4 张最核心的集合字段表（完整 10 个集合见 docs/report/DATABASE.md）。')
table(['字段', '类型', '说明'], [
    ['_id / openid', 'string', '与微信 openid 同值（_id = openid）'],
    ['nick / avatar', 'string', '昵称（≤20 字）/ 头像 URL'],
    ['gender / bio', 'number / string', '0 未知 1 男 2 女 / 简介（≤60 字）'],
    ['school / major / name / studentNo', 'string', '最近一次认证的派生字段'],
    ['verifyStatus', 'string', 'none / pending / verified / rejected'],
    ['verifyWay / verifyWayText', 'string', '认证方式 key 与中文名'],
    ['verifications', 'array', '认证记录列表（唯一事实来源）'],
    ['eduMail / mailBlocked', 'string / array', '教育邮箱 / 被判 mismatch 的邮箱黑名单（≤20）'],
    ['subMap', 'object', '{模板ID: 剩余订阅消息次数}'],
    ['createdAt / updatedAt', 'number', '时间戳'],
], widths=[4.5, 2.5, 9.4], size=8.3)
caption('表 6-1　users（用户与认证）')

table(['字段', '类型', '说明'], [
    ['_id / _openid', 'string', '组局 id / 发起者 openid'],
    ['title / desc / type', 'string', '标题（≤24）/ 玩法说明 / 8 类玩法 enum'],
    ['location / lng / lat', 'string / number', '集合地点文本 / 经纬度（gcj02）'],
    ['startTime / needNum', 'number', '开始时间 / 需要人数（2–20）'],
    ['participants', 'array', '参与者快照 [{openid,nick,avatar,school,joinedAt}]'],
    ['count', 'number', '冗余字段 = participants.length'],
    ['costMode / costAmount', 'string / number', '免费 / AA（线下自行结算）'],
    ['visibility / school', 'string', '全部 / 仅本校；仅本校时的学校'],
    ['status', 'string', 'recruiting / matched / cancelled'],
    ['matchedAt / cancelledReason', 'number / string', '成团时间 / 取消原因（≤30）'],
    ['owner', 'object', '发起者快照 {openid, nick, avatar, school}'],
], widths=[4.2, 2.8, 9.4], size=8.3)
caption('表 6-2　activities（组局）')

table(['字段', '类型', '说明'], [
    ['to', 'string', '接收者 openid'],
    ['title / content', 'string', '标题（截 40）/ 正文（截 120）'],
    ['actId', 'string', '关联组局 id（可空）'],
    ['read', 'boolean', '已读标记'],
    ['createdAt', 'number', '创建时间'],
], widths=[3.5, 2.0, 10.9], size=8.3)
caption('表 6-3　messages（站内消息）')

table(['字段', '类型', '说明'], [
    ['openid', 'string', '申请者'],
    ['name / school / major / studentNo', 'string', '与提交内容一致'],
    ['photo', 'string', '证件照 fileID / URL'],
    ['way', 'string', '认证方式 key'],
    ['status', 'string', '固定 pending（审核结果写回 users.verifications）'],
    ['createdAt', 'number', '提交时间'],
], widths=[4.2, 2.0, 10.2], size=8.3)
caption('表 6-4　verifies（人工审核队列）')

heading('6.5　范式与冗余取舍', 2)
para('用关系范式给文档模型做体检：users / activities 满足 1NF–3NF；activities.participants 是故意反范式的内嵌数组，'
     '换来「一次请求读整张卡片」；owner / participants 中保存 nick、avatar、school 是快照（写时复制），'
     '因此改名不会污染历史组局；count 与 participants.length 冗余，靠 join / leave 的事务写保持一致。')
para('没有物理外键与级联：云数据库不强制外键，删除用户不会级联清空组局；关系完整性靠 action 层逻辑校验与差分测试保证。'
     '查询侧主要按 _openid、participants.openid、startTime、status 等建索引（建议见 docs/report/DATABASE.md §4.4）。')

# ============================ 7 单元测试 ============================
heading('7　单元测试', 1)
heading('7.1　测试策略', 2, newpage=False)
para('测试分四层，每一层的判据（oracle）不同，不能互相替代：')
table(['层级', '入口', '测什么', '规模'], [
    ['单元测试（纯函数）', '_tools/unittest/run-tests.js；miniprogram-1/_tools/check-studentno.js',
     '一个纯函数在各种输入下的返回值 / 异常（等价类 + 边界值）', '98 用例 / 265 断言 + 43 断言'],
    ['差分测试（重构回归）', '_tools/gwtest/run.ps1 → diff.js',
     '39 个 action 的有状态调用，重构前后是否逐字节一致（响应 + 落库 + 外呼）', '178 用例 + 1 份落库快照'],
    ['静态门禁', '_tools/check-all.ps1', '声明与引用能否对上、语法是否合法', '5 项检查（26 wxml / 72 js）'],
    ['路由 / 限流单测', '_tools/gwtest/routes.js、ratelimit.js', '路由声明的 auth / schema / 频控；限流窗口与计数', '39 action；17 断言 / 8 组'],
], widths=[2.3, 4.1, 6.6, 3.2], size=7.9)

heading('7.2　代表性测试用例', 2)
para('以下 14 条摘自 98 条新增单元测试与 43 条学号断言（全量见 docs/report/第7-13题/第11题-单元测试.md）：')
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
    '$ pwsh -File _tools/check-all.ps1              # 静态门禁 5 项',
    '  结果：PASS —— 全部检查通过（26 wxml / 741 class / 193 绑定 / 39 action / 72 js）',
    '$ node _tools/gwtest/routes.js                 # 路由声明（39 个 action）→ 全部通过',
    '$ node _tools/gwtest/ratelimit.js              # 限流：17 断言 / 8 组 → 全过',
])
para('（以上为 2026-12-20 实跑结果，Node v24.21、PowerShell 7。第一轮新增单测曾 97/98，'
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
para('以黑盒功能测试为主、白盒与自动化测试为辅：功能测试在微信开发者工具 iOS 模拟器与体验版上进行；'
     '自动化侧用静态门禁保证「声明与引用对得上」，用单元测试保证纯函数，用差分测试保证 39 个 action 行为不回归；'
     '运行环境为微信云开发环境 cloud1-d6gsbkl7h65486073，小程序 v1.15.20。')

heading('8.2　测试执行与结果', 2)
table(['测试类型', '范围 / 规模', '结果'], [
    ['静态门禁 check-all', '26 wxml / 741 static class / 193 事件绑定 / 39 action / 72 js', 'PASS'],
    ['单元测试（新增）', '98 用例 / 265 断言', '通过 98 / 98'],
    ['学号规则单测', '43 断言', '通过 43 / 43'],
    ['云函数差分', '178 用例 + 1 份落库快照；响应 + 落库 + 外呼', '不一致 0'],
    ['路由表冒烟', '39 个 action 的 auth / schema / 频控声明', '全部通过'],
    ['限流单测', '17 断言 / 8 组', '全部通过'],
    ['核心流程手工走查', '报名 → 满员成团 → 退出 → 取消 → 通知', '通过'],
    ['真云只读 / 写路径 e2e', '49 条只读 + 19 个断言点', '本次未复跑（见下）'],
], widths=[2.6, 10.6, 3.2], size=8.1)
para('未复跑项如实标注：real-cases.js 49 条只读回归与 e2e-a~d 19 个断言点依赖真云种子数据，'
     '本轮未跑；覆盖率工具未接入，因此不报「行覆盖率百分比」，新增单测只覆盖 4 个纯函数模块，'
     'actions 层由差分测试与手工走查覆盖。')

heading('8.3　系统级缺陷与修复', 2)
table(['缺陷', '根因', '修复 / 验证'], [
    ['并发报名超员', '先读后写不是原子的', '把校验与写入放进同一事务；DUP_JOIN 兜底'],
    ['定位授权被拒后全空', '只走精确定位 → 失败无兜底', '学校位置 → 默认城市降级；提示原因并给重试'],
    ['重复提交订单式重复', '按钮可连点', '服务端 DUP_JOIN + 频控；前端 loading mask'],
    ['通知丢失 / 被拒', '订阅消息需用户授权、有次数上限', 'requestSubscribeMessage 拒绝不阻断；订阅量扣减与 43101 清 0'],
], widths=[2.7, 4.7, 9.0], size=8.2)

rich([('8.4　测试结论　', True), ('本轮 178 条差分用例 0 不一致、98 条新增单元测试全过、静态门禁 5 项全过、核心流程手工走查通过；'
     '系统在课程演示规模下运行稳定，主路径（浏览 → 认证 → 发布 → 报名 → 成团 → 通知）闭环完整。'
     '缺口：真云 e2e 未复跑、无覆盖率统计、无并发压测——后续可补。', False)], indent=False)

# ============================ 9 总结 ============================
heading('9　总结', 1)
para('「青春有局」是一个从需求调研到上线准备的完整小项目：16 个页面、39 个云函数 action、10 个云数据库集合，'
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

# ============================ 附录 ============================
heading('附录 A　代码仓库与交付清单', 1)
table(['项', '内容'], [
    ['Git 仓库（public）', 'https://github.com/Faded-Yang/qingchun-youju （master 分支）'],
    ['小程序工程', 'miniprogram-1/（微信开发者工具导入这个目录；AppID wxeabbdc7f0a798380）'],
    ['云函数', 'miniprogram-1/cloudfunctions/gateway/（单入口 39 action）'],
    ['源码压缩包', '青春有局-项目源码与文档.zip（含小程序工程、云函数、docs 与报告；_dist/）'],
    ['文档目录', 'docs/report/第7-13题/、docs/report/ 与 汇报分包/（需求调查报告、DATABASE、INTERFACE、TESTCASES、USECASES 等）'],
    ['可复现脚本', '_tools/gen-report-pdf.py（本报告）、render-assignment-figs.py（图6-8）、gwtest/、unittest/'],
    ['版本', 'v1.15.20（已上传；2026-12-17 提交审核，因个人主体类目限制被驳回）'],
], widths=[2.8, 13.6], size=8.6)
para('报告内所有数字均来自仓库脚本的实跑输出，未手工编造；详细版（Markdown）见 docs/report/第7-13题/。')
para('小组成员：韩春晓、张颖、沈绍涵、廖袁琳　　2026 年 12 月', size=10, bold=True)

doc.save(OUT_DOCX)
print('SAVED', OUT_DOCX)
print('PAGE_MAP_ENTRIES', len(PAGE_MAP))
