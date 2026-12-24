// Frailty: a crowd changes because its members leave (Vaupel, Manton & Stallard 1979).
// Every life is a line in a lane, and the height of the lane is ln z, the logarithm of its own multiplier of risk. Since
//     ln(death rate of the crowd) = ln a + b x + ln(average z of those still alive),
// tilting the lanes by the slope b turns every lane into a Gompertz ramp and the average line into the death rate of the crowd.
// That tilt is the whole chapter: v.t = 0 lanes lie flat, v.t = 1 height is a death rate.

import { clamp, lerp, ease, smooth, fmt, font, text, block, line, dot, curve, ageGradient, ageStrip, demog } from '../kit/index.js';

const LN = Math.log, AT = 50, LANE = 0.42;                               // all crowds set off at 50
const TWO = { b: LN(2) / 6, a: 0.0015, z: 4 };                     // steps 0 and 1: 500 robust, 500 frail with four times their risk
const MANY = { a: 0.00304, b: 0.1119, s2: 0.128 };                 // steps 2 and 3: gamma frailty, fitted to the French women from 75 to 109
const AB = { b: LN(2) / 7, a: 0.0015, share: 0.3, zA: 5, zB: 2.5 }; // steps 5 and 6: 1,000 people in each group
const PACE = 5000 / 55, MEET = 35 * PACE, HOLD = 900, RACE = 6300;     // step 5 in ms: 55 years of age in five seconds, a halt at 85, and a last word
const OLD = { from: 105, rate: 0.56, rise: LN(1.06), n: 100 };      // step 4: the truth that a hundred studies try to find
// French women born 1881 to 1890, deaths per year lived at 60, 61 ... 109 (Human Mortality Database, cohort rates, pooled), and the deaths behind the last ten
export const WOMEN = [.0153, .0159, .0169, .0178, .0191, .0203, .0222, .0241, .0263, .0287, .0313, .0342, .0375, .0409, .0456, .0504, .0556, .0609, .0676, .0755, .0845, .0924, .1019, .1123, .1249, .1368, .1504, .1653, .1792, .1964, .2128, .2316, .2528, .2730, .2974, .3142, .3404, .3582, .3819, .3926, .4585, .4601, .4702, .5148, .5541, .5638, .5983, .6090, .6056, .6967];
const DEATHS = [5369, 3397, 2163, 1439, 904, 515, 303, 166, 89, 54];
const GOMPERTZ = x => 0.0129 * Math.exp(0.0929 * (x - 60.5));      // fitted to them from 60 to 85; x is an exact age, the rate of 60-year-olds stands at 60.5

// ---------------------------------------------------------------- the models; ages are exact ages
const two = x => demog.mixture(x - AT, [{ w: 0.5, a: TWO.a * TWO.z, b: TWO.b }, { w: 0.5, a: TWO.a, b: TWO.b }]);
export const left = (x, frail) => 500 * demog.gompertzS(x - AT, TWO.a * (frail ? TWO.z : 1), TWO.b);
const meanTwo = x => 1 + (TWO.z - 1) * two(x).shares[0];
export const meanMany = x => demog.meanFrailty(x - AT, MANY.a, MANY.b, MANY.s2);
/** a group in which the share s is frail with z times the risk of its robust, and everybody has k times the risk in B */
const mix = (x, k, z, s) => demog.mixture(x - AT, [{ w: s, a: AB.a * k * z, b: AB.b }, { w: 1 - s, a: AB.a * k, b: AB.b }]);
export const meanAB = (x, k, z, s) => mix(x, k, z, s).hazard / demog.gompertz(x - AT, AB.a, AB.b);

/** One study: n people followed from 105 to the last death. Best-fitting level and slope of the risk, and whether a rise is proven (likelihood ratio, 5%). */
export function study(r, n) {
  const bin = new Float64Array(300), W = 0.1; let s = 0;
  for (let i = 0; i < n; i++) { const t = demog.gompertzDeathAge(r(), OLD.rate, OLD.rise), k = Math.min(299, (t / W) | 0); bin[k]++; s += (k + 0.5) * W; }
  const sum = q => { let A = 0; for (let k = 0; k < 300; k++) if (bin[k]) A += bin[k] * (Math.abs(q) < 1e-7 ? (k + 0.5) * W : Math.expm1(q * (k + 0.5) * W) / q); return A; };
  const like = q => n * LN(n / sum(q)) + q * s; let lo = -0.5, hi = 0.8;
  while (hi - lo > 1e-3) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (like(a) > like(b)) hi = b; else lo = a; }
  const q = (lo + hi) / 2; return { q, rate: n / sum(q), sure: q > 0 && 2 * (like(q) - like(0)) > 3.8415 };
}

/** lanes for n people whose frailty is gamma distributed with mean 1: ln z from the frailest to the most robust, equally many people between any two */
export function lanes(n, s2) {
  const k = 1 / s2, N = 4000, F = [0]; const at = i => -4 + (6 * i) / N;
  for (let i = 1; i <= N; i++) F[i] = F[i - 1] + Math.exp(k * (at(i) - Math.exp(at(i)) + 1));
  let i = N; return Array.from({ length: n }, (_, j) => { const p = (1 - (j + 0.5) / n) * F[N]; while (F[i - 1] > p) i--; return at(i); });
}

