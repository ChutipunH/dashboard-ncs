import { html, raw } from '../html.js';
import { thaiDate } from '../format.js';
import { thaiMonth } from '../growth.js';
import { ITEM_LABEL, NO_KHET } from '../rules.js';
import { tick } from './ticker.js';

// The per-khet summary card (like the paper report): since the start, or one month by pay date.
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n) => (n ? n.toLocaleString('en-US') : '0');
const amt = (n) => (Math.abs(n) >= 0.005 ? money.format(n) : '–');
const MONEY_KEYS = ['y1', 'y2', 'y3', 'extra'];
// 'ค่าก่อสร้างขยายเขต (คำร้อง Y2)' -> name, then the request code on its own line, as on the paper report
const headLabel = (s) => { const m = /^(.*?) (\(.*\))$/.exec(s); return m ? html`${m[1]}<br><small>${m[2]}</small>` : s; };

const CHEV = raw('<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>');
// key: the row's khet ('รวม' for the footer), so a figure runs from its own old value
const cells = (e, key = e.khet) => html`<td class="n">${tick(`sum.${key}.count`, e.count)}</td><td class="n">${tick(`sum.${key}.powered`, e.powered)}</td><td class="n">${tick(`sum.${key}.working`, e.working)}</td>${MONEY_KEYS.map((k) => html`<td>${tick(`sum.${key}.${k}`, e[k], 'amt')}</td>`)}<td class="t">${tick(`sum.${key}.total`, e.total, 'amt')}</td>`;

// a khet with nothing in it stays listed (as on the paper report) but steps back
const rowCls = (e, ui) => {
  const c = [ui.khet === e.khet && 'sel', !e.count && !(Math.abs(e.total) >= 0.005) && 'z'].filter(Boolean);
  return c.length ? ` class="${c.join(' ')}"` : '';
};

// summary: khetSummary(...); ui: { mode: 'all'|'month', month, months, khet, today, year }
export function khetSumTpl(summary, ui = {}) {
  const month = ui.mode === 'month';
  const opts = [...new Set([ui.month, ...(ui.months ?? [])].filter(Boolean))].sort().reverse();
  const sub = month
    ? `รับชำระใน ${thaiMonth(ui.month, true)}`
    : `สะสมตั้งแต่ต้น ถึง ${thaiDate(ui.today)}`;
  // the table always lists every khet, even while the page is narrowed to one
  const scope = ui.khet ? ' · แสดงทุกเขต' : '';
  const cur = month ? 'month' : 'all';
  const seg = (m, label) => html`<button type="button" data-summode="${m}" class="${cur === m ? 'on' : ''}" aria-pressed="${cur === m ? 'true' : 'false'}">${label}</button>`;
  // month mode: the count columns hold jobs paid that month, but power status is as of today
  const note = month ? html`<p class="ov-sumnote">จำนวนงาน = งานที่มีการชำระในเดือนนี้ · จ่ายไฟแล้ว/ระหว่างดำเนินงาน เป็นสถานะ ณ วันนี้</p>` : '';
  const head = html`<div class="ov-sum-head"><div><h2 class="ov-h">สรุปรายเขต${ui.year ? ` ปี ${Number(ui.year) + 543}` : ''}</h2><div class="lbl">${sub}${scope}</div>${note}</div>
  <div class="g-tools"><div class="seg" role="group" aria-label="ช่วงเวลา">${seg('all', 'สะสมตั้งแต่ต้น')}${seg('month', 'เฉพาะเดือน')}</div>${month
    ? html`<select id="ov-summonth" aria-label="เลือกเดือนที่รับชำระ">${opts.map((m) => html`<option value="${m}"${m === ui.month ? raw(' selected') : ''}>${thaiMonth(m, true)}</option>`)}</select>`
    : ''}</div></div>`;
  if (!summary?.rows?.length) {
    return html`${head}<div class="ov-jobhint">${month ? 'ไม่มีการรับชำระในเดือนนี้' : 'ยังไม่มีงาน'}</div>`;
  }
  return html`${head}
  <div class="ov-sum-cue" aria-hidden="true">เลื่อนดูยอดเงิน${CHEV}</div>
  <div class="ov-sum-scroll"><table class="ov-sumt">
    <thead><tr><th rowspan="2" scope="col">เขต</th><th rowspan="2" scope="col">จำนวนงาน</th><th rowspan="2" scope="col">จ่ายไฟแล้ว</th><th rowspan="2" scope="col">ระหว่างดำเนินงาน</th><th colspan="5" scope="colgroup" class="grp">รับชำระเงินแล้ว (บาท)</th></tr>
    <tr>${MONEY_KEYS.map((k) => html`<th scope="col">${headLabel(ITEM_LABEL[k])}</th>`)}<th scope="col">รวม</th></tr></thead>
    <tbody>${summary.rows.map((e) => html`<tr${raw(rowCls(e, ui))}>
      <th scope="row">${e.khet === NO_KHET ? e.khet : html`<button type="button" class="ov-sumk" data-sumkhet="${e.khet}" aria-pressed="${ui.khet === e.khet ? 'true' : 'false'}">${e.khet}</button>`}</th>${cells(e)}</tr>`)}</tbody>
    <tfoot><tr><th scope="row">รวม</th>${cells(summary.sum, 'รวม')}</tr></tfoot>
  </table></div>`;
}
