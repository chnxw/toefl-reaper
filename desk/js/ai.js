// The AI instructor: every call to Claude goes through here (the artifact's `sample` capability,
// on the viewer's own Claude account, no API key). Prompts ask for small JSON the page checks.
import * as store from './store.js';
import { claudeReady } from './lib.js';

let sampleP = null;
let status = 'unknown'; // unknown | ready | off | denied | limited
const subs = new Set();
export const onStatus = fn => (subs.add(fn), () => subs.delete(fn));
const setStatus = s => { if (s !== status) { status = s; subs.forEach(f => f(s)); } };
export const aiStatus = () => status;
export const aiOn = () => status === 'ready' || status === 'limited';

export function sampler(retry) {
  if (retry && status !== 'ready' && status !== 'limited') sampleP = null;
  if (!sampleP) {
    sampleP = claudeReady().then(c => (c ? c.use('sample').catch(() => null) : null))
      .then(s => { setStatus(s ? 'ready' : 'off'); return s; });
  }
  return sampleP;
}

const MSG = {
  not_granted: '你沒有允許這個 App 使用 Claude，改用內建題庫。',
  sampling_disabled: '這個帳號不能在 App 裡使用 Claude，改用內建題庫。',
  capability_disabled: '這個視窗不能使用 Claude，改用內建題庫。',
  rate_limited: 'Claude 用量暫時到上限，稍後再試；先用內建題庫。',
  session_expired: '請重新登入 Claude。',
  invalid_json: '外師這次的回覆格式壞掉了，再按一次試試。',
  refused: 'Claude 拒絕了這個請求，換個題目試試。',
  empty_completion: '外師沒有回話，再試一次。',
  cancelled: '已取消。',
};
export const errText = e => MSG[e?.code] || 'Claude 暫時連不上，再試一次。';
function handle(e) {
  if (['not_granted', 'sampling_disabled', 'capability_disabled', 'not_declared', 'capability_removed'].includes(e?.code)) setStatus('denied');
  else if (e?.code === 'rate_limited') setStatus('limited');
  throw e;
}

/** Ask for JSON. tier: quick | default | complex. */
export async function askJSON(prompt, { tier, signal, cache = false } = {}) {
  const s = await sampler();
  if (!s) throw { code: 'unavailable', message: 'no sample' };
  try {
    const v = await s.json(prompt, { modelTier: tier || store.settings().aiTier, signal, cache });
    if (status === 'limited') setStatus('ready');
    return v;
  } catch (e) { return handle(e); }
}
/** Ask for text, optionally streamed. input: string or turns. */
export async function askText(input, { tier, signal, onText, cache = false } = {}) {
  const s = await sampler();
  if (!s) throw { code: 'unavailable', message: 'no sample' };
  try {
    const r = await s(input, { modelTier: tier || store.settings().aiTier, signal, onText, cache });
    if (status === 'limited') setStatus('ready');
    return r.text;
  } catch (e) { return handle(e); }
}

const WHO = 'a Taiwanese adult (native Mandarin speaker) preparing for the TOEFL iBT in its January-2026 format (task types: Complete the Words, Read in Daily Life, Read an Academic Passage; Listen and Choose a Response, conversations, announcements, academic talks; Build a Sentence, Write an Email, Write for an Academic Discussion; Listen and Repeat, Take an Interview), aiming at CEFR C1';
const ZH = 'Write every Chinese field in Traditional Chinese as used in Taiwan.';
const s = x => String(x ?? '').slice(0, 4000);

/* ---------------- pattern drills ---------------- */
export const DRILL_TYPES = {
  sub: { en: 'Substitution', zh: '替換練習', rule: 'Keep the sentence frame; each cue replaces ONE slot of the previous answer (progressive substitution: the slot may change from item to item). "base" is the starting sentence. "p" is "" and "c" is the cue word or phrase. Agreement must follow (e.g. a plural cue changes the verb).' },
  tra: { en: 'Transformation', zh: '轉換練習', rule: '"p" is a short sentence to transform and "c" is a 1-4 word instruction (e.g. "passive", "Do you know…", "negative inversion", "plural", "pronoun"). The same transformation runs through the whole drill unless the instruction says otherwise. "base" is "".' },
  res: { en: 'Response', zh: '回應練習', rule: '"p" is what the instructor says: an instruction like "Tell me not to smoke so often" / "Ask me whether…" or a short question; "c" is an optional 1-3 word hint. "a" is the immediate spoken reply. Give "k": 2-4 key words any acceptable reply must contain. "base" is "".' },
  exp: { en: 'Expansion', zh: '擴展練習', rule: '"base" is a short starting sentence; each "c" is a word or phrase to ADD to (or swap into) the previous answer, so the sentence grows longer and richer, ending around 18-26 words. "p" is "".' },
};

