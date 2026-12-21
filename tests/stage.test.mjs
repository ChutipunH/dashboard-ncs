// ขั้นตอนงาน: which step a job is at, how long it has waited there, and how urgent that is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jobStage, stageOrder, STAGE_LIMITS } from '../assets/js/rules.js';
import { normalizeRows } from '../assets/js/data.js';
import { validate } from '../scripts/validate-data.mjs';

const T = '2026-12-21';
const ago = (n) => { const d = new Date(Date.UTC(2026, 11, 21) - n * 86400000); return d.toISOString().slice(0, 10); };
const ahead = (n) => ago(-n);
const job = (o = {}) => ({
  id: 'x', status: 'รอออกใบแจ้งหนี้', opStatus: '', powerOn: 'ยังไม่จ่ายไฟ', refDate: null, targetDate: null,
  amounts: { y1: 100, y2: 1000, y3: 50, extra: 0 }, inv: {}, pay: {}, st: { y1: 'รอออกใบแจ้งหนี้', y2: 'รอออกใบแจ้งหนี้', y3: 'รอออกใบแจ้งหนี้' }, ...o,
});
const invoiced = (invDay, o = {}) => job({ status: 'ออกใบแจ้งหนี้แล้ว', st: { y1: 'ชำระแล้ว', y2: 'ออกใบแจ้งหนี้แล้ว', y3: 'ออกใบแจ้งหนี้แล้ว' },
  inv: { y1: ago(60), y2: invDay, y3: ago(1) }, pay: { y1: ago(50) }, ...o });
const paid = (o = {}) => job({ status: 'ชำระครบทุกรายการ', st: { y1: 'ชำระแล้ว', y2: 'ชำระแล้ว', y3: 'ชำระแล้ว' },
  inv: { y1: ago(60), y2: ago(40), y3: ago(30) }, pay: { y1: ago(50), y2: ago(20), y3: ago(25) }, ...o });

test('waiting for an invoice counts from the letter date; 15 and 30 days are the edges', () => {
  const at = (n) => jobStage(job({ refDate: ago(n) }), T);
  assert.deepEqual([at(15).level, at(16).level, at(30).level, at(31).level], ['ok', 'warn', 'warn', 'late']);
  const s = at(42);
  assert.equal(s.step, 'invoice'); assert.equal(s.label, 'รอออกใบแจ้งหนี้'); assert.equal(s.days, 42); assert.equal(s.from, ago(42));
  assert.equal(STAGE_LIMITS.invoice.late, 30);
});

test('no letter date yet: the step is named but neither counted nor coloured (the start date is not used)', () => {
  const s = jobStage(job({ startDate: ago(90) }), T);
  assert.equal(s.step, 'invoice'); assert.equal(s.days, null); assert.equal(s.level, null);
});

test('waiting for payment counts from the earliest invoice still unpaid', () => {
  const s = jobStage(invoiced(ago(16)), T);
  assert.equal(s.step, 'pay'); assert.equal(s.days, 16); assert.equal(s.level, 'warn');
  assert.equal(jobStage(invoiced(ago(31)), T).level, 'late');
  assert.equal(jobStage(invoiced(ago(9)), T).days, 9, 'Y3 invoiced yesterday does not reset the clock... the earliest unpaid one counts');
});

test('powered but money still owed stays at the payment step', () => {
  assert.equal(jobStage(invoiced(ago(5), { powerOn: 'จ่ายไฟแล้ว' }), T).step, 'pay');
});

test('fully paid: days since the last payment, and days left to the target date', () => {
  const at = (n) => jobStage(paid({ targetDate: ahead(n) }), T);
  const s = at(20);
  assert.equal(s.step, 'power'); assert.equal(s.days, 20); assert.equal(s.left, 20); assert.equal(s.level, 'ok');
  assert.deepEqual([at(15).level, at(14).level, at(0).level, at(-1).level], ['ok', 'warn', 'warn', 'late']);
  assert.equal(jobStage(paid(), T).level, null, 'no target date: no colour');
  assert.equal(jobStage(paid({ powerOn: 'จ่ายไฟแล้ว' }), T).level, 'done');
  assert.equal(jobStage(paid({ powerOn: '2026-12-01' }), T).step, 'powered');
});

test('"ไม่มีรายการเรียกเก็บ" in the sheet means no invoice yet: the instalments decide', () => {
  const s = jobStage(job({ status: 'ไม่มีรายการเรียกเก็บ', refDate: ago(40) }), T);
  assert.equal(s.step, 'invoice'); assert.equal(s.level, 'late');
  const none = jobStage(job({ status: 'ไม่มีรายการเรียกเก็บ', targetDate: ahead(3), amounts: { y1: 0, y2: 0, y3: 0, extra: 0 }, st: { y1: '', y2: '', y3: '' } }), T);
  assert.equal(none.step, 'power', 'truly nothing to bill: straight to waiting for power-on'); assert.equal(none.level, 'warn');
});

test('Y1–Y3 paid but งานเพิ่ม not invoiced: waiting for power-on, with a note', () => {
  const s = jobStage(paid({ status: 'ชำระแล้ว 3/4 รายการ', amounts: { y1: 100, y2: 1000, y3: 50, extra: 70 }, targetDate: ahead(30) }), T);
  assert.equal(s.step, 'power'); assert.equal(s.extra, 'unbilled');
  assert.equal(jobStage(paid({ targetDate: ahead(30) }), T).extra, null);
});

test('an unknown status is shown as such, without a colour', () => {
  const s = jobStage(job({ status: 'อะไรสักอย่าง' }), T);
  assert.equal(s.step, 'unknown'); assert.equal(s.level, null);
});

test('most urgent first', () => {
  const list = [
    jobStage(paid({ powerOn: 'จ่ายไฟแล้ว' }), T),
    jobStage(job({ refDate: ago(5) }), T),
    jobStage(job({ refDate: ago(45) }), T),
    jobStage(paid({ targetDate: ahead(-3) }), T),
    jobStage(job({ refDate: ago(20) }), T),
    jobStage(job(), T),
    jobStage(paid({ targetDate: ahead(4) }), T),
  ].sort(stageOrder);
  assert.deepEqual(list.map((s) => `${s.level}:${s.left ?? s.days}`), ['late:45', 'late:-3', 'warn:4', 'warn:20', 'ok:5', 'null:null', 'done:null']);
});

test('the letter date travels from Excel: accepted by the check and read as a date', () => {
  const allow = JSON.parse(readFileSync(new URL('../scripts/allowlist.json', import.meta.url), 'utf8'));
  assert.ok(allow.includes('ref_date'));
  assert.deepEqual(validate({ schema_version: 1, generated_at: 'x', rows: [{ ref: 'CJ-1', ref_date: 46000, branch_name: 'a' }] }, allow), []);
  const [r] = normalizeRows([{ branch_code: 'A', branch_name: 'a', ref_date: '05/11/2569' }]);
  assert.equal(r.refDate, '2026-11-05');
  assert.equal(normalizeRows([{ branch_code: 'A', branch_name: 'a' }])[0].refDate, null);
});
