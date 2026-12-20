// App state: SRS cards, daily log, XP, records, settings.
// Saved on this device (IndexedDB, falling back to localStorage) and, inside Claude,
// also to the viewer's private cloud store so progress follows them across devices.
import { studyDay, addDays, dayDiff, DAY } from './lib.js';
import { unpack, pack, rate, NEW, LEARN, REVIEW, RELEARN, KILLED } from './fsrs.js';

export const MODS = ['w', 'p', 'g', 's'];
export const MOD_NAME = { w: '單字', p: '片語', g: '文法', s: '語感' };

export const DEFAULT_SETTINGS = {
  newW: 25, newP: 12, newG: 8, newS: 12, maxRev: 400,
  retention: 0.9, goal: 400,
  decks: { c1: true, c2: true, toefl: true, gre: true },
  order: 'freq', voice: 'en-US', rate: 0.95, sound: true, haptics: true,
  prod: true, autoSpeak: true, remind: ['08:30', '21:30'], examDate: '', freeze: true, _t: 0,
};

const fresh = () => ({
  v: 1, cards: {}, queued: {}, log: {}, xp: 0, best: {}, settings: { ...DEFAULT_SETTINGS },
  newDay: { d: '', w: 0, p: 0, g: 0, s: 0 }, created: Date.now(), updated: 0,
});

let S = fresh();
const subs = new Set();
export const state = () => S;
export const subscribe = fn => (subs.add(fn), () => subs.delete(fn));
let emitQueued = false;
function emit() {
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => { emitQueued = false; subs.forEach(f => f()); });
}

/* ---------------- local persistence ----------------
 * Every change is written to localStorage at once: it is synchronous, so an answer is kept even if
 * the phone kills the tab a moment later. A copy also goes to IndexedDB, which the service worker
 * reads for reminders and which still works if localStorage is full. iOS Safari can lose or hang its
 * IndexedDB connection after the app has been in the background, so each IndexedDB call times out
 * and reconnects next time, and loading takes whichever copy was saved last.
 */
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout' }), ms))]);
const LS_STATE = 'reaper:state';
let idbP = null;
function idb() {
  if (!idbP) idbP = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('reaper', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => { const db = r.result; db.onclose = () => { idbP = null; }; res(db); };
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return idbP;
}
async function kvGet(k) {
  try {
    return await withTimeout((async () => {
      const db = await idb();
      return new Promise((res, rej) => {
        const q = db.transaction('kv').objectStore('kv').get(k);
        q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
      });
    })(), 2000);
  } catch { idbP = null; return undefined; }
}
async function kvSet(k, v) {
  try {
    const db = await withTimeout(idb(), 3000);
    await withTimeout(new Promise((res, rej) => {
      const t = db.transaction('kv', 'readwrite');
      t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    }), 5000);
    return true;
  } catch { idbP = null; return false; }
}
function lsGet() { try { const v = localStorage.getItem(LS_STATE); return v ? JSON.parse(v) : undefined; } catch { return undefined; } }
// Nothing is written before load() has read the saved copies: an empty state must never overwrite them.
let loaded = false;
function lsSet() { if (!loaded) return true; try { localStorage.setItem(LS_STATE, JSON.stringify(S)); return true; } catch { return false; } }

export let storageOk = true;
let lsOk = true, idbOk = true;
let saveTimer = 0;
function scheduleSave() {
  S.updated = Date.now();
  lsOk = lsSet();
  storageOk = lsOk || idbOk;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 700);
  cloudSoon();
}
export async function saveNow() {
  clearTimeout(saveTimer);
  if (!loaded) return;
  lsOk = lsSet();
  idbOk = await kvSet('state', S);
  storageOk = lsOk || idbOk;
  await kvSet('summary', summary());
}
// Leaving the app (home button, app switcher, closing the tab): write now, before the page is frozen.
addEventListener('pagehide', () => { lsSet(); saveNow(); });

export async function load() {
  const copies = [lsGet(), await kvGet('state')].filter(x => x && x.v === 1);
  const saved = copies.sort((a, b) => (b.updated || 0) - (a.updated || 0))[0];
  if (saved) {
    S = { ...fresh(), ...saved, settings: { ...DEFAULT_SETTINGS, ...saved.settings } };
  }
  loaded = true;
  rollDay();
  emit();
  // Ask the browser not to clear our data under storage pressure (granted to installed apps).
  try { navigator.storage?.persist?.().catch(() => {}); } catch { /* unsupported */ }
  cloudInit();
}

