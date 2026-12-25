// Chapter 8: the life table. A year is cut out of the Lexis diagram and lies down as the age axis; 1,000 newborns walk through it,
// whoever dies lies down where the walk ended, and the floor turns out to be a beam that balances at life expectancy.
// A crowd is 1,000 ages at death at even quantiles of the table, so its average is the table's life expectancy without any noise.

import { clamp, lerp, ease, smooth, follow, linear, fmt, font, text, line, dot, person, curve, ageGradient, ageStrip, data, demog, TODAY, outlook } from '../kit/index.js';

const N = 1000, DEEP = 7, LANES = Math.ceil(N / DEEP), RIBBONS = 100, TICKS = [0, 20, 40, 60, 80, 100];
const GRAUNT = [[0, 100], [6, 64], [16, 40], [26, 25], [36, 16], [46, 10], [56, 6], [66, 3], [76, 1], [80, 0]];
const WHO = { f: ['women', 'woman'], m: ['men', 'man'], b: ['people', 'person'] }, folk = (s, a) => (a < 18 ? { f: 'girls', m: 'boys', b: 'children' }[s] : WHO[s][0]);
const DE = 2023;

export default async function (ctx) {
  const { theme, ui } = ctx, { ink, ink2, ink3, ground } = theme;
  const [deu, swe] = await Promise.all([data.country('DEU'), data.sweden()]);

  // ---------------------------------------------------------------- the tables and their crowds
  /** Over 100 the data have one open group. With one rate for all of it the deaths would heap up at 100 and some would live to 130; so the rates rise on from 99, along a logistic curve that leaves the group its average. */
  function over100({ mx }) {
    const M = mx[100], [p, q] = [98, 99].map(x => Math.log(mx[x] / (1 - mx[x]))), A = Math.exp(1.5 * q - 0.5 * p); // A: the odds of the rate on the hundredth birthday
    if (!(A > 0 && A / (1 + A) < M)) return { left: t => Math.exp(-M * t), age: s => 100 - Math.log(s) / M };
    let lo = 1e-4, hi = 3, b; const left = t => ((1 + A) / (1 + A * Math.exp(b * t))) ** (1 / b);
    for (let k = 0; k < 22; k++) { b = (lo + hi) / 2; let e = 0; for (let t = 0.25; t < 50; t += 0.5) e += left(t) / 2; if (e > 1 / M) lo = b; else hi = b; }
    return { left, age: s => 100 + Math.log(((1 + A) * s ** -b - 1) / A) / b };
  }
  function crowd(lt) {
    const over = over100(lt), l = lt.lx[100], A = Float64Array.from({ length: N }, (_, i) => { const u = (i + 0.5) / N; return 1 - u < l ? over.age((1 - u) / l) : demog.sampleDeathAge(lt, u); });
    return { lt, over, A, e0: lt.e0, piles: {}, before: a => { let i = 0; while (i < N && A[i] < a) i++; return i; } };
  }
  /** deaths over years lived, 1751 to 1800 together */
  function pooled(y0, y1) { const d = new Float64Array(101), p = new Float64Array(101); for (let y = y0; y <= y1; y++) { const m = swe.mx(y), n = swe.pop(y); for (let x = 0; x < 101; x++) { d[x] += m[x] * n[x]; p[x] += n[x]; } } return d.map((v, x) => v / p[x]); }
  const G = crowd(demog.lifeTable(deu.mx(DE))), S = crowd(demog.lifeTable(pooled(1751, 1800)));
  const flu = crowd(demog.lifeTable(swe.mx(1918))), born18 = crowd(demog.lifeTable(demog.cohortRates(y => swe.mx(y), 1918.5)));

  /** heaps of dots: bins of B years with k columns each; the largest dots whose highest heap stays under `room` */
  function pile(c, P, room) {
    const key = [P.ppy.toFixed(2), room | 0]; if (c.piles[key]) return c.piles[key];
    let best, spare; const most = ctx.phone ? 4.6 : 8.6;
    for (const B of (P.ppy * P.far) / 104 > 5.5 ? [1] : [1, 2, 3, 4, 5]) for (let k = 1; k <= 6; k++) {
      const s = (B * P.ppy) / k; if (s > most || (best && s <= best.s)) continue;
      const n = {}, X = new Float32Array(N), R = new Float32Array(N); let top = 0;
      for (let i = 0; i < N; i++) { const b = Math.floor(c.A[i] / B), j = n[b] = (n[b] ?? -1) + 1, row = (j / k) | 0; X[i] = (b + ((j % k) + 0.5) / k) * B; R[i] = row + 0.5; top = Math.max(top, row + 1); }
      const sy = Math.min(s, room / top); const it = { s, sy, r: 0.47 * Math.sqrt(s * sy), X, R, top: top * sy }; if (sy > s * 0.72) best = it; else if (!spare || sy / s > spare.sy / spare.s) spare = it; // where it is tight the rows move a little closer
    }
    return (c.piles[key] = best || spare); // spare: a window too low for any good heap
  }

  // ---------------------------------------------------------------- the Lexis picture that is stopped: German lives since 1950, simulated from the UN's death rates, one for 250,000 people
  const lives = (() => {
    const r = demog.rng(8), out = [], per = 250e3, mem = {}, mx = y => (mem[y] ??= deu.mx(y));
    const add = (n, birth, from) => { for (let k = Math.floor(n / per + r()); k > 0; k--) { const b = birth + r(); out.push([b, from, demog.simulateLife(r, (x, y) => mx(y)[Math.min(100, x)], b, from)]); } };
    const p = deu.pop1(1950); for (let x = 0; x < 100; x++) add(p[x], 1949 - x, x + 0.5); for (let y = 1950; y <= DE; y++) add(deu.at('births', y), y, 0);
    return out;
  })();

  // ---------------------------------------------------------------- state
  const v = ctx.values({ graunt: 1, lexis: 0, one: 0, title: 0, beam: 0, wedge: 65, edge: 0, lines: 0, big: 0, two: 0, play: 0, far: 104 });
  const LAST = ctx.steps.length - 1, my = { id: 'DEU', year: DE, sex: 'f', age: 60, more: 10, c: null, name: 'Germany', est: DE };
  const hx = ctx.series(N), hy = ctx.series(N); // the crowd of the last step: every dot travels when the table changes
  let P, U, D, skip = false, tilt = 0, touched = false;
  const PATIENCE = 12000; let found = false, last = 0, auto = false; // step 3: the answer waits until the beam is level; after 12 s without a touch the wedge goes there by itself
  let came = false, seen = 1e9, from = null; // the last step, entered from the one before: the children of 1918 become the thousand of the reader's table
  const T = () => (skip || ctx.still ? 1e9 : ctx.stepTime);

  function layout() {
    const b = ctx.box, small = ctx.phone, place = (floor, H) => { const sp = H / LANES, x0 = b.x + 4 * sp + 4, X = linear([0, 104], [x0, b.r]); return { X, floor, H, sp, far: 104, ppy: X(1) - X(0) }; };
    const foot = small ? 76 : 118; P = place(b.b - foot, b.h - foot - (small ? 12 : 26)); P.f = small ? 13 : 15; P.big = small ? clamp(P.H * 0.08, 14, 24) : clamp(b.w * 0.052, 30, 44);
    const h = b.h / 2, low = small ? 50 : 88; U = place(b.y + h - low, h - low - (small ? 4 : 14)); D = place(b.b - low, h - low - (small ? 4 : 14));
    P.x = b.x + (small ? 26 : 34); P.V = Math.min((P.floor - b.y - (small ? 18 : 30)) / 104, (b.r - P.x - (small ? 96 : 236)) / 74); // the upright picture: its left edge, and pixels per year, with room for the running year beside it
    came = false; if (my.c) heap(0);
  }

  // ---------------------------------------------------------------- the walk
  /** ms at which the front of the crowd reaches an age, and the other way round; holds = [[age, ms], ...] */
  const walk = (start, per, holds = []) => ({ start, at: a => start + a * per + holds.reduce((s, [h, ms]) => s + (a > h ? ms : 0), 0), age: t => { t -= start; for (const [h, ms] of holds) { if (t <= h * per) break; t = Math.max(h * per, t - ms); } return clamp(t / per, 0, 112); } });
  const WG = walk(600, 70, [[1, 600], [65, 600]]), WS = walk(900, 38, [[1, 1300]]), W18 = walk(500, 52);
  const wobble = (r => { const o = Float32Array.from({ length: 2 * N }, () => (r() - 0.5) * 0.9); return i => o[i]; })(demog.rng(3));

  /** the column of those who walk: place j in it, right and down from the front */
  const slots = ({ sp, floor }) => [j => ((j % DEEP) - 3) * -sp + wobble(j) * sp, j => floor - (((j / DEEP) | 0) + 0.5 + 0.6 * wobble(N + j)) * sp];
  /** the crowd c walks over the floor of place P at time t; the dead ease down to their place in the heap and stay */
  function march(g, c, P, w, t, room, { alpha = 1, dim } = {}) {
    g.save(); const f = w.age(t), h = pile(c, P, room), { X, floor, sp } = P, k0 = g.globalAlpha * alpha; let i = 0;
    const [slotX, slotY] = slots(P), r0 = Math.max(0.8, sp * 0.4), r1 = h.r;
    let tone = -1; g.globalAlpha = k0;
    for (; i < N && c.A[i] <= f; i++) {
      const a = c.A[i], p = t > 1e8 ? 1 : ease.inOut(clamp((t - w.at(a)) / 900)), j = N - 1 - i, x = lerp(X(a) + slotX(j), X(h.X[i]), p), y = lerp(slotY(j), floor - h.R[i] * h.sy, p), r = lerp(r0, r1, p), n = a | 0;
      if (n !== tone) { if (tone >= 0) g.fill(); tone = n; g.beginPath(); g.fillStyle = theme.age(n); if (dim) g.globalAlpha = k0 * dim(n); }
      g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832);
    }
    if (tone >= 0) g.fill(); g.globalAlpha = k0;
    if (i < N) { const x = X(f), gather = smooth(t / Math.max(1, w.start - 100)); g.beginPath(); for (; i < N; i++) { const j = N - 1 - i; g.moveTo(x + slotX(j) + r0, slotY(j)); g.arc(x + slotX(j), slotY(j), r0, 0, 6.2832); } g.fillStyle = theme.age(f); g.globalAlpha = k0 * (w.gathered ? 1 : gather); g.fill(); }
    g.restore(); return f;
  }
  /** where everybody is at that moment, the same as march() draws them */
  function stand(c, P, w, t, room) {
    const f = w.age(t), h = pile(c, P, room), { X, floor, sp } = P, [slotX, slotY] = slots(P), r0 = Math.max(0.8, sp * 0.4);
    return Array.from({ length: N }, (_, i) => { const a = c.A[i], j = N - 1 - i, d = a <= f, p = d ? (t > 1e8 ? 1 : ease.inOut(clamp((t - w.at(a)) / 900))) : 0; return { x: lerp(X(Math.min(a, f)) + slotX(j), X(h.X[i]), p), y: lerp(slotY(j), floor - h.R[i] * h.sy, p), r: lerp(r0, h.r, p), a: d ? a : f }; });
  }
  /** the top of the crowd draws the survival curve behind it */
  function edge(g, c, P, upto, color, width = 2.5, alpha = 1, halo = false) { const n = Math.floor(Math.min(104, upto) * 2); if (alpha > 0.01) { const at = i => [P.X(i / 2), P.floor - P.H * demog.lxAt(c.lt, i / 2)]; if (halo) curve(g, n + 1, at, ground, width + 5, { alpha }); curve(g, n + 1, at, color, width, { alpha }); } }

  /** the year lying on the floor, with its ages; near the wedge the ages make room for its number */
  function strip(g, P, alpha = 1, wedge = null, size = ctx.phone ? 13 : 14) {
    if (alpha < 0.01) return; const end = lerp(100, P.far, smooth((P.far - 104) / 2)); ageStrip(g, P.X(0), P.X(end), P.floor, theme, { to: end, height: ctx.phone ? 5 : 7, alpha });
    for (const a of P.far < 110 ? TICKS : [...TICKS, 10 * Math.floor(P.far / 10)]) text(g, a ? String(a) : 'age 0', P.X(a), P.floor + (ctx.phone ? 19 : 25), { size, weight: 600, color: ink2, align: 'center', alpha: alpha * (wedge == null ? 1 : smooth((Math.abs(P.X(a) - P.X(wedge)) - (a ? 20 : 30)) / 14)) });
  }
  function wedge(g, P, a, alpha, { num, label, size = ctx.phone ? 24 : 38, color = ink } = {}) {
    if (alpha < 0.01) return; const x = P.X(a), y = P.floor + (ctx.phone ? 6 : 8), h = ctx.phone ? 22 : 34, w = h * 0.62; g.save(); g.globalAlpha *= alpha;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y + h); g.lineTo(x - w, y + h); g.closePath(); g.fillStyle = color; g.fill();
    if (num) { g.font = font(size, 800, 'display'); text(g, num, Math.min(x, (ctx.compact ? ctx.W - (ctx.phone ? 16 : 26) : ctx.box.r + 20) - g.measureText(num).width / 2), y + h + size * 0.92, { size, weight: 800, face: 'display', color, align: 'center' }); } // at age 100 it would reach the rail
    if (label) text(g, label, clamp(x, P.X(0) + 70, P.X(104) - 60), y + h + size * 0.92 + 18, { size: P === U || P === D || ctx.phone ? 13 : 15, color: ink2, align: 'center' });
    g.restore();
  }
  /** everything inside rides on the beam */
  function onBeam(g, P, a, angle, draw) { g.save(); const x = P.X(a), y = P.floor + 7; g.translate(x, y); g.rotate(angle); g.translate(-x, -y); draw(); g.restore(); }
  const level = (mean, a) => (Math.abs(mean - a) < 0.06 ? 0 : clamp((mean - a) * 0.0062, -0.1, 0.1) + Math.sign(mean - a) * 0.004);
  /** which country and year: large and quiet in the empty sky under the curve */
  function sky(g, name, lines, alpha, y = P.floor - P.H * (P.H < 250 ? 0.48 : 0.56)) { if (alpha < 0.01) return; const s = P.big, x = P.X(ctx.phone ? 9 : 7); text(g, name, x, y, { size: s, weight: 800, face: 'display', color: ink, alpha, halo: ground }); lines.forEach((l, i) => text(g, l, x, y + Math.max(s * 0.62, P.f + 2) + i * (P.f + 5) + 2, { size: P.f, color: ink2, alpha, halo: ground })); }

  // ---------------------------------------------------------------- step 0: Graunt
  function graunt(g, k) {
    if (k < 0.01) return; g.save(); g.globalAlpha *= k; const { x: x0 } = P, base = ctx.box.b - (ctx.phone ? 6 : 14), V = (base - ctx.box.y - (ctx.phone ? 28 : 50)) / 80, y = a => base - a * V, gap = Math.min(8.6, (ctx.box.r - x0 - (ctx.phone ? 30 : 66)) / 100), t = ctx.step <= 0 ? (ctx.step < 0 && !ctx.still ? 0 : T()) : 1e9, tall = Math.min(28, gap * 3.6), tight = V * 4 < 27, apart = Math.max(0, 14 - V * 4); // apart: 80 makes room for 76 on a low stage
    line(g, x0 - 8, y(0), ctx.box.r, y(0), theme.rule, 1.5);
    GRAUNT.forEach(([a, n], r) => {
      const p = r ? ease.inOut(clamp((t - 100 - r * 280) / 700)) : 1, [a0] = GRAUNT[Math.max(0, r - 1)], now = lerp(a0, a, p), yy = y(now); if (r && t < 100 + r * 280) return;
      for (let i = 0; i < n; i++) person(g, x0 + (i + 0.5) * gap, yy, tall, now, theme.age(now));
      text(g, String(a), x0 - 14, y(a) + 1 - (n ? 0 : apart), { size: P.f, weight: 600, color: ink2, align: 'right', alpha: p }); if (r && n) line(g, x0 - 8, y(a), x0 + n * gap, y(a), theme.rule, 1);
      text(g, n ? String(n) : 'nobody', x0 + n * gap + (n ? 10 : tight ? gap + (ctx.phone ? 26 : 34) : 0), y(a) + 1 - (n ? 0 : apart), { size: (ctx.phone ? 17 : 27) * (n ? 1 : 0.8), weight: 800, face: 'display', color: ink, alpha: smooth((p - 0.7) / 0.3) });
    });
    text(g, 'age', x0 - 14, y(80) - apart - (ctx.phone ? 15 : 22), { size: P.f, weight: 600, color: ink3, align: 'right' });
    const q = smooth((t - 3000) / 500), bx = x0 + (ctx.phone ? 56 : 53) * gap; // what he guessed and what he calculated
    for (const [lo, hi, s] of [[13, 69, ['ages 16 to 66:', 'filled in by', 'arithmetic']], [73, 82, ['a guess']], [2.5, 9.5, ['a guess']]]) { const xx = lo === 2.5 ? x0 + 64 * gap + (ctx.phone ? 40 : 66) : bx; g.save(); g.globalAlpha *= q; g.beginPath(); g.moveTo(xx - 6, y(lo)); g.lineTo(xx, y(lo)); g.lineTo(xx, y(hi)); g.lineTo(xx - 6, y(hi)); g.strokeStyle = ink; g.lineWidth = 1.5; g.stroke(); s.forEach((w, i) => text(g, w, xx + 11, (y(lo) + y(hi)) / 2 + (lo === 2.5 && ctx.box.w < 290 ? -4 : 5) + (i - (s.length - 1) / 2) * (P.f + 5), { size: P.f, weight: 600, color: ink })); g.restore(); }
    g.restore();
  }

  // ---------------------------------------------------------------- step 1: the year is cut out and lies down
  const wall = ctx.plate();
  function lexis(g, k) {
    if (k < 0.01) return; const t = ctx.step === 1 ? T() : ctx.step < 1 ? 0 : 1e9, { V, x: x0, X, floor } = P, end = DE + 1, y = a => floor - a * V, x = q => x0 + (q - 1950) * V;
    const run = clamp(t / 1500), now = ctx.step < 1 ? 2018 : lerp(2018, end, run), dim = smooth((t - 1750) / 350), turn = ease.inOut(clamp((t - 2150) / 1000)), gone = 1 - smooth((t - 2150) / 800);
    g.save(); g.globalAlpha *= k; const base = g.globalAlpha;
    if (gone > 0.01) {
      g.save(); g.globalAlpha = base * lerp(1, 0.16, dim) * gone;
      for (const a of TICKS) { line(g, x0, y(a), x(end), y(a), theme.rule, 1); text(g, a ? String(a) : 'age 0', x0 - 7, y(a) + 5, { size: Math.max(13, P.f - 1), weight: 600, color: ink2, align: 'right' }); }
      for (const q of ctx.phone ? [1950, 1980, 2010] : [1950, 1970, 1990, 2010]) text(g, String(q), x(q), floor + 22, { size: Math.max(13, P.f - 1), color: ink2, align: 'center' });
      wall(g, [V, x0, floor], q => { // the lives stand still: painted once, shown as far as the present has come
        q.strokeStyle = ageGradient(q, theme, y(0), y(100), 0.8); q.lineWidth = ctx.phone ? 1 : 1.6; for (const [b, from, die] of lives) { const a0 = Math.max(from, 1950 - b), a1 = Math.min(die, end - b); if (a1 > a0) { q.beginPath(); q.moveTo(x(b + a0), y(a0)); q.lineTo(x(b + a1), y(a1)); q.stroke(); } }
      }, { x1: x(now) });
      for (const [b, , die] of lives) if (b + die < now) { g.fillStyle = theme.age(die); g.beginPath(); g.arc(x(b + die), y(die), ctx.phone ? 1.2 : 2, 0, 6.3); g.fill(); }
      line(g, x(now), y(0), x(now), y(104), ink, 2, null); g.restore();
    }
    // the calendar, pushed along by the present. It stands between 80 and 100, where the ages of the column leave room, or beside them
    const z = ctx.phone ? 34 : Math.min(84, V * 18); text(g, String(Math.min(DE, Math.floor(now))), x(end) + (ctx.phone ? 8 : 18) + (V * 20 < z * 0.72 + 14 ? 36 : 0), y(84), { size: z, weight: 800, face: 'display', color: ink, alpha: 1 - turn });
    // the column of 2023: foot at its left end, its ages ride along
    const cut = smooth((t - 1500) / 250); if (cut > 0.01) {
      g.globalAlpha = base * cut; const fx = lerp(x(DE), X(0), turn), len = lerp(100 * V, X(100) - X(0), turn), ang = lerp(-Math.PI / 2, 0, turn), wide = ctx.phone ? 5 : 7;
      g.save(); g.translate(fx, floor); g.rotate(ang); ageStrip(g, 0, len, 0, theme, { height: wide }); g.restore();
      for (const a of TICKS) { const d = (a / 100) * len; text(g, a ? String(a) : 'age 0', fx + Math.cos(ang) * d + (1 - turn) * (wide + 22), floor + Math.sin(ang) * d + lerp(5, ctx.phone ? 19 : 25, turn), { size: Math.max(13, P.f - 1), weight: 600, color: ink2, align: 'center', alpha: turn < 0.02 && a === 0 ? 0 : 1 }); }
    }
    // what the year does to people of each age, and the crowd that is about to meet it
    const up = ease.out(clamp((t - 3100) / 800)) * (ctx.step === 1 ? 1 : 0); if (up > 0.01) {
      const m = G.lt.qx, h = (P.H * 0.86) / 0.4, w = P.ppy * 0.8; for (let a = 0; a < 100; a++) { const s = m[a] * h * up; if (s > 0.4) { g.fillStyle = theme.age(a); g.fillRect(X(a) + P.ppy * 0.1, floor - s, w, s); } }
      const show = smooth((t - 3500) / 500), y0 = floor - Math.max(P.H * 0.56, 110), L = ctx.phone ? [[40, 26], [70, ctx.box.w < 290 ? 14 : 40], [90, 0]] : [[20, 30], [40, 30], [60, 40], [80, 50], [90, 0]];
      for (const [a, up2] of L) { const n = 1000 * m[a], yy = floor - m[a] * h - (up2 || 12), xx = X(a + 0.5); if (up2) line(g, xx, floor - m[a] * h - 4, xx, yy + 4, ink3, 1.2); text(g, n < 1 && a < 30 ? 'fewer than 1' : fmt.int(n), xx + (up2 ? 0 : -8), yy - 16, { size: ctx.phone ? 18 : 24, weight: 800, face: 'display', color: ink, align: up2 ? 'center' : 'right', alpha: show, halo: ground }); text(g, `at ${a}`, xx + (up2 ? 0 : -8), yy, { size: P.f, color: ink2, align: up2 ? 'center' : 'right', alpha: show, halo: ground }); }
      text(g, 'Of 1,000 people of each age,', X(ctx.phone ? 9 : 7), y0 + (ctx.phone ? 17 : 30), { size: P.f, color: ink2, alpha: show }); text(g, `so many die within the year${ctx.phone ? '' : ' (UN estimate)'}`, X(ctx.phone ? 9 : 7), y0 + (ctx.phone ? 34 : 50), { size: P.f, color: ink2, alpha: show });
      text(g, 'Germany, 2023', X(ctx.phone ? 9 : 7), y0, { size: P.big, weight: 800, face: 'display', color: ink, alpha: show });
    }
    g.restore();
  }

  // ---------------------------------------------------------------- step 4: lives become lines, lines share their years
  const R = (() => { // ten neighbours in the order of death make one line; what lies beyond the mean travels, the longest to the shortest
    const len = Array.from({ length: RIBBONS }, (_, r) => { let s = 0; for (let i = 0; i < 10; i++) s += G.A[N - 1 - r * 10 - i]; return s / 10; }), mean = len.reduce((a, b) => a + b) / RIBBONS, bits = [];
    let i = 0, j = RIBBONS - 1, top = len[0], gap = len[j];
    while (i < j) { const give = top - mean, need = mean - gap, q = Math.min(give, need); if (q > 1e-6) bits.push({ i, j, from: top - q, to: gap, q }); top -= q; gap += q; if (top - mean < 1e-6) top = len[++i]; if (mean - gap < 1e-6) gap = len[--j]; }
    return { len, mean, bits };
  })();
  function ribbons(g, k) {
    if (k < 0.01) return; const t = ctx.step === 4 ? T() : 1e9, { X, floor, H } = P, pitch = H / RIBBONS, lw = pitch * 0.74, y = r => floor - (r + 0.5) * pitch, h = pile(G, P, roomG());
    g.save(); g.globalAlpha *= k; const fly = i => ease.inOut(clamp((t - (N - 1 - i) * 0.5) / 900)), grow = ease.inOut(clamp((t - 900) / 1100)), share = q => ease.inOut(clamp((t - 3700 - q * 1500) / 1300)), rate = smooth((t - 900) / 300);
    g.fillStyle = ageGradient(g, theme, X(0), X(100), 1, true);
    if (grow > 0) for (let r = 0; r < RIBBONS; r++) { const x1 = X(t > 3700 ? Math.min(R.len[r], R.mean) : R.len[r]), x0 = lerp(x1, X(0), grow); g.fillRect(x0, y(r) - lw / 2, x1 - x0, lw); }
    if (t > 3700) R.bits.forEach((b, n) => { const p = share(n / R.bits.length), x0 = X(lerp(b.from, b.to, p)), yy = y(b.i) + (y(b.j) - y(b.i)) * p; g.fillRect(x0, yy - lw / 2, X(b.q) - X(0), lw); });
    if (t < 1300) for (let i = 0; i < N; i++) { const p = fly(i), a = G.A[i], r = ((N - 1 - i) / 10) | 0; g.fillStyle = theme.age(a); g.beginPath(); g.arc(lerp(X(h.X[i]), X(R.len[r]), p), lerp(floor - h.R[i] * h.sy, y(r), p), lerp(h.r, lw / 2, p), 0, 6.3); g.fill(); }
    const e = smooth((t - 1900) / 500), done = smooth((t - 6400) / 400); edge(g, G, P, 104, ink, 2.5, e * lerp(1, 0.45, done) * rate);
    g.globalAlpha *= e;
    if (done < 1) text(g, ctx.phone ? 'survival curve' : 'the survival curve', X(104), floor - H * (ctx.phone ? 0.82 : 0.6), { size: P.f + 1, weight: 700, color: ink, align: 'right', halo: ground, alpha: 1 - smooth((t - 3500) / 400) });
    if (done > 0) { const xe = X(R.mean); g.save(); g.globalAlpha *= done; line(g, xe, floor, xe, floor - H - 4, ink, 2.5); text(g, fmt.num(R.mean, 1) + ' years each', xe, floor - H - 10, { size: ctx.phone ? 20 : 30, weight: 800, face: 'display', color: ink, align: 'right' }); g.restore(); }
    text(g, 'one line, ten lives', X(0), floor - H - 8, { size: P.f, color: ink2, alpha: 1 - done });
    g.restore();
  }

  // ---------------------------------------------------------------- steps 2, 3, 5, 6
  const roomG = () => P.H * (ctx.phone ? 0.6 : 0.7), roomS = () => P.H * (ctx.phone ? 0.72 : 0.94);
  function newborns(g, k) { // step 1, waiting: the same column that sets off in step 2
    if (ctx.step !== 1) return; const s = smooth((T() - 3100) / 700); if (s > 0.01) { WG.gathered = true; march(g, G, P, WG, 0, roomG(), { alpha: s * k }); text(g, '1,000 newborns, waiting', P.X(0) + 4 * P.sp + 10, P.floor - P.H + 12, { size: P.f, weight: 600, color: ink2, alpha: s * k }); }
  }
  function walkGermany(g) {
    const t = T(), k = v.one, f = WG.age(t), { X, floor, H, sp } = P; WG.gathered = true;
    strip(g, P, k); sky(g, 'Germany, 2023', ['UN estimate. Each dot is', 'one of 1,000 newborns.'], k);
    g.save(); g.globalAlpha *= k; march(g, G, P, WG, t, roomG()); edge(g, G, P, f, ink, 2.5, 1, true);
    const x = X(f) + 4 * sp + 14, push = 1 - smooth((x - (ctx.box.r - (ctx.phone ? 92 : 170))) / 30), alive = f < 1 ? 1000 - (f > 0 ? 3 * smooth(f) : 0) : 1000 * demog.lxAt(G.lt, f), big = ctx.phone ? 30 : 60;
    text(g, fmt.int(alive), x, floor - H + big * 0.95, { size: big, weight: 800, face: 'display', color: ink, alpha: push }); text(g, `alive at ${Math.floor(f)}`, x + 2, floor - H + big * 0.95 + P.f + 7, { size: P.f + 1, weight: 600, color: ink2, alpha: push });
    for (const [a, dx, dy, al] of ctx.phone ? [[65, -10, 30, 'right'], [80, 11, -20, 'left']] : [[65, -14, 42, 'right'], [80, 16, -28, 'left']]) { const s = smooth((t - WG.at(a) - (a > 70 ? 900 : 200)) / 400), yy = floor - H * demog.lxAt(G.lt, a), ly = a > 70 ? Math.min(yy + dy, floor - pile(G, P, roomG()).top - P.f - 11) : yy + dy; if (s < 0.01) continue; dot(g, X(a), yy, 5, ink, ground, 2); text(g, fmt.int(1000 * demog.lxAt(G.lt, a)), X(a) + dx, ly, { size: ctx.phone ? 19 : 28, weight: 800, face: 'display', color: ink, align: al, alpha: s, halo: ground }); text(g, `reach ${a}`, X(a) + dx, ly + P.f + 3, { size: P.f, weight: 600, color: ink2, align: al, alpha: s, halo: ground }); }
    g.restore(); return t < WG.at(112);
  }
  function beamGermany(g) {
    const k = v.one; if (k < 0.01) return; const ok = level(G.e0, v.wedge) === 0, s = smooth(1 - Math.abs(tilt) / 0.01) * +ok; if (s > 0.5) solved();
    g.save(); g.globalAlpha *= k; sky(g, 'Germany, 2023', ok && s > 0.5 ? [] : ['UN estimate. Drag the wedge', 'until the beam lies level.'], 1 - s);
    onBeam(g, P, v.wedge, tilt, () => { strip(g, P, 1, v.wedge); march(g, G, P, WG, 1e9, roomG()); });
    wedge(g, P, v.wedge, v.beam, { num: fmt.num(v.wedge, 1), label: ok ? 'the beam is level' : touched ? '' : 'drag me' });
    if (s > 0) { const x = P.X(ctx.phone ? 8 : 6), y = P.floor - Math.max(P.H * 0.5, 88), z = ctx.phone ? 60 : 128; text(g, fmt.num(G.e0, 1), x, y, { size: z, weight: 800, face: 'display', color: ink, alpha: s }); text(g, 'years: life expectancy at birth,', x + 4, y + z * 0.3, { size: P.f + 2, weight: 600, color: ink, alpha: s }); text(g, 'Germany, 2023 (UN estimate)', x + 4, y + z * 0.3 + P.f + 8, { size: P.f + 2, color: ink2, alpha: s }); }
    g.restore();
  }
  const answer = ctx.$('.answer'), solved = () => { if (found && !answer.classList.contains('wait')) return; found = true; answer.classList.remove('wait'); if (ctx.step === 3) ctx.describe((told = LEVEL)); };
  answer.classList.add('wait');
  const reach20 = (() => { const i = S.before(20); let s = 0; for (let j = i; j < N; j++) s += S.A[j]; return s / (N - i); })();
  function sweden(g) {
    const k = v.one, t = ctx.step === 5 ? T() : 1e9, six = ctx.step === 6, t6 = six ? T() : 0, { X, floor, H } = P, f = WS.age(t); if (k < 0.01) return false;
    WS.gathered = false; g.save(); g.globalAlpha *= k; const c20 = six ? smooth((t6 - 200) / 500) : 0, h = pile(S, P, roomS());
    if (six) wedge(g, P, S.e0, 0.22 * smooth((t6 - 1200) / 500)); onBeam(g, P, v.wedge, tilt, () => { strip(g, P, 1, v.beam > 0.5 ? v.wedge : null); march(g, S, P, WS, t, roomS(), { dim: c20 > 0 ? n => (n < 20 ? lerp(1, 0.16, c20) : 1) : null }); });
    const fin = smooth((t - WS.at(96)) / 600), a = v.wedge, bx = X(a), most = Math.min(ctx.phone ? 96 : 210, H * 0.34), room = h.top + (ctx.phone ? 2 : -58); // room: up to the words beside the tower
    const up = Math.max(ctx.phone ? 86 : h.s * 7 + 76, Math.min(H * 0.3, room - most * 0.77)), big = lerp(Math.min(most, (room - up) / 0.77), most, c20), by = floor - lerp(up, Math.max(H * 0.36, 106), c20);
    if (!six) {
      const s1 = smooth((t - WS.at(1) - 500) / 400), ty = floor - h.top, tx = X(1) + (ctx.phone ? 10 : 16); // the number first, then the text pauses
      if (ctx.phone) { const w = text(g, '205', tx - 8, ty - 8, { size: 24, weight: 800, face: 'display', color: ink, alpha: s1 }); text(g, 'die before their first birthday', tx + w, ty - 9, { size: 14, weight: 600, color: ink2, alpha: s1 }); }
      else { text(g, '205', tx, ty + 24, { size: 36, weight: 800, face: 'display', color: ink, alpha: s1 }); text(g, 'of 1,000 die before their first birthday', tx + 1, ty + 45, { size: P.f, weight: 600, color: ink2, alpha: s1 }); }
      const today = i => [X(i + 0.5), floor - (1000 * G.lt.dx[i] * h.s * h.sy) / P.ppy], s3 = smooth((t - WS.at(104)) / 500); curve(g, 100, today, ink3, 1.5, { alpha: s3 }); text(g, 'Germany, 2023', X(ctx.phone ? 90 : 88), floor - (43 * h.s * h.sy) / P.ppy - 9, { size: Math.max(13, P.f - 1), color: ink2, align: 'center', alpha: s3 });
      const s2 = smooth((t - WS.at(98)) / 400), y0 = floor - h.s * 7 - 10; g.save(); g.globalAlpha *= s2; g.beginPath(); g.moveTo(X(30), y0 + 6); g.lineTo(X(30), y0); g.lineTo(X(40), y0); g.lineTo(X(40), y0 + 6); g.strokeStyle = ink; g.lineWidth = 1.5; g.stroke(); text(g, '6 in 100 die in their thirties', X(35), y0 - 9, { size: P.f + 1, weight: 700, color: ink, align: 'center', halo: ground }); g.restore();
    }
    if (fin > 0) {
      const num = six && a > 36.5 ? Math.round(a) : 36; text(g, String(num), bx, by, { size: big, weight: 800, face: 'display', color: ink, align: 'center', alpha: fin });
      const lab = six ? (ctx.phone ? ['average age at death', 'from age 20 on'] : ['average age at death of those who reached 20']) : ['life expectancy at birth']; const show = six ? smooth((t6 - 2200) / 400) : 1; lab.forEach((w, i) => text(g, w, bx, by + (ctx.phone ? 20 : 34) + i * (P.f + 4), { size: P.f + 2, weight: 600, color: ink2, align: 'center', alpha: fin * show, halo: ground }));
      text(g, 'Sweden, 1751 to 1800', six ? X(ctx.phone ? 1 : 0) : X(104), ctx.box.y + (ctx.phone ? 14 : 26), { size: ctx.phone ? 17 : 30, weight: 800, face: 'display', color: ink, align: six ? 'left' : 'right', alpha: fin });
    }
    if (six) { const s = smooth((t6 - 2300) / 500), y0 = floor - h.s * 7 - 14, x0 = X(20), x1 = lerp(x0, X(reach20), ease.inOut(clamp((t6 - 2200) / 700))); g.save(); g.globalAlpha *= s; line(g, x0, y0, x1, y0, ink, 2); for (const x of [x0, x1]) line(g, x, y0 - 6, x, y0 + 6, ink, 2); text(g, '39 more years on average', (x0 + X(reach20)) / 2, y0 - 10, { size: P.f + 1, weight: 700, color: ink, align: 'center', halo: ground }); g.restore(); }
    wedge(g, P, a, v.beam, { num: six && a > 36.5 ? fmt.num(a, 1) : '35.9', label: six && a > 50 ? '' : six ? '' : 'few lie here' });
    g.restore(); return ctx.step === 5 ? t < WS.at(120) : t6 < 3200;
  }

  // ---------------------------------------------------------------- step 7: the table of 1918 and the children of 1918
  function two(g, k) {
    if (k < 0.01) return false; const out = came && ctx.step === LAST, t = ctx.step === 7 ? (seen = T()) : out ? seen : 1e9; W18.gathered = false; g.save(); g.globalAlpha *= k;
    for (const [Q, c, name, sub] of [[U, flu, 'The table of 1918', ctx.phone ? 'its death rates for ever' : 'the death rates of that year, for ever'], [D, born18, 'The children of 1918', ctx.phone ? 'the lives they had' : 'the rates they really met, up to today']]) {
      const f = W18.age(t), s = smooth((t - W18.at(clamp(c.e0 + 12, 0, 100))) / 500), low = Q.H < 100, z = low ? 16 : ctx.phone ? 19 : 30, high = Q === U, side = high ? 'right' : 'left', x = high ? Q.X(100) : Q.X(ctx.phone ? 6 : 5), y = Q.floor - Q.H * (high ? (low ? 0.88 : 0.82) : ctx.phone ? 0.43 : 0.48); // the first name stands above its curve, the second below
      const goes = out && !high; if (!goes) strip(g, Q, 1, s > 0.5 ? c.e0 : null, 13); edge(g, c, Q, f, ink3, 1.5); if (!goes) march(g, c, Q, W18, t, Q.H * 0.62); // the lower thousand go on to the last step
      const fade = clamp((Q.X(f) - Q.X(44)) / 60); text(g, name, x, y, { size: z, weight: 800, face: 'display', color: ink, alpha: fade, halo: ground, align: side }); text(g, sub, x + (high ? 0 : 1), y + z * 0.75 + 2, { size: ctx.phone ? 13 : 15, color: ink2, alpha: fade, halo: ground, align: side });
      if (!goes) wedge(g, Q, c.e0, s, { num: fmt.num(c.e0, 0), size: ctx.phone ? 24 : 40 });
    }
    g.restore(); return t < W18.at(118);
  }

  // ---------------------------------------------------------------- step 8: any table, and the chance to live n more years
  const TOP = () => Math.min(ctx.phone ? 0.72 : 0.84, (P.floor - ctx.box.y - (ctx.phone ? 64 : 108)) / P.H); // where the grips of the two markers are: below the line that names the table
  /** the same floor with an axis that ends at another age */
  const sight = (far = v.far) => { const X = linear([0, far], [P.X(0), P.X(104)]); return { ...P, X, far, ppy: X(1) - X(0) }; };
  function heap(dur = 700) { const far = Math.max(104, my.c.A[N - 1] - 3), h = pile(my.c, sight(far), P.H * (TOP() - (ctx.phone ? 0.08 : 0.06))), y = Float64Array.from(h.R, r => r * h.sy); my.r = h.r; v.to({ far }, { dur }); if (dur) { hx.to(h.X, { dur }); hy.to(y, { dur }); } else { hx.set(h.X); hy.set(y); } } // a few dots may stand past the end of the axis, three years are free in every window
  let asked = 0;
  async function table(dur = 700) {
    came = false; const n = ++asked, src = my.id === 'SWE' ? swe : my.id === 'FRA' ? await data.france() : await data.country(my.id), place = await data.country(my.id); if (n !== asked) return;
    const from = src.years?.[0] ?? data.FIRST; my.est = src.est ?? data.EST; my.name = place.name; my.year = clamp(my.year, from, 2100); if (yearCtl) { yearCtl.bounds(from, 2100); yearCtl.set(my.year); }
    const of = s => demog.lifeTable(src.mx(my.year, s), { sex: s, ax0: src.years ? undefined : place.at(s === 'b' ? 'a0' : 'a0' + s, my.year) }), first = !my.c;
    my.c = crowd(of(my.sex)); my.even = Object.fromEntries(['f', 'm', 'b'].map(s => { const c = s === my.sex ? my.c : crowd(of(s)), p = a => chance(c, a, 10); let a = 98; while (a && p(a) < 0.5) a--; if (0.5 - p(a + 1) < p(a) - 0.5) a++; return [s, Math.abs(p(a) - 0.5) < 0.05 ? a : null]; })); // the last age at which half live on; the men of Cambodia in 1977 had none
    if (P) heap(first ? 0 : dur); ctx.invalidate();
  }
  let told = ''; const youAge = () => { const a = ctx.you.age(); return a != null && a >= 0 && a < 100 ? Math.floor(a) : null; };
  const arrive = () => { came = !skip && !ctx.still && !!my.c && !!D; from = came ? stand(born18, D, W18, seen, D.H * 0.62) : null; };
  const reached = (c, a) => (a > 100 ? c.lt.lx[100] * c.over.left(a - 100) : demog.lxAt(c.lt, a)), chance = (c, a, n) => reached(c, a + n) / reached(c, a) || 0;
  function play(g, k) {
    if (k < 0.01 || !my.c) return false; const Z = sight(), { X, floor, H } = Z, a0 = my.age, a1 = my.age + my.more, p = chance(my.c, a0, my.more), future = my.year > my.est, small = ctx.phone, r = my.r, top = floor - H * TOP(); g.save(); g.globalAlpha *= k; const base = g.globalAlpha;
    // the way in: the thousand of 1918 take their new places, the first marker comes down, the second leaves it and pulls the ten years open
    const t = came ? T() : 1e9, m = ease.inOut(clamp((t - 250) / 900)), down = ease.out(clamp((t - 1200) / 300)), pull = ease.inOut(clamp((t - 1500) / 700)), calm = smooth((t - 2200) / 300), way = m < 1 && from, reach = lerp(a0, a1, pull), pale = [lerp(1, 0.13, down), 0.42, 1];
    const Q = way ? { X: a => lerp(D.X(a), X(a), m), floor: lerp(D.floor, floor, m), far: lerp(104, v.far, m) } : Z, mean = way ? lerp(born18.e0, my.c.e0, m) : my.c.e0;
    g.fillStyle = theme.a('ink', 0.055); g.fillRect(X(a0), top, X(Math.min(v.far, reach)) - X(a0), floor - top);
    strip(g, Q, 1, mean, way ? 13 : undefined); let tone = -1, key = -1; const open = () => { if (tone < 0) return; if (future) g.stroke(); else g.fill(); };
    for (let i = 0; i < N; i++) { // dim: died before that age; paler: die within the window; full: live on
      const q0 = way ? ease.inOut(clamp((t - 250 - (200 * i) / N) / 700)) : 1, was = q0 < 1 ? from[i] : null, a = was ? lerp(was.a, my.c.A[i], q0) : my.c.A[i], z = a < a0 ? 0 : a < reach ? 1 : 2, n = a | 0; if (n !== tone || z !== key) { open(); tone = n; key = z; g.beginPath(); g.globalAlpha = base * pale[z]; g.fillStyle = g.strokeStyle = theme.age(n); g.lineWidth = Math.max(0.8, r * 0.36); }
      let x = X(hx.v[i]), y = floor - hy.v[i], q = future ? r * 0.8 : r; if (was) { x = lerp(was.x, x, q0); y = lerp(was.y, y, q0); q = lerp(was.r, q, q0); } g.moveTo(x + q, y); g.arc(x, y, q, 0, 6.2832);
    }
    open(); g.globalAlpha = base;
    const mine = youAge() === a0, c0 = mine ? theme.you : ink, big = small ? 17 : 22, lim = ctx.compact ? ctx.W - 30 : ctx.box.r + 12, wide = (s, ...f) => { g.font = font(...f); return g.measureText(s).width; };
    let before = 0, after = lim, above = lim; // what the two numbers leave free for words: up to the first, from the second on, over them
    for (const [second, a, c] of [[false, a0, c0], [true, reach, ink]]) {
      const k2 = second ? clamp(pull * 12 - 0.6) : down; if (a > v.far || k2 <= 0) continue; const x = X(a), you = `you, ${a}`, s = !second && mine && wide(you, big, 800, 'display') < x - 18 ? you : String(Math.round(a)), w = wide(s, big, 800, 'display'), over = second && x + 14 + w > lim, end = Math.min(lim, x + w / 2);
      if (over) above = end - w - 8; else if (second) after = x + w + 24; else before = x - w - 24; g.save(); g.globalAlpha = base * k2; g.translate(0, second ? 0 : (down - 1) * 60); line(g, x, floor, x, top, c, 2); dot(g, x, top, small ? 8 : 9, c, ground, 2); text(g, s, over ? end : x + (second ? 14 : -14), over ? top - 14 : top + 6, { size: big, weight: 800, face: 'display', color: c, align: !second || over ? 'right' : 'left', halo: ground }); g.restore();
    }
    const z = small ? 30 : 66, x = X(0) - 2, y = ctx.box.y + z * 0.78, w = WHO[my.sex], all = p < 0.005 || p >= 0.995 ? 1000 : 100, n = fmt.int(Math.round(all * p)), of = `of ${fmt.int(all)} ${a0 ? '' : 'newborn '}${folk(my.sex, a0)}${a0 ? ` aged ${a0}` : ''}`, even = my.more === 10 && my.age === my.even[my.sex];
    g.globalAlpha = base * calm; const wn = text(g, n, x, y, { size: z, weight: 800, face: 'display', color: ink }); text(g, of, x + wn + 10, y - z * 0.4, { size: small ? 15 : 20, weight: 700, color: ink }); text(g, `live ${my.more === 1 ? 'one more year' : (my.more === 10 ? 'ten' : my.more) + ' more years'}`, x + wn + 10, y - z * 0.4 + (small ? 18 : 25), { size: small ? 15 : 20, weight: 700, color: ink }); g.globalAlpha = base;
    if (ctx.step === LAST) { const s = `Ages at death in the life table of ${my.name}, ${my.year}. ${n} ${of} live ${my.more} more ${my.more === 1 ? 'year' : 'years'}.`; if (s !== told) ctx.describe((told = s)); }
    const name = `${my.name}, ${my.year}`, src = future ? ', projection' : my.id === 'SWE' || my.id === 'FRA' ? '' : ', UN estimate', who = [`${name}, ${my.sex === 'b' ? 'both sexes' : w[0]}${src}`, name + src].find(s => x + 1 + wide(s, P.f) < above) ?? name; text(g, who, x + 1, y + (small ? 23 : 34), { size: P.f, color: ink2, alpha: smooth((t - 900) / 300) }); // beside a long name there is no room for the sex, which the sentence above names too
    if (even && calm > 0) { // in one line or in two, before the first marker or behind the second
      const size = small ? 14 : 20, y1 = y + (small ? 43 : 66), A = `At ${a0}, ten more years`, B = 'are an even bet.', O = { f: 'm', m: 'f' }[my.sex], o = small || my.even[O] == null ? '' : `For ${folk(O, my.even[O])} it is ${my.even[O]}.`;
      const at = [[x + 1, y1 + 14 < top ? lim : before], [after, lim]].flatMap(([l, r]) => [[`${A} ${B}`], [A, B]].map(L => [L, l, r])).find(([L, l, r]) => l + wide(L[0], size, 700) < r);
      g.globalAlpha = base * calm; if (at) [...at[0], o].forEach((s, i) => text(g, s, at[1], y1 + i * (small ? 18 : 26), { size, weight: 700, color: ink })); g.globalAlpha = base;
    }
    wedge(g, Q, mean, 1, { num: fmt.num(mean, way ? 0 : 1), label: way ? '' : 'life expectancy at birth' }); g.restore(); if (came && t > 2600) came = false; return came;
  }

  // ---------------------------------------------------------------- controls
  const setWedge = a => { touched = true; auto = false; last = ctx.stepTime; if (Math.abs(a - G.e0) < (keys && !held ? 0.06 : 0.45)) a = G.e0; v.set({ wedge: a }); wedgeCtl.set(a); }; // the balance draws a dragged wedge to it; the arrow keys go past it in tenths
  const wedgeCtl = ui.range(ctx.controls('.controls.beam'), { label: 'Wedge at age', min: 40, max: 100, step: 0.1, value: 65, format: a => fmt.num(a, 1), on: setWedge });
  let keys = false; for (const e of ['keydown', 'pointerdown']) wedgeCtl.input.addEventListener(e, () => (keys = e === 'keydown'));
  const box = ctx.controls('.controls.play'), setAge = a => { came = false; my.age = clamp(Math.round(a), 0, 99); ageCtl.set(my.age); ctx.invalidate(); }, setMore = n => { came = false; my.more = clamp(Math.round(n), 1, 60); moreCtl.set(my.more); ctx.invalidate(); };
  let yearCtl; const countryCtl = ui.country(box, { about: 'deaths', on: id => { my.id = id; if (id === ctx.you.get()?.country) twoNumbers(); return table(); } });
  yearCtl = ui.range(box, { label: 'Death rates of', min: 1950, max: 2100, step: 1, value: DE, on: y => { my.year = y; table(250); } });
  const sexCtl = ui.choice(box, { label: 'Of', options: [['f', 'women'], ['m', 'men'], ['b', 'everybody']], value: 'f', on: s => { my.sex = s; table(); } });
  const ageCtl = ui.range(box, { label: 'Age now', min: 0, max: 99, step: 1, value: my.age, on: setAge }), moreCtl = ui.range(box, { label: 'More years', min: 1, max: 60, step: 1, value: 10, on: setMore });

  /** the reader's two numbers: the table of 2023 against their own cohort */
  async function twoNumbers() {
    const p = ctx.you.get(), born = p?.born ?? 1985, c = await data.country(p?.country ?? 'DEU').catch(() => deu); if (p !== ctx.you.get()) return;
    const age = Math.max(0, TODAY - born - 0.5), o = outlook(c, born);
    const now = s => { const lt = demog.lifeTable(c.mx(DE, s), { sex: s }); return Math.floor(demog.ageAtSurvival(lt, demog.lxAt(lt, age) / 2)); };
    ctx.$('.two').classList.toggle('mine', p?.country === c.id);
    ctx.out('two', `Of the women born in ${c.the} in ${born} and alive today, half would pass ${now('f')} at the rates of 2023. With the UN’s projection, half are expected to pass ${Math.floor(o.f)}. For men it is ${now('m')} and ${Math.floor(o.m)}.`);
  }
  function reader(p) { setAge(youAge() ?? 60); countryCtl.set(p?.country ?? ctx.home, true); twoNumbers(); }
  await table(0); reader(); // Germany first: then there is a table whatever does not arrive

  const near = p => { if (ctx.step === 3) return Math.abs(p.x - P.X(v.wedge)) < 40 && p.y > P.floor - 20 ? 'wedge' : null; if (ctx.step !== LAST || p.y > P.floor + 10 || p.y < P.floor - P.H * TOP() - 26) return null; const { X } = sight(), d0 = Math.abs(p.x - X(my.age)), d1 = Math.abs(p.x - X(my.age + my.more)); return Math.min(d0, d1) > (p.touch && p.y > P.floor - P.H * TOP() + 40 ? 10 : 24) ? null : d0 <= d1 ? 'age' : 'more'; };
  let held = null;
  ctx.onPointer({
    move(p) {
      const n = near(p); ctx.cursor(n ? 'grab' : ''); const s = ctx.step, c = s === 2 || s === 3 ? G : s === 5 || s === 6 ? S : s === LAST ? my.c : null, a = Math.floor((s === LAST ? sight() : P).X.invert(p.x));
      if (n || p.touch || !c || a < 0 || a > 99 || p.y > P.floor + 8 || p.y < P.floor - P.H * 0.5 || (s === 2 && T() < WG.at(105)) || (s === 5 && T() < WS.at(110))) { ctx.tip.hide(); return; }
      ctx.tip.show(p.x, p.y, `<b>${fmt.num(1000 * c.lt.dx[a], c.lt.dx[a] < 0.01 ? 1 : 0)}</b> of 1,000 die at ${a}.<br>${fmt.int(1000 * c.lt.lx[a])} reach ${a}, with ${fmt.num(c.lt.ex[a], 1)} years ahead on average`);
    },
    leave() { ctx.tip.hide(); }, grab(p) { held = near(p); if (held) { ctx.tip.hide(); ctx.cursor('grabbing'); } return held; },
    drag(p) { const a = (held === 'wedge' ? P : sight()).X.invert(p.x); if (held === 'wedge') setWedge(clamp(a, 40, 100)); else if (held === 'age') setAge(a); else setMore(a - my.age); }, drop() { held = null; ctx.cursor(''); },
  });

  // ---------------------------------------------------------------- steps
  function step(i, prev) {
    skip = prev > i || prev < 0 && i > 2; ctx.tip.hide(); const q = { dur: 500 }, late = { dur: 500, delay: 250 };
    v.to({ graunt: +(i === 0) }, q); v.to({ lexis: +(i === 1) }, { dur: i === 1 ? 500 : 250 }); v.to({ lines: +(i === 4) }, { dur: i === 4 ? 0 : 400 }); came = false; if (i === LAST && prev === 7) arrive();
    if (came) { v.to({ two: 0 }, { dur: 250 }); v.set({ play: 1 }); } else if (i === 7 && prev === LAST) { v.to({ play: 0 }, { dur: 200 }); v.to({ two: 1 }, { dur: 300, delay: 200 }); } else v.to({ two: +(i === 7), play: +(i === LAST) }, i >= 7 ? late : { dur: 250 });
    const one = i === 2 || i === 3 || i === 5 || i === 6; if (one && !(prev === 2 && i === 3) && !(prev === 3 && i === 2) && !(prev === 5 && i === 6) && !(prev === 6 && i === 5)) v.set({ one: i === 2 && prev === 1 ? 1 : 0 }); v.to({ one: +one }, i === 4 ? { dur: 0 } : { dur: 400 });
    auto = false; last = 0; if (i > 3 || (i === 3 && (skip || ctx.still))) solved();
    if (i === 3) { if (skip || ctx.still || found) v.set({ wedge: G.e0 }); else if (!touched) v.set({ wedge: 65 }); wedgeCtl.set(v.wedge); }
    if (i === 4) v.to({ wedge: G.e0 }, { dur: 700 }); if (i === 5) { v.set({ wedge: S.e0 }); if (!skip) v.set({ beam: 0 }); }
    if (i === 6) v.to({ wedge: reach20 }, skip ? { dur: 0 } : { dur: 1000, delay: 1300 });
    v.to({ beam: +(i >= 3 && i <= 6) }, { dur: 400, delay: i === 3 ? 100 : i === 5 && !skip ? WS.at(92) : 0 });
    ctx.describe((told = i === 3 && found ? LEVEL : SAYS[i]));
  }
  const LEVEL = 'The same ages at death as weights on a beam. It is level when the wedge stands at 81.4 years.';
  const SAYS = ['John Graunt’s table of 1662 as rows of little people: 100 at birth, 64 at age 6, 40 at 16, 25 at 26, 16 at 36, 10 at 46, 6 at 56, 3 at 66, 1 at 76, nobody at 80.', 'The death rates of Germany in 2023 lying along an age axis, with 1,000 newborns waiting at its left end.', 'The ages at death of 1,000 newborns under the death rates of Germany in 2023: 893 reach 65, 647 reach 80. A falling line above them shows how many are alive at each age.', 'The same ages at death as weights on a beam. It tips towards the side that is too heavy, until the wedge stands at the right age.', 'A hundred lines, each as long as ten lives. The longest give years to the shortest until all are 81.4 years long.', 'Ages at death under the rates of Sweden from 1751 to 1800: a tower of 205 in the first year of life, a low hill around 72, very few at 36, the average.', 'The same people without those who died before 20. The balance point moves from 36 to 59.', 'Two crowds of 1,000: under the death rates of 1918 for ever they live 50 years on average, the children really born in 1918 lived 68.', 'Ages at death in a life table of your choice, with a marker at an age and one some years later.'];

  function frame(dt) {
    const { g, W, H, step: i } = ctx; g.clearRect(0, 0, W, H); let busy = false;
    let want = 0; if (i === 3) want = v.beam > 0.3 ? level(G.e0, v.wedge) : 0; else if (i === 6 && !skip) want = T() < 600 ? 0 : level(reach20, v.wedge);
    if (ctx.still || skip) tilt = want; else { tilt = follow(tilt, want, dt, i === 6 ? 260 : 170); if (Math.abs(tilt - want) > 1e-5) busy = true; else tilt = want; }
    if (i === 3 && !found) { busy = true; if (!auto && !held && T() - last > PATIENCE) { auto = touched = true; v.to({ wedge: G.e0 }, { dur: 1800 }); } if (auto) wedgeCtl.set(v.wedge); }
    graunt(g, v.graunt); if (v.graunt > 0.01 && i === 0 && T() < 3600) busy = true;
    lexis(g, v.lexis); newborns(g, v.lexis); if (i === 1 && T() < 4200) busy = true;
    ribbons(g, v.lines); if (i === 4) { strip(g, P, 1, v.wedge); wedge(g, P, v.wedge, 1, { num: fmt.num(v.wedge, 1) }); busy ||= T() < 7000; }
    if (i === 2) busy = walkGermany(g) || busy; if (i === 3) beamGermany(g); if (i === 5 || i === 6) busy = sweden(g) || busy;
    busy = two(g, v.two) || busy; busy = play(g, v.play) || busy;
    return busy;
  }

  ctx.numbers(() => {
    const i = ctx.step; if (i <= 0) return { caption: 'John Graunt’s table of 1662', head: ['Age', 'Alive of 100'], rows: GRAUNT };
    const [c, name] = i === LAST && my.c ? [my.c, `${my.name}, ${my.year}, ${my.sex === 'b' ? 'both sexes' : WHO[my.sex][0]}`] : i === 7 ? [flu, 'Sweden, table of 1918'] : i >= 5 ? [S, 'Sweden, 1751 to 1800'] : [G, 'Germany, 2023'], { lx, dx, qx, ex } = c.lt;
    return { caption: `Life table: ${name}. Of 1,000 newborns`, head: ['Age', 'Alive at that birthday', 'Die before the next', 'Risk of that', 'Years ahead on average'], rows: Array.from(lx, (l, a) => [a === 100 ? '100+' : a, fmt.num(1000 * l, 1), fmt.num(1000 * dx[a], 1), fmt.pct(qx[a], 2), fmt.num(ex[a], 1)]) };
  });
  return { step, frame, resize: layout, you: reader };
}
