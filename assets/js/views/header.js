// Page header (title, updated time, khet select, year chips) and bottom tabs.
// Pure templates so they can be unit-tested in node; main.js owns the DOM.
import { buildHash, filterOptions, yearOptions, jobYear } from '../filters.js';
import { thaiDateTime } from '../format.js';
import { html, raw } from '../html.js';

export const APP_TITLE = 'แดชบอร์ดติดตามงาน';

// ctx: { status: 'loading'|'error'|'ready', rows, generatedAt, today }
export function headerTpl(route, ctx) {
  const ready = ctx.status === 'ready';
  const f = route.filters ?? {};
  const view = route.view === 'detail' ? 'list' : route.view;
  const khets = ready ? filterOptions(ctx.rows).khet : [];
  const sel = f.khet || '';
  const sub = ready && ctx.generatedAt ? `อัปเดต ${thaiDateTime(ctx.generatedAt)}` : '';
  const year = f.year || '';

  const chip = (label, y) => {
    const { year: _drop, ...rest } = f;
    const href = buildHash(view, y ? { ...rest, year: y } : rest);
    const on = (y || '') === year;
    return html`<a class="chip${raw(on ? ' on' : '')}" href="${href}"${raw(on ? ' aria-current="true"' : '')}>${label}</a>`;
  };
  const years = ready ? yearOptions(ctx.rows, ctx.today) : [];
  const undated = ready && year ? ctx.rows.filter((r) => jobYear(r) === null).length : 0;
  const yearbar = ready
    ? html`<div class="yearbar"><span class="lab">ปีงาน</span>${chip('ทั้งหมด', '')}${years.map((y) => chip(String(y + 543), String(y)))}${undated > 0 ? html`<span class="hint">ไม่รวม ${undated} สาขาที่ไม่มีวันเริ่มงาน</span>` : ''}</div>`
    : '';

  return html`<div class="hd-top"><div><h1>${APP_TITLE}</h1><small>${sub}</small></div>
    <select class="khet-select" id="khet" aria-label="เลือกเขต">
      <option value="" ${raw(sel === '' ? 'selected' : '')}>ทุกเขต</option>
      ${khets.map((k) => html`<option value="${k}" ${raw(k === sel ? 'selected' : '')}>${k}</option>`)}
    </select></div>${yearbar}`;
}

export function tabsTpl(route) {
  const f = {};
  if (route.filters?.khet) f.khet = route.filters.khet;
  if (route.filters?.year) f.year = route.filters.year;
  const active = route.view === 'detail' ? 'list' : route.view;
  const tab = (view, icon, label) =>
    html`<a href="${buildHash(view, f)}" class="${active === view ? 'on' : ''}"${raw(active === view ? ' aria-current="page"' : '')}><b>${icon}</b>${label}</a>`;
  return html`${tab('overview', '◎', 'ภาพรวม')}${tab('list', '☰', 'รายการงาน')}${tab('map', '⌖', 'แผนที่')}`;
}
