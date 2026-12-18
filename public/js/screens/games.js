// Mini-games. They never change the review schedule; words you miss can be queued as new cards.
import { html, useState, useEffect, useRef, useMemo } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as data from '../data.js';
import { back, replace, go } from '../nav.js';
import { Icon, Mascot, confetti, popText, toast } from '../ui.js';
import { Loading, Speaker } from './study.js';
import { sfx, buzz, speak, canSpeak, shuffle, sample, norm, lev } from '../lib.js';

export const GAMES = [
  { id: 'rush', name: '收割時刻', desc: '60 秒狂答，連擊加倍，答錯扣 5 秒', icon: 'bolt', c: 'var(--w)', unit: '分' },
  { id: 'match', name: '配對斬', desc: '英中連線三回合，比速度也比準度', icon: 'grid', c: 'var(--p)', unit: '分' },
  { id: 'gallows', name: '絞刑台', desc: '只看中文拼出單字，錯 6 次就上吊', icon: 'rope', c: 'var(--s)', unit: '字' },
  { id: 'boss', name: '遺忘魔王', desc: '你最常忘的卡合體成 Boss', icon: 'crown', c: '#b04cff', unit: '分' },
  { id: 'ctest', name: 'Complete the Words', desc: '新托福題型：補完被砍半的字', icon: 'puzzle', c: 'var(--g)', unit: '/10' },
  { id: 'build', name: 'Build a Sentence', desc: '新托福題型：排出回應，多一塊是陷阱', icon: 'blocks', c: 'var(--g)', unit: '/10' },
  { id: 'blitz', name: '語感閃電', desc: '搭配、介系詞、語域，8 秒一題三條命', icon: 'wave', c: 'var(--s)', unit: '題' },
  { id: 'dictation', name: '聽寫地獄', desc: '只聽發音，拼出 C2 單字', icon: 'ear', c: 'var(--p)', unit: '分' },
  { id: 'survival', name: '死神模式', desc: '四種題型混在一起，一條命，越來越快。錯一題就結束。', icon: 'skull', c: 'var(--blood)', unit: '題', wide: true },
];

const LV = ['B1 或以下', 'B2', 'C1', 'C2'];
function lastLevel() {
  try { const h = (JSON.parse(localStorage.getItem('reaper:level')) || [])[0]; if (h) return `上次 ${LV[h.lv]}${h.plus ? '+' : ''} · ${h.d.slice(5).replace('-', '/')}`; } catch { /* none */ }
  const b = store.state().best.level;
  return b ? `最佳 ${LV[b >> 1]}${b & 1 ? '+' : ''}` : '還沒測過';
}

export function GamesHub() {
  const S = store.state();
  const L = store.todayLog();
  return html`<main class="screen">
    <div class="topbar"><div class="title">小遊戲</div><span class="chip">今天 ${L.g || 0} 場</span></div>
    <p class="mute small" style="margin-bottom:14px">遊戲不會打亂複習排程；玩完可以把答錯的字排進新卡。</p>
    <div class="games" style="margin-bottom:12px"><button class="gcard wide" style="--c:var(--g)" onClick=${() => go({ s: 'level' })}>
      <div class="art"><${Icon} n="gauge"/></div>
      <b>實力檢測 · CEFR</b><span>B2 → C1 → C2 三關，猜錯倒扣，一關沒過就停在那一級。約 10 分鐘。</span>
      <div class="best">${lastLevel()}</div>
    </button></div>
    <div class="games">${GAMES.map(g => html`<button class=${'gcard' + (g.wide ? ' wide' : '')} style=${`--c:${g.c}`} onClick=${() => go({ s: 'game', id: g.id })}>
      <div class="art"><${Icon} n=${g.icon}/></div>
      <b>${g.name}</b><span>${g.desc}</span>
      <div class="best">${S.best[g.id] ? `最佳 ${S.best[g.id]} ${g.unit}` : '尚未挑戰'}</div>
    </button>`)}</div>
  </main>`;
}

export function Game({ id }) {
  const g = GAMES.find(x => x.id === id) || GAMES[0];
  const C = { rush: Rush, match: Match, gallows: Gallows, ctest: CTest, build: Build, blitz: Blitz, dictation: Dictation, survival: Survival, boss: Boss }[g.id];
  const [res, setRes] = useState(null);
  return html`<main class="screen full" style=${`--c:${g.c}`}>
    ${res ? html`<${GameOver} g=${g} r=${res}/>` : html`<${C} g=${g} end=${setRes}/>`}
  </main>`;
}

/* ---------------- shared pieces ---------------- */
function Bar({ g, children }) {
  return html`<div class="hud">
    <button class="iconbtn" onClick=${back} aria-label="離開"><${Icon} n="close"/></button>
    <b class="grow serif" style="font-size:17px">${g.name}</b>${children}
  </div>`;
}
const TimeBar = ({ left, total }) => html`<div class="timer" role="timer" aria-label=${`剩 ${Math.ceil(left / 1000)} 秒`}><i style=${`width:${Math.min(100, left / total * 100)}%`}></i></div>`;
const Lives = ({ n, max }) => html`<div class="lives" aria-label=${`剩 ${n} 條命`}>${Array.from({ length: max }, (_, i) => html`<span class=${i < n ? '' : 'gone'}><${Icon} n="heart" fill/></span>`)}</div>`;

/** A countdown that can be started, paused, extended and reset. */
function useClock(total, onEnd) {
  const s = useRef({ end: 0, on: false, done: false, rem: total });
  const cb = useRef(onEnd); cb.current = onEnd;
  const [left, setLeft] = useState(total);
  useEffect(() => {
    const t = setInterval(() => {
      const c = s.current;
      if (!c.on || c.done) return;
      const l = Math.max(0, c.end - Date.now());
      setLeft(l);
      if (!l) { c.done = true; c.on = false; cb.current(); }
    }, 100);
    return () => clearInterval(t);
  }, []);
  const ctl = useMemo(() => ({
    start() { const c = s.current; if (!c.on && !c.done) { c.on = true; c.end = Date.now() + c.rem; } },
    pause() { const c = s.current; if (c.on) { c.rem = Math.max(0, c.end - Date.now()); c.on = false; } },
    add(ms) { const c = s.current; if (c.on) c.end += ms; else c.rem += ms; },
    reset(ms) { const c = s.current; c.done = false; c.on = true; c.end = Date.now() + ms; setLeft(ms); },
    stop() { const c = s.current; c.done = true; c.on = false; },
  }), []);
  return [left, ctl];
}

