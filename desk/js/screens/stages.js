// The non-drill stages: box breathing, neural rehearsal, Kim's game, reading aloud with
// Listen-and-Repeat, the back-brief, the memory palace and bedtime recall.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as ai from '../ai.js';
import * as voice from '../voice.js';
import * as C from '../content.js';
import { topicById } from '../playbook.js';
import { STAGES } from '../mission.js';
import { STAGES as NOISE } from '../noise.js';
import { sfx, mmss, align, mentions, norm, studyDay } from '../lib.js';
import { Icon, Ring, Kbd, Seg, Spinner, toast, useKeys, useCountdown } from '../ui.js';
import { answerMode } from './drill.js';

/* ======================= 1. Box breathing ======================= */
const PH = ['吸氣', '屏息', '呼氣', '屏息'];
export function Breathe({ cycles: c0, onDone, onSkip }) {
  const [cycles, setCycles] = useState(c0 || store.settings().cycles);
  const [run, setRun] = useState(false);
  const [t, setT] = useState(0); // seconds elapsed
  const dot = useRef(null);
  const total = cycles * 16;
  useEffect(() => {
    if (!run) return;
    const start = performance.now() - t * 1000;
    let raf, lastPh = -1;
    const loop = () => {
      const s = (performance.now() - start) / 1000;
      if (s >= total) { setT(total); sfx('chime'); setRun(false); onDone?.({ cycles }); return; }
      const inCycle = s % 16, ph = Math.floor(inCycle / 4), f = (inCycle % 4) / 4;
      if (ph !== lastPh) { lastPh = ph; sfx('breath'); setT(s); }
      // around the square: up the left, across the top, down the right, back along the bottom
      const pts = [[0, 1], [0, 0], [1, 0], [1, 1], [0, 1]];
      const [x0, y0] = pts[ph], [x1, y1] = pts[ph + 1];
      if (dot.current) { dot.current.setAttribute('cx', 20 + 180 * (x0 + (x1 - x0) * f)); dot.current.setAttribute('cy', 20 + 180 * (y0 + (y1 - y0) * f)); }
      if (Math.floor(s) !== Math.floor(t)) setT(s);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [run]);
  useKeys({ ' ': () => setRun(r => !r) }, []);
  const inCycle = t % 16, ph = Math.floor(inCycle / 4), cyc = Math.min(cycles, Math.floor(t / 16) + 1);
  return html`<section class="breathe">
    <div class="stage-copy">
      <h2>箱式呼吸 4-4-4-4</h2>
      <p>用鼻子吸氣 4 秒 → 屏住 4 秒 → 呼氣 4 秒 → 屏住 4 秒。跟著光點繞方框走。</p>
      <p class="mute">把去甲腎上腺素調到「清醒但不焦慮」，同時讓心率慢下來。${run ? '' : '建議 15 輪，約 4 分鐘。'}</p>
      ${!run && t === 0 && html`<div class="row gap wrap">
        ${[4, 8, 15, 20].map(n => html`<button class=${'chip' + (cycles === n ? ' on' : '')} onClick=${() => setCycles(n)}>${n} 輪 · ${Math.round(n * 16 / 60)} 分</button>`)}
      </div>`}
      <div class="row gap">
        <button class="btn primary" onClick=${() => setRun(r => !r)}>${run ? '暫停' : t > 0 ? '繼續' : '開始'} <${Kbd} k="Space"/></button>
        ${onSkip && html`<button class="btn ghost" onClick=${onSkip}>跳過</button>`}
      </div>
    </div>
    <div class="box-wrap">
      <svg viewBox="0 0 220 220" class="box" aria-hidden="true">
        <rect x="20" y="20" width="180" height="180" rx="6" fill="none" stroke="var(--line)" stroke-width="3"/>
        <circle ref=${dot} cx="20" cy="200" r="11" fill="var(--blood)"/>
      </svg>
      <div class="box-mid"><b>${run || t ? PH[ph] : '準備'}</b><span>${run ? 4 - Math.floor(inCycle % 4) : ''}</span><small>第 ${cyc}/${cycles} 輪</small></div>
    </div>
  </section>`;
}

/* ======================= 2. Neural rehearsal ======================= */
function missionScript(topic) {
  const st = store.settings();
  const t = topicById(topic);
  const own = store.state().ifthen.slice(-1)[0];
  const n = NOISE[st.noise]?.name || '';
  return [
    '坐在你平常學習的位置，閉上眼睛。用第一人稱、照真實的速度，走一遍接下來的訓練。',
    '感覺手指放在鍵盤上，大拇指輕輕碰著空白鍵。耳機裡傳來 Ms. Hart 的聲音，教室裡還有五位同學。',
    `今天的考點是「${t.zh}」。她給你一個提示，你在三秒內開口，聲音穩定、不翻譯。`,
    st.noise > 0 ? `背景響起${n.replace(/第 \d 階段：/, '')}的聲音。你注意到它，然後把注意力放回她的提示。` : '教室很安靜，只有她的聲音和你自己的聲音。',
    `可能出現的障礙：${own ? own.ob : t.ob}。你的對策：${own ? own.fix : t.fix}。在腦中演一次。`,
    '接著你大聲朗讀一篇學術短文。遇到不認識的字，不停下來，繼續往下讀。',
    '外師問你一個問題，你在第一秒就開口。說錯沒關係，你繼續說下去。',
    `最後你用自己的話，把「${t.zh}」講一遍。講不清楚的地方，就是今天要補的地方。`,
    '慢慢睜開眼睛。現在，開始。',
  ];
}
function examScript() {
  return [
    '閉上眼睛。現在是考試前一晚：你做完睡前回憶，放下螢幕，準時睡覺。',
    '早上醒來，吃早餐，帶好證件。你提早到考場，在外面做四分鐘箱式呼吸。',
    '報到、拍照、坐進位子。你戴上耳機，聽到試音的聲音，調好音量。',
    '閱讀第一段開始。你穩穩做，不搶快，因為你知道前段會決定後段的難度。',
    '有一題看不懂。你吸氣四秒，選一個最合理的答案，標記，然後往下走。',
    '口說開始了。旁邊的考生同時在講話。這是你練過的第三階段噪音，你把注意力放回自己的耳機。',
    '訪談第一題出現。你第一秒就開口：Personally, I’d say…，理由、例子、收尾。',
    '寫作的 Email：稱呼、目的、三件事、結尾。最後一分鐘檢查。',
    '交卷。你知道自己照著流程走完了。慢慢睜開眼睛。',
  ];
}
export function Rehearse({ topic, minutes = 2, exam, onDone, onSkip }) {
  const steps = exam ? examScript() : missionScript(topic);
  const [i, setI] = useState(-1);
  const [ob, setOb] = useState(''); const [fix, setFix] = useState('');
  const per = Math.max(12, Math.round(minutes * 60 / steps.length)) * 1000;
  const [left, setLeft] = useCountdown(per, i >= 0 && i < steps.length, () => next());
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; voice.hush(); }, []);
  function next() {
    setI(x => {
      const n = x + 1;
      if (n >= steps.length) { sfx('chime'); setTimeout(() => onDone?.({}), 400); return x; }
      setLeft(per);
      voice.speak(steps[n], { lang: 'zh', rate: 0.95 });
      return n;
    });
  }
  function start() {
    if (ob.trim() && fix.trim()) store.addIfThen({ ob: ob.trim(), fix: fix.trim() });
    next();
  }
  useKeys({ ' ': () => (i < 0 ? start() : next()) }, [i, ob, fix]);
  if (i < 0) return html`<section class="stage-copy wide">
    <h2>${exam ? '考場預演' : '神經預演'}</h2>
    <p>${exam ? '照考試當天的順序走一遍。重點是預演「過程」，不是幻想「高分」。' : '用第一人稱，在腦中走一遍等一下的訓練，包括會遇到的障礙和你的對策。預演過程，不是幻想結果。'}</p>
    <p class="mute">會用語音一句一句帶你（每句約 ${Math.round(per / 1000)} 秒）。聽到提示就閉上眼睛。</p>
    ${!exam && html`<div class="ifthen">
      <label>今天我可能遇到的障礙<input type="text" id="reh-ob" value=${ob} onInput=${e => setOb(e.target.value)} placeholder="例如：想滑手機、Drill 一直卡在同一句"/></label>
      <label>我的對策<input type="text" id="reh-fix" value=${fix} onInput=${e => setFix(e.target.value)} placeholder="例如：手機翻面、深呼吸一次、先跳過"/></label>
    </div>`}
    <div class="row gap"><button class="btn primary" onClick=${start}>開始預演 <${Kbd} k="Space"/></button>${onSkip && html`<button class="btn ghost" onClick=${onSkip}>跳過</button>`}</div>
  </section>`;
  return html`<section class="rehearse">
    <div class="eyes"><${Icon} n="eye" size="40"/></div>
    <p class="step">${steps[i]}</p>
    <div class="dots">${steps.map((_, k) => html`<i class=${k <= i ? 'on' : ''}></i>`)}</div>
    <p class="mute small">${Math.ceil(left / 1000)} 秒・<${Kbd} k="Space"/> 下一句</p>
  </section>`;
}