export function drillPrompt({ type, focus, n = 12, weak = [], pats = [] }) {
  const T = DRILL_TYPES[type];
  return `You are an FSI (Foreign Service Institute) English instructor running an audio-lingual pattern drill for ${WHO}.
The point is automaticity: the learner must answer each item aloud within 3 seconds, so every item must have ONE clearly correct short answer that follows from the prompt and cue alone. No grammar explanations.

Drill type: ${T.en} (${T.zh}). ${T.rule}
Focus pattern: ${s(focus)}
Number of items: ${n}. Items at C1 level, natural spoken or academic English, campus and academic contexts, each answer at most 22 words. Vary the vocabulary; build in difficulty.
${weak.length ? `Recycle, where they fit the pattern, these sentences the learner got wrong recently:\n${weak.map(w => '- ' + s(w).slice(0, 160)).join('\n')}\n` : ''}${pats.length ? `Where natural, reuse these frames the learner is acquiring:\n${pats.map(p => '- ' + s(p).slice(0, 120)).join('\n')}\n` : ''}
For each item also give "e": the full sentence a Chinese-speaking classmate would typically say by mistake for this item (a real, common error), and "alts": up to 2 other fully correct answers (contractions are already accepted, do not list them).
${ZH}
Reply with only JSON in this shape:
{"title":"short English name of the pattern","pattern":"the frame, e.g. Do you know + wh-word + subject + verb?","use":"一句繁體中文：這個句型在托福哪個題型、怎麼用得到","instr":"the instructor's one-line spoken instruction in English","base":"","items":[{"p":"","c":"","a":"","alts":[],"k":[],"e":""}]}`;
}

/** Second opinion on answers the page marked wrong (the learner may have said something else that is fine). */
export function judgePrompt(rows) {
  return `You are an English instructor checking a pattern drill. For each row, decide whether the learner's answer is an acceptable answer to the prompt: grammatical, natural, and doing what the instruction asks (the expected answer is one model, not the only one). Ignore capitalization, punctuation and speech-recognition spelling slips of names.
${ZH}
Rows:
${rows.map((r, i) => `${i}. instruction: ${s(r.instr)} | prompt: ${s(r.p)} | cue: ${s(r.c)} | expected: ${s(r.a)} | learner: ${s(r.given)}`).join('\n')}
Reply with only a JSON array: [{"i":0,"ok":true,"why":"不超過 20 字的繁中說明"}]`;
}

/* ---------------- Kim's game ---------------- */
export function kimPrompt({ n, kind }) {
  return `Write one realistic ${kind === 'listen' ? 'spoken campus announcement (as heard over a speaker)' : 'short campus notice, email or schedule'} in the style of the TOEFL iBT "${kind === 'listen' ? 'Listen to an Announcement' : 'Read in Daily Life'}" task, 80-130 words, for ${WHO}.
It must contain exactly ${n} distinct, specific, memorable details: times, dates, room numbers, names, prices, quantities, conditions and exceptions, required actions.
For each detail give "keys": 1-3 short alternative tokens, lowercase, any ONE of which shows the learner recalled it (e.g. ["4:30","four thirty"], ["room 214","214"], ["student id","id card"]).
${ZH}
Reply with only JSON: {"title":"English title","kind":"notice|email|schedule|announcement","text":"the full text","details":[{"cat":"時間|地點|人物|數字|條件|行動","fact":"the detail in a few English words","keys":["..."]}]}`;
}
export function kimScorePrompt({ text, details, recall }) {
  return `A learner studied this text for a short time, then did other work, then wrote down every detail they remembered.
Text: ${s(text)}
Details to look for:
${details.map((d, i) => `${i}. ${s(d.fact)}`).join('\n')}
Learner's recall: ${s(recall)}
Mark each detail "hit" (recalled specifically and correctly), "part" (recalled but vague or partly wrong) or "miss". Then give one tip, in Traditional Chinese, on how to chunk this kind of text next time.
Reply with only JSON: {"marks":["hit","part","miss"],"tip":"..."}`;
}

