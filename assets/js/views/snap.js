// One screen to capture and send: pick a khet on the left, see its figures and every branch in it.
// "ทุกเขต" shows the per-khet summary instead (85 jobs do not fit one picture).
// Designed for a landscape desktop capture; no motion, solid surfaces so the picture stays sharp.
import { html, raw } from '../html.js';
import { baht, thaiDate, thaiDateTime } from '../format.js';
import { buildHash } from '../filters.js';
import {
  KHETS, NO_KHET, GROUP_LABEL, GROUP_COLOR, BUCKET_GROUP, BUCKET_LABEL, ITEM_LABEL,
  rowGroup, isCancelled, itemsOf, revenueByMoney, countByGroup, khetSummary, dueInfo,
} from '../rules.js';
import { ORDER } from './overview.js';

const SHOWN = ['pending', 'collecting', 'done', 'unknown'];
const full = (n) => baht(Math.round(Number.isFinite(n) ? n : 0));
const num = (n) => (n ? n.toLocaleString('en-US') : '0');
const money2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amt = (n) => (Math.abs(n) >= 0.005 ? money2.format(n) : '–');
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const powered = (v) => v === 'จ่ายไฟแล้ว' || /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
const inKhet = (rows, k) => rows.filter((r) => (k === NO_KHET ? r.khet == null : r.khet === k));
const live = (rows) => rows.filter((r) => !isCancelled(r));

// overdue / soon counts among jobs still running
function dueCounts(rows, today) {
  const c = { overdue: 0, soon: 0 };
  for (const r of live(rows)) { const { kind } = dueInfo(r, today); if (kind) c[kind]++; }
  return c;
}

// the khet menu: every khet always listed, each with its job count and a thin status bar
export function railTpl(rows, sel) {
  const item = (k, label, list) => {
    const act = live(list);
    const c = countByGroup(act);
    const bar = act.length ? SHOWN.filter((g) => c[g]).map((g) => html`<i style="flex:${c[g]};background:${GROUP_COLOR[g]}"></i>`) : '';
    const on = (sel || '') === (k || '');
    return html`<a class="sn-k${on ? ' on' : ''}${act.length ? '' : ' z'}" href="${buildHash('snap', k ? { khet: k } : {})}"${on ? raw(' aria-current="page"') : ''}>
      <span class="sn-kn">${label}</span><b>${act.length}</b><span class="sn-kbar">${bar}</span></a>`;
  };
  // khet codes outside the 12 follow (as on the summary table), then jobs with no khet
  const others = [...new Set(rows.filter((r) => !isCancelled(r) && r.khet != null && !KHETS.includes(r.khet)).map((r) => r.khet))].sort((x, y) => x.localeCompare(y, 'th'));
  if (rows.some((r) => r.khet == null && !isCancelled(r))) others.push(NO_KHET);
  const extra = others.map((k) => item(k, k, inKhet(rows, k)));
  return html`<nav class="sn-rail" aria-label="เลือกเขต">${item('', 'ทุกเขต', rows)}<div class="sn-sep"></div>${KHETS.map((k) => item(k, k, inKhet(rows, k)))}${extra}</nav>`;
}

function kpis(rows, today) {
  const act = live(rows);
  const m = revenueByMoney(rows);
  const on = act.filter((r) => powered(r.powerOn)).length;
  const c = countByGroup(act);
  const d = dueCounts(rows, today);
  return html`<div class="sn-kpis">
    <div class="sn-kpi"><span>จำนวนงาน</span><b>${act.length}</b><small>จ่ายไฟแล้ว ${on} · ระหว่างดำเนินงาน ${act.length - on}</small></div>
    <div class="sn-kpi big"><span>รับชำระแล้ว</span><b>${full(m.collected)}</b><small>${pct(m.collected, m.total)}% ของมูลค่างาน ${full(m.total)}</small></div>
    <div class="sn-kpi"><span>รอชำระ</span><b>${full(m.awaiting)}</b><small>ยังไม่ออกใบแจ้งหนี้ ${full(m.unbilled)}</small></div>
    <div class="sn-kpi"><span>กำหนดเสร็จ</span><b>${d.overdue ? html`<em class="over">เลย ${d.overdue}</em>` : html`<em>เลย 0</em>`} <em class="soon">ใกล้ ${d.soon}</em></b><small>ใกล้ถึง คือภายใน 14 วัน</small></div>
  </div>
  <div class="sn-groups">${SHOWN.filter((g) => g !== 'unknown' || c.unknown).map((g) => html`<span><i style="background:${GROUP_COLOR[g]}"></i>${GROUP_LABEL[g]} <b>${c[g]}</b></span>`)}</div>`;
}

