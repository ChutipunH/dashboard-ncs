import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash } from '../assets/js/filters.js';
import { esc, thaiDate } from '../assets/js/format.js';
import { statusGroup } from '../assets/js/rules.js';
import detailView from '../assets/js/views/detail.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const href = (id) => `href="#/job/${encodeURIComponent(id)}"`;
const hrefs = (out) => [...out.matchAll(/href="#\/job\/([^"]+)"/g)].map((m) => decodeURIComponent(m[1]));

test('detail: with coords', () => {
  const r = rows.find((x) => x.lat != null && x.lng != null);
  const d = String(detailView.render(state, parseHash('#/job/' + encodeURIComponent(r.id))));
  for (const s of ['รายได้ค่าธรรมเนียมขอใช้ไฟฟ้า (คำร้อง Y1)', 'ค่าก่อสร้างขยายเขต (คำร้อง Y2)', 'ค่า Hotline เชื่อมสาย (คำร้อง Y3)', 'งานเพิ่ม']) assert.ok(d.includes(s), s);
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
  assert.ok(m.includes('href="#/"'));
  assert.match(m, /กลับหน้าแรก/);
});

test('detail: Move-In serial shown as Thai date', () => {
  const r = normalizeRows([{ branch_code: '9001', branch_name: 'x', move_in: '46162' }]);
  const out = String(detailView.render({ ...state, rows: r }, parseHash('#/job/9001')));
  assert.ok(out.includes(thaiDate('2026-05-20')));
  assert.ok(!out.includes('2026-05-20'));
});

test('detail: collected badge reads รับชำระแล้ว', () => {
  const all = rows.map((r) => String(detailView.render(state, parseHash('#/job/' + encodeURIComponent(r.id)))));
  assert.ok(all.some((o) => o.includes('รับชำระแล้ว')));
  assert.ok(all.every((o) => !o.includes('เก็บแล้ว')));
});
