// Study sessions: flashcards (vocabulary, phrases) and auto-graded questions (grammar, feel).
import { html, useState, useEffect, useRef, useMemo } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as data from '../data.js';
import { back, replace, go } from '../nav.js';
import { Icon, MOD_META, Hl, Mascot, confetti, Sheet, popText } from '../ui.js';
import { preview, NEW, KILLED, REVIEW } from '../fsrs.js';
import { fmtIvl, speak, sfx, buzz, shuffle, norm, lev, clozeSplit, MIN, studyDay } from '../lib.js';

const LETTERS = ['A', 'B', 'C', 'D'];

// An unfinished session is remembered, so if the phone reloads or kills the page mid-way the app
// reopens straight into it (main.js). Leaving the session on purpose forgets it.
export const SESS_KEY = 'reaper:sess';
const markSess = mod => { try { localStorage.setItem(SESS_KEY, JSON.stringify({ mod, d: studyDay(), t: Date.now() })); } catch { /* private mode */ } };
const clearSess = () => { try { localStorage.removeItem(SESS_KEY); } catch { /* private mode */ } };

function roundRobin(parts) {
  const out = [];
  for (let i = 0; parts.some(p => i < p.length); i++) parts.forEach(p => { if (i < p.length) out.push(p[i]); });
  return out;
}

export function Loading({ label = '載入中' }) {
  const [bytes, setBytes] = useState(0);
  useEffect(() => data.onProgress((n, b) => n === 'words.json' && setBytes(b)), []);
  return html`<div class="boot"><div><${Mascot} mood="sleepy" size=${96}/><p>${label}${bytes ? ` · 單字庫 ${(bytes / 1048576).toFixed(1)} MB` : ''}</p><div class="loadbar"><i></i></div></div></div>`;
}

async function preload(ids) {
  const mods = new Set(ids.map(i => i[0]));
  await Promise.all([
    mods.has('w') && data.loadWords(),
    mods.has('p') && data.loadPhrases(),
    (mods.has('g') || mods.has('s')) && data.loadContent(),
  ]);
}

export function Study({ route }) {
  const [queue, setQueue] = useState(null);
  const [step, setStep] = useState(0);
  const [cur, setCur] = useState(null);
  const stat = useRef({ n: 0, c: 0, xp: 0, t0: Date.now(), newN: 0 });
  const [, force] = useState(0);
  const total = useRef(0);

  useEffect(() => {
    (async () => {
      let ids;
      if (route.ids) ids = route.ids;
      else if (route.mod === 'mix') ids = roundRobin(await Promise.all(store.MODS.map(m => data.buildSession(m))));
      else ids = await data.buildSession(route.mod, { extraNew: route.extraNew || 0, onlyNew: route.onlyNew });
      await preload(ids);
      total.current = ids.length;
      setQueue(ids);
    })().catch(() => setQueue([]));
  }, []);

  useEffect(() => clearSess, []); // unmounting = the user left the session (a killed page never unmounts)
  useEffect(() => { if (queue && !queue.length) clearSess(); }, [queue]);

  const head = queue && queue[0];
  useEffect(() => {
    if (!head) return;
    let alive = true;
    (async () => {
      const x = await data.resolve(head);
      if (!alive) return;
      if (!x) { setQueue(q => q.slice(1)); return; }
      let label = '';
      if (head[0] === 'g' || head[0] === 's') {
        const c = await data.loadContent();
        label = head[0] === 'g' ? c.grammar.find(t => t.id === x.topic) : c.sense.find(k => k.k === x.kind);
      }
      setCur({ id: head, x, label, step });
    })();
    return () => { alive = false; };
  }, [head, step]);

  function advance(id, after) {
    setQueue(q => {
      const rest = q.slice(1);
      if (after && after.st !== REVIEW && after.due - Date.now() < 30 * MIN) {
        const pos = Math.min(rest.length, 3 + Math.floor(Math.random() * 4));
        rest.splice(pos, 0, id);
        total.current++;
      }
      return rest;
    });
    setCur(null);
    setStep(s => s + 1);
  }
  function onRate(id, g) {
    const before = store.getCard(id);
    const after = store.review(id, g);
    if (!route.ids) markSess(route.mod || 'mix');
    const s = stat.current;
    s.n++; if (g > 1) s.c++; s.xp += g > 1 ? 10 : 3;
    if (before.st === NEW || before.st === KILLED) s.newN++;
    advance(id, after);
  }
  function onKill(id) {
    store.kill(id); sfx('slash'); buzz(20); popText('斬！');
    if (!route.ids) markSess(route.mod || 'mix');
    advance(id, null);
  }

  const mod = route.mod || 'mix';
  const color = mod === 'mix' ? 'var(--blood)' : MOD_META[mod].c;
  if (!queue) return html`<${Loading} label="召喚今日的卡片"/>`;
  if (!queue.length) return html`<${Summary} stat=${stat.current} mod=${mod} color=${color} empty=${stat.current.n === 0}/>`;

  const doneN = total.current - queue.length;
  const counts = { n: 0, l: 0, r: 0 };
  for (const id of queue) {
    const st = (store.state().cards[id] || [0, 0, 0, 0, 0, 0, 0])[6];
    if (st === NEW || st === KILLED) counts.n++; else if (st === REVIEW) counts.r++; else counts.l++;
  }
  return html`<main class="screen full" style=${`--c:${color}`}>
    <div class="sessbar">
      <button class="iconbtn" onClick=${back} aria-label="結束"><${Icon} n="close"/></button>
      <div class="prog"><i style=${`width:${total.current ? doneN / total.current * 100 : 0}%`}></i></div>
      <div class="counts"><span class="n" title="新卡">${counts.n}</span><span class="l" title="學習中">${counts.l}</span><span class="r" title="複習">${counts.r}</span></div>
    </div>
    ${cur && cur.id === head ? (head[0] === 'w' || head[0] === 'p'
      ? html`<${Flash} key=${head + step} id=${head} x=${cur.x} onRate=${g => onRate(head, g)} onKill=${() => onKill(head)}/>`
      : html`<${Quiz} key=${head + step} id=${head} x=${cur.x} label=${cur.label} onRate=${g => onRate(head, g)}/>`)
      : html`<div class="boot" style="min-height:50vh"><div class="loadbar"><i></i></div></div>`}
  </main>`;
}

