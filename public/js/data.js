// Loads the word / phrase / content files and builds study pools and exercises.
import { shuffle, pick, sample, rnd, studyDay } from './lib.js';
import * as store from './store.js';
import { KILLED } from './fsrs.js';

const base = new URL('../data/', import.meta.url);
const cache = {};
const progress = {};
const progressSubs = new Set();
export const onProgress = fn => (progressSubs.add(fn), () => progressSubs.delete(fn));
export const loadState = name => progress[name] || 0;

async function fetchJSON(name) {
  const res = await fetch(new URL(name, base));
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  if (!res.body || !res.body.getReader) return res.json();
  const reader = res.body.getReader(), chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    progress[name] = got; progressSubs.forEach(f => f(name, got));
  }
  const buf = new Uint8Array(got); let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}
const once = (name, build) => cache[name] ||= fetchJSON(name).then(build);

/* ---------------- words ---------------- */
export const loadWords = () => once('words.json', j => {
  const list = j.rows.map(r => ({
    w: r[0], ipa: r[1], zh: r[2], en: r[3], ex: r[4], lv: r[5], t: r[6], frq: r[7], forms: r[8], syn: r[9], col: r[10],
  }));
  const byId = new Map(list.map(x => [x.w, x]));
  return { list, byId, source: j.source };
});
export const DECKS = [
  { k: 'c1', name: 'C1 進階', desc: 'Octanove C1 字表', test: x => x.lv === 'C1' },
  { k: 'c2', name: 'C2 精通', desc: 'Octanove C2 字表', test: x => x.lv === 'C2' },
  { k: 'toefl', name: '托福學術', desc: 'TOEFL 字表（已剔除 B1 以下）', test: x => (x.t & 1) > 0 },
  { k: 'gre', name: 'GRE 地獄', desc: '托福沒有、GRE 才考的字', test: x => (x.t & 2) > 0 && !(x.t & 1) },
];
export function inDecks(x, decks) { return DECKS.some(d => decks[d.k] && d.test(x)); }
export const wordTag = x => x.lv || (x.t & 2 && !(x.t & 1) ? 'GRE' : x.t & 1 ? 'TOEFL' : '');
export const posOf = x => (x.en[0] && x.en[0][0]) || (x.zh.match(/^[a-z]+\./) || [''])[0];

/* ---------------- phrases ---------------- */
export const loadPhrases = () => once('phrases.json', j => {
  const list = j.rows;
  const byId = new Map(list.map(x => [x.p, x]));
  return { list, byId, source: j.source };
});
export const PHRASE_KIND = { acad: '學術片語', idiom: '慣用語', pv: '片語動詞', latin: '學術拉丁語', id: '慣用語' };

/* ---------------- grammar / sense / build / passages ---------------- */
const h36 = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
export const loadContent = () => once('content.json', c => {
  const gItems = [], sItems = [];
  for (const t of c.grammar) t.items.forEach((it, i) => {
    const key = it.t === 'mc' ? it.q : it.s.map(p => typeof p === 'string' ? p : p.u).join('');
    it.id = 'g:' + h36(t.id + key); it.topic = t.id; it.n = i; gItems.push(it);
  });
  for (const k of c.sense) k.items.forEach((it, i) => { it.id = 's:' + h36(k.k + it.q); it.kind = k.k; it.n = i; sItems.push(it); });
  return { ...c, gItems, sItems, gById: new Map(gItems.map(x => [x.id, x])), sById: new Map(sItems.map(x => [x.id, x])) };
});

/* ---------------- session queues ---------------- */
function interleave(reviews, news) {
  if (!news.length) return reviews;
  if (!reviews.length) return news;
  const out = [], step = Math.max(1, Math.round(reviews.length / news.length));
  let r = 0, n = 0;
  while (r < reviews.length || n < news.length) {
    for (let i = 0; i < step && r < reviews.length; i++) out.push(reviews[r++]);
    if (n < news.length) out.push(news[n++]);
  }
  return out;
}

