# -*- coding: utf-8 -*-
"""把《青春有局-小组项目报告》PDF 拆成 4 个「汇报分包」。
   - 每人：封面 + 汇报讲稿（含开场 / 讲解路线 / 交接 / Q&A）+ 报告原文对应页
   - 另有 00-汇报分工总览
运行：python _tools/gen-report-splits.py build   # 生成 front docx / md
      python _tools/gen-report-splits.py merge   # 合并原文页 → docs/report/汇报分包/*.pdf
"""
import os, json, sys
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

BASE = 'C:/Users/95959/WeChatProjects'
SPLIT = BASE + '/docs/report/汇报分包'
TMP = BASE + '/_tools/_split_tmp'
DATA = json.load(open(BASE + '/_tools/_report_splits_data.json', encoding='utf-8'))
MAIN_PDF = BASE + '/docs/report/青春有局-小组项目报告.pdf'

def _page_runs(pages):
    out = []
    for p in pages:
        if out and p == out[-1][1] + 1: out[-1][1] = p
        else: out.append([p, p])
    return out

def _range_text(runs):
    return '、'.join('P%d' % a if a == b else 'P%d–%d' % (a, b) for a, b in runs)

def _seq_pages():
    ppl = DATA['people']
    r01 = _page_runs(ppl[0]['pages'])
    return _range_text([r01[0]]), ppl[1]['page_text'], ppl[2]['page_text'], ppl[3]['page_text'], _range_text([r01[-1]])

TOTAL_PAGES = max(p['pages'][-1] for p in DATA['people'])

DARK = RGBColor(0x1F, 0x2A, 0x44)
ACCENT = RGBColor(0x3A, 0x38, 0x9E)
GREY = RGBColor(0x59, 0x5A, 0x63)

def cn(run, name='宋体', size=None, bold=None, color=None):
    run.font.name = name
    run._element.rPr.rFonts.set(qn('w:eastAsia'), name)
    if size is not None: run.font.size = Pt(size)
    if bold is not None: run.bold = bold
    if color is not None: run.font.color.rgb = color
    return run

def para(doc, text='', size=10.5, bold=False, color=None, align=None, after=4, before=0, indent=0):
    p = doc.add_paragraph()
    if text:
        r = p.add_run(text); cn(r, '宋体', size, bold, color)
    if align == 'center': p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    if indent: p.paragraph_format.first_line_indent = Pt(indent)
    p.paragraph_format.space_after = Pt(after); p.paragraph_format.space_before = Pt(before)
    return p

def shade(cell, color):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement('w:shd'); shd.set(qn('w:val'), 'clear'); shd.set(qn('w:color'), 'auto'); shd.set(qn('w:fill'), color)
    tcPr.append(shd)

def set_margins(table, top=40, bottom=40, left=70, right=70):
    tblPr = table._tbl.tblPr
    mar = OxmlElement('w:tblCellMar')
    for k, v in (('top', top), ('left', left), ('bottom', bottom), ('right', right)):
        e = OxmlElement('w:' + k); e.set(qn('w:w'), str(v)); e.set(qn('w:type'), 'dxa'); mar.append(e)
    tblPr.append(mar)

def table(doc, headers, rows, widths, size=8.6, header_size=8.6):
    t = doc.add_table(rows=1, cols=len(headers)); t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER; t.autofit = False
    for i, h in enumerate(headers):
        c = t.rows[0].cells[i]; c.text = ''
        p = c.paragraphs[0]; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(h); cn(r, '黑体', header_size, True, RGBColor(0xFF,0xFF,0xFF))
        p.paragraph_format.space_after = Pt(0); p.paragraph_format.line_spacing = 1.05
        shade(c, '2E3A59')
    for row in rows:
        cells = t.add_row().cells
        for i, v in enumerate(row):
            cells[i].text = ''
            p = cells[i].paragraphs[0]
            r = p.add_run(str(v)); cn(r, '宋体', size)
            p.paragraph_format.space_after = Pt(0); p.paragraph_format.line_spacing = 1.08
            if i == 0: p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for row in t.rows:
        for i, w in enumerate(widths):
            row.cells[i].width = Cm(w)
    set_margins(t)
    return t

def h(doc, text, size=16, color=DARK, before=0, after=8, center=False):
    p = doc.add_paragraph()
    if center: p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(text); cn(r, '黑体', size, True, color)
    p.paragraph_format.space_before = Pt(before); p.paragraph_format.space_after = Pt(after)
    return p

