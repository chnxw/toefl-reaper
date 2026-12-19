// Progress: hours against the FSI benchmark, response time against the 3-second rule, accuracy,
// consistency, Kim's game and bedtime recall. Every chart is one series with a hover readout and
// a table view.
import { html, useState } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import { studyDay, addDays, weekday, sec } from '../lib.js';
import { Icon, Seg } from '../ui.js';
import { totalMin } from '../mission.js';

const W = 560, H = 170, PAD = { l: 40, r: 12, t: 14, b: 26 };
const md = d => d.slice(5).replace('-', '/');

/** Hover readout shared by the charts: a hit area per point, a tooltip above it. */
function useHover() {
  const [h, setH] = useState(null);
  return [h, i => setH(i), () => setH(null)];
}
function Tip({ x, y, children }) {
  return html`<div class="tip" style=${`left:${(x / W) * 100}%;top:${(y / H) * 100}%`}>${children}</div>`;
}
function Axis({ ticks, y, fmt }) {
  return ticks.map(v => html`<g><line x1=${PAD.l} x2=${W - PAD.r} y1=${y(v)} y2=${y(v)} class="grid"/><text x=${PAD.l - 6} y=${y(v) + 4} class="tick" text-anchor="end">${fmt(v)}</text></g>`);
}
function XLabels({ data, x, every = 2 }) {
  return data.map((d, i) => (i % every === 0 || i === data.length - 1) && html`<text x=${x(i)} y=${H - 8} class="tick" text-anchor="middle">${md(d.d)}</text>`);
}
function Ref({ y, label }) {
  return html`<g class="ref"><line x1=${PAD.l} x2=${W - PAD.r} y1=${y} y2=${y}/><text x=${W - PAD.r} y=${y - 5} text-anchor="end">${label}</text></g>`;
}

function Bars({ data, fmt, mark, markLabel, unit }) {
  const [h, on, off] = useHover();
  const max = Math.max(mark || 0, ...data.map(d => d.v), 1) * 1.1;
  const bw = (W - PAD.l - PAD.r) / data.length;
  const x = i => PAD.l + bw * i + bw / 2;
  const y = v => PAD.t + (H - PAD.t - PAD.b) * (1 - v / max);
  const ticks = [0, Math.round(max / 2), Math.round(max * 0.95)];
  return html`<div class="chart"><svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${'每日' + unit}>
    <${Axis} ticks=${ticks} y=${y} fmt=${fmt}/>
    ${mark && html`<${Ref} y=${y(mark)} label=${markLabel}/>`}
    ${data.map((d, i) => {
      const top = y(d.v), bh = Math.max(0, y(0) - top), w = Math.max(4, bw - 6);
      return html`<g onMouseEnter=${() => on(i)} onMouseLeave=${off}>
        <rect x=${x(i) - bw / 2} y=${PAD.t} width=${bw} height=${H - PAD.t - PAD.b} fill="transparent"/>
        ${d.v > 0 && html`<path class=${'bar' + (h === i ? ' hot' : '')} d=${`M${x(i) - w / 2},${y(0)}V${top + Math.min(4, bh)}q0,-4 4,-4h${w - 8}q4,0 4,4V${y(0)}z`}/>`}
      </g>`;
    })}
    <line x1=${PAD.l} x2=${W - PAD.r} y1=${y(0)} y2=${y(0)} class="base"/>
    <${XLabels} data=${data} x=${x}/>
  </svg>${h != null && html`<${Tip} x=${x(h)} y=${y(data[h].v)}><b>${fmt(data[h].v)}</b> ${unit}<br/><span>${md(data[h].d)}（${weekday(data[h].d)}）</span></${Tip}>`}</div>`;
}

function Line({ data, min = 0, max: mx, fmt, mark, markLabel, unit }) {
  const [h, on, off] = useHover();
  const pts = data.filter(d => d.v != null);
  const max = mx || Math.max(mark || 0, ...pts.map(d => d.v), 1) * 1.15;
  const step = (W - PAD.l - PAD.r) / Math.max(1, data.length - 1);
  const x = i => PAD.l + step * i;
  const y = v => PAD.t + (H - PAD.t - PAD.b) * (1 - (v - min) / (max - min));
  const path = data.map((d, i) => (d.v == null ? null : [x(i), y(d.v)])).reduce((acc, p, i, a) => {
    if (!p) return acc;
    return acc + (a[i - 1] ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1);
  }, '');
  const ticks = [min, min + (max - min) / 2, max].map(v => Math.round(v * 10) / 10);
  return html`<div class="chart"><svg viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${unit}>
    <${Axis} ticks=${ticks} y=${y} fmt=${fmt}/>
    ${mark != null && html`<${Ref} y=${y(mark)} label=${markLabel}/>`}
    <path d=${path} class="line"/>
    ${data.map((d, i) => d.v != null && html`<circle cx=${x(i)} cy=${y(d.v)} r=${h === i ? 5 : 4} class="dot"/>`)}
    ${h != null && data[h].v != null && html`<line x1=${x(h)} x2=${x(h)} y1=${PAD.t} y2=${H - PAD.b} class="cross"/>`}
    ${data.map((d, i) => html`<rect x=${x(i) - step / 2} y=${PAD.t} width=${step} height=${H - PAD.t - PAD.b} fill="transparent" onMouseEnter=${() => on(i)} onMouseLeave=${off}/>`)}
    <${XLabels} data=${data} x=${x} every=${Math.ceil(data.length / 7)}/>
  </svg>${h != null && data[h].v != null && html`<${Tip} x=${x(h)} y=${y(data[h].v)}><b>${fmt(data[h].v)}</b> ${unit}<br/><span>${md(data[h].d)}（${weekday(data[h].d)}）</span></${Tip}>`}</div>`;
}

