import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBranches, buildColumns, barsOf, placeOf, planRows, toDay, toIso } from '../assets/js/plan.js';
import { bodyTpl, freshUi, planOf, render } from '../assets/js/views/plan.js';
import { parseHash, buildHash } from '../assets/js/filters.js';
import { thaiDate } from '../assets/js/format.js';

// The owner's acceptance data: made-up branches A–E from the prototype, unchanged.
const STEPS = ['สำรวจ', 'ออกแบบ', 'ก่อสร้าง', 'ทดสอบ', 'จ่ายไฟ'];
const ROWS = [
  ['สาขา A', 1, '2026-11-02', '2026-11-12', '2026-11-02', '2026-11-12', ''],
  ['สาขา A', 2, '2026-11-13', '2026-11-26', '2026-11-13', '2026-11-26', ''],
  ['สาขา A', 3, '2026-11-27', '2026-12-16', '2026-11-27', '2026-12-16', ''],
  ['สาขา A', 4, '2026-12-17', '2026-12-23', '2026-12-17', '2026-12-23', ''],
  ['สาขา A', 5, '2026-12-24', '2026-12-24', '2026-12-24', '2026-12-24', ''],
  ['สาขา B', 1, '2026-11-02', '2026-11-15', '2026-11-02', '2026-11-15', ''],
  ['สาขา B', 2, '2026-11-16', '2026-12-06', '2026-11-16', '2026-12-06', ''],
  ['สาขา B', 3, '2026-12-07', '2027-01-10', '2026-12-07', '', ''],
  ['สาขา B', 4, '2027-01-11', '2027-01-17', '', '', ''],
  ['สาขา B', 5, '2027-01-18', '2027-01-18', '', '', ''],
  ['สาขา C', 1, '2026-11-09', '2026-11-22', '2026-11-09', '2026-11-22', ''],
  ['สาขา C', 2, '2026-11-23', '2026-12-13', '2026-11-23', '2026-12-13', ''],
  ['สาขา C', 3, '2026-12-14', '2027-01-17', '2026-12-14', '', '2027-01-31'],
  ['สาขา C', 4, '2027-01-18', '2027-01-24', '', '', ''],
  ['สาขา C', 5, '2027-01-25', '2027-01-25', '', '', ''],
  ['สาขา D', 1, '2026-11-30', '2026-12-13', '2026-11-30', '2026-12-13', ''],
  ['สาขา D', 2, '2026-12-14', '2027-01-03', '2026-12-14', '', ''],
  ['สาขา D', 3, '2027-01-04', '2027-02-07', '', '', ''],
  ['สาขา D', 4, '2027-02-08', '2027-02-14', '', '', ''],
  ['สาขา D', 5, '2027-02-15', '2027-02-15', '', '', ''],
  ['สาขา E', 1, '2027-01-04', '2027-01-17', '', '', ''],
  ['สาขา E', 2, '2027-01-18', '2027-02-07', '', '', ''],
  ['สาขา E', 3, '2027-02-08', '2027-03-07', '', '', ''],
  ['สาขา E', 4, '2027-03-08', '2027-03-14', '', '', ''],
  ['สาขา E', 5, '2027-03-15', '2027-03-15', '', '', ''],
];
const at = (today, rows = ROWS) => buildBranches(rows, { steps: STEPS, today });

test('acceptance: power-on day and status of branches A–E on 28 ธ.ค. 69', () => {
  const { branches, warnings } = at('2026-12-28');
  assert.deepEqual(branches.map((b) => [b.name, thaiDate(toIso(b.energize)), b.label]), [
    ['สาขา A', '24 ธ.ค. 69', 'จ่ายไฟแล้ว'],
    ['สาขา B', '18 ม.ค. 70', 'ตามแผน'],
    ['สาขา C', '8 ก.พ. 70', 'ช้า 14 วัน'],
    ['สาขา D', '15 ก.พ. 70', 'ตามแผน'],
    ['สาขา E', '15 มี.ค. 70', 'ยังไม่เริ่ม'],
  ]);
  assert.equal(thaiDate(toIso(branches[2].baseline)), '25 ม.ค. 70');
  assert.deepEqual(warnings, []);
});

test('acceptance: on 20 ม.ค. 70 with the same data branch B is late, not finished', () => {
  const b = at('2027-01-20').branches[1];
  assert.equal(b.status, 'late');
  assert.equal(barsOf(b).find((x) => x.kind === 'doing').step, 3);
  assert.match(b.label, /^ช้า \d+ วัน$/);
  assert.ok(b.steps.slice(2).every((s) => s.end >= toDay('2027-01-20')));
});

