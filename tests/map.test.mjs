import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash, applyFilters } from '../assets/js/filters.js';
import { esc } from '../assets/js/format.js';
import mapView, { popupHtml } from '../assets/js/views/map.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const noCoord = (rs) => rs.filter((r) => r.lat == null || r.lng == null).length;
const out = (hash, st = state) => String(mapView.render(st, parseHash(hash)));

test('map: container and no-coords count from fixture', () => {
  const o = out('#/map');
  assert.match(o, /id="map"/);
  const n = noCoord(rows);
  assert.ok(n > 0, 'fixture should have rows without coords');
  assert.ok(o.includes(`ไม่มีพิกัด ${n} สาขา`));
});

test('map: count changes under khet filter', () => {
  const row = rows.find((r) => r.khet && noCoord(applyFilters(rows, { khet: r.khet }, state.today)) !== noCoord(rows));
  assert.ok(row, 'fixture needs a khet whose no-coords count differs from the total');
  const khet = row.khet;
  const n = noCoord(applyFilters(rows, { khet }, state.today));
  const o = out('#/map?khet=' + encodeURIComponent(khet));
  if (n > 0) assert.ok(o.includes(`ไม่มีพิกัด ${n} สาขา`));
  else assert.doesNotMatch(o, /ไม่มีพิกัด/);
  assert.ok(!o.includes(`ไม่มีพิกัด ${noCoord(rows)} สาขา`));
});

test('map: no-coords line hidden when 0', () => {
  const withCoords = { ...state, rows: rows.filter((r) => r.lat != null && r.lng != null) };
  assert.ok(withCoords.rows.length > 0);
  const o = out('#/map', withCoords);
  assert.doesNotMatch(o, /ไม่มีพิกัด/);
  assert.match(o, /id="map"/);
});

test('map: empty state with clear link', () => {
  const o = out('#/map?q=ไม่มีจริง');
  assert.match(o, /ไม่พบงาน/);
  assert.ok(o.includes(`href="${esc('#/map')}"`));
  assert.doesNotMatch(o, /id="map"/);
});

test('map: chips reflect route filters', () => {
  const row = rows.find((r) => r.khet);
  assert.ok(row, 'fixture needs a row with khet');
  const khet = row.khet;
  const o = out('#/map?group=pending&khet=' + encodeURIComponent(khet));
  assert.match(o, new RegExp(`<option value="${esc(khet)}" selected`));
  assert.match(o, /<option value="pending" selected/);
  assert.match(out('#/map?range=custom&from=2026-01-01'), /type="date"/);
  assert.ok(!/NaN|undefined/.test(o));
});

test('map: popup escapes XSS fixture row', () => {
  const r = rows.find((x) => x.id === 'xss' || /<script/.test(x.branchName));
  assert.ok(r, 'fixture needs the xss row');
  const p = popupHtml(r);
  assert.ok(p.includes('&lt;'));
  assert.doesNotMatch(p, /<script/);
  assert.ok(p.includes(`href="#/job/${encodeURIComponent(r.id)}"`));
});

import { shouldRefit } from '../assets/js/views/thmap.js';
test('thmap: resize refits only while the view is untouched', () => {
  const home = { zoom: 5.5 };
  assert.equal(shouldRefit({ focused: false, home, zoom: 5.5, centerDistM: 0 }), true);
  assert.equal(shouldRefit({ focused: true, home, zoom: 5.5, centerDistM: 0 }), false);
  assert.equal(shouldRefit({ focused: false, home, zoom: 7, centerDistM: 0 }), false);
  assert.equal(shouldRefit({ focused: false, home, zoom: 5.5, centerDistM: 90000 }), false);
  assert.equal(shouldRefit({ focused: false, home: null, zoom: 5.5, centerDistM: 0 }), false);
});

test('map: year chips inside the map frame, no year select in chip row', () => {
  const o = out('#/map?year=2026');
  const frame = o.slice(o.indexOf('class="mp-wrap'));
  assert.match(frame, /ปีงาน/);
  assert.match(frame, /class="chip on"[^>]*>2569</);
  assert.doesNotMatch(o, /data-f="year"/);
});

test('map: zero-item state still offers year chips and clear link', () => {
  const o = out('#/map?year=2000');
  assert.match(o, /ไม่พบงาน/);
  assert.doesNotMatch(o, /id="map"/);
  assert.match(o, /ปีงาน/);
  assert.match(o, /href="#\/map"[^>]*>ทั้งหมด</);
  assert.match(o, /ล้างตัวกรอง/);
});