function seededShuffle(arr, seed) {
  let s = 0; for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** New-card candidates for a module, best first. */
export async function newCandidates(mod, limit) {
  const S = store.state();
  const fresh = store.isFresh;
  const queued = Object.entries(S.queued).filter(([id]) => id[0] === mod && fresh(id)).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  let pool = [];
  if (mod === 'w') {
    const { list } = await loadWords();
    const decks = S.settings.decks;
    let xs = list.filter(x => inDecks(x, decks) && fresh('w:' + x.w));
    if (S.settings.order === 'rare') xs = xs.slice().sort((a, b) => b.frq - a.frq);
    else if (S.settings.order === 'random') xs = seededShuffle(xs, studyDay());
    // C2 learners already own most B2 words: those come last (Sift kills them fast).
    else xs = [...xs.filter(x => x.lv !== 'B2'), ...xs.filter(x => x.lv === 'B2')];
    pool = xs.map(x => 'w:' + x.w);
  } else if (mod === 'p') {
    const { list } = await loadPhrases();
    pool = list.filter(x => fresh('p:' + x.p)).map(x => 'p:' + x.p);
  } else if (mod === 'g') {
    const c = await loadContent();
    pool = c.gItems.filter(x => fresh(x.id)).map(x => x.id);
  } else if (mod === 's') {
    const c = await loadContent();
    const byKind = c.sense.map(k => k.items.filter(x => fresh(x.id)).map(x => x.id));
    for (let i = 0; byKind.some(b => i < b.length); i++) byKind.forEach(b => { if (i < b.length) pool.push(b[i]); });
  }
  const seen = new Set(queued);
  return [...queued, ...pool.filter(id => !seen.has(id))].slice(0, limit);
}

export async function buildSession(mod, { extraNew = 0, onlyNew = false, ids = null } = {}) {
  if (ids) return ids;
  // Learning steps due within 20 minutes come along, so a session resumed after a reload still has them.
  const due = onlyNew ? [] : store.dueIds(mod, Date.now(), 20 * 60000).slice(0, store.state().settings.maxRev);
  const n = store.newLeft(mod) + extraNew;
  const news = n > 0 ? await newCandidates(mod, n) : [];
  return interleave(due, news);
}

/* ---------------- item resolution ---------------- */
export async function resolve(id) {
  const m = id[0], key = id.slice(2);
  if (m === 'w') { const { byId } = await loadWords(); return byId.get(key); }
  if (m === 'p') { const { byId } = await loadPhrases(); return byId.get(key); }
  const c = await loadContent();
  return m === 'g' ? c.gById.get(id) : c.sById.get(id);
}

/* ---------------- C-test (TOEFL "Complete the Words") ---------------- */
// First sentence intact; from then on, the second half of every second word is removed.
export function makeCTest(text, blanks = 10) {
  const m = text.match(/^.*?[.!?](?=\s+[A-Z])/);
  const first = m ? m[0] : '';
  const rest = text.slice(first.length);
  const parts = rest.split(/(\s+)/);
  const out = [{ t: first }];
  let count = 0, made = 0, sentenceStart = true;
  for (const p of parts) {
    if (!p) continue;
    if (/^\s+$/.test(p)) { out.push({ t: p }); continue; }
    const mm = p.match(/^([^A-Za-z]*)([A-Za-z]+(?:'[a-z]+)?)([^A-Za-z]*)$/);
    const eligible = mm && made < blanks && mm[2].length >= 2 && !/'/.test(mm[2]) &&
      !(/^[A-Z]/.test(mm[2]) && !sentenceStart);
    if (eligible) {
      count++;
      if (count % 2 === 0) {
        const w = mm[2], keep = Math.floor(w.length / 2);
        out.push({ t: mm[1] }, { pre: w.slice(0, keep), ans: w.slice(keep), word: w }, { t: mm[3] });
        made++;
        sentenceStart = /[.!?]$/.test(p);
        continue;
      }
    }
    out.push({ t: p });
    sentenceStart = /[.!?]$/.test(p);
  }
  return out;
}

/* ---------------- distractors ---------------- */
// Games ask for distractors on every question; scanning 10k words each time stuttered on phones.
// Built once: words with a definition, grouped by part of speech and sorted by log-frequency.
const lf = x => Math.log(x.frq + 10);
let choiceIdx = null;
function choiceIndex(list) {
  if (choiceIdx && choiceIdx.list === list) return choiceIdx;
  const all = list.filter(x => x.en.length), byPos = new Map();
  for (const x of all) {
    const p = posOf(x).slice(0, 1);
    if (!byPos.has(p)) byPos.set(p, []);
    byPos.get(p).push(x);
  }
  for (const g of byPos.values()) { g.sort((a, b) => lf(a) - lf(b)); g.keys = g.map(lf); }
  return (choiceIdx = { list, all, byPos });
}
const lowerBound = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; };
/** Distractors of the same part of speech and a similar frequency (log-distance < 0.8). */
export async function wordChoices(target, n = 3) {
  const { list } = await loadWords();
  const { all, byPos } = choiceIndex(list);
  const g = byPos.get(posOf(target).slice(0, 1)) || [];
  const t = lf(target);
  const near = g.slice(lowerBound(g.keys || [], t - 0.8), lowerBound(g.keys || [], t + 0.8)).filter(x => x !== target);
  return sample(near.length >= n * 3 ? near : all.filter(x => x !== target), n);
}
let deckPool = { key: '', list: null, xs: [] };
export async function randomWords(n, filter) {
  const { list } = await loadWords();
  if (filter) return sample(list.filter(x => x.en.length && filter(x)), n);
  const decks = store.state().settings.decks, key = JSON.stringify(decks);
  if (deckPool.key !== key || deckPool.list !== list) deckPool = { key, list, xs: list.filter(x => x.en.length && inDecks(x, decks)) };
  return sample(deckPool.xs, n);
}
export async function knownishWords(n) {
  // Words the learner has met, for games; falls back to their decks.
  const S = store.state();
  const { byId } = await loadWords();
  const seen = Object.keys(S.cards).filter(id => id[0] === 'w' && S.cards[id][6] !== KILLED && S.cards[id][6] !== 0).map(id => byId.get(id.slice(2))).filter(Boolean);
  const pool = seen.length >= n * 2 ? seen : null;
  return pool ? sample(pool, n) : randomWords(n);
}
export const shortZh = x => (x.zh || '').split('\n')[0].replace(/^[a-z]+\.\s*/, '').split('、').slice(0, 3).join('、');
export const shortEn = x => (x.en[0] ? x.en[0][1] : '').replace(/;.*$/, '');
export { shuffle, pick, rnd };