const DOT_CLS = { collected: 'paid', awaiting: 'wait', unbilled: 'unb' };
function dots(row) {
  return itemsOf(row).filter((it) => it.key !== 'extra').map((it) => (it.bucket
    ? html`<i class="sn-dot ${DOT_CLS[it.bucket]}" title="${it.key.toUpperCase()} ${BUCKET_LABEL[it.bucket]}"></i>`
    : html`<i class="sn-dot none" title="${it.key.toUpperCase()} ไม่มียอด"></i>`));
}

function dueCell(row, today) {
  if (row.actualCompletionDate) return html`<span class="sn-ok">เสร็จ ${thaiDate(row.actualCompletionDate)}</span>`;
  if (!row.targetDate) return '–';
  const { kind, days } = dueInfo(row, today);
  const tail = kind === 'overdue' ? html` <em class="over">เลย ${-days} วัน</em>` : kind === 'soon' ? html` <em class="soon">${days ? `อีก ${days} วัน` : 'วันนี้'}</em>` : '';
  return html`${thaiDate(row.targetDate)}${tail}`;
}

export function khetPanelTpl(state, khet) {
  const rows = inKhet(state.rows, khet);
  const cancelled = rows.filter(isCancelled).length;
  const list = live(rows).sort((a, b) => ORDER[rowGroup(a)] - ORDER[rowGroup(b)] || String(a.startDate || '').localeCompare(String(b.startDate || '')));
  const dense = list.length > 22 ? ' dense' : '';
  return html`${kpis(rows, state.today)}
  ${list.length ? html`<table class="sn-t${dense}">
    <thead><tr><th>#</th><th class="l">สาขา</th><th class="l">กฟฟ.</th><th>เริ่มงาน</th><th class="l">สถานะ</th><th>Y1 Y2 Y3</th><th class="r">มูลค่างาน</th><th>จ่ายไฟ</th><th class="l">กำหนดเสร็จ</th></tr></thead>
    <tbody>${list.map((r, i) => {
      const g = rowGroup(r);
      return html`<tr><td class="n">${i + 1}</td><td class="l nm"><b>${r.branchName}</b><small>${r.branchCode}</small></td><td class="l">${r.responsiblePea ?? '–'}</td>
        <td>${thaiDate(r.startDate)}</td><td class="l"><span class="badge st-${g}">${GROUP_LABEL[g]}</span></td><td class="dots">${dots(r)}</td>
        <td class="r">${r.total > 0 ? full(r.total) : html`<span class="sn-mute">ยังไม่มียอด</span>`}</td>
        <td>${powered(r.powerOn) ? html`<span class="sn-ok">✓ จ่ายไฟแล้ว</span>` : html`<span class="sn-mute">ยังไม่จ่าย</span>`}</td><td class="l">${dueCell(r, state.today)}</td></tr>`;
    })}</tbody></table>`
    : html`<div class="sn-empty">ยังไม่มีงานที่มีหนังสืออ้างอิงในเขตนี้</div>`}
  ${footTpl(cancelled, true)}`;
}

const headLabel = (s) => { const m = /^(.*?) (\(.*\))$/.exec(s); return m ? html`${m[1]}<br><small>${m[2]}</small>` : s; };

