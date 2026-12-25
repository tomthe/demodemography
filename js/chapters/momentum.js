// Chapter 16: population momentum.
// A pyramid of large dots. One dot is a fixed number of people and belongs to a cohort, two years of birth to a row: it climbs one year
// per year, changes colour with age, and stops and fades when it dies. Filled dots were alive on the day fertility switched to
// replacement, rings were born later. Everything on the stage is a function of a clock T, where T means 1 July of that year.

import { clamp, lerp, ease, smooth, sum, linear, fmt, font, text, line, dot, curve, data, demog } from '../kit/index.js';

const NOW = 2024, THEN = 2084, R = 2;                 // the switch, the picture sixty years after it, years of birth per row
const FROM = 1990, FAR = 2140, WAIT = 40, LATER = 76; // play step: years on the chart, longest wait, and when a total without a peak is read
const million = (v, sig = 2) => (Math.abs(v) >= 99.5e6 ? fmt.int(v / 1e6) + ' million' : fmt.big(Math.abs(v) < 1e6 ? +v.toPrecision(sig) : v, sig));

/** The birth and death rates of 2024, kept for ever: run() sends any population through them with `kids` children per woman, without migration */
function rules(c) {
  const srb = c.at('srb', NOW), asfr = c.asfr(NOW), now = demog.tfr(asfr), life = s => demog.lifeTable(c.mx(NOW, s), { sex: s, ax0: c.at('a0' + s, NOW) }), ltF = life('f'), ltM = life('m');
  return { now, keep: demog.replacementTFR(asfr, ltF, srb), M: pop => demog.momentum(pop, asfr, ltF, srb, ltM), run(pop, years, kids) { const r = { ltF, ltM, srb, asfr: asfr.map(v => (v * kids) / now) }; return demog.projectYears(pop, 0, years, () => r); } };
}
/** The last year y in which births at replacement level, with the death rates of that year and without migration, would not have left a population smaller in the end (0: there is none).
 *  One year alone may lie above the line by a hair, long after the others: Sweden's factor fell below one in 1998 and was 1.003 once more in 2019. Such years are named in `but` */
async function lastYear({ c }, rest) {
  const but = [], small = y => { const srb = c.at('srb', y), life = s => demog.lifeTable(c.mx(y, s), { sex: s, ax0: c.at('a0' + s, y) }); return demog.momentum({ f: c.pop(y, 'f'), m: c.pop(y, 'm') }, c.asfr(y), life('f'), srb, life('m')) < 1; };
  for (let y = NOW; y >= 1950; y--) { if (!small(y)) { if (y === NOW || y === 1950 || !small(y - 1)) return { y, but }; but.unshift(y); } await rest(); }
  return { y: 0, but };
}
/** do two boxes [left, top, right, bottom] touch? */
const touch = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const past = (c, y0, y1) => Array.from({ length: y1 - y0 + 1 }, (_, i) => ({ f: c.pop(y0 + i, 'f'), m: c.pop(y0 + i, 'm') }));
const all = p => sum(p.f) + sum(p.m);

