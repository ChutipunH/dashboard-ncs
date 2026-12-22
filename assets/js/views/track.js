// ติดตามงาน: one landscape screen per khet showing where every job stands (ขั้นตอนงาน), how long it has
// waited and how long is left, most urgent first, so the field team knows what to push. "ทุกเขต" shows
// the count per khet and the jobs to push across all khets. Solid surfaces, no motion: it is captured
// and sent as a picture.
import { html, raw } from '../html.js';
import { baht, thaiDate } from '../format.js';
import { buildHash } from '../filters.js';
import { thaiMonth } from '../growth.js';
import {
  KHETS, NO_KHET, BUCKET_LABEL, STAGE_LABEL, STAGE_STEP, STAGE_LIMITS,
  isCancelled, itemsOf, revenueByMoney, jobStage, stageOrder, daysTo,
} from '../rules.js';

const full = (n) => baht(Math.round(Number.isFinite(n) ? n : 0));
const inKhet = (rows, k) => rows.filter((r) => (k === NO_KHET ? r.khet == null : r.khet === k));
const live = (rows) => rows.filter((r) => !isCancelled(r));
const staged = (rows, today) => live(rows).map((row) => ({ row, s: jobStage(row, today) }));
// the three urgency words, used everywhere on the page
const LEVEL_WORD = { ok: 'ทันเวลา', warn: 'ควรเร่ง', late: 'ล่าช้า' };
const byUrgency = (a, b) => stageOrder(a.s, b.s) || String(a.row.branchName).localeCompare(String(b.row.branchName), 'th');

// Column menus, like the header of an Excel table: each header opens a menu to sort by that column
// (pressed again it flips) and, where it helps, to tick which values to keep. Without a sort the list is
// most urgent first; jobs with nothing to sort by (no date, no money, finished for กำหนดจ่ายไฟ) always sink
// to the bottom and ties keep the urgency order. Filters narrow the table only; the cards keep counting the
// whole khet. Everything travels in the link with khet and step. The step is picked on the cards.
const DUE_SOON = STAGE_LIMITS.power.warn;
// built but not yet powered on: still counts against its กำหนดจ่ายไฟ
const finished = ({ row, s }) => !!row.actualCompletionDate && s?.step !== 'power';
const dueTag = (j, today) => {
  const { row } = j;
  if (finished(j)) return 'done';
  const d = row.targetDate ? daysTo(row.targetDate, today) : null;
  return d === null ? 'none' : d < 0 ? 'over' : d <= DUE_SOON ? 'soon' : 'later';
};
const COLS = {
  name: { label: 'สาขา', dir: 'asc', words: ['ก → ฮ', 'ฮ → ก'], key: ({ row }) => row.branchName || null },
  place: { label: 'กฟฟ.', short: 'เขต', dir: 'asc', words: ['ก → ฮ', 'ฮ → ก'], param: 'place',
    key: ({ row }, c) => (c.short ? row.khet : row.responsiblePea) || null,
    tags: ({ row }, c) => [(c.short ? row.khet ?? NO_KHET : row.responsiblePea) || '–'] },
  ref: { label: 'ได้รับหนังสือ', dir: 'asc', words: ['เก่า → ใหม่', 'ใหม่ → เก่า'], param: 'ref',
    key: ({ row }) => row.refDate || null,
    tags: ({ row }) => [row.refDate ? row.refDate.slice(0, 7) : 'none'], name: (o) => (o === 'none' ? 'ไม่มีวันที่' : thaiMonth(o, true)) },
  stage: { label: 'ขั้นตอนตอนนี้', dir: 'asc', words: ['ขั้นแรกก่อน', 'ขั้นท้ายก่อน'], key: ({ s }) => STAGE_STEP[s.step] || null,
    note: 'กรองขั้นตอนได้จากการ์ดด้านบน' },
  wait: { label: 'ค้างขั้นนี้มาแล้ว', dir: 'desc', words: ['น้อย → มาก', 'มาก → น้อย'], param: 'lv',
    key: ({ s }) => (['invoice', 'pay', 'power'].includes(s.step) ? s.days : null),
    tags: ({ s }) => [s.level ?? 'none'], fixed: ['late', 'warn', 'ok', 'done', 'none'], name: (o) => LEVEL_WORD[o] ?? (o === 'done' ? 'จ่ายไฟแล้ว' : 'ไม่มีวันที่ให้นับ'), head: 'ระดับความเร่ง' },
  dots: { label: 'Y1 Y2 Y3', param: 'y',
    tags: ({ row }) => itemsOf(row).filter((it) => it.key !== 'extra' && it.bucket).map((it) => it.bucket),
    fixed: ['collected', 'awaiting', 'unbilled'], name: (o) => `มีงวด${BUCKET_LABEL[o]}`, head: 'งานที่มีงวด' },
  value: { label: 'มูลค่างาน', dir: 'desc', words: ['น้อย → มาก', 'มาก → น้อย'], param: 'val', end: true,
    key: ({ row }) => (row.total > 0 ? row.total : null),
    tags: ({ row }) => [row.total > 0 ? 'yes' : 'no'], fixed: ['yes', 'no'], name: (o) => (o === 'yes' ? 'มียอดแล้ว' : 'ยังไม่มียอด') },
  due: { label: 'กำหนดจ่ายไฟ', dir: 'asc', words: ['ถึงกำหนดก่อน ขึ้นก่อน', 'ถึงกำหนดทีหลัง ขึ้นก่อน'], param: 'due', end: true,
    key: (j) => (finished(j) ? null : j.row.targetDate || null),
    tags: (j, c) => [dueTag(j, c.today)], fixed: ['over', 'soon', 'later', 'done', 'none'],
    name: (o) => ({ over: 'เลยกำหนด', soon: `ภายใน ${DUE_SOON} วัน`, later: `เกิน ${DUE_SOON} วัน`, done: 'เสร็จแล้ว', none: 'ไม่มีวันที่' }[o]) },
};
export const TRACK_COL_PARAMS = Object.values(COLS).map((c) => c.param).filter(Boolean);
const colLabel = (key, short) => (short && COLS[key].short) || COLS[key].label;
const dirOf = (v) => (COLS[v.sort]?.key ? v.dir || COLS[v.sort].dir : null);
const picked = (v, col) => String(v[COLS[col].param] ?? '').split(',').filter(Boolean);
const filtered = (v) => Object.keys(COLS).filter((k) => COLS[k].param && picked(v, k).length);

