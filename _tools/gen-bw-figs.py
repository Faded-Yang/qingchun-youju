# -*- coding: utf-8 -*-
"""生成报告用的黑白线稿示意图（SimSun / 纯黑白 / 直线直角，老式教材风格）。
输出：docs/report/figs/bw/*.png
运行：python _tools/gen-bw-figs.py [name ...]
"""
import os, sys, math, subprocess
from PIL import Image, ImageChops

BASE = r'C:\Users\95959\WeChatProjects'
OUT = os.path.join(BASE, 'docs', 'report', 'figs', 'bw')
TMP = os.path.join(BASE, '_tools', '_bw_tmp')
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
SCALE = 2.6

def esc(t):
    return t.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

def est_width(t, size):
    w = 0.0
    for ch in t:
        if ord(ch) > 0x2e80:
            w += size
        elif ch == ' ':
            w += size * 0.32
        else:
            w += size * 0.56
    return w

def ell_edge(cx, cy, rx, ry, tx, ty):
    a = math.atan2((ty - cy) / ry, (tx - cx) / rx)
    return cx + rx * math.cos(a), cy + ry * math.sin(a)

class Fig:
    def __init__(self, name, w, h):
        self.name = name; self.w = w; self.h = h; self.s = []
        self.defs = ('<defs>'
            '<marker id="arr" viewBox="0 0 10 10" refX="9.3" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse"><path d="M0,1 L9.5,5 L0,9 z" fill="#000"/></marker>'
            '<marker id="open" viewBox="0 0 12 12" refX="10.5" refY="6" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M1.6,1.6 L10.4,6 L1.6,10.4" fill="none" stroke="#000" stroke-width="1.5"/></marker>'
            '<marker id="dia" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="8.5" markerHeight="8.5" orient="auto-start-reverse"><path d="M0,6 L6,1.5 L12,6 L6,10.5 z" fill="#000"/></marker>'
            '</defs>')
    def add(self, s): self.s.append(s)
    def text(self, x, y, t, size=12, anchor='middle', weight='normal', style='normal'):
        self.add('<text x="%.1f" y="%.1f" font-size="%s" text-anchor="%s" font-weight="%s" font-style="%s" fill="#000">%s</text>' % (x, y, size, anchor, weight, style, esc(t)))
    def label(self, x, y, t, size=10, anchor='middle', bg=True, pad=1.5):
        w = est_width(t, size)
        if bg:
            if anchor == 'middle': rx = x - w / 2 - pad
            elif anchor == 'start': rx = x - pad
            else: rx = x - w - pad
            self.add('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="#fff"/>' % (rx, y - size * 0.86, w + 2 * pad, size * 1.18))
        self.text(x, y, t, size, anchor)
    def box(self, cx, cy, w, h, lines, fs=11, lw=1.0, dash=False, lh=None):
        if isinstance(lines, str): lines = [lines]
        d = ' stroke-dasharray="4 3"' if dash else ''
        self.add('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="#fff" stroke="#000" stroke-width="%s"%s/>' % (cx - w / 2, cy - h / 2, w, h, lw, d))
        lh = lh or fs * 1.28
        y0 = cy - lh * len(lines) / 2 + lh * 0.76
        for i, ln in enumerate(lines):
            self.text(cx, y0 + i * lh, ln, fs)
    def ellipse(self, cx, cy, rx, ry, lines, fs=11.5, lw=1.05):
        if isinstance(lines, str): lines = [lines]
        self.add('<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="#fff" stroke="#000" stroke-width="%s"/>' % (cx, cy, rx, ry, lw))
        lh = fs * 1.28
        y0 = cy - lh * len(lines) / 2 + lh * 0.76
        for i, ln in enumerate(lines):
            self.text(cx, y0 + i * lh, ln, fs)
    def diamond(self, cx, cy, w, h, lines, fs=10.5, lw=1.0):
        if isinstance(lines, str): lines = [lines]
        pts = '%.1f,%.1f %.1f,%.1f %.1f,%.1f %.1f,%.1f' % (cx, cy - h / 2, cx + w / 2, cy, cx, cy + h / 2, cx - w / 2, cy)
        self.add('<polygon points="%s" fill="#fff" stroke="#000" stroke-width="%s"/>' % (pts, lw))
        lh = fs * 1.24
        y0 = cy - lh * len(lines) / 2 + lh * 0.76
        for i, ln in enumerate(lines):
            self.text(cx, y0 + i * lh, ln, fs)
    def seg(self, pts, dash=False, end=None, start=None, lw=1.0):
        d = ' stroke-dasharray="4 3"' if dash else ''
        me = ' marker-end="url(#%s)"' % end if end else ''
        ms = ' marker-start="url(#%s)"' % start if start else ''
        p = ' '.join('%.1f,%.1f' % (x, y) for x, y in pts)
        self.add('<polyline points="%s" fill="none" stroke="#000" stroke-width="%s"%s%s%s/>' % (p, lw, d, me, ms))
    def line(self, x1, y1, x2, y2, dash=False, end=None, start=None, lw=1.0):
        self.seg([(x1, y1), (x2, y2)], dash, end, start, lw)
    def comp(self, px, py, ux, uy, size=6.5):
        # 实心菱形（组合），中心在 p + 2*size*u 处，尖角在 p
        cx, cy = px + 2 * size * ux, py + 2 * size * uy
        nx, ny = -uy, ux
        pts = [(px, py), (cx + nx * size * 0.62, cy + ny * size * 0.62), (px + 4 * size * ux, py + 4 * size * uy), (cx - nx * size * 0.62, cy - ny * size * 0.62)]
        self.add('<polygon points="%s" fill="#000" stroke="#000" stroke-width="0.8"/>' % ' '.join('%.1f,%.1f' % p for p in pts))
    def actor(self, x, y, name, fs=12):
        self.add('<circle cx="%.1f" cy="%.1f" r="7.5" fill="none" stroke="#000" stroke-width="1.15"/>' % (x, y))
        self.line(x, y + 7.5, x, y + 28, lw=1.15)
        self.line(x - 10, y + 15, x + 10, y + 15, lw=1.15)
        self.line(x, y + 28, x - 8, y + 43, lw=1.15)
        self.line(x, y + 28, x + 8, y + 43, lw=1.15)
        self.text(x, y + 58, name, fs)
    def endn(self, x, y):
        self.add('<circle cx="%.1f" cy="%.1f" r="7.5" fill="#fff" stroke="#000" stroke-width="1.15"/>' % (x, y))
        self.add('<circle cx="%.1f" cy="%.1f" r="4.2" fill="#000"/>' % (x, y))
    def render(self):
        os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
        body = '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">%s%s</svg>' % (self.w, self.h, self.w, self.h, self.defs, ''.join(self.s))
        html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}svg{display:block;font-family:"SimSun","Songti SC","STSong","NSimSun",serif}</style></head><body>' + body + '</body></html>'
        hp = os.path.join(TMP, self.name + '.html')
        open(hp, 'w', encoding='utf-8').write(html)
        png = os.path.join(OUT, self.name + '.png')
        if os.path.exists(png): os.remove(png)
        cmd = [CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars',
               '--force-device-scale-factor=%s' % SCALE,
               '--window-size=%d,%d' % (self.w, self.h),
               '--screenshot=' + png, 'file:///' + hp.replace('\\', '/')]
        subprocess.run(cmd, capture_output=True, timeout=180)
        if not os.path.exists(png):
            print('FAILED', self.name); return None
        im = Image.open(png).convert('RGB')
        bg = Image.new('RGB', im.size, (255, 255, 255))
        bbox = ImageChops.difference(im, bg).getbbox()
        if bbox:
            pad = 10
            bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(im.size[0], bbox[2] + pad), min(im.size[1], bbox[3] + pad))
            im = im.crop(bbox); im.save(png)
        print('OK', self.name, im.size)
        return im

