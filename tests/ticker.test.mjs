import test from 'node:test';
import assert from 'node:assert/strict';
import { tick, fmtTick, readTicks, runTicks, between } from '../assets/js/views/ticker.js';

// a figure as the page holds it: data-* attributes and its text
const fig = (key, v, f = 'int', text = fmtTick(f, v)) => ({ dataset: { tick: key, v: String(v), f }, textContent: text });
const box = (...els) => ({ querySelectorAll: () => els });

test('tick writes the final figure in the formats the cards already use', () => {
  assert.equal(String(tick('a', 1234567, 'baht')), '<data class="tick" value="1234567" data-tick="a" data-v="1234567" data-f="baht">฿1,234,567</data>');
  assert.match(String(tick('b', 85, 'pct')), />85%</);
  assert.match(String(tick('c', 1500.5, 'amt')), />1,500.50</);
  assert.match(String(tick('d', 0, 'amt')), />–</);
  assert.match(String(tick('e', NaN)), /data-v="0"[^>]*>0</);
});

test('readTicks reads what is on screen, mid-run values included', () => {
  const a = fig('a', 100), b = fig('b', 50);
  b.dataset.now = '20';
  assert.deepEqual([...readTicks(box(a, b))], [['a', 100], ['b', 20]]);
});

test('runTicks runs changed figures from the old value to the new one and ends exact', () => {
  let t = 0; const q = [];
  const raf = (fn) => { q.push(fn); return q.length; };
  const a = fig('a', 1000, 'baht'), same = fig('s', 7), fresh = fig('n', 9);
  runTicks([box(a, same, fresh)], new Map([['a', 0], ['s', 7]]), { ms: 800, raf, caf: () => {}, now: () => t });
  assert.equal(a.textContent, '฿0', 'starts at the old value');
  t = 400; q.shift()();
  assert.equal(a.textContent, fmtTick('baht', between(0, 1000, 0.5)));
  assert.ok(Number(a.dataset.now) > 500, 'eases out: past halfway at half time');
  t = 800; q.shift()();
  assert.equal(a.textContent, '฿1,000');
  assert.equal(a.dataset.now, undefined);
  assert.equal(q.length, 0, 'stops when done');
  assert.equal(same.textContent, '7', 'unchanged figures are left alone');
  assert.equal(fresh.textContent, '9', 'a figure with no old value just shows');
});

test('stopping a run puts every figure at its final value', () => {
  const a = fig('a', 50);
  const stop = runTicks([box(a)], new Map([['a', 10]]), { raf: () => 1, caf: () => {}, now: () => 0 });
  assert.equal(a.textContent, '10');
  stop();
  assert.equal(a.textContent, '50');
  assert.equal(a.dataset.now, undefined);
});

test('the donut arcs run with the figures: length and start move together, ending exact', () => {
  const attrs = {};
  const arc = { dataset: { arc: 'collected', len: '200.00', off: '0.00', c: '326.73' }, setAttribute: (k, v) => { attrs[k] = v; } };
  const root = { querySelectorAll: (sel) => (sel === '[data-arc]' ? [arc] : []) };
  const from = readTicks({ querySelectorAll: (sel) => (sel === '[data-arc]' ? [{ dataset: { arc: 'collected', len: '100', off: '10' } }] : []) });
  assert.deepEqual(from.get('arc:collected'), [100, 10]);
  let t = 0; const q = [];
  runTicks([root], from, { ms: 1000, raf: (fn) => q.push(fn), caf: () => {}, now: () => t });
  assert.equal(attrs['stroke-dasharray'], '100.00 326.73');
  assert.equal(attrs['stroke-dashoffset'], '-10.00');
  t = 500; q.shift()();
  assert.ok(Number(arc.dataset.nowLen) > 150, 'part way, eased');
  t = 1000; q.shift()();
  assert.equal(attrs['stroke-dasharray'], '200.00 326.73');
  assert.equal(attrs['stroke-dashoffset'], '0.00');
  assert.equal(arc.dataset.nowLen, undefined);
});

test('figures are not spans: the cards shrink and fade their label spans (status, donut, phone)', async () => {
  const { statusTpl, sideTpl } = await import('../assets/js/views/overview.js');
  const rows = [{ id: 'a', khet: 'กฟน.1', group: 'done', status: 'ชำระครบทุกรายการ', total: 100, y1: 100, y1Bucket: 'collected' }];
  for (const out of [String(statusTpl(rows)), String(sideTpl(rows, rows, {}))]) assert.doesNotMatch(out, /<span class="tick"/);
  assert.match(String(sideTpl(rows, rows, {})), /<b><data class="tick"[^>]*data-tick="rev\.pct"/);
});
