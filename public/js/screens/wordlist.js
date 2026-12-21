// A–Z master list of every word (or phrase). About 10,000 rows, so only the rows on screen are drawn.
import { html, useState, useEffect, useLayoutEffect, useRef, useMemo } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as data from '../data.js';
import { go, back } from '../nav.js';
import { TopBar, MOD_META } from '../ui.js';
import { Loading } from './study.js';
import { useAsync, statusOf, ItemSheet } from './module.js';

const ROW = 58, HEAD = 32, OVER = 8;
const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
// Dictionary order: case, hyphens and spaces ignored ("ad-lib" sits with "adlib").
const coll = new Intl.Collator('en', { sensitivity: 'base', ignorePunctuation: true });
const L0 = s => { const c = (s[0] || '').toUpperCase(); return c >= 'A' && c <= 'Z' ? c : '#'; };
/** First index whose offset is greater than y. */
function upper(offs, y) { let lo = 0, hi = offs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (offs[m] <= y) lo = m + 1; else hi = m; } return lo; }

const LEVELS = {
  w: [['', '全部'], ['C2', 'C2'], ['C1', 'C1'], ['B2', 'B2'], ['T', '托福'], ['G', 'GRE']],
  p: [['', '全部'], ['acad', '學術'], ['idiom', '慣用語'], ['pv', '片語動詞'], ['latin', '拉丁語']],
};
const lvTest = {
  C2: x => x.lv === 'C2', C1: x => x.lv === 'C1', B2: x => x.lv === 'B2',
  T: x => (x.t & 1) > 0, G: x => (x.t & 2) > 0 && !(x.t & 1),
  acad: x => x.k === 'acad', idiom: x => x.k === 'idiom' || x.k === 'id', pv: x => x.k === 'pv', latin: x => x.k === 'latin',
};
const STATUS = [['', '全部狀態'], ['new', '沒學過'], ['learn', '學習中'], ['mature', '熟練'], ['killed', '已斬']];
const stGroup = { new: 'new', queued: 'new', learn: 'learn', review: 'learn', mature: 'mature', killed: 'killed' };
const KIND_SHORT = { acad: '學術', idiom: '慣用', id: '慣用', pv: '動詞', latin: '拉丁' };

function loadPrefs(mod) { try { return JSON.parse(localStorage.getItem('reaper:az:' + mod)) || {}; } catch { return {}; } }