function GameOver({ g, r }) {
  const [rec] = useState(() => { const old = store.state().best[g.id] || 0; return { isNew: store.setBest(g.id, r.score), old }; });
  const [queued, setQueued] = useState(false);
  const xp = Math.max(2, Math.round(r.xp || 0));
  useEffect(() => { store.addXP(xp); sfx('win'); if (rec.isNew && r.score > 0) confetti(); }, []);
  const fresh = (r.missed || []).filter(store.isFresh);
  return html`<div class="done stack">
    <${Mascot} mood=${rec.isNew || r.good ? 'happy' : 'angry'} size=${110}/>
    <p class="mute">${g.name}</p>
    <div class="huge">${r.score}<span style="font-size:22px"> ${g.unit}</span></div>
    <h2>${rec.isNew && r.score > 0 ? '新紀錄。死神勉強點頭。' : r.verdict || (rec.old ? `最佳紀錄 ${rec.old} ${g.unit}，再來。` : '再來一次。')}</h2>
    ${r.lines && html`<p class="mute small">${r.lines}</p>`}
    <p class="small" style="color:var(--c);font-weight:800">+${xp} XP</p>
    ${r.review && r.review.length > 0 && html`<div class="card" style="text-align:left">
      <h3 style="margin-bottom:10px">要記住的</h3>
      <div class="list">${r.review.slice(0, 14).map(x => html`<div><b class="serif" style="font-size:17px">${x.a}</b>${x.say && html` <button class="spk" style="width:28px;height:28px;vertical-align:middle" aria-label="朗讀" onClick=${() => speak(x.say)}><${Icon} n="speak"/></button>`}<p class="small mute">${x.b}</p></div>`)}</div>
      ${fresh.length > 0 && html`<button class="btn sm block" style="margin-top:12px" disabled=${queued}
        onClick=${() => { fresh.forEach(store.queue); setQueued(true); toast(`${fresh.length} 個排進新卡最前面`); }}>${queued ? '已排進新卡' : `把 ${fresh.length} 個沒學過的排進新卡`}</button>`}
    </div>`}
    <button class="btn primary block" onClick=${() => replace({ s: 'game', id: g.id })}>再來一次</button>
    <button class="btn ghost block" onClick=${back}>回遊戲列表</button>
  </div>`;
}

/* ---------------- question makers ---------------- */
const clip = (s, n = 26) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');
export const zhOf = x => clip(data.shortZh(x) || (typeof x.en === 'string' ? x.en : data.shortEn(x)));
const LET = ['A', 'B', 'C', 'D', 'E'];

async function wordQ(x, mode) {
  let ds = await data.wordChoices(x, 3);
  if (mode === 'def' && x.en.length) {
    const opts = shuffle([x, ...ds]);
    return { id: 'w:' + x.w, kind: '看英文釋義，選出單字', prompt: data.shortEn(x), opts: opts.map(o => o.w), a: opts.indexOf(x), say: x.w, back: { a: x.w, b: data.shortZh(x), say: x.w } };
  }
  const mine = zhOf(x);
  ds = ds.filter(d => zhOf(d) !== mine);
  if (ds.length < 3) ds = [...ds, ...(await data.randomWords(6)).filter(d => d !== x && zhOf(d) !== mine)].slice(0, 3);
  const opts = shuffle([x, ...ds]);
  return { id: 'w:' + x.w, kind: '選出中文意思', prompt: x.w, big: true, opts: opts.map(zhOf), a: opts.indexOf(x), say: x.w, back: { a: x.w, b: data.shortZh(x), say: x.w } };
}
async function phraseQ(x) {
  const { list } = await data.loadPhrases();
  const ds = sample(list.filter(y => y !== x && y.zh && zhOf(y) !== zhOf(x) && (y.k === x.k || Math.random() < 0.25)), 3);
  const opts = shuffle([x, ...ds]);
  return { id: 'p:' + x.p, kind: '片語意思', prompt: x.p, big: true, opts: opts.map(zhOf), a: opts.indexOf(x), say: x.p, back: { a: x.p, b: x.zh, say: x.p } };
}
export function contentQ(it, c) {
  if (it.t === 'err') {
    const segs = it.s.filter(p => typeof p !== 'string').map(p => p.u);
    return { id: it.id, kind: '文法 · 哪一段有錯', err: it.s, opts: segs.map((s, i) => `${LET[i]}. ${s}`), a: it.a, fixedOrder: true,
      explain: `「${segs[it.a]}」應改為 ${it.fix}。${it.x}`, back: { a: `${segs[it.a]} → ${it.fix}`, b: it.x } };
  }
  const order = shuffle(it.o.map((_, i) => i));
  const kind = it.id[0] === 'g' ? `文法 · ${c.grammar.find(t => t.id === it.topic)?.zh || ''}` : `語感 · ${c.sense.find(k => k.k === it.kind)?.zh || ''}`;
  return { id: it.id, kind, prompt: it.q, opts: order.map(i => it.o[i]), a: order.indexOf(it.a), explain: it.x, back: { a: it.q.replace('___', it.o[it.a]), b: it.x } };
}
async function questionFor(id) {
  const x = await data.resolve(id);
  if (!x) return null;
  if (id[0] === 'w') return wordQ(x, Math.random() < 0.3 ? 'def' : 'zh');
  if (id[0] === 'p') return phraseQ(x);
  return contentQ(x, await data.loadContent());
}

