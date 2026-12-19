// Off-schedule screens: the training ground (any module on its own), the instructor's room,
// the exam playbook, the memory palace and bedtime recall.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as ai from '../ai.js';
import * as voice from '../voice.js';
import * as noise from '../noise.js';
import * as C from '../content.js';
import { go } from '../nav.js';
import { PLAYBOOK, SECTIONS, topicById } from '../playbook.js';
import { todayTopic } from '../mission.js';
import { DRILL_TYPES } from '../ai.js';
import { studyDay, sfx } from '../lib.js';
import { Icon, Seg, Spinner, toast, useKeys } from '../ui.js';
import { DrillRun, PackLoader, TYPE_ZH } from './drill.js';
import { Breathe, Rehearse, KimObserve, KimRecall, ReadAloud, Feynman, PalaceStage, Night } from './stages.js';
import { Coach } from './coach.js';

/** Wraps a module run outside the mission: counts the time, returns to the list. */
function Runner({ title, onBack, children }) {
  const t0 = useRef(Date.now());
  useEffect(() => () => store.addTime(Date.now() - t0.current), []);
  return html`<div class="runner">
    <div class="runner-head"><button class="btn ghost sm" onClick=${onBack}><${Icon} n="back"/> 回訓練場</button><b>${title}</b></div>
    ${children}
  </div>`;
}

/* ======================= Training ground ======================= */
const TYPE_DESC = {
  sub: '句型不變，每次換掉一個位置（主詞、時間、受詞…），動詞和代名詞跟著變。',
  tra: '把一句話換成另一種結構：被動、間接問句、倒裝、條件句、詞性變化。',
  res: '外師下指令或發問，你立刻回應：Tell me… / Ask me… / 二選一。',
  exp: '從短句開始，一次加一塊，句子越長越豐富，練學術寫作的骨架。',
};
function AIDrillForm({ onGo }) {
  const [type, setType] = useState('tra');
  const [focus, setFocus] = useState('');
  return html`<form class="card aiform" onSubmit=${e => { e.preventDefault(); if (focus.trim()) onGo({ type, focus: focus.trim() }); }}>
    <p class="eyebrow"><${Icon} n="spark"/> 請外師出一組新的 Drill</p>
    <${Seg} label="類型" value=${type} onChange=${setType} options=${Object.entries(DRILL_TYPES).map(([k, v]) => [k, `${v.zh} ${v.en}`])}/>
    <p class="small mute">${TYPE_DESC[type]}</p>
    <div class="row gap"><input class="grow" type="text" id="ai-focus" value=${focus} onInput=${e => setFocus(e.target.value)}
      placeholder="想練什麼？例如：would rather、間接問句、Email 的請求句、表達讓步 although/even though"/>
      <button class="btn primary" disabled=${!focus.trim() || !ai.aiOn()}>出題</button></div>
    ${!ai.aiOn() && html`<p class="small warnline">需要 Claude 才能出新題。</p>`}
  </form>`;
}

const MODULES = [
  { id: 'breath', icon: 'square', name: '箱式呼吸', sub: '海豹 1・4-4-4-4' },
  { id: 'rehearse', icon: 'eye', name: '神經預演', sub: '海豹 4・今天的訓練' },
  { id: 'exam', icon: 'target', name: '考場預演', sub: '海豹 4・考試當天流程' },
  { id: 'kim', icon: 'grid', name: '金氏遊戲', sub: '海豹 3・觀察→干擾→回報' },
  { id: 'read', icon: 'book', name: '朗讀＋跟讀', sub: 'FSI・Listen and Repeat' },
  { id: 'feynman', icon: 'mic', name: '回講', sub: '海豹 6・費曼技巧' },
  { id: 'noise', icon: 'wave', name: '噪音試聽', sub: '海豹 2・壓力接種三階段' },
];