/* ======================= 3. Kim's game ======================= */
const KIM_KEY = 'kim:set';
export function KimObserve({ onDone, onSkip, standalone }) {
  const [kind, setKind] = useState('read');
  const [set, setSet] = useState(null);
  const [phase, setPhase] = useState('brief'); // brief | load | show | covered
  const [left, setLeft] = useCountdown((set?.sec || 60) * 1000, phase === 'show', () => cover());
  useEffect(() => () => voice.hush(), []);
  async function start() {
    setPhase('load');
    const s = await C.kimSet(kind);
    setSet(s); setLeft(s.sec * 1000);
    store.setDraft(KIM_KEY, JSON.stringify({ ...s, mode: kind, d: studyDay() }));
    setPhase('show');
    if (kind === 'listen') voice.speak(s.text, { who: 'teacher', rate: 0.95 });
  }
  function cover() { voice.hush(); sfx('chime'); setPhase('covered'); store.addItems([{ t: set.title, k: 'kim' }]); setTimeout(() => onDone?.({}), standalone ? 0 : 900); }
  useKeys({ ' ': () => (phase === 'brief' ? start() : phase === 'show' ? cover() : undefined) }, [phase, kind]);
  if (phase === 'brief') return html`<section class="stage-copy wide">
    <h2>金氏遊戲：觀察</h2>
    <p>接下來 ${C.KIM_LEVELS[Math.min(store.settings().kimLevel, 5)].sec} 秒，你會${kind === 'listen' ? '聽到一則校園廣播' : '看到一則校園公告'}。時間到就蓋起來，${standalone ? '做 30 秒干擾任務' : '先去做 Pattern Drill'}，之後才回報。</p>
    <div class="tipcard"><b>分組法（Chunking）</b><p>視覺工作記憶一次只抓得住 3–4 個東西。別硬背，把細節丟進 4 個格子：<b>誰</b>／<b>何時何地</b>／<b>要做什麼</b>／<b>條件與例外</b>。</p></div>
    <div class="row gap"><button class=${'chip' + (kind === 'read' ? ' on' : '')} onClick=${() => setKind('read')}><${Icon} n="eye"/> 看（Read in Daily Life）</button>
      <button class=${'chip' + (kind === 'listen' ? ' on' : '')} onClick=${() => setKind('listen')}><${Icon} n="ear"/> 聽（Announcement）</button></div>
    <div class="row gap"><button class="btn primary" onClick=${start}>開始 <${Kbd} k="Space"/></button>${onSkip && html`<button class="btn ghost" onClick=${onSkip}>跳過</button>`}</div>
  </section>`;
  if (phase === 'load') return html`<div class="card center"><${Spinner} label="外師在寫今天的公告…"/></div>`;
  if (phase === 'covered') return html`<section class="stage-copy wide center"><h2>蓋起來了</h2><p>先別想它。${standalone ? '' : '等 Pattern Drill 做完再回報。'}</p></section>`;
  return html`<section class="kim-show">
    <div class="row between"><p class="eyebrow">${set.kind} · ${set.details.length} 個細節</p><${Ring} left=${left} total=${set.sec * 1000} size=${64} stroke=${7}><b>${Math.ceil(left / 1000)}</b></${Ring}></div>
    ${kind === 'listen' ? html`<div class="listen-card"><${Icon} n="speak" size="48"/><p>專心聽。可以在腦中分 4 組。</p><button class="btn sm ghost" onClick=${() => voice.speak(set.text, { who: 'teacher' })}>重播</button></div>`
      : html`<article class="notice"><h3>${set.title}</h3><p>${set.text}</p></article>`}
    <button class="btn" onClick=${cover}>我記好了，蓋起來 <${Kbd} k="Space"/></button>
  </section>`;
}

