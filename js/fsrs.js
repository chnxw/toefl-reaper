// FSRS-5 spaced-repetition scheduler (the algorithm used by modern Anki), with
// short learning steps for new and lapsed cards.
// A card is stored compactly as [stability, difficulty, due, lastReview, reps, lapses, state].
// state: 0 new · 1 learning · 2 review · 3 relearning · 9 killed (already known, never shown)
import { MIN, DAY } from './lib.js';

const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5, FACTOR = 19 / 81;

export const NEW = 0, LEARN = 1, REVIEW = 2, RELEARN = 3, KILLED = 9;
export const unpack = a => a ? { s: a[0], d: a[1], due: a[2], lr: a[3], reps: a[4], lapses: a[5], st: a[6] }
  : { s: 0, d: 0, due: 0, lr: 0, reps: 0, lapses: 0, st: NEW };
export const pack = c => [+c.s.toFixed(4), +c.d.toFixed(4), c.due, c.lr, c.reps, c.lapses, c.st];

export const retrievability = (days, s) => s > 0 ? Math.pow(1 + FACTOR * days / s, DECAY) : 0;
const clampD = d => Math.min(10, Math.max(1, d));
const d0 = g => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);
function nextD(d, g) {
  const d1 = d + (-W[6] * (g - 3)) * (10 - d) / 9;
  return clampD(W[7] * d0(4) + (1 - W[7]) * d1);
}
const sRecall = (d, s, r, g) => s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) *
  (Math.exp(W[10] * (1 - r)) - 1) * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1) + 1);
const sForget = (d, s, r) => Math.min(s, W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r)));
const sShort = (s, g) => s * Math.exp(W[17] * (g - 3 + W[18]));

function ivlDays(s, opt, fuzz) {
  const ret = opt.retention || 0.9;
  let i = s / FACTOR * (Math.pow(ret, 1 / DECAY) - 1);
  if (fuzz && i >= 3) i *= 0.95 + Math.random() * 0.1;
  i = Math.max(1, Math.round(i));
  return Math.min(i, opt.maxIvl || 365);
}

/** Rate a card. g: 1 Again · 2 Hard · 3 Good · 4 Easy. Returns a new unpacked card. */
export function rate(card, g, now = Date.now(), opt = {}, fuzz = true) {
  const c = { ...card };
  const days = c.lr ? Math.max(0, (now - c.lr) / DAY) : 0;
  if (c.st === NEW || c.st === KILLED) { c.s = W[g - 1]; c.d = d0(g); }
  else if (c.st === LEARN || c.st === RELEARN) { c.s = sShort(c.s, g); c.d = nextD(c.d, g); }
  else {
    const r = retrievability(days, c.s);
    if (g === 1) { c.s = sForget(c.d, c.s, r); c.lapses++; } else c.s = sRecall(c.d, c.s, r, g);
    c.d = nextD(c.d, g);
  }
  c.s = Math.max(0.05, c.s);
  const wasNew = c.st === NEW || c.st === KILLED;
  c.reps++; c.lr = now;
  if (c.st !== REVIEW) {
    const relearn = c.st === RELEARN;
    if (g === 1) { c.st = relearn ? RELEARN : LEARN; c.due = now + MIN; }
    else if (g === 2) { c.st = relearn ? RELEARN : LEARN; c.due = now + 6 * MIN; }
    else if (g === 3 && wasNew) { c.st = LEARN; c.due = now + 10 * MIN; }
    else { c.st = REVIEW; c.due = now + Math.max(ivlDays(c.s, opt, fuzz), g === 4 ? 2 : 1) * DAY; }
  } else if (g === 1) { c.st = RELEARN; c.due = now + 10 * MIN; }
  else {
    let i = ivlDays(c.s, opt, fuzz);
    if (g === 4) i = Math.max(i, ivlDays(sRecall(c.d, card.s, retrievability(days, card.s), 3), opt, false) + 1);
    c.due = now + i * DAY;
  }
  return c;
}

/** Due-time preview for each of the four buttons. */
export const preview = (card, now, opt) => [1, 2, 3, 4].map(g => rate(card, g, now, opt, false).due - now);

/** Memory strength 0..1 right now (for stats and the "mature" threshold). */
export const strength = (card, now = Date.now()) =>
  card.st === REVIEW || card.st === RELEARN ? retrievability((now - card.lr) / DAY, card.s) : 0;
