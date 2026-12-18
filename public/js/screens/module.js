// Module hubs (vocabulary, phrases, grammar, feel), grammar lessons, sifting and browsing.
import { html, useState, useEffect, useRef, useMemo } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as data from '../data.js';
import { go, back } from '../nav.js';
import { Icon, TopBar, MOD_META, Sheet, toast, popText } from '../ui.js';
import { Detail, Speaker, Loading } from './study.js';
import { NEW, KILLED, REVIEW } from '../fsrs.js';
import { sfx, buzz, speak } from '../lib.js';

export function useAsync(fn, deps = []) {
  const [v, setV] = useState(null);
  useEffect(() => { let a = true; fn().then(x => a && setV(x)); return () => { a = false; }; }, deps);
  return v;
}

function Stepper({ value, set, step = 5, min = 0, max = 200 }) {
  return html`<div class="stepper">
    <button aria-label="減少" onClick=${() => set(Math.max(min, value - step))}>−</button>
    <b>${value}</b>
    <button aria-label="增加" onClick=${() => set(Math.min(max, value + step))}>+</button>
  </div>`;
}

export function ModuleHub({ mod }) {
  const M = MOD_META[mod];
  const S = store.state();
  const st = store.modStats(mod);
  const left = store.newLeft(mod);
  const key = { w: 'newW', p: 'newP', g: 'newG', s: 'newS' }[mod];
  return html`<main class="screen" style=${`--c:${M.c}`}>
    <${TopBar} title=${`${M.name} · ${M.en}`} onBack=${back}/>
    <div class="kpis">
      <div class="kpi"><b style="color:var(--c)">${st.due}</b><span>到期</span></div>
      <div class="kpi"><b>${left}</b><span>今日新卡</span></div>
      <div class="kpi"><b>${st.mature + st.killed}</b><span>已收割</span></div>
    </div>
    <div class="section stack">
      <button class="btn primary block cta" style="background:var(--c)" onClick=${() => go({ s: 'study', mod })}>
        <${Icon} n="sword"/> 開始 · ${st.due} 複習 + ${left} 新</button>
      ${(mod === 'w' || mod === 'p') && html`<div class="row">
        <button class="btn grow" onClick=${() => go({ s: 'sift', mod })}><${Icon} n="scythe"/> 斬殺篩選</button>
        <button class="btn grow" onClick=${() => go({ s: 'browse', mod })}><${Icon} n="search"/> 查詢</button>
      </div>
      <button class="btn block" onClick=${() => go({ s: 'az', mod })}><${Icon} n="list"/> A–Z 總${M.name}表</button>`}
    </div>
    ${mod === 'w' && html`<${VocabDecks}/>`}
    ${mod === 'p' && html`<${PhraseInfo}/>`}
    ${mod === 'g' && html`<${GrammarTopics}/>`}
    ${mod === 's' && html`<${SenseKinds}/>`}
    <div class="section">
      <h3>每日新卡數</h3>
      <div class="card row"><div class="grow"><b>${M.name}新卡 / 天</b><p class="small mute">已學 ${st.seen} · 學習中 ${st.learning} · 斬掉 ${st.killed} · 忘記 ${st.lapses} 次</p></div>
        <${Stepper} value=${S.settings[key]} set=${v => store.setSettings({ [key]: v })} step=${mod === 'w' ? 5 : 2}/></div>
    </div>
  </main>`;
}

function VocabDecks() {
  const S = store.state();
  const w = useAsync(() => data.loadWords());
  const counts = useMemo(() => w && data.DECKS.map(d => w.list.filter(d.test).length), [w]);
  const decks = S.settings.decks;
  return html`<div class="section">
    <h3>字庫（可多選）</h3>
    <div class="list">${data.DECKS.map((d, i) => html`<label class="li">
      <div class="grow"><b>${d.name}</b><p>${d.desc}${counts ? ` · ${counts[i].toLocaleString()} 字` : ''}</p></div>
      <input type="checkbox" class="switch" checked=${!!decks[d.k]} onChange=${e => store.setSettings({ decks: { ...decks, [d.k]: e.target.checked } })}/>
    </label>`)}</div>
    <h3 style="margin-top:16px">新卡順序</h3>
    <div class="seg">${[['freq', '常用先（B2 墊底）'], ['rare', '最冷僻先'], ['random', '隨機']].map(([k, t]) =>
      html`<button class=${S.settings.order === k ? 'on' : ''} onClick=${() => store.setSettings({ order: k })}>${t}</button>`)}</div>
    <p class="small mute" style="margin-top:8px">建議先用「斬殺篩選」把早就會的字斬掉，剩下的才是你的敵人。</p>
    ${!w && html`<p class="small mute">載入單字庫中…</p>`}
  </div>`;
}