test('bad or missing rows are reported, never dropped in silence', () => {
  const bad = [['X', 1, '2026-11-02', 'oops', '', '', ''], ...ROWS.slice(0, 5).map((r) => [...r])];
  bad[5][5] = '2027-05-01';
  const { branches, warnings } = at('2026-12-28', bad);
  assert.deepEqual(branches.map((b) => b.name), ['สาขา A']);
  assert.ok(warnings.some((w) => w.name === 'X' && /วันที่แผนไม่ถูกต้อง/.test(w.text)));
  assert.ok(warnings.some((w) => w.name === 'X' && /ไม่แสดงในตาราง/.test(w.text)));
  assert.ok(warnings.some((w) => w.name === 'สาขา A' && /อนาคต/.test(w.text)));
});

test('bars: one per step, coloured from the dates, never overlapping', () => {
  const { branches: [a, b] } = at('2026-12-28');
  assert.deepEqual(barsOf(a).map((x) => x.kind), ['done', 'done', 'done', 'done']);
  assert.deepEqual(barsOf(b).map((x) => [x.step, x.kind, toIso(x.from), toIso(x.to)]), [
    [1, 'done', '2026-11-02', '2026-11-16'], [2, 'done', '2026-11-16', '2026-12-07'],
    [3, 'doing', '2026-12-07', '2027-01-11'], [4, 'plan', '2027-01-11', '2027-01-18'],
  ]);
  const same = barsOf(one({ st: PAID, inv: '2026-12-22', pay: '2026-12-24' }).b);
  for (let i = 1; i < same.length; i++) assert.equal(same[i].from, same[i - 1].to);
});

test('a day is placed by its column, months of different length being equally wide', () => {
  const cols = [{ from: toDay('2027-01-01'), to: toDay('2027-01-31') }, { from: toDay('2027-02-01'), to: toDay('2027-02-28') }];
  assert.deepEqual(['2026-12-01', '2027-01-01', '2027-02-01', '2027-02-15', '2027-03-01'].map((d) => placeOf(cols, toDay(d))), [0, 0, 0.5, 0.75, 1]);
});

