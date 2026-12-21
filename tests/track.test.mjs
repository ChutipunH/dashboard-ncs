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
  const out = String(railTpl(rows, K));
  assert.doesNotMatch(out, /tk-late/, 'no red count badges in the menu');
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

test('step, days in the step and the due date sit in their own columns', () => {
  const r = { ...rows.find((x) => x.khet === K && !isCancelled(x)), id: 'S1', khet: 'กฟน.1', status: 'รอออกใบแจ้งหนี้', opStatus: '', refDate: '2026-11-01',
    st: { y1: 'รอออกใบแจ้งหนี้', y2: 'รอออกใบแจ้งหนี้', y3: 'รอออกใบแจ้งหนี้' }, inv: {}, pay: {} };
  const out = String(khetPanelTpl({ ...state, rows: [r] }, 'กฟน.1'));
  assert.match(out, /<b>รอออกใบแจ้งหนี้<\/b>/);
  assert.match(out, /<td class="wait"><em class="tk-pill lv-late">48 วัน<\/em><\/td>/);
  assert.match(out, /<th>ค้างขั้นนี้มาแล้ว<\/th>/);
  assert.doesNotMatch(out, /<th>จ่ายไฟ<\/th>/, 'the power-on column is gone; the step says it');
  assert.match(out, /<svg viewBox/, 'Y1–Y3 circles carry an icon');
  assert.match(out, /<i class="now"><\/i>/);
  assert.doesNotMatch(out, /class="now lv-/, 'step marks say where, not how urgent (yellow there read as รอชำระ)');
  assert.match(out, /class="lvr-late"/);
  const none = String(khetPanelTpl({ ...state, rows: [{ ...r, refDate: null }] }, 'กฟน.1'));
  assert.match(none, /ไม่มีวันที่ได้หนังสือ/);
});

test('waiting for power-on: days since payment plain, days to the due date boxed', () => {
  const r = { ...rows.find((x) => x.khet === K && !isCancelled(x)), id: 'P1', khet: 'กฟน.1', status: 'ชำระครบทุกรายการ', opStatus: '', powerOn: 'ยังไม่จ่ายไฟ', actualCompletionDate: null,
    refDate: '2026-09-01', targetDate: '2026-12-24', st: { y1: 'ชำระแล้ว', y2: 'ชำระแล้ว', y3: 'ชำระแล้ว' },
    inv: { y1: '2026-10-01', y2: '2026-10-01', y3: '2026-10-01' }, pay: { y1: '2026-11-19', y2: '2026-11-19', y3: '2026-11-19' } };
  const s = jobStage(r, T);
  assert.equal(s.step, 'power');
  const out = String(khetPanelTpl({ ...state, rows: [r] }, 'กฟน.1'));
  assert.match(out, /<td class="wait"><span class="tk-plain">30 วัน<\/span><\/td>/);
  assert.match(out, /<em class="tk-pill lv-warn">อีก 5 วัน<\/em>/);
  assert.match(out, /ควรเร่ง 1 งาน/);
  const late = String(khetPanelTpl({ ...state, rows: [{ ...r, targetDate: '2026-12-16' }] }, 'กฟน.1'));
  assert.match(late, /<em class="tk-pill lv-late">เลย 3 วัน<\/em>/);
  assert.match(late, /เลยกำหนดจ่ายไฟ 1 งาน/);
  assert.doesNotMatch(late, /กำหนดเสร็จ/);
});

test('urgency words: ทันเวลา / ควรเร่ง / ล่าช้า, never ใกล้ or เกินเกณฑ์', () => {
  const out = String(track.render(state, { filters: {} })) + String(track.render(state, { filters: { khet: K } }));
  for (const w of ['ทันเวลา', 'ควรเร่ง', 'ล่าช้า']) assert.ok(out.includes(w), w);
  assert.doesNotMatch(out, /ใกล้|เกินเกณฑ์|ปกติ</);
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

test('step filter: the link carries khet and step; unknown steps are dropped', () => {
  assert.deepEqual(parseHash('#/track?khet=กฟน.2&step=pay').filters, { khet: 'กฟน.2', step: 'pay' });
  assert.deepEqual(parseHash('#/track?step=nope').filters, {});
  assert.equal(buildHash('track', { step: 'power' }), '#/track?step=power');
  assert.equal(buildHash('track', { khet: 'กฟน.2', step: 'x' }), '#/track?khet=%E0%B8%81%E0%B8%9F%E0%B8%99.2');
});

test('step filter: a card keeps only its step, marks itself, and picking it again clears it', () => {
  const live = rows.filter((r) => r.khet === K && !isCancelled(r));
  const steps = live.map((r) => jobStage(r, T).step);
  const st = ['invoice', 'pay', 'power', 'powered'].find((x) => steps.includes(x));
  const out = String(khetPanelTpl(state, K, st));
  const n = [...out.matchAll(/<td class="l nm">/g)].length;
  assert.equal(n, steps.filter((x) => x === st).length);
  assert.match(out, new RegExp(`<a class="tk-card[^"]* on" href="#/track\\?khet=[^"]+" aria-current="true"`));
  assert.equal((out.match(/aria-current="true"/g) || []).length, 1);
  assert.match(out, /ดูทุกขั้น ×/);
  const all = String(khetPanelTpl(state, K));
  assert.equal([...all.matchAll(/<td class="l nm">/g)].length, live.length);
  assert.match(all, new RegExp(`href="#/track\\?khet=[^"]+&amp;step=${st}"|href="#/track\\?khet=[^"]+&step=${st}"`));
  // the khet menu keeps the picked step
  assert.match(String(railTpl(rows, K, st)), new RegExp(`step=${st}`));
});

test('step filter on ทุกเขต: the right-hand list becomes every job at that step, its column lit', () => {
  const out = String(allKhetsTpl(state, 'powered'));
  assert.match(out, /<h2>งานขั้นจ่ายไฟแล้ว <span>\d+ งาน/);
  assert.match(out, /<th class="on">จ่ายไฟแล้ว<\/th>/);
});
