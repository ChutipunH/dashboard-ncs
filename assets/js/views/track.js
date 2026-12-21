// ติดตามงาน: one landscape screen per khet showing where every job stands (ขั้นตอนงาน), how long it has
// waited and how long is left, most urgent first, so the field team knows what to push. "ทุกเขต" shows
// the count per khet and the jobs to push across all khets. Solid surfaces, no motion: it is captured
// and sent as a picture.
import { html, raw } from '../html.js';
import { baht, thaiDate } from '../format.js';
import { buildHash } from '../filters.js';
import {
  KHETS, NO_KHET, GROUP_COLOR, BUCKET_LABEL, STAGE_LABEL, STAGE_STEP, STAGE_LIMITS,
  isCancelled, itemsOf, revenueByMoney, countByGroup, jobStage, stageOrder, daysTo,
} from '../rules.js';

const SHOWN = ['pending', 'collecting', 'done', 'unknown'];
const full = (n) => baht(Math.round(Number.isFinite(n) ? n : 0));
const inKhet = (rows, k) => rows.filter((r) => (k === NO_KHET ? r.khet == null : r.khet === k));
const live = (rows) => rows.filter((r) => !isCancelled(r));
const staged = (rows, today) => live(rows).map((row) => ({ row, s: jobStage(row, today) }));
// the three urgency words, used everywhere on the page
const LEVEL_WORD = { ok: 'ทันเวลา', warn: 'ควรเร่ง', late: 'ล่าช้า' };
const byUrgency = (a, b) => stageOrder(a.s, b.s) || String(a.row.branchName).localeCompare(String(b.row.branchName), 'th');

// Sorting the job tables. A column header picks the order, pressed again it flips; without a pick the list
// is most urgent first. Jobs with nothing to sort by (no date, no money, finished for กำหนดจ่ายไฟ) always
// sink to the bottom, and ties keep the urgency order. The pick travels in the link with khet and step.
const SORT = {
  name: { label: 'สาขา', dir: 'asc', key: ({ row }) => row.branchName || null },
  place: { label: 'กฟฟ.', short: 'เขต', dir: 'asc', key: ({ row }, short) => (short ? row.khet : row.responsiblePea) || null },
  ref: { label: 'ได้รับหนังสือ', dir: 'asc', key: ({ row }) => row.refDate || null },
  stage: { label: 'ขั้นตอนตอนนี้', dir: 'asc', key: ({ s }) => STAGE_STEP[s.step] || null },
  wait: { label: 'ค้างขั้นนี้มาแล้ว', dir: 'desc', key: ({ s }) => (['invoice', 'pay', 'power'].includes(s.step) ? s.days : null) },
  value: { label: 'มูลค่างาน', dir: 'desc', key: ({ row }) => (row.total > 0 ? row.total : null) },
  due: { label: 'กำหนดจ่ายไฟ', dir: 'asc', key: ({ row }) => (row.actualCompletionDate ? null : row.targetDate || null) },
};
const sortLabel = (key, short) => (short && SORT[key].short) || SORT[key].label;
const dirOf = (v) => (SORT[v.sort] ? v.dir || SORT[v.sort].dir : null);
export function sortJobs(list, sort, dir, short = false) {
  const def = SORT[sort];
  if (!def) return [...list].sort(byUrgency);
  const sign = (dir || def.dir) === 'desc' ? -1 : 1;
  const cmp = (x, y) => (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'th', { numeric: true }));
  return [...list].sort((a, b) => {
    const x = def.key(a, short) ?? null, y = def.key(b, short) ?? null;
    if (x === null || y === null) return x === y ? byUrgency(a, b) : x === null ? 1 : -1;
    return cmp(x, y) * sign || byUrgency(a, b);
  });
}
// the link state every link on the page keeps: khet, step and the sort
const keep = (v, over = {}) => ({ khet: v.khet || undefined, step: v.step || undefined, sort: v.sort, dir: v.dir, ...over });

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

