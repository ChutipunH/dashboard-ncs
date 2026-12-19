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
