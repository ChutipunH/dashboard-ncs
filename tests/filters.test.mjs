import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import {
  parseHash, buildHash, applyFilters, jobYear, yearOptions,
} from '../assets/js/filters.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const TODAY = '2026-12-19';
const ids = (rs) => rs.map((r) => r.id);

test('hash round-trip with Thai', () => {
  const f = { khet: 'กฟฟ.สวรรคโลก', group: 'pending', q: 'แม่ & กุ' };
  assert.deepEqual(parseHash(buildHash('overview', f)), { view: 'overview', id: null, filters: f });
});

test('hash round-trip with special characters', () => {
  const f = { khet: 'a&b=c?d#e f', q: ' a=b&c?#d ' };
  const h = buildHash('overview', f);
  assert.ok(!h.slice(1).includes('#'));
  assert.deepEqual(parseHash(h), { view: 'overview', id: null, filters: f });
});

test('buildHash forms and ordering', () => {
  assert.equal(buildHash('overview'), '#/');
  assert.equal(buildHash('overview', { khet: 'x' }), '#/?khet=x');
  assert.equal(buildHash('detail', { khet: 'x' }, 'a b/1'), '#/job/' + encodeURIComponent('a b/1'));
  assert.equal(buildHash('overview', { year: '2026', q: 'z', group: 'done', khet: 'k' }), '#/?khet=k&group=done&q=z&year=2026');
  assert.equal(buildHash('overview', { khet: '', q: undefined, pea: 'x', range: 'month' }), '#/');
});

test('parseHash', () => {
  assert.deepEqual(parseHash('#/job/2299-2'), { view: 'detail', id: '2299-2', filters: {} });
  assert.deepEqual(parseHash('#/job/' + encodeURIComponent('a b/ก')), { view: 'detail', id: 'a b/ก', filters: {} });
  for (const h of ['', '#', '#/', '#/zzz', '#/list?khet=x', undefined]) assert.equal(parseHash(h).view, 'overview');
  assert.deepEqual(parseHash('#/list?khet=x').filters, {});
  assert.deepEqual(parseHash('#/?khet=x'), { view: 'overview', id: null, filters: { khet: 'x' } });
  assert.deepEqual(parseHash('#/?group=bogus&range=month&pea=p&foo=1&khet=k'),
    { view: 'overview', id: null, filters: { khet: 'k' } });
});

test('applyFilters single dimensions', () => {
  assert.equal(applyFilters(rows, {}, TODAY).length, rows.length);
  assert.deepEqual(ids(applyFilters(rows, { khet: 'กฟฟ.ตาก' }, TODAY)), ['B003', 'B008']);
  assert.deepEqual(ids(applyFilters(rows, { khet: 'ไม่ระบุเขต' }, TODAY)), ['row-13']);
  assert.deepEqual(ids(applyFilters(rows, { group: 'unknown' }, TODAY)), ['row-13']);
  assert.deepEqual(ids(applyFilters(rows, { group: 'done' }, TODAY)), ['B005', 'B006']);
  assert.deepEqual(ids(applyFilters(rows, { q: '  B-xss ' }, TODAY)), ['B-XSS']);
  assert.deepEqual(ids(applyFilters(rows, { q: 'ซ้ำ' }, TODAY)), ['B-DUP', 'B-DUP-2']);
  assert.equal(applyFilters(rows, { q: '   ' }, TODAY).length, rows.length);
});

test('applyFilters combined (AND)', () => {
  assert.deepEqual(ids(applyFilters(rows, { khet: 'กฟฟ.สวรรคโลก', group: 'done' }, TODAY)), ['B005', 'B006']);
  assert.deepEqual(ids(applyFilters(rows, { khet: 'กฟฟ.สวรรคโลก', group: 'collecting', q: 'ซ้ำ ก' }, TODAY)), ['B-DUP']);
});

test('jobYear', () => {
  assert.equal(jobYear({ startDate: '2026-03-01', targetDate: '2025-01-01' }), 2026);
  assert.equal(jobYear({ startDate: null, targetDate: '2027-01-05' }), 2027);
  assert.equal(jobYear({ startDate: null, targetDate: null }), null);
});

test('yearOptions', () => {
  const expected = [...new Set([...rows.map(jobYear).filter((y) => y != null), 2026])].sort((a, b) => a - b);
  assert.deepEqual(yearOptions(rows, '2026-12-19'), expected);
  assert.deepEqual(yearOptions([], '2027-01-02'), [2027]);
});

test('year hash', () => {
  assert.equal(buildHash('overview', { year: '2026' }), '#/?year=2026');
  const f = { khet: 'กฟต.2', year: '2026' };
  assert.deepEqual(parseHash(buildHash('overview', f)), { view: 'overview', id: null, filters: f });
  assert.deepEqual(parseHash('#/?year=abc').filters, {});
  assert.deepEqual(parseHash('#/?year=20261').filters, {});
});

test('applyFilters year', () => {
  const out = applyFilters(rows, { year: '2026' }, TODAY);
  assert.ok(out.length > 0);
  assert.ok(out.every((r) => jobYear(r) === 2026));
  const k = out[0].khet;
  const both = applyFilters(rows, { year: '2026', khet: k }, TODAY);
  assert.deepEqual(ids(both), ids(out.filter((r) => r.khet === k)));
});

test('search also matches the responsible PEA office (ชื่อ กฟฟ.)', () => {
  assert.deepEqual(ids(applyFilters(rows, { q: 'กฟอ.ศรีสัชนาลัย' })), ids(rows.filter((r) => r.responsiblePea === 'กฟอ.ศรีสัชนาลัย')));
  assert.ok(applyFilters(rows, { q: 'ศรีสัชนาลัย' }).length >= 1);
  assert.deepEqual(applyFilters(rows, { q: 'ไม่มีจริง' }), []);
});
