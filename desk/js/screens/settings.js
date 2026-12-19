// Settings: the fixed times and the desktop app, the day's dose, the drill, noise, voices, the AI
// instructor, and the record (backup, wipe).
import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as ai from '../ai.js';
import * as voice from '../voice.js';
import * as noise from '../noise.js';
import * as desk from '../desk.js';
import { STAGES, PRESETS, totalMin } from '../mission.js';
import { sec, setSound, sfx } from '../lib.js';
import { Icon, Seg, Switch, Dialog, toast } from '../ui.js';

function Field({ label, hint, children }) {
  return html`<div class="field"><div><b>${label}</b>${hint && html`<small>${hint}</small>`}</div><div class="ctl">${children}</div></div>`;
}

function DesktopCard() {
  const [inst, setInst] = useState('…');
  const [p, setP] = useState({});
  useEffect(() => {
    let live = true;
    const upd = () => { desk.installState().then(s => live && setInst(s)); if (desk.isApp()) desk.perms().then(x => live && setP(x || {})); };
    upd();
    const off = desk.onChange(upd);
    return () => { live = false; off(); };
  }, []);
  const st = store.settings();
  async function ics() {
    const r = await desk.saveFile('toefl-reaper-desk.ics', desk.buildICS());
    toast(r === 'ok' ? '已下載行事曆檔。打開它，就會加入每天兩個重複提醒。' : '這個視窗不能下載檔案，改用下面的 Google 日曆連結。');
  }
  const pmark = v => (v === 'granted' ? '已允許' : v === 'denied' ? '已拒絕' : '尚未詢問');
  return html`<section class="card">
    <h2><${Icon} n="clock"/> 定點時間與桌面 App</h2>
    <${Field} label="每日任務" hint="每天同一個時間、同一個位置，讓大腦把「坐下」和「進入狀態」綁在一起。">
      <input type="time" id="set-mission" value=${st.missionAt} onChange=${e => store.setSettings({ missionAt: e.target.value })}/></${Field}>
    <${Field} label="睡前回憶" hint="建議在睡前 30–45 分鐘。">
      <input type="time" id="set-night" value=${st.nightAt} onChange=${e => store.setSettings({ nightAt: e.target.value })}/></${Field}>
    <${Field} label="桌面通知" hint="時間前 10 分鐘、準時、遲到 20 分鐘，以及睡前各提醒一次。">
      <${Switch} label="桌面通知" checked=${st.notify} onChange=${v => store.setSettings({ notify: v })}/></${Field}>
    ${desk.isApp() ? html`<div class="callout ok">
        <p><b>你正在桌面 App 裡。</b>通知：${pmark(p.notifications)}・選單列圖示：${pmark(p['menu-bar'])}</p>
        <p class="small mute">通知和選單列只有在 App 開著的時候會運作（macOS 關掉視窗後選單列圖示仍在）。</p>
        <div class="row gap"><button class="btn" onClick=${async () => { const r = await desk.askPerms(); setP(r || {}); }}>允許通知與選單列</button><button class="btn ghost" onClick=${() => desk.managePerms()}>管理權限</button></div>
      </div>`
      : inst === 'available' ? html`<div class="callout"><p><b>裝成桌面 App：</b>有自己的視窗、Dock 圖示、選單列倒數和定時通知。</p>
        <button class="btn primary" onClick=${() => desk.requestInstall().then(r => r === 'installed' && setInst('installed'))}><${Icon} n="download"/> 安裝成桌面 App</button></div>`
      : inst === 'installed' ? html`<div class="callout"><p>已經安裝成桌面 App。</p><button class="btn" onClick=${() => desk.openApp()}>打開桌面 App</button></div>`
      : html`<div class="callout"><p><b>想要桌面 App？</b>在 Claude 桌面版（Mac／Windows）打開這個 Artifact，按右上角選單的「Install as app」，或回到這一頁按「安裝」。在瀏覽器裡一樣可以用，只是沒有通知與選單列。</p></div>`}
    <${Field} label="行事曆提醒" hint="App 沒開時也會響：加進你的行事曆，每天重複。">
      <div class="row gap wrap"><button class="btn sm" onClick=${ics}><${Icon} n="download"/> .ics 檔</button>
        <a class="btn sm ghost" href=${desk.googleLink('mission')} target="_blank" rel="noopener">Google：任務</a>
        <a class="btn sm ghost" href=${desk.googleLink('night')} target="_blank" rel="noopener">Google：睡前</a></div></${Field}>
  </section>`;
}

