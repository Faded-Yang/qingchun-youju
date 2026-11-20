# -*- coding: utf-8 -*-
import os, html
OUT = r'C:\Users\95959\WeChatProjects\docs\report\drawio'
os.makedirs(OUT, exist_ok=True)

def esc(s):
    return html.escape(str(s), quote=True)

class Page:
    def __init__(self, name, pid='page-1'):
        self.pid = pid
        self.name = name
        self.cells = []
        self.n = 1
    def _id(self, p='n'):
        self.n += 1
        return '%s%d' % (p, self.n)
    def box(self, x, y, w, h, label, style='rounded=0;whiteSpace=wrap;html=1;', sid=None):
        cid = sid or self._id()
        self.cells.append('<mxCell id="%s" value="%s" style="%s" vertex="1" parent="1"><mxGeometry x="%d" y="%d" width="%d" height="%d" as="geometry"/></mxCell>' % (cid, esc(label), esc(style), x, y, w, h))
        return cid
    def actor(self, x, y, label, sid=None):
        st = 'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;html=1;outlineConnect=0;'
        cid = sid or self._id('a')
        self.cells.append('<mxCell id="%s" value="%s" style="%s" vertex="1" parent="1"><mxGeometry x="%d" y="%d" width="30" height="60" as="geometry"/></mxCell>' % (cid, esc(label), esc(st), x, y))
        return cid
    def ellipse(self, x, y, w, h, label, sid=None, extra=''):
        st = 'ellipse;whiteSpace=wrap;html=1;' + extra
        return self.box(x, y, w, h, label, st, sid)
    def diamond(self, x, y, w, h, label, sid=None):
        st = 'rhombus;whiteSpace=wrap;html=1;'
        return self.box(x, y, w, h, label, st, sid)
    def edge(self, src, tgt, label='', style='endArrow=none;html=1;rounded=0;', sid=None):
        cid = sid or self._id('e')
        self.cells.append('<mxCell id="%s" value="%s" style="%s" edge="1" parent="1" source="%s" target="%s"><mxGeometry relative="1" as="geometry"/></mxCell>' % (cid, esc(label), esc(style), src, tgt))
        return cid
    def xml(self):
        body = ''.join(self.cells)
        return '<diagram name="%s" id="%s"><mxGraphModel dx="1600" dy="1000" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1654" pageHeight="1169" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="%s" style="text;html=1;align=center;verticalAlign=middle;fontSize=18;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="20" y="0" width="900" height="30" as="geometry"/></mxCell>%s</root></mxGraphModel></diagram>' % (esc(self.name), esc(self.pid), esc(self.name), body)

pages = []

# ---------------- 1. 用例图 ----------------
p = Page('图1-用例图', 'page-1')
p.box(330, 95, 1250, 1140, '青春有局 · 校园组局小程序', 'rounded=0;dashed=1;html=1;verticalAlign=top;fontStyle=1;fontSize=14;')
a_vis = p.actor(120, 210, '访客')
a_stu = p.actor(120, 690, '认证学生')
a_adm = p.actor(1750, 680, '管理员')
UC = {}
def uc(key, cx, cy, label):
    UC[key] = p.ellipse(cx-116, cy-38, 232, 76, label)
for k, cx, cy, t in [
    ('browse',560,150,'浏览组局列表'), ('detail',560,275,'查看组局详情'),
    ('publish',560,430,'发布组局'), ('join',560,555,'报名参加组局'),
    ('quit',560,680,'退出组局'), ('cancel',560,805,'取消组局'),
    ('near',560,930,'附近组局'), ('chat',560,1055,'组局内聊天'), ('msg',560,1160,'接收通知'),
    ('auth',925,320,'校园认证'), ('verify',925,555,'校验认证与名额'), ('push',925,1160,'订阅消息推送'),
    ('review',1290,430,'审核认证申请'), ('off',1290,680,'下架组局'), ('ban',1290,930,'禁言用户')]:
    uc(k, cx, cy, t)
for k in ('browse', 'detail'):
    p.edge(a_vis, UC[k])
for k in ('publish', 'join', 'quit', 'cancel', 'near', 'chat', 'msg'):
    p.edge(a_stu, UC[k])
for k in ('review', 'off', 'ban'):
    p.edge(a_adm, UC[k])
p.edge(UC['join'], UC['verify'], '<<include>>', 'endArrow=open;dashed=1;html=1;')
p.edge(UC['publish'], UC['auth'], '<<include>>', 'endArrow=open;dashed=1;html=1;')
p.edge(UC['push'], UC['msg'], '<<extend>>', 'endArrow=open;dashed=1;html=1;')
pages.append(p)