function Distractor({ onDone }) {
  const [n, setN] = useState(100); const [left] = useCountdown(30000, true, onDone);
  return html`<section class="stage-copy center"><h2>干擾任務 30 秒</h2><p>從 100 開始每次減 7，大聲唸出來。</p>
    <p class="huge">${n}</p><button class="btn" onClick=${() => setN(x => x - 7)}>−7</button><p class="mute">${Math.ceil(left / 1000)} 秒</p></section>`;
}

export function KimRecall({ onDone, onSkip, standalone }) {
  const saved = (() => { try { return JSON.parse(store.draft(KIM_KEY)); } catch { return null; } })();
  const [wait, setWait] = useState(!!standalone);
  const [text, setText] = useState(store.draft('kim:recall'));
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!saved || (!standalone && saved.d !== studyDay())) return html`<section class="stage-copy"><h2>沒有要回報的公告</h2><p class="mute">今天還沒做金氏遊戲的觀察。</p><button class="btn" onClick=${() => onDone?.({})}>繼續</button></section>`;
  if (wait) return html`<${Distractor} onDone=${() => setWait(false)}/>`;
  async function submit() {
    const local = saved.details.map(d => (mentions(text, d.keys) ? 'hit' : 'miss'));
    let marks = local, tip = '';
    if (ai.aiOn() && text.trim()) {
      setBusy(true);
      try {
        const r = await ai.askJSON(ai.kimScorePrompt({ text: saved.text, details: saved.details, recall: text }), { tier: 'quick' });
        if (Array.isArray(r?.marks) && r.marks.length === saved.details.length) {
          // keep whichever is kinder: the page's key-word match or the instructor's reading
          marks = r.marks.map((m, i) => (local[i] === 'hit' ? 'hit' : m));
        }
        tip = r?.tip || '';
      } catch { /* local score stands */ }
      setBusy(false);
    }
    const score = marks.reduce((a, m) => a + (m === 'hit' ? 1 : m === 'part' ? 0.5 : 0), 0);
    store.setKim(score, saved.details.length);
    store.clearDraft('kim:recall');
    setRes({ marks, tip, score });
    sfx(score / saved.details.length >= 0.8 ? 'win' : 'good');
  }
  if (res) return html`<section class="kim-res">
    <div class="row between"><h2>回報結果</h2><p class="score">${res.score}<small> / ${saved.details.length}</small></p></div>
    <ul class="facts">${saved.details.map((d, i) => html`<li class=${res.marks[i]}><span class="tag">${d.cat}</span>${d.fact}<b>${res.marks[i] === 'hit' ? '✓' : res.marks[i] === 'part' ? '△' : '✗'}</b></li>`)}</ul>
    ${res.tip && html`<p class="tipcard">${res.tip}</p>`}
    <details><summary>原文</summary><p>${saved.text}</p></details>
    <p class="mute small">連續兩天 80% 以上，會自動多加細節或縮短觀察時間。</p>
    <button class="btn primary" onClick=${() => onDone?.({ kim: res.score })}>繼續 <${Kbd} k="Enter"/></button>
  </section>`;
  return html`<section class="stage-copy wide">
    <h2>金氏遊戲：回報</h2>
    <p>把剛才${saved.mode === 'listen' ? '聽到' : '看到'}的「${saved.title}」寫下來。越具體越好：不是「一個時間」，是「星期二下午 2:30」。</p>
    <textarea id="kim-recall" value=${text} onInput=${e => { setText(e.target.value); store.setDraft('kim:recall', e.target.value); }} placeholder="用英文或中文都可以，數字、名字、地點、條件……" rows="8"></textarea>
    <div class="row gap"><button class="btn primary" disabled=${busy} onClick=${submit}>${busy ? '外師在對答案…' : '送出回報'}</button>${onSkip && html`<button class="btn ghost" onClick=${onSkip}>跳過</button>`}</div>
  </section>`;
}