export function WordList({ mod = 'w' }) {
  const isW = mod === 'w';
  const key = isW ? 'w' : 'p';
  const idOf = x => mod + ':' + x[key];
  const M = MOD_META[mod];
  const src = useAsync(() => isW ? data.loadWords() : data.loadPhrases());
  const saved = useMemo(() => loadPrefs(mod), []);
  const [lv, setLv] = useState(saved.lv || '');
  const [st, setSt] = useState(saved.st || '');
  const [hide, setHide] = useState(!!saved.hide);
  const [shown, setShown] = useState(() => new Set());
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState('');
  const [range, setRange] = useState([0, 0]);
  const [cur, setCur] = useState('');
  const [hit, setHit] = useState(null);
  const [bubble, setBubble] = useState('');
  const [rev, setRev] = useState(0);
  useEffect(() => store.subscribe(() => setRev(v => v + 1)), []);

  const box = useRef(), rail = useRef();
  const topWord = useRef(saved.top || '');
  const prefs = useRef(); prefs.current = { lv, st, hide };
  const timers = useRef({});
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);
  const savePrefs = () => { try { localStorage.setItem('reaper:az:' + mod, JSON.stringify({ ...prefs.current, top: topWord.current })); } catch { /* private mode */ } };
  useEffect(savePrefs, [lv, st, hide]);

  const sorted = useMemo(() => src && src.list.slice().sort((a, b) => coll.compare(a[key], b[key])), [src]);
  const lvCounts = useMemo(() => sorted && Object.fromEntries(LEVELS[mod].map(([k]) => [k, k ? sorted.filter(lvTest[k]).length : sorted.length])), [sorted]);
  const byLevel = useMemo(() => sorted && (lv ? sorted.filter(lvTest[lv]) : sorted), [sorted, lv]);
  const stCounts = useMemo(() => {
    if (!byLevel) return {};
    const c = { '': byLevel.length };
    for (const x of byLevel) { const g = stGroup[statusOf(idOf(x))]; c[g] = (c[g] || 0) + 1; }
    return c;
  }, [byLevel, rev]);
  const words = useMemo(() => byLevel && (st ? byLevel.filter(x => stGroup[statusOf(idOf(x))] === st) : byLevel), [byLevel, st, st ? rev : 0]);

  // Flatten into letter headings + rows with fixed heights, so any position can be found by arithmetic.
  const lay = useMemo(() => {
    if (!words) return null;
    const items = [], offs = [], wIdx = [], letters = {};
    let y = 0, curL = null;
    words.forEach((x, i) => {
      const L = L0(x[key]);
      if (L !== curL) { curL = L; letters[L] = { y, n: 0 }; items.push({ h: L }); offs.push(y); y += HEAD; }
      letters[L].n++;
      wIdx.push(items.length); items.push(x); offs.push(y); y += ROW;
    });
    return { items, offs, wIdx, letters, total: y };
  }, [words]);
  const layRef = useRef(); layRef.current = lay;

  function onScroll() {
    const L = layRef.current, el = box.current;
    if (!L || !el) return;
    const top = el.scrollTop, h = el.clientHeight || 600;
    const a = Math.max(0, upper(L.offs, top) - 1 - OVER);
    const b = Math.min(L.items.length, upper(L.offs, top + h) + OVER);
    setRange(r => (r[0] === a && r[1] === b ? r : [a, b]));
    const i = Math.max(0, upper(L.offs, top + 1) - 1);
    const it = L.items[i];
    if (!it) return;
    setCur(it.h || L0(it[key]));
    const w = it.h ? L.items[i + 1] : it;
    if (w) topWord.current = w[key];
    clearTimeout(timers.current.save); timers.current.save = setTimeout(savePrefs, 400);
  }

  /** Scroll so the first entry at or after `word` is at the top. */
  function jumpTo(word, flash) {
    const L = layRef.current, el = box.current;
    if (!L || !el) return;
    let lo = 0, hi = L.wIdx.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (coll.compare(L.items[L.wIdx[m]][key], word) < 0) lo = m + 1; else hi = m; }
    if (lo >= L.wIdx.length) { el.scrollTop = L.total; onScroll(); return; }
    let ii = L.wIdx[lo];
    if (L.items[ii - 1] && L.items[ii - 1].h) ii--; // keep the letter heading in view
    el.scrollTop = L.offs[ii];
    onScroll();
    if (flash) { setHit(L.items[L.wIdx[lo]][key]); clearTimeout(timers.current.hit); timers.current.hit = setTimeout(() => setHit(null), 1600); }
  }
  function jumpLetter(ch) {
    const L = layRef.current, el = box.current;
    if (!L || !el) return;
    const at = AZ.indexOf(ch);
    const next = AZ.slice(at).find(c => L.letters[c]) || AZ.slice(0, at).reverse().find(c => L.letters[c]);
    if (!next) return;
    el.scrollTop = L.letters[next].y;
    onScroll();
  }

  // Back to where you stopped last time; after a filter change, stay on the same word.
  useLayoutEffect(() => { if (lay) { if (topWord.current) jumpTo(topWord.current, false); else onScroll(); } }, [lay]);
  useEffect(() => { const r = () => onScroll(); addEventListener('resize', r); return () => removeEventListener('resize', r); }, []);

  const railAt = e => {
    const r = rail.current.getBoundingClientRect();
    return AZ[Math.min(AZ.length - 1, Math.max(0, Math.floor((e.clientY - r.top) / r.height * AZ.length)))];
  };
  const railLast = useRef(null);
  const railGo = e => { const c = railAt(e); if (c !== railLast.current) { railLast.current = c; setBubble(c); jumpLetter(c); } };
  const railDown = e => { e.preventDefault(); try { rail.current.setPointerCapture(e.pointerId); } catch { /* old browser */ } clearTimeout(timers.current.bub); railLast.current = null; railGo(e); };
  const railMove = e => { if (railLast.current !== null) railGo(e); };
  const railUp = () => { railLast.current = null; clearTimeout(timers.current.bub); timers.current.bub = setTimeout(() => setBubble(''), 350); };

  const latin = /^[a-z]/i.test(q.trim());
  function onQuery(v) { setQ(v); const s = v.trim(); if (/^[a-z]/i.test(s)) jumpTo(s, true); }

  function tapRow(x) {
    const id = idOf(x);
    if (hide && !shown.has(id)) { setShown(s => new Set(s).add(id)); return; }
    setSel(x);
  }

  if (!lay) return html`<${Loading} label=${isW ? '載入單字庫' : '載入片語庫'}/>`;
  const rows = [];
  // The range can belong to the previous filter for one render; the layout effect fixes it before paint.
  for (let i = range[0], end = Math.min(range[1], lay.items.length); i < end; i++) {
    const it = lay.items[i], y = lay.offs[i];
    if (it.h) { rows.push(html`<div class="azhead" key=${'h' + it.h} style=${`top:${y}px`}>${it.h}<span>${lay.letters[it.h].n.toLocaleString()}</span></div>`); continue; }
    const id = idOf(it), s = statusOf(id);
    const tag = isW ? data.wordTag(it) : KIND_SHORT[it.k] || '';
    const mean = isW ? [data.posOf(it), data.shortZh(it)].filter(Boolean).join(' ') : it.zh;
    rows.push(html`<button class=${'azrow' + (s === 'killed' ? ' killed' : '') + (hit === it[key] ? ' hit' : '')} key=${id} style=${`top:${y}px`} onClick=${() => tapRow(it)}>
      <i class=${'dot s-' + s}></i>
      <span class="w"><b>${it[key]}</b>${isW && it.ipa && html`<small>/${it.ipa}/</small>`}</span>
      ${tag ? html`<span class=${'tag' + (tag === 'C2' ? ' hot' : '')}>${tag}</span>` : html`<span></span>`}
      <p class=${hide && !shown.has(id) ? 'veil' : ''}>${mean}</p>
    </button>`);
  }

  return html`<main class="screen az" style=${`--c:${M.c}`}>
    <${TopBar} title=${html`A–Z 總${M.name}表 <small class="mute" style="font:600 12px var(--sans)">${words.length.toLocaleString()} / ${sorted.length.toLocaleString()}</small>`} onBack=${back}
      right=${html`<button class=${'chip' + (hide ? ' on' : '')} style="min-height:36px" aria-pressed=${hide} onClick=${() => { setHide(h => !h); setShown(new Set()); }}>${hide ? '中文已遮' : '遮中文'}</button>`}/>
    <div class="aztools">
      <input type="search" enterkeyhint="go" placeholder=${isW ? '打字首直接跳過去，例如 obf' : '打字首直接跳過去，例如 by'} value=${q}
        onInput=${e => onQuery(e.target.value)} onKeyDown=${e => e.key === 'Enter' && e.target.blur()} aria-label="跳到字首"
        autocomplete="off" autocapitalize="off" autocorrect=${false} spellcheck=${false}/>
      ${q.trim() && !latin && html`<p class="small mute">這裡只按英文字母跳。要用中文找，請用 <button class="linkbtn" onClick=${() => go({ s: 'browse', mod })}>查詢</button>。</p>`}
      <div class="chips" role="group" aria-label="等級">${LEVELS[mod].map(([k, t]) => html`<button class=${'chip' + (lv === k ? ' on' : '')} aria-pressed=${lv === k} onClick=${() => setLv(k)}>${t} <small>${(lvCounts[k] || 0).toLocaleString()}</small></button>`)}</div>
      <div class="chips" role="group" aria-label="學習狀態">${STATUS.map(([k, t]) => html`<button class=${'chip' + (st === k ? ' on' : '')} aria-pressed=${st === k} onClick=${() => setSt(k)}>${k && html`<i class=${'dot s-' + k}></i>`}${t} <small>${(stCounts[k] || 0).toLocaleString()}</small></button>`)}</div>
    </div>
    <div class="azwrap">
      <div class="azlist" ref=${box} onScroll=${onScroll}>
        <div class="azinner" style=${`height:${lay.total}px`}>${rows}</div>
        ${!words.length && html`<p class="mute center" style="padding:40px 20px">這個篩選下沒有${M.name}。</p>`}
      </div>
      <div class="azrail" ref=${rail} onPointerDown=${railDown} onPointerMove=${railMove} onPointerUp=${railUp} onPointerCancel=${railUp} aria-hidden="true">
        ${AZ.map(c => html`<span class=${lay.letters[c] ? (c === cur ? 'on' : '') : 'off'}>${c}</span>`)}
      </div>
      ${bubble && html`<div class="azbubble">${bubble}</div>`}
    </div>
    ${hide && html`<p class="small mute" style="margin-top:6px">點一下看中文，再點一下看完整解釋。</p>`}
    ${sel && html`<${ItemSheet} id=${idOf(sel)} x=${sel} onClose=${() => setSel(null)}/>`}
  </main>`;
}
