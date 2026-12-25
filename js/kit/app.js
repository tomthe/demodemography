// The page: finds every scene, wakes the ones near the reader, turns scrolling into steps, draws one shared clock.

import { clamp } from './core.js';
import { words } from './words.js';
import { keep, reloaded, earlier } from './place.js';
import { Scene, clock, beside, reading } from './scene.js';
import { h, fillCountries } from './ui.js';
import { you, TODAY } from './you.js';

export const scenes = [];
const TEST = new URLSearchParams(location.search).has('test');
let vh = innerHeight, lastY = -1, layoutDirty = true;
// When the window changes its shape all heights change, and the reader would be thrown into another step or chapter. So the page remembers what stood at the reading line.
let place = null, read = null; // read: the last place inside a chapter, for the reminder on another day
function keepPlace(s) {
  const y = reading(), at = e => { const r = e.getBoundingClientRect(); return { el: e, part: (y - r.top) / Math.max(1, r.height), w: innerWidth, h: innerHeight, page: document.documentElement.scrollHeight }; };
  if (scrollY < 4) { place = null; return; }
  if (s) { const e = s.step >= 0 && s.steps[s.step], p = e && at(e); place = p && p.part >= 0 && p.part <= 1 ? p : at([...s.root.children].find(c => c.getBoundingClientRect().bottom > y) || s.root); }
  else { const e = [...document.querySelectorAll('.map > *, [data-plain] > *, .back > *')].find(c => { const r = c.getBoundingClientRect(); return r.top <= y && r.bottom > y; }); place = e ? at(e) : null; } // the contents, a chapter without a picture, what comes after the last chapter
  if (place?.el.closest('.chapter')) read = place;
}
function backToPlace() {
  // on a phone the bar of the browser changes the height all the time, but not the page; there the height counts only if the page has changed with it, as on half a screen
  if (!place || (place.w === innerWidth && (place.h === innerHeight || (matchMedia('(pointer: coarse)').matches && place.page === document.documentElement.scrollHeight)))) return;
  const r = place.el.getBoundingClientRect(), y = reading(); scrollBy(0, r.top + clamp(place.part, 0.02, 0.98) * r.height - y);
}
// Chapters grow when they are loaded (sliders, results). What the reader looks at must stay where it is: most browsers see to that, for Safari it is done here.
const ANCHORS = CSS.supports('overflow-anchor', 'auto'); let wide = innerWidth;
let aim = null; // the target of a jump keeps its place until the reader moves
/** a target inside a closed note: older browsers do not open it by themselves */
const unfold = el => { for (let d = el; (d = d.closest('details:not([open])')); ) d.open = true; return el; };
function aimAt(el) { aim = el && { el, top: parseFloat(getComputedStyle(el).scrollMarginTop) || 0, at: null, until: performance.now() + 5000 }; }
/** back to a place {el, part}: that part of the block stands at the reading line again, also when the block grows while it is loaded */
function standAt(p) { aim = { ...p, at: null, until: performance.now() + 5000 }; }
// The way back from a link leads to the line where the reader was. Chrome alone would go to the last target in the address, which may be ten chapters away.
const left = new Map(); let entry = null; // the mark of the entry in the history to which the reader has come back
function leave() { const id = performance.timeOrigin + performance.now(); left.set(id, place && { ...place }); entry = null; try { history.replaceState({ ...history.state, left: id }, ''); } catch { /* then as the browser likes it */ } }
function comeBack(n) { if (entry !== null) left.set(entry, place && { ...place }); entry = left.has(n) ? n : null; if (entry !== null) standAt(left.get(n) || { el: document.body, top: 0 }); } // whoever has read on since then finds the new line at the next return
let held = false;
function hold() {
  if (!!aim !== held) { held = !held; document.documentElement.style.overflowAnchor = held ? 'none' : ''; } // as long as the page holds a place itself, the browser must not correct as well
  if (!aim) return; if (performance.now() > aim.until) { aim = null; return; }
  const r = aim.el.getBoundingClientRect(), goal = aim.part == null ? aim.top : reading() - aim.part * r.height, at = r.top + scrollY;
  if (Math.abs(r.top - goal) > 2) { if (aim.at !== null && Math.abs(at - aim.at) < 1.5 && Math.abs(goal - aim.goal) < 1.5) { aim = null; return; } scrollBy(0, r.top - goal); } // nothing above has grown, so the reader has moved, with the scroll bar for instance; or the page ends here
  aim.at = at; aim.goal = goal;
}

