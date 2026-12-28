import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from './validate-data.mjs';
import { hasRef } from '../assets/js/rules.js';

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

// Excel overwrites Target Date when a job slips, so the first one seen since the job had its reference
// letter is carried from one data.json to the next as target_first (the original plan on แผนงาน).
export function keepFirstTargets(rows, prevRows = []) {
  const prev = new Map(prevRows.filter((r) => r?.branch_code).map((r) => [r.branch_code, r]));
  return rows.map(({ target_first: _, ...row }) => {
    const old = prev.get(row.branch_code);
    const first = old?.target_first || (old && hasRef(old) && old.target_date) || (hasRef(row) && row.target_date);
    return first ? { ...row, target_first: first } : row;
  });
}

const STATIC_MSGS = new Set([
  'payload must be an object', 'schema_version must be 1', 'batch must be an ISO 8601 UTC timestamp',
  'part and parts must be integers', 'parts must be between 1 and 50', 'part must satisfy 0 <= part < parts',
  'rows must be an array', 'rows must have at most 50 entries', 'document must be an object',
  'generated_at must be a non-empty string',
]);
// Public logs: map messages to text free of payload-derived names or values.
export function redact(msg) {
  if (STATIC_MSGS.has(msg) || msg.startsWith('payload keys must be exactly: ')) return msg.startsWith('payload keys') ? 'payload keys must be exactly: ' + KEYS.join(', ') : msg;
  let m;
  if ((m = /^row (\d+): unknown key/.exec(msg))) return `row ${m[1]}: unknown key`;
  if ((m = /^row (\d+): must be an object$/.exec(msg))) return `row ${m[1]}: must be an object`;
  if ((m = /^row (\d+): "[\s\S]*" looks like a CA number$/.exec(msg))) return `row ${m[1]}: value looks like a CA number`;
  if ((m = /^row (\d+): "[\s\S]*" looks like a phone number$/.exec(msg))) return `row ${m[1]}: value looks like a phone number`;
  return 'invalid payload';
}

const loadAllow = () => JSON.parse(readFileSync(new URL('./allowlist.json', import.meta.url), 'utf8'));
const later = (a, b) => Date.parse(a) > Date.parse(b);

function readParts(inboxDir) {
  const stored = [];
  let names = [];
  try { names = readdirSync(inboxDir); } catch { /* no inbox yet */ }
  for (const f of names) {
    if (!/^part-\d+\.json$/.test(f)) continue;
    try { stored.push(JSON.parse(readFileSync(join(inboxDir, f), 'utf8'))); } catch { /* ignore unreadable */ }
  }
  return stored;
}

// store <event.json> <inboxDir>: prints "stored <batch>" or "stale".
function store([eventPath, inboxDir]) {
  if (!eventPath || !inboxDir) { console.error('usage: node scripts/ingest.mjs store <event.json> <inboxDir>'); return 1; }
  let payload;
  try { payload = JSON.parse(readFileSync(eventPath, 'utf8')).client_payload; }
  catch { console.error('cannot read event file'); return 1; }
  const errs = validatePart(payload, loadAllow());
  if (errs.length) { console.error(errs.map(redact).join('\n')); return 1; }
  const file = join(inboxDir, `part-${payload.part}.json`);
  try {
    const existing = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof existing.batch === 'string' && later(existing.batch, payload.batch)) { console.log('stale'); return 0; }
  } catch { /* none or unreadable: overwrite */ }
  mkdirSync(inboxDir, { recursive: true });
  writeFileSync(file, JSON.stringify(payload));
  console.log(`stored ${payload.batch}`);
  return 0;
}

// assemble <inboxDir> <batch> <dataJsonOut>: prints complete | waiting | stale.
function assembleCmd([inboxDir, batch, dataOut]) {
  if (!inboxDir || !batch || !dataOut) { console.error('usage: node scripts/ingest.mjs assemble <inboxDir> <batch> <dataJsonOut>'); return 1; }
  if (!ISO_UTC.test(batch) || Number.isNaN(Date.parse(batch))) { console.error('batch must be an ISO 8601 UTC timestamp'); return 1; }
  let cur = null;
  try {
    cur = JSON.parse(readFileSync(dataOut, 'utf8'));
    if (typeof cur.generated_at === 'string' && later(cur.generated_at, batch)) { console.log('stale'); return 0; }
  } catch { /* no current data */ }
  const doc = assemble(readParts(inboxDir), batch);
  if (!doc) { console.log('waiting'); return 0; }
  doc.rows = keepFirstTargets(doc.rows, Array.isArray(cur?.rows) ? cur.rows : []);
  const docErrs = validate(doc, loadAllow());
  if (docErrs.length) { console.error(docErrs.map(redact).join('\n')); return 1; }
  mkdirSync(dirname(dataOut), { recursive: true });
  writeFileSync(dataOut, JSON.stringify(doc, null, 2) + '\n');
  console.log('complete');
  return 0;
}

function main([cmd, ...args]) {
  if (cmd === 'store') return store(args);
  if (cmd === 'assemble') return assembleCmd(args);
  console.error('usage: node scripts/ingest.mjs store|assemble ...');
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
