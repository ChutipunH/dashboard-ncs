// The one-screen capture page: khet menu, a khet's figures and branches, the all-khet summary.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash, buildHash } from '../assets/js/filters.js';
import { KHETS, khetSummary, revenueByMoney, isCancelled } from '../assets/js/rules.js';
import { baht } from '../assets/js/format.js';
import snap, { railTpl, khetPanelTpl, allKhetsTpl } from '../assets/js/views/snap.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const T = '2026-12-19';
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: T };
const K = rows.find((r) => r.khet && !isCancelled(r)).khet;

test('snap link: the khet travels in the link', () => {
  assert.deepEqual(parseHash('#/snap'), { view: 'snap', id: null, filters: {} });
  assert.deepEqual(parseHash(buildHash('snap', { khet: 'กฟน.2' })), { view: 'snap', id: null, filters: { khet: 'กฟน.2' } });
  assert.equal(buildHash('snap', {}), '#/snap');
});

test('khet menu: all khets always listed, the picked one marked', () => {
  const out = String(railTpl(rows, K));
  for (const k of KHETS) assert.ok(out.includes(`>${k}</span>`), k);
  assert.match(out, />ทุกเขต<\/span>/);
  assert.equal((out.match(/aria-current="page"/g) || []).length, 1);
  assert.match(out, new RegExp(`class="sn-k on[^"]*" href="#/snap\\?khet=[^"]+" aria-current="page">\\s*<span class="sn-kn">${K.replace(/\./g, '\\.')}`));
});

test('khet panel: figures match the shared rules, every branch listed, cancelled left out', () => {
  const inK = rows.filter((r) => r.khet === K);
  const out = String(khetPanelTpl(state, K));
  const m = revenueByMoney(inK);
  assert.ok(out.includes(baht(Math.round(m.collected))), 'paid');
  assert.ok(out.includes(baht(Math.round(m.awaiting))), 'awaiting');
  const live = inK.filter((r) => !isCancelled(r));
  assert.equal((out.match(/<tr><td class="n">/g) || []).length, live.length);
  for (const r of inK.filter(isCancelled)) assert.ok(!out.includes(`>${r.branchCode}</small>`), 'cancelled not in the table');
  assert.equal(khetSummary(inK).rows.find((e) => e.khet === K).count, live.length);
});

test('nothing private on the page', () => {
  const out = String(snap.render(state, { filters: { khet: K } })) + String(snap.render(state, { filters: {} }));
  assert.doesNotMatch(out, /\b\d{10,12}\b/, 'no electricity account numbers');
  assert.doesNotMatch(out, /เบอร์|โทร|หมายเหตุ|\bCA\b/);
});

test('all khets: the per-khet summary with a total row', () => {
  const out = String(allKhetsTpl(state));
  const sum = khetSummary(rows);
  for (const k of KHETS) assert.ok(out.includes(`>${k}</a>`), k);
  assert.match(out, /<tfoot><tr><th class="l">รวม<\/th><td>/);
  assert.ok(out.includes(sum.sum.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })));
  assert.match(String(snap.render(state, { filters: {} })), /<h1>สรุปงานทุกเขต<\/h1>/);
});

test('an empty khet says so instead of an empty table', () => {
  const empty = KHETS.find((k) => !rows.some((r) => r.khet === k));
  assert.match(String(khetPanelTpl(state, empty)), /ยังไม่มีงานที่มีหนังสืออ้างอิงในเขตนี้/);
});
