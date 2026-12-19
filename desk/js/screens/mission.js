// Today: the fixed-time mission. The timeline, and the session that runs it stage by stage.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as ai from '../ai.js';
import * as C from '../content.js';
import * as desk from '../desk.js';
import { go } from '../nav.js';
import { PLAYBOOK, SECTIONS, topicById } from '../playbook.js';
import { STAGES, NIGHT, PRESETS, todayStages, totalMin, todayTopic } from '../mission.js';
import { studyDay, weekday, toMin, hm, mmss, sec, median, sfx } from '../lib.js';
import { Icon, Kbd, Seg, Mascot, toast, useKeys, useTick } from '../ui.js';
import { DrillRun, PackLoader } from './drill.js';
import { Breathe, Rehearse, KimObserve, KimRecall, ReadAloud, Feynman, PalaceStage } from './stages.js';
import { Coach } from './coach.js';

/* ---------------- the drill stage: today's AI pack, then built-in packs, then review ---------------- */
function Next({ fn }) { useEffect(() => { fn(); }, []); return null; }
function DrillStage({ topic, minutes, onDone }) {
  const deadline = useRef(Date.now() + minutes * 60000).current;
  const sources = useRef([
    () => (ai.aiOn() ? C.todayAIPack(topic) : Promise.reject({ code: 'unavailable' })),
    ...C.topicPacks(topic).map(p => () => Promise.resolve(C.readyPack(p))),
    () => Promise.resolve(C.weakPack()),
    ...C.PACKS.filter(p => !topicById(topic).drill.includes(p.id)).sort(() => Math.random() - 0.5).slice(0, 4).map(p => () => Promise.resolve(C.readyPack(p))),
  ]).current;
  const [i, setI] = useState(0);
  const [sets, setSets] = useState(0);
  const next = () => {
    if (i + 1 >= sources.length || Date.now() >= deadline) return onDone({ sets });
    setI(i + 1);
  };
  return html`<div class="drill-stage">
    <div class="row between small mute stage-note"><span>Drill 時間到 ${mmss(Math.max(0, deadline - Date.now()))} 前，會一組接一組練。</span>
      ${sets > 0 && html`<button class="link" onClick=${() => onDone({ sets })}>提早結束 Drill</button>`}</div>
    <${PackLoader} key=${i} get=${sources[i]}>${(pack, err) => {
      if (err && i === 0 && err.code !== 'unavailable') toast(ai.errText(err) + '（先用內建題庫）');
      if (!pack || !pack.items?.length) return html`<${Next} fn=${next}/>`;
      return html`<${DrillRun} pack=${pack} compact deadline=${deadline}
        onDone=${() => { setSets(n => n + 1); sfx('chime'); next(); }}/>`;
    }}</${PackLoader}>
  </div>`;
}

