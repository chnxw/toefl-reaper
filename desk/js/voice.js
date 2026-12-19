// Voices for the instructor and the five classmates, and speech-to-text for answers.
// Speaking: the system voices (speechSynthesis) when there are English ones, else Claude's voice.
// Listening: Claude's dictation (Chrome tab or the Claude desktop app's main window), else the
// browser's own recogniser outside Claude; elsewhere there is none and the app falls back to
// "say it aloud, then self-check" or typing.
import * as store from './store.js';
import { claudeReady } from './lib.js';

export const CAST = {
  teacher: { name: 'Ms. Hart', zh: '外師', claude: 'rounded', pitch: 1, rate: 1, color: 'var(--blood)', flag: 'US' },
  kenji: { name: 'Kenji', zh: '日本', claude: 'glassy', pitch: 0.85, rate: 0.95, color: '#63a8ff', flag: 'JP' },
  ana: { name: 'Ana', zh: '巴西', claude: 'airy', pitch: 1.2, rate: 1.05, color: '#2ed3b7', flag: 'BR' },
  minjun: { name: 'Min-jun', zh: '韓國', claude: 'buttery', pitch: 0.95, rate: 1, color: '#f4c95d', flag: 'KR' },
  omar: { name: 'Omar', zh: '埃及', claude: 'glassy', pitch: 0.75, rate: 0.92, color: '#c58bff', flag: 'EG' },
  lena: { name: 'Lena', zh: '德國', claude: 'airy', pitch: 1.1, rate: 1, color: '#ff9f5a', flag: 'DE' },
};
export const MATES = ['kenji', 'ana', 'minjun', 'omar', 'lena'];

/* ---------------- speaking ---------------- */
const sys = window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined' ? window.speechSynthesis : null;
let ttsP = null;
const claudeTts = () => ttsP || (ttsP = claudeReady().then(c => (c ? c.use('tts').catch(() => null) : null)));

function enVoices() {
  try { return (sys?.getVoices() || []).filter(v => /^en[-_]/i.test(v.lang)); } catch { return []; }
}
function zhVoice() {
  try { const vs = sys?.getVoices() || []; return vs.find(v => /zh[-_](TW|Hant)/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang)); } catch { return null; }
}
if (sys) try { sys.getVoices(); sys.onvoiceschanged = () => { castVoices = null; }; } catch { /* ignore */ }
let castVoices = null;
function voiceFor(who) {
  const vs = enVoices();
  if (!vs.length) return null;
  if (!castVoices) {
    const good = v => /natural|enhanced|premium|neural|google|samantha|daniel|serena|aria|jenny|guy|karen|moira|tessa|alex/i.test(v.name);
    const us = vs.filter(v => /en[-_]US/i.test(v.lang));
    const teacher = us.find(good) || us[0] || vs.find(good) || vs[0];
    const rest = vs.filter(v => v !== teacher).sort((a, b) => good(b) - good(a));
    castVoices = { teacher };
    MATES.forEach((m, i) => { castVoices[m] = rest.length ? rest[i % rest.length] : teacher; });
  }
  return castVoices[who] || castVoices.teacher;
}

export function engine() {
  const e = store.settings().engine;
  if (e === 'claude') return 'claude';
  if (e === 'system') return sys ? 'system' : 'claude';
  return sys && enVoices().length ? 'system' : 'claude';
}
export const canSpeak = () => !!sys || !!window.claude;

