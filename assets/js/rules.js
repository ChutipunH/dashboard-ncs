// Business rules: status groups, revenue buckets, due dates, per-khet summary.
export const GROUP_LABEL = {
  pending: 'ยังไม่ออกใบแจ้งหนี้',
  collecting: 'ระหว่างชำระ',
  done: 'ชำระครบ',
  unknown: 'ไม่ทราบสถานะ',
  cancelled: 'ยกเลิก',
};
export const GROUPS = ['pending', 'collecting', 'done', 'unknown', 'cancelled'];
export const NO_KHET = 'ไม่ระบุเขต';
// Status-group colours for SVG/Leaflet; mirror --c-* in theme.css.
export const GROUP_COLOR = { pending: '#8fa8ff', collecting: '#ffd27a', done: '#5cffd8', unknown: '#8c8c8c', cancelled: '#8a8fa3' };

export function hasRef(row) {
  const r = typeof row?.ref === 'string' ? row.ref.trim() : '';
  return r !== '' && !r.includes('รอหนังสือ');
}

// งานยกเลิก (GLOSSARY): สถานะการดำเนินงาน "ยกเลิก". Its money is to be refunded, so it is left out
// of every figure; it is only counted and listed on its own.
export function isCancelled(row) {
  return String(row?.opStatus ?? '').trim() === 'ยกเลิก';
}

// the group a job is shown in: its payment status, or cancelled
export function rowGroup(row) {
  return isCancelled(row) ? 'cancelled' : statusGroup(row?.status);
}

export function statusGroup(status) {
  const s = String(status ?? '').trim();
  if (s.startsWith('ชำระครบทุกรายการ')) return 'done';
  if (s.startsWith('ชำระแล้ว ')) return 'collecting';
  if (s.startsWith('ออกใบแจ้งหนี้แล้ว')) return 'collecting';
  if (s.startsWith('รอออกใบแจ้งหนี้') || s === 'ไม่มีรายการเรียกเก็บ') return 'pending';
  return 'unknown';
}

// งวด and ช่องเงิน (see GLOSSARY.md). Y1–Y3 follow the status text in Excel; งานเพิ่ม has none,
// so it follows its invoice and pay dates.
// names as in the PEA paper report (owner, 2026-12-20)
const ITEMS = [['y1', 'รายได้ค่าธรรมเนียมขอใช้ไฟฟ้า (คำร้อง Y1)'], ['y2', 'ค่าก่อสร้างขยายเขต (คำร้อง Y2)'], ['y3', 'ค่า Hotline เชื่อมสาย (คำร้อง Y3)'], ['extra', 'งานเพิ่ม']];
export const ITEM_LABEL = Object.fromEntries(ITEMS);
export const ITEM_KEYS = ITEMS.map(([k]) => k);
// the name without the request code: 'ค่าก่อสร้างขยายเขต (คำร้อง Y2)' -> 'ค่าก่อสร้างขยายเขต'
export const ITEM_NAME = Object.fromEntries(ITEMS.map(([k, l]) => [k, l.replace(/ \(.*\)$/, '')]));
// one colour per งวด kind wherever money is split by kind (validated for colour-blind separation on the dark surface)
export const ITEM_COLOR = { y1: '#1b9cc9', y2: '#e8622f', y3: '#9b5ae8', extra: '#6fae12' };
export const BUCKETS = ['collected', 'awaiting', 'unbilled'];
export const BUCKET_LABEL = { collected: 'รับชำระแล้ว', awaiting: 'รอชำระ', unbilled: 'ยังไม่ออกใบแจ้งหนี้' };
// the status group whose colour a bucket borrows
export const BUCKET_GROUP = { collected: 'done', awaiting: 'collecting', unbilled: 'pending' };

function statusBucket(st) {
  const s = String(st ?? '').trim();
  if (s.startsWith('ชำระแล้ว')) return 'collected';
  if (s.startsWith('ออกใบแจ้งหนี้แล้ว')) return 'awaiting';
  if (s.startsWith('รอออกใบแจ้งหนี้')) return 'unbilled';
  return null;
}