/* ======================= 4. Read aloud + Listen and Repeat ======================= */
export function ReadAloud({ minutes = 8, onDone, onSkip }) {
  const [part, setPart] = useState('read'); // read | repeat | done
  const [p, setP] = useState(null);
  const readMs = Math.max(2, Math.round(minutes * 0.55)) * 60000;
  const [left] = useCountdown(readMs, part === 'read' && !!p, () => {});
  const [check, setCheck] = useState(null);
  const mic = useRef(null);
  const [live, setLive] = useState('');
  useEffect(() => { C.passage().then(setP); return () => voice.hush(); }, []);
  useKeys({
    ' ': e => {
      if (e.repeat || part !== 'read' || !p || mic.current) return;
      mic.current = voice.listen({ onText: setLive });
      if (!mic.current) toast(voice.whyNot() + ' 直接大聲讀就好。');
    },
    'up:Space': () => {
      const m = mic.current; if (!m) return; mic.current = null;
      m.stop().then(t => {
        setLive('');
        if (t) return setCheck(align(p.text.replace(/\n+/g, ' '), t));
        const why = voice.missText(m.info()); if (why) toast(why);
      });
    },
  }, [part, p]);
  if (!p) return html`<div class="card center"><${Spinner} label="準備今天的朗讀文章…"/></div>`;
  if (part === 'repeat') return html`<${Repeat} onDone=${r => onDone?.({ repeat: r })} onSkip=${onSkip}/>`;
  const sentences = p.text.split(/(?<=[.!?])\s+/);
  return html`<section class="readaloud">
    <div class="row between">
      <div><p class="eyebrow">大聲朗讀・${p.field}${p.ai ? '・AI 外師出題' : ''}</p><h2>${p.title}</h2></div>
      <div class="row gap"><span class="timer"><${Icon} n="clock"/> ${mmss(left)}</span>
        <button class="btn" onClick=${() => setPart('repeat')}>接著做 Listen and Repeat <${Icon} n="next"/></button></div>
    </div>
    <p class="banner">不要翻譯、不要查字典，讀就對了。讓嘴巴習慣產出英文。點一句可以先聽外師唸（跟讀）。${voice.canListen() ? html` 按住 <${Kbd} k="Space"/> 讀，放開會標出沒被聽到的字。` : ''}</p>
    <article class="passage">${check
      ? check.tokens.map(t => html`<span class=${t.hit ? '' : 'missw'}>${t.w} </span>`)
      : sentences.map(s => html`<span class="sent" onClick=${() => voice.speak(s, { who: 'teacher', rate: 0.95 })}>${s} </span>`)}</article>
    ${live && html`<p class="live"><${Icon} n="mic"/> ${live}</p>`}
    ${check && html`<p class="small">辨識到 <b>${check.score}%</b> 的字。畫線的字再讀一次，注意重音和字尾。<button class="link" onClick=${() => setCheck(null)}>清除</button></p>`}
    ${onSkip && html`<button class="btn ghost sm" onClick=${onSkip}>跳過</button>`}
  </section>`;
}

