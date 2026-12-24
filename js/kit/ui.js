// Native controls with one look. Every builder appends to `parent` and returns a handle with get/set.

import { clamp } from './core.js';
import { countries, country as figures } from './data.js';

/** h('div', {class: 'x', onclick: f, 'aria-label': 'y'}, 'text', child) */
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs) { const v = attrs[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'html') e.innerHTML = v; else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v); else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter(k => k != null && k !== false)); return e;
}
export const ICON = {
  play: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 1.6v12.8c0 .8.9 1.3 1.6.8l9.4-6.4c.6-.4.6-1.2 0-1.6L5.1.8C4.4.3 3.5.8 3.5 1.6z"/></svg>',
  pause: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="1.5" width="4" height="13" rx="1.2"/><rect x="9.5" y="1.5" width="4" height="13" rx="1.2"/></svg>',
  again: '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2A5.8 5.8 0 1 0 13.8 8h-2.2A3.6 3.6 0 1 1 8 4.4v2.3l4.1-3.4L8 0z"/></svg>',
};
/** What a control asks for may take time: then the chapter's `on` returns a promise. Of several requests only the latest counts; `mine()`, which `on` gets after the value, tells whether this one still is.
 *  `ok` runs when it is done. If the figures do not come, `back` puts the control right again, and a line below it says so (`say` puts the line in its place). */
function asker({ ok, back, say }) {
  let turn = 0, line = null; const clear = () => { line?.remove(); line = null; };
  const ask = work => {
    const t = ++turn, mine = () => t === turn, p = work(mine); if (typeof p?.then !== 'function') { clear(); ok(); return; }
    p.then(() => { if (mine()) { clear(); ok(); } }, e => { console.warn(e.message); if (!mine()) return; back?.(); if (!line) say((line = h('p', { class: 'missed', role: 'status' }, 'The figures did not arrive. Please try again.'))); });
  };
  ask.drop = () => { turn++; clear(); }; return ask; // the chapter itself has moved the control: what is still on its way comes too late
}
const slug = s => String(s).toLowerCase().replace(/<[^>]*>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);

let countryList = null;
/** Fill a <select> with every country, world regions first. */
export async function fillCountries(sel, value, aggregates = true) {
  countryList ||= await countries();
  const opt = c => h('option', { value: c.id }, c.name);
  const groups = [];
  if (aggregates) groups.push(h('optgroup', { label: 'World and regions' }, countryList.filter(c => c.kind === 'aggregate').map(opt)));
  groups.push(h('optgroup', { label: 'Countries and areas' }, countryList.filter(c => c.kind !== 'aggregate').map(opt)));
  sel.replaceChildren(...groups); sel.value = value;
}