/* ---------------- flashcard ---------------- */
export function Detail({ id, x, compact }) {
  const isW = id[0] === 'w';
  const word = isW ? x.w : x.p;
  const forms = isW ? [x.w, ...(x.forms || [])] : [x.p, ...(x.forms || [])];
  return html`<div>
    ${!compact && html`<div class="row" style="margin-bottom:6px">
      <div class="grow"><div class="serif" style="font-size:28px;font-weight:700;line-height:1.1">${word}</div>
        ${isW && x.ipa && html`<div class="ipa">/${x.ipa}/</div>`}</div>
      <${Speaker} text=${word}/>
    </div>`}
    ${x.zh && html`<div class="zh">${x.zh}</div>`}
    ${isW ? html`<ul class="defs">${x.en.map(([pos, d]) => html`<li><i>${pos}</i>${d}</li>`)}</ul>`
      : html`<ul class="defs"><li>${x.en}</li></ul>`}
    ${x.ex && x.ex.length > 0 && html`<div class="ex">${x.ex.map(e => html`<p><${Hl} text=${e} forms=${forms}/> <button type="button" class="spk" style="width:30px;height:30px;vertical-align:middle" aria-label="朗讀例句" onClick=${ev => { ev.stopPropagation(); speak(e, 0.9); }}><${Icon} n="speak"/></button></p>`)}</div>`}
    <div class="syn">
      ${isW && x.lv && html`<span class="tag">${x.lv}</span>`}
      ${isW && data.wordTag(x) && data.wordTag(x) !== x.lv && html`<span class="tag">${data.wordTag(x)}</span>`}
      ${!isW && html`<span class="tag">${data.PHRASE_KIND[x.k] || x.k}</span>`}
      ${x.reg && html`<span class="tag">${x.reg}</span>`}
      ${(x.syn || []).map(s => html`<span class="chip">≈ ${s}</span>`)}
    </div>
    ${isW && x.forms && x.forms.length > 0 && html`<p class="small mute" style="margin-top:10px">變化：${x.forms.join(' · ')}</p>`}
  </div>`;
}

export function Speaker({ text, rate }) {
  return html`<button type="button" class="spk" aria-label="朗讀" onClick=${e => { e.stopPropagation(); speak(text, rate); }}><${Icon} n="speak"/></button>`;
}

