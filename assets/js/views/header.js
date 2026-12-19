// Page header (NCS logo, title, updated time) and bottom tabs.
// Pure templates so they can be unit-tested in node; main.js owns the DOM.
import { buildHash } from '../filters.js';
import { thaiDateTime } from '../format.js';
import { html, raw } from '../html.js';
import { isStale } from '../data.js';

export const APP_TITLE = 'NCS Dashboard';

// ctx: { status: 'loading'|'error'|'ready', generatedAt, now? (ms) }
export function headerTpl(route, ctx) {
  const sub = ctx.status === 'ready' && ctx.generatedAt ? `อัปเดต ${thaiDateTime(ctx.generatedAt)}` : '';
  let live = '';
  if (ctx.status === 'error') live = html`<span class="live down" role="status"><i></i>เชื่อมต่อไม่ได้</span>`;
  else if (ctx.status === 'ready') {
    live = isStale(ctx.generatedAt, ctx.now ?? Date.now())
      ? html`<span class="live down" role="status"><i></i>ข้อมูลไม่อัปเดต</span>`
      : html`<span class="live ok" role="status"><i></i>ออนไลน์</span>`;
  }
  return html`<div class="brand"><img src="assets/img/logo-mark.png" alt="" width="62" height="50"><div><h1>${APP_TITLE}</h1><small>${sub}${live}</small></div></div>`;
}

export function tabsTpl(route) {
  const f = {};
  if (route.filters?.khet) f.khet = route.filters.khet;
  if (route.filters?.year) f.year = route.filters.year;
  const active = route.view === 'detail' ? 'list' : route.view;
  const tab = (view, icon, label) =>
    html`<a href="${buildHash(view, f)}" class="${active === view ? 'on' : ''}"${raw(active === view ? ' aria-current="page"' : '')}><b>${icon}</b>${label}</a>`;
  return html`${tab('overview', '◎', 'ภาพรวม')}${tab('list', '☰', 'รายการงาน')}${tab('map', '⌖', 'แผนที่')}`;
}