/* ---------------- the session ---------------- */
function Session({ from, onExit }) {
  const topic = todayTopic();
  const list = todayStages();
  const startAt = Math.max(0, list.findIndex(s => s.id === from));
  const [idx, setIdx] = useState(startAt);
  const [skipped, setSkipped] = useState({});
  const [end, setEnd] = useState(false);
  const t0 = useRef(Date.now());
  const stage = list[idx];
  useTick(1000);
  useEffect(() => { t0.current = Date.now(); }, [idx]);
  const ended = useRef(false);
  useEffect(() => () => { if (!ended.current) store.addTime(Date.now() - t0.current); }, []);

  function advance(markDone) {
    const ms = Date.now() - t0.current;
    if (markDone) store.markStage(stage.id, ms); else store.addTime(ms);
    if (!markDone) setSkipped(s => ({ ...s, [stage.id]: 1 }));
    // the next stage still to do, after this one
    const done = store.peekDay().done || {};
    const n = list.findIndex((s, k) => k > idx && !done[s.id]);
    t0.current = Date.now();
    if (n < 0) { ended.current = true; store.markStage('all', 0); sfx('win'); setEnd(true); return; }
    setIdx(n);
  }
  const done = () => advance(true);
  const skip = () => advance(false);

  if (end) return html`<${Finished} onExit=${onExit}/>`;
  const el = Date.now() - t0.current, plan = stage.min * 60000;
  const props = { onDone: done, onSkip: skip, topic, minutes: stage.min };
  const body = {
    breath: () => html`<${Breathe} cycles=${Math.max(4, Math.round(stage.min * 60 / 16))} onDone=${done} onSkip=${skip}/>`,
    rehearse: () => html`<${Rehearse} ...${props}/>`,
    kim: () => html`<${KimObserve} onDone=${done} onSkip=${skip}/>`,
    drill: () => html`<${DrillStage} topic=${topic} minutes=${stage.min} onDone=${done}/>`,
    kimrecall: () => html`<${KimRecall} onDone=${done} onSkip=${skip}/>`,
    read: () => html`<${ReadAloud} minutes=${stage.min} onDone=${done} onSkip=${skip}/>`,
    coach: () => html`<${Coach} topic=${topic} minutes=${stage.min} onDone=${done} onSkip=${skip}/>`,
    feynman: () => html`<${Feynman} topic=${topic} onDone=${done} onSkip=${skip}/>`,
    palace: () => html`<${PalaceStage} onDone=${done} onSkip=${skip}/>`,
  }[stage.id];
  const doneMap = store.peekDay().done || {};
  return html`<div class="session">
    <header class="strip">
      <ol class="chips">${list.map((s, k) => html`<li class=${(k === idx ? 'cur ' : '') + (doneMap[s.id] ? 'done ' : '') + (skipped[s.id] ? 'skip' : '')} title=${`${s.name}・${s.min} 分`}>
        <${Icon} n=${doneMap[s.id] ? 'check' : s.icon}/><span>${s.name}</span></li>`)}</ol>
      <div class="strip-r">
        <span class=${'timer' + (el > plan ? ' over' : '')}><${Icon} n="clock"/> ${mmss(el)} / ${stage.min}:00</span>
        <button class="btn ghost sm" onClick=${skip} title="跳過這一關（不算完成）">跳過 <${Icon} n="skip"/></button>
        <button class="btn ghost sm" onClick=${onExit}>暫停任務</button>
      </div>
    </header>
    <div class="stage-head"><p class="eyebrow">${stage.method}</p><h1>${stage.name}</h1><p class="mute">${stage.why}</p></div>
    <div class="stage-body" key=${stage.id}>${body()}</div>
  </div>`;
}

function Finished({ onExit }) {
  const L = store.peekDay(), st = store.settings();
  const lat = L.l?.length ? sec(median(L.l)) : '–';
  return html`<section class="finished">
    <${Mascot} mood="happy" size=${120}/>
    <h1>今日任務完成</h1>
    <div class="bigstats">
      <div><b>${Math.round(L.ms / 60000)}</b><span>分鐘</span></div>
      <div><b>${L.n ? Math.round(100 * L.fast / L.n) : 0}%</b><span>3 秒內答對</span></div>
      <div><b>${lat}s</b><span>反應中位數</span></div>
      <div><b>${store.streak()}</b><span>連續天數</span></div>
    </div>
    <p>最後一步在晚上：<b>${st.nightAt}</b> 做 3 分鐘睡前回憶，然後放下螢幕直接睡。睡眠會把今天練的東西搬進長期記憶。</p>
    <div class="row gap center"><button class="btn primary" onClick=${() => go('night')}><${Icon} n="moon"/> 現在就做睡前回憶</button><button class="btn" onClick=${() => go('stats')}>看戰績</button><button class="btn ghost" onClick=${onExit}>回首頁</button></div>
  </section>`;
}

/* ---------------- Today ---------------- */
function until(t) {
  const now = toMin(hm()), m = toMin(t);
  const d = m - now;
  if (d > 0) return d >= 60 ? `${Math.floor(d / 60)} 小時 ${d % 60} 分後` : `${d} 分後`;
  return d > -180 ? '現在' : '明天';
}
function TopicCard({ topic }) {
  const t = topicById(topic);
  const [open, setOpen] = useState(false);
  return html`<div class="card topic">
    <div class="row between"><p class="eyebrow">今天的考點・${SECTIONS[t.sec]}</p><button class="link" onClick=${() => setOpen(!open)}>${open ? '收起' : '換一個'}</button></div>
    <h2>${t.zh} <small>${t.en}</small></h2>
    <p class="mute">${t.what}</p>
    <p class="small">Drill、外師課和回講今天都會圍繞這個考點。</p>
    ${open && html`<div class="topic-pick">${PLAYBOOK.map(p => html`<button class=${'chip' + (p.id === t.id ? ' on' : '')} onClick=${() => { store.setTopic(p.id); setOpen(false); }}>${p.zh}</button>`)}</div>`}
  </div>`;
}