// the jobs that pass every column filter (but `except`, whose own menu counts what it would show)
export function filterJobs(list, v = {}, ctx = {}, except = null) {
  const on = filtered(v).filter((k) => k !== except);
  if (!on.length) return list;
  return list.filter((j) => on.every((k) => { const p = picked(v, k); return COLS[k].tags(j, ctx).some((t) => p.includes(t)); }));
}

export function sortJobs(list, sort, dir, short = false) {
  const def = COLS[sort];
  if (!def?.key) return [...list].sort(byUrgency);
  const sign = (dir || def.dir) === 'desc' ? -1 : 1;
  const cmp = (x, y) => (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'th', { numeric: true }));
  return [...list].sort((a, b) => {
    const x = def.key(a, { short }) ?? null, y = def.key(b, { short }) ?? null;
    if (x === null || y === null) return x === y ? byUrgency(a, b) : x === null ? 1 : -1;
    return cmp(x, y) * sign || byUrgency(a, b);
  });
}
// the link state every link on the page keeps: khet, step, the sort, the column filters and whether the
// finished jobs are shown
const keep = (v, over = {}) => {
  const out = { khet: v.khet || undefined, step: v.step || undefined, sort: v.sort, dir: v.dir, done: v.done || undefined };
  for (const p of TRACK_COL_PARAMS) out[p] = v[p] || undefined;
  return { ...out, ...over };
};

// counts per step, and how many of them are ล่าช้า and ควรเร่ง (per step and in all)
function stageCounts(list) {
  const c = { invoice: 0, pay: 0, power: 0, powered: 0, unknown: 0, late: 0, warn: 0,
    invoiceLate: 0, payLate: 0, powerLate: 0, invoiceWarn: 0, payWarn: 0, powerWarn: 0 };
  for (const { s } of list) {
    c[s.step]++;
    if (s.level === 'late') { c.late++; c[`${s.step}Late`]++; }
    if (s.level === 'warn') { c.warn++; c[`${s.step}Warn`]++; }
  }
  return c;
}