function Heat({ days }) {
  const [h, setH] = useState(null);
  const end = studyDay();
  // 12 columns of weeks, Sunday on top; last column holds this week
  const endDow = new Date(end + 'T12:00').getDay();
  const start = addDays(end, -(7 * 11 + endDow));
  const cells = [];
  for (let k = 0; k < 84; k++) {
    const d = addDays(start, k);
    if (d > end) break;
    cells.push({ d, m: Math.round((days[d]?.ms || 0) / 60000), c: Math.floor(k / 7), r: k % 7 });
  }
  const lv = m => (m <= 0 ? 0 : m < 10 ? 1 : m < 25 ? 2 : m < 45 ? 3 : 4);
  const S = 15;
  const hit = h != null ? cells[h] : null;
  return html`<div class="chart heat"><svg viewBox=${`0 0 ${12 * S + 26} ${7 * S + 4}`} role="img" aria-label="12 週練習熱度">
    ${['日', '', '二', '', '四', '', '六'].map((t, r) => t && html`<text x="0" y=${r * S + 12} class="tick">${t}</text>`)}
    ${cells.map((c, i) => html`<rect x=${22 + c.c * S} y=${c.r * S + 2} width=${S - 3} height=${S - 3} rx="3" class=${'hc l' + lv(c.m) + (c.d === end ? ' today' : '')}
      onMouseEnter=${() => setH(i)} onMouseLeave=${() => setH(null)}/>`)}
  </svg>
  <div class="heat-legend small mute">少 ${[0, 1, 2, 3, 4].map(l => html`<i class=${'hc l' + l}></i>`)} 多　${hit ? html`<b class="ink">${md(hit.d)}（${weekday(hit.d)}）${hit.m} 分</b>` : '滑過格子看每天的分鐘'}</div></div>`;
}

function Table({ cols, rows }) {
  return html`<div class="tablewrap"><table><thead><tr>${cols.map(c => html`<th>${c}</th>`)}</tr></thead><tbody>${rows.map(r => html`<tr>${r.map(v => html`<td>${v}</td>`)}</tr>`)}</tbody></table></div>`;
}
function Panel({ title, note, chart, table }) {
  const [t, setT] = useState(false);
  return html`<section class="card panel">
    <div class="row between"><h3>${title}</h3><button class="link small" onClick=${() => setT(!t)}>${t ? '看圖' : '看表格'}</button></div>
    ${note && html`<p class="small mute">${note}</p>`}
    ${t ? table : chart}
  </section>`;
}