# ============================================================ 图 2-1 用例图
def fig_usecase():
    f = Fig('fig2-1-usecase', 1000, 740)
    f.add('<rect x="190" y="22" width="795" height="706" fill="none" stroke="#000" stroke-width="1" stroke-dasharray="5 4"/>')
    f.text(590, 42, '青春有局 · 校园组局小程序', 13, 'middle', 'bold')
    f.actor(70, 70, '访客')
    f.actor(70, 330, '认证学生')
    f.actor(70, 580, '管理员')
    E = lambda x, y, rx, t: f.ellipse(x, y, rx, 17, t, 11.5)
    E(392, 74, 64, '浏览组局列表'); E(392, 118, 64, '查看组局详情')
    stud = [(545, 228, '发布组局'), (545, 282, '报名参加组局'), (545, 336, '退出组局'), (545, 390, '取消组局'), (545, 444, '附近组局'), (545, 498, '组局内聊天'), (545, 552, '接收通知')]
    for x, y, t in stud: E(x, y, 60, t)
    E(790, 196, 64, '校园认证')
    E(800, 282, 68, '校验认证与名额')
    E(812, 552, 64, '订阅消息推送')
    adm = [(372, 600, '审核认证申请'), (372, 648, '下架组局'), (372, 696, '禁言用户')]
    for x, y, t in adm: E(x, y, 60, t)
    for (ex, ey, tx, ty) in [(392, 74, 70, 85), (392, 118, 70, 85)]:
        px, py = ell_edge(ex, ey, 64, 17, tx, ty)
        f.line(tx + 4, ty + 20, px, py, lw=0.9)
    for (x, y, t) in stud:
        px, py = ell_edge(x, y, 60, 17, 70, 340)
        f.line(75, 348, px, py, lw=0.9)
    for (x, y, t) in adm:
        px, py = ell_edge(x, y, 60, 17, 70, 590)
        f.line(75, 592, px, py, lw=0.9)
    f.line(605, 228, 726, 196, dash=True, end='open', lw=0.9)
    f.label(668, 204, '«include»', 9.5)
    f.line(605, 282, 732, 282, dash=True, end='open', lw=0.9)
    f.label(670, 272, '«include»', 9.5)
    f.line(605, 552, 748, 552, dash=True, end='open', lw=0.9)
    f.label(678, 542, '«extend»', 9.5)
    return f

