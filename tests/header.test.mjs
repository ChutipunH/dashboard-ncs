import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash, jobYear } from '../assets/js/filters.js';
import { headerTpl, tabsTpl } from '../assets/js/views/header.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const ctx = { status: 'ready', rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const hdr = (hash, c = ctx) => String(headerTpl(parseHash(hash), c));
const tabs = (hash) => String(tabsTpl(parseHash(hash)));

test('header: new title and year chips from fixture', () => {
  const o = hdr('#/');
  assert.match(o, /<h1>แดชบอร์ดติดตามงาน<\/h1>/);
  assert.doesNotMatch(o, /ติดตามงาน CJ/);
  assert.match(o, />ทั้งหมด</);
  assert.match(o, />2569</);
  assert.match(o, />2568</);
});

test('header: no year selected marks ทั้งหมด on and shows no hint', () => {
  const o = hdr('#/');
  assert.match(o, /class="chip on"[^>]*aria-current="true"[^>]*>ทั้งหมด</);
  assert.doesNotMatch(o, /ไม่รวม/);
});

test('header: year=2026 marks 2569 on and tabs keep year', () => {
  const o = hdr('#/list?year=2026&khet=' + encodeURIComponent('กฟฟ.สวรรคโลก'));
  assert.match(o, /class="chip on"[^>]*aria-current="true"[^>]*>2569</);
  assert.doesNotMatch(o, /class="chip on"[^>]*>2568</);
  assert.match(o, /href="#\/list\?[^"]*year=2025"[^>]*>2568</);
  assert.match(o, /href="#\/list\?khet=[^"]*year=2026"|href="#\/list\?year=2026&amp;khet=/);
  const t = tabs('#/list?year=2026');
  assert.equal((t.match(/year=2026/g) || []).length, 3);
});

test('header: year chips from detail route link to list', () => {
  assert.match(String(headerTpl({ view: 'detail', id: 'x', filters: {} }, ctx)), /href="#\/list\?year=2026"/);
});

test('header: year selected shows excluded no-date count', () => {
  const n = rows.filter((r) => jobYear(r) === null).length;
  assert.ok(n > 0, 'fixture has rows without dates');
  assert.ok(hdr('#/?year=2026').includes(`ไม่รวม ${n} สาขาที่ไม่มีวันเริ่มงาน`));
});

test('header: hint absent when every row has a date', () => {
  const dated = { ...ctx, rows: rows.filter((r) => jobYear(r) !== null) };
  assert.doesNotMatch(hdr('#/?year=2026', dated), /ไม่รวม/);
});

test('header: loading state has no chips or khet options', () => {
  const o = hdr('#/', { ...ctx, status: 'loading' });
  assert.match(o, /แดชบอร์ดติดตามงาน/);
  assert.doesNotMatch(o, /<option value="กฟ/);
});
