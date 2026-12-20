// FSI pattern drill with the 3-second rule, run as a small class: the instructor (Ms. Hart),
// five classmates and you. Classmates sometimes answer, sometimes get it wrong, and then it is
// your turn to say it right. Answers: hold Space and speak (auto-checked), say it aloud and
// self-check, or type.
import { html, useState, useEffect, useRef } from '../../vendor/preact-htm.js';
import * as store from '../store.js';
import * as ai from '../ai.js';
import * as voice from '../voice.js';
import * as noise from '../noise.js';
import { check, sfx, sec, median, shuffle, rnd } from '../lib.js';
import { Icon, Ring, Kbd, Seg, Spinner, toast, useKeys } from '../ui.js';
import { DRILL_TYPES } from '../ai.js';
import { CAST, MATES } from '../voice.js';

const TYPE_ZH = { sub: '替換', tra: '轉換', res: '回應', exp: '擴展', mix: '複習' };

export function answerMode() {
  const a = store.settings().answer;
  if (a === 'auto') return voice.canListen() ? 'ptt' : 'say';
  if (a === 'ptt' && !voice.canListen()) return 'say';
  return a;
}

/** What the instructor says to cue an item. */
function cueLine(pack, it, outOfOrder) {
  const t = pack.type === 'mix' ? (it.from ? 'sub' : it.p ? 'tra' : 'res') : pack.type;
  if (t === 'sub' || t === 'exp') return (outOfOrder && it.from ? it.from + ' … ' : '') + it.c;
  if (t === 'tra') return it.c && !/^(passive|if…|mixed)$/i.test(it.c) ? `${it.p} … ${it.c}` : it.p;
  return it.p;
}

function NoiseBar() {
  const st = store.settings();
  return html`<div class="noisebar" title="噪音訓練（海豹 2）">
    <${Icon} n="wave"/>
    <${Seg} label="噪音" value=${st.noise} onChange=${v => { store.setSettings({ noise: v }); noise.play(v, st.noiseVol); }}
      options=${[[0, '靜'], [1, '雨'], [2, '人聲'], [3, '咖啡館']]}/>
    <input type="range" min="0" max="1" step="0.05" value=${st.noiseVol} aria-label="噪音音量"
      onInput=${e => { const v = +e.target.value; noise.setVolume(v); store.setSettings({ noiseVol: v }); }}/>
  </div>`;
}

function Classroom({ speaker, line, you }) {
  const seats = ['kenji', 'ana', 'minjun', 'you', 'omar', 'lena'];
  return html`<div class="room" aria-label="教室">
    <div class=${'seat teacher' + (speaker === 'teacher' ? ' on' : '')}>
      <span class="av" style=${`--c:${CAST.teacher.color}`}>H</span><b>Ms. Hart</b><small>外師</small>
    </div>
    <div class="desks">${seats.map(s => s === 'you'
      ? html`<div class=${'seat you' + (you ? ' on' : '')}><span class="av">你</span><b>你</b><small>學員 6</small></div>`
      : html`<div class=${'seat' + (speaker === s ? ' on' : '')}><span class="av" style=${`--c:${CAST[s].color}`}>${CAST[s].name[0]}</span><b>${CAST[s].name}</b><small>${CAST[s].zh}</small></div>`)}
    </div>
    ${line && html`<div class="bubble" aria-live="polite"><b style=${`color:${CAST[speaker]?.color || 'var(--ink)'}`}>${CAST[speaker]?.name || '你'}</b> ${line}</div>`}
  </div>`;
}

/**
 * Runs one pack. onDone({title,type,n,ok,fast,lats,misses}) when the pass ends or the learner stops.
 * deadline: a time (ms) after which no new pass starts.
 */
