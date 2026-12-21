// 實力檢測: a strict placement test. Three gates, B2 → C1 → C2; you stop at the first gate you fail.
// Wrong answers cost a third of a point (so guessing does not pay), "不知道" costs nothing,
// and a gate ends the moment it can no longer be passed.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as data from '../data.js';
import { back, replace } from '../nav.js';
import { Icon, Mascot, confetti, toast } from '../ui.js';
import { Loading, Speaker } from './study.js';
import { contentQ, Prompt, zhOf } from './games.js';
import { sfx, buzz, shuffle, sample, norm, dayKey, speak } from '../lib.js';

const TIME = 25000;      // per question; running out counts as 不知道
const CTEST_TIME = 150000;
const LET = ['A', 'B', 'C', 'D'];
const STAGES = [
  { lv: 'B2', pass: 0.75, parts: [['v', 10], ['s', 4]], floors: {},
    desc: '單字 10 題、語感 4 題。整體要 75% 以上。' },
  { lv: 'C1', pass: 0.75, parts: [['v', 10], ['g', 4], ['s', 4]], floors: { v: 0.6, g: 0.5, s: 0.5 },
    desc: '單字 10、文法 4、語感 4。整體 75% 以上，而且單字 60%、文法與語感各 50% 以上。' },
  { lv: 'C2', pass: 0.8, parts: [['v', 10], ['g', 4], ['s', 4]], floors: { v: 0.7, g: 0.5, s: 0.5 }, ctest: 0.8,
    desc: '單字 10、文法 4、語感 4，再加一篇學術短文補字 10 格。選擇題整體 80% 以上、單字 70% 以上，補字至少 8 格全對。' },
];
const SENSE_KINDS = { B2: ['col', 'prep'], C1: ['col', 'prep', 'nuance', 'form', 'natural'], C2: ['nuance', 'reg', 'conn', 'natural'] };
const PART_ZH = { v: '單字', g: '文法', s: '語感' };
export const LEVEL_NAME = ['B1 或以下', 'B2', 'C1', 'C2'];
const TOEFL_BAND = ['約 3.5 以下', '約 4–4.5', '約 5–5.5', '約 6'];
const VERDICT = [
  'B2 都沒站穩。先把基本盤補起來，C2 還很遠。',
  'B2。離 C2 還差兩級，從今天起一天都不能少。',
  'C1。能用，但還不夠狠。',
  'C2。這次算你過。下次換一批字再來。',
];
const pct = x => `${Math.round(Math.max(0, x) * 100)}%`;
const partScore = t => (t.r - t.w / 3) / t.n;

export function levelHistory() { try { return JSON.parse(localStorage.getItem('reaper:level')) || []; } catch { return []; } }
export const levelLabel = h => LEVEL_NAME[h.lv] + (h.plus ? '+' : '');

/* ---------------- question makers ---------------- */
async function vocabQs(band, n) {
  const { list } = await data.loadWords();
  const pool = list.filter(x => x.lv === band && x.zh && x.en.length);
  return sample(pool, n).sort((a, b) => a.frq - b.frq).map(x => {
    const pos = data.posOf(x).slice(0, 1), seen = new Set([zhOf(x)]), ds = [];
    for (const y of shuffle(pool.filter(y => y !== x && data.posOf(y).slice(0, 1) === pos))) {
      if (ds.length === 3) break;
      if (!seen.has(zhOf(y))) { seen.add(zhOf(y)); ds.push(y); }
    }
    for (const y of shuffle(pool)) { if (ds.length === 3) break; if (y !== x && !seen.has(zhOf(y))) { seen.add(zhOf(y)); ds.push(y); } }
    const opts = shuffle([x, ...ds]);
    return { part: 'v', id: 'w:' + x.w, kind: `單字 · ${band} · 選出中文意思`, prompt: x.w, big: true, say: x.w,
      opts: opts.map(zhOf), a: opts.indexOf(x), back: { a: x.w, b: data.shortZh(x), say: x.w } };
  });
}
function grammarQs(c, band, n) {
  const items = c.grammar.filter(t => t.lv === band).flatMap(t => t.items);
  return sample(items, n).map(it => ({ ...contentQ(it, c), part: 'g' }));
}
function senseQs(c, band, n, used) {
  const items = c.sItems.filter(x => SENSE_KINDS[band].includes(x.kind) && !used.has(x.id));
  const got = sample(items, n);
  got.forEach(x => used.add(x.id));
  return got.map(it => ({ ...contentQ(it, c), part: 's' }));
}

