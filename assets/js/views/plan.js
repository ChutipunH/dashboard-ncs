// แผนงาน: the steps of every branch not yet powered on a time axis (month, week or day) up to today,
// with its target power-on day and the first one it had. The dates come from ../plan.js; this file only draws them.
import { html, raw } from '../html.js';
import { thaiDate } from '../format.js';
import { applyFilters, buildHash } from '../filters.js';
import { KHETS, NO_KHET, isCancelled, isPowered } from '../rules.js';
import { thaiMonth } from '../growth.js';
import { PLAN_STEPS, buildBranches, buildColumns, placeOf, toDay, toIso, monday } from '../plan.js';

const VIEWS = [['month', 'เดือน'], ['week', 'สัปดาห์'], ['day', 'วัน']];
const STATUSES = [['', 'ทุกสถานะ'], ['late', 'ช้ากว่าเดิม'], ['ontrack', 'ไม่ช้า']];
const SORTS = [['target', 'กำหนดใกล้สุดก่อน'], ['delay', 'ช้าที่สุดก่อน'], ['name', 'ชื่อสาขา']];
const SORTERS = {
  target: (a, b) => a.target - b.target,
  delay: (a, b) => b.delay - a.delay || a.target - b.target,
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
  return { ...buildBranches(jobs, today), cancelled: rows.filter(isCancelled).length };
}

export const freshUi = (today) => ({ view: 'week', dayStart: monday(toDay(today)) - 14, q: '', khet: '', status: '', sort: 'target' });

const pct = (n) => `${+(n * 100).toFixed(3)}%`;
function stripTpl(b, cols, today) {
  const T = toDay(today), start = cols[0].from, end = cols.at(-1).to + 1;
  const inView = (d) => d >= start && d < end;
  const at = (d) => placeOf(cols, d);
  const bars = b.bars.filter((x) => x.to > start && x.from < end).map((x) => {
    const name = PLAN_STEPS[x.step - 1], left = at(x.from);
    return html`<div class="pl-bar st${x.step} p-${x.kind}" style="left:${pct(left)};width:${pct(at(x.to) - left)}" title="${x.step}. ${name} ${day(x.from)} – ${x.kind === 'done' ? day(x.to) : 'วันนี้'}"><span>${name}</span><b aria-hidden="true">${x.step}</b></div>`;
  });
  const tip = `กำหนดจ่ายไฟ ${day(b.target)} · ${b.label}${b.first !== b.target ? ` · กำหนดเดิม ${day(b.first)}` : ''}`;
  return html`<td class="pl-strip" colspan="${cols.length}">${inView(T) ? html`<i class="pl-now" style="left:${pct(at(T))}"></i>` : ''}${bars}${inView(b.target) ? html`<div class="pl-bolt p-target" role="img" aria-label="${tip}" title="${tip}" style="left:${pct(at(b.target))};width:${pct(cols[0].from === cols[0].to ? 1 / cols.length : 0)}">${BOLT}</div>` : ''}${b.first !== b.target && inView(b.first) ? html`<i class="pl-first" title="กำหนดจ่ายไฟเดิม ${day(b.first)}" style="left:${pct(at(b.first))}"></i>` : ''}</td>`;
}

export function tableTpl(list, ui, today) {
  const T = toDay(today);
  const cols = buildColumns(ui.view, list, ui.dayStart, today);
  const now = (c) => c.from <= T && T <= c.to;
  const th = (c) => html`<th scope="col" class="pc${now(c) ? ' now' : ''}"${now(c) ? raw(' aria-current="date"') : ''} title="${now(c) ? `วันนี้ ${day(T)}` : ''}">${ui.view === 'month' ? monthOf(c.from) : dayOfMonth(c.from)}</th>`;
  const groups = [];
  if (ui.view !== 'month') {
    for (const c of cols) {
      const key = monthOf(c.from);
      if (groups.at(-1)?.key === key) groups.at(-1).n++; else groups.push({ key, n: 1 });
    }
  }
  const names = html`<th scope="col" class="pn"${groups.length ? raw(' rowspan="2"') : ''}>สาขา</th>`;
  const head = groups.length
    ? html`<tr>${names}${groups.map((g) => html`<th class="pg" colspan="${g.n}" title="${g.key}">${g.n > 1 ? html`<span>${g.key}</span>` : ''}</th>`)}</tr><tr>${cols.map(th)}</tr>`
    : html`<tr>${names}${cols.map(th)}</tr>`;
  const body = list.map((b) => html`<tr><th scope="row" class="pn"><a href="${buildHash('detail', {}, b.id)}" title="${b.name}">${b.name}</a></th>${stripTpl(b, cols, today)}</tr>`);
  return html`<table class="pl-t ${ui.view}" style="--n:${cols.length}"><caption class="sr-only">แผนงานรายสาขา</caption><colgroup><col class="pn"><col span="${cols.length}"></colgroup><thead>${head}</thead><tbody>${body}</tbody></table>`;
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
    ${kpi('ช้ากว่ากำหนดเดิม', n((b) => b.status === 'late'), 'late')}
    ${kpi('กำหนดใน 30 วัน', n((b) => b.target >= T && b.target <= T + 30))}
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
  <div class="pl-tools g-tools">
    <div class="seg" data-seg="plan" role="group" aria-label="ช่วงเวลาต่อช่อง">${VIEWS.map(([v, t]) => html`<button type="button" data-v="${v}" class="${v === ui.view ? 'on' : ''}" aria-pressed="${v === ui.view}">${t}</button>`)}</div>
    <span class="pl-nav"${ui.view === 'day' ? '' : raw(' hidden')}><button type="button" data-move="-28" aria-label="ย้อนกลับ 28 วัน">‹</button><button type="button" data-move="28" aria-label="ถัดไป 28 วัน">›</button></span>
    <input type="search" data-ui="q" value="${ui.q}" placeholder="ค้นหาสาขา รหัส หรือ กฟฟ." aria-label="ค้นหาสาขา รหัส หรือ กฟฟ." autocomplete="off">
    ${select('khet', 'กรองตามเขต', khets, ui.khet)}${select('status', 'กรองตามสถานะ', STATUSES, ui.status)}${select('sort', 'เรียงลำดับ', SORTS, ui.sort)}
  </div>
  <div id="pl-body">${bodyTpl(plan, ui, state.today)}</div>
  <div class="pl-legend"><span><i class="p-done"></i>ดำเนินการแล้ว</span><span><i class="p-doing"></i>กำลังทำ</span><span><i class="p-target">${BOLT}</i>กำหนดจ่ายไฟ</span><span><i class="pl-first"></i>กำหนดจ่ายไฟเดิม</span><span>แถบสั้นใช้เลขแทนชื่อ: ${PLAN_STEPS.map((s, i) => `${i + 1} ${s}`).join(' · ')}</span></div>
  <p class="pl-note">ใช้เฉพาะวันที่ใน Excel ไม่มีการคาดการณ์ แถบจึงจบที่วันนี้ · กำหนดจ่ายไฟคือ Target Date · กำหนดเดิมคือ Target Date แรกที่ระบบได้รับ (ตั้งแต่ 19 ธ.ค. 69) · เริ่มนับก่อสร้างเมื่อชำระครบ · ไม่รวมงานยกเลิก${plan.cancelled ? ` (${plan.cancelled} งาน)` : ''}</p>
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
