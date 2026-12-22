import { html, raw } from '../html.js';
import { esc, baht } from '../format.js';
import { thaiMonth, growthSeries, growthCompare } from '../growth.js';
import { REGIONS, OTHER, ITEM_KEYS, ITEM_NAME, ITEM_COLOR } from '../rules.js';

// ภาค are one teal, light (north) to dark (south): the four saturated hues belong to the money kinds only,
// so a colour never means two things on one card. Ordinal check passes on the dark surface.
const REGION_COLOR = { 'กฟน.': '#b5f3ea', 'กฟฉ.': '#4fd3c5', 'กฟก.': '#22a59a', 'กฟต.': '#167f7a', [OTHER]: '#9aa3c7' };
export const REGION_COLORS = [...REGIONS.map(([p]) => p), OTHER].map((k) => [k, REGION_COLOR[k]]);
const KHET_COLOR = '#82ece4';
// the monthly line beside the running total: periwinkle, far from the teal in lightness and hue (dataviz
// validator on the card surface: normal ΔE 28, colour-blind ΔE 25); always named by a legend, never colour alone
const MONTH_COLOR = '#8a86f0';
const BAR_H = 220, LINE_H = 180, PL = 46, PR = 8;

// a smooth line through the points that never swings past them (monotone cubic, Fritsch–Carlson):
// a month at 0 stays on the zero line and a peak is never drawn higher than it was
export function smoothPath(pts) {
  const n = pts.length;
  if (!n) return '';
  const f = (v) => v.toFixed(1);
  if (n === 1) return `M${f(pts[0][0])} ${f(pts[0][1])}`;
  const d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let out = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], dx = (x1 - x0) / 3;
    out += `C${f(x0 + dx)} ${f(y0 + m[i] * dx)} ${f(x1 - dx)} ${f(y1 - m[i + 1] * dx)} ${f(x1)} ${f(y1)}`;
  }
  return out;
}

// month axis label: drop the year when narrow; every other month when very narrow
function monthLabel(s, i, sel, bw) {
  const n = s.months.length;
  if (bw < 34 && i !== sel && i !== n - 1 && (n - 1 - i) % 2) return '';
  const ym = s.months[i];
  return bw < 58 ? thaiMonth(ym).replace(/ \d+$/, '') : thaiMonth(ym);
}

const nice = (v) => {
  if (v <= 0) return 1;
  const e = 10 ** Math.floor(Math.log10(v)); const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
};
const short = (v, metric) => (metric === 'count' ? String(v)
  : v >= 1e6 ? `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)} ล.` : v >= 1e3 ? `${Math.round(v / 1e3)} พ.` : String(Math.round(v)));
const fmtV = (v, metric) => (metric === 'count' ? `${v} งาน` : baht(Math.round(v)));
const fmtD = (d, metric) => (d > 0 ? '+' : d < 0 ? '−' : '±') + (metric === 'count' ? `${Math.abs(d)} งาน` : baht(Math.abs(Math.round(d))));
const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const arrow = (v) => (v > 0 ? '▲' : v < 0 ? '▼' : '');
const pctTxt = (p) => `${p > 0 ? '+' : ''}${p.toFixed(0)}%`;

// the stacked layers of a bar: per ภาค, or one colour inside a khet. split 'item' gives the money per งวด
// kind instead (the month breakdown uses it; the bars always stack by ภาค).
const byKind = (s, ui) => ui.metric === 'money' && ui.split === 'item' && !!s.byItem;
export function layers(s, ui) {
  if (byKind(s, ui)) return ITEM_KEYS.map((k) => ({ key: k, label: ITEM_NAME[k], color: ITEM_COLOR[k], v: s.byItem[k] }));
  if (ui.khet) return [{ key: '', label: '', color: KHET_COLOR, v: s.total }];
  return REGION_COLORS.map(([k, c]) => ({ key: k, label: k, color: c, v: s.byRegion[k] }));
}

export function selectedIndex(series, month) {
  const i = series.months.indexOf(month);
  return i >= 0 ? i : series.months.length - 1;
}