// the khet menu: every khet always listed, its job count and a thin status bar (a picked step stays picked)
export function railTpl(rows, sel, step = '', sort = {}) {
  const item = (k, label, list) => {
    const act = live(list);
    const c = countByGroup(act);
    const bar = act.length ? SHOWN.filter((g) => c[g]).map((g) => html`<i style="flex:${c[g]};background:${GROUP_COLOR[g]}"></i>`) : '';
    const on = (sel || '') === (k || '');
    return html`<a class="tk-k${on ? ' on' : ''}${act.length ? '' : ' z'}" href="${buildHash('track', { khet: k || undefined, step, sort: sort.sort, dir: sort.dir })}"${on ? raw(' aria-current="page"') : ''}>
      <span class="tk-kn">${label}</span><b>${act.length}</b><span class="tk-kbar">${bar}</span></a>`;
  };
  // khet codes outside the 12 follow (as on the summary table), then jobs with no khet
  const others = [...new Set(rows.filter((r) => !isCancelled(r) && r.khet != null && !KHETS.includes(r.khet)).map((r) => r.khet))].sort((x, y) => x.localeCompare(y, 'th'));
  if (rows.some((r) => r.khet == null && !isCancelled(r))) others.push(NO_KHET);
  return html`<nav class="tk-rail" aria-label="เลือกเขต">${item('', 'ทุกเขต', rows)}<div class="tk-sep"></div>${KHETS.map((k) => item(k, k, inKhet(rows, k)))}${others.map((k) => item(k, k, inKhet(rows, k)))}</nav>`;
}

// the four step cards double as the filter: picking one keeps only that step's jobs, picking it again
// shows them all. The choice travels in the link, so a link sent to the field team opens the same view.
function cards(list, rows, khet = '', step = '', sort = {}) {
  const c = stageCounts(list);
  const m = revenueByMoney(rows);
  const L = STAGE_LIMITS;
  const none = html`<em class="tk-mute">ไม่มีงาน${LEVEL_WORD.late}</em>`;
  const late = (n, step) => (n ? html`<em class="lv-late">${LEVEL_WORD.late} ${n} งาน</em> <em class="tk-mute">(ค้าง &gt;${L[step].late} วัน)</em>` : none);
  const power = c.powerLate || c.powerWarn
    ? html`${c.powerLate ? html`<em class="lv-late">เลยกำหนดจ่ายไฟ ${c.powerLate} งาน</em>` : ''}${c.powerLate && c.powerWarn ? ' · ' : ''}${c.powerWarn ? html`<em class="lv-warn">${LEVEL_WORD.warn} ${c.powerWarn} งาน</em> <em class="tk-mute">(อีก ≤${L.power.warn} วัน)</em>` : ''}`
    : none;
  const card = (st, body, extra = '') => {
    const on = step === st;
    return html`<a class="tk-card${extra}${on ? ' on' : ''}" href="${buildHash('track', { khet: khet || undefined, step: on ? undefined : st, sort: sort.sort, dir: sort.dir })}"${on ? raw(' aria-current="true"') : ''} title="${on ? 'กดอีกครั้งเพื่อดูทุกขั้น' : `ดูเฉพาะ${STAGE_LABEL[st]}`}"><span>${STAGE_LABEL[st]}</span><b>${c[st]}</b>${body}</a>`;
  };
  return html`<nav class="tk-cards${step ? ' picked' : ''}" aria-label="กรองตามขั้นตอน">
    ${card('invoice', late(c.invoiceLate, 'invoice'))}
    ${card('pay', late(c.payLate, 'pay'))}
    ${card('power', power)}
    ${card('powered', html`<em class="tk-mute">จาก ${list.length} งาน${c.unknown ? ` · ไม่ทราบสถานะ ${c.unknown}` : ''}</em>`, ' done')}
  </nav>
  <p class="tk-money">รับชำระแล้ว <b>${full(m.collected)}</b> · รอชำระ <b>${full(m.awaiting)}</b> · ยังไม่ออกใบแจ้งหนี้ <b>${full(m.unbilled)}</b></p>`;
}

// the step cell: four marks (letter, invoice, paid, power-on) saying only where the job is, its name, and a
// note when งานเพิ่ม lags. Urgency is not coloured here: it lives on the boxed number and the row edge.
function stageCell(s) {
  const n = STAGE_STEP[s.step];
  const marks = [1, 2, 3, 4].map((i) => html`<i class="${i < n || s.step === 'powered' ? 'past' : i === n ? 'now' : ''}"></i>`);
  const note = s.extra ? html`<small>งานเพิ่ม${s.extra === 'awaiting' ? 'รอชำระ' : 'ยังไม่ออกใบแจ้งหนี้'}</small>` : '';
  return html`<span class="tk-steps" aria-hidden="true">${marks}</span><b>${STAGE_LABEL[s.step]}</b>${note}`;
}