/* ---------------- cloud sync (Claude artifact db) ---------------- */
const SHARDS = 16;
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h >>> 0; };
const shardOf = id => hash(id) % SHARDS;
let cloud = null, cloudTimer = 0, flushing = false;
const dirty = new Set();
const overwrite = new Set(); // docs to replace without merging (after a wipe)
export let cloudStatus = 'off'; // off | loading | on | error

function cloudSoon() {
  if (!cloud) return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(flushCloud, 4000);
}
async function cloudInit(tries = 0) {
  if (!window.claude?.use) { if (tries < 3 && window.self !== window.top) setTimeout(() => cloudInit(tries + 1), 600 * (tries + 1)); return; }
  try {
    cloudStatus = 'loading'; emit();
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    const uid = db && user ? await user.id() : null;
    if (!db || !uid) { cloudStatus = 'off'; emit(); return; }
    const base = `data/users/${uid}`;
    const ref = name => db.doc(`${base}/${name}`);
    const snaps = await withTimeout(Promise.all(
      ['main', ...Array.from({ length: SHARDS }, (_, i) => 'c' + i)].map(n => ref(n).get())), 15000);
    const [main, ...shards] = snaps;
    let changed = false;
    if (main.exists) changed = mergeMain(main.data()) || changed;
    shards.forEach((sn, i) => {
      const remote = sn.exists ? (sn.data().c || {}) : {};
      const r = mergeCards(remote, i);
      changed = r || changed;
    });
    cloud = { ref };
    cloudStatus = 'on';
    rollDay();
    if (changed) { await saveNow(); }
    if (dirty.size) flushCloud();
    emit();
  } catch (e) {
    cloudStatus = 'error'; emit();
  }
}

function mergeCards(remote, shardIdx, mark = true) {
  let changed = false, localNewer = false;
  for (const [id, rc] of Object.entries(remote)) {
    const lc = S.cards[id];
    if (!lc || rc[3] > lc[3] || (rc[3] === lc[3] && rc[6] === KILLED && lc[6] !== KILLED)) { S.cards[id] = rc; changed = true; }
  }
  for (const [id, lc] of Object.entries(S.cards)) {
    if (shardOf(id) !== shardIdx) continue;
    const rc = remote[id];
    if (!rc || lc[3] > rc[3] || (lc[6] === KILLED && rc[6] !== KILLED)) { localNewer = true; break; }
  }
  if (localNewer && mark) dirty.add(shardIdx);
  return changed;
}

function mergeMain(r, mark = true) {
  let changed = false, localNewer = false;
  if ((r.xp || 0) > S.xp) { S.xp = r.xp; changed = true; } else if (S.xp > (r.xp || 0)) localNewer = true;
  for (const [k, v] of Object.entries(r.best || {})) if (!S.best[k] || v > S.best[k]) { S.best[k] = v; changed = true; }
  for (const [d, rv] of Object.entries(r.log || {})) {
    const lv = S.log[d] || {};
    const m = { ...lv };
    for (const k of ['n', 'c', 'x', 'g', 'nw']) if ((rv[k] || 0) > (lv[k] || 0)) { m[k] = rv[k]; changed = true; }
    S.log[d] = m;
  }
  for (const [id, v] of Object.entries(r.queued || {})) if (!S.queued[id]) { S.queued[id] = v; changed = true; }
  if (r.settings && (r.settings._t || 0) > (S.settings._t || 0)) { S.settings = { ...DEFAULT_SETTINGS, ...r.settings }; changed = true; }
  else if ((S.settings._t || 0) > ((r.settings && r.settings._t) || 0)) localNewer = true;
  if (r.newDay && r.newDay.d === S.newDay.d) for (const m of MODS) if ((r.newDay[m] || 0) > S.newDay[m]) { S.newDay[m] = r.newDay[m]; changed = true; }
  if (r.created && r.created < S.created) S.created = r.created;
  if (mark && (localNewer || Object.keys(S.log).length > Object.keys(r.log || {}).length)) dirty.add('main');
  return changed;
}

