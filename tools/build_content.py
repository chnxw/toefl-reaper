"""Parse hand-written content (content/*.txt) into JSON for the app, with validation."""
import json, re, sys
OUT = sys.argv[1]
C = 'content/'
def lines(fn):
    for l in open(C + fn, encoding='utf-8'):
        l = l.rstrip('\n')
        if l.startswith('# ') or l == '#' or l.startswith('# Format'): continue
        yield l
def split_opts(s): return [o.strip() for o in s.split(' | ')]

# grammar
topics, cur = [], None
for l in lines('grammar.txt'):
    if l.startswith('## '):
        tid, zh, en, lv = [x.strip() for x in l[3:].split('|')]
        cur = {'id': tid, 'zh': zh, 'en': en, 'lv': lv, 'rule': [], 'items': []}; topics.append(cur)
    elif l.startswith('RULE:'): cur['rule'].append(l[5:].strip())
    elif l.startswith('MC:'):
        q, o, a, x = [p.strip() for p in l[3:].split('||')]
        o = split_opts(o); a = int(a)
        assert len(o) == 4 and 0 <= a < 4 and q.count('___') == 1 or q.startswith('Which') or q.startswith('Choose'), l
        cur['items'].append({'t': 'mc', 'q': q, 'o': o, 'a': a, 'x': x})
    elif l.startswith('ERR:'):
        s, a, fix, x = [p.strip() for p in l[4:].split('||')]
        parts = re.split(r'(\[[^\]]+\])', s)
        segs = []
        for p in parts:
            if not p: continue
            if p.startswith('['): segs.append({'u': p[1:-1]})
            else: segs.append(p)
        n = sum(1 for p in segs if isinstance(p, dict))
        assert n == 4, (n, l)
        cur['items'].append({'t': 'err', 's': segs, 'a': int(a), 'fix': fix, 'x': x})
    elif l.strip() and cur is not None and cur['items'] == [] and cur['rule']:
        cur['rule'].append(l.strip())
# sense
kinds, cur = [], None
for l in lines('sense.txt'):
    if l.startswith('## '):
        k, zh, desc = [x.strip() for x in l[3:].split('|')]
        cur = {'k': k, 'zh': zh, 'desc': desc, 'items': []}; kinds.append(cur)
    elif l.startswith('Q:'):
        q, o, a, x = [p.strip() for p in l[2:].split('||')]
        o = split_opts(o); a = int(a)
        assert len(o) == 4 and 0 <= a < 4, l
        assert len(set(o)) == 4, l
        cur['items'].append({'q': q, 'o': o, 'a': a, 'x': x})
# build a sentence
bs = []
for l in lines('build.txt'):
    if '||' not in l: continue
    ctx, chunks, d = [p.strip() for p in l.split('||')]
    ch = [c.strip() for c in chunks.split(' / ')]
    assert 4 <= len(ch) <= 8, l
    bs.append({'ctx': ctx, 'ch': ch, 'd': d})
# passages
ps, buf = [], []
raw = open(C + 'passages.txt', encoding='utf-8').read().split('\n\n')
for block in raw:
    bl = [x for x in block.strip().split('\n') if x and not x.startswith('#')]
    if len(bl) < 2: continue
    title, field = [x.strip() for x in bl[0].split('|')]
    text = ' '.join(bl[1:]).strip()
    ps.append({'title': title, 'field': field, 'text': text, 'n': len(text.split())})
# curated phrases
cp = []
for l in lines('phrases.txt'):
    if '||' not in l: continue
    k, p, zh, en, ex = [x.strip() for x in l.split('||')]
    cp.append({'p': p, 'k': k, 'zh': zh, 'en': en, 'ex': [ex], 'cur': 1})
web = json.load(open('phrases_web.json', encoding='utf-8'))
have = {x['p'].lower() for x in cp}
allp = cp + [x for x in web['rows'] if x['p'].lower() not in have]
json.dump({'source': 'Curated academic/C2 phrases (written for this app) · ' + web['source'], 'rows': allp},
          open(OUT + '/phrases.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
content = {'grammar': topics, 'sense': kinds, 'build': bs, 'passages': ps}
json.dump(content, open(OUT + '/content.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('grammar topics', len(topics), 'items', sum(len(t['items']) for t in topics))
print('sense kinds', [(k['k'], len(k['items'])) for k in kinds], sum(len(k['items']) for k in kinds))
print('build', len(bs), 'passages', len(ps), [p['n'] for p in ps])
print('phrases curated', len(cp), 'total', len(allp))
