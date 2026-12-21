import test from 'node:test';
import assert from 'node:assert/strict';
import { plain } from './plain.mjs';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash, buildHash, nextFilters, overviewFilters } from '../assets/js/filters.js';
import { revenueByMoney, countByGroup } from '../assets/js/rules.js';
import { baht } from '../assets/js/format.js';
import { regions, render, scopeRows, mapRows } from '../assets/js/views/overview.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const K = 'กฟฟ.สวรรคโลก';

test('picking a year keeps the khet and the search text (bug: search was lost)', () => {
  const f = parseHash('#/?khet=' + encodeURIComponent(K) + '&q=' + encodeURIComponent('ซ้ำ')).filters;
  const after = nextFilters(f, { year: '2025' });
  assert.deepEqual(after, { khet: K, q: 'ซ้ำ', year: '2025' });
  assert.deepEqual(parseHash(buildHash('overview', after)).filters, after);
});

test('typing a search updates the year chip links', () => {
  const before = regions(state, {});
  const after = regions(state, nextFilters({}, { q: 'ตาก' }));
  assert.notEqual(after.years, before.years);
  for (const m of after.years.matchAll(/href="([^"]+)"/g)) assert.equal(parseHash(m[1].replaceAll('&amp;', '&')).filters.q, 'ตาก');
});

test('khet and status toggle off when picked again; blank search and "all years" clear', () => {
  let f = nextFilters({}, { khet: K });
  assert.equal(f.khet, K);
  assert.deepEqual(nextFilters(f, { khet: K }), {});
  f = nextFilters({ group: 'done' }, { group: 'pending' });
  assert.equal(f.group, 'pending');
  assert.deepEqual(nextFilters(f, { group: 'pending' }), {});
  assert.deepEqual(nextFilters({ q: 'x', year: '2026' }, { q: '   ' }), { year: '2026' });
  assert.deepEqual(nextFilters({ q: 'x', year: '2026' }, { year: '' }), { q: 'x' });
  assert.deepEqual(overviewFilters({ khet: '', pea: 'p', year: '2026' }), { year: '2026' });
});

test('search and status change the job list only; khet changes the totals', () => {
  const base = regions(state, {});
  const q = regions(state, { q: 'ตาก' });
  assert.equal(q.side, base.side);
  assert.equal(q.status, base.status);
  assert.equal(q.due, base.due);
  assert.notEqual(q.jobs, base.jobs);
  const k = regions(state, { khet: K });
  assert.notEqual(k.side, base.side);
  assert.notEqual(k.maptag, base.maptag);
});

test('region numbers agree with the money and status rules on the same scope', () => {
  const f = { khet: K, year: '2025' };
  const r = regions(state, f);
  const scoped = scopeRows(rows, f);
  assert.ok(r.side.includes(`>${baht(Math.round(revenueByMoney(scoped).collected))}<`));
  const c = countByGroup(scoped);
  for (const g of ['pending', 'collecting', 'done']) assert.ok(plain(r.status).includes(`>${c[g]}</b>`), g);
});

test('render paints the same regions mount starts from', () => {
  const f = { khet: K, q: 'ซ้ำ' };
  const out = String(render(state, { view: 'overview', id: null, filters: f }));
  const r = regions(state, f);
  for (const k of ['years', 'side', 'status', 'due', 'jobs', 'maptag']) assert.ok(out.includes(r[k]), k);
});

test('year chips carry the year for in-place switching', () => {
  const y = regions(state, {}).years;
  assert.match(y, /data-year=""[^>]*>ทั้งหมด</);
  assert.match(y, /data-year="2026"[^>]*>2569</);
});

test('map pins are the job list: year + status + search, khet left to the map to dim', () => {
  const f = { khet: K, group: 'done', q: 'ซ้ำ', year: '2025' };
  const pins = mapRows(rows, f);
  assert.ok(pins.every((r) => r.status.startsWith('ชำระครบ')));
  assert.ok(pins.every((r) => `${r.branchName} ${r.branchCode} ${r.responsiblePea}`.includes('ซ้ำ')));
  assert.deepEqual(mapRows(rows, {}).length, rows.length);
  assert.ok(mapRows(rows, { group: 'pending' }).length < rows.length);
});

test('map tag names the province zoomed into', () => {
  assert.match(regions(state, { khet: K }, 'สุโขทัย').maptag, new RegExp(`<b>${K.replace('.', '\\.')}</b> › <b>สุโขทัย</b>`));
  assert.doesNotMatch(regions(state, { khet: K }).maptag, /›/);
});
