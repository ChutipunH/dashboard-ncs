// Page header: NCS logo, title and updated time, then the page tabs (folder style, sitting on the
// header's bottom line). The overview puts its search box in the slot after them (#hd-tools).
// Pure templates so they can be unit-tested in node; main.js owns the DOM.
import { thaiDateTime } from '../format.js';
import { html } from '../html.js';
import { isStale } from '../data.js';
import { buildHash } from '../filters.js';

export const APP_TITLE = 'NCS Dashboard';

// how old the figures are, in words (the flow refreshes them every 15 minutes; past an hour they are stale)
export function dataAge(generatedAt, now) {
  const t = Date.parse(generatedAt);
  if (Number.isNaN(t)) return 'ข้อมูลไม่อัปเดต';
  const min = Math.max(0, Math.floor((now - t) / 60000));
  if (!isStale(generatedAt, now)) return min < 1 ? 'ข้อมูลล่าสุด เมื่อสักครู่' : `ข้อมูลล่าสุด ${min} นาทีที่แล้ว`;
  const h = Math.floor(min / 60);
  return h < 24 ? `ข้อมูลเก่า ${h} ชม.` : `ข้อมูลเก่า ${Math.floor(h / 24)} วัน`;
}

// the pages: the overview, tracking each job's step, and the schedule. A job page marks none.
const TABS = [['overview', 'ภาพรวม'], ['track', 'ติดตามงาน'], ['plan', 'แผนงาน']];
export function tabsTpl(view) {
  return html`<nav class="tabs" aria-label="หน้า">${TABS.map(([v, label]) => (v === view
    ? html`<a class="on" href="${buildHash(v, {})}" aria-current="page">${label}</a>`
    : html`<a href="${buildHash(v, {})}">${label}</a>`))}</nav>`;
}

// ctx: { status: 'loading'|'error'|'ready', generatedAt, now? (ms) }
export function headerTpl(ctx) {
  const sub = ctx.status === 'ready' && ctx.generatedAt ? `อัปเดต ${thaiDateTime(ctx.generatedAt)}` : '';
  let live = '';
  if (ctx.status === 'error') live = html`<span class="live down" role="status"><i></i>เชื่อมต่อไม่ได้</span>`;
  else if (ctx.status === 'ready') {
    const now = ctx.now ?? Date.now();
    live = html`<span class="live ${isStale(ctx.generatedAt, now) ? 'down' : 'ok'}" role="status"><i></i>${dataAge(ctx.generatedAt, now)}</span>`;
  }
  return html`<div class="brand"><img src="assets/img/logo-mark.png" alt="" width="62" height="50"><div><h1>${APP_TITLE}</h1><small>${sub}${live}</small></div></div>${tabsTpl(ctx.view)}`;
}