export function makeUI(scene) {
  const ids = {}; const id = l => { let s = `${scene.id}-${slug(l)}`; ids[s] = (ids[s] || 0) + 1; return ids[s] > 1 ? `${s}-${ids[s]}` : s; };
  const poke = () => { scene.dirty = true; scene._fillNumbers?.(); };

  const ui = {
    /** slider. {label, min, max, step, value, format: v => text, on: v => {}} */
    range(parent, { label, min = 0, max = 1, step = 0.01, value = min, format = String, on }) {
      const i = id(label), inp = h('input', { type: 'range', id: i, min, max, step, value }), out = h('output', { for: i });
      const paint = () => { out.textContent = format(+inp.value); inp.style.setProperty('--f', (100 * (inp.value - min)) / (max - min) + '%'); inp.setAttribute('aria-valuetext', out.textContent); };
      const el = h('div', { class: 'ctl' }, h('label', { for: i }, h('span', { html: label }), out), inp), ask = asker({ ok: poke, say: e => el.append(e) }); parent.append(el); paint();
      inp.addEventListener('input', () => { paint(); ask(mine => on?.(+inp.value, mine)); scene.dirty = true; });
      return { el, input: inp, get value() { return +inp.value; }, set(v, fire = false) { inp.value = v; paint(); if (fire) { ask(mine => on?.(+inp.value, mine)); scene.dirty = true; } }, bounds(a, b) { inp.min = min = a; inp.max = max = b; paint(); }, disable(d) { inp.disabled = d; } };
    },
    /** one of a few. {label, options: [[value, text], ...], value, on} */
    choice(parent, { label, options, value, on }) {
      const name = id(label), f = h('fieldset', { class: 'choice' }, h('legend', { class: 'sr' }, label)), put = v => { value = v; f.querySelectorAll('input').forEach(x => (x.checked = x.value === String(v))); }; let here = value;
      const el = h('div', { class: 'ctl' }, h('div', { class: 'lab', 'aria-hidden': 'true' }, label), f), ask = asker({ ok() { here = value; poke(); }, back: () => put(here), say: e => el.append(e) }), choose = v => { put(v); ask(mine => on?.(v, mine)); scene.dirty = true; }; parent.append(el);
      for (const [v, t] of options) f.append(h('label', {}, h('input', { type: 'radio', name, id: `${name}-${slug(v)}`, value: v, checked: v === value, onchange: () => choose(v) }), h('span', { html: t })));
      return { el, get value() { return value; }, set(v, fire = false) { if (fire) return choose(v); if (v !== value) ask.drop(); put((here = v)); } };
    },
    /** country picker (native select, all countries). {label, value: 'DEU', aggregates: true, on: id => {}, about: 'people' | 'deaths'}
     *  Under the picker a small note opens where the reader should know more: for a chart `about` deaths, that the UN takes the ages at death from a model
     *  (119 places, 2.5 billion people); and for four places, that their figures jump without a reason. A chart of deaths must say about: 'deaths'.
     *  The country's file is loaded first, so `on` hears only of countries whose figures are there, and only of the one chosen last. If they do not come, the picker goes back to the country in the picture.
     *  file: false for a chapter that has the figures of all countries at hand. set(id, true) does what a reader does who chooses it. */
    country(parent, { label = 'Country', value = 'DEU', aggregates = true, on, about = 'people', file = true }) {
      const i = id(label), s = h('select', { id: i }, h('option', { value }, '…')); let v = value, here = value, told = false; // here: the country in the picture; told: the chapter has heard of another one since
      const el = h('div', { class: 'ctl' }, h('label', { for: i }, label), s), title = h('summary'), note = h('details', { class: 'caution' }, title); parent.append(el);
      const warn = () => {
        const c = countryList?.find(p => p.id === v), odd = c?.caution?.about === about, model = about === 'deaths' && c?.model;
        if (!odd && !model) { note.remove(); return; }
        note.open = false; title.textContent = odd ? 'A word of caution about these figures' : 'From a model, not a count';
        note.replaceChildren(title, ...[odd && c.caution.text, model && 'The UN has no usable count of deaths by age here. It estimates them with a model, mostly from the risk of dying before the fifth birthday and between 15 and 60.'].filter(Boolean).map(t => h('p', {}, t)), model ? h('p', {}, h('a', { href: '#counting-model' }, 'How such a model works')) : ''); el.append(note);
      };
      const put = x => { v = s.value = x; warn(); }, ask = asker({ ok() { here = v; told = false; poke(); }, back() { put(here); if (told) { told = false; Promise.resolve(on?.(here, () => v === here)).catch(() => {}); } poke(); }, say: e => el.append(e) });
      const choose = x => { put(x); ask(mine => { const go = () => { told = true; const p = on?.(x, mine); if (typeof p?.then !== 'function') { here = x; told = false; } return p; }; return file && x ? figures(x).then(() => (mine() ? go() : null)) : go(); }); scene.dirty = true; };
      s.addEventListener('change', () => choose(s.value));
      const ready = fillCountries(s, value, aggregates).then(() => { s.value = v; warn(); }).catch(() => {});
      return { el, input: s, ready, get value() { return v; }, set(x, fire = false) { if (fire) return choose(x); if (x !== v) ask.drop(); here = x; put(x); } };
    },
    /** any short list. {label, options: [[value, text], ...], value, on} */
    select(parent, { label, options, value, on }) {
      const i = id(label), s = h('select', { id: i }, options.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
      const el = h('div', { class: 'ctl' }, h('label', { for: i }, label), s); parent.append(el); let here = s.value;
      const ask = asker({ ok() { here = s.value; poke(); }, back() { s.value = here; }, say: e => el.append(e) }), choose = v => { s.value = v; ask(mine => on?.(v, mine)); scene.dirty = true; };
      s.addEventListener('change', () => choose(s.value));
      return { el, input: s, get value() { return s.value; }, set(v, fire = false) { if (fire) return choose(v); if (v !== s.value) ask.drop(); s.value = here = v; } };
    },
    toggle(parent, { label, value = false, on }) {
      const i = id(label), b = h('input', { type: 'checkbox', id: i, role: 'switch', checked: value }), el = h('label', { class: 'toggle', for: i }, b, h('span', { html: label })); parent.append(el); let here = value;
      const ask = asker({ ok() { here = b.checked; poke(); }, back() { b.checked = here; }, say: e => el.after(e) }), choose = v => { b.checked = v; ask(mine => on?.(v, mine)); scene.dirty = true; };
      b.addEventListener('change', () => choose(b.checked));
      return { el, get value() { return b.checked; }, set(v, fire = false) { if (fire) return choose(v); if (v !== b.checked) ask.drop(); b.checked = here = v; } };
    },
    /** {label, on, kind: '' | 'quiet' | 'accent', icon: 'play' | 'pause' | 'again'} */
    button(parent, { label, on, kind = '', icon }) {
      const b = h('button', { type: 'button', class: 'btn ' + kind, id: id(label), html: (icon ? ICON[icon] : '') + `<span>${label}</span>`, onclick: () => { ask(() => on?.()); scene.dirty = true; } }), ask = asker({ ok: poke, say: e => b.after(e) }); parent.append(b);
      return { el: b, text(t, ic) { b.innerHTML = (ic ? ICON[ic] : icon ? ICON[icon] : '') + `<span>${t}</span>`; }, disable(d) { b.disabled = d; } };
    },
    /** timeline with a play button. {label, min, max, value, step, speed: units per second, loop, format, on: v => {}}; v may be fractional while playing.
     *  When motion is off, a film that is running jumps to its end, unless the reader has pressed play since */
    scrub(parent, { label = 'Year', min, max, value = min, step = 1, speed = 12, loop = false, format = v => String(Math.round(v)), on }) {
      const i = id(label), inp = h('input', { type: 'range', id: i, min, max, step, value }), out = h('output', { for: i }), btn = h('button', { type: 'button', 'aria-label': `Play ${label}`, html: ICON.play });
      let v = value, playing = false, willed = false;
      const paint = () => { inp.value = v; out.textContent = format(v); inp.style.setProperty('--f', (100 * (v - min)) / (max - min) + '%'); inp.setAttribute('aria-valuetext', out.textContent); };
      const play = p => { if (p === playing) return; playing = p; btn.innerHTML = p ? ICON.pause : ICON.play; btn.setAttribute('aria-label', (p ? 'Pause ' : 'Play ') + label); if (p && v >= max - 1e-6) { v = min; paint(); on?.(v); } scene.dirty = true; };
      inp.addEventListener('input', () => { play(false); v = +inp.value; paint(); on?.(v); poke(); });
      btn.addEventListener('click', () => { willed = scene.still; play(!playing); });
      scene.tick(dt => { if (!playing) return false; if (scene.still && !willed) { if (loop) { play(false); return true; } v = max; } else v += (speed * dt) / 1000; if (v >= max) { if (loop) v = min; else { v = max; play(false); } } paint(); on?.(v); return true; });
      const el = h('div', { class: 'ctl scrub' }, h('div', { class: 'lab' }, h('label', { for: i }, label), out), btn, inp); parent.append(el); paint();
      return { el, get value() { return v; }, get playing() { return playing; }, play, set(x, fire = false) { v = clamp(x, min, max); paint(); if (fire) { on?.(v); poke(); } }, bounds(a, b) { inp.min = min = a; inp.max = max = b; paint(); } };
    },
    /** number with a caption: const r = ui.readout(parent, {value, label}); r.set('82.3', 'years') */
    readout(parent, { value = '', label = '', cls = '' }) {
      const b = h('b', {}, value), s = h('span', { html: label }), el = h('div', { class: 'readout ' + cls }, b, s); parent.append(el);
      return { el, set(v, l) { if (b.textContent !== v) b.textContent = v; if (l != null && s.innerHTML !== l) s.innerHTML = l; } };
    },
    /** items: [{color, label, shape: 'dot' | 'bar' | 'rule'}] */
    legend(parent, items) { const el = h('div', { class: 'legend' }, items.map(k => h('span', { html: `<i class="${k.shape || ''}" style="--c:${k.color}"></i>${k.label}` }))); parent.append(el); return el; },
    row(parent) { const e = h('div', { class: 'btns' }); parent.append(e); return e; },
  };
  return ui;
}
