import { datasetFrom } from './data.js';
import { parseHash } from './filters.js';
import { html } from './html.js';
import { headerTpl } from './views/header.js';
import overview from './views/overview.js';
import detail from './views/detail.js';
import track from './views/track.js';
import plan from './views/plan.js';
import { installPillSlide } from './views/pillslide.js';

const views = {
  overview,
  detail,
  track,
  plan,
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

// pages in tab order; moving right slides the new page in from the right, moving back from the left
const PAGE_ORDER = { overview: 0, track: 1, plan: 2, detail: 3 };
let navSeq = 0; // the latest transition; an older one ending must not clear the newer one's flag
let shownView = null;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let shownHash = null;
// restart a CSS entrance animation (the fallback where view transitions are missing)
const replay = (el, cls) => { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

export function render() {
  const route = parseHash(location.hash);
  const next = views[route.view] ? route.view : 'overview';
  const prev = shownView;
  const prevHash = shownHash;
  const ready = status === 'ready';
  if (ready) { shownView = next; shownHash = location.hash; }
  // another page, or (on ติดตามงาน) another khet or step card
  // a sort or tick made in a column menu on ติดตามงาน only redraws the table: no panel animation
  const quietNav = views[next]?.takeQuiet?.() ?? false;
  const kind = !ready || prev === null || reducedMotion() ? null
    : prev !== next ? (PAGE_ORDER[next] > PAGE_ORDER[prev] ? 'fwd' : 'back')
      : next === 'track' && prevHash !== location.hash && !quietNav ? 'inpage' : null;
  if (!kind) { draw(route); return; }
  const root = document.documentElement;
  root.dataset.nav = kind;
  if (typeof document.startViewTransition === 'function') {
    // the transition names exist only while it plays: a named #app would stop the cards blurring the backdrop
    const vt = document.startViewTransition(() => draw(route));
    const mine = ++navSeq;
    vt.finished.finally(() => { if (mine === navSeq) delete root.dataset.nav; });
    return;
  }
  draw(route);
  if (kind === 'inpage') replay(document.querySelector('.tk-main'), 'panel-in');
  else replay($('app'), 'page-in');
}

function draw(route) {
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
