// The finale. The diagram of chapter 1 once more, then a zoom out to everybody who was ever born, back in, and a sunrise.
// One line, or one point, is ten million people. The zoom hangs on the scrollbar: z = 0 is chapter 1's view of 150 years, z = 1 shows 192,000 years.

import { clamp, lerp, ease, smooth, follow, fmt, mix, text, font, line, dot, ageGradient, ageLUT, h, data, demog, TODAY, outlook, reading } from '../kit/index.js';
import { askYou } from '../kit/app.js';

const NOW = TODAY, MID = NOW - 0.5, ONE = 1e7, SPAN = 190000 + NOW, EXAMPLE = { born: 1985, country: 'DEU' }, ANNA = { b: 1900.3, end: 84.4 }; // (as in line.js)
// (MID: the data count years from the middle of one to the middle of the next)
// Population Reference Bureau 2022: year, billions born up to then, people alive (the growth between two rows spreads the births)
const PRB = [[-190000, 0, 2], [-50000, 7.8561, 2e6], [-8000, 8.99389, 5e6], [1, 55.01922, 300e6], [1200, 81.61057, 450e6], [1650, 94.39257, 500e6], [1750, 97.5645, 795e6], [1850, 101.61074, 1265e6], [1900, 104.51098, 1656e6], [1950.5, 107.90118, 2499e6]];
const BANDS = [[6, 0.08], [5, 0.09], [4, 0.11], [3, 0.13], [2, 0.16], [1, 0.2]]; // the colours of the seven parts, from the night back to the morning: part, height
const TICKS = [1950, 1, -8000, 1650, 1200, 1900, 1850, 1800, 1500, 1000, 500, 2000, -1000, -3000, -50000];

