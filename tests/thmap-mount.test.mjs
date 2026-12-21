import test from 'node:test';
import assert from 'node:assert/strict';
import { mountThaiMap, TH_BOUNDS } from '../assets/js/views/thmap.js';
import { fakeLeaflet, GEO } from './fake-leaflet.mjs';

const el = () => ({ isConnected: true, classList: { toggle() {} }, clientWidth: 800, clientHeight: 500 });
const pin = (id, khet, lat, lng, status = 'รอออกใบแจ้งหนี้') => ({ id, khet, lat, lng, status, total: 0, branchName: id });
const ROWS = [pin('a', 'กฟน.1', 18.5, 99.5), pin('b', 'กฟน.1', 18.6, 99.4), pin('c', 'กฟต.2', 8.5, 99.5), pin('d', null, null, null)];

// geo load the test resolves by hand
function deferredGeo() {
  let resolve;
  const p = new Promise((r) => { resolve = r; });
  return { load: () => p, resolve: () => resolve(GEO) };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const lit = (m) => m.of('circleMarker').filter((x) => x.style.fillOpacity !== 0.1).map((x) => x.args[0]);

test('map: draws pins with coordinates once the geo files arrive', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load });
  assert.equal(L.maps.length, 0);
  g.resolve(); await tick();
  assert.equal(L.maps.length, 1);
  assert.equal(L.maps[0].of('circleMarker').length, 3);
});

test('map: setKhet dims pins outside the khet and flies to the lit ones', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  const h = mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load });
  g.resolve(); await tick();
  h.setKhet('กฟต.2');
  const m = L.maps[0];
  assert.deepEqual(lit(m), [[8.5, 99.5]]);
  assert.deepEqual(m.flights.at(-1).bounds, [[8.5, 99.5]]);
  h.setKhet(null);
  assert.equal(lit(m).length, 3);
  assert.deepEqual(m.flights.at(-1).bounds, TH_BOUNDS);
  assert.equal(m.onceHandlers.moveend.length, 1); // home view is re-snapped after the flight
});

test('map: a khet chosen before the geo files arrive is applied after', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  const h = mountThaiMap(el(), { rows: ROWS, khet: 'กฟน.1', L, loadGeo: g.load });
  h.setKhet('กฟต.2');
  g.resolve(); await tick();
  assert.deepEqual(lit(L.maps[0]), [[8.5, 99.5]]);
});

test('map: clicking a khet area calls back with its code', async () => {
  const L = fakeLeaflet(); const g = deferredGeo(); const got = [];
  mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load, onKhetClick: (k) => got.push(k) });
  g.resolve(); await tick();
  const hit = L.maps[0].of('polygon').find((p) => p.opts.className === 'kh-hit' && p.tooltip.includes('กฟต.2'));
  hit.fire('click');
  assert.deepEqual(got, ['กฟต.2']);
});

test('map: hover tips over the country name the khet only', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load, onKhetClick() {} });
  g.resolve(); await tick();
  const tips = L.maps[0].of('polygon').filter((p) => p.opts.className === 'kh-hit').map((p) => p.tooltip);
  assert.deepEqual(tips, ['<b>กฟน.1</b>', '<b>กฟต.2</b>']);
});

test('map: setRows swaps pins without moving the view', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  const h = mountThaiMap(el(), { rows: ROWS, khet: 'กฟน.1', L, loadGeo: g.load, onKhetClick() {} });
  g.resolve(); await tick();
  const m = L.maps[0]; const flights = m.flights.length;
  h.setRows([pin('x', 'กฟน.1', 18.1, 99.1), pin('y', 'กฟต.2', 8.1, 99.1)]);
  assert.equal(m.of('circleMarker').length, 2);
  assert.deepEqual(lit(m), [[18.1, 99.1]]); // still filtered to กฟน.1
  assert.equal(m.flights.length, flights);
  assert.equal(m.of('circleMarker')[0].el.style.pointerEvents, '', 'new pins inside the picked khet answer the pointer');
  assert.equal(m.of('circleMarker')[1].el.style.pointerEvents, 'none');
});

test('map: destroy before the geo files arrive never creates a map', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  const h = mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load });
  h.destroy();
  g.resolve(); await tick();
  assert.equal(L.maps.length, 0);
});

test('map: destroy after drawing removes the map', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  const h = mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load });
  g.resolve(); await tick();
  h.destroy();
  assert.equal(L.maps[0].removed, true);
});

test('map: without Leaflet it does nothing and does not throw', () => {
  const h = mountThaiMap(el(), { rows: ROWS, L: undefined, loadGeo: () => { throw new Error('must not load'); } });
  h.setKhet('กฟน.1'); h.setRows([]); h.destroy();
});

