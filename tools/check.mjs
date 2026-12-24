// Checks the whole built page: node tools/check.mjs [--size desktop,phone] [--only pyramid,flows] [--quick]
// or one chapter on the workbench, without building: node tools/check.mjs --ch pyramid
//   1. text rules (dashes, exclamation marks, unexplained leftovers), links, ids, labels, alternative texts
//   2. in the browser: every step of every scene is reached and drawn, no errors, no empty canvas, nothing wider than the screen,
//      (a remark of headless Chromium on its software renderer, 'GPU stall due to ReadPixels', is ignored)
//      every <output data-out> is filled, every control changes something without an error, also when it is used from the neighbouring step, time per frame,
//      and no kept picture (`ctx.plate()`) is out of date: the same moment painted afresh has to look the same
// Exit code 1 if anything is wrong.
import { createRequire } from 'node:module'; import { readFileSync, readdirSync, existsSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { fileURLToPath } from 'node:url'; import { execSync } from 'node:child_process';
import { serve, SIZES } from './serve.mjs';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const a = process.argv.slice(2), opt = {}; for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true;
const sizes = String(opt.size || 'desktop,phone').split(','), only = (opt.ch || opt.only) && String(opt.ch || opt.only).split(','), bad = [], note = [];

// ---------------------------------------------------------------- the text
for (const f of readdirSync(join(ROOT, 'src/chapters')).filter(f => f.endsWith('.html')).concat(['../index.html', '../back.html'].filter(f => existsSync(join(ROOT, 'src/chapters', f))))) {
  const id = f.replace(/.*\/|\.html/g, ''); if (only && !only.includes(id)) continue;
  const html = readFileSync(join(ROOT, 'src/chapters', f), 'utf8'), prose = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|math)[\s\S]*?<\/\1>/g, ' '), plain = prose.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
  const rule = (re, why, where = plain) => { for (const m of where.matchAll(re)) bad.push(`${id}: ${why}: "${where.slice(Math.max(0, m.index - 30), m.index + 40).replace(/\s+/g, ' ').trim()}"`); };
  rule(/—|&mdash;/g, 'em dash'); rule(/[a-z”)]!/g, 'exclamation mark'); rule(/\b(imagine|let’s|let's|delve|fascinating|crucial|simply put)\b/gi, 'word to avoid'); rule(/[a-z]'[a-z]/g, 'straight apostrophe'); rule(/\s"\w|\w"\s/g, 'straight quotation mark'); rule(/\b(TODO|TBD|XXX|lorem)\b/g, 'leftover');
  rule(/\b(color|behavior|center|labor|neighbor|analyz\w+|aging)\b/g, 'American spelling', prose.replace(/<details class="sources">[\s\S]*?<\/details>/g, ' ').replace(/<[^>]+>/g, ' '));
  if (/<section class="chapter[^>]* data-ch=/.test(html)) { for (const [re, why] of [[/data-toc=/, 'no data-toc'], [/<canvas[^>]*aria-label="[^"]{20,}"/, 'canvas without a proper aria-label'], [/class="keep"/, 'no sentence to remember'], [/class="sources"/, 'no sources']]) if (!re.test(html)) bad.push(`${id}: ${why}`); const words = plain.split(/\s+/).length; note.push(`${id} ${words} words`); }
}