# ============================================================ 图 3-1 逻辑视图
def fig_logical():
    f = Fig('fig3-1-logical', 1000, 360)
    f.text(30, 22, '小程序端（miniprogram-1/）', 11.5, 'start', 'bold')
    f.text(590, 22, '云函数 gateway（Node.js）', 11.5, 'start', 'bold')
    f.box(270, 58, 440, 36, 'pages/ · 16 个页面（只做交互与渲染）', 12)
    f.box(120, 124, 160, 46, ['blocks/ · 7 个复用块', 'components/ 基础组件'], 10)
    f.box(270, 124, 120, 46, ['store/', '全局状态'], 10)
    f.box(418, 124, 150, 46, ['styles/', '设计令牌'], 10)
    f.box(270, 198, 440, 44, ['services/ · 6 个领域服务', 'activity / user / admin / geo / message / circle'], 10.8)
    f.box(148, 262, 210, 36, 'utils/api.js · 唯一云函数出口', 10.3)
    f.box(392, 262, 190, 36, 'utils/error.js · 错误码表', 10.3)
    # arrows left
    for tx in (120, 270, 418):
        f.line(270 if tx == 270 else (150 if tx == 120 else 390), 76, tx, 101, end='arr', lw=0.9)
    f.line(490, 58, 520, 58, lw=0.9); f.line(520, 58, 520, 198, lw=0.9); f.line(520, 198, 490, 198, end='arr', lw=0.9)
    f.label(530, 130, '调用', 9.5, 'start')
    f.line(230, 220, 165, 244, end='arr', lw=0.9)
    f.line(330, 220, 380, 244, end='arr', lw=0.9)
    # right stack
    f.box(770, 48, 250, 28, 'index.js · 云函数入口', 10.6)
    f.box(770, 102, 350, 42, ['middleware/ 中间件管道', 'logger → ratelimit → auth → validate'], 9.8)
    f.box(770, 162, 350, 40, ['router.js · 39 个 action', '声明式路由：auth 档位 + schema + 频控'], 9.8)
    f.box(770, 222, 350, 40, ['actions/ · 6 个业务模块', 'user / activity / msg / geo / chat / admin'], 9.8)
    f.box(770, 286, 380, 44, ['lib/ · 基础库', 'db / user / amap / mailer / notify / format / studentno'], 9.4)
    for y1, y2 in [(62, 81), (123, 142), (182, 202), (242, 264)]:
        f.line(770, y1, 770, y2, end='arr', lw=0.9)
    # api -> gateway
    f.seg([(148, 280), (148, 340), (545, 340), (545, 48), (645, 48)], end='arr', lw=0.9)
    f.label(340, 334, 'wx.cloud.callFunction', 9.8)
    return f

# ============================================================ 图 3-2 开发视图
def fig_dev():
    f = Fig('fig3-2-dev', 1030, 520)
    f.add('<rect x="20" y="40" width="960" height="128" fill="none" stroke="#000" stroke-width="0.9" stroke-dasharray="5 4"/>')
    f.add('<rect x="20" y="188" width="960" height="132" fill="none" stroke="#000" stroke-width="0.9" stroke-dasharray="5 4"/>')
    f.add('<rect x="20" y="350" width="960" height="150" fill="none" stroke="#000" stroke-width="0.9" stroke-dasharray="5 4"/>')
    f.label(30, 56, '① miniprogram-1/ · 小程序端（WXML / WXSS / JavaScript）', 11, 'start')
    f.label(30, 204, '② cloudfunctions/gateway/ · 单入口云函数（Node.js）', 11, 'start')
    f.label(30, 366, '③ 工程化 · 配置 · 文档', 11, 'start')
    f.box(150, 90, 190, 30, 'pages/ · 16 个页面', 10.5)
    f.box(440, 90, 200, 30, 'services/ · 6 个领域服务', 10.5)
    f.box(730, 90, 220, 30, 'utils/api.js · 唯一云函数出口', 10.3)
    f.box(150, 136, 270, 28, 'blocks/ · 7 个复用块 + components/ 基础组件', 9.2)
    f.box(510, 136, 250, 28, 'store/ · 全局状态 + styles/ · 设计令牌', 9.2)
    f.line(245, 90, 340, 90, end='arr', lw=0.9)
    f.line(540, 90, 620, 90, end='arr', lw=0.9)
    f.line(150, 105, 150, 122, end='arr', lw=0.9)
    f.line(200, 105, 420, 122, end='arr', lw=0.9)
    f.box(75, 262, 90, 30, ['index.js'], 10)
    f.box(262, 262, 258, 44, ['middleware/ 管道', 'logger→ratelimit→auth→validate'], 8.8)
    f.box(489, 262, 170, 36, ['router.js', '39 个 action'], 10)
    f.box(661, 262, 150, 36, ['actions/', '6 个业务模块'], 10)
    f.box(858, 262, 220, 44, ['lib/ · 基础库', 'db / user / amap / mailer / notify', 'format / studentno'], 8.8)
    for x1, x2 in [(120, 133), (391, 404), (574, 586), (736, 748)]:
        f.line(x1, 262, x2, 262, end='arr', lw=0.9)
    f.box(170, 430, 280, 46, ['_tools/ · 工程脚本', 'check-all · gwtest(178) · gen-tokens', 'gen-report · shots'], 8.8)
    f.box(500, 430, 230, 46, ['配置', 'app.json · project.config.json', 'config.js'], 8.8)
    f.box(820, 430, 230, 46, ['docs/', 'HANDOFF · LEDGER · report'], 9)
    # api -> index
    f.seg([(730, 105), (730, 176), (75, 176), (75, 247)], end='arr', lw=0.9)
    f.label(420, 171, 'wx.cloud.callFunction', 9.6)
    # tools -> CF / MP
    f.seg([(170, 407), (170, 320), (150, 320)], end='arr', dash=True, lw=0.9)
    f.seg([(40, 430), (8, 430), (8, 136), (16, 136)], end='arr', dash=True, lw=0.9)
    f.label(215, 343, '静态门禁 / 差分测试', 9, 'start')
    # config -> MP
    f.seg([(500, 453), (500, 492), (995, 492), (995, 100), (980, 100)], end='arr', lw=0.9)
    f.label(1006, 280, '配置', 9, 'middle')
    return f

