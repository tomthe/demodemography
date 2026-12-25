// Assembles index.html and css/chapters.css. No dependencies: node tools/build.mjs [--only line,pyramid]   (--only leaves unfinished chapters out)
//   src/index.html              page skeleton with <!-- chapter:id --> markers
//   src/chapters/<id>.html      one <section> per chapter
//   src/back.html               what follows the last chapter; its dictionary comes from src/glossary.mjs, its list of data from data/sources/*.json
//   css/ch/<id>.css             optional styles of a chapter
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { fileURLToPath } from 'node:url'; import { glossaryHTML, linkTerms } from '../src/glossary.mjs';

if (process.argv.includes('--help') || process.argv.includes('-h')) { console.log('node tools/build.mjs [--only line,pyramid]   writes index.html and css/chapters.css'); process.exit(0); }
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => join(ROOT, ...p), read = p => readFileSync(at(p), 'utf8');
const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const word = n => (n <= 20 ? NUMBER[n] : `twenty-${NUMBER[n - 20]}`);
/** The way through for people with half an hour: chapters that also stand on their own feet, in the order of the page. */
const ROUTE = ['line', 'risk', 'pyramid', 'lifetable', 'tempo', 'migration', 'transition', 'momentum', 'you'];
/** the description of the picture also stands on its stage, where css/plain.css can print it for readers on paper and without scripts */
const described = html => html.replace(/<div class="stage">(\s*<canvas[^>]*? aria-label="([^"]*)")/g, (m, rest, says) => `<div class="stage" data-says="${says}">${rest}`);
const attr = (html, name) => (html.match(new RegExp(`${name}="([^"]*)"`)) || [])[1];

const o = process.argv.indexOf('--only'), only = o > 0 && process.argv[o + 1].split(',');
let page = read('src/index.html');
const missing = [], used = [];

// 1. chapters
const parts = []; // {id, name, p, chapters: [{id, name}]}
page = page.replace(/<section class="part (\w+) (p\d)" id="([\w-]+)" data-toc="([^"]+)">([\s\S]*?)<\/section>/g, (all, ground, p, id, name, body) => {
  const part = { id, name, p, ground, chapters: [] }; parts.push(part);
  body = body.replace(/<!-- chapter:([\w-]+) -->/g, (m, ch) => {
    const f = `src/chapters/${ch}.html`; if (!existsSync(at(f)) || (only && !only.includes(ch))) { missing.push(ch); return ''; }
    const html = read(f).trim(); if (attr(html, 'id') !== ch) throw new Error(`${f}: the section must have id="${ch}"`);
    part.chapters.push({ id: ch, name: attr(html, 'data-toc') || ch }); used.push(ch); return linkTerms(described(ROUTE.includes(ch) ? html.replace('<section ', '<section data-short ') : html), ch);
  });
  body = body.replace('<!-- build:part-list -->', `<ol>${part.chapters.map(c => `<li><a href="#${c.id}">${c.name}</a></li>`).join('')}</ol>`);
  return `<section class="part ${ground} ${p}" id="${id}" data-toc="${name}">${body}</section>`;
});

// 2. contents map, counts, the short route
const all = parts.flatMap(p => p.chapters), counted = all.filter(c => !['headlines', 'you'].includes(c.id)), route = all.filter(c => ROUTE.includes(c.id)), stops = route.length;
const item = c => `<li${route.includes(c) ? ' class="short"' : ''}><a href="#${c.id}">${c.name}</a></li>`;
route.forEach((c, i) => { if (i < stops - 1) page = page.replace(new RegExp(`(<section data-short [^>]*id="${c.id}"[\\s\\S]*?<p class="keep">[\\s\\S]*?</p>)`), (m, head) => `${head}\n    <p class="next">${i ? 'On the half-hour route the next stop is' : 'If you have only half an hour, the next stop is'} <a href="#${route[i + 1].id}">${route[i + 1].name}</a>.</p>`); });
page = page.replace('<!-- build:route -->', stops > 2 ? `<p class="route">Only half an hour? Follow the ${word(stops)} chapters with a dot. At the end of each one a link takes you to the next.</p>` : '');
page = page.replace('<!-- build:remaining -->', word(counted.length - 1));
page = page.replace('<!-- build:map -->', `<ol class="bands">\n${parts.map(p => `    <li class="${p.p}${p.ground === 'dark' ? ' late' : ''}"><a class="name" href="#${p.id}">${p.name}</a><ol>${p.chapters.map(item).join('')}</ol></li>`).join('\n')}\n  </ol>`);

