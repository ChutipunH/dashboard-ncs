import test from 'node:test';
import assert from 'node:assert/strict';
import { datasetFrom } from '../assets/js/data.js';

const row = (code, ref) => ({ branch_code: code, branch_name: 'สาขา ' + code, ref });

test('dataset keeps only jobs that have a reference letter', () => {
  const doc = {
    generated_at: '2026-12-19T17:30:00Z',
    rows: [row('1', 'CJ-LAWP-001'), row('2', 'รอหนังสือ'), row('3', ' รอหนังสือ CJ '), row('4', ''), row('5', null), row('6', '  ')],
  };
  const d = datasetFrom(doc, Date.parse('2026-12-19T17:30:00Z'));
  assert.deepEqual(d.rows.map((r) => r.branchCode), ['1']);
  assert.equal(d.generatedAt, '2026-12-19T17:30:00Z');
});

test('dataset today is the Bangkok calendar day', () => {
  // 17:30 UTC on the 19th is already 00:30 on the 20th in Bangkok
  assert.equal(datasetFrom({ rows: [] }, Date.parse('2026-12-19T17:30:00Z')).today, '2026-12-20');
  assert.equal(datasetFrom({ rows: [] }, Date.parse('2026-12-19T16:59:00Z')).today, '2026-12-19');
});
