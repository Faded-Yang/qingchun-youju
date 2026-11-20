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
names = [('图1-用例图', 2000, 1300), ('图2-报名成团活动图', 1500, 2200), ('图3-逻辑视图', 2000, 1300), ('图4-物理视图', 2400, 1100), ('图5-运行视图-报名时序', 2100, 1500)]
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
H = ('<!DOCTYPE html><html><head><meta charset="utf-8"><style>'
     'body{margin:0;padding:24px;background:#fff;font-family:"Microsoft YaHei","PingFang SC",sans-serif}'
     '.mermaid{display:flex;justify-content:center}.title{font-size:24px;font-weight:700;color:#1a1a1a;margin-bottom:16px;text-align:center}'
     '</style><script src="https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js"></script></head><body>'
     '<div class="title">TITLE</div><pre class="mermaid">CODE</pre>'
     '<script>mermaid.initialize({startOnLoad:true,theme:"default",securityLevel:"loose",flowchart:{useMaxWidth:false,htmlLabels:true},sequence:{useMaxWidth:false}});</script></body></html>')
def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
def crop(path):
    im = Image.open(path).convert('RGB')
    bg = Image.new('RGB', im.size, (255, 255, 255))
    diff = ImageChops.difference(im, bg)
    box = diff.getbbox()
    if not box: return
    pad = 40
    box = (max(0, box[0]-pad), max(0, box[1]-pad), min(im.size[0], box[2]+pad), min(im.size[1], box[3]+pad))
    im.crop(box).save(path)
ok = 0
for i, block in enumerate(blocks):
    if i >= len(names): break
    name, w, h = names[i]
    html_path = os.path.join(TMP, 'd%d.html' % i)
    png_path = os.path.join(FIG, name + '.png')
    html = H.replace('TITLE', esc(name)).replace('CODE', esc(block.strip()))
    open(html_path, 'w', encoding='utf-8').write(html)
    cmd = [CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', '--virtual-time-budget=9000', '--window-size=%d,%d' % (w, h), '--screenshot=%s' % png_path, 'file:///' + html_path.replace(chr(92), '/')]
    subprocess.run(cmd, capture_output=True, timeout=180)
    if os.path.exists(png_path):
        crop(png_path)
        im = Image.open(png_path)
        print(name, im.size, os.path.getsize(png_path), 'bytes')
        ok += 1
shutil.rmtree(TMP, ignore_errors=True)
print('rendered', ok)