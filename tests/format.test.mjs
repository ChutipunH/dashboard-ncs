import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thaiDate, thaiDateTime, baht, millions, esc } from '../assets/js/format.js';
import { html, raw, SafeHtml } from '../assets/js/html.js';

test('thaiDate', () => {
  assert.equal(thaiDate('2026-12-19'), '19 ธ.ค. 69');
  assert.equal(thaiDate('2027-04-01'), '1 เม.ย. 70');
  assert.equal(thaiDate('2026-07-01'), '1 ก.ค. 69');
  assert.equal(thaiDate(null), '—');
  assert.equal(thaiDate(undefined), '—');
  for (const bad of ['', 'abc', '2026-13-01', '2026-02-30', '2026-1-1', 12345, '2026-12-19T00:00:00Z']) {
    assert.equal(thaiDate(bad), '—', String(bad));
  }
});

test('thaiDateTime renders Bangkok time', () => {
  assert.equal(thaiDateTime('2026-12-19T07:45:00Z'), '19 ธ.ค. 69 · 14:45');
  assert.equal(thaiDateTime('2026-12-19T18:30:00Z'), '20 ธ.ค. 69 · 01:30');
  assert.equal(thaiDateTime('2026-12-19T17:00:00Z'), '20 ธ.ค. 69 · 00:00');
  assert.equal(thaiDateTime('nope'), '—');
  assert.equal(thaiDateTime(null), '—');
});

test('baht', () => {
  assert.equal(baht(513400), '฿513,400');
  assert.equal(baht(447409.46, 2), '฿447,409.46');
  assert.equal(baht(5, 2), '฿5.00');
  assert.equal(baht(NaN), '฿0');
  assert.equal(baht(Infinity), '฿0');
  assert.equal(baht(undefined), '฿0');
});

test('millions', () => {
  assert.equal(millions(48_600_000), '48.6');
  assert.equal(millions(0), '0.0');
  assert.equal(millions(NaN), '0.0');
});

test('esc', () => {
  assert.equal(esc(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(12), '12');
});

test('html escapes values', () => {
  assert.equal(String(html`<b>${'<i>&"'}</b>`), '<b>&lt;i&gt;&amp;&quot;</b>');
  assert.ok(html`x` instanceof SafeHtml);
});

test('html lists and nesting', () => {
  assert.equal(String(html`<ul>${['a', 'b'].map(x => html`<li>${x}</li>`)}</ul>`), '<ul><li>a</li><li>b</li></ul>');
});

test('html false/null/undefined render empty', () => {
  assert.equal(String(html`[${false}${null}${undefined}]`), '[]');
});

test('html array mixing strings and SafeHtml escapes strings only', () => {
  assert.equal(String(html`${['<a>', html`<b>`, raw('<hr>')]}`), '&lt;a&gt;<b><hr>');
});

test('html does not treat SafeHtml lookalikes as safe', () => {
  assert.equal(String(html`${{ toString: () => '<x>' }}`), '&lt;x&gt;');
});
