// ติดตามงาน: khet menu, each job's step and urgency, the all-khet counts and the jobs to push.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash, buildHash } from '../assets/js/filters.js';
import { KHETS, isCancelled, jobStage, stageOrder, revenueByMoney } from '../assets/js/rules.js';
import { baht } from '../assets/js/format.js';
import track, { railTpl, khetPanelTpl, allKhetsTpl, sortJobs, filterJobs } from '../assets/js/views/track.js';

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
  const out = String(khetPanelTpl(state, K, '', { done: '1' }));
  const names = [...out.matchAll(/<td class="l nm"><a href="#\/job\/([^"]+)"/g)].map((m) => m[1]);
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
  assert.match(out, /<td class="wait"><em class="tk-pill lv-late"><svg class="ic"[^]*?<\/svg><span class="sr-only">ล่าช้า <\/span>48 วัน<\/em><\/td>/, 'a late box carries a mark and names its level');
  assert.match(out, /title="เรียงหรือกรองตามค้างขั้นนี้มาแล้ว">ค้างขั้นนี้มาแล้ว<i/);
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
  assert.match(out, /<em class="tk-pill lv-warn"><span class="sr-only">ควรเร่ง <\/span>อีก 5 วัน<\/em>/);
  assert.match(out, /ควรเร่ง 1 งาน/);
  const late = String(khetPanelTpl({ ...state, rows: [{ ...r, targetDate: '2026-12-16' }] }, 'กฟน.1'));
  assert.match(late, /<em class="tk-pill lv-late">[^]*?เลย 3 วัน<\/em>/);
  assert.match(late, /<em class="lv-late">ล่าช้า 1 งาน<\/em>/, 'the power card uses the same level word');
  // built but not powered on: says so, and still counts down to กำหนดจ่ายไฟ (not "✓ เสร็จ")
  const built = String(khetPanelTpl({ ...state, rows: [{ ...r, actualCompletionDate: '2026-12-10' }] }, 'กฟน.1'));
  assert.match(built, /ก่อสร้างเสร็จ 10 ธ.ค. 69/);
  assert.match(built, /<em class="tk-pill lv-warn">[^]*?อีก 5 วัน<\/em>/);
  assert.doesNotMatch(built, /✓ เสร็จ/);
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
  const all = String(khetPanelTpl(state, K, '', { done: '1' }));
  assert.equal([...all.matchAll(/<td class="l nm">/g)].length, live.length);
  assert.match(all, new RegExp(`href="#/track\\?khet=[^"]+&amp;step=${st}(&amp;done=1)?"|href="#/track\\?khet=[^"]+&step=${st}"`));
  // the khet menu keeps the picked step
  assert.match(String(railTpl(rows, K, st)), new RegExp(`step=${st}`));
});

test('step filter on ทุกเขต: the right-hand list becomes every job at that step, its column lit', () => {
  const out = String(allKhetsTpl(state, 'powered'));
  assert.match(out, /<h2>งานขั้นจ่ายไฟแล้ว <span>\d+ งาน/);
  assert.match(out, /<th class="on">จ่ายไฟแล้ว<\/th>/);
});

test('the sort travels in the link, only with a known column and direction', () => {
  assert.deepEqual(parseHash('#/track?khet=กฟน.1&sort=due&dir=desc').filters, { khet: 'กฟน.1', sort: 'due', dir: 'desc' });
  assert.deepEqual(parseHash('#/track?sort=bogus&dir=desc').filters, {});
  assert.deepEqual(parseHash('#/track?sort=value&dir=up').filters, { sort: 'value' });
  assert.equal(buildHash('track', { step: 'pay', sort: 'wait', dir: 'asc' }), '#/track?step=pay&sort=wait&dir=asc');
  assert.equal(buildHash('track', { dir: 'asc' }), '#/track', 'a direction alone means nothing');
});