test('columns: weeks start on Monday, months are whole across a new year, days are 28', () => {
  const { branches } = at('2026-12-28');
  const w = buildColumns('week', branches);
  assert.equal(toIso(w[0].from), '2026-11-02');
  assert.equal(toIso(w.at(-1).to), '2027-03-21');
  assert.deepEqual(buildColumns('month', branches).map((c) => toIso(c.from).slice(0, 7)), ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03']);
  assert.equal(buildColumns('day', branches, toDay('2026-12-14')).length, 28);
});

// real jobs -> plan rows
const today = '2026-12-28';
const PAID = 'ชำระแล้ว', BILLED = 'ออกใบแจ้งหนี้แล้ว รอชำระ', WAIT = 'รอออกใบแจ้งหนี้';
const job = (o = {}) => {
  const { st = WAIT, inv = null, pay = null, ...rest } = o;
  const three = (v) => ({ y1: v, y2: v, y3: v });
  return {
    id: 'J1', branchName: 'ตัวอย่าง', branchCode: 'J1', khet: 'กฟน.1', ref: 'R', refDate: '2026-12-20', targetDate: '2027-02-28',
    actualCompletionDate: null, powerOn: 'ยังไม่จ่ายไฟ', opStatus: null, total: 3,
    status: st === PAID ? 'ชำระครบทุกรายการ' : st === BILLED ? 'ออกใบแจ้งหนี้แล้ว รอชำระ' : 'รอออกใบแจ้งหนี้',
    amounts: { ...three(1), extra: 0 }, st: three(st), inv: { ...three(inv), extra: null }, pay: { ...three(pay), extra: null }, ...rest,
  };
};
const one = (o, t = today) => { const p = planOf([job(o)], t); return { b: p.branches[0], w: p.warnings.map((x) => x.text) }; };

// the step a branch is at
const at1 = (b) => barsOf(b).find((x) => x.kind === 'doing').step;

test('a job waiting for its invoice: standard 15-day steps, power-on on the target date', () => {
  const { rows } = planRows([job()], today);
  assert.deepEqual(rows.map((r) => r.slice(1, 6)), [
    [1, '2026-12-20', '2027-01-04', '2026-12-20', ''],
    [2, '2027-01-05', '2027-01-19', '', ''],
    [3, '2027-01-20', '2027-02-27', '', ''],
    [4, '2027-02-28', '2027-02-28', '', ''],
  ]);
  const { b, w } = one();
  assert.deepEqual([at1(b), b.label, toIso(b.energize), w.length], [1, 'ตามแผน', '2027-02-28', 0]);
});

test('a payment past its plan pushes the power-on day; paid early it stays on the target date', () => {
  const late = one({ refDate: '2026-11-20', targetDate: '2027-01-31', st: BILLED, inv: '2026-12-05' }).b;
  assert.equal(at1(late), 2);
  assert.deepEqual([late.status, late.delay], ['late', 8]);
  const early = one({ st: PAID, inv: '2026-12-22', pay: '2026-12-24' }).b;
  assert.deepEqual([at1(early), early.label], [3, 'ตามแผน']);
});

test('powered branches are left out; one said to be powered without its date stays, with a warning', () => {
  const done = { st: PAID, inv: '2026-10-05', pay: '2026-10-20', refDate: '2026-10-01', targetDate: '2026-12-10', powerOn: 'จ่ายไฟแล้ว' };
  assert.deepEqual(one({ ...done, actualCompletionDate: '2026-12-10' }), { b: undefined, w: [] });
  const none = one(done);
  assert.equal(none.b.status, 'late');
  assert.ok(none.w.some((t) => /ไม่มีวันที่จ่ายไฟจริง/.test(t)));
});

test('a target date moved in Excel is measured against the first one', () => {
  const paid = { refDate: '2026-11-20', st: PAID, inv: '2026-12-01', pay: '2026-12-15' };
  const later = one({ ...paid, firstTargetDate: '2027-01-31', targetDate: '2027-02-11' }).b;
  assert.deepEqual([toIso(later.energize), toIso(later.baseline), later.label], ['2027-02-11', '2027-01-31', 'ช้า 11 วัน']);
  const sooner = one({ ...paid, firstTargetDate: '2027-01-31', targetDate: '2027-01-26' }).b;
  assert.deepEqual([toIso(sooner.energize), sooner.label], ['2027-01-26', 'เร็วกว่าแผน 5 วัน']);
});

test('jobs that cannot be planned are listed as warnings; cancelled ones are only counted', () => {
  assert.match(one({ targetDate: null }).w[0], /ไม่มีกำหนดจ่ายไฟ/);
  assert.match(one({ status: '???' }).w[0], /ไม่ทราบสถานะ/);
  assert.match(one({ targetDate: '2026-12-21' }).w[0], /ชิดวันที่ได้รับหนังสือ/);
  const tight = one({ targetDate: '2027-01-10' });
  assert.match(tight.w[0], /กระชั้น.*9 วัน/);
  assert.ok(tight.b);
  assert.match(one({ st: BILLED }).w[0], /ออกใบแจ้งหนี้แล้วแต่ไม่มีวันที่/);
  const p = planOf([job(), job({ id: 'J2', opStatus: 'ยกเลิก' })], today);
  assert.deepEqual([p.branches.length, p.cancelled], [1, 1]);
});

test('page: link, table, filters, warnings and escaping', () => {
  assert.equal(buildHash('plan'), '#/plan');
  assert.equal(parseHash('#/plan').view, 'plan');
  const rows = [job({ branchName: '<b>x' }), job({ id: 'J2', branchName: 'อีกสาขา', khet: 'กฟต.2', targetDate: null }), job({ id: 'J3', branchName: 'สาม', khet: 'กฟต.2' })];
  const out = String(render({ rows, today }));
  assert.match(out, /data-v="week" class="on" aria-pressed="true"/);
  assert.match(out, /&lt;b&gt;x/);
  assert.doesNotMatch(out, /<b>x|undefined|NaN/);
  assert.match(out, /ข้อมูลที่ควรตรวจ 1 รายการ/);
  assert.match(out, /class="pc now" aria-current="date"/);
  const plan = planOf(rows, today);
  const body = (o) => String(bodyTpl(plan, { ...freshUi(today), ...o }, today));
  assert.equal((body({ khet: 'กฟต.2' }).match(/<th scope="row"/g) || []).length, 1);
  assert.match(body({ q: 'ไม่มีจริง' }), /ไม่พบสาขาตามเงื่อนไข/);
  for (const view of ['month', 'day']) assert.match(body({ view }), new RegExp(`class="pl-t ${view}"`));
});

test('a row shows the name, bars with step names and the power-on mark; no khet, date or status columns', () => {
  const rows = [job({ refDate: '2026-11-20', targetDate: '2027-01-31' })];
  const out = String(bodyTpl(planOf(rows, today), freshUi(today), today));
  assert.match(out, /class="pl-bar st1 p-doing"[^>]*><span>ออกใบแจ้งหนี้<\/span>/);
  assert.match(out, /class="pl-bolt p-energize" role="img" aria-label="คาดว่าจ่ายไฟ [^"]*ช้า \d+ วัน · กำหนดเดิม 31 ม\.ค\. 70"/);
  assert.match(out, /class="pl-first"/);
  assert.match(out, /<a [^>]*>ตัวอย่าง<\/a><\/th>/);
  assert.doesNotMatch(out, /<th[^>]*>(คาดว่าจ่ายไฟ|สถานะ)<|กฟน\.1/);
});
