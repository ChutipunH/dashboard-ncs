// A recording stand-in for the few Leaflet calls thmap makes, so map behaviour can be tested in node.
// Not a test file itself (no .test. in the name).

const classList = () => {
  const set = new Set();
  return { set, toggle(c, on) { if (on) set.add(c); else set.delete(c); }, contains: (c) => set.has(c) };
};

function layer(kind, args) {
  const l = {
    kind, args, opts: args.at(-1) ?? {}, style: {}, handlers: {}, tooltip: null, popup: null, removed: false,
    el: { style: {}, classList: classList() },
    addTo(m) { m.layers.push(l); return l; },
    remove() { l.removed = true; return l; },
    setStyle(s) { Object.assign(l.style, s); return l; },
    on(ev, fn) { (l.handlers[ev] ??= []).push(fn); return l; },
    fire(ev) { for (const fn of l.handlers[ev] ?? []) fn(); },
    bindTooltip(c) { l.tooltip = c; return l; },
    setTooltipContent(c) { l.tooltip = c; return l; },
    bindPopup(c, o = {}) { l.popup = c; l.pop = { options: { autoPan: true, ...o }, open: false, isOpen: () => l.pop.open }; return l; },
    getPopup() { return l.pop; },
    openPopup() { l.pop.open = true; l.pop.openedWithAutoPan = l.pop.options.autoPan; return l; },
    getBounds() { return { rings: l.args[0] }; },
    setLatLng(ll) { l.latlng = ll; return l; },
    getLatLng() { return l.args[0]; },
    setContent(c) { l.content = c; return l; },
    getElement() { return l.el; },
  };
  return l;
}

export function fakeLeaflet() {
  const maps = [];
  const L = {
    maps,
    map(el, opts) {
      const m = {
        el, opts, layers: [], flights: [], removed: false, zoom: 6, onceHandlers: {},
        on() { return m; },
        once(ev, fn) { (m.onceHandlers[ev] ??= []).push(fn); return m; },
        getZoom: () => m.zoom,
        getCenter: () => ({ lat: 13, lng: 101, distanceTo: () => 0 }),
        setMinZoom() { return m; },
        fitBounds() { return m; },
        flyToBounds(b, o) { m.flights.push({ bounds: b, opts: o }); return m; },
        createPane: () => ({ style: {} }),
        getPane: () => ({ style: {} }),
        latLngToLayerPoint: ([x, y]) => ({ x, y }),
        invalidateSize() {},
        remove() { m.removed = true; },
        of: (kind) => m.layers.filter((l) => l.kind === kind && !l.removed),
      };
      maps.push(m);
      return m;
    },
    control: { zoom: () => ({ addTo() {} }) },
    tileLayer: () => ({ addTo() {} }),
  };
  for (const kind of ['polygon', 'polyline', 'tooltip', 'circleMarker']) L[kind] = (...args) => layer(kind, args);
  return L;
}

// a minimal khet geometry: two square khets
export const GEO = [
  [[[10, 100], [10, 101], [11, 101]]],
  {
    khets: [
      { code: 'กฟน.1', rings: [[[18, 99], [18, 100], [19, 100]]], center: [18.5, 99.5] },
      { code: 'กฟต.2', rings: [[[8, 99], [8, 100], [9, 100]]], center: [8.5, 99.5] },
    ],
    provLines: [[[18, 99], [19, 100]]],
    dividers: [[[12, 99], [12, 100]]],
    provs: [
      { name: 'เชียงใหม่', khet: 'กฟน.1', at: [18.7, 98.9], rings: [[[18.4, 98.8], [18.9, 98.8], [18.9, 99.2]]] },
      { name: 'ลำพูน', khet: 'กฟน.1', at: [18.5, 99.1], rings: [[[18.4, 99.2], [18.6, 99.2], [18.6, 99.4]]] },
      { name: 'กระบี่', khet: 'กฟต.2', at: [8.1, 98.9], rings: [[[8, 98.8], [8.2, 98.8], [8.2, 99]]] },
    ],
  },
];