export function Train({ params }) {
  const [run, setRun] = useState(null); // {kind, ...}
  useEffect(() => {
    if (params?.pack) setRun({ kind: 'pack', id: params.pack });
    else if (params?.run) setRun({ kind: params.run, topic: params.topic });
  }, [params]);
  const back = () => { setRun(null); voice.hush(); noise.stop(); };
  const doneBack = msg => { sfx('chime'); if (msg) toast(msg); back(); };
  const weak = C.weakPack();
  const topic = todayTopic();

  if (run) {
    if (run.kind === 'pack' || run.kind === 'weak' || run.kind === 'ai') {
      const found = C.PACKS.find(p => p.id === run.id) || store.state().packs.find(p => p.id === run.id);
      const get = run.kind === 'ai' ? () => C.aiPack({ type: run.type, focus: run.focus, src: {} })
        : run.kind === 'weak' ? () => Promise.resolve(C.weakPack())
        : () => (found ? Promise.resolve(C.readyPack(found)) : Promise.reject({ code: 'missing' }));
      return html`<${Runner} title="Pattern Drill" onBack=${back}>
        <${PackLoader} get=${get}>${(pack, err) => (pack ? html`<${DrillRun} pack=${pack} onQuit=${back} onDone=${() => doneBack('這組練完了。')}/>`
          : html`<div class="card"><p>${err && err.code !== 'missing' ? ai.errText(err) : '找不到這組題目。'}</p><button class="btn" onClick=${back}>回訓練場</button></div>`)}</${PackLoader}>
      </${Runner}>`;
    }
    const body = {
      breath: () => html`<${Breathe} onDone=${() => doneBack('呼吸完成。')}/>`,
      rehearse: () => html`<${Rehearse} topic=${topic} minutes=${2} onDone=${() => doneBack()}/>`,
      exam: () => html`<${Rehearse} exam minutes=${3} onDone=${() => doneBack('考場預演完成。')}/>`,
      kim: () => html`<${KimFlow} onDone=${() => doneBack()}/>`,
      read: () => html`<${ReadAloud} minutes=${8} onDone=${() => doneBack('朗讀完成。')}/>`,
      feynman: () => html`<${Feynman} topic=${run.topic || topic} onDone=${() => doneBack()}/>`,
      noise: () => html`<${NoiseLab}/>`,
    }[run.kind];
    return html`<${Runner} title=${MODULES.find(m => m.id === run.kind)?.name || ''} onBack=${back}>${body ? body() : null}</${Runner}>`;
  }

  const groups = ['sub', 'tra', 'res', 'exp'].map(t => [t, C.PACKS.filter(p => p.type === t)]);
  const cached = store.state().packs.slice().reverse().slice(0, 6);
  return html`<div class="train">
    <header class="page-head"><h1>訓練場</h1><p class="mute">不在任務時間也能單獨練任何一項。時間會算進今天。</p></header>
    <div class="modgrid">${MODULES.map(m => html`<button class="mod" onClick=${() => setRun({ kind: m.id })}><${Icon} n=${m.icon} size="26"/><b>${m.name}</b><small>${m.sub}</small></button>`)}</div>
    <h2 class="sec-title">Pattern Drill（FSI 句型操練）</h2>
    ${weak && html`<button class="card review" onClick=${() => setRun({ kind: 'weak' })}><${Icon} n="refresh"/><div><b>複習：之前答錯或太慢的 ${weak.items.length} 句</b><p class="small mute">間隔複習：隔天再練，才會變成反射。</p></div></button>`}
    <${AIDrillForm} onGo=${x => setRun({ kind: 'ai', ...x })}/>
    ${cached.length > 0 && html`<div class="packrow"><p class="eyebrow">外師最近出的題</p>${cached.map(p => html`<button class="pack" onClick=${() => setRun({ kind: 'pack', id: p.id })}><span class="tag">${TYPE_ZH[p.type]}</span><b>${p.title}</b><small>${p.pattern}</small></button>`)}</div>`}
    ${groups.map(([t, ps]) => html`<div class="packrow">
      <p class="eyebrow">${TYPE_ZH[t]}・${DRILL_TYPES[t].en}<span class="mute">　${TYPE_DESC[t]}</span></p>
      ${ps.map(p => html`<button class="pack" onClick=${() => setRun({ kind: 'pack', id: p.id })}><b>${p.title}</b><small>${p.pattern}</small></button>`)}
    </div>`)}
    <${PatternBook}/>
  </div>`;
}

function KimFlow({ onDone }) {
  const [step, setStep] = useState(0);
  return step === 0 ? html`<${KimObserve} standalone onDone=${() => setStep(1)}/>` : html`<${KimRecall} standalone onDone=${onDone}/>`;
}

