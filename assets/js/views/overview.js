import { html, raw } from '../html.js';
import { baht, thaiDate } from '../format.js';
import { buildHash, applyFilters, overviewFilters, nextFilters, nearMatches } from '../filters.js';
import { GROUP_LABEL, GROUP_COLOR as COLORS, GROUPS, BUCKETS, BUCKET_LABEL, BUCKET_GROUP, rowGroup, isCancelled, revenueByMoney, countByGroup, khetGroups, dueBoard, dueInfo, itemsOf, khetSummary, payMonths, ITEM_KEYS, ITEM_NAME, ITEM_COLOR } from '../rules.js';
import { khetSumTpl } from './khetsum.js';
import { yearChipsTpl } from './yearchips.js';
import { mountGrowth } from './growth.js';
import { thaiMonth } from '../growth.js';
import { mountThaiMap } from './thmap.js';
import { tick, readTicks, runTicks } from './ticker.js';

// the revenue card shows what is paid and what is billed; unbilled money is left out on purpose (owner, 2026-12-20)
const MONEY = BUCKETS.filter((b) => b !== 'unbilled').map((b) => [b, BUCKET_LABEL[b], COLORS[BUCKET_GROUP[b]]]);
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
    // every arc is drawn, a zero one as an empty dash, so it can grow from where it was on the next filter
    const arc = html`<circle class="arc" data-arc="${k}" data-len="${len > GAP ? (len - GAP).toFixed(2) : '0'}" data-off="${off.toFixed(2)}" data-c="${CIRC.toFixed(2)}" r="${R}" cx="64" cy="64" fill="none" stroke="${c}" stroke-width="12" stroke-dasharray="${len > GAP ? (len - GAP).toFixed(2) : '0'} ${CIRC.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
    off += len;
    return arc;
  });
  return html`<div class="ov-gauge"><svg viewBox="0 0 128 128" aria-hidden="true"><circle r="${R}" cx="64" cy="64" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="12"/>${arcs}</svg>
    <div class="ov-gc"><div><b>${tick('rev.pct', pct, 'pct')}</b><span>ของมูลค่างาน</span></div></div></div>`;
}

function dueTag(row, today) {
  const { kind, days } = dueInfo(row, today);
  if (kind === 'overdue') return html`<span class="ov-tag over">เลยกำหนด ${-days} วัน</span>`;
  return html`<span class="ov-tag">${days === 0 ? 'วันนี้' : html`อีก ${days} วัน`}</span>`;
}
const DUE_ALERT = raw('<svg class="ov-due-ic" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M12 3.2 22 20.5H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9.5v5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17.4" r="1.3" fill="currentColor"/></svg>');

// share of all jobs on the chart, as a label (a line across khets would only retrace the bar tops)
export function sharePct(count, base) {
  if (!(count > 0) || !(base > 0)) return '';
  const p = (count / base) * 100;
  return p < 1 ? '<1%' : `${Math.round(p)}%`;
}

function column(c, max, idx, total, sel, base) {
  const parts = GROUPS.filter((g) => c[g] > 0);
  const pc = sharePct(c.count, base);
  const label = `${c.khet}: ${GROUP_LABEL.pending} ${c.pending}, ${GROUP_LABEL.collecting} ${c.collecting}, ${GROUP_LABEL.done} ${c.done}${c.unknown ? `, ${GROUP_LABEL.unknown} ${c.unknown}` : ''}, รวม ${c.count}${pc ? ` (${pc} ของงานทั้งหมด)` : ''}`;
  const side = idx < 2 ? 'tl' : idx >= total - 2 ? 'tr' : '';
  return html`<button type="button" class="ov-col ${side}${sel === c.khet ? ' sel' : sel ? ' dim' : ''}" data-khet="${c.khet}" aria-label="${label}"${sel === c.khet ? raw(' aria-pressed="true"') : ''}${c.count ? '' : ' disabled'}>
    <span class="v ${c.count ? '' : 'zero'}">${tick(`col.${c.khet}`, c.count)}${pc ? html`<small class="pc">${pc}</small>` : ''}</span>
    ${c.count ? html`<span class="stack" style="--i:${idx};--p:${(c.count / max).toFixed(4)}">${parts.map((g) => html`<span class="s" style="flex:${c[g]};background:${COLORS[g]}"></span>`)}</span>` : ''}
    <span class="ov-tip" aria-hidden="true"><b>${c.khet}</b>${parts.map((g) => html`<span class="r"><span><i style="background:${COLORS[g]}"></i>${GROUP_LABEL[g]}</span><b>${c[g]}</b></span>`)}<span class="r"><span>รวม</span><b>${c.count}</b></span>${pc ? html`<span class="r"><span>สัดส่วนของงานทั้งหมด</span><b>${pc}</b></span>` : ''}</span>
  </button>`;
}

export const ORDER = { pending: 0, collecting: 1, done: 2, unknown: 3, cancelled: 4 };
// rows in scope of the page: khet + year (status and search only narrow the job list)
export function scopeRows(rows, f) {
  const scope = {};
  if (f?.khet) scope.khet = f.khet;
  if (f?.year) scope.year = f.year;
  return Object.keys(scope).length ? applyFilters(rows, scope) : rows;
}

const kSuffix = (f) => (f?.khet ? ` · ${f.khet}` : '');

// money paid in the current month (by pay date): what moved the headline figure lately
export function paidThisMonth(scoped, today) {
  const ym = String(today ?? '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) return 0;
  let n = 0;
  for (const r of scoped) {
    if (isCancelled(r)) continue;
    for (const it of itemsOf(r)) if (it.bucket === 'collected' && String(it.pay ?? '').startsWith(ym)) n += it.amount;
  }
  return n;
}

// รับชำระแล้ว split by งวด kind, under its legend row (same colours as the growth chart)
export function paidByKind(scoped) {
  const s = khetSummary(scoped).sum;
  return html`<div class="ov-legsub" aria-label="รับชำระแล้วแยกตามประเภท">${ITEM_KEYS.map((k) => html`<div><span><i style="background:${ITEM_COLOR[k]}"></i>${ITEM_NAME[k]}</span><b>${tick(`kind.${k}`, Math.round(s[k]), 'baht')}</b></div>`)}</div>`;
}

// what the figures count, and why paid + awaiting falls short of the total (unbilled money is not drawn)
export function revNote(money) {
  const gap = Math.round(money.unbilled || 0);
  return html`<p class="ov-revnote">${gap > 0 ? html`มูลค่างานทั้งหมดรวมเงินที่ยังไม่ออกใบแจ้งหนี้ ${full(gap)}<br>` : ''}นับเฉพาะงานที่มีหนังสืออ้างอิง ไม่รวมงานยกเลิก</p>`;
}

export function sideTpl(scoped, all, f = {}, today = null) {
  const money = revenueByMoney(scoped); // warns once per render on mismatch
  const active = scoped.filter((r) => !isCancelled(r)).length;
  const groups = khetGroups(all);
  const max = Math.max(1, ...groups.flatMap((g) => g.cols.map((c) => c.count)));
  const nCols = groups.reduce((n, g) => n + g.cols.length, 0);
  const base = groups.reduce((n, g) => n + g.cols.reduce((m, c) => m + c.count, 0), 0);
  const revTitle = `รับชำระแล้ว${f.year ? ` ปี ${Number(f.year) + 543}` : ''}${kSuffix(f)}`;
  let idx = 0;
  const month = paidThisMonth(scoped, today);
  return html`<section class="card ov-rev ov-hop" style="--d:1">
  <div class="ov-rev-head"><h2 class="lbl ov-revt">${revTitle}</h2>
    <div class="ov-hero"><span class="sr-only">${full(money.collected)}</span><span class="cur" aria-hidden="true">฿</span><span id="ov-hero" aria-hidden="true" data-tick="rev.hero" data-v="${Math.round(money.collected)}" data-f="int">${Math.round(money.collected).toLocaleString('en-US')}</span></div>
    <div class="ov-sub">จากมูลค่างานทั้งหมด <b>${tick('rev.total', Math.round(money.total), 'baht')}</b> · ${tick('rev.jobs', active)} งาน</div>
    ${month > 0 ? html`<div class="ov-delta"><b>+${tick('rev.month', Math.round(month), 'baht')}</b><span>รับชำระเดือนนี้ (${thaiMonth(String(today).slice(0, 7))})</span></div>` : ''}</div>
  ${gauge(money)}
  <div class="ov-legend">${MONEY.map(([k, label, c]) => html`<div><span><i style="background:${c}"></i>${label}</span><b>${tick(`rev.${k}`, Math.round(money[k]), 'baht')}</b></div>${k === 'collected' ? paidByKind(scoped) : ''}`)}</div>
  ${revNote(money)}
