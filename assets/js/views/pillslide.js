// Toggle groups (.seg buttons, the year chips): the selected highlight is one pill that slides
// to the option just picked. Groups are re-rendered on every change, so the pill's old place is
// read on the click (capture phase) and replayed on the new group before it moves.
export const ITEM_OF = { '.seg': 'button', '.yearbar': 'a.chip', '.tabs': 'a' };
const GROUP_SEL = Object.keys(ITEM_OF).join(',');

// stable across re-renders: the group's name, its label, or the year bar
export function groupKey(g) {
  if (g.dataset?.seg) return `seg:${g.dataset.seg}`;
  const label = g.getAttribute?.('aria-label');
  if (label) return `label:${label}`;
  return g.classList?.contains('yearbar') ? 'year' : '';
}

export const pillBox = (on) => ({ x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight });

const itemSel = (g) => ITEM_OF[Object.keys(ITEM_OF).find((s) => g.matches(s))];
const set = (pill, b) => {
  pill.style.transform = `translate(${b.x}px,${b.y}px)`;
  pill.style.width = `${b.w}px`;
  pill.style.height = `${b.h}px`;
};

function place(g, from, animate) {
  const on = g.querySelector(`:scope > ${itemSel(g)}.on`);
  let pill = g.querySelector(':scope > .pill');
  if (!on) { pill?.remove(); g.classList.remove('has-pill'); return; }
  const to = pillBox(on);
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'pill';
    pill.setAttribute('aria-hidden', 'true');
    g.prepend(pill);
    g.classList.add('has-pill');
    if (from && animate) {
      pill.style.transition = 'none';
      set(pill, from);
      void pill.offsetWidth; // commit the old place before moving
      pill.style.transition = '';
    }
  }
  set(pill, to);
}

export function installPillSlide(doc = document) {
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = null; // { key, box } of the highlight in the group just clicked
  let raf = 0;
  const sweep = () => {
    raf = 0;
    for (const g of doc.querySelectorAll(GROUP_SEL)) {
      const key = groupKey(g);
      place(g, last && key && last.key === key ? last.box : null, !reduced());
    }
    last = null;
  };
  const soon = () => { if (!raf) raf = requestAnimationFrame(sweep); };
  doc.addEventListener('click', (e) => {
    const g = e.target.closest?.(GROUP_SEL);
    if (!g) return;
    const on = g.querySelector(`:scope > ${itemSel(g)}.on`);
    if (on) last = { key: groupKey(g), box: pillBox(on) };
    soon();
  }, true);
  new MutationObserver(soon).observe(doc.body, { childList: true, subtree: true });
  addEventListener('resize', () => {
    for (const g of doc.querySelectorAll(GROUP_SEL)) g.querySelector(':scope > .pill')?.remove();
    soon();
  });
  doc.fonts?.ready?.then(soon);
  soon();
}