test('sortJobs: by a column either way, missing values last, ties in urgency order', () => {
  const job = (id, o = {}) => ({ row: { id, branchName: id, total: 0, ...o.row }, s: { step: 'invoice', level: 'ok', days: 1, ...o.s } });
  const list = [job('a', { row: { total: 300 } }), job('b', { row: { total: 100 } }), job('c'), job('d', { row: { total: 200 } })];
  assert.deepEqual(sortJobs(list, 'value').map((x) => x.row.id), ['a', 'd', 'b', 'c'], 'money: largest first by default');
  assert.deepEqual(sortJobs(list, 'value', 'asc').map((x) => x.row.id), ['b', 'd', 'a', 'c'], 'no money stays last either way');
  const due = [job('x', { row: { targetDate: '2027-03-01' } }), job('y', { row: { targetDate: '2027-01-01', actualCompletionDate: '2026-12-01' } }), job('z', { row: { targetDate: '2027-02-01' } })];
  assert.deepEqual(sortJobs(due, 'due').map((x) => x.row.id), ['z', 'x', 'y'], 'soonest first; finished jobs sink');
  assert.deepEqual(sortJobs(list, null).map((x) => x.row.id), sortJobs(list, 'nope').map((x) => x.row.id), 'no pick = urgency');
  assert.equal(list[0].row.id, 'a', 'the input is left as it was');
});

test('a header menu sorts either way, the heading says so with a way back, and links keep the sort', () => {
  const plainOut = String(khetPanelTpl(state, K, ''));
  assert.match(plainOut, /<details class="tk-hm end" data-col="due">/);
  assert.match(plainOut, /<a class="tk-mi" data-close href="#\/track\?khet=[^"]*&amp;sort=due&amp;dir=asc"><i class="ck"><\/i>ถึงกำหนดก่อน ขึ้นก่อน<\/a>/);
  assert.match(plainOut, /เรียงจากงานที่ต้องเร่งที่สุด/);
  const out = String(khetPanelTpl(state, K, 'pay', { sort: 'due' }));
  assert.match(out, /aria-sort="ascending"><details[^>]*data-col="due"><summary class="tk-sort on"[^>]*>กำหนดจ่ายไฟ<i aria-hidden="true">↑<\/i>/);
  assert.match(out, /<a class="tk-mi on" data-close href="#\/track\?khet=[^"&]*&amp;step=pay"><i class="ck"><svg/, 'the order in force is ticked; picking it again goes back to urgency');
  assert.match(out, /เรียงตาม<b>กำหนดจ่ายไฟ<\/b> · <a class="tk-clear" href="#\/track\?khet=[^"&]*&amp;step=pay">เรียงตามความเร่ง ×<\/a>/);
  assert.match(out, /<a class="tk-clear" href="#\/track\?khet=[^"&]*&amp;sort=due">ดูทุกขั้น ×<\/a>/, 'clearing the step keeps the sort');
  assert.match(out, /class="tk-card[^"]*" href="[^"]*sort=due"/, 'the step cards keep the sort');
  const rail = String(railTpl(rows, K, '', { sort: 'value', dir: 'asc', lv: 'late' }));
  assert.match(rail, /href="#\/track\?khet=[^"]*&amp;sort=value&amp;dir=asc&amp;lv=late"/);
  const all = String(allKhetsTpl(state, '', { sort: 'place' }));
  assert.match(all, />เขต<i aria-hidden="true">↑<\/i>/, 'the all-khets list sorts by khet');
  assert.match(all, /เรียงตาม<b>เขต<\/b>/);
});