function barsSvg(s, ui, sel) {
  const W = ui.width, n = s.months.length, bw = (W - PL - PR) / n;
  const T = 18, B = 26, max = nice(Math.max(...s.total));
  const y = (v) => T + (BAR_H - T - B) * (1 - v / max);
  const ls = layers(s, { ...ui, split: 'region' }); // bars always stack by ภาค
  const grid = [0, max / 2, max].map((t) => html`<line class="grid" x1="${PL}" x2="${W - PR}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${PL - 6}" y="${y(t) + 4}" text-anchor="end">${short(t, ui.metric)}</text>`);
  const bars = s.months.map((m, i) => {
    const x = PL + i * bw, w = Math.min(bw * 0.62, 46), cx = x + (bw - w) / 2;
    let acc = 0;
    const vals = ls.map((l) => l.v[i]);
    const topIdx = vals.map((v) => v > 0).lastIndexOf(true);
    const parts = ls.map(({ color: c }, j) => {
      const v = vals[j];
      if (!v) return '';
      const y0 = y(acc), y1 = y(acc + v);
      acc += v;
      return html`<rect x="${cx}" y="${y1}" width="${w}" height="${Math.max(y0 - y1 - 2, 1)}" fill="${c}" rx="${j === topIdx ? 4 : 0}"/>`;
    });
    return html`<g class="bar-g${i === sel ? ' sel' : ''}" data-i="${i}"><rect class="hit" x="${x}" y="${T}" width="${bw}" height="${BAR_H - T - B}"/>${parts}
      ${s.total[i] ? html`<text class="vlab" x="${cx + w / 2}" y="${y(s.total[i]) - 5}" text-anchor="middle">${short(s.total[i], ui.metric)}</text>` : ''}
      <text class="axis${i === sel ? ' selm' : ''}" x="${x + bw / 2}" y="${BAR_H - 8}" text-anchor="middle">${monthLabel(s, i, sel, bw)}</text></g>`;
  });
  return html`<svg viewBox="0 0 ${W} ${BAR_H}" height="${BAR_H}" role="img" aria-label="กราฟแท่งรายเดือน">${grid}${bars}</svg>`;
}

// chart 1 as a line: the same frame, scale and month places as the bars, so switching moves nothing
function monthLineSvg(s, ui, sel) {
  const W = ui.width, n = s.months.length, bw = (W - PL - PR) / n;
  const T = 18, B = 26, max = nice(Math.max(...s.total));
  const x = (i) => PL + i * bw + bw / 2, y = (v) => T + (BAR_H - T - B) * (1 - v / max);
  const path = smoothPath(s.total.map((v, i) => [x(i), y(v)]));
  const area = n > 1 ? `${path}L${x(n - 1).toFixed(1)} ${y(0).toFixed(1)}L${x(0).toFixed(1)} ${y(0).toFixed(1)}Z` : '';
  const grid = [0, max / 2, max].map((t) => html`<line class="grid" x1="${PL}" x2="${W - PR}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${PL - 6}" y="${y(t) + 4}" text-anchor="end">${short(t, ui.metric)}</text>`);
  const pts = s.total.map((v, i) => html`<g class="bar-g${i === sel ? ' sel' : ''}" data-i="${i}"><rect class="hit" x="${PL + i * bw}" y="${T}" width="${bw}" height="${BAR_H - T - B}"/>
    <circle cx="${x(i)}" cy="${y(v)}" r="${i === sel ? 6 : 4}" fill="${i === sel ? KHET_COLOR : '#0c1b1f'}" stroke="${KHET_COLOR}" stroke-width="2"/>
    ${i === sel || i === n - 1 ? html`<text class="vlab" x="${x(i)}" y="${y(v) - 11}" text-anchor="middle">${short(v, ui.metric)}</text>` : ''}
    <text class="axis${i === sel ? ' selm' : ''}" x="${x(i)}" y="${BAR_H - 8}" text-anchor="middle">${monthLabel(s, i, sel, bw)}</text></g>`);
  return html`<svg viewBox="0 0 ${W} ${BAR_H}" height="${BAR_H}" role="img" aria-label="กราฟเส้นรายเดือน"><defs><linearGradient id="gr-area1" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${KHET_COLOR}" stop-opacity=".24"/><stop offset="1" stop-color="${KHET_COLOR}" stop-opacity="0"/></linearGradient></defs>${grid}${area ? html`<path d="${area}" fill="url(#gr-area1)"/>` : ''}<path class="g-ln" d="${path}" fill="none" stroke="${KHET_COLOR}" stroke-width="2"/>${pts}</svg>`;
}