function DoseCard() {
  const st = store.settings();
  const setMin = (id, v) => store.setSettings({ plan: { ...st.plan, [id]: Math.max(0, Math.min(60, Math.round(+v || 0))) }, preset: 'custom' });
  return html`<section class="card">
    <h2><${Icon} n="target"/> 任務份量（約 ${totalMin()} 分鐘）</h2>
    <${Seg} label="預設份量" value=${st.preset} onChange=${v => store.setSettings({ preset: v, plan: { ...PRESETS[v].plan } })} options=${Object.entries(PRESETS).map(([k, p]) => [k, p.name])}/>
    <p class="small mute">原文建議每天 15–30 分鐘、穩定比長時間重要。0 分鐘 = 這一關不做。</p>
    <div class="dose">${STAGES.filter(s => !s.follows).map(s => html`<label><span><${Icon} n=${s.icon}/> ${s.name}</span>
      <input type="number" min="0" max="60" step="1" id=${'dose-' + s.id} value=${st.plan[s.id] || 0} onChange=${e => setMin(s.id, e.target.value)}/> 分</label>`)}</div>
  </section>`;
}

function DrillCard() {
  const st = store.settings();
  return html`<section class="card">
    <h2><${Icon} n="bolt"/> Pattern Drill</h2>
    <${Field} label="作答方式" hint=${voice.canListen() ? '這個視窗可以語音辨識。' : '這個視窗不能語音辨識（桌面 App 視窗、Safari 都不行；Claude 主視窗或 Chrome 可以）。'}>
      <${Seg} label="作答方式" value=${st.answer} onChange=${v => store.setSettings({ answer: v })} options=${[['auto', '自動'], ['ptt', '按住說'], ['say', '說出口＋自評'], ['type', '打字']]}/></${Field}>
    <${Field} label=${`開口時限 ${sec(st.limit)} 秒`} hint="FSI 的 3 秒規則：想太久就是在翻譯。">
      <input type="range" min="1500" max="6000" step="250" value=${st.limit} onInput=${e => store.setSettings({ limit: +e.target.value })} aria-label="開口時限"/></${Field}>
    <${Field} label="自動加快" hint="連續 3 天 90% 以上準時答對，時限自動減 0.25 秒。"><${Switch} label="自動加快" checked=${st.autoTempo} onChange=${v => store.setSettings({ autoTempo: v })}/></${Field}>
    <${Field} label="小班模式" hint="5 位同學輪流作答，有時答錯讓你修正。"><${Switch} label="小班模式" checked=${st.classMode} onChange=${v => store.setSettings({ classMode: v })}/></${Field}>
    <${Field} label="只聽不看" hint="提示不顯示文字，逼耳朵工作（Listening 用）。"><${Switch} label="只聽不看" checked=${st.listenOnly} onChange=${v => store.setSettings({ listenOnly: v })}/></${Field}>
    <${Field} label="自評時自動算對" hint="「說出口＋自評」時，2.6 秒內沒按錯就算說對，節奏不中斷。"><${Switch} label="自動算對" checked=${st.autoOk} onChange=${v => store.setSettings({ autoOk: v })}/></${Field}>
    <${Field} label="噪音階段" hint="海豹 2 壓力接種：安靜 → 雨聲 → 人聲 → 咖啡館。">
      <${Seg} label="噪音" value=${st.noise} onChange=${v => store.setSettings({ noise: v })} options=${noise.STAGES.map(s => [s.n, s.n ? s.name.replace(/第 \d 階段：/, '') : '關'])}/></${Field}>
    <${Field} label="金氏遊戲等級"><span>第 ${st.kimLevel + 1} 級</span><button class="link" onClick=${() => store.setSettings({ kimLevel: 0 })}>重設</button></${Field}>
  </section>`;
}

