// Shared UI pieces: icons, the reaper, timers, dialogs, toasts, hooks.
import { html, render, useState, useEffect, useRef } from '../vendor/preact-htm.js';

const P = {
  scythe: 'M4 21 15 6M15 6C12 2.5 6.5 2.6 3 5.5c4.5-.8 8.6.4 12 3.2M15 6l2.2-2.2',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 10v-1a6 6 0 0 1 12 0v1m3-10a3 3 0 1 0 0-6m2 16v-1a5 5 0 0 0-3-4.6',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zm0 16a2 2 0 0 1 2-2h13v2H6',
  key: 'M15 7a4 4 0 1 1-3.4 6.1L4 20.7V17h3v-3h3l1.6-1.6A4 4 0 0 1 15 7zm1 1.5h.01',
  stats: 'M4 20V10m6 10V4m6 16v-7m6 7H2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.2-1.3L14.4 2h-4l-.4 2.4a7.6 7.6 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.6l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.2 1.3l.4 2.4h4l.4-2.4a7.6 7.6 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6c.1-.4.1-.9.1-1.3z',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  square: 'M5 5h14v14H5z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  grid: 'M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  home: 'M3 11 12 3l9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  play: 'M7 4v16l13-8z',
  pause: 'M7 4h4v16H7zm6 0h4v16h-4z',
  next: 'M9 5l7 7-7 7',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M4 12l5 5L20 6',
  speak: 'M4 9v6h4l5 4V5L8 9H4zm12.5-1.5a5 5 0 0 1 0 9M19 5a8.5 8.5 0 0 1 0 14',
  wave: 'M2 12h2m3-5v10m4-13v16m4-11v6m4-9v12m3-7h1',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-14v5l3 2',
  download: 'M12 3v12m0 0-4-4m4 4 4-4M4 19h16',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  spark: 'M12 2l2.2 6.3L20 10l-5.8 1.7L12 18l-2.2-6.3L4 10l5.8-1.7zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z',
  flame: 'M12 22c4.4 0 7-3 7-7 0-4.5-3.5-7-4-11-2.5 2-4 4.5-4 7-1-1-2-2.5-2-4-2 2-4 5-4 8 0 4 2.6 7 7 7z',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  ear: 'M7 10a5 5 0 1 1 10 0c0 3-3 4-3 7a3 3 0 0 1-6 0M10 10a2 2 0 1 1 4 0',
  pen: 'M4 20h4L19 9l-4-4L4 16zm9-13 4 4',
  chat: 'M4 5h16v11H9l-5 4z',
  skip: 'M5 4l10 8-10 8zm14 0v16',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13',
};
export const Icon = ({ n, size }) => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width=${size} height=${size}><path d=${P[n] || P.scythe}/></svg>`;

/** The reaper from the phone app. mood: idle | happy | angry | sleepy */
export function Mascot({ mood = 'idle', size = 96 }) {
  const eyes = {
    idle: html`<circle cx="52" cy="62" r="5" fill="var(--blood)"/><circle cx="76" cy="62" r="5" fill="var(--blood)"/>`,
    happy: html`<path d="M46 64q6-8 12 0M70 64q6-8 12 0" stroke="var(--blood)" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    angry: html`<path d="M45 56l13 6M83 56l-13 6" stroke="var(--blood)" stroke-width="4" stroke-linecap="round"/><circle cx="53" cy="66" r="4" fill="var(--blood)"/><circle cx="75" cy="66" r="4" fill="var(--blood)"/>`,
    sleepy: html`<path d="M46 64h12M70 64h12" stroke="var(--blood)" stroke-width="4" stroke-linecap="round"/>`,
  }[mood];
  return html`<svg class="mascot" width=${size} height=${size} viewBox="0 0 128 128" aria-hidden="true">
    <defs><radialGradient id="hood" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#3a2f36"/><stop offset="1" stop-color="#140f12"/></radialGradient></defs>
    <g class="float">
      <path d="M100 12 L108 118" stroke="var(--mute)" stroke-width="4" stroke-linecap="round"/>
      <path d="M100 12 C82 4 58 8 44 22 C66 14 86 16 102 26 Z" fill="var(--ink)" opacity=".9"/>
      <path d="M64 18 C38 18 26 44 26 70 C26 96 20 110 14 120 L114 120 C108 110 102 96 102 70 C102 44 90 18 64 18 Z" fill="url(#hood)" stroke="var(--line)" stroke-width="1.5"/>
      <path d="M64 36 C46 36 38 52 38 66 C38 82 50 92 64 92 C78 92 90 82 90 66 C90 52 82 36 64 36 Z" fill="#050304"/>
      ${eyes}
    </g>
  </svg>`;
}

