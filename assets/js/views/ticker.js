import { html } from '../html.js';

// Numbers on the overview cards run from the value shown to the new one when a filter redraws a card.
// The final text is always in the HTML; the run only rewrites what is on screen while it plays.
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT = {
  int: (n) => Math.round(n).toLocaleString('en-US'),
  baht: (n) => '฿' + Math.round(n).toLocaleString('en-US'),
  pct: (n) => `${Math.round(n)}%`,
  amt: (n) => (Math.abs(n) >= 0.005 ? money.format(n) : '–'),
};
export const fmtTick = (f, n) => (FMT[f] ?? FMT.int)(Number.isFinite(n) ? n : 0);

// a number that can run: key names it across redraws (same key = same figure)
export function tick(key, value, f = 'int') {
  const v = Number.isFinite(value) ? value : 0;
  return html`<span class="tick" data-tick="${key}" data-v="${v}" data-f="${f}">${fmtTick(f, v)}</span>`;
}

// what each figure shows right now (mid-run figures report the value on screen)
export function readTicks(root) {
  const out = new Map();
  for (const el of root?.querySelectorAll?.('[data-tick]') ?? []) {
    const n = Number(el.dataset.now ?? el.dataset.v);
    if (Number.isFinite(n)) out.set(el.dataset.tick, n);
  }
  return out;
}

export const ease = (p) => 1 - (1 - p) ** 3;
export const between = (a, b, p) => a + (b - a) * ease(Math.min(Math.max(p, 0), 1));

// run every figure in roots whose value changed from `from`; returns a stop function
export function runTicks(roots, from, { ms = 1000, raf = globalThis.requestAnimationFrame, caf = globalThis.cancelAnimationFrame, now = () => performance.now() } = {}) {
  const runs = [];
  for (const root of roots) {
    for (const el of root?.querySelectorAll?.('[data-tick]') ?? []) {
      const a = from.get(el.dataset.tick), b = Number(el.dataset.v);
      if (a === undefined || !Number.isFinite(b) || a === b) continue;
      runs.push({ el, a, b, f: el.dataset.f });
    }
  }
  if (!runs.length || typeof raf !== 'function') return () => {};
  const t0 = now();
  let id = 0;
  const frame = () => {
    const p = (now() - t0) / ms;
    for (const r of runs) {
      const v = p >= 1 ? r.b : between(r.a, r.b, p);
      r.el.textContent = fmtTick(r.f, v);
      if (p >= 1) delete r.el.dataset.now; else r.el.dataset.now = String(v);
    }
    id = p < 1 ? raf(frame) : 0;
  };
  frame();
  return () => {
    if (id) caf?.(id);
    id = 0;
    for (const r of runs) { r.el.textContent = fmtTick(r.f, r.b); delete r.el.dataset.now; }
  };
}
