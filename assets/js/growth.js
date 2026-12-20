import { itemsOf, regionOf, isCancelled, REGIONS, OTHER, ITEM_KEYS } from './rules.js';

const REGION_KEYS = REGIONS.map(([p]) => p);
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const ymOf = (d) => (d ? String(d).slice(0, 7) : null);

export function monthsBetween(a, b) {
  const out = [];
  let [y, m] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  while (y < by || (y === by && m <= bm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

export function thaiMonth(ym, long = false) {
  const [y, m] = ym.split('-').map(Number);
  return `${MON[m - 1]} ${long ? y + 543 : String(y + 543).slice(2)}`;
}

export function growthSeries(rows, metric, today) {
  const pts = [];
  const undated = { count: 0, amount: 0 }; // ชำระแล้ว but no pay date: counted in totals, cannot be placed on a month
  for (const r of rows) {
    if (isCancelled(r)) continue;
    const reg = regionOf(r.khet);
    if (metric === 'count') {
      const ym = ymOf(r.startDate);
      if (ym) pts.push([ym, reg, 1, null]);
    } else {
      for (const it of itemsOf(r)) {
        if (it.bucket !== 'collected') continue;
        if (it.pay) pts.push([ymOf(it.pay), reg, it.amount, it.key]);
        else { undated.count++; undated.amount += it.amount; }
      }
    }
  }
  if (!pts.length) {
    // nothing to plot; still report collected งวด that lack a pay date
    return undated.count ? { months: [], byRegion: {}, byItem: null, total: [], cum: [], undated } : null;
  }
  const yms = pts.map((p) => p[0]).sort();
  const months = monthsBetween(yms[0], [ymOf(today), yms.at(-1)].sort().at(-1));
  const byRegion = Object.fromEntries([...REGION_KEYS, OTHER].map((k) => [k, months.map(() => 0)]));
  // money only: the same amounts split by งวด kind
  const byItem = metric === 'count' ? null : Object.fromEntries(ITEM_KEYS.map((k) => [k, months.map(() => 0)]));
  for (const [ym, reg, v, key] of pts) {
    const i = months.indexOf(ym);
    byRegion[reg][i] += v;
    if (byItem) byItem[key][i] += v;
  }
  const total = months.map((_, i) => Object.values(byRegion).reduce((n, a) => n + a[i], 0));
  const cum = [];
  total.reduce((acc, v, i) => (cum[i] = acc + v), 0);
  return { months, byRegion, byItem, total, cum, undated };
}

export function growthCompare(series, i, mode) {
  const baseIndex = mode === 'first' ? 0 : i - 1;
  const cur = series.total[i];
  const cum = series.cum[i];
  const has = baseIndex >= 0;
  const base = has ? series.total[baseIndex] : null;
  const cumBase = has ? series.cum[baseIndex] : null;
  return {
    cur, baseIndex, base,
    diff: has ? cur - base : null,
    pct: has && base ? ((cur - base) / base) * 100 : null,
    cum, cumBase,
    cumPct: has && cumBase ? ((cum - cumBase) / cumBase) * 100 : null,
  };
}
