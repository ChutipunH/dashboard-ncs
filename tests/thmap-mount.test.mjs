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

test('map: hover tips count jobs per khet', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  mountThaiMap(el(), { rows: ROWS, L, loadGeo: g.load, onKhetClick() {} });
  g.resolve(); await tick();
  const tips = L.maps[0].of('polygon').filter((p) => p.opts.className === 'kh-hit').map((p) => p.tooltip);
  assert.match(tips[0], /กฟน\.1<\/b> · งาน 2/);
  assert.match(tips[1], /กฟต\.2<\/b> · งาน 1/);
});

test('map: setRows swaps pins and counts without moving the view', async () => {
  const L = fakeLeaflet(); const g = deferredGeo();
  const h = mountThaiMap(el(), { rows: ROWS, khet: 'กฟน.1', L, loadGeo: g.load, onKhetClick() {} });
  g.resolve(); await tick();
  const m = L.maps[0]; const flights = m.flights.length;
  h.setRows([pin('x', 'กฟน.1', 18.1, 99.1), pin('y', 'กฟต.2', 8.1, 99.1)]);
  assert.equal(m.of('circleMarker').length, 2);
  assert.deepEqual(lit(m), [[18.1, 99.1]]); // still filtered to กฟน.1
  assert.equal(m.flights.length, flights);
  assert.match(m.of('polygon').find((p) => p.opts.className === 'kh-hit').tooltip, /งาน 1/);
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
