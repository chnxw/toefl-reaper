// Settings: daily load, memory target, exam date, reminders, voice, feedback, backup, install, credits.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import { back, nav } from '../nav.js';
import { Icon, TopBar, MOD_META, toast } from '../ui.js';
import { speak, canSpeak, dayKey, studyDay, addDays } from '../lib.js';
import * as data from '../data.js';
import * as remind from '../remind.js';

const inClaude = () => !!window.claude || window.self !== window.top;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function Stepper({ value, set, step, min, max }) {
  return html`<div class="stepper">
    <button aria-label="減少" onClick=${() => set(Math.max(min, value - step))}>−</button>
    <b>${value}</b>
    <button aria-label="增加" onClick=${() => set(Math.min(max, value + step))}>+</button>
  </div>`;
}
const Row = ({ title, sub, children }) => html`<div class="li" style="cursor:default"><div class="grow"><b>${title}</b>${sub && html`<p>${sub}</p>`}</div>${children}</div>`;
const Switch = ({ k, label }) => {
  const S = store.state();
  return html`<input type="checkbox" class="switch" aria-label=${label} checked=${S.settings[k] !== false} onChange=${e => store.setSettings({ [k]: e.target.checked })}/>`;
};
function Seg({ k, opts }) {
  const v = store.state().settings[k];
  return html`<div class="seg">${opts.map(([val, t]) => html`<button class=${v === val ? 'on' : ''} onClick=${() => store.setSettings({ [k]: val })}>${t}</button>`)}</div>`;
}

async function copy(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg); return true; } catch { return false; }
}

/* ---------- exam pace: can the decks be covered before the exam? ---------- */
const PACE = [['w', 'newW', 40], ['p', 'newP', 25], ['g', 'newG', 12], ['s', 'newS', 15]];
function ExamPace() {
  const S = store.state(), set = S.settings;
  const left = store.examLeft();
  const [fresh, setFresh] = useState(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const [w, p, c] = await Promise.all([data.loadWords(), data.loadPhrases(), data.loadContent()]);
      const f = store.isFresh;
      alive && setFresh({
        w: w.list.filter(x => data.inDecks(x, set.decks) && f('w:' + x.w)).length,
        p: p.list.filter(x => f('p:' + x.p)).length,
        g: c.gItems.filter(x => f(x.id)).length,
        s: c.sItems.filter(x => f(x.id)).length,
      });
    })().catch(() => alive && setFresh({}));
    return () => { alive = false; };
  }, [set.decks]);
  if (left < 0) return html`<p class="small" style="color:var(--warn)">考試日已經過了。考完就按「清除日期」，排程會回到平常的節奏。</p>`;
  if (!fresh) return html`<p class="small mute">計算考前步調中…</p>`;
  if (fresh.w === undefined) return null;
  const freeze = set.freeze !== false;
  const days = Math.max(0, left - (freeze ? store.FINAL_WEEK : 0));
  if (!days) return html`<p class="small" style="color:var(--warn)">考前最後 ${left} 天${freeze ? '：只複習，不加新卡。' : '。'}</p>`;
  const rows = PACE.map(([m, k, cap]) => {
    const n = fresh[m], cur = set[k];
    const need = Math.ceil(n / days);
    // Never suggest less than you already do; raise only up to a cap that reviews can still keep up with.
    const sug = n === 0 || need <= cur ? cur : Math.max(cur, Math.min(cap, need));
    const pct = v => (n ? Math.min(100, Math.round(v * days / n * 100)) : 100);
    return { m, k, n, cur, sug, need, pct };
  });
  const totalNew = rows.reduce((a, r) => a + r.sug, 0);
  const sugRev = Math.max(set.maxRev, Math.ceil(totalNew * 6 / 50) * 50);
  const same = rows.every(r => r.sug === r.cur) && sugRev === set.maxRev;
  const lastNew = addDays(studyDay(), days - 1);
  return html`<div class="pace">
    <p class="small"><b>還有 ${left} 天</b>${freeze ? `，其中 ${days} 天會加新卡（最後一天 ${lastNew.slice(5).replace('-', '/')}）` : ''}。照目前的每日新卡，考前能學到：</p>
    <table><thead><tr><th></th><th>沒學過</th><th>現在</th><th>建議</th></tr></thead><tbody>
      ${rows.map(r => html`<tr>
        <td><b>${MOD_META[r.m].name}</b></td>
        <td>${r.n.toLocaleString()}</td>
        <td>${r.cur}/天<small class=${r.pct(r.cur) < 100 ? 'bad' : 'ok'}>${r.pct(r.cur)}%</small></td>
        <td class=${r.sug !== r.cur ? 'up' : ''}>${r.sug}/天<small class=${r.pct(r.sug) < 100 ? 'bad' : 'ok'}>${r.pct(r.sug)}%</small></td>
      </tr>`)}
    </tbody></table>
    ${rows[0].need > rows[0].sug && html`<p class="small mute">單字庫太大，考前學不完是正常的：先用「斬殺篩選」把會的字斬掉，「沒學過」會掉很多，再回來看一次。建議值有上限（單字 40、片語 25），再多複習會壓垮你。</p>`}
    <p class="small mute">粗估：每天新卡 ${totalNew} 張，穩定後每天約 ${totalNew} 分鐘（每張新卡大約帶來 1 分鐘的每日複習量）。每日複習上限${sugRev > set.maxRev ? `會調到 ${sugRev}，免得複習越積越多` : ` ${set.maxRev}`}。</p>
    <button class="btn sm primary block" disabled=${same} onClick=${() => {
      store.setSettings(Object.fromEntries([...rows.map(r => [r.k, r.sug]), ['maxRev', sugRev]]));
      toast('已套用考前步調');
    }}>${same ? '目前步調已經跟得上' : '套用建議步調'}</button>
  </div>`;
}

