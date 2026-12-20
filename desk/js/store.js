// App state. Kept in this browser (localStorage) and, inside Claude, in the viewer's private
// db documents, so the desktop app, the Claude panel and another computer share one record.
import { studyDay, addDays, median } from './lib.js';

export const LOCI = ['大門', '玄關鞋櫃', '客廳沙發', '電視', '餐桌', '廚房冰箱', '浴室鏡子', '書桌', '床', '陽台'];

export const DEFAULT_SETTINGS = {
  missionAt: '20:00', nightAt: '22:45', preset: 'std',
  plan: { breath: 4, rehearse: 2, kim: 1, drill: 10, read: 8, coach: 10, feynman: 3, palace: 3 },
  cycles: 15,                 // box-breathing cycles (16 s each)
  answer: 'auto',             // auto | ptt (hold Space and speak) | say (say it, then self-check) | type
  limit: 3000, autoTempo: true,
  classMode: true, listenOnly: false, autoOk: true,
  noise: 1, noiseVol: 0.35,
  engine: 'auto', rate: 1,
  aiTier: 'default', drillTier: 'default', nick: '', feynLang: 'en', teacherVoice: 'auto',
  examDate: '', target: 5,
  loci: LOCI.slice(), palaceN: 5,
  sound: true, notify: true,
  kimLevel: 0,
  _t: 0,
};

const fresh = () => ({
  v: 1, settings: { ...DEFAULT_SETTINGS, plan: { ...DEFAULT_SETTINGS.plan } },
  days: {}, hist: [], weak: [], pats: [], ifthen: [], palace: {}, drafts: {}, packs: [],
  totalMs: 0, created: Date.now(), updated: 0,
});

let S = fresh();
const subs = new Set();
export const state = () => S;
export const settings = () => S.settings;
export const subscribe = fn => (subs.add(fn), () => subs.delete(fn));
let queued = false;
function emit() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; subs.forEach(f => f()); });
}

/* ---------------- local ---------------- */
const KEY = 'reaper-desk:v1';
export let localOk = true;
function saveLocal() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); localOk = true; } catch { localOk = false; }
}
function readLocal() {
  try { const t = localStorage.getItem(KEY); return t ? JSON.parse(t) : null; } catch { return null; }
}

function normalize(r) {
  const s = { ...fresh(), ...r };
  s.settings = { ...DEFAULT_SETTINGS, ...(r.settings || {}) };
  s.settings.plan = { ...DEFAULT_SETTINGS.plan, ...((r.settings || {}).plan || {}) };
  if (!Array.isArray(s.settings.loci) || !s.settings.loci.length) s.settings.loci = LOCI.slice();
  return s;
}

/** Fold yesterday's raw latencies into a median so documents stay small. */
function compact() {
  const today = studyDay();
  for (const [d, L] of Object.entries(S.days)) {
    if (d !== today && L.l) { L.med = Math.round(median(L.l)); delete L.l; }
  }
  const cut = addDays(today, -420);
  for (const d of Object.keys(S.days)) if (d < cut) delete S.days[d];
  for (const d of Object.keys(S.palace)) if (d < addDays(today, -90)) delete S.palace[d];
  S.hist = S.hist.slice(-240); S.weak = S.weak.slice(-150); S.pats = S.pats.slice(-80);
  S.packs = S.packs.slice(-24); S.ifthen = S.ifthen.slice(-20);
}

