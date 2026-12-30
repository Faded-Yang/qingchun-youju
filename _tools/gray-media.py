# -*- coding: utf-8 -*-
"""把 DOCX 内嵌图片统一转为灰度（纯黑白印刷风格）；原地替换 docx（先写临时文件）。"""
import sys, io, os, zipfile, shutil
from PIL import Image
src = sys.argv[1]
tmp = src + '.gray.tmp'
zin = zipfile.ZipFile(src)
zout = zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED)
n = 0
for it in zin.infolist():
    data = zin.read(it.filename)
    low = it.filename.lower()
    if it.filename.startswith('word/media/') and low.endswith(('.png', '.jpg', '.jpeg')):
        try:
            im = Image.open(io.BytesIO(data))
            if im.mode in ('RGBA', 'LA', 'P'):
                im = im.convert('RGBA')
                bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
                bg.alpha_composite(im)
                im = bg.convert('RGB')
            else:
                im = im.convert('RGB')
            g = im.convert('L')
            buf = io.BytesIO()
            if low.endswith('.png'):
                g.save(buf, 'PNG', optimize=True)
            else:
                g.save(buf, 'JPEG', quality=90)
            data = buf.getvalue(); n += 1
        except Exception as e:
            print('skip', it.filename, e)
    zout.writestr(it, data)
zout.close(); zin.close()
shutil.move(tmp, src)
print('grayscale images:', n)
