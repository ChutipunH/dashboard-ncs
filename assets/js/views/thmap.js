// Thailand-clipped Leaflet map on the overview (spec 8.4).
// Leaflet arrives as a parameter of mountThaiMap (default window.L) and is never touched at import time.
import { html } from '../html.js';
import { baht, esc } from '../format.js';
import { buildHash } from '../filters.js';
import { GROUP_LABEL, GROUP_COLOR as COLORS, NO_KHET, rowGroup, itemsOf, ITEM_NAME } from '../rules.js';

export const TH_BOUNDS = [[5.5, 97.2], [20.6, 105.8]];
const MAX_BOUNDS = [[3.5, 94.5], [22.5, 108.5]];
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const ATTRIBUTION = 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors · ขอบเขต: geoBoundaries (OSM, ODbL)';

export function popupHtml(r) {
  const g = rowGroup(r);
  return String(html`<a class="mp-card" href="${buildHash('detail', {}, r.id)}">
  <b class="mp-name">${r.branchName}</b>
  <span class="mp-row"><span class="badge st-${g}">${GROUP_LABEL[g]}</span><b>${baht(r.total)}</b></span>
  ${itemsOf(r).filter((it) => it.amount > 0).map((it) => html`<span class="mp-it"><span>${ITEM_NAME[it.key]}</span><b>${baht(it.amount)}</b></span>`)}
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

// over the whole country only the khet's name shows, so nothing covers the map
export function khetTipHtml(code) {
  return String(html`<b>${code}</b>`);
}

// job cards open from the pins only once the map is on one khet (picked, or zoomed in a level past the
// country view); over the whole country the pins let the pointer through to the khet underneath.
// A map without khets to pick keeps its pins live.
export function pinsLive({ khetPick, khet, zoom, homeZoom }) {
  return !khetPick || !!khet || showProvLabels(zoom, homeZoom);
}

export function provTipHtml(name) {
  return String(html`<b>${name}</b><br><span class="kh-tip-sub">กดเพื่อซูมจังหวัดนี้ · กดซ้ำเพื่อดูทั้งเขต</span>`);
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

// The map's whole lifecycle: loads the geo files, draws once they arrive, and can be told
// which khet is selected and which rows to show at any time, before or after that.
// Returns { setKhet, setRows, destroy }. Without Leaflet or an element it is a no-op.
export function mountThaiMap(el, { rows = [], khet = null, onKhetClick = null, onProvince = null, L = globalThis.L, loadGeo = loadGeo_ } = {}) {
  let cur = { rows, khet: khet || null };
  let inst = null;
  let dead = false;
  if (L && el) {
    loadGeo().then(([rings, khets]) => {
      if (dead || el.isConnected === false) return;
      inst = drawMap(L, el, cur.rows, { rings, khets, onKhetClick, onProvince, khet: cur.khet });
    }).catch((e) => console.error(e));
  }
  return {
    setKhet(k) { cur.khet = k || null; inst?.focusKhet(cur.khet); },
    setRows(rs) { cur.rows = rs; inst?.setRows(rs, cur.khet); },
    destroy() { dead = true; inst?.destroy(); inst = null; },
  };
}

function loadGeo_() {
  return Promise.all([loadOutline(), loadKhets()]);
}

function drawMap(L, el, rows, { rings = null, khets = null, onKhetClick = null, onProvince = null, khet = null } = {}) {
  const map = L.map(el, {
    zoomControl: false, zoomAnimation: false, zoomSnap: 0.25, scrollWheelZoom: false,
    maxBounds: MAX_BOUNDS, maxBoundsViscosity: 1,
  });
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer(`${ESRI}Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`, { attribution: ATTRIBUTION, maxZoom: 16 }).addTo(map);
  L.tileLayer(`${ESRI}Elevation/World_Hillshade_Dark/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 16, opacity: 0.55 }).addTo(map);
  // the credits stay readable but out of the Tab order (a keyboard user would cross them on every visit)
  // (layers join the map, and write their credits, once it has a view: hence whenReady)
  map.whenReady?.(() => { for (const a of map.attributionControl?.getContainer?.()?.querySelectorAll?.('a') ?? []) a.tabIndex = -1; });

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
      map.createPane('provHit').style.zIndex = 395;
      for (const k of khets.khets) {
        const p = L.polygon(k.rings, { pane: 'khetHit', stroke: false, fillColor: '#82ece4', fillOpacity: 0, className: 'kh-hit' }).addTo(map);
        p.bindTooltip(khetTipHtml(k.code), { sticky: true, direction: 'top', className: 'kh-tip', opacity: 1 });
        p.on('mouseover', () => { if (selected !== k.code) p.setStyle({ fillOpacity: 0.07 }); });
        p.on('mouseout', () => p.setStyle({ fillOpacity: 0 }));
        // inside the selected khet clicks belong to its provinces; a thin gap between their outlines must not clear the khet
        p.on('click', () => { if (selected === k.code && provHits.length) return; onKhetClick(k.code); });
        // the khet bars and the summary table are the keyboard path to a khet; these shapes stay out of the tab order
        const el = p.getElement?.();
        if (typeof el?.setAttribute === 'function') { el.setAttribute('tabindex', '-1'); el.setAttribute('aria-label', `เขต ${k.code}`); }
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

  const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
  let markers = [];
  let curKhet = null;
  // pins answer the pointer only where pinsLive says so, and only inside the picked khet
  function updatePins() {
    const live = pinsLive({ khetPick: !!onKhetClick, khet: curKhet, zoom: map.getZoom(), homeZoom: home?.zoom ?? map.getZoom() });
    for (const { m, khet: k } of markers) m.getElement().style.pointerEvents = live && (!curKhet || k === curKhet) ? '' : 'none';
    if (!live) map.closePopup?.();
  }
  map.on('zoomend', updatePins);
  function drawRows(rs) {
    for (const { m } of markers) m.remove();
    markers = [];
    for (const r of rs) {
      if (r.lat == null || r.lng == null) continue;
      const color = COLORS[rowGroup(r)] ?? COLORS.unknown;
      const m = L.circleMarker([r.lat, r.lng], { radius: 6, color: '#0b0f1e', weight: 2, fillColor: color, fillOpacity: 1, className: 'th-pin' })
        .bindPopup(popupHtml(r), { className: 'mp-popup' })
        .addTo(map);
      if (canHover) {
        // pointing at a pin shows its card; it stays open so the pointer can move onto it and click through
        m.on('mouseover', () => {
          if (m.getElement().style.pointerEvents === 'none') return;
          const pop = m.getPopup();
          if (pop.isOpen?.()) return;
          pop.options.autoPan = false; // no map jump under a passing pointer
          m.openPopup();
          pop.options.autoPan = true;
        });
      }
      m.getElement().style.color = color;
      markers.push({ m, khet: r.khet ?? NO_KHET });
    }
    updatePins();
  }
  // dim the pins outside the khet; returns the positions of the ones left lit
  function dimRows(khet) {
    const sel = [];
    for (const { m, khet: k } of markers) {
      const on = !khet || k === khet;
      m.setStyle({ fillOpacity: on ? 1 : 0.1, opacity: on ? 1 : 0.15 });
      m.getElement().classList.toggle('th-pin', on);
      if (on) sel.push(m.getLatLng());
    }
    return sel;
  }
  drawRows(rows);

  let ro = null;
  let lastW = 0;
  let lastH = 0;
  // A khet given at start (a shared link) is applied once the container size has settled: the page
  // resizes the map a few times while it lays out, and each resize cancels a flight already under way.
  let pending = khet || null;
  let settle = 0;
  const applyPending = () => { if (pending) { const k = pending; pending = null; focusKhet(k); } };
  const schedulePending = () => { if (!pending) return; clearTimeout(settle); settle = setTimeout(applyPending, 200); };
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      if (el.clientWidth === lastW && el.clientHeight === lastH) { schedulePending(); return; }
      lastW = el.clientWidth; lastH = el.clientHeight;
      const refit = shouldRefit({
        focused, home, zoom: map.getZoom(), centerDistM: home ? map.getCenter().distanceTo(home.center) : Infinity,
      });
      map.invalidateSize();
      if (refit) fit();
      clip();
      schedulePending();
    });
    ro.observe(el);
  }

  // provinces of the selected khet become clickable: click zooms in, clicking it again zooms back out
  let provHits = [];
  let provSel = null;
  function setProvinces(khet) {
    for (const { p } of provHits) p.remove();
    provHits = [];
    provSel = null;
    if (!khet || !onKhetClick) return;
    for (const pv of khets?.provs ?? []) {
      if (pv.khet !== khet || !pv.rings?.length) continue;
      const p = L.polygon(pv.rings, { pane: 'provHit', stroke: false, fillColor: '#82ece4', fillOpacity: 0, className: 'pv-hit' }).addTo(map);
      p.bindTooltip(provTipHtml(pv.name), { sticky: true, direction: 'top', className: 'kh-tip', opacity: 1 });
      p.on('mouseover', () => { if (provSel !== pv.name) p.setStyle({ fillOpacity: 0.06 }); });
      p.on('mouseout', () => p.setStyle({ fillOpacity: provSel === pv.name ? 0.1 : 0 }));
      p.on('click', () => pickProvince(pv.name));
      provHits.push({ name: pv.name, p });
    }
  }
  function pickProvince(name) {
    const hit = provHits.find((h) => h.name === name);
    if (!hit) return;
    provSel = provSel === name ? null : name;
    for (const h of provHits) h.p.setStyle({ fillOpacity: h.name === provSel ? 0.1 : 0 });
    if (provSel) {
      focused = true;
      map.flyToBounds(hit.p.getBounds(), { padding: [30, 30], maxZoom: 11, duration: 0.8 });
    } else {
      flyToKhet(curKhet);
    }
    onProvince?.(provSel);
  }
  function flyToKhet(khet) {
    const sel = markers.filter((x) => x.khet === khet && x.m.getElement().classList.contains('th-pin')).map((x) => x.m.getLatLng());
    const layer = khetLayers.find((k) => k.code === khet);
    focused = true;
    if (sel.length) map.flyToBounds(sel, { padding: [50, 50], maxZoom: 9.5, duration: 0.9 });
    else if (layer) map.flyToBounds(layer.poly.getBounds(), { padding: [30, 30], duration: 0.9 });
    else focused = false;
  }

  function focusKhet(khet) {
    focused = false;
    curKhet = khet || null;
    highlightKhet(khet);
    setProvinces(curKhet);
    const sel = dimRows(khet);
    updatePins();
    if (khet && (sel.length || khetLayers.some((k) => k.code === khet))) {
      flyToKhet(khet);
    } else {
      map.once('moveend', () => { snap(); updatePins(); });
      map.flyToBounds(TH_BOUNDS, { padding: [4, 4], duration: 0.9 });
    }
  }

  // new rows (e.g. another year) keep the current view; only the pins and counts change
  function setRows(rs, khet) {
    drawRows(rs);
    dimRows(khet);
  }

  function destroy() {
    clearTimeout(settle);
    ro?.disconnect();
    map.remove();
  }

  if (!ro) applyPending();

  return {
    focusKhet(k) { pending = null; focusKhet(k); },
    setRows, destroy,
  };
}
