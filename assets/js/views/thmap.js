// Thailand-clipped Leaflet map shared by the overview and map pages (spec 8.4).
// Leaflet (window.L) is only touched inside createThaiMap, never at import time.
import { html } from '../html.js';
import { baht } from '../format.js';
import { buildHash } from '../filters.js';
import { GROUP_LABEL, statusGroup } from '../rules.js';

export const TH_BOUNDS = [[5.5, 97.2], [20.6, 105.8]];
const MAX_BOUNDS = [[3.5, 94.5], [22.5, 108.5]];
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const ATTRIBUTION = 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors · ขอบเขต: geoBoundaries (OSM, ODbL)';
const NO_KHET = 'ไม่ระบุเขต';
// Literal colours for Leaflet (mirror --c-* in theme.css).
const COLORS = { pending: '#ff9ab8', collecting: '#ffd27a', done: '#5cffd8', unknown: '#9aa3c7' };

export function popupHtml(r) {
  const g = statusGroup(r.status);
  return String(html`<a class="mp-card" href="${buildHash('detail', {}, r.id)}">
  <b class="mp-name">${r.branchName}</b>
  <span class="mp-row"><span class="badge st-${g}">${GROUP_LABEL[g]}</span><b>${baht(r.total)}</b></span>
</a>`);
}

let outline; // undefined = not loaded yet, null = failed, array = rings
export async function loadOutline() {
  if (outline !== undefined) return outline;
  try {
    const res = await fetch('assets/geo/th-outline.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    outline = Array.isArray(data.rings) && data.rings.length ? data.rings : null;
  } catch (e) {
    console.error(e);
    outline = null;
  }
  return outline;
}

// R14: a container resize may only reset the view while the user has not moved it and no khet is focused.
export function shouldRefit({ focused, home, zoom, centerDistM }) {
  return !focused && !!home && zoom === home.zoom && centerDistM < 50;
}

export function createThaiMap(el, rows, { rings = null, onPopup = popupHtml } = {}) {
  const L = window.L;
  const map = L.map(el, {
    zoomControl: false, zoomAnimation: false, zoomSnap: 0.25, scrollWheelZoom: false,
    maxBounds: MAX_BOUNDS, maxBoundsViscosity: 1,
  });
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer(`${ESRI}Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, { attribution: ATTRIBUTION, maxZoom: 16 }).addTo(map);
  L.tileLayer(`${ESRI}Elevation/World_Hillshade_Dark/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, opacity: 0.55 }).addTo(map);

  const fit = () => {
    map.setMinZoom(0);
    map.fitBounds(TH_BOUNDS, { padding: [4, 4], animate: false });
    map.setMinZoom(map.getZoom());
    snap();
  };
  let focused = false;
  let home = null;
  const snap = () => { home = { zoom: map.getZoom(), center: map.getCenter() }; };
  fit();

  let clip = () => {};
  if (rings?.length) {
    L.polygon(rings, { fill: false, color: '#82ece4', weight: 1.5, opacity: 0.9, className: 'th-edge', interactive: false }).addTo(map);
    const tiles = map.getPane('tilePane');
    clip = () => {
      const d = rings.map((r) => 'M' + r.map((ll) => {
        const p = map.latLngToLayerPoint(ll);
        return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      }).join('L') + 'Z').join('');
      tiles.style.clipPath = `path('${d}')`;
    };
    map.on('zoom zoomend viewreset resize', clip);
    clip();
  }

  const markers = [];
  for (const r of rows) {
    if (r.lat == null || r.lng == null) continue;
    const color = COLORS[statusGroup(r.status)] ?? COLORS.unknown;
    const m = L.circleMarker([r.lat, r.lng], { radius: 6, color: '#0b0f1e', weight: 2, fillColor: color, fillOpacity: 1, className: 'th-pin' })
      .bindPopup(onPopup(r), { className: 'mp-popup' })
      .addTo(map);
    m.getElement().style.color = color;
    markers.push({ m, khet: r.khet ?? NO_KHET });
  }

  let ro = null;
  let lastW = 0;
  let lastH = 0;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      if (el.clientWidth === lastW && el.clientHeight === lastH) return;
      lastW = el.clientWidth; lastH = el.clientHeight;
      const refit = shouldRefit({
        focused, home, zoom: map.getZoom(), centerDistM: home ? map.getCenter().distanceTo(home.center) : Infinity,
      });
      map.invalidateSize();
      if (refit) fit();
      clip();
    });
    ro.observe(el);
  }

  function focusKhet(khet) {
    const sel = [];
    focused = false;
    for (const { m, khet: k } of markers) {
      const on = !khet || k === khet;
      m.setStyle({ fillOpacity: on ? 1 : 0.1, opacity: on ? 1 : 0.15 });
      m.getElement().classList.toggle('th-pin', on);
      if (on) sel.push(m.getLatLng());
    }
    if (khet && sel.length) {
      focused = true;
      map.flyToBounds(sel, { padding: [50, 50], maxZoom: 11, duration: 0.9 });
    } else {
      map.once('moveend', snap);
      map.flyToBounds(TH_BOUNDS, { padding: [4, 4], duration: 0.9 });
    }
  }

  function destroy() {
    ro?.disconnect();
    map.remove();
  }

  return { map, focusKhet, destroy };
}
