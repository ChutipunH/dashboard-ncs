import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CA_STRIPPED = /^200\d{8}$/;
const CA_EMBEDDED = /(^|\D)200\d{8}(\D|$)/;
const PHONE = /(^|\D)0\d{8,9}(\D|$)/;

export function validate(doc, allowlist) {
  const errors = [];
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return ['document must be an object'];
  if (doc.schema_version !== 1) errors.push('schema_version must be 1');
  if (typeof doc.generated_at !== 'string' || !doc.generated_at) errors.push('generated_at must be a non-empty string');
  if (!Array.isArray(doc.rows)) return [...errors, 'rows must be an array'];
  const allow = new Set(allowlist);
  doc.rows.forEach((row, i) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) { errors.push(`row ${i}: must be an object`); return; }
    for (const [k, v] of Object.entries(row)) {
      if (!allow.has(k)) { errors.push(`row ${i}: unknown key "${k}"`); continue; }
      if (v === null || v === undefined) continue;
      const s = String(v);
      if (CA_STRIPPED.test(s.replace(/\D/g, '')) || CA_EMBEDDED.test(s)) errors.push(`row ${i}: "${k}" looks like a CA number`);
      if (PHONE.test(s.replace(/[-\s]/g, ''))) errors.push(`row ${i}: "${k}" looks like a phone number`);
    }
  });
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2];
  if (!path) { console.error('usage: node scripts/validate-data.mjs <path>'); process.exit(1); }
  const allow = JSON.parse(readFileSync(new URL('./allowlist.json', import.meta.url), 'utf8'));
  let errs;
  try { errs = validate(JSON.parse(readFileSync(path, 'utf8')), allow); }
  catch (e) { errs = [`cannot read/parse ${path}: ${e.message}`]; }
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
  console.log('OK');
}
