// Desktop-app side: install button, the app's own icon and window, macOS menu bar, the menu-bar /
// tray item, and the fixed-time reminders. Reminders fire only while the app runs (on macOS the
// menu-bar item keeps it running after its window closes); the calendar file is the fallback.
import * as store from './store.js';
import { studyDay, addDays, toMin, hm, claudeReady } from './lib.js';

let D = null;              // the desktop namespace, or null
let inApp = false;         // running in the installed app's own window
const subs = new Set();
export const onChange = fn => (subs.add(fn), () => subs.delete(fn));
const emit = () => subs.forEach(f => f());
export const desktop = () => D;
export const isApp = () => inApp;

const SCYTHE = 'M4 21 15 6M15 6C12 2.5 6.5 2.6 3 5.5c4.5-.8 8.6.4 12 3.2M15 6l2.2-2.2';
function drawIcon(size, template) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  if (!template) {
    const r = size * 0.22;
    g.fillStyle = '#100d0f';
    g.beginPath(); g.roundRect ? g.roundRect(0, 0, size, size, r) : g.rect(0, 0, size, size); g.fill();
    const grd = g.createRadialGradient(size / 2, size * 0.1, 0, size / 2, size * 0.1, size * 0.9);
    grd.addColorStop(0, 'rgba(255,71,87,.45)'); grd.addColorStop(1, 'rgba(255,71,87,0)');
    g.fillStyle = grd; g.fillRect(0, 0, size, size);
    // timing ring: the 3-second clock
    g.strokeStyle = 'rgba(244,236,225,.18)'; g.lineWidth = size * 0.05;
    g.beginPath(); g.arc(size / 2, size / 2, size * 0.36, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#ff4757';
    g.beginPath(); g.arc(size / 2, size / 2, size * 0.36, -Math.PI / 2, Math.PI * 0.9); g.stroke();
  }
  const s = template ? size / 24 : size / 24 * 0.62, off = template ? 0 : size * 0.19;
  g.save(); g.translate(off, off); g.scale(s, s);
  g.strokeStyle = template ? '#000' : '#f4ece1'; g.lineWidth = template ? 2.4 : 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
  g.stroke(new Path2D(SCYTHE));
  g.restore();
  return c.toDataURL('image/png');
}

const WIN = { width: 1280, height: 840, minWidth: 940, minHeight: 640, backgroundColor: '#100d0f' };

let nav = { go: () => {} };
export async function initDesktop(navApi) {
  nav = navApi || nav;
  const c = await claudeReady();
  if (!c) return;
  D = await c.use('desktop').catch(() => null);
  inApp = !!(D && D.window && D.tray);
  emit();
  if (!inApp) return;
  D.app.dock.setIcon(drawIcon(256)).catch(() => {});
  try {
    // a changed window reloads the page: change it only when it differs, and at most once per layout
    const cur = (await D.window.getOptions())?.options || {};
    const want = JSON.stringify(WIN), key = 'reaper-desk:win';
    const differs = Object.keys(WIN).some(k => String(cur[k]).toLowerCase() !== String(WIN[k]).toLowerCase());
    if (differs && localStorage.getItem(key) !== want) { localStorage.setItem(key, want); await D.window.setOptions(WIN); }
  } catch { /* keep the default window */ }
  D.Menu.setApplicationMenu([
    { label: '特訓', submenu: [
      { label: '開始今日任務', accelerator: 'CmdOrCtrl+Enter', click: () => nav.go('mission', { start: true }) },
      { label: '睡前回憶', accelerator: 'CmdOrCtrl+N', click: () => nav.go('night') },
      { type: 'separator' },
      { label: '今日任務', accelerator: 'CmdOrCtrl+1', click: () => nav.go('mission') },
      { label: '訓練場', accelerator: 'CmdOrCtrl+2', click: () => nav.go('train') },
      { label: '外師課', accelerator: 'CmdOrCtrl+3', click: () => nav.go('coach') },
      { label: '考試技巧', accelerator: 'CmdOrCtrl+4', click: () => nav.go('playbook') },
      { label: '記憶宮殿', accelerator: 'CmdOrCtrl+5', click: () => nav.go('palace') },
      { label: '戰績', accelerator: 'CmdOrCtrl+6', click: () => nav.go('stats') },
      { label: '設定', accelerator: 'CmdOrCtrl+7', click: () => nav.go('setup') },
    ] },
    { role: 'editMenu' },
  ]).catch(() => {});
  const st = await perms();
  if (st['menu-bar'] === 'granted') setTray();
  startClock();
}

