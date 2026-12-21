import test from 'node:test';
import assert from 'node:assert/strict';
import { groupKey, pillBox, ITEM_OF } from '../assets/js/views/pillslide.js';

const el = (o) => ({ dataset: {}, classList: { contains: () => false }, getAttribute: () => null, ...o });

test('a toggle group keeps the same key when it is re-rendered', () => {
  assert.equal(groupKey(el({ dataset: { seg: 'metric' } })), 'seg:metric');
  assert.equal(groupKey(el({ getAttribute: (a) => (a === 'aria-label' ? 'ช่วงเวลา' : null) })), 'label:ช่วงเวลา');
  assert.equal(groupKey(el({ classList: { contains: (c) => c === 'yearbar' } })), 'year');
  assert.equal(groupKey(el({})), '');
});

test('the highlight covers the selected option', () => {
  assert.deepEqual(pillBox({ offsetLeft: 92, offsetTop: 2, offsetWidth: 80, offsetHeight: 26 }), { x: 92, y: 2, w: 80, h: 26 });
  assert.deepEqual(Object.keys(ITEM_OF), ['.seg', '.yearbar', '.tabs']);
});
