import test from 'node:test';
import assert from 'node:assert/strict';
import { plain } from './plain.mjs';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { khetSummary, payMonths, itemsOf, revenueByMoney, KHETS } from '../assets/js/rules.js';
import { khetSumTpl } from '../assets/js/views/khetsum.js';

const base = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const rows = base.map((r) => (r.id === 'B005' ? { ...r, opStatus: 'ยกเลิก' } : r));
const live = rows.filter((r) => r.opStatus !== 'ยกเลิก');
const paidIn = (r, m) => itemsOf(r).filter((i) => i.bucket === 'collected' && i.pay?.startsWith(m));
const sumKeys = ['count', 'powered', 'working', 'y1', 'y2', 'y3', 'extra', 'total'];

test('khetSummary since the start: every job, all money paid, cancelled left out', () => {
  const s = khetSummary(rows);
  assert.equal(s.sum.count, live.length);
  assert.equal(s.sum.powered, live.filter((r) => r.powerOn === 'จ่ายไฟแล้ว').length);
  assert.equal(s.sum.working, s.sum.count - s.sum.powered);
  assert.ok(Math.abs(s.sum.total - revenueByMoney(rows).collected) < 0.005, 'total matches the revenue card');
  for (const k of sumKeys) assert.ok(Math.abs(s.rows.reduce((n, e) => n + e[k], 0) - s.sum[k]) < 0.005, k);
  for (const e of s.rows) assert.ok(Math.abs(e.y1 + e.y2 + e.y3 + e.extra - e.total) < 0.005, e.khet);
  // rows follow the khet order, then anything outside the 12 khets
  const known = s.rows.map((e) => KHETS.indexOf(e.khet)).filter((i) => i >= 0);
  assert.deepEqual(known, [...known].sort((a, b) => a - b));
  // all 12 khets are listed, even with no jobs
  assert.deepEqual(s.rows.slice(0, 12).map((e) => e.khet), KHETS);
});

test('khetSummary for a month counts jobs with a payment in that month and only that money', () => {
  const months = payMonths(rows);
  assert.ok(months.length > 0);
  assert.deepEqual(months, [...months].sort().reverse(), 'newest first');
  const m = months[0];
  const s = khetSummary(rows, m);
  const paid = live.filter((r) => paidIn(r, m).length);
  assert.equal(s.sum.count, paid.length);
  const money = paid.flatMap((r) => paidIn(r, m)).reduce((n, i) => n + i.amount, 0);
  assert.ok(Math.abs(s.sum.total - money) < 0.005);
  assert.equal(s.sum.powered + s.sum.working, s.sum.count);
  const none = khetSummary(rows, '1999-01');
  assert.deepEqual(none.rows.map((e) => e.khet), KHETS, 'a month without payments still lists every khet');
  assert.ok(none.rows.every((e) => e.count === 0 && e.total === 0));
  assert.equal(none.sum.count, 0);
  assert.equal(s.rows.length, KHETS.length + s.rows.filter((e) => !KHETS.includes(e.khet)).length);
});

test('khetSumTpl: grouped money header, khet buttons, selected row, totals, empty month', () => {
  const s = khetSummary(rows);
  const out = String(khetSumTpl(s, { mode: 'all', month: '2026-12', months: payMonths(rows), khet: s.rows[0].khet, today: '2026-12-19' }));
  assert.match(out, /<table/);
  assert.match(out, /รับชำระเงินแล้ว \(บาท\)/);
  assert.match(out, /<th scope="col">รายได้ค่าธรรมเนียมขอใช้ไฟฟ้า<br><small>\(คำร้อง Y1\)<\/small><\/th>/);
  assert.match(out, /ค่า Hotline เชื่อมสาย<br><small>\(คำร้อง Y3\)/);
  assert.match(out, /งานเพิ่ม/);
  assert.match(out, /data-summode="all"[^>]*aria-pressed="true"/);
  assert.match(out, new RegExp(`<tr class="sel(?: z)?">\\s*<th[^>]*><button[^>]*data-sumkhet="${s.rows[0].khet.replace('.', '\\.')}"`));
  assert.match(out, /<tfoot>[\s\S]*รวม[\s\S]*<\/tfoot>/);
  assert.match(out, /สะสมตั้งแต่ต้น ถึง 19 ธ\.ค\. 69/);
  assert.ok(!/NaN|undefined/.test(out));
  const month = String(khetSumTpl(khetSummary(rows, '1999-01'), { mode: 'month', month: '1999-01', months: ['1999-01'], today: '2026-12-19' }));
  assert.match(month, /<select[^>]*id="ov-summonth"/);
  assert.match(month, /<option value="1999-01" selected>ม\.ค\. 2542<\/option>/);
  assert.equal((month.match(/data-sumkhet=/g) || []).length, KHETS.length, 'every khet row, all zero');
  assert.match(plain(month), /<tfoot>[\s\S]*<td class="n">0<\/td>/);
});

