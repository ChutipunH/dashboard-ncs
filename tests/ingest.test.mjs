import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validate } from '../scripts/validate-data.mjs';
import { validatePart, assemble } from '../scripts/ingest.mjs';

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

function runCli(payload, dir, name) {
  const ev = join(dir, name);
  writeFileSync(ev, JSON.stringify({ client_payload: payload }));
  return spawnSync(process.execPath, [CLI, ev, join(dir, 'inbox'), join(dir, 'data.json')], { encoding: 'utf8' });
}

test('CLI waiting then complete', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
  const r0 = runCli(mk({ part: 0, parts: 2, rows: [rows[0]] }), dir, 'e0.json');
  assert.equal(r0.status, 0);
  assert.equal(r0.stdout.trim(), 'waiting');
  assert.ok(existsSync(join(dir, 'inbox', 'part-0.json')));
  assert.ok(!existsSync(join(dir, 'data.json')));
  const r1 = runCli(mk({ part: 1, parts: 2, rows: [rows[1]] }), dir, 'e1.json');
  assert.equal(r1.status, 0);
  assert.equal(r1.stdout.trim(), 'complete');
  const doc = JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8'));
  assert.deepEqual(validate(doc, allow), []);
  assert.equal(doc.generated_at, B);
  assert.equal(doc.rows.length, 2);
});

test('CLI rejects CA without leaking it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ingest-'));
  const r = runCli(mk({ rows: [{ ref: '20012345678' }] }), dir, 'e.json');
  assert.equal(r.status, 1);
  assert.ok(!r.stdout.includes('20012345678'));
  assert.ok(!r.stderr.includes('20012345678'));
  assert.ok(!existsSync(join(dir, 'inbox')));
  assert.ok(!existsSync(join(dir, 'data.json')));
});
