// Today's material. Asks the AI instructor for fresh material (one call at a time, started while
// the learner does box breathing), and falls back to the built-in bank whenever that fails.
import * as store from './store.js';
import * as ai from './ai.js';
import { PACKS, packById, KIM, REPEAT, INTERVIEWS, DISCUSSIONS, EMAILS } from './bank.js';
import { topicById } from './playbook.js';
import { studyDay, dayDiff, shuffle } from './lib.js';

const str = x => (typeof x === 'string' ? x.trim() : x == null ? '' : String(x).trim());
const arr = x => (Array.isArray(x) ? x.map(str).filter(Boolean) : []);
const dayN = () => Math.max(0, dayDiff('2026-01-01', studyDay()));
const rot = list => list[dayN() % list.length];

/** Fill in each progressive item's starting sentence, so any item can be drilled on its own. */
export function readyPack(p) {
  const type = p.type;
  let prev = str(p.base);
  const items = (p.items || []).map(it => {
    const o = { p: str(it.p), c: str(it.c), a: str(it.a), alts: arr(it.alts), k: arr(it.k), e: str(it.e), instr: it.instr || p.instr };
    if (type === 'sub' || type === 'exp') { o.from = it.from || prev; prev = o.a; }
    return o;
  }).filter(it => it.a);
  return { ...p, items };
}

function fromAI(raw, type, src) {
  if (!raw || !Array.isArray(raw.items)) throw { code: 'invalid_json' };
  const p = readyPack({
    id: 'ai-' + Date.now().toString(36), type, ai: true,
    title: str(raw.title) || src?.title || 'Pattern drill', pattern: str(raw.pattern) || src?.pattern || '',
    use: str(raw.use) || src?.use || '', instr: str(raw.instr) || src?.instr || '', base: str(raw.base),
    topic: src?.topic, strict: !!src?.strict,
    items: raw.items.slice(0, 20),
  });
  if (p.items.length < 5) throw { code: 'invalid_json' };
  if ((type === 'sub' || type === 'exp') && !p.base) throw { code: 'invalid_json' };
  return p;
}

/* -------- one AI call at a time -------- */
let chain = Promise.resolve();
const memo = {};
function once(kind, make) {
  const k = studyDay() + ':' + kind;
  if (!memo[k]) {
    memo[k] = chain = chain.then(make, make);
    memo[k].catch(() => { delete memo[k]; });
  }
  return memo[k];
}
export const peek = kind => memo[studyDay() + ':' + kind] || null;

/* -------- drills -------- */
export function topicPacks(topicId) {
  const t = topicById(topicId);
  const ids = t.drill.length ? t.drill : ['res-tellask'];
  return ids.map(packById).filter(Boolean);
}
/** Ask for a new pack on the same pattern as a built-in one (or any focus text). */
export function aiPack({ type, focus, src }) {
  const S = store.state();
  const weak = S.weak.slice(-6).map(w => w.a);
  const pats = S.pats.slice(-4).map(p => p.p);
  return ai.askJSON(ai.drillPrompt({ type, focus, n: type === 'tra' && src?.strict ? 16 : 12, weak, pats }), { tier: store.settings().drillTier })
    .then(raw => { const p = fromAI(raw, type, src); store.cachePack(p); return p; });
}
export function todayAIPack(topicId) {
  return once('drill', () => {
    if (!ai.aiOn()) return Promise.reject({ code: 'unavailable' });
    const list = topicPacks(topicId);
    const src = list[dayN() % list.length];
    return aiPack({ type: src.type, focus: `${src.pattern}. ${src.title}. ${src.use}`, src });
  });
}
/** Missed items from earlier days, drilled again (spaced review). */
export function weakPack() {
  const W = store.state().weak.filter(w => w.d !== studyDay()).slice(-12);
  if (W.length < 4) return null;
  return readyPack({ id: 'weak', type: 'mix', title: 'Review: your misses', pattern: '之前答錯或太慢的句子', use: '間隔複習：隔天再練一次，才會變成反射。', instr: 'These are yours from before. Fast now.', items: shuffle(W) });
}

