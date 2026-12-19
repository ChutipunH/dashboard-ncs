import { html } from '../html.js';
import { baht } from '../format.js';
import { buildHash, applyFilters } from '../filters.js';
import { GROUP_LABEL, revenueByMoney, countByGroup, khetGroups, upcoming, dueInfo } from '../rules.js';
import { yearChipsTpl } from './yearchips.js';
import { createThaiMap, loadOutline } from './thmap.js';

const COLORS = { pending: '#ff9ab8', collecting: '#ffd27a', done: '#5cffd8', unknown: '#9aa3c7' };
const GROUPS = ['pending', 'collecting', 'done', 'unknown'];
const MONEY = [
  ['collected', 'เก็บแล้ว', COLORS.done],
  ['awaiting', 'รอชำระ', COLORS.collecting],
  ['unbilled', 'ยังไม่ออกบิล', COLORS.pending],
];
const R = 52;
const CIRC = 2 * Math.PI * R;
const GAP = 2;

const full = (n) => baht(Math.round(Number.isFinite(n) ? n : 0));

function gauge(money) {
  const total = money.total > 0 ? money.total : 0;
  const pct = total ? Math.round((money.collected / total) * 100) : 0;
  let off = 0;
  const arcs = MONEY.map(([k, , c]) => {
    const len = total ? (Math.max(0, money[k]) / total) * CIRC : 0;
    const arc = len > GAP
      ? html`<circle r="${R}" cx="64" cy="64" fill="none" stroke="${c}" stroke-width="12" stroke-dasharray="${(len - GAP).toFixed(2)} ${CIRC.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`
      : '';
    off += len;
    return arc;
  });
  return html`<div class="ov-gauge"><svg width="128" height="128" viewBox="0 0 128 128" aria-hidden="true"><circle r="${R}" cx="64" cy="64" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="12"/>${arcs}</svg>
    <div class="ov-gc"><div><b>${pct}%</b><span>เก็บเงินแล้ว</span></div></div></div>`;
}

function dueTag(row, today) {
  const { kind, days } = dueInfo(row, today);
  if (kind === 'overdue') return html`<span class="ov-tag over">เลยกำหนด ${-days} วัน</span>`;
  return html`<span class="ov-tag">${days === 0 ? 'วันนี้' : html`อีก ${days} วัน`}</span>`;
}

function column(c, max, idx, total) {
  const parts = GROUPS.filter((g) => c[g] > 0);
  const label = `${c.khet}: คงค้าง ${c.pending}, ระหว่างเก็บเงิน ${c.collecting}, เก็บเงินครบ ${c.done}${c.unknown ? `, ไม่ทราบสถานะ ${c.unknown}` : ''}, รวม ${c.count}`;
  const side = idx < 2 ? 'tl' : idx >= total - 2 ? 'tr' : '';
  return html`<button type="button" class="ov-col ${side}" data-khet="${c.khet}" aria-label="${label}"${c.count ? '' : ' disabled'}>
    <span class="v ${c.count ? '' : 'zero'}">${c.count}</span>
    ${c.count ? html`<span class="stack" style="--i:${idx};--p:${(c.count / max).toFixed(4)}">${parts.map((g) => html`<span class="s" style="flex:${c[g]};background:${COLORS[g]}"></span>`)}</span>` : ''}
    <span class="ov-tip" aria-hidden="true"><b>${c.khet}</b>${parts.map((g) => html`<span class="r"><span><i style="background:${COLORS[g]}"></i>${GROUP_LABEL[g]}</span><b>${c[g]}</b></span>`)}<span class="r"><span>รวม</span><b>${c.count}</b></span></span>
  </button>`;
}