/** A ring that empties over `total` ms; `left` is what remains. */
export function Ring({ left, total, size = 120, stroke = 10, color = 'var(--blood)', children }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, total ? left / total : 0));
  return html`<div class="ring" style=${`width:${size}px;height:${size}px`}>
    <svg width=${size} height=${size} viewBox=${`0 0 ${size} ${size}`} style="transform:rotate(-90deg)">
      <circle cx=${size / 2} cy=${size / 2} r=${r} stroke="var(--card2)" stroke-width=${stroke} fill="none"/>
      <circle cx=${size / 2} cy=${size / 2} r=${r} stroke=${color} stroke-width=${stroke} fill="none" stroke-linecap="round"
        stroke-dasharray=${c} stroke-dashoffset=${c * (1 - p)}/>
    </svg>
    <div class="ring-mid">${children}</div>
  </div>`;
}

export const Kbd = ({ k }) => html`<kbd>${k}</kbd>`;

export function Dialog({ onClose, title, children, wide }) {
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, []);
  return html`<div class="dlg-bg" onClick=${e => e.target === e.currentTarget && onClose()}>
    <div class=${'dlg' + (wide ? ' wide' : '')} role="dialog" aria-label=${title}>
      <div class="dlg-head"><h2>${title}</h2><button class="iconbtn" onClick=${onClose} aria-label="關閉"><${Icon} n="close"/></button></div>
      ${children}
    </div></div>`;
}

export function Seg({ value, options, onChange, label }) {
  return html`<div class="seg" role="radiogroup" aria-label=${label}>${options.map(([v, t]) =>
    html`<button role="radio" aria-checked=${value === v} class=${value === v ? 'on' : ''} onClick=${() => onChange(v)}>${t}</button>`)}</div>`;
}
export const Switch = ({ checked, onChange, label }) =>
  html`<input type="checkbox" role="switch" class="switch" aria-label=${label} checked=${checked} onChange=${e => onChange(e.target.checked)}/>`;

export const Spinner = ({ label }) => html`<div class="spin" role="status"><i></i><span>${label || '準備中…'}</span></div>`;

/* imperative toast */
const layer = document.createElement('div');
document.body.appendChild(layer);
let tt = 0;
export function toast(msg, ms = 2600) {
  render(html`<div class="toast" role="status">${msg}</div>`, layer);
  clearTimeout(tt); tt = setTimeout(() => render(null, layer), ms);
}

/* hooks */
export function useTick(ms) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set(x => x + 1), ms); return () => clearInterval(t); }, [ms]);
}
/** Keyboard shortcuts while mounted, ignored while typing in a field unless `inFields`. */
export function useKeys(map, deps = [], inFields = false) {
  const ref = useRef(map); ref.current = map;
  useEffect(() => {
    const down = e => {
      const t = e.target;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (typing && !inFields && e.key !== 'Escape') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const f = ref.current[e.key] || ref.current[e.code];
      if (f) { const r = f(e, 'down'); if (r !== false) e.preventDefault(); }
    };
    const up = e => { const f = ref.current['up:' + e.code]; if (f) { f(e, 'up'); e.preventDefault(); } };
    addEventListener('keydown', down); addEventListener('keyup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, deps);
}
/** A countdown in ms that ticks while `running`. */
export function useCountdown(totalMs, running, onEnd) {
  const [left, setLeft] = useState(totalMs);
  const endRef = useRef(onEnd); endRef.current = onEnd;
  useEffect(() => { setLeft(totalMs); }, [totalMs]);
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const t = setInterval(() => {
      const now = performance.now(), d = now - last; last = now;
      setLeft(l => { const n = l - d; if (n <= 0 && l > 0) setTimeout(() => endRef.current?.(), 0); return Math.max(0, n); });
    }, 200);
    return () => clearInterval(t);
  }, [running]);
  return [left, setLeft];
}