const provHits = (m) => m.of('polygon').filter((p) => p.opts.className === 'pv-hit');

test('map: provinces of the selected khet become clickable; click zooms in, again zooms back out', async () => {
  const L = fakeLeaflet(); const g = deferredGeo(); const got = [];
  const h = mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load, onKhetClick() {}, onProvince: (n) => got.push(n) });
  g.resolve(); await tick();
  const m = L.maps[0];
  assert.equal(provHits(m).length, 0); // country view: only khets are clickable
  h.setKhet('กฟน.1');
  assert.deepEqual(provHits(m).map((p) => p.tooltip.match(/<b>(.*?)<\/b>/)[1]), ['เชียงใหม่', 'ลำพูน']);
  const cm = provHits(m)[0];
  cm.fire('click');
  assert.deepEqual(m.flights.at(-1).bounds, { rings: cm.args[0] });
  assert.equal(m.flights.at(-1).opts.maxZoom, 11);
  cm.fire('click');
  assert.deepEqual(m.flights.at(-1).bounds, [[18.5, 99.5], [18.6, 99.4]]); // back to the khet's pins
  assert.deepEqual(got, ['เชียงใหม่', null]);
  h.setKhet('กฟต.2');
  assert.deepEqual(provHits(m).map((p) => p.tooltip.match(/<b>(.*?)<\/b>/)[1]), ['กระบี่']);
  h.setKhet(null);
  assert.equal(provHits(m).length, 0);
});

test('map: a khet with no visible pins flies to the khet area, not the whole country', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  const h = mountThaiMap(el(), { rows: [], L, loadGeo: g.load, onKhetClick() {} });
  g.resolve(); await tick();
  h.setKhet('กฟต.2');
  assert.deepEqual(L.maps[0].flights.at(-1).bounds, { rings: GEO[1].khets[1].rings });
});

test('map: pointing at a pin opens its card without moving the map (mouse devices only)', async () => {
  const orig = globalThis.matchMedia;
  globalThis.matchMedia = (q) => ({ matches: q.includes('hover: hover') });
  try {
    const L = fakeLeaflet(); const g = deferredGeo();
    mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load });
    g.resolve(); await tick();
    const pinA = L.maps[0].of('circleMarker')[0];
    pinA.fire('mouseover');
    assert.equal(pinA.pop.open, true);
    assert.equal(pinA.pop.openedWithAutoPan, false);
    assert.equal(pinA.pop.options.autoPan, true); // a tap/click still pans the card into view
  } finally { globalThis.matchMedia = orig; }
  const L2 = fakeLeaflet(); const g2 = deferredGeo();
  mountThaiMap(el(), { rows: ROWS, L: L2, loadGeo: g2.load });
  g2.resolve(); await tick();
  const pin = L2.maps[0].of('circleMarker')[0];
  pin.fire('mouseover');
  assert.equal(pin.pop.open, false); // touch: tap as before
});

test('map: inside the selected khet, a click that misses every province does not clear the khet', async () => {
  const L = fakeLeaflet(); const g = deferredGeo(); const got = [];
  const h = mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load, onKhetClick: (k) => got.push(k) });
  g.resolve(); await tick();
  const khetHit = (code) => L.maps[0].of('polygon').find((p) => p.opts.className === 'kh-hit' && p.tooltip.includes(code));
  h.setKhet('กฟน.1');
  khetHit('กฟน.1').fire('click');
  assert.deepEqual(got, []);
  khetHit('กฟต.2').fire('click'); // another khet still switches
  assert.deepEqual(got, ['กฟต.2']);
});

test('map: over the whole country pins stay quiet (khet name only); inside a khet its pins open their cards', async () => {
  const orig = globalThis.matchMedia;
  globalThis.matchMedia = (q) => ({ matches: q.includes('hover: hover') });
  try {
    const L = fakeLeaflet(); const g = deferredGeo();
    const h = mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load, onKhetClick() {} });
    g.resolve(); await tick();
    const m = L.maps[0];
    const [a, , c] = m.of('circleMarker');
    assert.equal(a.el.style.pointerEvents, 'none', 'country view: the pointer goes through to the khet');
    a.fire('mouseover');
    assert.equal(a.pop.open, false);
    h.setKhet('กฟน.1');
    assert.equal(a.el.style.pointerEvents, '');
    a.fire('mouseover');
    assert.equal(a.pop.open, true);
    assert.equal(c.el.style.pointerEvents, 'none', 'pins of other khets stay quiet');
    h.setKhet(null);
    assert.equal(a.el.style.pointerEvents, 'none');
  } finally { globalThis.matchMedia = orig; }
});
