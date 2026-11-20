# -*- coding: utf-8 -*-
import os, re, subprocess, shutil
from PIL import Image, ImageChops
BASE = r'C:\Users\95959\WeChatProjects'
SRC = os.path.join(BASE, 'docs', 'report', '组内分工参考包.md')
FIG = os.path.join(BASE, 'docs', 'report', 'figs')
TMP = os.path.join(BASE, '_tools', '_mmd_tmp')
os.makedirs(FIG, exist_ok=True)
os.makedirs(TMP, exist_ok=True)
text = open(SRC, encoding='utf-8').read()
blocks = re.findall(chr(96)*3 + 'mermaid\n(.*?)' + chr(96)*3, text, re.S)
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
SCALE = 2
# 图1（用例图）由 gen-usecase-svg.py 用 SVG 精确排版生成，这里只渲染 mermaid 的四张
names = [('图2-报名成团活动图', 1700, 2400), ('图3-逻辑视图', 1500, 900), ('图4-物理视图', 1100, 800), ('图5-运行视图-报名时序', 1900, 1200)]
H = ('<!DOCTYPE html><html><head><meta charset="utf-8"><style>'
     'html,body{margin:0;padding:24px;background:#fff;font-family:"Microsoft YaHei","PingFang SC",sans-serif}'
     '.mermaid{display:flex;justify-content:center}.title{font-size:24px;font-weight:700;color:#1a1a1a;margin-bottom:16px;text-align:center}'
     'svg{max-width:none !important;height:auto}'
     '</style><script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script></head><body>'
     '<div class="title">TITLE</div><pre class="mermaid">CODE</pre>'
     '<script>mermaid.initialize({startOnLoad:true,theme:"default",securityLevel:"loose",flowchart:{useMaxWidth:false,htmlLabels:true},sequence:{useMaxWidth:false}});</script></body></html>')
def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
def shoot(code, title, w, h, path):
    html_path = os.path.join(TMP, 'r.html')
    open(html_path, 'w', encoding='utf-8').write(H.replace('TITLE', esc(title)).replace('CODE', esc(code)))
    cmd = [CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars',
           '--force-device-scale-factor=%d' % SCALE, '--virtual-time-budget=10000',
           '--window-size=%d,%d' % (w, h), '--screenshot=%s' % path,
           'file:///' + html_path.replace(chr(92), '/')]
    subprocess.run(cmd, capture_output=True, timeout=180)
    return os.path.exists(path)
def bbox_of(path):
    im = Image.open(path).convert('RGB')
    bg = Image.new('RGB', im.size, (255, 255, 255))
    diff = ImageChops.difference(im, bg)
    return im, diff.getbbox()
for i, block in enumerate(blocks):
    if i >= len(names): break
    name, w, h = names[i]
    png = os.path.join(FIG, name + '.png')
    code = block.strip()
    ok = False
    for attempt in range(5):
        if not shoot(code, name, w, h, png):
            break
        im, box = bbox_of(png)
        if not box:
            break
        right_edge = im.size[0] - box[2]
        bottom_edge = im.size[1] - box[3]
        # 内容贴到画布边缘 = 被截断，放大窗口重渲染
        if right_edge < 8 or bottom_edge < 8:
            nw = int(w * 1.7); nh = int(h * 1.7)
            print('  clip detected', name, im.size, '-> retry', nw, nh)
            w, h = nw, nh
            continue
        pad = 40
        box = (max(0, box[0]-pad), max(0, box[1]-pad), min(im.size[0], box[2]+pad), min(im.size[1], box[3]+pad))
        im.crop(box).save(png)
        print(name, im.crop(box).size, os.path.getsize(png), 'bytes')
        ok = True
        break
    if not ok:
        print(name, 'FAILED')
shutil.rmtree(TMP, ignore_errors=True)