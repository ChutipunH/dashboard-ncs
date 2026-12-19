import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDate, parseAmount, parseCoord, normalizeRows, todayBangkok, isStale } from '../assets/js/data.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8'));

test('parseDate', () => {
  assert.equal(parseDate('2026-07-01T00:00:00Z'), '2026-07-01');
  assert.equal(parseDate('2026-07-01T00:00:00.000Z'), '2026-07-01');
  assert.equal(parseDate('2026-07-01'), '2026-07-01');
  assert.equal(parseDate('10/4/2026'), '2026-04-10');
  assert.equal(parseDate('10/4/2569'), '2026-04-10');
  assert.equal(parseDate(46204), '2026-07-01');
  for (const v of [null, undefined, '', '-', 'abc']) assert.equal(parseDate(v), null);
});

test('parseAmount', () => {
  assert.equal(parseAmount('513,400.00'), 513400);
  assert.equal(parseAmount(447409.46), 447409.46);
  for (const v of ['-', '', null, undefined, 'abc', NaN]) assert.equal(parseAmount(v), 0);
});

test('parseCoord', () => {
  assert.equal(parseCoord(''), null);
  assert.equal(parseCoord('17.43456'), 17.43456);
  assert.equal(parseCoord(17.5), 17.5);
  assert.equal(parseCoord(0), null);
  assert.equal(parseCoord(null), null);
  assert.equal(parseCoord('abc'), null);
});

test('todayBangkok', () => {
  assert.equal(todayBangkok(Date.parse('2026-12-18T18:30:00Z')), '2026-12-19');
  assert.equal(todayBangkok(Date.parse('2026-12-18T16:59:00Z')), '2026-12-18');
});

test('isStale', () => {
  assert.equal(isStale('2026-12-19T07:00:00Z', Date.parse('2026-12-19T08:00:01Z')), true);
  assert.equal(isStale('2026-12-19T07:00:00Z', Date.parse('2026-12-19T08:00:00Z')), false);
  assert.equal(isStale('2026-12-19T07:00:00Z', Date.parse('2026-12-19T07:59:00Z')), false);
  assert.equal(isStale('nonsense', Date.parse('2026-12-19T07:59:00Z')), true);
  assert.equal(isStale('2026-12-19T07:00:00Z', Date.parse('2026-12-19T07:20:00Z'), 10), true);
});

test('normalizeRows', () => {
  const rows = normalizeRows(fixture);
  assert.equal(rows.length, fixture.length);
  assert.deepEqual(rows.filter(r => r.ref?.startsWith('dup')).map(r => r.id), ['B-DUP', 'B-DUP-2']);
  const e = rows.find(r => r.ref === 'edge');
  assert.equal(e.total, 0); assert.equal(e.lat, null); assert.equal(e.lng, null);
  assert.equal(e.status, ''); assert.equal(e.st.y1, '');
  assert.equal(e.branchCode, ''); assert.equal(e.branchName, '');
  assert.equal(e.targetDate, null); assert.equal(e.inv.y1, null);
  assert.deepEqual(e.amounts, { y1: 0, y2: 0, y3: 0, extra: 0 });
  assert.match(e.id, /^row-\d+$/);
  assert.equal(e.id, `row-${rows.indexOf(e) + 1}`);
  const a = rows[0];
  assert.equal(a.id, 'B001'); assert.equal(a.branchCode, 'B001');
  assert.equal(a.startDate, '2026-03-01'); assert.equal(a.amounts.y2, 320000);
  assert.equal(a.total, 339750); assert.equal(a.responsiblePea, 'กฟส.สวรรคโลก');
  assert.equal(a.opStatus, 'กำลังก่อสร้าง');
  for (const r of rows) assert.ok(!JSON.stringify(r).includes('NaN'));
});
