// Search that forgives spacing, the page in task order, figures that say what they count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { applyFilters, nearMatches, searchWords } from '../assets/js/filters.js';
import { GROUP_COLOR } from '../assets/js/rules.js';
import { jobsTpl, statusDefs, regions, render } from '../assets/js/views/overview.js';
import { khetSumTpl } from '../assets/js/views/khetsum.js';
import { khetSummary } from '../assets/js/rules.js';
import detailView from '../assets/js/views/detail.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const T = '2026-12-19';
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: T };
const job = (o) => ({ id: o.branchCode, branchCode: o.branchCode, branchName: o.branchName, khet: 'กฟน.1', responsiblePea: 'กฟส.ทดสอบ', ref: 'CJ-LAWP-2569-0001', opStatus: '', status: 'รอออกใบแจ้งหนี้', ...o });
const live = [
  job({ branchCode: 'L11', branchName: 'ลำลูกกา 11' }),
  job({ branchCode: 'L12', branchName: 'ลำลูกกา คลอง 12', ref: 'CJ-LAWP-2569-0777' }),
  job({ branchCode: 'B01', branchName: 'บ้านชุมชนใหม่' }),
];
const ids = (list) => list.map((r) => r.branchCode);

test('search: spaces do not matter and every word must match', () => {
  assert.deepEqual(ids(applyFilters(live, { q: 'ลำลูกกา11' })), ['L11']);
  assert.deepEqual(ids(applyFilters(live, { q: 'ลำลูกกา 11' })), ['L11']);
  assert.deepEqual(ids(applyFilters(live, { q: 'ชุมชน บ้าน' })), ['B01'], 'words in any order');
  assert.deepEqual(ids(applyFilters(live, { q: 'ลำลูกกา 99' })), [], 'all words must match');
  assert.deepEqual(searchWords('  A  b '), ['a', 'b']);
});

test('search: the reference letter number and the khet are searchable', () => {
  assert.deepEqual(ids(applyFilters(live, { q: '0777' })), ['L12']);
  assert.deepEqual(ids(applyFilters(live, { q: 'cj-lawp-2569-0777' })), ['L12']);
  assert.equal(applyFilters(live, { q: 'กฟน.1' }).length, 3);
});

test('search: nothing found offers the nearest branch names as links', () => {
  assert.deepEqual(ids(nearMatches(live, 'ลำลูกา 11')), ['L11', 'L12']);
  assert.deepEqual(nearMatches(live, 'ก'), [], 'one letter suggests nothing');
  const out = String(jobsTpl(live, { q: 'ลำลูกา11' }, T));
  assert.match(out, /class="ov-near"><span>ใกล้เคียง:<\/span><a href="#\/job\/L11">ลำลูกกา 11<\/a>/);
  assert.doesNotMatch(String(jobsTpl(live, { q: 'zzzz' }, T)), /ov-near/);
});

test('page order: search first, then the map; the job list under the status cards, beside the due list', () => {
  const out = String(render(state, { view: 'overview', filters: { group: 'pending' } }));
  const at = (s) => out.indexOf(s);
  assert.ok(at('id="ov-search"') < at('id="ov-map"') && at('id="ov-map"') < at('id="ov-status"'));
  assert.ok(at('id="ov-status"') < at('id="ov-jobs"') && at('id="ov-jobs"') < at('id="ov-due"'));
  assert.match(out, /<div class="ov-stack">\s*<div class="ov-statwrap">[\s\S]*?<section class="card ov-jobs"/);
  assert.match(out, /<kbd class="ov-kbd" aria-hidden="true">\/<\/kbd>/);
  assert.ok(at('class="ov-defs"') > at('id="ov-status"'), 'status meanings sit under the status cards, outside the redrawn region');
});

test('phone job list: first 10, then a button for the rest', () => {
  const many = Array.from({ length: 14 }, (_, i) => job({ branchCode: `M${i}`, branchName: `สาขา ${i}` }));
  const out = String(jobsTpl(many, { group: 'pending' }, T));
  assert.match(out, /data-jobsall aria-expanded="false">ดูอีก 4 งาน</);
  assert.match(String(jobsTpl(many, { group: 'pending' }, T, true)), /class="ov-jobs-grid all"[\s\S]*aria-expanded="true">ย่อรายการ</);
  assert.doesNotMatch(String(jobsTpl(many.slice(0, 10), { group: 'pending' }, T)), /data-jobsall/);
});

test('cancelled jobs say they are left out of the figures, without a repeated count line', () => {
  const cx = { ...live[0], opStatus: 'ยกเลิก', total: 50000 };
  const out = String(jobsTpl([cx], { group: 'cancelled' }, T));
  assert.match(out, /<span class="amt off">ไม่นับในยอด<\/span>/);
  assert.doesNotMatch(out, /ov-jobs-sum/);
});

test('status meanings follow the payment status text', () => {
  const d = String(statusDefs());
  for (const t of ['รอออกใบแจ้งหนี้ หรือไม่มีรายการเรียกเก็บ', 'ออกใบแจ้งหนี้แล้ว หรือชำระแล้วบางงวด', 'ชำระครบทุกรายการ', 'งานยกเลิก']) assert.ok(d.includes(t), t);
  assert.match(d, /^<details class="ov-defs"><summary>/);
});

test('revenue card: the figure is real text for screen readers, the title a heading, the chip has no arrow', () => {
  const side = regions(state, {}).side;
  assert.match(side, /<h2 class="lbl ov-revt">รับชำระแล้ว<\/h2>/);
  assert.match(side, /<div class="ov-hero"><span class="sr-only">฿[\d,]+<\/span>/);
  assert.doesNotMatch(side, /class="ov-hero" aria-label/);
});

test('summary by month says what the count columns count', () => {
  const sum = khetSummary(rows, '2026-12');
  const m = String(khetSumTpl(sum, { mode: 'month', month: '2026-12', months: ['2026-12'], today: T }));
  assert.match(m, /class="ov-sumnote">จำนวนงาน = งานที่มีการชำระในเดือนนี้ · จ่ายไฟแล้ว\/ระหว่างดำเนินงาน เป็นสถานะ ณ วันนี้/);
  assert.doesNotMatch(String(khetSumTpl(khetSummary(rows), { mode: 'all', month: '2026-12', months: [], today: T })), /ov-sumnote/);
});

test('job page: no money yet says so once; invoice wording', () => {
  const r = { ...rows[0], id: 'Z1', total: 0, amounts: { y1: 0, y2: 0, y3: 0, extra: 0 }, inv: {}, pay: {} };
  const z = rows.find((x) => x.total > 0);
  const st = { ...state, rows: [...rows, r] };
  const none = String(detailView.render(st, { view: 'detail', id: 'Z1' }));
  assert.doesNotMatch(none, /dt-money/);
  assert.match(none, /<b class="off">ยังไม่มียอด<\/b>/);
  assert.match(none, /ตารางเงิน · ยังไม่มียอด/);
  assert.match(none, /ยังไม่มียอดเงินในทุกงวด/);
  assert.doesNotMatch(none, /ไม่มียอด: /);
  const some = String(detailView.render(state, { view: 'detail', id: z.id }));
  assert.doesNotMatch(some, /ออกบิล/);
  assert.match(some, /ออกใบแจ้งหนี้ /);
});

test('pending is a calm blue, apart from unknown grey', () => {
  assert.equal(GROUP_COLOR.pending, '#8fa8ff');
  assert.equal(GROUP_COLOR.unknown, '#8c8c8c');
});
