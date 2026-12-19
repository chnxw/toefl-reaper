// Small shared helpers: dates, randomness, text matching, tones.
export const MIN = 60000, HOUR = 3600000, DAY = 86400000;

const pad = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// A training day rolls over at 4 a.m., so a late-night bedtime recall still counts for the same day.
export const studyDay = (ts = Date.now()) => dayKey(new Date(ts - 4 * HOUR));
export const addDays = (key, n) => { const d = new Date(key + 'T12:00'); d.setDate(d.getDate() + n); return dayKey(d); };
export const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / DAY);
export const hm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const toMin = s => { const [h, m] = (s || '0:0').split(':').map(Number); return h * 60 + m; };
export const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };
export const weekday = (key = studyDay()) => '日一二三四五六'[new Date(key + 'T12:00').getDay()];

export const rnd = n => Math.floor(Math.random() * n);
export const pick = a => a[rnd(a.length)];
export function shuffle(a) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const median = a => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
export const sec = ms => (ms / 1000).toFixed(1);

/* ---------------- text matching ---------------- */
const CONTR = [
  [/\bi'm\b/g, 'i am'], [/\b(you|we|they)'re\b/g, '$1 are'], [/\b(he|she|it|that|there|what|who)'s\b/g, '$1 is'],
  [/\b(i|you|we|they|who)'ve\b/g, '$1 have'], [/\b(i|you|he|she|we|they|it|that|there)'ll\b/g, '$1 will'],
  [/\b(i|you|he|she|we|they|it|that|there)'d\b/g, '$1 would'], [/\bcan't\b/g, 'cannot'], [/\bcan not\b/g, 'cannot'], [/\bwon't\b/g, 'will not'],
  [/\bshan't\b/g, 'shall not'], [/\b(\w+)n't\b/g, '$1 not'], [/\blet's\b/g, 'let us'],
];
const NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, fifty: 50, hundred: 100 };
/** Lowercase, expand contractions, drop punctuation, spell small numbers as digits. */
export function norm(s) {
  let t = String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[“”]/g, '"');
  for (const [re, to] of CONTR) t = t.replace(re, to);
  t = t.replace(/(\d),(\d)/g, '$1$2').replace(/[^a-z0-9' ]+/g, ' ').replace(/'/g, '');
  return t.split(/\s+/).filter(Boolean).map(w => (w in NUM ? String(NUM[w]) : w)).join(' ');
}
export const words = s => norm(s).split(' ').filter(Boolean);

export function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/**
 * Check an answer against the model answer, accepted alternatives and key words.
 * Returns 'ok' (exact after normalising), 'close' (a slip a recogniser or a typo could make) or 'no'.
 */
export function check(given, item) {
  const g = norm(given);
  if (!g) return 'no';
  const all = [item.a, ...(item.alts || [])].map(norm);
  if (all.includes(g)) return 'ok';
  const gw = g.split(' ');
  for (const t of all) {
    const tw = t.split(' ');
    const d = lev(gw, tw);
    if (d === 0) return 'ok';
    // one word off in a sentence of 6+ words, or a small spelling slip in a single word
    if ((tw.length >= 6 && d <= 1) || (tw.length === 1 && lev(g, t) <= (t.length > 7 ? 2 : 1) && g[0] === t[0])) return 'close';
    if (tw.length > 1 && t.length >= 15 && lev(g, t) <= Math.floor(t.length / 15)) return 'close';
  }
  if (item.k && item.k.length) {
    const set = ' ' + g + ' ';
    if (item.k.every(k => set.includes(' ' + norm(k) + ' '))) return 'ok';
  }
  return 'no';
}

/** Word-level alignment of a spoken attempt against a target sentence (Listen & Repeat, read-aloud). */
export function align(target, said) {
  const t = target.split(/\s+/).filter(Boolean), tn = t.map(w => norm(w)), sn = words(said);
  const m = tn.length, n = sn.length;
  const L = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--)
    L[i][j] = tn[i] && tn[i] === sn[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const hit = new Array(m).fill(false);
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (tn[i] && tn[i] === sn[j]) { hit[i] = true; i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  const real = tn.filter(Boolean).length || 1;
  return { tokens: t.map((w, k) => ({ w, hit: hit[k] || !tn[k] })), score: Math.round(100 * hit.filter(Boolean).length / real) };
}

/** Does a free recall mention this detail? A detail lists its key tokens; any listed variant counts. */
export function mentions(text, keys) {
  const t = ' ' + norm(text) + ' ';
  return keys.some(k => norm(k).split(' ').every(w => t.includes(' ' + w + ' ') || (w.length > 4 && t.includes(' ' + w.slice(0, -1)))));
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* ---------------- tones ---------------- */
let ac;
export function audio() {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch { ac = null; }
  return ac;
}
let soundOn = true;
export const setSound = on => { soundOn = on; };
function tone(freq, dur, type = 'sine', vol = 0.06, when = 0) {
  const a = audio(); if (!a) return;
  try {
    const t = a.currentTime + when, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
  } catch { /* audio unavailable */ }
}
export function sfx(kind) {
  if (!soundOn) return;
  if (kind === 'good') { tone(660, 0.08, 'triangle'); tone(990, 0.1, 'triangle', 0.05, 0.06); }
  else if (kind === 'bad') tone(170, 0.2, 'sawtooth', 0.035);
  else if (kind === 'slow') { tone(420, 0.07, 'square', 0.025); tone(420, 0.07, 'square', 0.025, 0.12); }
  else if (kind === 'tick') tone(1100, 0.025, 'square', 0.015);
  else if (kind === 'chime') { tone(784, 1.2, 'sine', 0.05); tone(1175, 1.4, 'sine', 0.03, 0.15); }
  else if (kind === 'breath') tone(330, 0.5, 'sine', 0.03);
  else if (kind === 'win') [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.05, i * 0.09));
}

/** The Claude bridge, once the host has injected it (null outside Claude). */
let bridge = null;
export function claudeReady() {
  if (!bridge) bridge = new Promise(res => {
    if (window.claude?.use) return res(window.claude);
    if (window.self === window.top) return res(null);
    let n = 0;
    const t = setInterval(() => { if (window.claude?.use || ++n > 40) { clearInterval(t); res(window.claude?.use ? window.claude : null); } }, 100);
  });
  return bridge;
}
