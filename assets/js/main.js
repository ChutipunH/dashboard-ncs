import { datasetFrom } from './data.js';
import { parseHash } from './filters.js';
import { html } from './html.js';
import { headerTpl } from './views/header.js';
import overview from './views/overview.js';
import detail from './views/detail.js';
import track from './views/track.js';
import { installPillSlide } from './views/pillslide.js';

const views = {
  overview,
  detail,
  track,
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
    Object.assign(state, datasetFrom(data, Date.now()));
    status = 'ready';
  } catch (e) {
    console.error(e);
    status = 'error';
  }
  render();
}

// the header is redrawn every minute (data age); the slot a page puts its own tools in (the overview's
// search box) is left alone, so typing is never interrupted
let hdTop = null;
function renderHeader() {
  if (!hdTop) {
    $('hd').innerHTML = '<div class="hd-top"></div><div class="hd-tools" id="hd-tools"></div>';
    hdTop = $('hd').firstChild;
  }
  hdTop.innerHTML = headerTpl({ status, ...state, now: Date.now(), view: parseHash(location.hash).view });
}

export function render() {
  const route = parseHash(location.hash);
  renderHeader();
  const app = $('app');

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

$('app').addEventListener('click', (e) => {
  if (e.target.closest('#retry')) load();
});
window.addEventListener('hashchange', render);
setInterval(renderHeader, 60000);
installPillSlide(document);
load();
