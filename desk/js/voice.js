// Voices for the instructor and the five classmates, and speech-to-text for answers.
// Speaking: the system voices (speechSynthesis) when there are English ones, else Claude's voice.
// Listening: Claude's dictation in English (Chrome tab or the Claude desktop app's main window), else the
// browser's own recogniser outside Claude; elsewhere there is none and the app falls back to
// "say it aloud, then self-check" or typing.
import * as store from './store.js';
import { claudeReady } from './lib.js';
import { isApp } from './desk.js';

export const CAST = {
  // The instructor is the pronunciation model: standard American English, never pitch-shifted.
  teacher: { name: 'Ms. Hart', zh: '外師', claude: 'rounded', pitch: 1, rate: 1, color: 'var(--blood)', flag: 'US' },
  kenji: { name: 'Kenji', zh: '日本', claude: 'glassy', pitch: 0.94, rate: 0.96, color: '#63a8ff', flag: 'JP' },
  ana: { name: 'Ana', zh: '巴西', claude: 'airy', pitch: 1.06, rate: 1.04, color: '#2ed3b7', flag: 'BR' },
  minjun: { name: 'Min-jun', zh: '韓國', claude: 'buttery', pitch: 0.98, rate: 1, color: '#f4c95d', flag: 'KR' },
  omar: { name: 'Omar', zh: '埃及', claude: 'glassy', pitch: 0.92, rate: 0.95, color: '#c58bff', flag: 'EG' },
  lena: { name: 'Lena', zh: '德國', claude: 'airy', pitch: 1.04, rate: 1, color: '#ff9f5a', flag: 'DE' },
};
export const MATES = ['kenji', 'ana', 'minjun', 'omar', 'lena'];

/* ---------------- speaking ---------------- */
const sys = window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined' ? window.speechSynthesis : null;
let ttsP = null;
const claudeTts = () => ttsP || (ttsP = claudeReady().then(c => (c ? Promise.resolve(c.use('tts')).catch(() => null) : null)));
let claudeOff = false, claudeWait = 0;     // refused for good / rate-limited until

function allVoices() { try { return sys?.getVoices() || []; } catch { return []; } }
const isUS = v => /^en[-_]US$/i.test(v.lang);
function zhVoice() { const vs = allVoices(); return vs.find(v => /zh[-_](TW|Hant)/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang)); }
// Novelty and 1990s-style voices that ship with macOS: never a model for pronunciation.
const JUNK = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|junior|organ|ralph|superstar|trinoids|whisper|wobble|zarvox|\bfred\b|kathy|grandma|grandpa|\beddy\b|\bflo\b|\breed\b|rocko|sandy|shelley|hysterical|deranged|agnes|bruce|vicki|princess/i;
/** How natural a system voice sounds, 0 to 100 (negative: never use). */
export function quality(v) {
  const n = v.name || '';
  if (JUNK.test(n)) return -1;
  if (/natural|neural/i.test(n)) return 100;     // Edge / Windows 11 natural voices
  if (/premium|進階|高級/i.test(n)) return 95;   // macOS downloaded premium voices
  if (/siri/i.test(n)) return 92;
  if (/enhanced|增強|加強/i.test(n)) return 90;
  if (/^google/i.test(n)) return 75;             // Chrome's network voice: clear, but cuts long lines
  if (/samantha|\bava\b|allison|susan|\btom\b|nathan|evan|\bzoe\b|joelle|noelle|aaron|nicky/i.test(n)) return 60;
  if (/zira|david|mark|jenny|aria|guy/i.test(n)) return 45;
  return 30;
}
const HIGH = 85;                               // at or above: as good as Claude's voice
const rank = vs => vs.filter(v => quality(v) >= 0).sort((a, b) => quality(b) - quality(a));
if (sys) try { sys.getVoices(); sys.onvoiceschanged = () => { castVoices = null; }; } catch { /* ignore */ }
let castVoices = null;
/** The system voices: the instructor's American voice and one per classmate. */
function voices() {
  if (castVoices) return castVoices;
  const vs = allVoices();
  const us = rank(vs.filter(isUS));
  const en = rank(vs.filter(v => /^en[-_]/i.test(v.lang)));
  const pick = store.settings().teacherVoice;
  const chosen = pick && pick !== 'auto' && pick !== 'claude' ? vs.find(v => v.voiceURI === pick) : null;
  const teacher = chosen || us[0] || null;
  const rest = en.filter(v => v !== teacher);
  castVoices = { teacher };
  MATES.forEach((m, i) => { castVoices[m] = rest.length ? rest[i % rest.length] : teacher; });
  return castVoices;
}
export const usVoices = () => rank(allVoices().filter(isUS)).map(v => ({ uri: v.voiceURI, name: v.name, q: quality(v) }));
const claudeUsable = () => !claudeOff && Date.now() > claudeWait && !!window.claude;

