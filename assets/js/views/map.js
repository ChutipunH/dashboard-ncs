import { html } from '../html.js';
import { buildHash, applyFilters } from '../filters.js';
import { createThaiMap, loadOutline, loadKhets, popupHtml } from './thmap.js';
import { yearChipsTpl } from './yearchips.js';
import { chipsTpl, wireChips } from './chips.js';

export { popupHtml };

let map = null;


export function render(state, route) {
  const f = route?.filters ?? {};
  const items = applyFilters(state.rows, f, state.today);
  return html`<div class="mp-page">
<section class="card ls-filters">${chipsTpl(state.rows, f)}</section>
${items.length ? html`<div class="mp-wrap card">
  <div id="map" class="mp-map" role="region" aria-label="แผนที่สาขา"></div>
  ${yearChipsTpl(state, route, 'map')}
</div>`
  : html`<div class="card ls-empty">${yearChipsTpl(state, route, 'map')}<b>ไม่พบงาน</b><div class="lbl">ไม่มีงานที่ตรงกับตัวกรอง</div>
  <a class="btn ls-clear" href="${buildHash('map', f.year ? { year: f.year } : {})}">ล้างตัวกรอง</a></div>`}
</div>`;
}

export async function mount(root, state, route) {
  const el = root.querySelector('#map');
  const f = route?.filters ?? {};
  // q has no input on the map page and year chips live in the map frame, not the chip row: both must survive chip changes.
  const keep = {};
  if (f.q) keep.q = f.q;
  if (f.year) keep.year = f.year;
  wireChips(root, 'map', keep);
  if (!window.L || !el) return;
  try {
    const [rings, khets] = await Promise.all([loadOutline(), loadKhets()]);
    if (!el.isConnected) return; // view was replaced while the outline loaded
    map = createThaiMap(el, applyFilters(state.rows, f, state.today), { rings, khets });
    if (f.khet) map.highlightKhet(f.khet);
  } catch (e) {
    console.error(e);
  }
}

export function unmount() {
  if (map) { map.destroy(); map = null; }
}

export default { render, mount, unmount };