export function Settings() {
  const S = store.state();
  const set = S.settings;
  const route = nav.top();
  const remindRef = useRef();
  useEffect(() => { if (route.focus === 'remind') setTimeout(() => remindRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); }, []);
  return html`<main class="screen">
    ${nav.root() === 'settings' ? html`<div class="topbar"><div class="title">設定</div></div>` : html`<${TopBar} title="設定" onBack=${back}/>`}

    <div class="section"><h3>每日份量</h3><div class="list">
      <${Row} title="每日 XP 目標" sub="答對一張 10 XP，答錯 3 XP"><${Stepper} value=${set.goal} set=${v => store.setSettings({ goal: v })} step=${50} min=${100} max=${2000}/></${Row}>
      ${[['newW', 'w', 5], ['newP', 'p', 2], ['newG', 'g', 2], ['newS', 's', 2]].map(([k, m, step]) => html`
        <${Row} title=${`${MOD_META[m].name}新卡 / 天`}><${Stepper} value=${set[k]} set=${v => store.setSettings({ [k]: v })} step=${step} min=${0} max=${200}/></${Row}>`)}
      <${Row} title="每日複習上限" sub="超過的留到明天，不會消失"><${Stepper} value=${set.maxRev} set=${v => store.setSettings({ maxRev: v })} step=${50} min=${50} max=${2000}/></${Row}>
    </div></div>

    <div class="section"><h3>記憶目標（FSRS 演算法）</h3>
      <${Seg} k="retention" opts=${[[0.85, '85% 輕鬆'], [0.9, '90% 標準'], [0.95, '95% 地獄']]}/>
      <p class="small mute" style="margin-top:8px">複習時「還記得」的機率目標。越高越扎實，但每天要複習的卡會多很多。</p>
    </div>

    <div class="section"><h3>考試日期</h3><div class="card stack">
      <input type="date" value=${set.examDate} onChange=${e => store.setSettings({ examDate: e.target.value })} aria-label="托福考試日期"/>
      <p class="small mute">設定後，所有卡片會在考前至少再出現一次（複習間隔不會超過考試日）。</p>
      ${set.examDate && html`<${ExamPace}/>`}
      ${set.examDate && html`<div class="row"><div class="grow"><b style="font-size:15px">考前 ${store.FINAL_WEEK} 天只複習</b><p class="small mute">最後一週不再加新卡，把學過的磨熟。</p></div><${Switch} k="freeze" label="考前一週只複習"/></div>`}
      ${set.examDate && html`<button class="btn sm ghost" style="align-self:flex-start;padding-left:0" onClick=${() => store.setSettings({ examDate: '' })}>清除日期</button>`}
    </div></div>

    <div class="section" ref=${remindRef} id="remind"><h3>提醒</h3><${Reminders}/></div>

    <div class="section"><h3>發音</h3><div class="list">
      <div class="li" style="cursor:default;flex-direction:column;align-items:stretch;gap:10px">
        <b>口音</b><${Seg} k="voice" opts=${[['en-US', '美式'], ['en-GB', '英式'], ['en-AU', '澳式']]}/>
        <b>語速</b><${Seg} k="rate" opts=${[[0.8, '慢'], [0.95, '標準'], [1.1, '快']]}/>
        <button class="btn sm" onClick=${() => speak('The ephemeral nature of fame is a recurring motif in her work.')} disabled=${!canSpeak()}><${Icon} n="speak"/> 試聽</button>
        ${!canSpeak() && html`<p class="small mute">這個瀏覽器沒有語音功能。</p>`}
      </div>
      <${Row} title="自動朗讀" sub="翻出新卡時先念一次"><${Switch} k="autoSpeak" label="自動朗讀"/></${Row}>
    </div></div>

    <div class="section"><h3>學習方式</h3><div class="list">
      <${Row} title="熟卡改成拼字" sub="記得超過 7 天的卡不再給你翻面，直接要你拼出來"><${Switch} k="prod" label="熟卡改成拼字"/></${Row}>
      <${Row} title="音效"><${Switch} k="sound" label="音效"/></${Row}>
      <${Row} title="震動" sub="Android 才有"><${Switch} k="haptics" label="震動"/></${Row}>
    </div></div>

    <div class="section"><h3>同步與備份</h3><${Backup}/></div>
    <div class="section"><h3>安裝到手機</h3><${Install}/></div>
    <div class="section"><h3>資料來源</h3><${Credits}/></div>
    <div class="section"><h3>危險區</h3><${Wipe}/></div>
    <p class="small mute center" style="margin-top:24px">死神托福 · 你的進度只屬於你</p>
  </main>`;
}