/* ---------------- install ---------------- */
export async function installState() {
  try { return (await D?.install?.state()) || 'unavailable'; } catch { return 'unavailable'; }
}
export function requestInstall() { return D?.install?.request?.() || Promise.resolve('unavailable'); }
export function openApp() { return D?.install?.open?.() || Promise.resolve('unavailable'); }

/* ---------------- permissions ---------------- */
export async function perms() {
  try { return await D.permissions.state(); } catch { return {}; }
}
/** From a click: ask for notifications and the menu-bar item. */
export async function askPerms() {
  if (!inApp) return {};
  let r = {};
  try { r = await D.permissions.request(['notifications', 'menu-bar']); } catch { r = await perms(); }
  if (r['menu-bar'] === 'granted') setTray();
  emit();
  return r;
}
export function managePerms() { return D?.permissions?.manage?.().catch(() => {}); }

/* ---------------- tray + reminders ---------------- */
let trayIcon = null;
function missionDone() {
  const L = store.peekDay();
  const plan = store.settings().plan;
  return ['drill', 'read', 'coach'].filter(k => plan[k] > 0).every(k => L.done?.[k]) || !!L.done?.all;
}
function trayTitle() {
  const st = store.settings();
  const L = store.peekDay();
  if (L.done?.night) return '今日完成';
  if (missionDone()) return '回憶 ' + st.nightAt;
  return '任務 ' + st.missionAt;
}
export async function setTray() {
  if (!inApp) return;
  trayIcon = trayIcon || drawIcon(36, true);
  const show = route => () => { D.window.show().catch(() => {}); nav.go(route.s, route); };
  try {
    await D.tray.set({
      icon: trayIcon, title: trayTitle(), toolTip: `定點任務 ${store.settings().missionAt} · 睡前回憶 ${store.settings().nightAt}`,
      menu: [
        { label: '開始今日任務', click: show({ s: 'mission', start: true }) },
        { label: '睡前回憶', click: show({ s: 'night' }) },
        { type: 'separator' },
        { label: '打開特訓室', click: show({ s: 'mission' }) },
      ],
    });
  } catch { /* not granted */ }
}

async function notify(body) {
  if (!store.settings().notify) return;
  try { await D.notification.show({ body }); } catch { /* not granted or off */ }
}
const sentKey = 'reaper-desk:sent';
function sent() { try { return JSON.parse(localStorage.getItem(sentKey) || '{}'); } catch { return {}; } }
function markSent(k) { try { const s = sent(); s[k] = 1; for (const x of Object.keys(s)) if (x < addDays(studyDay(), -3)) delete s[x]; localStorage.setItem(sentKey, JSON.stringify(s)); } catch { /* ignore */ } }

