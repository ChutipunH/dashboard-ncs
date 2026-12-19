import { normalizeRows, todayBangkok, isStale } from './data.js';
import { parseHash, buildHash, filterOptions } from './filters.js';
import { thaiDateTime } from './format.js';
import { html, raw } from './html.js';
import overview from './views/overview.js';
import list from './views/list.js';
import detail from './views/detail.js';

// Placeholder views (Tasks 8-10 replace each with an import from ./views/*.js).
const placeholder = (name) => ({
  render: () => html`<div class="card span-all"><b>${name}</b><div class="lbl">กำลังพัฒนา</div></div>`,
});
const views = {
  overview,
  list,
  detail,
  map: placeholder('แผนที่'),
};

export const state = { rows: [], generatedAt: '', today: '' };
let status = 'loading'; // loading | error | ready
let currentView = null;

const $ = (id) => document.getElementById(id);

async function load() {
  status = 'loading';
  render();
  try {
    const res = await fetch(`data/data.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.rows = normalizeRows(data.rows);
    state.generatedAt = data.generated_at;
    state.today = todayBangkok(Date.now());
    status = 'ready';
  } catch (e) {
    console.error(e);
    status = 'error';
  }
  render();
}

function headerTpl(route) {
  const khets = status === 'ready' ? filterOptions(state.rows).khet : [];
  const sel = route.filters.khet || '';
  const sub = status === 'ready' && state.generatedAt ? `อัปเดต ${thaiDateTime(state.generatedAt)}` : '';
  return html`<div><h1>ติดตามงาน CJ</h1><small>${sub}</small></div>
    <select class="khet-select" id="khet" aria-label="เลือกเขต">
      <option value="" ${raw(sel === '' ? 'selected' : '')}>ทุกเขต</option>
      ${khets.map((k) => html`<option value="${k}" ${raw(k === sel ? 'selected' : '')}>${k}</option>`)}
    </select>`;
}

function tabsTpl(route) {
  const khet = route.filters.khet;
  const f = khet ? { khet } : {};
  const active = route.view === 'detail' ? 'list' : route.view;
  const tab = (view, icon, label) =>
    html`<a href="${buildHash(view, f)}" class="${active === view ? 'on' : ''}"${raw(active === view ? ' aria-current="page"' : '')}><b>${icon}</b>${label}</a>`;
  return html`${tab('overview', '◎', 'ภาพรวม')}${tab('list', '☰', 'รายการงาน')}${tab('map', '⌖', 'แผนที่')}`;
}

export function render() {
  const route = parseHash(location.hash);
  $('hd').innerHTML = headerTpl(route);
  $('tabbar').innerHTML = tabsTpl(route);
  const app = $('app');
  const banner = $('banner');
  banner.innerHTML = status === 'ready' && isStale(state.generatedAt, Date.now())
    ? html`<div class="card banner" role="status">ข้อมูลอาจไม่เป็นปัจจุบัน</div>` : '';

  if (currentView?.unmount) currentView.unmount();
  currentView = null;

  if (status === 'loading') {
    app.innerHTML = html`<div class="card skeleton span-all"></div><div class="card skeleton"></div><div class="card skeleton"></div>`;
    return;
  }
  if (status === 'error') {
    app.innerHTML = html`<div class="card error span-all" role="alert"><h2>โหลดข้อมูลไม่สำเร็จ</h2>
      <p class="lbl">ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง</p><button class="btn" id="retry" type="button">ลองใหม่</button></div>`;
    return;
  }
  const view = views[route.view] || views.overview;
  app.innerHTML = view.render(state, route);
  view.mount?.(app, state, route);
  currentView = view;
}

$('hd').addEventListener('change', (e) => {
  if (e.target.id !== 'khet') return;
  const route = parseHash(location.hash);
  const filters = { ...route.filters };
  if (e.target.value) filters.khet = e.target.value; else delete filters.khet;
  location.hash = buildHash(route.view === 'detail' ? 'list' : route.view, filters);
});
$('app').addEventListener('click', (e) => {
  if (e.target.closest('#retry')) load();
});
window.addEventListener('hashchange', render);
load();