# ============================================================ 图 3-3 物理视图
def fig_physical():
    f = Fig('fig3-3-physical', 1000, 470)
    f.box(110, 220, 150, 56, ['微信客户端', 'iOS / Android'], 11.5)
    f.add('<rect x="250" y="70" width="510" height="345" fill="none" stroke="#000" stroke-width="1.1"/>')
    f.label(262, 88, '微信云开发', 11.5, 'start')
    f.box(470, 148, 230, 44, ['云函数 gateway', '（Node.js 运行时）'], 10.5)
    f.box(470, 245, 330, 58, ['云数据库（11 个集合）', 'users / activities / activity_participants / verifications', 'messages / schools / chat / chat_bans / chat_flags / verify_codes / admins'], 8.0)
    f.box(352, 360, 160, 40, ['云存储', 'verify/ · avatar/'], 9.8)
    f.box(610, 360, 200, 44, ['微信订阅消息', '报名 / 成团 模板'], 9.8)
    f.box(890, 112, 190, 46, ['QQ 邮箱 SMTP', '（校园邮箱验证码）'], 10)
    f.box(890, 242, 200, 52, ['高德 Web 服务', 'geocode / regeo / poiAround'], 9.6)
    f.box(890, 380, 200, 44, ['微信内置地图', '（附近页 / 选点页）'], 9.8)
    # client -> cloud function
    f.line(185, 220, 355, 155, end='arr', lw=0.95)
    f.label(240, 180, 'wx.cloud.callFunction', 8.8, 'start')
    # gateway -> smtp / amap
    f.line(585, 138, 795, 113, end='arr', lw=0.95)
    f.label(672, 118, 'SMTP（HTTPS）', 8.8)
    f.line(585, 160, 790, 235, end='arr', lw=0.95)
    f.label(680, 200, 'HTTPS', 8.8)
    # gateway -> db / storage / sub
    f.line(470, 170, 470, 216, end='arr', lw=0.95)
    f.seg([(355, 148), (272, 148), (272, 360), (272, 360)], lw=0.95)
    f.line(272, 360, 272, 360, lw=0.1)
    f.line(272, 360, 272, 360, lw=0.1)
    f.line(272, 340, 272, 360, lw=0.1)
    f.line(272, 360, 272, 360, lw=0.1)
    f.line(272, 340, 272, 360, end='arr', lw=0.95)
    f.seg([(560, 170), (660, 170), (660, 338)], end='arr', lw=0.95)
    # client -> map
    f.seg([(110, 248), (110, 442), (790, 442), (890, 442), (890, 402)], end='arr', lw=0.95)
    f.label(450, 436, '原生能力（getLocation / chooseLocation 等）', 9.2)
    return f

