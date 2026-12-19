import { html, raw } from '../html.js';
import { baht } from '../format.js';
import { buildHash, applyFilters, sortDefault, filterOptions } from '../filters.js';
import { GROUP_LABEL, statusGroup, dueInfo } from '../rules.js';

const GROUPS = ['pending', 'collecting', 'done', 'unknown'];
const RANGES = [['all', 'ทั้งหมด'], ['year', 'ปีนี้'], ['quarter', 'ไตรมาสนี้'], ['month', 'เดือนนี้'], ['custom', 'กำหนดเอง']];

let timer = null;
let refocus = false;

const opt = (value, label, current) =>
  html`<option value="${value}" ${raw(value === current ? 'selected' : '')}>${label}</option>`;

function dueTag(row, today) {
  const { kind, days } = dueInfo(row, today);
  if (kind === 'overdue') return html`<span class="ov-tag over">เลยกำหนด ${-days} วัน</span>`;
  if (kind === 'soon') return html`<span class="ov-tag">${days === 0 ? 'วันนี้' : html`อีก ${days} วัน`}</span>`;
  return '';
}

export function render(state, route) {
  const f = route?.filters ?? {};
  const today = state.today;
  const opts = filterOptions(state.rows);
  const items = sortDefault(applyFilters(state.rows, f, today), today);
  const range = f.range || 'all';

  return html`<div class="ls-page">
<section class="card ls-filters">
  <div class="ls-chips">
    <select class="chip" data-f="khet" aria-label="เขต">
      ${opt('', 'ทุกเขต', f.khet || '')}${opts.khet.map((k) => opt(k, k, f.khet || ''))}
    </select>
    <select class="chip" data-f="group" aria-label="สถานะ">
      ${opt('', 'ทุกสถานะ', f.group || '')}${GROUPS.map((g) => opt(g, GROUP_LABEL[g], f.group || ''))}
    </select>
    <select class="chip" data-f="pea" aria-label="ผู้รับผิดชอบ">
      ${opt('', 'ทุกผู้รับผิดชอบ', f.pea || '')}${opts.pea.map((p) => opt(p, p, f.pea || ''))}
    </select>
    <select class="chip" data-f="range" aria-label="ช่วงเวลา">
      ${RANGES.map(([v, l]) => opt(v, l, range))}
    </select>
  </div>
  ${range === 'custom' ? html`<div class="ls-dates">
    <input class="chip" type="date" data-f="from" aria-label="ตั้งแต่" value="${f.from || ''}">
    <span class="lbl">ถึง</span>
    <input class="chip" type="date" data-f="to" aria-label="ถึงวันที่" value="${f.to || ''}">
  </div>` : ''}
  <input class="ls-search" type="search" data-f="q" placeholder="ค้นหาชื่อสาขาหรือรหัสสาขา" aria-label="ค้นหา" value="${f.q || ''}">
</section>
<div class="lbl ls-count">${items.length} งาน</div>
${items.length ? html`<div class="ls-items">${items.map((r) => html`<a class="card ls-item" href="${buildHash('detail', {}, r.id)}">
  <div class="ls-top"><b class="ls-name">${r.branchName}</b>${dueTag(r, today)}</div>
  <div class="lbl">${r.branchCode} · ${r.responsiblePea ?? '–'}</div>
  <div class="ls-bot"><b>${baht(r.total)}</b>${statusBadge(r.status)}</div>
</a>`)}</div>`
  : html`<div class="card ls-empty"><b>ไม่พบงาน</b><div class="lbl">ไม่มีงานที่ตรงกับตัวกรอง</div>
  <a class="btn ls-clear" href="${buildHash('list', {})}">ล้างตัวกรอง</a></div>`}
</div>`;
}

function statusBadge(status) {
  const g = statusGroup(status);
  return html`<span class="badge st-${g}">${GROUP_LABEL[g]}</span>`;
}

export function mount(root) {
  const nav = () => {
    const f = {};
    for (const el of root.querySelectorAll('[data-f]')) if (el.value) f[el.dataset.f] = el.value;
    if (f.range !== 'custom') { delete f.from; delete f.to; }
    const h = buildHash('list', f);
    if (h !== location.hash) location.hash = h;
    else refocus = false;
  };
  root.querySelectorAll('select[data-f], input[type="date"][data-f]').forEach((el) => el.addEventListener('change', nav));
  const q = root.querySelector('input[data-f="q"]');
  if (q) {
    q.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { refocus = true; nav(); }, 250);
    });
    if (refocus) {
      refocus = false;
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
    }
  }
  refocus = false;
}

export function unmount() {
  clearTimeout(timer);
  timer = null; // refocus is NOT reset here: main.js unmounts before re-mounting on the same hashchange
}

export default { render, mount, unmount };
