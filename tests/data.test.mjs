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
  assert.equal(e.branchCode, ''); assert.equal(e.branchName, 'สาขาไม่มีรหัส');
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

test('12a parseDate numeric string serial', () => {
  assert.equal(parseDate('46204'), '2026-07-01');
  assert.equal(parseDate('46204.5'), '2026-07-01');
  assert.equal(parseDate('1'), null);
  assert.equal(parseDate('2026'), null);
  assert.equal(parseDate('2026-04-10T00:00:00.000Z'), '2026-04-10');
});

test('12a parseCoord datetime and Thailand box', () => {
  assert.equal(parseCoord('1900-01-16T10:25:45.984Z'), 17.43456);
  assert.equal(parseCoord('1900-04-08T17:24:19.008Z'), 99.72522);
  assert.equal(parseCoord('17.5'), 17.5);
  assert.equal(parseCoord(100.2), 100.2);
  assert.equal(parseCoord('garbage'), null);
  const base = { branch_code: '9001', branch_name: 'x' };
  const [a, b, c] = normalizeRows([
    { ...base, lat: '1900-01-16T10:25:45.984Z', lng: '1900-04-08T17:24:19.008Z' },
    { ...base, lat: 50, lng: 100 },
    { ...base, lat: 15, lng: 10 },
  ]);
  assert.equal(a.lat, 17.43456);
  assert.equal(a.lng, 99.72522);
  assert.equal(b.lat, null);
  assert.equal(b.lng, 100);
  assert.equal(c.lat, 15);
  assert.equal(c.lng, null);
});

test('12a normalizeRows flags and move_in', () => {
  const base = { branch_code: '9001', branch_name: 'x' };
  const rows = normalizeRows([
    { ...base, power_on: '1', photo_uploaded: '1', move_in: '46162', responsible_pea: 'กฟส.ทดสอบ ', y1: '7750', y2: '415147.68', extra: '', total: '422897.68' },
    { ...base, power_on: '0', photo_uploaded: '', move_in: 'รอ ' },
    { ...base, power_on: '', photo_uploaded: null, move_in: null },
    { ...base, power_on: true, photo_uploaded: false },
    { ...base, power_on: ' ข้อความ ', photo_uploaded: 'ใช่' },
  ]);
  assert.equal(rows[0].powerOn, 'จ่ายไฟแล้ว');
  assert.equal(rows[0].photoUploaded, 'อัปโหลดแล้ว');
  assert.equal(rows[0].moveIn, '2026-05-20');
  assert.equal(rows[0].responsiblePea, 'กฟส.ทดสอบ');
  assert.equal(rows[0].amounts.y1, 7750);
  assert.equal(rows[0].amounts.y2, 415147.68);
  assert.equal(rows[0].amounts.extra, 0);
  assert.equal(rows[0].total, 422897.68);
  assert.equal(rows[1].powerOn, 'ยังไม่จ่ายไฟ');
  assert.equal(rows[1].photoUploaded, 'ยังไม่อัปโหลด');
  assert.equal(rows[1].moveIn, 'รอ');
  assert.equal(rows[2].powerOn, 'ยังไม่จ่ายไฟ');
  assert.equal(rows[2].photoUploaded, 'ยังไม่อัปโหลด');
  assert.equal(rows[2].moveIn, null);
  assert.equal(rows[3].powerOn, 'จ่ายไฟแล้ว');
  assert.equal(rows[3].photoUploaded, 'ยังไม่อัปโหลด');
  assert.equal(rows[4].powerOn, 'ข้อความ');
  assert.equal(rows[4].photoUploaded, 'ใช่');
});

test('12b blank Excel rows are dropped', () => {
  const formulaOnly = { branch_code: null, branch_name: '  ', status: 'ไม่มีรายการเรียกเก็บ', st_y1: 'ไม่มีรายการ', total: 0, op_status: 'ปกติ', power_on: 0 };
  const rows = normalizeRows([
    { branch_code: 'T1', branch_name: 'ทดสอบ 1' },
    formulaOnly,
    { branch_code: '', branch_name: 'มีชื่อไม่มีรหัส' },
    { branch_code: 'T3', branch_name: null },
    { branch_code: 'T1', branch_name: 'ทดสอบ 1 ซ้ำ' },
  ]);
  assert.deepEqual(rows.map(r => r.id), ['T1', 'row-3', 'T3', 'T1-2']);
  assert.equal(rows[1].branchName, 'มีชื่อไม่มีรหัส');
  assert.equal(rows[2].branchName, '');
  assert.equal(normalizeRows([formulaOnly, { branch_code: 7, branch_name: ' ' }, {}]).length, 1);
});

test('12b fixture has no fully blank rows', () => {
  assert.equal(normalizeRows(fixture).length, fixture.length);
});