def shade_para(p, color='F3F4FB'):
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement('w:shd'); shd.set(qn('w:val'), 'clear'); shd.set(qn('w:color'), 'auto'); shd.set(qn('w:fill'), color)
    pPr.append(shd)

def footer_text(doc, text):
    sec = doc.sections[0]
    p = sec.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(text); cn(r, '宋体', 8, False, GREY)

def new_doc():
    d = Document()
    s = d.sections[0]
    s.page_width, s.page_height = Cm(21), Cm(29.7)
    s.top_margin = Cm(2.0); s.bottom_margin = Cm(1.8); s.left_margin = Cm(2.2); s.right_margin = Cm(2.2)
    st = d.styles['Normal']; st.font.name = '宋体'; st.font.size = Pt(10.5)
    st.element.rPr.rFonts.set(qn('w:eastAsia'), '宋体')
    return d

def build_front(person):
    d = new_doc()
    footer_text(d, '《青春有局》小组项目报告 · 汇报分包 %s · %s ｜ 原报告页码见正文页脚' % (person['no'], person['name']))
    for _ in range(5): d.add_paragraph()
    para(d, '软件工程导论 · 小组项目报告 · 汇报分包 %s / 04' % person['no'], 11, False, GREY, 'center', 8)
    p = d.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(person['name']); cn(r, '黑体', 40, True, DARK)
    p.paragraph_format.space_after = Pt(4)
    para(d, person['short_title'], 20, True, ACCENT, 'center', 4)
    para(d, '「%s」' % person['theme'], 14, False, GREY, 'center', 24)

    rows = [
        ('负责章节', person['chapters']),
        ('原报告页码', '%s（共 %d 页原文）' % (person['page_text'], len(person['pages']))),
        ('建议时长', '约 %d 分钟' % person['minutes']),
        ('文件构成', '本封面 + 讲稿页 + 报告原文对应页（原页码保留）'),
    ]
    t = d.add_table(rows=0, cols=2); t.alignment = WD_TABLE_ALIGNMENT.CENTER; t.autofit = False
    for k, v in rows:
        cells = t.add_row().cells
        cells[0].width = Cm(2.6); cells[1].width = Cm(12.8)
        p0 = cells[0].paragraphs[0]; p0.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        r0 = p0.add_run(k); cn(r0, '黑体', 10, True, DARK)
        p1 = cells[1].paragraphs[0]
        r1 = p1.add_run(v); cn(r1, '宋体', 10)
    set_margins(t, 50, 50, 60, 60)

    d.add_paragraph(); d.add_paragraph()
    p = d.add_paragraph(); shade_para(p)
    r = p.add_run('一句话开场  '); cn(r, '黑体', 10.5, True, DARK)
    r = p.add_run(person['opening']); cn(r, '宋体', 10.5)
    p.paragraph_format.space_after = Pt(10)

    d.add_paragraph(); d.add_paragraph()
    para(d, '《青春有局》小组项目报告 · %d 页完整版见 docs/report/青春有局-小组项目报告.pdf' % TOTAL_PAGES, 9, False, GREY, 'center')
    para(d, '2026 年 12 月', 9, False, GREY, 'center')
    d.add_page_break()

    # ---- 讲稿页 ----
    h(d, '汇报讲稿 · %s' % person['name'], 20, DARK, 0, 4)
    para(d, '建议时长 %d 分钟 ｜ 负责：%s ｜ 原报告 %s' % (person['minutes'], person['chapters'], person['page_text']), 9.5, False, GREY, after=8)

    h(d, '① 开场（说这句的意思，不必背）', 12.5, ACCENT, 6, 3)
    p = d.add_paragraph(); shade_para(p)
    r = p.add_run('“' + person['opening'] + '”'); cn(r, '宋体', 11, False, DARK)
    p.paragraph_format.space_after = Pt(8)

    h(d, '② 讲解路线（按页码走）', 12.5, ACCENT, 6, 3)
    rows2 = [[pg, sec, line] for pg, sec, line in person['route']]
    table(d, ['原页码', '小节', '你要讲的这一点'], rows2, [1.5, 3.0, 11.8], size=8.4)

    h(d, '③ 收尾 / 交接给下一位', 12.5, ACCENT, 6, 3)
    p = d.add_paragraph(); shade_para(p)
    r = p.add_run('“' + person['closing'] + '”'); cn(r, '宋体', 10.5)
    p.paragraph_format.space_after = Pt(8)

    h(d, '④ 老师可能追问（照着答）', 12.5, ACCENT, 6, 3)
    table(d, ['老师可能问', '可以这样答'], [[q, a] for q, a in person['qa']], [4.4, 11.9], size=8.4)

    h(d, '⑤ 小提醒', 12.5, ACCENT, 6, 3)
    p = d.add_paragraph()
    r = p.add_run('· ' + person['tips']); cn(r, '宋体', 9.5)
    p.paragraph_format.space_after = Pt(2)
    p2 = d.add_paragraph()
    r = p2.add_run('· 讲稿是提示不是逐字稿：按自己的话讲，数字和页码对得上就行。')
    cn(r, '宋体', 9.5)

    out = os.path.join(TMP, 'front-%s.docx' % person['no'])
    d.save(out)
    return out