async function flushCloud() {
  if (!cloud || flushing || !dirty.size) return;
  flushing = true;
  const jobs = [...dirty]; dirty.clear();
  try {
    for (const j of jobs) {
      // Another device may have written since we loaded: fold its copy in before replacing it.
      const cur = overwrite.has(j) ? { exists: false } : await withTimeout(cloud.ref(j === 'main' ? 'main' : 'c' + j).get(), 10000);
      if (cur.exists) { if (j === 'main') mergeMain(cur.data(), false); else mergeCards(cur.data().c || {}, j, false); }
      if (j === 'main') {
        const cutoff = addDays(studyDay(), -400);
        const log = Object.fromEntries(Object.entries(S.log).filter(([d]) => d >= cutoff));
        await cloud.ref('main').set({ xp: S.xp, best: S.best, log, queued: S.queued, settings: S.settings, newDay: S.newDay, created: S.created, updated: S.updated });
        overwrite.delete('main');
      } else {
        const c = {};
        for (const [id, v] of Object.entries(S.cards)) if (shardOf(id) === j) c[id] = v;
        await cloud.ref('c' + j).set({ c });
        overwrite.delete(j);
      }
    }
    cloudStatus = 'on';
  } catch (e) {
    jobs.forEach(j => dirty.add(j));
    cloudStatus = e?.code === 'quota_exceeded' ? 'error' : cloudStatus;
  } finally {
    flushing = false;
    saveNow();
    emit();
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { lsSet(); saveNow(); flushCloud(); }
});

/* ---------------- day rollover, log ---------------- */
function rollDay() {
  const d = studyDay();
  if (S.newDay.d !== d) S.newDay = { d, w: 0, p: 0, g: 0, s: 0 };
}
const today = () => { rollDay(); return (S.log[S.newDay.d] ||= { n: 0, c: 0, x: 0, g: 0, nw: 0 }); };
export const todayLog = () => S.log[studyDay()] || { n: 0, c: 0, x: 0, g: 0, nw: 0 };

/* ---------------- cards ---------------- */
export const modOf = id => id[0];
export const getCard = id => unpack(S.cards[id]);
export const hasCard = id => !!S.cards[id] && S.cards[id][6] !== NEW;
/** True when the item has never been studied (or was reset). */
export const isFresh = id => { const a = S.cards[id]; return !a || a[6] === NEW; };
// A reset leaves a NEW-state record stamped now, so a newer review elsewhere still wins the merge
// but an older cloud copy cannot bring the card back.
const tomb = () => [0, 0, 0, Date.now(), 0, 0, NEW];
export const opts = () => {
  const o = { retention: S.settings.retention, maxIvl: 365 };
  if (S.settings.examDate) {
    const left = Math.floor((new Date(S.settings.examDate + 'T09:00') - Date.now()) / DAY);
    if (left > 3) o.maxIvl = Math.min(365, Math.max(2, left - 2));
  }
  return o;
};

/** Record an answer. g = 1..4. Returns the updated card. */
export function review(id, g) {
  const now = Date.now();
  const before = getCard(id);
  const after = rate(before, g, now, opts());
  S.cards[id] = pack(after);
  const L = today();
  L.n++; if (g > 1) L.c++;
  const xp = g > 1 ? 10 : 3;
  L.x += xp; S.xp += xp;
  if (before.st === NEW || before.st === KILLED) {
    const m = modOf(id);
    S.newDay[m] = (S.newDay[m] || 0) + 1; L.nw++;
    delete S.queued[id];
  }
  dirty.add(shardOf(id)); dirty.add('main');
  scheduleSave(); emit();
  return after;
}
export function kill(id) {
  const c = getCard(id);
  S.cards[id] = pack({ ...c, st: KILLED, lr: Date.now() });
  delete S.queued[id];
  dirty.add(shardOf(id)); dirty.add('main');
  scheduleSave(); emit();
}
export function unkill(id) {
  S.cards[id] = tomb();
  S.queued[id] = Date.now();
  dirty.add(shardOf(id)); dirty.add('main');
  scheduleSave(); emit();
}
export function queue(id) {
  if (isFresh(id)) S.queued[id] = Date.now();
  dirty.add('main'); scheduleSave(); emit();
}
export function reset(id) {
  S.cards[id] = tomb();
  delete S.queued[id];
  dirty.add(shardOf(id)); dirty.add('main'); scheduleSave(); emit();
}

export function addXP(n) {
  const L = today(); L.x += n; L.g = (L.g || 0) + 1; S.xp += n;
  dirty.add('main'); scheduleSave(); emit();
}
export function setBest(key, score) {
  const old = S.best[key] || 0;
  if (score > old) { S.best[key] = Math.round(score); dirty.add('main'); scheduleSave(); emit(); return true; }
  return false;
}
export function setSettings(patch) {
  S.settings = { ...S.settings, ...patch, _t: Date.now() };
  dirty.add('main'); scheduleSave(); emit();
}

