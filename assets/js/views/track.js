// ติดตามงาน: one landscape screen per khet showing where every job stands (ขั้นตอนงาน), how long it has
// waited and how long is left, most urgent first, so the field team knows what to push. "ทุกเขต" shows
// the count per khet and the jobs to push across all khets. Solid surfaces, no motion: it is captured
// and sent as a picture.
import { html, raw } from '../html.js';
import { baht, thaiDate } from '../format.js';
import { buildHash } from '../filters.js';
import {
  KHETS, NO_KHET, GROUP_COLOR, BUCKET_LABEL, STAGE_LABEL, STAGE_STEP, STAGE_LIMITS,
  isCancelled, itemsOf, revenueByMoney, countByGroup, jobStage, stageOrder, isPowered,
} from '../rules.js';

const SHOWN = ['pending', 'collecting', 'done', 'unknown'];
const full = (n) => baht(Math.round(Number.isFinite(n) ? n : 0));
const inKhet = (rows, k) => rows.filter((r) => (k === NO_KHET ? r.khet == null : r.khet === k));
const live = (rows) => rows.filter((r) => !isCancelled(r));
const staged = (rows, today) => live(rows).map((row) => ({ row, s: jobStage(row, today) }));
const byUrgency = (a, b) => stageOrder(a.s, b.s) || String(a.row.branchName).localeCompare(String(b.row.branchName), 'th');

// counts per step, and how many of them are past their line
function stageCounts(list) {
  const c = { invoice: 0, pay: 0, power: 0, powered: 0, unknown: 0, late: 0, invoiceLate: 0, payLate: 0, powerLate: 0, powerWarn: 0 };
  for (const { s } of list) {
    c[s.step]++;
    if (s.level === 'late') { c.late++; c[`${s.step}Late`]++; }
    if (s.step === 'power' && s.level === 'warn') c.powerWarn++;
  }
  return c;
}

// the khet menu: every khet always listed, its job count, a thin status bar, and a red count of late jobs
export function railTpl(rows, sel, today) {
  const item = (k, label, list) => {
    const act = live(list);
    const c = countByGroup(act);
    const late = stageCounts(staged(act, today)).late;
    const bar = act.length ? SHOWN.filter((g) => c[g]).map((g) => html`<i style="flex:${c[g]};background:${GROUP_COLOR[g]}"></i>`) : '';
    const on = (sel || '') === (k || '');
    return html`<a class="tk-k${on ? ' on' : ''}${act.length ? '' : ' z'}" href="${buildHash('track', k ? { khet: k } : {})}"${on ? raw(' aria-current="page"') : ''}>
      <span class="tk-kn">${label}</span>${late ? html`<span class="tk-late" title="เกินเกณฑ์ ${late} งาน">${late}</span>` : ''}<b>${act.length}</b><span class="tk-kbar">${bar}</span></a>`;
  };
  // khet codes outside the 12 follow (as on the summary table), then jobs with no khet
  const others = [...new Set(rows.filter((r) => !isCancelled(r) && r.khet != null && !KHETS.includes(r.khet)).map((r) => r.khet))].sort((x, y) => x.localeCompare(y, 'th'));
  if (rows.some((r) => r.khet == null && !isCancelled(r))) others.push(NO_KHET);
  return html`<nav class="tk-rail" aria-label="เลือกเขต">${item('', 'ทุกเขต', rows)}<div class="tk-sep"></div>${KHETS.map((k) => item(k, k, inKhet(rows, k)))}${others.map((k) => item(k, k, inKhet(rows, k)))}</nav>`;
}

function cards(list, rows) {
  const c = stageCounts(list);
  const m = revenueByMoney(rows);
  const late = (n, t) => (n ? html`<em class="lv-late">${t} ${n}</em>` : html`<em class="tk-mute">${t} 0</em>`);
  return html`<div class="tk-cards">
    <div class="tk-card"><span>${STAGE_LABEL.invoice}</span><b>${c.invoice}</b>${late(c.invoiceLate, `เกิน ${STAGE_LIMITS.invoice.late} วัน`)}</div>
    <div class="tk-card"><span>${STAGE_LABEL.pay}</span><b>${c.pay}</b>${late(c.payLate, `เกิน ${STAGE_LIMITS.pay.late} วัน`)}</div>
    <div class="tk-card"><span>${STAGE_LABEL.power}</span><b>${c.power}</b>${late(c.powerLate, 'เลยกำหนด')}${c.powerWarn ? html` <em class="lv-warn">ใกล้ ${c.powerWarn}</em>` : ''}</div>
    <div class="tk-card done"><span>${STAGE_LABEL.powered}</span><b>${c.powered}</b><em class="tk-mute">จาก ${list.length} งาน${c.unknown ? ` · ไม่ทราบสถานะ ${c.unknown}` : ''}</em></div>
  </div>
  <p class="tk-money">รับชำระแล้ว <b>${full(m.collected)}</b> · รอชำระ <b>${full(m.awaiting)}</b> · ยังไม่ออกใบแจ้งหนี้ <b>${full(m.unbilled)}</b></p>`;
}