function Repeat({ onDone, onSkip }) {
  const [set, setSet] = useState(null);
  const [i, setI] = useState(-1);
  const [phase, setPhase] = useState('ready'); // ready | play | wait | rec | show
  const [said, setSaid] = useState('');
  const [scores, setScores] = useState([]);
  const mic = useRef(null);
  const [selfCheck, setSelfCheck] = useState(false); // the microphone failed: compare by ear instead
  const mode = selfCheck ? 'say' : answerMode();
  useEffect(() => { C.repeatSet().then(setSet); return () => voice.hush(); }, []);
  async function play(n) {
    setI(n); setSaid(''); setPhase('play');
    await voice.speak(set.sentences[n], { who: 'teacher' });
    setPhase('wait');
  }
  function score(t) {
    const r = align(set.sentences[i], t);
    setScores(s => { const c = s.slice(); c[i] = r.score; return c; });
    setSaid(t); setPhase('show');
  }
  function next() { if (i + 1 < set.sentences.length) play(i + 1); else finish(); }
  function finish() {
    const v = scores.filter(x => x != null);
    onDone?.(v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null);
  }
  useKeys({
    ' ': e => {
      if (e.repeat) return;
      if (phase === 'ready') return play(0);
      if (phase === 'show') return next();
      if (phase === 'wait' && mode === 'ptt' && !mic.current) {
        mic.current = voice.listen({ onText: setSaid });
        if (mic.current) return setPhase('rec');
        toast(voice.whyNot() + ' 這句改成自己對照。');
      }
      if (phase === 'wait') { setPhase('show'); voice.speak(set.sentences[i], { who: 'teacher' }); }
    },
    'up:Space': () => {
      const m = mic.current; if (!m) return; mic.current = null;
      m.stop().then(t => {
        const inf = m.info(), why = !t && voice.missText(inf);
        if (why && voice.hardFail(inf)) { toast(why + ' 改成自己對照。'); setSelfCheck(true); setPhase('show'); voice.speak(set.sentences[i], { who: 'teacher' }); return; }
        if (why) { toast(why); setSaid(''); setPhase('wait'); return; }
        score(t);
      });
    },
    f: () => { if (phase === 'show' && mode !== 'ptt') { setScores(s => { const c = s.slice(); c[i] = 0; return c; }); next(); } },
  }, [phase, i, set]);
  if (!set) return html`<div class="card center"><${Spinner} label="準備 Listen and Repeat…"/></div>`;
  return html`<section class="repeat">
    <p class="eyebrow">Listen and Repeat・7 句，越來越長</p>
    <h2>${set.context}</h2>
    <p class="mute">聽一次，照原樣說出來。聽意群、跟語調，漏字也要講完。${mode === 'ptt' ? html`按住 <${Kbd} k="Space"/> 複述。` : html`說完按 <${Kbd} k="Space"/> 看原句；說錯按 <${Kbd} k="F"/>。`}</p>
    <div class="dots big">${set.sentences.map((_, k) => html`<i class=${k < i ? 'on' : k === i ? 'cur' : ''}>${scores[k] != null ? scores[k] : ''}</i>`)}</div>
    ${phase === 'ready' && html`<button class="btn primary" onClick=${() => play(0)}>播放第一句 <${Kbd} k="Space"/></button>`}
    ${phase === 'play' && html`<p class="live"><${Icon} n="speak"/> 專心聽…</p>`}
    ${phase === 'wait' && html`<p class="hint">${mode === 'ptt' ? '按住空白鍵，照原樣說' : '大聲說出來，再按空白鍵'}</p>`}
    ${phase === 'rec' && html`<p class="live"><${Icon} n="mic"/> ${said || '聽你說…'}</p>`}
    ${phase === 'show' && html`<div class="verdict">
      ${said ? html`<p class="ans">${align(set.sentences[i], said).tokens.map(t => html`<span class=${t.hit ? '' : 'missw'}>${t.w} </span>`)}</p><p class="small">你說：${said}・${scores[i]}%</p>`
        : html`<p class="ans">${set.sentences[i]}</p>`}
      <button class="btn sm" onClick=${next}>${i + 1 < set.sentences.length ? '下一句' : '完成'} <${Kbd} k="Space"/></button>
    </div>`}
    ${onSkip && html`<button class="btn ghost sm" onClick=${onSkip}>跳過</button>`}
  </section>`;
}

