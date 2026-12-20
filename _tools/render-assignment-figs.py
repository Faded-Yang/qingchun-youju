# -*- coding: utf-8 -*-
"""把 docs/report/第7-13题/figs/*.mmd 渲染成 PNG（Chrome headless + mermaid CDN）。
用法: python _tools/render-assignment-figs.py 图6-开发视图 [更多...]
"""
import os, sys, subprocess, html
from PIL import Image, ImageChops

ROOT = r'C:\Users\95959\WeChatProjects'
FIG = os.path.join(ROOT, 'docs', 'report', '第7-13题', 'figs')
TMP = os.path.join(ROOT, '_tools', '_mmd_tmp')
os.makedirs(TMP, exist_ok=True)
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
SCALE = 2

HTML = '''<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:24px;background:#fff;font-family:"Microsoft YaHei","PingFang SC",sans-serif}
.mermaid{display:flex;justify-content:center}
.title{font-size:24px;font-weight:700;color:#1a1a1a;margin-bottom:16px;text-align:center}
svg{max-width:none !important;height:auto}
</style><script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script></head><body>
<div class="title">TITLE</div><pre class="mermaid">CODE</pre>
<script>mermaid.initialize({startOnLoad:true,theme:"default",securityLevel:"loose",flowchart:{useMaxWidth:false,htmlLabels:true},sequence:{useMaxWidth:false},class:{useMaxWidth:false},er:{useMaxWidth:false}});</script></body></html>'''

def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

def shoot(name, w=2000, h=1400):
    mmd = os.path.join(FIG, name + '.mmd')
    png = os.path.join(FIG, name + '.png')
    code = open(mmd, encoding='utf-8').read().strip()
    hp = os.path.join(TMP, 'fig.html')
    open(hp, 'w', encoding='utf-8').write(HTML.replace('TITLE', esc(name)).replace('CODE', esc(code)))
    cmd = [CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars',
           '--force-device-scale-factor=%d' % SCALE, '--virtual-time-budget=12000',
           '--window-size=%d,%d' % (w, h), '--screenshot=' + png, 'file:///' + hp.replace('\\', '/')]
    subprocess.run(cmd, capture_output=True, timeout=180)
    if not os.path.exists(png):
        print('FAIL', name); return False
    im = Image.open(png).convert('RGB')
    bg = Image.new('RGB', im.size, (255, 255, 255))
    diff = ImageChops.difference(im, bg)
    bbox = diff.getbbox()
    if bbox:
        pad = 30
        box = (max(0, bbox[0]-pad), max(0, bbox[1]-pad), min(im.width, bbox[2]+pad), min(im.height, bbox[3]+pad))
        im = im.crop(box)
        im.save(png)
    print('OK', name, im.size, 'bbox', bbox)
    return True

if __name__ == '__main__':
    names = sys.argv[1:] or ['图6-开发视图']
    for n in names:
        shoot(n)