// chart 2: the running total and each month on one scale (same unit), both named at the right end when
// there is room and always in the legend above
function lineSvg(s, ui, sel) {
  const W = ui.width, n = s.months.length, bw = (W - PL - PR) / n;
  const T = 16, B = 26, max = nice(s.cum.at(-1));
  const x = (i) => PL + i * bw + bw / 2, y = (v) => T + (LINE_H - T - B) * (1 - v / max);
  const path = smoothPath(s.cum.map((v, i) => [x(i), y(v)]));
  const month = smoothPath(s.total.map((v, i) => [x(i), y(v)]));
  const area = n > 1 ? `${path}L${x(n - 1).toFixed(1)} ${y(0).toFixed(1)}L${x(0).toFixed(1)} ${y(0).toFixed(1)}Z` : '';
  const grid = [0, max / 2, max].map((t) => html`<line class="grid" x1="${PL}" x2="${W - PR}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${PL - 6}" y="${y(t) + 4}" text-anchor="end">${short(t, ui.metric)}</text>`);
  const pts = s.cum.map((v, i) => html`<g class="bar-g" data-i="${i}"><rect class="hit" x="${PL + i * bw}" y="${T}" width="${bw}" height="${LINE_H - T - B}"/>
    <circle cx="${x(i)}" cy="${y(s.total[i])}" r="${i === sel ? 4.5 : 3}" fill="#0c1b1f" stroke="${MONTH_COLOR}" stroke-width="2"/>
    <circle cx="${x(i)}" cy="${y(v)}" r="${i === sel ? 6 : 4}" fill="${i === sel ? KHET_COLOR : '#0c1b1f'}" stroke="${KHET_COLOR}" stroke-width="2"/>
    ${i === sel || i === n - 1 ? html`<text class="vlab" x="${x(i)}" y="${y(v) - 10}" text-anchor="middle">${short(v, ui.metric)}</text>` : ''}
    <text class="axis${i === sel ? ' selm' : ''}" x="${x(i)}" y="${LINE_H - 8}" text-anchor="middle">${monthLabel(s, i, sel, bw)}</text></g>`);
  const room = bw / 2 >= 62;
  const ends = room ? html`<text class="g-end" x="${x(n - 1) + 10}" y="${y(s.cum.at(-1)) + 4}" fill="${KHET_COLOR}">สะสม</text><text class="g-end" x="${x(n - 1) + 10}" y="${y(s.total.at(-1)) + 4}" fill="${MONTH_COLOR}">รายเดือน</text>` : '';
  return html`<svg viewBox="0 0 ${W} ${LINE_H}" height="${LINE_H}" role="img" aria-label="กราฟเส้นยอดสะสมและยอดรายเดือน"><defs><linearGradient id="gr-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${KHET_COLOR}" stop-opacity=".28"/><stop offset="1" stop-color="${KHET_COLOR}" stop-opacity="0"/></linearGradient></defs>${grid}${area ? html`<path d="${area}" fill="url(#gr-area)"/>` : ''}<path class="g-ln" d="${path}" fill="none" stroke="${KHET_COLOR}" stroke-width="2"/><path class="g-ln mon" d="${month}" fill="none" stroke="${MONTH_COLOR}" stroke-width="2"/>${pts}${ends}</svg>`;
}

function head(s, ui, sel) {
  const on = (cond) => (cond ? 'on' : '');
  return html`<div class="g-head"><h2>การเติบโตรายเดือน${ui.khet ? ` · ${ui.khet}` : ''}</h2>
    <div class="g-tools">
      <div class="seg" data-seg="metric"><button type="button" data-v="count" class="${on(ui.metric === 'count')}" aria-pressed="${ui.metric === 'count'}">จำนวนงานใหม่</button><button type="button" data-v="money" class="${on(ui.metric === 'money')}" aria-pressed="${ui.metric === 'money'}">ยอดรับชำระ</button></div>
      ${s ? html`<select id="g-month" aria-label="เดือน">${s.months.map((m, i) => html`<option value="${m}"${i === sel ? raw(' selected') : ''}>${thaiMonth(m, true)}</option>`)}</select>` : ''}
    </div></div>`;
}

