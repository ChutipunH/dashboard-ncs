import { html } from '../html.js';
import { baht } from '../format.js';
import { buildHash, applyFilters } from '../filters.js';
import { GROUP_LABEL, statusGroup } from '../rules.js';
import { chipsTpl, wireChips } from './chips.js';

// Literal colours for Leaflet (mirror --c-* in theme.css).
const COLORS = { pending: '#ff9ab8', collecting: '#ffd27a', done: '#5cffd8', unknown: '#9aa3c7' };
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
const DEFAULT_CENTER = [17.0, 99.8];
const DEFAULT_ZOOM = 8;

let map = null;

const hasCoord = (r) => r.lat != null && r.lng != null;

export function render(state, route) {
  const f = route?.filters ?? {};
  const items = applyFilters(state.rows, f, state.today);
  const missing = items.filter((r) => !hasCoord(r)).length;
  return html`<div class="mp-page">
<section class="card ls-filters">${chipsTpl(state.rows, f)}</section>
${items.length ? html`<div class="mp-wrap card">
  <div id="map" class="mp-map" role="region" aria-label="แผนที่สาขา"></div>
</div>
${missing > 0 ? html`<div class="lbl mp-missing">ไม่มีพิกัด ${missing} สาขา</div>` : ''}`
  : html`<div class="card ls-empty"><b>ไม่พบงาน</b><div class="lbl">ไม่มีงานที่ตรงกับตัวกรอง</div>
  <a class="btn ls-clear" href="${buildHash('map', {})}">ล้างตัวกรอง</a></div>`}
</div>`;
}

function popupHtml(r) {
  const g = statusGroup(r.status);
  return String(html`<a class="mp-card" href="${buildHash('detail', {}, r.id)}">
  <b class="mp-name">${r.branchName}</b>
  <span class="mp-row"><span class="badge st-${g}">${GROUP_LABEL[g]}</span><b>${baht(r.total)}</b></span>
</a>`);
}

export function mount(root, state, route) {
  const L = window.L;
  const el = root.querySelector('#map');
  const f = route?.filters ?? {};
  wireChips(root, 'map', f.q ? { q: f.q } : {});
  if (!L || !el) return;
  map = L.map(el, { zoomControl: true }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
  L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19, subdomains: 'abcd' }).addTo(map);
  const pts = [];
  for (const r of applyFilters(state.rows, f, state.today).filter(hasCoord)) {
    const color = COLORS[statusGroup(r.status)] ?? COLORS.unknown;
    L.circleMarker([r.lat, r.lng], { radius: 8, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: 0.9 })
      .bindPopup(popupHtml(r), { className: 'mp-popup' })
      .addTo(map);
    pts.push([r.lat, r.lng]);
  }
  if (pts.length) map.fitBounds(pts, { padding: [30, 30], maxZoom: 14 });
}

export function unmount() {
  if (map) { map.remove(); map = null; }
}

export default { render, mount, unmount };