# ============================================================ 图 3-4 运行视图（时序）
def fig_sequence():
    f = Fig('fig3-4-sequence', 1050, 590)
    xs = [55, 200, 335, 520, 690, 830, 980]
    heads = [['页面', 'detail.js'], ['services/', 'activity'], ['utils/', 'api.js'], ['云函数', 'gateway'], ['middleware', '（中间件）'], ['云数据库', '(11 个集合)'], ['站内消息/', '订阅消息']]
    for x, h in zip(xs, heads):
        f.box(x, 38, 96, 36, h, 9.8)
    for x in xs:
        f.add('<line x1="%.1f" y1="56" x2="%.1f" y2="575" stroke="#000" stroke-width="0.8" stroke-dasharray="3 3"/>' % (x, x))
    P, S, A, G, W, D, N = xs
    msgs = [
        (P, S, '1: join(id)', False),
        (S, A, "2: call('join', { id })", False),
        (A, G, '3: wx.cloud.callFunction', False),
        (G, W, '4: logger→ratelimit→auth(user)→validate(schema)', False),
        (W, G, '5: ctx（openid / user 档案）', True),
        (G, D, '6: 读 activities.doc(id)', False),
        (D, G, '7: 组局文档', True),
        (G, D, '9: 事务：写 activity_participants，更新 count / status / matchedAt', False),
        (D, G, '10: ok', True),
        (G, D, '11: 读 activity_participants + users（组装 participants / owner）', False),
        (D, G, '12: 报名者与发起人视图', True),
        (G, N, '13: addMessage（报名成功 / 成团）；订阅消息（已授权）', False),
        (G, A, '14: { ok, data: { activity, matched } }', True),
        (A, S, '15: data', True),
        (S, P, '16: 刷新人数与按钮', True),
    ]
    y = 86
    for (x1, x2, lab, ret) in msgs:
        if lab.startswith('9:'):
            f.seg([(G, y - 18), (G + 40, y - 18), (G + 40, y - 4), (G, y - 4)], end='arr', lw=0.9)
            f.label(G + 48, y - 8, '8: 业务校验（7 条备选流）', 9, 'start')
            y += 20
        f.line(x1, y, x2, y, dash=ret, end='arr', lw=0.95)
        f.label((x1 + x2) / 2, y - 5, lab, 9.0)
        y += 29
    return f

# ============================================================ 图 2-2 活动图
def fig_activity():
    f = Fig('fig2-2-activity', 760, 960)
    cx = 300
    f.add('<circle cx="300" cy="26" r="8" fill="#000"/>')
    f.line(300, 34, 300, 41, end='arr', lw=0.95)
    f.box(cx, 56, 270, 28, '浏览组局列表 / 查看组局详情', 10)
    f.line(300, 70, 300, 85, end='arr', lw=0.95)
    f.box(cx, 100, 230, 28, '提交报名申请', 10)
    f.line(300, 114, 300, 131, end='arr', lw=0.95)
    f.diamond(cx, 168, 330, 72, ['报名校验通过？', '（登录 / 认证 / 组局有效 /', '时间 / 名额 / 未重复报名）'], 9.0)
    f.label(310, 216, '是', 9.2)
    f.line(300, 204, 300, 220, end='arr', lw=0.95)
    f.line(465, 168, 473, 168, end='arr', lw=0.95)
    f.label(462, 160, '否', 9.2)
    f.box(612, 168, 276, 64, ['任一项不通过：提示错误', 'NOT_VERIFIED / NOT_FOUND / LOCKED', 'ACT_CLOSED / OWN_ACT /', 'ACT_STARTED / DUP_JOIN'], 8.2)
    f.line(612, 200, 612, 222, end='arr', lw=0.95)
    f.endn(612, 232)
    f.label(626, 236, '报名失败', 9.2, 'start')
    f.box(cx, 240, 300, 38, ['开启事务：写入报名记录', 'count ← count + 1'], 9.6)
    f.line(300, 259, 300, 279, end='arr', lw=0.95)
    f.diamond(cx, 306, 224, 52, '人数达到 needNum？', 9.5)
    f.label(310, 274, '是', 9.2)
    f.line(300, 332, 300, 355, end='arr', lw=0.95)
    f.label(314, 346, '是', 9.2)
    f.line(412, 306, 473, 304, end='arr', lw=0.95)
    f.label(444, 298, '否', 9.2)
    f.box(612, 304, 276, 34, '状态保持 recruiting（继续招募）', 9.2)
    f.box(cx, 376, 310, 40, ['状态置 matched，记录 matchedAt', '建群并通知全部参与者'], 9.4)
    f.seg([(612, 321), (612, 440), (477, 440)], end='arr', lw=0.95)
    f.line(300, 396, 300, 419, end='arr', lw=0.95)
    f.box(cx, 440, 350, 40, ['写站内消息（报名成功 / 已满员成团）', '已授权时同时发送订阅消息'], 9.2)
    f.line(300, 460, 300, 478, end='arr', lw=0.95)
    f.box(cx, 492, 290, 26, '报名成功（等待成团 / 已满员成团）', 9.2)
    f.line(300, 505, 300, 522, end='arr', lw=0.95)
    f.box(cx, 536, 210, 26, '参与者主动退出组局', 9.6)
    f.line(300, 549, 300, 571, end='arr', lw=0.95)
    f.diamond(cx, 600, 276, 56, '仍在报名名单中？', 9.6)
    f.label(310, 638, '是', 9.2)
    f.line(300, 628, 300, 643, end='arr', lw=0.95)
    f.line(438, 600, 473, 600, end='arr', lw=0.95)
    f.label(456, 592, '否', 9.2)
    f.box(612, 600, 276, 32, '提示「你尚未报名该组局」', 9.2)
    f.line(612, 616, 612, 632, end='arr', lw=0.95)
    f.endn(612, 642)
    f.label(626, 646, '退出失败', 9.2, 'start')
    f.box(cx, 664, 320, 40, ['开启事务：删除报名记录', 'count ← count − 1'], 9.6)
    f.line(300, 684, 300, 706, end='arr', lw=0.95)
    f.diamond(cx, 736, 306, 58, ['原为 matched 且', 'count < needNum？'], 9.4)
    f.line(453, 736, 473, 736, end='arr', lw=0.95)
    f.label(463, 728, '是', 9.2)
    f.box(612, 736, 276, 42, ['状态回退 recruiting', '名额重新开放'], 9.2)
    f.label(310, 776, '否', 9.2)
    f.line(300, 765, 300, 780, end='arr', lw=0.95)
    f.box(cx, 796, 290, 30, '保持 matched，仅成员数减少', 9.2)
    f.box(cx, 884, 350, 44, ['写站内消息给发起者', '（有人退出 / 名额重新开放）'], 9.4)
    f.seg([(612, 757), (612, 884), (477, 884)], end='arr', lw=0.95)
    f.seg([(300, 811), (300, 861)], end='arr', lw=0.95)
    f.line(300, 906, 300, 925, end='arr', lw=0.95)
    f.endn(300, 936)
    f.label(314, 940, '退出成功', 9.2, 'start')
    # 并发约定
    f.add('<rect x="482" y="462" width="272" height="116" fill="#fff" stroke="#000" stroke-width="0.9" stroke-dasharray="4 3"/>')
    f.text(492, 478, '并发与边界约定', 9.2, 'start', 'bold')
    notes = ['① 报名 / 退出均在事务中串行提交，', '   同一组局逐个落库；',
             '② 以库内 count 为唯一口径逐笔加减，', '   极端并发下不超卖、不漏减；',
             '③ 状态回迁仅由跨过阈值的事务触发一次；', '④ 通知按组局聚合去重：多人同时退出',
             '   只提醒一次；⑤ 退出不自动取消组局，', '   是否取消由发起者决定。']
    for i, t in enumerate(notes):
        f.text(492, 493 + i * 11.4, t, 7.8, 'start')
    return f