// ค้างขั้นนี้มาแล้ว: days spent in the step. Boxed in the level's colour where it decides the urgency
// (waiting for the invoice or the payment); plain while waiting for power-on, where the due date decides.
const MISSING = { invoice: 'ไม่มีวันที่ได้หนังสือ', pay: 'ไม่มีวันออกใบแจ้งหนี้' };
function waitCell(s) {
  if (s.step === 'powered' || s.step === 'unknown') return html`<span class="tk-mute">–</span>`;
  if (s.days === null) return html`<span class="tk-mute">${MISSING[s.step] ?? '–'}</span>`;
  return s.step === 'power' ? html`<span class="tk-plain">${s.days} วัน</span>` : html`<em class="tk-pill lv-${s.level}">${s.days} วัน</em>`;
}

// กำหนดจ่ายไฟ (the job's target date): the date, then how far away it is. Boxed only while waiting for power-on, where it decides.
const leftText = (left) => (left < 0 ? `เลย ${-left} วัน` : left === 0 ? 'ถึงกำหนดวันนี้' : `อีก ${left} วัน`);
function dueCell(row, s, today) {
  if (row.actualCompletionDate) return html`<span class="tk-ok">✓ เสร็จ ${thaiDate(row.actualCompletionDate)}</span>`;
  if (!row.targetDate) return html`<span class="tk-mute">${s.step === 'power' ? 'ไม่มีกำหนดจ่ายไฟ' : '–'}</span>`;
  const date = html`<span class="tk-date">${thaiDate(row.targetDate)}</span>`;
  if (s.step === 'powered') return date;
  const left = s.step === 'power' ? s.left : daysTo(row.targetDate, today);
  if (left === null) return date;
  return s.step === 'power' ? html`${date}<em class="tk-pill lv-${s.level}">${leftText(left)}</em>` : html`${date}<small class="tk-mute">${leftText(left)}</small>`;
}

// Y1–Y3 status circles with an icon inside, so the state reads without the colour
const ICON = {
  collected: '<path d="M4.6 8.3l2.2 2.2 4.6-4.8" stroke-width="2"/>',
  awaiting: '<circle cx="8" cy="8" r="4.3" stroke-width="1.5"/><path d="M8 5.6V8l1.7 1.2" stroke-width="1.5"/>',
  unbilled: '<rect x="4.9" y="3.6" width="6.2" height="8.8" rx="1.1" stroke-width="1.4"/><path d="M6.6 6.3h2.8M6.6 8h2.8M6.6 9.7h1.6" stroke-width="1.2"/>',
};
const DOT_CLS = { collected: 'paid', awaiting: 'wait', unbilled: 'unb' };
export function dotTpl(bucket, title = '') {
  if (!bucket) return html`<i class="tk-dot none" title="${title}"></i>`;
  return html`<i class="tk-dot ${DOT_CLS[bucket]}" title="${title}"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="#061217" stroke-linecap="round" stroke-linejoin="round">${raw(ICON[bucket])}</svg></i>`;
}
const dots = (row) => itemsOf(row).filter((it) => it.key !== 'extra')
  .map((it) => dotTpl(it.bucket, `${it.key.toUpperCase()} ${it.bucket ? BUCKET_LABEL[it.bucket] : 'ไม่มียอด'}`));

// short: the jobs-to-push list beside the khet table (khet instead of กฟฟ., no circles or money)
function jobRows(list, short, today) {
  return list.map(({ row: r, s }, i) => html`<tr class="lvr-${s.level ?? 'none'}"><td class="n">${i + 1}</td>
    <td class="l nm"><a href="${buildHash('detail', {}, r.id)}"><b>${r.branchName}</b></a><small>${r.branchCode}</small></td>
    ${short ? html`<td class="l">${r.khet ?? NO_KHET}</td>` : html`<td class="l">${r.responsiblePea ?? '–'}</td>`}
    <td>${r.refDate ? thaiDate(r.refDate) : html`<span class="tk-mute">–</span>`}</td>
    <td class="l stage">${stageCell(s)}</td>
    <td class="wait">${waitCell(s)}</td>
    ${short ? '' : html`<td class="dots">${dots(r)}</td>
    <td class="r">${r.total > 0 ? full(r.total) : html`<span class="tk-mute">ยังไม่มียอด</span>`}</td>`}
    <td class="l due">${dueCell(r, s, today)}</td></tr>`);
}

