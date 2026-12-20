// 死神托福・特訓室: the desktop training room. The shell: sidebar, routes, reminders, boot.
import { html, render, useState, useEffect, Component } from '../vendor/preact-htm.js';
import * as store from './store.js';
import * as ai from './ai.js';
import * as voice from './voice.js';
import * as desk from './desk.js';
import { setHandler, go as navGo } from './nav.js';
import { setSound } from './lib.js';
import { Icon, Mascot } from './ui.js';
import { Mission } from './screens/mission.js';
import { Train, CoachRoom, Playbook, Palace, NightScreen } from './screens/library.js';
import { Stats } from './screens/stats.js';
import { Settings } from './screens/settings.js';

const ROUTES = [
  { id: 'mission', name: '今日任務', icon: 'scythe', View: Mission },
  { id: 'train', name: '訓練場', icon: 'bolt', View: Train },
  { id: 'coach', name: '外師課', icon: 'users', View: CoachRoom },
  { id: 'playbook', name: '考試技巧', icon: 'key', View: Playbook },
  { id: 'palace', name: '記憶宮殿', icon: 'home', View: Palace },
  { id: 'stats', name: '戰績', icon: 'stats', View: Stats },
  { id: 'setup', name: '設定', icon: 'gear', View: Settings },
];
const NIGHT_ROUTE = { id: 'night', name: '睡前回憶', icon: 'moon', View: NightScreen };
const ALL = [...ROUTES, NIGHT_ROUTE];
const fromHash = () => { const h = location.hash.slice(1); return ALL.some(r => r.id === h) ? h : 'mission'; };

class Guard extends Component {
  constructor() { super(); this.state = { err: null }; }
  componentDidCatch(err) { console.error(err); this.setState({ err }); }
  render({ children, onReset }, { err }) {
    if (!err) return children;
    return html`<div class="card crash"><h2>這一頁出了點問題</h2><p class="mute small">${String(err?.message || err)}</p>
      <button class="btn" onClick=${() => { this.setState({ err: null }); onReset?.(); }}>回今日任務</button></div>`;
  }
}

function App() {
  const [route, setRoute] = useState({ id: fromHash(), params: {}, n: 0 });
  const [, bump] = useState(0);
  useEffect(() => {
    const re = () => bump(x => x + 1);
    const offs = [store.subscribe(re), ai.onStatus(re), desk.onChange(re), voice.onListenChange(re)];
    const onHash = () => setRoute(r => (r.id === fromHash() ? r : { id: fromHash(), params: {}, n: r.n + 1 }));
    addEventListener('hashchange', onHash);
    return () => { offs.forEach(f => f()); removeEventListener('hashchange', onHash); };
  }, []);
  useEffect(() => {
    setHandler((id, params) => {
      voice.hush();
      if (!ALL.some(r => r.id === id)) id = id === 'settings' ? 'setup' : 'mission';
      if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
      setRoute(r => ({ id, params: params || {}, n: r.n + 1 }));
    });
  }, []);
  const go = (id, params) => { voice.hush(); history.replaceState(null, '', '#' + id); setRoute(r => ({ id, params: params || {}, n: r.n + 1 })); };
  const R = ALL.find(r => r.id === route.id) || ROUTES[0];
  const st = store.settings();
  const due = desk.dueNow();
  const aiS = ai.aiStatus();
  const L = store.peekDay();
  return html`<div class="app">
    <aside class="side">
      <div class="brand"><${Mascot} size=${44} mood=${L.done?.all ? 'happy' : due ? 'angry' : 'idle'}/><div><b>死神托福</b><small>特訓室</small></div></div>
      <nav aria-label="主選單">${ROUTES.map(r => html`<button class=${'nav' + (r.id === route.id ? ' on' : '')} aria-current=${r.id === route.id ? 'page' : null} onClick=${() => go(r.id)}>
        <${Icon} n=${r.icon}/><span>${r.name}</span>${r.id === 'mission' && due?.kind === 'mission' && html`<i class="dot"></i>`}</button>`)}</nav>
      <button class=${'nav night' + (route.id === 'night' ? ' on' : '')} onClick=${() => go('night')}><${Icon} n="moon"/><span>睡前回憶</span><small>${st.nightAt}</small>${due?.kind === 'night' && html`<i class="dot"></i>`}</button>
      <div class="side-foot">
        <p title="AI 外師"><i class=${'led ' + (aiS === 'ready' ? 'on' : aiS === 'limited' ? 'warn' : 'off')}></i>AI 外師${aiS === 'ready' ? '已連上' : aiS === 'limited' ? '暫時滿載' : aiS === 'unknown' ? '連線中' : '未連上'}</p>
        <p><i class=${'led ' + (store.cloudStatus === 'on' ? 'on' : store.cloudStatus === 'error' ? 'warn' : 'off')}></i>${store.cloudStatus === 'on' ? '紀錄已同步' : store.cloudStatus === 'loading' ? '同步中' : '紀錄存在本機'}</p>
        <p><${Icon} n="flame"/> 連續 ${store.streak()} 天・每天 ${st.missionAt}</p>
      </div>
    </aside>
    <main class="main" id="main">
      ${due && route.id !== 'mission' && route.id !== 'night' && html`<div class="banner" role="status">
        <${Icon} n="clock"/> ${due.kind === 'night' ? `睡前回憶時間（${st.nightAt}）` : due.soon ? `定點任務快開始了（${st.missionAt}）` : `定點任務時間到了（${st.missionAt}）`}
        <button class="btn sm primary" onClick=${() => go(due.kind === 'night' ? 'night' : 'mission', due.kind === 'mission' ? { start: true } : {})}>${due.kind === 'night' ? '開始回憶' : '開始任務'}</button></div>`}
      <${Guard} key=${route.id + route.n} onReset=${() => go('mission')}><${R.View} params=${route.params}/></${Guard}>
    </main>
  </div>`;
}

async function boot() {
  await store.load();
  setSound(store.settings().sound);
  store.subscribe(() => setSound(store.settings().sound));
  ai.sampler();
  voice.initListening();
  const root = document.getElementById('app');
  root.textContent = '';
  render(html`<${App}/>`, root);
  desk.initDesktop({ go: navGo });
}
boot();