def uml_class(f, cx, cy, w, name, stereo, attrs, methods, name_fs=12.5, fs=10.4, lh=12.8):
    name_h = 32 if stereo else 21
    attr_h = (len(attrs) * lh + 6) if attrs else 0
    meth_h = (len(methods) * lh + 6) if methods else 0
    h = name_h + attr_h + meth_h
    top = cy - h / 2; left = cx - w / 2
    f.add('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="#fff" stroke="#000" stroke-width="1.05"/>' % (left, top, w, h))
    if stereo:
        f.text(cx, top + 11, stereo, 8.8, 'middle', 'normal', 'italic')
        f.text(cx, top + 25.5, name, name_fs, 'middle', 'bold')
    else:
        f.text(cx, top + 15, name, name_fs, 'middle', 'bold')
    sep = top + name_h
    if attrs:
        f.line(left, sep, left + w, sep, lw=0.75)
        for i, a in enumerate(attrs):
            f.text(left + 6, sep + 11 + i * lh, a, fs, 'start')
        sep += attr_h
    if methods:
        f.line(left, sep, left + w, sep, lw=0.85)
        for i, a in enumerate(methods):
            f.text(left + 6, sep + 11 + i * lh, a, fs, 'start')
    return {'top': top, 'bot': top + h, 'left': left, 'right': left + w}