function NoiseLab() {
  const st = store.settings();
  const [n, setN] = useState(noise.playing() || 0);
  useEffect(() => () => noise.stop(), []);
  return html`<section class="stage-copy wide">
    <h2>噪音訓練（壓力接種）</h2>
    <p>考場裡別人同時在講口說。分三階段把噪音加進 Drill：先在安靜中練熟，再加雨聲，再加人聲，最後是咖啡館。每一階段 90% 以上 3 秒內答對，才往下一階段。</p>
    <div class="noise-list">${noise.STAGES.map((s, i) => html`<button class=${'card mod' + (n === i ? ' on' : '')} onClick=${() => { setN(i); if (i) noise.play(i, st.noiseVol); else noise.stop(); store.setSettings({ noise: i }); }}>
      <b>${s.name}</b><small>${s.desc || ''}</small></button>`)}</div>
    <label class="row gap">音量<input type="range" min="0" max="1" step="0.05" value=${st.noiseVol} onInput=${e => { noise.setVolume(+e.target.value); store.setSettings({ noiseVol: +e.target.value }); }}/></label>
    <p class="small mute">選好的階段會用在之後每一次 Drill。</p>
  </section>`;
}

function PatternBook() {
  const S = store.state();
  const pats = S.pats.slice().reverse();
  if (!pats.length) return null;
  return html`<div class="card patbook"><p class="eyebrow">我的句型庫（外師回饋裡要你練的）</p>
    <ul class="pats">${pats.slice(0, 30).map(p => html`<li><b>${p.p}</b><span>${p.ex}</span><button class="iconbtn sm" aria-label="唸出來" onClick=${() => voice.speak(p.ex || p.p)}><${Icon} n="speak"/></button></li>`)}</ul></div>`;
}

/* ======================= Instructor's room ======================= */
export function CoachRoom({ params }) {
  const [k, setK] = useState(0);
  const t0 = useRef(Date.now());
  useEffect(() => () => store.addTime(Date.now() - t0.current), []);
  const st = store.settings();
  return html`<div class="coachroom">
    <header class="page-head"><h1>外師課</h1>
      <p class="mute">FSI 的課是 1 位外師帶 6 位學員。這裡由 Claude 扮演 Ms. Hart 和 5 位同學（Kenji、Ana、Min-jun、Omar、Lena），你是第 6 位。${ai.aiOn() ? '' : ' 目前沒有連上 Claude：面試和寫作仍可練，但不會有外師評分。'}</p></header>
    <${Coach} key=${k} topic=${todayTopic()} minutes=${st.plan.coach || 10} mode=${params?.mode} onDone=${() => { sfx('chime'); toast('下課。回饋裡的句型已加入你的句型庫。'); setK(x => x + 1); }}/>
  </div>`;
}

/* ======================= Playbook ======================= */
export function Playbook({ params }) {
  const [id, setId] = useState(params?.id || todayTopic());
  const t = topicById(id);
  const isToday = todayTopic() === t.id;
  return html`<div class="playbook">
    <nav class="pb-list" aria-label="題型">
      ${Object.entries(SECTIONS).map(([sk, sn]) => html`<div><p class="eyebrow">${sn}</p>
        ${PLAYBOOK.filter(p => p.sec === sk).map(p => html`<button class=${'pb-item' + (p.id === id ? ' on' : '')} onClick=${() => setId(p.id)}>${p.zh}<small>${p.en}</small></button>`)}</div>`)}
    </nav>
    <article class="pb-body">
      <p class="eyebrow">${SECTIONS[t.sec]}${isToday ? '・今天的考點' : ''}</p>
      <h1>${t.zh} <small>${t.en}</small></h1>
      <p class="lead">${t.what}</p>
      <h3>作答流程</h3><ol class="how">${t.how.map(x => html`<li>${x}</li>`)}</ol>
      <h3>陷阱</h3><ul class="traps">${t.traps.map(x => html`<li>${x}</li>`)}</ul>
      <div class="card ifthen-card"><p class="eyebrow">如果……就……（神經預演用）</p><p>如果<b>${t.ob}</b>，就<b>${t.fix}</b></p></div>
      <h3>練到變反射</h3>
      <div class="row gap wrap">
        ${t.drill.map(pid => { const p = C.PACKS.find(x => x.id === pid); return p && html`<button class="btn" onClick=${() => go('train', { pack: pid })}><${Icon} n="bolt"/> ${p.title}</button>`; })}
        <button class="btn" onClick=${() => go('coach', { mode: t.coach })}><${Icon} n="users"/> 外師課</button>
        <button class="btn" onClick=${() => go('train', { run: 'feynman', topic: t.id })}><${Icon} n="mic"/> 回講這一招</button>
        ${!isToday && html`<button class="btn ghost" onClick=${() => { store.setTopic(t.id); toast(`今天的考點改成「${t.zh}」`); }}>設成今天的考點</button>`}
      </div>
      <p class="small mute src">題型依 2026 年 1 月 21 日起的新制整理；題數與時間各家說法不一，以 <a href="https://www.ets.org/toefl/ibt/about/content/" target="_blank" rel="noopener">ETS 官網</a>為準。</p>
    </article>
  </div>`;
}

