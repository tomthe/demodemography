// Chapter 17: populations that forget their past.
// One object throughout: a skyline of 101 columns, the women of a population by age. While a year passes every column travels one age to
// the right and loses its dead, and a new column grows in at the left. Nothing else ever happens here.
// Two skylines can share one horizon: the second hangs below it like a reflection, so equal shapes are symmetrical.

import { clamp, lerp, ease, smooth, sum, linear, fmt, font, text, line, dot, curve, ageGradient, ageStrip, rgba, h, data, demog } from '../kit/index.js';

const N = 101, LAST = 5, LONG = 150;
const FORGOTTEN = 0.05;                            // fewer than 1 in 20 would have to change their age
const CITY = '4444155516666144441999CC1FFIFF1HHHHHH1DDDD1IIIII1CCC177771888818888166B661444414444133333222222111110';

// ---------------------------------------------------------------- the machine
const share = a => { const t = sum(a); return Float64Array.from(a, n => (t > 0 ? n / t : 0)); };
const only = age => { const a = new Float64Array(N); a[age] = 1; return a; };
/** year after year through a Leslie matrix; L may be a function that gives the matrix of year t */
const run = (start, L, years) => { const P = [Float64Array.from(start)]; for (let t = 0; t < years; t++) P.push(demog.leslieStep(P[t], typeof L === 'function' ? L(t) : L)); return P; };
const apart = (A, B) => A.map((p, t) => demog.dissimilarity(p, B[t]));
const rates = (c, y) => { const asfr = c.asfr(y), srb = c.at('srb', y), lt = demog.lifeTable(c.mx(y, 'f'), { sex: 'f', ax0: c.at('a0f', y) }); return { asfr, srb, lt, L: demog.leslie(asfr, lt, srb) }; };
/** one place and year: its matrix, the growth rate r and the shape it leads to, and how long an echo lasts */
async function machine(id, year = 2023) {
  const c = await data.country(id), { asfr, srb, lt, L } = rates(c, year), r = demog.lotkaR(asfr, lt, srb);
  return { id, c, asfr, L, r, end: share(demog.stablePop(lt, lt, r, srb).f), wave: demog.lotkaWave(asfr, lt, srb) };
}
/** years until a start is within 5% of the final shape for good; Infinity if (almost) nobody in it will ever have a daughter */
function memory(start, M, years) {
  const p = Float64Array.from(start), n0 = sum(p); let last = 0, n = n0;
  for (let t = 0; t <= years; t++) { n = sum(p); let d = 0; for (let x = 0; x < N; x++) d += Math.abs(p[x] / n - M.end[x]); if (d / 2 >= FORGOTTEN) last = t + 1; if (t < years) demog.leslieStep(p, M.L, p); }
  return (n / n0) * Math.exp(-M.r * years) < 0.001 ? Infinity : last;
}
/** The longest memory these rates allow. The difference between two shapes is convex, so no mixture of ages is remembered longer than the most
 *  stubborn single age in it. That is either the newborn, whose daughters are all still to come, or an age close to the last births. */
function limit(M) {
  if (!M.limit) { const years = Math.ceil(70 + 5.6 * M.wave.halfLife), all = [memory(only(0), M, years)]; for (let a = 30; a < 55; a++) all.push(memory(only(a), M, years)); M.limit = Math.max(...all.filter(Number.isFinite)); }
  return M.limit;
}

