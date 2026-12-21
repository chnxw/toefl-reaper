// Offline cache + background reminders for the installed app.
const V = 'reaper-v4';
const SHELL = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest', 'vendor/preact-htm.js',
  'js/main.js', 'js/lib.js', 'js/fsrs.js', 'js/store.js', 'js/data.js', 'js/nav.js', 'js/ui.js', 'js/remind.js',
  'js/screens/home.js', 'js/screens/module.js', 'js/screens/study.js', 'js/screens/games.js', 'js/screens/stats.js', 'js/screens/settings.js',
  'js/screens/wordlist.js', 'js/screens/level.js',
  'fonts/fraunces-latin-wght-normal.woff2', 'fonts/fraunces-latin-wght-italic.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/badge-96.png',
];
const DATA = ['data/words.json', 'data/phrases.json', 'data/content.json'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL).then(() => c.addAll(DATA).catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Stale-while-revalidate: answer from cache at once, refresh it in the background.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await c.match('index.html') : null);
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    if (hit) { e.waitUntil(net); return hit; }
    return net;
  }));
});

/* ---------- reminders while the app is closed (periodic background sync) ---------- */
function kv(key, value) {
  return new Promise(res => {
    const r = indexedDB.open('reaper', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => res(undefined);
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', value === undefined ? 'readonly' : 'readwrite');
      const st = tx.objectStore('kv');
      const q = value === undefined ? st.get(key) : st.put(value, key);
      q.onsuccess = () => res(value === undefined ? q.result : true);
      q.onerror = () => res(undefined);
    };
  });
}
const pad = n => String(n).padStart(2, '0');
const studyDay = () => { const d = new Date(Date.now() - 4 * 3600000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

async function maybeRemind() {
  const s = await kv('summary');
  if (!s || !s.remind || !s.remind.length) return;
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (wins.some(w => w.visibilityState === 'visible')) return;
  const today = studyDay();
  const studied = s.day === today && s.studied;
  if (studied && s.due === 0) return;
  const now = new Date();
  const fired = (await kv('swFired')) || {};
  if (fired.d !== today) { fired.d = today; fired.s = []; }
  const slot = s.remind.find(hm => {
    const [h, m] = hm.split(':').map(Number);
    const at = new Date(now); at.setHours(h, m, 0, 0);
    return now - at >= 0 && now - at < 3 * 3600000 && !fired.s.includes(hm);
  });
  if (!slot) return;
  fired.s.push(slot); await kv('swFired', fired);
  const title = s.due > 0 ? `☠ 約 ${s.due} 張卡等著被收割` : '☠ 死神在等你';
  const body = studied ? '還有卡片到期。現在清掉，明天少受罪。' : s.streak > 0 ? `連續 ${s.streak} 天的紀錄今天就要斷了。` : '今天還沒開始。C2 不會自己長出來。';
  await self.registration.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'reaper', data: { url: './' } });
  if (self.navigator.setAppBadge && s.due > 0) self.navigator.setAppBadge(s.due).catch(() => {});
}
self.addEventListener('periodicsync', e => { if (e.tag === 'reaper-remind') e.waitUntil(maybeRemind()); });

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || '☠ 死神托福', { body: d.body || '該收割了。', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'reaper', data: { url: './' } }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const w = ws.find(x => 'focus' in x);
    return w ? w.focus() : self.clients.openWindow(e.notification.data?.url || './');
  }));
});
