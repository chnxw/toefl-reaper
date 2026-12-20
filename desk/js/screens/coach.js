// The instructor (FSI stage 3, free output): a small class with Ms. Hart and five classmates, a
// one-to-one talk, the "Take an Interview" task, and the two writing tasks. All of it runs on the
// viewer's own Claude (sample). Without it, the tasks still run against the built-in material.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as ai from '../ai.js';
import * as voice from '../voice.js';
import * as C from '../content.js';
import { topicById } from '../playbook.js';
import { CAST } from '../voice.js';
import { sfx, mmss } from '../lib.js';
import { Icon, Ring, Kbd, Seg, Spinner, toast, useKeys, useCountdown } from '../ui.js';
import { answerMode } from './drill.js';

export const COACH_MODES = [
  ['class', '一對六小班'], ['1on1', '一對一'], ['interview', '面試 Interview'], ['discussion', '學術討論'], ['email', 'Email'],
];
const NAME2KEY = { 'ms. hart': 'teacher', 'ms hart': 'teacher', hart: 'teacher', teacher: 'teacher', kenji: 'kenji', ana: 'ana', 'min-jun': 'minjun', minjun: 'minjun', 'min jun': 'minjun', omar: 'omar', lena: 'lena' };

/** "Name: words" lines → [{who, text}]. Lines without a known name go to the teacher. */
export function parseClass(text) {
  const out = [];
  for (const raw of String(text).split(/\n+/)) {
    const l = raw.replace(/^[*\s-]+|\*+/g, '').trim();
    if (!l) continue;
    const m = l.match(/^([A-Za-z.\- ]{2,12}):\s*(.+)$/);
    const who = m && NAME2KEY[m[1].trim().toLowerCase()];
    if (who) out.push({ who, text: m[2].trim() });
    else if (out.length) out[out.length - 1].text += ' ' + l;
    else out.push({ who: 'teacher', text: l });
  }
  return out;
}

/** Shared by every coach task: fixes, frames, a band. */
function Feedback({ r, onAgain, onDone, extra }) {
  return html`<section class="feedback">
    <div class="row between wrap">
      <h2>外師回饋</h2>
      ${r.band != null && html`<p class="band"><span>估計分數</span><b>${r.band}</b><small>/ 6</small></p>`}
    </div>
    ${r.summary && html`<p class="lead">${r.summary}</p>`}
    ${r.strengths?.length > 0 && html`<div><h3>做得好的</h3><ul>${r.strengths.map(x => html`<li>${x}</li>`)}</ul></div>`}
    ${r.fixes?.length > 0 && html`<div><h3>換個說法</h3><div class="fixes">${r.fixes.map(f => html`<div class="fixrow">
      <p class="you">${f.you}</p><p class="better">→ ${f.better} <button class="iconbtn sm" aria-label="唸出來" onClick=${() => voice.speak(f.better)}><${Icon} n="speak"/></button></p><p class="small mute">${f.why}</p></div>`)}</div></div>`}
    ${extra}
    ${r.patterns?.length > 0 && html`<div><h3>明天要練的句型（已加入你的句型庫）</h3><ul class="pats">${r.patterns.map(p => html`<li><b>${p.p}</b><span>${p.ex}</span></li>`)}</ul></div>`}
    <div class="row gap">${onAgain && html`<button class="btn" onClick=${onAgain}>再來一次</button>`}<button class="btn primary" onClick=${onDone}>完成</button></div>
  </section>`;
}
function keep(r) {
  const pats = (r?.patterns || []).filter(p => p && p.p);
  if (pats.length) {
    store.addPatterns(pats.map(p => ({ p: String(p.p), ex: String(p.ex || '') })));
    store.addItems(pats.slice(0, 3).map(p => ({ t: String(p.p), k: 'pattern' })));
  }
  const fx = (r?.fixes || []).filter(f => f && f.better).slice(0, 2);
  if (fx.length) store.addItems(fx.map(f => ({ t: String(f.better), k: 'sentence' })));
}