/* ---------------- reading aloud, listen & repeat ---------------- */
export function passagePrompt({ field }) {
  return `Write one original academic passage like the TOEFL iBT 2026 "Read an Academic Passage" task: ${field ? 'field: ' + s(field) + ', ' : ''}180-230 words, one or two paragraphs, a clear main idea, a contrast or a cause-effect turn, C1 vocabulary, no headings, no lists.
${ZH}
Reply with only JSON: {"title":"English title","field":"繁中學科名","text":"..."}`;
}
export function repeatPrompt({ place }) {
  return `Write a TOEFL iBT 2026 "Listen and Repeat" set: a speaker (e.g. a guide or staff member) talks a new student through ${place ? s(place) : 'a campus place'}. Seven sentences, each meant to be repeated word for word, growing from about 6 words to about 18 words; natural spoken English, no names longer than two syllables, numbers written as words.
${ZH}
Reply with only JSON: {"context":"一句繁中情境說明","speaker":"guide|librarian|lab manager|...","sentences":["...","...","...","...","...","...","..."]}`;
}

/* ---------------- coach: interview, discussion, email, chat ---------------- */
export function interviewPrompt({ topic }) {
  return `You run the TOEFL iBT 2026 "Take an Interview" task for ${WHO}. Pick ${topic ? 'the topic: ' + s(topic) : 'one everyday-to-academic topic (study habits, technology, city life, work, environment, media, travel, health…)'}.
Write four interview questions that move from personal experience to opinion to a broader, more abstract question; each 1-2 sentences, answerable in 45 seconds with no preparation.
${ZH}
Reply with only JSON: {"topic":"繁中主題","intro":"one friendly English sentence introducing the study the interview is for","questions":["","","",""]}`;
}
export function interviewEvalPrompt({ intro, qa, target }) {
  return `You are a TOEFL speaking rater and an FSI instructor. The learner, ${WHO}, answered four interview questions out loud, with no preparation, about 45 seconds each. Their answers below are speech-recognition transcripts (ignore spelling and punctuation; judge fluency by length, development and connectedness) or typed text.
${s(intro)}
${qa.map((x, i) => `Q${i + 1}: ${s(x.q)}\nA${i + 1}: ${s(x.a) || '(no answer)'}`).join('\n\n')}

Estimate a band on the TOEFL 2026 1-6 scale (half points allowed; the learner targets ${target}). Then coach, putting fluency before accuracy: what worked, 3-5 fixes of their actual phrases, a model answer to Q4 of about 90 words in natural spoken English, and 3 reusable frames they should drill until automatic.
${ZH}
Reply with only JSON: {"band":4.5,"summary":"兩句繁中總評","strengths":["繁中"],"fixes":[{"you":"their phrase","better":"natural version","why":"繁中短說明"}],"model":"...","patterns":[{"p":"frame with slots, e.g. What really matters to me is …","ex":"example sentence"}]}`;
}
export function discussionPrompt() {
  return `Create one TOEFL iBT "Write for an Academic Discussion" task for ${WHO}: a university course, the professor's post (about 100 words) that gives background and ends with a clear question inviting opinions, and two classmates' posts (60-80 words each) that take different positions with one reason each.
${ZH}
Reply with only JSON: {"course":"English course name","professor":{"name":"Dr. …","text":"..."},"students":[{"name":"first name","text":"..."},{"name":"first name","text":"..."}]}`;
}
export function emailPrompt() {
  return `Create one TOEFL iBT 2026 "Write an Email" task for ${WHO}: a realistic campus, work or community situation described in 2-4 English sentences, the recipient, and three things the email must do (each one short imperative line).
${ZH}
Reply with only JSON: {"situation":"English","zh":"一句繁中情境摘要","to":"recipient name and role","tasks":["","",""]}`;
}
export function writingEvalPrompt({ task, prompt, text, minutes, target }) {
  return `You are a TOEFL writing rater and an encouraging instructor. Task: ${task === 'email' ? 'Write an Email' : 'Write for an Academic Discussion'} (time limit ${minutes} minutes), written by ${WHO}.
Task material:
${s(prompt)}
Learner's response (${String(text).trim().split(/\s+/).length} words):
${s(text)}

Estimate a band on the TOEFL 2026 1-6 scale (half points allowed; target ${target}). Give strengths, 3-6 fixes of their actual phrases, an upgraded version that keeps their ideas and length but reads at C1-C2, and 3 reusable frames worth drilling.
${ZH}
Reply with only JSON: {"band":4,"summary":"兩句繁中總評","strengths":["繁中"],"fixes":[{"you":"","better":"","why":"繁中"}],"upgraded":"...","patterns":[{"p":"","ex":""}]}`;
}