function Flash({ id, x, onRate, onKill }) {
  const S = store.state();
  const card = store.getCard(id);
  const isW = id[0] === 'w';
  const forms = isW ? [x.w, ...(x.forms || [])] : [x.p, ...(x.forms || [])];
  let cloze = null;
  for (const e of x.ex || []) { const sp = clozeSplit(e, forms); if (sp) { cloze = sp; break; } }
  const produce = S.settings.prod && card.st === REVIEW && card.s >= 7 && cloze;
  return produce ? html`<${Produce} id=${id} x=${x} cloze=${cloze} card=${card} onRate=${onRate}/>`
    : html`<${FlipCard} id=${id} x=${x} card=${card} onRate=${onRate} onKill=${onKill}/>`;
}

function FlipCard({ id, x, card, onRate, onKill }) {
  const S = store.state();
  const isW = id[0] === 'w';
  const word = isW ? x.w : x.p;
  const [flip, setFlip] = useState(false);
  const [dx, setDx] = useState(0);
  const drag = useRef(null);
  const ivls = useMemo(() => preview(card, Date.now(), store.opts()), [id]);
  const isNew = card.st === NEW || card.st === KILLED;

  useEffect(() => { if (S.settings.autoSpeak !== false) speak(word); }, []);
  useEffect(() => {
    const k = e => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setFlip(f => !f); }
      else if (flip && '1234'.includes(e.key)) rateNow(+e.key);
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  function rateNow(g) { sfx(g > 1 ? 'good' : 'bad'); buzz(g > 1 ? 12 : [25, 30, 25]); onRate(g); }
  const down = e => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; };
  const move = e => {
    if (!drag.current || !flip) return;
    const d = e.clientX - drag.current.x;
    if (Math.abs(d) > 6) drag.current.moved = true;
    setDx(d);
  };
  const up = e => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    const dist = e.clientX - d.x;
    setDx(0);
    if (flip && Math.abs(dist) > 90) { rateNow(dist > 0 ? 3 : 1); return; }
    if (!d.moved && !e.target.closest('button')) setFlip(f => !f);
  };
  const tilt = flip && dx ? `transform: translateX(${dx}px) rotate(${dx / 25}deg); transition:none` : '';
  const edge = dx > 60 ? 'var(--ok)' : dx < -60 ? 'var(--bad)' : '';

  return html`<div>
    <div class=${'flash' + (flip ? ' flipped' : '')} style=${tilt}
      onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { drag.current = null; setDx(0); }}>
      <div class="inner">
        <section class="face front" aria-hidden=${flip}>
          ${isNew && html`<button class="btn sm killbtn" onClick=${e => { e.stopPropagation(); onKill(); }} title="我早就會了，直接斬掉">斬 · 早就會</button>`}
          ${isNew && html`<span class="chip" style="position:absolute;top:16px;left:16px;color:var(--g)">NEW</span>`}
          <div class="headword">${word}</div>
          ${isW && x.ipa && html`<div class="ipa">/${x.ipa}/</div>`}
          <${Speaker} text=${word}/>
          ${!isW && html`<span class="tag">${data.PHRASE_KIND[x.k] || ''}</span>`}
          <p class="hint">點一下翻面 · 空白鍵</p>
        </section>
        <section class="face back" style=${edge ? `border-color:${edge}` : ''} aria-hidden=${!flip}>
          <${Detail} id=${id} x=${x}/>
        </section>
      </div>
    </div>
    ${flip ? html`<div class="rates">
        ${['重來', '困難', '記得', '簡單'].map((t, i) => html`<button class=${'r' + (i + 1)} onClick=${() => rateNow(i + 1)}>${t}<small>${fmtIvl(ivls[i])}</small></button>`)}
      </div>
      <div class="swipe-hint"><span>← 左滑 重來</span><span>右滑 記得 →</span></div>`
      : html`<button class="btn primary block reveal" onClick=${() => setFlip(true)}>翻面看答案</button>`}
  </div>`;
}

