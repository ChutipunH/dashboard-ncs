import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeRows } from '../assets/js/data.js';
import { parseHash } from '../assets/js/filters.js';
import { headerTpl, tabsTpl } from '../assets/js/views/header.js';

const rows = normalizeRows(JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8')));
const ctx = { status: 'ready', rows, generatedAt: '2026-12-19T01:00:00Z', today: '2026-12-19' };
const hdr = (hash, c = ctx) => String(headerTpl(parseHash(hash), c));
const tabs = (hash) => String(tabsTpl(parseHash(hash)));

test('header: NCS logo + title, no khet select, no year chips', () => {
  const o = hdr('#/');
  assert.match(o, /<h1>NCS Dashboard<\/h1>/);
  assert.match(o, /<img src="assets\/img\/logo-mark\.png" alt="" width="62" height="50">/);
  assert.match(o, /อัปเดต/);
  assert.doesNotMatch(o, /id="khet"/);
  assert.doesNotMatch(o, /<select/);
  assert.doesNotMatch(o, /ปีงาน|class="chip/);
});

test('header: tabs keep khet and year from route', () => {
  const t = tabs('#/list?year=2026&khet=' + encodeURIComponent('กฟฟ.สวรรคโลก'));
  assert.equal((t.match(/year=2026/g) || []).length, 3);
  assert.equal((t.match(/khet=/g) || []).length, 3);
});

test('header: loading state still shows title', () => {
  const o = hdr('#/', { ...ctx, status: 'loading' });
  assert.match(o, /NCS Dashboard/);
});

test('header: live status light', () => {
  const now = Date.parse('2026-12-19T01:30:00Z');
  const ok = hdr('#/', { ...ctx, now });
  assert.match(ok, /<span class="live ok" role="status"><i><\/i>ออนไลน์<\/span>/);
  const old = hdr('#/', { ...ctx, now: Date.parse('2026-12-19T03:00:00Z') });
  assert.match(old, /<span class="live down" role="status"><i><\/i>ข้อมูลไม่อัปเดต<\/span>/);
  const err = hdr('#/', { status: 'error', rows: [], generatedAt: '', today: '', now });
  assert.match(err, /<span class="live down" role="status"><i><\/i>เชื่อมต่อไม่ได้<\/span>/);
  assert.doesNotMatch(hdr('#/', { ...ctx, status: 'loading', now }), /class="live/);
});
