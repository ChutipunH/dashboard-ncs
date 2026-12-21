// Ways back and things that explain themselves: filter chips, empty results, the job page, the table, colours.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash } from '../assets/js/filters.js';
import { khetSummary, ITEM_COLOR } from '../assets/js/rules.js';
import { jobsTpl, filterChips, statusTpl, regions, render } from '../assets/js/views/overview.js';
import { khetSumTpl } from '../assets/js/views/khetsum.js';
import { layers } from '../assets/js/views/growth.js';
import detailView from '../assets/js/views/detail.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const T = '2026-12-19';
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: T };
const K = rows[0].khet;

test('filter chips name each filter in force, each with its own clear, and one clear-all', () => {
  assert.equal(String(filterChips({})), '');
  assert.equal(String(filterChips({ year: '2026' })), '', 'the year has its own chips on the map');
  const one = String(filterChips({ khet: K }));
  assert.match(one, new RegExp(`data-clear="khet" aria-label="เอาตัวกรอง เขต ${K.replace(/\./g, '\\.')} ออก">เขต `));
  assert.doesNotMatch(one, /data-clear="all"/);
  const three = String(filterChips({ khet: K, group: 'done', q: 'ลำ' }));
  assert.match(three, /data-clear="group"[^>]*>ชำระครบ/);
  assert.match(three, /data-clear="q"[^>]*>ค้นหา “ลำ”/);
  assert.match(three, /data-clear="all">ล้างตัวกรองทั้งหมด</);
  assert.ok(!String(filterChips({ q: '<b>' })).includes('<b>'), 'search text is escaped');
});

test('an empty result says what was asked and offers only the relevant ways back', () => {
  const out = String(jobsTpl(rows, { group: 'done', q: 'zzzz' }, T));
  assert.match(out, /ไม่พบ “zzzz” ในสถานะชำระครบ/);
  assert.match(out, /data-clear="q">ล้างคำค้น/);
  assert.match(out, /data-clear="group">ดูทุกสถานะ/);
  assert.doesNotMatch(out, /data-clear="khet">/);
  assert.doesNotMatch(out, /ov-jobs-sum/, 'no 0 · 0 · 0 line');
  assert.match(out, /<h2 class="ov-h">ชำระครบ · 0 งาน<\/h2>/);
});

test('status cards show they open a list and which one is open', () => {
  const idle = String(statusTpl(rows, {}));
  assert.equal((idle.match(/<i class="go" aria-hidden="true"><svg/g) || []).length, 3);
  const on = String(statusTpl(rows, { group: 'pending' }));
  assert.match(on, /data-group="pending" aria-pressed="true"[\s\S]*?<i class="go" aria-hidden="true"><svg viewBox="0 0 12 12"/);
});

test('the job list is announced by its count, not read out whole', () => {
  assert.equal(regions(state, {}).live, '');
  assert.match(regions(state, { khet: K }).live, /^พบ \d+ งาน$/);
  const page = String(render(state, { view: 'overview', id: null, filters: {} }));
  assert.doesNotMatch(page, /id="ov-jobs" aria-live/);
  assert.match(page, /id="ov-jobslive" aria-live="polite"/);
});

test('job page: value and status by the name, overdue said, progress dots, empty money kinds folded', () => {
  const r = rows.find((x) => x.targetDate && !x.actualCompletionDate && x.targetDate < T);
  assert.ok(r, 'fixture has an overdue job');
  const d = String(detailView.render(state, parseHash('#/job/' + encodeURIComponent(r.id))));
  assert.match(d, /<h2>[^<]*<span class="badge st-/);
  assert.match(d, /class="dt-total"><span class="lbl">มูลค่างาน<\/span><b>฿/);
  assert.match(d, /class="ov-tag over">เลยกำหนดจ่ายไฟ \d+ วัน/);
  assert.match(d, /<li class="late"><i><\/i><span class="lbl">กำหนดจ่ายไฟ/);
  assert.match(d, /<li class="done"><i><\/i><span class="lbl">เริ่มงาน/);
  assert.match(d, /<li class=""><i><\/i><span class="lbl">เสร็จจริง/);
  assert.match(d, /วันย้ายเข้า \(Move-In\)/);
  const z = rows.find((x) => !(x.amounts?.extra > 0));
  assert.match(String(detailView.render(state, parseHash('#/job/' + encodeURIComponent(z.id)))), /<p class="dt-none">ไม่มียอด: [^<]*งานเพิ่ม/);
  assert.match(String(detailView.render(state, parseHash('#/job/nope'))), /ยังไม่มีหนังสืออ้างอิง/);
});

test('summary table: empty khets step back, a cue for the money columns, scope said when a khet is picked', () => {
  const s = khetSummary(rows);
  const out = String(khetSumTpl(s, { mode: 'all', today: T }));
  assert.match(out, /<tr class="z">\s*<th scope="row"><button[^>]*data-sumkhet="กฟน\.1"/);
  assert.match(out, /class="ov-sum-cue" aria-hidden="true">เลื่อนดูยอดเงิน<svg/);
  assert.doesNotMatch(out, /แสดงทุกเขต/);
  assert.match(String(khetSumTpl(s, { mode: 'all', today: T, khet: 'กฟน.1' })), /แสดงทุกเขต/);
});

test('the money-kind hues never also mean a ภาค', () => {
  const s = { byRegion: { 'กฟน.': [1], 'กฟฉ.': [1], 'กฟก.': [1], 'กฟต.': [1], 'อื่น ๆ': [0] }, byItem: null, total: [4] };
  const regionColors = layers(s, { metric: 'money', split: 'region' }).map((l) => l.color.toLowerCase());
  for (const c of Object.values(ITEM_COLOR)) assert.ok(!regionColors.includes(c.toLowerCase()), c);
  assert.equal(new Set(regionColors).size, regionColors.length);
});
