import { html, useState } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import { go } from '../nav.js';
import { Icon, Mascot, Ring, MOD_META } from '../ui.js';
import { studyDay, addDays, dayDiff } from '../lib.js';
import { notifyState } from '../remind.js';

export function Heatmap({ weeks = 16 }) {
  const S = store.state();
  const today = studyDay();
  const dow = (new Date(today + 'T12:00').getDay() + 6) % 7; // Monday = 0
  const start = addDays(today, -(weeks - 1) * 7 - dow);
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i);
    if (d > today) { cells.push(html`<i style="visibility:hidden"></i>`); continue; }
    const l = S.log[d], x = l ? l.x : 0;
    const lv = x === 0 ? '' : x < 100 ? 'l1' : x < 250 ? 'l2' : x < 500 ? 'l3' : 'l4';
    cells.push(html`<i class=${lv + (d === today ? ' today' : '')} title=${`${d}: ${x} XP`}></i>`);
  }
  return html`<div class="heat" style=${`grid-template-columns:repeat(${weeks},1fr)`}>${cells}</div>`;
}

function line(S, due, xpToday) {
  const goal = S.settings.goal, hour = new Date().getHours();
  const st = store.streak();
  if (xpToday >= goal) return { mood: 'happy', t: html`今天算你活下來了。<em>明天同一時間</em>，我還會在這裡。` };
  if (store.examFrozen()) { const l = store.examLeft(); return { mood: l <= 1 ? 'happy' : 'idle', t: l === 0 ? html`今天就是考試。<em>去收割分數</em>，別回頭。` : html`考前 <em>D-${l}</em>。不加新卡了，把學過的磨到發亮。` }; }
  if (xpToday > 0) return { mood: 'idle', t: html`還差 <em>${goal - xpToday} XP</em>。C2 不是這樣拿的。` };
  if (st === 0 && Object.keys(S.log).length > 0) return { mood: 'angry', t: html`連勝<em>歸零</em>。死神對你很失望。` };
  if (hour >= 18) return { mood: 'angry', t: html`都幾點了？<em>${due} 張卡</em>快腐爛了。` };
  if (due === 0 && !Object.values(S.cards).some(a => a[6] !== 0)) return { mood: 'idle', t: html`新來的？先去<em>斬掉</em>你早就會的字，剩下的交給我。` };
  return { mood: 'idle', t: html`今天的靈魂還沒收割。<em>${due} 張卡</em>在等你。` };
}

export function Home() {
  const S = store.state();
  const stats = Object.fromEntries(store.MODS.map(m => [m, store.modStats(m)]));
  const due = store.MODS.reduce((a, m) => a + stats[m].due, 0);
  const newLeft = store.MODS.reduce((a, m) => a + store.newLeft(m), 0);
  const tl = store.todayLog();
  const st = store.streak();
  const say = line(S, due, tl.x);
  const exam = S.settings.examDate ? dayDiff(studyDay(), S.settings.examDate) : null;
  const ns = notifyState();
  const [hideNudge, setHide] = useState(() => { try { return localStorage.getItem('reaper:nudge') === '1'; } catch { return false; } });

  return html`<main class="screen">
    <div class="topbar">
      <div class="brand grow">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--blood)" stroke-width="2.2" stroke-linecap="round"><path d="M4 21 15 6M15 6C12 2.5 6.5 2.6 3 5.5c4.5-.8 8.6.4 12 3.2"/></svg>
        <div><b>死神托福</b><small>TOEFL · C2 · NO MERCY</small></div>
      </div>
      ${exam !== null && exam >= 0 && html`<span class="chip" title="距離考試">D-${exam}</span>`}
      <span class=${'chip' + (st ? ' hot' : '')} title="連續天數"><${Icon} n="flame" fill/> ${st}</span>
    </div>

    <section class="hero">
      <${Mascot} mood=${say.mood}/>
      <div class="stack">
        <p class="say">${say.t}</p>
        <div class="row small mute">今日 ${tl.x} / ${S.settings.goal} XP · 答對率 ${tl.n ? Math.round(tl.c / tl.n * 100) : 0}%</div>
        <div class="prog" style="--c:var(--blood)"><i style=${`width:${Math.min(100, tl.x / S.settings.goal * 100)}%`}></i></div>
      </div>
    </section>

    <div class="section">
      <button class="btn primary cta" onClick=${() => go({ s: 'study', mod: 'mix' })}>
        <${Icon} n="sword"/> 開始今日收割 · ${due} 複習 + ${newLeft} 新
      </button>
    </div>

    <div class="section">
      <h3>四大修練</h3>
      <div class="mods">
        ${store.MODS.map(m => {
          const M = MOD_META[m], s = stats[m];
          const total = s.seen + s.killed;
          return html`<button class="mod" style=${`--c:${M.c}`} onClick=${() => go({ s: 'module', mod: m })}>
            <div class="row"><span class="ic"><${Icon} n=${M.icon}/></span><div><div class="nm">${M.name}</div><div class="sub">${M.en}</div></div></div>
            <div class="big">${s.due}<span class="sub" style="font-family:var(--sans);font-weight:600"> 到期</span></div>
            <div class="sub">新卡剩 ${store.newLeft(m)} · 已收割 ${s.mature + s.killed}</div>
            <div class="bar"><i style=${`width:${total ? Math.max(4, (s.mature + s.killed) / total * 100) : 0}%`}></i></div>
          </button>`;
        })}
      </div>
    </div>

    <div class="section">
      <h3>新制托福題型特訓</h3>
      <div class="strip">
        <button class="tile" style="--c:var(--s)" onClick=${() => go({ s: 'game', id: 'ctest' })}>
          <b>Complete the Words</b><span>閱讀：補完學術短文缺字</span></button>
        <button class="tile" style="--c:var(--g)" onClick=${() => go({ s: 'game', id: 'build' })}>
          <b>Build a Sentence</b><span>寫作：重組對話回應句</span></button>
      </div>
    </div>

    ${!hideNudge && ns.level !== 'on' && html`<div class="section"><div class="card row" style="gap:14px">
      <span class="iconbtn" style="border:0;background:color-mix(in srgb,var(--blood) 18%,var(--card))"><${Icon} n="bell"/></span>
      <div class="grow"><b>讓死神提醒你</b><p class="small mute">設定每天的收割時間：通知或行事曆鬧鐘。</p></div>
      <button class="btn sm primary" onClick=${() => go({ s: 'settings', focus: 'remind' })}>設定</button>
      <button class="iconbtn" aria-label="不再顯示" onClick=${() => { try { localStorage.setItem('reaper:nudge', '1'); } catch {} setHide(true); }}><${Icon} n="close"/></button>
    </div></div>`}

    <div class="section">
      <h3>收割紀錄 · 最近 16 週</h3>
      <div class="card"><${Heatmap}/>
        <div class="row small mute" style="margin-top:10px;justify-content:space-between"><span>總 XP ${S.xp.toLocaleString()}</span><span>連續 ${st} 天</span></div>
      </div>
    </div>
  </main>`;
}
