import test from 'node:test';
import assert from 'node:assert/strict';
import { monthsBetween, growthSeries, growthCompare, thaiMonth } from '../assets/js/growth.js';
import { growthTpl, smoothPath } from '../assets/js/views/growth.js';
import { statusTpl } from '../assets/js/views/overview.js';

const row = (o = {}) => ({
  startDate: null, khet: null,
  amounts: { y1: 0, y2: 0, y3: 0, extra: 0 }, pay: { y1: null, y2: null, y3: null, extra: null },
  st: { y1: '', y2: '', y3: '' }, ...o,
});
const rows = [
  row({ startDate: '2026-09-05', khet: 'กฟต.2' }),
  row({ startDate: '2026-09-20', khet: 'กฟน.1' }),
  row({ startDate: '2026-11-02', khet: null }),
  row({ startDate: null, khet: 'กฟก.1' }),
];

test('monthsBetween', () => {
  assert.deepEqual(monthsBetween('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.deepEqual(monthsBetween('2026-05', '2026-05'), ['2026-05']);
  assert.deepEqual(monthsBetween('2026-06', '2026-05'), []);
});

test('growthSeries count', () => {
  const s = growthSeries(rows, 'count', '2026-12-19');
  assert.deepEqual(s.months, ['2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(s.byRegion['กฟต.'], [1, 0, 0, 0]);
  assert.deepEqual(s.byRegion['กฟน.'], [1, 0, 0, 0]);
  assert.deepEqual(s.byRegion['อื่น ๆ'], [0, 0, 1, 0]);
  assert.deepEqual(s.byRegion['กฟก.'], [0, 0, 0, 0]);
  assert.deepEqual(s.total, [2, 0, 1, 0]);
  assert.deepEqual(s.cum, [2, 2, 3, 3]);
  assert.equal(growthSeries([row()], 'count', '2026-12-19'), null);
  assert.equal(growthSeries([], 'money', '2026-12-19'), null);
});

test('growthSeries extends to today month even when data ends earlier', () => {
  const s = growthSeries([row({ startDate: '2026-12-01' })], 'count', '2027-02-03');
  assert.deepEqual(s.months, ['2026-12', '2027-01', '2027-02']);
});

test('growthSeries money: collected งวด by pay month, งานเพิ่ม included', () => {
  const r = row({
    khet: 'กฟฉ.3',
    amounts: { y1: 100, y2: 200, y3: 400, extra: 800 },
    inv: { y1: null, y2: null, y3: null, extra: '2026-11-01' },
    pay: { y1: '2026-10-10', y2: '2026-11-05', y3: null, extra: '2026-11-06' },
    st: { y1: 'ชำระแล้ว', y2: 'ออกใบแจ้งหนี้แล้ว', y3: 'ชำระแล้ว' },
  });
  const s = growthSeries([r], 'money', '2026-11-20');
  assert.deepEqual(s.months, ['2026-10', '2026-11']);
  assert.deepEqual(s.byRegion['กฟฉ.'], [100, 800]);
  assert.deepEqual(s.cum, [100, 900]);
  // y3 says ชำระแล้ว but has no pay date: counted in totals, reported as undated
  assert.deepEqual(s.undated, { count: 1, amount: 400 });
});

test('growthTpl money mode notes undated งวด only when there are some', () => {
  const r = row({ khet: 'กฟน.1', amounts: { y1: 100, y2: 400, y3: 0, extra: 0 },
    pay: { y1: '2026-10-10', y2: null, y3: null, extra: null }, st: { y1: 'ชำระแล้ว', y2: 'ชำระแล้ว', y3: '' } });
  const s = growthSeries([r], 'money', '2026-11-20');
  assert.match(String(growthTpl(s, { metric: 'money', cmp: 'prev', month: null, khet: null, today: '2026-11-20', width: 800 })), /มี 1 งวดที่ชำระแล้วแต่ยังไม่มีวันที่ชำระ \(฿400\)/);
  const ok = growthSeries([{ ...r, st: { y1: 'ชำระแล้ว', y2: '', y3: '' } }], 'money', '2026-11-20');
  assert.doesNotMatch(String(growthTpl(ok, { metric: 'money', cmp: 'prev', month: null, khet: null, today: '2026-11-20', width: 800 })), /g-note/);
});

test('growthCompare', () => {
  const s = growthSeries(rows, 'count', '2026-12-19'); // total [2,0,1,0] cum [2,2,3,3]
  const p0 = growthCompare(s, 0, 'prev');
  assert.equal(p0.cur, 2); assert.equal(p0.base, null); assert.equal(p0.diff, null);
  assert.equal(p0.pct, null); assert.equal(p0.cumBase, null); assert.equal(p0.cumPct, null);
  const p2 = growthCompare(s, 2, 'prev');
  assert.equal(p2.baseIndex, 1); assert.equal(p2.base, 0); assert.equal(p2.diff, 1); assert.equal(p2.pct, null);
  assert.equal(p2.cum, 3); assert.equal(p2.cumBase, 2); assert.equal(p2.cumPct, 50);
  const f2 = growthCompare(s, 2, 'first');
  assert.equal(f2.baseIndex, 0); assert.equal(f2.base, 2); assert.equal(f2.diff, -1); assert.equal(f2.pct, -50);
  assert.equal(f2.cumBase, 2);
});

test('thaiMonth', () => {
  assert.equal(thaiMonth('2026-12'), 'ธ.ค. 69');
  assert.equal(thaiMonth('2026-12', true), 'ธ.ค. 2569');
  assert.equal(thaiMonth('2026-01'), 'ม.ค. 69');
});

const ui = (o = {}) => ({ metric: 'count', cmp: 'prev', month: null, khet: null, today: '2026-12-19', width: 800, ...o });

test('growthTpl count mode', () => {
  const s = growthSeries(rows, 'count', '2026-12-19');
  const out = String(growthTpl(s, ui()));
  assert.ok(!out.includes('เทียบเดือนแรก') && !out.includes('data-seg="cmp"'), 'one comparison only: the month before');
  for (const t of ['การเติบโตรายเดือน', 'จำนวนงานใหม่', 'ยอดรับชำระ',
    'งานใหม่ ธ.ค. 2569', 'นับจากวันเริ่มงาน', 'เทียบกับ 1–19 พ.ย. 69', 'สะสมถึง ธ.ค. 2569',
    'เดือนนี้ยังไม่จบ (ข้อมูลถึงวันที่ 19)', 'กฟน.', 'กฟต.', '<svg']) assert.ok(out.includes(t), t);
  assert.match(out, /3 งาน/);
  assert.ok(!/NaN|undefined/.test(out));
});

test('growthTpl partial note only for current month; selected month', () => {
  const s = growthSeries(rows, 'count', '2026-12-19');
  const out = String(growthTpl(s, ui({ month: '2026-11' })));
  assert.ok(!out.includes('เดือนนี้ยังไม่จบ'));
  assert.ok(out.includes('งานใหม่ พ.ย. 2569'));
  assert.ok(out.includes('โตขึ้น') || out.includes('สะสมถึง พ.ย. 2569'));
});

test('growthTpl money mode, khet hides legend, null series', () => {
  const r = row({ khet: 'กฟฉ.3', amounts: { y1: 1500000, y2: 0, y3: 0, extra: 0 }, pay: { y1: '2026-11-05', y2: null, y3: null, extra: null }, st: { y1: 'ชำระแล้ว', y2: '', y3: '' } });
  const s = growthSeries([r], 'money', '2026-12-19');
  const out = String(growthTpl(s, ui({ metric: 'money', khet: 'กฟฉ.3' })));
  assert.ok(out.includes('การเติบโตรายเดือน · กฟฉ.3'));
  assert.ok(out.includes('นับจากวันที่รับชำระแต่ละงวด'));
  assert.ok(out.includes('฿1,500,000'));
  assert.ok(out.includes('1.5 ล.'));
  assert.ok(!out.includes('class="g-leg"'));
  assert.ok(String(growthTpl(null, ui())).includes('ยังไม่มีข้อมูล'));
});

test('growthTpl escapes khet', () => {
  const out = String(growthTpl(null, ui({ khet: '<img src=x>' })));
  assert.ok(!out.includes('<img src=x>'));
});

test('statusTpl keeps the unknown toggle while active even with zero unknown jobs', () => {
  const none = String(statusTpl([], {}));
  assert.ok(!none.includes('data-group="unknown"'));
  const active = String(statusTpl([], { group: 'unknown' }));
  assert.match(active, /data-group="unknown"[^>]*aria-pressed="true"/);
});

const nineMonths = () => growthSeries([row({ startDate: '2026-04-03', khet: 'กฟน.1' }), row({ startDate: '2026-12-02', khet: 'กฟต.2' })], 'count', '2026-12-19');
const axisLabels = (out) => [...out.matchAll(/<text class="axis[^"]*"[^>]*text-anchor="middle">([^<]*)<\/text>/g)].map((m) => m[1]);

test('narrow chart: month labels drop the year and thin out, selected/last kept', () => {
  const s = nineMonths();
  assert.equal(s.months.length, 9);
  const labels = axisLabels(String(growthTpl(s, ui({ width: 324 }))));
  assert.ok(labels.length > 0);
  assert.ok(!labels.some((l) => /\d/.test(l)), 'no year suffix');
  assert.ok(labels.filter(Boolean).length < 18, 'thinned');
  assert.ok(labels.includes('ธ.ค.'));
  const sel = axisLabels(String(growthTpl(s, ui({ width: 324, month: '2026-05' }))));
  assert.ok(sel.includes('พ.ค.'));
});

test('wide chart keeps year in month labels', () => {
  const labels = axisLabels(String(growthTpl(nineMonths(), ui({ width: 900 }))));
  assert.ok(labels.includes('ธ.ค. 69'));
});

test('legend hides อื่น ๆ when it has no data', () => {
  const s = growthSeries([row({ startDate: '2026-12-02', khet: 'กฟต.2' })], 'count', '2026-12-19');
  assert.ok(!String(growthTpl(s, ui())).includes('อื่น ๆ'));
  const s2 = growthSeries([row({ startDate: '2026-12-02', khet: null })], 'count', '2026-12-19');
  assert.ok(String(growthTpl(s2, ui())).includes('อื่น ๆ'));
});

test('money growth adds up to the hero ยอดรับชำระ (plus undated งวด)', async () => {
  const { readFileSync } = await import('node:fs');
  const { normalizeRows } = await import('../assets/js/data.js');
  const { revenueByMoney } = await import('../assets/js/rules.js');
  const fx = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
  const s = growthSeries(fx, 'money', '2026-12-19');
  assert.equal(s.cum.at(-1) + s.undated.amount, revenueByMoney(fx).collected);
});

test('money mode with only undated collected งวด still shows the note', () => {
  const r = row({ khet: 'กฟน.1', amounts: { y1: 500, y2: 0, y3: 0, extra: 0 }, st: { y1: 'ชำระแล้ว', y2: '', y3: '' } });
  const s = growthSeries([r], 'money', '2026-11-20');
  assert.deepEqual(s.months, []);
  assert.deepEqual(s.undated, { count: 1, amount: 500 });
  const out = String(growthTpl(s, ui({ metric: 'money' })));
  assert.match(out, /ยังไม่มีข้อมูล/);
  assert.match(out, /มี 1 งวดที่ชำระแล้วแต่ยังไม่มีวันที่ชำระ \(฿500\)/);
  assert.doesNotMatch(String(growthTpl(null, ui({ metric: 'money' }))), /g-note/);
});

test('monthly chart: bars by default, a line on request, months in the same places', () => {
  const s = growthSeries(rows, 'count', '2026-12-19');
  const bar = String(growthTpl(s, ui()));
  const line = String(growthTpl(s, ui({ chart: 'line' })));
  const chart1 = (out) => out.slice(out.indexOf('<div id="g-bar">'), out.indexOf('<div id="g-line">'));
  assert.match(bar, /data-seg="chart"[^>]*>.*?data-v="bar" class="on" aria-pressed="true">แท่ง</s);
  assert.match(chart1(bar), /<rect x=/, 'bars are drawn');
  assert.doesNotMatch(chart1(line), /<rect x=/, 'no bars in line mode, only hit areas');
  assert.match(chart1(line), /<path class="g-ln" d="M/);
  assert.match(line, /data-v="line" class="on" aria-pressed="true">เส้น</);
  const labels = (c) => [...c.matchAll(/<text class="axis(?: selm)?" x="([\d.]+)" y="\d+" text-anchor="middle">/g)].map((m) => m[1]);
  assert.deepEqual(labels(chart1(line)), labels(chart1(bar)), 'month labels sit where the bars were');
  assert.ok(!/NaN|undefined/.test(line));
});

test('running total chart: one line, the running total only', () => {
  const s = growthSeries(rows, 'count', '2026-12-19');
  const out = String(growthTpl(s, ui()));
  const chart2 = out.slice(out.indexOf('<div id="g-line">'));
  assert.equal((chart2.match(/<path class="g-ln/g) || []).length, 1);
  assert.match(out, /<div class="ttl">ยอดสะสม<\/div>/);
  assert.doesNotMatch(chart2, /รายเดือน|g-key|g-end/);
});

test('smoothPath: through the real points, never under the zero line, one point is fine', () => {
  const pts = [[0, 100], [10, 100], [20, 20], [30, 100], [40, 60]]; // y 100 is the zero line
  const d = smoothPath(pts);
  assert.match(d, /^M0\.0 100\.0C/);
  assert.match(d, /40\.0 60\.0$/);
  const ys = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => +m[2]);
  assert.ok(Math.max(...ys) <= 100, 'no control point dips below 0');
  assert.ok(Math.min(...ys) >= 20, 'no overshoot above the peak');
  assert.equal(smoothPath([[5, 7]]), 'M5.0 7.0');
  assert.equal(smoothPath([]), '');
});

test('line charts: every month point carries its number', () => {
  const s = growthSeries(rows, 'count', '2026-12-19');
  const out = String(growthTpl(s, ui({ chart: 'line' })));
  const chart1 = out.slice(out.indexOf('<div id="g-bar">'), out.indexOf('<div id="g-line">'));
  const chart2 = out.slice(out.indexOf('<div id="g-line">'));
  const nums = (c) => [...c.matchAll(/<text class="vlab"[^>]*>([^<]*)</g)].map((m) => m[1]);
  assert.deepEqual(nums(chart1), s.total.map(String));
  assert.deepEqual(nums(chart2), s.cum.map(String));
});