# ============================================================ 图 6-2 类图
def fig_class():
    f = Fig('fig6-2-class', 1300, 760)
    b_u = uml_class(f, 330, 330, 200, 'User', '«entity»',
        ['- openid: String', '- nick: String', '- avatar: String', '- school: String', '- verifyStatus: String', '- subMap: Object'],
        ['+ login()', '+ updateProfile(p)', '+ verify(p)', '+ reportSubs(tmpls)'])
    b_v = uml_class(f, 130, 110, 170, 'Verification', '«entity»',
        ['- _id: String', '- openid: String', '- school: String', '- studentNo: String', '- name: String', '- status: String'], [])
    b_a = uml_class(f, 850, 330, 220, 'Activity', '«entity»',
        ['- _id: String', '- ownerOpenid: String', '- title: String', '- needNum: Number', '- count: Number', '- status: String', '- startTime: Number'],
        ['+ publish(p)', '+ join(p)', '+ leave(p)', '+ cancel(p)'])
    b_p = uml_class(f, 1120, 220, 190, 'ActivityParticipant', '«entity»',
        ['- _id: String', '- activityId: String', '- openid: String', '- joinedAt: Number'], [])
    b_s = uml_class(f, 640, 90, 160, 'School', '«entity»',
        ['- school: String', '- users: Number', '- acts: Number'],
        ['+ schoolStats(s)', '+ schoolIncr(f)'])
    b_ad = uml_class(f, 95, 500, 160, 'Admin', '«entity»',
        ['- openid: String', '- nick: String'],
        ['+ adminReview(p)', '+ adminCancelAct(p)', '+ adminBan(p)'])
    b_m = uml_class(f, 520, 650, 190, 'Message', '«entity»',
        ['- _id: String', '- to: String', '- title: String', '- content: String', '- read: Boolean'],
        ['+ addMessage(...)', '+ myMessages(p)'])
    b_c = uml_class(f, 890, 640, 190, 'ChatMessage', '«entity»',
        ['- _id: String', '- roomId: String', '- from: String', '- text: String', '- createdAt: Number'],
        ['+ chatPull(p)', '+ chatSend(p)'])
    # 1 User - Verification
    f.line(295, 250, 172, 167, end='arr', lw=0.9)
    f.label(302, 241, '1', 9, 'middle'); f.label(186, 180, '0..*', 9); f.label(244, 200, '认证记录', 9.3)
    # 2 User - Admin
    f.line(233, 388, 150, 446, end='arr', lw=0.95)
    f.label(220, 398, '1', 9); f.label(142, 438, '0..1', 9); f.label(192, 426, '激活', 9.3)
    # 3 User - Activity (发布)
    f.seg([(430, 310), (740, 310)], end='arr', lw=0.95)
    f.label(436, 300, '1', 9); f.label(720, 300, '0..*', 9); f.label(585, 298, '发布', 9.3)
    # 4 User - Activity (报名 M:N)
    f.seg([(430, 366), (740, 366)], end='arr', lw=0.95)
    f.label(442, 362, '0..*', 9); f.label(712, 362, '0..*', 9); f.label(585, 387, '报名 M:N', 9.3)
    # 5 Activity - ActivityParticipant (composition)
    f.line(960, 283, 1025, 240, lw=0.95)
    f.comp(960, 283, 0.82, -0.57)
    f.label(982, 262, '1', 9); f.label(1010, 272, '0..*', 9, 'end'); f.label(1002, 306, 'activityId', 9, 'start')
    # 6 User - ActivityParticipant (报名者 openid)
    f.seg([(385, 250), (385, 212), (1025, 212)], lw=0.95)
    f.seg([(1005, 212), (1025, 212)], end='arr', lw=0.95)
    f.label(398, 230, '1', 9); f.label(1012, 224, '0..*', 9, 'end'); f.label(690, 204, '报名者（openid）', 9.3)
    # 7 User - School
    f.line(330, 250, 578, 144, end='arr', lw=0.95)
    f.label(352, 238, '0..*', 9, 'start'); f.label(590, 160, '0..1', 9, 'start'); f.label(452, 186, '当前学校', 9.3)
    # 8 Activity - School
    f.line(850, 243, 706, 144, end='arr', lw=0.95)
    f.label(858, 234, '0..*', 9, 'start'); f.label(704, 162, '0..1', 9, 'end'); f.label(795, 186, '同校', 9.3)
    # 9 User - Message
    f.line(300, 411, 480, 583, end='arr', lw=0.95)
    f.label(310, 427, '1', 9); f.label(474, 570, '0..*', 9); f.label(380, 498, '接收（to）', 9.3)
    # 10 Activity - Message
    f.line(790, 417, 590, 583, end='arr', lw=0.95)
    f.label(782, 434, '0..*', 9); f.label(600, 572, '0..*', 9); f.label(700, 512, '关联（actId 可空）', 9.3)
    # 11 Activity - ChatMessage
    f.line(890, 417, 895, 573, end='arr', lw=0.95)
    f.label(878, 432, '1', 9); f.label(904, 562, '0..*', 9); f.label(936, 498, 'roomId', 9.3)
    # 12 User - ChatMessage
    f.line(380, 411, 820, 573, end='arr', lw=0.95)
    f.label(394, 428, '1', 9); f.label(808, 564, '0..*', 9); f.label(470, 470, '发言（from）', 9.3)
    f.text(20, 746, '注：图中为核心领域类（与集合一一对应）；VerifyCode、ChatBan、ChatFlag 三个治理类见 6.2 节 E-R 图与 6.4 节表结构。', 9.2, 'start')
    return f