export function render(state, route) {
  const f = route?.filters ?? {};
  const today = state.today;
  const scope = {};
  if (f.khet) scope.khet = f.khet;
  if (f.year) scope.year = f.year;
  const rows = Object.keys(scope).length ? applyFilters(state.rows, scope, today) : state.rows;

  const money = revenueByMoney(rows); // warns once per render on mismatch
  const counts = countByGroup(rows);
  const groups = khetGroups(rows);
  const max = Math.max(1, ...groups.flatMap((g) => g.cols.map((c) => c.count)));
  const nCols = groups.reduce((n, g) => n + g.cols.length, 0);
  const soon = upcoming(rows, today, 5);
  const noCoord = rows.filter((r) => r.lat == null || r.lng == null).length;
  const yearLabel = f.year ? `(งานปี ${Number(f.year) + 543})` : '(ทุกปี)';
  let idx = 0;

  return html`<div class="ov-page">
<section class="card ov-mapcard ov-intro"><div class="ov-mapbox"><div id="ov-map" role="region" aria-label="แผนที่ประเทศไทย"></div>
  ${yearChipsTpl(state, route, 'overview')}
  <div class="ov-maptag"><span id="ov-mapk">${f.khet || 'ทุกเขต'}</span> · ไม่มีพิกัด <b>${noCoord}</b> สาขา <a id="ov-maplink" href="${buildHash('list', scope)}" hidden>ดูรายการ</a></div></div></section>
<div class="ov-side">
<section class="card ov-rev ov-hop" style="--d:1">
  <div><div class="lbl">รายได้ที่เก็บเงินแล้ว ${yearLabel}</div>
    <div class="ov-hero" id="ov-hero">${full(money.collected)}</div>
    <div class="ov-sub">จากมูลค่างานทั้งหมด <b>${full(money.total)}</b> · ${rows.length} สาขา</div></div>
  ${gauge(money)}
  <div class="ov-legend">${MONEY.map(([k, label, c]) => html`<div><span><i style="background:${c}"></i>${label}</span><b>${full(money[k])}</b></div>`)}</div>
</section>
<section class="card ov-khetcard ov-hop" style="--d:2">
  <div class="ov-khead"><h2 class="ov-h">ปริมาณงานแยกเขต (สาขา)</h2>
    <div class="ov-kleg">${['pending', 'collecting', 'done'].map((g) => html`<span><i style="background:${COLORS[g]}"></i>${GROUP_LABEL[g]}</span>`)}</div></div>
  <div class="ov-cols">${groups.map((g) => html`<div class="ov-grp" style="--n:${g.cols.length}">
    <div class="ov-grp-cols">${g.cols.map((c) => column(c, max, idx++, nCols))}</div>
    <div class="ov-col-lb">${g.cols.map((c) => html`<span>${c.short}</span>`)}</div>
    <div class="ov-grp-lb">${g.prefix}${g.name ? html`<small>${g.name}</small>` : ''}</div></div>`)}</div>
</section>
</div>
<div class="ov-statwrap">
  <section class="ov-status">
    ${['pending', 'collecting', 'done'].map((g, j) => html`<a class="card ov-stat ov-hop" style="--d:${3 + j}" href="${buildHash('list', { ...scope, group: g })}">
      <b style="color:${COLORS[g]}">${counts[g]}</b><span>${GROUP_LABEL[g]}</span></a>`)}
  </section>
  ${counts.unknown > 0 ? html`<a class="ov-unknown" href="${buildHash('list', { ...scope, group: 'unknown' })}">ไม่ทราบสถานะ ${counts.unknown} สาขา</a>` : ''}
</div>
<section class="card ov-duecard ov-hop" style="--d:6">
  <h2 class="ov-h">ใกล้ครบกำหนด / เลยกำหนด</h2>
  ${soon.length
    ? soon.map((r) => html`<a class="ov-due" href="${buildHash('detail', {}, r.id)}"><span>${r.branchName}</span>${dueTag(r, today)}</a>`)
    : html`<div class="lbl">ไม่มีงานใกล้ครบกำหนด</div>`}
</section>
</div>`;
}

let mapInst = null;
let raf = 0;
let gen = 0;

export async function mount(root, state, route) {
  const my = ++gen;
  const f = route?.filters ?? {};
  const scope = {};
  if (f.khet) scope.khet = f.khet;
  if (f.year) scope.year = f.year;
  const rows = Object.keys(scope).length ? applyFilters(state.rows, scope, state.today) : state.rows;

  // hero count-up (final value is already in the HTML)
  const hero = root.querySelector('#ov-hero');
  const target = Math.round(revenueByMoney(rows).collected);
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (hero && !reduced && Number.isFinite(target) && target > 0 && typeof requestAnimationFrame === 'function') {
    const t0 = performance.now();
    hero.textContent = baht(0);
    const step = (now) => {
      const p = Math.min(Math.max((now - t0 - 300) / 1400, 0), 1);
      hero.textContent = baht(Math.round(target * (1 - (1 - p) ** 4)));
      raf = p < 1 ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
  }

  // khet columns <-> map focus
  const cols = [...root.querySelectorAll('.ov-col')];
  const tag = root.querySelector('#ov-mapk');
  const link = root.querySelector('#ov-maplink');
  const baseLabel = f.khet || 'ทุกเขต';
  let sel = null;
  const apply = () => {
    for (const c of cols) {
      c.classList.toggle('sel', !!sel && c.dataset.khet === sel);
      c.classList.toggle('dim', !!sel && c.dataset.khet !== sel);
    }
    if (tag) tag.textContent = sel || baseLabel;
    if (link) {
      link.hidden = !sel;
      if (sel) link.setAttribute('href', buildHash('list', { ...(f.year ? { year: f.year } : {}), khet: sel }));
    }
    mapInst?.focusKhet(sel);
  };
  for (const c of cols) {
    c.addEventListener('click', () => {
      if (c.disabled) return;
      sel = sel === c.dataset.khet ? null : c.dataset.khet;
      apply();
    });
  }

  const el = root.querySelector('#ov-map');
  if (!window.L || !el) return;
  try {
    const rings = await loadOutline();
    if (my !== gen || !el.isConnected) return; // view was replaced while the outline loaded
    mapInst = createThaiMap(el, rows, { rings });
    if (sel) mapInst.focusKhet(sel);
  } catch (e) {
    console.error(e);
  }
}

export function unmount() {
  gen++;
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  if (mapInst) { mapInst.destroy(); mapInst = null; }
}

export default { render, mount, unmount };
