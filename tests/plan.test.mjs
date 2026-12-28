import test from 'node:test';
import assert from 'node:assert/strict';
import { buildColumns, placeOf, toDay, toIso } from '../assets/js/plan.js';
import { bodyTpl, freshUi, planOf, render } from '../assets/js/views/plan.js';
import { parseHash, buildHash } from '../assets/js/filters.js';

test('a day is placed by its column, months of different length being equally wide', () => {
  const cols = [{ from: toDay('2027-01-01'), to: toDay('2027-01-31') }, { from: toDay('2027-02-01'), to: toDay('2027-02-28') }];
  assert.deepEqual(['2026-12-01', '2027-01-01', '2027-02-01', '2027-02-15', '2027-03-01'].map((d) => placeOf(cols, toDay(d))), [0, 0, 0.5, 0.75, 1]);
});

// made-up jobs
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

const barList = (b) => b.bars.map((x) => [x.step, x.kind, toIso(x.from), toIso(x.to)]);

test('columns: weeks start on Monday, months are whole across a new year, days run from the letter to the target; today is always in', () => {
  const { branches } = planOf([job({ refDate: '2026-11-04', targetDate: '2027-02-10' })], today);
  const w = buildColumns('week', branches, today);
  assert.equal(toIso(w[0].from), '2026-11-02');
  assert.equal(toIso(w.at(-1).to), '2027-02-21');
  assert.deepEqual(buildColumns('month', branches, today).map((c) => toIso(c.from).slice(0, 7)), ['2026-11', '2026-12', '2027-01', '2027-02']);
  const d = buildColumns('day', branches, today);
  assert.deepEqual([toIso(d[0].from), toIso(d.at(-1).to), d.length], ['2026-11-04', '2027-02-11', 100]);
  const old = planOf([job({ refDate: '2026-10-01', targetDate: '2026-11-01' })], today).branches;
  assert.ok(buildColumns('week', old, today).at(-1).to >= toDay(today));
});

test('bars follow the dates in Excel and stop at today, whatever the target', () => {
  const ref = { refDate: '2026-11-20', targetDate: '2027-01-31' };
  assert.deepEqual(barList(one(ref).b), [[1, 'doing', '2026-11-20', '2026-12-29']]);
  assert.deepEqual(barList(one({ ...ref, st: BILLED, inv: '2026-12-05' }).b), [[1, 'done', '2026-11-20', '2026-12-05'], [2, 'doing', '2026-12-05', '2026-12-29']]);
  assert.deepEqual(barList(one({ ...ref, st: PAID, inv: '2026-12-05', pay: '2026-12-15' }).b), [
    [1, 'done', '2026-11-20', '2026-12-05'], [2, 'done', '2026-12-05', '2026-12-15'], [3, 'doing', '2026-12-15', '2026-12-29'],
  ]);
  // invoice and letter on the same day: no empty bar
  assert.deepEqual(barList(one({ ...ref, st: BILLED, inv: '2026-11-20' }).b), [[2, 'doing', '2026-11-20', '2026-12-29']]);
});

test('late is measured from the target dates alone: moved later, or past and still not powered', () => {
  const f = (o) => { const { b } = one({ refDate: '2026-11-20', ...o }); return [toIso(b.target), toIso(b.first), b.status, b.delay, b.label]; };
  assert.deepEqual(f({ targetDate: '2027-01-31' }), ['2027-01-31', '2027-01-31', 'ontrack', 0, 'อีก 34 วัน']);
  assert.deepEqual(f({ firstTargetDate: '2027-01-31', targetDate: '2027-02-11' }), ['2027-02-11', '2027-01-31', 'late', 11, 'อีก 45 วัน · เลื่อนช้าลง 11 วัน']);
  assert.deepEqual(f({ firstTargetDate: '2027-01-31', targetDate: '2027-01-26' }), ['2027-01-26', '2027-01-31', 'ontrack', -5, 'อีก 29 วัน · เลื่อนเร็วขึ้น 5 วัน']);
  assert.deepEqual(f({ targetDate: '2026-12-20' }), ['2026-12-20', '2026-12-20', 'late', 8, 'เลยกำหนด 8 วัน']);
  assert.deepEqual(f({ targetDate: today }).slice(2), ['ontrack', 0, 'ถึงกำหนดวันนี้']);
});

test('powered branches are left out; one said to be powered without its date stays, with a warning', () => {
  const done = { st: PAID, inv: '2026-10-05', pay: '2026-10-20', refDate: '2026-10-01', targetDate: '2026-12-10', powerOn: 'จ่ายไฟแล้ว' };
  assert.deepEqual(one({ ...done, actualCompletionDate: '2026-12-10' }), { b: undefined, w: [] });
  const none = one(done);
  assert.equal(none.b.status, 'late');
  assert.ok(none.w.some((t) => /ไม่มีวันที่จ่ายไฟจริง/.test(t)));
});

test('missing or odd dates are warned about, never hidden; cancelled jobs are only counted', () => {
  assert.match(one({ targetDate: null }).w[0], /ไม่มีกำหนดจ่ายไฟ/);
  assert.match(one({ refDate: null }).w[0], /ไม่มีวันที่ได้รับหนังสือ/);
  assert.match(one({ status: '???' }).w[0], /ไม่ทราบสถานะ/);
  assert.match(one({ st: BILLED }).w[0], /ออกใบแจ้งหนี้แล้วแต่ไม่มีวันที่/);
  assert.match(one({ st: BILLED, inv: '2026-12-01' }).w[0], /ไม่เรียงตามลำดับ/);
  assert.match(one({ st: BILLED, inv: '2027-05-01' }).w[0], /อนาคต/);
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
  const body = (o) => String(bodyTpl(plan, { ...freshUi(), ...o }, today));
  assert.equal((body({ khet: 'กฟต.2' }).match(/<th scope="row"/g) || []).length, 1);
  assert.match(body({ q: 'ไม่มีจริง' }), /ไม่พบสาขาตามเงื่อนไข/);
  for (const view of ['month', 'day']) assert.match(body({ view }), new RegExp(`class="pl-t ${view}"`));
});

test('a row shows the name, bars with step names and the power-on mark; no khet, date or status columns', () => {
  const rows = [job({ refDate: '2026-11-20', firstTargetDate: '2027-01-31', targetDate: '2027-02-11' })];
  const out = String(bodyTpl(planOf(rows, today), freshUi(), today));
  assert.match(out, /class="pl-bar st1 p-doing"[^>]*><span>ออกใบแจ้งหนี้<\/span>/);
  assert.match(out, /class="pl-bolt p-target" role="img" aria-label="กำหนดจ่ายไฟ [^"]*เลื่อนช้าลง 11 วัน · กำหนดเดิม 31 ม\.ค\. 70"/);
  assert.match(out, /class="pl-first"/);
  assert.match(out, /<a [^>]*>ตัวอย่าง<\/a><\/th>/);
  assert.doesNotMatch(out, /<th[^>]*>(คาดว่าจ่ายไฟ|สถานะ)<|กฟน\.1|คาดว่า/);
});
