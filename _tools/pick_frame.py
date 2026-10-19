"""Pick the screenshot frame that really shows the target page.

For home: the grouped-list card is white (#FFF) at mid-height, while the
empty state sits on the grouped grey (#F2F2F7); the tabBar's first item is
accent-coloured only while the home tab is the current one.
"""
import sys
from PIL import Image

def px(img, fx, fy):
    return img.getpixel((int(fx * img.width), int(fy * img.height)))

for path in sys.argv[1:]:
    im = Image.open(path).convert('RGB')
    card = px(im, 0.5, 0.34)          # inside the first list card
    tab = px(im, 0.13, 0.925)         # tabBar first icon (组局)
    fab = px(im, 0.78, 0.855)         # FAB body on home
    back = px(im, 0.045, 0.105)       # back arrow on non-tab pages
    print(f"{path}  card={card} tab={tab} fab={fab} back={back}")