# ---------------- 2. 活动图 ----------------
p = Page('图2-报名成团活动图', 'page-2')
S = p.ellipse(360, 60, 240, 56, '开始：用户点击报名', extra='fillColor=#f5f5f5;')
V = p.box(360, 160, 240, 96, '前置校验\u003cbr\u003e① 已登录 ② 已校园认证 ③ 组局存在\u003cbr\u003e④ 仅本校可见权限 ⑤ 状态 recruiting\u003cbr\u003e⑥ 非本人发布 ⑦ 未过开始时间 ⑧ 未重复报名', 'rounded=1;whiteSpace=wrap;html=1;')
Z = p.ellipse(700, 170, 300, 76, '结束：未报名\u003cbr\u003eNOT_VERIFIED / NOT_FOUND / LOCKED\u003cbr\u003eACT_CLOSED / OWN_ACT / ACT_STARTED / DUP_JOIN', extra='fillColor=#f5f5f5;')
K = p.box(360, 300, 240, 48, '追加参与者，count + 1', 'rounded=1;whiteSpace=wrap;html=1;')
D1 = p.diamond(360, 390, 240, 110, 'count >= needNum?')
M = p.box(200, 540, 240, 48, 'status = matched，记录 matchedAt', 'rounded=1;whiteSpace=wrap;html=1;')
N = p.box(520, 540, 240, 48, 'status 保持 recruiting', 'rounded=1;whiteSpace=wrap;html=1;')
O = p.box(360, 630, 240, 48, '写站内消息：报名成功 / 已满员成团', 'rounded=1;whiteSpace=wrap;html=1;')
D2 = p.diamond(360, 720, 240, 110, '用户授权过订阅消息?')
Q = p.box(200, 870, 240, 48, '发送订阅消息', 'rounded=1;whiteSpace=wrap;html=1;')
R = p.box(520, 870, 240, 48, '仅站内消息', 'rounded=1;whiteSpace=wrap;html=1;')
S2 = p.box(360, 960, 240, 48, '返回最新组局与 matched 标志', 'rounded=1;whiteSpace=wrap;html=1;')
E = p.ellipse(360, 1050, 240, 56, '结束：报名成功', extra='fillColor=#f5f5f5;')
p.edge(S, V, '', 'endArrow=block;html=1;')
p.edge(V, Z, '任一项不通过', 'endArrow=block;html=1;')
p.edge(V, K, '全部通过', 'endArrow=block;html=1;')
for a, b, lab in [(K, D1, ''), (D1, M, '是'), (D1, N, '否'), (M, O, ''), (N, O, ''), (O, D2, ''), (D2, Q, '是'), (D2, R, '否'), (Q, S2, ''), (R, S2, ''), (S2, E, '')]:
    p.edge(a, b, lab, 'endArrow=block;html=1;')
pages.append(p)

# ---------------- 3. 逻辑视图 ----------------
p = Page('图3-逻辑视图', 'page-3')
P = p.box(560, 60, 420, 60, 'pages/ · 15 个页面\u003cbr\u003e只做交互与渲染', 'rounded=1;whiteSpace=wrap;html=1;')
B = p.box(60, 180, 260, 60, 'blocks/ · 复用块', 'rounded=1;whiteSpace=wrap;html=1;')
C = p.box(350, 180, 260, 60, 'components/ · 基础组件', 'rounded=1;whiteSpace=wrap;html=1;')
Svc = p.box(640, 180, 260, 60, 'services/ · 领域服务', 'rounded=1;whiteSpace=wrap;html=1;')
St = p.box(930, 180, 260, 60, 'store/ · 全局状态', 'rounded=1;whiteSpace=wrap;html=1;')
Api = p.box(500, 300, 300, 56, 'utils/api.js · 唯一调用云函数处', 'rounded=1;whiteSpace=wrap;html=1;')
Err = p.box(840, 300, 300, 56, 'utils/error.js · AppError + 码表', 'rounded=1;whiteSpace=wrap;html=1;')
CF = p.box(560, 400, 300, 56, '云函数 gateway', 'rounded=1;whiteSpace=wrap;html=1;')
MW = p.box(500, 500, 420, 56, 'middleware · logger → ratelimit → auth → validate', 'rounded=1;whiteSpace=wrap;html=1;')
RT = p.box(500, 600, 420, 56, 'router.js · 39 action + auth 档位 + schema + 频控', 'rounded=1;whiteSpace=wrap;html=1;')
AC = p.box(560, 700, 300, 56, 'actions/ · 6 个业务模块', 'rounded=1;whiteSpace=wrap;html=1;')
LB = p.box(500, 800, 420, 56, 'lib/ · db / user / amap / mailer / notify / studentno', 'rounded=1;whiteSpace=wrap;html=1;')
for a, b in [(P,B),(P,C),(P,Svc),(P,St),(Svc,Api),(Svc,Err),(Api,CF),(CF,MW),(MW,RT),(RT,AC),(AC,LB)]:
    p.edge(a, b, '', 'endArrow=block;html=1;')
