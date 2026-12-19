import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { buildHash } from '../assets/js/filters.js';
import { esc } from '../assets/js/format.js';
import { byKhet, countByGroup, revenueByMoney } from '../assets/js/rules.js';
import { baht } from '../assets/js/format.js';
import { render } from '../assets/js/views/overview.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const route = (filters = {}) => ({ view: 'overview', id: null, filters });
const khet0 = byKhet(rows)[0].khet;

test('overview basics', () => {
  const out = String(render(state, route()));
  assert.match(out, /รับชำระแล้ว/); assert.match(out, /รอชำระ/); assert.match(out, /ยังไม่ออกบิล/);
  assert.match(out, /aria-label="ปริมาณงานแยกเขต"/); assert.doesNotMatch(out, /ปริมาณงานแยกเขต \(สาขา\)<\/h2>/); assert.match(out, /ใกล้ครบกำหนด/);
  assert.ok(out.includes(`href="${esc(buildHash('list', { group: 'pending' }))}"`));
  assert.ok(!out.includes('<b>&"'));
  assert.ok(!/NaN|undefined/.test(out));
});

test('overview khet filter', () => {
  const out = String(render(state, route({ khet: khet0 })));
  const sub = rows.filter((r) => r.khet === khet0);
  assert.ok(out.includes(`href="${esc(buildHash('list', { khet: khet0, group: 'pending' }))}"`));
  assert.ok(out.includes(`>${countByGroup(sub).pending}<`));
  assert.ok(!/NaN|undefined/.test(out));
});

test('overview empty state has no NaN', () => {
  const out = String(render({ ...state, rows: [] }, route()));
  assert.ok(!/NaN|undefined/.test(out));
  assert.match(out, /ไม่มีงานใกล้ครบกำหนด/);
});

test('overview upcoming tags and escaping', () => {
  const out = String(render(state, route()));
  assert.match(out, /เลยกำหนด \d+ วัน|อีก \d+ วัน|วันนี้/);
  assert.ok(!out.includes('<script>x'));
});

test('overview money figures and unknown line', () => {
  const out = String(render(state, route()));
  assert.ok(!out.includes('฿฿'));
  for (const f of ['฿749,500', '฿716,750', '฿886,250', '฿2,352,500']) { // by-type figures were cut with the type pane
    assert.ok(out.includes(f), f);
  }
  assert.match(out, /ไม่ทราบสถานะ 1 สาขา/);
});

const coll = revenueByMoney(rows);
const khetsInOrder = (out) => [...out.matchAll(/data-khet="([^"]*)"/g)].map((m) => m[1]);

test('overview hero is collected revenue with year label', () => {
  const out = String(render(state, route()));
  assert.match(out, />รายได้รวม</);
  assert.ok(out.includes(`>${baht(Math.round(coll.collected))}<`));
  assert.match(out, /จากมูลค่างานทั้งหมด/);
  assert.ok(out.includes(Math.round((coll.collected / coll.total) * 100) + '%'));
  const y = String(render(state, route({ year: '2026' })));
  assert.match(y, />รายได้รวม ปี 2569</);
});

test('overview: declutter, map tag hidden until a khet is chosen', () => {
  for (const o of [String(render(state, route())), String(render(state, route({ year: '2026' })))]) {
    for (const w of ['ไม่มีพิกัด', 'ทุกเขต', 'เก็บเงินแล้ว', 'เก็บแล้ว']) assert.ok(!o.includes(w), w);
    assert.match(o, /class="ov-maptag"[^>]*hidden/);
  }
  const k = String(render(state, route({ khet: khet0 })));
  assert.doesNotMatch(k, /class="ov-maptag"[^>]*hidden/);
  assert.ok(k.includes('ดูรายการ'));
  assert.doesNotMatch(k, /ไม่มีพิกัด/);
});

test('overview khet columns: fixed order, region names, others last', () => {
  const out = String(render(state, route()));
  const order = khetsInOrder(out);
  const fixed = ['กฟน.', 'กฟฉ.', 'กฟก.', 'กฟต.'].flatMap((p) => [1, 2, 3].map((n) => p + n));
  assert.deepEqual(order.slice(0, 12), fixed);
  assert.ok(order.length > 12, 'fixture khets follow as others');
  for (const w of ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'กลาง', 'ใต้']) assert.ok(!out.includes(w), w);
  for (const p of ['กฟน.', 'กฟฉ.', 'กฟก.', 'กฟต.']) assert.ok(out.includes(`<div class="ov-grp-lb">${p}</div>`), p);
  assert.match(out, /class="ov-col[^"]*"[^>]*aria-label="กฟน\.1: คงค้าง 0, ระหว่างเก็บเงิน 0, เก็บเงินครบ 0, รวม 0"/);
});

test('overview status links keep khet and year', () => {
  const out = String(render(state, route({ khet: khet0, year: '2026' })));
  assert.ok(out.includes(`href="${esc(buildHash('list', { khet: khet0, year: '2026', group: 'done' }))}"`));
});

test('overview empty rows: zero ring, no NaN, XSS name escaped', () => {
  const out = String(render({ ...state, rows: [] }, route()));
  assert.match(out, /0%/);
  assert.ok(!/NaN|undefined/.test(out));
  const full = String(render(state, route()));
  assert.ok(!/<script/i.test(full));
});

test('overview: year chips live inside the map box', () => {
  const out = String(render(state, route({ year: '2026' })));
  const box = out.slice(out.indexOf('class="ov-mapbox"'), out.indexOf('class="ov-maptag"'));
  assert.match(box, /ปีงาน/);
  assert.match(box, /class="chip on"[^>]*>2569</);
  assert.equal((out.match(/ปีงาน/g) || []).length, 1);
});
