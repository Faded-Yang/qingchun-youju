# -*- coding: utf-8 -*-
from pypdf import PdfReader
import json
r = PdfReader(r'C:\Users\95959\WeChatProjects\docs\report\青春有局-小组项目报告.pdf')
titles = {'摘要': '摘　要', 'Abstract': 'Abstract', '1': '1　项目概述', '2': '2　需求分析', '3': '3　体系结构设计',
          '4': '4　系统界面实现', '5': '5　详细设计', '6': '6　数据模型分析', '7': '7　单元测试',
          '8': '8　系统测试', '9': '9　总结', '参考文献': '参考文献', '附录 A': '附录 A　代码仓库与交付清单'}
def norm(s): return s.replace(' ', '').replace('　', '').strip()
out = {}
for k, t in titles.items():
    target = norm(t)
    for i in range(1, len(r.pages)):
        lines = [norm(x) for x in (r.pages[i].extract_text() or '').split('\n')]
        if any(l == target for l in lines):
            out[k] = i + 1; break
print(len(r.pages), out)
json.dump(out, open(r'C:\Users\95959\WeChatProjects\_tools\_toc_pages.json', 'w', encoding='utf-8'))
for i, p in enumerate(r.pages):
    w = float(p.mediabox.width); h = float(p.mediabox.height)
    if w > h: print('LANDSCAPE', i + 1)