// the step cell: four marks (letter, invoice, paid, power-on), the step, and its days in the level's colour
function stageCell(s) {
  const n = STAGE_STEP[s.step];
  const marks = [1, 2, 3, 4].map((i) => html`<i class="${i < n || s.step === 'powered' ? 'past' : i === n ? `now lv-${s.level ?? 'none'}` : ''}"></i>`);
  let tag = '', sub = '';
  if (s.step === 'invoice') tag = s.days === null ? html`<em class="tk-mute">ไม่มีวันที่ได้หนังสือ</em>` : html`<em class="lv-${s.level}">${s.days} วัน</em>`;
  if (s.step === 'pay') tag = s.days === null ? html`<em class="tk-mute">ไม่มีวันออกใบแจ้งหนี้</em>` : html`<em class="lv-${s.level}">${s.days} วัน</em>`;
  if (s.step === 'power') {
    tag = s.left === null ? html`<em class="tk-mute">ไม่มีกำหนดเสร็จ</em>`
      : html`<em class="lv-${s.level}">${s.left < 0 ? `เลยกำหนด ${-s.left} วัน` : s.left === 0 ? 'ครบกำหนดวันนี้' : `เหลือ ${s.left} วัน`}</em>`;
    if (s.days !== null) sub = html`<small>ชำระครบ ${s.days} วัน</small>`;
  }
  if (s.extra) sub = html`${sub}<small>งานเพิ่ม${s.extra === 'awaiting' ? 'รอชำระ' : 'ยังไม่ออกใบแจ้งหนี้'}</small>`;
  return html`<span class="tk-steps" aria-hidden="true">${marks}</span><b>${STAGE_LABEL[s.step]}</b> ${tag}${sub}`;
}

const DOT_CLS = { collected: 'paid', awaiting: 'wait', unbilled: 'unb' };
const dots = (row) => itemsOf(row).filter((it) => it.key !== 'extra').map((it) => (it.bucket
  ? html`<i class="tk-dot ${DOT_CLS[it.bucket]}" title="${it.key.toUpperCase()} ${BUCKET_LABEL[it.bucket]}"></i>`
  : html`<i class="tk-dot none" title="${it.key.toUpperCase()} ไม่มียอด"></i>`));

const targetCell = (row) => (row.actualCompletionDate ? html`<span class="tk-ok">เสร็จ ${thaiDate(row.actualCompletionDate)}</span>` : row.targetDate ? thaiDate(row.targetDate) : '–');

// short: the jobs-to-push list beside the khet table (khet instead of money, dots and power columns)
function jobRows(list, short) {
  return list.map(({ row: r, s }, i) => html`<tr class="lvr-${s.level ?? 'none'}"><td class="n">${i + 1}</td>
    <td class="l nm"><a href="${buildHash('detail', {}, r.id)}"><b>${r.branchName}</b></a><small>${r.branchCode}</small></td>
    ${short ? html`<td class="l">${r.khet ?? NO_KHET}</td>` : html`<td class="l">${r.responsiblePea ?? '–'}</td>`}
    <td>${r.refDate ? thaiDate(r.refDate) : html`<span class="tk-mute">–</span>`}</td>
    <td class="l stage">${stageCell(s)}</td>
    ${short ? '' : html`<td class="dots">${dots(r)}</td>
    <td class="r">${r.total > 0 ? full(r.total) : html`<span class="tk-mute">ยังไม่มียอด</span>`}</td>
    <td>${isPowered(r) ? html`<span class="tk-ok">✓ จ่ายไฟแล้ว</span>` : html`<span class="tk-mute">ยังไม่จ่าย</span>`}</td>`}<td class="l">${targetCell(r)}</td></tr>`);
}

const jobHead = (short) => html`<thead><tr><th>#</th><th class="l">สาขา</th><th class="l">${short ? 'เขต' : 'กฟฟ.'}</th><th>ได้รับหนังสือ</th><th class="l">ขั้นตอนตอนนี้</th>${short ? '' : html`<th>Y1 Y2 Y3</th><th class="r">มูลค่างาน</th><th>จ่ายไฟ</th>`}<th class="l">กำหนดเสร็จ</th></tr></thead>`;

export function khetPanelTpl(state, khet) {
  const rows = inKhet(state.rows, khet);
  const list = staged(rows, state.today).sort(byUrgency);
  return html`<header class="tk-head"><h1>ติดตามงาน · ${khet}</h1><span>${list.length} งาน · เรียงจากงานที่ต้องเร่งที่สุด</span></header>
  ${cards(list, rows)}
  ${list.length ? html`<table class="tk-t${list.length > 20 ? ' dense' : ''}">${jobHead(false)}<tbody>${jobRows(list, false)}</tbody></table>`
    : html`<div class="tk-empty">ยังไม่มีงานที่มีหนังสืออ้างอิงในเขตนี้</div>`}
  ${footTpl(rows.filter(isCancelled).length)}`;
}

