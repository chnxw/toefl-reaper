// Shared UI pieces: icons, the reaper mascot, rings, sheets, toasts, confetti.
import { html, render, useState, useEffect } from '../vendor/preact-htm.js';

const P = {
  home: 'M3 11 12 3l9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  game: 'M6 8h12a4 4 0 0 1 4 4v3a3 3 0 0 1-5.4 1.8L15 15H9l-1.6 1.8A3 3 0 0 1 2 15v-3a4 4 0 0 1 4-4zm1 3v2m-1-1h2m8-1h.01M18 13h.01',
  stats: 'M4 20V10m6 10V4m6 16v-7m6 7H2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.2-1.3L14.4 2h-4l-.4 2.4a7.6 7.6 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a7.6 7.6 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3z',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
  speak: 'M4 9v6h4l5 4V5L8 9H4zm12.5-1.5a5 5 0 0 1 0 9M19 5a8.5 8.5 0 0 1 0 14',
  scythe: 'M4 21 15 6M15 6C12 2.5 6.5 2.6 3 5.5c4.5-.8 8.6.4 12 3.2M15 6l2.2-2.2',
  chain: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  brace: 'M8 3H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1m8-18h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1',
  wave: 'M2 12h2m3-5v10m4-13v16m4-11v6m4-9v12m3-7h1',
  flame: 'M12 22c4.4 0 7-3 7-7 0-4.5-3.5-7-4-11-2.5 2-4 4.5-4 7-1-1-2-2.5-2-4-2 2-4 5-4 8 0 4 2.6 7 7 7z',
  heart: 'M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z',
  skull: 'M12 2a8 8 0 0 0-8 8c0 2.6 1.2 4.4 3 5.6V19a1 1 0 0 0 1 1h1v2h2v-2h2v2h2v-2h1a1 1 0 0 0 1-1v-3.4c1.8-1.2 3-3 3-5.6a8 8 0 0 0-8-8zM9 13a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm6 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  grid: 'M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z',
  rope: 'M5 21h14M7 21V3h9v3M16 6a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zm0 5v5m-3-3h6',
  puzzle: 'M4 7h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4h-4a2 2 0 1 0-4 0H4v-4a2 2 0 1 0 0-4z',
  blocks: 'M3 14h8v6H3zm10 0h8v6h-8zM8 6h8v6H8z',
  ear: 'M7 10a5 5 0 1 1 10 0c0 3-3 4-3 7a3 3 0 0 1-6 0M10 10a2 2 0 1 1 4 0',
  crown: 'M3 18h18M4 16 3 7l5 4 4-7 4 7 5-4-1 9z',
  search: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zm9 3-4.3-4.3',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zm4 4a2 2 0 0 0 4 0',
  check: 'M4 12l5 5L20 6',
  sword: 'M14.5 3H21v6.5L9 21.5 2.5 15zM5 19l-2 2m4-6 3 3',
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v4m8-4v4',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  gauge: 'M12 14l4-5M3.5 18a9.5 9.5 0 1 1 17 0',
};
export const Icon = ({ n, fill }) => html`<svg viewBox="0 0 24 24" fill=${fill ? 'currentColor' : 'none'} stroke=${fill ? 'none' : 'currentColor'} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${P[n]} /></svg>`;

export const MOD_META = {
  w: { name: '單字', en: 'Vocabulary', icon: 'scythe', c: 'var(--w)' },
  p: { name: '片語', en: 'Phrases', icon: 'chain', c: 'var(--p)' },
  g: { name: '文法', en: 'Grammar', icon: 'brace', c: 'var(--g)' },
  s: { name: '語感', en: 'Feel & usage', icon: 'wave', c: 'var(--s)' },
};

