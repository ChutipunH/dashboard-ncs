import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldRefit } from '../assets/js/views/thmap.js';
test('thmap: resize refits only while the view is untouched', () => {
  const home = { zoom: 5.5 };
  assert.equal(shouldRefit({ focused: false, home, zoom: 5.5, centerDistM: 0 }), true);
  assert.equal(shouldRefit({ focused: true, home, zoom: 5.5, centerDistM: 0 }), false);
  assert.equal(shouldRefit({ focused: false, home, zoom: 7, centerDistM: 0 }), false);
  assert.equal(shouldRefit({ focused: false, home, zoom: 5.5, centerDistM: 90000 }), false);
  assert.equal(shouldRefit({ focused: false, home: null, zoom: 5.5, centerDistM: 0 }), false);
});
