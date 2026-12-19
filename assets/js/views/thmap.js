// Thailand-clipped Leaflet map shared by the overview and map pages (spec 8.4).
// Leaflet (window.L) is only touched inside createThaiMap, never at import time.
import { html } from '../html.js';
import { baht, esc } from '../format.js';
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

let khetsData; // undefined = not loaded yet, null = failed, object = khet geometry
export async function loadKhets() {
  if (khetsData !== undefined) return khetsData;
  try {
    const res = await fetch('assets/geo/th-khets.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    khetsData = Array.isArray(data.khets) && data.khets.length ? data : null;
  } catch (e) {
    console.error(e);
    khetsData = null;
  }
  return khetsData;
}

export function khetTipHtml(code, n) {
  return String(html`<b>${code}</b> · งาน ${n}<br><span class="kh-tip-sub">กดเพื่อดูเฉพาะเขตนี้</span>`);
}

export function khetFill(code, focused) {
  return focused === code ? 0.16 : 0.035;
}

// เส้นแบ่งจังหวัด: จางตอนดูทั้งประเทศ ชัดขึ้นเมื่อซูมเข้าไป (นับจากระดับซูมตอนเห็นทั้งประเทศ ซึ่งต่างกันตามขนาดจอ)
export function provLineStyle(zoom, homeZoom) {
  const d = zoom - homeZoom;
  if (d >= 2.5) return { opacity: 0.55, weight: 1.2 };
  if (d >= 1) return { opacity: 0.4, weight: 1 };
  return { opacity: 0.22, weight: 0.8 };
}

// ชื่อจังหวัดขึ้นเมื่อซูมเข้าจากมุมมองทั้งประเทศตั้งแต่ 1 ระดับ (ตอนนั้นชื่อเขตซ่อน)
export function showProvLabels(zoom, homeZoom) {
  return zoom - homeZoom >= 1;
}

// R14: a container resize may only reset the view while the user has not moved it and no khet is focused.
export function shouldRefit({ focused, home, zoom, centerDistM }) {
  return !focused && !!home && zoom === home.zoom && centerDistM < 50;
}

export function createThaiMap(el, rows, { rings = null, khets = null, onPopup = popupHtml, onKhetClick = null } = {}) {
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
  let onZoom = () => {};
  const snap = () => { home = { zoom: map.getZoom(), center: map.getCenter() }; onZoom(); };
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

  const khetLayers = [];
  const provLabels = [];
  let selected = null;
  const hits = [];
  if (khets) {
    map.createPane('khet').style.zIndex = 380;
    for (const k of khets.khets) {
      const poly = L.polygon(k.rings, { pane: 'khet', stroke: false, fillColor: '#82ece4', fillOpacity: khetFill(k.code, null), interactive: false }).addTo(map);
      const lbl = L.tooltip({ permanent: true, direction: 'center', className: 'kh-lbl', interactive: false }).setLatLng(k.center).setContent(esc(k.code)).addTo(map);
      khetLayers.push({ code: k.code, poly, lbl });
    }
    if (onKhetClick) {
      map.createPane('khetHit').style.zIndex = 390;
      for (const k of khets.khets) {
        const n = rows.filter((r) => r.khet === k.code).length;
        const p = L.polygon(k.rings, { pane: 'khetHit', stroke: false, fillColor: '#82ece4', fillOpacity: 0, className: 'kh-hit' }).addTo(map);
        p.bindTooltip(khetTipHtml(k.code, n), { sticky: true, direction: 'top', className: 'kh-tip', opacity: 1 });
        p.on('mouseover', () => { if (selected !== k.code) p.setStyle({ fillOpacity: 0.07 }); });
        p.on('mouseout', () => p.setStyle({ fillOpacity: 0 }));
        p.on('click', () => onKhetClick(k.code));
        hits.push({ code: k.code, p });
      }
    }
    if (khets.mea?.rings?.length) {
      L.polygon(khets.mea.rings, { pane: 'khet', fillColor: '#9aa3c7', fillOpacity: 0.22, stroke: false, interactive: false }).addTo(map);
      L.tooltip({ permanent: true, direction: 'right', offset: [14, 0], className: 'kh-lbl mea', interactive: false }).setLatLng([13.75, 100.6]).setContent(esc('การไฟฟ้านครหลวง')).addTo(map);
    }
    const prov = L.polyline(khets.provLines, { pane: 'khet', color: '#dfe6ff', interactive: false }).addTo(map);
    for (const p of khets.provs ?? []) {
      const t = L.tooltip({ permanent: true, direction: 'center', className: 'pv-lbl', interactive: false }).setLatLng(p.at).setContent(esc(p.name)).addTo(map);
      provLabels.push({ khet: p.khet, t });
    }
    onZoom = () => {
      const hz = home?.zoom ?? map.getZoom();
      prov.setStyle(provLineStyle(map.getZoom(), hz));
      el.classList.toggle('th-zoomed', showProvLabels(map.getZoom(), hz));
    };
    map.on('zoomend', () => onZoom());
    onZoom();
    L.polyline(khets.dividers, { pane: 'khet', color: '#82ece4', opacity: 0.6, weight: 1.6, interactive: false }).addTo(map);
  }

  function highlightKhet(khet) {
    selected = khet || null;
    for (const { p } of hits) p.setStyle({ fillOpacity: 0 });
    for (const { code, poly, lbl } of khetLayers) {
      poly.setStyle({ fillOpacity: khetFill(code, khet) });
      lbl.getElement()?.classList.toggle('dim', !!khet && code !== khet);
    }
    for (const { khet: k, t } of provLabels) t.getElement()?.classList.toggle('dim', !!khet && k !== khet);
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
    highlightKhet(khet);
    for (const { m, khet: k } of markers) {
      const on = !khet || k === khet;
      m.setStyle({ fillOpacity: on ? 1 : 0.1, opacity: on ? 1 : 0.15 });
      m.getElement().classList.toggle('th-pin', on);
      if (on) sel.push(m.getLatLng());
    }
    if (khet && sel.length) {
      focused = true;
      map.flyToBounds(sel, { padding: [50, 50], maxZoom: 9.5, duration: 0.9 });
    } else {
      map.once('moveend', snap);
      map.flyToBounds(TH_BOUNDS, { padding: [4, 4], duration: 0.9 });
    }
  }

  function destroy() {
    ro?.disconnect();
    map.remove();
  }

  return { map, focusKhet, highlightKhet, destroy };
}