/* ======================= 6. Back-brief (Feynman) ======================= */
export function Feynman({ topic, onDone, onSkip }) {
  const t = topicById(topic);
  const key = 'feyn:' + t.id;
  const [text, setText] = useState(store.draft(key));
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ticks, setTicks] = useState({});
  const [rec, setRec] = useState(false);
  const mic = useRef(null);
  const lang = store.settings().feynLang === 'zh' ? 'zh' : 'en';
  function toggleMic() {
    if (mic.current) {
      const m = mic.current; mic.current = null; setRec(false);
      m.stop().then(t => { const why = !t && voice.missText(m.info()); if (why) toast(why); });
      return;
    }
    const base = text ? text.trim() + ' ' : '';
    const h = voice.listen({ lang, onText: s => { setText(base + s); store.setDraft(key, base + s); },
      onEnd: (t, r) => { if (mic.current === h) { mic.current = null; setRec(false); if (!t && r !== 'stopped') toast(voice.missText(h.info())); } } });
    mic.current = h;
    if (h) setRec(true); else toast(voice.whyNot(lang) + ' 先用打字。');
  }
  async function submit() {
    if (mic.current) { await mic.current.stop(); mic.current = null; setRec(false); }
    if (!ai.aiOn()) { setRes({ offline: true }); return; }
    setBusy(true);
    try {
      const r = await ai.askJSON(ai.feynmanPrompt({ topic: `${t.en}（${t.zh}）`, ref: [t.what, ...t.how, ...t.traps].join('\n'), said: text }), { tier: store.settings().aiTier });
      setRes(r || { offline: true });
      store.clearDraft(key);
    } catch (e) { toast(ai.errText(e)); setRes({ offline: true }); }
    setBusy(false);
  }
  const finish = () => { store.addItems([{ t: `${t.zh}：${t.key[0]}`, k: 'idea' }]); onDone?.({}); };
  if (res) return html`<section class="feyn-res">
    <h2>回講結果${res.score != null ? html` <span class="score">${res.score}</span>` : ''}</h2>
    ${res.offline ? html`<p>對照下面的關鍵點，勾出你剛才有講到的。沒勾到的就是還沒真正懂的地方。</p>
      <ul class="checks">${t.key.map((k, i) => html`<li><label><input type="checkbox" checked=${!!ticks[i]} onChange=${e => setTicks({ ...ticks, [i]: e.target.checked })}/> ${k}</label></li>`)}</ul>`
      : html`<div class="two">
        <div><h3>講清楚的</h3><ul>${(res.clear || []).map(x => html`<li>${x}</li>`)}</ul></div>
        <div><h3>含糊或漏掉的</h3><ul class="gaps">${(res.gaps || []).map(x => html`<li>${x}</li>`)}</ul></div>
      </div>
      ${res.fix && html`<p class="tipcard"><b>一句話講對：</b>${res.fix}</p>`}
      ${res.question && html`<p class="ask"><b>外師追問：</b>${res.question}</p>`}`}
    <div class="row gap"><button class="btn" onClick=${() => setRes(null)}>再講一次</button><button class="btn primary" onClick=${finish}>完成</button></div>
  </section>`;
  return html`<section class="stage-copy wide">
    <p class="eyebrow">回講・海豹 6 費曼技巧</p>
    <h2>用自己的話講：${t.zh}（${t.en}）</h2>
    <p>像特工出任務前複述任務：這個題型考什麼？你的作答流程是什麼？最容易掉進哪個陷阱？中文或英文都可以；用英文講，就同時多了一次輸出。</p>
    <div class="feyn-input">
      <textarea id="feyn-text" rows="8" value=${text} onInput=${e => { setText(e.target.value); store.setDraft(key, e.target.value); }} placeholder="開始講……"></textarea>
      ${voice.canListen(lang) && html`<button class=${'btn mic' + (rec ? ' rec' : '')} onClick=${toggleMic}><${Icon} n="mic"/> ${rec ? '停止' : '用說的'}</button>`}
    </div>
    ${(voice.canListen('en') || voice.canListen('zh')) ? html`<div class="row gap"><${Seg} label="用說的時候講" value=${lang} onChange=${v => { if (!rec) store.setSettings({ feynLang: v }); }} options=${[['en', '英文'], ['zh', '中文']]}/>
      <span class="small mute">語音辨識只聽一種語言：選你要講的那種。</span></div>`
      : html`<p class="small mute">想用說的：${voice.osDictation()}</p>`}
    <div class="row gap"><button class="btn primary" disabled=${busy || !text.trim()} onClick=${submit}>${busy ? '外師在聽…' : ai.aiOn() ? '交給外師檢查' : '對照關鍵點'}</button>${onSkip && html`<button class="btn ghost" onClick=${onSkip}>跳過</button>`}</div>
  </section>`;
}

