// ติดตามงาน: khet menu, each job's step and urgency, the all-khet counts and the jobs to push.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash, buildHash } from '../assets/js/filters.js';
import { KHETS, isCancelled, jobStage, stageOrder, revenueByMoney } from '../assets/js/rules.js';
import { baht } from '../assets/js/format.js';
import track, { railTpl, khetPanelTpl, allKhetsTpl } from '../assets/js/views/track.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const T = '2026-12-19';
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: T };
const K = rows.find((r) => r.khet && !isCancelled(r)).khet;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('track link: the khet travels in the link', () => {
  assert.deepEqual(parseHash('#/track'), { view: 'track', id: null, filters: {} });
  assert.deepEqual(parseHash(buildHash('track', { khet: 'กฟน.2' })), { view: 'track', id: null, filters: { khet: 'กฟน.2' } });
  assert.equal(buildHash('track', {}), '#/track');
  assert.equal(parseHash('#/snap').view, 'overview', 'the draft link is gone');
});

test('khet menu: all khets always listed, khets outside the 12 too, the picked one marked', () => {
  const out = String(railTpl(rows, K, T));
  for (const k of KHETS) assert.ok(out.includes(`>${k}</span>`), k);
  assert.match(out, />ทุกเขต<\/span>/);
  assert.equal((out.match(/aria-current="page"/g) || []).length, 1);
  assert.match(out, new RegExp(`class="tk-k on[^"]*" href="#/track\\?khet=[^"]+" aria-current="page">\\s*<span class="tk-kn">${esc(K)}`));
});

test('khet panel: every running job once, most urgent first, cancelled left out, money line matches', () => {
  const inK = rows.filter((r) => r.khet === K);
  const live = inK.filter((r) => !isCancelled(r));
  const out = String(khetPanelTpl(state, K));
  const names = [...out.matchAll(/<td class="l nm"><a href="#\/job\/([^"]+)">/g)].map((m) => m[1]);
  const want = live.map((r) => ({ id: r.id, s: jobStage(r, T) })).sort((a, b) => stageOrder(a.s, b.s)).map((x) => x.id);
  assert.equal(names.length, live.length);
  assert.deepEqual(new Set(names), new Set(want));
  assert.deepEqual(names.map((id) => jobStage(live.find((r) => r.id === id), T).level), want.map((id) => jobStage(live.find((r) => r.id === id), T).level), 'urgency order');
  assert.ok(out.includes(baht(Math.round(revenueByMoney(inK).collected))));
  assert.match(out, /<h1>ติดตามงาน · /);
});

test('the step cell names the step and its days', () => {
  const r = { ...rows.find((x) => x.khet === K && !isCancelled(x)), id: 'S1', khet: 'กฟน.1', status: 'รอออกใบแจ้งหนี้', opStatus: '', refDate: '2026-11-01',
    st: { y1: 'รอออกใบแจ้งหนี้', y2: 'รอออกใบแจ้งหนี้', y3: 'รอออกใบแจ้งหนี้' }, inv: {}, pay: {} };
  const out = String(khetPanelTpl({ ...state, rows: [r] }, 'กฟน.1'));
  assert.match(out, /<b>รอออกใบแจ้งหนี้<\/b> <em class="lv-late">48 วัน<\/em>/);
  assert.match(out, /class="lvr-late"/);
  const none = String(khetPanelTpl({ ...state, rows: [{ ...r, refDate: null }] }, 'กฟน.1'));
  assert.match(none, /ไม่มีวันที่ได้หนังสือ/);
});

test('nothing private on the page', () => {
  const out = String(track.render(state, { filters: { khet: K } })) + String(track.render(state, { filters: {} }));
  assert.doesNotMatch(out, /\b\d{10,12}\b/, 'no electricity account numbers');
  assert.doesNotMatch(out, /เบอร์|โทร|หมายเหตุ|\bCA\b/);
});

test('all khets: counts per step for the 12 khets with a total, and the jobs to push', () => {
  const out = String(allKhetsTpl(state));
  for (const k of KHETS) assert.ok(out.includes(`>${k}</a>`), k);
  assert.match(out, /<tfoot><tr><th class="l">รวม<\/th><td>/);
  assert.match(out, /<h2>งานที่ต้องเร่ง <span>\d+ งาน/);
  assert.match(String(track.render(state, { filters: {} })), /<h1>ติดตามงาน · ทุกเขต<\/h1>/);
});

test('an empty khet says so instead of an empty table', () => {
  const empty = KHETS.find((k) => !rows.some((r) => r.khet === k));
  assert.match(String(khetPanelTpl(state, empty)), /ยังไม่มีงานที่มีหนังสืออ้างอิงในเขตนี้/);
});
