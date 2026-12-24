// Finds labels on the stage that cover each other, are cut off, too small, or hidden by the buttons and the rail.
//   node tools/labels.mjs pyramid,flows [--size desktop,laptop,short,pane,phone,small] [--ms 9000] [--you 1985,DEU] [--step 2] [--eval "…"]
// It listens to every fillText of the canvas at the end of every step. Rotated text and pale giants (years behind the picture) are ignored.
import { createRequire } from 'node:module'; import { join } from 'node:path'; import { execSync } from 'node:child_process';
import { serve } from './serve.mjs';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const SIZES = { desktop: [1440, 900], laptop: [1280, 720], short: [1185, 640], wide: [1920, 1080], pane: [720, 900], phone: [390, 844], small: [360, 640], side: [844, 390] };
const a = process.argv.slice(2), opt = {}, pos = []; for (let i = 0; i < a.length; i++) a[i].startsWith('--') ? (opt[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true) : pos.push(a[i]);
const ids = (pos[0] || 'line').split(','), sizes = String(opt.size || 'desktop,laptop,short,pane,phone,small').split(','), ms = +(opt.ms || 9000), found = new Map();
const srv = await serve(), browser = await pw.chromium.launch();

const spy = () => {
  const list = window.__labels = [], fill = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (s, x, y, ...r) {
    if (window.__listen && this.canvas.isConnected) {
      const m = this.getTransform(), t = this.measureText(s), px = parseFloat((/([\d.]+)px/.exec(this.font) || [0, 14])[1]), box = this.canvas.getBoundingClientRect(), k = this.canvas.width / box.width, al = /^(?:rgba|#)/.test(String(this.fillStyle)) ? (String(this.fillStyle).match(/,\s*([\d.]+)\)$/)?.[1] ?? 1) * 1 : 1;
      if (Math.abs(m.b) < 0.01 && Math.abs(m.c) < 0.01 && String(s).trim()) list.push({ s: String(s), x0: box.left + (m.a * (x - t.actualBoundingBoxLeft) + m.e) / k, x1: box.left + (m.a * (x + t.actualBoundingBoxRight) + m.e) / k, y0: box.top + (m.d * (y - t.actualBoundingBoxAscent) + m.f) / k, y1: box.top + (m.d * (y + t.actualBoundingBoxDescent) + m.f) / k, px: (px * m.a) / k, alpha: al * this.globalAlpha });
    }
    return fill.call(this, s, x, y, ...r);
  };
};

const look = id => {
  const sc = window.__page.scenes.find(s => s.id === id), cv = sc.root.querySelector('canvas').getBoundingClientRect(), W = document.documentElement.clientWidth, H = innerHeight, bad = [];
  const seen = new Set(), L = window.__labels.filter(l => { const key = l.s + Math.round(l.x0) + '/' + Math.round(l.y0); if (l.alpha < 0.35 || seen.has(key) || (l.px > 90 && l.alpha < 0.6)) return false; seen.add(key); return true; }); window.__labels.length = 0;
  for (const e of sc.root.querySelectorAll('.stage *, .over *')) { if (e.children.length || !e.textContent.trim() || e.closest('canvas,svg')) continue; let o = 1; for (let q = e; q && q !== sc.root; q = q.parentElement) o *= +getComputedStyle(q).opacity; if (o < 0.35 || getComputedStyle(e).visibility === 'hidden') continue; const rg = document.createRange(); rg.selectNodeContents(e); const r = rg.getBoundingClientRect(); if (r.width) L.push({ s: e.textContent.trim(), x0: r.left, x1: r.right, y0: r.top + r.height * 0.2, y1: r.bottom - r.height * 0.2, px: parseFloat(getComputedStyle(e).fontSize), alpha: o }); }
  const q = s => `“${s.length > 34 ? s.slice(0, 32) + '…' : s}”`, vis = L.filter(l => l.x1 > 0 && l.x0 < W && l.y1 > 0 && l.y0 < H);
  const dock = document.querySelector('.dock')?.getBoundingClientRect(), rail = document.querySelector('.rail')?.getBoundingClientRect(), column = [...sc.root.querySelectorAll('.step')].filter(e => getComputedStyle(e).visibility !== 'hidden').flatMap(e => [...e.querySelectorAll('h3,p,label,button,select,input')].map(x => x.getBoundingClientRect())).filter(r => r.width && r.bottom > 0 && r.top < H);
  const hit = (l, r, p = 1) => Math.min(l.x1, r.right ?? r.x1) - Math.max(l.x0, r.left ?? r.x0) > p && Math.min(l.y1, r.bottom ?? r.y1) - Math.max(l.y0, r.top ?? r.y0) > p;
  for (let i = 0; i < vis.length; i++) { const l = vis[i];
    for (let j = i + 1; j < vis.length; j++) if (hit(l, vis[j], 2) && l.s !== vis[j].s) bad.push(`${q(l.s)} on ${q(vis[j].s)}`);
    if (l.x0 < cv.left - 1 || l.x1 > Math.min(cv.right, W) + 1 || l.y0 < cv.top - 1 || l.y1 > Math.min(cv.bottom, H) + 1) bad.push(`${q(l.s)} cut off`);
    if (dock && hit(l, dock)) bad.push(`${q(l.s)} under the buttons`); if (rail && l.x1 > rail.left + 8 && W > 600) bad.push(`${q(l.s)} under the rail`);
    if (W > 900 && column.some(r => hit(l, r, 2))) bad.push(`${q(l.s)} runs into the text`);
    if (l.px < (W < 600 || (W < 1000 && H <= 620) ? 12.4 : 12.9)) bad.push(`${q(l.s)} only ${l.px.toFixed(1)} px`); }
  return [...new Set(bad)]; };

const jobs = ids.flatMap(id => sizes.map(size => [id, size])); let at = 0;
await Promise.all([0, 1, 2].map(async () => { while (at < jobs.length) {
  const [id, size] = jobs[at++], [width, height] = SIZES[size] || size.split('x').map(Number), c = await browser.newContext({ viewport: { width, height }, hasTouch: width < 600 }), p = await c.newPage();
  await p.addInitScript(spy); if (opt.you) { const [b, k] = String(opt.you).split(','); await p.addInitScript(([b, k]) => localStorage.setItem('lifeline.you', JSON.stringify({ born: +b, country: k || 'DEU' })), [b, k]); }
  await p.goto(`http://127.0.0.1:${srv.port}/dev.html?test=1&shell=1&ch=${id}`); await p.waitForFunction(() => window.__page, null, { timeout: 20000 }); await p.evaluate(() => window.__page.ready());
  const n = await p.evaluate(id => { const s = window.__page.scenes.find(s => s.id === id); return s.state === 'failed' ? 0 : s.steps.length || 1; }, id);
  if (!n) { found.set(`${id}: the chapter did not start`, [size]); await c.close(); continue; }
  for (let s = 0; s < n; s++) { if (opt.step != null && +opt.step !== s) continue;
    await p.evaluate(([id, s]) => window.__page.goto(id, s), [id, s]); if (opt.eval) { await p.evaluate(opt.eval); await p.waitForTimeout(400); } await p.evaluate(ms => { window.__page.advance(ms - 500, 60); window.__page.advance(500); }, ms);
    await p.evaluate(() => { window.__labels.length = 0; window.__listen = true; for (const s of window.__page.scenes) s.dirty = true; }); await p.evaluate(() => window.__page.advance(17)); await p.evaluate(() => { window.__listen = false; });
    for (const m of await p.evaluate(look, id)) { const key = `${id} step ${s}: ${m}`; if (!found.has(key)) found.set(key, []); found.get(key).push(size); } }
  await c.close(); } }));
await browser.close(); srv.close();
for (const [k, v] of [...found].sort(([x], [y]) => x.localeCompare(y, 'en', { numeric: true }))) console.log(`${k}   [${v.join(' ')}]`);
console.log(found.size ? `${found.size} remark(s)` : 'no remarks');
