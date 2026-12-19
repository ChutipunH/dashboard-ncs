import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import {
  parseHash, buildHash, rangeBounds, applyFilters, sortDefault, filterOptions, jobYear, yearOptions,
} from '../assets/js/filters.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const TODAY = '2026-12-19';
const ids = (rs) => rs.map((r) => r.id);

test('hash round-trip with Thai', () => {
  const f = { khet: 'กฟฟ.สวรรคโลก', group: 'pending', range: 'quarter', q: 'แม่ & กุ' };
  assert.deepEqual(parseHash(buildHash('overview', f)), { view: 'overview', id: null, filters: f });
});

test('hash round-trip with special characters', () => {
  const f = { khet: 'a&b=c?d#e f', pea: 'x y&z', q: ' a=b&c?#d ' };
  const h = buildHash('overview', f);
  assert.ok(!h.slice(1).includes('#'));
  assert.deepEqual(parseHash(h), { view: 'overview', id: null, filters: f });
});

test('buildHash forms and ordering', () => {
  assert.equal(buildHash('overview'), '#/');
  assert.equal(buildHash('list'), '#/');
  assert.ok(buildHash('list', { khet: 'กฟต.2' }).startsWith('#/?'));
  assert.equal(buildHash('overview', { khet: 'x' }), '#/?khet=x');
  assert.equal(buildHash('detail', { khet: 'x' }, 'a b/1'), '#/job/' + encodeURIComponent('a b/1'));
  assert.equal(buildHash('overview', { q: 'z', to: '2026-02-01', from: '2026-01-01', range: 'custom', group: 'done' }),
    '#/?group=done&range=custom&from=2026-01-01&to=2026-02-01&q=z');
  assert.equal(buildHash('overview', { range: 'all', khet: '', pea: undefined }), '#/');
});

test('parseHash', () => {
  assert.deepEqual(parseHash('#/job/2299-2'), { view: 'detail', id: '2299-2', filters: {} });
  assert.deepEqual(parseHash('#/job/' + encodeURIComponent('a b/ก')), { view: 'detail', id: 'a b/ก', filters: {} });
  assert.deepEqual(parseHash('/list?group=done'), { view: 'overview', id: null, filters: { group: 'done' } });
  assert.deepEqual(parseHash('#/list?khet=กฟต.2'), { view: 'overview', id: null, filters: { khet: 'กฟต.2' } });
  assert.deepEqual(parseHash('#/map?year=2026'), { view: 'overview', id: null, filters: { year: '2026' } });
  for (const h of ['', '#', '#/', '#/zzz', undefined]) assert.equal(parseHash(h).view, 'overview');
  assert.deepEqual(parseHash('#/?khet=x'), { view: 'overview', id: null, filters: { khet: 'x' } });
  assert.deepEqual(parseHash('#/list?group=bogus&range=nope&foo=1&khet=k'),
    { view: 'overview', id: null, filters: { khet: 'k' } });
});

