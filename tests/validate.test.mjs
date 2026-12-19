import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../scripts/validate-data.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const rows = read('./fixtures/rows.json');
const allow = read('../scripts/allowlist.json');
const doc = (r) => ({ schema_version: 1, generated_at: '2026-12-19T07:45:00Z', rows: r });

test('passes clean doc', () => assert.deepEqual(validate(doc(rows), allow), []));
test('rejects unknown key', () => assert.match(validate(doc([{ ...rows[0], ca: 'x' }]), allow)[0], /unknown key "ca"/));
test('rejects CA-like value as string or number', () => {
  assert.ok(validate(doc([{ ...rows[0], ref: '20029496581' }]), allow).length);
  assert.ok(validate(doc([{ ...rows[0], total: 20029496581 }]), allow).length);
  assert.ok(validate(doc([{ ...rows[0], branch_name: 'สาขา 20029496581 x' }]), allow).length);
});
test('rejects Thai phone with dashes/spaces', () => assert.ok(validate(doc([{ ...rows[0], ref: '081-234 5678' }]), allow).length));
test('does not flag dates, amounts, coords, refs', () => assert.deepEqual(validate(doc([{ ...rows[0],
  start_date: '2026-07-01T00:00:00Z', total: 447409.46, lat: 17.43456, ref: 'CJ-LAWP-2569-LT-339 ครั้งที่ 2' }]), allow), []));
test('rejects bad envelope', () => {
  assert.ok(validate({ rows: [] }, allow).length);
  assert.ok(validate({ schema_version: 2, generated_at: 'x', rows: [] }, allow).length);
});
test('fixture has required special rows', () => {
  for (const r of ['edge', 'xss', 'dup-a', 'dup-b']) assert.ok(rows.some((x) => x.ref === r), r);
  assert.ok(rows.length >= 8);
});