/** A population year by year from y0, its sums, and its dots. `cut` is the year of the switch, `per` the number of people in a dot */
function film(y0, P, cut, per) {
  const n = P.length, of = f => Float64Array.from(P, f), F = { y0, y1: y0 + n - 1, P, cut, rows: [], total: of(all), moms: of(p => sum(p.f.slice(15, 50))), old: of((p, i) => { const a = Math.max(0, y0 + i - cut); return sum(p.f.slice(a)) + sum(p.m.slice(a)); }) };
  for (let k = Math.floor((y0 - 101 - cut) / R); cut + k * R < F.y1; k++) {
    const s = cut + k * R, q = { s, late: k >= 0, dots: [] };        // everybody born between 1 July of year s and 1 July of year s + R
    for (const side of [-1, 1]) {
      const row = P.map((p, i) => { let v = 0; for (let b = 1; b <= R; b++) v += (side < 0 ? p.m : p.f)[y0 + i - s - b] || 0; return v / per; }), top = Math.max(...row);
      if (k === -1 && side < 0) F.brim = Float64Array.from(row);     // the last row born before the switch: as long as the brake line has to be
      for (let j = 0; j + 0.5 <= top; j++) {          // dot j is there while the row holds more than j + 1/2 dots
        const when = i => y0 + i + (j + 0.5 - row[i]) / (row[i + 1] - row[i]), i0 = row.findIndex(v => v >= j + 0.5), i1 = row.findLastIndex(v => v >= j + 0.5);
        q.dots.push({ side, j, t0: i0 ? when(i0 - 1) : -1e9, t1: i1 < n - 1 ? when(i1) : 1e9 });
      }
    }
    F.rows.push(q);
  }
  /** a yearly series of the film at any moment */
  F.at = (key, T) => { const a = F[key], x = clamp(T - y0, 0, n - 1), i = Math.min(Math.floor(x), n - 2); return lerp(a[i], a[i + 1], x - i); };
  return F;
}
/** What changes between the years a and b: the dots in every row then and now (row i = ages 2i to 2i + 2), and the people below age x and from x on */
function compare(F, a, b, x) {
  const shape = T => { const w = { '-1': new Array(52).fill(0), 1: new Array(52).fill(0) }; for (const q of F.rows) { const i = (T - q.s) / R - 1; if (i >= 0 && i < 52) for (const d of q.dots) if (T >= d.t0 && T <= d.t1) w[d.side][i]++; } return w; };
  const p = F.P[a - F.y0], q = F.P[b - F.y0], d = Array.from(p.f, (_, i) => q.f[i] + q.m[i] - p.f[i] - p.m[i]);
  return Object.assign(F, { was: shape(a), is: shape(b), below: sum(d.slice(0, x)), above: sum(d.slice(x)) });
}
/** middle age of a row at time T; while its two years are still running, of those born so far */
const ageAt = (q, T) => (T < q.s + R ? (T - q.s) / 2 : T - q.s - R / 2);

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;
  const C = {}, get = async id => (C[id] ||= await data.country(id).then(c => Object.assign(rules(c), { id, c, name: c.name, start: { f: c.pop(NOW, 'f'), m: c.pop(NOW, 'm') } })));
  await Promise.all(['NGA', 'DEU', 'JPN', 'CHN'].map(get));

  // ---------------------------------------------------------------- the populations of the story
  const NGA = compare(film(1950, [...past(C.NGA.c, 1950, NOW - 1), ...C.NGA.run(C.NGA.start, 100, C.NGA.keep)], NOW, 5e5), NOW, THEN, 15), DOTS = all(C.NGA.start) / 5e5;
  const three = [NGA]; for (const id of ['DEU', 'JPN']) { await ctx.pause(); three.push(compare(film(NOW, C[id].run(C[id].start, 100, C[id].keep), NOW, all(C[id].start) / DOTS), NOW, 2100, 15)); }
  await ctx.pause();
  const CHN = compare(film(1950, past(C.CHN.c, 1950, 2023), 1991, 25e5), 1991, 2021, 30);

  // ---------------------------------------------------------------- clocks
  /** runs through legs [year, ms, ease] and can be sent anywhere at any moment; live is 1 while it runs and fades afterwards, together with the dead */
  const makeClock = T => ({
    T, legs: [], live: 0,
    go(...legs) { let t = ctx.now, a = this.T; this.legs = legs.map(([to, ms, e = 'linear']) => { const l = { a, to, t, ms: Math.max(1, ms), e: ease[e] }; t += ms; a = to; return l; }); },
    set(y) { this.T = y; this.legs = []; this.live = 0; },
    tick() {
      const L = this.legs; if (!L.length) return false;
      const end = L.at(-1), over = ctx.now - end.t - end.ms; if (ctx.still || over >= 400) { this.set(end.to); return true; }
      const l = L.findLast(q => ctx.now >= q.t) || L[0]; this.T = lerp(l.a, l.to, l.e(clamp((ctx.now - l.t) / l.ms))); this.live = 1 - clamp(over / 400); return true;
    },
  });
  const main = makeClock(1950), china = makeClock(1991), mine = makeClock(THEN);
  const v = ctx.values({ nga: 1, near: 0, trio: 0, chn: 0, play: 0, kids: 0, cut: 0, fresh: 0, moms: 0, trace: 0, wings: 0, cwings: 0, top: 1, men: 0, morph: 1 });

  // ---------------------------------------------------------------- where things stand
  const beside = 98; // on a flat stage, that of a low phone, the number over the chart and the three small pyramids stand this far right of the edge, beside the year instead of below it
  let big, near, own, slots, side, sideNear, tall, flat, roomy; // roomy: "your guess: 250" fits between the switch and the year of the guess, else "guess: 250"
  function layout() {
    flat = ctx.phone && ctx.box.h < 280; const b = ctx.box, ph = ctx.phone, k = ctx.compact, most = 14.5, gut = ph ? 11 : k ? 14 : 18, lab = ph ? 30 : 46, half = (share, n) => ((b.w * share) / 2 - gut) / n;
    const base = b.b - (k ? 24 : 34), top = b.y + (ph ? 56 : k ? 30 : 14), p = Math.min((base - top) / 50, half(ph ? 0.6 : 0.56, most)), r = b.r - (ph ? 2 : 6), y = b.y + (flat ? 64 : k && !ph ? 66 : 92);
    big = { cx: b.x + gut + most * p + 2, base, p, gut };
    const q = Math.min(p * 1.5, half(0.79, most), ph ? 99 : (b.w - 195) / 29); near = { cx: b.x + Math.max(gut + most * q + 2, flat ? beside + 4 : 0), base, p: q, gut: gut * (ph ? 1 : 1.2) };
    side = { x: big.cx + gut + 12 * p + lab, r, y, base: base - (flat ? 33 : 27) * p }; sideNear = { ...side, x: Math.max(side.x, near.cx + near.gut + 7.5 * q + lab) }; roomy = 0.5 * (r - sideNear.x) > 114 && 0.4 * (r - side.x) > 126;
    const n = ph ? 9.3 : 16.3, m = Math.min((base - top - (k && !ph ? 26 : 0)) / 50, half(ph ? 0.47 : 0.5, n)), clear = !ph && base - 45 * m < b.y + 62 ? 2.55 * b.h * 0.1 + 4 * m + 4 : 0; own = { cx: b.x + gut + Math.max(n * m + 2, clear), base, p: m, gut }; // in a low window the oldest stand beside the year
    tall = { x: own.cx + gut + n * m + lab, r, y, base: base - (ph ? 14 : 0) };
    const w = [14.5, 8.2, 8.2], tg = ph ? 7 : k ? 12 : 16, gap = ph ? 8 : 30, tb = b.b - (ph ? 116 : k ? 138 : 204), x0 = b.x + (flat ? beside : 0), wide = b.r - x0, tp = Math.min((tb - (flat ? b.y + 4 : top)) / 50, (wide - 6 * tg - 2 * gap) / (2 * sum(w)));
    // small pyramids of a low phone stand further apart, for the numbers under them
    const free = wide - 2 * sum(w) * tp - 6 * tg, air = ph ? clamp(free / 2, gap, 24) : gap; let x = x0 + free / 2 - air;
    slots = w.map(m => { const half = tg + m * tp, o = { cx: x + half, base: tb, p: tp, gut: tg }; x += 2 * half + air; const cw = Math.min(half * 2, ph ? 84 : 190) / 2; return { ...o, chart: { x: o.cx - cw, r: o.cx + cw, y: tb + (ph ? 50 : 84), base: b.b - (ph ? 14 : 34) } }; });
    if (my.phone !== ph) { fit(); solve(); }
  }
  const mixed = (a, b, k) => { const o = {}; for (const q in a) if (typeof a[q] === 'number') o[q] = lerp(a[q], b[q], k); return o; };
  const X = (o, s, j) => o.cx + s * (o.gut + (j + 0.5) * o.p), Y = (o, a) => o.base - (a * o.p) / R;

  // ---------------------------------------------------------------- the crowd
  /** the wings open from the top down: how far they are open at age A when the whole movement has come to k */
  const wave = (k, A) => smooth(clamp(k * 1.8 - 0.8 * (1 - A / 90)));
  function crowd(g, F, o, T, { a = 1, open = 0, real = false, live = 0, land } = {}) {
    if (a <= 0.01) return;
    const r0 = o.p * 0.43, lw = Math.max(1, o.p * 0.15), was = open > 0.004 ? F.was : null, you = ctx.you.get(), me = you && you.country === land ? you.born + 0.5 : null;
    for (const q of F.rows) {
      const A = ageAt(q, T); if (T <= q.s || A > 102) continue;
      const ring = q.late && !real, wings = wave(open, A), show = smooth(clamp(a * 2 - A / 100)), y = Y(o, A), i = Math.round((A - 1) / R), yours = me > q.s && me <= q.s + R, color = yours ? theme.you : theme.age(A), extra = [], dead = []; let far = 0;
      const mark = (x, k) => { const r = r0 * show * k - (ring ? lw / 2 : 0); if (r > 0.2) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); } };
      const ink = alpha => { g.globalAlpha = alpha; if (ring) { g.strokeStyle = color; g.lineWidth = lw; g.stroke(); } else { g.fillStyle = color; g.fill(); } };
      g.save(); g.beginPath();
      for (const d of q.dots) {
        if (T < d.t0) continue;
        if (T > d.t1) { if (live && T - d.t1 < 1.6) dead.push(d); continue; }
        if (d.side < 0) far = d.j + 1;
        if (was && d.j >= was[d.side][i]) { extra.push(d); continue; }
        const left = q.s + R - d.t0; mark(X(o, d.side, d.j), d.t0 < -1e8 ? 1 : smooth((T - d.t0) / (left > 0 ? Math.min(left, 0.8) : 0.8)));   // newborns are full-grown when their row is complete
      }
      ink(lerp(1, 0.26, wings));
      if (extra.length) { g.beginPath(); for (const d of extra) mark(X(o, d.side, d.j) + d.side * wings * o.p * 1.8, 1); ink(1); }
      for (const d of dead) { const A1 = ageAt(q, d.t1); g.globalAlpha = (1 - (T - d.t1) / 1.6) * live; dot(g, X(o, d.side, d.j), Y(o, A1), r0 * show, theme.age(A1)); }
      if (yours && far) { g.globalAlpha = show * (1 - wings); text(g, 'you', X(o, -1, far) - 2, y + 5, { size: ctx.phone ? 13 : 15, weight: 700, color: theme.you, align: 'right', halo: theme.ground }); }
      g.restore();
    }
  }
  /** the rows of a film at time T, from the youngest: ring or not, exact age, dots on either side */
  const rowsOf = (F, T) => F.rows.filter(q => T > q.s && ageAt(q, T) <= 102).reverse().map(q => { const n = s => q.dots.filter(d => d.side === s && T >= d.t0 && T <= d.t1).length; return { ring: q.late, A: ageAt(q, T), '-1': n(-1), 1: n(1) }; });
  let from = null; // Nigeria as it stood when the reader left it
  /** step 5: its dots move, row by row from below, into the shape of China in 1991. A row keeps the dots it needs; rings fill up */
  function become(g, a, b, k) {
    for (let i = 0; i < 52; i++) {
      const A1 = 2 * i + 1, r = from[i] || { ring: false, A: A1, '-1': 0, 1: 0 }, p = smooth(clamp(k * 1.5 - (0.5 * A1) / 100)), o = mixed(a, b, p), A = lerp(r.A, A1, p), r0 = o.p * 0.43, lw = r.ring ? lerp(Math.max(1, o.p * 0.15), r0, p) : 0; if (!r[-1] && !r[1] && !CHN.was[1][i] && !CHN.was[-1][i]) continue;
      g.beginPath(); for (const s of [-1, 1]) { const was = r[s], is = CHN.was[s][i]; for (let j = 0; j < Math.max(was, is); j++) { const R1 = (r0 - lw / 2) * (j >= is ? 1 - p : j >= was ? p : 1), x = X(o, s, j), y = Y(o, A); if (R1 > 0.2) { g.moveTo(x + R1, y); g.arc(x, y, R1, 0, 6.2832); } } }
      if (r.ring) { g.strokeStyle = theme.age(A); g.lineWidth = lw; g.stroke(); } else { g.fillStyle = theme.age(A); g.fill(); }
    }
  }
  /** the outline of the pyramid at the switch; its year stands where it is widest from age 16 on, above the number about the children, right (side 1) or left */
  function outline(g, F, o, k, name, side = 1) {
    if (k <= 0.01 || !F.was) return; g.save(); g.globalAlpha *= k; g.strokeStyle = theme.ink2; g.lineWidth = ctx.phone ? 1 : 1.5; g.lineJoin = 'round';
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(o.cx + s * o.gut, o.base); for (let i = 0; i < 52; i++) { const w = F.was[s][i], x = o.cx + s * (o.gut + w * o.p); g.lineTo(x, Y(o, i * R)); if (!w) break; g.lineTo(x, Y(o, (i + 1) * R)); } g.stroke(); }
    if (name) { const w = F.was[side], i = w.indexOf(Math.max(...w.slice(8)), 8); text(g, name, o.cx + side * (o.gut + Math.max(w[i - 1], w[i]) * o.p + 7), Y(o, i * R + 1) + 5, { size: ctx.phone ? 12.5 : 14, weight: 600, color: theme.ink2, align: side > 0 ? 'left' : 'right' }); }
    g.restore();
  }
  /** places that were taken at the switch and are empty at the end: small holes */
  function holes(g, F, o, k) { if (k > 0.01) for (const s of [-1, 1]) for (let i = 0; i < 52; i++) for (let j = F.is[s][i]; j < F.was[s][i]; j++) dot(g, X(o, s, j), Y(o, i * R + 1), o.p * 0.13 * wave(k, i * R + 1), theme.ink2); }
  const ages = (g, o, k, to = 90) => { if (k > 0.01) for (let a = 0; a <= to && Y(o, a) > 10; a += ctx.phone ? 20 : 10) text(g, String(a), o.cx, Y(o, a) + 5, { size: ctx.compact ? 13 : 14, color: theme.ink2, align: 'center', alpha: k }); };
  /** the switch rides up between the last people born before it and the first born after it */
  function brake(g, F, o, T, k) { if (k <= 0.01 || T <= F.cut) return; const w = o.gut + (F.at('brim', T) + 1.2) * o.p, y = Y(o, T - F.cut); for (const s of [-1, 1]) line(g, o.cx + s * o.gut, y, o.cx + s * w, y, theme.a('accent', k), ctx.phone ? 2 : 2.5); }
  function sexes(g, o, k) { if (k > 0.01) for (const [s, name] of [[-1, 'Men'], [1, 'Women']]) text(g, name, o.cx + s * (o.gut + (ctx.phone ? 8.5 : 6.5) * o.p), Y(o, ctx.phone ? 40 : o.p < 10.2 ? 47 : 58), { size: ctx.phone ? 13 : 16, weight: 600, color: theme.ink, align: s > 0 ? 'left' : 'right', alpha: k }); } // in a small pyramid lower down, where the numbers of the chart do not reach
  /** what a dot is and what a ring is, below the pyramid */
  function key(g, o, k, a, b) {
    if (k <= 0.01) return; const sz = ctx.phone ? 13 : 15, r = sz * 0.36, gap = sz * 1.3, y = o.base + (ctx.phone ? 18 : ctx.compact ? 20 : 26); g.save(); g.globalAlpha *= k; g.font = `500 ${sz}px "Familjen Grotesk"`;
    const wa = g.measureText(a).width, wb = b ? g.measureText(b).width + gap * 2 : 0; let x = Math.max(ctx.box.x, o.cx - (wa + wb + gap) / 2);
    dot(g, x + r, y - sz * 0.33, r, theme.ink2); x += gap; text(g, a, x, y, { size: sz, color: theme.ink2 }); x += wa + gap;
    if (b) { g.beginPath(); g.arc(x + r, y - sz * 0.33, r - 0.9, 0, 6.2832); g.strokeStyle = theme.ink2; g.lineWidth = 1.8; g.stroke(); text(g, b, x + gap, y, { size: sz, color: theme.ink2 }); } g.restore();
  }
  /** a number with its words at the right of the pyramid, level with the ages it is about; a bracket marks them if a0 is given */
  function fact(g, o, a, n, words, k, a0, a1) {
    if (k <= 0.01) return; const ph = ctx.phone, x = o.cx + o.gut + 14.5 * o.p + (ph ? 5 : 14), S = ph ? 20 : ctx.compact ? 26 : 36, w = ph ? 13 : 16, t = ph ? 4 : 7, y = Math.max(Y(o, a) - (words.length * w * 1.28) / 2 + S * 0.34, ph ? (a > 12 ? side.base + 38 : 0) : a > 30 ? side.base + 56 : 0), tx = x + (a0 == null ? (ph ? -6 : 2) : ph ? 8 : 16);
    g.save(); g.globalAlpha *= k; if (a0 != null) for (const [xa, ya, xb, yb] of [[x, a0, x, a1], [x - t, a0, x, a0], [x - t, a1, x, a1]]) line(g, xa, Y(o, ya), xb, Y(o, yb), theme.ink, ph ? 2 : 2.5);
    text(g, n, tx, y, { size: S, weight: 800, face: 'display', color: theme.ink, halo: theme.ground }); words.forEach((s, i) => text(g, s, tx, y + (i + 1) * w * 1.28 + 1, { size: w, color: theme.ink2, halo: theme.ground })); g.restore();
  }

  // ---------------------------------------------------------------- the total as a line
  const scales = (q, t0, t1, lo, hi) => ({ x: linear([t0, t1], [q.x, q.r]), y: linear([lo, hi], [q.base, q.y]) });
  /** a yearly series as points on the chart */
  const path = (F, name, S, from, to) => { const p = []; for (let t = from; t < to; t = Math.floor(t) + 1) p.push([S.x(t), S.y(F.at(name, t))]); p.push([S.x(to), S.y(F.at(name, to))]); return p; };
  const draw = (g, p, color, w, dash) => curve(g, p.length, i => p[i], color, w, dash ? { dash } : {});
  const fill = (g, p, y0, alpha) => { g.save(); g.globalAlpha *= alpha; g.beginPath(); g.moveTo(p[0][0], y0); for (const c of p) g.lineTo(...c); g.lineTo(p.at(-1)[0], y0); g.closePath(); g.fillStyle = theme.ink; g.fill(); g.restore(); };
  function axes(g, q, S, ticksY, ticksX) {
    const sz = ctx.compact ? 13 : 14; for (const t of ticksY) { line(g, q.x, S.y(t), q.r, S.y(t), t ? theme.rule : theme.ink3, t ? 1 : 1.5); if (t) text(g, fmt.short(t), q.x - 7, S.y(t) + 5, { size: sz, color: theme.ink2, align: 'right' }); }
    ticksX.forEach((t, i) => text(g, String(t), S.x(t), q.base + sz + 6, { size: sz, color: theme.ink2, align: S.x(t) > q.r - 12 ? 'right' : S.x(t) < q.x + 12 ? 'left' : 'center' }));
  }
  /** solid as far as the estimates go, dotted beyond, with a dot at the tip */
  function total(g, F, S, T, from) {
    const known = Math.min(T, data.EST), then = Math.max(from, data.EST), ph = ctx.phone; if (known > from) draw(g, path(F, 'total', S, from, known), theme.ink, ph ? 2.5 : 3);
    if (T > then) draw(g, path(F, 'total', S, then, T), theme.ink, ph ? 2.8 : 3.4, [0.1, ph ? 5 : 6]); dot(g, S.x(T), S.y(F.at('total', T)), ph ? 4.5 : 6, theme.ink, theme.ground, 2);
  }
  /** the total of one country. The part that was alive at the switch is filled like its dots, everybody born since is the empty wedge above it */
  function graph(g, F, q, T, S, ticksX, note, ticksY = S.y.ticks(q.base - q.y < 56 ? 2 : 4)) {
    const ph = ctx.phone, c = clamp((T - F.cut) / 6), x = S.x(F.cut); axes(g, q, S, ticksY, ticksX); fill(g, path(F, 'old', S, F.y0, T), S.y(0), 0.2);
    if (note.length > 1) note = x - q.x < 78 ? note.slice(-1) : q.base - q.y < 120 && x - q.x > 200 ? [note.join(' ')] : note; if (c > 0) { line(g, x, S.y(0), x, q.y - (ph ? 0 : 4), theme.a('accent', c), ph ? 1.5 : 2); note.forEach((s, i) => text(g, s, x - 6, q.y + (ph ? 10 : 14) + i * (ph ? 14 : 17), { size: ph ? 12.5 : 14, weight: 600, color: theme.accent, align: 'right', alpha: c })); }
    total(g, F, S, T, F.y0);
  }
  const source = T => (T > NOW ? 'simulated' : T < NOW ? 'UN estimates' : 'UN projection'); // mid-2024, where the simulation starts, is the first year of the projection
  /** the year at the top left, with a word on where its numbers come from */
  function year(g, T, tag, k) {
    const b = ctx.box, ph = ctx.phone, w = ph ? 13 : 16, y = b.y + (ph ? 30 : ctx.compact ? 44 : 58); g.save(); g.globalAlpha *= k;
    text(g, String(Math.floor(T + 1e-6)), b.x - 2, y, { size: ph ? (ctx.W < 380 || flat ? 32 : 38) : ctx.compact ? 56 : Math.min(80, b.h * 0.1), weight: 800, face: 'display', color: theme.ink, halo: theme.ground }); if (tag) text(g, tag, b.x + 1, y + w * 1.5, { size: w, color: theme.ink2, halo: theme.ground }); g.restore();
  }
  /** the big number over a chart and its words; returns the boxes they take, that of the words with some air at the end of the line. On a phone long words push both to the left, as far as the year and the tip of the pyramid; if that is not enough, the first of `brief` that fits stands for them */
  function headline(g, q, n, words, brief = []) {
    const ph = ctx.phone, b = ctx.box, s = ph ? 13 : 16, left = Math.max(b.x + (flat ? beside : 82), own.cx + own.gut + 2 * own.p + 4), wide = t => { g.font = font(s); return g.measureText(t).width; }; if (ph) words = [words, ...brief].find(t => wide(t) <= b.r - left) ?? brief.at(-1) ?? words;
    const x = ph ? Math.max(left, Math.min(q.x - 26, b.r - Math.max(n.length * 13, wide(words)))) : q.x - 38, y = q.y - (ph ? 34 : 38), S = ph ? 23 : ctx.compact ? 32 : Math.min(44, (1.76 * (b.r + 6 - x)) / n.length), y2 = q.y - (flat ? 14.5 : ph ? 17 : 15); // on a flat stage in line with the year and its tag
    return [[x, y - 0.82 * S, x + text(g, n, x, y, { size: S, weight: 800, face: 'display', color: theme.ink }), y + 0.12 * S], [x, y2 - 0.8 * s, x + text(g, words, x + 1, y2, { size: s, color: theme.ink2 }) + 40, y2 + 4]];
  }

  // ---------------------------------------------------------------- the reader's guess
  const st = { guess: null };
  const G = ui.range(ctx.controls('.guess'), { label: 'Your guess for 2084', min: 100, max: 450, step: 5, value: 250, format: x => (st.guess == null ? 'drag' : x + ' million'), on: x => { st.guess = x * 1e6; G.set(x); } });
  const within = (p, q) => p.x > q.x - 30 && p.x < q.r + 20 && p.y > q.y - 14 && p.y < q.base + 14, storyY = q => linear([0, 4e8], [q.base, q.y]);
  /** a ring at the reader's guess; before there is one, a dashed line with the question */
  function guess(g, S, k) {
    if (k <= 0.01) return; const x = S.x(THEN), P = ctx.pointer, ph = ctx.phone, none = st.guess == null; g.save(); g.globalAlpha *= k;
    if (none) { line(g, x, S.y(0), x, S.y(4e8), theme.ink3, 1.5, [3, 5]); ph ? text(g, '2084?', x, S.y(0) + 18.5, { size: 13, weight: 700, color: theme.ink, align: 'center' }) : text(g, '2084?', x - 7, S.y(4e8) + 15, { size: 16, weight: 700, color: theme.ink, align: 'right' }); }
    const y = none ? P.over && !ph && within(P, sideNear) && clamp(P.y, S.y(4.5e8), S.y(1e8)) : S.y(st.guess); if (y) dot(g, x, y, ph ? 5 : 7, theme.ground, theme.you, 1.5); g.restore();
  }
  /** the words of the guess stand beside its ring, above it, below it or under the number over the chart, whichever is the first place that touches nothing in `taken`; the boxes of words and ring are added there */
  function guessed(g, S, k, taken) {
    if (k <= 0.01 || st.guess == null) return; const ph = ctx.phone, x = S.x(THEN), y = S.y(st.guess), w = ph ? 22 : roomy ? 106 : 71, xr = ph ? x + 5 : S.x(2100), box = ([x, y]) => [x - w, y - 12, x, y + 3];
    const places = [[x - (ph ? 9 : 14), y + 5], [xr, y - 13], [xr, y + (ph ? 20 : 24)], [xr, S.y(4e8) - 20]], at = places.find(p => !taken.some(b => touch(b, box(p)))) || places[2];
    text(g, (ph ? '' : roomy ? 'your guess: ' : 'guess: ') + st.guess / 1e6, ...at, { size: ph ? 13 : 15, weight: 700, color: theme.you, align: 'right', halo: theme.ground, alpha: k }); taken.push(box(at), [x - 9, y - 9, x + 9, y + 9]);
  }

  // ---------------------------------------------------------------- the reader's brake
  // my.wait years at the rates of 2024, then my.kids children per woman. mode: 'rest', 'back' (the clock rewinds), 'free' (it runs, waiting for the brake), 'roll'
  const my = { wait: 0, mode: 'rest', ghosts: [] };
  const nice = v => { const e = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].find(m => m * e >= v * 0.999) * e; };
  const people = w => [...my.D.past, ...my.D.free.slice(0, w), ...my.D.run(my.D.free[w], FAR - NOW - w, my.kids)];
  function open(id) {
    const D = (my.D = C[id]); D.past ||= past(D.c, FROM, NOW - 1); D.free ||= D.run(D.start, FAR - NOW, D.now); Object.assign(my, { wait: 0, kids: D.keep, ghosts: [], mode: 'rest', guests: sum(D.start.m.slice(25, 50)) / sum(D.start.f.slice(25, 50)) > 1.8 });
    // something to aim for: the roundest number that a switch in 10 to 30 years would reach, if waiting makes a difference at all
    const [a, mid, b] = [10, 20, 30].map(w => D.M(D.free[w]) * all(D.free[w])), lo = Math.min(a, b), hi = Math.max(a, b), e = 10 ** Math.floor(Math.log10(mid));
    my.goal = hi / lo > 1.03 ? [5, 2, 1, 0.5, 0.2, 0.1, 0.05].map(m => Math.round(mid / (m * e)) * m * e).find(x => x > lo && x < hi) : 0;
    fit(); solve(); settle();
  }
  /** the size of a dot and the height of the chart hold for every wait, so that nothing but the population changes while the reader drags */
  function fit() {
    const ends = [0, WAIT].map(people), seen = ends.flatMap((P, i) => P.slice(NOW - FROM, NOW - FROM + i * WAIT + LATER + 1)); let widest = 0; my.phone = ctx.phone;
    for (const p of seen) for (const s of [p.f, p.m]) for (let a = 0; a < 100; a++) widest = Math.max(widest, s[a] + s[a + 1]);
    my.per = nice(widest / (ctx.phone ? 9 : 16)); v.to({ top: 1.18 * Math.max(...ends.flat().map(all)) }, { dur: my.F && v.play > 0.5 ? 500 : 0 });
  }
  function solve() {
    const B = NOW + my.wait, same = my.kids === my.D.keep, F = (my.F = film(FROM, people(my.wait), B, my.per)), tot = t => F.total[t - FROM], M = same ? my.D.M(F.P[B - FROM]) : 0;
    let top = B; for (let t = B; t <= FAR; t += 2) if (tot(t) > tot(top)) top = t;
    const peak = top > B + 2 && top < FAR - 1 && (!same || Math.abs(tot(top) / tot(B) / M - 1) < 0.01), end = peak ? top : B + LATER;     // at replacement a peak counts if it is a plateau, close to the final level
    compare(Object.assign(F, { M, peak, end, name: B + (same ? '' : ` to ${fmt.num(my.kids, 1)}`) }), B, end, 15);
    my.hit = !!(my.goal && M && Math.abs(tot(end) / my.goal - 1) < 0.022);   // two years of birth to a row: the button cannot come closer than this
    if (my.mode === 'rest') mine.set(end); say();
  }
  const settle = () => (my.last = my.F);                             // the reader has let go: this run stays as a ghost when the next one comes
  const leave = () => { if (my.last) my.ghosts = [...my.ghosts.filter(q => q.name !== my.last.name), my.last].slice(-5); my.last = null; };
  function change(o) { leave(); Object.assign(my, o, { mode: 'rest', used: true }); if ('kids' in o) fit(); solve(); }
  /** the one button: start the clock, then brake */
  function press() {
    if (my.mode === 'back' || my.mode === 'free') { my.wait = my.mode === 'back' ? 0 : Math.min(WAIT, 2 * Math.ceil((mine.T - NOW) / 2)); my.mode = 'roll'; W.set(my.wait); solve(); mine.go([my.F.end, (my.F.end - mine.T) * 90]); return; }
    leave(); my.free = film(FROM, [...my.D.past, ...my.D.free], NOW + 200, my.per); my.mode = 'back'; my.used = true; mine.go([NOW, 700, 'inOut'], [NOW + WAIT, WAIT * 200]); say();
  }
  /** what the clock sets off by itself */
  function watch() {
    if (my.mode === 'back' && !(ctx.now < mine.legs[1]?.t)) { my.mode = 'free'; my.F = my.free; }
    if (my.mode === 'free') { W.set(clamp(Math.floor(mine.T - NOW), 0, WAIT)); if (mine.T >= NOW + WAIT) press(); }
    if (my.mode === 'roll' && !mine.legs.length) { my.mode = 'rest'; settle(); say(); }
  }
  function say() {
    const F = my.F, m = my.mode, go = m === 'back' || m === 'free', at = y => million(F.at('total', y), 3), end = F.end, d = my.goal && F.M ? F.at('total', end) - my.goal : NaN;
    start.text(go ? 'Brake' : my.used ? 'Try again' : 'Start the clock', go ? '' : my.used ? 'again' : 'play');
    const where = F.M ? (F.peak ? `roll on to ${at(end)}, reached around ${end}.` : `settle near ${at(end)}.`) : my.kids > my.D.keep ? `never level off: ${at(end)} by ${end}.` : F.peak ? `still rise until about ${end}, to ${at(end)}, and then shrink.` : `shrink, to ${at(end)} by ${end}.`;
    const aim = !(Math.abs(d) >= 0) ? (F.M && !my.goal ? ' Waiting changes little here, so there is no line to aim for.' : '') : my.hit ? ` That is as good as on the line. The brake had to come ${million(Math.abs(my.goal - F.at('total', F.cut)))} ${F.M > 1 ? 'below' : 'above'} it.` : ` That is ${million(Math.abs(d))} ${d > 0 ? 'above' : 'below'} the line.`;
    ctx.out('result', go ? 'The clock runs at the birth and death rates of 2024. Press the brake when you think it is time.' : m === 'roll' ? `Switched in ${F.cut}, at ${at(F.cut)}. The total rolls on.` : `Switch in ${F.cut}${F.M ? '' : ` to ${fmt.num(my.kids, 1)} children per woman`}, at ${at(F.cut)}, and the total would ${where}${aim}${my.D.id === 'NGA' || !F.M ? '' : my.D.last.y === NOW ? ` In ${NOW} such a switch would not leave it smaller.` : ` ${my.D.last.y ? `After ${my.D.last.y}` : 'Since 1950'}${my.D.last.but.length ? `, except in ${my.D.last.but.join(' and ')},` : ''} such a switch would have left it smaller, at fixed death rates and without migration.`}${my.guests ? ' Many people here are migrant workers. This calculation lets nobody leave.' : ''}`);
  }
  const box = ctx.controls('.play'), start = ui.button(box, { label: 'Start the clock', kind: 'accent', on: press });
  const W = ui.range(box, { label: 'Years until the switch', min: 0, max: WAIT, step: 1, value: 0, format: x => `${x} (${NOW + x})`, on: x => change({ wait: x }) });
  const K = ui.range(box, { label: 'Children per woman then', min: 1, max: 3, step: 0.1, value: 2.6, format: x => fmt.num(x, 1) + (my.D && near2(x) ? ', replacement' : ''), on: x => change({ kids: near2(x) ? my.D.keep : x }) });
  const near2 = x => Math.abs(x - my.D.keep) < 0.0501;
  ui.country(box, { value: 'NGA', aggregates: false, on: async (id, mine) => { const D = await get(id); D.last ??= await lastYear(D, () => ctx.pause()); if (!mine()) return; open(id); W.set(0); K.set(my.D.keep); ctx.invalidate(); } });
  for (const r of [W, K]) r.input.addEventListener('change', settle);
  open('NGA'); K.set(my.D.keep);

  function brakeChart(g, T) {
    const q = tall, F = my.F, D = my.D, ph = ctx.phone, B = F.cut, S = (my.S = scales(q, FROM, FAR, 0, v.top)), rest = my.mode === 'rest', name = { size: ph ? 12.5 : 14, color: theme.ink2, halo: theme.ground }, xh = S.x(B), yh = S.y(F.at('total', B)); // the handle
    // underneath: what would come without a switch, the number to aim for, earlier attempts, the rest of this one
    g.save(); g.beginPath(); g.rect(q.x, q.y - 3, q.r - q.x + 3, q.base - q.y + 6); g.clip(); const free = D.free.map((p, i) => [S.x(NOW + i), S.y(all(p))]); draw(g, free, theme.ink3, 1.6, [0.1, 5]);
    for (const G of [...my.ghosts, ...(rest ? [F] : [])]) draw(g, path(G, 'total', S, G.cut, FAR), theme.ink2, 1.4, [0.1, 4]); g.restore();
    const curves = [path(F, 'total', S, FROM, FAR), free, ...my.ghosts.map(G => path(G, 'total', S, G.cut, FAR))].flat(), crossed = ([x0, y0, x1, y1]) => curves.some(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1);
    // the word at the handle stands left over it, or on the right or under it where a curve, the white line or, high up, the year of the switch is in the way
    const pull = [[-1, -9], [1, -9], [-1, 19], [1, 19], [1, -21]].map(([d, y]) => ({ d, y: yh + y, box: [d > 0 ? xh + 12 : xh - 48, yh + y - 12, d > 0 ? xh + 48 : xh - 12, yh + y + 4] })).find(({ d, y, box }) => !(d < 0 && y < q.y + (ph ? 23 : 43)) && !(my.goal && F.M !== 0 && Math.abs(S.y(my.goal) - y + 4) < 9) && !crossed(box)) || { d: 1, y: yh - 9, box: [0, 0, 0, 0] };
    let over = 14; if (my.goal && F.M !== 0) { // the word stands on the white line, or over its number where the curve, the word at the handle or, on a phone, the year of the switch is in the way
      const y = S.y(my.goal), ys = path(F, 'total', S, FROM, S.x.invert(q.x + 30)).map(p => p[1]), left = (ph && y < q.y + 30) || (!my.used && touch(pull.box, [q.x, y - 17, q.x + 28, y - 4])) || (Math.min(...ys) < y - 2 && Math.max(...ys) > y - 20); if (left) over = 31;
      line(g, q.x, y, q.r, y, theme.ink, 1.5); text(g, fmt.short(my.goal), q.x - 7, y + 5, { size: ph ? 12.5 : 15, weight: 700, color: theme.ink, align: 'right' }); text(g, 'aim', left ? q.x - 7 : q.x + 3, y - (left ? 10 : 6), { ...name, color: theme.ink, weight: 600, align: left ? 'right' : 'left' });
    }
    graph(g, F, q, T, S, ph ? [2050, 2100] : [2000, 2050, 2100], ph ? [String(B)] : ['the switch,', String(B)], S.y.ticks(4).filter(t => { const d = S.y(my.goal) - S.y(t); return !my.goal || !F.M || d < -14 || d > over; }));
    // the words at the bracket: right of it if there is room, else left; under the curve if it comes to rest there from below, over it if from above, or the other way round if "no switch" is written there; and clear of the white line
    const xe = S.x(F.end), y0 = S.y(F.at('total', B)), ye = S.y(F.at('total', F.end)), put = u => {
      const s = ctx.box.r - xe < 80 ? -1 : 1, near = Array.from({ length: u < 0 ? 8 : 7 }, (_, i) => u * S.y(F.at('total', S.x.invert(xe + 10 * s * (i + 1))))), yg = S.y(my.goal || 0); let y = u * Math.max(u * ((y0 + ye) / 2 + 4), 23 + Math.max(...near)); if (Math.abs(y - yg) < 24) y = yg + 24 * u;
      return { x: xe + 10 * s, y, align: s < 0 ? 'right' : 'left', box: [xe + (s < 0 ? -79 : 10), y - 20, xe + (s < 0 ? -10 : 79), y + 18] };
    };
    // a name at the right edge stands at the end of its curve, and over or under the curve where one runs through it
    const edge = (p, w, spots, taken = []) => { const ys = p.filter(c => c[0] > q.r - w).map(c => c[1]); return [...spots, Math.min(...ys) - 6, Math.max(...ys) + 17].find(y => { const box = [q.r - w, y - 10, q.r, y + 1]; return y > q.y + 8 && y < q.base - 4 && !crossed(box) && !taken.some(b => touch(b, box)); }) ?? spots[0]; };
    // "no switch" stands right of the place where that curve leaves the chart, left of the curve if there is no room, or at its end
    const out = free.findIndex(p => p[1] < q.y), [fx, fy] = free[out < 0 ? free.length - 1 : out], nx = out < 0 ? q.r : fx + 67 < ctx.box.r + 8 ? fx + 67 : free.find(p => p[1] < q.y + 18)[0] - 8, ny = out < 0 ? edge(free, 58, [fy + 17, fy - 6]) : q.y + 13, none = [nx - 58, ny - 11, nx, ny + 1];
    const rolls = F.M && T > B, u = F.M < 1 ? -1 : 1; let note = rolls && !ctx.compact && put(u); if (note && touch(note.box, none)) note = put(-u);
    // the names at the right edge give way to them, to the bracket and to each other
    const taken = [note?.box, rolls && [xe - 3, Math.min(y0, ye) - 7, xe + 3, Math.max(y0, ye) + 7]].filter(Boolean), room = box => !taken.some(b => touch(b, box)) && taken.push(box); if (!ph && room(none)) text(g, 'no switch', nx, ny, { ...name, align: 'right' });
    for (const G of my.ghosts.toReversed()) { const w = 8 * G.name.length + 4, y = edge(path(G, 'total', S, G.cut, FAR), w, [S.y(G.at('total', FAR)) - 6], taken); if (G.name !== F.name && y >= q.y && room([q.r - w, y - 14, q.r, y + 1])) text(g, G.name, q.r, y, { ...name, align: 'right' }); }
    if (rolls) { // how far it rolls: from the level at the switch to where it comes to rest
      const x1 = S.x(T), y1 = S.y(F.at('total', T)), k = smooth((T - F.end + 6) / 5); line(g, S.x(B), y0, x1, y0, theme.ink3, 1.5, [3, 4]); line(g, x1, y0, x1, y1, theme.ink, 2);
      if (note) { const o = { ...name, align: note.align, alpha: k }; text(g, `×${fmt.num(F.M, 2)}`, note.x, note.y, { ...o, size: 24, weight: 800, face: 'display', color: theme.ink }); text(g, 'momentum', note.x, note.y + 17, o); }
    }
    if (B <= FAR) { dot(g, xh, yh, ph ? 8 : 10, theme.accent, theme.ground, 2); if (!my.used) text(g, 'drag', xh + 15 * pull.d, pull.y, { ...name, weight: 700, color: theme.accent, align: pull.d > 0 ? 'left' : 'right' }); }
  }
  const onHandle = p => ctx.step === LAST && my.mode !== 'free' && my.S && Math.hypot(p.x - my.S.x(my.F.cut), p.y - my.S.y(my.F.at('total', my.F.cut))) < 28;
  const slide = p => { const w = clamp(Math.round(my.S.x.invert(p.x) - NOW), 0, WAIT); if (w !== my.wait) { W.set(w); change({ wait: w }); } };
  ctx.onPointer({
    move: p => ctx.cursor(ctx.step === 1 && within(p, sideNear) ? 'pointer' : onHandle(p) ? 'grab' : ''),
    grab: onHandle, drag: slide, drop: settle,
    tap(p) { if (ctx.step === 1 && within(p, sideNear)) { st.guess = clamp(Math.round(storyY(sideNear).invert(p.y) / 5e6) * 5, 100, 450) * 1e6; G.set(st.guess / 1e6); } if (ctx.step === LAST && my.S && within(p, tall)) { slide(p); settle(); } },
  });

  // ---------------------------------------------------------------- steps
  const SAY = [
    'Nigeria in 2024 as a pyramid of about 465 dots, each 500,000 people at their age. It is widest at the bottom and nearly empty at the top; 41% are younger than 15. A line shows the total rising from 37 million in 1950 to 233 million.',
    'The same pyramid in 2030, six years after a switch to 2.6 children per woman. Three rows of rings, the people born since, have pushed in from below. They are much shorter than the rows of filled dots above them.',
    'Nigeria in 2084. A small hat of filled dots, the people who were alive in 2024, sits on a tall column of rings. The total has risen to 341 million and its line has become flat.',
    'The same picture with the outline of 2024 laid over it. Everything outside the old outline has moved aside as two wings, all of them aged about 20 or older: 120 million more people from age 15 on, 12 million fewer below.',
    'Nigeria, Germany and Japan in 2100, each with the outline of its pyramid of 2024. Nigeria has grown by 46%, Germany has shrunk by 19% and Japan by 26%.',
    'China in 2021 with the outline of 1991. Two large wings hold 450 million more people aged 30 or older; under 30 there are 194 million fewer. The total has risen from 1,171 to 1,426 million.',
    'A pyramid sixty years after a switch that the reader can move, and a line of the total that keeps rolling after the switch.',
  ];
  function step(i, prev) {
    const next = prev === i - 1 && !ctx.still, jump = prev < 0; ctx.describe(SAY[i]);
    const move = i === 5 && next && v.nga > 0.5 && v.men < 0.02;      // Nigeria's dots are at hand: they become China's
    v.to({ trio: +(i >= 4), play: +(i === LAST) }, { dur: jump ? 0 : 1100 }); v.to({ nga: +(i <= 4) }, { dur: jump ? 0 : move ? 260 : 1100 });
    if (move) { from = rowsOf(NGA, main.T); v.set({ morph: 0, men: 1 }); v.to({ morph: 1 }, { dur: 800, delay: 180, ease: 'linear' }); } else v.to({ men: +(i === 5) }, { dur: jump ? 0 : 1000 });
    v.to({ chn: +(i === 5) }, { dur: jump ? 0 : move ? 600 : 1000, delay: move ? 750 : 0 }); v.to({ near: +(i === 1) }, { dur: jump ? 0 : 1500 });
    v.to({ cut: +(i >= 1 && i <= 4), trace: i === 2 ? 0.5 : +(i === 3 || i === 4), fresh: +(i === 1) }, { dur: 700, delay: i === 1 && next ? 1900 : 0 }); v.to({ moms: +(i === 2) }, { dur: 500, delay: i === 2 && next ? 1300 : 0 });
    if (i === 0) { if (jump && !ctx.still) { main.set(1950); main.go([1950, 700], [NOW, 5200]); } else main.go([NOW, 900, 'inOut']); } v.to({ kids: +(i === 0) }, { dur: 600, delay: i === 0 && jump ? 5900 : 0 });
    if (i === 1) next ? main.go([NOW, main.T < NOW ? 700 : 1], [NOW, 900], [2030, 4500]) : jump ? main.set(2030) : main.go([2030, 1100, 'inOut']);
    if (i === 2) next ? main.go([THEN, (THEN - main.T) * 200]) : jump ? main.set(THEN) : main.go([THEN, 900, 'inOut']);
    if (i === 3) main.go([THEN, main.T === THEN ? 1 : 900, 'inOut']);
    v.to({ wings: +(i === 3) }, { dur: i === 3 ? 2200 : 700, delay: i === 3 ? (main.T === THEN ? 250 : 900) : 0, ease: 'linear' });
    if (i === 4) next ? main.go([NOW, 1300, 'inOut'], [NOW, 500], [2100, 7000]) : main.set(2100);
    if (i === 5) { if (next) { china.set(1991); china.go([1991, 1900], [2021, 6000]); } else china.set(2021); }
    v.to({ cwings: +(i === 5) }, { dur: i === 5 ? 2200 : 500, delay: i === 5 && next ? 8400 : 0, ease: 'linear' });
    if (i !== LAST && my.mode !== 'rest') { my.mode = 'rest'; W.set(my.wait); solve(); settle(); }
  }

  // ---------------------------------------------------------------- frame
  function frame() {
    const { g, W: wide, H } = ctx; g.clearRect(0, 0, wide, H); const busy = [main, china, mine].map(c => c.tick()).some(Boolean), ph = ctx.phone, T = main.T, words = k => smooth(clamp(2 * k - 1)), late = (k, from) => smooth((k - from) / 0.3); watch();
    if (start.el.hidden !== ctx.still) for (const e of [start.el, ctx.$('.run')]) e.hidden = ctx.still; // without motion there is no clock to stop, and the text does not send the reader to it
    if (v.nga > 0.01) {
      const o = v.trio > 0 ? mixed(big, slots[0], v.trio) : mixed(big, near, v.near), solo = words(1 - v.trio) * v.nga, q = mixed(side, sideNear, v.near);
      ages(g, o, v.nga * (ph ? solo : 1), v.trio > 0.5 ? 80 : 90); if (!(ctx.step === 5 && v.morph < 1)) crowd(g, NGA, o, T, { a: v.nga, open: v.wings, live: main.live, land: 'NGA' });
      outline(g, NGA, o, v.trace * v.nga * smooth((T - NOW) / 8), v.wings > 0.5 && !ctx.compact ? '2024' : ''); holes(g, NGA, o, v.wings * v.nga); brake(g, NGA, o, T, v.cut * v.nga * lerp(1, 0.35, v.wings)); year(g, T, source(T), words(v.nga));
      if (solo > 0.01) {
        const S = scales(q, 1950, 2100, 0, 4e8), kg = v.cut * (ctx.step === 1 || st.guess != null ? 1 : 0) * smooth((T - 2029) * 1.2); g.save(); g.globalAlpha = solo; graph(g, NGA, q, T, S, ph ? (v.near > 0.5 || (kg > 0 && st.guess == null) ? [1950] : [1950, 2100]) : [1950, 2000, 2050, 2100], ph ? ['2024'] : ['the switch,', '2024']);
        guess(g, S, kg);
        // what stands on the chart when the step has come to rest: the number over it, the switch with its words, the curve and, once the years have run, the two names. The guess finds a place between them
        const c = ph ? 0 : smooth((T - 2062) / 10), xs = S.x(NOW), first = ctx.step < 2, along = (name, to, r) => path(NGA, name, S, NOW, to).map(([x, y]) => [x - r, y - r, x + r, y + r]), taken = [...headline(g, q, million(NGA.at('total', T)), 'people in Nigeria'), [xs - (ph ? 38 : 78), q.y, xs - 4, q.y + (ph ? 12 : 36)], [xs - 4, q.y, xs + 4, q.base], ...along('total', first ? 2030 : 2100, first ? 8 : 3)];
        if (!first && !ph) taken.push([S.x(2031), S.y(4e7) - 11, S.x(2031) + 88, S.y(4e7) + 3]); text(g, 'alive in 2024', S.x(2031), S.y(4e7), { size: 14, color: theme.ink, alpha: c });
        guessed(g, S, kg, taken);
        const x = S.x(2059), y0 = S.y(NGA.at('total', 2059)) + 16, y1 = S.y(NGA.at('old', 2059)) - 5, y = Array.from({ length: 41 }, (_, i) => S.y(2e8) + (i % 2 ? i : -i)).find(y => y > y0 && y < y1 && !taken.some(b => touch(b, [x, y - 13, x + 66, y + 3]))); if (y) text(g, 'born since', x, y, { size: 14, color: theme.ink, alpha: c }); g.restore(); key(g, o, solo, '500,000 people', T > NOW + 1 ? 'born after the switch' : '');
        if (!ph || ctx.you.get()?.country !== 'NGA') sexes(g, o, solo * (1 - Math.max(v.near, v.cut, v.trace)));
        fact(g, big, 7.5, '41%', ['are younger than 15'], v.kids, 0, 15); fact(g, o, ph ? Math.max(14, 6 + 61 / o.p) : 6, '2.6', ph ? ['children', 'per woman'] : ['children per woman,', 'down from 4.4'], v.fresh * solo); // on a phone all of it stands above the line of the switch
        fact(g, big, 32.5, million(NGA.at('moms', T)), ph ? ['women aged', '15 to 49'] : ['women aged 15 to 49,', '56 million in 2024'], v.moms * solo, 15, 50);
        fact(g, big, 38, '+' + million(NGA.above), ['aged 15 and older'], late(v.wings, 0.3) * solo); fact(g, big, ph ? 11 : 7, '−' + million(-NGA.below), ['under 15'], late(v.wings, 0.7) * solo);
      }
    }
    if (v.trio * v.nga > 0.01) three.forEach((F, i) => {
      const o = slots[i], k = v.nga * v.trio, z = F.at('total', NOW), t = Math.max(NOW, T), S = scales(o.chart, NOW, 2100, 0.7 * z, 1.5 * z), gain = F.at('total', t) / z - 1;
      if (i) { crowd(g, F, o, t, { a: k, live: main.live, land: ['', 'DEU', 'JPN'][i] }); outline(g, F, o, k * v.trace * smooth((t - NOW) / 8), i === 1 && !ctx.compact ? '2024' : '', -1); brake(g, F, o, t, k); }
      g.save(); g.globalAlpha = words(k); line(g, o.chart.x, S.y(z), o.chart.r, S.y(z), theme.ink3, 1.5); if (t > NOW) fill(g, path(F, 'total', S, NOW, t), S.y(z), 0.2); total(g, F, S, t, NOW); if (!ph) for (const [y, align] of [[NOW, 'left'], [2100, 'right']]) text(g, String(y), S.x(y), o.chart.base + 22, { size: 14, color: theme.ink2, align });
      text(g, ['Nigeria', 'Germany', 'Japan'][i], o.cx, o.base + (ph ? 17 : 25), { size: ph ? 14 : 18, weight: 700, color: theme.ink, align: 'center' }); text(g, (Math.abs(gain) < 0.005 ? '' : gain < 0 ? '−' : '+') + fmt.pct(Math.abs(gain)), o.cx, o.base + (ph ? 40 : 66), { size: ph ? Math.min(ctx.W < 380 ? 19 : 23, (slots[2].cx - slots[1].cx) / 3.3) : 40, weight: 800, face: 'display', color: theme.ink, align: 'center' }); g.restore();
    });
    if (v.men > 0.01 && v.morph < 1 && from) { g.save(); g.globalAlpha = v.men; become(g, mixed(big, slots[0], v.trio), big, v.morph); g.restore(); }
    else if (v.men > 0.01) crowd(g, CHN, big, china.T, { a: v.men, open: v.cwings, real: true, live: china.live, land: 'CHN' });
    if (v.chn > 0.01) {
      const t = china.T, k = v.chn, S = scales(side, 1950, 2023, 0, 1.6e9); ages(g, big, k); outline(g, CHN, big, k * smooth((t - 1991) / 5), ctx.compact ? '' : '1991'); holes(g, CHN, big, v.cwings * k); brake(g, CHN, big, t, k * lerp(1, 0.35, v.cwings));
      year(g, t, 'UN estimates', words(k)); g.save(); g.globalAlpha = words(k); graph(g, CHN, side, t, S, ph ? [1950, 2021] : [1950, 1991, 2021], ph ? ['1991'] : ['below replacement', 'since 1991']); headline(g, side, million(CHN.at('total', t)), 'people in China'); g.restore(); key(g, big, k, '2.5 million people');
      fact(g, big, ph ? 38 : 42, '+' + million(CHN.above), ['aged 30 and older'], late(v.cwings, 0.3) * k); fact(g, big, flat ? 11 : ph || big.p >= 10.2 ? 14 : 10, '−' + million(-CHN.below), ['under 30'], late(v.cwings, 0.7) * k); fact(g, big, flat ? 12 : 5, fmt.num(C.CHN.c.at('tfr', t), 1), ph ? ['children', 'per woman'] : ['children per woman,', 'too few to replace them'], (1 - smooth(v.cwings * 3)) * words(k));
    }
    if (v.play > 0.01) {
      const F = my.F, t = mine.T, k = v.play; ages(g, own, k); crowd(g, F, own, t, { a: k, live: mine.live, land: my.D.id }); outline(g, F, own, 0.5 * k * smooth((t - F.cut) / 8)); brake(g, F, own, t, k);
      year(g, t, source(t), words(k)); key(g, own, k, `${my.per < 1e6 ? fmt.int(my.per) : my.per / 1e6 + ' million'} people`, 'born after the switch'); g.save(); g.globalAlpha = words(k); brakeChart(g, t); headline(g, tall, million(F.at('total', t), 3), my.hit && my.mode === 'rest' ? (ph ? `on the line: brake at ${fmt.short(F.at('total', F.cut))}` : `on the line, because the brake came at ${million(F.at('total', F.cut))}`) : my.D.name + (ctx.compact && F.M ? `, momentum ×${fmt.num(F.M, 2)}` : ''), [my.D.name + (F.M ? `, ×${fmt.num(F.M, 2)}` : ''), F.M ? `momentum ×${fmt.num(F.M, 2)}` : 'people']); g.restore();
    }
    return busy;
  }

  ctx.numbers(() => {
    const i = ctx.step, m = x => fmt.num(x / 1e6, 1);
    if (i === 4) return { caption: 'Millions of people if every woman had just enough children for replacement from mid-2024, with the death rates of 2024 and without migration', head: ['Year', 'Nigeria', 'Germany', 'Japan'], rows: [2024, 2034, 2044, 2054, 2064, 2074, 2084, 2100].map(y => [y, ...three.map(F => m(F.at('total', y)))]) };
    const F = i === 5 ? CHN : i === LAST ? my.F : NGA, end = Math.min(F.y1, i === LAST && F.end ? F.end : 2100), years = [...new Set([...Array.from({ length: 20 }, (_, j) => F.y0 + 10 * j), F.cut, end, ...(i < 4 ? [THEN] : [])])].filter(y => y <= end).sort((a, b) => a - b);
    return { caption: `${i === 5 ? 'China' : i === LAST ? my.D.name : 'Nigeria'}, millions of people on 1 July. ${i === 5 ? 'Estimates of the United Nations.' : 'Estimates of the United Nations to 2023, its projection for 2024, the simulation afterwards.'}`, head: ['Year', 'Everybody', `Alive in ${F.cut}`, 'Born since', 'Women aged 15 to 49'], rows: years.map(y => [y, m(F.at('total', y)), ...(y < F.cut ? ['', ''] : [m(F.at('old', y)), m(F.at('total', y) - F.at('old', y))]), m(F.at('moms', y))]) };
  });
  return { step, frame, resize: layout };
}
