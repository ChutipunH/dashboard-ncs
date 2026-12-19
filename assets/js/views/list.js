import { html } from '../html.js';
import { baht } from '../format.js';
import { buildHash, applyFilters, sortDefault } from '../filters.js';
import { chipsTpl, readFilters, wireChips } from './chips.js';
import { GROUP_LABEL, statusGroup, dueInfo } from '../rules.js';

let timer = null;
let refocus = false;

function dueTag(row, today) {
  const { kind, days } = dueInfo(row, today);
  if (kind === 'overdue') return html`<span class="ov-tag over">เลยกำหนด ${-days} วัน</span>`;
  if (kind === 'soon') return html`<span class="ov-tag">${days === 0 ? 'วันนี้' : html`อีก ${days} วัน`}</span>`;
  return '';
}

export function render(state, route) {
  const f = route?.filters ?? {};
  const today = state.today;
  const items = sortDefault(applyFilters(state.rows, f, today), today);

  return html`<div class="ls-page">
<section class="card ls-filters">
  ${chipsTpl(state.rows, f)}
  <input class="ls-search" type="search" data-f="q" placeholder="ค้นหาชื่อสาขาหรือรหัสสาขา" aria-label="ค้นหา" value="${f.q || ''}">
</section>
<div class="lbl ls-count">${items.length} งาน</div>
${items.length ? html`<div class="ls-items">${items.map((r) => html`<a class="card ls-item" href="${buildHash('detail', {}, r.id)}">
  <div class="ls-top"><b class="ls-name">${r.branchName}</b>${dueTag(r, today)}</div>
  <div class="lbl">${r.branchCode} · ${r.responsiblePea ?? '–'}</div>
  <div class="ls-bot"><b>${baht(r.total)}</b>${statusBadge(r.status)}</div>
</a>`)}</div>`
  : html`<div class="card ls-empty"><b>ไม่พบงาน</b><div class="lbl">ไม่มีงานที่ตรงกับตัวกรอง</div>
  <a class="btn ls-clear" href="${buildHash('list', f.year ? { year: f.year } : {})}">ล้างตัวกรอง</a></div>`}
</div>`;
}

function statusBadge(status) {
  const g = statusGroup(status);
  return html`<span class="badge st-${g}">${GROUP_LABEL[g]}</span>`;
}

export function mount(root, state, route) {
  const year = route?.filters?.year; // no chip for it on this page: keep it across chip/search changes
  const keep = year ? { year } : {};
  const nav = () => {
    const h = buildHash('list', { ...keep, ...readFilters(root) });
    if (h !== location.hash) location.hash = h;
    else refocus = false;
  };
  wireChips(root, 'list', keep);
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
