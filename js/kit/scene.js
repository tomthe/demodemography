// A Scene is one drawing on the page plus the text steps that drive it.
// It mounts when the reader comes near, sleeps (and frees its canvas) when far away, and draws only when something changed.
// All motion runs on one shared clock, so tests can freeze time, step it forward and photograph any moment.

import { clamp, ease as EASE, ageLUT, rgba, lerp, pause } from './core.js';
import { makeUI, h } from './ui.js';
import { you } from './you.js';
import { country } from './data.js';

export const clock = {
  now: 0,
  /** true: every transition jumps to its end state (prefers-reduced-motion, or the reader paused motion) */
  still: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
};

// ---------------------------------------------------------------- animated numbers

const pick = e => (typeof e === 'function' ? e : EASE[e] || EASE.inOut);

/** Named numbers that glide to new targets: v.to({zoom: 2}, {dur: 900, delay: 0, ease: 'inOut'}); read v.zoom. */
export class Values {
  constructor(init) {
    this._c = {};
    for (const k in init) { this._c[k] = { v: init[k], b: init[k], on: false }; Object.defineProperty(this, k, { get: () => this._c[k].v, set: x => this.set({ [k]: x }), enumerable: true }); }
  }
  to(target, { dur = 900, delay = 0, ease = 'inOut' } = {}) {
    for (const k in target) {
      const c = this._c[k]; if (!c) throw new Error('unknown animated value: ' + k);
      if (clock.still || dur <= 0) { c.v = c.b = target[k]; c.on = false; this._dirty = true; continue; }
      const first = c.said !== clock.now, t0 = clock.now + delay; c.said = clock.now;
      if (c.b === target[k] && (c.on || c.v === c.b)) { if (first && c.on && clock.now < c.t0 && t0 < c.t0) { c.t0 = t0; c.d = dur; c.e = pick(ease); } continue; } // on its way already. What still waits since an earlier step may start sooner; within one step the first word counts, so that `v.to(rest)` at its end leaves the films alone
      c.a = c.v; c.b = target[k]; c.t0 = t0; c.d = dur; c.e = pick(ease); c.on = true;
    }
    return this;
  }
  set(target) { for (const k in target) { const c = this._c[k]; c.v = c.b = target[k]; c.on = false; } this._dirty = true; return this; }
  target(k) { return this._c[k].b; }
  _update(now) {
    let on = this._dirty; this._dirty = false;
    for (const k in this._c) { const c = this._c[k]; if (!c.on) continue; on = true; const p = clock.still ? 1 : (now - c.t0) / c.d; if (p >= 1) { c.v = c.b; c.on = false; } else if (p > 0) c.v = lerp(c.a, c.b, c.e(p)); }
    return on;
  }
}

/** An array of numbers that morphs to new targets, with optional stagger: a.to(values, {dur, stagger: i => ms}); read a.v[i]. */
class Series {
  constructor(n, init = 0) { this.v = new Float64Array(n); if (typeof init === 'number') this.v.fill(init); else this.v.set(init); this.a = this.v.slice(); this.b = this.v.slice(); this.on = false; }
  to(target, { dur = 900, delay = 0, ease = 'inOut', stagger = 0 } = {}) {
    if (clock.still || dur <= 0) return this.set(target);
    this.a.set(this.v); for (let i = 0; i < this.b.length; i++) this.b[i] = target[i];
    this.t0 = clock.now + delay; this.d = dur; this.e = pick(ease); this.s = typeof stagger === 'function' ? stagger : i => i * stagger;
    this.end = this.t0 + dur; for (let i = 0; i < this.b.length; i++) this.end = Math.max(this.end, this.t0 + dur + this.s(i));
    this.on = true; return this;
  }
  set(target) { for (let i = 0; i < this.v.length; i++) this.v[i] = this.b[i] = target[i]; this.on = false; this._dirty = true; return this; }
  _update(now) {
    const d = this._dirty; this._dirty = false; if (!this.on) return d;
    if (clock.still || now >= this.end) { this.v.set(this.b); this.on = false; return true; }
    for (let i = 0; i < this.v.length; i++) { const p = clamp((now - this.t0 - this.s(i)) / this.d); this.v[i] = p >= 1 ? this.b[i] : p <= 0 ? this.a[i] : lerp(this.a[i], this.b[i], this.e(p)); }
    return true;
  }
}