</section>
<section class="card ov-khetcard ov-hop" style="--d:2" aria-labelledby="ov-kh-t">
  <div class="ov-khead"><div><h2 class="ov-h" id="ov-kh-t">จำนวนงานแยกตามเขต</h2><p class="ov-ksub">% คือสัดส่วนของงานทั้งหมด · แตะแท่งเพื่อกรอง</p></div>
    <div class="ov-kleg">${['pending', 'collecting', 'done'].map((g) => html`<span><i style="background:${COLORS[g]}"></i>${GROUP_LABEL[g]}</span>`)}</div></div>
  <div class="ov-cols">${groups.map((g) => html`<div class="ov-grp" style="--n:${g.cols.length}">
    <div class="ov-grp-cols">${g.cols.map((c) => column(c, max, idx++, nCols, f.khet || null, base))}</div>
    <div class="ov-col-lb">${g.cols.map((c) => html`<span>${c.short}</span>`)}</div>
    <div class="ov-grp-lb">${g.prefix}</div></div>`)}</div>
</section>`;
}

export function statusTpl(scoped, f = {}) {
  const counts = countByGroup(scoped);
  const btn = (g, cls, style, inner) => html`<button type="button" class="${cls}" ${style ? raw(`style="${style}"`) : ''} data-group="${g}" aria-pressed="${f.group === g ? 'true' : 'false'}">${inner}</button>`;
  // a status card opens its job list; picked again it closes it
  const go = (g) => html`<i class="go" aria-hidden="true">${f.group === g ? X_ICON : CHEV_R}</i>`;
  return html`<section class="ov-status">
    ${['pending', 'collecting', 'done'].map((g, j) => btn(g, 'card ov-stat ov-hop', `--d:${3 + j}`, html`<b style="color:${COLORS[g]}">${tick(`st.${g}`, counts[g])}</b><span>${GROUP_LABEL[g]}</span>${go(g)}`))}
  </section>
  ${counts.unknown > 0 || f.group === 'unknown' ? btn('unknown', 'ov-unknown', '', html`ไม่ทราบสถานะ ${tick('st.unknown', counts.unknown)} งาน${CHEV_R}`) : ''}
  ${counts.cancelled > 0 || f.group === 'cancelled' ? btn('cancelled', 'ov-unknown ov-cancelled', '', html`งานยกเลิก ${tick('st.cancelled', counts.cancelled)} งาน · ไม่นับในยอด${CHEV_R}`) : ''}`;
}

// what each status means, from the payment status text in Excel (statusGroup); stays put while the counts redraw
export function statusDefs() {
  const d = [['pending', 'รอออกใบแจ้งหนี้ หรือไม่มีรายการเรียกเก็บ'], ['collecting', 'ออกใบแจ้งหนี้แล้ว หรือชำระแล้วบางงวด'], ['done', 'ชำระครบทุกรายการ'],
    ['unknown', 'สถานะใน Excel ไม่ตรงกับแบบใดข้างบน'], ['cancelled', 'สถานะการดำเนินงานเป็น “ยกเลิก” · ไม่นับในยอดเงิน (รอคืนเงินลูกค้า)']];
  return html`<details class="ov-defs"><summary>สถานะแต่ละแบบหมายถึงอะไร</summary><dl>${d.map(([g, t]) => html`<div><dt><i style="background:${COLORS[g]}"></i>${g === 'cancelled' ? 'งานยกเลิก' : GROUP_LABEL[g]}</dt><dd>${t}</dd></div>`)}</dl></details>`;
}

// jobs not yet finished, against their construction target date; never more than 5 unless opened
export function dueTpl(scoped, f = {}, today, open = false) {
  const b = dueBoard(scoped, today, { all: open });
  // the split only when both kinds are there (one kind alone is the strip's own count)
  const counts = [b.overdue ? html`<span class="ov-tag over">เลยกำหนด ${tick('due.over', b.overdue)}</span>` : '', b.soon ? html`<span class="ov-tag">ควรเร่ง ${tick('due.soon', b.soon)}</span>` : ''];
  // something to push: a warning strip in the level's colour (red once any is past its date), which also
  // lights the card's edge; nothing to push stays quiet
  const lv = b.overdue ? 'over' : 'soon';
  return html`<div class="ov-due-head"><h2 class="ov-h">กำหนดจ่ายไฟ${kSuffix(f)}</h2></div>
  ${b.total ? html`<div class="ov-due-alert ${lv}" role="status">${DUE_ALERT}<b>ต้องเร่ง ${tick('due.total', b.total)} งาน</b>${b.overdue && b.soon ? html`<span class="ov-due-sum">${counts}</span>` : ''}</div>` : ''}
  <p class="ov-due-note">งานที่ยังไม่เสร็จ · ควรเร่ง คืออีกไม่เกิน 14 วันถึงกำหนด</p>
  ${b.items.length
    ? b.items.map(({ row: r }) => html`<a class="ov-due ${dueInfo(r, today).kind === 'overdue' ? 'over' : 'soon'}" href="${buildHash('detail', {}, r.id)}"><span class="nm"><b>${r.branchName}</b><small>${[!f.khet && r.khet, r.responsiblePea, `กำหนด ${thaiDate(r.targetDate)}`].filter(Boolean).join(' · ')}</small></span>${dueTag(r, today)}</a>`)
    : html`<div class="lbl">ไม่มีงานที่เลยกำหนดหรือควรเร่ง</div>`}
  ${b.total > 5 ? html`<button type="button" class="ov-due-more" data-dueall aria-expanded="${open ? 'true' : 'false'}">${open ? 'ย่อรายการ' : `ดูทั้งหมด (${b.total})`}</button>` : ''}`;
}

const SEARCH_ICON = raw('<svg class="ov-qi" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m10.4 10.4 3.4 3.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>');
const X_ICON = raw('<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" focusable="false"><path d="M3 3l6 6M9 3 3 9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>');
const chev = (d) => raw(`<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
const CHEV_L = chev('M10 3.5 5.5 8l4.5 4.5'), CHEV_R = chev('M6 3.5 10.5 8 6 12.5');

