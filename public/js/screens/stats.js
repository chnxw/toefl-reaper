// Progress: streak, XP, heatmap, per-module counts, the next 7 days of reviews, leeches and game records.
import { html, useState, useEffect } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as data from '../data.js';
import { go } from '../nav.js';
import { Icon, MOD_META, Sheet } from '../ui.js';
import { Heatmap } from './home.js';
import { Detail } from './study.js';
import { GAMES } from './games.js';
import { studyDay, addDays, dayDiff, HOUR, DAY } from '../lib.js';
import { LEARN, REVIEW, RELEARN } from '../fsrs.js';

function forecast(days = 7) {
  const S = store.state();
  const end0 = new Date(studyDay() + 'T00:00').getTime() + DAY + 4 * HOUR; // next 4am
  const out = Array(days).fill(0);
  for (const a of Object.values(S.cards)) {
    const st = a[6];
    if (st !== LEARN && st !== REVIEW && st !== RELEARN) continue;
    const i = a[2] < end0 ? 0 : Math.floor((a[2] - end0) / DAY) + 1;
    if (i < days) out[i]++;
  }
  return out;
}

function accuracy(days) {
  const S = store.state();
  let n = 0, c = 0, d = studyDay();
  for (let i = 0; i < days; i++, d = addDays(d, -1)) { const l = S.log[d]; if (l) { n += l.n; c += l.c; } }
  return { n, pct: n ? Math.round(c / n * 100) : 0 };
}

export function Stats() {
  const S = store.state();
  const [sel, setSel] = useState(null);
  const [leech, setLeech] = useState([]);
  const fc = forecast();
  const max = Math.max(1, ...fc);
  const a7 = accuracy(7), a30 = accuracy(30);
  const st = store.streak();
  const activeDays = Object.values(S.log).filter(l => l.n > 0 || l.g > 0).length;
  const exam = S.settings.examDate ? dayDiff(studyDay(), S.settings.examDate) : null;
  const mods = store.MODS.map(m => ({ m, ...store.modStats(m) }));
  useEffect(() => {
    let alive = true;
    (async () => {
      const ids = store.leeches(10);
      const rows = [];
      for (const id of ids) {
        const x = await data.resolve(id);
        if (!x) continue;
        const label = id[0] === 'w' ? x.w : id[0] === 'p' ? x.p : (x.q || x.s.map(p => typeof p === 'string' ? p : p.u).join(''));
        rows.push({ id, x, label, lapses: S.cards[id][5] });
      }
      if (alive) setLeech(rows);
    })();
    return () => { alive = false; };
  }, []);
  const days = ['今天', '明天', ...Array.from({ length: 5 }, (_, i) => { const d = new Date(addDays(studyDay(), i + 2) + 'T12:00'); return '週' + '日一二三四五六'[d.getDay()]; })];
  return html`<main class="screen">
    <div class="topbar"><div class="title">戰績</div>${exam !== null && exam >= 0 && html`<span class="chip hot">考試倒數 ${exam} 天</span>`}</div>
    <div class="kpis">
      <div class="kpi"><b style="color:var(--blood)">${st}</b><span>連續天數</span></div>
      <div class="kpi"><b>${S.xp.toLocaleString()}</b><span>總 XP</span></div>
      <div class="kpi"><b>${activeDays}</b><span>出席天數</span></div>
    </div>
    <div class="kpis" style="margin-top:10px">
      <div class="kpi"><b>${a7.pct}%</b><span>7 天答對率</span></div>
      <div class="kpi"><b>${a30.pct}%</b><span>30 天答對率</span></div>
      <div class="kpi"><b>${a30.n}</b><span>30 天作答</span></div>
    </div>

    <div class="section"><h3>收割紀錄 · 最近半年</h3><div class="card"><${Heatmap} weeks=${26}/></div></div>

    <div class="section"><h3>未來 7 天要複習</h3><div class="card">
      <div class="forecast">${fc.map((n, i) => html`<div><span>${n}</span><i style=${`height:${n / max * 80}%`}></i><span>${days[i]}</span></div>`)}</div>
    </div></div>

    <div class="section"><h3>四大修練</h3><div class="list">
      ${mods.map(s => { const M = MOD_META[s.m]; return html`<button class="li" style=${`--c:${M.c}`} onClick=${() => go({ s: 'module', mod: s.m })}>
        <span class="iconbtn" style=${`color:${M.c};border:0;background:color-mix(in srgb, ${M.c} 18%, var(--card))`}><${Icon} n=${M.icon}/></span>
        <div class="grow"><b>${M.name}</b><p>學過 ${s.seen} · 熟練 ${s.mature} · 斬掉 ${s.killed} · 學習中 ${s.learning}</p></div>
        <b style=${`color:${M.c}`}>${s.due}</b></button>`; })}
    </div>
    <p class="small mute" style="margin-top:8px">「熟練」＝記憶穩定度超過 21 天。真正的 C2 是熟練加斬掉的總和，不是你看過幾張。</p></div>

    <div class="section"><h3>頑固分子 · 你最常忘的</h3>
      ${leech.length ? html`<div class="list">${leech.map(r => html`<button class="li" onClick=${() => setSel(r)}>
          <div class="grow"><b class=${r.id[0] === 'w' || r.id[0] === 'p' ? 'serif' : ''} style="font-size:16px">${r.label.length > 70 ? r.label.slice(0, 68) + '…' : r.label}</b><p>${MOD_META[r.id[0]].name}</p></div>
          <span class="tag" style="color:var(--bad)">忘 ${r.lapses} 次</span></button>`)}</div>
        <button class="btn block" style="margin-top:10px" onClick=${() => go({ s: 'game', id: 'boss' })}><${Icon} n="crown"/> 把它們召喚成魔王</button>`
        : html`<div class="card mute small">還沒有忘過兩次以上的卡。暫時。</div>`}
    </div>

    <div class="section"><h3>遊戲紀錄</h3><div class="card">
      ${GAMES.map(g => html`<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="grow">${g.name}</span><b>${S.best[g.id] ? `${S.best[g.id]} ${g.unit}` : '—'}</b></div>`)}
    </div></div>

    ${sel && html`<${Sheet} onClose=${() => setSel(null)}>
      ${sel.id[0] === 'w' || sel.id[0] === 'p' ? html`<${Detail} id=${sel.id} x=${sel.x}/>`
        : html`<div><p class="qtext">${sel.label}</p>
          <div class="explain">${sel.x.t === 'err' ? html`應改為 <b>${sel.x.fix}</b>。` : html`答案：<b>${sel.x.o[sel.x.a]}</b>。`}<p style="margin-top:6px">${sel.x.x}</p></div></div>`}
      <button class="btn block" style="margin-top:14px" onClick=${() => setSel(null)}>關閉</button>
    </${Sheet}>`}
  </main>`;
}