const URGENT_MAX = 12;
export function allKhetsTpl(state) {
  const all = staged(state.rows, state.today);
  const khets = [...KHETS, ...new Set(state.rows.filter((r) => !KHETS.includes(r.khet)).map((r) => r.khet ?? NO_KHET))];
  const line = (k) => {
    const list = all.filter(({ row }) => (k === NO_KHET ? row.khet == null : row.khet === k));
    return { k, n: list.length, c: stageCounts(list) };
  };
  const lines = [...new Set(khets)].map(line).filter((l) => KHETS.includes(l.k) || l.n);
  const red = (n) => (n ? html` <em class="lv-late">(${n})</em>` : '');
  const cells = (l) => html`<td>${l.n}</td><td>${l.c.invoice}${red(l.c.invoiceLate)}</td><td>${l.c.pay}${red(l.c.payLate)}</td>
    <td>${l.c.power}${red(l.c.powerLate)}${l.c.powerWarn ? html` <em class="lv-warn">ใกล้ ${l.c.powerWarn}</em>` : ''}</td><td>${l.c.powered}</td>`;
  const urgent = all.filter(({ s }) => s.level === 'late' || s.level === 'warn').sort(byUrgency);
  return html`<header class="tk-head"><h1>ติดตามงาน · ทุกเขต</h1><span>${all.length} งาน</span></header>
  ${cards(all, state.rows)}
  <div class="tk-split">
    <table class="tk-t tk-sum"><thead><tr><th class="l">เขต</th><th>งาน</th><th>${STAGE_LABEL.invoice}</th><th>${STAGE_LABEL.pay}</th><th>${STAGE_LABEL.power}</th><th>${STAGE_LABEL.powered}</th></tr></thead>
      <tbody>${lines.map((l) => html`<tr class="${l.n ? '' : 'z'}"><th class="l"><a href="${buildHash('track', { khet: l.k })}">${l.k}</a></th>${cells(l)}</tr>`)}</tbody>
      <tfoot><tr><th class="l">รวม</th>${cells({ n: all.length, c: stageCounts(all) })}</tr></tfoot></table>
    <section class="tk-urgent"><h2>งานที่ต้องเร่ง <span>${urgent.length} งาน${urgent.length > URGENT_MAX ? ` · แสดง ${URGENT_MAX} งานแรก เลือกเขตด้านซ้ายเพื่อดูครบ` : ''}</span></h2>
      ${urgent.length ? html`<table class="tk-t dense">${jobHead(true)}<tbody>${jobRows(urgent.slice(0, URGENT_MAX), true)}</tbody></table>`
        : html`<div class="tk-empty">ไม่มีงานที่เกินหรือใกล้เกณฑ์</div>`}</section>
  </div>
  ${footTpl(state.rows.filter(isCancelled).length)}`;
}

function footTpl(cancelled) {
  const L = STAGE_LIMITS;
  const band = (l) => `เหลือง >${l.warn} แดง >${l.late} วัน`;
  const same = L.invoice.warn === L.pay.warn && L.invoice.late === L.pay.late;
  const rule = `${STAGE_LABEL.invoice} นับจากวันได้รับหนังสือ${same ? '' : ` (${band(L.invoice)})`} · ${STAGE_LABEL.pay} นับจากวันออกใบแจ้งหนี้ (${same ? `ทั้งสองขั้น ${band(L.pay)}` : band(L.pay)}) · ${STAGE_LABEL.power} นับถอยหลังถึงกำหนดเสร็จ (เหลือง ≤${L.power.warn} วัน แดงเมื่อเลย)`;
  return html`<footer class="tk-foot">
    <span><i class="sw lv-ok"></i>ปกติ</span><span><i class="sw lv-warn"></i>ใกล้เกณฑ์</span><span><i class="sw lv-late"></i>เกินเกณฑ์</span>
    <span class="tk-rule">${rule}</span>
    <span class="tk-gap"></span>
    <span><i class="tk-dot paid"></i>ชำระแล้ว <i class="tk-dot wait"></i>รอชำระ <i class="tk-dot unb"></i>ยังไม่ออกใบแจ้งหนี้ <i class="tk-dot none"></i>ไม่มียอด</span>
    <span>นับเฉพาะงานที่มีหนังสืออ้างอิง · ไม่รวมงานยกเลิก${cancelled ? ` (${cancelled} งาน)` : ''}</span></footer>`;
}

export function render(state, route) {
  const khet = route?.filters?.khet || '';
  return html`<div class="tk-page">
  <aside class="tk-side">${railTpl(state.rows, khet, state.today)}</aside>
  <div class="tk-main">${khet ? khetPanelTpl(state, khet) : allKhetsTpl(state)}</div>
  <p class="tk-narrow">หน้านี้ออกแบบสำหรับแคปหน้าจอจากจอคอม (แนวนอน)</p>
</div>`;
}

export function mount() {
  if (typeof scrollTo === 'function') scrollTo(0, 0);
}

export default { render, mount };
