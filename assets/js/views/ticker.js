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
  // <data>, not <span>: the cards style their label spans (small, faded), which must not reach the figure
  return html`<data class="tick" value="${v}" data-tick="${key}" data-v="${v}" data-f="${f}">${fmtTick(f, v)}</data>`;
}

// what each figure shows right now (mid-run figures report the value on screen)
export function readTicks(root) {
  const out = new Map();
  for (const el of root?.querySelectorAll?.('[data-tick]') ?? []) {
    const n = Number(el.dataset.now ?? el.dataset.v);
    if (Number.isFinite(n)) out.set(el.dataset.tick, n);
  }
  // donut arcs: their dash length and where they start round the ring
  for (const el of root?.querySelectorAll?.('[data-arc]') ?? []) {
    const len = Number(el.dataset.nowLen ?? el.dataset.len), off = Number(el.dataset.nowOff ?? el.dataset.off);
    if (Number.isFinite(len) && Number.isFinite(off)) out.set(`arc:${el.dataset.arc}`, [len, off]);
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
    for (const el of root?.querySelectorAll?.('[data-arc]') ?? []) {
      const a = from.get(`arc:${el.dataset.arc}`), b = [Number(el.dataset.len), Number(el.dataset.off)];
      if (!a || !b.every(Number.isFinite) || (a[0] === b[0] && a[1] === b[1])) continue;
      runs.push({ el, a, b, arc: el.dataset.c });
    }
  }
  if (!runs.length || typeof raf !== 'function') return () => {};
  const t0 = now();
  let id = 0;
  const frame = () => {
    const p = (now() - t0) / ms;
    for (const r of runs) {
      if (r.arc) { drawArc(r, p); continue; }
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
    for (const r of runs) {
      if (r.arc) { drawArc(r, 1); continue; }
      r.el.textContent = fmtTick(r.f, r.b); delete r.el.dataset.now;
    }
  };
}

// an arc part way between where it was and where it ends (p = 1 is the final drawing)
function drawArc(r, p) {
  const done = p >= 1;
  const len = done ? r.b[0] : between(r.a[0], r.b[0], p), off = done ? r.b[1] : between(r.a[1], r.b[1], p);
  r.el.setAttribute('stroke-dasharray', `${len.toFixed(2)} ${r.arc}`);
  r.el.setAttribute('stroke-dashoffset', (-off).toFixed(2));
  if (done) { delete r.el.dataset.nowLen; delete r.el.dataset.nowOff; } else { r.el.dataset.nowLen = String(len); r.el.dataset.nowOff = String(off); }
}