pages.append(p)

# ---------------- 4. 物理视图 ----------------
p = Page('图4-物理视图', 'page-4')
U = p.box(60, 200, 240, 70, '微信客户端\u003cbr\u003eiOS / Android', 'rounded=1;whiteSpace=wrap;html=1;')
CF = p.box(420, 200, 300, 70, '云函数 gateway\u003cbr\u003eNode.js 运行时', 'rounded=1;whiteSpace=wrap;html=1;')
DB = p.box(860, 100, 320, 80, '云数据库（10 个集合）\u003cbr\u003eusers / activities / messages / favorites\u003cbr\u003eadmins / chat_flags / chat_bans\u003cbr\u003eschools / verifies / verify_codes', 'shape=cylinder3;whiteSpace=wrap;html=1;boundedLbl=1;')
CS = p.box(860, 220, 320, 60, '云存储\u003cbr\u003everify/ · avatar/', 'shape=cylinder3;whiteSpace=wrap;html=1;boundedLbl=1;')
SM = p.box(860, 320, 320, 50, 'QQ 邮箱 SMTP（验证码）', 'rounded=1;whiteSpace=wrap;html=1;')
AM = p.box(860, 400, 320, 50, '高德 Web 服务\u003cbr\u003egeocode / regeo / poiAround', 'rounded=1;whiteSpace=wrap;html=1;')
SB = p.box(860, 480, 320, 50, '微信订阅消息\u003cbr\u003e报名 / 成团模板', 'rounded=1;whiteSpace=wrap;html=1;')
MP = p.box(60, 380, 240, 60, '微信内置地图\u003cbr\u003e（附近页 / 选点页）', 'rounded=1;whiteSpace=wrap;html=1;')
p.edge(U, CF, 'HTTPS / callFunction', 'endArrow=block;html=1;')
p.edge(CF, DB, '', 'endArrow=block;html=1;')
p.edge(CF, CS, '', 'endArrow=block;html=1;')
p.edge(CF, SM, '', 'endArrow=block;html=1;')
p.edge(CF, AM, '', 'endArrow=block;html=1;')
p.edge(CF, SB, '', 'endArrow=block;html=1;')
p.edge(U, MP, '原生能力', 'endArrow=block;html=1;')
pages.append(p)

# ---------------- 5. 运行视图（时序） ----------------
p = Page('图5-运行视图-报名时序', 'page-5')
parts = [('页面 pages/detail', 60), ('services/activity', 290), ('utils/api', 500), ('云函数 gateway', 710), ('middleware', 950), ('云数据库', 1180), ('消息 / 订阅消息', 1400)]
ids = {}
for name, x in parts:
    ids[name] = p.box(x, 60, 200, 50, name, 'rounded=0;whiteSpace=wrap;html=1;fillColor=#f5f5f5;')
    p.box(x + 98, 110, 4, 700, '', 'rounded=0;html=1;fillColor=none;dashed=1;')
msgs = [
    (0, 1, 'join(id)'), (1, 2, "call('join', {id})"), (2, 3, 'wx.cloud.callFunction'),
    (3, 4, 'logger → ratelimit → auth → validate'), (4, 5, '读 activities.doc(id)'),
    (5, 4, '组局文档'), (4, 3, 'ctx（openid / user 档案）'),
    (3, 5, '更新 participants / count / status'), (5, 3, 'ok'),
    (3, 6, 'addMessage + 订阅消息（已授权时）'),
    (3, 2, '{ok:true, data:{activity, matched}}'), (2, 1, 'data'), (1, 0, '刷新人数与按钮'),
]
y = 160
for a, b, lab in msgs:
    p.edge(ids[parts[a][0]], ids[parts[b][0]], lab, 'endArrow=open;html=1;dashed=0;')
    y += 50
pages.append(p)

# ---------------- 合并成一个多页 drawio ----------------
def wrap(one):
    return '<mxfile host="app.diagrams.net" type="device" compressed="false">' + one + '</mxfile>'

# 合并版（多页，draw.io 底部页签切换）
xml = wrap(''.join(pg.xml() for pg in pages))
path = os.path.join(OUT, '校园组局-五张图.drawio')
open(path, 'w', encoding='utf-8').write(xml)
print('written', os.path.basename(path), os.path.getsize(path))

# 单页版：每个文件只有一张图，避免「打开后只看到一页」的困惑
for pg in pages:
    one = wrap(pg.xml())
    fp = os.path.join(OUT, pg.name + '.drawio')
    open(fp, 'w', encoding='utf-8').write(one)
    print('written', pg.name + '.drawio', os.path.getsize(fp))
# 校验 XML
import xml.dom.minidom as md
md.parseString(xml.encode('utf-8'))
print('xml ok, pages =', len(pages))