import { html } from '../html.js';
import { baht, millions } from '../format.js';
import { buildHash, applyFilters } from '../filters.js';
import {
  GROUP_LABEL, revenueByMoney, revenueByType, countByGroup, byKhet, upcoming, dueInfo,
} from '../rules.js';

const COLORS = { pending: '#ff9ab8', collecting: '#ffd27a', done: '#5cffd8', unknown: '#9aa3c7' };
const MONEY = [
  ['collected', 'เก็บแล้ว', '#5cffd8'],
  ['awaiting', 'รอชำระ', '#ffd27a'],
  ['unbilled', 'ยังไม่ออกบิล', '#ff9ab8'],
];
const TYPES = [
  ['y1', 'Y1 งานมิเตอร์'],
  ['y2', 'Y2 ก่อสร้าง/หม้อแปลง'],
  ['y3', 'Y3 บริการอื่น ๆ'],
  ['extra', 'งานเพิ่ม'],
];

const pct = (n, total) => (total > 0 && Number.isFinite(n) ? Math.max(0, (n / total) * 100).toFixed(1) : '0.0') + '%';

function stackBar(parts, total) {
  return html`<div class="ov-bar">${parts.map(([v, c]) =>
    html`<i style="width:${pct(v, total)};background:${c}"></i>`)}</div>`;
}

function dueTag(row, today) {
  const { kind, days } = dueInfo(row, today);
  if (kind === 'overdue') return html`<span class="ov-tag over">เลยกำหนด ${-days} วัน</span>`;
  return html`<span class="ov-tag">${days === 0 ? 'วันนี้' : html`อีก ${days} วัน`}</span>`;
}

export function render(state, route) {
  const khet = route?.filters?.khet || '';
  const today = state.today;
  const rows = khet ? applyFilters(state.rows, { khet }, today) : state.rows;
  const kf = khet ? { khet } : {};

  const money = revenueByMoney(rows); // warns once per render on mismatch
  const types = revenueByType(rows);
  const counts = countByGroup(rows);
  const khets = byKhet(rows);
  const soon = upcoming(rows, today, 5);
  const moneySum = money.collected + money.awaiting + money.unbilled;
  const typeSum = types.y1 + types.y2 + types.y3 + types.extra;

  return html`<div class="ov-page"><div class="ov-col ov-left">
<section class="card ov-rev">
  <div class="lbl">รายได้รวม</div>
  <div class="ov-total">฿${millions(money.total)} ล้าน</div>
  <div class="ov-panes">
    <div class="ov-pane">
      <div class="lbl">ตามสถานะเงิน</div>
      ${stackBar(MONEY.map(([k, , c]) => [money[k], c]), moneySum)}
      ${MONEY.map(([k, label, c]) => html`<div class="ov-line"><span><i class="ov-dot" style="background:${c}"></i>${label}</span><b>${baht(money[k])}</b></div>`)}
    </div>
    <div class="ov-pane">
      <div class="lbl">ตามประเภทงาน</div>
      ${TYPES.map(([k, label]) => html`<div class="ov-line"><span>${label}</span><b>${baht(types[k])}</b></div>`)}
    </div>
  </div>
</section>
${counts.unknown > 0 ? html`<a class="ov-unknown" href="${buildHash('list', { ...kf, group: 'unknown' })}">ไม่ทราบสถานะ ${counts.unknown} สาขา</a>` : ''}
<section class="card ov-duecard">
  <h2 class="ov-h">ใกล้ครบกำหนด</h2>
  ${soon.length
    ? soon.map((r) => html`<a class="ov-due" href="${buildHash('detail', {}, r.id)}"><span>${r.branchName}</span>${dueTag(r, today)}</a>`)
    : html`<div class="lbl">ไม่มีงานใกล้ครบกำหนด</div>`}
</section>
</div>
<div class="ov-col ov-right">
<section class="ov-status">
  ${['pending', 'collecting', 'done'].map((g) => html`<a class="mini ov-stat" href="${buildHash('list', { ...kf, group: g })}">
    <b style="color:${COLORS[g]}">${counts[g]}</b><span class="lbl">${GROUP_LABEL[g]}</span></a>`)}
</section>
<section class="card ov-khetcard">
  <h2 class="ov-h">ปริมาณงานแยกเขต</h2>
  ${khets.map((k) => html`<a class="ov-khet" href="${buildHash('list', { khet: k.khet })}">
    <span class="ov-kname">${k.khet}</span>
    ${stackBar(['pending', 'collecting', 'done', 'unknown'].map((g) => [k[g], COLORS[g]]), k.count)}
    <b>${k.count}</b></a>`)}
</section>
</div></div>`;
}

export default { render };
