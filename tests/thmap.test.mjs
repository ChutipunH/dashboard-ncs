import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { khetGroups } from '../assets/js/rules.js';
import { TH_BOUNDS, khetFill, khetTipHtml, loadKhets } from '../assets/js/views/thmap.js';

const data = JSON.parse(readFileSync(new URL('../assets/geo/th-khets.json', import.meta.url), 'utf8'));

test('khetFill', () => {
  assert.equal(khetFill('กฟน.1', 'กฟน.1'), 0.16);
  assert.equal(khetFill('กฟน.1', 'กฟน.2'), 0.035);
  assert.equal(khetFill('กฟน.1', null), 0.035);
});

test('th-khets.json covers the 12 khets', () => {
  const codes = khetGroups([]).flatMap((g) => g.cols.map((c) => c.khet));
  assert.equal(codes.length, 12);
  for (const c of codes) {
    const k = data.khets.find((x) => x.code === c);
    assert.ok(k, c);
    assert.ok(k.rings.length > 0);
    const [la, ln] = k.center;
    assert.ok(la >= TH_BOUNDS[0][0] && la <= TH_BOUNDS[1][0] && ln >= TH_BOUNDS[0][1] && ln <= TH_BOUNDS[1][1], `${c} center`);
  }
  assert.ok(data.mea.rings.length > 0);
  assert.ok(data.dividers.length > 0);
  assert.ok(data.provLines.length > 0);
});

test('loadKhets returns null when fetch fails', async () => {
  const orig = globalThis.fetch; const err = console.error;
  globalThis.fetch = async () => { throw new Error('boom'); };
  console.error = () => {};
  try { assert.equal(await loadKhets(), null); } finally { globalThis.fetch = orig; console.error = err; }
});

test('theme.css: .kh-lbl.dim beats Leaflet inline tooltip opacity', () => {
  const css = readFileSync(new URL('../assets/css/theme.css', import.meta.url), 'utf8');
  assert.match(css, /\.kh-lbl\.dim\s*\{[^}]*opacity:\s*\.35\s*!important/);
});

test('khetTipHtml escapes and shows count', () => {
  const t = khetTipHtml('กฟต.2', 7);
  assert.match(t, /กฟต\.2/); assert.match(t, /งาน/); assert.match(t, /7/); assert.match(t, /กดเพื่อดูเฉพาะเขตนี้/);
  assert.ok(!khetTipHtml('<img src=x>', 1).includes('<img'));
});