export const hasJobs = (f) => !!(f?.khet || f?.group || String(f?.q ?? '').trim());
const countJobs = (scoped, f) => applyFilters(withoutCancelled(scoped, f), { group: f.group, q: f.q }).length;

const PHONE_JOBS = 10; // a phone shows the first 10 jobs, then a button for the rest

export function jobsTpl(scoped, f = {}, today, all = false) {
  if (!hasJobs(f)) return html``;
  const list = applyFilters(withoutCancelled(scoped, f), { group: f.group, q: f.q })
    .sort((a, b) => ORDER[rowGroup(a)] - ORDER[rowGroup(b)] || String(a.startDate || '').localeCompare(String(b.startDate || '')));
  const c = countByGroup(list);
  const title = f.group ? `${f.group === 'cancelled' ? 'งานยกเลิก' : GROUP_LABEL[f.group]}${f.khet ? ` ในเขต ${f.khet}` : ''} · ${list.length} งาน`
    : f.khet ? `งานในเขต ${f.khet} · ${list.length} งาน` : `งาน · ${list.length} งาน`;
  // at most 3 rows; the rest slides sideways (4 cards per row first, so a short list stays one row)
  const rowsN = Math.min(3, Math.max(1, Math.ceil(list.length / 4)));
  return html`<div class="ov-jobs-head"><h2 class="ov-h">${title}</h2>
    ${list.length && !f.group ? html`<span class="ov-jobs-sum">${GROUP_LABEL.pending} ${c.pending} · ${GROUP_LABEL.collecting} ${c.collecting} · ${GROUP_LABEL.done} ${c.done}</span>` : ''}
    ${list.length > 4 ? html`<div class="ov-jobs-nav" hidden><button type="button" class="btn" data-jobnav="-1" aria-label="เลื่อนรายการไปทางซ้าย" disabled>${CHEV_L}</button><button type="button" class="btn" data-jobnav="1" aria-label="เลื่อนรายการไปทางขวา">${CHEV_R}</button></div>` : ''}</div>
  ${filterChips(f)}
  ${list.length
    ? html`<div class="ov-jobs-grid${all ? ' all' : ''}" style="--rows:${rowsN}" tabindex="0" aria-label="รายการงาน">${list.map((r) => {
      const g = rowGroup(r);
      const amt = g === 'cancelled' ? html`<span class="amt off">ไม่นับในยอด</span>`
        : r.total > 0 ? html`<span class="amt">${full(r.total)}</span>` : html`<span class="amt off">ยังไม่มียอด</span>`;
      return html`<a class="ov-job" href="${buildHash('detail', {}, r.id)}"><b>${r.branchName}</b><span class="badge st-${g}">${GROUP_LABEL[g]}</span>
        <small>${r.branchCode}${r.responsiblePea ? ` · ${r.responsiblePea}` : ''}</small>${amt}</a>`;
    })}</div>
    ${list.length > PHONE_JOBS ? html`<button type="button" class="ov-jobs-more" data-jobsall aria-expanded="${all ? 'true' : 'false'}">${all ? 'ย่อรายการ' : `ดูอีก ${list.length - PHONE_JOBS} งาน`}</button>` : ''}`
    : emptyJobs(f, scoped)}`;
}