// 3. back matter, preloads
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, '’').replace(/\b(\d{4})-(\d{4})\b/g, '$1 to $2').replace(/\.$/, '');
const ORDER = ['wpp', 'sweden', 'france', 'sweden-vitals', 'lives', 'cohort-fertility', 'migration'], place = id => (ORDER.indexOf(id) + 1 || 99), nice = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const sources = existsSync(at('data/sources')) ? readdirSync(at('data/sources')).filter(f => f.endsWith('.json')).map(f => ({ id: f.slice(0, -5), ...JSON.parse(read('data/sources/' + f)) })).sort((a, b) => place(a.id) - place(b.id) || a.title.localeCompare(b.title)) : [];
page = page.replace('<!-- include:back -->', () => (existsSync(at('src/back.html')) ? read('src/back.html').trim() : ''));
page = page.replace('<!-- build:glossary -->', () => glossaryHTML(ch => used.includes(ch), page));
page = page.replace('<!-- build:sources -->', () => `<ul class="srcs">\n${sources.map(s => `        <li><b>${s.url ? `<a href="${s.url}">${esc(s.title)}</a>` : esc(s.title)}</b>${esc(s.publisher)}. ${s.licence ? `Licence: ${esc(s.licence)}. ` : ''}${s.version ? `Version: ${esc(s.version.replace(/; check values:.*/, ''))}. ` : ''}${s.retrieved ? `Retrieved ${nice(s.retrieved)}.` : ''}</li>`).join('\n')}\n      </ul>`);
page = page.replace('<!-- build:preload -->', ['js/kit/app.js', 'js/kit/scene.js', 'js/kit/core.js', 'js/kit/ui.js', 'js/kit/you.js', 'js/kit/draw.js', 'js/kit/data.js', 'js/kit/index.js', 'js/kit/words.js', 'js/demog.js', 'js/chapters/line.js'].map(f => `<link rel="modulepreload" href="${f}">`).join('\n') + '\n<link rel="preload" href="data/lives.json" as="fetch" type="application/json" crossorigin>');

// 4. checks that are cheap enough to run every time
const ids = [...page.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]), dup = ids.filter((x, i) => ids.indexOf(x) !== i); if (dup.length) throw new Error('duplicate ids: ' + dup.join(', '));
const dead = [...new Set([...page.matchAll(/href="#([^"]+)"/g)].map(m => m[1]))].filter(x => !ids.includes(x)); if (dead.length) console.warn('links without a target: ' + dead.join(', '));

writeFileSync(at('index.html'), page);
const css = [...used, 'openers', 'back'].filter(c => existsSync(at('css/ch', c + '.css'))).map(c => `/* ${c} */\n${read(`css/ch/${c}.css`).trim()}`).join('\n\n');
writeFileSync(at('css/chapters.css'), '/* Generated by tools/build.mjs from css/ch/*.css. Edit those, not this file. */\n' + css + '\n');
const stray = readdirSync(at('src/chapters')).map(f => f.replace(/\.html$/, '')).filter(f => !used.includes(f) && !missing.includes(f)); if (stray.length) console.warn('chapters not in src/index.html: ' + stray.join(', '));
console.log(`index.html: ${counted.length} chapters${missing.length ? `, still missing: ${missing.join(', ')}` : ''}, ${(page.length / 1024).toFixed(0)} kB`);