/* ---------------- queries ---------------- */
/** Cards due now. learnAhead (ms) also brings in learning steps that come due within that time. */
export function dueIds(mod, now = Date.now(), learnAhead = 0) {
  const out = [];
  for (const [id, a] of Object.entries(S.cards)) {
    if (id[0] !== mod) continue;
    const st = a[6];
    if ((st === REVIEW && a[2] <= now) || ((st === LEARN || st === RELEARN) && a[2] <= now + learnAhead)) out.push([id, a[2], st]);
  }
  // learning steps first, then most overdue first
  out.sort((x, y) => (x[2] === REVIEW) - (y[2] === REVIEW) || x[1] - y[1]);
  return out.map(x => x[0]);
}
export function nextDueTime(mod) {
  let t = Infinity;
  for (const [id, a] of Object.entries(S.cards)) if (id[0] === mod && a[6] !== KILLED && a[6] !== NEW && a[2] < t) t = a[2];
  return t;
}
export const newLimit = mod => ({ w: S.settings.newW, p: S.settings.newP, g: S.settings.newG, s: S.settings.newS })[mod];
/** Days from today's study day to the exam (0 = exam day), or null when no date is set. */
export function examLeft() { return S.settings.examDate ? dayDiff(studyDay(), S.settings.examDate) : null; }
export const FINAL_WEEK = 7;
/** In the last week before the exam no new cards come in: only reviews. */
export function examFrozen() { const l = examLeft(); return S.settings.freeze !== false && l !== null && l >= 0 && l <= FINAL_WEEK; }
export function newLeft(mod) { rollDay(); if (examFrozen()) return 0; return Math.max(0, newLimit(mod) - (S.newDay[mod] || 0)); }
export function modStats(mod, now = Date.now()) {
  let due = 0, learning = 0, review = 0, mature = 0, killed = 0, lapses = 0;
  for (const [id, a] of Object.entries(S.cards)) {
    if (id[0] !== mod) continue;
    const st = a[6];
    if (st === KILLED) { killed++; continue; }
    if (st === LEARN || st === RELEARN) learning++;
    if (st === REVIEW) { review++; if (a[0] >= 21) mature++; }
    if ((st === LEARN || st === REVIEW || st === RELEARN) && a[2] <= now) due++;
    lapses += a[5];
  }
  return { due: Math.min(due, S.settings.maxRev), dueRaw: due, learning, review, mature, killed, lapses, seen: learning + review };
}
export function leeches(limit = 12) {
  return Object.entries(S.cards).filter(([, a]) => a[6] !== KILLED && a[5] >= 2)
    .sort((x, y) => y[1][5] - x[1][5] || x[1][0] - y[1][0]).slice(0, limit).map(x => x[0]);
}
export function streak() {
  let d = studyDay(), n = 0;
  const active = k => { const l = S.log[k]; return l && (l.n > 0 || l.g > 0); };
  if (!active(d)) d = addDays(d, -1);
  while (active(d)) { n++; d = addDays(d, -1); }
  return n;
}
export const studiedToday = () => { const l = S.log[studyDay()]; return !!(l && (l.n > 0 || l.g > 0)); };
function summary() {
  let due = 0; const now = Date.now();
  for (const a of Object.values(S.cards)) if ((a[6] === LEARN || a[6] === REVIEW || a[6] === RELEARN) && a[2] <= now + 12 * 3600000) due++;
  return { day: studyDay(), studied: studiedToday(), due, streak: streak(), remind: S.settings.remind, exam: S.settings.examDate, at: now };
}

/** Erase all progress (settings stay). The cloud copy is overwritten on the next sync. */
export function wipe() {
  const keep = S.settings;
  S = { ...fresh(), settings: keep };
  rollDay();
  for (let i = 0; i < SHARDS; i++) { dirty.add(i); overwrite.add(i); }
  dirty.add('main'); overwrite.add('main'); scheduleSave(); emit();
}

/* ---------------- backup ---------------- */
export function exportCode() { return JSON.stringify({ app: 'toefl-reaper', ...S }); }
export function importCode(text) {
  const r = JSON.parse(text);
  if (r.app !== 'toefl-reaper' || !r.cards) throw new Error('不是死神托福的備份碼');
  for (const i of Array.from({ length: SHARDS }, (_, k) => k)) {
    const remote = {};
    for (const [id, v] of Object.entries(r.cards)) if (shardOf(id) === i) remote[id] = v;
    mergeCards(remote, i); dirty.add(i);
  }
  mergeMain(r); dirty.add('main');
  scheduleSave(); emit();
}
