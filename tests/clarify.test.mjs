// Figures that say what they count: due list, revenue note, same-days month comparison.
import test from 'node:test';
import assert from 'node:assert/strict';
import { plain } from './plain.mjs';
import { dueBoard } from '../assets/js/rules.js';
import { dueTpl, revNote } from '../assets/js/views/overview.js';
import { growthSeries, growthCompare } from '../assets/js/growth.js';
import { growthTpl } from '../assets/js/views/growth.js';

const T = '2026-12-20';
let n = 0;
const job = (targetDate, o = {}) => ({ id: `j${++n}`, branchName: `สาขา ${n}`, khet: 'กฟก.2', responsiblePea: 'กฟส.ทดสอบ',
  targetDate, actualCompletionDate: null, status: '', ...o });
const over = (d) => job(`2026-12-${String(20 - d).padStart(2, '0')}`);
const soon = (d) => job(`2026-12-${String(20 + d).padStart(2, '0')}`);

test('dueBoard keeps places for soon jobs when overdue ones would fill the list', () => {
  const rows = [over(1), over(2), over(3), over(4), over(5), over(6), over(7), soon(3), soon(9)];
  const b = dueBoard(rows, T);
  assert.equal(b.overdue, 7); assert.equal(b.soon, 2); assert.equal(b.total, 9);
  assert.equal(b.items.length, 5);
  assert.deepEqual(b.items.map((i) => i.kind), ['overdue', 'overdue', 'overdue', 'soon', 'soon']);
  assert.deepEqual(b.items.slice(0, 3).map((i) => i.days), [-7, -6, -5], 'most overdue first');
  assert.equal(dueBoard(rows, T, { all: true }).items.length, 9);
});

test('dueBoard fills free places from either kind', () => {
  assert.deepEqual(dueBoard([over(1), over(2), soon(1), soon(2), soon(3), soon(4), soon(5)], T).items.map((i) => i.kind),
    ['overdue', 'overdue', 'soon', 'soon', 'soon']);
  assert.deepEqual(dueBoard([over(1), over(2), over(3), over(4), over(5), over(6)], T).items.length, 5);
  assert.equal(dueBoard([], T).total, 0);
  assert.equal(dueBoard([job('2026-12-01', { actualCompletionDate: '2026-12-02' })], T).total, 0, 'finished jobs are not due');
});

test('dueTpl names the date it counts, the counts, and each job place and date', () => {
  const rows = [over(1), over(2), over(3), over(4), over(5), over(6), soon(3)];
  const out = plain(dueTpl(rows, {}, T));
  assert.match(out, /<h2 class="ov-h">กำหนดจ่ายไฟ<\/h2>/);
  assert.match(out, /เลยกำหนด 6<\/span><span class="ov-tag">ควรเร่ง 1/);
  assert.match(out, /งานที่ยังไม่เสร็จ · ควรเร่ง คืออีกไม่เกิน 14 วันถึงกำหนด/);
  assert.match(out, /<small>กฟก\.2 · กฟส\.ทดสอบ · กำหนด 23 ธ\.ค\. 69<\/small>/);
  assert.match(out, /data-dueall aria-expanded="false">ดูทั้งหมด \(7\)</);
  const open = String(dueTpl(rows, {}, T, true));
  assert.equal(open.match(/class="ov-due (over|soon)"/g).length, 7);
  assert.equal(open.match(/class="ov-due over"/g).length, 6, 'each job marked by its own level');
  assert.match(open, /aria-expanded="true">ย่อรายการ</);
  const k = String(dueTpl(rows, { khet: 'กฟก.2' }, T));
  assert.match(k, /<small>กฟส\.ทดสอบ · กำหนด/, 'no khet on the row when the page is already one khet');
  assert.doesNotMatch(String(dueTpl(rows.slice(0, 5), {}, T)), /data-dueall/, 'no toggle when everything fits');
});

test('dueTpl warns: a strip saying how many to push, red once any is past its date, nothing when none', () => {
  assert.match(plain(dueTpl([over(1), soon(3)], {}, T)), /<div class="ov-due-alert over" role="status"><svg[\s\S]*?<\/svg><b>ต้องเร่ง 2 งาน<\/b>/);
  assert.match(plain(dueTpl([soon(3)], {}, T)), /<div class="ov-due-alert soon" role="status">[\s\S]*?<b>ต้องเร่ง 1 งาน<\/b>/);
  assert.doesNotMatch(String(dueTpl([], {}, T)), /ov-due-alert/);
  assert.doesNotMatch(String(dueTpl([soon(3)], {}, T)), /ov-due-sum/, 'one kind alone: the strip says it');
});

test('revNote explains the gap only when there is unbilled money', () => {
  assert.equal(String(revNote({ unbilled: 0 })), '<p class="ov-revnote">นับเฉพาะงานที่มีหนังสืออ้างอิง ไม่รวมงานยกเลิก</p>');
  assert.match(String(revNote({ unbilled: 15500.4 })), /รวมเงินที่ยังไม่ออกใบแจ้งหนี้ ฿15,500<br>/);
});

const paid = (pay, amount) => ({ startDate: pay, khet: 'กฟก.2', amounts: { y1: amount, y2: 0, y3: 0, extra: 0 },
  pay: { y1: pay, y2: null, y3: null, extra: null }, st: { y1: 'ชำระแล้ว', y2: '', y3: '' } });

test('a running month is compared with the same days of the base month', () => {
  const rows = [paid('2026-11-05', 100), paid('2026-11-20', 50), paid('2026-11-28', 900), paid('2026-12-10', 120)];
  const s = growthSeries(rows, 'money', T);
  assert.deepEqual(s.toDay, [150, 120]); assert.equal(s.day, 20);
  const c = growthCompare(s, 1, 'prev', true);
  assert.equal(c.base, 150); assert.equal(c.diff, -30); assert.equal(c.upTo, 20);
  assert.equal(c.cumBase, 1050, 'the cumulative figure still uses the whole month');
  const full = growthCompare(s, 1, 'prev');
  assert.equal(full.base, 1050); assert.equal(full.upTo, null);
  const out = String(growthTpl(s, { metric: 'money', cmp: 'prev', split: 'region', month: null, khet: null, today: T, width: 800 }));
  assert.match(out, /เทียบกับ 1–20 พ\.ย\. 69/);
  assert.match(out, /จากสะสมถึง พ\.ย\. 69/);
  const done = String(growthTpl(s, { metric: 'money', cmp: 'prev', split: 'region', month: '2026-11', khet: null, today: T, width: 800 }));
  assert.doesNotMatch(done, /1–\d+ /, 'a finished month compares whole months');
});

test('same-days base never runs past the end of a short month', () => {
  const s = growthSeries([paid('2027-02-10', 10), paid('2027-03-02', 5)], 'money', '2027-03-31');
  assert.equal(growthCompare(s, 1, 'prev', true).upTo, 28);
});
