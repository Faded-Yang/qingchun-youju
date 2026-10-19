"""把模拟器截图裁一块并放大，方便看细节。

用法：
  python _tools/zoom.py <src.jpg> <dst.png> [x0,y0,x1,y1 比例裁剪] [放大倍数]

例：只看底部导航条
  python _tools/zoom.py shot.jpg tab.png 0,0.88,1,1 5
"""
import sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
img = Image.open(src).convert('RGB')

if len(sys.argv) > 3 and sys.argv[3]:
    x0, y0, x1, y1 = (float(v) for v in sys.argv[3].split(','))
    w, h = img.size
    img = img.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))

scale = float(sys.argv[4]) if len(sys.argv) > 4 else 4
img = img.resize((int(img.width * scale), int(img.height * scale)), Image.LANCZOS)
img.save(dst)
print(f"{dst} {img.width}x{img.height}")
