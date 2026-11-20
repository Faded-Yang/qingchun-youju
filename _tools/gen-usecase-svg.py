# -*- coding: utf-8 -*-
import os, subprocess, math
BASE = r'C:\Users\95959\WeChatProjects'
FIG = os.path.join(BASE, 'docs', 'report', 'figs')
TMP = os.path.join(BASE, '_tools', '_uc_tmp')
os.makedirs(FIG, exist_ok=True); os.makedirs(TMP, exist_ok=True)
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
W, H = 1900, 1320
F = 'Microsoft YaHei, PingFang SC, sans-serif'
p = []
def add(s): p.append(s)
def esc(t): return t.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
def txt(x,y,t,size=15,anchor='middle',weight='400',color='#111'):
    add('<text x="%d" y="%d" text-anchor="%s" font-size="%s" font-weight="%s" fill="%s" font-family="%s">%s</text>' % (x,y,anchor,size,weight,color,F,esc(t)))
def line(x1,y1,x2,y2,dash=False,arrow=None):
    d = ' stroke-dasharray="7,5"' if dash else ''
    add('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="#333" stroke-width="1.6"%s/>' % (x1,y1,x2,y2,d))
    if arrow == 'open':
        a = math.atan2(y2-y1, x2-x1); L=14; s=0.42
        add('<path d="M %d %d L %.1f %.1f L %.1f %.1f" fill="none" stroke="#333" stroke-width="1.6"/>' % (x2,y2, x2-L*math.cos(a-s), y2-L*math.sin(a-s), x2-L*math.cos(a+s), y2-L*math.sin(a+s)))
    elif arrow == 'hollow':
        a = math.atan2(y2-y1, x2-x1); L=16; w=7.5
        b1 = (x2-L*math.cos(a), y2-L*math.sin(a))
        b2 = (b1[0]-w*math.sin(a), b1[1]+w*math.cos(a))
        b3 = (b1[0]+w*math.sin(a), b1[1]-w*math.cos(a))
        add('<path d="M %d %d L %.1f %.1f L %.1f %.1f Z" fill="#fff" stroke="#333" stroke-width="1.6"/>' % (x2,y2,b2[0],b2[1],b3[0],b3[1]))
def actor(x, y, name):
    add('<circle cx="%d" cy="%d" r="13" fill="none" stroke="#333" stroke-width="1.8"/>' % (x,y))
    add('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="#333" stroke-width="1.8"/>' % (x,y+13,x,y+58))
    add('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="#333" stroke-width="1.8"/>' % (x-23,y+32,x+23,y+32))
    add('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="#333" stroke-width="1.8"/>' % (x,y+58,x-19,y+95))
    add('<line x1="%d" y1="%d" x2="%d" y2="%d" stroke="#333" stroke-width="1.8"/>' % (x,y+58,x+19,y+95))
    txt(x, y+120, name, 15)
def uc(cx, cy, label, rx=116, ry=38):
    add('<ellipse cx="%d" cy="%d" rx="%d" ry="%d" fill="#f6f6ff" stroke="#333" stroke-width="1.6"/>' % (cx,cy,rx,ry))
    txt(cx, cy+5, label, 15)
add('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">' % (W,H,W,H))
add('<rect width="100%%" height="100%%" fill="#ffffff"/>')
add('<rect x="330" y="95" width="1250" height="1140" rx="10" fill="none" stroke="#9a9a9a" stroke-width="1.5" stroke-dasharray="5,4"/>')
txt(955, 128, '青春有局 · 校园组局小程序', 18, weight='700', color='#333')
# 参与者
actor(120, 210, '访客')
actor(120, 700, '认证学生')
actor(1760, 690, '管理员')
# 用例：左列（访客 + 认证学生）
UC = {
 'browse': (560,150,'浏览组局列表'),
 'detail': (560,275,'查看组局详情'),
 'publish':(560,430,'发布组局'),
 'join':   (560,555,'报名参加组局'),
 'quit':   (560,680,'退出组局'),
 'cancel': (560,805,'取消组局'),
 'near':   (560,930,'附近组局'),
 'chat':   (560,1055,'组局内聊天'),
 'msg':    (560,1160,'接收通知'),
 'auth':   (925,320,'校园认证'),
 'verify': (925,555,'校验认证与名额'),
 'push':   (925,1160,'订阅消息推送'),
 'review': (1290,430,'审核认证申请'),
 'off':    (1290,680,'下架组局'),
 'ban':    (1290,930,'禁言用户'),
}
for k,(cx,cy,t) in UC.items(): uc(cx,cy,t)
# 关联
for k in ('browse','detail'):
    line(150, 250, UC[k][0]-116, UC[k][1])
for k in ('publish','join','quit','cancel','near','chat','msg'):
    line(150, 745, UC[k][0]-116, UC[k][1])
for k in ('review','off','ban'):
    line(1730, 725, UC[k][0]+116, UC[k][1])
# include：报名 -> 校验认证与名额（右向，同高）
line(UC['join'][0]+116, UC['join'][1], UC['verify'][0]-116, UC['verify'][1], dash=True, arrow='open')
txt(742, 540, '<<include>>', 12.5, color='#555')
# include：发布 -> 校园认证（右上斜线）
line(UC['publish'][0]+100, UC['publish'][1]-22, UC['auth'][0]-90, UC['auth'][1]+26, dash=True, arrow='open')
txt(760, 366, '<<include>>', 12.5, color='#555')
# extend：订阅消息推送 -> 接收通知（左向）
line(UC['push'][0]-116, UC['push'][1], UC['msg'][0]+116, UC['msg'][1], dash=True, arrow='open')
txt(742, 1120, '<<extend>>', 12.5, color='#555')
add('</svg>')
svg = '\n'.join(p)
open(os.path.join(FIG,'图1-用例图.svg'),'w',encoding='utf-8').write(svg)
html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}svg{display:block}</style></head><body>'+svg+'</body></html>'
hp = os.path.join(TMP,'uc.html'); open(hp,'w',encoding='utf-8').write(html)
png = os.path.join(FIG,'图1-用例图.png')
subprocess.run([CHROME,'--headless=new','--disable-gpu','--hide-scrollbars','--force-device-scale-factor=2','--virtual-time-budget=4000','--window-size=%d,%d'%(W,H),'--screenshot=%s'%png,'file:///'+hp.replace(chr(92),'/')],capture_output=True,timeout=180)
from PIL import Image
im = Image.open(png); print('png', im.size, os.path.getsize(png))