export function allKhetsTpl(state) {
  const sum = khetSummary(state.rows);
  const extra = (k) => {
    const act = live(inKhet(state.rows, k));
    return { c: countByGroup(act), d: dueCounts(act, state.today) };
  };
  const cells = (e, x) => html`<td>${num(e.count)}</td><td>${num(e.powered)}</td><td>${num(e.working)}</td>
    <td>${num(x.c.pending)}</td><td>${num(x.c.collecting)}</td><td>${num(x.c.done)}</td><td>${x.d.overdue ? html`<em class="over">${x.d.overdue}</em>` : '0'}</td>
    ${['y1', 'y2', 'y3', 'extra'].map((k) => html`<td class="r">${amt(e[k])}</td>`)}<td class="r t">${amt(e.total)}</td>`;
  const tot = { c: countByGroup(live(state.rows)), d: dueCounts(state.rows, state.today) };
  return html`${kpis(state.rows, state.today)}
  <table class="sn-t sn-sum">
    <thead><tr><th rowspan="2" class="l">เขต</th><th rowspan="2">จำนวนงาน</th><th rowspan="2">จ่ายไฟแล้ว</th><th rowspan="2">ระหว่าง<br>ดำเนินงาน</th>
      <th colspan="3" class="grp">สถานะชำระเงิน (งาน)</th><th rowspan="2">เลย<br>กำหนด</th><th colspan="5" class="grp">รับชำระเงินแล้ว (บาท)</th></tr>
    <tr>${SHOWN.slice(0, 3).map((g) => html`<th><i class="sn-sw" style="background:${GROUP_COLOR[g]}"></i>${GROUP_LABEL[g]}</th>`)}${['y1', 'y2', 'y3', 'extra'].map((k) => html`<th class="r">${headLabel(ITEM_LABEL[k])}</th>`)}<th class="r">รวม</th></tr></thead>
    <tbody>${sum.rows.map((e) => html`<tr class="${e.count ? '' : 'z'}"><th class="l"><a href="${buildHash('snap', { khet: e.khet })}">${e.khet}</a></th>${cells(e, extra(e.khet))}</tr>`)}</tbody>
    <tfoot><tr><th class="l">รวม</th>${cells(sum.sum, tot)}</tr></tfoot>
  </table>
  ${footTpl(state.rows.filter(isCancelled).length, false)}`;
}

function footTpl(cancelled, withDots) {
  return html`<footer class="sn-foot">
    ${withDots ? html`<span class="sn-leg"><i class="sn-dot paid"></i>${BUCKET_LABEL.collected}</span><span class="sn-leg"><i class="sn-dot wait"></i>${BUCKET_LABEL.awaiting}</span><span class="sn-leg"><i class="sn-dot unb"></i>${BUCKET_LABEL.unbilled}</span><span class="sn-leg"><i class="sn-dot none"></i>ไม่มียอด</span><span class="sn-gap"></span>` : ''}
    <span>นับเฉพาะงานที่มีหนังสืออ้างอิง · ไม่รวมงานยกเลิก${cancelled ? ` (ยกเลิก ${cancelled} งาน)` : ''}</span></footer>`;
}

export function render(state, route) {
  const khet = route?.filters?.khet || '';
  const title = khet ? `สรุปงาน ${khet}` : 'สรุปงานทุกเขต';
  return html`<div class="sn-page">
  <aside class="sn-side"><a class="sn-brand" href="${buildHash('overview', {})}"><img src="assets/img/logo-mark.png" alt="" width="40" height="32"><span>NCS Dashboard</span></a>${railTpl(state.rows, khet)}</aside>
  <main class="sn-main">
    <header class="sn-head"><h1>${title}</h1><span class="sn-asof">ข้อมูล ณ ${thaiDateTime(state.generatedAt)} น.</span></header>
    ${khet ? khetPanelTpl(state, khet) : allKhetsTpl(state)}
  </main>
  <p class="sn-narrow">หน้านี้ออกแบบสำหรับแคปหน้าจอจากจอคอม (แนวนอน)</p>
</div>`;
}

export function mount() {
  if (typeof scrollTo === 'function') scrollTo(0, 0);
}

export default { render, mount };