/* ---------------- one multiple-choice question, with 不知道 and a clock ---------------- */
function LQ({ q, onAnswer }) {
  const [picked, setPicked] = useState(null);
  const [left, setLeft] = useState(TIME);
  const lock = useRef(false);
  const choose = j => {
    if (lock.current) return;
    lock.current = true; setPicked(j);
    sfx('tick'); buzz(8);
    setTimeout(() => onAnswer(j), 220);
  };
  useEffect(() => {
    const end = Date.now() + TIME;
    const t = setInterval(() => { const l = end - Date.now(); setLeft(Math.max(0, l)); if (l <= 0) { clearInterval(t); choose(-2); } }, 200);
    const k = e => {
      if (e.target.tagName === 'INPUT') return;
      const j = '1234'.indexOf(e.key) >= 0 ? '1234'.indexOf(e.key) : 'abcd'.indexOf(e.key.toLowerCase());
      if (j >= 0 && j < q.opts.length) choose(j); else if (e.key === '0' || e.key === '?') choose(-1);
    };
    addEventListener('keydown', k);
    return () => { clearInterval(t); removeEventListener('keydown', k); };
  }, []);
  return html`<div class="stack">
    <div class="timer" role="timer" aria-label=${`剩 ${Math.ceil(left / 1000)} 秒`}><i style=${`width:${left / TIME * 100}%`}></i></div>
    <div class="qcard">
      <span class="qkind">${q.kind}</span>
      <${Prompt} q=${q}/>
      ${q.big && q.say && html`<div class="center"><${Speaker} text=${q.say}/></div>`}
    </div>
    <div class="opts">${q.opts.map((o, i) => html`<button class=${'opt' + (picked === i ? ' picked' : picked !== null ? ' dim' : '')} onClick=${() => choose(i)}>
      ${!q.fixedOrder && html`<b>${LET[i]}</b>`}<span>${o}</span></button>`)}</div>
    <button class=${'btn ghost block idk' + (picked === -1 ? ' picked' : '')} onClick=${() => choose(-1)}>不知道（不扣分）</button>
  </div>`;
}

/* ---------------- C2 gate: Complete the Words, scored as typed ---------------- */
function CTestPart({ onDone }) {
  const [passage, setPassage] = useState(null);
  const [vals, setVals] = useState({});
  const [left, setLeft] = useState(CTEST_TIME);
  const refs = useRef([]);
  const sent = useRef(false);
  const segs = passage && data.makeCTest(passage.text);
  const gaps = segs ? segs.filter(s => s.ans) : [];
  const valsRef = useRef(vals); valsRef.current = vals;
  const submit = () => {
    if (sent.current || !gaps.length) return;
    sent.current = true;
    const v = valsRef.current;
    const res = gaps.map((g, i) => ({ g, typed: v[i] || '', ok: norm(v[i] || '') === g.ans.toLowerCase() }));
    onDone(res, passage);
  };
  const submitRef = useRef(submit); submitRef.current = submit;
  useEffect(() => {
    data.loadContent().then(c => setPassage(c.passages[Math.floor(Math.random() * c.passages.length)]));
  }, []);
  useEffect(() => {
    if (!passage) return;
    const end = Date.now() + CTEST_TIME;
    const t = setInterval(() => { const l = end - Date.now(); setLeft(Math.max(0, l)); if (l <= 0) { clearInterval(t); submitRef.current(); } }, 250);
    return () => clearInterval(t);
  }, [passage]);
  if (!passage) return html`<${Loading} label="挑一篇學術短文"/>`;
  let gi = -1;
  const mm = Math.floor(left / 60000), ss = Math.floor(left / 1000) % 60;
  return html`<div>
    <div class="row" style="margin-bottom:8px"><span class="qkind grow" style="margin:0">閱讀補字 · C2</span><b class="serif" style="font-size:20px">${mm}:${String(ss).padStart(2, '0')}</b></div>
    <div class="timer"><i style=${`width:${left / CTEST_TIME * 100}%`}></i></div>
    <p class="small mute" style="margin-bottom:10px">${passage.field} · ${passage.title} — 第一句完整；之後每隔一個字砍掉後半，把它補完。只算完全拼對的。</p>
    <div class="card ctest">${segs.map(s => {
      if (!s.ans) return s.t;
      const i = ++gi;
      return html`<span class="gap">${s.pre}<input ref=${el => { refs.current[i] = el; }} value=${vals[i] || ''}
        style=${`width:${s.ans.length * 0.62 + 0.7}em`} maxLength=${s.ans.length + 2} placeholder=${'_'.repeat(s.ans.length)}
        autocomplete="off" autocapitalize="off" autocorrect=${false} spellcheck=${false} aria-label=${`第 ${i + 1} 格，${s.pre} 後面 ${s.ans.length} 個字母`}
        onInput=${e => { const v = e.target.value; setVals(o => ({ ...o, [i]: v })); if (v.length >= s.ans.length && refs.current[i + 1]) refs.current[i + 1].focus(); }}
        onKeyDown=${e => { if (e.key === 'Enter') { e.preventDefault(); (refs.current[i + 1] || e.target).focus(); } }}/></span>`;
    })}</div>
    <button class="btn primary block" style="margin-top:14px" onClick=${submit}>交卷</button>
  </div>`;
}

