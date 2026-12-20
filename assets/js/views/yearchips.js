// Year chips (spec 8 "ปีงาน"): glass panel inside the map frame on the overview.
import { buildHash, yearOptions } from '../filters.js';
import { html, raw } from '../html.js';

// state: { rows, today }; view: page the chip links point at
export function yearChipsTpl(state, route, view) {
  const f = route.filters ?? {};
  const year = f.year || '';
  const { year: _drop, ...rest } = f;
  const chip = (label, y) => {
    const on = (y || '') === year;
    return html`<a class="chip${raw(on ? ' on' : '')}" href="${buildHash(view, y ? { ...rest, year: y } : rest)}" data-year="${y || ''}"${raw(on ? ' aria-current="true"' : '')}>${label}</a>`;
  };
  const years = yearOptions(state.rows, state.today);
  return html`<div class="yearpanel"><div class="yearbar"><span class="lab">ปีงาน</span>${chip('ทั้งหมด', '')}${years.map((y) => chip(String(y + 543), String(y)))}</div></div>`;
}
