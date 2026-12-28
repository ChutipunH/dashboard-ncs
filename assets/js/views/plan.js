// แผนงาน: the steps of every branch not yet powered on a time axis (month, week or day) up to its expected
// power-on day, against the first one planned. The schedule itself is in ../plan.js; this file only draws it.
import { html, raw } from '../html.js';
import { thaiDate } from '../format.js';
import { applyFilters, buildHash } from '../filters.js';
import { KHETS, NO_KHET, isCancelled, isPowered } from '../rules.js';
import { thaiMonth } from '../growth.js';
import { PLAN_STEPS, STANDARD_DAYS, planRows, buildBranches, buildColumns, cellOf, toDay, toIso, monday } from '../plan.js';

const VIEWS = [['month', 'เดือน'], ['week', 'สัปดาห์'], ['day', 'วัน']];
const STATUSES = [['', 'ทุกสถานะ'], ['late', 'ช้ากว่าแผน'], ['ontrack', 'ตามแผน']];
const SORTS = [['energize', 'วันจ่ายไฟใกล้สุดก่อน'], ['delay', 'ช้าที่สุดก่อน'], ['name', 'ชื่อสาขา']];
const SORTERS = {
  energize: (a, b) => a.energize - b.energize,
  delay: (a, b) => b.delay - a.delay || a.energize - b.energize,
  name: () => 0,
};
const byName = (a, b) => a.name.localeCompare(b.name, 'th');
const day = (n) => thaiDate(toIso(n));
const dayOfMonth = (n) => Number(toIso(n).slice(8));
const monthOf = (n) => thaiMonth(toIso(n).slice(0, 7));

const BOLT = raw('<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 10-13h-7z"/></svg>');

export function planOf(rows, today) {
  // a job said to be powered but without the date stays, with a warning
  const jobs = rows.filter((r) => !isCancelled(r) && !(isPowered(r) && r.actualCompletionDate));
  const byId = new Map(jobs.map((r) => [r.id, r]));
  const p = planRows(jobs, today);
  const b = buildBranches(p.rows, { steps: PLAN_STEPS, today, nameOf: (id) => byId.get(id).branchName });
  return { branches: b.branches.map((x) => ({ ...x, job: byId.get(x.id) })), warnings: [...p.warnings, ...b.warnings], cancelled: rows.filter(isCancelled).length };
}

export const freshUi = (today) => ({ view: 'week', dayStart: monday(toDay(today)) - 14, q: '', khet: '', status: '', sort: 'energize' });

function cellTpl(b, c, view, today) {
  const { kind, steps, first, last, energize, baseline } = cellOf(b, c, today);
  if (!kind && !baseline) return html`<td class="pc"></td>`;
  const tip = [c.from === c.to ? day(c.from) : `${day(c.from)} – ${day(c.to)}`,
    ...steps.map((s) => `${s.step}. ${PLAN_STEPS[s.step - 1]} ${day(s.start)} – ${day(s.end)}`)];
  if (energize) tip.push(`คาดว่าจ่ายไฟ ${day(b.energize)}`);
  if (baseline) tip.push(`กำหนดจ่ายไฟเดิม ${day(b.baseline)}`);
  const text = energize ? html`${BOLT}${view === 'month' ? ` ${day(b.energize)}` : ''}` : first !== last && view === 'month' ? `${first}–${last}`
    : kind === 'doing' ? b.current : last; // this week says the step it is at, not the one expected to follow
  return html`<td class="pc${kind ? ` p-${kind}` : ''}${baseline ? ' p-base' : ''}" title="${tip.join('\n')}">${text}</td>`;
}

