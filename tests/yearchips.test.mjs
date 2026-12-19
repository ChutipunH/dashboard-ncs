import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash, jobYear } from '../assets/js/filters.js';
import { yearChipsTpl } from '../assets/js/views/yearchips.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const state = { rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const yc = (hash, view = 'overview', st = state) => String(yearChipsTpl(st, parseHash(hash), view));

test('yearchips: label, ทั้งหมด and Buddhist-era years', () => {
  const o = yc('#/');
  assert.match(o, /ปีงาน/);
  assert.match(o, />ทั้งหมด</);
  assert.match(o, />2569</);
  assert.match(o, />2568</);
  assert.match(o, /class="chip on"[^>]*aria-current="true"[^>]*>ทั้งหมด</);
  assert.doesNotMatch(o, /ไม่รวม/);
});

test('yearchips: year=2026 marks 2569 on, hrefs keep khet and target the view', () => {
  const o = yc('#/?year=2026&khet=' + encodeURIComponent('กฟฟ.สวรรคโลก'), 'map');
  assert.match(o, /class="chip on"[^>]*aria-current="true"[^>]*>2569</);
  assert.doesNotMatch(o, /class="chip on"[^>]*>2568</);
  assert.match(o, /href="#\/map\?[^"]*year=2025"[^>]*>2568</);
  assert.match(o, /href="#\/map\?[^"]*khet=[^"]*"[^>]*>ทั้งหมด</);
  assert.doesNotMatch(o.match(/<a[^>]*>ทั้งหมด</)[0], /year=/);
});

test('yearchips: hint with undated count only when a year is selected', () => {
  const n = rows.filter((r) => jobYear(r) === null).length;
  assert.ok(n > 0);
  assert.ok(yc('#/?year=2026').includes(`ไม่รวม ${n} สาขาที่ไม่มีวันเริ่มงาน`));
  const dated = { ...state, rows: rows.filter((r) => jobYear(r) !== null) };
  assert.doesNotMatch(yc('#/?year=2026', 'overview', dated), /ไม่รวม/);
});
