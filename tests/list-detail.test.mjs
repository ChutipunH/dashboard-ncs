import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash, buildHash, applyFilters, sortDefault } from '../assets/js/filters.js';
import { esc, thaiDate } from '../assets/js/format.js';
import { statusGroup } from '../assets/js/rules.js';
import listView from '../assets/js/views/list.js';
import detailView from '../assets/js/views/detail.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const href = (id) => `href="#/job/${encodeURIComponent(id)}"`;
const hrefs = (out) => [...out.matchAll(/href="#\/job\/([^"]+)"/g)].map((m) => decodeURIComponent(m[1]));

test('list: group filter, order, links', () => {
  const out = String(listView.render(state, parseHash('#/list?group=pending')));
  const exp = sortDefault(applyFilters(rows, { group: 'pending' }, state.today), state.today);
  assert.ok(exp.length > 0 && exp.every((r) => statusGroup(r.status) === 'pending'));
  assert.deepEqual(hrefs(out), exp.map((r) => r.id));
  assert.ok(out.includes(href(exp[0].id)));
  assert.ok(!/NaN|undefined/.test(out));
});

test('list: empty result', () => {
  const out = String(listView.render(state, parseHash('#/list?q=ไม่มีจริง')));
  assert.match(out, /ไม่พบงาน/);
  assert.ok(out.includes(`href="${esc(buildHash('list', {}))}"`));
});

test('list: khet chip reflects URL', () => {
  const khet = rows.find((r) => r.khet).khet;
  const out = String(listView.render(state, parseHash('#/list?khet=' + encodeURIComponent(khet))));
  assert.match(out, new RegExp(`<option value="${esc(khet)}" selected`));
  assert.match(out, /ไม่ระบุเขต/);
});

test('list: custom range shows date inputs', () => {
  assert.match(String(listView.render(state, parseHash('#/list?range=custom&from=2026-01-01'))), /type="date"/);
  assert.doesNotMatch(String(listView.render(state, parseHash('#/list'))), /type="date"/);
});

test('detail: with coords', () => {
  const r = rows.find((x) => x.lat != null && x.lng != null);
  const d = String(detailView.render(state, parseHash('#/job/' + encodeURIComponent(r.id))));
  for (const s of ['Y1 งานมิเตอร์', 'Y2 ก่อสร้าง/หม้อแปลง', 'Y3 บริการอื่น ๆ', 'งานเพิ่ม']) assert.match(d, new RegExp(s));
  assert.match(d, /https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=17\.\d+,9\d\.\d+/);
  assert.match(d, /กลับ/);
  assert.ok(!/NaN|undefined/.test(d));
});

test('detail: no coords, missing id', () => {
  const r = rows.find((x) => x.lat == null || x.lng == null);
  assert.ok(r);
  assert.doesNotMatch(String(detailView.render(state, parseHash('#/job/' + encodeURIComponent(r.id)))), /google\.com\/maps/);
  const m = String(detailView.render(state, parseHash('#/job/nope')));
  assert.match(m, /ไม่พบงานนี้/);
  assert.ok(m.includes('href="#/list"'));
});

test('detail: Move-In serial shown as Thai date', () => {
  const r = normalizeRows([{ branch_code: '9001', branch_name: 'x', move_in: '46162' }]);
  const out = String(detailView.render({ ...state, rows: r }, parseHash('#/job/9001')));
  assert.ok(out.includes(thaiDate('2026-05-20')));
  assert.ok(!out.includes('2026-05-20'));
});

test('list: year select in chip row reflects route', async () => {
  const { render: renderList } = await import('../assets/js/views/list.js');
  const { normalizeRows } = await import('../assets/js/data.js');
  const { readFileSync } = await import('node:fs');
  const rs = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
  const st = { rows: rs, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
  const o = String(renderList(st, { view: 'list', id: null, filters: { year: '2026' } }));
  assert.match(o, /<select class="chip" data-f="year" aria-label="ปีงาน">/);
  assert.match(o, /<option value="" >ทุกปี<\/option>/);
  assert.match(o, /<option value="2026" selected>2569<\/option>/);
  assert.match(o, /<option value="2025" >2568<\/option>/);
});

test('detail: collected badge reads รับชำระแล้ว', () => {
  const all = rows.map((r) => String(detailView.render(state, parseHash('#/job/' + encodeURIComponent(r.id)))));
  assert.ok(all.some((o) => o.includes('รับชำระแล้ว')));
  assert.ok(all.every((o) => !o.includes('เก็บแล้ว')));
});
