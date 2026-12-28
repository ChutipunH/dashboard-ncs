import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validate } from '../scripts/validate-data.mjs';
import { validatePart, assemble, keepFirstTargets } from '../scripts/ingest.mjs';

const allow = JSON.parse(readFileSync(new URL('../scripts/allowlist.json', import.meta.url), 'utf8'));
const rows = JSON.parse(readFileSync(new URL('./fixtures/rows.json', import.meta.url), 'utf8'));
const CLI = fileURLToPath(new URL('../scripts/ingest.mjs', import.meta.url));
const B = '2026-12-19T03:00:00Z';
const mk = (o = {}) => ({ schema_version: 1, batch: B, part: 0, parts: 1, rows: rows.slice(0, 2), ...o });

test('valid payload passes', () => assert.deepEqual(validatePart(mk(), allow), []));

test('structural errors', () => {
  const bad = [
    { ...mk(), extra: 1 },
    (() => { const p = mk(); delete p.batch; return p; })(),
    mk({ part: 1, parts: 1 }),
    mk({ parts: 0 }),
    mk({ parts: 51 }),
    mk({ batch: 'yesterday' }),
    mk({ batch: '2026-12-19T03:00:00+07:00' }),
    mk({ part: 0.5 }),
    mk({ part: -1 }),
    mk({ schema_version: 2 }),
    mk({ rows: 'x' }),
    mk({ rows: Array.from({ length: 51 }, () => ({ ref: 'x' })) }),
    null,
  ];
  for (const p of bad) assert.ok(validatePart(p, allow).length > 0, JSON.stringify(p)?.slice(0, 60));
});

test('row content is validated and errors hide values', () => {
  for (const bad of [{ ref: '20012345678' }, { ref: 'x', branch_name: '081-234-5678' }, { ref: 'x', secret: 'v' }]) {
    const errs = validatePart(mk({ rows: [bad] }), allow);
    assert.ok(errs.length > 0);
    assert.ok(!errs.join('\n').includes('20012345678'));
    assert.ok(!errs.join('\n').includes('081-234-5678'));
  }
});

test('assemble', () => {
  const p = (n, batch = B) => mk({ batch, part: n, parts: 3, rows: [rows[n]] });
  const doc = assemble([p(2), p(0), p(1)], B);
  assert.equal(doc.schema_version, 1);
  assert.equal(doc.generated_at, B);
  assert.deepEqual(doc.rows, [rows[0], rows[1], rows[2]]);
  assert.equal(assemble([p(0), p(2)], B), null);
  const old = '2026-12-18T03:00:00Z';
  assert.equal(assemble([p(0), p(2), p(1, old)], B), null);
  assert.deepEqual(assemble([p(0), p(1), p(2), p(1, old)], B).rows, [rows[0], rows[1], rows[2]]);
});

function ev(dir, payload, name = 'e.json') {
  const f = join(dir, name);
  writeFileSync(f, JSON.stringify({ client_payload: payload }));
  return f;
}
const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
const tmp = () => mkdtempSync(join(tmpdir(), 'ingest-'));

test('store then assemble: waiting then complete', () => {
  const dir = tmp(); const inbox = join(dir, 'inbox'); const out = join(dir, 'data.json');
  const s0 = run('store', ev(dir, mk({ part: 0, parts: 2, rows: [rows[0]] })), inbox);
  assert.equal(s0.status, 0);
  assert.equal(s0.stdout.trim(), `stored ${B}`);
  assert.equal(run('assemble', inbox, B, out).stdout.trim(), 'waiting');
  assert.ok(!existsSync(out));
  run('store', ev(dir, mk({ part: 1, parts: 2, rows: [rows[1]] })), inbox);
  const a = run('assemble', inbox, B, out);
  assert.equal(a.status, 0);
  assert.equal(a.stdout.trim(), 'complete');
  const doc = JSON.parse(readFileSync(out, 'utf8'));
  assert.deepEqual(validate(doc, allow), []);
  assert.equal(doc.generated_at, B);
  assert.equal(doc.rows.length, 2);
});

test('parts stored in separate inboxes then merged assemble complete', () => {
  const a = tmp(); const b = tmp(); const m = tmp(); const out = join(m, 'data.json');
  run('store', ev(a, mk({ part: 0, parts: 2, rows: [rows[0]] })), join(a, 'inbox'));
  run('store', ev(b, mk({ part: 1, parts: 2, rows: [rows[1]] })), join(b, 'inbox'));
  mkdirSync(join(m, 'inbox'));
  copyFileSync(join(a, 'inbox', 'part-0.json'), join(m, 'inbox', 'part-0.json'));
  copyFileSync(join(b, 'inbox', 'part-1.json'), join(m, 'inbox', 'part-1.json'));
  assert.equal(run('assemble', join(m, 'inbox'), B, out).stdout.trim(), 'complete');
  assert.deepEqual(validate(JSON.parse(readFileSync(out, 'utf8')), allow), []);
});

test('assemble returns null when parts disagree on count', () => {
  assert.equal(assemble([mk({ part: 0, parts: 2 }), mk({ part: 1, parts: 3 })], B), null);
});

test('stale part from older longer batch is ignored', () => {
  const old = '2026-12-18T03:00:00Z';
  const parts = [mk({ batch: old, part: 3, parts: 4 }), mk({ part: 0, parts: 2 }), mk({ part: 1, parts: 2 })];
  assert.equal(assemble(parts, B).rows.length, 4);
});

test('assemble prints stale when data.json is newer', () => {
  const dir = tmp(); const inbox = join(dir, 'inbox'); const out = join(dir, 'data.json');
  const old = '2026-12-18T03:00:00Z';
  run('store', ev(dir, mk({ batch: old })), inbox);
  writeFileSync(out, JSON.stringify({ schema_version: 1, generated_at: B, rows: [] }));
  const before = readFileSync(out, 'utf8');
  assert.equal(run('assemble', inbox, old, out).stdout.trim(), 'stale');
  assert.equal(readFileSync(out, 'utf8'), before);
});