// a header that sorts: the arrow shows the order in force, ↕ that the column can be sorted
function sortTh(key, cls, short, v) {
  const on = v.sort === key, d = on ? dirOf(v) : null;
  const next = on ? (d === 'asc' ? 'desc' : 'asc') : SORT[key].dir;
  const label = sortLabel(key, short);
  return html`<th class="${cls}" aria-sort="${on ? (d === 'asc' ? 'ascending' : 'descending') : 'none'}"><a class="tk-sort${on ? ' on' : ''}" href="${buildHash('track', keep(v, { sort: key, dir: next }))}" title="เรียงตาม${label}">${label}<i aria-hidden="true">${on ? (d === 'asc' ? '↑' : '↓') : '↕'}</i></a></th>`;
}
const jobHead = (short, v = {}) => html`<thead><tr><th>#</th>${sortTh('name', 'l', short, v)}${sortTh('place', 'l', short, v)}${sortTh('ref', '', short, v)}${sortTh('stage', 'l', short, v)}${sortTh('wait', '', short, v)}${short ? '' : html`<th>Y1 Y2 Y3</th>${sortTh('value', 'r', short, v)}`}${sortTh('due', 'l', short, v)}</tr></thead>`;

// what the heading says about the list: how many shown, and the way back to every step
function countLine(shown, all, v, short = false) {
  const head = v.step
    ? html`${shown} จาก ${all} งาน · เฉพาะ<b>${STAGE_LABEL[v.step]}</b> · <a class="tk-clear" href="${buildHash('track', keep(v, { step: undefined }))}">ดูทุกขั้น ×</a>`
    : html`${all} งาน`;
  const order = SORT[v.sort]
    ? html` · เรียงตาม<b>${sortLabel(v.sort, short)}</b> · <a class="tk-clear" href="${buildHash('track', keep(v, { sort: undefined, dir: undefined }))}">เรียงตามความเร่ง ×</a>`
    : ' · เรียงจากงานที่ต้องเร่งที่สุด';
  return html`${head}${order}`;
}

export function khetPanelTpl(state, khet, step = '', sort = {}) {
  const v = { khet, step, sort: sort.sort, dir: sort.dir };
  const rows = inKhet(state.rows, khet);
  const list = staged(rows, state.today);
  const shown = sortJobs(step ? list.filter(({ s }) => s.step === step) : list, v.sort, v.dir);
  return html`<header class="tk-head"><h1>ติดตามงาน · ${khet}</h1><span>${countLine(shown.length, list.length, v)}</span></header>
  ${cards(list, rows, khet, step, v)}
  ${shown.length ? html`<table class="tk-t${shown.length > 20 ? ' dense' : ''}">${jobHead(false, v)}<tbody>${jobRows(shown, false, state.today)}</tbody></table>`
    : html`<div class="tk-empty">${step ? `ไม่มีงานขั้น${STAGE_LABEL[step]}ในเขตนี้` : 'ยังไม่มีงานที่มีหนังสืออ้างอิงในเขตนี้'}</div>`}
  ${footTpl(rows.filter(isCancelled).length)}`;
}

const LIST_MAX = 16;
export function allKhetsTpl(state, step = '', sort = {}) {
  const v = { khet: '', step, sort: sort.sort, dir: sort.dir };
  const all = staged(state.rows, state.today);
  const khets = [...KHETS, ...new Set(state.rows.filter((r) => !KHETS.includes(r.khet)).map((r) => r.khet ?? NO_KHET))];
  const line = (k) => {
    const list = all.filter(({ row }) => (k === NO_KHET ? row.khet == null : row.khet === k));
    return { k, n: list.length, c: stageCounts(list) };
  };
  const lines = [...new Set(khets)].map(line).filter((l) => KHETS.includes(l.k) || l.n);
  const tag = (n, lv, word = LEVEL_WORD[lv]) => (n ? html`<em class="lv-${lv}"> · ${word} ${n}</em>` : '');
  const col = (st) => (step === st ? ' class="on"' : '');
  const cells = (l) => html`<td>${l.n}</td><td${raw(col('invoice'))}>${l.c.invoice}${tag(l.c.invoiceLate, 'late')}</td><td${raw(col('pay'))}>${l.c.pay}${tag(l.c.payLate, 'late')}</td>
    <td${raw(col('power'))}>${l.c.power}${tag(l.c.powerLate, 'late', 'เลยกำหนด')}${tag(l.c.powerWarn, 'warn')}</td><td${raw(col('powered'))}>${l.c.powered}</td>`;
  // right-hand list: the jobs to push, or with a step picked, every job at that step
  const pick = sortJobs(step ? all.filter(({ s }) => s.step === step) : all.filter(({ s }) => s.level === 'late' || s.level === 'warn'), v.sort, v.dir, true);
  const title = step ? `งานขั้น${STAGE_LABEL[step]}` : 'งานที่ต้องเร่ง';
  const empty = step ? `ไม่มีงานขั้น${STAGE_LABEL[step]}` : 'ไม่มีงานที่ล่าช้าหรือควรเร่ง';
  return html`<header class="tk-head"><h1>ติดตามงาน · ทุกเขต</h1><span>${step || SORT[v.sort] ? countLine(pick.length, all.length, v, true) : html`${all.length} งาน`}</span></header>
  ${cards(all, state.rows, '', step, v)}
  <div class="tk-split">
    <table class="tk-t tk-sum"><thead><tr><th class="l">เขต</th><th>งาน</th>${['invoice', 'pay', 'power', 'powered'].map((st) => html`<th${raw(col(st))}>${STAGE_LABEL[st]}</th>`)}</tr></thead>
      <tbody>${lines.map((l) => html`<tr class="${l.n ? '' : 'z'}"><th class="l"><a href="${buildHash('track', keep(v, { khet: l.k }))}">${l.k}</a></th>${cells(l)}</tr>`)}</tbody>
      <tfoot><tr><th class="l">รวม</th>${cells({ n: all.length, c: stageCounts(all) })}</tr></tfoot></table>
    <section class="tk-urgent"><h2>${title} <span>${pick.length} งาน${pick.length > LIST_MAX ? ` · แสดง ${LIST_MAX} งานแรก เลือกเขตด้านซ้ายเพื่อดูครบ` : ''}</span></h2>
      ${pick.length ? html`<table class="tk-t dense">${jobHead(true, v)}<tbody>${jobRows(pick.slice(0, LIST_MAX), true, state.today)}</tbody></table>`
        : html`<div class="tk-empty">${empty}</div>`}</section>
  </div>
  ${footTpl(state.rows.filter(isCancelled).length)}`;
}

