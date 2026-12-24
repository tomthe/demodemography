// Finds labels on the stage that cover or touch each other, are cut off, too small, or hidden by the buttons and the rail.
//   node tools/labels.mjs pyramid,flows [--size desktop,laptop,short,low,tablet,half,pane,phone,se,small] [--ms 20000] [--step 2] [--eval "…"] [--sweep [14]] [--films]
//     [--you "-;1985,DEU;1925,SWE;2012,COD"]   several readers, one after the other; - is somebody who has not said who they are
// It listens to every fillText of the canvas at the end of every step, and at ten places of a step that hangs on the scroll bar. Rotated text and pale giants (years behind the picture) are ignored.
// --sweep: then it moves every slider, list, switch and button of the step, one after the other and 14 times (or as often as you say) all at once, and looks again each time (slow: some minutes for a chapter in one size).
// --films: it also watches the first 3.6 seconds of every step, coming from above and from below, for words that cross each other.
import { createRequire } from 'node:module'; import { join } from 'node:path'; import { execSync } from 'node:child_process';
import { serve, SIZES } from './serve.mjs';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const a = process.argv.slice(2), opt = {}, pos = []; for (let i = 0; i < a.length; i++) a[i].startsWith('--') ? (opt[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true) : pos.push(a[i]);
const ids = (pos[0] || 'line').split(','), sizes = String(opt.size || 'desktop,laptop,short,low,tablet,half,pane,phone,se,small').split(','), ms = +(opt.ms || 20000), found = new Map();
const srv = await serve(), browser = await pw.chromium.launch();

const spy = () => {
  const P = CanvasRenderingContext2D.prototype, list = window.__labels = [], { fillText, save, restore, beginPath, rect, clip } = P, clips = new WeakMap(), path = new WeakMap(), stack = g => clips.get(g) || (clips.set(g, [null]), clips.get(g));
  // rectangles that a chapter has set as clips: words that reach out of them are cut
  P.save = function () { const q = stack(this); q.push(q[q.length - 1]); return save.call(this); };
  P.restore = function () { const q = stack(this); if (q.length > 1) q.pop(); return restore.call(this); };
  P.beginPath = function () { path.delete(this); return beginPath.call(this); };
  P.rect = function (x, y, w, h) { const m = this.getTransform(); path.set(this, path.has(this) || Math.abs(m.b) > 0.01 ? null : [Math.min(m.a * x, m.a * (x + w)) + m.e, Math.min(m.d * y, m.d * (y + h)) + m.f, Math.max(m.a * x, m.a * (x + w)) + m.e, Math.max(m.d * y, m.d * (y + h)) + m.f]); return rect.call(this, x, y, w, h); };
  P.clip = function (...r) { const q = stack(this), n = path.get(this), o = q[q.length - 1]; if (n) q[q.length - 1] = o ? [Math.max(o[0], n[0]), Math.max(o[1], n[1]), Math.min(o[2], n[2]), Math.min(o[3], n[3])] : n; return clip.apply(this, r); };
  P.fillText = function (s, x, y, ...r) {
    if (window.__listen && this.canvas.isConnected) {
      const m = this.getTransform(), t = this.measureText(s), q = r[0] < t.width ? r[0] / t.width : 1, px = parseFloat((/([\d.]+)px/.exec(this.font) || [0, 14])[1]), box = this.canvas.getBoundingClientRect(), k = this.canvas.width / box.width, al = /^(?:rgba|#)/.test(String(this.fillStyle)) ? (String(this.fillStyle).match(/,\s*([\d.]+)\)$/)?.[1] ?? 1) * 1 : 1, c = stack(this).at(-1);
      if (Math.abs(m.b) < 0.01 && Math.abs(m.c) < 0.01 && String(s).trim()) list.push({ s: String(s), x0: box.left + (m.a * (x - t.actualBoundingBoxLeft * q) + m.e) / k, x1: box.left + (m.a * (x + t.actualBoundingBoxRight * q) + m.e) / k, y0: box.top + (m.d * (y - t.actualBoundingBoxAscent) + m.f) / k, y1: box.top + (m.d * (y + t.actualBoundingBoxDescent) + m.f) / k, px: (px * m.a) / k, alpha: al * this.globalAlpha, clip: c && [box.left + c[0] / k, box.top + c[1] / k, box.left + c[2] / k, box.top + c[3] / k] });
    }
    return fillText.call(this, s, x, y, ...r);
  };
};

const look = ([id, films]) => {
  const sc = window.__page.scenes.find(s => s.id === id), cv = sc.root.querySelector('canvas').getBoundingClientRect(), W = document.documentElement.clientWidth, H = innerHeight, bad = [], over = matchMedia('(min-width: 1000px) and (min-aspect-ratio: 9/10)').matches; // over: the picture runs on under the text
  const seen = new Set(), L = window.__labels.filter(l => { const key = l.s + Math.round(l.x0) + '/' + Math.round(l.y0), c = l.clip; if (l.alpha < 0.35 || seen.has(key) || (l.px > 90 && l.alpha < 0.6) || (c && (l.x1 < c[0] || l.x0 > c[2] || l.y1 < c[1] || l.y0 > c[3]))) return false; seen.add(key); return true; }); window.__labels.length = 0;
  for (const e of sc.root.querySelectorAll('.stage *')) { if (e.children.length || !e.textContent.trim() || e.closest('canvas,svg')) continue; let o = 1; for (let q = e; q && q !== sc.root; q = q.parentElement) o *= +getComputedStyle(q).opacity; if (o < 0.35 || getComputedStyle(e).visibility === 'hidden') continue; const rg = document.createRange(); rg.selectNodeContents(e); for (const r of rg.getClientRects()) if (r.width) L.push({ s: e.textContent.trim(), e, x0: r.left, x1: r.right, y0: r.top + r.height * 0.2, y1: r.bottom - r.height * 0.2, px: parseFloat(getComputedStyle(e).fontSize), alpha: o }); }
  const q = s => `“${s.length > 34 ? s.slice(0, 32) + '…' : s}”`, vis = L.filter(l => l.x1 > 0 && l.x0 < W && l.y1 > 0 && l.y0 < H);
  const dock = document.querySelector('.dock')?.getBoundingClientRect(), rail = document.querySelector('.rail')?.getBoundingClientRect(), track = W <= 600 && document.querySelector('.rail .track')?.getBoundingClientRect(), column = [...sc.root.querySelectorAll('.step')].filter(e => getComputedStyle(e).visibility !== 'hidden').flatMap(e => [...e.querySelectorAll('h3,p,label,button,select,input')].map(x => x.getBoundingClientRect())).filter(r => r.width && r.bottom > 0 && r.top < H);
  const hit = (l, r, p = 1) => Math.min(l.x1, r.right ?? r.x1) - Math.max(l.x0, r.left ?? r.x0) > p && Math.min(l.y1, r.bottom ?? r.y1) - Math.max(l.y0, r.top ?? r.y0) > p;
  for (let i = 0; i < vis.length; i++) { const l = vis[i], c = l.clip || [-1e9, -1e9, 1e9, 1e9];
    for (let j = i + 1; j < vis.length; j++) { const m = vis[j]; if (l.s === m.s || (l.e && l.e.parentNode === m.e?.parentNode)) continue; if (hit(l, m, 2)) bad.push(`${q(l.s)} on ${q(m.s)}`); else if (!films) { const gap = Math.max(l.x0, m.x0) - Math.min(l.x1, m.x1); if (gap < 3.5 && Math.min(l.y1, m.y1) - Math.max(l.y0, m.y0) > 3) bad.push(`${q(l.s)} touches ${q(m.s)}`); } }
    if (films) continue;
    if (l.x0 < Math.max(cv.left, c[0]) - 1 || l.x1 > Math.min(cv.right, W, c[2]) + 1 || l.y0 < Math.max(cv.top, c[1]) - 1 || l.y1 > Math.min(cv.bottom, H, c[3]) + 1) bad.push(`${q(l.s)} cut off`);
    if (dock && hit(l, dock)) bad.push(`${q(l.s)} under the buttons`); if (rail && l.x1 > rail.left + 8 && W > 600) bad.push(`${q(l.s)} under the rail`); if (track && l.x1 > track.left - 2.5) bad.push(`${q(l.s)} ${l.x1 > track.left ? 'under' : 'touches'} the rail`);
    if (over && column.some(r => hit(l, r, 2))) bad.push(`${q(l.s)} runs into the text`);
    if (l.px < (cv.width < 600 ? 12.4 : 12.9)) bad.push(`${q(l.s)} only ${l.px.toFixed(1)} px`); }
  return [...new Set(bad)]; };

/** the controls of a step, kept in the page; and what to do with them: lists of [number of the control, value] */
const knobs = ([id, s]) => {
  const el = window.__page.scenes.find(c => c.id === id).steps[s]; window.__knobs = el ? [...el.querySelectorAll('input[type=range], input[type=checkbox], select, fieldset, button')].filter(e => !e.disabled && e.offsetWidth && !e.closest('.term, .notes, details') && !(e.tagName === 'BUTTON' && e.getAttribute('aria-expanded'))) : [];
  return window.__knobs.map(e => ({ kind: e.type === 'range' ? 'range' : e.type === 'checkbox' ? 'switch' : e.tagName === 'BUTTON' ? 'button' : 'one of', min: +e.min, max: +e.max, value: +e.value, n: e.tagName === 'SELECT' ? e.options.length : e.querySelectorAll('input[type=radio]').length, name: (e.closest('.ctl')?.querySelector('label span, .lab, label') || e).textContent.trim().slice(0, 24) || e.getAttribute('aria-label') }));
};
const use = run => { for (const [k, v] of run) { const e = window.__knobs[k], say = t => e.dispatchEvent(new Event(t, { bubbles: true })); if (!e.isConnected || e.disabled) continue; if (e.type === 'range') { e.value = v; say('input'); } else if (e.tagName === 'SELECT') { e.selectedIndex = v; say('change'); } else if (e.tagName === 'FIELDSET') e.querySelectorAll('input[type=radio]')[v]?.click(); else e.click(); } };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const plan = K => { const runs = [], at = (c, u) => (c.kind === 'range' ? c.min + u * (c.max - c.min) : Math.min(c.n - 1, Math.floor(u * c.n)));
  K.forEach((c, k) => { if (c.kind === 'range') { for (let j = 0; j <= 11; j++) runs.push([[k, at(c, j / 11)]]); runs.push([[k, c.value]]); } else if (c.kind === 'one of') { const m = Math.min(c.n, 14); for (let j = 0; j < m; j++) runs.push([[k, at(c, (j + 0.5) / m)]]); } else for (let j = 0; j < (c.kind === 'switch' ? 2 : 3); j++) runs.push([[k, 0]]); });
  if (K.length > 1) for (let j = 0; j < (+opt.sweep || 14); j++) runs.push(K.map((c, k) => [k, c.kind === 'range' || c.kind === 'one of' ? at(c, rnd()) : 0]).filter(([k]) => /range|one of/.test(K[k].kind) || rnd() < 0.3)); return runs; };

const jobs = ids.flatMap(id => sizes.flatMap(size => String(opt.you || '-').split(';').map(who => [id, size, who]))); let at = 0;
await Promise.all([0, 1, 2].map(async () => { while (at < jobs.length) {
  const [id, size, who] = jobs[at++], where = size + (who === '-' ? '' : ' ' + who), [width, height] = SIZES[size] || size.split('x').map(Number), c = await browser.newContext({ viewport: { width, height }, hasTouch: width < 600 }), p = await c.newPage(), note = key => { if (!found.has(key)) found.set(key, []); if (!found.get(key).includes(where)) found.get(key).push(where); };
  p.on('pageerror', e => note(`${id}: PAGE ERROR ${e.message}`)); await p.addInitScript(spy); if (who !== '-') { const [b, k] = who.split(','); await p.addInitScript(([b, k]) => localStorage.setItem('lifeline.you', JSON.stringify({ born: +b, country: k || 'DEU' })), [b, k]); }
  await p.goto(`http://127.0.0.1:${srv.port}/dev.html?test=1&shell=1&ch=${id}`); await p.waitForFunction(() => window.__page, null, { timeout: 20000 }); await p.evaluate(() => window.__page.ready());
  const n = await p.evaluate(id => { const s = window.__page.scenes.find(s => s.id === id); return s.state === 'failed' ? 0 : s.steps.length || 1; }, id), adv = ms => p.evaluate(ms => { window.__page.advance(ms - 500, 60); window.__page.advance(500); }, ms);
  const see = async films => { await p.evaluate(() => { window.__labels.length = 0; window.__listen = true; for (const s of window.__page.scenes) s.dirty = true; window.__page.advance(16); window.__listen = false; }); return p.evaluate(look, [id, films]); }; // 16 ms: one picture
  if (!n) { note(`${id}: the chapter did not start`); await c.close(); continue; }
  for (let s = 0; s < n; s++) { if (opt.step != null && +opt.step !== s) continue;
    if (opt.films) for (const from of [s - 1, s + 1]) { if (from < 0 || from >= n) continue; // the way in: every eighth of a second
      await p.evaluate(([id, s]) => window.__page.goto(id, s), [id, from]); await adv(14000); await p.evaluate(([id, s]) => window.__page.goto(id, s), [id, s]); const met = new Map();
      for (let t = 0; t < 3600; t += 120) { await p.evaluate(() => window.__page.advance(104)); for (const m of await see(true)) { const k = m.replace(/\d[\d,.]*/g, '#'); met.set(k, [...(met.get(k) || []), t + 120]); } }
      for (const [m, t] of met) if (t.length > 1) note(`${id} step ${s}, ${from < s ? 'coming in' : 'coming back'}: ${m} from ${t[0]} to ${t.at(-1)} ms`); }
    await p.evaluate(([id, s]) => window.__page.goto(id, s), [id, s]); if (opt.eval) { await p.evaluate(opt.eval); await p.waitForTimeout(400); } await adv(ms);
    const rest = await see(); for (const m of rest) note(`${id} step ${s}: ${m}`);
    const long = await p.evaluate(([id, s]) => { const e = window.__page.scenes.find(c => c.id === id).steps[s]; return e && !e.matches(':last-child') ? Math.max(0, e.offsetHeight - innerHeight * 1.3) : 0; }, [id, s]);
    if (long) for (let j = 1; j <= 10; j++) { await p.evaluate(y => { scrollBy(0, y); window.__page.advance(700); }, long / 10); for (const m of await see()) note(`${id} step ${s}, ${j * 10}% down: ${m}`); }
    if (long || !opt.sweep) continue;
    const K = await p.evaluate(knobs, [id, s]), mute = t => t.replace(/\d[\d,.]*/g, '#'), known = new Set(rest.map(mute));
    for (const run of plan(K)) { await p.evaluate(use, run); if (run.some(([k]) => K[k].n > 20 || K[k].kind === 'button')) await p.waitForTimeout(250); await adv(1800); for (const m of await see()) if (!known.has(mute(m))) { known.add(mute(m)); note(`${id} step ${s}: ${m}   when ${run.map(([k, v]) => `${K[k].name}${K[k].kind === 'range' || K[k].kind === 'one of' ? ' = ' + +v.toFixed(2) : ''}`).join(', ')}`); } } }
  await c.close(); } }));
await browser.close(); srv.close();
for (const [k, v] of [...found].sort(([x], [y]) => x.localeCompare(y, 'en', { numeric: true }))) console.log(`${k}   [${v.join(' ')}]`);
console.log(found.size ? `${found.size} remark(s)` : 'no remarks');
