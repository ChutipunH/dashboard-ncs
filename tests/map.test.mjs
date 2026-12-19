import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash, applyFilters } from '../assets/js/filters.js';
import { esc } from '../assets/js/format.js';
import mapView from '../assets/js/views/map.js';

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
  const khet = rows.find((r) => r.khet && noCoord(applyFilters(rows, { khet: r.khet }, state.today)) !== noCoord(rows)).khet;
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
  const khet = rows.find((r) => r.khet).khet;
  const o = out('#/map?group=pending&khet=' + encodeURIComponent(khet));
  assert.match(o, new RegExp(`<option value="${esc(khet)}" selected`));
  assert.match(o, /<option value="pending" selected/);
  assert.match(out('#/map?range=custom&from=2026-01-01'), /type="date"/);
  assert.ok(!/NaN|undefined/.test(o));
});