function footTpl(cancelled) {
  const L = STAGE_LIMITS;
  const band = (l) => `${LEVEL_WORD.ok} ≤${l.warn} วัน · ${LEVEL_WORD.warn} ${l.warn + 1}–${l.late} วัน · ${LEVEL_WORD.late} >${l.late} วัน`;
  const same = L.invoice.warn === L.pay.warn && L.invoice.late === L.pay.late;
  const rule = same
    ? `${STAGE_LABEL.invoice} (นับจากวันได้รับหนังสือ) และ${STAGE_LABEL.pay} (นับจากวันออกใบแจ้งหนี้): ${band(L.pay)}`
    : `${STAGE_LABEL.invoice} (นับจากวันได้รับหนังสือ): ${band(L.invoice)} · ${STAGE_LABEL.pay} (นับจากวันออกใบแจ้งหนี้): ${band(L.pay)}`;
  return html`<footer class="tk-foot">
    <span><i class="sw lv-ok"></i>${LEVEL_WORD.ok}</span><span><i class="sw lv-warn"></i>${LEVEL_WORD.warn}</span><span><i class="sw lv-late"></i>${LEVEL_WORD.late}</span>
    <span class="tk-rule">${rule} · ${STAGE_LABEL.power}: ${LEVEL_WORD.warn}เมื่ออีกไม่เกิน ${L.power.warn} วันถึงกำหนดจ่ายไฟ · ${LEVEL_WORD.late}เมื่อเลยกำหนด</span>
    <span class="tk-gap"></span>
    <span class="tk-legend">${dotTpl('collected')}ชำระแล้ว ${dotTpl('awaiting')}รอชำระ ${dotTpl('unbilled')}ยังไม่ออกใบแจ้งหนี้ ${dotTpl(null)}ไม่มียอด</span>
    <span>นับเฉพาะงานที่มีหนังสืออ้างอิง · ไม่รวมงานยกเลิก${cancelled ? ` (${cancelled} งาน)` : ''}</span></footer>`;
}

export function render(state, route) {
  const khet = route?.filters?.khet || '';
  const step = route?.filters?.step || '';
  const sort = { sort: route?.filters?.sort, dir: route?.filters?.dir };
  return html`<div class="tk-page">
  <aside class="tk-side">${railTpl(state.rows, khet, step, sort)}</aside>
  <div class="tk-main">${khet ? khetPanelTpl(state, khet, step, sort) : allKhetsTpl(state, step, sort)}</div>
  <p class="tk-narrow">หน้านี้ออกแบบสำหรับแคปหน้าจอจากจอคอม (แนวนอน)</p>
</div>`;
}

export function mount() {
  if (typeof scrollTo === 'function') scrollTo(0, 0);
}

export default { render, mount };
