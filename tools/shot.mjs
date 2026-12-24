// Photograph chapters, including their motion. The page clock is frozen and stepped by hand, so results are repeatable.
//   node tools/shot.mjs pyramid                               all steps, 1.8 s after each begins, desktop
//   node tools/shot.mjs pyramid --step 2 --film 0,200,400,800,1600   a filmstrip of one transition
//   node tools/shot.mjs pyramid --step all --size desktop,pane,phone
//   node tools/shot.mjs pyramid --step last --eval "document.getElementById('pyramid-year').value=2060; document.getElementById('pyramid-year').dispatchEvent(new Event('input'))"
//   options: --out file.png  --page index (use the built page)  --still (reduced motion)  --you 1985,DEU  --hover x,y (stage px)  --drag x0,y0,x1,y1  --scale 2  --head (include the chapter head)  --below (enter each step from the one after it, scrolling up)  --full (text below the steps)
import { createRequire } from 'node:module'; import { mkdirSync, writeFileSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { tmpdir } from 'node:os'; import { execSync } from 'node:child_process';
import { serve } from './serve.mjs';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const SIZES = { desktop: [1440, 900], laptop: [1280, 720], short: [1185, 640], wide: [1920, 1080], pane: [720, 900], phone: [390, 844], small: [360, 640], side: [844, 390] };
const a = process.argv.slice(2), opt = {}, pos = []; for (let i = 0; i < a.length; i++) a[i].startsWith('--') ? (opt[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true) : pos.push(a[i]);
const ch = pos[0] || 'line', film = String(opt.film || '1800').split(',').map(Number), sizes = String(opt.size || 'desktop').split(',');
const out = opt.out || join(tmpdir(), `shot-${ch}.png`); mkdirSync(dirname(out), { recursive: true });
const srv = await serve(), browser = await pw.chromium.launch(); const shots = [], log = [];
await Promise.all(sizes.map(async size => {
  const [width, height] = SIZES[size] || size.split('x').map(Number);
  const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: +opt.scale || 1, reducedMotion: opt.still ? 'reduce' : 'no-preference', hasTouch: width < 600 });
  const p = await c.newPage(); p.on('pageerror', e => log.push(`[${size}] PAGE ERROR ${e.message}\n${(e.stack || '').split('\n').slice(1, 4).join('\n')}`)); p.on('console', m => ['error', 'warning'].includes(m.type()) && log.push(`[${size}] ${m.type()}: ${m.text()}`)); p.on('requestfailed', r => log.push(`[${size}] request failed ${r.url()}`));
  if (opt.you) { const [b, k] = String(opt.you).split(','); await p.addInitScript(([b, k]) => localStorage.setItem('lifeline.you', JSON.stringify({ born: +b, country: k || 'DEU' })), [b, k]); }
  await p.goto(`http://127.0.0.1:${srv.port}/${opt.page === 'index' ? 'index.html?test=1' : `dev.html?test=1&ch=${ch}${opt.shell ? '&shell=1' : ''}`}`);
  await p.waitForFunction(() => window.__page, null, { timeout: 15000 }).catch(() => log.push(`[${size}] page did not start`)); await p.evaluate(() => window.__page.ready());
  const id = ch.split(',').pop(), n = await p.evaluate(id => window.__page.scenes.find(s => s.id === id)?.steps.length || 1, id);
  const want = !opt.step || opt.step === 'all' ? [...Array(n).keys()] : String(opt.step).split(',').map(s => (s === 'last' ? n - 1 : +s));
  if (opt.head) want.unshift(-1);
  let was = null; // every step is entered from its neighbour, as a reader would: from above, or from below with --below
  for (const s of want) {
    const from = opt.below ? s + 1 : s - 1; if (s >= 0 && was !== from && from >= 0 && from < n) { await p.evaluate(([id, s]) => window.__page.goto(id, s), [id, from]); await p.evaluate(() => window.__page.advance(2500)); } was = s;
    const info = await p.evaluate(([id, s]) => window.__page.goto(id, s), [id, s]); if (info.state !== 'ready') log.push(`[${size}] step ${s}: scene is ${info.state}`);
    if (opt.eval) await p.evaluate(opt.eval);
    let t = 0;
    for (const f of film) { await p.evaluate(ms => window.__page.advance(ms), f - t); t = f;
      if (opt.hover) { const [x, y] = opt.hover.split(',').map(Number); await p.mouse.move(x, y); await p.evaluate(() => window.__page.advance(400)); }
      if (opt.drag) { const [x0, y0, x1, y1] = opt.drag.split(',').map(Number); await p.mouse.move(x0, y0); await p.mouse.down(); for (let i = 1; i <= 12; i++) { await p.mouse.move(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12); await p.evaluate(() => window.__page.advance(33)); } await p.mouse.up(); await p.evaluate(() => window.__page.advance(700)); }
      shots.push({ label: `${ch} · ${size} · step ${s} · ${f} ms`, width, height, size, png: (await p.screenshot()).toString('base64') }); }
  }
  if (opt.full) { await p.evaluate(id => window.__page.scenes.find(s => s.id === id).root.querySelector('.ch-foot')?.scrollIntoView(), id); await p.evaluate(() => window.__page.advance(100)); shots.push({ label: `${ch} · ${size} · foot`, width, height, size, png: (await p.screenshot()).toString('base64') }); }
  const over = await p.evaluate(() => { const w = document.documentElement.clientWidth; return { sw: document.documentElement.scrollWidth, w, who: [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > w + 2 && !e.closest('.scroll,.eq,svg,.toc,.over,math'); }).slice(0, 4).map(e => e.tagName + '.' + e.className) }; });
  if (over.sw > over.w + 1) log.push(`[${size}] page is wider than the screen (${over.sw} > ${over.w}): ${over.who.join(', ')}`);
  log.push(`[${size}] js per frame: ${JSON.stringify(await p.evaluate(() => window.__page.perf()))}`); const er = await p.evaluate(() => window.__page.errors()); if (er.length) log.push(`[${size}] SCENE ERRORS ${er.join(' | ')}`);
  await c.close();
}));
if (shots.length === 1) writeFileSync(out, Buffer.from(shots[0].png, 'base64'));
else {
  const cols = opt.cols ? +opt.cols : Math.max(1, Math.min(shots.length, shots.every(s => s.width < 800) ? 4 : shots.length > 4 ? 3 : 2)), cell = Math.floor(1900 / cols) - 10;
  const p = await browser.newPage({ viewport: { width: 1900, height: 800 } });
  await p.setContent(`<style>body{margin:0;background:#888;font:600 15px sans-serif;display:grid;grid-template-columns:repeat(${cols},${cell}px);gap:10px;padding:5px;align-items:start}figure{margin:0;background:#fff}figcaption{padding:3px 8px}img{width:100%;display:block}</style>` + shots.map(s => `<figure><figcaption>${s.label}</figcaption><img src="data:image/png;base64,${s.png}"></figure>`).join(''));
  await p.screenshot({ path: out, fullPage: true });
}
await browser.close(); srv.close(); console.log(log.join('\n')); console.log(`${shots.length} picture(s) -> ${out}`);