# ============================================================ 图 6-1 E-R 图（Chen 记法）
def fig_er():
    f = Fig('fig6-1-er', 1300, 760)
    def ent(cx, cy, w, name, pk, fs=10.8, lh=15.5):
        f.box(cx, cy, w, 42, [name, pk], fs, lh=lh)
        tw = est_width(pk, fs)
        yb = cy + lh * 0.76 + 2.6
        f.add('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="#000" stroke-width="0.75"/>' % (cx - tw / 2, yb, cx + tw / 2, yb))
    def rel(cx, cy, t, w=72, h=32):
        f.diamond(cx, cy, w, h, t, 9.8)
    # entities
    ent(640, 64, 128, '学校 schools', 'PK 校名 school', 10.8)
    ent(330, 390, 128, '用户 users', 'PK openid', 11.2, 16)
    ent(890, 390, 136, '组局 activities', 'PK _id', 11.2, 16)
    ent(1010, 190, 160, '报名 activity_participants', 'PK _id（组局_用户）', 9.8, 15)
    ent(130, 160, 140, '认证记录 verifications', 'PK _id（用户_学校）', 9.8, 15)
    ent(360, 130, 128, '验证码 verify_codes', 'PK _id', 10.2)
    ent(90, 380, 118, '管理员 admins', 'PK openid', 10.8)
    ent(90, 590, 118, '禁言 chat_bans', 'PK openid', 10.8)
    ent(520, 660, 132, '违规留痕 chat_flags', 'PK _id', 10.4)
    ent(1215, 340, 126, '站内消息 messages', 'PK _id', 10.6)
    ent(1010, 650, 118, '群聊消息 chat', 'PK _id', 10.8)
    # relations & lines
    # 归属 schools - users
    f.line(600, 85, 420, 322); rel(490, 235, '归属', 70, 32)
    f.line(490, 251, 330, 368); 
    f.label(575, 125, '0..1', 8.8); f.label(420, 330, 'N', 8.8)
    # 统计 schools - activities
    f.line(700, 85, 760, 200); rel(780, 220, '统计', 70, 32); f.line(800, 236, 870, 368)
    f.label(690, 115, '0..1', 8.8); f.label(860, 330, 'N', 8.8)
    # 发布 users - activities
    f.line(394, 378, 610, 330); rel(646, 330, '发布', 72, 32); f.line(682, 330, 822, 378)
    f.label(432, 366, '1', 8.8); f.label(800, 362, 'N', 8.8)
    # 报名 M:N users - activity_participants
    f.line(392, 375, 614, 285); rel(650, 285, '报名', 72, 32); f.line(686, 286, 935, 186)
    f.label(446, 350, 'M', 8.8); f.label(905, 200, 'N', 8.8)
    # 接收 users - messages
    f.line(385, 368, 1005, 344); rel(1040, 347, '接收', 70, 30); f.line(1075, 342, 1153, 340)
    f.label(500, 352, '1', 8.8); f.label(1128, 330, 'N', 8.8)
    # 关联 activities - messages
    f.line(958, 396, 1085, 398); rel(1085, 398, '关联', 70, 30); f.line(1120, 389, 1190, 361)
    f.label(978, 388, '0..N', 8.6); f.label(1150, 368, '0..N', 8.6)
    # 认证 users - verifications
    f.line(300, 368, 225, 265); rel(228, 264, '认证', 70, 30); f.line(207, 248, 170, 182)
    f.label(290, 352, '1', 8.8); f.label(184, 198, 'N', 8.8)
    # 申请 users - verify_codes
    f.line(350, 368, 356, 245); rel(356, 245, '申请', 70, 30); f.line(358, 230, 360, 151)
    f.label(342, 340, '1', 8.8); f.label(362, 178, 'N', 8.8)
    # 激活 users - admins
    f.line(280, 390, 210, 385); rel(210, 385, '激活', 70, 30); f.line(175, 383, 149, 380)
    f.label(252, 372, '1', 8.8); f.label(160, 368, '0..1', 8.6)
    # 禁言 users - chat_bans
    f.line(300, 412, 215, 490); rel(215, 490, '禁言', 70, 30); f.line(196, 505, 120, 569)
    f.label(290, 424, '1', 8.8); f.label(136, 556, '0..1', 8.6)
    # 触发 users - chat_flags
    f.line(340, 412, 430, 540); rel(430, 540, '触发', 70, 30); f.line(440, 555, 490, 639)
    f.label(350, 428, '1', 8.8); f.label(486, 618, 'N', 8.8)
    # 记录 activities - chat_flags
    f.line(850, 412, 730, 520); rel(730, 520, '记录', 70, 30); f.line(710, 537, 584, 650)
    f.label(852, 428, '1', 8.8); f.label(596, 638, 'N', 8.8)
    # 发送 users - chat
    f.line(365, 412, 610, 505); rel(610, 505, '发送', 70, 30); f.line(635, 518, 951, 650)
    f.label(382, 428, '1', 8.8); f.label(932, 636, 'N', 8.8)
    # 拥有 activities - chat
    f.line(910, 412, 985, 520); rel(985, 520, '拥有', 70, 30); f.line(996, 536, 1040, 629)
    f.label(904, 428, '1', 8.8); f.label(1036, 610, 'N', 8.8)
    # 包含 activities - activity_participants
    f.line(930, 368, 990, 300); rel(1015, 285, '包含', 70, 30); f.line(1035, 274, 1040, 212)
    f.label(925, 338, '1', 8.8); f.label(1042, 226, 'N', 8.8)
    f.label(20, 746, '说明：矩形为实体（11 个集合），菱形为联系，连线两端 1 / N / M 为基数（N 表示多端）；下划线 PK 为主键；除 activity_participants、verifications 为关联/记录实体外，其余为独立实体。', 9.0, 'start')
    return f


ALL = {'usecase': fig_usecase, 'activity': fig_activity, 'logical': fig_logical, 'dev': fig_dev, 'physical': fig_physical, 'sequence': fig_sequence, 'class': fig_class, 'er': fig_er}

if __name__ == '__main__':
    names = sys.argv[1:] or list(ALL.keys())
    for n in names:
        if n not in ALL:
            print('unknown', n); continue
        ALL[n]().render()
