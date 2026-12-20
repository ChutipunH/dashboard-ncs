import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import {
  statusGroup, GROUP_LABEL, itemsOf, BUCKET_LABEL, revenueByMoney,
  countByGroup, byKhet, dueInfo, upcoming, REGIONS, khetGroups,
} from '../assets/js/rules.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));

test('statusGroup', () => {
  const cases = {
    'รอออกใบแจ้งหนี้ (0/3)': 'pending', 'ไม่มีรายการเรียกเก็บ': 'pending',
    'ออกใบแจ้งหนี้แล้ว รอชำระ (2/3)': 'collecting', 'ชำระแล้ว 1/3 รายการ': 'collecting',
    'ชำระครบทุกรายการ (3/3)': 'done', 'ชำระครบทุกรายการ (4/4)': 'done',
    '  ชำระครบทุกรายการ (3/3) ': 'done', '': 'unknown', 'ยกเลิก': 'unknown',
  };
  for (const [s, g] of Object.entries(cases)) assert.equal(statusGroup(s), g, s);
  assert.deepEqual(GROUP_LABEL, { pending: 'ยังไม่ออกใบแจ้งหนี้', collecting: 'ระหว่างชำระ', done: 'ชำระครบ', unknown: 'ไม่ทราบสถานะ', cancelled: 'ยกเลิก' });
});

const stBucket = (st) => itemsOf({ st: { y1: st }, amounts: { y1: 1 } })[0].bucket;
const extra = (amount, inv, pay) => itemsOf({ amounts: { extra: amount }, inv: { extra: inv }, pay: { extra: pay } })[3];

test('buckets: Y1–Y3 follow the Excel status text', () => {
  assert.equal(stBucket('ชำระแล้ว (ออกใบเสร็จ)'), 'collected');
  assert.equal(stBucket('ออกใบแจ้งหนี้แล้ว รอชำระ'), 'awaiting');
  for (const s of ['รอออกใบแจ้งหนี้', 'รอออกใบแจ้งหนี้ค่ามิเตอร์', 'รอออกใบแจ้งหนี้ TOU']) assert.equal(stBucket(s), 'unbilled');
  assert.equal(stBucket('-'), null); assert.equal(stBucket(''), null); assert.equal(stBucket(null), null);
  // the status decides even when the pay date is missing (GLOSSARY: ช่องเงิน)
  assert.equal(itemsOf({ st: { y2: 'ชำระแล้ว' }, amounts: { y2: 500 }, pay: { y2: null } })[1].bucket, 'collected');
});

test('buckets: งานเพิ่ม follows its invoice and pay dates', () => {
  assert.equal(extra(0, null, null).bucket, null);
  assert.equal(extra(5000, '2026-07-01', '2026-07-10').bucket, 'collected');
  assert.equal(extra(5000, '2026-07-01', null).bucket, 'awaiting');
  assert.equal(extra(5000, null, null).bucket, 'unbilled');
  assert.equal(extra(5000, null, null).status, null);
});

test('itemsOf lists the four งวด in order with labels', () => {
  const its = itemsOf(rows[0]);
  assert.deepEqual(its.map((i) => i.key), ['y1', 'y2', 'y3', 'extra']);
  assert.deepEqual(its.map((i) => i.label), ['รายได้ค่าธรรมเนียมขอใช้ไฟฟ้า (คำร้อง Y1)', 'ค่าก่อสร้างขยายเขต (คำร้อง Y2)', 'ค่า Hotline เชื่อมสาย (คำร้อง Y3)', 'งานเพิ่ม']);
  assert.deepEqual(itemsOf({}).map((i) => [i.amount, i.bucket]), [[0, null], [0, null], [0, null], [0, null]]);
  assert.deepEqual(BUCKET_LABEL, { collected: 'รับชำระแล้ว', awaiting: 'รอชำระ', unbilled: 'ยังไม่ออกใบแจ้งหนี้' });
});

test('revenueByMoney on fixture (hand-computed)', () => {
  const r = revenueByMoney(rows);
  // collected: 004 y1 5,000 + 005 all three 402,750 + 006 y1-y3 316,750 + 006 extra 25,000 (paid) = 749,500
  assert.equal(r.collected, 749500);
  // awaiting: 001 y1 7,750 + 003 y1+y2 457,750 + 004 y2 210,000 + 007 extra 18,000 (invoiced, unpaid)
  //           + dup-a/dup-b/xss y1 7,750 each = 716,750
  assert.equal(r.awaiting, 716750);
  // unbilled: 001 332,000 + 003 8,500 + 004 6,000 + 007 154,200 + 008 (3,550+90,000+12,000 extra) 105,550
  //           + dup-a 105,000 + dup-b 125,000 + xss 50,000 = 886,250
  assert.equal(r.unbilled, 886250);
  // total: sum of row totals = 2,352,500 (= 749,500 + 716,750 + 886,250)
  assert.equal(r.total, 2352500);
  assert.equal(r.mismatch, false);
});

test('countByGroup on fixture', () => {
  // pending: 002, 008, 009; collecting: 001,003,004,007,dup-a,dup-b,xss; done: 005,006; unknown: edge
  assert.deepEqual(countByGroup(rows), { pending: 3, collecting: 7, done: 2, unknown: 1, cancelled: 0 });
});

test('byKhet on fixture', () => {
  assert.deepEqual(byKhet(rows), [
    { khet: 'กฟฟ.สวรรคโลก', pending: 0, collecting: 4, done: 2, unknown: 0, count: 6 },
    { khet: 'กฟฟ.ตาก', pending: 1, collecting: 1, done: 0, unknown: 0, count: 2 },
    { khet: 'กฟฟ.พิษณุโลก', pending: 1, collecting: 1, done: 0, unknown: 0, count: 2 },
    { khet: 'กฟฟ.ศรีสัชนาลัย', pending: 1, collecting: 1, done: 0, unknown: 0, count: 2 },
    { khet: 'ไม่ระบุเขต', pending: 0, collecting: 0, done: 0, unknown: 1, count: 1 },
  ]);
});

