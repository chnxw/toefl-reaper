// Reminders. Several layers, because no single one works everywhere:
//  1. System notifications from the installed app (Android Chrome, desktop, iOS 16.4+ home-screen app),
//     fired by the service worker's periodic background sync when the app is closed and by an
//     in-page timer while it is open.
//  2. The app icon badge shows how many cards are due (where the Badging API exists).
//  3. A calendar file (.ics) or Google Calendar link with daily alarms: the only reminder that
//     works with the app fully closed on every phone, and inside Claude.
import * as store from './store.js';
import { studyDay, dayKey, addDays } from './lib.js';

const inClaude = () => !!window.claude || window.self !== window.top;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Where notifications stand on this device: level on | ask | denied | install | frame | none. */
export function notifyState() {
  if (inClaude()) return { level: 'frame', why: '在 Claude 裡面開啟時，瀏覽器不允許網頁跳通知。請用下方的「行事曆提醒」，或改用獨立 App 版（見下方「安裝到手機」）。' };
  if (!('Notification' in window)) {
    if (isIOS() && !standalone()) return { level: 'install', why: 'iPhone 只有「加入主畫面」後的 App 才能跳通知：Safari 分享鍵 → 加入主畫面，再從主畫面打開。' };
    return { level: 'none', why: '這個瀏覽器不支援通知，請改用行事曆提醒。' };
  }
  if (Notification.permission === 'granted') return { level: 'on' };
  if (Notification.permission === 'denied') return { level: 'denied', why: '通知被封鎖了。到瀏覽器或系統設定把這個網站的通知打開。' };
  return { level: 'ask' };
}

async function swReg() {
  try { return 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null; } catch { return null; }
}

/** Ask for notification permission and set up background checks. Call from a click. */
export async function enableNotifications() {
  if (!('Notification' in window)) return notifyState();
  let p = Notification.permission;
  try { if (p === 'default') p = await Notification.requestPermission(); } catch { /* old Safari: callback form */ }
  if (p === 'granted') await registerBackground();
  return notifyState();
}

/** Periodic background sync: Chrome on Android for installed apps. Silently skipped elsewhere. */
export async function registerBackground() {
  const reg = await swReg();
  if (!reg || !('periodicSync' in reg)) return false;
  try {
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (st.state !== 'granted') return false;
    await reg.periodicSync.register('reaper-remind', { minInterval: 60 * 60 * 1000 });
    return true;
  } catch { return false; }
}
export const backgroundSupported = () => 'serviceWorker' in navigator && 'periodicSync' in (window.ServiceWorkerRegistration?.prototype || {});

/** The message for right now, or null if the learner is done for the day. */
export function reminderText() {
  const due = store.MODS.reduce((n, m) => n + store.modStats(m).due, 0);
  const done = store.studiedToday();
  const st = store.streak();
  if (done && due === 0) return null;
  const S = store.state();
  let days = '';
  if (S.settings.examDate) {
    const left = Math.ceil((new Date(S.settings.examDate + 'T09:00') - Date.now()) / 86400000);
    if (left >= 0) days = `離考試剩 ${left} 天。`;
  }
  const title = due > 0 ? `☠ ${due} 張卡等著被收割` : '☠ 死神在等你';
  const body = done ? `還有 ${due} 張到期。${days}現在清掉，明天少受罪。`
    : st > 0 ? `連續 ${st} 天的紀錄今晚就要斷了。${days}` : `今天還沒開始。${days}C2 不會自己長出來。`;
  return { title, body, due };
}

export async function showNotification(title, body) {
  const opt = { body, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'reaper', renotify: true, data: { url: './' } };
  const reg = await swReg();
  try {
    if (reg) { await reg.showNotification(title, opt); return true; }
    new Notification(title, opt); // desktop without a service worker
    return true;
  } catch { return false; }
}

export async function testNotification() {
  const t = reminderText() || { title: '☠ 測試通知', body: '今天的份已經做完了。這只是測試。' };
  return showNotification(t.title, t.body);
}

/* ---------------- app badge ---------------- */
export function updateBadge() {
  try {
    const due = store.MODS.reduce((n, m) => n + store.modStats(m).dueRaw, 0);
    if (!navigator.setAppBadge) return;
    if (due > 0) navigator.setAppBadge(due); else navigator.clearAppBadge();
  } catch { /* not supported */ }
}

/* ---------------- in-app loop ---------------- */
const FIRED = 'reaper:fired';
const firedGet = () => { try { return JSON.parse(localStorage.getItem(FIRED)) || {}; } catch { return {}; } };
const firedSet = v => { try { localStorage.setItem(FIRED, JSON.stringify(v)); } catch { /* ignore */ } };
let loopStarted = false;

