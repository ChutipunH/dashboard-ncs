import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from './validate-data.mjs';

const KEYS = ['schema_version', 'batch', 'part', 'parts', 'rows'];
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

// Error messages never include payload values.
export function validatePart(p, allowlist) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return ['payload must be an object'];
  const errors = [];
  const keys = Object.keys(p);
  if (keys.length !== KEYS.length || !KEYS.every((k) => keys.includes(k))) errors.push('payload keys must be exactly: ' + KEYS.join(', '));
  if (p.schema_version !== 1) errors.push('schema_version must be 1');
  const batchOk = typeof p.batch === 'string' && ISO_UTC.test(p.batch) && !Number.isNaN(Date.parse(p.batch));
  if (!batchOk) errors.push('batch must be an ISO 8601 UTC timestamp');
  const intsOk = Number.isInteger(p.part) && Number.isInteger(p.parts);
  if (!intsOk) errors.push('part and parts must be integers');
  else {
    if (p.parts < 1 || p.parts > 50) errors.push('parts must be between 1 and 50');
    if (p.part < 0 || p.part >= p.parts) errors.push('part must satisfy 0 <= part < parts');
  }
  if (!Array.isArray(p.rows)) errors.push('rows must be an array');
  else if (p.rows.length > 50) errors.push('rows must have at most 50 entries');
  errors.push(...validate({ schema_version: 1, generated_at: batchOk ? p.batch : 'x', rows: p.rows }, allowlist));
  return errors;
}

export function assemble(parts, batch) {
  const mine = parts.filter((p) => p && p.batch === batch);
  if (!mine.length) return null;
  const total = mine[0].parts;
  if (!Number.isInteger(total) || mine.some((p) => p.parts !== total)) return null;
  const rows = [];
  for (let n = 0; n < total; n++) {
    const p = mine.find((q) => q.part === n);
    if (!p || !Array.isArray(p.rows)) return null;
    rows.push(...p.rows);
  }
  return { schema_version: 1, generated_at: batch, rows };
}

function main([eventPath, inboxDir, dataOut]) {
  if (!eventPath || !inboxDir || !dataOut) { console.error('usage: node scripts/ingest.mjs <event.json> <inboxDir> <dataJsonOut>'); return 1; }
  const allow = JSON.parse(readFileSync(new URL('./allowlist.json', import.meta.url), 'utf8'));
  let payload;
  try { payload = JSON.parse(readFileSync(eventPath, 'utf8')).client_payload; }
  catch { console.error('cannot read event file'); return 1; }
  const errs = validatePart(payload, allow);
  if (errs.length) { console.error(errs.join('\n')); return 1; }
  mkdirSync(inboxDir, { recursive: true });
  writeFileSync(join(inboxDir, `part-${payload.part}.json`), JSON.stringify(payload));
  const stored = [];
  for (const f of readdirSync(inboxDir)) {
    if (!/^part-\d+\.json$/.test(f)) continue;
    try { stored.push(JSON.parse(readFileSync(join(inboxDir, f), 'utf8'))); } catch { /* ignore unreadable */ }
  }
  const doc = assemble(stored, payload.batch);
  if (!doc) { console.log('waiting'); return 0; }
  const docErrs = validate(doc, allow);
  if (docErrs.length) { console.error(docErrs.join('\n')); return 1; }
  mkdirSync(join(dataOut, '..'), { recursive: true });
  writeFileSync(dataOut, JSON.stringify(doc, null, 2) + '\n');
  console.log('complete');
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