/** 'claude' or 'system' for this speaker, as the settings and this computer's voices allow. */
function engineFor(who) {
  const st = store.settings();
  const v = voices();
  if (who === 'teacher') {
    const pick = st.teacherVoice || 'auto';
    if (pick === 'claude') return claudeUsable() || !v.teacher ? 'claude' : 'system';
    if (pick !== 'auto' && v.teacher) return 'system';
    // auto: a natural American system voice, else Claude's American voice, else the best there is
    if (v.teacher && quality(v.teacher) >= HIGH) return 'system';
    return claudeUsable() || !v.teacher ? 'claude' : 'system';
  }
  const e = st.engine;
  if (e === 'claude') return claudeUsable() || !v[who] ? 'claude' : 'system';
  if (e === 'system') return sys && v[who] ? 'system' : 'claude';
  return sys && v[who] ? 'system' : 'claude';
}
export function engine() { return engineFor('teacher'); }
/** What the instructor speaks with now, for the settings page. */
export function teacherVoiceLabel() {
  return engineFor('teacher') === 'claude' ? 'Claude 語音（美式英語）' : `${voices().teacher?.name || '系統語音'}（${voices().teacher?.lang || 'en-US'}）`;
}
export const canSpeak = () => !!sys || !!window.claude;

/** Text as it should be read: no marks, no ellipses read as dots, abbreviations said in full. */
export function spoken(text) {
  return String(text)
    .replace(/_{2,}|-{3,}/g, ' blank ')
    .replace(/[*_`#>~]+/g, '')
    .replace(/\be\.g\./gi, 'for example').replace(/\bi\.e\./gi, 'that is').replace(/\betc\./gi, 'et cetera').replace(/\bvs\.?\s/gi, 'versus ')
    .replace(/\s*(…|\.{3,})\s*/g, ', ')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/(\w)\s*\/\s*(\w)/g, '$1 or $2')
    .replace(/[()[\]{}]/g, ', ')
    .replace(/\s*,(\s*,)+/g, ',').replace(/^\s*,\s*|\s*,\s*$/g, '')
    .replace(/\s+([,.!?;:])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}
/** Chrome's voices stop after about 15 seconds of one utterance: say long text a sentence at a time. */
function chunks(text, max = 180) {
  if (text.length <= max) return [text];
  const out = [];
  for (const s of text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [text]) {
    if (s.length <= max) { out.push(s.trim()); continue; }
    let cur = '';
    for (const part of s.split(/(?<=[,;:])\s+/)) {
      if ((cur + ' ' + part).length > max && cur) { out.push(cur.trim()); cur = part; } else cur = cur ? cur + ' ' + part : part;
    }
    if (cur) out.push(cur.trim());
  }
  return out.filter(Boolean);
}

function sayWithSystem(text, voice, lang, rate, pitch, id) {
  return new Promise(res => {
    try {
      sys.cancel();
      const parts = chunks(text);
      let left = parts.length;
      const guard = setTimeout(res, 3000 + text.length * 120 / rate);
      const end = () => { if (--left <= 0 || id !== speaking) { clearTimeout(guard); res(); } };
      for (const p of parts) {
        const u = new SpeechSynthesisUtterance(p);
        if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = lang === 'zh' ? 'zh-TW' : 'en-US';
        u.rate = rate; u.pitch = pitch;
        u.onend = u.onerror = end;
        sys.speak(u);
      }
    } catch { res(); }
  });
}

let speaking = 0;
/** Speak and resolve when done (or when it gives up). who: a CAST key. lang: 'en' | 'zh'. */
export async function speak(text, { who = 'teacher', rate = 1, lang = 'en' } = {}) {
  if (!text) return;
  const id = ++speaking;
  const words = lang === 'en' ? spoken(text) : String(text);
  if (!words) return;
  const base = store.settings().rate || 1;
  const c = CAST[who] || CAST.teacher;
  const r = Math.max(0.6, Math.min(1.6, base * rate * (c.rate || 1)));
  const sysVoice = lang === 'zh' ? zhVoice() : voices()[who] || voices().teacher;
  const useSystem = () => sys && (lang === 'zh' ? !!zhVoice() : true);
  if ((lang === 'zh' ? !!zhVoice() : engineFor(who) === 'system') && sys) {
    return sayWithSystem(words, sysVoice, lang, r, lang === 'zh' || who === 'teacher' ? 1 : c.pitch, id);
  }
  const t = await claudeTts();
  if (id !== speaking) return;
  if (t) {
    try {
      await t.speak(words.slice(0, 1990), { voice: c.claude, rate: Math.max(0.7, Math.min(1.5, r)), language: lang === 'zh' ? 'zh-TW' : who === 'teacher' ? 'en-US' : 'en' });
      return;
    } catch (e) {
      const code = e?.code;
      if (code === 'stopped' || id !== speaking) return;
      if (code === 'not_granted' || code === 'unavailable') claudeOff = true;
      if (code === 'rate_limited') claudeWait = Date.now() + (e.retryAfterMs || 60000);
      // fall through to the system voice for this line
    }
  } else claudeOff = true;
  if (useSystem() && id === speaking) return sayWithSystem(words, sysVoice, lang, r, lang === 'zh' || who === 'teacher' ? 1 : c.pitch, id);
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
let lastPick;
store.subscribe(() => { const p = store.settings().teacherVoice; if (p !== lastPick) { lastPick = p; castVoices = null; } });

// ---------------------------------------------------------------------------------------------
// Listening. Claude's dictation is asked for English by name: left to itself it listens in the
// viewer's own language, so a Chinese-speaking learner's English came back as Chinese.
let dict = null, perms = null, dictTried = false;
let dictState = 'pending';                 // pending | ready | none
const WSR = window.SpeechRecognition || window.webkitSpeechRecognition;
const framed = window.self !== window.top;
const OK_KEY = 'reaper-desk:mic-ok';      // set once the microphone has really listened here
let blocked = '';                          // 'not_granted' once the viewer said no
const badLang = new Set();                 // language tags dictation said it does not serve
let last = { reason: '', heard: false, at: 0 };
const subs = new Set();
export const onListenChange = fn => (subs.add(fn), () => subs.delete(fn));
const bump = () => subs.forEach(f => { try { f(); } catch { /* ignore */ } });
const markOk = () => { try { localStorage.setItem(OK_KEY, '1'); } catch { /* private mode */ } };
export const micOk = () => { try { return !!localStorage.getItem(OK_KEY); } catch { return false; } };

export function initListening() {
  if (dictTried) return; dictTried = true;
  claudeReady().then(c => {
    if (!c) return null;
    try { Promise.resolve(c.use('permissions')).then(p => { perms = p; return permState(); }).then(s => { if (s === 'granted') markOk(); if (s === 'denied') { blocked = 'not_granted'; bump(); } }).catch(() => {}); } catch { /* none */ }
    return c.use('dictation');
  }).then(d => {
    if (d) {
      dict = d;
      d.onPartial(({ text }) => cur?.partial(text));
      d.onFinal(({ text }) => cur?.final(text));
      d.onState(({ state, reason }) => cur?.state(state, reason));
    }
    dictState = d ? 'ready' : 'none'; bump();
  }).catch(() => { dictState = 'none'; bump(); });
}

/** Claude's answer on whether this artifact may take dictation: granted | prompt | denied | null. */
export async function permState() {
  try { return perms?.state ? await perms.state('dictation') : null; } catch { return null; }
}

const LANGS = { en: ['en', 'en-US'], zh: ['zh-TW', 'zh'] };
const pickLang = lang => (LANGS[lang] || [lang]).find(l => !badLang.has(l)) || null;

/** 'claude' | 'browser' | null, for answers in `lang` ('en' or 'zh'). */
export function listenKind(lang = 'en') {
  if (dict) return blocked || !pickLang(lang) ? null : 'claude';
  if (WSR && !framed && !blocked) return 'browser';
  return null;
}
export const canListen = (lang = 'en') => !!listenKind(lang);
/** A click on the microphone test clears what earlier refusals ruled out, and tries again. */
export function resetListen() { blocked = ''; badLang.clear(); bump(); }
export function listenStatus() { return { kind: listenKind(), engine: dict ? 'claude' : WSR && !framed ? 'browser' : null, dict: dictState, blocked, last, ok: micOk(), framed, app: isApp() }; }

export const MAC = /Mac/i.test(navigator.platform || navigator.userAgent || '');
const WIN = /Win/i.test(navigator.platform || navigator.userAgent || '');
/** The operating system's own dictation, which types into any focused text box (installed app too). */
export const osDictation = () => (MAC
  ? '按兩下 Fn（🌐）鍵開 macOS 聽寫，用英文說，字會打進輸入框。第一次用：系統設定 → 鍵盤 → 聽寫，打開並把語言加上「英文（美國）」。'
  : WIN ? '按 Win＋H 開 Windows 語音輸入，用英文說，字會打進輸入框（先把輸入法切成英文）。'
    : '用作業系統內建的聽寫，把英文說進輸入框。');

const REASON = {
  not_granted: '麥克風沒有被允許：到這個 artifact 的「權限」選單打開「語音輸入」，瀏覽器網址列也要允許麥克風，再到「設定 → 麥克風測試」按一次。',
  dismissed: '剛才的詢問被關掉了。再按一次，跳出詢問時選「允許」。',
  unavailable: 'Claude 說你的帳號或英文辨識目前沒有開放語音輸入。',
  rate_limited: '語音輸入正在別處使用（例如 Claude 聊天的語音），等幾秒再試。',
  upstream_error: '麥克風或語音服務出錯：確認麥克風沒被別的程式占用，再試一次。',
  no_gesture: '要直接用滑鼠點或按鍵才能開始，再按一次。',
  hidden: '視窗被切走了，回來再按一次。',
  time_limit: '一次最多聽 60 分鐘。',
  viewer_stopped: '你按了 Claude 的「停止」。',
  invalid_argument: '語言設定被拒，已換備用設定，再按一次。',
  consent: '先在 Claude 跳出的詢問選「允許」，再按住說一次。',
  silent: '沒聽到聲音：按住後等「聽你說…」出現再開口，說完才放開。',
};
export const reasonText = r => REASON[r] || REASON.upstream_error;
/** The microphone failed for a reason a retry will not fix soon (not a quick tap, not the question). */
export const hardFail = inf => !inf.heard && !inf.consent && !!inf.reason && !['stopped', 'viewer_stopped', 'hidden', 'dismissed'].includes(inf.reason);
/** What to tell the learner when a session gave no words: '' if the microphone did open. */
export const missText = inf => (inf.heard ? '' : reasonText(inf.consent ? 'consent' : !inf.reason || inf.reason === 'stopped' ? 'silent' : inf.reason));

/** Why there is no listening here, in a sentence for the learner ('' when there is). */
export function whyNot(lang = 'en') {
  if (listenKind(lang)) return '';
  if (blocked) return REASON[blocked];
  if (dict) return REASON.unavailable;
  if (!framed) return '這個瀏覽器沒有語音辨識：用 Chrome 或 Edge。';
  if (dictState === 'pending') return '還在連接 Claude 的語音輸入，等幾秒再試。';
  if (isApp()) return '桌面 App 視窗沒有 Claude 語音輸入（平台不開放）。改用「打字／聽寫」作答：' + osDictation();
  return 'Claude 沒有在這個視窗開放語音輸入：常見原因是不是用 Chrome／Edge、Claude 桌面版不是最新或不在主視窗、瀏覽器語言不在支援範圍、帳號沒開放。到「設定 → 麥克風測試」看細節。';
}

function note(sess, tag) {
  const r = sess.reason;
  if (r === 'not_granted') blocked = 'not_granted';
  if ((r === 'unavailable' || r === 'invalid_argument') && tag) badLang.add(tag);
  last = { reason: r, heard: sess.heard, at: Date.now() };
  bump();
}

let cur = null;
/**
 * Start listening. MUST be called synchronously from a click or key press.
 * Returns { stop(): Promise<string>, text(), info() } or null, and calls onText(text) as words
 * arrive, onListening() once the microphone is really open, onEnd(text, reason) when it ends.
 * info(): { heard: the microphone opened, reason: why it ended, consent: stopped while Claude
 * was still asking for the microphone (then it was left to ask, and closes itself once allowed) }.
 */
export function listen({ lang = 'en', onText, onListening, onEnd } = {}) {
  let finals = '', partial = '', ended = false;
  const out = () => (finals + (partial ? ' ' + partial : '')).trim();
  const tag = dict ? pickLang(lang) : lang === 'zh' ? 'zh-TW' : 'en-US';
  const sess = {
    phase: 'starting', heard: false, reason: '', consent: false, stopAsked: false,
    partial(t) { partial = t; onText?.(out()); },
    final(t) { finals += t; partial = ''; onText?.(out()); },
    state(s, reason) {
      if (ended) return;
      sess.phase = s;
      if (s === 'listening' && !sess.heard) {
        sess.heard = true; markOk(); bump();
        if (sess.stopAsked) dict?.stop().catch(() => {}); else onListening?.();
      }
      if (s === 'idle') { ended = true; sess.reason = reason || ''; if (cur === sess) cur = null; note(sess, tag); onEnd?.(out(), sess.reason); }
    },
  };
  const info = () => ({ heard: sess.heard, reason: sess.reason, consent: sess.consent });
  if (dict) {
    if (!tag || blocked) return null;
    cur = sess;
    dict.start({ language: tag }).catch(e => sess.state('idle', e?.code || 'upstream_error'));
    return {
      text: out, info,
      async stop() {
        if (!ended && !sess.heard && sess.phase === 'starting' && !micOk()) {
          // Claude is probably asking for the microphone right now: stopping would cancel that
          // question. Leave it open; the session closes itself as soon as it is allowed.
          sess.stopAsked = true; sess.consent = true;
          return '';
        }
        try { await dict.stop(); } catch { /* idle */ }
        if (cur === sess) cur = null;
        return out();
      },
    };
  }
  if (WSR && !framed && !blocked) {
    const rec = new WSR();
    rec.lang = tag; rec.interimResults = true; rec.continuous = true;
    let done;
    const finished = new Promise(r => { done = r; });
    let err = '', stopAt = 0;
    const began = performance.now();
    rec.onstart = () => sess.state('listening');
    rec.onresult = e => {
      let p = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) sess.final(' ' + r[0].transcript); else p += r[0].transcript;
      }
      sess.partial(p.trim());
    };
    rec.onerror = e => { err = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'not_granted' : e.error === 'no-speech' || e.error === 'aborted' ? '' : 'upstream_error'; };
    // Ended without ever starting: a quick tap if we stopped it at once, else the recogniser failed.
    rec.onend = () => { sess.state('idle', err || (sess.heard || (stopAt && stopAt - began < 1200) ? 'stopped' : 'upstream_error')); done(); };
    try { rec.start(); } catch { sess.state('idle', 'upstream_error'); done(); }
    return {
      text: out, info,
      async stop() { stopAt = stopAt || performance.now(); try { rec.stop(); } catch { /* ignore */ } await Promise.race([finished, new Promise(r => setTimeout(r, 1500))]); return out(); },
    };
  }
  return null;
}

/** From a click: ask for the microphone once and close as soon as it listens. Resolves a reason
 *  code, '' when it worked. */
export function primeMic(lang = 'en') {
  return new Promise(res => {
    let h = null;
    h = listen({ lang, onListening: () => h?.stop(), onEnd: (_, r) => res(r === 'stopped' || r === 'viewer_stopped' ? '' : r || '') });
    if (!h) res(blocked || 'unavailable');
  });
}