test('column filters: tick values like Excel, counts per value, the heading names them, a way to clear', () => {
  assert.deepEqual(parseHash('#/track?khet=กฟน.1&lv=late,warn&due=over&place=').filters, { khet: 'กฟน.1', lv: 'late,warn', due: 'over' });
  assert.equal(buildHash('track', { val: 'no', y: 'awaiting,awaiting' }), '#/track?y=awaiting&val=no');
  const job = (id, o = {}) => ({ row: { id, branchName: id, total: 0, responsiblePea: 'ก', ...o.row }, s: { step: 'invoice', level: 'ok', days: 1, ...o.s } });
  const list = [job('a', { s: { level: 'late' } }), job('b', { row: { responsiblePea: 'ข' }, s: { level: 'warn' } }), job('c')];
  assert.deepEqual(filterJobs(list, { lv: 'late,warn' }).map((j) => j.row.id), ['a', 'b']);
  assert.deepEqual(filterJobs(list, { lv: 'late,warn', place: 'ข' }).map((j) => j.row.id), ['b'], 'every column must match');
  assert.deepEqual(filterJobs(list, { lv: 'late', place: 'ข' }, {}, 'wait').map((j) => j.row.id), ['b'], 'a menu counts without its own filter');
  const today = T;
  const due = (d, extra = {}) => job(d ?? 'none', { row: { targetDate: d, ...extra } });
  const ds = [due('2026-12-10'), due('2026-12-25'), due('2027-03-01'), due('2026-12-01', { actualCompletionDate: '2026-12-02' }), due(null)];
  for (const [tag, id] of [['over', '2026-12-10'], ['soon', '2026-12-25'], ['later', '2027-03-01'], ['done', '2026-12-01'], ['none', 'none']]) {
    assert.deepEqual(filterJobs(ds, { due: tag }, { today }).map((j) => j.row.id), [id], tag);
  }

  const v = { lv: 'late' };
  const KL = 'กฟฟ.ตาก'; // one late job and one with nothing to count from, in the fixture
  const out = String(khetPanelTpl(state, KL, '', v));
  const all = String(khetPanelTpl(state, KL, ''));
  const n = (s) => (s.match(/<tr class="lvr-/g) || []).length;
  assert.ok(n(out) < n(all) && n(out) > 0);
  assert.ok(!/class="lvr-(ok|warn|none)"/.test(out), 'only late rows stay');
  assert.match(out, /กรอง<b>ค้างขั้นนี้มาแล้ว<\/b> · <a class="tk-clear" href="#\/track\?khet=[^"&]*">ล้างตัวกรอง ×<\/a>/);
  assert.match(out, /<summary class="tk-sort fil"[^>]*>ค้างขั้นนี้มาแล้ว<svg class="fn"/, 'the filtered header wears a funnel');
  assert.match(out, /<a class="tk-mi chk on" href="#\/track\?khet=[^"&]*&amp;lv=-"><i class="bx"><svg[^]*?<\/i>ล่าช้า<span class="sr-only"> \(ติ๊กอยู่\)<\/span><small>\d+<\/small>/, 'ticking the last value off leaves nothing ticked');
  // ทั้งหมด as in Excel: all ticked → untick all; some or none ticked → tick all
  assert.match(all, /<a class="tk-mi chk on" href="#\/track\?khet=[^"&]*&amp;lv=-" title="เอาติ๊กออกทั้งหมด">/);
  assert.match(out, /<a class="tk-mi chk some" href="#\/track\?khet=[^"&]*" title="ติ๊กทั้งหมด">/);
  const empty = String(khetPanelTpl(state, KL, '', { lv: '-' }));
  assert.match(empty, /ไม่มีงานที่ตรงกับตัวกรอง/, 'nothing ticked shows nothing');
  assert.match(empty, /<a class="tk-mi chk" href="#\/track\?khet=[^"&]*" title="ติ๊กทั้งหมด"><i class="bx"><\/i>ทั้งหมด/);
  assert.match(empty, /<a class="tk-mi chk" href="#\/track\?khet=[^"&]*&amp;lv=late"><i class="bx"><\/i>ล่าช้า/, 'from nothing, a tick picks just that one');
  assert.match(out, /<a class="tk-mi chk" href="#\/track\?khet=[^"&]*"><i class="bx"><\/i>ไม่มีวันที่ให้นับ<small>1<\/small>/, 'ticking every value back is no filter at all');
  assert.match(all, /<a class="tk-mi chk on" href="[^"]*lv=none"><i class="bx"><svg[^]*?<\/i>ล่าช้า<span class="sr-only"> \(ติ๊กอยู่\)<\/span><small>1<\/small>/, 'unfiltered: all ticked, unticking one keeps the rest');
  const none = String(khetPanelTpl(state, KL, '', { place: 'ไม่มีแบบนี้' }));
  assert.match(none, /ไม่มีงานที่ตรงกับตัวกรอง/);
  assert.match(none, /<thead>/, 'the header and its menus stay, so the filter can be undone');
});

test('finished jobs fold into one line under the table; the line opens them in place and travels in the link', () => {
  const live = rows.filter((r) => r.khet === K && !isCancelled(r));
  const powered = live.filter((r) => jobStage(r, T).step === 'powered').length;
  assert.ok(powered > 0, 'the fixture khet has finished jobs');
  const out = String(khetPanelTpl(state, K));
  assert.equal([...out.matchAll(/<td class="l nm">/g)].length, live.length - powered, 'folded by default');
  assert.match(out, new RegExp(`<tr class="tk-more"><td colspan="10"><a href="#/track\\?khet=[^"]+&amp;done=1" aria-expanded="false">[^]*?แสดงงานที่จ่ายไฟแล้ว ${powered} งาน</a>`));
  const open = String(khetPanelTpl(state, K, '', { done: '1' }));
  assert.match(open, /<tr class="tk-more open">[^]*?aria-expanded="true">[^]*?ซ่อนงานที่จ่ายไฟแล้ว/);
  assert.doesNotMatch(String(khetPanelTpl(state, K, 'powered')), /tk-more/, 'the จ่ายไฟแล้ว card shows them all, no fold');
  assert.deepEqual(parseHash('#/track?khet=กฟน.2&done=1').filters, { khet: 'กฟน.2', done: '1' });
  assert.equal(buildHash('track', { khet: 'x', done: '0' }), '#/track?khet=x');
  assert.match(String(railTpl(rows, K, '', { done: '1' })), /done=1/, 'the khet menu keeps it');
});

test('heading: how many to push first, then the list, unknown jobs, and the day the counts run to', () => {
  const list = rows.filter((r) => r.khet === K && !isCancelled(r)).map((r) => jobStage(r, T));
  const n = list.filter((s) => s.level === 'late' || s.level === 'warn').length;
  const out = String(khetPanelTpl(state, K));
  if (n) assert.match(out, new RegExp(`<span class="tk-push">ต้องเร่ง <b>${n}</b> งาน`));
  assert.match(out, /<span class="tk-asof">นับวันถึง 19 ธ.ค. 69<\/span>/);
  assert.match(String(allKhetsTpl(state)), /<span class="tk-push">ต้องเร่ง <b>\d+<\/b> งาน/);
});

test('every waiting card counts ล่าช้า and ควรเร่ง alike; an all-on-time step says so; an empty one is quiet', () => {
  const base = { ...rows.find((x) => x.khet === K && !isCancelled(x)), khet: 'กฟน.1', status: 'รอออกใบแจ้งหนี้', opStatus: '',
    st: { y1: 'รอออกใบแจ้งหนี้', y2: 'รอออกใบแจ้งหนี้', y3: 'รอออกใบแจ้งหนี้' }, inv: {}, pay: {}, total: 0 };
  const job = (id, refDate) => ({ ...base, id, refDate });
  const out = String(khetPanelTpl({ ...state, rows: [job('a', '2026-11-01'), job('b', '2026-11-25'), job('c', '2026-12-15')] }, 'กฟน.1'));
  assert.match(out, /<span>รอออกใบแจ้งหนี้<\/span><b>3<\/b><small class="tk-sub"><em class="lv-late">ล่าช้า 1 งาน<\/em><em class="tk-mute">·<\/em><em class="lv-warn">ควรเร่ง 1 งาน<\/em>/);
  assert.match(out, /<span>รอชำระ<\/span><b>0<\/b><\/a>/, 'an empty step has no sub-line');
  assert.match(out, /\(อีก 3 งานยังไม่มียอด\)/, '฿0 not yet billed is explained');
  const calm = String(khetPanelTpl({ ...state, rows: [job('c', '2026-12-15')] }, 'กฟน.1'));
  assert.match(calm, /<em class="tk-mute">ทันเวลาทุกงาน<\/em>/);
  const sum = String(allKhetsTpl({ ...state, rows: [job('a', '2026-11-01'), job('b', '2026-11-25')] }));
  assert.match(sum, /2<em class="lv-late"> · ล่าช้า 1<\/em><em class="lv-warn"> · ควรเร่ง 1<\/em>/, 'the summary table counts ควรเร่ง on every step');
  assert.doesNotMatch(sum.slice(sum.indexOf('<tfoot>'), sum.indexOf('</tfoot>')), /ล่าช้า|ควรเร่ง/, 'the total row repeats the cards, so counts only');
});

test('Y1–Y3 circles name their state for screen readers; the no-match line offers the way back', () => {
  const out = String(khetPanelTpl(state, K, '', { done: '1' }));
  assert.match(out, /<i class="tk-dot [a-z]+" role="img" aria-label="Y1 [^"]+" title="Y1 [^"]+">/);
  assert.match(out, /<i class="tk-dot [a-z]+" aria-hidden="true">/, 'legend circles stay silent beside their words');
  const none = String(khetPanelTpl(state, K, '', { place: 'ไม่มีแบบนี้' }));
  assert.match(none, /ไม่มีงานที่ตรงกับตัวกรอง · <a class="tk-clear" href="#\/track\?khet=[^"&]*">ล้างตัวกรอง ×<\/a>/);
});