/* ======================= Memory palace ======================= */
export function Palace() {
  const st = store.settings();
  const S = store.state();
  const [mode, setMode] = useState('today');
  const [loci, setLoci] = useState(st.loci.slice());
  const days = Object.keys(S.palace).sort().reverse();
  const [walkDay, setWalkDay] = useState(null);
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState(false);
  const list = walkDay ? S.palace[walkDay] || [] : [];
  useKeys({ ' ': () => { if (!walkDay) return; if (!shown) setShown(true); else if (step + 1 < list.length) { setStep(step + 1); setShown(false); } else setWalkDay(null); } }, [walkDay, step, shown]);
  if (walkDay) return html`<section class="walk center">
    <p class="eyebrow">${walkDay}・${step + 1}/${list.length}</p><h2 class="locus">${list[step].locus}</h2>
    ${shown ? html`<p class="item">${list[step].item}</p><p class="mute">${list[step].image}</p>` : html`<p class="mute">走到這裡，你放了什麼？</p>`}
    <div class="row gap center"><button class="btn primary" onClick=${() => (shown ? (step + 1 < list.length ? (setStep(step + 1), setShown(false)) : setWalkDay(null)) : setShown(true))}>${shown ? (step + 1 < list.length ? '下一站' : '走完了') : '揭曉'}</button>
      <button class="btn ghost" onClick=${() => setWalkDay(null)}>離開</button></div>
  </section>`;
  return html`<div class="palace">
    <header class="page-head"><h1>記憶宮殿</h1><p class="mute">用你家的路線當作記憶的架子。每天把幾個句型放進固定的位置，睡前沿著路線走一遍。</p>
      <${Seg} label="檢視" value=${mode} onChange=${setMode} options=${[['today', '今天'], ['past', '走舊的宮殿'], ['route', '我的路線']]}/></header>
    ${mode === 'today' && html`<${PalaceStage} onDone=${() => { sfx('win'); toast('宮殿走完了。'); }}/>`}
    ${mode === 'past' && (days.length ? html`<ul class="daylist">${days.map(d => html`<li><button class="card" onClick=${() => { setWalkDay(d); setStep(0); setShown(false); }}><b>${d}</b><span>${S.palace[d].length} 站：${S.palace[d].map(x => x.item).join('・').slice(0, 80)}</span></button></li>`)}</ul>`
      : html`<p class="mute">還沒有宮殿。做完今天的 Drill 之後就會有東西可以放。</p>`)}
    ${mode === 'route' && html`<div class="card route">
      <p>照你真的會走的順序寫下 10 個位置（從大門開始）。順序固定，之後每天都用同一條路。</p>
      <ol>${loci.map((l, i) => html`<li><input type="text" id=${'locus-' + i} value=${l} onInput=${e => setLoci(ls => ls.map((x, k) => (k === i ? e.target.value : x)))}/></li>`)}</ol>
      <label class="row gap">每天放幾站<${Seg} label="每天放幾站" value=${st.palaceN} onChange=${v => store.setSettings({ palaceN: v })} options=${[[3, '3'], [5, '5'], [7, '7']]}/></label>
      <button class="btn primary" onClick=${() => { store.setSettings({ loci: loci.map(x => x.trim()).filter(Boolean) }); toast('路線已儲存。'); }}>儲存路線</button>
    </div>`}
  </div>`;
}

/* ======================= Bedtime ======================= */
export function NightScreen() {
  return html`<div class="night-screen"><${Night} onDone=${() => go('mission')}/></div>`;
}
