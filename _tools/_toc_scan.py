from pypdf import PdfReader
r = PdfReader(r'C:\Users\95959\WeChatProjects\docs\report\青春有局-小组项目报告.pdf')
print('pages', len(r.pages))
for i in [0,1,2,3]:
    t = (r.pages[i].extract_text() or '').replace('\n',' | ')[:300]
    print('P%d:' % (i+1), t)
print('--- all page first lines ---')
for i,p in enumerate(r.pages):
    t = (p.extract_text() or '').strip().split('\n')
    print(i+1, (t[0][:60] if t else ''), ' / ', (t[1][:50] if len(t)>1 else ''))