// Filter state <-> URL hash, filtering, default sort.
import { statusGroup, dueInfo } from './rules.js';

const NO_KHET = 'ไม่ระบุเขต';
const GROUPS = ['pending', 'collecting', 'done', 'unknown'];
const RANGES = ['all', 'year', 'quarter', 'month', 'custom'];
const KEYS = ['khet', 'group', 'pea', 'range', 'from', 'to', 'q', 'year'];
const th = (a, b) => a.localeCompare(b, 'th');

export function parseHash(hash) {
  let h = String(hash ?? '');
  if (h.startsWith('#')) h = h.slice(1);
  const qi = h.indexOf('?');
  const path = qi >= 0 ? h.slice(0, qi) : h;
  const query = qi >= 0 ? h.slice(qi + 1) : '';

  if (path.startsWith('/job/') && path.length > 5) {
    let id;
    try { id = decodeURIComponent(path.slice(5)); } catch { id = path.slice(5); }
    return { view: 'detail', id, filters: {} };
  }
  let view = 'overview';
  if (path === '/list') view = 'list';
  else if (path === '/map') view = 'map';
  else if (path !== '' && path !== '/') return { view: 'overview', id: null, filters: {} };

  const p = new URLSearchParams(query);
  const filters = {};
  for (const k of KEYS) {
    if (!p.has(k)) continue;
    const v = p.get(k);
    if (v === '') continue;
    if (k === 'group' && !GROUPS.includes(v)) continue;
    if (k === 'range' && !RANGES.includes(v)) continue;
    if (k === 'year' && !/^\d{4}$/.test(v)) continue;
    filters[k] = v;
  }
  return { view, id: null, filters };
}

export function buildHash(view, filters = {}, id = null) {
  if (view === 'detail') return '#/job/' + encodeURIComponent(id ?? '');
  const p = new URLSearchParams();
  for (const k of KEYS) {
    const v = filters?.[k];
    if (v === undefined || v === null || v === '') continue;
    if (k === 'range' && v === 'all') continue;
    p.set(k, v);
  }
  const path = view === 'list' ? '/list' : view === 'map' ? '/map' : '/';
  const qs = p.toString();
  return '#' + path + (qs ? '?' + qs : '');
}

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-based

export function rangeBounds(range, today, from, to) {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  switch (range) {
    case 'year':
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    case 'quarter': {
      const sm = Math.floor((m - 1) / 3) * 3 + 1;
      const em = sm + 2;
      return { from: `${y}-${pad(sm)}-01`, to: `${y}-${pad(em)}-${pad(lastDay(y, em))}` };
    }
    case 'month':
      return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` };
    case 'custom':
      return { from: from ?? null, to: to ?? null };
    default:
      return { from: null, to: null };
  }
}

export function jobYear(row) {
  const d = row.startDate || row.targetDate;
  return d ? Number(String(d).slice(0, 4)) : null;
}

export function yearOptions(rows, today) {
  const ys = new Set([Number(String(today).slice(0, 4))]);
  for (const r of rows) {
    const y = jobYear(r);
    if (y != null) ys.add(y);
  }
  return [...ys].sort((a, b) => a - b);
}

export function applyFilters(rows, f = {}, today) {
  const q = String(f.q ?? '').trim().toLowerCase();
  const ranged = f.range && f.range !== 'all';
  const { from, to } = ranged ? rangeBounds(f.range, today, f.from, f.to) : { from: null, to: null };
  return rows.filter((r) => {
    if (f.khet) {
      if (f.khet === NO_KHET ? r.khet != null : r.khet !== f.khet) return false;
    }
    if (f.group && statusGroup(r.status) !== f.group) return false;
    if (f.year && jobYear(r) !== Number(f.year)) return false;
    if (f.pea && r.responsiblePea !== f.pea) return false;
    if (ranged) {
      if (!r.startDate) return false;
      if (from && r.startDate < from) return false;
      if (to && r.startDate > to) return false;
    }
    if (q) {
      const name = String(r.branchName ?? '').toLowerCase();
      const code = String(r.branchCode ?? '').toLowerCase();
      if (!name.includes(q) && !code.includes(q)) return false;
    }
    return true;
  });
}

export function sortDefault(rows, today) {
  const rank = (r) => {
    const { kind, days } = dueInfo(r, today);
    if (kind === 'overdue') return [0, days];
    if (kind === 'soon') return [1, days];
    if (r.targetDate) return [2, 0];
    return [3, 0];
  };
  const keyed = rows.map((r) => ({ r, k: rank(r) }));
  keyed.sort((a, b) => {
    if (a.k[0] !== b.k[0]) return a.k[0] - b.k[0];
    if (a.k[1] !== b.k[1]) return a.k[1] - b.k[1];
    if (a.k[0] === 2 && a.r.targetDate !== b.r.targetDate) return a.r.targetDate < b.r.targetDate ? -1 : 1;
    return th(a.r.branchName ?? '', b.r.branchName ?? '') || th(a.r.id, b.r.id);
  });
  return keyed.map((x) => x.r);
}

export function filterOptions(rows) {
  const khet = new Set();
  const pea = new Set();
  for (const r of rows) {
    khet.add(r.khet ?? NO_KHET);
    if (r.responsiblePea) pea.add(r.responsiblePea);
  }
  return { khet: [...khet].sort(th), pea: [...pea].sort(th) };
}