/** The reaper. mood: idle | happy | angry | sleepy */
export function Mascot({ mood = 'idle', size = 132 }) {
  const eyes = {
    idle: html`<circle class="eye" cx="52" cy="62" r="5" fill="var(--blood)"/><circle class="eye" cx="76" cy="62" r="5" fill="var(--blood)"/>`,
    happy: html`<path d="M46 64q6-8 12 0M70 64q6-8 12 0" stroke="var(--blood)" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    angry: html`<path d="M45 56l13 6M83 56l-13 6" stroke="var(--blood)" stroke-width="4" stroke-linecap="round"/><circle cx="53" cy="66" r="4" fill="var(--blood)"/><circle cx="75" cy="66" r="4" fill="var(--blood)"/>`,
    sleepy: html`<path d="M46 64h12M70 64h12" stroke="var(--blood)" stroke-width="4" stroke-linecap="round"/>`,
  }[mood];
  return html`<svg class="mascot" width=${size} height=${size} viewBox="0 0 128 128" aria-hidden="true">
    <defs>
      <radialGradient id="hood" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#3a2f36"/><stop offset="1" stop-color="#140f12"/></radialGradient>
      <filter id="gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <g class="float">
      <path d="M100 12 L108 118" stroke="var(--mute)" stroke-width="4" stroke-linecap="round"/>
      <path d="M100 12 C82 4 58 8 44 22 C66 14 86 16 102 26 Z" fill="var(--ink)" opacity=".9"/>
      <path d="M64 18 C38 18 26 44 26 70 C26 96 20 110 14 120 L114 120 C108 110 102 96 102 70 C102 44 90 18 64 18 Z" fill="url(#hood)" stroke="var(--line)" stroke-width="1.5"/>
      <path d="M64 36 C46 36 38 52 38 66 C38 82 50 92 64 92 C78 92 90 82 90 66 C90 52 82 36 64 36 Z" fill="#050304"/>
      <g filter="url(#gl)">${eyes}</g>
      <path d="M30 104 C40 96 50 98 56 106 M98 104 C88 96 78 98 72 106" stroke="#4a3d44" stroke-width="3" fill="none" stroke-linecap="round"/>
    </g>
  </svg>`;
}

export function Ring({ value, max, size = 132, stroke = 12, color = 'var(--blood)', children }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.min(1, max ? value / max : 0);
  return html`<div class="ringwrap" style=${`width:${size}px;height:${size}px`}>
    <svg width=${size} height=${size} viewBox=${`0 0 ${size} ${size}`} style="transform:rotate(-90deg)">
      <circle cx=${size / 2} cy=${size / 2} r=${r} stroke="var(--card2)" stroke-width=${stroke} fill="none"/>
      <circle cx=${size / 2} cy=${size / 2} r=${r} stroke=${color} stroke-width=${stroke} fill="none" stroke-linecap="round"
        stroke-dasharray=${c} stroke-dashoffset=${c * (1 - p)} style="transition:stroke-dashoffset .6s ease;filter:drop-shadow(0 0 6px var(--glow))"/>
    </svg>
    <div class="mid"><div>${children}</div></div>
  </div>`;
}

export function TopBar({ title, onBack, right }) {
  return html`<div class="topbar">
    ${onBack && html`<button class="iconbtn" onClick=${onBack} aria-label="返回"><${Icon} n="back"/></button>`}
    <div class="title">${title}</div>
    ${right}
  </div>`;
}

export function Sheet({ onClose, children }) {
  useEffect(() => {
    const k = e => e.key === 'Escape' && onClose();
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  return html`<div class="sheet-bg" onClick=${e => e.target === e.currentTarget && onClose()}><div class="sheet" role="dialog">${children}</div></div>`;
}

/* imperative overlays */
const layer = document.createElement('div');
document.body.appendChild(layer);
let toastTimer = 0;
export function toast(msg, ms = 2200) {
  render(html`<div class="toast" role="status">${msg}</div>`, layer);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => render(null, layer), ms);
}
export function confetti(n = 70) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div');
  el.className = 'confetti';
  const cols = ['var(--w)', 'var(--p)', 'var(--g)', 'var(--s)', 'var(--ink)'];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + '%';
    c.style.background = cols[i % cols.length];
    c.style.animationDuration = 1.6 + Math.random() * 1.8 + 's';
    c.style.animationDelay = Math.random() * 0.4 + 's';
    el.appendChild(c);
  }
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}
export function popText(text) {
  const el = document.createElement('div');
  el.className = 'pop'; el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 750);
}

/** Highlight a word (or its forms) inside a sentence. */
export function Hl({ text, forms }) {
  const fs = (forms || []).filter(Boolean).sort((a, b) => b.length - a.length).map(f => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!fs.length) return text;
  const re = new RegExp(`\\b(${fs.join('|')})\\b`, 'gi');
  const out = []; let last = 0, m;
  while ((m = re.exec(text))) { out.push(text.slice(last, m.index), html`<mark>${m[0]}</mark>`); last = m.index + m[0].length; }
  out.push(text.slice(last));
  return out;
}

export function useTick(ms) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set(x => x + 1), ms); return () => clearInterval(t); }, [ms]);
}

// iOS Safari ignores :active (the pressed look of buttons and options) unless some touchstart listener exists.
try { document.addEventListener('touchstart', () => {}, { passive: true }); } catch { /* no DOM */ }