function tick() {
  updateBadge();
  if (notifyState().level !== 'on') return;
  const S = store.state();
  const now = new Date(), today = dayKey(now);
  const f = firedGet();
  if (f.d !== today) { f.d = today; f.s = []; }
  for (const hm of S.settings.remind || []) {
    const [h, m] = hm.split(':').map(Number);
    const at = new Date(now); at.setHours(h, m, 0, 0);
    const late = now - at;
    if (late >= 0 && late < 3 * 3600000 && !f.s.includes(hm)) {
      f.s.push(hm); firedSet(f);
      const t = reminderText();
      // While the app is in front, the learner is already here: skip the system banner.
      if (t && document.visibilityState !== 'visible') showNotification(t.title, t.body);
    }
  }
  firedSet(f);
}

export function startReminderLoop() {
  if (loopStarted) return;
  loopStarted = true;
  tick();
  setInterval(tick, 60000);
  document.addEventListener('visibilitychange', tick);
  store.subscribe(() => { clearTimeout(startReminderLoop.t); startReminderLoop.t = setTimeout(updateBadge, 1500); });
  if (notifyState().level === 'on') registerBackground();
}

/* ---------------- calendar ---------------- */
const pad = n => String(n).padStart(2, '0');
const icsDate = (d, t) => d.replace(/-/g, '') + (t ? 'T' + t.replace(':', '') + '00' : '');
const esc = s => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const stamp = () => { const d = new Date(); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; };
function fold(line) {
  // RFC 5545: lines over 75 octets are folded. Fold by characters, conservatively.
  const out = []; let s = line;
  while (new TextEncoder().encode(s).length > 72) {
    let n = 60; while (new TextEncoder().encode(s.slice(0, n)).length > 72) n -= 4;
    out.push(s.slice(0, n)); s = ' ' + s.slice(n);
  }
  out.push(s);
  return out.join('\r\n');
}

export function appUrl() {
  if (inClaude()) return '';
  return location.href.split('#')[0];
}

/** A calendar with a daily event + alarm at each reminder time, and the exam day if set. */
export function buildICS() {
  const S = store.state();
  const start = addDays(studyDay(), 1);
  const url = appUrl();
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//toefl-reaper//reminders//ZH-TW', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:死神托福'];
  for (const hm of S.settings.remind || []) {
    const [h, m] = hm.split(':').map(Number);
    const endM = h * 60 + m + 15;
    const end = `${pad(Math.floor(endM / 60) % 24)}:${pad(endM % 60)}`;
    const desc = '打開死神托福，清掉今天到期的卡。' + (url ? '\n' + url : '');
    L.push('BEGIN:VEVENT', `UID:reaper-${hm.replace(':', '')}@toefl-reaper`, `DTSTAMP:${stamp()}`,
      `DTSTART:${icsDate(start, hm)}`, `DTEND:${icsDate(endM >= 1440 ? addDays(start, 1) : start, end)}`, 'RRULE:FREQ=DAILY',
      `SUMMARY:${esc('☠ 死神托福：該收割了')}`, `DESCRIPTION:${esc(desc)}`);
    if (url) L.push(`URL:${url}`);
    L.push('TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${esc('該收割了')}`, 'END:VALARM', 'END:VEVENT');
  }
  if (S.settings.examDate) {
    L.push('BEGIN:VEVENT', 'UID:reaper-exam@toefl-reaper', `DTSTAMP:${stamp()}`,
      `DTSTART;VALUE=DATE:${icsDate(S.settings.examDate)}`, `DTEND;VALUE=DATE:${icsDate(addDays(S.settings.examDate, 1))}`,
      `SUMMARY:${esc('TOEFL 考試日')}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P7D', `DESCRIPTION:${esc('離托福考試剩 7 天')}`, 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', `DESCRIPTION:${esc('明天考托福')}`, 'END:VALARM', 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

/** Google Calendar "add event" link for one daily reminder time. */
export function googleCalendarLink(hm) {
  const start = addDays(studyDay(), 1);
  const [h, m] = hm.split(':').map(Number);
  const endM = h * 60 + m + 15;
  const end = `${pad(Math.floor(endM / 60) % 24)}:${pad(endM % 60)}`;
  const q = new URLSearchParams({
    action: 'TEMPLATE', text: '☠ 死神托福：該收割了',
    dates: `${icsDate(start, hm)}/${icsDate(start, end)}`,
    details: '打開死神托福，清掉今天到期的卡。' + (appUrl() ? '\n' + appUrl() : ''),
    recur: 'RRULE:FREQ=DAILY',
  });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}

/** Save the .ics: Claude's downloads capability inside Claude, a normal download elsewhere. */
export async function downloadICS() {
  const text = buildICS();
  const filename = 'toefl-reaper-reminders.ics';
  if (inClaude()) {
    const dl = await (window.claude?.use ? window.claude.use('downloads') : Promise.resolve(null)).catch(() => null);
    if (!dl) return 'unavailable';
    try { await dl.save({ filename, data: text }); return 'ok'; } catch (e) { return e?.code || 'unavailable'; }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'ok';
}
