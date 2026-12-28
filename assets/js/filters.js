// Filter state <-> URL hash, and filtering rows by khet / group / year / search text
// (search matches branch name, branch code, the responsible PEA office, khet or reference letter;
// spaces never matter and every word typed must match).
import { rowGroup, NO_KHET, GROUPS, STAGE_FILTERS, TRACK_SORTS } from './rules.js';

const KEYS = ['khet', 'group', 'q', 'year'];
// ติดตามงาน column filters: each a comma list of the values ticked in that column's menu
const TRACK_FILTERS = ['place', 'ref', 'lv', 'y', 'val', 'due'];
const colList = (s) => {
  const v = [...new Set(String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean))];
  return v.length ? v.join(',') : null;
};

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
  if (path === '/track') {
    const p = new URLSearchParams(query);
    const f = {};
    if (p.get('khet')) f.khet = p.get('khet');
    if (STAGE_FILTERS.includes(p.get('step'))) f.step = p.get('step');
    if (TRACK_SORTS.includes(p.get('sort'))) {
      f.sort = p.get('sort');
      if (['asc', 'desc'].includes(p.get('dir'))) f.dir = p.get('dir');
    }
    for (const k of TRACK_FILTERS) { const v = colList(p.get(k)); if (v) f[k] = v; }
    if (p.get('done') === '1') f.done = '1';
    return { view: 'track', id: null, filters: f };
  }
  if (path === '/plan') return { view: 'plan', id: null, filters: {} };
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
  if (view === 'plan') return '#/plan';
  if (view === 'track') {
    const p = new URLSearchParams();
    if (filters?.khet) p.set('khet', filters.khet);
    if (STAGE_FILTERS.includes(filters?.step)) p.set('step', filters.step);
    if (TRACK_SORTS.includes(filters?.sort)) {
      p.set('sort', filters.sort);
      if (['asc', 'desc'].includes(filters?.dir)) p.set('dir', filters.dir);
    }
    for (const k of TRACK_FILTERS) { const v = colList(filters?.[k]); if (v) p.set(k, v); }
    // the finished jobs (จ่ายไฟแล้ว) folded under the table are shown
    if (String(filters?.done ?? '') === '1') p.set('done', '1');
    const q = String(p);
    return '#/track' + (q ? '?' + q : '');
  }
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
  const words = searchWords(f.q);
  return rows.filter((r) => {
    if (f.khet) {
      if (f.khet === NO_KHET ? r.khet != null : r.khet !== f.khet) return false;
    }
    if (f.group && rowGroup(r) !== f.group) return false;
    if (f.year && jobYear(r) !== Number(f.year)) return false;
    if (words.length) {
      const hay = haystack(r);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

// Search: lower case, no spaces, each word typed must appear (in any field). 'ลำลูกกา11' finds
// 'ลำลูกกา 11' and 'ชุมชน บ้าน' finds 'บ้านชุมชน'.
const squash = (v) => String(v ?? '').toLowerCase().replace(/\s+/g, '');
export function searchWords(q) {
  return String(q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
}
const FIELDS = ['branchName', 'branchCode', 'responsiblePea', 'khet', 'ref'];
const haystack = (r) => FIELDS.map((k) => squash(r[k])).join('\u0001');

// nothing matched: the branch names closest to what was typed (shared letter pairs), best first
const pairs = (s) => { const out = new Set(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; };
export function nearMatches(rows, q, n = 3) {
  const a = pairs(squash(q));
  if (a.size < 2) return [];
  return rows
    .map((r) => {
      const b = pairs(squash(r.branchName));
      let common = 0; for (const x of a) if (b.has(x)) common++;
      return { row: r, score: (2 * common) / (a.size + b.size || 1) };
    })
    .filter((m) => m.score >= 0.3)
    .sort((x, y) => y.score - x.score)
    .slice(0, n)
    .map((m) => m.row);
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
