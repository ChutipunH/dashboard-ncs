import { html } from '../html.js';
import { baht, thaiDate } from '../format.js';
import { buildHash } from '../filters.js';
import { GROUP_LABEL, statusGroup, itemsOf, BUCKET_LABEL, BUCKET_GROUP } from '../rules.js';

const DASH = '–';

const dateOr = (d) => (d ? thaiDate(d) : DASH);
// powerOn is free text in the data (e.g. "จ่ายไฟแล้ว"); show a date if it is one.
const textOrDate = (v) => (v == null ? DASH : /^\d{4}-\d{2}-\d{2}$/.test(v) ? thaiDate(v) : v);
const val = (v) => (v == null || v === '' ? DASH : v);

function badge(it) {
  if (it.bucket) return html`<span class="badge st-${BUCKET_GROUP[it.bucket]}">${BUCKET_LABEL[it.bucket]}</span>`;
  return html`<span class="lbl">${val(it.status)}</span>`;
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
  ${itemsOf(row).map((it) => html`<div class="dt-money">
    <div class="dt-mtop"><span>${it.label}</span><b>${baht(it.amount)}</b></div>
    <div class="dt-mbot">${badge(it)}<span class="lbl">ออกบิล ${dateOr(it.inv)} · ชำระ ${dateOr(it.pay)}</span></div>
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