export function Mission({ params }) {
  const st = store.settings();
  const [run, setRun] = useState(params?.start ? 'auto' : null);
  useEffect(() => { if (params?.start) setRun('auto'); }, [params]);
  useTick(30000);
  const L = store.peekDay();
  const list = todayStages();
  const done = L.done || {};
  const next = list.find(s => !done[s.id]);
  const topic = todayTopic();
  function start(from) {
    store.setTopic(topic);
    ai.sampler().then(() => C.prefetch(topic));
    setRun(from || next?.id || list[0].id);
  }
  useEffect(() => { if (run === 'auto') start(); }, [run]);
  useKeys({ Enter: () => { if (!run) start(); } }, [run]);
  if (run && run !== 'auto') return html`<${Session} from=${run} onExit=${() => setRun(null)}/>`;
  const due = desk.dueNow();
  const allDone = !next || done.all;
  return html`<div class="today">
    <header class="today-head">
      <div>
        <p class="eyebrow">${studyDay()}（${weekday()}）・連續 ${store.streak()} 天</p>
        <h1>${allDone ? '今天的任務完成了' : done.breath ? '繼續今天的任務' : '今日定點任務'}</h1>
        <p class="mute">每天 <b>${st.missionAt}</b>，約 <b>${totalMin()}</b> 分鐘・睡前回憶 <b>${st.nightAt}</b>${!allDone ? `・距離任務 ${until(st.missionAt)}` : ''}</p>
      </div>
      <div class="cta">
        ${allDone ? html`<button class="btn primary big" onClick=${() => go('night')}><${Icon} n="moon"/> 睡前回憶 ${st.nightAt}</button>`
          : html`<button class="btn primary big" onClick=${() => start()}><${Icon} n="play"/> ${done.breath || Object.keys(done).length ? '繼續：' + next.name : '開始今日任務'} <${Kbd} k="Enter"/></button>`}
        ${due?.kind === 'mission' && !allDone && html`<p class="due">${due.soon ? '快到了，先倒杯水、把手機放遠。' : due.late ? '已經晚了，就算只做 Drill 也好。' : '時間到了。'}</p>`}
      </div>
    </header>
    <div class="today-grid">
      <ol class="timeline">${list.map(s => html`<li class=${(done[s.id] ? 'done' : '') + (next?.id === s.id && !done.all ? ' next' : '')}>
        <button class="tl" onClick=${() => start(s.id)} title="從這一關開始">
          <span class="tl-ic"><${Icon} n=${done[s.id] ? 'check' : s.icon}/></span>
          <span class="tl-main"><b>${s.name}</b><small>${s.method}</small><span class="mute small">${s.why}</span></span>
          <span class="tl-min">${s.min} 分</span>
        </button></li>`)}
        <li class=${'night-item' + (done.night ? ' done' : '')}><button class="tl" onClick=${() => go('night')}>
          <span class="tl-ic"><${Icon} n=${done.night ? 'check' : 'moon'}/></span>
          <span class="tl-main"><b>${NIGHT.name}</b><small>${NIGHT.method}・${st.nightAt}</small><span class="mute small">${NIGHT.why}</span></span>
          <span class="tl-min">3 分</span></button></li>
      </ol>
      <aside class="today-side">
        <${TopicCard} topic=${topic}/>
        <div class="card">
          <p class="eyebrow">今天的份量</p>
          <${Seg} label="份量" value=${Object.entries(PRESETS).find(([, p]) => JSON.stringify(p.plan) === JSON.stringify(st.plan))?.[0] || 'custom'}
            onChange=${v => store.setSettings({ preset: v, plan: { ...PRESETS[v].plan } })}
            options=${Object.entries(PRESETS).map(([k, p]) => [k, `${p.name} ${Object.values(p.plan).reduce((a, b) => a + b, 0) + (p.plan.kim ? 2 : 0)} 分`])}/>
          <p class="small mute">每一關的分鐘數可以在「設定」調整。</p>
        </div>
        <div class="card stats-mini">
          <div><b>${L.n || 0}</b><span>今天 Drill 題數</span></div>
          <div><b>${L.n ? Math.round(100 * L.fast / L.n) : 0}%</b><span>3 秒內答對</span></div>
          <div><b>${Math.round((L.ms || 0) / 60000)}</b><span>今天分鐘</span></div>
          <div><b>${sec(st.limit)}s</b><span>目前時限</span></div>
        </div>
        ${!ai.aiOn() && ai.aiStatus() !== 'unknown' && html`<div class="card warn"><p><b>AI 外師未連上。</b>Drill、金氏遊戲、朗讀都會改用內建題庫；外師對話需要 Claude。</p><button class="link" onClick=${() => go('setup')}>怎麼開啟？</button></div>`}
      </aside>
    </div>
  </div>`;
}

export { STAGES };