function readScroll(force) {
  const y = scrollY; if (!force && y === lastY && !layoutDirty) return; lastY = y; layoutDirty = false; vh = innerHeight;
  let current = null, grown = 0; const sameWidth = wide === innerWidth; wide = innerWidth;
  for (const s of scenes) {
    const r = s.root.getBoundingClientRect(), near = r.top < vh * 2.2 && r.bottom > -vh * 1.2;
    if (!ANCHORS) { if (sameWidth && !aim && s._tall && r.top + s._tall <= 0) grown += r.height - s._tall; s._tall = r.height; }
    if (near) { if (s.state === 'idle') s.mount(); else if (s.asleep) s.wake(); } else if (!s.asleep && s.state === 'ready' && (r.top > vh * 3.5 || r.bottom < -vh * 2.5)) s.sleep();
    if (r.top < vh * 0.5 && r.bottom > vh * 0.5) current = s;
    if (s.state === 'idle') continue;
    const q = s.stage.getBoundingClientRect(); s.show(q.top < vh && q.bottom > 0);
    if (!s.steps.length) { if (q.top < vh * 0.7) s.goto(0); continue; }
    if (q.top > vh * 0.65) { if (s._wantStep > 0) s.goto(0); continue; } // after a jump back to its beginning
    const lineY = reading(); let k = 0;
    s.steps.forEach((e, i) => { if (e.getBoundingClientRect().top < lineY) k = i; });
    s.goto(s.onStage(k));
  }
  if (Math.abs(grown) > 1) scrollBy(0, grown);
  keepPlace(scenes.find(s => { const r = s.root.getBoundingClientRect(); return r.top <= reading() && r.bottom > reading(); }));
  furniture(current); if (!TEST) address(current);
}

function draw(now) { const dt = Math.min(64, now - clock.now) || 0; clock.now = now; hold(); readScroll(); for (const s of scenes) s.draw(dt, now); }
let base = null;
function loop(t) { if (base == null) base = t - clock.now; draw(t - base); requestAnimationFrame(loop); }

// ---------------------------------------------------------------- rail, contents, profile, keyboard

let me, toc, links = [], mute = [], pill, openToc = () => {}; // mute: what has an entry in the contents, but no picture
function furniture(current) {
  if (!me) return;
  const max = document.documentElement.scrollHeight - vh; me.style.top = 14 + (Math.min(1, Math.max(0, scrollY / max || 0))) * (vh - 28) + 'px';
  const here = current ? current.root.closest('.chapter, .part') : mute.find(e => { const r = e.getBoundingClientRect(); return r.top < vh * 0.5 && r.bottom > vh * 0.5; });
  for (const [a, el] of links) { const on = el === here; if (on !== a.hasAttribute('aria-current')) on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); }
}
/** The address goes with the reader, so that the chapter in front of them can be passed on. On the poster of a part it names the part. One attempt per chapter: where the page is a guest, the browser may refuse. */
let told = null, plain = []; // plain: the chapters without a picture
function address(current) {
  const el = plain.find(e => { const r = e.getBoundingClientRect(); return r.top < vh * 0.5 && r.bottom > vh * 0.5; }) || current?.root.closest('[id]'); if (!el || aim) return;
  const to = current === scenes[0] && current.step <= 0 ? '' : '#' + el.id; if (to === told) return; told = to; if (to === location.hash) return;
  try { history.replaceState(history.state, '', to || location.pathname + location.search); } catch { /* then it stays as it is */ }
}
/** A link for readers who come back another day, or nothing. */
export function goOn() {
  const p = earlier(); if (!p) return null;
  return h('a', { class: 'go-on', href: '#' + p.id, onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); leave(); standAt(p); } }, 'Go on with ', h('b', {}, `“${p.title}”`));
}
/** What is wider than its place, a table or a formula, can be scrolled sideways, and so it must be within reach of the keyboard. Not every browser sees to that. */
function reach() {
  for (const e of document.querySelectorAll('.scroll, math[display=block]')) {
    const wide = e.scrollWidth > e.clientWidth + 1; if (wide === e.hasAttribute('tabindex')) continue; const name = e.querySelector('caption')?.textContent;
    wide ? e.setAttribute('tabindex', '0') : e.removeAttribute('tabindex'); if (name) for (const [k, v] of [['role', 'group'], ['aria-label', name]]) wide ? e.setAttribute(k, v) : e.removeAttribute(k);
  }
}
const X = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16"/></svg>';

