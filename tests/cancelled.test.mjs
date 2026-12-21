import test from 'node:test';
import assert from 'node:assert/strict';
import { plain } from './plain.mjs';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { rowGroup, isCancelled, revenueByMoney, countByGroup, byKhet, upcoming } from '../assets/js/rules.js';
import { growthSeries } from '../assets/js/growth.js';
import { parseHash } from '../assets/js/filters.js';
import { regions, mapRows, paidThisMonth } from '../assets/js/views/overview.js';
import { itemsOf } from '../assets/js/rules.js';

const base = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
// B005 (fully paid, กฟฟ.สวรรคโลก) becomes a cancelled job; its money must leave every figure
const rows = base.map((r) => (r.id === 'B005' ? { ...r, opStatus: ' ยกเลิก ' } : r));
const cx = rows.find((r) => r.id === 'B005');
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };

test('a job whose operation status is ยกเลิก is its own group', () => {
  assert.equal(isCancelled(cx), true);
  assert.equal(rowGroup(cx), 'cancelled');
  assert.equal(rowGroup(base.find((r) => r.id === 'B005')), 'done');
  assert.equal(isCancelled({ opStatus: 'ปกติ' }), false);
  assert.equal(isCancelled({}), false);
});

test('cancelled money is left out of totals, khet bars, due list and growth', () => {
  const was = revenueByMoney(base), now = revenueByMoney(rows);
  assert.equal(now.collected, was.collected - 402750); // B005 paid all three items: 402,750
  assert.equal(now.total, was.total - cx.total);
  assert.equal(now.mismatch, false);
  assert.deepEqual(countByGroup(rows), { ...countByGroup(base), done: countByGroup(base).done - 1, cancelled: 1 });
  const k = (rs) => byKhet(rs).find((e) => e.khet === cx.khet);
  assert.equal(k(rows).count, k(base).count - 1);
  assert.ok(!upcoming(rows, '2026-12-19', 50).includes(cx));
  const g = (rs, m) => growthSeries(rs, m, '2026-12-19');
  assert.equal(g(rows, 'money').cum.at(-1), g(base, 'money').cum.at(-1) - 402750);
  assert.equal(g(rows, 'count').cum.at(-1), g(base, 'count').cum.at(-1) - 1);
});

test('overview shows how many jobs were cancelled and lists them only when asked', () => {
  const r = regions(state, {});
  assert.match(plain(r.status), /data-group="cancelled"[^>]*>งานยกเลิก 1 งาน · ไม่นับในยอด</);
  assert.doesNotMatch(regions(state, { khet: 'กฟฟ.ตาก' }).status, /งานยกเลิก/);
  const all = regions(state, { khet: cx.khet });
  assert.ok(!all.jobs.includes('#/job/B005'));
  const only = regions(state, { group: 'cancelled' });
  assert.ok(only.jobs.includes('#/job/B005'));
  assert.match(only.jobs, /งานยกเลิก · 1 งาน/);
  assert.match(only.jobs, /badge st-cancelled">ยกเลิก</);
  assert.deepEqual(parseHash('#/?group=cancelled').filters, { group: 'cancelled' });
  assert.ok(!mapRows(rows, {}).includes(cx));
  assert.deepEqual(mapRows(rows, { group: 'cancelled' }), [cx]);
  assert.match(plain(regions(state, {}).side), new RegExp(`· ${rows.length - 1} งาน`));
});

test('revenue card: no background line; a chip shows money paid this month', () => {
  const T = '2026-12-19';
  const want = rows.filter((r) => !isCancelled(r)).flatMap(itemsOf).filter((i) => i.bucket === 'collected' && String(i.pay).startsWith('2026-12')).reduce((n, i) => n + i.amount, 0);
  assert.equal(paidThisMonth(rows, T), want);
  assert.equal(paidThisMonth(rows, null), 0);
  const side = regions(state, {}).side;
  assert.doesNotMatch(side, /ov-spark/);
  if (want > 0) assert.match(side, /class="ov-delta"><b>\+฿[\d,]+<\/b><span>รับชำระเดือนนี้ \(ธ\.ค\. 69\)<\/span>/);
  else assert.doesNotMatch(side, /ov-delta/);
  assert.equal(paidThisMonth(rows, '1999-01-05'), 0);
});
