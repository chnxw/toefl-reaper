// Small shared helpers: dates, randomness, text, sound, haptics, speech.
export const MIN = 60000, HOUR = 3600000, DAY = 86400000;

const pad = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// A study day rolls over at 4 a.m., so late-night sessions count for the same day.
export const studyDay = (ts = Date.now()) => dayKey(new Date(ts - 4 * HOUR));
export const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / DAY);
export const addDays = (key, n) => { const d = new Date(key + 'T12:00'); d.setDate(d.getDate() + n); return dayKey(d); };

export const rnd = n => Math.floor(Math.random() * n);
export const pick = a => a[rnd(a.length)];
export function shuffle(a) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
export function sample(a, n, avoid) {
  const out = [], seen = new Set(avoid ? [avoid] : []);
  let guard = 0;
  while (out.length < n && guard++ < n * 40 && a.length) {
    const x = pick(a);
    if (!seen.has(x)) { seen.add(x); out.push(x); }
  }
  return out;
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function lev(a, b) {
  a = a.toLowerCase(); b = b.toLowerCase();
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

export const norm = s => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z' -]/g, '').trim();

// Interval label for SRS buttons: 1分 / 10分 / 3天 / 2.1月 / 1.2年
export function fmtIvl(ms) {
  if (ms < HOUR) return Math.max(1, Math.round(ms / MIN)) + '分';
  if (ms < DAY) return Math.round(ms / HOUR) + '時';
  const d = ms / DAY;
  if (d < 30) return Math.round(d) + '天';
  if (d < 365) return (d / 30).toFixed(1).replace(/\.0$/, '') + '月';
  return (d / 365).toFixed(1).replace(/\.0$/, '') + '年';
}

// Find the word (or one of its forms) inside a sentence and split around it, for clozes.
export function clozeSplit(sentence, forms) {
  const sorted = forms.filter(Boolean).slice().sort((a, b) => b.length - a.length);
  for (const f of sorted) {
    const re = new RegExp(`(^|[^A-Za-z])(${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=[^A-Za-z]|$)`, 'i');
    const m = sentence.match(re);
    if (m) {
      const i = m.index + m[1].length;
      return [sentence.slice(0, i), sentence.slice(i, i + m[2].length), sentence.slice(i + m[2].length)];
    }
  }
  return null;
}

/* ---------- feedback: sound + haptics ---------- */
let prefs = { sound: true, haptics: true };
export const setFeedbackPrefs = p => { prefs = { ...prefs, ...p }; };
let ac;
function tone(freq, dur, type = 'sine', vol = 0.08, when = 0) {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    // iOS suspends the context after the app was in the background; sounds then stay silent.
    if (ac.state !== 'running') ac.resume?.().catch(() => {});
    const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch { /* audio unavailable */ }
}
export function sfx(kind) {
  if (!prefs.sound) return;
  if (kind === 'good') { tone(660, 0.09, 'triangle'); tone(990, 0.12, 'triangle', 0.07, 0.07); }
  else if (kind === 'bad') { tone(150, 0.22, 'sawtooth', 0.05); }
  else if (kind === 'combo') { tone(880, 0.07, 'square', 0.04); tone(1320, 0.1, 'square', 0.04, 0.06); }
  else if (kind === 'slash') { tone(1200, 0.05, 'sawtooth', 0.03); tone(400, 0.12, 'triangle', 0.05, 0.03); }
  else if (kind === 'win') { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.07, i * 0.09)); }
  else if (kind === 'tick') { tone(1000, 0.03, 'square', 0.02); }
}
export function buzz(p) { if (prefs.haptics) try { navigator.vibrate?.(p); } catch { /* no vibration */ } }

/* ---------- speech ---------- */
let voicePref = 'en-US', ratePref = 0.95, claudeTts = null;
export const setVoicePrefs = (lang, rate) => { voicePref = lang || 'en-US'; ratePref = rate || 0.95; };
export function attachClaudeTts(t) { claudeTts = t; }
function bestVoice() {
  const vs = (window.speechSynthesis?.getVoices?.() || []).filter(v => /^en[-_]/i.test(v.lang));
  const want = vs.filter(v => v.lang.replace('_', '-').toLowerCase() === voicePref.toLowerCase());
  const pool = want.length ? want : vs;
  return pool.find(v => /natural|enhanced|premium|google|samantha|daniel|serena/i.test(v.name)) || pool[0];
}
export const canSpeak = () => !!(window.speechSynthesis || claudeTts);
export function speak(text, rate) {
  const s = window.speechSynthesis;
  if (s && typeof SpeechSynthesisUtterance !== 'undefined') {
    try {
      s.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = bestVoice();
      if (v) u.voice = v;
      u.lang = v?.lang || voicePref;
      u.rate = rate || ratePref;
      s.speak(u);
      return;
    } catch { /* fall through to Claude voice */ }
  }
  claudeTts?.speak(text, { language: 'en', rate: Math.min(1.5, Math.max(0.7, rate || ratePref)) }).catch(() => {});
}
if (window.speechSynthesis) try { speechSynthesis.onvoiceschanged = () => {}; speechSynthesis.getVoices(); } catch { /* ignore */ }
