// Uses the whole built page the way a reader does, with real keys, wheel, mouse and finger: node tools/reader.mjs [--size desktop,phone]
//   the arrow keys, the dialog "Add yourself", the contents, the address, a chapter from end to end, a slider, a control beside the picture of the step before, a country picker, also with
//   a lost connection, the card of a word, a link and the way back, a link into a new tab, the notes, a wide formula with the keyboard alone, a reload in the middle of a chapter, and another day
// check.mjs looks at the chapters one by one; this one looks at what lies between them. Exit code 1 if anything is wrong.
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import { join } from 'node:path';
import { serve, SIZES } from './serve.mjs';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const k = process.argv.indexOf('--size'), sizes = (k > 0 ? process.argv[k + 1] : 'desktop,phone').split(','), srv = await serve(), browser = await pw.chromium.launch(); let wrong = 0;

async function read(size) {
  const [w, h] = SIZES[size], touch = w < 600 || h < 500, page = await (await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch })).newPage(), errors = [], T = page.waitForTimeout.bind(page);
  const say = (ok, what) => { if (!ok) wrong++; console.log(`${size.padEnd(8)} ${ok ? '  ' : '✗ '} ${what}`); }, y = () => page.evaluate(() => Math.round(scrollY)), press = css => { const l = page.locator(css).first(); return touch ? l.tap({ timeout: 4000 }) : l.click({ timeout: 4000 }); };
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text())); page.on('response', r => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  const picture = id => page.evaluate(id => { const c = document.querySelector(`#${id} canvas`), k = document.createElement('canvas'), g = k.getContext('2d'); k.width = k.height = 64; if (c?.width) g.drawImage(c, 0, 0, 64, 64); return g.getImageData(0, 0, 64, 64).data.reduce((a, b) => (a * 31 + b) % 1000003, 7); }, id);
  const show = (css, block = 'center') => page.evaluate(([css, block]) => document.querySelector(css).scrollIntoView({ block, behavior: 'instant' }), [css, block]);

  await page.goto(`http://127.0.0.1:${srv.port}/index.html`); await T(1200);
  for (let i = 0; i < 5; i++) { await page.keyboard.press('ArrowRight'); await T(700); } const far = await y(); await page.keyboard.press('ArrowLeft'); await T(700); say(far > h && (await y()) < far, `arrow keys: forward to ${far} px, back to ${await y()}`);

  await page.evaluate(() => scrollBy({ top: -120, behavior: 'instant' })); await T(500); await press('#you-pill'); await page.keyboard.type('1962'); await page.selectOption('#you-country', 'SWE'); await press('dialog .btn'); await T(300);
  say((await page.locator('dialog').count()) === 0 && (await page.locator('#you-pill').textContent()) === 'Born 1962', 'the reader has added their own line');

  await press('#contents-open'); await T(300); await press('.toc a[href="#tempo"]'); await T(1800); const top = await page.evaluate(() => Math.round(document.querySelector('#tempo .ch-head').getBoundingClientRect().top));
  say(Math.abs(top) < 40 && !(await page.evaluate(() => document.querySelector('.toc').classList.contains('open'))), `contents: the head of the chapter stands at ${top} px`);

  const steps = await page.locator('#tempo .step').count(), seen = new Map(); await page.mouse.move(w / 2, h / 2);
  for (let i = 0; i < 80 && seen.size < steps; i++) { await page.mouse.wheel(0, h * 0.4); await T(140); const on = await page.evaluate(() => [...document.querySelectorAll('#tempo .step')].findIndex(s => s.classList.contains('on'))); if (on >= 0 && !seen.has(on)) { await T(500); seen.set(on, await picture('tempo')); } }
  say(seen.size === steps && new Set(seen.values()).size === steps, `wheel: ${seen.size} of ${steps} steps, ${new Set(seen.values()).size} different pictures`);

  const range = page.locator('#tempo .step:last-of-type input[type=range]').first(), value = () => range.evaluate(i => i.closest('.ctl').querySelector('output').textContent); await range.evaluate(i => i.scrollIntoView({ block: 'center', behavior: 'instant' })); await T(1200);
  const v0 = await value(); await range.focus(); for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft'); const v1 = await value(), box = await range.boundingBox(); await page.mouse.click(box.x + box.width * 0.85, box.y + box.height / 2); const v2 = await value(); say(new Set([v0, v1, v2]).size === 3, `slider: ${v0}, by key ${v1}, by mouse ${v2}`);

  const hashAt = async css => { await show(css, 'start'); await T(700); await show(css, 'start'); await T(300); return page.evaluate(() => location.hash); }, on = id => page.evaluate(id => [...document.querySelectorAll(`#${id} .step`)].findIndex(s => s.classList.contains('on')), id);
  const poster = await hashAt('#age .part-card'), plain = await hashAt('#headlines .press'); say(poster === '#age' && plain === '#headlines', `address: ${poster} on the poster of a part, ${plain} in the chapter without a picture`);
  if (w >= 1000) { // beside the picture of one step the controls of the next one are in sight
    await show('#unknown', 'start'); await page.waitForSelector('#unknown .step:nth-of-type(5) input', { state: 'attached' }); await T(900); const slide = () => page.evaluate(() => { const s = [...document.querySelectorAll('#unknown .step')].find(e => e.querySelector('input[type=range]')), i = s.querySelector('input'); scrollBy({ top: i.getBoundingClientRect().top - innerHeight * 0.8, behavior: 'instant' }); return [...document.querySelectorAll('#unknown .step')].indexOf(s); });
    await slide(); await T(900); const its = await slide(); await T(900); const was = await on('unknown'), b = await page.locator('#unknown .step input[type=range]').first().boundingBox(); await page.mouse.click(b.x + b.width * 0.8, b.y + b.height / 2); await T(500); const now = await on('unknown'); await page.mouse.wheel(0, -h * 0.3); await T(700);
    say(was === its - 1 && now === its && (await on('unknown')) < its, `a slider of step ${its} beside the picture of step ${was}: after the click the stage shows step ${now}, after turning back step ${await on('unknown')}`);
  }

  await show('#pyramid', 'start'); await page.waitForSelector('#pyramid select', { state: 'attached' }); await T(600); await show('#pyramid select'); await T(2200); // the controls come with the drawing
  const p0 = await picture('pyramid'); await page.locator('#pyramid select').first().selectOption('NGA'); await T(2200); say(p0 !== (await picture('pyramid')), 'picker: another country, another picture');
  const lost = r => r.abort('internetdisconnected'), pick = page.locator('#pyramid select').first(), missed = () => page.locator('#pyramid .missed').count(), n0 = errors.length; await page.route('**/data/c/FRA.json', lost); await pick.selectOption('FRA'); await T(4200); const back = [await pick.inputValue(), await missed()]; await page.unroute('**/data/c/FRA.json', lost); errors.length = n0; await pick.selectOption('FRA'); await T(1500);
  say(back.join() === 'NGA,1' && (await pick.inputValue()) === 'FRA' && !(await missed()), `lost connection: the picker goes back to ${back[0]} with ${back[1]} line about it, and at the second try to ${await pick.inputValue()} with ${await missed()}`);

  await show('#pyramid .step a.term'); await T(1200); const y0 = await y(); await press('#pyramid .step a.term'); await T(500); const card = await page.locator('.word-pop').boundingBox().catch(() => null);
  say(card && card.y >= 0 && card.y + card.height <= h && Math.abs((await y()) - y0) < 3, `the card of a word opens on the spot; the page moved by ${(await y()) - y0} px`); await page.keyboard.press('Escape'); await T(200); say((await page.locator('.word-pop').count()) === 0 && Math.abs((await y()) - y0) < 3, 'and closes with Escape');

  await press('#pyramid .step a.term'); await T(300); const link = page.locator('.word-pop > a'); if (await link.count()) { const to = await link.getAttribute('href'); await press('.word-pop > a'); await T(1800); const there = await page.evaluate(q => Math.round(document.querySelector(q).getBoundingClientRect().top), to); await page.goBack(); await T(1800); const back = (await y()) - y0; say(there > -h / 2 && there < h && Math.abs(back) < h / 2, `link to ${to}: it stands at ${there} px; the way back misses by ${back} px`); }

  const jump = page.locator('#lifetable a[href="#tempo"]').first(); if (await jump.count()) { await show('#lifetable .step:last-of-type'); await page.waitForSelector('#lifetable .controls input', { state: 'attached' }); await T(500); await jump.evaluate(a => a.scrollIntoView({ block: 'center', behavior: 'instant' })); await T(900); const y1 = await y(); await jump.click({ modifiers: ['Control'] }); await T(700); say(Math.abs((await y()) - y1) < 3, `a link opened in a new tab leaves this one where it is (${(await y()) - y1} px)`); for (const p of page.context().pages()) if (p !== page) await p.close(); }

  await show('#gompertz details summary'); await T(1500); await show('#gompertz details summary'); await press('#gompertz details summary'); say(await page.evaluate(() => document.querySelector('#gompertz details').open), 'the notes open');
  await page.evaluate(() => { const d = document.querySelector('#unfolding details.maths'); d.scrollIntoView(); d.querySelector('summary').focus({ preventScroll: true }); }); await T(900); await page.keyboard.press('Enter'); await T(500); await page.keyboard.press('Tab'); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight'); await T(500);
  const wide1 = await page.evaluate(() => { const m = document.querySelector('#unfolding details.maths math'); return { wide: m.scrollWidth - m.clientWidth, focus: document.activeElement === m, by: Math.round(m.scrollLeft), top: Math.round(m.getBoundingClientRect().top) }; }); say(wide1.wide < 2 || (wide1.focus && wide1.by > 20 && wide1.top > 0 && wide1.top < h), `a formula ${wide1.wide} px wider than its place: ${wide1.wide < 2 ? 'nothing to scroll' : `reached with Tab, moved ${wide1.by} px with the arrow keys`}`);
  const line = p => p.evaluate(() => { const s = [...document.querySelectorAll('.step')].filter(e => e.getBoundingClientRect().top < innerHeight * 0.5).pop(); return [s.closest('section').id, Math.round(s.getBoundingClientRect().top)]; }), near = (a, b) => a[0] === b[0] && Math.abs(a[1] - b[1]) < 5;
  await page.evaluate(() => document.querySelector('.toc a[href="#frailty"]').click()); await T(1200); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, h * 0.4); await T(140); } await T(800); const at = await line(page), hash = await page.evaluate(() => location.hash);
  await page.reload(); await T(2200); const again = await line(page); say(near(at, again) && hash === '#frailty', `reload: ${at.join(' ')} before, ${again.join(' ')} after, address ${hash}`); await page.close();
  const day = await page.context().newPage(); await day.goto(`http://127.0.0.1:${srv.port}/index.html`); await day.waitForTimeout(1500); await day.locator('.go-on').locator('visible=true').first().click({ timeout: 4000 }).catch(() => {}); await day.waitForTimeout(2000); const later = await line(day); say(near(at, later), `another day: the first screen leads back to ${later.join(' ')}`);
  const wide = await day.evaluate(() => document.documentElement.scrollWidth - innerWidth); say(wide <= 0, `nothing is wider than the window (${wide} px)`); say(!errors.length, errors.length ? `errors: ${[...new Set(errors)].slice(0, 6).join(' | ')}` : 'no errors'); await day.context().close();
}
const done = await Promise.allSettled(sizes.map(read)); for (const d of done) if (d.status === 'rejected') { wrong++; console.log('✗ ', String(d.reason.message).split('\n').slice(0, 3).join(' ')); }
await browser.close(); srv.close(); console.log(wrong ? `${wrong} problem(s)` : 'no problems found'); process.exit(wrong ? 1 : 0);
