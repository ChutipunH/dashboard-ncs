// Filter state <-> URL hash, and filtering rows by khet / group / year / search text
// (search matches branch name, branch code or the responsible PEA office).
import { statusGroup, NO_KHET, GROUPS } from './rules.js';

const KEYS = ['khet', 'group', 'q', 'year'];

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
  if (path !== '' && path !== '/') return { view: 'overview', id: null, filters: {} };

  const p = new URLSearchParams(query);
  const filters = {};
  for (const k of KEYS) {
    const v = p.get(k);
    if (v === null || v === '') continue;
    if (k === 'group' && !GROUPS.includes(v)) continue;
    if (k === 'year' && !/^\d{4}$/.test(v)) continue;
    filters[k] = v;
  }
  return { view: 'overview', id: null, filters };
}

export function buildHash(view, filters = {}, id = null) {
  if (view === 'detail') return '#/job/' + encodeURIComponent(id ?? '');
  const p = new URLSearchParams();
  for (const k of KEYS) {
    const v = filters?.[k];
    if (v === undefined || v === null || v === '') continue;
    p.set(k, v);
  }
  const qs = p.toString();
  return '#/' + (qs ? '?' + qs : '');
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

export function applyFilters(rows, f = {}) {
  const q = String(f.q ?? '').trim().toLowerCase();
  return rows.filter((r) => {
    if (f.khet) {
      if (f.khet === NO_KHET ? r.khet != null : r.khet !== f.khet) return false;
    }
    if (f.group && statusGroup(r.status) !== f.group) return false;
    if (f.year && jobYear(r) !== Number(f.year)) return false;
    if (q) {
      const hay = [r.branchName, r.branchCode, r.responsiblePea].map((v) => String(v ?? '').toLowerCase());
      if (!hay.some((v) => v.includes(q))) return false;
    }
    return true;
  });
}

// The overview's filters and the one way they change.
const OVERVIEW_KEYS = ['khet', 'year', 'group', 'q'];
export function overviewFilters(f) {
  return Object.fromEntries(OVERVIEW_KEYS.filter((k) => f?.[k]).map((k) => [k, f[k]]));
}

// change: { khet } | { group } | { q } | { year }. khet and group toggle off when picked again;
// q and year are set (blank clears). Everything else is kept.
export function nextFilters(f, change) {
  const out = overviewFilters(f);
  const [[k, v]] = Object.entries(change);
  if (k === 'khet' || k === 'group') {
    if (!v || out[k] === v) delete out[k]; else out[k] = v;
  } else if (k === 'q') {
    if (String(v ?? '').trim()) out.q = v; else delete out.q;
  } else if (k === 'year') {
    if (v) out.year = String(v); else delete out.year;
  }
  return out;
}