/* ======================= 5. Memory palace ======================= */
export function PalaceStage({ onDone, onSkip }) {
  const st = store.settings();
  const d = studyDay();
  const items = (store.peekDay().items || []).filter(x => x.k !== 'kim').slice(-st.palaceN * 2);
  const pick = items.slice(-st.palaceN);
  const existing = store.state().palace[d];
  const [pairs, setPairs] = useState(existing || pick.map((x, i) => ({ locus: st.loci[i % st.loci.length], item: x.t, image: '' })));
  const [busy, setBusy] = useState(false);
  const [walk, setWalk] = useState(-1);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (existing || !pairs.length || !ai.aiOn()) return;
    setBusy(true);
    ai.askJSON(ai.palacePrompt({ pairs }), { tier: 'default' })
      .then(r => { if (Array.isArray(r)) setPairs(ps => ps.map((p, i) => ({ ...p, image: r.find(x => x.i === i)?.image || p.image }))); })
      .catch(() => {}).finally(() => setBusy(false));
  }, []);
  const save = () => store.setPalace(d, pairs);
  useKeys({ ' ': () => { if (walk < 0) return; if (!shown) setShown(true); else if (walk + 1 < pairs.length) { setWalk(walk + 1); setShown(false); } else { setWalk(-1); onDone?.({}); } } }, [walk, shown]);
  if (!pairs.length) return html`<section class="stage-copy"><h2>記憶宮殿</h2><p class="mute">今天還沒有要放進宮殿的句型。做完 Drill 或外師課之後就會有。</p><button class="btn" onClick=${() => onDone?.({})}>繼續</button></section>`;
  if (walk >= 0) return html`<section class="walk center">
    <p class="eyebrow">走一遍宮殿・${walk + 1}/${pairs.length}</p>
    <h2 class="locus">${pairs[walk].locus}</h2>
    ${shown ? html`<p class="item">${pairs[walk].item}</p><p class="mute">${pairs[walk].image}</p>` : html`<p class="mute">在腦中走到這裡。你放了什麼？</p>`}
    <button class="btn primary" onClick=${() => (shown ? (walk + 1 < pairs.length ? (setWalk(walk + 1), setShown(false)) : (setWalk(-1), onDone?.({}))) : setShown(true))}>${shown ? '下一站' : '揭曉'} <${Kbd} k="Space"/></button>
  </section>`;
  return html`<section class="palace-stage">
    <p class="eyebrow">記憶宮殿・海豹 5</p>
    <h2>把今天的句型放進家裡</h2>
    <p class="mute">沿著你熟悉的路線，每個位置放一樣東西。畫面越荒謬、越多感官，越好記。可以改成你自己的畫面。${busy ? '（外師正在幫你想畫面…）' : ''}</p>
    <ol class="loci">${pairs.map((p, i) => html`<li>
      <b class="locus">${p.locus}</b><span class="item">${p.item}</span>
      <input type="text" id=${'img-' + i} value=${p.image} placeholder=${`想像在「${p.locus}」……`} onInput=${e => setPairs(ps => ps.map((x, k) => (k === i ? { ...x, image: e.target.value } : x)))}/>
    </li>`)}</ol>
    <div class="row gap"><button class="btn primary" onClick=${() => { save(); setWalk(0); setShown(false); }}>放好了，走一遍</button>${onSkip && html`<button class="btn ghost" onClick=${onSkip}>跳過</button>`}</div>
  </section>`;
}