// the filters in force, each with its own way out (khet, status and search live in three places on the page)
export function filterChips(f = {}) {
  const q = String(f.q ?? '').trim();
  const chips = [f.khet && ['khet', `เขต ${f.khet}`], f.group && ['group', GROUP_LABEL[f.group]], q && ['q', `ค้นหา “${q}”`]].filter(Boolean);
  if (!chips.length) return '';
  return html`<div class="ov-fchips" role="group" aria-label="ตัวกรองที่ใช้อยู่">${chips.map(([k, l]) => html`<button type="button" class="ov-fchip" data-clear="${k}" aria-label="เอาตัวกรอง ${l} ออก">${l}${X_ICON}</button>`)}${chips.length > 1 ? html`<button type="button" class="ov-fclear" data-clear="all">ล้างตัวกรองทั้งหมด</button>` : ''}</div>`;
}

// nothing matched: say what was asked and offer the way back
function emptyJobs(f, scoped = []) {
  const q = String(f.q ?? '').trim();
  const near = q ? nearMatches(withoutCancelled(scoped, f), q) : [];
  const what = [q ? ` “${q}”` : 'งาน', f.group && `ในสถานะ${GROUP_LABEL[f.group]}`, f.khet && `ในเขต ${f.khet}`].filter(Boolean).join(' ');
  const b = (k, l) => html`<button type="button" class="btn ov-jobfix" data-clear="${k}">${l}</button>`;
  return html`<div class="ov-jobhint"><p>ไม่พบ${what}${f.year ? ` ของปี ${Number(f.year) + 543}` : ''}</p>
    ${near.length ? html`<div class="ov-near"><span>ใกล้เคียง:</span>${near.map((r) => html`<a href="${buildHash('detail', {}, r.id)}">${r.branchName}</a>`)}</div>` : ''}
    <div class="ov-jobfixes">${q ? b('q', 'ล้างคำค้น') : ''}${f.group ? b('group', 'ดูทุกสถานะ') : ''}${f.khet ? b('khet', 'ดูทุกเขต') : ''}</div></div>`;
}