test('dueInfo', () => {
  assert.equal(dueInfo({ targetDate: '2026-12-17', actualCompletionDate: null }, '2026-12-19').kind, 'overdue');
  assert.equal(dueInfo({ targetDate: '2026-12-17', actualCompletionDate: null }, '2026-12-19').days, -2);
  assert.equal(dueInfo({ targetDate: '2027-01-02', actualCompletionDate: null }, '2026-12-19').kind, 'soon');
  assert.equal(dueInfo({ targetDate: '2027-01-02', actualCompletionDate: null }, '2026-12-19').days, 14);
  assert.equal(dueInfo({ targetDate: '2027-01-03', actualCompletionDate: null }, '2026-12-19').kind, null);
  assert.equal(dueInfo({ targetDate: '2026-12-19', actualCompletionDate: null }, '2026-12-19').kind, 'soon');
  assert.equal(dueInfo({ targetDate: '2026-12-01', actualCompletionDate: '2026-12-05' }, '2026-12-19').kind, null);
  assert.deepEqual(dueInfo({ targetDate: null, actualCompletionDate: null }, '2026-12-19'), { kind: null, days: null });
});

test('upcoming on fixture', () => {
  // today 2026-12-19: 001 overdue (-9); soon: 006 (6 d), 002 (9 d), dup-a (11 d)
  const refs = upcoming(rows, '2026-12-19').map((r) => r.ref);
  assert.deepEqual(refs, ['CJ-TEST-2569-001', 'CJ-TEST-2569-006', 'CJ-TEST-2569-002', 'dup-a']);
  assert.equal(upcoming(rows, '2026-12-19', 2).length, 2);
});

test('khetGroups from fixture', () => {
  const g = khetGroups(rows);
  assert.ok(g.length >= 4);
  assert.deepEqual(g.slice(0, 4).map((x) => x.prefix), REGIONS.map((r) => r[0]));
  assert.deepEqual(g.slice(0, 4).map((x) => x.prefix), ['กฟน.', 'กฟฉ.', 'กฟก.', 'กฟต.']);
  for (const x of g.slice(0, 4)) {
    assert.equal(x.cols.length, 3);
    assert.deepEqual(x.cols.map((c) => c.short), ['1', '2', '3']);
  }
  const total = g.reduce((s, x) => s + x.cols.reduce((a, c) => a + c.count, 0), 0);
  assert.equal(total, rows.length);
});

test('khetGroups other group', () => {
  const g = khetGroups([{ khet: 'กฟต.2', status: 'x' }, { khet: 'กฟต.2', status: 'x' }, { khet: null, status: 'x' }]);
  assert.equal(g[3].cols[1].khet, 'กฟต.2');
  assert.equal(g[3].cols[1].count, 2);
  assert.equal(g.length, 5);
  assert.equal(g[4].prefix, 'อื่น ๆ');
  assert.equal(g[4].cols[0].khet, 'ไม่ระบุเขต');
  assert.equal(g[4].cols[0].short, 'ไม่ระบุเขต');
  assert.equal(g[4].cols[0].count, 1);
});

test('khetGroups empty', () => {
  const g = khetGroups([]);
  assert.equal(g.length, 4);
  assert.ok(g.every((x) => x.cols.every((c) => c.count === 0 && c.pending === 0)));
});

import { hasRef } from '../assets/js/rules.js';
test('hasRef', () => {
  assert.equal(hasRef({ ref: 'CJ-LAWP-1-LT-2 ครั้งที่ 1' }), true);
  assert.equal(hasRef({ ref: 'E-Mail ครั้งที่3' }), true);
  for (const ref of ['รอหนังสือ', ' รอหนังสือ ', '', '  ', null, undefined]) assert.equal(hasRef({ ref }), false, String(ref));
});

test('khet taxonomy: one rule for ภาค, อื่น ๆ and ไม่ระบุเขต everywhere', async () => {
  const { regionOf, KHETS, OTHER } = await import('../assets/js/rules.js');
  const { growthSeries } = await import('../assets/js/growth.js');
  assert.equal(KHETS.length, 12);
  assert.equal(regionOf('กฟน.1'), 'กฟน.'); assert.equal(regionOf('กฟต.3'), 'กฟต.');
  for (const k of ['กฟน.4', 'กฟต 2', 'กฟฉ.10', '', null, undefined]) assert.equal(regionOf(k), OTHER, String(k));

  const mk = (khet) => ({ khet, status: 'รอออกใบแจ้งหนี้', startDate: '2026-11-01' });
  const rs = ['กฟน.1', 'กฟน.1', 'กฟต.3', 'กฟน.4', 'กฟต 2', null].map(mk);
  const g = khetGroups(rs);
  const col = (k) => g.flatMap((x) => x.cols).find((c) => c.khet === k);
  assert.equal(col('กฟน.1').count, 2);
  assert.equal(col('กฟต.3').count, 1);
  const others = g.find((x) => x.prefix === OTHER).cols.map((c) => c.khet).sort();
  assert.deepEqual(others, ['กฟต 2', 'กฟน.4', 'ไม่ระบุเขต'].sort());

  // the growth chart files the same rows the same way: 3 of them land in อื่น ๆ
  const s = growthSeries(rs, 'count', '2026-11-20');
  assert.deepEqual(s.byRegion['กฟน.'], [2]);
  assert.deepEqual(s.byRegion['กฟต.'], [1]);
  assert.deepEqual(s.byRegion[OTHER], [3]);
});