test('store skips older batch over newer part file', () => {
  const dir = tmp(); const inbox = join(dir, 'inbox');
  run('store', ev(dir, mk()), inbox);
  const before = readFileSync(join(inbox, 'part-0.json'), 'utf8');
  const r = run('store', ev(dir, mk({ batch: '2026-12-18T03:00:00Z', rows: [rows[2]] })), inbox);
  assert.equal(r.stdout.trim(), 'stale');
  assert.equal(readFileSync(join(inbox, 'part-0.json'), 'utf8'), before);
});

test('rejected part leaves inbox unchanged and leaks nothing', () => {
  const dir = tmp(); const inbox = join(dir, 'inbox');
  run('store', ev(dir, mk()), inbox);
  const before = readFileSync(join(inbox, 'part-0.json'), 'utf8');
  const cases = [
    mk({ rows: [{ ref: '20012345678' }] }),
    mk({ rows: [{ ref: 'x', '20012345678evil': 1 }] }),
    mk({ rows: [{ ref: 'x', branch_name: '081-234-5678' }] }),
  ];
  for (const c of cases) {
    const r = run('store', ev(dir, c), inbox);
    assert.equal(r.status, 1);
    for (const s of [r.stdout, r.stderr]) { assert.ok(!s.includes('20012345678')); assert.ok(!s.includes('evil')); assert.ok(!s.includes('081-234-5678')); }
  }
  assert.equal(readFileSync(join(inbox, 'part-0.json'), 'utf8'), before);
  const fresh = tmp();
  run('store', ev(fresh, cases[0]), join(fresh, 'inbox'));
  assert.ok(!existsSync(join(fresh, 'inbox')));
});

test('a money field holding a date (or text) refuses the batch, without echoing values', () => {
  const ok = mk().rows[0];
  const date = { ...ok, y3: '2045-12-04T00:00:00.000Z' };
  const errs = validatePart(mk({ rows: [ok, date, { ...date }] }), allow);
  assert.ok(errs.some((e) => /"y3" is not an amount in 2 rows \(first: row 1\)/.test(e)), errs.join('|'));
  assert.ok(!errs.join('|').includes('2045'), 'values stay out of the log');
  assert.ok(validatePart(mk({ rows: [{ ...ok, total: 'ไม่มี' }] }), allow).some((e) => /"total" is not an amount/.test(e)));
});

test('amounts Excel really sends still pass: numbers, decimals, commas, ฿, dash for zero, empty', () => {
  const ok = mk().rows[0];
  for (const v of [53323, '53323', '53323.5', '1,234.50', '฿1,200', '-', '', ' 42 ']) {
    assert.deepEqual(validatePart(mk({ rows: [{ ...ok, y1: v }] }), allow), [], String(v));
  }
});

test('a date field must read as a date in 2015–2040; serials, ISO and Thai dd/mm/yyyy pass', () => {
  const ok = mk().rows[0];
  for (const v of ['46000', 46000, '2026-11-05', '2026-11-05T00:00:00Z', '05/11/2569', '5/11/2026', '']) {
    assert.deepEqual(validatePart(mk({ rows: [{ ...ok, ref_date: v }] }), allow), [], String(v));
  }
  const letter = validatePart(mk({ rows: [{ ...ok, ref_date: 'กขท.(ขธ)123/2569' }] }), allow);
  assert.ok(letter.some((e) => /"ref_date" is not a date/.test(e)), letter.join('|'));
  assert.ok(validatePart(mk({ rows: [{ ...ok, target_date: '1990-01-01' }] }), allow).some((e) => /"target_date" is not a date/.test(e)));
});

test('the first target date is kept when Excel overwrites it, from the day the job has its letter', () => {
  const r = (o) => ({ branch_code: 'T1', ref: 'L1', target_date: '46100', ...o });
  const a = keepFirstTargets([r()]);
  assert.equal(a[0].target_first, '46100');
  const b = keepFirstTargets([r({ target_date: '46130' })], a);
  assert.deepEqual([b[0].target_date, b[0].target_first], ['46130', '46100']);
  assert.equal(keepFirstTargets([r({ target_date: '46150' })], b)[0].target_first, '46100');
  assert.equal(keepFirstTargets([r({ target_date: '46130' })], [r()])[0].target_first, '46100', 'data saved before this existed');
  assert.equal(keepFirstTargets([r()], [r({ ref: 'รอหนังสือ', target_date: '46000' })])[0].target_first, '46100', 'a date set before the letter does not count');
  assert.ok(!('target_first' in keepFirstTargets([r({ target_date: '' })])[0]));
  assert.ok(!('target_first' in keepFirstTargets([r({ ref: 'รอหนังสือ', target_first: '1' })])[0]), 'never taken from the payload');
});

test('assemble command carries the first target date from the data.json it replaces', () => {
  const dir = tmp(); const inbox = join(dir, 'inbox'); const out = join(dir, 'data.json');
  const row = { branch_code: 'T1', branch_name: 'x', ref: 'L1', target_date: '46130' };
  writeFileSync(out, JSON.stringify({ schema_version: 1, generated_at: '2026-12-18T03:00:00Z', rows: [{ ...row, target_date: '46100' }] }));
  run('store', ev(dir, mk({ rows: [row] })), inbox);
  assert.equal(run('assemble', inbox, B, out).stdout.trim(), 'complete');
  const doc = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(doc.rows[0].target_first, '46100');
  assert.deepEqual(validate(doc, allow), []);
});