test('rangeBounds', () => {
  assert.deepEqual(rangeBounds('quarter', '2026-12-19'), { from: '2026-10-01', to: '2026-12-31' });
  assert.deepEqual(rangeBounds('quarter', '2026-02-10'), { from: '2026-01-01', to: '2026-03-31' });
  assert.deepEqual(rangeBounds('quarter', '2026-05-10'), { from: '2026-04-01', to: '2026-06-30' });
  assert.deepEqual(rangeBounds('year', '2026-12-19'), { from: '2026-01-01', to: '2026-12-31' });
  assert.deepEqual(rangeBounds('month', '2026-02-10'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(rangeBounds('month', '2028-02-10'), { from: '2028-02-01', to: '2028-02-29' });
  assert.deepEqual(rangeBounds('month', '2026-04-10'), { from: '2026-04-01', to: '2026-04-30' });
  assert.deepEqual(rangeBounds('all', '2026-12-19'), { from: null, to: null });
  assert.deepEqual(rangeBounds('custom', TODAY, '2026-01-01'), { from: '2026-01-01', to: null });
  assert.deepEqual(rangeBounds('custom', TODAY, undefined, '2026-03-01'), { from: null, to: '2026-03-01' });
});

test('applyFilters single dimensions', () => {
  assert.equal(applyFilters(rows, {}, TODAY).length, rows.length);
  assert.deepEqual(ids(applyFilters(rows, { khet: 'กฟฟ.ตาก' }, TODAY)), ['B003', 'B008']);
  assert.deepEqual(ids(applyFilters(rows, { khet: 'ไม่ระบุเขต' }, TODAY)), ['row-13']);
  assert.deepEqual(ids(applyFilters(rows, { group: 'unknown' }, TODAY)), ['row-13']);
  assert.deepEqual(ids(applyFilters(rows, { group: 'done' }, TODAY)), ['B005', 'B006']);
  assert.deepEqual(ids(applyFilters(rows, { pea: 'กฟจ.ตาก' }, TODAY)), ['B003', 'B008']);
  assert.deepEqual(ids(applyFilters(rows, { q: '  B-xss ' }, TODAY)), ['B-XSS']);
  assert.deepEqual(ids(applyFilters(rows, { q: 'ซ้ำ' }, TODAY)), ['B-DUP', 'B-DUP-2']);
  assert.equal(applyFilters(rows, { q: '   ' }, TODAY).length, rows.length);
});

test('applyFilters range uses startDate and drops null start', () => {
  const r = applyFilters(rows, { range: 'month' }, '2026-03-20');
  assert.deepEqual(ids(r), ['B001', 'B-XSS']);
  const y = applyFilters(rows, { range: 'year' }, TODAY);
  assert.ok(!ids(y).includes('row-13'));
  assert.ok(!ids(y).includes('B004'));
  assert.deepEqual(ids(applyFilters(rows, { range: 'custom', from: '2026-05-01' }, TODAY)), ['B008', 'B009']);
  assert.deepEqual(ids(applyFilters(rows, { range: 'custom', to: '2025-11-20' }, TODAY)), ['B004', 'B005']);
  assert.equal(applyFilters(rows, { range: 'all' }, TODAY).length, rows.length);
});

test('applyFilters combined (AND)', () => {
  assert.deepEqual(ids(applyFilters(rows, { khet: 'กฟฟ.สวรรคโลก', group: 'done' }, TODAY)), ['B005', 'B006']);
  assert.deepEqual(ids(applyFilters(rows, { khet: 'กฟฟ.สวรรคโลก', group: 'done', range: 'custom', from: '2025-11-01' }, TODAY)), ['B006']);
  assert.deepEqual(ids(applyFilters(rows, { khet: 'กฟฟ.สวรรคโลก', group: 'collecting', q: 'ซ้ำ ก' }, TODAY)), ['B-DUP']);
});

test('sortDefault', () => {
  const copy = rows.slice();
  const s = sortDefault(rows, TODAY);
  assert.deepEqual(rows, copy);
  assert.deepEqual(ids(s), [
    'B001', 'B006', 'B002', 'B-DUP',
    'B005', 'B-XSS', 'B004', 'B-DUP-2', 'B003', 'B007', 'B008',
    'B009', 'row-13',
  ]);
});

test('filterOptions', () => {
  const o = filterOptions(rows);
  assert.deepEqual(o.khet, ['กฟฟ.ตาก', 'กฟฟ.พิษณุโลก', 'กฟฟ.ศรีสัชนาลัย', 'กฟฟ.สวรรคโลก', 'ไม่ระบุเขต'].sort((a, b) => a.localeCompare(b, 'th')));
  assert.ok(o.khet.includes('ไม่ระบุเขต'));
  assert.deepEqual(o.pea, [...new Set(o.pea)].sort((a, b) => a.localeCompare(b, 'th')));
  assert.deepEqual(o.pea, ['กฟจ.ตาก', 'กฟจ.พิษณุโลก', 'กฟอ.ศรีสัชนาลัย', 'กฟส.สวรรคโลก'].sort((a, b) => a.localeCompare(b, 'th')));
  assert.ok(!o.pea.includes(null));
  assert.deepEqual(filterOptions(rows.filter((r) => r.khet)).khet.includes('ไม่ระบุเขต'), false);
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
  assert.deepEqual(parseHash(buildHash('list', f)), { view: 'overview', id: null, filters: f });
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
