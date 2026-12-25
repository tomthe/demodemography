// Nobody reads this page in one go, and phones throw away pages that lie in the background. So it remembers the line where the reader was, in this browser only:
// for this tab (after a reload the reader stands there again) and for another day (the first screen offers to go on).

const KEY = 'lifeline.place', TAB = () => sessionStorage, DAYS = () => localStorage;
const read = box => { try { return JSON.parse(box().getItem(KEY)); } catch { return null; } };
const write = (box, v) => { try { v ? box().setItem(KEY, JSON.stringify(v)) : box().removeItem(KEY); } catch { /* then it forgets */ } };

/** a place in the page as it is kept: the block with a name, the step or the part of it that stood at the reading line, and how far it had passed */
function name({ el, part }) {
  const root = el.closest('[id]'); if (!root) return null; const steps = [...root.querySelectorAll('.step')], k = steps.indexOf(el);
  return { id: root.id, part, ...(k >= 0 ? { step: k } : el !== root ? { child: [...root.children].findIndex(c => c.contains(el)) } : {}) };
}
function find(kept) { const root = kept && document.getElementById(kept.id), el = root && (kept.step >= 0 ? root.querySelectorAll('.step')[kept.step] : kept.child >= 0 ? root.children[kept.child] : root); return el ? { el, part: kept.part } : null; }

const chapters = () => [...document.querySelectorAll('.chapter[data-toc]')];
/** what an earlier visit left behind, read once, before this visit writes */
const before = read(DAYS);

/** called when the page is left or put away. `read` is the last place inside a chapter: whoever ends up on a poster or among the sources goes on there. The first chapter is not worth a reminder, and whoever has read the last one has finished */
export function keep(place, read) {
  write(TAB, place && name(place)); const kept = read && name(read), all = chapters(), k = kept ? all.findIndex(c => c.id === kept.id) : -1; if (k > 0) write(DAYS, k < all.length - 1 ? kept : null);
}
/** where the reader stood before a reload, or before a visit to another page */
export const reloaded = () => { const type = performance.getEntriesByType('navigation')[0]?.type; return type === 'reload' || type === 'back_forward' ? find(read(TAB)) : null; };
/** the chapter in which an earlier visit ended: {title, id, el, part} */
export function earlier() { const p = find(before), c = p && document.getElementById(before.id); return c?.dataset.toc ? { ...p, id: before.id, title: c.dataset.toc } : null; }
