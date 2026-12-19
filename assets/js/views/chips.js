// Filter chips shared by the list and map views (spec 8.2 / 8.4).
import { html, raw } from '../html.js';
import { buildHash, filterOptions, yearOptions } from '../filters.js';
import { GROUP_LABEL } from '../rules.js';

const GROUPS = ['pending', 'collecting', 'done', 'unknown'];
const RANGES = [['all', 'ทั้งหมด'], ['year', 'ปีนี้'], ['quarter', 'ไตรมาสนี้'], ['month', 'เดือนนี้'], ['custom', 'กำหนดเอง']];

const opt = (value, label, current) =>
  html`<option value="${value}" ${raw(value === current ? 'selected' : '')}>${label}</option>`;

// Chip selects (+ custom date inputs when range=custom). Returns SafeHtml fragment.
// extra.year = { today } adds the ปีงาน select (list page only).
export function chipsTpl(rows, f, extra = {}) {
  const opts = filterOptions(rows);
  const range = f.range || 'all';
  return html`<div class="ls-chips">
    ${extra.year ? html`<select class="chip" data-f="year" aria-label="ปีงาน">
      ${opt('', 'ทุกปี', f.year || '')}${yearOptions(rows, extra.year.today).map((y) => opt(String(y), String(y + 543), f.year || ''))}
    </select>` : ''}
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
  </div>` : ''}`;
}

// Collect all [data-f] values under root into a filters object.
export function readFilters(root) {
  const f = {};
  for (const el of root.querySelectorAll('[data-f]')) if (el.value) f[el.dataset.f] = el.value;
  if (f.range !== 'custom') { delete f.from; delete f.to; }
  return f;
}

// Navigate to `view` with the chips' filters (merged over `keep`, e.g. a search term the view has no input for).
export function navigate(root, view, keep = {}) {
  const h = buildHash(view, { ...keep, ...readFilters(root) });
  if (h !== location.hash) { location.hash = h; return true; }
  return false;
}

export function wireChips(root, view, keep = {}) {
  root.querySelectorAll('select[data-f], input[type="date"][data-f]')
    .forEach((el) => el.addEventListener('change', () => navigate(root, view, keep)));
}
