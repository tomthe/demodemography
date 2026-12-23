// Makes preview.png (1200 x 630), the picture that appears when somebody shares the page: node tools/preview.mjs
import { createRequire } from 'node:module'; import { join, dirname } from 'node:path'; import { fileURLToPath } from 'node:url'; import { execSync } from 'node:child_process'; import { serve } from './serve.mjs';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }
const srv = await serve(), browser = await pw.chromium.launch(), page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(`http://127.0.0.1:${srv.port}/index.html?test=1`); await page.waitForFunction(() => window.__page); await page.evaluate(() => window.__page.ready());
await page.addStyleTag({ content: '.dock, .rail, .hero-you { display: none !important }' }); await page.evaluate(() => window.__page.advance(9000));
await page.screenshot({ path: process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'preview.png') }); await browser.close(); srv.close();