export function Stats() {
  const S = store.state(), st = store.settings();
  const [range, setRange] = useState(14);
  const today = studyDay();
  const span = Array.from({ length: range }, (_, i) => addDays(today, i - range + 1));
  const day = d => S.days[d] || {};
  const mins = span.map(d => ({ d, v: Math.round((day(d).ms || 0) / 60000) }));
  const lat = span.map(d => ({ d, v: store.dayMed(d) ? store.dayMed(d) / 1000 : null }));
  const on = span.map(d => ({ d, v: day(d).n ? Math.round(100 * day(d).fast / day(d).n) : null }));
  const kim = span.map(d => ({ d, v: day(d).kimMax ? Math.round(100 * day(d).kim / day(d).kimMax) : null }));
  const night = span.map(d => ({ d, v: day(d).night != null ? day(d).night : null }));
  const hours = S.totalMs / 3600000;
  const goal = 600;
  const allN = Object.values(S.days).reduce((a, L) => a + (L.n || 0), 0);
  const allFast = Object.values(S.days).reduce((a, L) => a + (L.fast || 0), 0);
  const hist = S.hist.slice().reverse().slice(0, 12);
  return html`<div class="stats">
    <header class="page-head row between wrap"><div><h1>戰績</h1><p class="mute">FSI 看的是「時數」和「反應速度」。每天定點，比偶爾衝刺有效。</p></div>
      <${Seg} label="區間" value=${range} onChange=${setRange} options=${[[14, '14 天'], [30, '30 天'], [60, '60 天']]}/></header>
    <div class="tiles">
      <div class="tile"><${Icon} n="flame"/><b>${store.streak()}</b><span>連續天數</span></div>
      <div class="tile"><${Icon} n="clock"/><b>${hours < 10 ? hours.toFixed(1) : Math.round(hours)}</b><span>累計小時</span></div>
      <div class="tile"><${Icon} n="bolt"/><b>${allN ? Math.round(100 * allFast / allN) : 0}%</b><span>累計 3 秒內答對（${allN} 題）</span></div>
      <div class="tile"><${Icon} n="target"/><b>${sec(st.limit)}s</b><span>目前時限${st.autoTempo ? '（連 3 天 90% 會自動加快）' : ''}</span></div>
    </div>
    <section class="card fsi">
      <div class="row between"><h3>FSI 時數對照</h3><span class="small mute">${hours.toFixed(1)} / ${goal} 小時</span></div>
      <div class="meter" role="meter" aria-valuemin="0" aria-valuemax=${goal} aria-valuenow=${hours.toFixed(1)}><i style=${`width:${Math.min(100, (hours / goal) * 100)}%`}></i></div>
      <p class="small mute">FSI 估計，英語母語者學到「工作上流利」：第一類語言（西、法等）約 600–750 小時，中文這類第四類約 2,200 小時。你是反過來學英文，FSI 的課堂時數加上大量自學。這條線只是提醒：反射是靠時數堆出來的，每天 ${totalMin()} 分鐘，一年約 ${Math.round(totalMin() * 365 / 60)} 小時。</p>
    </section>
    <div class="panels">
      <${Panel} title="每天練習分鐘" note=${`虛線是今天的任務份量（${totalMin()} 分）。`}
        chart=${html`<${Bars} data=${mins} fmt=${v => Math.round(v)} unit="分鐘" mark=${totalMin()} markLabel="任務份量"/>`}
        table=${html`<${Table} cols=${['日期', '分鐘']} rows=${mins.slice().reverse().map(m => [m.d, m.v])}/>`}/>
      <${Panel} title="Drill 反應時間（中位數）" note="越低越好。虛線是你的時限，FSI 要求 3 秒內開口。"
        chart=${html`<${Line} data=${lat} fmt=${v => v.toFixed(1)} unit="秒" mark=${st.limit / 1000} markLabel=${`時限 ${sec(st.limit)} 秒`}/>`}
        table=${html`<${Table} cols=${['日期', '中位數（秒）']} rows=${lat.filter(x => x.v != null).reverse().map(m => [m.d, m.v.toFixed(2)])}/>`}/>
      <${Panel} title="3 秒內答對率" note="90% 以上，句型才算進入反射區。"
        chart=${html`<${Line} data=${on} max=${100} fmt=${v => Math.round(v) + '%'} unit="準時答對" mark=${90} markLabel="FSI 標準 90%"/>`}
        table=${html`<${Table} cols=${['日期', '題數', '準時答對']} rows=${on.filter(x => x.v != null).reverse().map(m => [m.d, day(m.d).n, m.v + '%'])}/>`}/>
      <${Panel} title="12 週練習熱度" chart=${html`<${Heat} days=${S.days}/>`}
        table=${html`<${Table} cols=${['日期', '分鐘']} rows=${Object.keys(S.days).sort().reverse().slice(0, 84).map(d => [d, Math.round((S.days[d].ms || 0) / 60000)])}/>`}/>
      <${Panel} title="金氏遊戲（回報細節 %）" note="連兩天 80% 以上會自動升級（多細節、短時間）。"
        chart=${html`<${Line} data=${kim} max=${100} fmt=${v => Math.round(v) + '%'} unit="記住的細節"/>`}
        table=${html`<${Table} cols=${['日期', '分數']} rows=${kim.filter(x => x.v != null).reverse().map(m => [m.d, `${day(m.d).kim}/${day(m.d).kimMax}`])}/>`}/>
      <${Panel} title="睡前回憶（想起來的 %）"
        chart=${html`<${Line} data=${night} max=${100} fmt=${v => Math.round(v) + '%'} unit="想起來"/>`}
        table=${html`<${Table} cols=${['日期', '想起來']} rows=${night.filter(x => x.v != null).reverse().map(m => [m.d, m.v + '%'])}/>`}/>
    </div>
    ${hist.length > 0 && html`<section class="card"><h3>最近的 Drill</h3>
      <${Table} cols=${['日期', '題組', '題數', '答對', '準時', '中位數']} rows=${hist.map(r => [r.d, r.title, r.n, r.ok, r.fast, r.med ? sec(r.med) + 's' : '–'])}/></section>`}
  </div>`;
}