export default async function (ctx) {
  const { theme } = ctx, w = await data.country('WLD');

  // ---------------------------------------------------------------- everybody who was ever born
  const YR = [PRB[9][1]]; for (let y = 1950; y <= Math.floor(NOW) + 1; y++) YR.push(YR[YR.length - 1] + ((y === 1950 ? 0.5 : 1) * w.at('births', y)) / 1e9); // by 1 January of 1950 + i
  /** billions born up to the moment t */
  const E = t => {
    if (t >= 1950.5) { const i = Math.floor(t) - 1950, f = t % 1; return lerp(YR[i], YR[i + 1], i ? f : f * 2 - 1); }
    let k = 0; while (k < PRB.length - 2 && t >= PRB[k + 1][0]) k++; const [a, e0, p0] = PRB[k], [b, e1, p1] = PRB[k + 1], r = Math.log(p1 / p0); return e0 + ((e1 - e0) * Math.expm1((r * (t - a)) / (b - a))) / Math.expm1(r);
  };
  /** the moment at which that many had been born */
  const when = e => {
    if (e >= YR[0]) { let i = 0; while (e > YR[i + 1]) i++; const f = (e - YR[i]) / (YR[i + 1] - YR[i]); return 1950 + i + (i ? f : 0.5 + f / 2); }
    let k = 0; while (e >= PRB[k + 1][1]) k++; const [a, e0, p0] = PRB[k], [b, e1, p1] = PRB[k + 1], r = Math.log(p1 / p0); return a + ((b - a) * Math.log1p(((e - e0) / (e1 - e0)) * Math.expm1(r))) / r;
  };
  const ALL = E(NOW), N = Math.floor((ALL * 1e9) / ONE), living = w.at('pop', MID);
  // Births stand in regular order. Of 50 neighbours one gets the shortest life, one the second shortest and so on, in shuffled order: the picture then has as many dead
  // as the tables say. Where a point will hang comes from the golden ratio, which spreads points evenly however far the picture is squeezed
  const B = new Float64Array(N), D = new Float32Array(N), Q = new Float32Array(N), ALIVE = new Uint8Array(N);
  {
    const first = w.mx(1950, 'b'), e0 = y => (y < 1800 ? 27 : y < 1900 ? lerp(27, 31, (y - 1800) / 100) : y < 1935 ? lerp(31, 40, (y - 1900) / 35) : lerp(40, 46.4, (y - 1935) / 15)), rates = new Map(), tables = new Map(), dice = demog.rng(117), deck = Array.from({ length: 50 }, (_, j) => (j + 0.5) / 50);
    const mx = y => { const k = clamp(Math.round(y), 1799, 2100); if (!rates.has(k)) rates.set(k, k >= 1950 ? w.mx(k, 'b') : demog.mortalityForE0(first, e0(k), 'b')); return rates.get(k); };
    for (let y = 1799; y <= 2100; y++) { await ctx.pause(); mx(y); }
    for (let i = 0; i < N; i++) {
      if (i % 50 === 0) for (let j = 49; j > 0; j--) { const o = Math.floor(dice() * (j + 1)); [deck[j], deck[o]] = [deck[o], deck[j]]; }
      const b = (B[i] = when((i + 0.5) / 100)), k = b < 1800 ? 1790 : Math.floor(b / 2) * 2; if (!tables.has(k)) await ctx.pause(), tables.set(k, demog.lifeTable(demog.cohortRates(mx, k + 1)));
      D[i] = demog.ageAtSurvival(tables.get(k), deck[i % 50]); Q[i] = (i * 0.6180339887) % 1; ALIVE[i] = +(b + D[i] > NOW);
    }
  }
  const fine = Array.from({ length: 20 }, (_, k) => k * 5 + 2), dead = fine.map(() => []); // the dead by age at death, in classes of five years
  for (let i = 0; i < N; i++) if (!ALIVE[i]) dead[Math.min(19, Math.floor(D[i] / 5))].push(i);
  const from = e => clamp(Math.floor(e * 100), 0, N); // the first life after so many billions
  const thisYear = clamp(Math.floor(NOW), 2026, 2099), pace = { b: w.at('births', 2026) / 31536000, d: w.at('deaths', 2026) / 31536000, see: w.pop1(2100)[2099 - thisYear] / w.at('births', thisYear) }; // per second; share of the children born this year who are alive on 1 January 2100
  const child = demog.lifeTable(demog.cohortRates(y => w.mx(Math.min(2100, y), 'b'), NOW)); // the children born today

  // ---------------------------------------------------------------- the reader, or somebody in their place
  let me; const put = (k, s) => { ctx.$('.t-' + k).innerHTML = s; }, far = (s = '') => put('far', `How long will it be? Nobody can say that of one person, only of many. ${s}`);
  function setMe() {
    const p = ctx.you.get(), q = p || EXAMPLE, as = !p && !me; // (as: the page as it is written, for the example)
    me = { ...q, as, mine: !!p, b: q.born + 0.5, e: E(Math.min(NOW, q.born + 0.5)), age: Math.max(0, NOW - q.born - 0.5), cut: Math.max(q.born + 0.5, 1950.5) }; words(); if (!as) far(); ctx.invalidate(); return home(me);
  }
  /** One sentence and the dots beyond today need the figures of the country. If they do not come, they are asked for again when the connection is back, or at the next step. */
  async function home(m) {
    const c = await data.country(m.country).catch(e => console.warn(e.message)); if (me !== m) return;
    if (!c) { if (!m.as) far('The figures of this country did not arrive.'); addEventListener('online', () => me === m && home(m), { once: true }); return; }
    const o = outlook(c, m.born); m.left = a => (o.left.f(a) + o.left.m(a)) / 2; ctx.invalidate();
    far(`Of the people born that year in ${c.the} and alive today, half of the women are expected to pass ${Math.floor(o.f)} and half of the men ${Math.floor(o.m)}, by the UN’s projection.`);
  }
  function words() {
    const { mine, born, age, cut } = me, y = Math.floor(age), Y = Math.floor(cut), early = born < 1950, bn = x => fmt.num(x / 1e9, 1) + ' billion', c100 = x => Math.round(x * 100);
    const then = w.at('pop', Y), here = w.count(NOW - cut, Infinity, MID), younger = c100(w.younger(age, MID));
    put('again', mine ? 'Here you are again' : 'One line again');
    put('line', mine ? `This is the green line of the first chapter. It began in ${born}${y < 1 ? '' : ` and has climbed for ${y} year${y > 1 ? 's' : ''}, at the same speed as everybody’s`}. The thin line is Anna, who lived to 84.` : `This is the diagram of the first chapter. You have not drawn your own line yet, so an example stands in for it: somebody born in Germany in ${born}. The thin line is Anna, who lived to 84.`);
    ctx.$('.t-ask').replaceChildren(h('button', { type: 'button', class: mine ? 'link' : 'btn', onclick: askYou }, mine ? 'Change year or country' : 'Draw my own line'), mine ? '' : h('small', {}, 'Year and country stay in your browser.'));
    put('came', mine && !early ? 'Who was here when you came' : `Who was here in ${Y}`);
    put('here', `${early ? `The UN’s figures begin in 1950. Then there were ${bn(then)} people.` : mine ? `When you came there were ${bn(then)} people.` : `In ${Y} there were ${bn(then)} people.`} ${here / then > 0.994 ? 'Nearly all of them' : `Of every 100 of them, ${c100(here / then)}`} are still here.`);
    put('since', `Everybody below ${mine ? 'your' : 'the white'} line was born later: ${younger > 99 ? 'nearly everybody' : `${younger < 1 ? 'fewer than one' : younger} of every 100 people`} alive today.`);
    put('in', `${mine ? 'Yours' : 'It'} has been in the numbers of this page all along: one of the ${early ? `${bn(then)} people of 1950` : `${fmt.int(w.at('births', born) / 1e6)} million births of ${born}`}, and one of the ${bn(living)} people alive today. ${mine ? 'We rounded, but you are in there.' : 'So has yours.'}`);
  }

  // ---------------------------------------------------------------- two cameras: chapter 1's, and the same with room for labels on the right
  const v = ctx.values({ home: 1, anna: 1, room: 0, crowd: 0, cut: 0, dawn: 0, pan: 0 });
  let z = 0, moving = false, C0, C1, C5, run = false, hover = -1; const dawnText = ctx.$('.dawn');
  function fit(t0, t1, a1, pad) { const b = ctx.box, W = b.w - pad.l - pad.r, H = b.h - pad.t - pad.b, s = Math.min(W / (t1 - t0), H / a1); return { x: b.cx + ((pad.l - pad.r) / 2) + ((t1 - t0) / 2 - (t1 - NOW)) * s, y: b.cy + (pad.t - pad.b) / 2 + (a1 / 2) * s, s }; } // x of today, y of age 0, px per year
  const between = (p, q, k) => ({ x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), s: Math.exp(lerp(Math.log(p.s), Math.log(q.s), k)) });

  // Step 0: the line is lived once more. The clock starts when the picture fills the window: 'wait', then the time of the start, then null
  const LIVED = 3300, DOTS = [3700, 1500], WIDE = 3; let tale = null, held = null, runFrom = NOW, named = -1e9;
  /** how far the line has come after t ms, and the camera that goes along: at first it shows a third of the years, and the ground never moves */
  function living1(t) {
    const p = clamp((t - 300) / (LIVED - 300)), u = clamp((t - 300) / 3700), k = lerp(u, smooth(u), 0.6), s = (C0.s * WIDE) / (1 + (WIDE - 1) * k), b = ctx.box; // the width of the view grows evenly
    return { t, k, front: p < 1 ? me.b + me.age * p : NOW, c: { x: lerp(b.x + b.w * (ctx.phone ? 0.46 : 0.36), C0.x, k) + me.age * (1 - p) * s, y: C0.y, s } };
  }
  function telling() { if (tale == null) return null; const t = tale === 'wait' ? 0 : ctx.now - tale; if (ctx.still || t > DOTS[0] + DOTS[1] + 200) return (tale = null); return living1(Math.max(0, t)); }

  /** where the scrollbar wants the zoom: out along step 2, back in along step 4 */
  function wanted() {
    if (ctx.still) return ctx.step === 2 || ctx.step === 3 ? 1 : 0;
    const y = reading(), way = (i, part) => { const r = ctx.steps[i].getBoundingClientRect(); return clamp((y - r.top) / (r.height * part)); };
    const out = way(2, 0.92), back = way(4, 0.7); return (back > 0 ? 1 - back : out) ** 1.5; // more of the way for the first thousand years, where most happens
  }

  // ---------------------------------------------------------------- everything that depends on the zoom
  let G;
  function look(told) {
    const b = ctx.box, own = between(C0, C1, v.room), c = told ? told.c : held && v.home < 1 ? between(held.c, own, v.home) : own, T0 = (c.x - b.x) / c.s, T = T0 * (SPAN / T0) ** z, right = lerp(c.x, b.r - 4, smooth(z / 0.3)), W = right - b.x, s = W / T;
    const u = smooth(Math.log(T / 230) / Math.log(4200 / 230)), lo = E(NOW - T), top = b.y + (ctx.phone ? 74 : ctx.compact ? 84 : 104), base = lerp(c.y, Math.max(c.y, b.b - 30), smooth(z / 0.35)), bot = base - 10;
    // time runs linearly at first; further out the same width holds the same number of births. Both begin and end at the same edges, so nothing flies in
    const X = (t, e) => right - W * lerp((NOW - t) / T, (ALL - e) / (ALL - lo), u);
    G = { c, T, s, u, lo, right, W, X, Y: q => lerp(base, lerp(top, bot, q), u), top, base, gap: Math.sqrt((W * (bot - top)) / (100 * (ALL - lo))) };
  }

  function crowd(g, front) {
    const k = v.crowd; if (k <= 0.01) return; const { T, s, u, X, Y, gap } = G, b = ctx.box, running = front < NOW, far = smooth((z - 0.3) / 0.3);
    const i0 = from(E(NOW - T - (u < 1 ? 112 : 0))), dimA = lerp(0.2, 0.36, far), gray = mix(theme.ground, theme.ink, 0.86), rDead = lerp(1.1, clamp(gap * 0.29, 0.6, 2.3), u), rLive = lerp(1.5, clamp(gap * 0.43, 1.05, 3.4), u);
    const paint = a => mix(theme.ageRGB(a), gray, far);
    g.save(); g.beginPath(); g.rect(b.x - 2 + (ctx.compact ? 26 * (1 - clamp(z / 0.05)) : 0), 0, ctx.W, ctx.H); g.clip(); g.lineCap = 'butt';
    // the lines: while they stand on the ground one gradient serves all; afterwards each is drawn in pieces of five years
    if (s * 60 > 2) for (const live of [0, 1]) {
      g.lineWidth = lerp(live ? 1.15 : 1, clamp(rLive * 0.9, 1, 1.6), u); g.globalAlpha = k * (live ? 0.95 : dimA);
      const piece = (i, a0, a1) => { const x = X(B[i], (i + 0.5) / 100), y = Y(Q[i]); g.moveTo(x + a0 * s, y - a0 * s); g.lineTo(x + a1 * s, y - a1 * s); };
      const end = i => Math.min(D[i], front - B[i]), alight = i => (running ? B[i] + D[i] > front : ALIVE[i]);
      if (u < 0.002) { g.strokeStyle = ageGradient(g, theme, G.base, G.base - 100 * s); g.beginPath(); for (let i = i0; i < N && B[i] < front; i++) if (alight(i) == live) piece(i, 0, end(i)); g.stroke(); }
      else if (s * 60 < 16) { // short strokes need one colour each
        if (live) for (let i = i0; i < N; i++) { if (!ALIVE[i]) continue; g.strokeStyle = theme.age(NOW - B[i]); g.beginPath(); piece(i, 0, NOW - B[i]); g.stroke(); }
        else { if (far >= 1) { g.strokeStyle = gray; g.beginPath(); } for (let q = 0; q < 20; q++) { if (far < 1) { g.strokeStyle = paint(fine[q]); g.beginPath(); } for (const i of dead[q]) if (i >= i0) piece(i, 0, D[i]); if (far < 1) g.stroke(); } if (far >= 1) g.stroke(); }
      } else for (const a of fine) { const p = a - 2, q = a === 97 ? 120 : a + 3; g.strokeStyle = live ? theme.age(a) : paint(a); g.beginPath(); for (let i = i0; i < N; i++) if (ALIVE[i] === live) { const e = end(i); if (e > p) piece(i, p, Math.min(e, q)); } g.stroke(); }
    }
    // the points at their ends: all that is left of a life far away
    const spot = (i, a, r) => { const x = X(B[i], (i + 0.5) / 100) + a * s, y = Y(Q[i]) - a * s; if (moving || r < 1.25) g.fillRect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8); else { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.284); } }; // small squares while the picture moves: ten times as fast, and nobody can tell
    g.globalAlpha = k * lerp(0.62, dimA, far);
    if (far >= 1) { g.fillStyle = gray; g.beginPath(); for (let i = i0; i < N; i++) if (!ALIVE[i]) spot(i, D[i], rDead); g.fill(); }
    else for (let q = 0; q < 20; q++) { g.fillStyle = paint(fine[q]); g.beginPath(); for (const i of dead[q]) if (i >= i0 && B[i] + D[i] < front) spot(i, D[i], rDead); g.fill(); }
    g.globalAlpha = k; for (let i = Math.max(i0, from(E(NOW - 115))); i < N; i++) { const a = front - B[i]; if (a < 0 || (running ? D[i] < a : !ALIVE[i])) continue; g.fillStyle = theme.age(a); g.beginPath(); spot(i, a, rLive); g.fill(); }
    if (hover >= 0 && z > 0.97) { const x = X(B[hover], (hover + 0.5) / 100), y = Y(Q[hover]); g.globalAlpha = 1; dot(g, x, y, rLive + 2.5, ALIVE[hover] ? theme.age(NOW - B[hover]) : theme.ink, theme.ground, 2); }
    g.restore();
  }

  const called = a => (me.mine ? `You, ${Math.floor(a)}` : `Born in ${me.born}, ${Math.floor(a)}`), large = () => (ctx.box.w < 290 ? 15 : 18);
  const say = told => (told ? smooth((told.t - 150) / 250) : 1) * (ctx.step === 4 && z >= NAMES ? 0 : smooth((ctx.now - named - 1500) / 300)); // on the way back Anna is named first
  /** the reader's line, drawn as in chapter 1; far away it is a point with a number */
  function mine(g, th, c, foot, k = 1, front = NOW, dots = 1, rightLabel, told) {
    const col = me.mine ? th.you : th.ink, a = clamp(front - me.b, 0, me.age), s = c.s, x0 = foot[0], y0 = foot[1], x = x0 + a * s, y = y0 - a * s, far = smooth((z - 0.35) / 0.25);
    g.save(); g.globalAlpha *= k; g.lineCap = 'butt';
    line(g, x0, y0, x, y, th.ground, 9); line(g, x0, y0, x, y, col, 4);
    // the future thins out like the people born in the same year; it has no end
    if (me.left && dots > 0.01 && front >= NOW) { const da = Math.max(0.2, 7 / s / Math.SQRT2), k0 = g.globalAlpha, end = told ? a + ((ctx.W - x) / s) * clamp((told.t - DOTS[0]) / DOTS[1]) : 112; for (let e = a + da; e < Math.min(112, end); e += da) { const l = me.left(e); if (l < 0.02) break; g.globalAlpha = k0 * l * dots; dot(g, x0 + e * s, y0 - e * s, 1.7, col); } g.globalAlpha = k0; }
    if (a * s > 5) dot(g, x0, y0, 5, col, th.ground, 2); dot(g, x, y, lerp(8, ctx.phone ? 5 : 7, far) * (told ? ease.out(clamp(told.t / 300)) : 1), col, th.ground, 3);
    const name = called(a), o = { size: large(), weight: 700, color: col, halo: th.ground, haloWidth: 7 };
    if (rightLabel) { // a long name that would end up far above its point takes two lines beside it
      const young = me.age < 22, dx = young ? 11 : 15, y1 = y + (young ? (ctx.phone ? -26 : -14) : 6), room = s => dx + wide(g, s, o.size, 700), lines = me.mine || y1 - rightLabel(room(name), y1, 1) < 30 ? [name] : name.split(/ (?=\d{4})/), yy = rightLabel(Math.max(...lines.map(room)), y1);
      lines.forEach((s, i) => text(g, s, x + dx, yy - (lines.length - 1 - i) * o.size * 1.15, o));
    } else if (front >= NOW || told) text(g, name, x - 14, y - 10, { ...o, align: 'right', alpha: clamp(1 - 2 * far) * say(told) });
    if (far > 0.5) { const n = `about number ${Math.min(Math.floor(ALL), Math.round(me.e))} billion`, p = { ...o, size: ctx.phone ? 15 : 18, align: 'right', alpha: 2 * far - 1 }; text(g, me.mine ? 'You,' : `Born in ${me.born},`, x - 16, y - 5, p); text(g, n, x - 16, y + (ctx.phone ? 12 : 16), p); }
    g.restore();
  }

  /** Anna of the first chapter: a thin line in ink */
  const NAMES = 0.36; // the zoom at which a life is long enough again to have a name
  function anna(g, th, c, foot, k, [xm, ym, am]) { // (xm, ym, am: the reader's point, and how strong the name beside it is)
    k *= z >= NAMES ? 0 : smooth((ctx.now - named) / 250); if (k <= 0.01) return; const [x0, y0] = foot, x = x0 + ANNA.end * c.s, y = y0 - ANNA.end * c.s, left = ctx.box.x + (ctx.compact ? 25 : -2);
    const push = am * smooth((21 - Math.abs(y - ym + 6)) / 6), xn = lerp(x - 11, Math.min(x - 11, xm - 22 - wide(g, called(me.age), large(), 700)), push); // beside a reader of her age her name makes room
    g.save(); g.beginPath(); g.rect(left, 0, ctx.W, ctx.H); g.clip(); g.globalAlpha *= k; const w = lerp(1.5, 2.5, smooth(z / 0.1)); line(g, x0, y0, x, y, th.ground, w + 3.5); line(g, x0, y0, x, y, th.ink, w); if (x0 > left) dot(g, x0, y0, 3, th.ink); dot(g, x, y, 4, th.ink, th.ground, 2); // (a little stronger in the crowd)
    text(g, 'Anna, 1900 to 1984', xn, y - 4, { alpha: clamp((y - 15) / 6), size: ctx.phone ? 14 : 16, weight: 600, color: th.ink, align: 'right', halo: th.ground }); g.restore();
  }

  /** the grid of chapter 1 */
  function grid(g, th, c, k, room = 0, told) { // room: 1 takes away the years that stand too close to “today” and to 2100
    if (k <= 0.01) return; const { W, H, box: b } = ctx, { x: xn, y: y0, s } = c, x0 = b.x + (ctx.compact ? 24 : 0), dT = s > 7.5 ? 10 : s > 1.7 ? 20 : 40, dA = s > 5 ? 10 : 20, go = (v, dense, end) => (!told || end || v % 20 === 0 ? 1 : clamp((s - dense) * 0.7)), tx = told ? xn - (NOW - told.front) * s : 0, year = told ? smooth((told.t - 150) / 250) * (1 - smooth((told.t - LIVED - 200) / 300)) : 0; // the tens go when the view gets wide
    g.save(); g.globalAlpha *= k;
    for (let a = 0; a <= Math.min(110, y0 / s); a += dA) { const y = y0 - a * s, q = go(a, 5, C0.s > 5) * clamp((y - 7) / 4); g.save(); g.globalAlpha *= q; line(g, x0, y, W, y, th.rule, 1); text(g, a ? String(a) : 'age 0', x0 - 8, y + 5, { size: 14, color: th.ink2, align: 'right' }); g.restore(); }
    for (let t = Math.ceil((NOW - (xn - x0) / s) / dT) * dT; xn + (t - NOW) * s < W; t += dT) { const x = xn + (t - NOW) * s, q = go(t, 7.5, C0.s > 7.5) * (t % 40 ? clamp((s - 1.7) * 7) : 1); g.save(); g.globalAlpha *= q; line(g, x, y0, x, 0, th.rule, 1); if (x < W - 40) text(g, String(t), x, y0 + 21, { size: 14, color: th.ink2, align: 'center', alpha: (t === 2100 || Math.abs(x - xn) < 44 ? clamp(1 - room / 0.8) : 1) * (1 - year * smooth((56 - Math.abs(x - tx)) / 12)) }); g.restore(); }
    line(g, x0, y0, W, y0, th.ink3, 1.5);
    if (year > 0) { line(g, tx, y0, tx, y0 - (told.front - me.b) * s, theme.ink3, 1.5, [3, 4]); text(g, String(Math.floor(told.front)), tx, y0 + 22, { size: 18, weight: 800, face: 'display', color: th.ink, align: 'center', alpha: year }); }
    g.restore();
  }

  /** years under the zooming picture; a label that comes too close to a more important one fades */
  function years(g, k) {
    if (k <= 0.01) return; const { X, base, right } = G, b = ctx.box, put = [[right, 26]]; g.save(); g.globalAlpha *= k; line(g, b.x, base, b.r, base, theme.ink3, 1.5);
    text(g, 'today', right, base + 22, { size: 14, weight: 700, color: theme.ink, align: 'right' }); put[0][0] = right - 18;
    for (const t of TICKS) { const x = X(t, E(t)), s = t < 0 ? `${t < -9999 ? fmt.int(-t) : -t} BC` : t === 1 ? 'year 1' : String(t), half = s.length * 3.7 + 2; if (x < b.x + half - 2) continue; let a = 1; for (const [p, q] of put) a = Math.min(a, clamp((Math.abs(p - x) - q - half - 6) / 14)); if (a <= 0) continue; put.push([x, half]); line(g, x, base, x, base + 7, theme.a('ink3', a), 1.5); text(g, s, x, base + 22, { size: 14, color: theme.ink2, align: 'center', alpha: a }); }
    g.restore();
  }

  function numbers(g) { // above the points
    const k = smooth((z - 0.07) / 0.06) * v.crowd; if (k <= 0.01) return; const b = ctx.box, { T, lo, right, X, top, base } = G, tight = !ctx.compact && b.w < 800, big = ctx.phone ? Math.min(30, b.w * 0.1) : clamp(b.w * 0.052, 34, 60), y = b.y + (ctx.phone ? 14 : big * 0.62), sm = ctx.phone ? 13 : 16, n = ALL - lo, yrs = +T.toPrecision(2);
    g.save(); g.globalAlpha *= k; const o = { size: big, weight: 800, face: 'display', color: theme.ink }, c = { size: sm, color: theme.ink2, weight: 500 };
    const born = `${Math.floor(n)} billion`, since = `born in ${b.w < 290 ? '' : 'the last '}${fmt.int(z > 0.995 ? 192000 : yrs)} years,`; text(g, born, b.x - 2, y, o); text(g, since, b.x, y + sm * 1.35 + 2, c); text(g, tight ? 'a rough estimate.' : 'a rough estimate. One point is ten million people', b.x, y + sm * 2.6 + 2, c); if (tight) text(g, 'One point is ten million people', b.x, y + sm * 3.85 + 2, c);
    const alive = `${fmt.num(living / 1e9, 1)}${ctx.phone ? ' bn' : ' billion'}`, one = `alive now, one in ${Math.round((n * 1e9) / living)}`, x = Math.max(right, b.x + Math.max(wide(g, born, big, 800, 'display') + wide(g, alive, big, 800, 'display'), wide(g, since, sm, 500) + wide(g, one, sm, 500)) + 14); // on a narrow stage today begins too far left for two numbers side by side
    text(g, alive, x, y, { ...o, align: 'right' }); text(g, one, x, y + sm * 1.35 + 2, { ...c, align: 'right' });
    const half = smooth((z - 0.93) / 0.07); if (half > 0 && ctx.compact) { const x = X(when(ALL / 2), ALL / 2); g.globalAlpha *= half; line(g, x, top - 4, x, base, theme.ink, 1.5); text(g, 'half came before', x - 8, top + 22, { size: sm + 1, weight: 700, color: theme.ink, align: 'right', halo: theme.ground }); } else if (half > 0) { const x = X(when(ALL / 2), ALL / 2), d = tight ? 21 : 0; g.globalAlpha *= half; line(g, x, b.y + 6, x, base, theme.ink, 1.5); text(g, 'half of all people', x + 9, b.y + d + 18, { size: 16, weight: 700, color: theme.ink }); text(g, 'were born by then,', x + 9, b.y + d + 37, c); text(g, 'about the year 200', x + 9, b.y + d + 56, c); }
    g.restore();
  }

  /** step 1: the cut at the moment of birth, and today's people on both sides of the line */
  function guard(g, front) {
    const k = v.cut * (1 - clamp(z / 0.05)); if (k <= 0.01) return; const { x, y, s } = G.c, xc = x + (me.cut - NOW) * s, late = NOW - me.cut, up = 103;
    g.save(); g.globalAlpha *= k; line(g, xc, y + 6, xc, y - up * s, theme.ink, 2.5); text(g, String(Math.floor(me.cut)), xc, y - up * s - 9, { size: 18, weight: 800, face: 'display', color: theme.ink, align: 'center', halo: theme.ground });
    const q = ctx.still ? 1 : front < NOW ? 0 : run ? clamp((ctx.stepTime - RUN) / 500) : 1, bx = x + (ctx.phone ? 9 : 14), sz = ctx.phone ? 15 : 17, bn = n => (n >= 9.95e8 ? fmt.num(n / 1e9, 1) + (ctx.phone ? ' bn' : ' billion') : fmt.int(+(n / 1e6).toPrecision(2)) + (ctx.phone ? ' m' : ' million'));
    const here = w.count(late, Infinity, MID);
    const side = (a0, a1, n, l) => { if (n < 3e7) return; const y0 = y - a0 * s, y1 = y - a1 * s, ym = clamp((y0 + y1) / 2, ctx.box.y + 26, y - sz - 5); line(g, bx, y0 - 1.5, bx, y1 + 1.5, theme.ink, 2); text(g, bn(n), bx + 8, ym - 2, { size: sz, weight: 800, color: theme.ink, halo: theme.ground }); text(g, l, bx + 8, ym + sz, { size: sz - 2, color: theme.ink2, halo: theme.ground }); };
    g.globalAlpha *= q; side(late, 101, here, me.born < 1950 ? 'of 1950' : ctx.phone ? 'were here' : 'were here then'); side(0, late, living - here, 'came since'); g.restore();
  }

  // ---------------------------------------------------------------- morning
  const probe = ctx.root.appendChild(h('i', { class: 'light p1', hidden: true })), css = getComputedStyle(probe), day = Object.fromEntries([['ground', 'ground'], ['ink', 'ink'], ['ink2', 'ink-2'], ['ink3', 'ink-3'], ['rule', 'rule'], ['you', 'you']].map(([k, n]) => [k, css.getPropertyValue('--' + n).trim()])), sun = ageLUT('light'); probe.remove();
  day.age = a => { const i = clamp(Math.floor(a), 0, 100) * 3; return `rgb(${sun[i]},${sun[i + 1]},${sun[i + 2]})`; };
  const CLIMB = 13000, START = 5300, reach = 2100 - NOW, wide = (g, s, size, weight, face) => { g.save(); g.font = font(size, weight, face); const w = g.measureText(s).width; g.restore(); return w; };
  function morning(g) {
    const b = ctx.box, c = between(C0, C5(me.age), v.pan), at = a => [c.x + a * c.s, c.y - a * c.s], t = ctx.stepTime - START, a = clamp(t / CLIMB) * reach;
    const [x2, y2] = at(reach), size = ctx.phone ? 14 : 17, off = ctx.phone ? 14 : 22, rows = ctx.phone ? ['expected here, UN projection', 'expected here (UN)'] : ['are expected to see this year', 'are expected here'], here = rows.find(r => x2 - off - wide(g, r, size, 500) > c.x + 4) || rows[1];
    /** the height of the reader's name: above the dots of the new line, which will rise at 45 degrees, and clear of the words at 2100. It glides there while the camera comes to rest */
    const free = (w, y, k = smooth((v.pan - 0.6) / 0.4)) => { const up = y2 - (ctx.phone ? 45 : 52), low = y2 + 9; let to = Math.min(y, c.y - w - 14); if (to > up && to < low && c.x + w + 8 > x2 - off - wide(g, here, size, 500)) to = to - up < low - to ? up : low; return lerp(y, to, k); };
    const k = clamp((v.pan - 0.8) / 0.2); g.fillStyle = day.ground; g.fillRect(0, 0, ctx.W, ctx.H); grid(g, day, c, 1, v.pan);
    g.save(); g.globalAlpha = k; line(g, c.x, c.y + 6, c.x, c.y - 100 * c.s, day.ink3, 1.5, [3, 4]); g.restore();
    g.save(); g.beginPath(); if (ctx.compact && v.pan > 0.9) { g.arc(c.x, c.y - me.age * c.s, 9, 0, 6.284); g.rect(c.x, 0, ctx.W, ctx.H); } else g.rect(ctx.compact ? b.x + 24 : b.x - 2, 0, ctx.W, ctx.H); g.clip(); anna(g, day, c, [c.x + (ANNA.b - NOW) * c.s, c.y], 1 - clamp(v.pan * 3), [c.x, c.y - me.age * c.s, 1]); mine(g, day, c, [c.x - me.age * c.s, c.y], 1, NOW, 1 - v.pan, v.pan > 0.5 && free); g.restore();
    if (k > 0) {
      g.save(); g.globalAlpha = k; line(g, x2, c.y, x2, y2 - (ctx.phone ? 34 : 60), day.ink, 1.5);
      if (!ctx.phone) text(g, 'UN projection', x2, y2 - 68, { size: 14, color: day.ink2, align: 'center' }); text(g, '2100', x2, c.y + 22, { size: 16, weight: 800, color: day.ink, align: 'center', halo: day.ground, haloWidth: 9 }); text(g, 'today', c.x, c.y + 22, { size: 16, weight: 800, color: day.ink, align: 'center', halo: day.ground, haloWidth: 9 }); g.restore();
    }
    if (t < 0) return;
    const da = (ctx.phone ? 6 : 9) / c.s / Math.SQRT2, r = ctx.phone ? 1.8 : 2.8, beyond = clamp((t - CLIMB) / 1500); // dotted, because all of it is still to come; each dot as strong as the share expected to be there
    for (let e = da * 1.4; e < 108 && e < a + beyond * 40; e += da) { g.globalAlpha = demog.lxAt(child, e); dot(g, ...at(e), r, day.age(e)); } g.globalAlpha = 1;
    dot(g, ...at(0), ctx.phone ? 5 : 6, day.age(0), day.ground, 2); dot(g, ...at(a), (ctx.phone ? 7 : 10) * ease.out(clamp(t / 700)), day.age(a), day.ground, 3);
    if (beyond > 0) { const o = { size, color: day.ink, align: 'right', halo: day.ground, haloWidth: 6, alpha: beyond }; text(g, `${Math.round(pace.see * 100)} of 100 born now`, x2 - off, y2 - (ctx.phone ? 26 : 30), { ...o, weight: 800 }); text(g, here, x2 - off, y2 - 9, { ...o, color: day.ink2 }); }
    return t < CLIMB + 1500;
  }

  // ---------------------------------------------------------------- steps
  const RUN = 5400, SAYS = ['The diagram of the first chapter once more: one life line climbs to today, and dots thin out beyond it. A thin line further left is Anna’s, 1900 to 1984.', 'More than a thousand life lines, each for ten million people. At the year of birth a vertical cut; at today brackets for the people who were here then and those who came since.', 'The view pulls back. More and more years fit in, the lines shorten and spread out in order of birth.', 'Everybody who was ever born as about 11,800 points in order of birth. Only a narrow strip at the right, one in fourteen, is alive and in colour.', 'The view moves back in to one point, which becomes a line again.', 'Night gives way to a white morning. At today a yellow dot starts at age 0 and climbs along a dotted line towards the year 2100.'];
  function step(i, prev) {
    const quick = prev < 0 ? 0 : 1; run = i === 1 && prev === 0; hover = -1; ctx.tip.hide(); runFrom = NOW;
    if (i === 0) tale = prev < 0 && !ctx.still ? 'wait' : null; else if ((held = telling())) { tale = null; runFrom = held.front; v.set({ home: 0 }); v.to({ home: 1 }, { dur: 700 * quick }); } // whoever scrolls on early is taken along
    v.to({ anna: +(i === 0 || i >= 4) }, { dur: 500 * quick });
    v.to({ room: +(i >= 1 && i <= 3) }, { dur: 700 * quick }); v.to({ cut: +(i === 1 || i === 2) }, { dur: 500 * quick, delay: run ? 500 : 0 }); v.to({ crowd: +(i >= 1 && i <= 4) }, { dur: 600 * quick, delay: run ? 500 : 0 }); // in step 4 the zoom itself fades the others out
    if (i === 5) { v.to({ dawn: 1 }, { dur: 3400 * quick, ease: smooth }); v.to({ pan: 1 }, { dur: 1500 * quick, delay: 3300 * quick }); } else v.to({ dawn: 0, pan: 0 }, { dur: 900 * quick });
    ctx.describe(SAYS[i]); if (!me.left) home(me); if (!ctx.visible) unseen();
  }
  /** the clock of step 1: back to the year of birth, a moment of stillness, then forward to today */
  function clockwork() { if (!run || ctx.still || ctx.step !== 1) return NOW; const t = ctx.stepTime; return t < 700 ? lerp(runFrom, me.cut, ease.inOut(t / 700)) : lerp(me.cut, NOW, ease.inOut(clamp((t - 1500) / (RUN - 1500)))); }

  /** the page around the picture goes from night to day with it */
  function ground() { const day = v.dawn >= 0.55; for (const [c, on] of [['dark', !day], ['p7', !day], ['light', day], ['p1', day]]) ctx.root.classList.toggle(c, on); }
  /** out of sight nothing moves: whoever hurries past finds the morning behind the picture all the same, and the night before it */
  function unseen() { v.set({ dawn: +(ctx.step === 5), pan: +(ctx.step === 5) }); ground(); }

  let told = -1;
  ctx.tick(dt => {
    const to = wanted(), was = z; z = ctx.still || Math.abs(to - z) < 2e-4 ? to : follow(z, to, dt, 110); moving = z !== to;
    if (tale === 'wait' && ctx.stage.getBoundingClientRect().top < innerHeight * 0.25) tale = ctx.now;
    if (was >= NAMES && z < NAMES) named = ctx.step === 4 && !ctx.still ? ctx.now : -1e9;
    if (ctx.step >= 4) { const s = Math.floor(ctx.now / 200); if (s !== told) { told = s; const n = Math.floor((ctx.now / 1000) * pace.b); ctx.out('births', fmt.int(n)); ctx.out('deaths', fmt.int((ctx.now / 1000) * pace.d)); ctx.out('see', fmt.int(n * pace.see)); } }
    return z !== was;
  });

  function frame() {
    const { g, W, H } = ctx, told = telling(), front = told ? told.front : clockwork(); let busy = !!told || ctx.now - named < 1900 || (run && front < NOW ? true : run && ctx.stepTime < RUN + 600);
    look(told); const tall = BANDS.reduce((n, b) => n + b[1] * H, 0), edge = H - v.dawn * (H + tall); // the upper edge of the first band
    ground();
    dawnText.style.opacity = ctx.step === 5 ? smooth((v.dawn - 0.78) / 0.2) : 1;
    g.clearRect(0, 0, W, H);
    if (v.dawn < 1) {
      g.save(); g.beginPath(); g.rect(0, 0, W, Math.max(0, edge)); g.clip();
      const near = 1 - clamp(z / 0.05), fade = ctx.step === 4 ? smooth(z / 0.3) : 1; g.globalAlpha = 1; const keep = v.crowd; grid(g, theme, G.c, 1 - clamp(z / 0.035), 0, told);
      if (near > 0) { const { x, y, s } = G.c; g.globalAlpha = near; line(g, x, y, x, y - 104 * s, theme.ink3, 1.5, [3, 4]); const old = Math.abs(104 - me.age) * s < 40; text(g, 'today', x - 6, old ? y - 10 : y - 104 * s + 4, { alpha: clamp((y - 104 * s - 7) / 6) * (old ? 1 - v.room : (NOW - me.cut) * s < 80 ? 1 - v.cut : 1), size: 14, color: theme.ink2, align: 'right', halo: theme.ground }); /* at the foot of its line where the name of a reader over 90 stands at the top */ g.globalAlpha = 1; }
      if (fade < 1) v._c.crowd.v = keep * fade; years(g, clamp((z - 0.035) / 0.035)); crowd(g, front); numbers(g); if (fade < 1) v._c.crowd.v = keep; guard(g, front);
      g.beginPath(); g.rect(ctx.box.x - 2 + (ctx.compact ? 26 * (1 - clamp(z / 0.05)) : 0), 0, W, H); g.clip(); const f = [G.X(me.b, me.e), G.Y(0.46)], up = clamp(front - me.b, 0, me.age) * G.s; anna(g, theme, { s: G.s }, [G.X(ANNA.b, E(ANNA.b)), G.Y(0.16)], v.anna, [f[0] + up, f[1] - up, say(told)]); mine(g, theme, { s: G.s }, f, 1, front, (1 - v.room) * (1 - smooth(z / 0.12)), false, told);
      g.restore();
    }
    if (v.dawn > 0) {
      let y = edge; for (const [p, k] of BANDS) { g.fillStyle = PART[p]; g.fillRect(0, y - 0.5, W, k * H + 1); y += k * H; }
      if (y < H) { g.save(); g.beginPath(); g.rect(0, y, W, H); g.clip(); busy = morning(g) || busy; g.restore(); }
    }
    return busy || ctx.step === 5 && ctx.stepTime < START + CLIMB + 1600;
  }
  const root = getComputedStyle(document.documentElement), PART = Object.fromEntries(BANDS.map(([p]) => [p, root.getPropertyValue('--p' + p).trim()]));

  function resize() {
    const p = ctx.phone, c = ctx.compact, b = ctx.box;
    C0 = fit(c ? (p ? 1899 : 1880) : 1878, 2027, 106, { l: c ? 26 : 8, r: 6, t: 26, b: 50 }); C1 = fit(p ? 1936 : c ? 1900 : 1890, 2027, 106, { l: c ? 26 : 8, r: p ? 92 : 134, t: 26, b: 50 });
    const x = b.x + (c ? 34 : 60), s = Math.min((b.r - x - (p ? 34 : 70)) / reach, (C0.y - b.y - 20) / 84); C5 = a => ({ x, y: C0.y, s: Math.min(s, (C0.y - b.y - 10) / (a + 4)) });
  }
  ctx.onPointer({
    move(p) {
      hover = -1; if (z < 0.97 || !G) { ctx.tip.hide(); return; } const e = lerp(G.lo, ALL, (p.x - ctx.box.x) / G.W) * 100; let best = 14;
      if (p.y > G.top - 8 && p.y < G.base) for (let i = Math.max(0, Math.floor(e - 220)); i < Math.min(N, e + 220); i++) { const d = Math.hypot(G.X(B[i], (i + 0.5) / 100) - p.x, G.Y(Q[i]) - p.y); if (d < best) { best = d; hover = i; } }
      if (hover < 0) { ctx.tip.hide(); return; } const y = B[hover], r = y < -8000 ? 1000 : y < 1000 ? 100 : y < 1900 ? 10 : 1, Y = Math.floor(y / r) * r;
      ctx.tip.show(p.x, p.y, `<b>Ten million people</b><br>born ${r > 1 ? 'around ' : 'in '}${Y < 0 ? fmt.int(-Y) + ' BC' : Y || 'the year 1'}${ALIVE[hover] ? `, now ${Math.floor(NOW - y)}` : ''}`);
    }, tap(p) { this.move(p); }, leave() { hover = -1; ctx.tip.hide(); },
  });
  ctx.numbers(() => ({ caption: 'Births since 190,000 BC. Up to 1950 the Population Reference Bureau’s estimate, then with the UN’s births added; the people alive are the PRB’s and, from 1950 on, the UN’s. 2026 is a projection.', head: ['up to', 'born, billion', 'share of all', 'alive, billion', 'dead per living person'], rows: [...PRB.slice(1, 9).map(([y, e, p]) => [y, e, p / 1e9]), ...[1950, 1968, 1985, 2000, 2010, 2026].map(y => [y, E(y + 0.5), w.at('pop', y) / 1e9])].map(([y, e, p]) => [y < 0 ? fmt.int(-y) + ' BC' : y === 1 ? 'year 1' : y, fmt.num(e, 1), fmt.pct(e / ALL), fmt.num(p, p < 0.1 ? 3 : 2), fmt.num((e - p) / p, p < 0.1 ? 0 : 1)]) }));
  ctx.out('ever', String(Math.floor(ALL))); await setMe(); z = wanted();
  return { step, frame, resize, leave: unseen, you() { const r = setMe(); if (me.mine && ctx.step === 0 && tale !== 'wait' && !ctx.still) tale = ctx.now + 200; return r; } }; // a new year: that line is lived, too
}
