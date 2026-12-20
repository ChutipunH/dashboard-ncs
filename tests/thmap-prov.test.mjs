import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { provLineStyle, showProvLabels } from '../assets/js/views/thmap.js';
test('thmap: province lines get stronger as the map zooms in from the country view', () => {
  const far = provLineStyle(5.5, 5.5), mid = provLineStyle(6.75, 5.5), near = provLineStyle(8.5, 5.5);
  assert.ok(far.opacity >= 0.2, 'visible even at country view');
  assert.ok(mid.opacity > far.opacity && near.opacity > mid.opacity);
  assert.ok(near.weight > far.weight);
  assert.deepEqual(provLineStyle(6, 5), provLineStyle(6.5, 5.5), 'measured from the home zoom, not absolute');
});
test('thmap: province names show only once zoomed in a level past the country view', () => {
  assert.equal(showProvLabels(5.5, 5.5), false);
  assert.equal(showProvLabels(6.25, 5.5), false);
  assert.equal(showProvLabels(6.5, 5.5), true);
  assert.equal(showProvLabels(5.75, 4.75), true);
});
test('th-khets: all 77 provinces have a Thai name, a khet and a label point inside Thailand', () => {
  const g = JSON.parse(readFileSync(new URL('../assets/geo/th-khets.json', import.meta.url), 'utf8'));
  assert.equal(g.provs.length, 77);
  assert.equal(new Set(g.provs.map((p) => p.name)).size, 77);
  const codes = new Set([...g.khets.map((k) => k.code), 'MEA']);
  for (const p of g.provs) {
    assert.match(p.name, /^[\u0E00-\u0E7F]+$/, p.name);
    assert.ok(codes.has(p.khet), p.name);
    assert.ok(p.at[0] > 5 && p.at[0] < 21 && p.at[1] > 97 && p.at[1] < 106, p.name);
  }
});

test('every province carries an outline inside Thailand, for click-to-zoom', async () => {
  const { readFileSync } = await import('node:fs');
  const { TH_BOUNDS } = await import('../assets/js/views/thmap.js');
  const d = JSON.parse(readFileSync(new URL('../assets/geo/th-khets.json', import.meta.url), 'utf8'));
  for (const p of d.provs) {
    assert.ok(p.rings.length > 0, p.name);
    for (const [la, ln] of p.rings.flat()) {
      assert.ok(la >= TH_BOUNDS[0][0] - 0.5 && la <= TH_BOUNDS[1][0] + 0.5 && ln >= TH_BOUNDS[0][1] - 0.5 && ln <= TH_BOUNDS[1][1] + 0.5, p.name);
    }
  }
});
