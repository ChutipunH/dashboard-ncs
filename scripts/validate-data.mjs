import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseDate } from '../assets/js/data.js';

const CA_STRIPPED = /^200\d{8}$/;
const CA_EMBEDDED = /(^|\D)200\d{8}(\D|$)/;
const PHONE = /(^|\D)0\d{8,9}(\D|$)/;

// Each field must hold the kind of value the site reads from it. A batch with a field of the wrong kind
// is refused whole, so the site keeps the last good data (shown as old after an hour) instead of
// quietly showing wrong money: a date in a money field reads as ฿0. Seen when the flow's DateTime
// Format turned a date-formatted money column into dates, and when a letter-number column was mapped
// to ref_date.
const MONEY_KEYS = ['y1', 'y2', 'y3', 'extra', 'total'];
const DATE_KEYS = ['ref_date', 'start_date', 'target_date', 'target_first', 'actual_completion_date',
  'inv_y1', 'inv_y2', 'inv_y3', 'inv_extra', 'pay_y1', 'pay_y2', 'pay_y3', 'pay_extra'];
const YEARS = [2015, 2040];
// a number, or a numeric string (commas, spaces and ฿ allowed); empty or "-" (Excel's zero) means none
const isAmount = (v) => (typeof v === 'number' ? Number.isFinite(v)
  : typeof v === 'string' && /^(-|-?\d+(\.\d+)?)?$/.test(v.replace(/[,\s฿]/g, '')));
const isDay = (v) => {
  if (v === '' || (typeof v === 'string' && v.trim() === '')) return true;
  const d = parseDate(v);
  return !!d && +d.slice(0, 4) >= YEARS[0] && +d.slice(0, 4) <= YEARS[1];
};

// one line per field however many rows break it (a mapping mistake breaks the whole column)
function kindErrors(rows) {
  const out = [];
  const tally = (keys, ok, what) => {
    for (const k of keys) {
      const bad = [];
      rows.forEach((row, i) => { if (row && typeof row === 'object' && row[k] != null && !ok(row[k])) bad.push(i); });
      if (bad.length) out.push(`"${k}" ${what} in ${bad.length} row${bad.length > 1 ? 's' : ''} (first: row ${bad[0]})`);
    }
  };
  tally(MONEY_KEYS, isAmount, 'is not an amount');
  tally(DATE_KEYS, isDay, `is not a date in ${YEARS[0]}–${YEARS[1]}`);
  return out;
}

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
  errors.push(...kindErrors(doc.rows));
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
