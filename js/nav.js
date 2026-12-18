// Screen stack. Tabs reset the stack; sub-screens push onto it.
// The browser / Android back button pops it (history entries carry no URL change).
let stack = [{ s: 'home' }];
let seq = 0;
const subs = new Set();
const emit = () => subs.forEach(f => f());

export const nav = {
  top: () => stack[stack.length - 1],
  root: () => stack[0].s,
  subscribe: fn => (subs.add(fn), () => subs.delete(fn)),
};
export function go(route) {
  stack.push({ ...route, key: ++seq });
  try { history.pushState({ depth: stack.length }, ''); } catch { /* sandboxed */ }
  emit(); scrollTo(0, 0);
}
export function replace(route) {
  stack[stack.length - 1] = { ...route, key: ++seq };
  emit(); scrollTo(0, 0);
}
let popping = false;
export function back() {
  if (stack.length <= 1) return;
  popping = true;
  try { history.back(); } catch { popping = false; }
  // If history did not fire popstate (sandboxed frame), pop ourselves.
  setTimeout(() => { if (popping) { popping = false; stack.pop(); emit(); } }, 300);
}
export function tab(s) { stack = [{ s, key: ++seq }]; emit(); scrollTo(0, 0); }
addEventListener('popstate', () => {
  popping = false;
  if (stack.length > 1) { stack.pop(); emit(); }
});