/* -------- Kim's game -------- */
export const KIM_LEVELS = [
  { n: 8, sec: 60 }, { n: 10, sec: 60 }, { n: 12, sec: 60 }, { n: 12, sec: 45 }, { n: 14, sec: 45 }, { n: 15, sec: 30 },
];
export function kimSet(kind = 'read') {
  const lv = KIM_LEVELS[Math.min(store.settings().kimLevel || 0, KIM_LEVELS.length - 1)];
  return once('kim-' + kind, async () => {
    if (!ai.aiOn()) throw { code: 'unavailable' };
    const r = await ai.askJSON(ai.kimPrompt({ n: lv.n, kind }), { tier: 'default' });
    if (!r?.text || !Array.isArray(r.details) || r.details.length < 6) throw { code: 'invalid_json' };
    return { title: str(r.title), kind: str(r.kind), text: str(r.text), ai: true, details: r.details.map(d => ({ cat: str(d.cat), fact: str(d.fact), keys: arr(d.keys).length ? arr(d.keys) : [str(d.fact)] })) };
  }).catch(() => {
    const k = rot(KIM);
    return { ...k, details: k.details.slice(0, Math.min(lv.n, k.details.length)) };
  }).then(k => ({ ...k, sec: lv.sec }));
}

/* -------- reading aloud, listen and repeat -------- */
let passages = null;
async function localPassages() {
  if (!passages) passages = fetch(new URL('../data/passages.json', import.meta.url)).then(r => r.json()).catch(() => []);
  return passages;
}
export function passage() {
  return once('passage', async () => {
    if (!ai.aiOn()) throw { code: 'unavailable' };
    const r = await ai.askJSON(ai.passagePrompt({}), { tier: 'default' });
    if (!r?.text || r.text.split(/\s+/).length < 80) throw { code: 'invalid_json' };
    return { title: str(r.title), field: str(r.field), text: str(r.text), ai: true };
  }).catch(async () => {
    const all = await localPassages();
    if (!all.length) return { title: 'Bioluminescence', field: '海洋生物', text: 'Bioluminescence, the production of light by living organisms, is remarkably widespread in the deep ocean.' };
    // two short passages back to back make a read-aloud of about 150 words
    const i = (dayN() * 2) % all.length;
    const a = all[i], b = all[(i + 1) % all.length];
    return { title: `${a.title} · ${b.title}`, field: `${a.field}・${b.field}`, text: a.text + '\n\n' + b.text };
  });
}
export function repeatSet() {
  return once('repeat', async () => {
    if (!ai.aiOn()) throw { code: 'unavailable' };
    const r = await ai.askJSON(ai.repeatPrompt({}), { tier: 'default' });
    const ss = arr(r?.sentences);
    if (ss.length < 5) throw { code: 'invalid_json' };
    return { context: str(r.context), speaker: str(r.speaker), sentences: ss.slice(0, 7), ai: true };
  }).catch(() => rot(REPEAT));
}

/* -------- coach -------- */
export function interviewSet() {
  return once('interview', async () => {
    if (!ai.aiOn()) throw { code: 'unavailable' };
    const r = await ai.askJSON(ai.interviewPrompt({}), { tier: 'default' });
    const qs = arr(r?.questions);
    if (qs.length < 3) throw { code: 'invalid_json' };
    return { topic: str(r.topic), intro: str(r.intro), questions: qs.slice(0, 4), ai: true };
  }).catch(() => rot(INTERVIEWS));
}
export function discussionSet() {
  return once('discussion', async () => {
    if (!ai.aiOn()) throw { code: 'unavailable' };
    const r = await ai.askJSON(ai.discussionPrompt(), { tier: 'default' });
    if (!r?.professor?.text || !Array.isArray(r.students) || r.students.length < 2) throw { code: 'invalid_json' };
    return { course: str(r.course), professor: { name: str(r.professor.name), text: str(r.professor.text) }, students: r.students.slice(0, 2).map(x => ({ name: str(x.name), text: str(x.text) })), ai: true };
  }).catch(() => rot(DISCUSSIONS));
}
export function emailSet() {
  return once('email', async () => {
    if (!ai.aiOn()) throw { code: 'unavailable' };
    const r = await ai.askJSON(ai.emailPrompt(), { tier: 'default' });
    if (!r?.situation || arr(r.tasks).length < 2) throw { code: 'invalid_json' };
    return { situation: str(r.situation), zh: str(r.zh), to: str(r.to), tasks: arr(r.tasks).slice(0, 3), ai: true };
  }).catch(() => rot(EMAILS));
}

/** Which coach session today's exam point calls for. */
export function coachMode(topicId) {
  const c = topicById(topicId).coach;
  return c || 'class';
}

/** Start preparing everything the mission will need, in the order it will need it. */
export function prefetch(topicId) {
  if (!ai.aiOn()) return;
  const plan = store.settings().plan;
  if (plan.kim > 0) kimSet('read');
  if (plan.drill > 0) todayAIPack(topicId).catch(() => {});
  if (plan.read > 0) { passage(); repeatSet(); }
  if (plan.coach > 0) {
    const m = coachMode(topicId);
    if (m === 'interview') interviewSet();
    if (m === 'discussion') discussionSet();
    if (m === 'email') emailSet();
  }
}
export { PACKS };
