import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { buildHash } from '../assets/js/filters.js';
import { esc } from '../assets/js/format.js';
import { byKhet, countByGroup } from '../assets/js/rules.js';
import { render } from '../assets/js/views/overview.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const route = (filters = {}) => ({ view: 'overview', id: null, filters });
const khet0 = byKhet(rows)[0].khet;

test('overview basics', () => {
  const out = String(render(state, route()));
  assert.match(out, /เก็บแล้ว/); assert.match(out, /รอชำระ/); assert.match(out, /ยังไม่ออกบิล/);
  assert.match(out, /Y1 งานมิเตอร์/); assert.match(out, /ปริมาณงานแยกเขต/); assert.match(out, /ใกล้ครบกำหนด/);
  assert.match(out, /ล้าน/);
  assert.ok(out.includes(`href="${esc(buildHash('list', { group: 'pending' }))}"`));
  assert.ok(out.includes(`href="${esc(buildHash('list', { khet: khet0 }))}"`));
  assert.ok(!out.includes('<b>&"'));
  assert.ok(!/NaN|undefined/.test(out));
});

test('overview khet filter', () => {
  const out = String(render(state, route({ khet: khet0 })));
  const sub = rows.filter((r) => r.khet === khet0);
  const other = byKhet(rows)[1].khet;
  assert.ok(out.includes(`href="${esc(buildHash('list', { khet: khet0, group: 'pending' }))}"`));
  assert.ok(!out.includes(`href="${esc(buildHash('list', { khet: other }))}"`));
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
  for (const f of ['฿749,500', '฿716,750', '฿886,250', '฿67,000', '฿2,170,000', '฿60,500', '฿55,000']) {
    assert.ok(out.includes(f), f);
  }
  assert.match(out, /ไม่ทราบสถานะ 1 สาขา/);
});