test('money split by งวด kind: revenue card, pin card, growth chart', async () => {
  const { paidByKind, sideTpl } = await import('../assets/js/views/overview.js');
  const { popupHtml } = await import('../assets/js/views/thmap.js');
  const { growthSeries } = await import('../assets/js/growth.js');
  const { growthTpl, layers } = await import('../assets/js/views/growth.js');
  const { ITEM_KEYS, ITEM_NAME } = await import('../assets/js/rules.js');
  const { baht } = await import('../assets/js/format.js');
  const s = khetSummary(rows).sum;
  // revenue card: four rows under รับชำระแล้ว that add up to it
  const sub = plain(paidByKind(rows));
  for (const k of ITEM_KEYS) assert.ok(sub.includes(`${ITEM_NAME[k]}</span><b>${baht(Math.round(s[k]))}</b>`), k);
  assert.match(plain(sideTpl(rows, rows, {})), /รับชำระแล้ว<\/span><b>[^<]*<\/b><\/div><div class="ov-legsub"/);
  assert.equal(ITEM_NAME.y1, 'รายได้ค่าธรรมเนียมขอใช้ไฟฟ้า');
  // pin card: only kinds with money
  const r = live.find((x) => itemsOf(x).some((i) => i.amount > 0) && itemsOf(x).some((i) => !(i.amount > 0)));
  const pop = popupHtml(r);
  for (const it of itemsOf(r)) assert.equal(pop.includes(`<span>${ITEM_NAME[it.key]}</span>`), it.amount > 0, it.key);
  // growth: money per kind adds up to the month total; the switch only shows for money
  const g = growthSeries(rows, 'money', '2026-12-19');
  g.months.forEach((_, i) => assert.ok(Math.abs(ITEM_KEYS.reduce((n, k) => n + g.byItem[k][i], 0) - g.total[i]) < 0.005));
  assert.equal(growthSeries(rows, 'count', '2026-12-19').byItem, null);
  const ui = { metric: 'money', split: 'item', cmp: 'prev', month: null, khet: null, today: '2026-12-19', width: 600 };
  assert.deepEqual(layers(g, ui).map((l) => l.key), ITEM_KEYS);
  assert.deepEqual(layers(g, { ...ui, khet: 'กฟน.2' }).map((l) => l.key), ITEM_KEYS, 'kinds stay split inside a khet');
  assert.equal(layers(g, { ...ui, split: 'region', khet: 'กฟน.2' }).length, 1);
  const out = String(growthTpl(g, ui));
  // no split switch: the picked month is broken down by ภาค and, for money, by kind, without hovering
  assert.doesNotMatch(out, /data-seg="split"|data-seg="cmp"/);
  assert.match(out, /<div class="g-break">[\s\S]*แยกตามภาค ·[\s\S]*แยกตามประเภทเงิน ·[\s\S]*ค่า Hotline เชื่อมสาย/);
  const cnt = String(growthTpl(growthSeries(rows, 'count', '2026-12-19'), { ...ui, metric: 'count' }));
  assert.match(cnt, /แยกตามภาค ·/); assert.doesNotMatch(cnt, /แยกตามประเภทเงิน/);
});