def build_overview():
    d = new_doc()
    footer_text(d, '《青春有局》小组项目报告 · 汇报分工总览')
    for _ in range(1): d.add_paragraph()
    para(d, '软件工程导论 · 小组项目报告', 11, False, GREY, 'center', 6)
    para(d, '汇报分工总览', 30, True, DARK, 'center', 4)
    para(d, '《青春有局》小组项目报告 ｜ 4 人汇报 · 约 17 分钟 ｜ 2026 年 12 月', 11, False, GREY, 'center', 16)

    para(d, '把 %d 页的《青春有局-小组项目报告》拆成 4 个汇报分包：每人一份独立 PDF（封面 + 讲稿 + 原文对应页，原页码保留）。' % TOTAL_PAGES, 10.5, after=8, indent=21)
    h(d, '一、谁讲哪一段', 13, ACCENT, 6, 4)
    rows = []
    for p in DATA['people']:
        rows.append([p['no'], p['name'], p['short_title'], p['page_text'], '%d 分钟' % p['minutes']])
    table(d, ['分包', '汇报人', '讲什么', '原报告页', '时长'], rows, [1.0, 1.6, 6.4, 2.0, 1.4], size=8.6)

    h(d, '二、汇报顺序（串场）', 13, ACCENT, 6, 4)
    sp = _seq_pages()
    seq = [
        ['1', '韩春晓', '开场 + 第1章 项目概述 + 第2章 需求分析', sp[0], '约 4 分钟'],
        ['2', '张颖', '第3章 体系结构设计 + 第4章 系统界面实现', sp[1], '约 5 分钟'],
        ['3', '沈绍涵', '第5章 详细设计 + 第7章 单元测试', sp[2], '约 4 分钟'],
        ['4', '廖袁琳', '第6章 数据模型分析 + 第8章 系统测试', sp[3], '约 4 分钟'],
        ['5', '韩春晓', '第9章 总结 + 参考文献 + 附录 A（Git 地址 / 交付清单）', sp[4], '约 1 分钟'],
    ]
    table(d, ['#', '汇报人', '内容', '原报告页', '时长'], seq, [0.8, 1.4, 7.2, 2.1, 1.5], size=8.5)

    h(d, '三、怎么用这些文件', 13, ACCENT, 6, 4)
    for line in [
        '1. 先看自己 PDF 的第 1 页封面（负责范围、页码、时长）和第 2–3 页讲稿（开场 / 逐页要点 / 交接 / Q&A）；',
        '2. 后面就是《青春有局-小组项目报告》的原文对应页，页脚页码与完整报告一致，方便和老师对照；',
        '3. 讲稿只是路线图：用自己的话讲；被问到时按 Q&A 的要点答，图上指得到位置。',
    ]:
        para(d, line, 9.6, after=2)

    h(d, '四、为什么这样分', 13, ACCENT, 6, 4)
    para(d, '每人一个完整的逻辑块：韩春晓负责「问题 → 需求 → 总结」（首尾呼应）；张颖负责「架构 + 界面」（设计）；'
            '沈绍涵负责「实现 + 单元测试」（做与验）；廖袁琳负责「数据模型 + 系统测试」（数据与验收）。'
            '四份合起来＝原报告 %d 页，页数不重不漏。' % TOTAL_PAGES, 9.6, after=6)

    out = os.path.join(TMP, 'overview.docx')
    d.save(out)
    return out

