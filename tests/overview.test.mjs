import test from 'node:test';
import assert from 'node:assert/strict';
import { plain } from './plain.mjs';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { buildHash } from '../assets/js/filters.js';
import { esc } from '../assets/js/format.js';
import { byKhet, countByGroup, revenueByMoney } from '../assets/js/rules.js';
import { baht } from '../assets/js/format.js';
import { render, scopeRows, sideTpl, statusTpl, dueTpl, jobsTpl, mapTagTpl, sharePct } from '../assets/js/views/overview.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const route = (filters = {}) => ({ view: 'overview', id: null, filters });
const khet0 = byKhet(rows)[0].khet;

test('overview basics', () => {
  const out = String(render(state, route()));
  assert.match(out, /รับชำระแล้ว/); assert.match(out, /รอชำระ/);
  // unbilled money is not drawn on the revenue card (owner, 2026-12-20); only the note names it
  const rev = out.match(/<section class="card ov-rev[\s\S]*?<\/section>/)[0].replace(/<p class="ov-revnote">[\s\S]*?<\/p>/, '');
  assert.doesNotMatch(rev, /ยังไม่ออกใบแจ้งหนี้|ยังไม่ออกบิล|#ff9ab8|#8fa8ff/);
  assert.match(out, /aria-labelledby="ov-kh-t"/); assert.match(out, /id="ov-kh-t">จำนวนงานแยกตามเขต</); assert.doesNotMatch(out, /ปริมาณงานแยกเขต \(สาขา\)<\/h2>/); assert.match(out, /กำหนดจ่ายไฟ/);
  assert.match(out, /<button[^>]*data-group="pending"/);
  assert.ok(!out.includes('<b>&"'));
  assert.ok(!/NaN|undefined/.test(out));
});

test('overview khet filter', () => {
  const out = String(render(state, route({ khet: khet0 })));
  const sub = rows.filter((r) => r.khet === khet0);
  assert.match(out, /<button[^>]*data-group="pending"/);
  assert.ok(out.includes(`>${countByGroup(sub).pending}<`));
  assert.ok(!/NaN|undefined/.test(out));
});

test('overview empty state has no NaN', () => {
  const out = String(render({ ...state, rows: [] }, route()));
  assert.ok(!/NaN|undefined/.test(out));
  assert.match(out, /ไม่มีงานที่เลยกำหนดหรือควรเร่ง/);
});

test('overview upcoming tags and escaping', () => {
  const out = String(render(state, route()));
  assert.match(out, /เลยกำหนด \d+ วัน|อีก \d+ วัน|วันนี้/);
  assert.ok(!out.includes('<script>x'));
});

test('overview money figures and unknown line', () => {
  const out = String(render(state, route()));
  assert.ok(!out.includes('฿฿'));
  for (const f of ['฿749,500', '฿716,750', '฿2,352,500']) assert.ok(out.includes(f), f); // total still includes unbilled
  // unbilled money is never a legend row or an arc, only the note that explains the gap to the total
  assert.match(out, /class="ov-revnote">มูลค่างานทั้งหมดรวมเงินที่ยังไม่ออกใบแจ้งหนี้ ฿886,250<br>นับเฉพาะงานที่มีหนังสืออ้างอิง ไม่รวมงานยกเลิก/);
  assert.match(plain(out), /ไม่ทราบสถานะ 1 งาน/);
});

const coll = revenueByMoney(rows);
const khetsInOrder = (out) => [...out.matchAll(/data-khet="([^"]*)"/g)].map((m) => m[1]);

test('overview hero is collected revenue with year label', () => {
  const out = String(render(state, route()));
  assert.match(out, />รับชำระแล้ว</);
  assert.doesNotMatch(out, /รายได้รวม/);
  assert.ok(out.includes(`>${baht(Math.round(coll.collected))}<`));
  assert.match(out, /จากมูลค่างานทั้งหมด/);
  assert.ok(out.includes(Math.round((coll.collected / coll.total) * 100) + '%'));
  const y = String(render(state, route({ year: '2026' })));
  assert.match(y, />รับชำระแล้ว ปี 2569</);
});

test('overview: declutter, map tag hidden until a khet is chosen', () => {
  for (const o of [String(render(state, route())), String(render(state, route({ year: '2026' })))]) {
    for (const w of ['ไม่มีพิกัด', 'ทุกเขต', 'เก็บเงินแล้ว', 'เก็บแล้ว', 'ดูรายการ</a>']) assert.ok(!o.includes(w), w);
    assert.match(o, /class="ov-maptag"[^>]*hidden/);
  }
  const k = String(render(state, route({ khet: khet0 })));
  assert.doesNotMatch(k, /class="ov-maptag"[^>]*hidden/);
  assert.ok(k.includes('✕ ทุกเขต'));
  assert.ok(!k.includes('ดูรายการ'));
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
  assert.match(out, /class="ov-col[^"]*"[^>]*aria-label="กฟน\.1: ยังไม่ออกใบแจ้งหนี้ 0, ระหว่างชำระ 0, ชำระครบ 0, รวม 0"/);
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

const sample = rows.map((r, i) => (i % 3 === 0 ? { ...r, khet: 'กฟต.2' } : r));
const T = state.today;

test('scopeRows filters khet and year only', () => {
  const a = scopeRows(sample, { khet: 'กฟต.2', group: 'done', q: 'zzz' }, T);
  assert.ok(a.length > 0 && a.every((r) => r.khet === 'กฟต.2'));
  const y = scopeRows(sample, { year: '2026' }, T);
  assert.ok(y.length > 0 && y.every((r) => String(r.startDate || r.targetDate).startsWith('2026')));
});

test('sideTpl title and selected column', () => {
  const f = { khet: 'กฟต.2' };
  const out = String(sideTpl(scopeRows(sample, f, T), sample, f));
  assert.match(out, /รับชำระแล้ว · กฟต\.2/);
  assert.match(out, /class="ov-col[^"]*\bsel\b[^"]*"[^>]*data-khet="กฟต\.2"/);
  assert.match(out, /class="ov-col[^"]*\bdim\b[^"]*"[^>]*data-khet="กฟน\.1"/);
  assert.match(String(sideTpl(sample, sample, { year: '2026' })), /รับชำระแล้ว ปี 2569</);
});

test('statusTpl status buttons with aria-pressed; dueTpl title follows the khet', () => {
  const sc = scopeRows(sample, {}, T);
  const out = String(statusTpl(sc, { group: 'pending' }));
  assert.match(out, /<button[^>]*data-group="pending"[^>]*aria-pressed="true"/);
  assert.match(out, /<button[^>]*data-group="done"[^>]*aria-pressed="false"/);
  assert.match(String(dueTpl(scopeRows(sample, { khet: 'กฟต.2' }, T), { khet: 'กฟต.2' }, T)), /กำหนดจ่ายไฟ · กฟต\.2/);
});

test('jobsTpl: every job until something is picked, khet list, links, q, escaping', () => {
  const none = String(jobsTpl(scopeRows(sample, {}, T), {}, T));
  assert.match(none, /<h2 class="ov-h">งานทั้งหมด · \d+ งาน<\/h2>/);
  assert.match(String(jobsTpl(scopeRows(sample, {}, T), { q: '   ' }, T)), /งานทั้งหมด/);
  assert.match(none, /<a class="ov-job" href="[^"]+"><span class="nm"><b>/, 'one line per job: name first');
  const f = { khet: 'กฟต.2' };
  const sc = scopeRows(sample, f, T);
  const out = String(jobsTpl(sc, f, T));
  assert.ok(out.includes(`งานในเขต กฟต.2 · ${sc.length} งาน`));
  assert.match(out, /ยังไม่ออกใบแจ้งหนี้ \d+ · ระหว่างชำระ \d+ · ชำระครบ \d+/);
  assert.ok(out.includes('href="#/job/B001"'));
  assert.match(out, /ยังไม่มียอด/);
  const rank = { pending: 0, collecting: 1, done: 2, unknown: 3 };
  const seq = [...out.matchAll(/badge st-(\w+)/g)].map((m) => rank[m[1]]);
  assert.ok(seq.length > 1 && seq.every((v, i) => i === 0 || seq[i - 1] <= v), 'pending first');
  const q = String(jobsTpl(scopeRows(sample, {}, T), { q: 'ตาก' }, T));
  // ตาก matches the branch name of B003 and the responsible office กฟจ.ตาก of B003 and B008
  assert.ok(q.includes('B003') && q.includes('B008') && !q.includes('B001'));
  assert.match(q, /งาน · 2 งาน/);
  assert.match(String(jobsTpl(scopeRows(sample, {}, T), { q: 'b-xss' }, T)), /&lt;b&gt;สาขา&lt;\/b&gt;/);
  assert.ok(!String(jobsTpl(scopeRows(sample, {}, T), { q: 'b-xss' }, T)).includes('<script'));
  assert.match(String(jobsTpl(scopeRows(sample, {}, T), { q: 'ไม่มีแน่นอน' }, T)), /ไม่พบ “ไม่มีแน่นอน”[\s\S]*data-clear="q">ล้างคำค้น/);
  const g = String(jobsTpl(scopeRows(sample, {}, T), { group: 'done' }, T));
  assert.ok(g.includes('B005') && !g.includes('B001'));
  assert.ok(!/NaN|undefined/.test(out));
});

test('mapTagTpl', () => {
  const f = { khet: 'กฟต.2' };
  const out = String(mapTagTpl(scopeRows(sample, f, T), f));
  assert.match(out, /กฟต\.2/); assert.match(out, /<button[^>]*id="ov-clrk"[^>]*>✕ ทุกเขต<\/button>/);
  assert.equal(String(mapTagTpl(sample, {})), '');
});

test('render: search box outside re-rendered part, keeps q', () => {
  const out = String(render(state, route({ q: 'ตาก' })));
  assert.match(out, /<input[^>]*type="search"[^>]*id="ov-q"[^>]*aria-label="ค้นหาชื่อสาขา รหัส หรือ กฟฟ\."[^>]*placeholder="ค้นหาชื่อสาขา รหัส หรือ กฟฟ\."/);
  assert.match(out, /id="ov-q"[^>]*value="ตาก"/);
  assert.match(out, /id="ov-jobsbody"/);
  // the search box comes first, outside the regions that are rewritten; it counts what it found
  assert.match(out, /<div class="ov-page">\s*<div class="ov-search[^"]*"[^>]*>[\s\S]*?<input[^>]*id="ov-q"/);
  assert.ok(out.indexOf('id="ov-q"') < out.indexOf('id="ov-map"'));
  assert.match(out, /<button type="button" class="ov-qhit" id="ov-qhit">พบ 2 งาน ↓<\/button>/);
  assert.match(String(render(state, route({}))), /id="ov-qhit" hidden/);
  // the list is always there, under the status cards
  assert.match(out, /<section class="card ov-jobs" id="ov-jobs" aria-label="รายการงาน">/);
  assert.match(String(render(state, route({}))), /<section class="card ov-jobs idle" id="ov-jobs"/, "a phone hides it until something is picked");
  assert.doesNotMatch(String(render(state, route({}))), /id="ov-jobs"[^>]*hidden/);
});

test('sharePct: share of all jobs, small shares stay visible', () => {
  assert.equal(sharePct(28, 84), '33%');
  assert.equal(sharePct(1, 84), '1%');
  assert.equal(sharePct(1, 200), '<1%');
  assert.equal(sharePct(0, 84), '');
  assert.equal(sharePct(3, 0), '');
});

test('khet columns carry their share of all jobs on the chart', () => {
  const out = plain(sideTpl(sample, sample, {}));
  const counts = [...out.matchAll(/<span class="v ">(\d+)<small class="pc">([^<]*)<\/small>/g)];
  assert.ok(counts.length > 0);
  const base = counts.reduce((n, m) => n + Number(m[1]), 0);
  for (const m of counts) assert.equal(m[2], sharePct(Number(m[1]), base));
  assert.doesNotMatch(out, /class="v zero">0<small/);
  assert.match(out, /สัดส่วนของงานทั้งหมด/);
});