/* Mature cards come back as recall-by-spelling: no mercy. */
function Produce({ id, x, cloze, card, onRate }) {
  const isW = id[0] === 'w';
  const word = isW ? x.w : x.p;
  const target = cloze[1];
  const [val, setVal] = useState('');
  const [res, setRes] = useState(null); // {g, ok}
  const [g, setG] = useState(0);
  const t0 = useRef(Date.now());
  const inp = useRef();
  useEffect(() => { inp.current?.focus(); }, []);
  function check(e) {
    e?.preventDefault();
    if (res) { onRate(g); return; }
    const v = norm(val), t = norm(target), base = norm(word);
    let gg = 1;
    if (v === t) gg = Date.now() - t0.current < 15000 ? 3 : 2;
    else if (v === base || lev(v, t) <= 1) gg = 2;
    setRes({ ok: gg > 1 }); setG(gg);
    sfx(gg > 1 ? 'good' : 'bad'); buzz(gg > 1 ? 12 : [25, 30, 25]);
    speak(word);
  }
  const hintLen = target.replace(/[^A-Za-z]/g, '').length;
  return html`<form onSubmit=${check} class="stack">
    <div class="qcard">
      <span class="qkind">拼字回想 · 熟卡不給選項</span>
      ${x.zh && html`<div class="zh" style="font-size:16px">${x.zh.split('\n')[0]}</div>`}
      <p class="mute small" style="margin-top:6px">${isW ? (x.en[0] || [])[1] : x.en}</p>
      <p class="qtext" style="margin-top:12px">${cloze[0]}<span class="hl">${res ? target : `${target[0]}${'_'.repeat(Math.max(1, hintLen - 1))}`}</span>${cloze[2]}</p>
    </div>
    <input ref=${inp} class=${'typein' + (res ? (res.ok ? ' right' : ' wrong') : '')} type="text" autocomplete="off" autocapitalize="off" autocorrect=${false} spellcheck=${false}
      placeholder="輸入完整單字" value=${val} onInput=${e => setVal(e.target.value)} readOnly=${!!res} aria-label="答案"/>
    ${!res ? html`<button class="btn primary block" type="submit">確認</button>` : html`
      <div class="explain" style=${`--c:${res.ok ? 'var(--ok)' : 'var(--bad)'}`}>
        <b class=${res.ok ? 'ok' : 'no'}>${res.ok ? (g === 3 ? '正確' : '接近了，算你困難') : '錯了'}</b> — 答案是 <b>${target}</b>
        <div style="margin-top:10px"><${Detail} id=${id} x=${x}/></div>
      </div>
      <div class="seg" role="group" aria-label="調整評分">
        ${['重來', '困難', '記得'].map((t, i) => html`<button type="button" class=${g === i + 1 ? 'on' : ''} onClick=${() => setG(i + 1)}>${t}</button>`)}
      </div>
      <button class="btn primary block" type="submit">下一張</button>`}
  </form>`;
}