export default async function (ctx) {
  const { theme, ui } = ctx;
  const [W, NER, KOR, nga, deu] = await Promise.all([machine('WLD'), machine('NER'), machine('KOR'), data.country('NGA'), data.country('DEU')]);

  // ---------------------------------------------------------------- the populations of steps 1 to 4
  // 1 and 2: two absurd starts, the world's rates. Each is drawn relative to what it grows to in the long run, so both end at the same size
  const FAR = 700, absurd = [0, 40].map(age => { const P = run(only(age), W.L, FAR), q = sum(P[FAR]) * Math.exp(-W.r * FAR), A = P.slice(0, LONG + 1); return { q, size: A.map(p => 1000 * sum(p)), P: A.map((p, t) => p.map(n => (n / q) * Math.exp(-W.r * t))) }; });
  await ctx.pause();
  const parted = [NER, KOR].map(M => run(W.end, M.L, 200).map(share));
  await ctx.pause(); const years = []; for (let t = 0; t < 70; t++) { if (t % 8 === 0) await ctx.pause(); years.push(rates(nga, 1950.5 + t).L); }
  const real = [deu, nga].map(c => run(c.pop(1950, 'f'), t => years[t], 70).map(share));
  await ctx.pause();
  const FILM = [null, absurd.map(a => a.P), [null, absurd[0].P], parted, real], D = [null, apart(...FILM[1]), null, null, apart(...real)];

  const v = ctx.values({ base: 0, lie: 0, tower: 0, stand: 0, play: 0, seal: 0 });
  let back = false, since = 0;                      // entered from below: show the last year at once; when the picture last changed its subject
  /** years gone by after some ms: a moment to look, a slow start, then a steady pace */
  const passed = (ms, end, wait, v0, v1, ramp = 3.5) => { if (back) return end; const t = Math.max(0, ms - wait) / 1000; return Math.min(end, t < ramp ? v0 * t + ((v1 - v0) * t * t) / (2 * ramp) : ((v0 + v1) / 2) * ramp + v1 * (t - ramp)); };

  // ---------------------------------------------------------------- geometry
  let X, G;
  function layout() {
    const { box: b, compact, phone } = ctx, sky = phone ? 78 : b.y + (compact ? 58 : 84), top = sky + (phone ? 18 : compact ? 12 : 0), foot = b.b - (phone ? 20 : compact ? 24 : 46), gut = phone ? 22 : compact ? 26 : 34, half = (foot - top - gut) / 2;
    X = linear([0, N], [b.x, b.r]); const floor = b.b - (phone ? 108 : compact ? 124 : 182);
    G = { top, foot, gut, half, d: X(1) - X(0), mid: top + half, floor, sky, room: floor - sky, ground: b.b - (compact ? 22 : 32), size: phone ? 13.5 : compact ? 15 : 17, small: phone ? 13 : 14, low: phone && half < 80 };
    G.strip = { x0: b.x + (phone ? 122 : compact ? 156 : 200), x1: b.r - (phone ? 6 : 12), y0: floor + (phone ? 47 : compact ? 54 : 74), y1: b.b - (phone ? 17 : 26) };
    const x0 = b.x + (compact ? 24 : 32), T = phone ? 120 : LONG, bars = phone ? 34 : 88, under = phone ? 92 : compact ? 110 : 168, roof = sky - (phone ? 14 : 0), s = Math.min((b.r - x0 - bars) / T, (b.b - roof - under) / 100);
    G.lexis = { x0, T, s, bars, base: roof + 100 * s, births: phone ? 54 : compact ? 64 : 104, x: t => x0 + t * s, y: a => roof + (100 - a) * s };
  }
  const baseOf = i => (i <= 0 ? G.ground : i === LAST ? G.floor : G.mid + (G.low && i === 3 ? 14 : 0)); // on a low stage the words over the first skyline need more room, and the second hangs less deep

  // ---------------------------------------------------------------- skylines
  // Column k holds the ages k - 1 + f to k + f, where f is the part of the year that has passed; k = 0 are the babies born so far
  const two = () => [new Float64Array(N + 1), new Float64Array(N + 1)], shown = two(), before = two(), next = two(); let phase = 0;
  function columns(P, t, scale, out) { const i = Math.min(Math.floor(t), P.length - 1), f = t - i, now = P[i], then = P[Math.min(i + 1, P.length - 1)]; out[0] = then[0] * scale; for (let k = 1; k <= N; k++) out[k] = lerp(now[k - 1], then[Math.min(k, N - 1)], f) * scale; return f; }
  /** the picture gets a new subject: whatever is on screen now glides into it */
  function cut() { shown.forEach((a, w) => before[w].set(a)); since = ctx.now; }
  function skyline(g, H, f, dir, room, u, off = 0) {
    const gap = u > 6 ? 1.3 : u > 4 ? 0.9 : 0.6; let over = false; g.beginPath();
    for (let k = 0; k <= N; k++) { const lo = Math.max(0, k - 1 + f), hi = Math.min(N, k + f), w = (hi - lo) * u - gap, y = Math.min(H[k], room); if (w <= 0 || y < 0.3) continue; if (H[k] > room + 1) over = true; g.rect(lo * u + gap / 2, dir < 0 ? -y : off, w, y); }
    g.fillStyle = ageGradient(g, theme, 0, 100 * u, 1, true); g.fill();
    if (over) { const e = dir < 0 ? -room : off + room, gr = g.createLinearGradient(0, e, 0, e - dir * 46); gr.addColorStop(0, theme.ground); gr.addColorStop(1, rgba(theme.ground, 0)); g.fillStyle = gr; g.fillRect(-2, dir < 0 ? e - 1 : e - 46, N * u + 4, 47); } // a tower through the roof
  }
  /** what a population once looked like: one line around its columns */
  function trace(g, P, scale, y, dir, alpha) { g.save(); g.globalAlpha *= alpha; g.beginPath(); g.moveTo(X(0), y); for (let a = 0; a < N; a++) { const top = y + dir * Math.min(P[a] * scale, G.room); g.lineTo(X(a), top); g.lineTo(X(a + 1), top); } g.strokeStyle = theme.ink; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke(); g.restore(); }
  const ages = (g, y, alpha = 1) => { for (let a = 0; a <= 100; a += 10) if (!ctx.phone || a % 20 === 0) text(g, a === 100 ? '100+' : a ? String(a) : 'age 0', a === 100 ? X(N) : X(a), y, { size: G.small, color: theme.ink2, align: a === 100 ? 'right' : a ? 'center' : 'left', alpha }); };

  /** the strip of age colours along the age axis; where two skylines share it, a thin one at the foot of each */
  function shore(g, alpha = 1) {
    const two = smooth(v.tower) * (1 - v.play), height = lerp(ctx.compact ? 3.5 : 5, ctx.phone ? 2 : 3, two); ageStrip(g, X(0), X(N), v.base + lerp(3, 2, two), theme, { height, alpha });
    ageStrip(g, X(0), X(N), v.base + G.gut - 2 - height, theme, { height, alpha: alpha * two });
  }

  /** how high the columns of both skylines should be now, in px; gives the year */
  function aim(i, ms) {
    if (i === LAST) { next[1].fill(0); return heights(next[0]); }
    const F = FILM[i], T = i === 2 ? G.lexis.T : F[1].length - 1, level = W.end[0], t = i === 1 ? passed(ms, T, 1900, 7, 15) : i === 2 ? passed(ms, T, 1700, 8, 16, 5) : i === 3 ? passed(ms, T, 1700, 14, 34) : passed(ms, T, 1500, 6, 10);
    const room = G.half - 2, scale = i < 3 ? ((i === 1 ? lerp(0.54, 0.84, smooth((t - 60) / 80)) : 0.6) * room) / level : ((ctx.compact && i === 3 ? 0.78 : 0.94) * room) / (i === 3 ? NER.end[0] : 0.0436);
    F.forEach((P, w) => { if (P) phase = columns(P, t, scale, next[w]); else next[w].fill(0); });
    return { t, scale, busy: t < T };
  }
  function skylines(g, i, ms) {
    const A = aim(i, ms), t = ctx.now - since, ringing = i === LAST && intro < 1; let busy = A.busy;
    shown.forEach((S, w) => { for (let k = 0; k <= N; k++) { const m = ctx.still ? 1 : ease.inOut(clamp((t - k * 4) / 800)), hidden = ringing && !w && k > intro * (N + 1); if (m < 1) busy = true; S[k] = ringing && !w && !hidden ? next[w][k] : lerp(before[w][k], hidden ? 0 : next[w][k], m); } });
    // the frame both skylines live in: the horizon, or for the echoes a line standing upright at year t
    const p = v.stand, L = G.lexis, u = lerp(G.d, L.s, p), room = lerp(G.half, G.room, v.play), thin = lerp(1, L.bars / (1.72 * 0.6 * G.half), p);
    g.save(); g.translate(lerp(X(0), L.x(i === 2 ? A.t : L.T), p), lerp(v.base, L.base, p)); g.rotate((-Math.PI / 2) * p); g.scale(1, thin);
    if (p < 1) skyline(g, shown[0], phase, -1, room, u);
    if (v.play < 1) skyline(g, shown[1], phase, 1, G.half, u, lerp(G.gut, 3 / thin, p));
    g.scale(1, 1 / thin); if (p > 0) { g.strokeStyle = ageGradient(g, theme, 0, 100 * u, 1, true); g.lineWidth = 2.5; g.globalAlpha = smooth(p * 5); g.beginPath(); g.moveTo(0, 0); g.lineTo(100 * u, 0); g.stroke(); }
    g.restore();
    shore(g, 1 - smooth(p * 4)); ages(g, v.base + lerp(G.gut / 2 + 5, ctx.compact ? 19 : 24, v.play), 1 - smooth(p * 4));
    return { ...A, busy };
  }

  // ---------------------------------------------------------------- step 0: beads in slots, five years to a slot and to a turn
  const SLOTS = 20, TURNS = 40, TURN = 2700, five = run(W.c.pop(2023, 'f'), W.L, 5 * TURNS + 5); let B, turn = 0;
  // before the first turn the axis stands upright, as in the first chapter, and lies down with everybody on it: v.lie
  const slot = (p, i) => sum(p.subarray(5 * i, i === SLOTS - 1 ? N : 5 * i + 5));
  const cells = { surv: Array.from({ length: SLOTS - 1 }, (_, i) => slot(five[5], i + 1) / slot(five[0], i)), fert: Array.from({ length: SLOTS }, (_, i) => sum(W.asfr.subarray(5 * i, 5 * i + 10))) }; // daughters of a turn: births at the ages a woman passes through
  function countBeads() {
    const phone = ctx.phone, unit = phone ? 2e7 : 1e7, per = phone ? 1 : 2, wide = 5 * G.d;
    const n = Array.from({ length: TURNS + 2 }, (_, k) => Array.from({ length: SLOTS }, (_, i) => Math.round(slot(five[5 * k], i) / unit)));
    const pitch = Math.min((wide / per) * 0.97, ((G.ground - G.sky) * 0.62) / Math.ceil(Math.max(...n.flat()) / per));
    // the ages at which the daughters of one turn are born to their mothers, one for every new dot
    const mothers = n.map((_, k) => { if (!k) return []; const w = W.asfr.map((r, a) => r * five[5 * k - 3][a]), all = sum(w), out = []; let c = 0, a = 0; for (let j = 0; j < n[k][0]; j++) { const u = ((j + 0.5) / n[k][0]) * all; while (c + w[a] < u) c += w[a++]; out.push(a + (u - c) / w[a]); } return out.map((x, j) => out[(j * 7) % out.length]); });
    B = { n, per, pitch, r: pitch * 0.43, wide, mothers }; ctx.out('unit', phone ? '20' : '10');
  }
  const place = (i, j) => [X(5 * i) + B.wide * 0.5 + ((j % B.per) - (B.per - 1) / 2) * B.pitch, v.base - (Math.floor(j / B.per) + 0.5) * B.pitch];
  /** every bead at this moment of the turn: [x, y, radius, age, alpha] */
  function beadsNow() {
    const k = Math.min(TURNS, Math.floor(turn / TURN)), tau = k < TURNS ? turn - k * TURN : 0, now = B.n[k], then = B.n[k + 1], out = []; let ring = null;
    for (let i = 0; i < SLOTS; i++) {
      const stay = i < SLOTS - 1 ? Math.min(now[i], then[i + 1]) : 0, late = tau - (SLOTS - 1 - i) * 16, p = ease.inOut(clamp(late / 640)), q = clamp(late / 800);
      for (let j = 0; j < now[i]; j++) {
        const [x, y] = place(i, j);
        if (j < stay) { const o = [x + p * B.wide, y - Math.sin(Math.PI * p) * B.pitch * 0.5, B.r, 5 * (i + p) + 2.5, 1]; out.push(o); if (j === 0 && i === k % SLOTS) ring = o; }
        else out.push([x, lerp(y, v.base + 14, ease.out(q)), B.r, 5 * i + 2.5, 1 - smooth((q - 0.7) / 0.3)]);
      }
    }
    B.mothers[k + 1].forEach((a, j) => {
      const u = clamp((tau - 1080 - j * 20) / 780); if (!u) return;
      const p = ease.inOut(u), i = Math.min(SLOTS - 1, Math.floor(a / 5)), [x1, y1] = place(0, j), x0 = X(a), y0 = v.base - Math.ceil(then[i] / B.per) * B.pitch, up = 2 * (Math.min(y0, y1) - B.pitch * (3 + (j % 5))) - y0, q = 1 - p;
      out.push([q * q * x0 + p * q * (x0 + x1) + p * p * x1, q * q * y0 + 2 * p * q * up + p * p * y1, B.r * lerp(0.4, 1, p), 2.5, clamp(u * 5)]);
    });
    return { out, ring, tau, k };
  }
  function beads(g, i, dt) {
    const w = v.tower, on = 1 - smooth(w * 3), d = G.d, up = 1 - v.lie, tall = lerp(1, (0.97 * (G.ground - G.sky)) / (N * d), up), flat = smooth((v.lie - 0.95) / 0.05), foot = X(0) + up * 0.62 * N * d; if (i === 0 && w === 0 && !ctx.still && ctx.stepTime > 2300) turn = Math.min(TURNS * TURN, turn + dt);
    const { out, ring, tau, k } = beadsNow(), bins = new Map();
    // on the way to step 1 the crowd piles up in two towers, one bead to a year of width
    out.forEach(([x, y, r, a, alpha], n) => { if (w > 0) { const p = ease.inOut(clamp(w * 1.7 - 0.7 * ((n * 0.618) % 1))), down = n % 2, s = ((n >> 1) + 0.5) * d; x = lerp(x, X(down ? 40.5 : 0.5), p); y = lerp(y, down ? v.base + G.gut + s : v.base - s, p); r = lerp(r, d * 0.45, p); a = lerp(a, down ? 40.5 : 0.5, p); } const key = Math.round(a) + 1000 * Math.round(alpha * 20); if (!bins.has(key)) bins.set(key, [a, alpha, []]); bins.get(key)[2].push(x, y, r); });
    if (up > 0.8) for (let a = 0; a <= 100; a += 20) text(g, a ? String(a) : 'age 0', foot + 16, v.base - a * d * tall + 5, { size: G.small, color: theme.ink2, alpha: smooth((up - 0.8) / 0.2) });
    g.save(); g.translate(foot, v.base); g.rotate((-Math.PI / 2) * up); g.scale(tall, tall); g.translate(-X(0), -v.base);
    if (w <= 0.88) shore(g); if (w > 0) { g.beginPath(); g.rect(0, G.top, ctx.W, G.foot - G.top); g.clip(); }
    for (const [a, alpha, L] of bins.values()) { g.globalAlpha = alpha * (1 - smooth((w - 0.94) / 0.06)); if (g.globalAlpha < 0.01) continue; g.fillStyle = theme.age(a); g.beginPath(); for (let j = 0; j < L.length; j += 3) { g.moveTo(L[j] + L[j + 2], L[j + 1]); g.arc(L[j], L[j + 1], L[j + 2], 0, 6.2832); } g.fill(); }
    g.restore();
    if (on > 0.01) {
      const one = ctx.still ? 1 : 1 - smooth((tau - 900) / 200), two = ctx.still ? 1 : 1 - one; g.save();
      g.globalAlpha = on * flat; if (ring) { g.beginPath(); g.arc(ring[0], ring[1], B.r + 3, 0, 6.2832); g.strokeStyle = theme.ink; g.lineWidth = 2.5; g.stroke(); }
      ages(g, v.base + (ctx.compact ? 20 : 31)); rules(g, one, two); matrix(g, one, two); g.restore();
    }
    if (i === 0) tell([String(5 * k), ctx.phone ? 'years' : 'years later'], [fmt.big(sum(five[5 * k])), 'women']);
    return i === 0 && turn < TURNS * TURN && !ctx.still;
  }
  function rules(g, one, two) {
    const s = G.size, y = G.sky + s * 1.5; (ctx.phone ? ['Up one slot, or out', 'Daughters fill the first slot'] : ['Everyone moves up one slot, or drops out', 'Women from 15 to 49 fill the first slot']).forEach((rule, i) => { const alpha = lerp(0.45, 1, [one, two][i]), yy = y + i * s * 1.75; text(g, String(i + 1), ctx.box.x, yy, { size: s * 1.12, weight: 800, face: 'display', color: theme.ink, alpha }); text(g, rule, ctx.box.x + s * 1.35, yy, { size: s, weight: 600, color: theme.ink, alpha }); });
  }
  /** the Leslie matrix as a picture of itself: births in the top row, survivors below the diagonal, zeros everywhere else */
  function matrix(g, one, two) {
    const c = ctx.phone ? Math.min(5.4, (G.ground - G.sky) / 40) : ctx.compact ? 7.5 : Math.min(12.6, G.room / 27), tiny = c < 5, x0 = ctx.box.r - SLOTS * c, y0 = G.sky + (ctx.phone ? 6 : 8), { surv, fert } = cells, most = Math.max(...fert), was = g.globalAlpha, size = ctx.phone ? 13 : 14, halo = ctx.phone && theme.ground; // on a phone the zeros stand too close for words between them
    g.fillStyle = theme.a('ink3', 0.5); g.beginPath(); for (let i = 0; i < SLOTS; i++) for (let j = 0; j < SLOTS; j++) if (i !== j + 1 && (i || fert[j] < 0.002)) g.rect(x0 + (j + 0.5) * c - 0.7, y0 + (i + 0.5) * c - 0.7, 1.4, 1.4); g.fill();
    const cell = (i, j, part, k) => { const r = c * 0.92 * Math.sqrt(part); g.globalAlpha = was * lerp(0.5, 1, k); g.fillStyle = theme.age(5 * j + 2.5); g.fillRect(x0 + (j + 0.5) * c - r / 2, y0 + (i + 0.5) * c - r / 2, r, r); };
    surv.forEach((s, j) => cell(j + 1, j, s, one)); fert.forEach((f, j) => f > 0.002 && cell(0, j, f / most, two)); g.globalAlpha = was;
    text(g, 'births', x0 + 10.6 * c, y0 + c * 0.5 + size * 0.36, { size, color: theme.ink, halo, alpha: lerp(0.5, 1, two) }); text(g, 'survivors', x0 + (tiny ? 6.9 : 8.2) * c, y0 + (tiny ? 5.5 : 6.2) * c, { size, color: theme.ink, halo, alpha: lerp(0.5, 1, one) }); if (!ctx.phone) text(g, 'Leslie matrix', x0, y0 + 19.4 * c, { size: 15, weight: 700, color: theme.ink });
  }

  // ---------------------------------------------------------------- step 2: the skyline stands up and is pulled through time
  let cloth;
  const births = absurd[0].P.map(p => p[0] / W.end[0]), crests = births.map((b, t) => t).filter(t => t > 1 && t < LONG && births[t] > births[t - 1] && births[t] >= births[t + 1]);
  /** one thread for the girls born in each year, at 45 degrees, as bright as they are many */
  function* weave() {
    const { s, T } = G.lexis, { dpr } = ctx, P = absurd[0].P, hgt = 100 * s; cloth = document.createElement('canvas'); cloth.width = Math.ceil(T * s * dpr); cloth.height = Math.ceil(hgt * dpr);
    const g = cloth.getContext('2d'); g.scale(dpr, dpr);
    for (let k = 0; k <= T; k++) {
      if (k % 12 === 11) yield;
      const gr = g.createLinearGradient(0, hgt, 0, 0); for (let a = 0; a <= 100; a += 4) { const t = Math.min(LONG, k + a); gr.addColorStop(a / 100, rgba(theme.ageRGB(a), clamp(P[t][t - k] / W.end[0] / 1.7) ** 1.3)); }
      g.strokeStyle = gr; g.lineWidth = k ? s * 0.56 : Math.max(3, s * 1.05); g.beginPath(); g.moveTo((k - 0.5) * s, hgt); g.lineTo((k + 99.5) * s, 0); g.stroke();
    }
  }
  function echoes(g, t) {
    const { x, y, s, T, births: high } = G.lexis, { dpr, box: b } = ctx, on = smooth((v.stand - 0.62) / 0.38); if (on < 0.01) return;
    g.save(); g.globalAlpha = on;
    for (const a of [0, 20, 40, 60, 80, 100]) { line(g, x(0), y(a), x(T), y(a), theme.rule, 1); text(g, a ? String(a) : 'age 0', x(0) - 8, y(a) + 5, { size: G.small, color: theme.ink2, align: 'right' }); }
    const cut = Math.min(cloth.width, (x(t) - x(0)) * dpr); if (cut > 1) g.drawImage(cloth, 0, 0, cut, cloth.height, x(0), y(100), cut / dpr, 100 * s);
    // the births of every year, drawn by the same front
    const y0 = b.b - (ctx.compact ? 18 : 26), yb = k => y0 - births[k] * high * 0.56; line(g, x(0), y0, x(T), y0, theme.ink3, 1.5);
    curve(g, Math.max(2, Math.floor(t) + 1), k => (k ? [x(k), yb(k)] : null), theme.age(0), 2.5);
    for (let k = 0; k <= T; k += ctx.phone ? 40 : 25) text(g, k ? String(k) : 'year 0', x(k), b.b, { size: G.small, color: theme.ink2, align: 'center' });
    const o = { size: Math.min(15, G.size), weight: 600, color: theme.ink, halo: theme.ground };
    ['daughters', 'granddaughters', 'great-granddaughters'].forEach((name, n) => { const c = crests[n], left = !n && ctx.phone, close = n && (ctx.phone || s < 2.4); if (n < 2 || s > 4.5) text(g, name, left ? Math.max(x(c) + 14, x(0) + 62) : x(c) - (close ? 16 : 0), yb(c) - 9, { ...o, align: left ? 'right' : close ? 'left' : 'center', alpha: smooth((t - c - 2) / 5) }); });
    text(g, 'the first girls', x(38) - 9, y(38) - 9, { ...o, rotate: -Math.PI / 4, align: 'center', alpha: smooth((t - 58) / 6) });
    const over = s > (ctx.phone ? 1.9 : 2.4); text(g, ctx.phone ? 'births' : 'newborn girls, year by year', x(T) + (over ? 0 : 8), yb(T) + (over ? -11 : 5), { size: G.small, color: theme.ink2, align: over ? 'right' : 'left', alpha: smooth((t - T + 8) / 6) });
    const [, c, e] = crests, y1 = y0 - 13; if (high > 80) { const alpha = smooth((t - e - 2) / 5), w = 30; g.globalAlpha = on * alpha; for (const [p, q] of [[x(c), x((c + e) / 2) - w], [x((c + e) / 2) + w, x(e)]]) line(g, p, y1, q, y1, theme.ink3, 1.5); for (const p of [c, e]) line(g, x(p), y1 - 5, x(p), y1 + 5, theme.ink3, 1.5); text(g, `${e - c} years`, x((c + e) / 2), y1 + 5, { size: 14, color: theme.ink, align: 'center' }); }
    g.restore();
  }

  // ---------------------------------------------------------------- step 5: the reader draws
  // draft: what has been drawn, in shares of the final population, so that drawing and outline have one scale. film: what becomes of it.
  const draft = new Float64Array(N), film = { P: [], size: [], d: [], growth: [] }, wet = new Float64Array(N).fill(-1e9), kick = new Float64Array(N), goal = ctx.series(N);
  let M = W, T = LONG, year = 0, fit = 0, rest = 0, playing = false, hand = null, stroke = null, intro = 0, ringY = 0, hover = -1, asked = 0, touched = false, said = '';
  const roof = () => 2 * Math.max(...M.end), px = () => G.room / roof();      // the outline fills half the height
  /** run the drawing through the whole future; quick enough to do it at every movement of the finger */
  function foresee() {
    const n0 = sum(draft), at = t => (film.P[t] ||= new Float64Array(N)); let n = 1; film.gone = film.empty = 0; for (let a = 0; a < N; a++) at(0)[a] = n0 ? draft[a] / n0 : 0;
    for (let t = 0; t <= T; t++) {
      const p = at(t), q = at(t + 1); film.size[t] = n; film.d[t] = demog.dissimilarity(p, M.end); if (film.d[t] >= FORGOTTEN) film.gone = t + 1; if (n > 0.001) film.empty = t + 1;
      demog.leslieStep(p, M.L, q); const s = sum(q); film.growth[t] = s - 1; n *= s; if (s) for (let a = 0; a < N; a++) q[a] /= s;
    }
    film.none = !n0; film.dies = n * Math.exp(-M.r * (T + 1)) < 0.001; film.end = film.dies ? film.empty : film.gone; film.stop = Math.min(T, film.dies ? film.end + 4 : Math.max(50, film.end + 30)); if (ctx.step === LAST) tellGame();
  }
  const PRESET = { city: () => Float64Array.from(CITY, c => parseInt(c, 36)), newborn: () => only(0), forty: () => only(40), upside: () => Float64Array.from(M.end).reverse(), home: async () => (await data.country(home)).pop(2023, 'f'), nothing: () => draft.map(() => 0) };
  const tellGame = () => ctx.describe(`${WORDS[LAST]}${film.none || film.dies ? '' : ` This one is forgotten after ${film.gone} years.`}`);
  function rewind() { year = fit = rest = 0; playing = false; foresee(); ctx.invalidate(); }
  async function load(name, mine) { const p = share(await PRESET[name]()); if (mine && !mine()) return; if (ctx.step === LAST) cut(); draft.set(p); asked = ctx.now; rewind(); }
  function span() { T = Math.ceil((limit(M) * 1.25) / 5) * 5; slider.bounds(0, T); ctx.out('limit', String(limit(M))); }
  async function setRates(id, mine) { const m = await machine(id), on = playing, k = px(); if (!mine()) return; M = m; for (let a = 0; a < N; a++) draft[a] *= k / px(); goal.to(M.end.map(n => n * px()), { dur: 700 }); if (ctx.step === LAST) cut(); span(); rewind(); playing = on; }

  /** the columns of the game, in px: the drawing, or what has become of it */
  function heights(out) {
    const k = px(), i = Math.floor(year);
    if (year > 0) { phase = columns(film.P, year, k, out); if (film.dies) { const n = lerp(film.size[i], film.size[Math.min(T, i + 1)], phase); for (let c = 0; c <= N; c++) out[c] *= n; } return { t: year, busy: playing }; }
    phase = 0; out[0] = 0; let busy = playing;
    for (let a = 0; a < N; a++) { const age = ctx.now - wet[a]; out[a + 1] = lerp(draft[a], film.P[0][a], ease.inOut(fit)) * k; if (age < 900 && !ctx.still) { busy = true; out[a + 1] = Math.max(0, out[a + 1] + kick[a] * Math.exp(-age / 170) * Math.sin(age / 52)); } }
    return { t: 0, busy };
  }
  function set(a, y) { if (a < 0 || a >= N) return; const k = px(), was = draft[a] * k; draft[a] = y / k; if (Math.abs(y - was) > 2) kick[a] = clamp((y - was) * 0.2, -9, 9); wet[a] = ctx.now; }
  /** every column between the last position of the finger and this one; the brush also takes the next years ahead, so that a mere tap builds a tower */
  function paint(p) {
    const a = clamp(Math.floor(X.invert(p.x)), 0, N - 1), up = G.floor - p.y, y = up < 5 ? 0 : Math.min(up, G.room - 1), w = ctx.phone ? 2 : 1;
    if (!stroke) stroke = { a, y, dir: 0 }; if (a !== stroke.a) stroke.dir = Math.sign(a - stroke.a);
    for (let b = stroke.a; b !== a; b += stroke.dir) set(b, lerp(stroke.y, y, (b - stroke.a) / (a - stroke.a)));
    for (let b = stroke.dir > 0 ? 0 : -w; b <= (stroke.dir < 0 ? 0 : w); b++) set(a + b, y);
    stroke.a = a; stroke.y = y; foresee(); ctx.invalidate();
  }
  /** a finger on the skyline: what is on screen now becomes the drawing, and time starts again */
  function touch(p) {
    const on = playing, k = px(), H = shown[0]; for (let a = 0; a < N; a++) draft[a] = Math.min(roof(), year > 0 ? (phase * H[a] + (1 - phase) * H[a + 1]) / k : lerp(draft[a], film.P[0][a], ease.inOut(fit)));
    rewind(); playing = on; intro = 1; touched = true; starts.set('own'); stroke = null; since = -1e9; paint(p);
  }
  const seek = t => { playing = false; rest = 0; intro = fit = 1; year = clamp(t, 0, film.stop); ctx.invalidate(); };
  function press() {
    if (playing) playing = false; else { if (year >= film.stop) { cut(); year = fit = 0; rest = 800; } playing = true; intro = 1; }
    if (ctx.still && playing) seek(film.stop);
  }
  function tick(dt) {
    if (!playing || hand === 'sky') return;
    if (film.none) playing = false; else if (rest > 0) rest -= dt; else if (fit < 1) fit = Math.min(1, fit + dt / 500);
    else { year = Math.min(film.stop, year + (lerp(7, 18 * (T / 145) ** 0.75, smooth(year / 40)) * dt) / 1000); if (year >= film.stop) playing = false; }
  }
  const zone = p => { const s = G.strip; return ctx.step !== LAST ? null : p.x > X(0) - 14 && p.x < X(N) + 10 && p.y > G.sky - 20 && p.y < G.floor + 12 ? 'sky' : p.x > s.x0 - 10 && p.x < s.x1 + 10 && p.y > s.y0 - 12 && p.y < ctx.box.b + 6 ? 'strip' : null; };
  const yearAt = x => ((x - G.strip.x0) / (G.strip.x1 - G.strip.x0)) * T;
  let from = null; // a finger draws once it goes sideways; going up or down it scrolls the page (touch-action in the stylesheet)
  ctx.onPointer({
    move(p) {
      if (p.touch && from) { if (hand === 'sky') paint(p); else if (Math.abs(p.x - from.x) > Math.max(5, Math.abs(p.y - from.y))) { hand = 'sky'; touch(from); paint(p); } return; }
      const z = zone(p); ctx.cursor(z === 'sky' ? 'crosshair' : z ? 'ew-resize' : ''); hover = z === 'sky' ? Math.floor(X.invert(p.x)) : -1;
    },
    leave() { hover = -1; ctx.cursor(''); if (from) { from = null; if (hand) asked = ctx.now; hand = null; } },
    tap(p) { if (from) touch(p); from = hand = null; asked = ctx.now; },
    grab(p) { hand = zone(p); from = null; if (p.touch && hand === 'sky') { from = p; hand = null; } if (hand === 'sky') touch(p); else if (hand) seek(yearAt(p.x)); return hand; },
    drag(p) { if (hand === 'sky') paint(p); else seek(yearAt(p.x)); },
    drop(p) { hand = null; asked = ctx.now; hover = p.touch || zone(p) !== 'sky' ? -1 : Math.floor(X.invert(p.x)); },
  });

  /** the line of time under the drawing: how far it is from the final shape in every year to come, past solid, future dotted */
  function strip(g) {
    const { x0, x1, y0, y1 } = G.strip, x = t => lerp(x0, x1, t / T), y = d => lerp(y1, y0, clamp(Math.log(Math.max(d, 1e-6) / 0.015) / Math.log(1 / 0.015))), lim = limit(M), { phone } = ctx;
    line(g, x0, y1, x1, y1, theme.ink3, 1.5); line(g, x0, y(FORGOTTEN), x1, y(FORGOTTEN), theme.ink3, 1.2, [5, 5]);
    for (let t = 0; t < T; t += T > 300 ? 100 : 50) if (!t || (phone ? x(t) - x0 > 52 && x(lim) - x(t) > 96 : Math.abs(x(t) - x(lim)) > 90)) text(g, t ? String(t) : 'year 0', x(t), ctx.box.b, { size: G.small, color: theme.ink2, align: t ? 'center' : 'left' });
    line(g, x(lim), y0, x(lim), y1 + 4, theme.ink2, 1.5); text(g, '1 in 20', Math.min(ctx.box.r, Math.max(x1, x(lim) + 40)), y(FORGOTTEN) - 5, { size: G.small, color: theme.ink2, align: 'right', halo: theme.ground }); text(g, `${lim}${phone ? '' : ' years'} at most`, x(lim), ctx.box.b, { size: G.small, weight: 700, color: theme.ink, align: phone ? 'right' : 'center' });
    if (film.none) return;
    const at = k => [x(k), y(film.d[k])], now = Math.floor(year), hx = x(year), hy = y(lerp(film.d[now], film.d[Math.min(T, now + 1)], year - now)), pin = x(film.end);
    if (year > 0) { g.beginPath(); g.moveTo(x0, y1); for (let k = 0; k <= now; k++) g.lineTo(...at(k)); g.lineTo(hx, hy); g.lineTo(hx, y1); g.fillStyle = theme.a('ink', 0.16); g.fill(); }
    curve(g, (film.dies ? film.end : T) - now + 1, k => at(now + k), theme.ink2, 2, { dash: [0.1, 5] }); curve(g, now + 2, k => (k > now ? [hx, hy] : at(k)), theme.ink, 2.5);
    line(g, pin, y0 - 6, pin, y1, theme.accent, 2.5); const s = film.dies ? `empty after ${film.end} years` : film.end ? `forgotten after ${film.end} years` : 'nothing to forget'; g.font = font(G.size, 700); const half = g.measureText(s).width / 2;
    text(g, s, clamp(pin, x0 + half, x1 - half), y0 - (phone ? 9 : 13), { size: G.size, weight: 700, color: year > 0 && year >= film.end ? theme.ink : theme.accent, align: 'center' });
    dot(g, hx, hy, phone ? 7 : 8, theme.ink, theme.ground, 2.5);
  }
  function finger(g, x, y, age) { const r = ctx.compact ? 24 : 17; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.strokeStyle = theme.ink; g.lineWidth = 3; g.stroke(); if (age != null) text(g, `age ${age}`, clamp(x, X(0) + 28, X(N) - 28), Math.max(G.sky - 8, y - r - 12), { size: G.size, weight: 700, color: theme.ink, align: 'center', halo: theme.ground }); }
  function result(g) {
    const lim = limit(M), alpha = smooth((year - film.end) / 3), s = ctx.phone ? Math.min(23, ctx.box.w / 14.6) : ctx.compact ? 30 : 44, o = { align: 'right', halo: theme.ground, haloWidth: 8, alpha }; if (!alpha) return;
    const [big, small] = film.dies ? ['Nobody left', 'No one here was young enough to have daughters'] : !film.gone ? ['Nothing to forget', 'This was the final shape already'] : film.gone >= lim ? [`${film.gone} years`, 'Nothing is remembered longer with these rates'] : [`Forgotten after ${film.gone} years`, `The longest possible is ${lim}`];
    const y = G.sky + s - (G.room < 150 ? 10 : 0); text(g, big, ctx.box.r, y, { size: s, weight: 800, face: 'display', color: theme.ink, ...o });
    if (!G.low || film.dies || film.gone >= lim) text(g, small, ctx.box.r, y + G.size * (G.low ? 1.4 : 1.7), { size: G.size, color: theme.ink2, max: ctx.box.w, ...o }); // on a low stage the strip below says enough about the limit, and the skyline needs the place
  }
  function game(g, i, ms) {
    const on = smooth(v.play * 2 - 1); if (!on) return false; let busy = false; const y0 = v.base, lit = year > 0 && year >= film.gone && !film.dies; if (lit && !v.target('seal')) v.to({ seal: 1 }, { dur: 1200 }); // the final shape: shown when a drawing has reached it, and from then on
    g.save(); g.globalAlpha = on;
    if (fit > 0) trace(g, film.P[0], px(), y0, -1, lerp(0.4, 0.2, lit ? smooth((year - film.gone) / 3) : 0) * fit);
    const end = a => [X(clamp(a - 0.5, 0, N)), y0 - goal.v[clamp(a - 1, 0, N - 1)]], dash = lit ? [] : [0.1, 7]; if (v.seal > 0) { const n = Math.ceil((N + 2) * v.seal); curve(g, n, end, theme.a('ground', 0.5), 6); curve(g, n, end, theme.ink, 3, { dash }); if (lit && !(G.low && film.gone >= limit(M))) text(g, 'the final shape', X(27), y0 - Math.max(...goal.v.slice(27, 28 + Math.ceil((G.size * 7) / G.d))) - 12, { size: G.size, weight: 700, color: theme.ink, halo: theme.ground, alpha: smooth(v.seal * 4 - 3) }); } strip(g); g.restore(); if (i !== LAST) return false;
    if (year === 0 && !ctx.still) for (let a = 0; a < N; a++) { const m = 1 - (ctx.now - wet[a]) / 420; if (m > 0) { g.fillStyle = theme.a('ink', m); g.fillRect(X(a) + 0.5, y0 - shown[0][a + 1] - 1.5, G.d - 1, 3); } } // the last strokes are still wet
    if (year > 0) result(g);
    if (intro < 1) { busy = true; if (ms > 700) { intro = clamp((ms - 700) / 1700); const c = clamp(intro * N, 0, N - 1), y = y0 - next[0][Math.round(c) + 1]; ringY = lerp(ringY || y, y, 0.35); finger(g, X(c + 0.5), ringY); } }
    else if (hand === 'sky') finger(g, clamp(ctx.pointer.x, X(0), X(N)), clamp(ctx.pointer.y, y0 - G.room, y0), stroke.a);
    else if (hover >= 0 && hover < N) text(g, `age ${hover}`, clamp(X(hover + 0.5), X(0) + 28, X(N) - 28), clamp(ctx.pointer.y - 16, G.sky + 6, y0 - 8), { size: G.size, weight: 700, color: theme.ink, align: 'center', halo: theme.ground });
    // a quiet call from the button until it is used
    const p = (ctx.now - asked) / 1600; if (!playing && !year && !film.none && intro >= 1 && !ctx.still && p < 5 && !hand) { busy = true; const e = start.el.getBoundingClientRect(), s = ctx.stage.getBoundingClientRect(), q = Math.max(0, p) % 1, m = 14 * ease.out(q); g.beginPath(); g.roundRect(e.left - s.left - m, e.top - s.top - m, e.width + 2 * m, e.height + 2 * m, 60); g.strokeStyle = theme.a('accent', 1 - q); g.lineWidth = 2.5; g.stroke(); }
    return busy;
  }

  // ---------------------------------------------------------------- numbers, words, controls
  const band = ctx.add('div', { class: 'readouts' }), R = [0, 1, 2].map(() => ui.readout(band, {})), euler = ctx.$('.euler'), hint = ctx.add('div', { class: 'hint' }, 'Drag to draw');
  const go = ctx.add('div', { class: 'go' }), start = ui.button(go, { label: 'Start', kind: 'accent', icon: 'play', on: press });
  const tell = (...list) => R.forEach((r, k) => { r.el.hidden = !list[k]; if (list[k]) r.set(...list[k]); });
  const pct = d => fmt.pct(d, d < 0.0995 ? 1 : 0);
  function tag(g, up, lines, alpha, inside) {
    const s = G.size, x = ctx.box.r; if (ctx.compact && !inside) lines = [lines.join(', ')];
    const y = !up ? (ctx.compact ? ctx.box.b - (lines.length - 1) * s * 1.2 - 1 : G.foot + 23) : inside ? G.top + (G.low ? inside : ctx.compact ? 40 : s) : G.top - (lines.length - 1) * s * 1.3 - (ctx.compact ? 6 : 12);
    lines.forEach((t, k) => text(g, t, x, y + k * s * 1.3, { size: k ? s * 0.92 : s, weight: k ? 500 : 700, color: k ? theme.ink2 : theme.ink, align: 'right', halo: theme.ground, haloWidth: 7, alpha }));
  }
  // the reader's country stands on two buttons: as a start, and with its rates if it is not among those before it
  let home = ctx.home; const own = (id = home) => (['WLD', 'NGA', 'KOR'].includes(id) ? 'DEU' : id), nameOf = async id => (await data.country(id)).name, names = async id => [`${await nameOf(id)} 2023`, await nameOf(own(id))], called = await names(home), box = ctx.controls();
  const starts = ui.choice(box, { label: 'Start with', value: 'city', options: [['city', 'A city'], ['newborn', 'Only newborns'], ['forty', 'Only 40-year-olds'], ['upside', 'Upside down'], ['home', called[0]], ['nothing', 'Nobody yet']], on: (name, mine) => { intro = 1; return load(name, mine); } });
  const places = ui.choice(box, { label: 'Birth and death rates of 2023 in', value: 'WLD', options: [['WLD', 'the world'], ['NGA', 'Nigeria'], ['KOR', 'South Korea'], ['own', called[1]]], on: (id, mine) => { intro = 1; return setRates(id === 'own' ? own() : id, mine); } });
  /** the reader has another country: once its figures are there, the two buttons take its name, and what was chosen with them changes too */
  async function moved() {
    const id = ctx.home, now = await names(id), was = own(); if (id !== ctx.home || id === home) return;
    home = id; [[starts, 'home'], [places, 'own']].forEach(([c, v], k) => (c.el.querySelector(`[value=${v}] + span`).textContent = now[k]));
    if (places.value === 'own' && own() !== was) places.set('own', true); if (starts.value === 'home') starts.set('home', true); // the rates first: they set the scale
  }
  const slider = ui.range(box, { label: 'Years passed', max: T, step: 1, on: seek });
  const keys = h('div', { class: 'keys' }), spot = ui.range(keys, { label: 'Draw at age', max: 99, step: 3, value: 30 }); box.append(keys); // the keyboard's way to draw, on screen while it is used
  ui.range(keys, { label: 'Height of the columns there', max: 100, step: 5, value: 50, format: x => `${x}%`, on: x => touch({ x: X(spot.value + 0.5), y: G.floor - (x / 100) * (G.room - 1) }) });
  function label(y) {
    const s = playing ? 'Pause' : year && year >= film.stop ? 'Again' : year ? 'Go on' : 'Start'; if (s !== said) { said = s; start.text(s, playing ? 'pause' : s === 'Again' ? 'again' : 'play'); } start.disable(film.none);
    if (slider.value !== y) slider.set(y);
  }

  const WORDS = ['The women of the world in 2023 as coloured dots in twenty slots by age. With every turn all dots move one slot to the right, some drop out, and new dots fly into the first slot. The Leslie matrix beside them shows the rates.',
    'Two age structures mirrored on one axis. One began as newborn girls, the other as women aged 40. After 150 years with the same birth and death rates they are mirror images.',
    'Time runs right, age runs up. The first girls are one diagonal line; their daughters, granddaughters and great-granddaughters are wider and fainter bands. A curve below shows the births of every year as a wave that dies out.',
    'The same start under two sets of rates. With Niger’s it becomes a slide with many children, with South Korea’s a hill of old women.',
    'The women of Germany and Nigeria in 1950, both sent through Nigeria’s birth and death rates to 2020. They start 24% apart and end as mirror images.',
    'A population that can be drawn with the finger, one column for each year of age, and a line of time that shows after how many years its shape is forgotten.'];
  function step(i, prev) {
    const jump = prev < 0; back = prev > i; cut(); if (jump) before.forEach(a => a.fill(0));
    v.to({ lie: 1 }, i || back ? { dur: 1 } : { dur: 1100, delay: 700 }); i === LAST ? tellGame() : ctx.describe(WORDS[i]);
    v.to({ tower: +(i > 0) }, { dur: jump || prev > 1 ? 1 : 1500, ease: 'linear' }); v.to({ stand: +(i === 2) }, { dur: jump ? 1 : i === 2 ? 1700 : 1300, ease: 'inOut' });
    v.to({ base: baseOf(i), play: +(i === LAST) }, { dur: jump ? 1 : 1100 }); euler.hidden = i !== 3; if (i !== 3) euler.style.opacity = 0; band.hidden = i === 3; go.hidden = i !== LAST; if (i !== LAST) hint.hidden = true;
    if (i === LAST) { asked = ctx.now + 2600; if (!touched) { intro = ctx.still ? 1 : 0; ringY = 0; } } else playing = false;
  }
  function frame(dt) {
    const { g } = ctx, i = Math.max(0, ctx.step), ms = ctx.step < 0 ? 0 : ctx.stepTime, short = ctx.phone, brief = short || ctx.box.w < 720, later = short ? 'years' : 'years later'; let busy = false; g.clearRect(0, 0, ctx.W, ctx.H); if (i === LAST) tick(dt);
    if (v.tower > 0.88) {
      if (v.stand > 0) echoes(g, i === 2 ? passed(ms, G.lexis.T, 1700, 8, 16, 5) : G.lexis.T);
      const s = skylines(g, Math.max(1, i), ms), k = Math.floor(s.t), on = smooth((ms - 900) / 500); busy = s.busy;
      if (i === 1) { tell([String(k), later], [pct(D[1][k]), brief ? 'would have to change their age' : 'would have to change their age to match the other world']); absurd.forEach((a, w) => tag(g, !w, [w ? 'Began as 1,000 women aged 40' : 'Began as 1,000 newborn girls', `now ${fmt.int(a.size[k])}${w && ctx.box.w > 320 ? `, drawn ${ctx.compact ? '×' : ''}${Math.round(absurd[0].q / absurd[1].q)}${ctx.compact ? '' : ' times as large'}` : ''}`], on)); }
      if (i === 2) tell([String(k), later]);
      if (i > 2 && i < LAST && ms < 2300) busy = true; // from below the film is over at once, the outline still has to come
      if (i > 2 && i < LAST) FILM[i].forEach((P, w) => trace(g, P[0], s.scale, v.base + (w ? G.gut : 0), w ? 1 : -1, 0.7 * smooth((ms - 1400) / 600)));
      if (i > 2 && i < LAST) { // the name of the outline: over the first skyline or, where the words there need the room, under the second
        const a = i === 3 ? 72 : 60, y = v.base - FILM[i][0][0][a] * s.scale - 9, over = y > G.top + (!ctx.compact ? 41 : i === 3 ? 54 + G.size : G.low ? 36 : 54), P = FILM[i][1][0];
        text(g, i === 3 ? (short ? 'start' : 'both began like this') : '1950', X(over ? a : 2), over ? y : v.base + G.gut + Math.max(...P.slice(0, 20)) * s.scale + 16, { size: ctx.compact ? 14 : 15, color: theme.ink2, halo: theme.ground, alpha: smooth((ms - 1600) / 600) });
      }
      if (i === 3) euler.style.opacity = smooth((s.t - 120) / 30); // the equation waits until both shapes have settled
      if (i === 3) [NER, KOR].forEach((m, w) => tag(g, !w, [w ? 'With South Korea’s rates' : 'With Niger’s rates', `${ctx.box.w < 290 ? '' : `${w ? 'halves' : 'doubles'} every ${Math.round(Math.LN2 / Math.abs(m.r))} years, `}${fmt.pct(sum(m.end.subarray(65)))} aged 65 or over`], on, 35));
      if (i === 4) { tell([String(1950 + k), short ? '' : 'with Nigeria’s birth and death rates'], [pct(D[4][k]), brief ? 'would have to change their age' : 'would have to change their age to match the other population']); tag(g, true, ['Began as Germany’s women of 1950'], on, 22); tag(g, false, ['Began as Nigeria’s women of 1950'], on); }
      busy = game(g, i, ms) || busy;
      if (i === LAST) { hint.hidden = touched && !film.none || year > 0 || playing; const y = Math.floor(year), past = y === 1 && !playing ? later.replace('years', 'year') : later; const grow = 100 * film.growth[y]; if (film.none) tell(['0', 'women']); else if (film.dies && year > 0) tell([String(y), past], [pct(film.size[y]), 'of the women are left']); else tell([String(y), past], [pct(film.d[y]), `would have to change their age${ctx.compact ? '' : ' to fit the final shape'}`], !ctx.compact && [(Math.abs(grow) < 0.05 ? '0.0' : fmt.signed(grow)) + '%', 'growth this year']); label(y); }
    }
    if (v.tower < 1) busy = beads(g, i, dt) || busy;
    return busy;
  }
  function* resize() {
    layout(); countBeads(); yield; yield* weave(); v.set({ base: baseOf(ctx.step), play: +(ctx.step === LAST) }); goal.set(M.end.map(n => n * px())); const b = ctx.box;
    ctx.place(band, { left: b.x, top: ctx.phone ? 10 : b.y - 6 }); ctx.place(euler, { left: b.x, top: ctx.compact ? 58 : b.y - 6 }); ctx.place(go, { left: b.x, top: G.strip.y0 - (ctx.phone ? 4 : 0) }); ctx.place(hint, { right: ctx.W - b.r, top: G.sky });
    if (ctx.step < 0) euler.hidden = go.hidden = hint.hidden = true;
  }
  layout(); span(); await load('city');
  for (const [name, value] of Object.entries({ d100: pct(D[1][100]), d150: pct(D[1][150]), gen: Math.round(W.wave.period), half: Math.round(W.wave.halfLife), dbl: Math.round(Math.LN2 / NER.r), hlv: Math.round(-Math.LN2 / KOR.r), g0: pct(D[4][0]), g1: pct(D[4][70]) })) ctx.out(name, String(value));
  ctx.numbers(() => ({ caption: `Share of women by age, rates of ${M.c.the} in 2023`, head: ['Age', 'Your drawing', `After ${Math.floor(year)} years`, 'Final shape'], rows: Array.from({ length: SLOTS }, (_, i) => [i === SLOTS - 1 ? '95+' : `${5 * i} to ${5 * i + 4}`, ...[film.P[0], film.P[Math.floor(year)], M.end].map(p => fmt.pct(slot(p, i), 1))]) }));
  return { step, frame, resize, you: moved, sleep() { cloth = null; } };
}
