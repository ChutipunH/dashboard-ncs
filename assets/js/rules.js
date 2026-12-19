// Business rules: status groups, revenue buckets, due dates, per-khet summary.
export const GROUP_LABEL = {
  pending: 'คงค้าง',
  collecting: 'ระหว่างเก็บเงิน',
  done: 'เก็บเงินครบ',
  unknown: 'ไม่ทราบสถานะ',
};
const GROUPS = ['pending', 'collecting', 'done', 'unknown'];
const NO_KHET = 'ไม่ระบุเขต';

export function hasRef(row) {
  const r = typeof row?.ref === 'string' ? row.ref.trim() : '';
  return r !== '' && !r.includes('รอหนังสือ');
}

export function statusGroup(status) {
  const s = String(status ?? '').trim();
  if (s.startsWith('ชำระครบทุกรายการ')) return 'done';
  if (s.startsWith('ชำระแล้ว ')) return 'collecting';
  if (s.startsWith('ออกใบแจ้งหนี้แล้ว')) return 'collecting';
  if (s.startsWith('รอออกใบแจ้งหนี้') || s === 'ไม่มีรายการเรียกเก็บ') return 'pending';
  return 'unknown';
}

export function itemBucket(st) {
  const s = String(st ?? '').trim();
  if (s.startsWith('ชำระแล้ว')) return 'collected';
  if (s.startsWith('ออกใบแจ้งหนี้แล้ว')) return 'awaiting';
  if (s.startsWith('รอออกใบแจ้งหนี้')) return 'unbilled';
  return null;
}

export function extraBucket(amount, inv, pay) {
  if (!(Number(amount) > 0)) return null;
  if (pay) return 'collected';
  if (inv) return 'awaiting';
  return 'unbilled';
}

export function revenueByMoney(rows) {
  const r = { collected: 0, awaiting: 0, unbilled: 0, total: 0, mismatch: false };
  for (const row of rows) {
    for (const k of ['y1', 'y2', 'y3']) {
      const b = itemBucket(row.st[k]);
      if (b) r[b] += row.amounts[k];
    }
    const eb = extraBucket(row.amounts.extra, row.inv.extra, row.pay.extra);
    if (eb) r[eb] += row.amounts.extra;
    r.total += row.total;
  }
  r.mismatch = Math.abs(r.collected + r.awaiting + r.unbilled - r.total) > 0.5;
  if (r.mismatch) console.warn('revenueByMoney: buckets do not sum to total', r);
  return r;
}

export function revenueByType(rows) {
  const r = { y1: 0, y2: 0, y3: 0, extra: 0 };
  for (const row of rows) for (const k of Object.keys(r)) r[k] += row.amounts[k];
  return r;
}

export function countByGroup(rows) {
  const c = { pending: 0, collecting: 0, done: 0, unknown: 0 };
  for (const row of rows) c[statusGroup(row.status)]++;
  return c;
}

export function byKhet(rows) {
  const m = new Map();
  for (const row of rows) {
    const khet = row.khet ?? NO_KHET;
    if (!m.has(khet)) m.set(khet, { khet, pending: 0, collecting: 0, done: 0, unknown: 0, count: 0 });
    const e = m.get(khet);
    e[statusGroup(row.status)]++;
    e.count++;
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.khet.localeCompare(b.khet, 'th'));
}

export const REGIONS = [['กฟน.', 'เหนือ'], ['กฟฉ.', 'ตะวันออกเฉียงเหนือ'], ['กฟก.', 'กลาง'], ['กฟต.', 'ใต้']];

export function khetGroups(rows) {
  const by = new Map(byKhet(rows).map((e) => [e.khet, e]));
  const known = new Set();
  const groups = REGIONS.map(([prefix, name]) => ({
    prefix,
    name,
    cols: [1, 2, 3].map((n) => {
      const khet = prefix + n;
      known.add(khet);
      const e = by.get(khet) ?? { pending: 0, collecting: 0, done: 0, unknown: 0, count: 0 };
      return { khet, short: String(n), pending: e.pending, collecting: e.collecting, done: e.done, unknown: e.unknown, count: e.count };
    }),
  }));
  const others = byKhet(rows).filter((e) => !known.has(e.khet));
  if (others.length) groups.push({ prefix: 'อื่น ๆ', name: '', cols: others.map((e) => ({ ...e, short: e.khet })) });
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
    const { kind, days } = dueInfo(row, today);
    if (kind) items.push({ row, kind, days });
  }
  items.sort((a, b) => (a.kind === b.kind ? a.days - b.days : a.kind === 'overdue' ? -1 : 1));
  return items.slice(0, n).map((i) => i.row);
}