export default async function (ctx) {
  const { theme, ui } = ctx, N = ctx.phone ? 100 : 200, HALF = N / 2, PER = 1000 / N, r = demog.rng(8);
  const shuffled = n => { const a = Array.from({ length: n }, (_, i) => (i + 0.5) / n); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const tens = n => Array.from({ length: n / 10 }, () => shuffled(10).map(u => u + (r() - 0.5) / 10)).flat(); // chance spread evenly over every ten neighbours
  const inB = Array.from({ length: N }, (_, i) => (i < 0.3 * HALF ? false : i < 0.6 * HALF ? true : i % 2 === 1));
  const A = [], B = []; inB.forEach((b, i) => (b ? B : A).push(i));

  // ---------------------------------------------------------------- where every life runs (z = ln of its frailty) and ends, scene by scene
  const luck2 = [...shuffled(HALF), ...shuffled(HALF)], luckM = tens(N), luckA = tens(HALF), luckB = tens(HALF), laneM = lanes(N, MANY.s2);
  const across = (k, n) => 1 - (2 * k + 1) / n;                      // k-th of n lines in a lane, from +1 to -1
  const dies = (u, a, b) => AT + demog.gompertzDeathAge(u, a, b);
  const twoLanes = w => { const Z = [], T = []; for (let i = 0; i < N; i++) { const f = i < HALF, z = f ? TWO.z : 1; Z[i] = LN(z) + w * across(i % HALF, HALF); T[i] = dies(luck2[i], TWO.a * z, TWO.b); } return [Z, T]; };
  const manyLanes = () => [laneM, laneM.map((z, i) => dies(luckM[i], MANY.a * Math.exp(z), MANY.b))];
  const broad = s => 0.105 * Math.min(1.8, s / 0.3);                // half the breadth of the lane of the frail, if they are the share s
  const groups = p => {
    const Z = [], T = [];
    for (const [G, luck, k, z, s] of [[A, luckA, p.k, p.z, p.s], [B, luckB, 1, AB.zB, AB.share]]) {
      const n = Math.round(s * HALF), wide = broad(s);
      G.forEach((i, j) => { const f = j < n; Z[i] = LN(k * (f ? z : 1)) + (f ? wide * across(j, n) : 0.27 * across(j - n, HALF - n)); T[i] = dies(luck[j], AB.a * k * (f ? z : 1), AB.b); });
    }
    return [Z, T];
  };
  const Z = ctx.series(N, twoLanes(LANE)[0]), T = ctx.series(N, twoLanes(LANE)[1]);
  const go = ([z, t], o) => { Z.to(z, o); T.to(t, o); };

  // ---------------------------------------------------------------- the camera: ages xa to xb, height lo to hi, tilt t with the slope b and the level la
  const lnR = LN(TWO.a), VIEW = [
    { xa: 50, xb: 110, lo: -0.6, hi: 1.92, t: 0, b: TWO.b, la: lnR },
    { xa: 50, xb: 110, lo: LN(0.0009), hi: LN(5), t: 1, b: TWO.b, la: lnR },
    { xa: 50, xb: 110, lo: -1.55, hi: 1.12, t: 0, b: MANY.b, la: LN(MANY.a) },
    { xa: 60, xb: 111, lo: LN(0.0095), hi: LN(3), t: 1, b: MANY.b, la: LN(MANY.a) },
    { xa: 104.4, xb: 115.6, lo: LN(0.28), hi: LN(2.45), t: 1, b: MANY.b, la: LN(MANY.a) },
    { xa: 50, xb: 105, lo: -0.42, hi: 1.84, t: 0, b: AB.b, la: LN(AB.a) },
    { xa: 50, xb: 105, lo: -0.8, hi: 1.95, t: 0, b: AB.b, la: LN(AB.a) }];
  const v = ctx.values({ ...VIEW[0], f: 50, life: 1, pale: 0, two: 1, words0: 1, words1: 0, many: 0, hill: 0, h: 50, words2: 0, women: 0, real: 60, from: 50, tens: 0, fan: 0, ab: 0, words5: 0, play: 0, race: RACE, ka: 1, za: AB.zA, sa: AB.share });
  const p = { k: 1.2, z: AB.zB, s: AB.share }, st = { n: 300, seed: 1, runs: {} };
  ctx.out('per', PER === 5 ? 'five' : 'ten');
  /** the age that the lives have reached; in step 5 it follows the clock of the race and waits at 85, where the death rates have crossed */
  const reached = () => (v.race >= RACE ? v.f : v.race < MEET + HOLD ? Math.min(85, AT + v.race / PACE) : Math.min(105, 85 + (v.race - MEET - HOLD) / PACE));
  let l, rgt, top, base; const X = a => l + ((a - v.xa) / (v.xb - v.xa)) * (rgt - l), Y = u => base - ((u - v.lo) / (v.hi - v.lo)) * (base - top);
  /** the window of the last step: above the lanes there is room for the big number, below them for what it means */
  const fit = () => { const H = base - top, up = ctx.phone ? 36 : 66, down = ctx.phone ? 41 : 56, z = LN(p.k * p.z) + broad(p.s), u = Math.min(H / 2.75, (H - up) / (z + 0.8), (H - up - down) / (z + 0.27)), lo = Math.min(-0.8, -0.27 - down / u); return { lo, hi: lo + H / u }; };
  /** the window of step i; in steps 0 and 5 there is room for a name under the lowest lane, which ends at z, on a low stage too */
  const view = i => { const V = i === 6 ? { ...VIEW[6], ...fit() } : VIEW[i], z = { 0: -LANE, 5: -0.27 }[i], H = base - top, px = ctx.phone ? 20 : 27; return z ? { ...V, lo: Math.min(V.lo, (z * H - px * V.hi) / (H - px)) } : V; };
  const lane = (a, z) => Y(z + v.t * (v.b * (a - AT) + v.la)), rate = m => Y(LN(m)); // rate() is right only when the lanes are tilted
  const turned = (a, m) => Y(LN(m) - (1 - v.t) * (v.b * (a - AT) + v.la));             // a death rate, laid back with the lanes

  // ---------------------------------------------------------------- controls
  const march = ui.scrub(ctx.controls('.march'), { label: 'Age', min: 50, max: 100, value: 90, speed: 10, format: a => String(Math.floor(a)), on: a => { v.set({ f: a }); ctx.invalidate(); } });
  const runs = () => (st.runs[st.n] ||= (() => { const g = demog.rng(st.seed); return Array.from({ length: OLD.n }, () => study(g, st.n)); })());
  ui.choice(ctx.controls('.size'), { label: 'People aged 105 in each study', options: [[300, '300'], [1000, '1,000'], [3800, '3,800']], value: 300, on: n => { st.n = +n; runs(); fan(0); } });
  await ctx.pause(); runs(); await ctx.pause();
  const fan = delay => { v.set({ fan: 0 }); v.to({ fan: OLD.n }, { dur: 2600, delay, ease: t => t }); };
  const pct = q => fmt.pct(Math.abs(q), Math.abs(q) < 0.0095 ? 1 : 0), same = q => Math.abs(q) < 0.0005;
  const box = ctx.controls('.play'), tell = () => { const q = meanAB(85, p.k, p.z, p.s) / meanAB(85, 1, AB.zB, AB.share) - 1; ctx.describe(`Two groups with sliders for group A. At 85 its death rate is ${same(q) ? 'the same as' : `${pct(q)} ${q < 0 ? 'below' : 'above'}`} that of B.`); }, again = () => { tell(); v.to({ ka: p.k, za: p.z, sa: p.s, ...fit() }, { dur: 260, ease: 'out' }); go(groups(p), { dur: 260, ease: 'out' }); };
  const knobs = [
    ui.range(box, { label: 'Everyone in A: times the risk in B', min: 1, max: 2, step: 0.05, value: p.k, format: x => fmt.num(x, 2), on: x => { p.k = x; ctx.out('k', +x.toFixed(2)); again(); } }),
    ui.range(box, { label: 'The frail in A: times the risk of its robust', min: 2.5, max: 12, step: 0.1, value: p.z, format: x => fmt.num(x, 1), on: x => { p.z = x; again(); } }),
    ui.range(box, { label: 'Share of A that is frail', min: 0.3, max: 0.6, step: 0.01, value: p.s, format: x => fmt.pct(x), on: x => { p.s = x; again(); } })];
  ui.button(box, { label: 'Start again', kind: 'quiet', icon: 'again', on: () => { [1.2, AB.zB, AB.share].forEach((x, i) => knobs[i].set(x, true)); } });

  // ---------------------------------------------------------------- the lives
  function lives(g, x0, x1, alpha) {
    if (alpha <= 0.01 || x1 <= x0) return; const ph = ctx.phone, front = reached(), tight = 1 - 0.35 * v.t;
    g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0, ctx.H); g.clip();
    for (const b of [true, false]) {
      g.globalAlpha = alpha * (b ? 1 - v.pale : 1); g.strokeStyle = ageGradient(g, theme, X(0), X(100), 1, true); g.lineWidth = (ph ? 1.5 : 1.7) * tight;
      for (let i = 0; i < N; i++) if (inB[i] === b) { const e = Math.min(T.v[i], front, v.xb + 1); if (e > AT) { g.beginPath(); g.moveTo(X(AT), lane(AT, Z.v[i])); g.lineTo(X(e), lane(e, Z.v[i])); g.stroke(); } }
      for (let i = 0; i < N; i++) if (inB[i] === b && T.v[i] <= front) dot(g, X(T.v[i]), lane(T.v[i], Z.v[i]), (ph ? 1.8 : 2.7) * tight, theme.age(T.v[i]));
      if (front < v.xb) for (let i = 0; i < N; i++) if (inB[i] === b && T.v[i] > front) dot(g, X(front), lane(front, Z.v[i]), (ph ? 1.6 : 2.2) * tight, theme.ink);
    }
    g.restore();
  }
  /** the average of those still alive: mean(age) is their average frailty */
  function average(g, mean, alpha, { from = AT, to = v.xb, width = ctx.phone ? 3 : 4.5, color = theme.ink } = {}) {
    if (alpha <= 0.01 || to <= from) return; const n = 90, at = i => { const a = lerp(from, to, i / n); return [X(a), lane(a, LN(mean(a)))]; };
    g.save(); g.globalAlpha = alpha; curve(g, n + 1, at, theme.ground, width + 5); curve(g, n + 1, at, color, width); g.restore();
  }
  /** words along a ramp */
  const along = (g, str, a, z, dy, o) => { const x = X(a), dx = X(a + 1) - x, rise = lane(a + 1, z) - lane(a, z); text(g, str, x, lane(a, z) + dy, { rotate: Math.atan2(rise, dx), halo: theme.ground, ...o }); };

  // ---------------------------------------------------------------- axes
  function axes(g) {
    const ph = ctx.phone, size = ph ? 13 : 14, close = v.xb - v.xa < 20, ticks = []; for (let a = close ? 105 : 50; a <= v.xb + 0.01; a += close ? 5 : 10) if (a >= v.xa - 0.01) ticks.push(a);
    ageStrip(g, l, rgt, base + 1, theme, { from: v.xa, to: v.xb, height: ph ? 4 : 6, ticks: ticks.filter(a => X(a) < rgt - 6 || a !== ticks[0]), size, format: a => (a === ticks[0] ? `age ${a}` : String(a)) });
    const k = smooth((v.t - 0.75) * 4); if (k <= 0) return; g.save(); g.globalAlpha = k;
    for (const m of [0.001, 0.01, 0.1, 1, ...(close ? [0.5, 2] : [])]) { const y = rate(m); if (y < top - 2 || y > base - 8) continue; line(g, l, y, rgt, y, theme.rule, 1); text(g, String(+(m * 100).toFixed(1)), l - 8, y + 5, { size, color: theme.ink2, align: 'right' }); }
    text(g, ph ? 'deaths per 100 years lived' : 'deaths for every 100 years lived', l - (ph ? 22 : 30), top - (ph ? 6 : 14), { size, weight: 600, color: theme.ink2 }); g.restore();
  }

  // ---------------------------------------------------------------- steps 0 and 1
  function pair(g) {
    if (v.two <= 0.01) return; const ph = ctx.phone, S = ph ? 13.5 : 17, end = Math.min(v.f, v.xb), k = v.words0, m0 = meanTwo(AT);
    if (v.words1 > 0.01) { const z = LN(m0); g.save(); g.globalAlpha = v.words1; line(g, X(AT), lane(AT, z), X(v.xb), lane(v.xb, z), theme.ground, 5); line(g, X(AT), lane(AT, z), X(v.xb), lane(v.xb, z), theme.ink, 1.5); g.restore(); }
    average(g, meanTwo, v.two, { to: end });
    if (k > 0.01) {
      g.save(); g.globalAlpha = k * v.two; const bold = { size: S, weight: 700, color: theme.ink, halo: theme.ground }, x = Math.min(X(end) + (ph ? 10 : 20), rgt - (ph ? 62 : 116));
      text(g, ph ? 'frail: 4 times the risk' : 'the frail: four times the risk of the robust', l, lane(AT, LN(TWO.z) + LANE) - (ph ? 7 : 12), bold); text(g, ph ? 'robust' : 'the robust', l, lane(AT, -LANE) + (ph ? 17 : 24), bold);
      for (const f of [true, false]) { const y = lane(AT, f ? LN(TWO.z) : 0), n = Math.round(left(end, f)); text(g, fmt.int(n), x, y + (ph ? 8 : 14), { size: ph ? 32 : 60, weight: 800, face: 'display', color: theme.ink, halo: theme.ground }); text(g, ph ? 'of 500 left' : 'of 500 left', x + 2, y + (ph ? 25 : 38), { size: ph ? 13 : 16, color: theme.ink2, halo: theme.ground }); }
      const o = { size: ph ? 13 : 16, weight: 600, color: theme.ink, halo: theme.ground }, name = 'average risk of those still alive'; g.font = font(o.size, 600); const a = lerp(v.xa, v.xb, (g.measureText(ph ? 'average: 1.1 times' : name).width + 4) / (rgt - l)), under = Math.max(lane(AT, LN(m0)) + (ph ? 24 : 44), lane(a, LN(meanTwo(a))) + (ph ? 15 : 18)); if (!ph) text(g, name, l + 4, under, o); // in a narrow picture the line sinks before its name ends
      const m = meanTwo(end), sinks = smooth((end - 58) / 8); if (!ph) text(g, `at ${Math.floor(end + 1e-6)}: ${fmt.num(m, 1)} times that of the robust`, l + 4, under + 22, { ...o, weight: 500, color: theme.ink2, alpha: sinks });
      else text(g, `average: ${fmt.num(m, 1)} times`, l + 2, under, o); g.restore();
    }
    if (v.words1 > 0.01) {
      g.save(); g.globalAlpha = smooth((v.words1 - 0.4) / 0.6); const o = { size: S, weight: 600, color: theme.ink }, rise = lane(60, 0) - lane(61, 0), up = ph ? Math.min(34, 17 * Math.hypot(1, rise / (X(61) - X(60))) + lane(AT, 0) - lane(AT, 0.27)) : 46, a0 = ph ? 55 : 56; // on a low stage the ramps are flat, and their names stand closer
      along(g, 'one frail person', ph ? 53 : 54, LN(4), -(ph ? 30 : 40), o); along(g, ph ? 'one robust person' : 'one robust person: doubles every 6 years', a0 + Math.max(0, lane(a0, 0) + up - base + 5) / rise, 0, up, o);
      along(g, ph ? 'if nobody had left' : 'the crowd, if nobody had left', ph ? 88 : 92, LN(m0), -(ph ? 8 : 12), { ...o, weight: 500, color: theme.ink2 });
      const a = ph ? 80 : 84, y = lane(a, LN(meanTwo(a))); line(g, X(a), y, X(a), y + (ph ? 46 : 84), theme.ground, 5); line(g, X(a), y, X(a), y + (ph ? 46 : 84), theme.ink, 1.3); dot(g, X(a), y, ph ? 4 : 6, theme.ink, theme.ground, 2); block(g, ph ? ['the crowd:', 'every 8 years'] : ['the crowd, from 60 to 90:', 'doubles every 8 years'], X(a), y + (ph ? 62 : 106), { ...o, weight: 700, size: ph ? 14 : 20, halo: theme.ground }); g.restore();
    }
  }

  // ---------------------------------------------------------------- step 2: the hill of those still alive, drawn on its side
  const swell = () => (ctx.phone ? 52 : Math.min(120, (rgt - l) / 6 + 8)); // its breadth; at 100 it ends at the edge of a narrow picture
  function hill(g, a, alpha, solid) {
    const k = 1 / MANY.s2, m = LN(meanMany(a)), w = swell() * (solid ? 1 : 0.8), x = X(a), at = i => { const d = -1.6 + (2.6 * i) / 80; return [x + w * Math.exp(k * (d - Math.exp(d) + 1)), lane(a, m + d)]; };
    g.save(); g.globalAlpha = alpha; g.beginPath(); g.moveTo(x, at(0)[1]); for (let i = 0; i <= 80; i++) g.lineTo(...at(i)); g.lineTo(x, at(80)[1]); g.closePath();
    if (solid) { g.fillStyle = theme.a('ground', 0.72); g.fill(); g.fillStyle = theme.a('ink', 0.14); g.fill(); } g.strokeStyle = theme.ink; g.lineWidth = solid ? 2.5 : 1.5; g.stroke(); g.restore(); return [x + w, lane(a, m)];
  }
  function many(g) {
    if (v.many <= 0.01) return; const ph = ctx.phone, S = ph ? 13 : 16, k = v.hill * v.many;
    if (k > 0.01) {
      g.save(); g.globalAlpha = k; for (const [m, name] of [[2, '×2'], [1, '×1'], [0.5, '×½']]) text(g, name, l - 8, lane(AT, LN(m)) + 5, { size: ph ? 13 : 15, weight: 600, color: theme.ink2, align: 'right' });
      g.restore(); line(g, l, lane(AT, 0), X(v.xb), lane(v.xb, 0), theme.a('ink', 0.5 * k), 1.2); hill(g, AT, k, false);
    }
    average(g, meanMany, v.many, { from: v.from, to: v.hill > 0.5 ? v.h : v.xb });
    if (k > 0.01) {
      const [x, y] = hill(g, v.h, k, true), m = meanMany(v.h), o = { size: S, weight: 600, color: theme.ink, halo: theme.ground, alpha: k }; dot(g, X(v.h), y, ph ? 4 : 6.5, theme.ink, theme.ground, 2);
      text(g, `×${fmt.num(m, 2)}`, X(v.h) + (ph ? 8 : 15), y + (ph ? 6 : 11), { size: ph ? 14 : (34 * swell()) / 120, weight: 800, face: 'display', color: theme.ink, alpha: k });
      text(g, ph ? 'frailer' : 'higher lane, higher risk', l, top + (ph ? 6 : 8), { ...o, weight: 700 }); text(g, ph ? 'simulated' : `${N} simulated lives`, rgt, top + (ph ? 6 : 8), { ...o, weight: 500, color: theme.ink2, align: 'right' }); if (v.h > 72) { const alive = 1000 * demog.gammaGompertzS(v.h - AT, MANY.a, MANY.b, MANY.s2), yy = lane(AT, LN(m) + 1); block(g, [`alive at ${Math.round(v.h)}:`, `${fmt.int(alive)} of 1,000`], Math.min(X(v.h) - (ph ? 0 : 4), rgt - (ph ? 36 : 90)), yy - (ph ? 23 : 24), { ...o, weight: 700, align: ph ? 'center' : 'left' }); }
    }
  }

  // ---------------------------------------------------------------- steps 3 and 4: real people, and a hundred studies
  function women(g) {
    if (v.women <= 0.01) return; const ph = ctx.phone, close = v.tens, low = base - top < 600, bare = base - top < 280, S = ph ? 13.5 : 17, k = v.women, wide = 1 - close; g.save(); g.globalAlpha = k;
    const reach = v.real, thin = (f, a0, a1, w, alpha) => { g.save(); g.globalAlpha *= alpha; line(g, X(a0), turned(a0, f(a0)), X(a1), turned(a1, f(a1)), theme.ground, w + 4); line(g, X(a0), turned(a0, f(a0)), X(a1), turned(a1, f(a1)), theme.ink, w); g.restore(); };
    const own = a => MANY.a * Math.exp(MANY.b * (a - AT)); if (!bare) thin(own, 75, 110, 1.3, wide); thin(GOMPERTZ, 60, 110, ph ? 1.8 : 2.4, wide);
    WOMEN.forEach((m, i) => { const a = 60.5 + i, s = smooth((reach - a + 0.5) / 2) * (i < 45 ? 1 - close : 1); if (s <= 0 || X(a) < l - 9) return; const x = X(a), y = turned(a, m), rad = (ph ? lerp(2.4, 4, close) : lerp(4.6, 7, close)) * s;
      if (close > 0 && i >= 45) { const e = 1.96 / Math.sqrt(DEATHS[i - 40]); line(g, x, turned(a, m * Math.exp(e)), x, turned(a, m * Math.exp(-e)), theme.a('ink', close), ph ? 1.2 : 1.8); }
      dot(g, x, y, rad, theme.age(a), theme.ground, 1.2); });
    const w = Math.max(0, 1 - 2 * close) * smooth((reach - 104) / 5); if (w > 0.01) { const o = { size: S, weight: 600, color: theme.ink, halo: theme.ground, alpha: w }, x = X(105.5), y1 = turned(105.5, GOMPERTZ(105.5)), y2 = turned(105.5, WOMEN[45]);
      line(g, x, y1 + 5, x, y2 - 7, theme.a('accent', w), ph ? 2 : 3); dot(g, x, y1, ph ? 3.5 : 5, theme.a('accent', w)); let z = ph ? 19 : 30, foot; const on = (f, px) => { const a = v.xa + ((px - l) / (rgt - l)) * (v.xb - v.xa); return turned(a, f(a)); };
      do foot = on(GOMPERTZ, x + 0.6 * z) - 4; while (!bare && foot - 0.75 * z < on(own, x - 0.6 * z) + 4 && --z > 14); // 84 stands between the two lines, as large as there is room; on a low stage there is none, and the risk of one woman stays away
      const big = { size: z, weight: 800, face: 'display', color: theme.ink, halo: theme.ground, haloWidth: 3, alpha: w, align: 'center' }; text(g, '84', x, foot, big); text(g, '56', x + (ph ? -2 : 0), Math.max(y2 + (ph ? 8 : 16), on(a => own(a) * meanMany(a), x - 0.6 * z) + 3) + z * 0.75, big);
      const a = ph ? 77 : 78; if (!bare) along(g, low ? 'one woman' : 'one woman’s own risk, in the model', low ? 93 : 88.5, 0, -(ph ? 7 : 10), { ...o, weight: 500, color: theme.ink2 });
      block(g, ph ? ['Gompertz’s line'] : ['Gompertz’s line,', 'fitted at 60 to 85'], X(ph ? 60.5 : low ? 61 : 63), ph ? on(GOMPERTZ, X(60.5) + 95) - 7 : turned(68, GOMPERTZ(68)) - 66, o); if (!ph) text(g, 'the crowd in its lanes', X(93), turned(93, MANY.a * Math.exp(MANY.b * (93 - AT)) * meanMany(93)) + 62, { ...o, weight: 700 }); block(g, ph ? ['French women', 'born 1881–90'] : ['French women', 'born 1881 to 1890'], X(a) + (ph ? 6 : 12), turned(a, WOMEN[Math.floor(a - 60)]) + (ph ? 34 : 40), { ...o, weight: 700 }); }
    if (close > 0.01) fanOut(g, close); g.restore();
  }
  function fanOut(g, alpha) {
    const ph = ctx.phone, S = ph ? 13.5 : 17, R = runs(), n = v.fan, T0 = OLD.from, T1 = 115; let level = 0; g.save(); g.globalAlpha *= alpha; g.save(); g.beginPath(); g.rect(l, top + (ph ? 0 : 4), rgt - l, base - top); g.clip();
    R.forEach((s, i) => { const k = ease.out(clamp((n - i) / 9)); if (k <= 0) return; if (!s.sure && n >= i + 1) level++; const a = lerp(T0, T1, k); line(g, X(T0), rate(s.rate), X(a), rate(s.rate * Math.exp(s.q * (a - T0))), s.sure ? theme.a('ink', 0.24) : theme.a('accent', 0.62), ph ? 1 : 1.5); });
    g.restore(); const truth = a => rate(OLD.rate * Math.exp(OLD.rise * (a - T0))); line(g, X(T0), truth(T0), X(T1), truth(T1), theme.ground, ph ? 7 : 10); line(g, X(T0), truth(T0), X(T1), truth(T1), theme.ink, ph ? 3 : 4.5);
    WOMEN.forEach((m, i) => { if (i < 45) return; const a = 60.5 + i; dot(g, X(a), rate(m), ph ? 4 : 7, theme.age(a), theme.ground, 1.6); });
    const there = smooth((v.xa - 102.4) / 2); // the names come when the camera has arrived: on its way they would cross the number or leave the picture
    text(g, ph ? 'the true risk' : 'the true risk: +6% a year', X(114.6), truth(114.6) - (ph ? 12 : 18), { size: S, weight: 700, color: theme.ink, halo: theme.ground, align: 'right', rotate: 0, alpha: there });
    block(g, ph ? ['French women', 'born 1881–90'] : ['the women of the last picture,', 'with 95% margins'], X(ph ? 105 : 105.2), rate(ph ? 0.36 : 0.42), { size: ph ? 13 : 15, color: theme.ink2, halo: theme.ground, alpha: there });
    const y = base - (ph ? 46 : 74), told = smooth((n - 4) / 6), said = { size: ph ? 14 : 20, weight: 600, color: theme.ink, halo: theme.ground, align: 'right', alpha: told }; // the count begins with ten studies
    text(g, String(level), rgt, y, { size: ph ? 44 : ctx.compact ? 72 : 100, weight: 800, face: 'display', color: theme.accent, halo: theme.ground, align: 'right', alpha: told }); block(g, [`of ${Math.floor(n)} studies cannot`, 'rule out a plateau'], rgt, y + (ph ? 18 : 30), said);
    g.restore();
  }

  // ---------------------------------------------------------------- steps 5 and 6: groups A and B
  const letter = (g, s, x, y, strong) => { const R = ctx.phone ? 10 : 14, F = ctx.phone ? 13 : 17; dot(g, x, y, R, strong ? theme.ink : theme.ground, theme.ink, 1.2); text(g, s, x, y + F * 0.34, { size: F, weight: 700, color: strong ? theme.ground : theme.ink, align: 'center' }); };
  let seen = {}; /** the age, if any, at which the death rate of A falls below that of B */
  function crossing(k, z, s) {
    if (seen.k === k && seen.z === z && seen.s === s) return seen.at; const over = a => meanAB(a, k, z, s) >= meanAB(a, 1, AB.zB, AB.share); let at = null;
    for (let a = 55; a < 100 && at == null; a++) if (over(a) && !over(a + 1)) { let lo = a, hi = a + 1; for (let i = 0; i < 12; i++) over((lo + hi) / 2) ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2); at = lo; }
    seen = { k, z, s, at }; return at;
  }
  function cross(g) {
    if (v.ab <= 0.01) return; const ph = ctx.phone, S = ph ? 13 : 16, mA = a => meanAB(a, v.ka, v.za, v.sa), mB = a => meanAB(a, 1, AB.zB, AB.share), k = v.ab, now = Math.min(reached(), v.xb), run = v.race < RACE, met = run ? v.race - MEET : 1e9;
    average(g, mB, k, { width: ph ? 2 : 2.6, to: now }); average(g, mA, k, { width: ph ? 3.4 : 5.5, to: now });
    if (run && now < v.xb) for (const m of [mB, mA]) dot(g, X(now), lane(now, LN(m(now))), (ph ? 4 : 6) * k, theme.a('ink', k), theme.ground, 2);
    g.save(); g.globalAlpha = k; const yA = lane(AT, LN(mA(AT))), yB = lane(AT, LN(mB(AT))), gap = Math.max(0, (ph ? 20 : 30) - Math.abs(yA - yB)) / 2; letter(g, 'B', X(AT) - (ph ? 12 : 20), yB + gap, false); letter(g, 'A', X(AT) - (ph ? 12 : 20), yA - gap, true);
    const c = crossing(v.ka, v.za, v.sa);
    if (c && met > 0) { const y = lane(c, LN(mB(c))); dot(g, X(c), y, (ph ? 5 : 8) * ease.out(clamp(met / 350)), theme.accent, theme.ground, 2.5); }
    g.restore(); const o = { size: S, weight: 600, color: theme.ink, halo: theme.ground };
    if (v.words5 > 0.01) { g.save(); g.globalAlpha = v.words5; const x85 = X(85), yf = lane(85, LN(AB.zA)), yb = lane(85, LN(AB.zB)), lb = (z, w) => lane(AT, LN(z) + w) - (ph ? 6 : 10);
      text(g, ph ? 'frail in A: 5 times' : 'the frail of A: five times the risk of the robust', l, lb(AB.zA, 0.105), o); text(g, ph ? 'frail in B: 2.5 times' : 'the frail of B: two and a half times', l, lb(AB.zB, 0.105), o); text(g, ph ? 'robust, alike in both' : 'the robust, alike in A (strong) and B (pale)', l, lane(AT, -0.27) + (ph ? 16 : 22), { ...o, alpha: smooth((met - 5900 + MEET) / 400) });
      const mark = smooth(met / 300), age = Math.min(85, Math.floor(now + 1e-6)); if (mark > 0) { line(g, x85, lane(85, LN(AB.zA) + 0.13), x85, base, theme.a('ink', 0.4 * mark), 1.2); text(g, '85', x85, base - (ph ? 5 : 8), { ...o, align: 'center', alpha: mark }); }
      const num = { size: ph ? 24 : 48, weight: 800, face: 'display', color: theme.ink, halo: theme.ground, align: 'right' }; for (const [y, z] of [[yf, AB.zA], [yb, AB.zB]]) { text(g, String(Math.round(1000 * AB.share * demog.gompertzS(Math.min(now, 85) - AT, AB.a * z, AB.b))), rgt, y + (ph ? 3 : 8), num); text(g, ph ? 'of 300' : `of 300 left at ${age}`, rgt, y + (ph ? 18 : rgt - l < 570 ? 35 : 30), { ...o, size: ph ? 13 : 15, weight: 500, color: theme.ink2, align: 'right' }); }
      if (c) block(g, ph ? ['they cross'] : ['the death rates cross'], X(c) + (ph ? 6 : 14), lane(c, LN(mB(c))) - (ph ? 12 : 20), { ...o, weight: 700, size: ph ? 13 : 17, alpha: smooth((met - 300) / 300) }); g.restore(); }
    if (v.play > 0.01) { g.save(); g.globalAlpha = v.play; const q = mA(85) / mB(85) - 1, y85 = lane(85, LN(mA(85))), done = q < -0.0005, big = ph ? 34 : 72, all = Math.round(1000 * v.sa), rest = Math.round(all * demog.gompertzS(35, AB.a * v.ka * v.za, AB.b)) || 'none', are = rest > 1 ? 'are' : 'is', high = lane(AT, LN(v.ka * v.za) + broad(v.sa)); line(g, X(85), high - (ph ? 2 : 6), X(85), done ? base - (ph ? 44 : 56) : base, theme.a('ink', 0.45), 1.2); if (!done) text(g, '85', X(85) + (ph ? 5 : 8), base - (ph ? 5 : 8), o); dot(g, X(85), y85, ph ? 4.5 : 7, theme.ink, theme.ground, 2);
      const said = same(q) ? '0%' : (q > 0 ? '+' : '−') + pct(q); g.font = font(big, 800, 'display'); const x = rgt + (ph ? 12 : 10) - Math.max(g.measureText('−0.8%').width, g.measureText(said).width); text(g, said, x, top + (ph ? 26 : 56), { size: big, weight: 800, face: 'display', color: done ? theme.accent : theme.ink, halo: theme.ground });
      block(g, ctx.box.w < 290 ? ['A’s rate at 85,', 'against B’s'] : ph ? ['A’s death rate at 85,', 'compared with B’s'] : ['the death rate of A at 85,', 'compared with that of B'], x - (ph ? 7 : 12), top + (ph ? 11 : 27), { size: ph ? 13 : 17, weight: 600, color: theme.ink, align: 'right', halo: theme.ground });
      if (done) block(g, ph ? [`A looks safer: of ${all} frail, ${rest} ${are} left.`, 'Nobody in A is better off.'] : [`Now A looks safer at 85. Of its ${all} frail, ${rest} ${are} left.`, 'Nobody in A is better off than the same kind of person in B.'], l + (ph ? 0 : 2), base - (ph ? 26 : 34), { ...o, size: ph ? 13.5 : 18, weight: 700 });
      const h = (ph ? 10 : 12) / (Y(0) - Y(1)), z = Math.min(Math.max(LN(AB.zB), LN(v.ka) + 0.27 + h), LN(v.ka * v.za) - broad(v.sa) - h); // the name of B's frail stands where their lane ends, clear of the lanes of A
      text(g, ph ? 'frail in A' : 'the frail of A', l, high - (ph ? 6 : 10), o); text(g, ph ? 'frail in B' : 'the frail of B', rgt, lane(AT, z) + S * 0.35, { ...o, align: 'right' }); if (!done || (!ctx.compact && ctx.box.h > 620)) text(g, ph ? 'robust in A (strong), in B (pale)' : 'the robust of A (strong) and B (pale)', l, lane(AT, -0.27) + (ph ? 14 : 20), o); g.restore(); }
  }

  ctx.numbers(() => ({ caption: 'Deaths for every 100 years lived. The crowd of the first two steps; French women born 1881 to 1890 and Gompertz’s line fitted to them at 60 to 85.', head: ['Age', 'Frail left', 'Robust left', 'Crowd', 'French women', 'Gompertz’s line', 'The lanes'],
    rows: [60, 65, 70, 75, 80, 85, 90, 95, 100, 105, 109].map(a => [a, fmt.int(left(a, true)), fmt.int(left(a, false)), fmt.num(two(a).hazard * 100, 1), fmt.num(WOMEN[a - 60] * 100, 1), fmt.num(GOMPERTZ(a + 0.5) * 100, 1), a < 75 ? '' : fmt.num(demog.gammaGompertz(a + 0.5 - AT, MANY.a, MANY.b, MANY.s2) * 100, 1)]) }));

  // point at a life to read its lane
  ctx.onPointer({ move(q) {
    if (ctx.step !== 2 || q.x < l || q.x > rgt || q.y > base) return ctx.tip.hide(); const a = v.xa + ((q.x - l) / (rgt - l)) * (v.xb - v.xa); let b = -1, near = 14;
    for (let i = 0; i < N; i++) if (T.v[i] > a - 1) { const d = Math.abs(lane(a, Z.v[i]) - q.y); if (d < near) { near = d; b = i; } }
    if (b < 0) ctx.tip.hide(); else ctx.tip.show(q.x, q.y, `<b>${fmt.num(Math.exp(Z.v[b]), 1)} times</b> the average risk, for life. Dies at ${Math.floor(T.v[b])}.`);
  }, leave() { ctx.tip.hide(); } });

  const SAY = ['Life lines of 1,000 people from the age of 50, in two lanes. The lines of the frail end sooner, and the average risk of those still alive sinks.', 'The same lanes, tilted into straight ramps of a rising death rate. The rate of the crowd bends from the upper ramp to the lower one.', `${N < 200 ? 'A' : 'Two'} hundred lanes, one for each person. The upper lanes empty first. A hill of those still alive moves down with age.`, 'Death rates of French women born 1881 to 1890. They bend away from Gompertz’s straight line after 95 and follow the curve of the model.', 'A hundred simulated studies of people aged 105 and over, each a line. Many cannot tell a rising risk from a level one.', 'Two groups. The average risk in A starts above that in B and falls below it at 84.'];
  return {
    resize() { const b = ctx.box, ph = ctx.phone; l = b.x + (ph ? 24 : 42); rgt = b.r - (ph ? 0 : 6); top = b.y + (ph ? 12 : 16); base = b.b - (ph ? 22 : 32); if ([0, 5, 6].includes(ctx.step)) { const { lo, hi } = view(ctx.step); v.set({ lo, hi }); } },
    step(i, prev) {
      const jump = prev < 0 || Math.abs(i - prev) > 1, on = (...s) => (s.includes(i) ? 1 : 0), dur = i === 4 || prev === 4 ? 1500 : 1700; ctx.tip.hide(); i === 6 ? tell() : ctx.describe(SAY[i]); if (i) march.play(false); // the ages belong to the first step
      const race = i === 5 && prev === 4, up = i === 4 && prev === 5, soon = race ? { dur: 300, delay: 700 } : { dur: up ? 250 : 700 }; if (v.race < RACE) v.set({ f: reached(), race: RACE, life: v.life, ab: v.ab, words5: v.words5 }); // a race that is left early runs on from where it is
      jump ? v.set(view(i)) : v.to(view(i), race ? { dur: 550, delay: 350 } : up ? { dur: 400, delay: 200 } : { dur, delay: i === 1 ? 500 : 0 });
      const layout = i === 0 ? twoLanes(LANE) : i === 1 ? twoLanes(0.27) : i < 5 ? manyLanes() : groups(i === 5 ? { k: 1, z: AB.zA, s: AB.share } : p); // the lanes of step 4 are out of sight
      if (jump || (race && v.life < 0.02)) { Z.set(layout[0]); T.set(layout[1]); } else go(layout, { dur: i === 6 || prev === 6 ? 900 : 1500, delay: i === 1 ? 500 : i === 2 ? 300 : 0, stagger: i === 2 ? k => Math.abs(k - N / 2) * 2 : 0 });
      if (i === 0) { v.set({ f: 50 }); v.to({ f: 90 }, { dur: 4200, delay: 300, ease: t => t }); } else if (race || jump) v.set({ f: 125 }); else v.to({ f: 125 }, { dur: i === 6 ? 900 : 2400, ease: t => t });
      if (up) v.to({ women: 1, tens: 1 }, { dur: 400, delay: 500 });
      if (race) { v.to({ women: 0 }, { dur: 350 }); v.to({ tens: 0 }, { dur: 1, delay: 350 }); v.set({ race: 0 }); v.to({ race: RACE }, { dur: RACE, delay: 1000, ease: t => t }); } // first the studies go, then the lanes come
      v.to({ life: [1, 0.75, 1, 0.13, 0, 1, 1][i], pale: 0.68 * on(5, 6), two: on(0, 1), many: on(2, 3), tens: on(4), ab: on(5, 6), from: i === 3 ? 75 : AT }, soon);
      v.to({ women: on(3, 4) }, { dur: 700, delay: i === 3 && prev !== 4 ? 1200 : 0 }); v.to({ words0: on(0) }, { dur: 400, delay: i === 0 && prev === 1 ? 600 : 0 }); v.to({ words1: on(1) }, { dur: 700, delay: i === 1 ? 1900 : 0 }); v.to({ words5: on(5) }, race ? soon : i === 5 ? { dur: 600, delay: 700 } : { dur: 250 }); v.to({ play: on(6) }, i === 6 ? { dur: 600, delay: 700 } : { dur: 250 }); v.to({ hill: on(2) }, { dur: 600, delay: i === 2 ? 1400 : 0 });
      if (i === 2) { v.set({ h: 50 }); v.to({ h: 100 }, { dur: 3600, delay: 2100 }); }
      if (i === 3 && prev !== 4) { v.set({ real: 58 }); v.to({ real: 112 }, { dur: 2200, delay: 1800, ease: t => t }); } else if (i > 3) v.set({ real: 112 });
      if (i === 4 && !up) fan(1400);
      v.to(i === 6 ? { ka: p.k, za: p.z, sa: p.s } : { ka: 1, za: AB.zA, sa: AB.share }, { dur: 900 });
    },
    frame() {
      const g = ctx.g; g.clearRect(0, 0, ctx.W, ctx.H); axes(g); if (ctx.step === 0 && march.value !== Math.min(100, v.f)) march.set(Math.min(100, v.f), false);
      g.save(); g.beginPath(); g.rect(l - 40, top - 40, rgt - l + 80, base - top + 41); g.clip(); // the camera looks at a window of ages
      if (v.hill > 0.01) { const x = X(v.h); lives(g, l - 1, x, v.life); lives(g, x, rgt, v.life * lerp(1, 0.2, v.hill)); } else lives(g, l - 1, rgt + 8, v.life);
      pair(g); many(g); women(g); cross(g); g.restore();
    },
  };
}