/* ---------------- the test ---------------- */
export function LevelTest() {
  const [phase, setPhase] = useState('intro'); // intro | load | q | ctest | gate | result
  const [si, setSi] = useState(0);
  const [qs, setQs] = useState([]);
  const [qi, setQi] = useState(0);
  const [result, setResult] = useState(null);
  const R = useRef({ stages: [], review: [], missed: [], used: new Set() });
  const armed = useRef(0);
  // confirm() is blocked in some embedded frames, so leaving mid-test takes two taps instead.
  const quit = () => { if (Date.now() - armed.current < 3000) back(); else { armed.current = Date.now(); toast('再按一次 ✕ 離開，這次檢測不算'); } };

  async function startStage(i) {
    setPhase('load');
    const st = STAGES[i];
    const c = await data.loadContent();
    const list = [];
    for (const [p, n] of st.parts) {
      if (p === 'v') list.push(...await vocabQs(st.lv, n));
      else if (p === 'g') list.push(...grammarQs(c, st.lv, n));
      else list.push(...senseQs(c, st.lv, n, R.current.used));
    }
    const tally = {};
    for (const q of list) (tally[q.part] ||= { n: 0, r: 0, w: 0, k: 0 }).n++;
    R.current.stages[i] = { lv: st.lv, tally, n: list.length, score: 0, done: 0, early: false };
    setSi(i); setQs(list); setQi(0); setPhase('q');
  }

  function answer(j) {
    const S = R.current.stages[si], q = qs[qi], t = S.tally[q.part], st = STAGES[si];
    if (j === q.a) { t.r++; S.score += 1; }
    else {
      if (j < 0) t.k++; else { t.w++; S.score -= 1 / 3; }
      R.current.review.push({ ...q.back, how: j < 0 ? (j === -2 ? '超時' : '不知道') : '答錯' });
      if (q.part === 'v') R.current.missed.push(q.id);
    }
    S.done++;
    // Even a perfect run from here could not reach the bar: the gate is lost.
    if ((S.score + (S.n - S.done)) / S.n < st.pass) { S.early = true; endStage(); return; }
    if (qi + 1 < qs.length) setQi(qi + 1);
    else if (st.ctest) setPhase('ctest');
    else endStage();
  }

  function ctestDone(res, passage) {
    const S = R.current.stages[si];
    S.ctest = { r: res.filter(x => x.ok).length, n: res.length, title: passage.title };
    for (const x of res) if (!x.ok) R.current.review.push({ a: x.g.word, b: `補字：你寫 ${x.g.pre}${x.typed || '＿'}`, say: x.g.word, how: '補字' });
    endStage();
  }

  function endStage() {
    const S = R.current.stages[si], st = STAGES[si];
    S.pct = S.score / S.n;
    S.fails = [];
    if (S.early) S.fails.push(`錯太多，這關已經不可能到 ${pct(st.pass)}`);
    else {
      for (const [p, f] of Object.entries(st.floors)) { const v = partScore(S.tally[p]); if (v < f) S.fails.push(`${PART_ZH[p]} ${pct(v)}，門檻 ${pct(f)}`); }
      if (st.ctest && S.ctest && S.ctest.r / S.ctest.n < st.ctest) S.fails.push(`補字 ${S.ctest.r}/${S.ctest.n}，門檻 ${Math.round(st.ctest * S.ctest.n)}/${S.ctest.n}`);
    }
    S.passed = !S.fails.length;
    sfx(S.passed ? 'good' : 'bad');
    if (S.passed && si + 1 < STAGES.length) setPhase('gate'); else finish();
  }

  function finish() {
    const stages = R.current.stages.filter(Boolean);
    const lv = stages.filter(s => s.passed).length;
    const last = stages[stages.length - 1];
    // "+" only when the failed gate was cleared overall and lost on one part, never after an early stop.
    const plus = !!last && !last.passed && !last.early;
    const rec = { d: dayKey(), lv, plus, s: stages.map(s => ({ lv: s.lv, p: Math.round(s.pct * 100), ok: s.passed })) };
    try { localStorage.setItem('reaper:level', JSON.stringify([rec, ...levelHistory()].slice(0, 12))); } catch { /* private mode */ }
    store.setBest('level', lv * 2 + (plus ? 1 : 0));
    store.addXP(10 + lv * 10);
    if (lv === 3) confetti();
    setResult({ ...rec, stages, review: R.current.review, missed: [...new Set(R.current.missed)] });
    setPhase('result');
  }

  /* ---------- screens ---------- */
  if (phase === 'intro') {
    const hist = levelHistory();
    return html`<main class="screen full" style="--c:var(--g)">
      <div class="hud"><button class="iconbtn" onClick=${back} aria-label="離開"><${Icon} n="close"/></button><b class="grow serif" style="font-size:17px">實力檢測</b></div>
      <div class="card stack">
        <h2>你現在到底在哪一級？</h2>
        <p class="mute">三關，由淺入深：B2 → C1 → C2。一關沒過就停在那一級，不會給你下一關的機會。</p>
        <ol class="rules">
          <li>答錯倒扣 1/3 題，亂猜的期望分數是 0。</li>
          <li>真的不會就按「不知道」：不扣分，也不給分。</li>
          <li>每題 ${TIME / 1000} 秒，超時當作不知道。</li>
          <li>錯到這關不可能過時，立刻結束這關。</li>
          <li>只差某一部分沒過門檻，會記成「+」（例如 B2+），不算升級。</li>
        </ol>
        <p class="small mute">測的是字彙、文法、語感和閱讀補字，不含聽、說、寫。結果是粗估，正式成績以 ETS 為準。檢測不會動到你的複習排程。</p>
      </div>
      <div class="section"><h3>三道關卡</h3><div class="list">${STAGES.map(s => html`<div class="li" style="cursor:default"><span class="tag">${s.lv}</span><div class="grow"><p>${s.desc}</p></div></div>`)}</div></div>
      ${hist.length > 0 && html`<div class="section"><h3>之前的結果</h3><div class="list">${hist.slice(0, 5).map(h => html`<div class="li" style="cursor:default">
        <b class="serif" style="font-size:20px;min-width:52px">${levelLabel(h)}</b>
        <div class="grow"><p>${h.d} · ${h.s.map(s => `${s.lv} ${s.p}%${s.ok ? ' ✓' : ' ✗'}`).join(' · ')}</p></div></div>`)}</div></div>`}
      <div class="section"><button class="btn primary block cta" style="background:var(--g)" onClick=${() => startStage(0)}><${Icon} n="gauge"/> 開始檢測 · 約 10 分鐘</button></div>
    </main>`;
  }
  if (phase === 'load') return html`<${Loading} label="出題中"/>`;
  if (phase === 'q' || phase === 'ctest') {
    const S = R.current.stages[si];
    return html`<main class="screen full" style="--c:var(--g)">
      <div class="hud">
        <button class="iconbtn" onClick=${quit} aria-label="離開"><${Icon} n="close"/></button>
        <b class="grow serif" style="font-size:17px">第 ${si + 1} 關 · ${STAGES[si].lv}</b>
        <span class="chip">${phase === 'ctest' ? '補字' : `${qi + 1} / ${qs.length}`}</span>
      </div>
      <div class="lvsteps">${STAGES.map((s, i) => html`<i class=${i < si ? 'ok' : i === si ? 'on' : ''}>${s.lv}</i>`)}</div>
      ${phase === 'q' ? html`<${LQ} key=${si + ':' + qi} q=${qs[qi]} onAnswer=${answer}/>` : html`<${CTestPart} key=${'c' + si} onDone=${ctestDone}/>`}
      ${phase === 'q' && S && html`<p class="small mute center" style="margin-top:12px">不會顯示對錯，全部做完才公布。</p>`}
    </main>`;
  }
  if (phase === 'gate') {
    const S = R.current.stages[si], next = STAGES[si + 1];
    return html`<main class="screen full" style="--c:var(--g)"><div class="done stack">
      <${Mascot} mood="idle" size=${100}/>
      <h2>${S.lv} 過關 · ${pct(S.pct)}</h2>
      <p class="mute">${Object.entries(S.tally).map(([p, t]) => `${PART_ZH[p]} ${t.r}/${t.n}`).join(' · ')}</p>
      <div class="card" style="text-align:left"><b>下一關：${next.lv}</b><p class="small mute" style="margin-top:6px">${next.desc}</p></div>
      <button class="btn primary block" style="background:var(--g)" onClick=${() => startStage(si + 1)}>進入 ${next.lv} 關</button>
      <button class="btn ghost block" onClick=${finish}>到這裡就好（記為 ${S.lv}）</button>
    </div></main>`;
  }
  // result
  const r = result;
  const fresh = r.missed.filter(store.isFresh);
  const failed = r.stages.find(s => !s.passed);
  return html`<main class="screen full" style="--c:var(--g)"><div class="done stack">
    <${Mascot} mood=${r.lv >= 3 ? 'happy' : r.lv >= 2 ? 'idle' : 'angry'} size=${110}/>
    <p class="mute">你目前的程度（閱讀面向）</p>
    <div class="huge">${LEVEL_NAME[r.lv]}${r.plus && html`<sup>+</sup>`}</div>
    <p class="small mute">對照新制托福 1–6 分制：${TOEFL_BAND[r.lv]}（參考）</p>
    <h2>${VERDICT[r.lv]}</h2>
    ${failed && html`<div class="explain" style="text-align:left"><b class="no">卡在 ${failed.lv}：</b>${failed.fails.join('；')}${r.plus ? '。整體分數其實有過，補強那一塊就能升級。' : '。'}</div>`}
    <div class="card" style="text-align:left">${r.stages.map(s => html`<div class=${'lvstage ' + (s.passed ? 'ok' : 'no')}>
      <span class="badge">${s.lv}</span>
      <div><b>${s.passed ? '過關' : '未過'} · ${pct(s.pct)}</b>
        <p class="small mute">${Object.entries(s.tally).map(([p, t]) => `${PART_ZH[p]} 對 ${t.r}/${t.n}${t.w ? ` 錯 ${t.w}` : ''}${t.k ? ` 不知道 ${t.k}` : ''}`).join(' · ')}${s.ctest ? ` · 補字 ${s.ctest.r}/${s.ctest.n}` : ''}${s.early ? ' · 提前結束' : ''}</p></div>
      <span>${s.passed ? '✓' : '✗'}</span>
    </div>`)}</div>
    ${r.review.length > 0 && html`<div class="card" style="text-align:left">
      <h3 style="margin-bottom:10px">答錯和不會的（${r.review.length}）</h3>
      <div class="list">${r.review.slice(0, 30).map(x => html`<div><span class="tag" style="margin-right:6px">${x.how}</span><b class="serif" style="font-size:17px">${x.a}</b>${x.say && html` <button class="spk" style="width:28px;height:28px;vertical-align:middle" aria-label="朗讀" onClick=${() => speak(x.say)}><${Icon} n="speak"/></button>`}<p class="small mute">${x.b}</p></div>`)}</div>
      ${fresh.length > 0 && html`<${QueueBtn} ids=${fresh}/>`}
    </div>`}
    <button class="btn primary block" style="background:var(--g)" onClick=${() => replace({ s: 'level' })}>再測一次（會換題）</button>
    <button class="btn ghost block" onClick=${back}>回遊戲列表</button>
  </div></main>`;
}

function QueueBtn({ ids }) {
  const [done, setDone] = useState(false);
  return html`<button class="btn sm block" style="margin-top:12px" disabled=${done}
    onClick=${() => { ids.forEach(store.queue); setDone(true); toast(`${ids.length} 個字排進新卡最前面`); }}>${done ? '已排進新卡' : `把 ${ids.length} 個沒學過的字排進新卡`}</button>`;
}