let timer = 0;
function changed() {
  S.updated = Date.now();
  clearTimeout(timer);
  timer = setTimeout(() => { saveLocal(); cloudSoon(); }, 500);
  emit();
}
export function flush() { clearTimeout(timer); saveLocal(); return pushCloud(); }
addEventListener('pagehide', () => { saveLocal(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

export async function load() {
  const r = readLocal();
  if (r && r.v === 1) S = normalize(r);
  compact();
  emit();
  cloudInit();
}

/* ---------------- cloud (Claude db) ---------------- */
export let cloudStatus = 'off'; // off | loading | on | error
let cloud = null, cTimer = 0, pushing = false, again = false;
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout' }), ms))]);

function split() {
  const { palace, drafts, packs, ...main } = S;
  return { main, lib: { palace, drafts, packs, updated: S.updated } };
}
function merge(remoteMain, remoteLib) {
  const R = normalize({ ...remoteMain, ...(remoteLib || {}) });
  const takeRemote = (R.updated || 0) > (S.updated || 0);
  const base = takeRemote ? R : S, other = takeRemote ? S : R;
  // Days: keep the larger of each counter and every finished stage, from either side.
  for (const [d, o] of Object.entries(other.days)) {
    const b = base.days[d] || (base.days[d] = {});
    for (const k of ['ms', 'n', 'ok', 'fast', 'kim', 'kimMax', 'night']) if ((o[k] || 0) > (b[k] || 0)) b[k] = o[k];
    b.done = { ...(o.done || {}), ...(b.done || {}) };
    if (!b.items && o.items) b.items = o.items;
    if (!b.topic && o.topic) b.topic = o.topic;
    if (!b.med && o.med) b.med = o.med;
    if (o.l && (!b.l || o.l.length > b.l.length)) b.l = o.l;
  }
  for (const [d, list] of Object.entries(other.palace)) if (!base.palace[d]) base.palace[d] = list;
  base.totalMs = Math.max(base.totalMs || 0, other.totalMs || 0);
  if ((other.created || Infinity) < (base.created || Infinity)) base.created = other.created;
  S = base;
  return !takeRemote; // local had something newer: write it back
}

async function cloudInit(tries = 0) {
  if (!window.claude?.use) { if (tries < 3 && window.self !== window.top) setTimeout(() => cloudInit(tries + 1), 700 * (tries + 1)); return; }
  try {
    cloudStatus = 'loading'; emit();
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    const uid = db && user ? await user.id() : null;
    if (!db || !uid) { cloudStatus = 'off'; emit(); return; }
    const ref = n => db.doc(`data/users/${uid}/${n}`);
    const [m, l] = await withTimeout(Promise.all([ref('desk-main').get(), ref('desk-lib').get()]), 15000);
    if (!m.exists && m.metadata?.fromCache) { cloudStatus = 'error'; emit(); return; } // not sure it is empty: write nothing
    let push = true;
    if (m.exists) push = merge(m.data(), l.exists ? l.data() : null);
    cloud = { ref };
    cloudStatus = 'on';
    compact(); saveLocal(); emit();
    if (push && (S.updated || Object.keys(S.days).length)) pushCloud();
  } catch {
    cloudStatus = 'error'; emit();
  }
}
function cloudSoon() {
  if (!cloud) return;
  clearTimeout(cTimer);
  cTimer = setTimeout(pushCloud, 3000);
}
async function pushCloud() {
  if (!cloud) return;
  if (pushing) { again = true; return; }
  pushing = true;
  try {
    const { main, lib } = split();
    await cloud.ref('desk-main').set(JSON.parse(JSON.stringify(main)));
    await cloud.ref('desk-lib').set(JSON.parse(JSON.stringify(lib)));
    cloudStatus = 'on';
  } catch { cloudStatus = 'error'; }
  finally {
    pushing = false; emit();
    if (again) { again = false; cloudSoon(); }
  }
}

/* ---------------- settings ---------------- */
export function setSettings(patch) {
  S.settings = { ...S.settings, ...patch, _t: Date.now() };
  changed();
}

/* ---------------- days ---------------- */
export function day(d = studyDay()) {
  return S.days[d] || (S.days[d] = { ms: 0, done: {}, n: 0, ok: 0, fast: 0 });
}
export const peekDay = (d = studyDay()) => S.days[d] || { ms: 0, done: {}, n: 0, ok: 0, fast: 0 };
export function markStage(id, ms = 0, extra) {
  const L = day();
  L.done = { ...L.done, [id]: 1 };
  addTime(ms, false);
  if (extra) Object.assign(L, extra);
  changed();
}
export function addTime(ms, notify = true) {
  if (!(ms > 0)) return;
  ms = Math.min(ms, 3 * 3600000);
  day().ms += ms; S.totalMs += ms;
  if (notify) changed();
}
export function setTopic(id) { const L = day(); if (L.topic !== id) { L.topic = id; changed(); } }

/** One finished drill set. lats: response times (ms) of answers. */
export function recordDrill({ title, type, n, ok, fast, lats }) {
  const L = day();
  L.n += n; L.ok += ok; L.fast += fast;
  L.l = (L.l || []).concat(lats.filter(x => x > 0 && x < 20000)).slice(-500);
  S.hist.push({ d: studyDay(), title, type, n, ok, fast, med: Math.round(median(lats)) });
  tempoCheck();
  changed();
}
/** Speed up when the last three training days were 90% on time. */
function tempoCheck() {
  const st = S.settings;
  if (!st.autoTempo) return;
  const ds = Object.keys(S.days).sort().slice(-3).map(d => S.days[d]).filter(L => L.n >= 30);
  if (ds.length === 3 && ds.every(L => L.fast / L.n >= 0.9) && st.limit > 1500 && S.tempoDay !== studyDay()) {
    S.settings = { ...st, limit: st.limit - 250 }; S.tempoDay = studyDay();
  }
}

export function addWeak(items) {
  const have = new Set(S.weak.map(w => w.a));
  for (const it of items) if (it && it.a && !have.has(it.a)) { S.weak.push({ ...it, d: studyDay() }); have.add(it.a); }
  changed();
}
export function clearWeak(answers) { const set = new Set(answers); S.weak = S.weak.filter(w => !set.has(w.a)); changed(); }
export function addPatterns(list) {
  const have = new Set(S.pats.map(p => p.p));
  for (const p of list) if (p && p.p && !have.has(p.p)) { S.pats.push({ ...p, d: studyDay() }); have.add(p.p); }
  changed();
}
/** What was met today: bedtime recall and the memory palace draw on this. kind: pattern | word | kim | idea */
export function addItems(list) {
  const L = day();
  const have = new Set((L.items || []).map(x => x.t.toLowerCase()));
  L.items = L.items || [];
  for (const x of list) if (x && x.t && !have.has(x.t.toLowerCase())) { L.items.push(x); have.add(x.t.toLowerCase()); }
  L.items = L.items.slice(-40);
  changed();
}
export function setKim(score, max) {
  const L = day(); L.kim = score; L.kimMax = max;
  const st = S.settings;
  const recent = Object.keys(S.days).sort().slice(-3).map(d => S.days[d]).filter(x => x.kimMax);
  if (score / max >= 0.8 && recent.length >= 2 && recent.every(x => x.kim / x.kimMax >= 0.8) && st.kimLevel < 5) S.settings = { ...st, kimLevel: st.kimLevel + 1 };
  changed();
}
export function setNight(rate) { day().night = rate; changed(); }
export function addIfThen(x) { S.ifthen = S.ifthen.filter(y => y.ob !== x.ob).concat(x); changed(); }
export function setPalace(d, list) { S.palace = { ...S.palace, [d]: list }; changed(); }
export function cachePack(p) { S.packs = S.packs.filter(x => x.title !== p.title).concat({ ...p, at: Date.now() }); changed(); }

/* drafts survive reloads and new versions */
export const draft = k => S.drafts[k] || '';
let dTimer = 0;
export function setDraft(k, v) {
  S.drafts = { ...S.drafts, [k]: v };
  clearTimeout(dTimer);
  dTimer = setTimeout(changed, 800);
}
export function clearDraft(k) { if (k in S.drafts) { const d = { ...S.drafts }; delete d[k]; S.drafts = d; changed(); } }

/* ---------------- queries ---------------- */
export function streak() {
  let d = studyDay(), n = 0;
  const active = k => (S.days[k]?.ms || 0) > 60000;
  if (!active(d)) d = addDays(d, -1);
  while (active(d)) { n++; d = addDays(d, -1); }
  return n;
}
export const trainedDays = () => Object.values(S.days).filter(L => L.ms > 60000).length;
export function dayMed(d) { const L = S.days[d]; if (!L) return 0; return L.l ? Math.round(median(L.l)) : (L.med || 0); }

/* ---------------- backup ---------------- */
export const exportCode = () => JSON.stringify({ app: 'toefl-reaper-desk', ...S });
export function importCode(text) {
  const r = JSON.parse(text);
  if (r.app !== 'toefl-reaper-desk' || !r.days) throw new Error('這不是死神托福特訓室的備份碼');
  delete r.app;
  merge(r, r);
  compact(); changed();
}
export function wipe() {
  const keep = S.settings;
  S = { ...fresh(), settings: keep, updated: Date.now() };
  changed();
}