function VoiceCard() {
  const st = store.settings();
  return html`<section class="card">
    <h2><${Icon} n="speak"/> 聲音</h2>
    <${Field} label="外師的聲音" hint="系統語音反應最快；Claude 語音比較自然。">
      <${Seg} label="語音引擎" value=${st.engine} onChange=${v => store.setSettings({ engine: v })} options=${[['auto', '自動'], ['system', '系統'], ['claude', 'Claude']]}/></${Field}>
    <${Field} label=${`語速 ${st.rate.toFixed(2)}×`}><input type="range" min="0.7" max="1.4" step="0.05" value=${st.rate} onInput=${e => store.setSettings({ rate: +e.target.value })} aria-label="語速"/></${Field}>
    <${Field} label="試聽"><div class="row gap wrap">${['teacher', 'kenji', 'ana', 'minjun', 'omar', 'lena'].map(k => html`<button class="btn sm ghost" onClick=${() => voice.speak(k === 'teacher' ? 'Good morning, everyone. Let’s get started.' : `Hi, I’m ${voice.CAST[k].name}. Nice to meet you.`, { who: k })}>${voice.CAST[k].name}</button>`)}</div></${Field}>
    <${Field} label="提示音效"><${Switch} label="提示音效" checked=${st.sound} onChange=${v => { store.setSettings({ sound: v }); setSound(v); if (v) sfx('good'); }}/></${Field}>
  </section>`;
}

function AICard() {
  const st = store.settings();
  const s = ai.aiStatus();
  const text = { ready: '已連上：用你自己的 Claude 帳號出題、對話、批改。', limited: 'Claude 用量暫時到上限，先用內建題庫。', denied: '你沒有允許這個 App 使用 Claude。', off: '這個視窗沒有 Claude（例如直接用瀏覽器打開）。', unknown: '還沒連線。' }[s];
  return html`<section class="card">
    <h2><${Icon} n="users"/> AI 外師</h2>
    <p class=${s === 'ready' ? 'okline' : 'warnline'}>${text}</p>
    ${s !== 'ready' && html`<p class="small mute">外師需要在 Claude 裡打開（claude.ai 或 Claude 桌面版的 Artifact，或從那裡安裝的桌面 App）。第一次出題時 Claude 會問你要不要允許，按允許即可。沒有 Claude 時，Drill、金氏遊戲、朗讀、面試與寫作仍會用內建題庫運作。</p>`}
    ${(s === 'unknown' || s === 'off') && html`<button class="btn sm" onClick=${() => ai.sampler(true).then(() => toast(ai.aiOn() ? '已連上 Claude。' : '這個視窗沒有 Claude。'))}>重新連線</button>`}
    <${Field} label="Drill 出題" hint="進階出題較慢，但句子更道地。"><${Seg} label="出題品質" value=${st.drillTier} onChange=${v => store.setSettings({ drillTier: v })} options=${[['default', '標準'], ['complex', '進階']]}/></${Field}>
    <${Field} label="對話與批改"><${Seg} label="批改品質" value=${st.aiTier} onChange=${v => store.setSettings({ aiTier: v })} options=${[['default', '標準'], ['complex', '進階']]}/></${Field}>
    <${Field} label="課堂上的英文名字" hint="留空就不叫名字。"><input type="text" id="set-nick" value=${st.nick} maxlength="20" onChange=${e => store.setSettings({ nick: e.target.value.trim() })} placeholder="例如 Alex"/></${Field}>
    <${Field} label="目標分數（1–6）" hint="5 ≈ C1、6 ≈ C2。外師批改時會對照這個目標。">
      <${Seg} label="目標分數" value=${st.target} onChange=${v => store.setSettings({ target: v })} options=${[[4, '4'], [4.5, '4.5'], [5, '5'], [5.5, '5.5'], [6, '6']]}/></${Field}>
    <${Field} label="考試日期"><input type="date" id="set-exam" value=${st.examDate} onChange=${e => store.setSettings({ examDate: e.target.value })}/></${Field}>
  </section>`;
}