function buildRail() {
  toc = h('nav', { class: 'toc', id: 'contents', 'aria-label': 'Contents' });
  const open = openToc = on => { toc.classList.toggle('open', on); btn.setAttribute('aria-expanded', on); if (on) (toc.querySelector('[aria-current]') || toc.querySelector('a'))?.focus({ preventScroll: false }); };
  const close = h('button', { type: 'button', class: 'icon-btn close', 'aria-label': 'Close contents', html: X, onclick: () => { open(false); btn.focus(); } });
  toc.append(close, h('h2', {}, 'Contents')); const short = document.querySelectorAll('[data-short]').length; if (short > 2) toc.append(h('p', { class: 'route' }, `${short} chapters for half an hour`));
  let list = null;
  for (const el of document.querySelectorAll('[data-toc]')) {
    const name = el.dataset.toc;
    if (el.classList.contains('part')) { const c = getComputedStyle(el).getPropertyValue('--card'); const a = h('a', { href: '#' + el.id }, name); links.push([a, el]); toc.append(h('h3', { style: `--card:${c}` }, a)); list = null; }
    else { if (el.closest('.back') && !list?.back) list = null; if (!list) { toc.append((list = h('ol'))); list.back = !!el.closest('.back'); if (list.back) list.className = 'after'; } const a = h('a', { href: '#' + el.id }, name); links.push([a, el]); list.append(h('li', el.hasAttribute('data-short') ? { class: 'short' } : {}, a)); }
  }
  mute = [...document.querySelectorAll('[data-toc]:not([data-ch], .part)')]; toc.addEventListener('click', e => { if (e.target.closest('a')) open(false); });
  for (const b of document.querySelectorAll('[data-act=contents]')) b.addEventListener('click', e => { e.stopPropagation(); open(true); });
  const btn = h('button', { type: 'button', 'aria-label': 'Open contents', 'aria-controls': 'contents', 'aria-expanded': 'false', onclick: () => open(!toc.classList.contains('open')) });
  me = h('div', { class: 'me' });
  document.body.append(h('div', { class: 'rail' }, h('div', { class: 'track' }), me, btn), toc);
  addEventListener('keydown', e => { if (e.key === 'Escape' && toc.classList.contains('open')) { open(false); btn.focus(); } });
  addEventListener('pointerdown', e => { if (toc.classList.contains('open') && !e.target.closest('.toc,.rail,#contents-open,[data-act=contents]')) open(false); });
}

/** Dialog asking for birth year and country. Resolves when closed. */
export function askYou() {
  const d = h('dialog', { class: 'light', 'aria-labelledby': 'you-title' }), y = Math.floor(TODAY), p = you.get();
  const born = h('input', { type: 'number', class: 'field', id: 'you-born', min: 1910, max: y, inputmode: 'numeric', value: p?.born || '', placeholder: '1985', required: true });
  const land = h('select', { id: 'you-country' }, h('option', { value: p?.country || 'DEU' }, '…')); fillCountries(land, p?.country || 'DEU', false).catch(() => {});
  const save = () => { const v = +born.value; if (!(v >= 1910 && v <= y)) { born.focus(); born.setCustomValidity(`A year between 1910 and ${y}`); born.reportValidity(); return; } you.set({ born: v, country: land.value }); d.close(); };
  born.addEventListener('input', () => born.setCustomValidity(''));
  d.append(h('h2', { id: 'you-title' }, 'Put yourself in the picture'), h('p', {}, 'Your line, your cohort and your country will be drawn in green on every chart that can show them. This stays in your browser and is sent nowhere.'),
    h('form', { method: 'dialog', class: 'controls', onsubmit: e => { e.preventDefault(); save(); } }, h('div', { class: 'ctl' }, h('label', { for: 'you-born' }, 'Year of birth'), born), h('div', { class: 'ctl' }, h('label', { for: 'you-country' }, 'Country you want to look at first'), land),
      h('div', { class: 'btns' }, h('button', { type: 'submit', class: 'btn' }, 'Draw my line'), p ? h('button', { type: 'button', class: 'btn quiet', onclick: () => { you.set(null); d.close(); } }, 'Remove me') : h('button', { type: 'button', class: 'btn quiet', onclick: () => d.close() }, 'Not now'))));
  document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal(); born.focus();
}

