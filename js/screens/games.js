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
  { id: 'blitz', name: '語感閃電', desc: '搭配、介系詞、語域，8 秒一題（長題加秒），三條命', icon: 'wave', c: 'var(--s)', unit: '題' },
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
    <button type="button" class="iconbtn" onClick=${back} aria-label="離開"><${Icon} n="close"/></button>
    <b class="grow serif" style="font-size:17px">${g.name}</b>${children}
  </div>`;
}
/** Countdown bar. It reads the clock on every frame and moves by transform, so the game around it never re-renders for it. */
function TimeBar({ clock, total, zero }) {
  const el = useRef(null);
  const p = useRef(); p.current = { total, zero };
  useEffect(() => {
    let raf = 0, last = -1, low = null;
    const frame = () => {
      const i = el.current;
      if (i) {
        const r = p.current.zero ? 0 : Math.min(1, clock.left() / p.current.total);
        if (Math.abs(r - last) > 0.0008) { last = r; i.style.transform = `scaleX(${r.toFixed(4)})`; }
        const l = r > 0 && r < 0.25;
        if (l !== low) { low = l; i.classList.toggle('low', l); }
      }
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [clock]);
  return html`<div class="timer" aria-hidden="true"><i class="fx" ref=${el}></i></div>`;
}
const Lives = ({ n, max }) => html`<div class="lives" aria-label=${`剩 ${n} 條命`}>${Array.from({ length: max }, (_, i) => html`<span class=${i < n ? '' : 'gone'}><${Icon} n="heart" fill/></span>`)}</div>`;

/** A countdown that can be started, paused, extended and reset. It re-renders its game once a second (`sec`), not ten times. */
function useClock(total, onEnd) {
  const s = useRef({ end: 0, on: false, done: false, rem: total });
  const cb = useRef(onEnd); cb.current = onEnd;
  const [sec, setSec] = useState(Math.ceil(total / 1000));
  const shown = useRef(sec);
  const ctl = useMemo(() => {
    const show = ms => { const v = Math.ceil(ms / 1000); if (v !== shown.current) { shown.current = v; setSec(v); } };
    const o = {
      show,
      left() { const c = s.current; return c.on ? Math.max(0, c.end - Date.now()) : c.rem; },
      start() { const c = s.current; if (!c.on && !c.done) { c.on = true; c.end = Date.now() + c.rem; } },
      pause() { const c = s.current; if (c.on) { c.rem = Math.max(0, c.end - Date.now()); c.on = false; } },
      add(ms) { const c = s.current; if (c.on) c.end += ms; else c.rem = Math.max(0, c.rem + ms); show(o.left()); },
      reset(ms) { const c = s.current; c.done = false; c.on = true; c.end = Date.now() + ms; c.rem = ms; show(ms); },
      stop() { const c = s.current; if (c.on) c.rem = Math.max(0, c.end - Date.now()); c.done = true; c.on = false; },
    };
    return o;
  }, []);
  useEffect(() => {
    const t = setInterval(() => {
      const c = s.current;
      if (!c.on || c.done) return;
      const l = Math.max(0, c.end - Date.now());
      ctl.show(l);
      if (!l) { c.done = true; c.on = false; c.rem = 0; cb.current(); }
    }, 100);
    return () => clearInterval(t);
  }, []);
  return [sec, ctl];
}
// Long grammar items get extra time: 300 characters of C2 prose cannot even be read in 8 seconds.
const qChars = q => (q.prompt || (q.err || []).map(p => typeof p === 'string' ? p : p.u).join('')).length + q.opts.join('').length;
const readMs = q => Math.min(10000, Math.max(0, qChars(q) - 100) * 40);
const sleep = ms => new Promise(r => setTimeout(r, ms));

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

/**
 * Multiple choice. Reports once; the parent decides when to move on. Give it a key that changes only
 * when the question does: re-keying it on the answer would wipe the right/wrong marks and unlock it.
 */
function MCQ({ q, onDone, timeUp, explain }) {
  const [chosen, setChosen] = useState(null);
  const t0 = useRef(Date.now());
  const once = useRef(false);
  const locked = chosen !== null || !!timeUp;
  function choose(i) {
    if (locked || once.current) return;
    // A tap in the first 250 ms is the tail of a double tap on the previous screen, not an answer.
    if (Date.now() - t0.current < 250) return;
    once.current = true;
    setChosen(i);
    const ok = i === q.a;
    sfx(ok ? 'good' : 'bad'); buzz(ok ? 10 : [20, 30, 20]);
    onDone(ok, Date.now() - t0.current);
  }
  const onKey = useRef(); onKey.current = e => {
    if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey) return;
    const j = '1234'.indexOf(e.key) >= 0 ? '1234'.indexOf(e.key) : 'abcd'.indexOf(e.key.toLowerCase());
    if (j >= 0 && j < q.opts.length) choose(j);
  };
  useEffect(() => { const k = e => onKey.current(e); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const ok = chosen === q.a;
  return html`<div class="stack qin">
    <div class="qcard">
      <span class="qkind">${q.kind}</span>
      <${Prompt} q=${q}/>
      ${q.big && q.say && html`<div class="center"><${Speaker} text=${q.say}/></div>`}
    </div>
    <div class=${'opts' + (locked ? ' locked' : '')}>${q.opts.map((o, i) => {
      const cls = !locked ? '' : i === q.a ? (i === chosen ? 'right got' : 'right') : i === chosen ? 'wrong' : 'dim';
      const mark = !locked ? '' : i === q.a ? 'check' : i === chosen ? 'close' : '';
      return html`<button class=${'opt ' + cls} onClick=${() => choose(i)} aria-pressed=${i === chosen}>
        ${mark ? html`<b class="mk"><${Icon} n=${mark}/></b>` : !q.fixedOrder && html`<b>${LET[i]}</b>`}<span>${o}</span></button>`;
    })}</div>
    <p class="sr" role="status">${locked ? (ok ? '答對' : `${chosen === null ? '時間到' : '答錯'}，正解：${q.opts[q.a]}`) : ''}</p>
    ${explain && locked && !ok && q.explain && html`<div class="explain">${q.explain}</div>`}
  </div>`;
}

/* ---------------- 收割時刻 · Reaper Rush ---------------- */
function Rush({ g, end }) {
  const TOTAL = 60000;
  const [q, setQ] = useState(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [qn, setQn] = useState(0); // changes with the question only: the MCQ's key
  const [stamp, setStamp] = useState(null);
  const st = useRef({ n: 0, c: 0, best: 0, score: 0, combo: 0, missed: [], review: [], over: false, busy: false });
  const pool = useRef([]);
  const nextP = useRef(null);
  const make = async () => {
    if (!pool.current.length) pool.current = await data.knownishWords(40);
    return wordQ(pool.current.pop(), Math.random() < 0.35 ? 'def' : 'zh');
  };
  // Build the next question after the current one has painted, not in the same frame.
  const prefetch = () => setTimeout(() => { if (!st.current.over && !nextP.current) nextP.current = make(); }, 80);
  const take = async () => {
    const p = nextP.current || make(); nextP.current = null;
    try { return await p; } catch { return make(); }
  };
  const finish = () => {
    const s = st.current; if (s.over) return; s.over = true; clock.stop();
    end({ score: s.score, xp: s.score / 10, good: s.c >= s.n * 0.8, lines: `答 ${s.n} 題 · 對 ${s.c} 題 · 最高連擊 ${s.best}`, missed: s.missed, review: s.review });
  };
  const [sec, clock] = useClock(TOTAL, finish);
  useEffect(() => { (async () => { const first = await make(); setQ(first); setQn(1); clock.start(); prefetch(); })(); }, []);
  async function onDone(ok) {
    const s = st.current;
    if (s.busy || s.over) return;
    s.busy = true; s.n++;
    clock.pause(); // the feedback pause is not the player's time
    if (ok) {
      s.c++; s.combo++; s.best = Math.max(s.best, s.combo);
      const pts = 10 * (1 + Math.floor(s.combo / 5));
      s.score += pts; clock.add(1500);
      setStamp({ ok: true, t: `+${pts}`, s: '+1.5 秒' });
      if (s.combo % 5 === 0) { sfx('combo'); popText(`${s.combo} 連擊`); }
    } else {
      const broke = s.combo;
      s.combo = 0; clock.add(-5000);
      s.missed.push(q.id); s.review.push(q.back);
      setStamp({ ok: false, t: '−5 秒', s: broke >= 2 ? `${broke} 連擊斷了` : '' });
    }
    setScore(s.score); setCombo(s.combo);
    await sleep(ok ? 420 : 1200);
    if (s.over) return;
    const nq = await take();
    if (s.over) return;
    setQ(nq); setQn(x => x + 1); setStamp(null); s.busy = false;
    clock.start(); prefetch();
  }
  if (!q) return html`<${Loading} label="磨刀中"/>`;
  const mult = 1 + Math.floor(combo / 5);
  return html`<div>
    <${Bar} g=${g}><span class="combo">${combo >= 2 ? `${mult > 1 ? `×${mult} · ` : ''}${combo} 連擊` : ''}</span><b class="score">${score}</b></${Bar}>
    <div class="trow"><${TimeBar} clock=${clock} total=${TOTAL}/><b class=${'secs' + (stamp ? (stamp.ok ? ' gain' : ' hurt') : '')} aria-label=${`剩 ${sec} 秒`}>${sec}s</b></div>
    <div class="rel">
      ${stamp && html`<div class=${'stamp ' + (stamp.ok ? 'ok' : 'no')} aria-hidden="true">${stamp.t}${stamp.s && html`<small>${stamp.s}</small>`}</div>`}
      <${MCQ} key=${qn} q=${q} onDone=${onDone}/>
    </div>
  </div>`;
}

/* ---------------- 配對斬 · Match ---------------- */
// Only this little counter ticks each second; the tile grid re-renders on taps alone.
function Elapsed({ t0 }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, []);
  return html`<b class="score">${t0 ? Math.round((Date.now() - t0) / 1000) : 0}s</b>`;
}
function Match({ g, end }) {
  const ROUNDS = 3;
  const [round, setRound] = useState(0);
  const [tiles, setTiles] = useState(null);
  const [sel, setSel] = useState({ L: null, R: null });
  const [gone, setGone] = useState(() => new Set());
  const [bad, setBad] = useState(null);
  const st = useRef({ t0: 0, miss: 0, missed: new Set(), review: [], over: false, used: new Set() });
  useEffect(() => {
    (async () => {
      const { list } = await data.loadPhrases();
      const seenP = list.filter(p => store.hasCard('p:' + p.p));
      // No two tiles may share a meaning (or a word from an earlier round): a pair must have one answer.
      const used = st.current.used, zhs = new Set();
      const uniq = (xs, n) => xs.filter(x => {
        if (!x.zh || used.has(x.k) || zhs.has(x.zh)) return false;
        zhs.add(x.zh); return true;
      }).slice(0, n);
      const asTile = w => ({ k: 'w:' + w.w, en: w.w, zh: zhOf(w) });
      let words = uniq((await data.knownishWords(14)).map(asTile), 4);
      if (words.length < 4) words = [...words, ...uniq((await data.randomWords(20)).map(asTile), 4 - words.length)];
      const phrases = uniq(sample(seenP.length >= 12 ? seenP : list.filter(p => p.cur), 8).map(p => ({ k: 'p:' + p.p, en: p.p, zh: zhOf(p) })), 2);
      const items = [...words, ...phrases];
      items.forEach(x => used.add(x.k));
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
  const cls = (side, it) => 'mtile' + (side === 'L' ? ' en' : '') + (gone.has(it.k) ? ' gone' : '') + (sel[side]?.k === it.k ? ' sel' : '') + (bad && sel[side]?.k === it.k ? ' bad' : '');
  return html`<div>
    <${Bar} g=${g}><span class="mute small">第 ${round + 1}/${ROUNDS} 回</span><${Elapsed} t0=${st.current.t0}/></${Bar}>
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
  const [sec, clock] = useClock(TOTAL, check);
  if (!p) return html`<${Loading} label="挑一篇學術短文"/>`;
  const correct = done ? gaps.filter((_, i) => right(i)).length : 0;
  let gi = -1;
  const mm = Math.floor(sec / 60), ss = sec % 60;
  return html`<div>
    <${Bar} g=${g}><b class="score" style="font-size:20px">${done ? `${correct}/10` : `${mm}:${String(ss).padStart(2, '0')}`}</b></${Bar}>
    ${!done && html`<${TimeBar} clock=${clock} total=${TOTAL}/>`}
    <p class="small mute" style="margin-bottom:10px">${p.field} · ${p.title} — 第一句完整；之後每隔一個字砍掉後半，把它補完。</p>
    <div class="card ctest">${segs.map(s => {
      if (!s.ans) return s.t;
      const i = ++gi;
      const cls = done ? (right(i) ? 'right' : 'wrong') : '';
      return html`<span class="gap">${s.pre}<input ref=${el => { refs.current[i] = el; }} class=${cls} value=${vals[i] || ''} readOnly=${done}
        style=${`width:${s.ans.length * 0.62 + 0.7}em`} maxLength=${s.ans.length + 2} placeholder=${'_'.repeat(s.ans.length)}
        autocomplete="off" autocapitalize="off" autocorrect=${false} spellcheck=${false} aria-label=${`第 ${i + 1} 格，${s.pre} 後面 ${s.ans.length} 個字母`}
        onInput=${e => { const v = e.target.value; setVals(o => ({ ...o, [i]: v })); if (v.length >= s.ans.length && refs.current[i + 1]) refs.current[i + 1].focus(); }}
        onKeyDown=${e => { if (e.key === 'Enter') { e.preventDefault(); (refs.current[i + 1] || e.target).focus(); } }}/>${done && !right(i) && html`<span class="fix">${s.ans}</span>`}</span>`;
    })}</div>
    <div style="margin-top:14px">
      ${!done ? html`<button class="btn primary block" onClick=${check}>交卷</button>`
        : html`<div class="stack"><p class="center">${correct >= 9 ? '幾乎無懈可擊。' : correct >= 7 ? '還行，但 C2 要全對。' : '這篇把你砍得不輕。'}</p>
          <button class="btn primary block" onClick=${() => end({ score: correct, xp: correct * 6, good: correct >= 8, lines: `${p.title} · 用時 ${Math.round((TOTAL - clock.left()) / 1000)} 秒`,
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
  const BASE = 8000, LIVES = 3;
  const [q, setQ] = useState(null);
  const [lives, setLives] = useState(LIVES);
  const [score, setScore] = useState(0);
  const [wait, setWait] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const st = useRef({ pool: null, n: 0, score: 0, lives: LIVES, review: [], over: false, c: null, per: BASE, busy: false });
  const [, clock] = useClock(BASE, () => miss(true));
  const refill = c => shuffle([...c.sItems, ...c.gItems.filter(x => x.t === 'mc')]);
  function nextQ() {
    const s = st.current;
    if (!s.pool.length) s.pool = refill(s.c);
    const nq = contentQ(s.pool.pop(), s.c);
    s.n++; s.per = BASE + readMs(nq); s.busy = false;
    setTimeUp(false); setWait(false); setQ(nq); clock.reset(s.per);
  }
  useEffect(() => { data.loadContent().then(c => { st.current.c = c; st.current.pool = refill(c); nextQ(); }); }, []);
  // A timeout and a tap can land in the same instant: whichever comes first counts, once.
  function miss(timeout) {
    const s = st.current; if (s.over || s.busy) return;
    s.busy = true; clock.stop();
    if (timeout) { setTimeUp(true); sfx('bad'); buzz([20, 30, 20]); }
    s.lives--; setLives(s.lives); s.review.push(q ? q.back : null);
    setWait(true);
  }
  function onDone(ok) {
    const s = st.current; if (s.over || s.busy) return;
    if (!ok) { miss(false); return; }
    s.busy = true; clock.stop(); s.score++; setScore(s.score);
    if (s.score % 5 === 0) { sfx('combo'); popText(`${s.score}`); }
    setTimeout(nextQ, 420);
  }
  function cont() {
    const s = st.current;
    if (s.lives <= 0) { s.over = true; end({ score: s.score, xp: s.score * 5, good: s.score >= 15, lines: `撐了 ${s.n} 題`, review: s.review.filter(Boolean) }); }
    else nextQ();
  }
  if (!q) return html`<${Loading} label="充電中"/>`;
  return html`<div>
    <${Bar} g=${g}><${Lives} n=${lives} max=${LIVES}/><b class="score">${score}</b></${Bar}>
    <div class="trow"><${TimeBar} clock=${clock} total=${st.current.per} zero=${wait}/><span class="secs mute">${Math.round(st.current.per / 1000)}s</span></div>
    <${MCQ} key=${st.current.n} q=${q} onDone=${onDone} timeUp=${timeUp} explain=${true}/>
    ${wait && html`<div style="margin-top:12px">${timeUp && html`<p class="center" style="color:var(--bad);font-weight:800;margin-bottom:8px">時間到</p>`}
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
  // iPhone only opens the keyboard for focus() called inside the tap itself, so the tap handlers
  // focus the field directly; the effect covers desktop and Android after a re-render.
  const focusNow = () => { const el = inp.current; if (el) try { el.focus({ preventScroll: true }); } catch { el.focus(); } };
  useEffect(() => { if (started && !res) inp.current?.focus(); }, [started, i, res]);
  if (!canSpeak()) return html`<div class="done stack"><${Bar} g=${g}/><p>這個瀏覽器沒有語音功能，聽寫玩不了。換 Chrome 或 Safari 試試。</p></div>`;
  if (!words) return html`<${Loading} label="清喉嚨"/>`;
  const w = words[i];
  function start() { setStarted(true); speak(w.w); focusNow(); }
  function submit(e) {
    e.preventDefault();
    if (!started) return;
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
    speak(words[i + 1].w); focusNow();
  }
  // The field stays mounted (hidden before the start) so the start tap can focus it.
  return html`<form onSubmit=${submit}>
    <${Bar} g=${g}>${started && html`<span class="mute small">${i + 1}/${N}</span><b class="score">${st.current.score}</b>`}</${Bar}>
    ${!started ? html`<div class="done stack" style="padding-top:8px">
        <${Mascot} mood="idle" size=${110}/>
        <h2>${N} 個字，只聽不看</h2>
        <p class="mute">完全拼對 10 分，看中文提示只拿 5 分，差一個字母 4 分。可以重播、也可以放慢。打完按鍵盤的「前往」就送出，再按一次換下一個。</p>
        <button type="button" class="btn primary block" onClick=${start}>開始（打開聲音）</button>
      </div>`
      : html`<div class="qcard center stack">
        <div class="row" style="justify-content:center;gap:14px">
          <button type="button" class="btn" onClick=${() => speak(w.w)}><${Icon} n="speak"/> 重播</button>
          <button type="button" class="btn" onClick=${() => speak(w.w, 0.55)}>慢速</button>
        </div>
        ${hint || res ? html`<p class="zh" style="font-size:16px">${data.shortZh(w)}</p>` : html`<button type="button" class="btn sm ghost" onClick=${() => setHint(true)}>看中文提示（分數減半）</button>`}
      </div>`}
    <input ref=${inp} class=${'typein' + (started ? '' : ' parked') + (res ? (res.pts >= 5 ? ' right' : ' wrong') : '')} style="margin-top:14px" type="text" value=${val}
      onInput=${e => { if (res) e.target.value = val; else setVal(e.target.value); }} enterkeyhint=${res ? 'next' : 'go'} tabindex=${started ? 0 : -1} aria-hidden=${started ? null : 'true'}
      autocomplete="off" autocapitalize="off" autocorrect=${false} spellcheck=${false} placeholder="聽到什麼就拼什麼" aria-label="拼字"/>
    ${started && res && html`<div class="explain" style="margin-top:12px"><b class=${res.pts >= 5 ? 'ok' : 'no'}>+${res.pts}</b> — <b class="serif" style="font-size:19px">${w.w}</b> ${w.ipa && html`<span class="mute">/${w.ipa}/</span>`}</div>`}
    ${started && html`<button class="btn primary block" style="margin-top:12px" type="submit">${res ? (i + 1 >= N ? '結算' : '下一個') : '確認'}</button>`}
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
  const [qn, setQn] = useState(0); // changes with the question only: the MCQ's key
  const [n, setN] = useState(0);
  const [timeUp, setTimeUp] = useState(false);
  const [dead, setDead] = useState(false);
  const st = useRef({ n: 0, over: false, busy: false, per: 13000 });
  const nextP = useRef(null);
  const per = (k, q) => Math.max(5000, 13000 - k * 350) + readMs(q);
  const [, clock] = useClock(13000, () => die(true));
  const prefetch = () => setTimeout(() => { if (!st.current.over && !nextP.current) nextP.current = randomQuestion(); }, 80);
  const take = async () => {
    const p = nextP.current || randomQuestion(); nextP.current = null;
    try { return await p; } catch { return randomQuestion(); }
  };
  function show(nq, k) { st.current.per = per(k, nq); st.current.busy = false; setQ(nq); setQn(x => x + 1); clock.reset(st.current.per); prefetch(); }
  useEffect(() => {
    (async () => {
      await Promise.all([data.loadWords(), data.loadPhrases(), data.loadContent()]);
      show(await randomQuestion(), 0);
    })();
  }, []);
  function die(timeout) {
    const s = st.current;
    if (s.over || s.busy) return;
    s.over = true; clock.stop();
    if (timeout) { setTimeUp(true); sfx('bad'); }
    buzz([60, 40, 120]); setDead(true);
  }
  async function onDone(ok) {
    const s = st.current;
    if (s.over || s.busy) return;
    if (!ok) { die(false); return; }
    s.busy = true; clock.stop();
    const k = ++s.n; setN(k);
    if (k % 10 === 0) { sfx('combo'); popText(`${k}`); }
    await sleep(420);
    show(await take(), k);
  }
  if (!q) return html`<${Loading} label="死神正在靠近"/>`;
  return html`<div>
    <${Bar} g=${g}><span class="mute small">${Math.round(st.current.per / 1000)} 秒/題</span><b class="score">${n}</b></${Bar}>
    <${TimeBar} clock=${clock} total=${st.current.per} zero=${dead}/>
    <${MCQ} key=${qn} q=${q} onDone=${onDone} timeUp=${timeUp} explain=${true}/>
    ${dead && html`<div style="margin-top:12px" class="stack">
      <p class="center" style="color:var(--bad);font-weight:800">${timeUp ? '太慢了。' : '錯一題，就結束。'}</p>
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
  const BASE = 10000, LIVES = 3;
  const [setup, setSetup] = useState(null);
  const [q, setQ] = useState(null);
  const [hp, setHp] = useState(1);
  const [lives, setLives] = useState(LIVES);
  const [hit, setHit] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const [wait, setWait] = useState(false);
  const st = useRef({ n: 0, hp: 0, max: 0, lives: LIVES, order: [], review: [], over: false, ids: [], per: BASE, busy: false });
  const [, clock] = useClock(BASE, () => hurt(true));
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
    if (s.loading || s.over) return; // a double tap on 繼續 must not skip a question
    s.loading = true;
    let nq = null;
    // Skip cards whose content is gone; refill the deck once if a whole pass found nothing.
    for (let pass = 0; !nq && pass < 2; pass++) {
      if (!s.order.length) s.order = shuffle(s.ids.slice());
      while (!nq && s.order.length) nq = await questionFor(s.order.pop()).catch(() => null);
    }
    s.loading = false;
    if (!nq) { finish(false); return; }
    s.n++; s.per = BASE + readMs(nq); s.busy = false;
    setTimeUp(false); setWait(false); setQ(nq); clock.reset(s.per);
  }
  function finish(win) {
    const s = st.current; if (s.over) return; s.over = true; clock.stop();
    const dealt = s.max - Math.max(0, s.hp);
    const score = win ? 100 + s.lives * 50 : Math.round(dealt / s.max * 100);
    setTimeout(() => end({ score, xp: win ? 80 : 20, good: win, verdict: win ? '魔王倒下了。但它明天會換張臉回來。' : '你被自己忘掉的字打敗了。',
      lines: win ? `剩 ${s.lives} 條命` : `打掉 ${Math.round(dealt / s.max * 100)}% 血量`, review: s.review }), 900);
  }
  // A wrong answer or a timeout costs a life; the player reads the answer and explanation, then taps 繼續.
  function hurt(timeout) {
    const s = st.current; if (s.over || s.busy) return;
    s.busy = true; clock.stop();
    if (timeout) { setTimeUp(true); sfx('bad'); }
    buzz([40, 30, 60]);
    s.lives--; setLives(s.lives);
    if (q) s.review.push(q.back);
    if (s.lives <= 0) finish(false); else setWait(true);
  }
  function onDone(ok, ms) {
    const s = st.current; if (s.over || s.busy) return;
    if (!ok) { hurt(false); return; }
    s.busy = true; clock.stop();
    const crit = ms < 3500;
    s.hp -= crit ? 2 : 1; setHp(Math.max(0, s.hp) / s.max);
    setHit(true); setTimeout(() => setHit(false), 350);
    sfx(crit ? 'combo' : 'slash'); popText(crit ? '爆擊！' : '斬！');
    if (s.hp <= 0) finish(true); else setTimeout(nextQ, 480);
  }
  if (!setup) return html`<${Loading} label="召喚魔王"/>`;
  if (!q) return html`<div><${Bar} g=${g}/><div class="done stack">
    <${BossArt} hp=${1}/>
    <h2>遺忘魔王</h2>
    <p class="mute">${setup.rookie ? '你還沒有忘過幾張卡。這隻魔王用 C2 字表的怪字拼成，先拿它練手。' : `它由你忘最多次的 ${setup.ids.length} 張卡組成。`}快答（3.5 秒內）是爆擊，答錯或超過 10 秒（長題多給）會被反咬。</p>
    <button class="btn primary block" onClick=${nextQ}><${Icon} n="sword"/> 開戰</button>
  </div></div>`;
  return html`<div>
    <${Bar} g=${g}><${Lives} n=${lives} max=${LIVES}/></${Bar}>
    <${BossArt} hit=${hit} hp=${hp}/>
    <div class="bossbar" style="margin:8px 0 6px" aria-label=${`魔王血量 ${Math.round(hp * 100)}%`}><i style=${`width:${hp * 100}%`}></i></div>
    <${TimeBar} clock=${clock} total=${st.current.per} zero=${wait}/>
    <${MCQ} key=${st.current.n} q=${q} onDone=${onDone} timeUp=${timeUp} explain=${true}/>
    ${wait && html`<div style="margin-top:12px">${timeUp && html`<p class="center" style="color:var(--bad);font-weight:800;margin-bottom:8px">時間到，被反咬一口</p>`}
      <button class="btn primary block" onClick=${nextQ}>繼續</button></div>`}
  </div>`;
}