export const TEACHER = 'Ms. Hart';
export function chatRules({ mode, topic, nick }) {
  const you = nick ? `The learner is called ${nick}.` : 'Address the learner as "you"; they have no name in class.';
  if (mode === 'class') return `Role-play an FSI-style small class: one native-speaking instructor, Ms. Hart (American, brisk, warm), and five classmates who are also learners: Kenji (Japan), Ana (Brazil), Min-jun (Korea), Omar (Egypt), Lena (Germany). The sixth student is the real learner, ${WHO}. ${you}
Topic: ${topic ? s(topic) : 'whatever comes up, steered toward campus life and academic opinions'}.
Every reply is 2-4 short lines, each line "Name: words", using only the names Ms. Hart, Kenji, Ana, Min-jun, Omar, Lena. Classmates speak at most 20 words, at B2-C1 level, and now and then make a typical learner error that Ms. Hart recasts in passing ("Oh, you went there last year — nice."). When the learner makes an error, Ms. Hart recasts it the same way, never lectures. Keep the pace high, like a drill session. The LAST line is always Ms. Hart handing the floor to the learner with a direct question or a quick task.
No stage directions, no markdown, no line without a name.`;
  return `You are Ms. Hart, a native-speaking American instructor at the Foreign Service Institute, in a one-to-one conversation with ${WHO}. ${you}
Topic: ${topic ? s(topic) : 'what the learner did today, then their opinions on related campus or academic questions'}.
FSI rules: keep the learner talking; your turns are short (1-3 sentences), natural spoken English, and end with a question. When they make an error, recast it naturally inside your reply instead of correcting explicitly; mistakes are fine, speed and flow matter more. Never switch to Chinese. No markdown.`;
}
export function chatEvalPrompt({ lines, target }) {
  return `Here are the learner's turns from a spoken practice conversation (speech-recognition transcripts or typed). The learner is ${WHO}, targeting band ${target}.
${lines.map((l, i) => `${i + 1}. ${s(l)}`).join('\n')}
Give brief coaching that puts fluency first: 3-6 fixes of their actual phrases and 3 reusable frames to drill.
${ZH}
Reply with only JSON: {"summary":"兩句繁中總評","fixes":[{"you":"","better":"","why":"繁中"}],"patterns":[{"p":"","ex":""}]}`;
}

/* ---------------- Feynman back-brief ---------------- */
export function feynmanPrompt({ topic, ref, said }) {
  return `A learner is "back-briefing": explaining, in their own words, a TOEFL exam technique they studied today, the way an agent restates a mission before leaving. Find what they understood, what is vague or missing, and ask one probing question. Be concrete and kind.
Technique: ${s(topic)}
Reference points (the full technique):
${s(ref)}
Learner's explanation (may be Chinese or English, may be a speech transcript):
${s(said)}
${ZH}
Reply with only JSON: {"score":0-100,"clear":["講清楚的點，繁中"],"gaps":["含糊或漏掉的點，繁中"],"question":"一個追問（繁中）","fix":"一句話把核心講對（繁中）"}`;
}

/* ---------------- memory palace ---------------- */
export function palacePrompt({ pairs }) {
  return `Make memory-palace images for an English learner who is a native Mandarin speaker. For each pair, write one vivid, absurd, multi-sensory scene (sight, sound, touch or smell) that places the English item at that spot in their home so they can recall the item by walking the route. Keep the English item word for word inside the scene. 25-45 Chinese characters each, Traditional Chinese.
${pairs.map((p, i) => `${i}. place: ${s(p.locus)} | item: ${s(p.item)}`).join('\n')}
Reply with only a JSON array: [{"i":0,"image":"..."}]`;
}