function buildDock() {
  pill = h('button', { type: 'button', class: 'pill', id: 'you-pill', onclick: askYou });
  const paint = () => { const p = you.get(); pill.classList.toggle('empty', !p); pill.innerHTML = `<i></i><span>${p ? 'Born ' + p.born : 'Add yourself'}</span>`; pill.setAttribute('aria-label', p ? `You: born ${p.born}. Change` : 'Add yourself: birth year and country'); };
  paint(); you.on(paint);
  const P = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5h3.5v13H3zM9.5 1.5H13v13H9.5z"/></svg>', R = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 1L14 8 3.5 15z"/></svg>';
  const pause = h('button', { type: 'button', class: 'pill icon', id: 'motion', onclick: () => { clock.still = !clock.still; document.documentElement.classList.toggle('still', clock.still); lab(); scenes.forEach(s => (s.dirty = true)); } });
  const lab = () => { pause.innerHTML = clock.still ? R : P; pause.setAttribute('aria-label', clock.still ? 'Turn motion on' : 'Turn motion off'); pause.title = pause.getAttribute('aria-label'); }; lab();
  const list = h('button', { type: 'button', class: 'pill icon', id: 'contents-open', 'aria-label': 'Contents', title: 'Contents', 'aria-controls': 'contents', html: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 2.5h14v2H1zM1 7h14v2H1zM1 11.5h9v2H1z"/></svg>', onclick: () => openToc(!toc.classList.contains('open')) });
  const dock = h('div', { class: 'dock' }, pill, pause, list); document.body.append(dock);
  let was = scrollY; addEventListener('scroll', () => { const y = scrollY, end = document.documentElement.scrollHeight - innerHeight - y < 80; if (Math.abs(y - was) < 8 && !end) return; dock.classList.toggle('away', y > was && y > innerHeight * 0.6 && !end); was = y; }, { passive: true }); // only narrow windows act on .away
}

/** Right and left arrow keys walk through the steps, for talks and for people who dislike scrolling. What is higher than the window, or than its part below the picture, gets more than one stop. */
function keys() {
  let goal = null, until = 0; // where the last key is still taking the page. A chapter may arrive on the way and move everything, so it is the block that counts, and which of its stops
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'].includes(e.key) || e.target.closest?.('input,select,textarea,dialog,[role=slider],.scroll[tabindex],math[tabindex],.toc')) return;
    if (e.key.startsWith('Page') && !document.fullscreenElement && !matchMedia('(display-mode: fullscreen)').matches) return; // F11 is no fullscreenElement
    const stops = []; let was = null; const stop = (t, el) => stops.push({ t, el, n: stops.at(-1)?.el === el ? stops.at(-1).n + 1 : 0 }); for (const el of document.querySelectorAll('.map, .part-card, .ch-head, .press, .step, .ch-foot')) {
      const step = el.classList.contains('step'), top = el.getBoundingClientRect().top + scrollY; let t = top - vh * (step ? (!beside() ? 0.5 : el.matches(':first-child') ? 0 : 0.04) : el.classList.contains('ch-foot') ? 0.3 : 0);
      if (was && !was.step) for (let q = was.t; t - q > vh + 12; ) stop((q += 0.86 * vh), was.el);
      if (step) { // all its words, below the picture or below the buttons at the top: from one stop if they fit, else from several. In a long step the words stand still and the picture hangs on the scroll bar: there its whole way counts
        const long = el.classList.contains('long'), r = (long ? el : el.firstElementChild).getBoundingClientRect(), lid = beside() ? 52 : el.closest('.scrolly')?.querySelector('.stage')?.offsetHeight || 0, first = r.top + scrollY - lid - 12, last = r.bottom + scrollY - vh + 20;
        if (!long) t = Math.min(Math.max(t, Math.min(last, first)), first); if (t < 20) t = 0; stop(t, el); for (let q = t; last - q > 8; ) stop((q = Math.min(last, q + 0.86 * (vh - lid))), el);
      } else stop(t, el);
      was = { step, t, el };
    }
    const fwd = e.key === 'ArrowRight' || e.key === 'PageDown', y = (performance.now() < until && stops.filter(s => s.el === goal.el && s.n <= goal.n).pop()?.t) || scrollY, to = fwd ? stops.find(s => s.t > y + 12) : stops.filter(s => s.t < y - 12).pop();
    if (to) { e.preventDefault(); goal = to; until = performance.now() + 900; scrollTo({ top: to.t, behavior: clock.still ? 'auto' : 'smooth' }); }
  });
}

/** On paper everything is open: notes, sources and, for the pictures that have been drawn, the table of their numbers. */
function paper() {
  let shut = [];
  addEventListener('beforeprint', () => { shut = [...document.querySelectorAll('main details:not([open]), .back details:not([open])')]; for (const d of shut) d.open = true; for (const s of scenes) s._fillNumbers?.(); });
  addEventListener('afterprint', () => { for (const d of shut) d.open = false; shut = []; });
}

