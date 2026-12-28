// แปลงค่าดิบจาก data.json -> Row (ดู shared-interfaces)
import { hasRef } from './rules.js';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
};

/** คืน 'YYYY-MM-DD' หรือ null — ไม่ใช้ timezone ของเครื่อง */
export function parseDate(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || v <= 0) return null;
    const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n >= 20000 && n <= 80000 ? parseDate(n) : null;
  }
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) {
    let y = +m[3];
    if (y > 2400) y -= 543;
    return ymd(y, +m[2], +m[1]);
  }
  return null;
}

export function parseAmount(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  const s = v.replace(/[,\s฿]/g, '');
  if (s === '' || !/^-?\d+(\.\d+)?$/.test(s)) return 0;
  return Number(s);
}

export function parseCoord(v) {
  let n;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && v.trim() !== '') {
    const s = v.trim();
    if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
      const t = Date.parse(s);
      n = Number.isNaN(t) ? NaN : Math.round(((t - Date.UTC(1899, 11, 30)) / 86400000) * 1e6) / 1e6;
    } else n = Number(s);
  } else return null;
  return Number.isFinite(n) && n !== 0 ? n : null;
}

const text = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};
const str = (v) => text(v) ?? '';
const inBox = (n, lo, hi) => (n !== null && n >= lo && n <= hi ? n : null);
const flag = (v, yes, no) => {
  if (v === true || v === 1) return yes;
  if (v === false || v === 0) return no;
  const t = text(v);
  if (t === null) return no;
  const l = t.toLowerCase();
  if (l === '1' || l === 'true') return yes;
  if (l === '0' || l === 'false') return no;
  return t;
};

export function normalizeRows(raw) {
  const seen = new Map();
  return raw.flatMap((r, i) => {
    const branchCode = str(r.branch_code);
    if (branchCode === '' && str(r.branch_name) === '') return [];
    let id;
    if (branchCode === '') id = `row-${i + 1}`;
    else {
      const n = (seen.get(branchCode) ?? 0) + 1;
      seen.set(branchCode, n);
      id = n === 1 ? branchCode : `${branchCode}-${n}`;
    }
    const k4 = ['y1', 'y2', 'y3', 'extra'];
    const by = (fn, p) => Object.fromEntries(k4.map((k) => [k, fn(r[`${p}_${k}`])]));
    return [{
      id,
      ref: text(r.ref),
      refDate: parseDate(r.ref_date), // วันที่ได้รับหนังสือ (column C); not the start date
      branchCode,
      branchName: str(r.branch_name),
      startDate: parseDate(r.start_date),
      targetDate: parseDate(r.target_date),
      firstTargetDate: parseDate(r.target_first) ?? parseDate(r.target_date), // the original plan; Excel overwrites target_date
      actualCompletionDate: parseDate(r.actual_completion_date),
      responsiblePea: text(r.responsible_pea),
      khet: text(r.khet),
      lat: inBox(parseCoord(r.lat), 5, 21),
      lng: inBox(parseCoord(r.lng), 97, 106),
      amounts: Object.fromEntries(k4.map((k) => [k, parseAmount(r[k])])),
      total: parseAmount(r.total),
      inv: by(parseDate, 'inv'),
      pay: by(parseDate, 'pay'),
      st: { y1: str(r.st_y1), y2: str(r.st_y2), y3: str(r.st_y3) },
      status: str(r.status),
      moveIn: parseDate(r.move_in) ?? text(r.move_in),
      powerOn: flag(r.power_on, 'จ่ายไฟแล้ว', 'ยังไม่จ่ายไฟ'),
      photoUploaded: flag(r.photo_uploaded, 'อัปโหลดแล้ว', 'ยังไม่อัปโหลด'),
      opStatus: text(r.op_status),
    }];
  });
}

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' });
export function todayBangkok(nowMs) {
  return fmt.format(new Date(nowMs));
}

export function isStale(generatedAtIso, nowMs, maxMinutes = 60) {
  const t = Date.parse(generatedAtIso);
  if (Number.isNaN(t)) return true;
  return nowMs - t > maxMinutes * 60000;
}

// The dataset every view reads: normalised rows that have a reference letter, plus when it was generated.
export function datasetFrom(doc, nowMs) {
  return {
    rows: normalizeRows(doc?.rows).filter(hasRef),
    generatedAt: doc?.generated_at ?? '',
    today: todayBangkok(nowMs),
  };
}