function undatedNote(series, ui) {
  const u = series?.undated;
  if (ui.metric !== 'money' || !(u?.count > 0)) return '';
  return html`<p class="g-note">มี ${u.count} งวดที่ชำระแล้วแต่ยังไม่มีวันที่ชำระ (${baht(Math.round(u.amount))}) จึงยังไม่อยู่ในกราฟ</p>`;
}

// chart 1 as bars (by ภาค, as before) or as one line; the choice stays while the metric or khet changes
function chartSeg(ui) {
  const line = ui.chart === 'line';
  return html`<div class="seg sm" data-seg="chart" role="group" aria-label="รูปแบบกราฟรายเดือน"><button type="button" data-v="bar" class="${line ? '' : 'on'}" aria-pressed="${!line}">แท่ง</button><button type="button" data-v="line" class="${line ? 'on' : ''}" aria-pressed="${line}">เส้น</button></div>`;
}

export function growthTpl(series, ui) {
  if (!series?.months.length) return html`${head(null, ui, -1)}<div class="g-empty">ยังไม่มีข้อมูล</div>${undatedNote(series, ui)}`;
  const sel = selectedIndex(series, ui.month);
  const month = series.months[sel];
  const partial = month === String(ui.today).slice(0, 7);
  const c = growthCompare(series, sel, ui.cmp || 'prev', partial); // always the month before
  const { metric } = ui;
  const asLine = ui.chart === 'line';
  const baseMonth = c.baseIndex >= 0 ? thaiMonth(series.months[c.baseIndex]) : '—';
  const cmpName = c.upTo ? `1–${c.upTo} ${baseMonth}` : baseMonth; // a running month is set against the same days
  const baseNote = c.base === null ? 'ไม่มีเดือนก่อนหน้า' : c.pct === null ? 'เดือนที่เทียบเป็น 0' : `${pctTxt(c.pct)} · จาก ${fmtV(c.base, metric)}`;
  return html`${head(series, ui, sel)}
  <div class="g-kpi">
    <div class="kpi"><span>${metric === 'count' ? 'งานใหม่' : 'รับชำระ'} ${thaiMonth(month, true)}</span><b>${fmtV(c.cur, metric)}</b><small>${metric === 'count' ? 'นับจากวันเริ่มงาน' : 'นับจากวันที่รับชำระแต่ละงวด'}</small>${partial ? html`<div class="partial">เดือนนี้ยังไม่จบ (ข้อมูลถึงวันที่ ${Number(String(ui.today).slice(8, 10))})</div>` : ''}</div>
    <div class="kpi"><span>เทียบกับ ${cmpName}</span><b class="${cls(c.diff)}">${c.diff === null ? '—' : `${arrow(c.diff)} ${fmtD(c.diff, metric)}`}</b><small>${baseNote}</small></div>
    <div class="kpi"><span>สะสมถึง ${thaiMonth(month, true)}</span><b>${fmtV(c.cum, metric)}</b><small>${c.cumPct === null ? '' : `${c.cumPct >= 0 ? 'โตขึ้น' : 'ลดลง'} ${Math.abs(c.cumPct).toFixed(0)}% จากสะสมถึง ${baseMonth}`}</small></div>
  </div>
  ${breakdown(series, ui, sel)}
  <div class="chart"><div class="ttl g-ttl"><span>${metric === 'count' ? 'งานใหม่ต่อเดือน' : 'ยอดรับชำระต่อเดือน'}</span>${chartSeg(ui)}</div><div id="g-bar">${asLine ? monthLineSvg(series, ui, sel) : barsSvg(series, ui, sel)}</div>
    <div class="ttl g-ttl"><span>ยอดสะสมและยอดรายเดือน</span><span class="g-key"><span><i style="background:${KHET_COLOR}"></i>สะสม</span><span><i class="ln" style="background:${MONTH_COLOR}"></i>รายเดือน</span></span></div><div id="g-line">${lineSvg(series, ui, sel)}</div></div>
  ${undatedNote(series, ui)}`;
}