/** What the in-app banner and the reminders should say now: null when nothing is due. */
export function dueNow() {
  const st = store.settings(), now = toMin(hm()), L = store.peekDay();
  const m = toMin(st.missionAt), n = toMin(st.nightAt);
  if (!missionDone() && now >= m - 10 && now < m + 180) return { kind: 'mission', soon: now < m, late: now >= m + 20 };
  if (missionDone() && !L.done?.night && now >= n - 5 && now < n + 120) return { kind: 'night' };
  return null;
}
let clock = 0;
function startClock() {
  clearInterval(clock);
  const tick = async () => {
    const d = studyDay(), due = dueNow(), s = sent();
    if (due?.kind === 'mission') {
      if (due.soon && !s[d + ':pre']) { markSent(d + ':pre'); notify(`10 分鐘後開始定點任務（${store.settings().missionAt}）。先去倒杯水、把手機放遠。`); }
      if (!due.soon && !s[d + ':m']) { markSent(d + ':m'); notify('定點任務時間到了。坐到你的位置，從箱式呼吸開始。'); }
      if (due.late && !s[d + ':late']) { markSent(d + ':late'); notify('任務還沒開始。就算只做 10 分鐘 Pattern Drill，也比跳過好。'); }
    }
    if (due?.kind === 'night' && !s[d + ':n']) { markSent(d + ':n'); notify('睡前回憶：閉上眼睛想 5 分鐘今天學了什麼，然後放下螢幕去睡。'); }
    D.app.dock.setBadge(due ? '!' : '').catch(() => {});
    if (trayIcon) setTray();
    emit();
  };
  tick();
  clock = setInterval(tick, 30000);
}
let trayT = 0, lastTray = '';
store.subscribe(() => {
  if (!inApp || !trayIcon) return;
  clearTimeout(trayT);
  trayT = setTimeout(() => { const k = trayTitle() + store.settings().missionAt + store.settings().nightAt; if (k !== lastTray) { lastTray = k; setTray(); } }, 1000);
});

/* ---------------- calendar fallback ---------------- */
const pad = n => String(n).padStart(2, '0');
const icsDate = (d, t) => d.replace(/-/g, '') + (t ? 'T' + t.replace(':', '') + '00' : '');
const esc = s => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const stamp = () => { const d = new Date(); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; };
function fold(line) {
  const out = []; let s = line;
  const enc = new TextEncoder();
  while (enc.encode(s).length > 72) { let n = 60; while (enc.encode(s.slice(0, n)).length > 72) n -= 4; out.push(s.slice(0, n)); s = ' ' + s.slice(n); }
  out.push(s);
  return out.join('\r\n');
}
function plus(t, mins) { const m = toMin(t) + mins; return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; }
export function buildICS() {
  const st = store.settings(), start = addDays(studyDay(), 1);
  const total = Object.values(st.plan).reduce((a, b) => a + b, 0) || 30;
  const ev = (id, t, mins, title, desc) => [
    'BEGIN:VEVENT', `UID:reaper-desk-${id}@toefl-reaper`, `DTSTAMP:${stamp()}`,
    `DTSTART:${icsDate(start, t)}`, `DTEND:${icsDate(toMin(t) + mins >= 1440 ? addDays(start, 1) : start, plus(t, mins))}`, 'RRULE:FREQ=DAILY',
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(desc)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT10M', `DESCRIPTION:${esc(title)}`, 'END:VALARM', 'END:VEVENT'];
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//toefl-reaper//desk//ZH-TW', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:死神托福特訓室',
    ...ev('mission', st.missionAt, total, '死神托福：定點任務', '箱式呼吸 → 神經預演 → Pattern Drill → 朗讀 → 外師課 → 回講 → 記憶宮殿'),
    ...ev('night', st.nightAt, 10, '死神托福：睡前回憶', '閉上眼睛回想今天學了什麼，再走一遍記憶宮殿。之後不看螢幕，直接睡。'),
    'END:VCALENDAR'];
  return L.map(fold).join('\r\n') + '\r\n';
}
export function googleLink(kind) {
  const st = store.settings(), start = addDays(studyDay(), 1);
  const t = kind === 'night' ? st.nightAt : st.missionAt;
  const mins = kind === 'night' ? 10 : Object.values(st.plan).reduce((a, b) => a + b, 0) || 30;
  const q = new URLSearchParams({
    action: 'TEMPLATE', text: kind === 'night' ? '死神托福：睡前回憶' : '死神托福：定點任務',
    dates: `${icsDate(start, t)}/${icsDate(start, plus(t, mins))}`, recur: 'RRULE:FREQ=DAILY',
  });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}
export async function saveFile(filename, data) {
  const dl = window.claude?.use ? await window.claude.use('downloads').catch(() => null) : null;
  if (dl) { try { await dl.save({ filename, data }); return 'ok'; } catch (e) { return e?.code || 'failed'; } }
  if (window.self !== window.top) return 'unavailable';
  const url = URL.createObjectURL(new Blob([data], { type: 'text/plain;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'ok';
}
