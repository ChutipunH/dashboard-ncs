import test from 'node:test';
import assert from 'node:assert/strict';
import { provLineStyle } from '../assets/js/views/thmap.js';
test('thmap: province lines get stronger as the map zooms in', () => {
  const far = provLineStyle(5.5), mid = provLineStyle(7), near = provLineStyle(9);
  assert.ok(far.opacity >= 0.2, 'visible even at country view');
  assert.ok(mid.opacity > far.opacity && near.opacity > mid.opacity);
  assert.ok(near.weight > far.weight);
});