/* ======================= Talk: the class and one-to-one ======================= */
function Talk({ mode, topic, minutes, onDone }) {
  const st = store.settings();
  const t = topicById(topic);
  const [msgs, setMsgs] = useState([]); // {who, text}
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [rec, setRec] = useState(false);
  const [live, setLive] = useState('');
  const [speaker, setSpeaker] = useState('');
  const [over, setOver] = useState(false);
  const [evalR, setEvalR] = useState(null);
  const [evalBusy, setEvalBusy] = useState(false);
  const mic = useRef(null), ctl = useRef(null), end = useRef(null), alive = useRef(true), inputEl = useRef(null);
  const ms = (minutes || 10) * 60000;
  const [left] = useCountdown(ms, msgs.length > 0 && !over, () => { sfx('chime'); toast('時間到：外師說完這輪就下課。'); });
  const topicText = `${t.en} (${t.zh}): ${t.what.slice(0, 160)}`;
  const mine = msgs.filter(m => m.who === 'you').map(m => m.text);

  useEffect(() => () => { alive.current = false; ctl.current?.abort(); voice.hush(); mic.current?.stop(); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [msgs.length, busy]);

  function history(list, closing) {
    const rules = ai.chatRules({ mode, topic: mode === 'class' ? topicText : `${t.en}, or the learner's day`, nick: st.nick });
    const first = { role: 'user', content: `${rules}\n\n${mode === 'class' ? 'Start the class now: Ms. Hart greets everyone in one line, two classmates react briefly, and Ms. Hart ends by asking the learner a question.' : 'Start now: greet me in one sentence and ask your first question.'}` };
    const turns = [first];
    for (const m of list) {
      if (m.who === 'you') turns.push({ role: 'user', content: m.text });
      else if (turns[turns.length - 1].role === 'assistant') turns[turns.length - 1].content += `\n${mode === 'class' ? (CAST[m.who]?.name || 'Ms. Hart') + ': ' : ''}${m.text}`;
      else turns.push({ role: 'assistant', content: `${mode === 'class' ? (CAST[m.who]?.name || 'Ms. Hart') + ': ' : ''}${m.text}` });
    }
    if (turns[turns.length - 1].role !== 'user') turns.push({ role: 'user', content: '(The learner is silent. Help them: rephrase the question more simply, or give them two options to choose from.)' });
    if (closing) turns[turns.length - 1].content += '\n\n(Time is up: finish the class now with one warm closing line from Ms. Hart that names one thing the learner did well. No question this time.)';
    return turns;
  }

  async function ask(list, closing) {
    if (!ai.aiOn()) { toast('外師課需要 Claude。到「設定」看怎麼開啟。'); return; }
    setBusy(true);
    const c = new AbortController(); ctl.current = c;
    let spoken = 0;
    const queue = [];
    let speaking = Promise.resolve();
    const sayNext = lines => {
      // speak finished lines while the rest is still arriving
      while (spoken < lines.length) {
        const l = lines[spoken++];
        queue.push(l);
        speaking = speaking.then(async () => { if (!alive.current || c.signal.aborted) return; setSpeaker(l.who); await voice.speak(l.text, { who: l.who }); });
      }
    };
    const toLines = text => (mode === 'class' ? parseClass(text) : [{ who: 'teacher', text: text.trim() }]);
    try {
      const text = await ai.askText(history(list, closing), {
        signal: c.signal, cache: false,
        onText: ({ text }) => {
          if (!alive.current) return;
          const lines = toLines(text);
          setMsgs(list.concat(lines));
          if (mode === 'class' && lines.length > 1) sayNext(lines.slice(0, -1)); // the last line may still be growing
        },
      });
      if (!alive.current) return;
      const lines = toLines(text).filter(l => l.text);
      setMsgs(list.concat(lines));
      sayNext(lines);
      setBusy(false);
      await speaking;
      setSpeaker('');
      if (alive.current && !voice.canListen()) inputEl.current?.focus?.();
    } catch (e) {
      setBusy(false);
      if (e?.code !== 'cancelled' && e?.name !== 'AbortError') toast(ai.errText(e));
    }
  }

  function send(text) {
    const v = (text ?? input).trim();
    if (!v || busy) return;
    voice.hush();
    const list = msgs.concat({ who: 'you', text: v });
    setMsgs(list); setInput(''); setLive('');
    const closing = left <= 0;
    if (closing) setOver(true);
    ask(list, closing);
  }
  function startMic() {
    if (mic.current || busy) return;
    voice.hush();
    const h = voice.listen({ onText: setLive, onEnd: (t, r) => { if (mic.current === h) { mic.current = null; setRec(false); if (!t && r !== 'stopped') toast(voice.missText(h.info())); } } });
    mic.current = h;
    if (!h) { toast(voice.whyNot() + ' 先用打字回答。'); return; }
    setRec(true);
  }
  function stopMic() {
    const m = mic.current; if (!m) return;
    mic.current = null; setRec(false);
    m.stop().then(t => { if (t) return send(t); setLive(''); const why = voice.missText(m.info()); if (why) toast(why); });
  }
  async function finish() {
    ctl.current?.abort(); voice.hush(); setOver(true);
    if (!mine.length) { onDone?.({}); return; }
    setEvalBusy(true);
    try {
      const r = await ai.askJSON(ai.chatEvalPrompt({ lines: mine, target: st.target }), { tier: st.aiTier });
      keep(r); setEvalR(r || {});
    } catch (e) { toast(ai.errText(e)); setEvalR({ summary: '這次沒拿到外師回饋，但你已經開口了，這才是重點。' }); }
    setEvalBusy(false);
  }
  useKeys({
    ' ': e => { if (e.repeat) return; startMic(); },
    'up:Space': () => stopMic(),
  }, [busy]);

  if (evalBusy) return html`<div class="card center"><${Spinner} label="外師在整理你今天說過的話…"/></div>`;
  if (evalR) return html`<${Feedback} r=${evalR} onDone=${() => onDone?.({ turns: mine.length })}/>`;

  if (!msgs.length) return html`<section class="stage-copy wide">
    <p class="eyebrow">${mode === 'class' ? 'FSI 小班・1 位外師＋5 位同學＋你' : 'FSI 一對一'}</p>
    <h2>${mode === 'class' ? '今天的小班課' : '跟 Ms. Hart 聊'}</h2>
    <p>主題：<b>${t.zh}</b>（${t.en}）。${mode === 'class' ? '同學會先講、有時會講錯，外師會自然地幫他們改；最後一定輪到你。' : '外師只講一兩句就把話丟回給你。'}</p>
    <ul class="rules">
      <li>不翻譯、不查字典。說錯沒關係，外師會用「換個說法再說一次」的方式幫你改（recast）。</li>
      <li>${voice.canListen() ? html`按住 <${Kbd} k="Space"/> 說話，放開送出；或在下面打字。` : `${voice.whyNot()} 在下面打字回答，同時「大聲唸出你打的字」。`}</li>
      <li>大約 ${minutes} 分鐘。時間到按「下課」，外師會整理你的錯誤和要練的句型。</li>
    </ul>
    ${!ai.aiOn() && html`<p class="warnline">外師課需要 Claude。這個視窗目前沒有連上（看側欄的 AI 狀態）。</p>`}
    <button class="btn primary big" disabled=${!ai.aiOn()} onClick=${() => { ai.sampler(); ask([]); }}>進教室</button>
  </section>`;

  return html`<section class="talk">
    <div class="talk-head">
      <div class="faces">${(mode === 'class' ? ['teacher', 'kenji', 'ana', 'minjun', 'omar', 'lena'] : ['teacher']).map(k => html`<span class=${'av' + (speaker === k ? ' on' : '')} style=${`--c:${CAST[k].color}`} title=${CAST[k].name}>${CAST[k].name[0]}</span>`)}<span class=${'av you' + (rec ? ' on' : '')}>你</span></div>
      <span class=${'timer' + (left <= 0 ? ' over' : '')}><${Icon} n="clock"/> ${left > 0 ? mmss(left) : '時間到'}</span>
      <button class="btn sm" onClick=${finish}>下課・看回饋</button>
    </div>
    <div class="chat" aria-live="polite">
      ${msgs.map(m => html`<div class=${'msg ' + (m.who === 'you' ? 'me' : '')}>
        ${m.who !== 'you' && html`<b style=${`color:${CAST[m.who]?.color}`}>${CAST[m.who]?.name}</b>`}
        <p>${m.text}</p>
        ${m.who !== 'you' && html`<button class="iconbtn sm" aria-label="再聽一次" onClick=${() => voice.speak(m.text, { who: m.who })}><${Icon} n="speak"/></button>`}
      </div>`)}
      ${busy && html`<div class="msg typing"><i></i><i></i><i></i></div>`}
      <div ref=${end}></div>
    </div>
    <form class="composer" onSubmit=${e => { e.preventDefault(); send(); }}>
      ${rec ? html`<p class="live grow"><${Icon} n="mic"/> ${live || '聽你說…（放開空白鍵送出）'}</p>`
        : html`<input ref=${inputEl} class="grow" type="text" id="talk-input" value=${input} onInput=${e => setInput(e.target.value)} placeholder=${voice.canListen() ? '打字，或在輸入框外按住空白鍵說話' : '用英文回答，打完按 Enter'} autocomplete="off"/>`}
      ${voice.canListen() && html`<button type="button" class=${'btn mic' + (rec ? ' rec' : '')} onPointerDown=${startMic} onPointerUp=${stopMic} onPointerLeave=${() => rec && stopMic()} aria-label="按住說話"><${Icon} n="mic"/></button>`}
      <button class="btn primary" disabled=${busy || !input.trim()}>送出</button>
    </form>
  </section>`;
}

/* ======================= Take an Interview ======================= */
const ANSWER_MS = 45000;
function Interview({ onDone }) {
  const st = store.settings();
  const [set, setSet] = useState(null);
  const [i, setI] = useState(-1);
  const [phase, setPhase] = useState('brief'); // brief | ask | answer | between | eval | result
  const [answers, setAnswers] = useState([]);
  const [text, setText] = useState('');
  const [rec, setRec] = useState(false);
  const [hot, setHot] = useState(false);
  const [res, setRes] = useState(null);
  const mic = useRef(null), alive = useRef(true);
  const [mode, setMode] = useState(() => (answerMode() === 'ptt' ? 'mic' : answerMode() === 'type' ? 'type' : 'say'));
  const [left, setLeft] = useCountdown(ANSWER_MS, phase === 'answer', () => stopAnswer());
  useEffect(() => { C.interviewSet().then(setSet); return () => { alive.current = false; voice.hush(); mic.current?.stop(); }; }, []);

  async function ask(n) {
    setI(n); setText(''); setPhase('ask');
    if (n === 0 && set.intro) await voice.speak(set.intro);
    await voice.speak(set.questions[n]);
    if (!alive.current) return;
    setLeft(ANSWER_MS); setPhase('answer'); sfx('tick');
  }
  function startMic() {
    if (mic.current) return;
    setHot(false);
    mic.current = voice.listen({ onText: setText, onListening: () => setHot(true), onEnd: (t, r) => { if (!t && r !== 'stopped' && mic.current) { mic.current = null; setRec(false); toast(voice.missText({ heard: false, reason: r })); } } });
    if (!mic.current) { toast(voice.whyNot() + ' 先改成「說出口」。'); setMode('say'); return; }
    setRec(true);
  }
  async function stopAnswer() {
    if (phase !== 'answer') return;
    setPhase('between');
    let t = text;
    if (mic.current) {
      const m = mic.current; mic.current = null; setRec(false); t = (await m.stop()) || t;
      const why = !t && voice.missText(m.info()); if (why) toast(why);
    }
    sfx('chime');
    const next = answers.concat({ q: set.questions[i], a: t.trim() });
    setAnswers(next);
    if (i + 1 < set.questions.length) { setTimeout(() => alive.current && ask(i + 1), 1500); }
    else evaluate(next);
  }
  async function evaluate(qa) {
    const any = qa.some(x => x.a);
    if (!any || !ai.aiOn()) { setRes({ offline: true }); setPhase('result'); return; }
    setPhase('eval');
    try {
      const r = await ai.askJSON(ai.interviewEvalPrompt({ intro: set.intro, qa, target: st.target }), { tier: st.aiTier });
      keep(r); setRes(r || { offline: true });
    } catch (e) { toast(ai.errText(e)); setRes({ offline: true }); }
    setPhase('result');
  }
  useKeys({
    ' ': e => {
      if (e.repeat) return;
      if (phase === 'brief' && set) return ask(0);
      if (phase === 'answer') {
        if (mode === 'mic' && !rec) return startMic();
        return stopAnswer();
      }
    },
  }, [phase, set, mode, rec, text, i, answers]);

  if (!set) return html`<div class="card center"><${Spinner} label="外師在準備面試題…"/></div>`;
  if (phase === 'eval') return html`<div class="card center"><${Spinner} label="外師在聽你的四段回答…"/></div>`;
  if (phase === 'result') {
    if (res.offline) return html`<section class="feedback">
      <h2>面試完成</h2>
      <p>${ai.aiOn() ? '沒有收到回答內容，所以外師沒辦法評。' : '沒有連上 Claude，這次沒有外師評分。'}用下面的框架檢查剛才的四段：</p>
      <ol class="pats"><li><b>第一秒就開口</b><span>Personally, I’d say… / To be honest, I’ve never really thought about it, but…</span></li>
        <li><b>一個主張＋兩個理由</b><span>The main reason is… On top of that…</span></li>
        <li><b>一個具體例子</b><span>For example, last semester I…</span></li>
        <li><b>收尾回到問題</b><span>So overall, that’s why I think…</span></li></ol>
      <button class="btn primary" onClick=${() => onDone?.({})}>完成</button></section>`;
    return html`<${Feedback} r=${res} onDone=${() => onDone?.({ band: res.band })}
      extra=${res.model && html`<div><h3>Q4 示範回答</h3><p class="model">${res.model} <button class="iconbtn sm" aria-label="唸出來" onClick=${() => voice.speak(res.model)}><${Icon} n="speak"/></button></p></div>`}/>`;
  }
  if (phase === 'brief') return html`<section class="stage-copy wide">
    <p class="eyebrow">Speaking・Take an Interview</p>
    <h2>${set.topic}：4 題，每題 45 秒，沒有準備時間</h2>
    <p>聽到題目就開口。框架：<b>主張 → 理由 → 例子 → 收尾</b>。卡住時用填充句爭取時間（That’s a good question…），不要停。</p>
    <${Seg} label="作答方式" value=${mode} onChange=${m => { if (m === 'mic' && !voice.canListen()) { toast(voice.whyNot()); return; } setMode(m); }}
      options=${[['mic', '語音辨識'], ['say', '說出口（不評分）'], ['type', '打字／聽寫']]}/>
    <p class="mute small">${mode === 'say' ? '只計時，不會送給外師評分。' : mode === 'type' ? '打字比說話慢，練的是結構。' : '按空白鍵開始錄，再按一次結束。'}</p>
    <button class="btn primary big" onClick=${() => ask(0)}>開始面試 <${Kbd} k="Space"/></button>
  </section>`;
  return html`<section class="interview">
    <p class="eyebrow">第 ${i + 1} / ${set.questions.length} 題</p>
    <h2 class="q">${set.questions[i]}</h2>
    ${phase === 'ask' && html`<p class="live"><${Icon} n="speak"/> 外師提問中…</p>`}
    ${phase === 'between' && html`<p class="mute">下一題…</p>`}
    ${phase === 'answer' && html`<div class="answer-zone">
      <${Ring} left=${left} total=${ANSWER_MS} size=${110}><b>${Math.ceil(left / 1000)}</b></${Ring}>
      ${mode === 'type' ? html`<textarea id="iv-text" rows="5" value=${text} onInput=${e => setText(e.target.value)} placeholder="開始打…" autofocus></textarea>`
        : mode === 'mic' ? html`<p class="live">${rec ? html`<${Icon} n="mic"/> ${text || (hot ? '聽你說…' : '開麥克風中…')}` : html`按 <${Kbd} k="Space"/> 開始說`}</p>`
        : html`<p class="hint">大聲回答。說完按 <${Kbd} k="Space"/>。</p>`}
      <button class="btn" onClick=${() => (mode === 'mic' && !rec ? startMic() : stopAnswer())}>${mode === 'mic' && !rec ? '開始說' : '說完了，下一題'}</button>
    </div>`}
  </section>`;
}

/* ======================= Writing: email and academic discussion ======================= */
function Writing({ task, onDone }) {
  const st = store.settings();
  const minutes = task === 'email' ? 7 : 10;
  const [set, setSet] = useState(null);
  const key = 'w:' + task;
  const [text, setText] = useState(store.draft(key));
  const [started, setStarted] = useState(!!store.draft(key));
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [left] = useCountdown(minutes * 60000, started && !res && !busy, () => { sfx('chime'); toast('時間到。考試時這裡就交卷了；寫完最後一句就送出。'); });
  useEffect(() => { (task === 'email' ? C.emailSet() : C.discussionSet()).then(setSet); }, []);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const goal = task === 'email' ? '約 120–150 字' : '至少 100 字';
  const promptText = !set ? '' : task === 'email'
    ? `${set.situation}\nWrite an email to ${set.to}. In your email: ${set.tasks.join(' ')}`
    : `${set.course}\n${set.professor.name}: ${set.professor.text}\n${set.students.map(x => `${x.name}: ${x.text}`).join('\n')}`;
  async function submit() {
    if (!words) return;
    if (!ai.aiOn()) { setRes({ offline: true }); return; }
    setBusy(true);
    try {
      const r = await ai.askJSON(ai.writingEvalPrompt({ task, prompt: promptText, text, minutes, target: st.target }), { tier: st.aiTier });
      keep(r); setRes(r || { offline: true }); store.clearDraft(key);
    } catch (e) { toast(ai.errText(e)); }
    setBusy(false);
  }
  if (!set) return html`<div class="card center"><${Spinner} label="外師在出題…"/></div>`;
  if (busy) return html`<div class="card center"><${Spinner} label="外師在改你的文章…"/></div>`;
  if (res && !res.offline) return html`<${Feedback} r=${res} onDone=${() => onDone?.({ band: res.band })}
    onAgain=${() => { setRes(null); setText(''); }}
    extra=${res.upgraded && html`<div><h3>升級版（保留你的想法）</h3><p class="model">${res.upgraded}</p></div>`}/>`;
  if (res?.offline) return html`<section class="feedback"><h2>對照檢查表</h2>
    <p>沒有連上 Claude，自己對照：</p>
    <ul class="checks">${(task === 'email'
      ? ['開頭稱呼＋一句說明目的', '三個任務各寫一段、各有細節', '語氣有禮貌（I was wondering if… / Would it be possible to…）', '結尾感謝＋署名']
      : ['第一句表態（I agree with Claire that… / I see it differently…）', '一個原創理由，不重複同學的', '一個具體例子', '回應一位同學的論點', '至少 100 字'])
      .map(x => html`<li><label><input type="checkbox"/> ${x}</label></li>`)}</ul>
    <button class="btn primary" onClick=${() => onDone?.({})}>完成</button></section>`;
  return html`<section class="writing">
    <div class="w-prompt">
      <p class="eyebrow">Writing・${task === 'email' ? 'Write an Email' : 'Academic Discussion'}${set.ai ? '・AI 外師出題' : ''}</p>
      ${task === 'email' ? html`<p>${set.situation}</p><p class="small mute">${set.zh}</p><p>Write an email to <b>${set.to}</b>. In your email, do the following:</p><ul>${set.tasks.map(x => html`<li>${x}</li>`)}</ul>`
        : html`<p class="mute small">${set.course}</p><div class="post prof"><b>${set.professor.name}</b><p>${set.professor.text}</p></div>
          ${set.students.map(x => html`<div class="post"><b>${x.name}</b><p>${x.text}</p></div>`)}`}
    </div>
    <div class="w-pad">
      <div class="row between"><span class=${'timer' + (left <= 0 ? ' over' : '')}><${Icon} n="clock"/> ${started ? mmss(left) : `${minutes}:00`}</span><span class="small">${words} 字・${goal}</span></div>
      <textarea id=${'w-' + task} spellcheck="false" value=${text} onFocus=${() => setStarted(true)} onInput=${e => { setText(e.target.value); setStarted(true); store.setDraft(key, e.target.value); }}
        placeholder=${task === 'email' ? 'Dear …,\n\nI am writing to …' : 'I agree with … that … because …'}></textarea>
      <p class="small mute">拼字檢查已關閉，跟考場一樣。${task === 'email' ? '先寫三個任務的關鍵句，再補細節。' : '先表態，再給一個「同學沒講過」的理由和例子。'}</p>
      <button class="btn primary" disabled=${!words} onClick=${submit}>${ai.aiOn() ? '交給外師批改' : '交卷，自我檢查'}</button>
    </div>
  </section>`;
}

/** The coach stage. mode: class | 1on1 | interview | discussion | email */
export function Coach({ topic, minutes = 10, mode: m0, onDone, onSkip, pick = true }) {
  const [mode, setMode] = useState(m0 || C.coachMode(topic));
  const [key, setKey] = useState(0);
  const body = mode === 'interview' ? html`<${Interview} key=${key} onDone=${onDone}/>`
    : mode === 'discussion' || mode === 'email' ? html`<${Writing} key=${mode + key} task=${mode} onDone=${onDone}/>`
    : html`<${Talk} key=${mode + key} mode=${mode} topic=${topic} minutes=${minutes} onDone=${onDone}/>`;
  return html`<div class="coach">
    ${pick && html`<div class="row gap wrap coach-pick"><${Seg} label="外師課內容" value=${mode} onChange=${v => { setMode(v); setKey(k => k + 1); }} options=${COACH_MODES}/>${onSkip && html`<button class="btn ghost sm" onClick=${onSkip}>跳過</button>`}</div>`}
    ${body}
  </div>`;
}