// ---------------------------------------------------------------- the page
const srv = await serve(), browser = await pw.chromium.launch(), perf = {};
await Promise.all(sizes.map(async size => {
  const [width, height] = SIZES[size] || size.split('x').map(Number), c = await browser.newContext({ viewport: { width, height }, hasTouch: width < 600 }), p = await c.newPage(), raw = p.evaluate.bind(p); let where = 'start';
  p.evaluate = (...x) => raw(...x).catch(e => { bad.push(`[${size}] ${where}: ${e.message.split('\n').slice(0, 2).join(' ')}`); });
  p.on('pageerror', e => bad.push(`[${size}] ${where}: ${e.message}`)); p.on('console', m => ['error', 'warning'].includes(m.type()) && !/GPU stall due to ReadPixels/.test(m.text()) && bad.push(`[${size}] ${where}: ${m.type()} ${m.text().split('\n').slice(0, 2).join(' ')}`)); p.on('requestfailed', r => bad.push(`[${size}] request failed ${r.url()}`)); p.on('response', r => r.status() >= 400 && bad.push(`[${size}] ${r.status()} ${r.url()}`));
  await p.goto(`http://127.0.0.1:${srv.port}/${opt.ch ? `dev.html?test=1&ch=${opt.ch}` : 'index.html?test=1'}`); await p.waitForFunction(() => window.__page, null, { timeout: 20000 }); await p.evaluate(() => window.__page.ready());
  for (const m of await p.evaluate(() => { const r = [], seen = new Set(); for (const e of document.querySelectorAll('[id]')) { if (seen.has(e.id)) r.push('id twice: ' + e.id); seen.add(e.id); } for (const e of document.querySelectorAll('a[href^="#"]')) if (!document.getElementById(decodeURIComponent(e.getAttribute('href').slice(1)))) r.push('dead link ' + e.getAttribute('href')); return r; })) bad.push(m);
  await p.evaluate(() => { window.__kept = id => { // the difference, or nothing
    const s = window.__page.scenes.find(s => s.id === id); if (!s._plates.length || !s.canvas.width) return ''; const copy = document.createElement('canvas'), w = copy.width = s.canvas.width, h = copy.height = s.canvas.height, q = copy.getContext('2d', { willReadFrequently: true }), paint = () => { s._call('frame', 0, s.now); q.clearRect(0, 0, w, h); q.drawImage(s.canvas, 0, 0); return q.getImageData(0, 0, w, h).data; };
    const far = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 4; k++) if (Math.abs(k < 3 ? a[i + k] * a[i + 3] - b[i + k] * b[i + 3] : 255 * (a[i + 3] - b[i + 3])) > 12 * 255) { n++; break; } return n; }, a = paint(), b = paint(), usual = far(a, b); s._wipe(); const now = far(b, paint()); return now > usual ? `a kept picture is out of date (${now} pixels, usually ${usual})` : ''; }; });
  const scenes = await p.evaluate(() => window.__page.scenes.map(s => ({ id: s.id, n: s.steps.length || 1 })));
  for (const { id, n } of scenes) {
    if (only && !only.includes(id)) continue;
    for (let s = 0; s < n; s++) {
      where = `${id} step ${s}`; const info = await p.evaluate(([id, s]) => window.__page.goto(id, s), [id, s]); if (info?.state !== 'ready') { bad.push(`[${size}] ${where}: scene is ${info?.state}`); continue; }
      for (const ms of opt.quick ? [600] : [300, 900, 1400]) { const m = await p.evaluate(([id, ms]) => { window.__page.advance(ms); return window.__kept(id); }, [id, ms]); if (m) bad.push(`[${size}] ${where}: ${m}`); }
      const r = await p.evaluate(id => { const root = window.__page.scenes.find(s => s.id === id).root, c = root.querySelector('canvas'), out = []; if (c) { let blank = true; if (c.getContext('2d')) { const k = document.createElement('canvas'); k.width = k.height = 300; const g = k.getContext('2d'); g.drawImage(c, 0, 0, 300, 300); const d = g.getImageData(0, 0, 300, 300).data; /* (a smaller copy loses thin lines) */ for (let i = 3; i < d.length; i += 4) if (d[i] > 8) { blank = false; break; } } else blank = false; if (blank) out.push('empty canvas'); }
        for (const o of root.querySelectorAll('[data-out]')) if (!o.textContent.trim() || /NaN|undefined|Infinity/.test(o.textContent)) out.push(`output ${o.dataset.out} is "${o.textContent}"`);
        const w = document.documentElement; if (w.scrollWidth > w.clientWidth + 1) out.push(`page is wider than the screen: ${w.scrollWidth} > ${w.clientWidth}`); return out; }, id);
      for (const m of r || []) bad.push(`[${size}] ${where}: ${m}`);
    }
    // every control once
    where = `${id} controls`;
    const k = await p.evaluate(async id => { const root = window.__page.scenes.find(s => s.id === id).root, els = [...root.querySelectorAll('.controls input, .controls select, .controls button')], old = [], look = e => { const m = window.__kept(id); if (m) old.push(`after ${e.getAttribute('aria-label') || e.textContent.trim() || e.type} ${e.value}: ${m}`); }; let k = 0;
      for (const e of els) { if (e.disabled) continue; k++; if (e.type === 'range') for (const v of [e.min, e.max, String((+e.min + +e.max) / 2)]) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); await window.__page.advance(300); look(e); } else if (e.tagName === 'SELECT') { for (const o of [e.options[e.options.length - 1], e.options[Math.floor(e.options.length / 3)]]) { e.value = o.value; e.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 120)); await window.__page.advance(500); look(e); } } else if (e.type === 'radio' || e.type === 'checkbox' || e.tagName === 'BUTTON') { e.click(); await window.__page.advance(400); look(e); } }
      const unnamed = els.filter(e => !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.textContent.trim()).length; return { k, unnamed, old }; }, id);
    for (const m of k?.old || []) bad.push(`[${size}] ${id} ${m}`);
    if (k?.unnamed) bad.push(`[${size}] ${id}: ${k.unnamed} control(s) without a name`);
    // a control in sight beside the picture of a neighbouring step: its own step has to take the stage, and what the reader has chosen has to stay
    where = `${id} controls of a neighbour`;
    for (const m of (await p.evaluate(async id => { const S = window.__page.scenes.find(s => s.id === id), lost = []; await new Promise(r => setTimeout(r, 500)); // (what the buttons above have asked for has to arrive first)
      for (const [j, el] of S.steps.entries()) for (const i of [j - 1, j + 1]) if (S.steps[i]) for (const e of el.querySelectorAll('.controls input, .controls select')) {
        await window.__page.goto(id, i); await window.__page.advance(700); if (e.disabled) continue; let want;
        if (e.type === 'range') { e.value = +e.min + 0.3 * (e.max - e.min); want = e.value; e.dispatchEvent(new Event('input', { bubbles: true })); }
        else if (e.tagName === 'SELECT') { want = e.value = e.options[Math.floor(e.options.length / 4)].value; e.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 150)); }
        else { want = e.type === 'radio' || !e.checked; e.click(); }
        const got = e.type === 'radio' || e.type === 'checkbox' ? e.checked : e.value; if (S.step !== j || got !== want) lost.push(`${e.labels[0]?.textContent.trim().slice(0, 30)} (step ${j}, used from step ${i}): ${got} instead of ${want}, step ${S.step} on the stage`); if (e.type === 'checkbox') e.click(); // (a switch may limit the sliders)
      }
      return lost; }, id)) || []) bad.push(`[${size}] ${id} ${m}`);
  }
  for (const s of (await p.evaluate(() => window.__page.perf())) || []) (perf[s.id] ??= {})[size] = [s.avg, s.max]; for (const e of (await p.evaluate(() => window.__page.errors())) || []) bad.push(`[${size}] ${e}`);
  await c.close();
}));
await browser.close(); srv.close();
console.log('JavaScript per frame in ms, [average, worst]:'); for (const [id, r] of Object.entries(perf)) { const slow = Object.values(r).some(([m]) => m > 6); if (slow || !opt.quick) console.log(`  ${id.padEnd(18)} ${JSON.stringify(r)}${slow ? '   SLOW' : ''}`); }
console.log(note.join(', ')); console.log(bad.length ? `\n${bad.length} problem(s)\n` + bad.map(b => '  ' + b).join('\n') : '\nno problems found'); process.exitCode = bad.length ? 1 : 0;