export function mapTagTpl(scoped, f = {}, prov = null) {
  if (!f.khet) return html``;
  return html`<b>${f.khet}</b>${prov ? html` › <b>${prov}</b>` : ''} · ${scoped.length} งาน <button type="button" id="ov-clrk">✕ ทุกเขต</button>`;
}

// the pins on the map are the job list: year + status + search; khet only dims the others
export function mapRows(rows, f) {
  return applyFilters(withoutCancelled(rows, f), { year: f.year, group: f.group, q: f.q });
}

// งานยกเลิก stay out of the job list and the map unless they are what was asked for
function withoutCancelled(rows, f) {
  return f?.group === 'cancelled' ? rows : rows.filter((r) => !isCancelled(r));
}

// Everything the page shows for a set of filters, as markup per region. The DOM adapter in
// mount writes a region only when its markup changed, so no caller decides what to redraw.
export function regions(state, f, prov = null, sum = {}) { // sum: { mode, month, dueAll, jobsAll } view state, not in the link
  const today = state.today;
  const yearRows = scopeRows(state.rows, { year: f.year });
  const sumMonth = sum.month || String(today ?? '').slice(0, 7);
  const byMonth = sum.mode === 'month';
  const scoped = scopeRows(state.rows, f);
  return {
    years: String(yearChipsTpl(state, { filters: f }, 'overview')),
    maptag: String(mapTagTpl(scoped, f, prov)),
    side: String(sideTpl(scoped, yearRows, f, today)),
    status: String(statusTpl(scoped, f)),
    due: String(dueTpl(scoped, f, today, !!sum.dueAll)),
    jobs: String(jobsTpl(scoped, f, today, !!sum.jobsAll)),
    live: hasJobs(f) ? `พบ ${countJobs(scoped, f)} งาน` : '',
    sum: String(khetSumTpl(khetSummary(yearRows, byMonth ? sumMonth : null),
      { mode: byMonth ? 'month' : 'all', month: sumMonth, months: payMonths(yearRows), khet: f.khet || null, today, year: f.year })),
  };
}

export function render(state, route) {
  const f = overviewFilters(route?.filters);
  const r = regions(state, f);
  return html`<div class="ov-page">
<div class="ov-search ov-hop" style="--d:0" id="ov-search">${SEARCH_ICON}<input type="search" id="ov-q" class="ov-q" aria-label="ค้นหาชื่อสาขา รหัส หรือ กฟฟ." placeholder="ค้นหาชื่อสาขา รหัส หรือ กฟฟ." value="${f.q || ''}" autocomplete="off" enterkeyhint="search"><kbd class="ov-kbd" aria-hidden="true">/</kbd></div>
<section class="card ov-jobs" id="ov-jobs" aria-label="รายการงาน"${hasJobs(f) ? '' : ' hidden'}><div id="ov-jobsbody">${raw(r.jobs)}</div></section>
<p class="sr-only" id="ov-jobslive" aria-live="polite" aria-atomic="true">${r.live}</p>
<section class="card ov-mapcard ov-intro"><div class="ov-mapbox">
  <div id="ov-years">${raw(r.years)}</div>
  <div class="ov-mapview"><div id="ov-map" role="region" aria-label="แผนที่ประเทศไทย"></div>
  <div class="ov-maptag" id="ov-maptag"${f.khet ? '' : ' hidden'}>${raw(r.maptag)}</div>
  <div class="ov-hint" id="ov-hint"${f.khet ? ' hidden' : ''}>แตะที่เขตเพื่อซูมและกรองข้อมูล</div></div></div></section>
<div class="ov-side" id="ov-side">${raw(r.side)}</div>
<div class="ov-statwrap">
  <div class="ov-statbox" id="ov-status">${raw(r.status)}</div>
  ${statusDefs()}
</div>
<section class="card ov-duecard ov-hop" style="--d:7" id="ov-due">${raw(r.due)}</section>
<section class="card ov-sum" id="ov-sum" aria-label="สรุปรายเขต">${raw(r.sum)}</section>
<section class="card ov-growth" id="ov-growth" aria-label="การเติบโตรายเดือน"></section>
</div>`;
}

const REGION_ID = { years: '#ov-years', maptag: '#ov-maptag', side: '#ov-side', status: '#ov-status', due: '#ov-due', sum: '#ov-sum', jobs: '#ov-jobsbody', live: '#ov-jobslive' };

