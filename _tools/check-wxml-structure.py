# WXML 结构自查：把 mini program 方言改写成标准 XML 再用 lxml 解析。
# wxml 编译失败时页面是空白（就一张灰屏），node --check 查不出来 —— 静态能查的只有这里。
#   wx:if / bind:tap 这类带冒号的属性名在 XML 里不合法，先替换成下划线。
import sys
import lxml.etree as ET

FILES = [
    r'C:\Users\95959\WeChatProjects\miniprogram-1\pages\profile-edit\profile-edit.wxml',
    r'C:\Users\95959\WeChatProjects\miniprogram-1\pages\admin\admin.wxml',
]

fail = 0
for f in FILES:
    src = open(f, encoding='utf-8').read()
    # XML 注释里不能出现 --（wxml 允许），先把注释整块抠掉再校验标签结构
    import re
    body = re.sub(r'<!--.*?-->', '', src, flags=re.S)
    body = body.replace('wx:', 'wx_').replace('bind:', 'bind_').replace('catch:', 'catch_')
    # wxml 允许无值布尔属性（scroll-y / password），XML 不允许 —— 补上空值再校验
    body = re.sub(r'\s(wx_else|wx_if|wx_elif|scroll-y|scroll-x|password|enhanced|disabled)(?=[\s>/])', r' \1=""', body)
    # 表达式里的 && / < / > 在属性值里对 XML 合法（& 需要转义）
    body = body.replace('&&', '&amp;&amp;')
    body = '<root>' + body + '</root>'
    try:
        root = ET.fromstring(body.encode('utf-8'))
    except Exception as e:
        fail += 1
        print('  FAIL  %s -> %s' % (f, e))
        continue
    tags = [el.tag for el in root.iter()]
    print('  ok    %s（%d 个节点，根级 %d 个）' % (f, len(tags) - 1, len(root)))
    # 自查：所有自闭合/成对标签之外，顺手数一下每个标签的出现次数，人工扫一眼
    from collections import Counter
    print('        ' + ', '.join('%s=%d' % (k, v) for k, v in sorted(Counter(tags).items())))

print('结果：%s' % ('OK' if not fail else '%d 处结构错误' % fail))
sys.exit(1 if fail else 0)
