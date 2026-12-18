"""Build the vocabulary + phrase datasets for the app.

Inputs (downloaded into DL dir):
  ecdict.csv (skywind3000/ECDICT, MIT) - phonetics, Chinese meanings, exam tags, frequency
  oewn.xml.gz (Open English WordNet 2024, CC BY 4.0) - English definitions, examples, synonyms
  g_olp/*.csv (CEFR-J 1.5 + Octanove C1/C2, CC BY-SA 4.0) - CEFR levels
  corp/{abc,brown,reuters} (NLTK corpora) - authentic context sentences
  g_english-teaching-datasets (EnglishCue, CC BY 4.0) - idioms, phrasal verb levels
Phrasal verbs are WordNet's multi-word verbs, with ECDICT Chinese and corpus examples.
Usage: python3 -I build_vocab.py DL_DIR OUT_DIR
"""
import csv, gzip, json, re, sys, os, collections, xml.etree.ElementTree as ET
import opencc

DL, OUT = sys.argv[1], sys.argv[2]
csv.field_size_limit(10**9)
cc = opencc.OpenCC('s2twp')

# ---------- CEFR ----------
cefr = {}
order = {'A1': 1, 'A2': 2, 'B1': 3, 'B2': 4, 'C1': 5, 'C2': 6}
def add_cefr(w, lv):
    w = w.strip().lower()
    for part in w.split('/'):
        part = part.strip()
        if not part: continue
        if part not in cefr or order[lv] < order[cefr[part]]:
            cefr[part] = lv