export function Prompt({ q }) {
  if (q.err) {
    let u = -1;
    return html`<p class="errsent" style="font-size:18px">${q.err.map(p => typeof p === 'string' ? p : html`<span class="errseg">${p.u}<sup>${LET[++u]}</sup></span>`)}</p>`;
  }
  if (q.big) return html`<div class="headword" style="font-size:clamp(30px,9vw,46px);text-align:center;margin:8px 0">${q.prompt}</div>`;
  const parts = q.prompt.split('___');
  return html`<p class="qtext">${parts[0]}${parts.length > 1 && html`<span class="blank">\u00a0</span>`}${parts.slice(1).join('___')}</p>`;
}

/** Multiple choice. Reports once; the parent decides when to move on. */
function MCQ({ q, onDone, timeUp, explain }) {
  const [chosen, setChosen] = useState(null);
  const t0 = useRef(Date.now());
  const locked = chosen !== null || timeUp;
  function choose(i) {
    if (locked) return;
    setChosen(i);
    const ok = i === q.a;
    sfx(ok ? 'good' : 'bad'); buzz(ok ? 10 : [20, 30, 20]);
    onDone(ok, Date.now() - t0.current);
  }
  useEffect(() => {
    const k = e => { const j = '1234'.indexOf(e.key) >= 0 ? '1234'.indexOf(e.key) : 'abcd'.indexOf(e.key.toLowerCase()); if (j >= 0 && j < q.opts.length) choose(j); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  return html`<div class="stack">
    <div class="qcard">
      <span class="qkind">${q.kind}</span>
      <${Prompt} q=${q}/>
      ${q.big && q.say && html`<div class="center"><${Speaker} text=${q.say}/></div>`}
    </div>
    <div class="opts">${q.opts.map((o, i) => {
      const cls = !locked ? '' : i === q.a ? 'right' : i === chosen ? 'wrong' : 'dim';
      return html`<button class=${'opt ' + cls} onClick=${() => choose(i)}>${!q.fixedOrder && html`<b>${LET[i]}</b>`}<span>${o}</span></button>`;
    })}</div>
    ${explain && locked && chosen !== q.a && q.explain && html`<div class="explain">${q.explain}</div>`}
  </div>`;
}

/* ---------------- 收割時刻 · Reaper Rush ---------------- */
function Rush({ g, end }) {
  const TOTAL = 60000;
  const [q, setQ] = useState(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const st = useRef({ n: 0, c: 0, best: 0, score: 0, combo: 0, missed: [], review: [], over: false });
  const pool = useRef([]);
  const nextP = useRef(null);
  const make = async () => {
    if (!pool.current.length) pool.current = await data.knownishWords(40);
    return wordQ(pool.current.pop(), Math.random() < 0.35 ? 'def' : 'zh');
  };
  const finish = () => {
    const s = st.current; if (s.over) return; s.over = true; clock.stop();
    end({ score: s.score, xp: s.score / 10, good: s.c >= s.n * 0.8, lines: `答 ${s.n} 題 · 對 ${s.c} 題 · 最高連擊 ${s.best}`, missed: s.missed, review: s.review });
  };
  const [left, clock] = useClock(TOTAL, finish);
  useEffect(() => { (async () => { setQ(await make()); nextP.current = make(); clock.start(); })(); }, []);
  async function onDone(ok) {
    const s = st.current;
    s.n++;
    if (ok) {
      s.c++; s.combo++; s.best = Math.max(s.best, s.combo);
      s.score += 10 * (1 + Math.floor(s.combo / 5));
      clock.add(1500);
      if (s.combo % 5 === 0) { sfx('combo'); popText(`${s.combo} 連擊`); }
    } else {
      s.combo = 0; clock.add(-5000);
      s.missed.push(q.id); s.review.push(q.back);
    }
    setScore(s.score); setCombo(s.combo);
    await new Promise(r => setTimeout(r, ok ? 320 : 900));
    if (s.over) return;
    const nq = await nextP.current; nextP.current = make();
    if (!s.over) setQ(nq);
  }
  if (!q) return html`<${Loading} label="磨刀中"/>`;
  return html`<div>
    <${Bar} g=${g}><span class="combo">${combo >= 2 ? `×${1 + Math.floor(combo / 5)} · ${combo} 連擊` : ''}</span><b class="score">${score}</b></${Bar}>
    <${TimeBar} left=${left} total=${TOTAL}/>
    <${MCQ} key=${st.current.n} q=${q} onDone=${onDone}/>
  </div>`;
}

/* ---------------- 配對斬 · Match ---------------- */
function Match({ g, end }) {
  const ROUNDS = 3;
  const [round, setRound] = useState(0);
  const [tiles, setTiles] = useState(null);
  const [sel, setSel] = useState({ L: null, R: null });
  const [gone, setGone] = useState(() => new Set());
  const [bad, setBad] = useState(null);
  const st = useRef({ t0: 0, miss: 0, missed: new Set(), review: [], over: false });
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 500); return () => clearInterval(t); }, []);
  useEffect(() => {
    (async () => {
      const words = await data.knownishWords(4);
      const { list } = await data.loadPhrases();
      const S = store.state();
      const seenP = list.filter(p => store.hasCard('p:' + p.p));
      const phrases = sample(seenP.length >= 6 ? seenP : list.filter(p => p.cur), 2);
      const items = [...words.map(w => ({ k: 'w:' + w.w, en: w.w, zh: zhOf(w) })), ...phrases.map(p => ({ k: 'p:' + p.p, en: p.p, zh: zhOf(p) }))];
      setTiles({ items, L: shuffle(items.slice()), R: shuffle(items.slice()) });
      setGone(new Set()); setSel({ L: null, R: null });
      if (!st.current.t0) st.current.t0 = Date.now();
    })();
  }, [round]);
  function tap(side, it) {
    if (gone.has(it.k) || bad) return;
    const ns = { ...sel, [side]: it };
    if (side === 'L') speak(it.en);
    if (ns.L && ns.R) {
      if (ns.L.k === ns.R.k) {
        const gg = new Set(gone); gg.add(it.k); setGone(gg); setSel({ L: null, R: null });
        sfx('slash'); buzz(10);
        if (gg.size === tiles.items.length) {
          if (round + 1 >= ROUNDS) {
            const s = st.current, sec = (Date.now() - s.t0) / 1000;
            const score = Math.max(0, Math.round(1000 - sec * 6 - s.miss * 25));
            s.over = true;
            setTimeout(() => end({ score, xp: score / 20, good: s.miss <= 2, lines: `${Math.round(sec)} 秒 · 配錯 ${s.miss} 次`, missed: [...s.missed], review: s.review }), 400);
          } else setTimeout(() => setRound(r => r + 1), 400);
        }
      } else {
        const s = st.current; s.miss++;
        if (!s.missed.has(ns.L.k)) { s.missed.add(ns.L.k); s.review.push({ a: ns.L.en, b: tiles.items.find(x => x.k === ns.L.k).zh, say: ns.L.en }); }
        setBad([ns.L.k, ns.R.k]); sfx('bad'); buzz([20, 30, 20]);
        setTimeout(() => { setBad(null); setSel({ L: null, R: null }); }, 450);
        setSel(ns);
      }
    } else setSel(ns);
  }
  if (!tiles) return html`<${Loading} label="洗牌中"/>`;
  const sec = st.current.t0 ? Math.round((Date.now() - st.current.t0) / 1000) : 0;
  const cls = (side, it) => 'mtile' + (side === 'L' ? ' en' : '') + (gone.has(it.k) ? ' gone' : '') + (sel[side]?.k === it.k ? ' sel' : '') + (bad && sel[side]?.k === it.k ? ' bad' : '');
  return html`<div>
    <${Bar} g=${g}><span class="mute small">第 ${round + 1}/${ROUNDS} 回</span><b class="score">${sec}s</b></${Bar}>
    <p class="small mute" style="margin-bottom:10px">左邊英文、右邊中文，點一對就斬。配錯一次扣分。</p>
    <div class="matchgrid">
      <div class="list">${tiles.L.map(it => html`<button class=${cls('L', it)} onClick=${() => tap('L', it)}>${it.en}</button>`)}</div>
      <div class="list">${tiles.R.map(it => html`<button class=${cls('R', it)} onClick=${() => tap('R', it)}>${it.zh}</button>`)}</div>
    </div>
  </div>`;
}

/* ---------------- 絞刑台 · Gallows ---------------- */
const KEYS = 'abcdefghijklmnopqrstuvwxyz'.split('');
function GallowsArt({ miss }) {
  const part = (n, el) => miss >= n ? el : null;
  return html`<svg class="gallows" viewBox="0 0 200 150" aria-label=${`錯 ${miss} 次`}>
    <g stroke="var(--mute)" stroke-width="5" stroke-linecap="round" fill="none"><path d="M20 142h110M50 142V14h82v20"/></g>
    <g stroke="var(--blood)" stroke-width="4.5" stroke-linecap="round" fill="none">
      ${part(1, html`<circle cx="132" cy="46" r="12"/>`)}
      ${part(2, html`<path d="M132 58v36"/>`)}
      ${part(3, html`<path d="M132 68l-18 14"/>`)}
      ${part(4, html`<path d="M132 68l18 14"/>`)}
      ${part(5, html`<path d="M132 94l-14 26"/>`)}
      ${part(6, html`<path d="M132 94l14 26"/>`)}
    </g>
  </svg>`;
}
function Gallows({ g, end }) {
  const MAX = 6;
  const [x, setX] = useState(null);
  const [guessed, setGuessed] = useState(() => new Set());
  const [miss, setMiss] = useState(0);
  const [hint, setHint] = useState(false);
  const [solved, setSolved] = useState(0);
  const [phase, setPhase] = useState('play');
  const pool = useRef([]);
  const ok = w => /^[a-z]{5,14}$/.test(w.w) && data.shortZh(w);
  async function nextWord() {
    if (!pool.current.length) pool.current = (await data.knownishWords(60)).filter(ok);
    if (!pool.current.length) pool.current = (await data.randomWords(120)).filter(ok);
    setX(pool.current.pop()); setGuessed(new Set()); setMiss(0); setHint(false); setPhase('play');
  }
  useEffect(() => { nextWord(); }, []);
  function lose(m) { setMiss(m); setPhase('lost'); sfx('bad'); buzz([40, 40, 80]); speak(x.w); }
  function guess(ch) {
    if (!x || phase !== 'play' || guessed.has(ch)) return;
    const gs = new Set(guessed); gs.add(ch); setGuessed(gs);
    if (x.w.includes(ch)) {
      sfx('tick');
      if ([...x.w].every(c => gs.has(c))) {
        setPhase('won'); setSolved(n => n + 1); sfx('good'); speak(x.w); popText('活下來了');
        setTimeout(nextWord, 1400);
      }
    } else {
      const m = miss + 1;
      if (m >= MAX) lose(m); else { setMiss(m); sfx('bad'); buzz(25); }
    }
  }
  function takeHint() { if (hint || phase !== 'play') return; setHint(true); const m = miss + 1; if (m >= MAX) lose(m); else setMiss(m); }
  useEffect(() => {
    const k = e => { if (/^[a-z]$/i.test(e.key) && !e.metaKey && !e.ctrlKey) guess(e.key.toLowerCase()); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  if (!x) return html`<${Loading} label="架設絞刑台"/>`;
  return html`<div>
    <${Bar} g=${g}><span class="mute small">錯 ${miss}/${MAX}</span><b class="score">${solved}</b></${Bar}>
    <${GallowsArt} miss=${miss}/>
    <div class="card center" style="padding:12px">
      <div class="zh" style="font-size:16px">${data.shortZh(x)}</div>
      ${hint ? html`<p class="small mute" style="margin-top:4px">${data.shortEn(x)}</p>`
        : phase === 'play' && html`<button class="btn sm ghost" onClick=${takeHint}>英文釋義提示（算錯一次）</button>`}
    </div>
    <div class="slots" aria-label="單字">${[...x.w].map(c => html`<span class=${phase === 'lost' && !guessed.has(c) ? 'rev' : ''}>${guessed.has(c) || phase !== 'play' ? c : ''}</span>`)}</div>
    ${phase === 'lost' ? html`<div class="stack center">
        <p>吊死了。答案是 <b class="serif" style="font-size:20px">${x.w}</b> ${x.ipa && html`<span class="mute">/${x.ipa}/</span>`}</p>
        <button class="btn primary block" onClick=${() => end({ score: solved, xp: solved * 15, good: solved >= 5, lines: `連續救活 ${solved} 個字`, missed: ['w:' + x.w], review: [{ a: x.w, b: data.shortZh(x), say: x.w }] })}>結算</button>
      </div>`
      : html`<div class="keys">${KEYS.map(k => html`<button class=${guessed.has(k) ? (x.w.includes(k) ? 'hit' : 'miss') : ''} disabled=${guessed.has(k) || phase !== 'play'} onClick=${() => guess(k)}>${k}</button>`)}</div>`}
  </div>`;
}

/* ---------------- Complete the Words (C-test) ---------------- */
function CTest({ g, end }) {
  const TOTAL = 180000;
  const [p, setP] = useState(null);
  const [vals, setVals] = useState({});
  const [done, setDone] = useState(false);
  const refs = useRef([]);
  useEffect(() => {
    (async () => {
      const c = await data.loadContent();
      let played = [];
      try { played = JSON.parse(localStorage.getItem('reaper:ctest')) || []; } catch { /* none */ }
      let left = c.passages.filter(x => !played.includes(x.title));
      if (!left.length) { played = []; left = c.passages; }
      const pick = left[Math.floor(Math.random() * left.length)];
      try { localStorage.setItem('reaper:ctest', JSON.stringify([...played, pick.title])); } catch { /* private mode */ }
      setP(pick); clock.start();
    })();
  }, []);
  const segs = useMemo(() => p && data.makeCTest(p.text), [p]);
  const gaps = useMemo(() => segs ? segs.filter(s => s.ans) : [], [segs]);
  const right = i => norm(vals[i] || '') === gaps[i].ans.toLowerCase();
  function check() { if (done) return; clock.stop(); setDone(true); const n = gaps.filter((_, i) => right(i)).length; sfx(n >= 7 ? 'win' : 'bad'); }
  const [left, clock] = useClock(TOTAL, check);
  if (!p) return html`<${Loading} label="挑一篇學術短文"/>`;
  const correct = done ? gaps.filter((_, i) => right(i)).length : 0;
  let gi = -1;
  const mm = Math.floor(left / 60000), ss = Math.floor(left / 1000) % 60;
  return html`<div>
    <${Bar} g=${g}><b class="score" style="font-size:20px">${done ? `${correct}/10` : `${mm}:${String(ss).padStart(2, '0')}`}</b></${Bar}>
    ${!done && html`<${TimeBar} left=${left} total=${TOTAL}/>`}
    <p class="small mute" style="margin-bottom:10px">${p.field} · ${p.title} — 第一句完整；之後每隔一個字砍掉後半，把它補完。</p>
    <div class="card ctest">${segs.map(s => {
      if (!s.ans) return s.t;
      const i = ++gi;
      const cls = done ? (right(i) ? 'right' : 'wrong') : '';
      return html`<span class="gap">${s.pre}<input ref=${el => { refs.current[i] = el; }} class=${cls} value=${vals[i] || ''} readOnly=${done}
        style=${`width:${s.ans.length * 0.62 + 0.7}em`} maxLength=${s.ans.length + 2} placeholder=${'_'.repeat(s.ans.length)}
        autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label=${`第 ${i + 1} 格，${s.pre} 後面 ${s.ans.length} 個字母`}
        onInput=${e => { const v = e.target.value; setVals(o => ({ ...o, [i]: v })); if (v.length >= s.ans.length && refs.current[i + 1]) refs.current[i + 1].focus(); }}
        onKeyDown=${e => { if (e.key === 'Enter') { e.preventDefault(); (refs.current[i + 1] || e.target).focus(); } }}/>${done && !right(i) && html`<span class="fix">${s.ans}</span>`}</span>`;
    })}</div>
    <div style="margin-top:14px">
      ${!done ? html`<button class="btn primary block" onClick=${check}>交卷</button>`
        : html`<div class="stack"><p class="center">${correct >= 9 ? '幾乎無懈可擊。' : correct >= 7 ? '還行，但 C2 要全對。' : '這篇把你砍得不輕。'}</p>
          <button class="btn primary block" onClick=${() => end({ score: correct, xp: correct * 6, good: correct >= 8, lines: `${p.title} · 用時 ${Math.round((TOTAL - left) / 1000)} 秒`,
            review: gaps.map((s, i) => ({ s, i })).filter(({ i }) => !right(i)).map(({ s, i }) => ({ a: s.word, b: `你寫：${s.pre}${vals[i] || '＿'}`, say: s.word })) })}>結算</button></div>`}
    </div>
  </div>`;
}

/* ---------------- Build a Sentence ---------------- */
function Build({ g, end }) {
  const N = 10;
  const [items, setItems] = useState(null);
  const [i, setI] = useState(0);
  const [ans, setAns] = useState([]);
  const [res, setRes] = useState(null);
  const st = useRef({ ok: 0, review: [], t0: Date.now() });
  useEffect(() => { data.loadContent().then(c => setItems(sample(c.build, N))); }, []);
  const chunks = useMemo(() => items && shuffle([...items[i].ch.map(t => ({ t })), { t: items[i].d, d: true }]), [items, i]);
  if (!items) return html`<${Loading} label="拆句子中"/>`;
  const it = items[i];
  const want = it.ch.join(' ');
  function check() {
    const ok = ans.map(k => chunks[k].t).join(' ') === want;
    setRes(ok); sfx(ok ? 'good' : 'bad'); buzz(ok ? 12 : [20, 30, 20]);
    if (ok) st.current.ok++; else st.current.review.push({ a: want, b: `情境：${it.ctx}　陷阱：${it.d}`, say: want });
    speak(want);
  }
  function next() {
    if (i + 1 >= items.length) {
      const s = st.current;
      end({ score: s.ok, xp: s.ok * 8, good: s.ok >= 8, lines: `${N} 題答對 ${s.ok} 題 · ${Math.round((Date.now() - s.t0) / 1000)} 秒`, review: s.review });
    } else { setI(i + 1); setAns([]); setRes(null); }
  }
  return html`<div>
    <${Bar} g=${g}><span class="mute small">${i + 1}/${N}</span><b class="score">${st.current.ok}</b></${Bar}>
    <div class="bs-ctx"><span class="chip">A</span><div class="bubble">${it.ctx}</div></div>
    <p class="small mute" style="margin-top:12px">B 的回答：用下面的詞塊排出正確句子（有一塊用不到）</p>
    <div class=${'bs-ans' + (res === null ? '' : res ? ' right' : ' wrong')} aria-live="polite">
      ${ans.map((k, j) => html`<button class="chunk inans" disabled=${res !== null} onClick=${() => setAns(ans.filter((_, m) => m !== j))}>${chunks[k].t}</button>`)}
    </div>
    ${res === null ? html`<div class="chunks">${chunks.map((c, k) => html`<button class=${'chunk' + (ans.includes(k) ? ' used' : '')} onClick=${() => setAns([...ans, k])}>${c.t}</button>`)}</div>
      <div class="row" style="margin-top:16px">
        <button class="btn grow" onClick=${() => setAns([])} disabled=${!ans.length}>清空</button>
        <button class="btn primary grow" onClick=${check} disabled=${ans.length !== it.ch.length}>確認</button>
      </div>`
      : html`<div class="explain"><b class=${res ? 'ok' : 'no'}>${res ? '正確' : '不對'}</b>${!res && html` — 正解：<b>${want}</b>`}<p class="small" style="margin-top:6px">陷阱詞塊：「${it.d}」</p></div>
      <button class="btn primary block" style="margin-top:12px" onClick=${next}>${i + 1 >= items.length ? '結算' : '下一題'}</button>`}
  </div>`;
}

/* ---------------- 語感閃電 · Blitz ---------------- */
function Blitz({ g, end }) {
  const PER = 8000, LIVES = 3;
  const [q, setQ] = useState(null);
  const [lives, setLives] = useState(LIVES);
  const [score, setScore] = useState(0);
  const [wait, setWait] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const st = useRef({ pool: null, n: 0, score: 0, lives: LIVES, review: [], over: false, c: null });
  const [left, clock] = useClock(PER, () => miss(true));
  function nextQ() {
    const s = st.current;
    if (!s.pool.length) s.pool = shuffle([...s.c.sItems, ...s.c.gItems.filter(x => x.t === 'mc')]);
    s.n++; setTimeUp(false); setWait(false);
    setQ(contentQ(s.pool.pop(), s.c)); clock.reset(PER);
  }
  useEffect(() => { data.loadContent().then(c => { st.current.c = c; st.current.pool = shuffle([...c.sItems, ...c.gItems.filter(x => x.t === 'mc')]); nextQ(); }); }, []);
  function miss(timeout) {
    const s = st.current; if (s.over) return;
    clock.stop();
    if (timeout) { setTimeUp(true); sfx('bad'); buzz([20, 30, 20]); }
    s.lives--; setLives(s.lives); s.review.push(q ? q.back : null);
    setWait(true);
  }
  function onDone(ok) {
    const s = st.current;
    if (ok) { clock.stop(); s.score++; setScore(s.score); if (s.score % 5 === 0) { sfx('combo'); popText(`${s.score}`); } setTimeout(nextQ, 380); }
    else miss(false);
  }
  function cont() {
    const s = st.current;
    if (s.lives <= 0) { s.over = true; end({ score: s.score, xp: s.score * 5, good: s.score >= 15, lines: `撐了 ${s.n} 題`, review: s.review.filter(Boolean) }); }
    else nextQ();
  }
  if (!q) return html`<${Loading} label="充電中"/>`;
  return html`<div>
    <${Bar} g=${g}><${Lives} n=${lives} max=${LIVES}/><b class="score">${score}</b></${Bar}>
    <${TimeBar} left=${wait ? 0 : left} total=${PER}/>
    <${MCQ} key=${st.current.n} q=${q} onDone=${onDone} timeUp=${timeUp} explain=${true}/>
    ${wait && html`<div style="margin-top:12px">${timeUp && html`<p class="center" style="color:var(--bad);font-weight:800;margin-bottom:8px">時間到</p>`}
      ${timeUp && q.explain && html`<div class="explain" style="margin-bottom:12px">${q.explain}</div>`}
      <button class="btn primary block" onClick=${cont}>${lives > 0 ? '繼續' : '結算'}</button></div>`}
  </div>`;
}

/* ---------------- 聽寫地獄 · Dictation ---------------- */
function Dictation({ g, end }) {
  const N = 10;
  const [words, setWords] = useState(null);
  const [started, setStarted] = useState(false);
  const [i, setI] = useState(0);
  const [val, setVal] = useState('');
  const [res, setRes] = useState(null);
  const [hint, setHint] = useState(false);
  const st = useRef({ score: 0, review: [], missed: [] });
  const inp = useRef();
  useEffect(() => {
    (async () => {
      let ws = (await data.knownishWords(40)).filter(w => /^[a-z]{4,}$/.test(w.w));
      if (ws.length < N) ws = [...ws, ...(await data.randomWords(60)).filter(w => /^[a-z]{5,}$/.test(w.w))];
      setWords(ws.slice(0, N));
    })();
  }, []);
  useEffect(() => { if (started && !res) inp.current?.focus(); }, [started, i, res]);
  if (!canSpeak()) return html`<div class="done stack"><${Bar} g=${g}/><p>這個瀏覽器沒有語音功能，聽寫玩不了。換 Chrome 或 Safari 試試。</p></div>`;
  if (!words) return html`<${Loading} label="清喉嚨"/>`;
  const w = words[i];
  if (!started) return html`<div><${Bar} g=${g}/><div class="done stack">
    <${Mascot} mood="idle" size=${110}/>
    <h2>${N} 個字，只聽不看</h2>
    <p class="mute">完全拼對 10 分，看中文提示只拿 5 分，差一個字母 4 分。可以重播、也可以放慢。</p>
    <button class="btn primary block" onClick=${() => { setStarted(true); speak(w.w); }}>開始（打開聲音）</button>
  </div></div>`;
  function submit(e) {
    e.preventDefault();
    if (res) { next(); return; }
    const v = norm(val), t = w.w;
    const pts = v === t ? (hint ? 5 : 10) : lev(v, t) <= 1 && v.length > 2 ? (hint ? 2 : 4) : 0;
    st.current.score += pts;
    if (pts < 10) { st.current.review.push({ a: w.w, b: `你拼：${val || '（空白）'} · ${data.shortZh(w)}`, say: w.w }); st.current.missed.push('w:' + w.w); }
    setRes({ pts }); sfx(pts >= 5 ? 'good' : 'bad'); buzz(pts >= 5 ? 10 : [20, 30, 20]); speak(w.w);
  }
  function next() {
    if (i + 1 >= N) { const s = st.current; end({ score: s.score, xp: s.score / 2, good: s.score >= 70, lines: `${N} 個字`, review: s.review, missed: s.missed }); return; }
    setI(i + 1); setVal(''); setRes(null); setHint(false);
    speak(words[i + 1].w);
  }
  return html`<form onSubmit=${submit}>
    <${Bar} g=${g}><span class="mute small">${i + 1}/${N}</span><b class="score">${st.current.score}</b></${Bar}>
    <div class="qcard center stack">
      <div class="row" style="justify-content:center;gap:14px">
        <button type="button" class="btn" onClick=${() => speak(w.w)}><${Icon} n="speak"/> 重播</button>
        <button type="button" class="btn" onClick=${() => speak(w.w, 0.55)}>慢速</button>
      </div>
      ${hint || res ? html`<p class="zh" style="font-size:16px">${data.shortZh(w)}</p>` : html`<button type="button" class="btn sm ghost" onClick=${() => setHint(true)}>看中文提示（分數減半）</button>`}
    </div>
    <input ref=${inp} class=${'typein' + (res ? (res.pts >= 5 ? ' right' : ' wrong') : '')} style="margin-top:14px" type="text" value=${val} readOnly=${!!res}
      onInput=${e => setVal(e.target.value)} autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="聽到什麼就拼什麼" aria-label="拼字"/>
    ${res && html`<div class="explain" style="margin-top:12px"><b class=${res.pts >= 5 ? 'ok' : 'no'}>+${res.pts}</b> — <b class="serif" style="font-size:19px">${w.w}</b> ${w.ipa && html`<span class="mute">/${w.ipa}/</span>`}</div>`}
    <button class="btn primary block" style="margin-top:12px" type="submit">${res ? (i + 1 >= N ? '結算' : '下一個') : '確認'}</button>
  </form>`;
}

/* ---------------- 死神模式 · Survival ---------------- */
async function randomQuestion() {
  const r = Math.random();
  if (r < 0.5) { const [x] = await data.randomWords(1); return wordQ(x, r < 0.2 ? 'def' : 'zh'); }
  if (r < 0.65) { const { list } = await data.loadPhrases(); return phraseQ(list[Math.floor(Math.random() * list.length)]); }
  const c = await data.loadContent();
  const xs = r < 0.83 ? c.gItems : c.sItems;
  return contentQ(xs[Math.floor(Math.random() * xs.length)], c);
}
function Survival({ g, end }) {
  const [q, setQ] = useState(null);
  const [n, setN] = useState(0);
  const [timeUp, setTimeUp] = useState(false);
  const [dead, setDead] = useState(false);
  const st = useRef({ n: 0, over: false });
  const nextP = useRef(null);
  const per = k => Math.max(5000, 13000 - k * 350);
  const [left, clock] = useClock(per(0), () => die(true));
  useEffect(() => {
    (async () => {
      await Promise.all([data.loadWords(), data.loadPhrases(), data.loadContent()]);
      setQ(await randomQuestion()); nextP.current = randomQuestion(); clock.reset(per(0));
    })();
  }, []);
  function die(timeout) {
    if (st.current.over) return;
    st.current.over = true; clock.stop();
    if (timeout) { setTimeUp(true); sfx('bad'); }
    buzz([60, 40, 120]); setDead(true);
  }
  async function onDone(ok) {
    if (!ok) { die(false); return; }
    clock.stop();
    const k = ++st.current.n; setN(k);
    if (k % 10 === 0) { sfx('combo'); popText(`${k}`); }
    await new Promise(r => setTimeout(r, 300));
    const nq = await nextP.current; nextP.current = randomQuestion();
    setQ(nq); clock.reset(per(k));
  }
  if (!q) return html`<${Loading} label="死神正在靠近"/>`;
  const k = st.current.n;
  return html`<div>
    <${Bar} g=${g}><span class="mute small">${Math.round(per(k) / 1000)} 秒/題</span><b class="score">${n}</b></${Bar}>
    <${TimeBar} left=${dead ? 0 : left} total=${per(k)}/>
    <${MCQ} key=${k} q=${q} onDone=${onDone} timeUp=${timeUp} explain=${true}/>
    ${dead && html`<div style="margin-top:12px" class="stack">
      <p class="center" style="color:var(--bad);font-weight:800">${timeUp ? '太慢了。' : '錯一題，就結束。'}</p>
      ${timeUp && q.explain && html`<div class="explain">${q.explain}</div>`}
      <button class="btn primary block" onClick=${() => end({ score: n, xp: n * 6, good: n >= 20, lines: n >= 30 ? '這個程度可以去考了。' : `撐過 ${n} 題`, missed: q.id[0] === 'w' || q.id[0] === 'p' ? [q.id] : [], review: [q.back] })}>結算</button>
    </div>`}
  </div>`;
}

/* ---------------- 遺忘魔王 · Boss ---------------- */
function BossArt({ hit, hp }) {
  const rage = hp < 0.35;
  return html`<svg class=${'boss' + (hit ? ' hit' : '')} viewBox="0 0 120 120" aria-hidden="true">
    <path d="M24 34 12 8l26 16M96 34l12-26-26 16" fill="#6b1f8f" stroke="#2a0a38" stroke-width="2"/>
    <path d="M60 18c26 0 44 20 44 46 0 20-8 34-18 44l-8-8-8 10-10-10-10 10-8-10-8 8C24 98 16 84 16 64c0-26 18-46 44-46z" fill="#3a1450" stroke="#b04cff" stroke-width="2"/>
    <g fill=${rage ? '#ff2d55' : '#ff4757'} style="filter:drop-shadow(0 0 4px #ff4757)">
      <path d="M36 54l18 6-18 6z"/><path d="M84 54l-18 6 18 6z"/>
    </g>
    <path d=${rage ? 'M40 84q20-14 40 0' : 'M42 82q18 8 36 0'} stroke="#ff4757" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M46 84l4 7 4-6 4 7 4-7 4 6 4-7" stroke="#f4ece1" stroke-width="2" fill="none" stroke-linejoin="round"/>
  </svg>`;
}
function Boss({ g, end }) {
  const PER = 10000, LIVES = 3;
  const [setup, setSetup] = useState(null);
  const [q, setQ] = useState(null);
  const [hp, setHp] = useState(1);
  const [lives, setLives] = useState(LIVES);
  const [hit, setHit] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const st = useRef({ n: 0, hp: 0, max: 0, lives: LIVES, order: [], review: [], over: false, ids: [] });
  const [left, clock] = useClock(PER, () => hurt(true));
  useEffect(() => {
    (async () => {
      const S = store.state();
      let ids = store.leeches(12);
      if (ids.length < 6) {
        const lapsed = Object.entries(S.cards).filter(([id, a]) => a[5] >= 1 && a[6] !== 9 && !ids.includes(id)).sort((a, b) => b[1][5] - a[1][5]).map(x => x[0]);
        ids = [...ids, ...lapsed].slice(0, 12);
      }
      let rookie = false;
      if (ids.length < 6) {
        rookie = true;
        const { list } = await data.loadWords();
        ids = [...ids, ...sample(list.filter(x => x.lv === 'C2' && x.en.length), 10 - ids.length).map(x => 'w:' + x.w)];
      }
      const max = Math.max(8, Math.min(16, ids.length + 4));
      Object.assign(st.current, { ids, hp: max, max, order: shuffle(ids.slice()) });
      setSetup({ ids, rookie, max });
    })();
  }, []);
  async function nextQ() {
    const s = st.current;
    if (!s.order.length) s.order = shuffle(s.ids.slice());
    let nq = null;
    while (!nq && s.order.length) nq = await questionFor(s.order.pop());
    s.n++; setTimeUp(false); setQ(nq); clock.reset(PER);
  }
  function finish(win) {
    const s = st.current; if (s.over) return; s.over = true; clock.stop();
    const dealt = s.max - Math.max(0, s.hp);
    const score = win ? 100 + s.lives * 50 : Math.round(dealt / s.max * 100);
    setTimeout(() => end({ score, xp: win ? 80 : 20, good: win, verdict: win ? '魔王倒下了。但它明天會換張臉回來。' : '你被自己忘掉的字打敗了。',
      lines: win ? `剩 ${s.lives} 條命` : `打掉 ${Math.round(dealt / s.max * 100)}% 血量`, review: s.review }), 700);
  }
  function hurt(timeout) {
    const s = st.current; if (s.over) return;
    clock.stop();
    if (timeout) { setTimeUp(true); sfx('bad'); }
    buzz([40, 30, 60]);
    s.lives--; setLives(s.lives);
    if (q) s.review.push(q.back);
    if (s.lives <= 0) finish(false); else setTimeout(nextQ, 1400);
  }
  function onDone(ok, ms) {
    if (!ok) { hurt(false); return; }
    const s = st.current;
    clock.stop();
    const crit = ms < 3500;
    s.hp -= crit ? 2 : 1; setHp(Math.max(0, s.hp) / s.max);
    setHit(true); setTimeout(() => setHit(false), 350);
    sfx(crit ? 'combo' : 'slash'); popText(crit ? '爆擊！' : '斬！');
    if (s.hp <= 0) finish(true); else setTimeout(nextQ, 450);
  }
  if (!setup) return html`<${Loading} label="召喚魔王"/>`;
  if (!q) return html`<div><${Bar} g=${g}/><div class="done stack">
    <${BossArt} hp=${1}/>
    <h2>遺忘魔王</h2>
    <p class="mute">${setup.rookie ? '你還沒有忘過幾張卡。這隻魔王用 C2 字表的怪字拼成，先拿它練手。' : `它由你忘最多次的 ${setup.ids.length} 張卡組成。快答（3.5 秒內）是爆擊，答錯或超過 10 秒會被反咬。`}</p>
    <button class="btn primary block" onClick=${nextQ}><${Icon} n="sword"/> 開戰</button>
  </div></div>`;
  return html`<div>
    <${Bar} g=${g}><${Lives} n=${lives} max=${LIVES}/></${Bar}>
    <${BossArt} hit=${hit} hp=${hp}/>
    <div class="bossbar" style="margin:8px 0 6px" aria-label=${`魔王血量 ${Math.round(hp * 100)}%`}><i style=${`width:${hp * 100}%`}></i></div>
    <${TimeBar} left=${left} total=${PER}/>
    <${MCQ} key=${st.current.n} q=${q} onDone=${onDone} timeUp=${timeUp} explain=${true}/>
  </div>`;
}