export function DrillRun({ pack, onDone, onQuit, deadline, compact }) {
  const st = store.settings();
  const limit = st.limit;
  const [mode, setMode] = useState(answerMode());
  const [phase, setPhase] = useState('intro'); // intro | cue | mate | wait | listen | reveal | summary
  const [queue, setQueue] = useState(() => pack.items.map((it, i) => ({ it, i, tries: 0 })));
  const [pos, setPos] = useState(0);
  const [speaker, setSpeaker] = useState('teacher');
  const [line, setLine] = useState('');
  const [said, setSaid] = useState('');
  const [verdict, setVerdict] = useState(null); // ok | close | no | slow
  const [lat, setLat] = useState(0);
  const [left, setLeft] = useState(limit);
  const [paused, setPaused] = useState(false);
  const [fix, setFix] = useState(false); // fixing a classmate's error
  const [log, setLog] = useState([]); // {it, given, res, lat}
  const [judging, setJudging] = useState(false);
  const [pass, setPass] = useState(1);
  const [hot, setHot] = useState(false); // the microphone is really open
  const t0 = useRef(0), first = useRef(0), mic = useRef(null), typed = useRef(null), alive = useRef(true), cueToken = useRef(0);
  const cur = queue[pos];
  const it = cur?.it;
  const classMode = st.classMode;
  // Timers and awaited speech read the latest values from here, never from an old render.
  const R = useRef({});
  Object.assign(R.current, { pos, queue, it, verdict, lat, log, mode, said });
  if (R.current.phase === undefined) R.current.phase = phase;
  const go = ph => { R.current.phase = ph; setPhase(ph); };

  useEffect(() => () => { alive.current = false; voice.hush(); mic.current?.stop(); }, []);
  useEffect(() => { if (st.noise > 0) noise.play(st.noise, st.noiseVol); return () => noise.stop(); }, []);

  // countdown for the 3-second rule
  useEffect(() => {
    if (phase !== 'wait' || paused) return;
    const iv = setInterval(() => {
      const el = performance.now() - t0.current;
      setLeft(Math.max(0, limit - el));
      if (!first.current && el > limit + 6000) reveal('', true); // nothing said: the instructor gives the answer and moves on
    }, 50);
    return () => clearInterval(iv);
  }, [phase, paused, pos]);

  async function say(who, text) {
    if (!alive.current) return;
    setSpeaker(who); setLine(text);
    await voice.speak(text, { who });
  }

  async function startItem(p = pos, q = queue) {
    const c = q[p];
    if (!c) return finish();
    const token = ++cueToken.current;
    setSaid(''); setVerdict(null); R.current.verdict = null; setFix(false); setLat(0); setLeft(limit); first.current = 0;
    R.current.pos = p; R.current.queue = q; R.current.it = c.it;
    go('cue');
    const outOfOrder = c.i !== (q[p - 1]?.i ?? -1) + 1;
    const text = cueLine(pack, c.it, outOfOrder);
    // classmate's turn now and then: they answer; if wrong, you fix it
    const mateTurn = classMode && c.tries === 0 && Math.random() < 0.3;
    await say('teacher', text);
    if (token !== cueToken.current || !alive.current) return;
    if (mateTurn) {
      const m = MATES[rnd(MATES.length)];
      const wrong = c.it.e && Math.random() < 0.65;
      go('mate');
      await say(m, wrong ? c.it.e : c.it.a);
      if (token !== cueToken.current || !alive.current) return;
      if (!wrong) {
        await say('teacher', 'Good.');
        if (token !== cueToken.current) return;
        return advance(p, q, true);
      }
      await say('teacher', 'Not quite. You?');
      if (token !== cueToken.current) return;
      setFix(true);
    }
    setSpeaker('you'); setLine('');
    t0.current = performance.now();
    go('wait');
    if (R.current.mode === 'type') setTimeout(() => typed.current?.focus(), 0);
  }

  function begin() {
    if (R.current.phase !== 'intro') return;
    (async () => {
      if (pack.instr) await say('teacher', pack.instr);
      if (pack.base && alive.current) { await say('teacher', pack.base); }
      startItem(0);
    })();
    go('cue');
  }

  function stamp() { if (!first.current) first.current = performance.now() - t0.current; }

  function reveal(given, timedOut) {
    const ph = R.current.phase, it = R.current.it;
    if (ph !== 'wait' && ph !== 'listen') return;
    const l = first.current || performance.now() - t0.current;
    setLat(l);
    let res;
    if (R.current.mode === 'say') res = timedOut ? 'no' : 'pending';
    else { res = check(given, it); if (res === 'close' && pack.strict) res = 'no'; }
    setSaid(given);
    setVerdict(res); R.current.verdict = res; R.current.lat = l;
    go('reveal');
    if (res === 'pending') {
      voice.speak(it.a, { who: 'teacher' });
      if (st.autoOk) autoTimer.current = setTimeout(() => judgeSelf(true), 2600);
    } else settle(res, given, l);
  }
  const autoTimer = useRef(0);
  function judgeSelf(ok) {
    clearTimeout(autoTimer.current);
    if (R.current.phase !== 'reveal' || R.current.verdict !== 'pending') return;
    const res = ok ? 'ok' : 'no';
    setVerdict(res); R.current.verdict = res;
    settle(res, '', R.current.lat);
  }
  function settle(res, given, l) {
    const it = R.current.it;
    const good = res === 'ok' || res === 'close';
    const fast = l <= limit;
    sfx(good ? (fast ? 'good' : 'slow') : 'bad');
    setLog(x => x.concat({ it, given, res, lat: l, fast }));
    if (!good) voice.speak(it.a, { who: 'teacher' });
    else if (!fast && Math.random() < 0.5) voice.speak('Faster!', { who: 'teacher' });
    const wait = good ? (R.current.mode === 'say' ? 500 : 900) : 2600;
    setTimeout(() => { if (alive.current) advance(R.current.pos, R.current.queue, good && fast); }, wait);
  }
  function advance(p, q, clean) {
    let nq = q;
    if (!clean && q[p] && q[p].tries < 2) {
      // wrong or slow: comes back a few items later
      const back = { ...q[p], tries: q[p].tries + 1 };
      const at = Math.min(q.length, p + 3 + rnd(2));
      nq = q.slice(0, at).concat(back, q.slice(at));
      setQueue(nq);
    }
    const np = p + 1;
    setPos(np); R.current.pos = np; R.current.queue = nq;
    if (np >= nq.length) return finish(nq);
    startItem(np, nq);
  }

  function finish() {
    voice.hush();
    go('summary');
    setSpeaker('teacher'); setLine('');
  }

  // after the pass: the instructor double-checks answers the page marked wrong
  useEffect(() => {
    if (phase !== 'summary') return;
    const rows = log.filter(r => r.res === 'no' && r.given);
    if (!rows.length || !ai.aiOn()) return;
    setJudging(true);
    ai.askJSON(ai.judgePrompt(rows.map(r => ({ instr: r.it.instr || pack.instr, p: r.it.p || r.it.from, c: r.it.c, a: r.it.a, given: r.given }))), { tier: 'default' })
      .then(list => {
        if (!Array.isArray(list)) return;
        const okSet = new Map(list.filter(x => x && x.ok).map(x => [rows[x.i], x.why || '']));
        if (okSet.size) setLog(L => L.map(r => (okSet.has(r) ? { ...r, res: 'ok', why: okSet.get(r) } : r)));
      })
      .catch(() => {})
      .finally(() => setJudging(false));
  }, [phase]);

  const n = log.length, okN = log.filter(r => r.res === 'ok' || r.res === 'close').length;
  const fastN = log.filter(r => (r.res === 'ok' || r.res === 'close') && r.fast).length;
  const lats = log.map(r => r.lat);

  const recorded = useRef(false);
  function record() {
    if (recorded.current) return null;
    recorded.current = true;
    const misses = log.filter(r => r.res === 'no').map(r => r.it);
    const result = { title: pack.title, type: pack.type, n, ok: okN, fast: fastN, lats, misses, pattern: pack.pattern };
    if (n) store.recordDrill(result);
    if (misses.length) store.addWeak(misses.map(m => ({ p: m.p, c: m.c, a: m.a, alts: m.alts, k: m.k, from: m.from, instr: m.instr || pack.instr })));
    const good = log.filter(r => r.res !== 'no').map(r => r.it.a);
    if (good.length && pack.id === 'weak') store.clearWeak(good);
    store.addItems([{ t: pack.pattern || pack.title, k: 'pattern' }, ...misses.slice(0, 3).map(m => ({ t: m.a, k: 'sentence' }))]);
    return result;
  }
  function done(again) {
    const result = record() || { title: pack.title, type: pack.type, n, ok: okN, fast: fastN, lats, misses: [] };
    if (again) {
      recorded.current = false;
      const q = (pack.type === 'sub' || pack.type === 'exp' ? pack.items : shuffle(pack.items)).map((x, i) => ({ it: x, i, tries: 0 }));
      setQueue(q); setPos(0); setLog([]); setPass(p => p + 1);
      R.current.log = [];
      startItem(0, q);
      return;
    }
    onDone?.(result);
  }

  const pausedAt = useRef(0);
  function togglePause() {
    voice.hush();
    setPaused(p => {
      if (!p) pausedAt.current = performance.now();
      else t0.current += performance.now() - pausedAt.current;
      return !p;
    });
  }
  function primeMic() {
    voice.primeMic().then(r => toast(r ? voice.reasonText(r) : '麥克風可以用了。按住空白鍵說英文。'));
  }
  // keys
  useKeys({
    ' ': (e, ud) => {
      if (e.repeat) return;
      if (R.current.phase === 'intro') return begin();
      if (R.current.phase === 'summary') return done(false);
      if (R.current.phase === 'wait' && mode === 'say') { stamp(); return reveal(''); }
      if (R.current.phase === 'reveal' && R.current.verdict === 'pending') return judgeSelf(true);
      if (R.current.phase === 'wait' && mode === 'ptt' && !mic.current) {
        stamp(); setHot(false);
        mic.current = voice.listen({ onText: t => setSaid(t), onListening: () => setHot(true) });
        if (!mic.current) { toast(voice.whyNot() + ' 先改成「說出口＋自評」。'); setMode('say'); first.current = 0; return; }
        go('listen');
      }
    },
    'up:Space': () => {
      if (R.current.phase === 'listen' && mic.current) {
        const m = mic.current; mic.current = null;
        m.stop().then(t => {
          const inf = m.info();
          if (!t && !inf.heard) {
            // Nothing was heard because the microphone never opened (Claude asked for it, or the
            // key was let go too soon): no grade, the same item again.
            const r = inf.consent ? 'consent' : !inf.reason || inf.reason === 'stopped' ? 'silent' : inf.reason;
            const hard = voice.hardFail(inf) || !voice.canListen();
            toast(voice.reasonText(r) + (hard ? ' 先改成「說出口＋自評」。' : ''));
            if (hard) setMode('say');
            if (R.current.phase !== 'listen') return;
            setSaid(''); first.current = 0; t0.current = performance.now(); setLeft(limit);
            return go('wait');
          }
          reveal(t || R.current.said);
        });
      }
    },
    Enter: () => {
      if (R.current.phase === 'intro') return begin();
      if (R.current.phase === 'reveal' && R.current.verdict === 'pending') return judgeSelf(true);
      if (R.current.phase === 'summary') return done(false);
    },
    j: () => { if (R.current.phase === 'reveal' && R.current.verdict === 'pending') judgeSelf(true); },
    f: () => { if (R.current.phase === 'reveal' && R.current.verdict === 'pending') judgeSelf(false); },
    x: () => { if (R.current.phase === 'reveal' && R.current.verdict === 'pending') judgeSelf(false); },
    Backspace: () => { if (R.current.phase === 'reveal' && R.current.verdict === 'pending') judgeSelf(false); else return false; },
    r: () => { if (R.current.phase === 'wait' && R.current.it) voice.speak(cueLine(pack, R.current.it, true), { who: 'teacher' }); },
    Escape: () => togglePause(),
  }, [phase, mode, verdict, pos, queue, said, lat, log]);

  if (!pack.items.length) return html`<div class="card">這組題目是空的。</div>`;

  const showText = !st.listenOnly || phase === 'reveal';
  const T = DRILL_TYPES[pack.type] || { en: 'Review', zh: '複習' };
  const progress = Math.min(1, pos / queue.length);

  if (phase === 'summary') {
    const acc = n ? Math.round(100 * okN / n) : 0, on = n ? Math.round(100 * fastN / n) : 0;
    const misses = log.filter(r => r.res === 'no');
    const clean = on >= 90;
    const more = !deadline || Date.now() < deadline;
    return html`<section class="drill-sum">
      <div class="sum-head">
        <div><p class="eyebrow">${T.zh}・第 ${pass} 輪</p><h2>${pack.title}</h2><p class="mute">${pack.pattern}</p></div>
        <div class="bigstats">
          <div><b>${on}%</b><span>3 秒內答對</span></div>
          <div><b>${acc}%</b><span>答對</span></div>
          <div><b>${lats.length ? sec(median(lats)) : '–'}s</b><span>反應中位數</span></div>
        </div>
      </div>
      ${judging && html`<${Spinner} label="外師在複核被判錯的答案…"/>`}
      <p class=${clean ? 'okline' : 'warnline'}>${clean ? '這個句型已經進入反射區。下次會變更快。' : 'FSI 標準是 90% 以上 3 秒內答對。錯的和慢的會在明天的複習包再出現。'}</p>
      ${misses.length > 0 && html`<div class="misses"><h3>要再練的句子</h3>${misses.map(r => html`<div class="miss">
        <p class="mute small">${r.it.p || r.it.from || ''} ${r.it.c ? '→ ' + r.it.c : ''}</p>
        <p><b>${r.it.a}</b></p>${r.given && html`<p class="small">你說：${r.given}</p>`}</div>`)}</div>`}
      ${log.some(r => r.why) && html`<div class="misses"><h3>外師複核：這些說法也可以</h3>${log.filter(r => r.why).map(r => html`<div class="miss"><p>${r.given}</p><p class="small mute">${r.why}</p></div>`)}</div>`}
      <div class="row gap">
        ${(!clean || !compact) && more && html`<button class="btn" onClick=${() => done(true)}>再跑一輪</button>`}
        <button class="btn primary" onClick=${() => done(false)}>${compact ? '下一組' : '完成'} <${Kbd} k="Space"/></button>
      </div>
    </section>`;
  }

  return html`<section class=${'drill' + (paused ? ' paused' : '')}>
    <div class="drill-top">
      <div class="grow"><p class="eyebrow">${T.zh} · ${T.en}${pack.ai ? ' · AI 外師出題' : ''}</p><h2>${pack.title}</h2></div>
      <${Seg} label="作答方式" value=${mode} onChange=${m => { if (m === 'ptt' && !voice.canListen()) { toast(voice.whyNot()); return; } setMode(m); }}
        options=${[['ptt', '按住說'], ['say', '說出口＋自評'], ['type', '打字／聽寫']]}/>
      ${onQuit && html`<button class="btn ghost sm" onClick=${onQuit}>離開</button>`}
    </div>
    <div class="bar"><i style=${`width:${progress * 100}%`}></i></div>
    <div class="drill-body">
      <div class="stage-main">
        ${phase === 'intro' ? html`<div class="intro">
          <p class="pattern">${pack.pattern}</p>
          ${pack.use && html`<p class="use">${pack.use}</p>`}
          ${pack.base && html`<p class="base">起始句：<b>${pack.base}</b></p>`}
          <p class="mute">${pack.instr}</p>
          <ul class="rules">
            <li>外師說提示，你要在 <b>${sec(limit)} 秒</b>內開口。重點不是答對，是答快。</li>
            <li>${mode === 'ptt' ? html`<b>按住 <${Kbd} k="Space"/> 說</b>，放開就判分。` : mode === 'say' ? html`<b>大聲說出來</b>，再按 <${Kbd} k="Space"/> 看答案；說錯按 <${Kbd} k="F"/>。` : html`打字（或用系統聽寫說進框裡）後按 <${Kbd} k="Enter"/>。`}</li>
            ${classMode && html`<li>同學有時會先答；答錯時外師會說 “You?”——換你修正。</li>`}
          </ul>
          ${mode === 'ptt' && voice.listenKind() === 'claude' && !voice.micOk() && html`<p class="micprime"><button class="btn sm" onClick=${primeMic}><${Icon} n="mic"/> 先允許麥克風（只要一次）</button>
            <span class="small mute">第一次用時 Claude 會問能不能用麥克風，用滑鼠點這裡回答，之後按住空白鍵就能直接說。</span></p>`}
          ${mode === 'type' && !voice.canListen() && html`<p class="small mute">想用說的：${voice.osDictation()}</p>`}
          <button class="btn primary big" onClick=${begin}>開始 <${Kbd} k="Space"/></button>
        </div>` : html`<div class="cuebox">
          ${it?.from && showText && html`<p class="from">${it.from}</p>`}
          ${it?.p && pack.type !== 'sub' && pack.type !== 'exp' && showText && html`<p class="prompt">${it.p}</p>`}
          ${it?.c && showText && html`<p class="cue">${it.c}</p>`}
          ${!showText && html`<p class="cue mute">（只聽不看）<button class="link" onClick=${() => voice.speak(cueLine(pack, it, true))}>再聽一次 R</button></p>`}
          ${fix && html`<p class="fixtag">同學答錯了。你來說對的版本。</p>`}
          <div class="answer-zone">
            ${(phase === 'wait' || phase === 'listen') && html`<${Ring} left=${left} total=${limit} size=${96} color=${left > 0 ? 'var(--blood)' : 'var(--warn)'}>
              <b>${left > 0 ? sec(left) : '快！'}</b></${Ring}>`}
            ${phase === 'wait' && mode === 'type' && html`<form class="typeform" onSubmit=${e => { e.preventDefault(); reveal(typed.current.value); }}>
              <input ref=${typed} type="text" autocomplete="off" spellcheck="false" aria-label="你的答案" onInput=${stamp} placeholder="打出整句，Enter 送出"/>
            </form>`}
            ${phase === 'wait' && mode === 'ptt' && html`<p class="hint">按住 <${Kbd} k="Space"/> 說</p>`}
            ${phase === 'wait' && mode === 'say' && html`<p class="hint">大聲說出來，然後按 <${Kbd} k="Space"/></p>`}
            ${phase === 'listen' && html`<p class=${'live' + (hot ? '' : ' cold')}><${Icon} n="mic"/> ${said || (hot ? '聽你說…' : '開麥克風中…等這行變紅再說')}</p>`}
            ${phase === 'reveal' && html`<div class=${'verdict ' + (verdict === 'pending' ? '' : verdict === 'no' ? 'bad' : 'good')}>
              <p class="ans">${it.a}</p>
              ${said && html`<p class="small">你說：${said}</p>`}
              <p class="small mute">${sec(lat)} 秒${lat > limit ? '・太慢了' : ''}${verdict === 'close' ? '・差一點，算你對' : ''}</p>
              ${verdict === 'pending' && html`<div class="row gap"><button class="btn sm" onClick=${() => judgeSelf(true)}>說對了 <${Kbd} k="Space"/></button><button class="btn sm ghost" onClick=${() => judgeSelf(false)}>說錯了 <${Kbd} k="F"/></button></div>`}
            </div>`}
          </div>
        </div>`}
      </div>
      <aside class="stage-side">
        ${classMode && html`<${Classroom} speaker=${phase === 'wait' || phase === 'listen' ? 'you' : speaker} line=${line} you=${phase === 'wait' || phase === 'listen'}/>`}
        <${NoiseBar}/>
        <div class="tally"><span><b>${okN}</b>/${n} 答對</span><span><b>${fastN}</b> 準時</span><span>第 ${pos + 1}/${queue.length} 題</span></div>
        <p class="small mute"><${Kbd} k="R"/> 再聽一次・<${Kbd} k="Esc"/> 暫停</p>
      </aside>
    </div>
    ${paused && html`<div class="pause" onClick=${togglePause}><h2>暫停</h2><p>按 Esc 或點一下繼續。</p></div>`}
  </section>`;
}

/** Loads a pack (AI or built-in) with a waiting screen. */
export function PackLoader({ get, children }) {
  const [state, setState] = useState({ p: null, err: null });
  useEffect(() => {
    let live = true;
    get().then(p => live && setState({ p, err: null }), err => live && setState({ p: null, err }));
    return () => { live = false; };
  }, []);
  if (state.err) return children(null, state.err);
  if (!state.p) return html`<div class="card center"><${Spinner} label="外師備課中…（用 Claude 出一組新題，約 5–20 秒）"/></div>`;
  return children(state.p);
}

export { TYPE_ZH };
