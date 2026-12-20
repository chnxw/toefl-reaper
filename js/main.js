import { html, render, useState, useEffect } from '../vendor/preact-htm.js';
import * as store from './store.js';
import { setFeedbackPrefs, setVoicePrefs, attachClaudeTts, studyDay } from './lib.js';
import { Icon, toast } from './ui.js';
import { nav, tab, go } from './nav.js';
import { Home } from './screens/home.js';
import { ModuleHub, Lesson, Sift, Browse } from './screens/module.js';
import { WordList } from './screens/wordlist.js';
import { Study, SESS_KEY } from './screens/study.js';
import { GamesHub, Game } from './screens/games.js';
import { LevelTest } from './screens/level.js';
import { Stats } from './screens/stats.js';
import { Settings } from './screens/settings.js';
import { startReminderLoop } from './remind.js';

const TABS = [
  { s: 'home', label: '收割', icon: 'home' },
  { s: 'games', label: '遊戲', icon: 'game' },
  { s: 'stats', label: '戰績', icon: 'stats' },
  { s: 'settings', label: '設定', icon: 'gear' },
];
const FULL = new Set(['study', 'game', 'sift', 'level']);

function App() {
  const [, setN] = useState(0);
  useEffect(() => {
    const re = () => setN(x => x + 1);
    const a = store.subscribe(re), b = nav.subscribe(re);
    return () => { a(); b(); };
  }, []);
  const S = store.state();
  useEffect(() => {
    setFeedbackPrefs({ sound: S.settings.sound, haptics: S.settings.haptics });
    setVoicePrefs(S.settings.voice, S.settings.rate);
  }, [S.settings]);

  const r = nav.top();
  let screen;
  switch (r.s) {
    case 'home': screen = html`<${Home}/>`; break;
    case 'games': screen = html`<${GamesHub}/>`; break;
    case 'stats': screen = html`<${Stats}/>`; break;
    case 'settings': screen = html`<${Settings}/>`; break;
    case 'module': screen = html`<${ModuleHub} mod=${r.mod}/>`; break;
    case 'lesson': screen = html`<${Lesson} topic=${r.topic} kind=${r.kind}/>`; break;
    case 'sift': screen = html`<${Sift} mod=${r.mod}/>`; break;
    case 'browse': screen = html`<${Browse} mod=${r.mod}/>`; break;
    case 'az': screen = html`<${WordList} key=${r.key} mod=${r.mod || 'w'}/>`; break;
    case 'study': screen = html`<${Study} key=${r.key} route=${r}/>`; break;
    case 'game': screen = html`<${Game} key=${r.key} id=${r.id} route=${r}/>`; break;
    case 'level': screen = html`<${LevelTest} key=${r.key}/>`; break;
    default: screen = html`<${Home}/>`;
  }
  const root = nav.root();
  return html`
    ${screen}
    ${!FULL.has(r.s) && html`<nav class="tabbar" aria-label="主選單">
      ${TABS.map(t => html`<button class=${root === t.s ? 'on' : ''} onClick=${() => tab(t.s)} aria-current=${root === t.s ? 'page' : null}>
        <${Icon} n=${t.icon}/>${t.label}</button>`)}
    </nav>`}`;
}

// Android / desktop Chrome: keep the install prompt for the button in Settings.
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__installPrompt = e; });

async function boot() {
  await store.load();
  // App shortcuts (#study, #games) from the home-screen icon.
  const h = location.hash.slice(1);
  if (h === 'games' || h === 'stats' || h === 'settings') tab(h);
  else if (h === 'study') go({ s: 'study', mod: 'mix' });
  else if (h === 'words') go({ s: 'az', mod: 'w' });
  // A session the phone cut off (tab reloaded or killed) within the last 30 minutes: go straight back in.
  let resumed = false;
  try {
    const ss = JSON.parse(localStorage.getItem(SESS_KEY) || 'null');
    if (!h && ss && ss.d === studyDay() && Date.now() - ss.t < 30 * 60000) { go({ s: 'study', mod: ss.mod }); resumed = true; }
  } catch { /* private mode */ }
  const root = document.getElementById('app');
  root.textContent = '';
  render(html`<${App}/>`, root);
  if (resumed) toast('接回剛才的收割：前面答過的都已存好', 3200);
  startReminderLoop();
  if (!window.speechSynthesis && window.claude?.use) window.claude.use('tts').then(t => t && attachClaudeTts(t)).catch(() => {});
  if ('serviceWorker' in navigator && !window.claude) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
boot();