function DataCard() {
  const [dlg, setDlg] = useState(null);
  const [code, setCode] = useState('');
  const cs = store.cloudStatus;
  async function copy() {
    try { await navigator.clipboard.writeText(store.exportCode()); toast('備份碼已複製。'); }
    catch { setDlg('show'); }
  }
  return html`<section class="card">
    <h2><${Icon} n="stats"/> 紀錄</h2>
    <p class="small">${cs === 'on' ? '已同步到你的 Claude 帳號（只有你看得到）：在 claude.ai、Claude 桌面版和桌面 App 裡都是同一份紀錄。' : cs === 'error' ? '雲端同步暫時失敗，紀錄先存在這台電腦。' : '紀錄存在這台電腦的瀏覽器裡。在 Claude 裡打開時會同步到你的帳號。'}</p>
    <div class="row gap wrap">
      <button class="btn sm" onClick=${copy}><${Icon} n="copy"/> 複製備份碼</button>
      <button class="btn sm" onClick=${() => desk.saveFile('toefl-reaper-desk-backup.json', store.exportCode()).then(r => toast(r === 'ok' ? '已下載備份。' : '這個視窗不能下載，改用複製。'))}><${Icon} n="download"/> 下載備份</button>
      <button class="btn sm ghost" onClick=${() => setDlg('import')}>匯入備份</button>
      <button class="btn sm ghost danger" onClick=${() => setDlg('wipe')}><${Icon} n="trash"/> 清除紀錄</button>
    </div>
    ${dlg === 'show' && html`<${Dialog} title="備份碼" onClose=${() => setDlg(null)}><textarea readonly rows="8" onFocus=${e => e.target.select()}>${store.exportCode()}</textarea><p class="small mute">全選後複製，存在安全的地方。</p></${Dialog}>`}
    ${dlg === 'import' && html`<${Dialog} title="匯入備份" onClose=${() => setDlg(null)}>
      <textarea rows="8" id="import-code" value=${code} onInput=${e => setCode(e.target.value)} placeholder="貼上備份碼"></textarea>
      <p class="small mute">會和現在的紀錄合併，不會刪掉任何一天。</p>
      <button class="btn primary" onClick=${() => { try { store.importCode(code); toast('已匯入。'); setDlg(null); } catch (e) { toast(e.message || '備份碼格式不對。'); } }}>匯入</button></${Dialog}>`}
    ${dlg === 'wipe' && html`<${Dialog} title="清除所有紀錄？" onClose=${() => setDlg(null)}>
      <p>每天的時數、Drill 成績、句型庫、記憶宮殿都會清掉，設定會保留。這個動作不能復原，建議先下載備份。</p>
      <div class="row gap"><button class="btn danger" onClick=${() => { store.wipe(); toast('已清除。'); setDlg(null); }}>清除</button><button class="btn ghost" onClick=${() => setDlg(null)}>取消</button></div></${Dialog}>`}
  </section>`;
}

export function Settings() {
  return html`<div class="settings">
    <header class="page-head"><h1>設定</h1></header>
    <div class="set-grid"><${DesktopCard}/><${DoseCard}/><${DrillCard}/><${VoiceCard}/><${AICard}/><${DataCard}/></div>
  </div>`;
}