export function tableTpl(list, ui, today) {
  const T = toDay(today);
  const cols = buildColumns(ui.view, list, ui.dayStart);
  const now = (c) => c.from <= T && T <= c.to;
  const th = (c) => html`<th scope="col" class="pc${now(c) ? ' now' : ''}"${now(c) ? raw(' aria-current="date"') : ''} title="${now(c) ? `วันนี้ ${day(T)}` : ''}">${ui.view === 'month' ? monthOf(c.from) : dayOfMonth(c.from)}</th>`;
  const groups = [];
  if (ui.view !== 'month') {
    for (const c of cols) {
      const key = monthOf(c.from);
      if (groups.at(-1)?.key === key) groups.at(-1).n++; else groups.push({ key, n: 1 });
    }
  }
  const span = groups.length ? raw(' rowspan="2"') : '';
  const names = html`<th scope="col" class="pn"${span}>สาขา</th>`;
  const ends = html`<th scope="col" class="pe"${span}>คาดว่าจ่ายไฟ</th><th scope="col" class="ps"${span}>สถานะ</th>`;
  const head = groups.length
    ? html`<tr>${names}${groups.map((g) => html`<th class="pg" colspan="${g.n}"><span>${g.key}</span></th>`)}${ends}</tr><tr>${cols.map(th)}</tr>`
    : html`<tr>${names}${cols.map(th)}${ends}</tr>`;
  const body = list.map((b) => html`<tr class="s-${b.status}"><th scope="row" class="pn"><a href="${buildHash('detail', {}, b.id)}" title="${b.name}">${b.name}</a><small>${[b.job?.khet, `ขั้น ${b.current} ${PLAN_STEPS[b.current - 1]}`].filter(Boolean).join(' · ')}</small></th>${cols.map((c) => cellTpl(b, c, ui.view, today))}<td class="pe">${day(b.energize)}</td><td class="ps">${b.label}</td></tr>`);
  return html`<table class="pl-t ${ui.view}"><caption class="sr-only">แผนงานรายสาขา</caption><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

// the part that changes with the controls
export function bodyTpl(plan, ui, today) {
  const T = toDay(today);
  const scope = new Set(applyFilters(plan.branches.map((b) => b.job), { khet: ui.khet }).map((r) => r.id));
  const inKhet = plan.branches.filter((b) => scope.has(b.id));
  const found = new Set(applyFilters(inKhet.map((b) => b.job), { q: ui.q }).map((r) => r.id));
  const list = inKhet.filter((b) => found.has(b.id) && (!ui.status || b.status === ui.status)).sort((a, b) => SORTERS[ui.sort](a, b) || byName(a, b));
  const n = (fn) => inKhet.filter(fn).length;
  const kpi = (label, v, cls = '') => html`<div class="pl-kpi ${cls}"><span>${label}</span><b>${v}</b></div>`;
  return html`<div class="pl-kpis">
    ${kpi('ยังไม่จ่ายไฟ', inKhet.length)}
    ${kpi('คาดว่าช้ากว่าแผน', n((b) => b.status === 'late'), 'late')}
    ${kpi('จ่ายไฟใน 30 วัน', n((b) => b.energize <= T + 30))}
  </div>
  ${list.length ? html`<div class="pl-box" tabindex="0" role="region" aria-label="ตารางแผนงาน เลื่อนได้">${tableTpl(list, ui, today)}</div>` : html`<div class="tk-empty">ไม่พบสาขาตามเงื่อนไข</div>`}`;
}

function warnTpl(warnings) {
  if (!warnings.length) return '';
  return html`<details class="pl-warn"><summary>ข้อมูลที่ควรตรวจ ${warnings.length} รายการ</summary><ul>${warnings.map((w) => html`<li><b>${w.name}</b> ${w.text}</li>`)}</ul></details>`;
}

const select = (name, label, opts, value) => html`<select data-ui="${name}" aria-label="${label}">${opts.map(([v, t]) => html`<option value="${v}"${v === value ? raw(' selected') : ''}>${t}</option>`)}</select>`;

let ui = null;    // the controls, kept while the site is open (a job page and back)
let place = null; // where the page was when a branch was opened

export function render(state) {
  ui ??= freshUi(state.today);
  const plan = planOf(state.rows, state.today);
  const khets = [['', 'ทุกเขต'], ...KHETS.map((k) => [k, k]), ...(plan.branches.some((b) => !b.job.khet) ? [[NO_KHET, NO_KHET]] : [])];
  return html`<div class="pl-page">
  <div class="pl-head"><h1>แผนงาน</h1><span>เฉพาะสาขาที่ยังไม่จ่ายไฟ · วันนี้ ${thaiDate(state.today)}</span></div>
  <div class="pl-bar g-tools">
    <div class="seg" data-seg="plan" role="group" aria-label="ช่วงเวลาต่อช่อง">${VIEWS.map(([v, t]) => html`<button type="button" data-v="${v}" class="${v === ui.view ? 'on' : ''}" aria-pressed="${v === ui.view}">${t}</button>`)}</div>
    <span class="pl-nav"${ui.view === 'day' ? '' : raw(' hidden')}><button type="button" data-move="-28" aria-label="ย้อนกลับ 28 วัน">‹</button><button type="button" data-move="28" aria-label="ถัดไป 28 วัน">›</button></span>
    <input type="search" data-ui="q" value="${ui.q}" placeholder="ค้นหาสาขา รหัส หรือ กฟฟ." aria-label="ค้นหาสาขา รหัส หรือ กฟฟ." autocomplete="off">
    ${select('khet', 'กรองตามเขต', khets, ui.khet)}${select('status', 'กรองตามสถานะ', STATUSES, ui.status)}${select('sort', 'เรียงลำดับ', SORTS, ui.sort)}
  </div>
  <p class="pl-key">เลขในช่อง = ขั้นตอนที่ทำในช่วงเวลานั้น ${PLAN_STEPS.map((s, i) => html`<span><b>${i === PLAN_STEPS.length - 1 ? BOLT : i + 1}</b>${s}</span>`)}</p>
  <div id="pl-body">${bodyTpl(plan, ui, state.today)}</div>
  <div class="pl-legend"><span><i class="p-done"></i>ดำเนินการแล้ว</span><span><i class="p-doing"></i>กำลังทำ</span><span><i class="p-plan"></i>แผน</span><span><i class="p-energize">${BOLT}</i>คาดว่าจ่ายไฟ</span><span><i class="p-base"></i>กำหนดจ่ายไฟเดิม</span></div>
  <p class="pl-note">"ช้า" คือวันที่คาดว่าจ่ายไฟเทียบกับกำหนดจ่ายไฟเดิม (Target Date แรกที่ระบบได้รับ ตั้งแต่ 19 ธ.ค. 69) · ออกใบแจ้งหนี้และชำระเงินใช้แผนมาตรฐานขั้นละ ${STANDARD_DAYS} วัน นับจากวันที่ได้รับหนังสือ · เริ่มก่อสร้างเมื่อชำระครบ · นับวันปฏิทิน · ไม่รวมงานยกเลิก${plan.cancelled ? ` (${plan.cancelled} งาน)` : ''}</p>
  ${warnTpl(plan.warnings)}
</div>`;
}

let off = null;
export function mount(root, state) {
  off?.(); off = null;
  if (!root?.querySelector) return;
  const plan = planOf(state.rows, state.today);
  const box = () => root.querySelector('.pl-box');
  // bring today into view, a few columns of the past beside it
  const toToday = () => {
    const b = box(), now = b?.querySelector('th.now'), name = b?.querySelector('th.pn');
    if (now) b.scrollLeft = now.offsetLeft - name.offsetWidth - Math.min(4 * now.offsetWidth, b.clientWidth / 5);
  };
  const redraw = (keep = true) => {
    const at = { x: box()?.scrollLeft ?? 0 };
    root.querySelector('#pl-body').innerHTML = bodyTpl(plan, ui, state.today);
    if (keep && box()) box().scrollLeft = at.x; else toToday();
  };
  const onClick = (e) => {
    const link = e.target.closest('.pl-t a');
    if (link) { place = { y: scrollY, top: box().scrollTop, x: box().scrollLeft }; return; }
    const v = e.target.closest('[data-seg="plan"] button');
    if (v) {
      ui.view = v.dataset.v;
      for (const b of v.parentElement.querySelectorAll('button')) { b.classList.toggle('on', b === v); b.setAttribute('aria-pressed', b === v); }
      root.querySelector('.pl-nav').hidden = ui.view !== 'day';
      redraw(false);
      return;
    }
    const m = e.target.closest('[data-move]');
    if (m) { ui.dayStart += Number(m.dataset.move); redraw(); }
  };
  const onInput = (e) => {
    const k = e.target.dataset?.ui;
    if (!k) return;
    ui[k] = e.target.value;
    redraw(k === 'sort'); // another set of branches can start on another week
  };
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  off = () => { root.removeEventListener('click', onClick); root.removeEventListener('input', onInput); };
  if (place) {
    scrollTo(0, place.y);
    if (box()) { box().scrollTop = place.top; box().scrollLeft = place.x; }
    place = null;
  } else { scrollTo(0, 0); toToday(); }
}
export function unmount() { off?.(); off = null; }

export default { render, mount, unmount };