let speaking = 0;
/** Speak and resolve when done (or when it gives up). who: a CAST key. lang: 'en' | 'zh'. */
export async function speak(text, { who = 'teacher', rate = 1, lang = 'en' } = {}) {
  if (!text) return;
  const id = ++speaking;
  const base = store.settings().rate || 1;
  const c = CAST[who] || CAST.teacher;
  const r = Math.max(0.6, Math.min(1.6, base * rate * (c.rate || 1)));
  if (engine() === 'system' && (lang === 'en' || zhVoice())) {
    return new Promise(res => {
      try {
        sys.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const v = lang === 'zh' ? zhVoice() : voiceFor(who);
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang === 'zh' ? 'zh-TW' : 'en-US';
        u.rate = r; u.pitch = lang === 'zh' ? 1 : c.pitch;
        const guard = setTimeout(res, 2500 + text.length * 110 / r);
        u.onend = u.onerror = () => { clearTimeout(guard); res(); };
        sys.speak(u);
      } catch { res(); }
    });
  }
  const t = await claudeTts();
  if (!t || id !== speaking) return;
  try {
    await t.speak(text.slice(0, 1900), { voice: c.claude, rate: Math.max(0.7, Math.min(1.5, r)), language: lang === 'zh' ? 'zh-TW' : 'en' });
  } catch { /* busy, stopped or not granted: the text is on screen anyway */ }
}
/** Several speakers in one go: [{who, text}]. */
export async function speakLines(lines) {
  for (const l of lines) { if (!l.text) continue; await speak(l.text, { who: l.who }); }
}
export function hush() {
  speaking++;
  try { sys?.cancel(); } catch { /* ignore */ }
  claudeTts().then(t => t?.stop?.()).catch(() => {});
}

/* ---------------- listening ---------------- */
let dict = null, dictTried = false;
const WSR = window.SpeechRecognition || window.webkitSpeechRecognition;
const framed = window.self !== window.top;
export function initListening() {
  if (dictTried) return; dictTried = true;
  claudeReady().then(c => c && c.use('dictation')).then(d => {
    if (!d) return;
    dict = d;
    d.onPartial(({ text }) => cur?.partial(text));
    d.onFinal(({ text }) => cur?.final(text));
    d.onState(({ state, reason }) => cur?.state(state, reason));
  }).catch(() => {});
}
let denied = false;
/** 'claude' | 'browser' | null */
export const listenKind = () => (denied ? null : dict ? 'claude' : WSR && !framed ? 'browser' : null);
export const canListen = () => !!listenKind();

let cur = null;
/**
 * Start listening. MUST be called synchronously from a click or key press.
 * Returns { stop(): Promise<string> } and calls onText(text) as words arrive.
 */
export function listen({ onText, onEnd } = {}) {
  let finals = '', partial = '', ended = false;
  const out = () => (finals + (partial ? ' ' + partial : '')).trim();
  const sess = {
    partial(t) { partial = t; onText?.(out()); },
    final(t) { finals += t; partial = ''; onText?.(out()); },
    state(s, reason) { if (s === 'idle' && !ended) { ended = true; if (reason === 'not_granted' || reason === 'unavailable') denied = true; onEnd?.(out(), reason); } },
  };
  if (dict) {
    cur = sess;
    dict.start().catch(e => {
      if (e?.code === 'not_granted' || e?.code === 'unavailable') denied = true;
      sess.state('idle', e?.code || 'upstream_error');
    });
    return {
      async stop() { try { await dict.stop(); } catch { /* idle */ } const t = out(); if (cur === sess) cur = null; return t; },
      text: out,
    };
  }
  if (WSR && !framed) {
    const rec = new WSR();
    rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = true;
    let done;
    const finished = new Promise(r => { done = r; });
    rec.onresult = e => {
      let p = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) sess.final(' ' + r[0].transcript); else p += r[0].transcript;
      }
      sess.partial(p.trim());
    };
    rec.onerror = e => { if (e.error === 'not-allowed') denied = true; };
    rec.onend = () => { sess.state('idle', 'stopped'); done(); };
    try { rec.start(); } catch { done(); }
    return {
      async stop() { try { rec.stop(); } catch { /* ignore */ } await Promise.race([finished, new Promise(r => setTimeout(r, 1500))]); return out(); },
      text: out,
    };
  }
  return null;
}