// the picked month taken apart, readable without hovering: by ภาค (its colours are the bars' key),
// and for money also by งวด kind
function breakdown(s, ui, i) {
  const m = thaiMonth(s.months[i], true);
  const list = (title, ls) => html`<div class="g-bk"><h3>${title} · ${m}</h3><ul>${ls.map((l) => html`<li><span><i style="background:${l.color}"></i>${l.label}</span><b>${fmtV(l.v[i], ui.metric)}</b></li>`)}</ul></div>`;
  const regions = ui.khet ? [] : layers(s, { ...ui, split: 'region' }).filter((l) => l.key !== OTHER || l.v[i] > 0);
  const kinds = ui.metric === 'money' && s.byItem ? layers(s, { ...ui, split: 'item' }) : [];
  if (!regions.length && !kinds.length) return '';
  return html`<div class="g-break">${regions.length ? list('แยกตามภาค', regions) : ''}${kinds.length ? list('แยกตามประเภทเงิน', kinds) : ''}</div>`;
}

function tipHtml(series, ui, kind, i) {
  const m = thaiMonth(series.months[i], true);
  if (kind === 'line') {
    return html`<b>สะสมถึง ${m}</b><div><span>เดือนนี้</span><b>${fmtV(series.total[i], ui.metric)}</b></div><div><span>สะสม</span><b>${fmtV(series.cum[i], ui.metric)}</b></div>`;
  }
  const ls = layers(series, { ...ui, split: 'region' }).filter((l) => l.label && l.v[i]);
  return html`<b>${m}</b>${ls.map((l) => html`<div><span><i style="background:${l.color}"></i>${l.label}</span><b>${short(l.v[i], ui.metric)}</b></div>`)}<div><span>รวม</span><b>${fmtV(series.total[i], ui.metric)}</b></div>`;
}

export function mountGrowth(el, getRows, today) {
  const ui = { metric: 'count', chart: 'bar', cmp: 'prev', split: 'region', month: null, khet: null, today, width: 800 };
  let series = null;
  let ro = null;
  const tip = document.createElement('div');
  tip.className = 'g-tip';
  tip.hidden = true;
  document.body.append(tip);
  const hide = () => { tip.hidden = true; };

  const render = () => {
    const { rows, khet } = getRows();
    ui.khet = khet || null;
    ui.width = Math.max(el.clientWidth - 36, 280) || 800;
    series = growthSeries(rows, ui.metric, today);
    el.innerHTML = String(growthTpl(series, ui));
    hide();
  };
  const fresh = () => { ui.month = null; render(); };

  const onClick = (e) => {
    const b = e.target.closest('.seg button');
    if (b && el.contains(b)) {
      const seg = b.parentElement.dataset.seg;
      if (seg === 'metric') { ui.metric = b.dataset.v; fresh(); }
      if (seg === 'chart') { ui.chart = b.dataset.v === 'line' ? 'line' : 'bar'; render(); }
      return;
    }
    const g = e.target.closest('.bar-g');
    if (g && series && el.contains(g)) { ui.month = series.months[+g.dataset.i]; render(); }
  };
  const onChange = (e) => { if (e.target.id === 'g-month') { ui.month = e.target.value; render(); } };
  const onMove = (e) => {
    const g = e.target.closest?.('.bar-g');
    if (!g || !series || !el.contains(g)) { hide(); return; }
    const kind = g.closest('#g-line') ? 'line' : 'bar';
    tip.innerHTML = String(tipHtml(series, ui, kind, +g.dataset.i));
    tip.hidden = false;
    tip.style.left = `${Math.max(4, Math.min(e.clientX + 14, innerWidth - 220))}px`;
    tip.style.top = `${e.clientY + 14}px`;
  };
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  el.addEventListener('mousemove', onMove);
  el.addEventListener('mouseleave', hide);
  if (typeof ResizeObserver === 'function') {
    let last = el.clientWidth;
    ro = new ResizeObserver(() => { if (el.clientWidth !== last) { last = el.clientWidth; render(); } });
    ro.observe(el);
  }
  render();
  return {
    update: () => { ui.month = null; render(); },
    destroy: () => {
      ro?.disconnect();
      el.removeEventListener('click', onClick);
      el.removeEventListener('change', onChange);
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', hide);
      tip.remove();
    },
  };
}
