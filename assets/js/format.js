const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const DASH = '—';

const be2 = (year) => String((year + 543) % 100).padStart(2, '0');

// 'YYYY-MM-DD' -> '19 ธ.ค. 69'. Parsed by string split, never via Date.
export function thaiDate(d) {
  if (typeof d !== 'string') return DASH;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return DASH;
  const [y, mo, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || day < 1) return DASH;
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (day > dim) return DASH;
  return `${day} ${MONTHS[mo - 1]} ${be2(y)}`;
}

const bangkok = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

// ISO UTC timestamp -> '19 ธ.ค. 69 · 14:45' in Asia/Bangkok.
export function thaiDateTime(iso) {
  const t = typeof iso === 'string' ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return DASH;
  const p = Object.fromEntries(bangkok.formatToParts(t).map(x => [x.type, x.value]));
  const date = thaiDate(`${p.year}-${p.month}-${p.day}`);
  return `${date} · ${p.hour}:${p.minute}`;
}

export function baht(n, decimals = 0) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '฿0';
  return '฿' + n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function millions(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '0.0';
  return (n / 1e6).toFixed(1);
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function esc(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/[&<>"']/g, c => ESC[c]);
}
