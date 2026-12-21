import { html, raw } from '../html.js';
import { baht, thaiDate } from '../format.js';
import { buildHash } from '../filters.js';
import { GROUP_LABEL, rowGroup, itemsOf, BUCKET_LABEL, BUCKET_GROUP, dueInfo } from '../rules.js';

const DASH = '–';

const dateOr = (d) => (d ? thaiDate(d) : DASH);
// powerOn is free text in the data (e.g. "จ่ายไฟแล้ว"); show a date if it is one.
const textOrDate = (v) => (v == null ? DASH : /^\d{4}-\d{2}-\d{2}$/.test(v) ? thaiDate(v) : v);
const val = (v) => (v == null || v === '' ? DASH : v);
const BACK = raw('<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>');
const powered = (v) => v === 'จ่ายไฟแล้ว' || /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));

// the same tag as the overview's due list, so a job opened from there says why it was listed
function dueTag(row, today) {
  const { kind, days } = today ? dueInfo(row, today) : { kind: null };
  if (kind === 'overdue') return html`<span class="ov-tag over">เลยกำหนดจ่ายไฟ ${-days} วัน</span>`;
  if (kind === 'soon') return html`<span class="ov-tag">กำหนดจ่ายไฟ${days === 0 ? 'วันนี้' : `ในอีก ${days} วัน`}</span>`;
  return '';
}

function badge(it) {
  if (it.bucket) return html`<span class="badge st-${BUCKET_GROUP[it.bucket]}">${BUCKET_LABEL[it.bucket]}</span>`;
  return html`<span class="lbl">${val(it.status)}</span>`;
}

export function render(state, route) {
  const row = state.rows.find((r) => r.id === route?.id);
  if (!row) {
    return html`<div class="card ls-empty span-all"><b>ไม่พบงานนี้</b>
  <p class="lbl">ลิงก์อาจไม่ถูกต้อง หรืองานนี้ยังไม่มีหนังสืออ้างอิง จึงยังไม่แสดงใน dashboard</p>
  <a class="btn ls-clear" href="${buildHash('overview', {})}">กลับหน้าแรก</a></div>`;
  }
  const g = rowGroup(row);
  const hasCoords = row.lat != null && row.lng != null;
  const due = dueInfo(row, state.today);
  // done: the step happened (filled dot); late: the target passed with the work unfinished
  const steps = [
    ['เริ่มงาน', dateOr(row.startDate), row.startDate ? 'done' : ''],
    ['จ่ายไฟ', textOrDate(row.powerOn), powered(row.powerOn) ? 'done' : ''],
    ['กำหนดจ่ายไฟ', dateOr(row.targetDate), row.actualCompletionDate ? 'done' : due.kind === 'overdue' ? 'late' : ''],
    ['เสร็จจริง', dateOr(row.actualCompletionDate), row.actualCompletionDate ? 'done' : ''],
  ];
  const items = itemsOf(row);
  const shownItems = items.filter((it) => it.amount > 0 || it.inv || it.pay);
  const noneItems = items.filter((it) => !shownItems.includes(it));
  const info = [
    ['ผู้รับผิดชอบ', row.responsiblePea],
    ['กฟฟ.เขต', row.khet],
    ['วันย้ายเข้า (Move-In)', textOrDate(row.moveIn)],
    ['อัปโหลดรูป', row.photoUploaded],
    ['สถานะการดำเนินงาน', row.opStatus],
    ['หนังสืออ้างอิง', row.ref],
  ];

  return html`<div class="dt-page">
<div class="dt-head span-all">
  <button class="btn dt-back" type="button">${BACK}กลับ</button>
  <div class="dt-title"><h2>${row.branchName} <span class="badge st-${g}">${GROUP_LABEL[g]}</span></h2>
    <div class="lbl">${row.branchCode} · ${row.responsiblePea ?? DASH}${row.khet ? ` · ${row.khet}` : ''}</div>${dueTag(row, state.today)}</div>
  <div class="dt-total"><span class="lbl">มูลค่างาน${g === 'cancelled' ? ' · ไม่นับในยอด' : ''}</span>${row.total > 0 ? html`<b>${baht(row.total)}</b>` : html`<b class="off">ยังไม่มียอด</b>`}</div>
</div>
<div class="dt-col dt-a">
<section class="card"><h3 class="ov-h">ไทม์ไลน์</h3>
  <ol class="dt-timeline">${steps.map(([l, v, st]) => html`<li class="${st}"><i></i><span class="lbl">${l}</span><b>${v}</b></li>`)}</ol>
</section>
<section class="card"><h3 class="ov-h">ข้อมูลอื่น</h3>
  ${info.map(([l, v]) => html`<div class="ov-line"><span class="lbl">${l}</span><b class="dt-v">${val(v)}</b></div>`)}
</section>
</div>
<div class="dt-col dt-b">
<section class="card"><h3 class="ov-h">ตารางเงิน · ${row.total > 0 ? `รวม ${baht(row.total)}` : 'ยังไม่มียอด'}</h3>
  ${shownItems.map((it) => html`<div class="dt-money">
    <div class="dt-mtop"><span>${it.label}</span><b>${baht(it.amount)}</b></div>
    <div class="dt-mbot">${badge(it)}<span class="lbl">ออกใบแจ้งหนี้ ${dateOr(it.inv)} · ชำระ ${dateOr(it.pay)}</span></div>
  </div>`)}
  ${!shownItems.length ? html`<p class="dt-none">ยังไม่มียอดเงินในทุกงวด</p>`
    : noneItems.length ? html`<p class="dt-none">ไม่มียอด: ${noneItems.map((it) => it.label).join(', ')}</p>` : ''}
</section>
${hasCoords ? html`<a class="btn dt-map" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=${row.lat},${row.lng}">เปิดใน Google Maps</a>` : ''}
</div>
</div>`;
}

export function mount(root) {
  if (typeof scrollTo === 'function') scrollTo(0, 0); // a job opens at its top, wherever the list was scrolled
  root.querySelector('.dt-back')?.addEventListener('click', () => {
    if (history.length <= 1) location.hash = buildHash('overview', {});
    else history.back();
  });
}

export default { render, mount };