// ---------------------------------------------------------------- start

export async function start({ shell = true } = {}) {
  for (const root of document.querySelectorAll('[data-ch]')) scenes.push(new Scene(root));
  if (shell) { buildRail(); buildDock(); keys(); words(); paper(); }
  // blocks of text without a drawing: their module gets the element when the reader comes near; until then the plain HTML stands there
  const near = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { near.unobserve(e.target); import(`../chapters/${e.target.dataset.plain}.js`).then(m => m.default(e.target)).catch(console.error); } }, { rootMargin: '150% 0%' });
  plain = [...document.querySelectorAll('[data-plain]')]; for (const el of plain) near.observe(el);
  new ResizeObserver(() => { layoutDirty = true; for (const s of scenes) if (!s.asleep) s.resize(); }).observe(document.documentElement);
  addEventListener('toggle', () => requestAnimationFrame(reach), true); document.fonts?.addEventListener?.('loadingdone', reach); addEventListener('keydown', e => { if (e.key === 'Tab') reach(); }, true); // when a note is opened, when the font of its formula has arrived, and at the latest when somebody looks for it
  addEventListener('resize', () => { layoutDirty = true; aim = null; backToPlace(); for (const s of scenes) if (!s.asleep) s.resize(); });
  Scene.changed = () => { layoutDirty = true; };
  document.fonts?.ready.then(() => { layoutDirty = true; for (const s of scenes) s.dirty = true; });
  const was = TEST ? null : reloaded(); if (!TEST) { addEventListener('pagehide', () => keep(place, read)); document.addEventListener('visibilitychange', () => document.hidden && keep(place, read)); }
  if (was) { try { history.scrollRestoration = 'manual'; setTimeout(() => { history.scrollRestoration = 'auto'; }, 4000); } catch { /* the browser may do it too */ } standAt(was); }
  else if (location.hash.length > 1) requestAnimationFrame(() => { const el = document.getElementById(location.hash.slice(1)); if (el) { unfold(el).scrollIntoView(); aimAt(el); } });
  addEventListener('click', e => { if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; const a = e.target.closest?.('a[href^="#"]'), el = a && document.getElementById(a.getAttribute('href').slice(1)); aim = null; if (el) { leave(); unfold(el); requestAnimationFrame(() => aimAt(el)); } });
  addEventListener('popstate', e => comeBack(e.state?.left));
  addEventListener('hashchange', () => { const el = document.getElementById(location.hash.slice(1)); if (el && !aim && Math.abs(el.getBoundingClientRect().top) < innerHeight / 3) aimAt(el); }); // an address typed by hand; the way back to where one was reading is left alone
  for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(t, () => aimAt(null), { passive: true, capture: true });

  if (!TEST) { requestAnimationFrame(loop); return; }
  // Test hooks: the clock only moves when told to (CSS transitions would ignore it, so they are off).
  document.head.append(h('style', {}, '*,*::before,*::after{transition:none!important;animation:none!important}'));
  const settle = async () => { readScroll(true); await Promise.all(scenes.filter(s => s._mounting).map(s => s._mounting)); readScroll(true); };
  window.__page = {
    scenes, clock,
    async ready() { await document.fonts.ready; await settle(); draw(clock.now); },
    /** scroll so that step i of a scene is active (i = -1: the chapter head) */
    async goto(id, i = 0) {
      const s = scenes.find(s => s.id === id) || scenes[0], el = i < 0 ? s.root : s.steps[i] || s.root;
      const r = el.getBoundingClientRect(), wide = beside(); scrollTo(0, r.top + scrollY - (i < 0 ? 0 : s.steps.length ? (!wide ? 0.5 : i ? 0.04 : 0) * innerHeight : 0));
      await settle(); draw(clock.now); return { step: s.step, state: s.state, steps: s.steps.length };
    },
    /** advance the clock by ms in 60 fps steps, or in longer ones if a check only needs the end */
    advance(ms, step = 1000 / 60) { const end = clock.now + ms; while (clock.now < end - 0.01) draw(Math.min(end, clock.now + step)); },
    perf: () => scenes.filter(s => s.perf.n).map(s => ({ id: s.id, frames: s.perf.n, avg: +(s.perf.t / s.perf.n).toFixed(2), max: +s.perf.max.toFixed(2) })),
    errors: () => scenes.filter(s => s._err || s.state === 'failed').map(s => s.id + ': ' + (s._err?.message || s.state)),
  };
}