function PhraseInfo() {
  const p = useAsync(() => data.loadPhrases());
  if (!p) return null;
  const by = {};
  for (const x of p.list) by[x.k] = (by[x.k] || 0) + 1;
  return html`<div class="section"><h3>片語庫</h3><div class="card">
    <p>共 ${p.list.length} 條：學術片語 ${by.acad || 0} · 慣用語 ${(by.idiom || 0) + (by.id || 0)} · 片語動詞 ${by.pv || 0} · 拉丁語 ${by.latin || 0}</p>
    <p class="small mute" style="margin-top:6px">學術片語與 C2 慣用語排在最前面，它們最常出現在托福閱讀與學術討論。</p>
  </div></div>`;
}

function topicProgress(items) {
  const S = store.state();
  let seen = 0, mature = 0;
  for (const it of items) { const a = S.cards[it.id]; if (a && a[6] !== NEW) { seen++; if (a[6] === REVIEW && a[0] >= 21) mature++; } }
  return { seen, mature, total: items.length };
}

function GrammarTopics() {
  const c = useAsync(() => data.loadContent());
  if (!c) return html`<p class="mute">載入中…</p>`;
  return html`<div class="section"><h3>C1–C2 文法主題</h3><div class="list">
    ${c.grammar.map(t => { const p = topicProgress(t.items); return html`<button class="li" onClick=${() => go({ s: 'lesson', topic: t.id })}>
      <div class="grow"><b>${t.zh}</b><p>${t.en} · ${p.seen}/${p.total} 題</p></div><span class="tag">${t.lv}</span></button>`; })}
  </div></div>`;
}

function SenseKinds() {
  const c = useAsync(() => data.loadContent());
  if (!c) return html`<p class="mute">載入中…</p>`;
  return html`<div class="section"><h3>語感類型</h3><div class="list">
    ${c.sense.map(k => { const p = topicProgress(k.items); return html`<button class="li" onClick=${() => go({ s: 'lesson', kind: k.k })}>
      <div class="grow"><b>${k.zh}</b><p>${k.desc} · ${p.seen}/${p.total}</p></div><${Icon} n="next"/></button>`; })}
  </div></div>`;
}

export function Lesson({ topic, kind }) {
  const c = useAsync(() => data.loadContent());
  if (!c) return html`<${Loading}/>`;
  const t = topic ? c.grammar.find(x => x.id === topic) : c.sense.find(x => x.k === kind);
  const color = topic ? 'var(--g)' : 'var(--s)';
  const ids = t.items.map(i => i.id);
  const S = store.state();
  return html`<main class="screen" style=${`--c:${color}`}>
    <${TopBar} title=${t.zh} onBack=${back}/>
    ${topic ? html`<div class="card"><p class="mute small" style="margin-bottom:8px">${t.en} · ${t.lv}</p><div class="rule">${t.rule.join('\n')}</div></div>`
      : html`<div class="card"><p>${t.desc}</p></div>`}
    <div class="section"><button class="btn primary block" style="background:var(--c)" onClick=${() => go({ s: 'study', mod: topic ? 'g' : 's', ids: ids.slice().sort(() => Math.random() - 0.5) })}>
      練這個主題 · ${ids.length} 題</button>
      <p class="small mute" style="margin-top:8px">作答會計入記憶排程，錯的題目會更常回來。</p></div>
    <div class="section"><h3>題目</h3><div class="list">
      ${t.items.map((it, i) => { const a = store.hasCard(it.id) && S.cards[it.id]; return html`<div class="li" style="cursor:default">
        <span class="tag">${i + 1}</span>
        <div class="grow"><p style="color:var(--ink)">${it.t === 'err' ? it.s.map(p => typeof p === 'string' ? p : p.u).join('') : it.q}</p></div>
        ${a ? html`<span class="small" style=${`color:${a[5] ? 'var(--bad)' : 'var(--ok)'}`}>${a[5] ? `錯 ${a[5]}` : '✓'}</span>` : html`<span class="small mute">未做</span>`}
      </div>`; })}
    </div></div>
  </main>`;
}