/* ---------------- quiz ---------------- */
function Quiz({ id, x, label, onRate }) {
  const [picked, setPicked] = useState(null);
  const [g, setG] = useState(0);
  const [rule, setRule] = useState(false);
  const t0 = useRef(Date.now());
  const order = useMemo(() => shuffle([0, 1, 2, 3]), [id]);
  const isErr = x.t === 'err';
  function choose(i) {
    if (picked !== null) return;
    const ok = i === x.a;
    setPicked(i);
    setG(ok ? (Date.now() - t0.current < 12000 ? 3 : 2) : 1);
    sfx(ok ? 'good' : 'bad'); buzz(ok ? 12 : [25, 30, 25]);
  }
  useEffect(() => {
    const k = e => {
      if (picked === null) {
        const n = 'abcd'.indexOf(e.key.toLowerCase()); const m = '1234'.indexOf(e.key);
        const j = n >= 0 ? n : m;
        if (j >= 0) choose(isErr ? j : order[j]);
      } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRate(g); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  const kind = id[0] === 'g' ? `文法 · ${label?.zh || ''}` : `語感 · ${label?.zh || ''}`;
  let body;
  if (isErr) {
    let u = -1;
    body = html`<p class="small mute" style="margin-bottom:8px">找出錯誤的畫線部分</p>
      <p class="errsent">${x.s.map(p => {
        if (typeof p === 'string') return p;
        const k = ++u;
        const cls = picked === null ? '' : k === x.a ? 'right' : k === picked ? 'wrong' : '';
        return html`<button class=${'errseg ' + cls} onClick=${() => choose(k)}>${p.u}<sup>${LETTERS[k]}</sup></button>`;
      })}</p>`;
  } else {
    const parts = x.q.split('___');
    body = html`<p class="qtext">${parts[0]}${parts.length > 1 && html`<span class="blank">${picked !== null ? html`<span class="hl">${x.o[x.a]}</span>` : '\u00a0'}</span>`}${parts[1] || ''}</p>
      <div class="opts">${order.map((oi, j) => {
        const cls = picked === null ? '' : oi === x.a ? 'right' : oi === picked ? 'wrong' : 'dim';
        return html`<button class=${'opt ' + cls} onClick=${() => choose(oi)}><b>${LETTERS[j]}</b><span>${x.o[oi]}</span></button>`;
      })}</div>`;
  }
  const errSeg = isErr ? x.s.filter(p => typeof p !== 'string')[x.a]?.u : null;
  return html`<div class="stack">
    <div class="qcard">
      <span class="qkind">${kind}</span>
      ${body}
    </div>
    ${picked !== null && html`<div class="explain">
      <b class=${picked === x.a ? 'ok' : 'no'}>${picked === x.a ? '正確' : '錯誤'}</b>
      ${isErr ? html` — ${LETTERS[x.a]}「${errSeg}」應改為 <b>${x.fix}</b>` : html` — 答案：<b>${x.o[x.a]}</b>`}
      <p style="margin-top:6px">${x.x}</p>
      ${id[0] === 'g' && label?.rule && html`<button class="btn sm ghost" style="margin-top:8px;padding-left:0" onClick=${() => setRule(true)}>看這個文法規則 →</button>`}
    </div>`}
    ${picked !== null && html`<button class="btn primary block" onClick=${() => onRate(g)}>下一題</button>`}
    ${rule && html`<${Sheet} onClose=${() => setRule(false)}><h2>${label.zh}</h2><p class="mute small" style="margin:4px 0 12px">${label.en} · ${label.lv}</p><div class="rule">${label.rule.join('\n')}</div></${Sheet}>`}
  </div>`;
}

/* ---------------- end of session ---------------- */
function Summary({ stat, mod, color, empty }) {
  const mins = Math.max(1, Math.round((Date.now() - stat.t0) / 60000));
  useEffect(() => { if (!empty) { confetti(); sfx('win'); } }, []);
  const more = n => replace({ s: 'study', mod: mod === 'mix' ? 'w' : mod, extraNew: n, onlyNew: true });
  if (empty) return html`<main class="screen full" style=${`--c:${color}`}><div class="done stack">
    <${Mascot} mood="sleepy"/>
    <h1>沒有到期的卡</h1>
    <p class="mute">今天的新卡額度也用完了。想加碼？死神不會阻止你。</p>
    ${mod !== 'mix' && html`<button class="btn primary block" onClick=${() => more(10)}>再加 10 張新卡</button>`}
    <button class="btn block" onClick=${() => go({ s: 'games' })}>去玩小遊戲</button>
    <button class="btn ghost block" onClick=${back}>回去</button>
  </div></main>`;
  const acc = stat.n ? Math.round(stat.c / stat.n * 100) : 0;
  return html`<main class="screen full" style=${`--c:${color}`}><div class="done stack">
    <${Mascot} mood=${acc >= 80 ? 'happy' : acc >= 60 ? 'idle' : 'angry'}/>
    <div class="huge">+${stat.xp} XP</div>
    <h2>${acc >= 85 ? '收割完畢。還算像樣。' : acc >= 65 ? '勉強及格。C2 可不會這麼寬容。' : '慘不忍睹。錯的卡很快會再來找你。'}</h2>
    <div class="kpis">
      <div class="kpi"><b>${stat.n}</b><span>作答</span></div>
      <div class="kpi"><b>${acc}%</b><span>答對率</span></div>
      <div class="kpi"><b>${mins}</b><span>分鐘</span></div>
    </div>
    <p class="mute small">新學 ${stat.newN} 張 · 連續 ${store.streak()} 天</p>
    ${mod !== 'mix' && html`<button class="btn block" onClick=${() => more(10)}>再加 10 張新卡</button>`}
    <button class="btn primary block" onClick=${back}>完成</button>
  </div></main>`;
}