function datesBucket(amount, inv, pay) {
  if (!(amount > 0)) return null;
  if (pay) return 'collected';
  if (inv) return 'awaiting';
  return 'unbilled';
}

// The four งวด of a job: { key, label, amount, bucket (null when it has none), status, inv, pay }.
export function itemsOf(row) {
  return ITEMS.map(([key, label]) => {
    const n = Number(row?.amounts?.[key]);
    const amount = Number.isFinite(n) ? n : 0;
    const inv = row?.inv?.[key] ?? null;
    const pay = row?.pay?.[key] ?? null;
    const status = key === 'extra' ? null : (row?.st?.[key] ?? null);
    const bucket = key === 'extra' ? datesBucket(amount, inv, pay) : statusBucket(status);
    return { key, label, amount, bucket, status, inv, pay };
  });
}

export function revenueByMoney(rows) {
  const r = { collected: 0, awaiting: 0, unbilled: 0, total: 0, mismatch: false };
  for (const row of rows) {
    if (isCancelled(row)) continue;
    for (const it of itemsOf(row)) if (it.bucket) r[it.bucket] += it.amount;
    r.total += row.total;
  }
  r.mismatch = Math.abs(r.collected + r.awaiting + r.unbilled - r.total) > 0.5;
  if (r.mismatch) console.warn('revenueByMoney: buckets do not sum to total', r);
  return r;
}

export function countByGroup(rows) {
  const c = { pending: 0, collecting: 0, done: 0, unknown: 0, cancelled: 0 };
  for (const row of rows) c[rowGroup(row)]++;
  return c;
}

export function byKhet(rows) {
  const m = new Map();
  for (const row of rows) {
    if (isCancelled(row)) continue;
    const khet = row.khet ?? NO_KHET;
    if (!m.has(khet)) m.set(khet, { khet, pending: 0, collecting: 0, done: 0, unknown: 0, count: 0 });
    const e = m.get(khet);
    e[statusGroup(row.status)]++;
    e.count++;
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.khet.localeCompare(b.khet, 'th'));
}

// ภาค and เขต (see GLOSSARY.md). Only the 12 known codes belong to a ภาค; a blank or unknown code is อื่น ๆ.
export const REGIONS = [['กฟน.', 'เหนือ'], ['กฟฉ.', 'ตะวันออกเฉียงเหนือ'], ['กฟก.', 'กลาง'], ['กฟต.', 'ใต้']];
export const OTHER = 'อื่น ๆ';
export const KHETS = REGIONS.flatMap(([p]) => [1, 2, 3].map((n) => p + n));

export function regionOf(khet) {
  if (!KHETS.includes(khet)) return OTHER;
  return REGIONS.find(([p]) => khet.startsWith(p))[0];
}

export function khetGroups(rows) {
  const by = new Map(byKhet(rows).map((e) => [e.khet, e]));
  const known = new Set();
  const groups = REGIONS.map(([prefix, name]) => ({
    prefix,
    name,
    cols: KHETS.filter((k) => regionOf(k) === prefix).map((khet) => {
      const n = khet.slice(prefix.length);
      known.add(khet);
      const e = by.get(khet) ?? { pending: 0, collecting: 0, done: 0, unknown: 0, count: 0 };
      return { khet, short: n, pending: e.pending, collecting: e.collecting, done: e.done, unknown: e.unknown, count: e.count };
    }),
  }));
  const others = byKhet(rows).filter((e) => !known.has(e.khet));
  if (others.length) groups.push({ prefix: OTHER, name: '', cols: others.map((e) => ({ ...e, short: e.khet })) });
  return groups;
}