let mapInst = null;
let unbind = null;
let saveReturn = null;

// Coming back from a job puts the page where it was (scroll, job slider, table and due list views)
// and skips the entrance show, which plays once per browser session.
const RETURN_KEY = 'ov-return', SEEN_KEY = 'ov-seen';
const session = () => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };
function takeReturn(key) {
  const ss = session();
  let snap = null;
  try { snap = JSON.parse(ss?.getItem(RETURN_KEY) || 'null'); ss?.removeItem(RETURN_KEY); } catch { snap = null; }
  return snap && snap.key === key && Date.now() - snap.at < 30 * 60e3 ? snap : null;
}
let raf = 0;
let stopTicks = () => {}; // the figures running after the last filter change
let growth = null;
let io = null;

export function mount(root, state, route) {
  const today = state.today;
  let cur = overviewFilters(route?.filters);
  let prov = null; // province zoomed into on the map; not part of the link
  let sumUi = { mode: 'all', month: String(today ?? '').slice(0, 7), dueAll: false, jobsAll: false }; // summary table, due and job list view; not part of the link
  let shown = regions(state, cur, prov, sumUi);
  const page = root.querySelector('.ov-page');
  // the search box sits in the header row, after the tabs; it returns to nothing when the page closes
  const searchBox = root.querySelector('#ov-search');
  const slot = typeof document !== 'undefined' ? document.getElementById('hd-tools') : null;
  if (slot && searchBox) slot.replaceChildren(searchBox);
  const $ = (sel) => root.querySelector(sel) ?? (searchBox?.matches?.(sel) ? searchBox : searchBox?.querySelector?.(sel)) ?? null;

  const snap = takeReturn(buildHash('overview', cur));
  const ss = session();
  const seen = ss?.getItem(SEEN_KEY) === '1';
  try { ss?.setItem(SEEN_KEY, '1'); } catch { /* private mode: the show simply plays again */ }
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const quiet = reduced || seen || !!snap;
  if (quiet) page?.classList.add('ov-live');

  // hero count-up (final value is already in the HTML); first visit of the session only
  const hero = $('#ov-hero');
  const target = Math.round(revenueByMoney(scopeRows(state.rows, cur)).collected);
  if (hero && !quiet && Number.isFinite(target) && target > 0 && typeof requestAnimationFrame === 'function') {
    const t0 = performance.now();
    hero.textContent = '0';
    const step = (now) => {
      const p = Math.min(Math.max((now - t0 - 300) / 1400, 0), 1);
      const v = Math.round(target * (1 - (1 - p) ** 4));
      hero.textContent = v.toLocaleString('en-US');
      if (p < 1) hero.dataset.now = String(v); else delete hero.dataset.now;
      raf = p < 1 ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
  }

  growth?.destroy(); growth = null;
  const gEl = $('#ov-growth');
  if (gEl) growth = mountGrowth(gEl, () => ({ rows: scopeRows(state.rows, cur), khet: cur.khet || null }), today);

  // the single path for every filter change; the page never scrolls on its own (owner, 2026-12-21). Picking a year, khet or status is a history entry, so
  // Back undoes it; typing a search only replaces the entry.
  const apply = (next, push) => {
    const hold = holdPlace(anchorSel); anchorSel = null;
    const prev = cur;
    cur = next;
    history[push ? 'pushState' : 'replaceState'](null, '', buildHash('overview', cur));
    page?.classList.add('ov-live'); // stop the entrance animation replaying on in-place updates
    const qEl = $('#ov-q');
    if (qEl && qEl.value !== (cur.q || '') && document.activeElement !== qEl) qEl.value = cur.q || '';
    if (prev.khet !== cur.khet) prov = null;
    if (prev.khet !== cur.khet || prev.group !== cur.group || prev.q !== cur.q) sumUi = { ...sumUi, jobsAll: false };
    paint();
    if (prev.year !== cur.year || prev.group !== cur.group || prev.q !== cur.q) mapInst?.setRows(mapRows(state.rows, cur));
    if (prev.khet !== cur.khet) mapInst?.setKhet(cur.khet || null);
    if (prev.khet !== cur.khet || prev.year !== cur.year) growth?.update();
    hold();
  };
  // The job list sits at the top of the page, so a filter that opens, grows or closes it moves everything
  // below. Keep the reader's place instead: the control they pressed (or the first card in view, once they
  // are below the search box) stays where it was on screen.
  let anchorSel = null;
  const ANCHORS = ['.ov-mapcard', '.ov-rev', '.ov-khetcard', '.ov-statwrap', '.ov-duecard', '.ov-sum', '.ov-growth'];
  function holdPlace(sel) {
    if (typeof scrollBy !== 'function') return () => {};
    let pick = sel && root.querySelector(sel) ? sel : null;
    if (!pick) {
      if (scrollY <= 0) return () => {}; // at the top of the page: let the list push in view
      pick = ANCHORS.find((a) => { const el = root.querySelector(a); return el && el.getBoundingClientRect().bottom > 0; });
      if (!pick) return () => {};
    }
    const y = root.querySelector(pick).getBoundingClientRect().top;
    return () => {
      const el = root.querySelector(pick);
      const d = el ? el.getBoundingClientRect().top - y : 0;
      if (Math.abs(d) >= 1) scrollBy({ top: d, behavior: 'instant' });
    };
  }
  const change = (c) => apply(nextFilters(cur, c), !('q' in c));
  const clear = (k) => {
    const next = { ...cur };
    for (const key of k === 'all' ? ['khet', 'group', 'q'] : [k]) delete next[key];
    apply(overviewFilters(next), true);
    const qEl = $('#ov-q'); if (qEl && (k === 'q' || k === 'all')) qEl.value = '';
  };
  // write only the regions whose markup changed
  function paint() {
    const next = regions(state, cur, prov, sumUi);
    const focusId = document.activeElement?.id || null;
    const ds = document.activeElement?.dataset;
    const focusSel = ds?.summode ? `[data-summode="${ds.summode}"]` : ds && 'dueall' in ds ? '[data-dueall]' : ds && 'jobsall' in ds ? '[data-jobsall]' : null;
    // figures run from what is on screen now (a figure still running starts from where it is)
    const changed = Object.entries(REGION_ID).filter(([k]) => next[k] !== shown[k]).map(([k, id]) => [k, $(id)]).filter(([, el]) => el);
    const from = new Map(changed.flatMap(([, el]) => [...readTicks(el)]));
    stopTicks(); stopTicks = () => {};
    for (const [k, el] of changed) {
      if (k === 'side' && raf) { cancelAnimationFrame(raf); raf = 0; }
      el.innerHTML = next[k];
    }
    if (!reduced) stopTicks = runTicks(changed.map(([, el]) => el), from);
    // a control inside a rewritten region keeps the keyboard focus
    const back = (focusSel && root.querySelector(focusSel)) || (focusId && document.activeElement === document.body && $(`#${focusId}`));
    if (back && document.activeElement !== back) back.focus();
    shown = next;
    const tag = $('#ov-maptag'); if (tag) tag.hidden = !cur.khet;
    const hint = $('#ov-hint'); if (hint) hint.hidden = !!cur.khet;
    const jobs = $('#ov-jobs'); if (jobs) jobs.hidden = !hasJobs(cur);
    syncJobs();
    syncSum();
  }

  // the summary table: on a narrow screen the money columns sit off to the right; fade the edge and show a cue
  function syncSum() {
    const sc = root.querySelector('.ov-sum-scroll');
    if (!sc) return;
    const over = sc.scrollWidth > sc.clientWidth + 2;
    sc.classList.toggle('over', over); // the khet column sticks only when the table scrolls
    sc.classList.toggle('more', over && sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 2);
  }

  // the sliding job list: arrows show only when it overflows; the far edge fades while more lies beyond
  function syncJobs() {
    const grid = root.querySelector('.ov-jobs-grid');
    const navEl = root.querySelector('.ov-jobs-nav');
    if (!grid) return;
    const over = grid.scrollWidth > grid.clientWidth + 2;
    const atStart = grid.scrollLeft <= 2, atEnd = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 2;
    grid.classList.toggle('more', over && !atEnd);
    if (navEl) {
      navEl.hidden = !over;
      navEl.querySelector('[data-jobnav="-1"]').disabled = atStart;
      navEl.querySelector('[data-jobnav="1"]').disabled = atEnd;
    }
  }

  // cards that start below the fold rise in once when scrolled to; content stays visible without JS
  io?.disconnect(); io = null;
  if (!quiet && typeof IntersectionObserver === 'function') {
    const late = [...root.querySelectorAll('.ov-side > .card, .ov-statwrap, .ov-duecard, .ov-jobs, .ov-sum, .ov-growth')]
      .filter((el) => el.getBoundingClientRect().top > innerHeight);
    if (late.length) {
      io = new IntersectionObserver((es) => {
        for (const e of es) if (e.isIntersecting) { e.target.classList.add('rv-in'); io?.unobserve(e.target); }
      }, { rootMargin: '0px 0px -8% 0px' });
      for (const el of late) { el.classList.add('rv'); io.observe(el); }
    }
  }

  unbind?.();
  const onClick = (e) => {
    const chip = e.target.closest('.yearpanel a.chip');
    if (chip && root.contains(chip)) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button > 0) return; // let "open in new tab" work
      e.preventDefault();
      change({ year: chip.dataset.year || '' });
      return;
    }
    const col = e.target.closest('.ov-col');
    if (col && root.contains(col)) { if (!col.disabled) { anchorSel = `.ov-col[data-khet="${col.dataset.khet}"]`; change({ khet: col.dataset.khet }); } return; }
    const g = e.target.closest('[data-group]');
    if (g && root.contains(g)) { anchorSel = g.closest('#ov-status') ? `#ov-status [data-group="${g.dataset.group}"]` : null; change({ group: g.dataset.group }); return; }
    const nav = e.target.closest('[data-jobnav]');
    if (nav && root.contains(nav)) {
      const grid = root.querySelector('.ov-jobs-grid');
      grid?.scrollBy({ left: Number(nav.dataset.jobnav) * grid.clientWidth * 0.9, behavior: reduced ? 'auto' : 'smooth' });
      return;
    }
    const sk = e.target.closest('[data-sumkhet]');
    if (sk && root.contains(sk)) { anchorSel = `[data-sumkhet="${sk.dataset.sumkhet}"]`; change({ khet: sk.dataset.sumkhet }); return; }
    const cl = e.target.closest('[data-clear]');
    if (cl && root.contains(cl)) {
      clear(cl.dataset.clear);
      if (e.detail === 0 && document.activeElement === document.body) $('#ov-q')?.focus({ preventScroll: true }); // keyboard: keep focus on the page
      return;
    }
    const da = e.target.closest('[data-dueall]');
    if (da && root.contains(da)) { sumUi = { ...sumUi, dueAll: !sumUi.dueAll }; paint(); return; }
    const ja = e.target.closest('[data-jobsall]');
    if (ja && root.contains(ja)) {
      const closing = sumUi.jobsAll;
      sumUi = { ...sumUi, jobsAll: !sumUi.jobsAll }; paint();
      if (closing) $('#ov-jobs')?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
      return;
    }
    const sm = e.target.closest('[data-summode]');
    if (sm && root.contains(sm)) { if (sumUi.mode !== sm.dataset.summode) { sumUi = { ...sumUi, mode: sm.dataset.summode }; paint(); } return; }
    if (e.target.closest('#ov-clrk')) change({ khet: cur.khet });
  };
  const onChange = (e) => {
    if (e.target?.id === 'ov-summonth') { sumUi = { ...sumUi, month: e.target.value }; paint(); }
  };
  const q = $('#ov-q');
  const onInput = (e) => change({ q: e.target.value });
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  const onScroll = (e) => {
    if (e.target?.classList?.contains('ov-jobs-grid')) syncJobs();
    else if (e.target?.classList?.contains('ov-sum-scroll')) syncSum();
  };
  const onResize = () => { syncJobs(); syncSum(); };
  // "/" jumps to the search box from anywhere on the page
  const onKey = (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName || '')) return;
    if (!q) return;
    e.preventDefault();
    q.focus({ preventScroll: true });
    q.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  };
  root.addEventListener('scroll', onScroll, true);
  addEventListener('resize', onResize);
  document.addEventListener('keydown', onKey);
  q?.addEventListener('input', onInput);
  unbind = () => { if (slot && searchBox?.parentNode === slot) slot.replaceChildren(); root.removeEventListener('scroll', onScroll, true); removeEventListener('resize', onResize); document.removeEventListener('keydown', onKey); root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); q?.removeEventListener('input', onInput); };
  saveReturn = () => {
    try {
      ss?.setItem(RETURN_KEY, JSON.stringify({ key: buildHash('overview', cur), at: Date.now(), y: scrollY,
        x: root.querySelector('.ov-jobs-grid')?.scrollLeft || 0, sx: root.querySelector('.ov-sum-scroll')?.scrollLeft || 0,
        ui: { mode: sumUi.mode, month: sumUi.month, dueAll: sumUi.dueAll, jobsAll: sumUi.jobsAll } }));
    } catch { /* storage full or blocked: Back starts at the top */ }
  };

  // back from a job: the views it left open, then the scroll positions
  if (snap?.ui) { sumUi = { ...sumUi, ...snap.ui }; paint(); }
  syncJobs();
  syncSum();

  mapInst = mountThaiMap($('#ov-map'), {
    rows: mapRows(state.rows, cur), khet: cur.khet,
    onKhetClick: (k) => change({ khet: k }),
    onProvince: (name) => { prov = name; paint(); },
  });

  if (snap) {
    const restore = () => {
      scrollTo(0, snap.y || 0);
      const g = root.querySelector('.ov-jobs-grid'); if (g) g.scrollLeft = snap.x || 0;
      const sc = root.querySelector('.ov-sum-scroll'); if (sc) sc.scrollLeft = snap.sx || 0;
      syncJobs(); syncSum();
    };
    restore();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restore);
  }
}

export function unmount() {
  saveReturn?.(); saveReturn = null;
  unbind?.(); unbind = null;
  io?.disconnect(); io = null;
  growth?.destroy(); growth = null;
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  stopTicks(); stopTicks = () => {};
  if (mapInst) { mapInst.destroy(); mapInst = null; }
}

export default { render, mount, unmount };