with open(f'{DL}/g_olp/cefrj-vocabulary-profile-1.5.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        add_cefr(r['headword'], r['CEFR'])
octa = {}
with open(f'{DL}/g_olp/octanove-vocabulary-profile-c1c2-1.0.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        w = r['headword'].strip().lower()
        if w not in cefr:  # CEFR-J level wins for lower levels
            octa[w] = r['CEFR']
            cefr[w] = r['CEFR']

# ---------- ECDICT ----------
ec, ec_multi = {}, {}
with open(f'{DL}/ecdict.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        w = r['word'].strip()
        lw = w.lower()
        if ' ' in lw:
            if r['translation']:
                ec_multi[lw] = r['translation']
            continue
        if w != lw:  # skip proper nouns / acronyms
            continue
        ec[lw] = r

def clean_zh(t, maxlines=3):
    if not t: return ''
    lines = [l.strip() for l in t.replace('\\n', '\n').split('\n') if l.strip()]
    core = [l for l in lines if not l.startswith('[')]
    if not core: core = [re.sub(r'^\[[^\]]+\]\s*', '', l) for l in lines[:2]]
    out = []
    for l in core[:maxlines]:
        m = re.match(r'^([a-z]+\.(?:\s*&\s*[a-z]+\.)?)\s*(.*)$', l)
        pos, body = (m.group(1), m.group(2)) if m else ('', l)
        parts = [p.strip() for p in re.split(r'[,，;；]', body) if p.strip()]
        seen = []
        for p in parts:
            if p not in seen: seen.append(p)
        body = '、'.join(seen[:5])
        out.append((pos + ' ' + body).strip())
    return cc.convert('\n'.join(out))

# ---------- target word list ----------
targets = {}
for w, r in ec.items():
    if not re.fullmatch(r"[a-z][a-z\-']{2,}", w): continue
    tags = r['tag'].split()
    t = 0
    if 'toefl' in tags: t |= 1
    if 'gre' in tags: t |= 2
    if 'ielts' in tags: t |= 4
    lv = cefr.get(w, '')
    if lv in ('A1', 'A2', 'B1'):
        continue  # too easy for a C2 target
    is_target = (w in octa) or (t & 1) or (t & 2)
    if is_target:
        targets[w] = t
print('targets', len(targets), file=sys.stderr)

# ---------- WordNet ----------
syn_def, syn_ex, syn_mem = {}, {}, {}
lemma_senses = collections.defaultdict(list)
entry_lemma = {}
with gzip.open(f'{DL}/oewn.xml.gz') as fh:
    for ev, el in ET.iterparse(fh, events=('end',)):
        tag = el.tag
        if tag == 'LexicalEntry':
            lem = el.find('Lemma')
            wf = lem.get('writtenForm'); pos = lem.get('partOfSpeech')
            entry_lemma[el.get('id')] = wf
            lw = wf.lower()
            if lw in targets or ' ' in lw:
                for s in el.findall('Sense'):
                    lemma_senses[lw].append((pos, s.get('synset')))
            el.clear()
        elif tag == 'Synset':
            sid = el.get('id')
            d = el.find('Definition')
            syn_def[sid] = d.text if d is not None else ''
            syn_ex[sid] = [e.text for e in el.findall('Example') if e.text]
            syn_mem[sid] = el.get('members', '').split()
            el.clear()
print('wordnet lemmas', len(lemma_senses), file=sys.stderr)
POSN = {'n': 'n.', 'v': 'v.', 'a': 'adj.', 's': 'adj.', 'r': 'adv.'}

def forms_of(w, r):
    fs = {w}
    for part in (r['exchange'] or '').split('/'):
        if ':' in part:
            k, v = part.split(':', 1)
            if k in 'pdi3srt' and v and re.fullmatch(r"[a-z\-']+", v): fs.add(v)
    return sorted(fs, key=len)

# ---------- corpora sentences ----------
def detok(tokens):
    s = ' '.join(tokens)
    s = s.replace('``', '“').replace("''", '”')
    s = re.sub(r'\s+([,.;:!?%)\]])', r'\1', s)
    s = re.sub(r'([(\[$“])\s+', r'\1', s)
    s = re.sub(r"\s+(n't|'s|'re|'ve|'ll|'d|'m)\b", r'\1', s)
    s = re.sub(r'\s+”', '”', s)
    return s

sents = []  # (text, source_rank)
def good(s):
    n = len(s.split())
    if n < 9 or n > 30: return False
    if re.search(r'[<>{}|\\_@#*=~^]|\d{4,}|[A-Z]{4,}', s): return False
    if not re.match(r'^[A-Z“"]', s): return False
    if not re.search(r'[.!?”"]$', s): return False
    return True
# ABC science (rank 0)
for fn, rank in (('science.txt', 0), ('rural.txt', 2)):
    txt = open(f'{DL}/corp/abc/{fn}', encoding='latin-1').read()
    for line in txt.split('\n'):
        for s in re.split(r'(?<=[.!?])\s+(?=[A-Z])', line.strip()):
            s = s.strip()
            if good(s): sents.append((s, rank))
# Brown: learned/press/lore/belles-lettres/gov
for fn in sorted(os.listdir(f'{DL}/corp/brown')):
    if not re.fullmatch(r'c[abcfghj]\d\d', fn): continue
    rank = 0 if fn[1] == 'j' else 1
    for para in open(f'{DL}/corp/brown/{fn}', encoding='latin-1').read().split('\n'):
        toks = [t.rsplit('/', 1)[0] for t in para.split() if '/' in t]
        if not toks: continue
        cur = []
        for tk in toks:
            cur.append(tk)
            if tk in ('.', '?', '!'):
                s = detok(cur); cur = []
                if good(s): sents.append((s, rank))
# Reuters
rdir = f'{DL}/corp/reuters/training'
if os.path.isdir(rdir):
    for fn in os.listdir(rdir)[:6000]:
        txt = open(f'{rdir}/{fn}', encoding='latin-1').read()
        body = ' '.join(txt.split('\n')[1:])
        for s in re.split(r'(?<=[.!?])\s+(?=[A-Z])', re.sub(r'\s+', ' ', body)):
            s = s.strip()
            if good(s) and not s.isupper(): sents.append((s, 2))
print('sentences', len(sents), file=sys.stderr)
index = collections.defaultdict(list)
for i, (s, rk) in enumerate(sents):
    for tok in set(re.findall(r"[a-z][a-z\-']+", s.lower())):
        index[tok].append(i)

# ---------- assemble words ----------
rows = []
for w, t in targets.items():
    r = ec[w]
    zh = clean_zh(r['translation'])
    if not zh: continue
    senses = lemma_senses.get(w, [])
    en, ex, syns = [], [], []
    fs = forms_of(w, r)
    fset = set(fs)
    for pos, sid in senses:
        d = syn_def.get(sid, '')
        if d and len(en) < 2 and all(d != x[1] for x in en):
            en.append([POSN.get(pos, ''), d])
        for e in syn_ex.get(sid, []):
            toks = set(re.findall(r"[a-z][a-z\-']+", e.lower()))
            if toks & fset and len(e.split()) >= 4 and len(ex) < 2 and e not in ex:
                ex.append(e[0].upper() + e[1:])
        for m in syn_mem.get(sid, []):
            lw = entry_lemma.get(m, '')
            if lw and lw.lower() != w and ' ' not in lw and lw.lower() not in syns and len(syns) < 5:
                syns.append(lw.lower())
    if not en and r['definition']:
        for l in r['definition'].replace('\\n', '\n').split('\n')[:2]:
            m = re.match(r'^([a-z]+\.)\s*(.*)$', l.strip())
            if m: en.append([m.group(1), m.group(2)])
    # corpus context
    cand = set()
    for f_ in fs:
        cand.update(index.get(f_, [])[:400])
    best = sorted(cand, key=lambda i: (sents[i][1], abs(len(sents[i][0].split()) - 17)))[:1]
    for i in best:
        if sents[i][0] not in ex: ex.append(sents[i][0])
    lv = cefr.get(w, '')
    frq = int(r['frq'] or 0) or int(r['bnc'] or 0) or 99999
    rows.append([w, (r['phonetic'] or '').replace('ә', 'ə'), zh, en, ex, lv, t, frq,
                 [x for x in fs if x != w], syns[:4], int(r['collins'] or 0)])
rows.sort(key=lambda x: x[7])
print('words', len(rows), 'with ex', sum(1 for x in rows if x[4]), 'with en', sum(1 for x in rows if x[3]), file=sys.stderr)
lvc = collections.Counter(x[5] for x in rows); print(lvc, file=sys.stderr)
json.dump({'fields': ['w', 'ipa', 'zh', 'en', 'ex', 'lv', 't', 'frq', 'forms', 'syn', 'col'],
           'source': 'ECDICT (MIT) · Open English WordNet 2024 (CC BY 4.0) · CEFR-J 1.5 & Octanove C1/C2 (CC BY-SA 4.0) · NLTK Brown/ABC/Reuters corpora',
           'rows': rows}, open(f'{OUT}/words.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# ---------- phrases ----------
# Phrasal verbs: Open English WordNet multi-word verbs (CC BY 4.0) with ECDICT Chinese (MIT),
# examples from WordNet and the corpora; EnglishCue levels (CC BY 4.0) drop the A1-B1 ones.
cue_pv = json.load(open(f'{DL}/g_english-teaching-datasets/data/english-phrasal-verbs.json'))['data']
easy_pv = {x['phrasal_verb'].lower() for x in cue_pv if x['level'] in ('A1', 'A2', 'B1')}
cue_hard = {x['phrasal_verb'].lower(): x for x in cue_pv if x['level'] not in ('A1', 'A2', 'B1')}
PART = set('up down out off on in over away back through about around along across apart aside by for into with to of after at upon onto forward ahead behind under together against from'.split())
SEPARABLE = set('up down out off on in over away back through around along apart aside together forward'.split())
OBJ1 = "it|them|him|her|me|us|you|this|these|those|something|everything|anything|things"
DET = "the|a|an|his|her|their|its|my|your|our|this|that|these|those|some|any|every"
# literal verb + preposition pairs WordNet lists but a C1+ learner gains nothing from
TRIVIAL = set("""go to|look at|talk about|think about|listen to|wait for|look for|ask for|pay for|speak to|talk to|write to|belong to|come from|go into|go in|come in|get in|sit in|go with|come with|go on|come on|go out|come out|go up|go down|come up|come down|sit down|stand up|get up|look up|look out|run away|go away|come back|go back|get back|give back|look back|turn on|turn off|put on|take off|get on|get off|walk out|work out|find out|go over|look over|go through|go about|go around|come over|come along|go along|move on|carry on|hold on|keep on|try on|log on|log in|log out|sign in|sign up|check in|check out|fill in|fill out|pick up|put down|take out|throw away|wake up|grow up|eat out|work at|work on|work for|work in|live in|depend on|deal with|agree with|apply for|care for|care about|dream of|hear of|hear about|know about|laugh at|look like|shout at|smile at|think of|worry about|arrive at|arrive in|believe in|consist of|happen to|lead to|object to|refer to|reply to|result in|suffer from|succeed in|get to|come to|prepare for|concentrate on|focus on|move into|live with|talk of|bring to|out in|fall in""".split('|'))
phr = []
for lw, senses in lemma_senses.items():
    ws = lw.split()
    if not (2 <= len(ws) <= 3) or not re.fullmatch(r'[a-z]+', ws[0]) or not all(x in PART for x in ws[1:]): continue
    vs = [sid for pos, sid in senses if pos == 'v']
    if not vs or lw in easy_pv or lw in TRIVIAL or ws[0] in ('be', 'have', 'do'): continue
    zh = clean_zh(ec_multi.get(lw, ''), 2)
    if not zh: continue
    verb, parts = ws[0], ' '.join(ws[1:])
    vforms = forms_of(verb, ec[verb]) if verb in ec else [verb]
    V = '|'.join(map(re.escape, vforms))
    gap = rf"(?:\s+(?:{OBJ1})|\s+(?:{DET})\s+[a-z]+)?" if ws[1] in SEPARABLE and len(ws) == 2 else ''
    pat = re.compile(rf"(?<![A-Za-z'-])(?:{V}){gap}\s+{re.escape(parts)}(?![A-Za-z'-])(?!\s+(?:to\s+)?[\d$£€])")
    en, exs, syns = [], [], []
    for sid in vs:
        d = syn_def.get(sid, '')
        if d and len(en) < 2 and d not in en: en.append(d)
        for e in syn_ex.get(sid, []):
            if pat.search(e.lower()) and len(e.split()) >= 4 and len(exs) < 1: exs.append(e[0].upper() + e[1:])
        for m in syn_mem.get(sid, []):
            l2 = entry_lemma.get(m, '').lower()
            if l2 and l2 != lw and ' ' not in l2 and l2 not in syns and len(syns) < 3: syns.append(l2)
    if not en: continue
    hits = []
    for f_ in vforms:
        for i in index.get(f_, [])[:4000]:
            if pat.search(sents[i][0]): hits.append(i)
    hits = sorted(set(hits), key=lambda i: (sents[i][1], abs(len(sents[i][0].split()) - 16)))
    for i in hits[:2 - len(exs)]:
        exs.append(sents[i][0])
    if lw in cue_hard and cue_hard[lw].get('example'): exs.insert(0, cue_hard[lw]['example'])
    if not exs or (len(hits) < 2 and lw not in cue_hard): continue
    pforms = sorted({f'{f_} {parts}' for f_ in vforms if f_ != verb})[:3]
    phr.append({'p': lw, 'k': 'pv', 'zh': zh, 'en': '; '.join(en), 'ex': exs[:2], 'syn': syns, 'f': len(hits) + (50 if lw in cue_hard else 0), 'forms': pforms})
cue_id = json.load(open(f'{DL}/g_english-teaching-datasets/data/english-idioms.json'))['data']
for x in cue_id:
    if x['level'] in ('A1', 'A2', 'B1'): continue
    phr.append({'p': x['idiom'], 'k': 'id', 'zh': clean_zh(ec_multi.get(x['idiom'].lower(), ''), 2), 'en': x['meaning'], 'ex': [x['example']], 'reg': x['register'], 'lv': x['level'], 'f': 2 if x['level'] == 'C1' else 1})
phr.sort(key=lambda x: -x['f'])
print('phrases', len(phr), collections.Counter(x['k'] for x in phr), file=sys.stderr)
json.dump({'source': 'Phrasal verbs: Open English WordNet 2024 (CC BY 4.0) + NLTK corpora examples · Levels & idioms: EnglishCue English teaching datasets (CC BY 4.0, englishcue.app/datasets) · 中文: ECDICT (MIT)', 'rows': phr},
          open('phrases_web.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