// ---------------------------------------------------------------- theme

/** Resolved colours of the ground this scene stands on. theme.age(35) is the colour of a 35-year-old. */
class Theme {
  constructor(el) {
    const cs = getComputedStyle(el), v = n => cs.getPropertyValue('--' + n).trim();
    this.dark = !!el.closest('.dark') || el.dataset.ground === 'dark';
    Object.assign(this, { ground: v('ground'), ground2: v('ground-2'), ink: v('ink'), ink2: v('ink-2'), ink3: v('ink-3'), rule: v('rule'), accent: v('accent'), accentInk: v('accent-ink'), you: v('you'), card: v('card') });
    this.lut = ageLUT(this.dark ? 'dark' : 'light');
    this._css = Array.from({ length: 101 }, (_, a) => `rgb(${this.lut[a * 3]},${this.lut[a * 3 + 1]},${this.lut[a * 3 + 2]})`);
  }
  age(a, alpha = 1) { const i = a <= 0 ? 0 : a >= 100 ? 100 : a | 0; return alpha >= 1 ? this._css[i] : `rgba(${this.lut[i * 3]},${this.lut[i * 3 + 1]},${this.lut[i * 3 + 2]},${alpha})`; }
  ageRGB(a) { const i = a <= 0 ? 0 : a >= 100 ? 100 : a | 0; return [this.lut[i * 3], this.lut[i * 3 + 1], this.lut[i * 3 + 2]]; }
  /** a colour of the theme made more transparent; an alpha that it already has (as `rule` on dark ground) is kept */
  a(name, alpha) { const c = this[name]; return rgba(c, alpha * (/^#[\da-f]{8}$/i.test(c) ? parseInt(c.slice(7), 16) / 255 : 1)); }
}

// ---------------------------------------------------------------- scene

const MODULES = new URL('../chapters/', import.meta.url), TEST = typeof location !== 'undefined' && new URLSearchParams(location.search).has('test');
const wait = ms => new Promise(r => setTimeout(r, ms));
// The shape of the window decides about the layout, by the same questions as in css/base.css.
const ask = q => (typeof matchMedia === 'undefined' ? { matches: true } : matchMedia(q)); let SIDE, WIDE;
const shape = () => { SIDE = ask('(min-width: 560px) and (min-aspect-ratio: 9/10)'); WIDE = ask('(min-width: 1000px) and (min-aspect-ratio: 9/10)'); }; shape(); globalThis.addEventListener?.('resize', shape); // asked anew, before anybody else hears of the new size: in Safari a kept answer is the old one until the resize event is over
/** Does the text stand beside the picture? Where the window is about as wide as it is high, or wider. On a phone held upright and on a tablet held upright the picture stands above the text. */
export const beside = () => SIDE.matches;
/** the line at which a step begins: 0.36 down the window, or 0.8 where the picture stands above the text */
export const reading = () => innerHeight * (beside() ? 0.36 : 0.8);

export class Scene {
  constructor(root) {
    this.root = root;
    this.id = root.dataset.ch;
    this.stage = root.querySelector('.stage');
    this.steps = [...root.querySelectorAll('.step')];
    this.step = -1; this.state = 'idle'; this.visible = false; this.perf = { n: 0, t: 0, max: 0 };
    this._anims = []; this._ticks = []; this._handlers = []; this._plates = [];
    this.pointer = { x: -1, y: -1, over: false, down: false };
    for (const t of ['click', 'input', 'change']) root.addEventListener(t, e => this._used(e), true); // before the control itself hears of it
  }

  // ---- what chapter code uses
  /** time in ms since the current step began (huge when motion is off, so finished states are drawn) */
  get stepTime() { return clock.still ? 1e9 : clock.now - this._t0; }
  get now() { return clock.now; }
  get still() { return clock.still; }
  values(init) { const v = new Values(init); this._anims.push(v); return v; }
  series(n, init) { const s = new Series(n, init); this._anims.push(s); return s; }
  /** A plate: a picture that is dear to draw and seldom changes. `const wall = ctx.plate()`, then in every frame `wall(g, key, q => { … }, { box, x0, x1, at, more })`:
   *  it is drawn once, again only when `key` or the stage has changed, and otherwise copied, which costs almost nothing. box: [x, y, w, h], if it needs only a part of
   *  the stage; x0, x1: copy only this strip (a picture that is revealed); at: a transform [a, b, c, d, e, f] (a picture that moves); more(q): adds what has come since */
  plate() {
    const P = { key: null }; this._plates.push(P);
    return (g, key, paint, { box = [0, 0, this.W, this.H], x0 = box[0], x1 = box[0] + box[2], at, more } = {}) => {
      const d = this.dpr, X = Math.floor(box[0] * d), Y = Math.floor(box[1] * d), w = Math.ceil((box[0] + box[2]) * d) - X, h = Math.ceil((box[1] + box[3]) * d) - Y; key = [key, X, Y, w, h].join();
      if (P.key !== key) { P.c ||= document.createElement('canvas'); P.g ||= P.c.getContext('2d'); P.c.width = w; P.c.height = h; P.g.setTransform(d, 0, 0, d, -X, -Y); P.key = key; paint(P.g); }
      more?.(P.g); const a = Math.max(X, Math.round(x0 * d)), b = Math.min(X + w, Math.round(x1 * d)); if (b <= a) return;
      if (at) { g.save(); g.transform(...at); g.imageSmoothingQuality = 'high'; } g.drawImage(P.c, a - X, 0, b - a, h, a / d, Y / d, (b - a) / d, h / d); if (at) g.restore();
    };
  }
  _wipe() { for (const p of this._plates) { p.key = null; if (p.c) p.c.width = p.c.height = 0; } }
  /** `await ctx.pause()` between two pieces of a long calculation while the chapter is being set up: gives way to the page after every 12 ms of work */
  pause() { return pause(); }
  /** run fn(dt, now) every frame while on screen; return true to keep drawing */
  tick(fn) { this._ticks.push(fn); return () => { this._ticks = this._ticks.filter(f => f !== fn); }; }
  invalidate() { this.dirty = true; }
  $(sel) { return this.root.querySelector(sel); }
  $$(sel) { return [...this.root.querySelectorAll(sel)]; }
  /** fill every <output data-out="name"> in the chapter's text */
  out(name, value) { for (const e of this.$$(`[data-out="${name}"]`)) if (e.textContent !== String(value)) e.textContent = value; }
  /** add an HTML element on top of the drawing; pos: {left, top, right, bottom} in px (or CSS strings) */
  add(tag, attrs, ...kids) { const e = h(tag, attrs, ...kids); this.over.append(e); return e; }
  place(el, pos) { for (const k in pos) el.style[k] = pos[k] == null ? '' : typeof pos[k] === 'number' ? pos[k] + 'px' : pos[k]; return el; }
  /** container for controls: the element with class "controls" in the last step (or the given selector) */
  controls(sel) { let c = this.$(sel || '.controls'); if (!c) { c = h('div', { class: 'controls' }); (this.steps[this.steps.length - 1]?.firstElementChild || this.root).append(c); } return c; }
  /** what the picture currently shows, for screen readers */
  describe(textStr) { this.canvas.setAttribute('aria-label', textStr); }
  /** pointer handlers: {move(p), leave(), grab(p) -> truthy to start a drag ('x' if only sideways counts), drag(p), drop(p), tap(p)}; p = {x, y, dx, dy} in stage px */
  onPointer(handlers) { this._handlers.push(handlers); this.stage.classList.add('live'); }
  cursor(c) { this.stage.style.cursor = c || ''; }
  /** "The numbers behind the picture": fn() -> {caption, head: [...], rows: [[...]]}, built when opened */
  numbers(fn) {
    let notes = this.$('.notes'); if (!notes) return;
    const body = h('div', { class: 'body scroll' }), d = h('details', { class: 'numbers' }, h('summary', {}, 'The numbers behind the picture'), body);
    const fill = () => { const { caption, head, rows } = fn(); body.replaceChildren(h('table', {}, h('caption', {}, caption), h('thead', {}, h('tr', {}, ...head.map(t => (t ? h('th', { scope: 'col' }, t) : h('td'))))), h('tbody', {}, ...rows.map(r => h('tr', {}, ...r.map((c, i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, String(c)))))))); };
    d.addEventListener('toggle', () => d.open && fill()); this._fillNumbers = () => d.open && fill();
    const src = notes.querySelector('.sources'); src ? src.before(d) : notes.append(d);
  }
  /** country to show first: the reader's own if they gave one */
  get home() { return (!this._away && you.get()?.country) || 'DEU'; }

  tip = {
    show: (x, y, html) => { const t = this._tip ||= this.stage.appendChild(h('div', { class: 'tip' })); if (html != null) t.innerHTML = html; const w = t.offsetWidth, k = t.offsetHeight; t.style.transform = `translate(${Math.round(clamp(x - w / 2, 8, this.W - w - 8))}px,${Math.round(y - k - 16 < 6 ? y + 22 : y - k - 16)}px)`; t.classList.add('on'); },
    hide: () => this._tip?.classList.remove('on'),
  };

  // ---- lifecycle (called by the app)
  async mount() {
    if (this.state !== 'idle') return this._mounting;
    this.state = 'mounting'; const plain = this.root.innerHTML;
    return (this._mounting = (async () => {
      this.canvas = this.stage.querySelector('canvas') || this.stage.insertBefore(document.createElement('canvas'), this.stage.firstChild);
      this.canvas.setAttribute('role', 'img'); if (!this.canvas.hasAttribute('aria-label')) this.canvas.setAttribute('aria-label', this.root.querySelector('h2,h1')?.textContent || '');
      this.g = this.canvas.getContext('2d'); this.canvas.addEventListener('contextrestored', () => { if (!this.asleep) { this.g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this._resized(); } });
      this.over = this.stage.querySelector('.over') || this.stage.appendChild(h('div', { class: 'over' }));
      this.theme = new Theme(this.stage); this.ui = makeUI(this); this.you = you;
      this.measure();
      const url = new URL((this.root.dataset.module || this.id) + '.js', MODULES).href, again = () => import(`${url}?again=${this._tries = (this._tries || 0) + 1}`); // a browser may remember that an address failed
      const mod = await (this._tries ? again() : import(url).catch(() => wait(1200).then(again)));
      await Promise.race([document.fonts?.ready, wait(2500)]); // a font that hangs must not keep the picture back; it is drawn again when the font arrives
      const reader = you.get(); if (reader) this._away = await country(reader.country).then(() => false, () => true); // the figures of the reader's country do not come: go on with Germany
      this.api = (await mod.default(this)) || {};
      this.$$('output').forEach(o => o.closest('[aria-live]') || o.setAttribute('aria-live', 'off')); // numbers inside sentences and sliders change many times a second; a screen reader must not announce each
      this._bindPointer();
      this.state = 'ready'; this._resized();
      const meet = p => { this._away = false; if (this._bare) { this._late = () => meet(p); return; } if (this._laying) this.work(Infinity); this._call('you', p); this.dirty = true; }; you.on(meet); if (you.get() !== reader) meet(you.get()); // (somebody has said who they are, or changed it, while the chapter was being set up)
      if (this._wantStep != null) this.goto(this._wantStep);
      Scene.changed?.();
    })().catch(e => { this.state = 'failed'; console.error(`[${this.id}]`, e); this._sorry(plain); }));
  }
  /** The chapter could not be loaded: its text stays, the stage says so. A second try starts from the untouched HTML. */
  _sorry(plain) {
    const again = () => { removeEventListener('online', again); this.root.innerHTML = plain; this.stage = this.root.querySelector('.stage'); this.steps = [...this.root.querySelectorAll('.step')]; this._anims = []; this._ticks = []; this._handlers = []; this._plates = []; this._tip = this._laying = this._fillNumbers = this.W = null; this.step = -1; this.visible = false; this.state = 'idle'; Scene.changed?.(); };
    this.stage.append(h('div', { class: 'sorry', role: 'status' }, h('p', {}, 'This picture did not arrive. The text can be read without it.'), h('button', { type: 'button', class: 'btn quiet', onclick: again }, 'Try again'))); addEventListener('online', again);
  }

  /** The chapter lays its picture out anew. Its resize() may be a generator: then it is worked off in slices, frame by frame, and nothing is drawn until it is done. */
  _resized() { this._wipe(); const it = this._call('resize'); this._laying = typeof it?.next === 'function' ? it : null; this.dirty = true; if (this._laying && (TEST || (this.visible && this._seen))) this.work(Infinity); }
  /** goes on with a layout for ms milliseconds */
  work(ms) {
    const it = this._laying, end = performance.now() + ms; let done = false; if (!it) return;
    try { do done = it.next().done; while (!done && performance.now() < end); } catch (e) { done = true; console.error(`[${this.id}] resize:`, e); this._err = e; }
    if (done && this._laying === it) { this._laying = null; this.dirty = true; const late = this._late; this._late = null; late?.(); if (this._wantStep != null) this.goto(this._wantStep); Scene.changed?.(); }
  }

  /** canvas size, device pixels, and `box`: the part of the stage that the reading column leaves free. Column, gutter and gap are measured, because they shrink in narrow windows (css/base.css) */
  measure() {
    const r = this.stage.getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
    const wide = WIDE.matches, dpr = Math.min(devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(7e6 / Math.max(1, W * H))));
    const changed = W !== this.W || H !== this.H || dpr !== this.dpr || !this.canvas.width;
    this.W = W; this.H = H; this.dpr = dpr; this.compact = !wide; this.phone = W < 600;
    const text = wide && this.steps[this.steps.length - 1]?.firstElementChild, cs = text && getComputedStyle(this.steps[0].parentElement);
    const gut = text ? parseFloat(cs.paddingLeft) : clamp(innerWidth * 0.05, 18, 84), col = text ? gut + text.getBoundingClientRect().width + parseFloat(cs.columnGap) : gut;
    const flip = !!this.root.querySelector('.scrolly.flip'), left = flip ? gut : col, right = Math.max(flip ? col : gut, 34);
    const top = wide ? 70 : 26, bottom = wide ? 48 : 18;
    this.box = { x: left, y: top, w: W - left - right, h: H - top - bottom }; Object.assign(this.box, { r: W - right, b: H - bottom, cx: left + (W - left - right) / 2, cy: top + (H - top - bottom) / 2 });
    if (changed) { this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr); this.g.setTransform(dpr, 0, 0, dpr, 0, 0); }
    return changed;
  }
  resize() { if (!this.canvas) return; if (this.measure() && this.state === 'ready') this._resized(); }
  /** far away from the reader: the canvas is given back; a chapter that keeps pictures of its own drops them in api.sleep() */
  sleep() { if (this.asleep || !this.canvas) return; this.asleep = true; this.canvas.width = this.canvas.height = 0; this._wipe(); this._call('sleep'); this._slept = this._laying ? '' : [this.W, this.H, this.dpr, this.box.x, this.box.w].join(); this._laying = null; this._seen = false; }
  /** back again. The layout is still good if the window has not changed; only chapters that threw something away have to make it anew */
  wake() { if (!this.asleep) return; this.asleep = false; this.measure(); if (this._slept !== [this.W, this.H, this.dpr, this.box.x, this.box.w].join() || this.api?.sleep) this._resized(); this.dirty = true; }

  /** calls one of the chapter's own functions; a mistake in one chapter must not stop the others or the page's scrolling */
  _call(name, ...args) { try { const r = this.api?.[name]?.(...args); if (typeof r?.then === 'function') r.then(null, e => console.warn(`[${this.id}] ${name}: ${e.message}`)); return r; } catch (e) { const m = `${name}: ${e.message}`; if (this._err?.message !== e.message) console.error(`[${this.id}] ${name}:`, e); this._err = e; this._said = m; } }
  /** asleep, and never laid out: the reader has only flown past while the chapter was being set up. It hears of steps and readers when it has a layout */
  get _bare() { return this.asleep && !this._slept; }
  goto(i) {
    this._wantStep = i; if (this.state !== 'ready' || this._laying || this._bare || i === this.step) return;
    const prev = this.step; this.step = i; this._t0 = clock.now; this.dirty = true; this.tip.hide();
    this.steps.forEach((s, k) => s.classList.toggle('on', k === i));
    this._call('step', i, prev);
  }
  /** Beside the picture of one step the controls of the next, or of the last, may already be in sight. Whoever uses one of them means that step: it takes the stage, and keeps it until the reader arrives there or turns away. */
  _used(e) {
    const el = e.target.closest?.('.step'), k = this.steps.indexOf(el); if (k < 0 || this.state !== 'ready' || !e.target.closest('button, input, select, label')) return;
    const q = e.target.closest('input, select') || e.target.closest('label')?.control, is = q && (/^(checkbox|radio)$/.test(q.type) ? 'checked' : 'value'), chosen = q?.[is];
    if (k !== this.step || this._held) this._held = { k, top: el.getBoundingClientRect().top }; this.goto(k);
    if (!q || q[is] === chosen) return; q[is] = chosen; if (e.type !== 'click') return; // the step may have put its controls back to their beginning; what the reader has just chosen counts
    // Who clicks on what was chosen before gets no change from the browser. Then the chapter hears of it from here.
    const said = ['input', 'change'], heard = () => { clearTimeout(t); for (const s of said) q.removeEventListener(s, heard); }, t = setTimeout(() => { heard(); q.dispatchEvent(new Event(said[+(q.type !== 'range')], { bubbles: true })); }); for (const s of said) q.addEventListener(s, heard);
  }
  /** the step that belongs on the stage when step k has reached the reading line */
  onStage(k) {
    const held = this._held; if (!held) return k; const moved = this.steps[held.k].getBoundingClientRect().top - held.top;
    if (k !== held.k && Math.abs(k - held.k) < 2 && (held.k > k ? moved < 48 : moved > -48)) return held.k; this._held = null; return k;
  }
  show(on) { if (on === this.visible) return; this.visible = on; if (on) { this.dirty = true; this._call('enter'); } else { this.tip.hide(); this._call('leave'); } }

  draw(dt, now) {
    if (this.state !== 'ready' || this.asleep) return;
    if (this._laying) { this.work(this.visible ? 30 : 8); return; }
    if (!this.visible) return; this._seen = true;
    let on = this.dirty || this._live;
    for (const a of this._anims) on = a._update(now) || on;
    for (const t of this._ticks) try { on = t(dt, now) || on; } catch (e) { if (this._err?.message !== e.message) console.error(`[${this.id}] tick:`, e); this._err = e; } // one chapter must not stop the clock of all
    if (!on) return;
    this.dirty = false;
    const t0 = performance.now();
    this._live = this._call('frame', dt, now) === true;
    const t = performance.now() - t0; this.perf.n++; this.perf.t += t; if (t > this.perf.max) this.perf.max = t;
  }

  _bindPointer() {
    const el = this.stage, P = this.pointer; let grabbed = null, sx = 0, sy = 0, moved = 0, tapped = -1;
    const pos = e => { const r = el.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top; const p = { x, y, dx: x - P.x, dy: y - P.y, touch: e.pointerType === 'touch', target: e.target }; P.x = x; P.y = y; return p; };
    const ours = e => e.target === this.canvas || e.target === el || e.target.classList?.contains('over') || e.target.closest?.('.pass');
    const each = (name, p) => { if (this._laying || this.asleep) return; for (const k of this._handlers) { let r; try { r = k[name]?.(p); } catch (e) { if (this._err?.message !== e.message) console.error(`[${this.id}] pointer ${name}:`, e); this._err = e; } if (r) return r; } };
    el.addEventListener('pointermove', e => { const p = pos(e); P.over = true; moved += Math.abs(p.dx) + Math.abs(p.dy); if (grabbed) each('drag', p); else if (ours(e)) each('move', p); else each('leave', p); this.dirty = true; });
    el.addEventListener('pointerleave', e => { P.over = false; if (!grabbed && !(e.pointerType === 'touch' && tapped === clock.now)) each('leave'); this.dirty = true; }); // a finger always leaves with the tap; what it asked for stays until it does something else
    addEventListener('pointerdown', e => { if (tapped >= 0 && e.pointerType === 'touch' && !el.contains(e.target)) { tapped = -1; each('leave'); this.dirty = true; } }, { passive: true });
    el.addEventListener('pointerdown', e => { if (!ours(e) || e.button > 0) return; const p = pos(e); P.down = true; sx = p.x; sy = p.y; moved = 0; grabbed = each('grab', p) || null; if (grabbed) { try { el.setPointerCapture(e.pointerId); } catch {} if (!p.touch) e.preventDefault(); } this.dirty = true; });
    el.addEventListener('touchstart', e => { if (grabbed && grabbed !== 'x') e.preventDefault(); }, { passive: false }); // 'x': dragged sideways only, so with touch-action: pan-y a finger can still scroll from here
    const up = e => { if (!P.down) return; P.down = false; const p = pos(e); if (grabbed) each('drop', p); if (moved < 8 && Math.hypot(p.x - sx, p.y - sy) < 8 && e.type !== 'pointercancel') { each('tap', p); tapped = clock.now; } grabbed = null; this.dirty = true; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
}