/* ======================= 7. Bedtime recall ======================= */
function hitItem(text, t) {
  const ws = norm(t).split(' ').filter(w => w.length >= 4);
  if (!ws.length) return false;
  const T = ' ' + norm(text) + ' ';
  return ws.filter(w => T.includes(' ' + w)).length >= Math.max(1, Math.ceil(ws.length * 0.5));
}
export function Night({ onDone }) {
  const [step, setStep] = useState(0); // 0 intro, 1 eyes closed, 2 write, 3 result, 4 palace, 5 breaths, 6 goodnight
  const [text, setText] = useState(store.draft('night'));
  const [left] = useCountdown(180000, step === 1, () => { sfx('chime'); setStep(2); });
  const L = store.peekDay();
  const items = (L.items || []);
  const pal = store.state().palace[studyDay()] || [];
  const [walk, setWalk] = useState(0); const [shown, setShown] = useState(false);
  const [breath, setBreath] = useState(0);
  const hits = items.map(x => hitItem(text, x.t));
  useEffect(() => {
    if (step !== 5) return;
    let n = 0; setBreath(0);
    const iv = setInterval(() => { n++; setBreath(n); if (n >= 3) { clearInterval(iv); setTimeout(() => setStep(6), 9000); } }, 10000);
    return () => clearInterval(iv);
  }, [step]);
  function finishWrite() {
    const rate = items.length ? Math.round(100 * hits.filter(Boolean).length / items.length) : 0;
    store.setNight(rate); store.clearDraft('night'); setStep(3);
  }
  function end() { store.markStage('night', 0); onDone?.({}); }
  useKeys({ ' ': () => { if (step === 0) setStep(1); else if (step === 4) { if (!shown) setShown(true); else if (walk + 1 < pal.length) { setWalk(walk + 1); setShown(false); } else setStep(5); } } }, [step, walk, shown]);
  return html`<section class="night">
    ${step === 0 && html`<div class="stage-copy center">
      <${Icon} n="moon" size="44"/>
      <h2>睡前主動回憶</h2>
      <p>建議在睡前 30–45 分鐘。先把手機放遠。</p>
      <p class="mute">按下開始後閉上眼睛 3 分鐘，回想今天學了什麼（想起多少算多少，不要翻書）。時間到會有輕柔的鈴聲。</p>
      <button class="btn primary" onClick=${() => setStep(1)}>閉上眼睛 <${Kbd} k="Space"/></button>
      <button class="link" onClick=${() => setStep(2)}>直接寫下來</button>
    </div>`}
    ${step === 1 && html`<div class="dim" onClick=${() => setStep(2)}><p>閉上眼睛，回想今天。</p><p class="small">${mmss(left)}</p></div>`}
    ${step === 2 && html`<div class="stage-copy wide">
      <h2>寫下你想得起來的</h2>
      <p class="mute">句型、句子、單字、今天的考點、金氏遊戲的細節……英文中文都可以。</p>
      <textarea id="night-text" rows="9" value=${text} onInput=${e => { setText(e.target.value); store.setDraft('night', e.target.value); }}></textarea>
      <button class="btn primary" onClick=${finishWrite}>對照今天學過的</button>
    </div>`}
    ${step === 3 && html`<div class="stage-copy wide">
      <h2>想起了 ${hits.filter(Boolean).length} / ${items.length}</h2>
      <p class="mute">沒想起來的，現在再看一眼就好。睡眠會幫你把它搬進長期記憶。</p>
      <ul class="facts">${items.map((x, i) => html`<li class=${hits[i] ? 'hit' : 'miss'}>${x.t}<b>${hits[i] ? '✓' : ''}</b></li>`)}</ul>
      <button class="btn primary" onClick=${() => setStep(pal.length ? 4 : 5)}>${pal.length ? '走一遍記憶宮殿' : '三次深呼吸'}</button>
    </div>`}
    ${step === 4 && html`<div class="walk center">
      <p class="eyebrow">記憶宮殿 ${walk + 1}/${pal.length}</p><h2 class="locus">${pal[walk].locus}</h2>
      ${shown ? html`<p class="item">${pal[walk].item}</p>` : html`<p class="mute">走到這裡，你放了什麼？</p>`}
      <button class="btn" onClick=${() => (shown ? (walk + 1 < pal.length ? (setWalk(walk + 1), setShown(false)) : setStep(5)) : setShown(true))}>${shown ? '下一站' : '揭曉'} <${Kbd} k="Space"/></button>
    </div>`}
    ${step === 5 && html`<div class="breaths center"><div class="orb"></div><p>深呼吸 ${Math.min(3, breath + 1)} / 3</p><p class="mute small">吸 4 秒，慢慢吐 6 秒。</p></div>`}
    ${step === 6 && html`<div class="stage-copy center"><${Icon} n="moon" size="44"/><h2>晚安。</h2><p>現在關掉螢幕，不再看手機，直接睡。</p><button class="btn" onClick=${end}>關掉</button></div>`}
  </section>`;
}

export { STAGES };