/* ---------------- reminders ---------------- */
function Reminders() {
  const S = store.state();
  const times = S.settings.remind || [];
  const [ns, setNs] = useState(remind.notifyState());
  const [busy, setBusy] = useState(false);
  const setTimes = t => store.setSettings({ remind: [...new Set(t.filter(Boolean))].sort() });
  async function enable() { setBusy(true); setNs(await remind.enableNotifications()); setBusy(false); }
  async function ics() {
    const r = await remind.downloadICS();
    const msg = { ok: '行事曆檔已存好：打開它，加入你的行事曆。', declined: '已取消下載。', rate_limited: '稍等一下再試。', unavailable: '這裡無法下載檔案，請改用 Google 日曆連結。', host_unavailable: '這個 App 不能存檔，請在瀏覽器打開再試。', rejected_extension: '這裡不允許下載 .ics，請改用 Google 日曆連結。', extension_not_enabled: '這裡不允許下載 .ics，請改用 Google 日曆連結。' }[r] || '下載失敗，請改用 Google 日曆連結。';
    toast(msg, 3500);
  }
  return html`<div class="stack">
    <div class="card stack">
      <b>每天的收割時間</b>
      ${times.map((t, i) => html`<div class="row">
        <input type="time" value=${t} aria-label=${`提醒時間 ${i + 1}`} onChange=${e => setTimes(times.map((x, j) => j === i ? e.target.value : x))}/>
        <button class="iconbtn" aria-label="刪除這個時間" onClick=${() => setTimes(times.filter((_, j) => j !== i))}><${Icon} n="close"/></button>
      </div>`)}
      ${times.length < 4 && html`<button class="btn sm" onClick=${() => setTimes([...times, times.length ? '12:30' : '21:00'])}>＋ 新增時間</button>`}
    </div>

    <div class="card stack">
      <div class="row"><${Icon} n="bell"/><b class="grow">App 通知</b>
        ${ns.level === 'on' && html`<span class="chip" style="color:var(--ok)">已開啟</span>`}</div>
      ${ns.level === 'ask' && html`<button class="btn primary" onClick=${enable} disabled=${busy}>開啟通知</button>`}
      ${ns.level === 'on' && html`<p class="small mute">${remind.backgroundSupported()
        ? '到了提醒時間、而今天還沒做完，就會跳通知（App 關著也會在背景檢查，Android Chrome 安裝版）。'
        : 'App 開著或在背景時會準時提醒；完全關掉時，手機系統不一定會叫醒它，建議同時加上行事曆提醒。'}</p>
        <button class="btn sm" onClick=${async () => { if (!(await remind.testNotification())) toast('通知送不出去，檢查系統設定'); }}>傳一則測試通知</button>`}
      ${ns.why && html`<p class="small mute">${ns.why}</p>`}
    </div>

    <div class="card stack">
      <div class="row"><${Icon} n="calendar"/><b class="grow">行事曆提醒（最可靠）</b></div>
      <p class="small mute">把每天的收割時間變成行事曆鬧鐘。不管 App 有沒有開、用什麼手機，都會準時響。</p>
      <button class="btn" onClick=${ics}><${Icon} n="calendar"/> 下載行事曆檔（.ics）</button>
      ${times.map(t => html`<a class="btn sm ghost" href=${remind.googleCalendarLink(t)} target="_blank" rel="noopener">加到 Google 日曆 · 每天 ${t}</a>`)}
      ${S.settings.examDate && html`<p class="small mute">行事曆檔也會放入考試日，並在考前 7 天和前一晚提醒。</p>`}
    </div>
  </div>`;
}