def write_md():
    os.makedirs(SPLIT, exist_ok=True)
    lines = []
    lines.append('# ' + DATA['title'])
    lines.append('')
    lines.append('> ' + DATA['subtitle'])
    lines.append('')
    lines.append(DATA['intro'])
    lines.append('')
    lines.append('## 分工表')
    lines.append('')
    lines.append('| 分包 | 汇报人 | 主题 / 负责章节 | 原报告页 | 建议时长 | 一句话开场 |')
    lines.append('|---|---|---|---|---|---|')
    for p in DATA['people']:
        lines.append('| %s | **%s** | %s<br>%s | %s | %d 分钟 | %s |' % (p['no'], p['name'], p['short_title'], p['chapters'], p['page_text'], p['minutes'], p['opening']))
    lines.append('')
    lines.append('## 汇报顺序（串场）')
    lines.append('')
    sp = _seq_pages()
    lines.append('1. 韩春晓：第1章 项目概述 + 第2章 需求分析（%s，约 4 分钟）' % sp[0])
    lines.append('2. 张颖：第3章 体系结构设计 + 第4章 系统界面实现（%s，约 5 分钟）' % sp[1])
    lines.append('3. 沈绍涵：第5章 详细设计 + 第7章 单元测试（%s，约 4 分钟）' % sp[2])
    lines.append('4. 廖袁琳：第6章 数据模型分析 + 第8章 系统测试（%s，约 4 分钟）' % sp[3])
    lines.append('5. 韩春晓：第9章 总结 + 参考文献 + 附录 A（%s，约 1 分钟）' % sp[4])
    lines.append('')
    lines.append('## 文件清单')
    lines.append('')
    lines.append('- 00-汇报分工总览.pdf — 本文件')
    for p in DATA['people']:
        lines.append('- %s.pdf — %s：%s（%s）' % (p['slug'], p['name'], p['short_title'], p['page_text']))
    lines.append('')
    lines.append('每份 PDF = 封面 + 讲稿页（开场 / 逐页要点 / 交接 / 可能追问）+ 原报告对应页（原页码保留）。')
    lines.append('')
    lines.append('## 换人说明')
    lines.append('')
    lines.append('编辑 _tools/_report_splits_data.json 里的 name / pages 后，重新运行 _tools/gen-report-splits.py。')
    open(os.path.join(SPLIT, '00-汇报分工总览.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')

    for p in DATA['people']:
        m = ['# 汇报讲稿 · ' + p['name'], '', '> ' + p['short_title'] + ' ｜ 原报告 ' + p['page_text'] + ' ｜ 建议 ' + str(p['minutes']) + ' 分钟', '', '## 一句话开场', '', '“' + p['opening'] + '”', '', '## 讲解路线', '', '| 原页码 | 小节 | 讲这一点 |', '|---|---|---|']
        for pg, sec, line in p['route']:
            m.append('| %s | %s | %s |' % (pg, sec, line))
        m += ['', '## 收尾 / 交接', '', '“' + p['closing'] + '”', '', '## 可能追问', '']
        for q, a in p['qa']:
            m.append('- **问：%s**  \n  答：%s' % (q, a))
        m += ['', '## 小提醒', '', '- ' + p['tips'], '- 讲稿是提示不是逐字稿。', '']
        open(os.path.join(SPLIT, '讲稿-%s.md' % p['name']), 'w', encoding='utf-8').write('\n'.join(m))

def merge():
    from pypdf import PdfReader, PdfWriter
    main = PdfReader(MAIN_PDF)
    os.makedirs(SPLIT, exist_ok=True)
    total = len(main.pages)
    for p in DATA['people']:
        front = PdfReader(os.path.join(TMP, 'front-%s.pdf' % p['no']))
        w = PdfWriter()
        for pg in front.pages: w.add_page(pg)
        for no in p['pages']:
            w.add_page(main.pages[no - 1])
        out = os.path.join(SPLIT, p['slug'] + '.pdf')
        with open(out, 'wb') as f: w.write(f)
        print('MERGED', p['slug'] + '.pdf', 'front', len(front.pages), '+', len(p['pages']), '=', len(front.pages) + len(p['pages']))
    import shutil
    shutil.copyfile(os.path.join(TMP, 'overview.pdf'), os.path.join(SPLIT, '00-汇报分工总览.pdf'))
    print('OVERVIEW copied; main pages', total)

if __name__ == '__main__':
    os.makedirs(TMP, exist_ok=True)
    os.makedirs(SPLIT, exist_ok=True)
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'build'
    if cmd == 'build':
        for p in DATA['people']:
            print('built', build_front(p))
        print('built', build_overview())
        write_md()
    elif cmd == 'merge':
        merge()
