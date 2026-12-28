import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import * as headerMod from '../assets/js/views/header.js';
import { headerTpl } from '../assets/js/views/header.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const ctx = { status: 'ready', rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const hdr = (_hash, c = ctx) => String(headerTpl(c));

test('header: NCS logo + title, no khet select, no year chips', () => {
  const o = hdr('#/');
  assert.match(o, /<h1>NCS Dashboard<\/h1>/);
  assert.match(o, /<img src="assets\/img\/logo-mark\.png" alt="" width="62" height="50">/);
  assert.match(o, /อัปเดต/);
  assert.doesNotMatch(o, /id="khet"/);
  assert.doesNotMatch(o, /<select/);
  assert.doesNotMatch(o, /ปีงาน|class="chip/);
});

test('header: three tabs, the open page marked (a job page marks none)', () => {
  const ov = String(headerMod.tabsTpl('overview'));
  assert.match(ov, /<nav class="tabs" aria-label="หน้า"><a class="on" href="#\/" aria-current="page">ภาพรวม<\/a><a href="#\/track">ติดตามงาน<\/a><a href="#\/plan">แผนงาน<\/a><\/nav>/);
  assert.match(String(headerMod.tabsTpl('track')), /<a class="on" href="#\/track" aria-current="page">ติดตามงาน</);
  assert.doesNotMatch(String(headerMod.tabsTpl('detail')), /aria-current/);
  assert.match(hdr('#/', { ...ctx, view: 'overview' }), /<\/div><\/div><nav class="tabs"/, 'tabs follow the brand block, not inside it');
});

test('header: loading state still shows title', () => {
  const o = hdr('#/', { ...ctx, status: 'loading' });
  assert.match(o, /NCS Dashboard/);
});

test('header: live status light', () => {
  const now = Date.parse('2026-12-19T01:30:00Z');
  const ok = hdr('#/', { ...ctx, now });
  assert.match(ok, /<span class="live ok" role="status"><i><\/i>ข้อมูลล่าสุด 30 นาทีที่แล้ว<\/span>/);
  const old = hdr('#/', { ...ctx, now: Date.parse('2026-12-19T03:00:00Z') });
  assert.match(old, /<span class="live down" role="status"><i><\/i>ข้อมูลเก่า 2 ชม\.<\/span>/);
  assert.match(hdr('#/', { ...ctx, now: Date.parse('2026-12-21T02:00:00Z') }), /ข้อมูลเก่า 2 วัน/);
  assert.match(hdr('#/', { ...ctx, now: Date.parse('2026-12-19T01:00:20Z') }), /ข้อมูลล่าสุด เมื่อสักครู่/);
  assert.match(hdr('#/', { ...ctx, generatedAt: 'x', now }), /class="live down"[^>]*><i><\/i>ข้อมูลไม่อัปเดต/);
  const err = hdr('#/', { status: 'error', rows: [], generatedAt: '', today: '', now });
  assert.match(err, /<span class="live down" role="status"><i><\/i>เชื่อมต่อไม่ได้<\/span>/);
  assert.doesNotMatch(hdr('#/', { ...ctx, status: 'loading', now }), /class="live/);
});
