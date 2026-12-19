import { html } from '../html.js';
import { baht, thaiDate } from '../format.js';
import { buildHash } from '../filters.js';
import { GROUP_LABEL, statusGroup, itemBucket, extraBucket } from '../rules.js';

const ITEMS = [['y1', 'Y1 งานมิเตอร์'], ['y2', 'Y2 ก่อสร้าง/หม้อแปลง'], ['y3', 'Y3 บริการอื่น ๆ'], ['extra', 'งานเพิ่ม']];
const BUCKET = { collected: ['รับชำระแล้ว', 'done'], awaiting: ['รอชำระ', 'collecting'], unbilled: ['ยังไม่ออกบิล', 'pending'] };
const DASH = '–';

const dateOr = (d) => (d ? thaiDate(d) : DASH);
// powerOn is free text in the data (e.g. "จ่ายไฟแล้ว"); show a date if it is one.
const textOrDate = (v) => (v == null ? DASH : /^\d{4}-\d{2}-\d{2}$/.test(v) ? thaiDate(v) : v);
const val = (v) => (v == null || v === '' ? DASH : v);

function badge(row, k) {
  const b = k === 'extra' ? extraBucket(row.amounts.extra, row.inv.extra, row.pay.extra) : itemBucket(row.st[k]);
  if (b) return html`<span class="badge st-${BUCKET[b][1]}">${BUCKET[b][0]}</span>`;
  return html`<span class="lbl">${k === 'extra' ? DASH : val(row.st[k])}</span>`;
}

export function render(state, route) {
  const row = state.rows.find((r) => r.id === route?.id);
  if (!row) {
    return html`<div class="card ls-empty span-all"><b>ไม่พบงานนี้</b>
  <a class="btn ls-clear" href="${buildHash('overview', {})}">กลับหน้าแรก</a></div>`;
  }
  const g = statusGroup(row.status);
  const hasCoords = row.lat != null && row.lng != null;
  const steps = [
    ['เริ่มงาน', dateOr(row.startDate)],
    ['จ่ายไฟ', textOrDate(row.powerOn)],
    ['กำหนดเสร็จ', dateOr(row.targetDate)],
    ['เสร็จจริง', dateOr(row.actualCompletionDate)],
  ];
  const info = [
    ['ผู้รับผิดชอบ', row.responsiblePea],
    ['กฟฟ.เขต', row.khet],
    ['Move-In', textOrDate(row.moveIn)],
    ['อัปโหลดรูป', row.photoUploaded],
    ['สถานะการดำเนินงาน', row.opStatus],
    ['หนังสืออ้างอิง', row.ref],
  ];

  return html`<div class="dt-page">
<div class="dt-head span-all">
  <button class="btn dt-back" type="button">‹ กลับ</button>
  <div class="dt-title"><h2>${row.branchName}</h2><div class="lbl">${row.branchCode} · ${row.responsiblePea ?? DASH}</div></div>
  <span class="badge st-${g}">${GROUP_LABEL[g]}</span>
</div>
<div class="dt-col dt-a">
<section class="card"><h3 class="ov-h">ไทม์ไลน์</h3>
  <ol class="dt-timeline">${steps.map(([l, v]) => html`<li><i></i><span class="lbl">${l}</span><b>${v}</b></li>`)}</ol>
</section>
<section class="card"><h3 class="ov-h">ข้อมูลอื่น</h3>
  ${info.map(([l, v]) => html`<div class="ov-line"><span class="lbl">${l}</span><b class="dt-v">${val(v)}</b></div>`)}
</section>
</div>
<div class="dt-col dt-b">
<section class="card"><h3 class="ov-h">ตารางเงิน · รวม ${baht(row.total)}</h3>
  ${ITEMS.map(([k, label]) => html`<div class="dt-money">
    <div class="dt-mtop"><span>${label}</span><b>${baht(row.amounts[k])}</b></div>
    <div class="dt-mbot">${badge(row, k)}<span class="lbl">ออกบิล ${dateOr(row.inv[k])} · ชำระ ${dateOr(row.pay[k])}</span></div>
  </div>`)}
</section>
${hasCoords ? html`<a class="btn dt-map" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=${row.lat},${row.lng}">เปิดใน Google Maps</a>` : ''}
</div>
</div>`;
}

export function mount(root) {
  root.querySelector('.dt-back')?.addEventListener('click', () => {
    if (history.length <= 1) location.hash = buildHash('overview', {});
    else history.back();
  });
}

export default { render, mount };