/* ---------------- sift: kill what you already know ---------------- */
export function Sift({ mod }) {
  const [pool, setPool] = useState(null);
  const [i, setI] = useState(0);
  const [peek, setPeek] = useState(false);
  const [hist, setHist] = useState([]);
  const [dx, setDx] = useState(0);
  const drag = useRef(null);
  useEffect(() => {
    (async () => {
      const ids = await data.newCandidates(mod, 400);
      const items = [];
      for (const id of ids) { const x = await data.resolve(id); if (x) items.push({ id, x }); }
      setPool(items);
    })();
  }, []);
  const cur = pool && pool[i];
  const word = cur && (mod === 'w' ? cur.x.w : cur.x.p);
  useEffect(() => { setPeek(false); if (word && store.state().settings.autoSpeak !== false) speak(word); }, [i, pool]);
  function act(kill) {
    if (!cur) return;
    if (kill) { store.kill(cur.id); sfx('slash'); buzz(15); popText('斬！'); }
    else { store.queue(cur.id); sfx('tick'); }
    setHist(h => [...h, { id: cur.id, kill }]); setI(i + 1);
  }
  function undo() {
    const last = hist[hist.length - 1];
    if (!last) return;
    store.reset(last.id);
    setHist(h => h.slice(0, -1)); setI(i - 1);
  }
  useEffect(() => {
    const k = e => { if (e.key === 'ArrowRight') act(true); else if (e.key === 'ArrowLeft') act(false); else if (e.key === ' ') { e.preventDefault(); setPeek(p => !p); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  if (!pool) return html`<${Loading} label="挑選你可能已經會的字"/>`;
  const killed = hist.filter(h => h.kill).length;
  const M = MOD_META[mod];
  const down = e => { drag.current = e.clientX; };
  const move = e => { if (drag.current != null) setDx(e.clientX - drag.current); };
  const up = e => { const d = drag.current == null ? 0 : e.clientX - drag.current; drag.current = null; setDx(0); if (Math.abs(d) > 90) act(d > 0); else if (Math.abs(d) < 8 && !e.target.closest('button')) setPeek(p => !p); };
  return html`<main class="screen full" style=${`--c:${M.c}`}>
    <${TopBar} title="斬殺篩選" onBack=${back} right=${html`<button class="iconbtn" onClick=${undo} disabled=${!hist.length} aria-label="復原"><${Icon} n="undo"/></button>`}/>
    <p class="mute small" style="margin-bottom:12px">會的字往右滑「斬」掉，永遠不再出現；不會的往左滑，排進新卡最前面。已斬 ${killed} · 待學 ${hist.length - killed}</p>
    ${cur ? html`<div class="flash" style=${dx ? `transform:translateX(${dx}px) rotate(${dx / 25}deg)` : ''}
        onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { drag.current = null; setDx(0); }}>
        <div class="inner"><section class="face front" style=${dx > 60 ? 'border-color:var(--ok)' : dx < -60 ? 'border-color:var(--bad)' : ''}>
          <div class="headword">${word}</div>
          ${mod === 'w' && cur.x.ipa && html`<div class="ipa">/${cur.x.ipa}/</div>`}
          <${Speaker} text=${word}/>
          ${peek ? html`<div class="zh" style="font-size:16px;margin-top:8px">${cur.x.zh || cur.x.en}</div>` : html`<p class="hint">點一下偷看意思</p>`}
        </section></div></div>
      <div class="row" style="margin-top:14px">
        <button class="btn grow" onClick=${() => act(false)}>← 不會，排進來</button>
        <button class="btn primary grow" onClick=${() => act(true)}>斬！早就會 →</button>
      </div>`
      : html`<div class="done stack"><h2>這一輪篩完了</h2><p class="mute">斬掉 ${killed} 個，${hist.length - killed} 個排進待學。</p><button class="btn primary block" onClick=${back}>回去</button></div>`}
  </main>`;
}

/* ---------------- shared: card status and the item sheet ---------------- */
export function statusOf(id) {
  const S = store.state(), a = S.cards[id];
  if (!a || a[6] === NEW) return S.queued[id] ? 'queued' : 'new';
  if (a[6] === KILLED) return 'killed';
  if (a[6] === REVIEW) return a[0] >= 21 ? 'mature' : 'review';
  return 'learn';
}
export const STATUS_ZH = { new: '', queued: '待學', learn: '學習中', review: '複習中', mature: '熟練', killed: '已斬' };

export function ItemSheet({ id, x, onClose }) {
  const st = statusOf(id);
  const done = msg => { toast(msg); onClose(); };
  return html`<${Sheet} onClose=${onClose}>
    <${Detail} id=${id} x=${x}/>
    ${STATUS_ZH[st] && html`<p class="small mute" style="margin-top:12px">目前狀態：${STATUS_ZH[st]}</p>`}
    <div class="row wrap" style="margin-top:12px">
      ${(st === 'new' || st === 'queued') && html`<button class="btn grow" onClick=${() => { store.queue(id); done('已排進新卡最前面'); }}>排進待學</button>`}
      ${st === 'killed' ? html`<button class="btn grow" onClick=${() => { store.unkill(id); done('已復活，排進新卡最前面'); }}>復活</button>`
        : html`<button class="btn grow" onClick=${() => { store.kill(id); done('已斬'); }}>斬掉</button>`}
      ${store.hasCard(id) && st !== 'killed' && html`<button class="btn ghost grow" onClick=${() => { store.reset(id); done('已重置'); }}>重置進度</button>`}
    </div>
  </${Sheet}>`;
}

/* ---------------- browse / search ---------------- */
export function Browse({ mod }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(null);
  const src = useAsync(() => mod === 'w' ? data.loadWords() : data.loadPhrases());
  const S = store.state();
  const res = useMemo(() => {
    if (!src) return [];
    const s = q.trim().toLowerCase();
    const key = mod === 'w' ? 'w' : 'p';
    if (!s) {
      // show what you've been failing most
      return Object.entries(S.cards).filter(([id, a]) => id[0] === mod && a[5] > 0).sort((a, b) => b[1][5] - a[1][5]).slice(0, 40)
        .map(([id]) => src.byId.get(id.slice(2))).filter(Boolean);
    }
    const starts = [], has = [];
    for (const x of src.list) {
      const w = x[key].toLowerCase();
      if (w.startsWith(s)) starts.push(x);
      else if (w.includes(s) || (x.zh && x.zh.includes(q.trim()))) has.push(x);
      if (starts.length > 60) break;
    }
    return [...starts, ...has].slice(0, 60);
  }, [q, src]);
  const idOf = x => (mod === 'w' ? 'w:' + x.w : 'p:' + x.p);
  return html`<main class="screen" style=${`--c:${MOD_META[mod].c}`}>
    <${TopBar} title=${`查詢${MOD_META[mod].name}`} onBack=${back}/>
    <input type="search" placeholder=${mod === 'w' ? '輸入英文或中文…' : '輸入片語或中文…'} value=${q} onInput=${e => setQ(e.target.value)} aria-label="搜尋"/>
    ${!q && html`<p class="small mute" style="margin-top:10px">${res.length ? '你最常忘記的：' : '還沒有忘記過的卡。輸入關鍵字查詢。'}</p>`}
    ${!src && html`<p class="small mute">載入中…</p>`}
    <div class="searchres">${res.map(x => { const id = idOf(x); return html`<button class="wordrow" onClick=${() => setSel(x)}>
      <b>${x[mod === 'w' ? 'w' : 'p']}</b><span class="small mute">${STATUS_ZH[statusOf(id)]}</span>
      <p>${(x.zh || '').split('\n')[0] || x.en}</p></button>`; })}</div>
    ${sel && html`<${ItemSheet} id=${idOf(sel)} x=${sel} onClose=${() => setSel(null)}/>`}
  </main>`;
}