/* ---------------- backup ---------------- */
function Backup() {
  const [code, setCode] = useState('');
  const [paste, setPaste] = useState('');
  const cs = store.cloudStatus;
  const cloudText = { on: '已同步到你的 Claude 帳號：換手機或電腦打開同一個連結，進度會跟著你。', loading: '正在連線雲端…', error: '雲端同步暫時失敗，進度先存在這台裝置。', off: inClaude() ? '雲端同步未啟用，進度只存在這台裝置。' : '進度存在這台裝置。換裝置請用下方的備份碼搬家。' }[cs];
  function makeCode() { setCode(store.exportCode()); }
  async function doCopy() {
    const c = code || store.exportCode();
    if (!code) setCode(c);
    if (!(await copy(c, '備份碼已複製'))) toast('無法自動複製，請長按下方文字框全選複製');
  }
  async function doSave() {
    const data = store.exportCode(), filename = `toefl-reaper-backup-${dayKey()}.json`;
    if (inClaude()) {
      const dl = await (window.claude?.use ? window.claude.use('downloads') : Promise.resolve(null)).catch(() => null);
      if (!dl) { toast('這裡無法下載檔案，請改用複製'); return; }
      try { await dl.save({ filename, data }); toast('備份檔已存好'); } catch (e) { if (e?.code !== 'declined') toast('存檔失敗，請改用複製'); }
      return;
    }
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function doImport(text) {
    try { store.importCode(text.trim()); toast('匯入完成，已和目前進度合併'); setPaste(''); }
    catch (e) { toast(e.message && e.message.includes('死神') ? e.message : '看不懂這段備份碼', 3000); }
  }
  async function onFile(e) { const f = e.target.files[0]; if (f) doImport(await f.text()); e.target.value = ''; }
  const nCards = Object.values(store.state().cards).filter(a => a[6] !== 0).length;
  return html`<div class="card stack">
    <p class="small"><span class="badge-dot" style=${`background:${cs === 'on' ? 'var(--ok)' : cs === 'error' ? 'var(--bad)' : 'var(--faint)'}`}></span> ${cloudText}</p>
    ${!store.storageOk && html`<p class="small" style="color:var(--bad)">這個瀏覽器不讓我存資料（無痕模式？）。關掉分頁前記得備份。</p>`}
    <p class="small mute">目前 ${nCards} 張卡 · ${store.state().xp.toLocaleString()} XP</p>
    <div class="row wrap">
      <button class="btn sm grow" onClick=${doCopy}>複製備份碼</button>
      <button class="btn sm grow" onClick=${doSave}>下載備份檔</button>
    </div>
    ${code && html`<textarea readOnly aria-label="備份碼" onFocus=${e => e.target.select()} value=${code}></textarea>`}
    ${!code && html`<button class="btn sm ghost" style="align-self:flex-start;padding-left:0" onClick=${makeCode}>顯示備份碼</button>`}
    <b style="display:block;margin-top:8px">從備份還原</b>
    <textarea placeholder="貼上備份碼" aria-label="貼上備份碼" value=${paste} onInput=${e => setPaste(e.target.value)}></textarea>
    <div class="row wrap">
      <button class="btn sm grow" disabled=${!paste.trim()} onClick=${() => doImport(paste)}>匯入貼上的備份碼</button>
      <label class="btn sm grow" style="cursor:pointer">選擇備份檔<input type="file" accept=".json,.txt,application/json,text/plain" style="display:none" onChange=${onFile}/></label>
    </div>
    <p class="small mute">匯入會「合併」：同一張卡以最近一次複習為準，不會蓋掉較新的進度。</p>
  </div>`;
}

/* ---------------- install ---------------- */
function Install() {
  const [prompted, setPrompted] = useState(false);
  if (inClaude()) return html`<div class="card stack small">
    <p>你現在是在 Claude 裡使用。手機打開同一個連結就能學，進度會自動跟著帳號走。</p>
    <p><b>獨立 App 版</b>（主畫面圖示、離線可用、手機通知）：<a href="https://chnxw.github.io/toefl-reaper/" target="_blank" rel="noopener">chnxw.github.io/toefl-reaper</a></p>
    <p class="mute">用手機瀏覽器打開它，再「加入主畫面」。兩邊的進度是分開的：要搬過去，先在這裡按上面的「複製備份碼」，再到獨立版的「設定 → 從備份還原」貼上。</p>
  </div>`;
  if (standalone()) return html`<div class="card small"><p>已經以 App 模式執行。</p></div>`;
  const bip = window.__installPrompt;
  return html`<div class="card stack small">
    ${bip && !prompted ? html`<button class="btn primary" onClick=${async () => { bip.prompt(); setPrompted(true); }}>安裝成 App</button>` : null}
    ${isIOS() ? html`<p><b>iPhone / iPad：</b>用 Safari 打開 → 下方「分享」按鈕 → 「加入主畫面」。從主畫面打開後，才能開啟通知。</p>`
      : html`<p><b>Android：</b>用 Chrome 打開 → 右上「⋮」→「安裝應用程式」或「加到主畫面」。</p>`}
    <p class="mute">裝好之後可離線使用，單字庫會存在手機裡。</p>
  </div>`;
}

/* ---------------- credits ---------------- */
function Credits() {
  const items = [
    ['ECDICT', '中文釋義、音標、詞頻、考試標籤', 'MIT', 'https://github.com/skywind3000/ECDICT'],
    ['Open English WordNet 2024', '英文釋義、例句、同義詞、片語動詞', 'CC BY 4.0', 'https://en-word.net/'],
    ['Octanove Vocabulary Profile C1/C2 · CEFR-J 1.5', 'CEFR 等級', 'CC BY-SA 4.0', 'https://github.com/openlanguageprofiles/olp-en-cefrj'],
    ['EnglishCue English teaching datasets', '慣用語（含例句）、片語動詞難度；已依等級篩選與改寫格式', 'CC BY 4.0', 'https://englishcue.app/datasets'],
    ['NLTK corpora（Brown、ABC、Reuters）', '真實語境例句', '研究用語料', 'https://www.nltk.org/nltk_data/'],
    ['Fraunces 字型', '標題字', 'SIL OFL 1.1', 'https://github.com/undercasetype/Fraunces'],
    ['Preact + htm', '介面框架', 'MIT', 'https://preactjs.com/'],
  ];
  return html`<div class="card stack small">
    ${items.map(([n, what, lic, url]) => html`<p><a href=${url} target="_blank" rel="noopener">${n}</a> — ${what} · <span class="mute">${lic}</span></p>`)}
    <p class="mute">文法、語感、學術片語、Complete the Words 短文與 Build a Sentence 題目為本 App 原創。題型參照 2026 年 1 月起的新制托福；本 App 與 ETS 無關。</p>
  </div>`;
}

/* ---------------- wipe ---------------- */
function Wipe() {
  const [arm, setArm] = useState(false);
  return html`<div class="card stack">
    <p class="small mute">清除所有卡片進度、XP 與紀錄（設定保留）。無法復原，先備份。</p>
    ${!arm ? html`<button class="btn sm" style="color:var(--bad)" onClick=${() => setArm(true)}>清除全部進度…</button>`
      : html`<div class="row wrap"><button class="btn sm grow" onClick=${() => setArm(false)}>取消</button>
        <button class="btn sm primary grow" onClick=${() => { store.wipe(); setArm(false); toast('已清除。重新開始收割。'); }}>確定清除</button></div>`}
  </div>`;
}