// the khet menu: every khet always listed with its job count (a picked step stays picked)
export function railTpl(rows, sel, step = '', sort = {}) {
  const item = (k, label, list) => {
    const n = live(list).length;
    const on = (sel || '') === (k || '');
    return html`<a class="tk-k${on ? ' on' : ''}${n ? '' : ' z'}" href="${buildHash('track', keep(sort, { khet: k || undefined, step }))}"${on ? raw(' aria-current="page"') : ''}>
      <span class="tk-kn">${label}</span><b>${n}</b></a>`;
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
  // every waiting card says the same two things: how many are ล่าช้า and how many ควรเร่ง (the day lines
  // are in the legend); none of either says they are all on time; an empty step says nothing
  const levels = (st) => {
    const late = c[`${st}Late`], warn = c[`${st}Warn`];
    if (!c[st]) return '';
    if (!late && !warn) return html`<em class="tk-mute">${LEVEL_WORD.ok}ทุกงาน</em>`;
    return html`${late ? html`<em class="lv-late">${LEVEL_WORD.late} ${late} งาน</em>` : ''}${late && warn ? html`<em class="tk-mute">·</em>` : ''}${warn ? html`<em class="lv-warn">${LEVEL_WORD.warn} ${warn} งาน</em>` : ''}`;
  };
  // jobs still before the invoice usually have no amount yet: say so beside ฿0 so it isn't read as nothing left
  const noAmount = list.filter(({ row, s }) => ['invoice', 'pay', 'power'].includes(s.step) && !(row.total > 0)).length;
  const card = (st, body, extra = '') => {
    const on = step === st;
    return html`<a class="tk-card${extra}${on ? ' on' : ''}" href="${buildHash('track', keep(sort, { khet: khet || undefined, step: on ? undefined : st }))}"${on ? raw(' aria-current="true"') : ''} title="${on ? 'กดอีกครั้งเพื่อดูทุกขั้น' : `ดูเฉพาะ${STAGE_LABEL[st]}`}"><span>${STAGE_LABEL[st]}</span><b>${c[st]}</b>${body ? html`<small class="tk-sub">${body}</small>` : ''}</a>`;
  };
  return html`<nav class="tk-cards${step ? ' picked' : ''}" aria-label="กรองตามขั้นตอน">
    ${card('invoice', levels('invoice'))}
    ${card('pay', levels('pay'))}
    ${card('power', levels('power'))}
    ${card('powered', html`<em class="tk-mute">จาก ${list.length} งาน</em>`, ' done')}
  </nav>
  <p class="tk-money">รับชำระแล้ว <b>${full(m.collected)}</b> · รอชำระ <b>${full(m.awaiting)}</b> · ยังไม่ออกใบแจ้งหนี้ <b>${full(m.unbilled)}</b>${noAmount ? html` <span class="tk-mute">(อีก ${noAmount} งานยังไม่มียอด)</span>` : ''}</p>`;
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
// the boxed number names its level for screen readers, and a ล่าช้า box carries a mark besides its colour
const ALERT = raw('<svg class="ic" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2.3v4.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="6" cy="9.3" r="1.15" fill="currentColor"/></svg>');
const pill = (level, text) => html`<em class="tk-pill lv-${level}">${level === 'late' ? ALERT : ''}<span class="sr-only">${LEVEL_WORD[level] ?? ''} </span>${text}</em>`;
function waitCell(s) {
  if (s.step === 'powered' || s.step === 'unknown') return html`<span class="tk-mute">–</span>`;
  if (s.days === null) return html`<span class="tk-mute">${MISSING[s.step] ?? '–'}</span>`;
  return s.step === 'power' ? html`<span class="tk-plain">${s.days} วัน</span>` : pill(s.level, `${s.days} วัน`);
}

// กำหนดจ่ายไฟ (the job's target date): the date, then how far away it is. Boxed only while waiting for power-on, where it decides.
const leftText = (left) => (left < 0 ? `เลย ${-left} วัน` : left === 0 ? 'ถึงกำหนดวันนี้' : `อีก ${left} วัน`);
function dueCell(row, s, today) {
  // built but waiting for power-on: the date it was built, then the days to กำหนดจ่ายไฟ as for any job at this step
  const built = row.actualCompletionDate && s.step === 'power' ? html`<small class="tk-mute tk-built">ก่อสร้างเสร็จ ${thaiDate(row.actualCompletionDate)}</small>` : '';
  if (row.actualCompletionDate && !built) return html`<span class="tk-ok">✓ เสร็จ ${thaiDate(row.actualCompletionDate)}</span>`;
  if (!row.targetDate) return html`<span class="tk-mute">${s.step === 'power' ? 'ไม่มีกำหนดจ่ายไฟ' : '–'}</span>${built}`;
  const date = html`<span class="tk-date">${thaiDate(row.targetDate)}</span>`;
  if (s.step === 'powered') return date;
  const left = s.step === 'power' ? s.left : daysTo(row.targetDate, today);
  if (left === null) return html`${date}${built}`;
  return s.step === 'power' ? html`${date}${pill(s.level, leftText(left))}${built}` : html`${date}<small class="tk-mute">${leftText(left)}</small>`;
}

// Y1–Y3 status circles with an icon inside, so the state reads without the colour
const ICON = {
  collected: '<path d="M4.6 8.3l2.2 2.2 4.6-4.8" stroke-width="2"/>',
  awaiting: '<circle cx="8" cy="8" r="4.3" stroke-width="1.5"/><path d="M8 5.6V8l1.7 1.2" stroke-width="1.5"/>',
  unbilled: '<rect x="4.9" y="3.6" width="6.2" height="8.8" rx="1.1" stroke-width="1.4"/><path d="M6.6 6.3h2.8M6.6 8h2.8M6.6 9.7h1.6" stroke-width="1.2"/>',
};
const DOT_CLS = { collected: 'paid', awaiting: 'wait', unbilled: 'unb' };
// a circle in the table names its งวด and state (title for the pointer, a label for screen readers); the
// legend's circles sit beside their words, so they stay silent
export function dotTpl(bucket, title = '') {
  const a = raw(title ? ` role="img" aria-label="${title.replace(/[&"<>]/g, '')}" title="${title.replace(/[&"<>]/g, '')}"` : ' aria-hidden="true"');
  if (!bucket) return html`<i class="tk-dot none"${a}></i>`;
  return html`<i class="tk-dot ${DOT_CLS[bucket]}"${a}><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="#061217" stroke-linecap="round" stroke-linejoin="round">${raw(ICON[bucket])}</svg></i>`;
}
const dots = (row) => itemsOf(row).filter((it) => it.key !== 'extra')
  .map((it) => dotTpl(it.bucket, `${it.key.toUpperCase()} ${it.bucket ? BUCKET_LABEL[it.bucket] : 'ไม่มียอด'}`));

// short: the jobs-to-push list beside the khet table (khet instead of กฟฟ., no circles or money)
function jobRows(list, short, today) {
  return list.map(({ row: r, s }, i) => html`<tr class="lvr-${s.level ?? 'none'}"><td class="n">${i + 1}</td>
    <td class="l nm"><a href="${buildHash('detail', {}, r.id)}" title="${r.branchName}"><b>${r.branchName}</b></a><small>${r.branchCode}</small></td>
    ${short ? html`<td class="l">${r.khet ?? NO_KHET}</td>` : html`<td class="l">${r.responsiblePea ?? '–'}</td>`}
    <td>${r.refDate ? thaiDate(r.refDate) : html`<span class="tk-mute">–</span>`}</td>
    <td class="l stage">${stageCell(s)}</td>
    <td class="wait">${waitCell(s)}</td>
    ${short ? '' : html`<td class="dots">${dots(r)}</td>
    <td class="r">${r.total > 0 ? full(r.total) : html`<span class="tk-mute">ยังไม่มียอด</span>`}</td>`}
    <td class="l due">${dueCell(r, s, today)}</td></tr>`);
}

// a header and its menu. The label shows the sort in force (↑ ↓) and, lit with a funnel, a filter in force.
const CHECK = raw('<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 6.3l2.2 2.2 4.8-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>');
const DASH = raw('<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M3 6h6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>');
// a column with every value unticked: nothing passes (the link carries it as '-')
const NONE = '-';
const FUNNEL = raw('<svg class="fn" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M1.5 2h9L7 6.4V10L5 9V6.4z" fill="currentColor"/></svg>');
function headTh(key, cls, v, base, ctx) {
  const c = COLS[key];
  const label = colLabel(key, ctx.short);
  const on = v.sort === key && !!c.key, d = on ? dirOf(v) : null;
  const pick = c.param ? picked(v, key) : [];
  const sortPart = c.key ? html`<div class="tk-mh">เรียงลำดับ</div>${['asc', 'desc'].map((dd, i) => {
    const now = on && d === dd;
    return html`<a class="tk-mi${now ? ' on' : ''}" data-close href="${buildHash('track', now ? keep(v, { sort: undefined, dir: undefined }) : keep(v, { sort: key, dir: dd }))}"><i class="ck">${now ? CHECK : ''}</i>${c.words[i]}</a>`;
  })}` : '';
  let filterPart = '';
  if (c.param) {
    const pool = filterJobs(base, v, ctx, key);
    const count = new Map();
    for (const j of pool) for (const t of new Set(c.tags(j, ctx))) count.set(t, (count.get(t) || 0) + 1);
    const real = pick.filter((x) => x !== NONE);
    const found = c.fixed ? c.fixed.filter((o) => count.has(o) || real.includes(o))
      : [...new Set([...count.keys(), ...real])].sort((x, y) => (x === 'none') - (y === 'none') || x.localeCompare(y, 'th', { numeric: true }));
    // ticked: everything when the column is not filtered, nothing after "ทั้งหมด" emptied it, else the list
    const shownSet = pick.length ? real : found;
    const as = (next) => (found.every((x) => next.includes(x)) ? undefined : next.length ? found.filter((x) => next.includes(x)).join(',') : NONE);
    const toggle = (o) => buildHash('track', keep(v, { [c.param]: as(shownSet.includes(o) ? shownSet.filter((x) => x !== o) : [...shownSet, o]) }));
    // "ทั้งหมด" as in Excel: all ticked → untick all (then tick just the ones wanted); otherwise tick all
    const allOn = found.every((x) => shownSet.includes(x));
    const someOn = !allOn && shownSet.length > 0;
    const name = c.name ?? ((o) => o);
    filterPart = html`${c.key ? html`<hr>` : ''}<div class="tk-mh">${c.head ?? 'แสดงเฉพาะ'}</div>
      <a class="tk-mi chk${allOn ? ' on' : someOn ? ' some' : ''}" href="${buildHash('track', keep(v, { [c.param]: allOn ? NONE : undefined }))}" title="${allOn ? 'เอาติ๊กออกทั้งหมด' : 'ติ๊กทั้งหมด'}"><i class="bx">${allOn ? CHECK : someOn ? DASH : ''}</i>ทั้งหมด</a>
      ${found.map((o) => { const tick = shownSet.includes(o); return html`<a class="tk-mi chk${tick ? ' on' : ''}" href="${toggle(o)}"><i class="bx">${tick ? CHECK : ''}</i>${name(o)}${tick ? html`<span class="sr-only"> (ติ๊กอยู่)</span>` : ''}<small>${count.get(o) || 0}</small></a>`; })}`;
  }
  const note = c.note ? html`<hr><div class="tk-mnote">${c.note}</div>` : '';
  const sortAttr = c.key ? raw(` aria-sort="${on ? (d === 'asc' ? 'ascending' : 'descending') : 'none'}"`) : '';
  return html`<th class="${cls}"${sortAttr}><details class="tk-hm${c.end ? ' end' : ''}" data-col="${key}"><summary class="tk-sort${on ? ' on' : ''}${pick.length ? ' fil' : ''}" title="เรียงหรือกรองตาม${label}">${label}${pick.length ? html`${FUNNEL}<span class="sr-only"> (กรองอยู่)</span>` : ''}<i aria-hidden="true">${on ? (d === 'asc' ? '↑' : '↓') : '▾'}</i></summary>
    <div class="tk-menu">${sortPart}${filterPart}${note}</div></details></th>`;
}
const jobHead = (short, v = {}, base = [], today = null) => {
  const ctx = { short, today };
  const th = (k, cls) => headTh(k, cls, v, base, ctx);
  return html`<thead><tr><th>#</th>${th('name', 'l')}${th('place', 'l')}${th('ref', '')}${th('stage', 'l')}${th('wait', '')}${short ? '' : html`${th('dots', '')}${th('value', 'r')}`}${th('due', 'l')}</tr></thead>`;
};

// the heading: the page's answer first (how many jobs to push), then the list it shows, and the day the
// day counts are measured to, since a screenshot is often read the next day
function headTpl(title, list, line, today) {
  const c = stageCounts(list);
  const n = c.late + c.warn;
  const parts = [c.late ? html`<em class="lv-late">${LEVEL_WORD.late} ${c.late}</em>` : '', c.warn ? html`<em class="lv-warn">${LEVEL_WORD.warn} ${c.warn}</em>` : ''].filter(Boolean);
  const push = !list.length ? ''
    : n ? html`<span class="tk-push">ต้องเร่ง <b>${n}</b> งาน <span>(${parts.length === 2 ? html`${parts[0]} · ${parts[1]}` : parts[0]})</span></span>`
      : html`<span class="tk-push calm">${c.powered + c.unknown === list.length ? 'ทุกงานจ่ายไฟแล้ว' : 'ไม่มีงานที่ต้องเร่ง'}</span>`;
  return html`<header class="tk-head"><h1>${title}</h1>${push}<span>${line}${c.unknown ? html` · ไม่ทราบสถานะ ${c.unknown} งาน` : ''}</span>${today ? html`<span class="tk-asof">นับวันถึง ${thaiDate(today)}</span>` : ''}</header>`;
}

// what the heading says about the list: how many shown, and the way back to every step
function countLine(shown, all, v, short = false) {
  const head = v.step || filtered(v).length ? html`${shown} จาก ${all} งาน` : html`${all} งาน`;
  const step = v.step ? html` · เฉพาะ<b>${STAGE_LABEL[v.step]}</b> · <a class="tk-clear" href="${buildHash('track', keep(v, { step: undefined }))}">ดูทุกขั้น ×</a>` : '';
  const cols = filtered(v);
  const filt = cols.length ? html` · กรอง<b>${cols.map((k) => colLabel(k, short)).join(', ')}</b> · <a class="tk-clear" href="${buildHash('track', keep(v, CLEAR_COLS))}">ล้างตัวกรอง ×</a>` : '';
  const order = COLS[v.sort]?.key
    ? html` · เรียงตาม<b>${colLabel(v.sort, short)}</b> · <a class="tk-clear" href="${buildHash('track', keep(v, { sort: undefined, dir: undefined }))}">เรียงตามความเร่ง ×</a>`
    : ' · เรียงจากงานที่ต้องเร่งที่สุด';
  return html`${head}${step}${filt}${order}`;
}

// opts: the sort and the column filters from the link (see keep)
const viewOf = (khet, step, opts = {}) => ({ ...keep(opts), khet, step });
// The table keeps its size while a filter narrows it: the box is as tall as the rows before any column
// filter, the row height follows that count too, and the columns have set widths, so ticking values in a
// menu never shrinks the table or moves the headers under the pointer.
const tableBox = (rows, dense, inner, short = false) => {
  const d = dense || rows > 16;
  return html`<div class="tk-tbox${d ? ' dense' : ''}" style="--rows:${rows}"><table class="tk-t tk-jobs${short ? ' short' : ''}${d ? ' dense' : ''}">${inner}</table></div>`;
};
// a filter that leaves nothing keeps the header (and its menus) with a line saying so and a way back
const CLEAR_COLS = Object.fromEntries(TRACK_COL_PARAMS.map((p) => [p, undefined]));
const noMatch = (cols, v) => html`<tr class="tk-none"><td colspan="${cols}">ไม่มีงานที่ตรงกับตัวกรอง · <a class="tk-clear" href="${buildHash('track', keep(v, CLEAR_COLS))}">ล้างตัวกรอง ×</a></td></tr>`;
const CHEV = raw('<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M4.5 2.5L8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>');
// the finished jobs fold into one line under the table (they need nothing more); the line opens them in place
const moreRow = (cols, v, n, open) => html`<tr class="tk-more${open ? ' open' : ''}"><td colspan="${cols}"><a href="${buildHash('track', keep(v, { done: open ? undefined : '1' }))}" aria-expanded="${open ? 'true' : 'false'}">${CHEV}${open ? 'ซ่อนงานที่จ่ายไฟแล้ว' : `แสดงงานที่จ่ายไฟแล้ว ${n} งาน`}</a></td></tr>`;

export function khetPanelTpl(state, khet, step = '', opts = {}) {
  const v = viewOf(khet, step, opts);
  const rows = inKhet(state.rows, khet);
  const list = staged(rows, state.today);
  const base = step ? list.filter(({ s }) => s.step === step) : list;
  // with no step picked the จ่ายไฟแล้ว jobs are folded unless the link asks for them
  const foldable = !step && base.some(({ s }) => s.step === 'powered');
  const fold = foldable && v.done !== '1';
  const pool = fold ? base.filter(({ s }) => s.step !== 'powered') : base;
  const ctx = { today: state.today };
  const shown = sortJobs(filterJobs(pool, v, ctx), v.sort, v.dir);
  const doneN = foldable ? filterJobs(base.filter(({ s }) => s.step === 'powered'), v, ctx).length : 0;
  const more = foldable && (doneN || !fold) ? moreRow(10, v, doneN, !fold) : '';
  const body = shown.length ? jobRows(shown, false, state.today)
    : filtered(v).length ? noMatch(10, v) : html`<tr class="tk-none"><td colspan="10">ทุกงานในเขตนี้จ่ายไฟแล้ว</td></tr>`;
  return html`${headTpl(`ติดตามงาน · ${khet}`, list, countLine(shown.length, list.length, v), state.today)}
  ${cards(list, rows, khet, step, v)}
  ${shown.length || more || (pool.length && filtered(v).length) ? tableBox(pool.length + (foldable ? 1 : 0), false, html`${jobHead(false, v, pool, state.today)}<tbody>${body}${more}</tbody>`)
    : html`<div class="tk-empty">${step ? `ไม่มีงานขั้น${STAGE_LABEL[step]}ในเขตนี้` : 'ยังไม่มีงานที่มีหนังสืออ้างอิงในเขตนี้'}</div>`}
  ${footTpl(rows.filter(isCancelled).length)}`;
}

const LIST_MAX = 16;
export function allKhetsTpl(state, step = '', opts = {}) {
  const v = viewOf('', step, opts);
  const all = staged(state.rows, state.today);
  const khets = [...KHETS, ...new Set(state.rows.filter((r) => !KHETS.includes(r.khet)).map((r) => r.khet ?? NO_KHET))];
  const line = (k) => {
    const list = all.filter(({ row }) => (k === NO_KHET ? row.khet == null : row.khet === k));
    return { k, n: list.length, c: stageCounts(list) };
  };
  const lines = [...new Set(khets)].map(line).filter((l) => KHETS.includes(l.k) || l.n);
  const tag = (n, lv, word = LEVEL_WORD[lv]) => (n ? html`<em class="lv-${lv}"> · ${word} ${n}</em>` : '');
  const col = (st) => (step === st ? ' class="on"' : '');
  // the total row is the cards again, so it gives the counts alone
  const lv = (l, st) => (l.total ? l.c[st] : html`${l.c[st]}${tag(l.c[`${st}Late`], 'late')}${tag(l.c[`${st}Warn`], 'warn')}`);
  const cells = (l) => html`<td>${l.n}</td><td${raw(col('invoice'))}>${lv(l, 'invoice')}</td><td${raw(col('pay'))}>${lv(l, 'pay')}</td>
    <td${raw(col('power'))}>${lv(l, 'power')}</td><td${raw(col('powered'))}>${l.c.powered}</td>`;
  // right-hand list: the jobs to push, or with a step picked, every job at that step
  const base = step ? all.filter(({ s }) => s.step === step) : all.filter(({ s }) => s.level === 'late' || s.level === 'warn');
  const pick = sortJobs(filterJobs(base, v, { short: true, today: state.today }), v.sort, v.dir, true);
  const title = step ? `งานขั้น${STAGE_LABEL[step]}` : 'งานที่ต้องเร่ง';
  const empty = step ? `ไม่มีงานขั้น${STAGE_LABEL[step]}` : 'ไม่มีงานที่ล่าช้าหรือควรเร่ง';
  return html`${headTpl('ติดตามงาน · ทุกเขต', all, step || COLS[v.sort]?.key || filtered(v).length ? countLine(pick.length, all.length, v, true) : html`${all.length} งาน`, state.today)}
  ${cards(all, state.rows, '', step, v)}
  <div class="tk-split">
    <table class="tk-t tk-sum"><thead><tr><th class="l">เขต</th><th>งาน</th>${['invoice', 'pay', 'power', 'powered'].map((st) => html`<th${raw(col(st))}>${STAGE_LABEL[st]}</th>`)}</tr></thead>
      <tbody>${lines.map((l) => html`<tr class="${l.n ? '' : 'z'}"><th class="l"><a href="${buildHash('track', keep(v, { khet: l.k }))}">${l.k}</a></th>${cells(l)}</tr>`)}</tbody>
      <tfoot><tr><th class="l">รวม</th>${cells({ n: all.length, c: stageCounts(all), total: true })}</tr></tfoot></table>
    <section class="tk-urgent"><h2>${title} <span>${pick.length} งาน${pick.length > LIST_MAX ? ` · แสดง ${LIST_MAX} งานแรก เลือกเขตด้านซ้ายเพื่อดูครบ` : ''}</span></h2>
      ${pick.length || (base.length && filtered(v).length) ? tableBox(Math.min(base.length, LIST_MAX), true, html`${jobHead(true, v, base, state.today)}<tbody>${pick.length ? jobRows(pick.slice(0, LIST_MAX), true, state.today) : noMatch(7, v)}</tbody>`, true)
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
  const sort = route?.filters ?? {};
  return html`<div class="tk-page">
  <aside class="tk-side">${railTpl(state.rows, khet, step, sort)}</aside>
  <div class="tk-main">${khet ? khetPanelTpl(state, khet, step, sort) : allKhetsTpl(state, step, sort)}</div>
  <p class="tk-narrow">จอแคบ: เลื่อนตารางไปทางขวาเพื่อดูคอลัมน์ที่เหลือ · เปิดบนคอมจะเห็นครบทั้งหน้า</p>
</div>`;
}

// The open menu survives the redraw a tick or a sort causes (the page is drawn again from the link), and
// the keyboard stays where it was: on the item just ticked, or on the header after a sort. A click outside,
// Escape or moving the focus out of the menu closes it (Escape hands the focus back to the header).
// A change made in a menu does not play the panel animation.
let openCol = null;
let quiet = false;
let fromMenu = false; // the last change was made in a menu
let refocus = null; // { col, at }: the item to focus again after the redraw (at -1 = the header)
let lastHash = null;
let off = null;
export function takeQuiet() { const q = quiet; quiet = false; return q; }
export function mount(root) {
  if (typeof scrollTo === 'function') scrollTo(0, 0);
  off?.(); off = null;
  if (!root?.querySelector || typeof document === 'undefined') return;
  const menus = () => [...root.querySelectorAll('details.tk-hm')];
  const closeAll = () => { openCol = null; for (const d of menus()) d.open = false; };
  const head = (col) => root.querySelector(`details.tk-hm[data-col="${col}"]`);
  const focus = (el) => el?.focus?.({ preventScroll: true });
  // reopen only after a change made in the menu, or a redraw of the same view (data refresh); any other
  // way here (back button, a typed link) starts closed
  const here = typeof location !== 'undefined' ? location.hash : null;
  if (openCol && (fromMenu || here === lastHash)) { const d = head(openCol); if (d) d.open = true; else openCol = null; } else openCol = null;
  if (fromMenu && refocus) {
    const d = head(refocus.col);
    if (d) focus(refocus.at < 0 ? d.querySelector('summary') : d.querySelectorAll('.tk-menu a.tk-mi')[refocus.at] ?? d.querySelector('summary'));
  }
  refocus = null; fromMenu = false; lastHash = here;
  const onToggle = (e) => {
    const d = e.target;
    if (!d?.matches?.('details.tk-hm')) return;
    if (d.open) { openCol = d.dataset.col; for (const o of menus()) if (o !== d) o.open = false; }
    else if (openCol === d.dataset.col) openCol = null;
  };
  const onClick = (e) => {
    const a = e.target?.closest?.('.tk-menu a');
    if (a) {
      quiet = true; fromMenu = true;
      const d = a.closest('details.tk-hm');
      const closes = 'close' in a.dataset;
      if (closes) openCol = null;
      refocus = d ? { col: d.dataset.col, at: closes ? -1 : [...d.querySelectorAll('.tk-menu a.tk-mi')].indexOf(a) } : null;
      return;
    }
    if (!e.target?.closest?.('details.tk-hm')) { if (openCol || menus().some((d) => d.open)) closeAll(); }
  };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    const d = menus().find((m) => m.open);
    if (!d) return;
    closeAll();
    focus(d.querySelector('summary'));
  };
  // Tab past the last item (or Shift+Tab off the header) closes the menu instead of leaving it over the table
  const onFocusOut = (e) => {
    const d = e.target?.closest?.('details.tk-hm');
    const to = e.relatedTarget;
    if (d?.open && to && !d.contains(to)) d.open = false;
  };
  root.addEventListener('toggle', onToggle, true);
  root.addEventListener('focusout', onFocusOut);
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  off = () => { root.removeEventListener('toggle', onToggle, true); root.removeEventListener('focusout', onFocusOut); document.removeEventListener('click', onClick); document.removeEventListener('keydown', onKey); };
}
// the page is drawn again on every change: keep which menu is open (a click outside, Escape or a sort closes it)
export function unmount() { off?.(); off = null; }

export default { render, mount, unmount, takeQuiet };