function dayNum(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

export function dueInfo(row, today) {
  if (!row.targetDate) return { kind: null, days: null };
  const days = Math.round(dayNum(row.targetDate) - dayNum(today));
  let kind = null;
  if (!row.actualCompletionDate) {
    if (days < 0) kind = 'overdue';
    else if (days <= 14) kind = 'soon';
  }
  return { kind, days };
}

export function upcoming(rows, today, n = 5) {
  const items = [];
  for (const row of rows) {
    if (isCancelled(row)) continue;
    const { kind, days } = dueInfo(row, today);
    if (kind) items.push({ row, kind, days });
  }
  items.sort((a, b) => (a.kind === b.kind ? a.days - b.days : a.kind === 'overdue' ? -1 : 1));
  return items.slice(0, n).map((i) => i.row);
}

// The due list on the overview: counts of overdue and soon jobs, and which to show. Overdue jobs
// come first, but `reserve` places are kept for soon jobs so they are never pushed out of sight.
// all: every overdue and soon job.
export function dueBoard(rows, today, { n = 5, reserve = 2, all = false } = {}) {
  const over = [], soon = [];
  for (const row of rows) {
    if (isCancelled(row)) continue;
    const { kind, days } = dueInfo(row, today);
    if (kind === 'overdue') over.push({ row, kind, days });
    else if (kind === 'soon') soon.push({ row, kind, days });
  }
  over.sort((a, b) => a.days - b.days);
  soon.sort((a, b) => a.days - b.days);
  let items;
  if (all) items = [...over, ...soon];
  else {
    const o = Math.min(over.length, n - Math.min(soon.length, reserve, n));
    items = [...over.slice(0, o), ...soon.slice(0, n - o)];
  }
  return { overdue: over.length, soon: soon.length, total: over.length + soon.length, items };
}

// Per-khet summary like the paper report: jobs, power-on, and money paid per งวด kind.
// No month: every job (paid or not) and all money paid. With a month ('YYYY-MM'): only jobs with a
// payment dated in that month, and only that month's money. งานยกเลิก are never counted.
// All 12 khets are always listed (zeros included); other khet codes follow when they have jobs.
const SUM_KEYS = ['count', 'powered', 'working', 'y1', 'y2', 'y3', 'extra', 'total'];
export function khetSummary(rows, month = null) {
  const blank = (khet) => ({ khet, ...Object.fromEntries(SUM_KEYS.map((k) => [k, 0])) });
  const by = new Map(KHETS.map((k) => [k, blank(k)]));
  for (const row of rows) {
    if (isCancelled(row)) continue;
    const paid = itemsOf(row).filter((it) => it.bucket === 'collected' && (!month || String(it.pay ?? '').startsWith(month)));
    if (month && !paid.length) continue;
    const khet = row.khet || NO_KHET;
    const e = by.get(khet) ?? blank(khet);
    e.count++;
    if (row.powerOn === 'จ่ายไฟแล้ว') e.powered++; else e.working++;
    for (const it of paid) { e[it.key] += it.amount; e.total += it.amount; }
    by.set(khet, e);
  }
  const rank = (k) => { const i = KHETS.indexOf(k); return i < 0 ? KHETS.length : i; };
  const list = [...by.values()].sort((a, b) => rank(a.khet) - rank(b.khet) || a.khet.localeCompare(b.khet, 'th'));
  const sum = Object.fromEntries(SUM_KEYS.map((k) => [k, list.reduce((n, e) => n + e[k], 0)]));
  return { rows: list, sum };
}

// months ('YYYY-MM') with money paid, newest first
export function payMonths(rows) {
  const set = new Set();
  for (const row of rows) {
    if (isCancelled(row)) continue;
    for (const it of itemsOf(row)) if (it.bucket === 'collected' && /^\d{4}-\d{2}/.test(it.pay ?? '')) set.add(it.pay.slice(0, 7));
  }
  return [...set].sort().reverse();
}

// ขั้นตอนงาน (GLOSSARY): where a job stands on the way from the reference letter to power-on, how long it
// has been there and, at the last step, how long is left before the target date. One rule for the site.
export const STAGE_LIMITS = { invoice: { warn: 15, late: 30 }, pay: { warn: 15, late: 30 }, power: { warn: 14 } };
export const STAGE_LABEL = { invoice: 'รอออกใบแจ้งหนี้', pay: 'รอชำระ', power: 'รอจ่ายไฟ', powered: 'จ่ายไฟแล้ว', unknown: 'ไม่ทราบสถานะ' };
// the steps a ติดตามงาน card can narrow the list to
export const STAGE_FILTERS = ['invoice', 'pay', 'power', 'powered'];
// the columns the ติดตามงาน job tables can be sorted by (place: กฟฟ., or เขต in the all-khets list)
export const TRACK_SORTS = ['name', 'place', 'ref', 'stage', 'wait', 'value', 'due'];
export const STAGE_STEP = { invoice: 1, pay: 2, power: 3, powered: 4, unknown: 0 }; // letter → invoice → paid → power-on
export const isPowered = (row) => row?.powerOn === 'จ่ายไฟแล้ว' || /^\d{4}-\d{2}-\d{2}$/.test(String(row?.powerOn ?? ''));
const isDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const since = (from, today) => (isDay(from) && isDay(today) ? Math.round(dayNum(today) - dayNum(from)) : null);
// days from today to a date (negative once it has passed); null when either is missing
export const daysTo = (date, today) => (isDay(date) && isDay(today) ? Math.round(dayNum(date) - dayNum(today)) : null);
const byElapsed = (days, lim) => (days === null ? null : days > lim.late ? 'late' : days > lim.warn ? 'warn' : 'ok');

// { step, label, from, days, left, level, extra }: days = days spent in this step (null when its start
// date is missing); left = days to the target date (power step only); level = ok | warn | late | done | null;
// extra = the งานเพิ่ม bucket when it still lags behind (shown as a note).
// The step follows the Y1–Y3 instalments, not the row status: in the sheet "ไม่มีรายการเรียกเก็บ" means no
// invoice has been raised yet (every instalment still reads รอออกใบแจ้งหนี้).
export function jobStage(row, today) {
  const g = rowGroup(row);
  const all = itemsOf(row);
  const items = all.filter((it) => it.key !== 'extra');
  const ex = all.find((it) => it.key === 'extra');
  const extra = ex && (ex.bucket === 'unbilled' || ex.bucket === 'awaiting') ? ex.bucket : null;
  const make = (step, from, more = {}) => ({ step, label: STAGE_LABEL[step], from: from ?? null, days: since(from, today), left: null, level: null, extra, ...more });
  if (g === 'unknown' || g === 'cancelled') return make('unknown', null);
  const awaiting = items.filter((it) => it.bucket === 'awaiting');
  if (awaiting.length) {
    const invs = awaiting.filter((it) => isDay(it.inv)).map((it) => it.inv).sort();
    const s = make('pay', invs[0] ?? null);
    return { ...s, level: byElapsed(s.days, STAGE_LIMITS.pay) };
  }
  if (items.some((it) => it.bucket === 'unbilled')) {
    const s = make('invoice', row.refDate);
    return { ...s, level: byElapsed(s.days, STAGE_LIMITS.invoice) };
  }
  // fully paid (or nothing to bill): waiting for power-on, against the target date
  if (isPowered(row)) return make('powered', null, { level: 'done' });
  const pays = items.filter((it) => isDay(it.pay)).map((it) => it.pay).sort();
  const s = make('power', pays.at(-1) ?? null);
  const left = daysTo(row.targetDate, today);
  return { ...s, left, level: left === null ? null : left < 0 ? 'late' : left <= STAGE_LIMITS.power.warn ? 'warn' : 'ok' };
}

// most urgent first: late, warn, ok, no colour, done. Within a colour, how far past its step's warning
// line the job is (days waited beyond it, or days short of the target date), so steps compare fairly.
const LEVEL_RANK = { late: 0, warn: 1, ok: 2, null: 3, done: 4 };
const pressure = (s) => (s.step === 'power' ? (s.left === null ? -1e9 : STAGE_LIMITS.power.warn - s.left)
  : s.days === null ? -1e9 : s.days - (STAGE_LIMITS[s.step]?.warn ?? 0));
export function stageOrder(a, b) {
  return LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || pressure(b) - pressure(a);
}
