// Stress inoculation: background noise made in the page with Web Audio (no recordings needed).
// Stage 1 rain / white noise, stage 2 an unintelligible murmur of voices (a "foreign" room),
// stage 3 a busy café: denser murmur, cups and chairs. Volume is the person's to set.
import { audio } from './lib.js';

export const STAGES = [
  { n: 0, name: '關閉', desc: '安靜環境' },
  { n: 1, name: '第 1 階段：雨聲', desc: '輕微白噪音與雨聲，先讓大腦習慣「背景有東西」。' },
  { n: 2, name: '第 2 階段：人聲嗡嗡', desc: '聽不懂內容的人聲低語，像外語 Podcast 或異國街頭。' },
  { n: 3, name: '第 3 階段：咖啡館', desc: '更密的交談聲、杯盤碰撞與椅子聲，約等於熱鬧的咖啡館。' },
];

let ctx = null, master = null, nodes = [], timers = [], stage = 0, vol = 0.35;
let noiseBuf = null;

function buffer(a) {
  if (noiseBuf) return noiseBuf;
  const len = a.sampleRate * 2, b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return (noiseBuf = b);
}
function src(a) {
  const s = a.createBufferSource(); s.buffer = buffer(a); s.loop = true;
  s.loopStart = Math.random(); s.start(0, Math.random() * 1.5); nodes.push(s); return s;
}
function filt(a, type, f, q = 0.7) { const b = a.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; nodes.push(b); return b; }
function gain(a, v) { const g = a.createGain(); g.gain.value = v; nodes.push(g); return g; }

function bed(a, level, lp = 900) {
  // brown-ish bed: lowpassed noise
  src(a).connect(filt(a, 'lowpass', lp)).connect(gain(a, level)).connect(master);
}
function rain(a, level) {
  src(a).connect(filt(a, 'highpass', 1200)).connect(filt(a, 'lowpass', 7000)).connect(gain(a, level * 0.5)).connect(master);
  const drops = gain(a, 0); src(a).connect(filt(a, 'bandpass', 3000, 2)).connect(drops).connect(master);
  const tick = () => {
    const t = a.currentTime;
    for (let i = 0; i < 6; i++) {
      const at = t + Math.random() * 0.25, peak = level * (0.4 + Math.random());
      drops.gain.setValueAtTime(0, at); drops.gain.linearRampToValueAtTime(peak, at + 0.004); drops.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    }
  };
  timers.push(setInterval(tick, 250));
}
// One murmuring voice: noise through two moving formants, chopped into syllables and phrases.
function voice(a, level, pan) {
  const out = gain(a, 0);
  const f1 = filt(a, 'bandpass', 500, 6), f2 = filt(a, 'bandpass', 1500, 8);
  const s = src(a);
  const lp = filt(a, 'lowpass', 2600);
  s.connect(f1); s.connect(f2); f1.connect(lp); f2.connect(lp); lp.connect(out);
  let p = out;
  if (a.createStereoPanner) { const sp = a.createStereoPanner(); sp.pan.value = pan; nodes.push(sp); out.connect(sp); p = sp; }
  p.connect(master);
  const pitch = 0.8 + Math.random() * 0.5;
  let next = a.currentTime + Math.random();
  const schedule = () => {
    const horizon = a.currentTime + 0.6;
    while (next < horizon) {
      if (Math.random() < 0.08) { next += 0.6 + Math.random() * 1.6; continue; } // breath between phrases
      const dur = 0.12 + Math.random() * 0.16;
      const v1 = (300 + Math.random() * 500) * pitch, v2 = (900 + Math.random() * 1400) * pitch;
      f1.frequency.setTargetAtTime(v1, next, 0.03); f2.frequency.setTargetAtTime(v2, next, 0.03);
      out.gain.setTargetAtTime(level * (0.5 + Math.random() * 0.6), next, 0.02);
      out.gain.setTargetAtTime(level * 0.08, next + dur * 0.7, 0.03);
      next += dur;
    }
  };
  timers.push(setInterval(schedule, 200));
}
function clinks(a, level, every) {
  const fire = () => {
    if (Math.random() > 0.55) return;
    const t = a.currentTime + Math.random() * 0.3, f = 2200 + Math.random() * 2200;
    [1, 2.71].forEach(m => {
      const o = a.createOscillator(), g = a.createGain();
      o.type = 'sine'; o.frequency.value = f * m;
      g.gain.setValueAtTime(level * (m === 1 ? 0.25 : 0.1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.4);
    });
  };
  timers.push(setInterval(fire, every));
}

function build(n) {
  const a = audio(); if (!a) return false;
  ctx = a;
  master = a.createGain(); master.gain.value = 0; master.connect(a.destination);
  master.gain.linearRampToValueAtTime(vol, a.currentTime + 1.2);
  if (n === 1) { bed(a, 0.25, 500); rain(a, 0.22); }
  if (n === 2) { bed(a, 0.12, 400); for (let i = 0; i < 4; i++) voice(a, 0.28, -0.7 + i * 0.45); }
  if (n === 3) { bed(a, 0.2, 300); for (let i = 0; i < 8; i++) voice(a, 0.24, -0.9 + i * 0.25); clinks(a, 0.6, 900); }
  return true;
}

export function play(n, volume) {
  if (volume != null) vol = volume;
  if (n === stage && master) { setVolume(vol); return; }
  stop();
  stage = n;
  if (n > 0) build(n);
}
export function stop() {
  timers.forEach(clearInterval); timers = [];
  const old = nodes, m = master;
  nodes = []; master = null; stage = 0;
  if (m && ctx) {
    try { m.gain.cancelScheduledValues(ctx.currentTime); m.gain.setTargetAtTime(0, ctx.currentTime, 0.2); } catch { /* ignore */ }
    setTimeout(() => { old.forEach(x => { try { x.stop?.(); x.disconnect(); } catch { /* ignore */ } }); try { m.disconnect(); } catch { /* ignore */ } }, 900);
  }
}
export function setVolume(v) {
  vol = v;
  if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.1);
}
export const playing = () => stage;
