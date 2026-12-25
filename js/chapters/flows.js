// Chapter 2: the balancing equation. A population is a river of dots: age runs right, thickness is the number of people of that age, colour is age.
// Three crowds take turns. G: Germany in 2025 (steps 0 to 3), one dot for 10,000 people, with every birth, death, arrival and departure as a dot of its own.
// E: humanity in 2026 (step 5), one dot for a million. S: a small simulation of any country that the reader steers (step 6).
// Each door leaves a heap that lies at the ages of the people who used it.

import { atOnce, slowly, clamp, lerp, ease, sum, fmt, font, text, line, dot, callout, ageStrip, curve, data, demog } from '../kit/index.js';

const TAU = Math.PI * 2, BIRTH = 1, DEATH = 2, COME = 3, GO = 4, ROW = [0, 0, 1, 2, 3];   // ROW: line in the account
const FROM = 2014, TO = 2023;                                                         // the years of the averages in step 4
const TELL = { NGA: ['Nigeria', 0, 1], JPN: ['Japan', -1, 0], DEU: ['Germany', 0, -1], QAT: ['Qatar', 1, 0], UKR: ['Ukraine', -1, 0], IND: ['India', 0, 1], CHN: ['China', 0, 1] };   // label left, right, above or below

/** Whole dots for an array of people: a dot stands where the running total passes the middle of its share. So the sum is right, and so is every stretch of ages, also where no single age is worth a dot. */
function dots(a, unit) { let t = 0, n = 0; return Array.from(a, x => { t += x / unit; const w = Math.round(t) - n; n += w; return w; }); }
/** heights of dots that are dropped one after another at xs and come to rest on a floor or on each other */
function pile(xs, d) {
  const out = [];
  xs.forEach((x, i) => {
    const near = []; for (let j = 0; j < i; j++) if (Math.abs(xs[j] - x) < d) near.push(j);
    out.push([0, ...near.map(j => out[j] + Math.sqrt(d * d - (xs[j] - x) ** 2))].sort((a, b) => a - b).find(t => near.every(j => (xs[j] - x) ** 2 + (out[j] - t) ** 2 > d * d * 0.998)));
  });
  return out;
}
const million = x => `${x / 1e6} million`;
const median = a => { let t = 0; const half = sum(a) / 2; for (let i = 0; i < a.length; i++) { if (t + a[i] >= half) return i + (half - t) / a[i]; t += a[i]; } return 0; };
/** a random index with the weights w */
const drawer = w => { const c = []; let t = 0; for (const x of w) c.push((t += x)); return u => { let lo = 0, hi = c.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; c[m] < u * t ? (lo = m + 1) : (hi = m); } return lo; }; };

export default async function (ctx) {
  const { theme, ui } = ctx;
  const [Ger, ind, places, world] = await Promise.all([data.load('germany'), data.indicators(), data.countries(), data.country('WLD')]);
  const v = ctx.values({ turn: 0, lift: 0, year: 0, stock: 0, b: 0, d: 0, ar: 0, de: 0, border: 0, up: 0, acc: 0, pale: 0, sums: 0, col: 0, field: 0, fall: 0, burst: 0, strip: 1, earth: 0, play: 0 });

  // one table of random numbers for everything, so that the picture is the same on every visit
  const rng = demog.rng(2025), R = Float32Array.from({ length: 4096 }, () => rng()), rnd = i => R[i & 4095], phase = i => (R[(i * 7) & 4095] * 64) | 0;
  const S1 = new Float32Array(64), S2 = new Float32Array(64);

  // ---------------------------------------------------------------- geometry
  let b, big, X0, per, base, mid0, T, bord, upBy, kap, r, rh, G, E, field, sim = null;
  const mid = a => Math.sin((a / 100) * 5.78 + 0.35) * b.h * (ctx.compact ? 0.04 : 0.05);
  const radius = k => Math.sqrt(per * k * 1.1547) * 0.44;

  /** Dots of a river at rest. N[c] dots in column c, first evenly with some noise, then pushed apart until nobody stands on anybody's feet.
   *  x: px from age 0, y: px from the middle line, c: column */
  function* crowd(N, k, seed = 0) {
    const M = sum(N), x = new Float32Array(M), y = new Float32Array(M), c = new Uint8Array(M), at = []; let i = 0;
    N.forEach((n, a) => { at.push(i); const nl = a ? (N[a - 1] + n) / 2 : n, nr = a < N.length - 1 ? (N[a + 1] + n) / 2 : n; for (let j = 0; j < n; j++, i++) { const f = (j & 1 ? 0.75 : 0.25) + (rnd(a * 97 + j + seed) - 0.5) * 0.3; c[i] = a; x[i] = (a + f) * per; y[i] = ((j + 0.5) / n - 0.5) * k * lerp(nl, nr, f) + (rnd(a * 31 + j * 3 + 1) - 0.5) * k * 0.7; } });
    const rad = radius(k), D = rad * 2.41, push = new Pusher(); for (let it = 0; it < 14; it++, yield) push.run(x, y, M, D, 0.32, (j, dx, dy) => { x[j] = Math.max(rad, x[j] + dx); y[j] += dy; });
    return { M, x, y, c, at, N };
  }

  function* resize() {
    geometry(); yield* germany();
    const U = ctx.phone ? 2.5e6 : 1e6, n = dots(world.pop1(2026), U), k = T / Math.max(...n); E = yield* crowd(n, k); Object.assign(E, { U, k, r: radius(k) });
    ctx.out('dot', fmt.int(G.U)); ctx.out('earthdot', million(U)); ctx.out('events', G.ev.length); ctx.out('left', G.ev.filter(e => !e.pair).length);
    fieldLayout(); if (sim) yield* sim.fitting(); if (ctx.step >= 0) describe(ctx.step);
  }
  function geometry() {
    b = ctx.box; big = !ctx.compact; X0 = b.x + (big ? 6 : 2); per = (b.r - X0) / 102; base = b.b - (ctx.phone ? 22 : big ? 24 : 26); mid0 = b.y + b.h * (big ? 0.545 : 0.55); T = b.h * (big ? 0.42 : 0.38);
    bord = b.y + b.h * (big ? 0.155 : 0.17); rh = ctx.phone ? 2.1 : big ? 3.5 : 3;
  }

  /** Germany at the end of the year: everybody one column further right, plus the 65 newborn and the 148 who came. Those who die or leave are marked. */
  function* germany() {
    const U = ctx.phone ? 25000 : 10000, A = Ger.ages, start = dots(A.start, U), come = dots(A.arrivals, U), die = dots(A.deaths, U), go = dots(A.departures, U), born = Math.round(Ger.births / U);
    const N = [born, ...start.map((n, a) => n + come[a])], real = [Ger.births, ...A.start].map(x => x / U); kap = T / Math.max(...start); r = radius(kap); upBy = mid0 - T / 2 - b.h * 0.05 - b.y + (big ? 8 : 6);
    G = yield* crowd(N, kap); G.U = U; G.real = real; G.flag = new Uint8Array(G.M); G.ev = [];
    const take = (c, n, kind, seed) => { for (let j = 0; n > 0 && c > 0; j++) { if (j > 400) { c--; j = 0; } const k = G.at[c] + Math.floor(rnd(c * 13 + j * 5 + seed) * N[c]); if (k < G.M && G.c[k] === c && !G.flag[k]) { G.flag[k] = kind; G.ev.push({ k, kind, age: c - 1, i: G.ev.length }); n--; } } };
    for (let k = 0; k < born; k++) { G.flag[k] = BIRTH; G.ev.push({ k, kind: BIRTH, age: 0, i: k }); }
    come.forEach((n, a) => take(a + 1, n, COME, 11)); die.forEach((n, a) => take(a + 1, n, DEATH, 501)); go.forEach((n, a) => take(a + 1, n, GO, 907));
    const D = rh * 2.12, kinds = [, BIRTH, DEATH, COME, GO].map(q => G.ev.filter(e => e.kind === q).sort((p, q) => p.age - q.age));
    // the heaps
    const wide = big ? 4 : 5; kinds[BIRTH].forEach((e, i) => { e.hx = X0 + rh + (i % wide) * D + ((i / wide | 0) % 2 ? D / 2 : 0); e.hy = base - 5 - rh - (i / wide | 0) * D * 0.87; });
    for (const q of [DEATH, COME, GO]) { const xs = kinds[q].map(e => X0 + (e.age + 0.2 + 0.6 * rnd(e.i * 3)) * per), hs = pile(xs, D); kinds[q].forEach((e, i) => { e.hx = xs[i]; e.hy = q === DEATH ? base - 5 - rh - hs[i] : q === COME ? bord - 3 - rh - hs[i] : bord + 3 + rh + hs[i]; }); }
    // the account: pairs that cancel stand first in both rows, matched by age; who is left over stands last
    const pair = (p, q) => { const free = new Set(p); for (const e of q) { let best = null, bd = 1e9; for (const f of free) { const d = Math.abs(f.age - e.age); if (d < bd) { bd = d; best = f; } } if (best) { free.delete(best); best.pair = e.pair = true; } } return [p, q].map(s => [...s.filter(e => e.pair), ...s.filter(e => !e.pair)]); };
    const [die2, born2] = pair([...kinds[DEATH]].reverse(), kinds[BIRTH]), [come2, go2] = pair(kinds[COME], kinds[GO]);
    const roomy = big && b.h > 500, high = roomy ? 5 : 4, cols = Math.ceil(kinds[COME].length / high), top = b.y + (big ? b.h * 0.545 : Math.min(b.h * 0.6, b.h - (ctx.phone ? 128 : 160))), lh = (b.b - top - (roomy ? 122 : ctx.phone ? 60 : 84)) / 4;   // seven lines have to fit under the band
    const sx = X0 + (ctx.phone ? 150 : roomy ? clamp(b.w - 400, 262, 312) : 268), A2 = Math.min(D, lh / (high + 0.5), (b.r - sx - (ctx.phone ? 90 : 158)) / cols), acc = (G.acc = { D: A2, lh, sx, roomy, first: top + (roomy ? 40 : ctx.phone ? 19 : 28) });   // and the two differences beside the longest row
    [born2, die2, come2, go2].forEach((list, l) => { list.forEach((e, i) => { e.ax = acc.sx + (i / high | 0) * A2 + A2 / 2; e.ay = acc.first + lh * (l + 0.5) + ((i % high) - (high - 1) / 2) * A2; e.n = i; }); });
    G.left = { die: kinds[DEATH].filter(e => !e.pair).length, come: kinds[COME].filter(e => !e.pair).length, cols };
  }

  // ---------------------------------------------------------------- the crowd of Germany
  /** the time that passes for a column: the oldest go first */
  const wave = (p, c, spread = 0.7) => clamp((p * (1 + spread) - spread * (1 - c / 101)) / 1);
  let co = {};                                                                          // per column and frame: shift, lift, middle line
  function columns() {
    co.shift = []; co.up = []; co.mid = []; for (let c = 0; c < 103; c++) { const w = wave(v.year, c, 1.6), l = clamp(v.lift * 2 - (c / 101)); co.shift.push(-per * (1 - ease.inOut(w))); co.up.push(ease.inOut(l)); co.mid.push(mid0 + mid(c) - v.up * upBy - Math.sin(w * Math.PI) * 5); }
    const th = (1 - v.turn) * Math.PI / 2, L = lerp((base - b.y - 10) / (102 * per), 1, v.turn); co.cos = Math.cos(th) * L; co.sin = Math.sin(th) * L; co.nx = -Math.sin(th); co.ny = -Math.cos(th); co.flat = big ? 1 : lerp(1, 0.8, v.up);
  }
  const P = [0, 0];
  /** where dot k of Germany stands now */
  function place(k) {
    const c = G.c[k], f = G.x[k] / per - c, p = phase(k), s = G.x[k] + co.shift[c], up = co.up[c], fx = X0 + s + S1[p], fy = lerp(co.mid[c], co.mid[c + 1], f) + G.y[k] * co.flat + S2[p];
    if (up >= 1) { P[0] = fx; P[1] = fy; } else { const z = 4 + rnd(k * 3) * (big ? 11 : 7), gx = X0 + s * co.cos + z * co.nx, gy = base - s * co.sin + z * co.ny; P[0] = lerp(gx, fx, up); P[1] = lerp(gy, fy, up); }
    if (v.col > 0) sink(k); return P;
  }
  /** step 4: everybody runs into the one dot that stands for Germany */
  function sink(k) { const q = ease.inOut(clamp(v.col * 1.7 - rnd(k * 11 + 5) * 0.7)), D = field.of.DEU, an = rnd(k) * TAU, ra = Math.sqrt(rnd(k + 77)) * D.R * 0.85; P[0] = lerp(P[0], D.x + Math.cos(an) * ra, q); P[1] = lerp(P[1], D.y + Math.sin(an) * ra, q); }

  /** many dots of one colour in one path: a line of length zero with round ends is the fastest circle there is */
  function pen(g, rad) { g.lineCap = 'round'; g.lineWidth = rad * 2; g.beginPath(); }
  const put = (g, x, y) => { g.moveTo(x, y); g.lineTo(x + 0.01, y); };

  function river(g) {
    columns();
    for (let c = 0, k = 0; c < G.N.length; c++) {
      pen(g, r); const end = k + G.N[c]; for (; k < end; k++) if (!G.flag[k]) { place(k); put(g, P[0], P[1]); }
      g.strokeStyle = theme.age(c + co.shift[c] / per); g.stroke();
    }
  }
  /** births, deaths, arrivals and departures, one by one */
  function events(g) {
    const t = { [BIRTH]: v.b, [DEATH]: v.d, [COME]: v.ar, [GO]: v.de }, top = -12;
    for (const e of G.ev) {
      const p = t[e.kind], col = theme.age(e.age), lag = e.kind === DEATH ? 0.55 * (e.age / 100) + 0.1 * rnd(e.i) : 0.65 * rnd(e.i * 5 + e.kind), q = clamp((p - lag) / (1 - (e.kind === DEATH ? 0.65 : 0.65)));
      place(e.k); let x = P[0], y = P[1];
      if (q <= 0) { if (e.kind === DEATH || e.kind === GO) dot(g, x, y, r, col); continue; }
      const k = ease.inOut(q); let hx = e.hx, hy = e.hy, a = 1, size = rh;                                              // hx, hy: the mark that is left in the heap
      if (e.kind === BIRTH) { dot(g, x - (1 - ease.out(q)) * 16, y, r * ease.out(clamp(q * 2)), col); hx = lerp(x, hx, k); hy = lerp(y, hy, k); size = lerp(r, rh, k); }
      else if (e.kind === DEATH) { hx = lerp(x, hx, k); hy = lerp(y, hy, k); size = lerp(r, rh, k); if (q < 1) dot(g, hx, hy, size, col, theme.ground, 1.2); }
      else if (e.kind === COME) { const ex = lerp(e.hx, x, k), ey = lerp(top, y, k); dot(g, ex, ey, lerp(rh, r, k), col, q < 1 ? theme.ground : null, 1.2); size = q < 1 ? rh * clamp((ey - bord + 20) / 30) : rh; }
      else { const ex = lerp(x, e.hx, k), ey = lerp(y, top - 10, k); if (q < 1) dot(g, ex, ey, lerp(r, rh, k), col, theme.ground, 1.2); size = rh * clamp((bord + 40 - ey) / 30); }
      if (v.acc > 0) { const w = ease.inOut(clamp(v.acc * 1.6 - 0.6 * (e.n / 150))); hx = lerp(hx, e.ax, w); hy = lerp(hy, e.ay, w); size = lerp(size, G.acc.D / 2.12, w); if (e.pair) a = 1 - 0.76 * clamp(v.pale * 1.5 - e.n / 250); }
      if (v.col > 0) { P[0] = hx; P[1] = hy; sink(e.i); hx = P[0]; hy = P[1]; size = lerp(size, r, v.col); }
      if (a < 1) { g.globalAlpha = a; dot(g, hx, hy, size, col); g.globalAlpha = 1; } else dot(g, hx, hy, size, col);
    }
  }

  const NUM = () => (ctx.phone ? 26 : big ? 58 : 40), show = (g, str, x, y, a, o = {}) => a > 0.01 && text(g, str, x, y, { alpha: a, color: theme.ink, ...o });
  /** ages under everything; at the very beginning the axis stands upright as in the Lexis diagram and lies down */
  function strip(g) {
    const a = v.strip; if (a <= 0.01) return; const th = (1 - v.turn) * 90, L = lerp(base - b.y - 10, 100 * per, v.turn), flat = v.turn >= 1, t = [0, 20, 40, 60, 80, 100], size = ctx.phone ? 13 : 14;
    g.save(); g.translate(X0, base); g.rotate((-th * Math.PI) / 180); ageStrip(g, 0, L, 0, theme, { height: 5, alpha: a }); g.restore();
    const co = Math.cos((th * Math.PI) / 180), si = Math.sin((th * Math.PI) / 180);
    for (const q of t) { const s = (q / 100) * L; show(g, q === 0 && flat ? 'age 0' : String(q), X0 + s * co + 17 * si, base - s * si + 19 * co + 5 * si, a, { size, weight: 600, color: theme.ink2, align: flat ? (q ? 'center' : 'left') : 'left', base: 'alphabetic' }); }
  }

  function labels(g) {
    const s = ctx.phone ? 14 : 16, x = X0, y = b.y + (ctx.phone ? 20 : big ? 44 : 32), n = Ger.start + Ger.births * v.b - Ger.deaths * v.d, a = v.stock;
    if (a > 0.01) {
      show(g, fmt.int(n), x - 2, y, a, { size: NUM(), weight: 800, face: 'display' });
      const m = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Math.min(11, Math.floor(v.year * 12))].slice(0, ctx.phone ? 3 : 9);
      const cap = v.d > 0 ? 'after the births and deaths of 2025' : v.b > 0 ? 'after the births of 2025' : v.year <= 0 ? 'people in Germany on 1 January 2025' : `if nobody came and nobody went ${v.year < 1 ? `by ${m} 2025` : 'in 2025'}`;
      show(g, cap, x, y + (big ? 26 : 19), a, { size: s, weight: 600 }); dot(g, x + 5, y + (big ? 45 : 34), a * rh, theme.a('ink', 0.75)); show(g, `${fmt.int(G.U)} people`, x + 15, y + (big ? 50 : 38), a, { size: s - 1, color: theme.ink2 });
    }
    const top = (c, d = 0) => { const n = c < G.N.length ? G.real[c] : 0; return [X0 + (c + 0.5) * per, mid0 + mid(c) + (d ? 1 : -1) * (n * kap) / 2]; };
    const w = a * clamp((v.year - 0.9) * 10) * (1 - clamp(v.b * 5));
    if (w > 0.01) {
      const [px, py] = top(61); callout(g, { x: px, y: py - 3, tx: px + (big ? 26 : 12), ty: py - (big ? 42 : 24), lines: big ? ['born in 1964:', '1.36 million people'] : ['born in 1964'], color: theme.ink, halo: theme.ground, size: s, alpha: w });
      if (big) { const [qx, qy] = top(21, 1); callout(g, { x: qx, y: qy + 3, tx: qx + 26, ty: qy + 46, lines: ['born in 2004:', '0.84 million'], color: theme.ink, halo: theme.ground, size: s, alpha: w }); }
      const hw = per * 0.5, H = (G.N[0] * kap) / 2, yy = mid0 + mid(0); g.save(); g.globalAlpha = w; g.setLineDash([2, 4]); g.strokeStyle = theme.ink2; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X0 + per, yy - H); g.lineTo(X0 - hw, yy - H); g.lineTo(X0 - hw, yy + H); g.lineTo(X0 + per, yy + H); g.stroke(); g.restore();
      const low = Math.max(...Array.from({ length: big ? 19 : 30 }, (_, c) => top(c + 1, 1)[1])) + (big ? 34 : 22); line(g, X0 + 1, yy + H, X0 + 1, low - s, theme.a('ink2', w), 1.2); (big ? ['nobody', 'under one yet'] : ['nobody under one yet']).forEach((t, j) => show(g, t, X0 - hw, low + j * (s + 4), w, { size: s, weight: 600 }));
    }
    // the heaps of birth and death
    const heap = 1 - clamp(v.acc * 4), hb = clamp(v.b * 3 - 2) * heap, hd = clamp(v.d * 3 - 2) * heap, B = ctx.phone ? 17 : big ? 26 : 22;
    const hx = X0 + rh * 2.12 * (big ? 4.8 : 5.8) + 8; show(g, fmt.int(Ger.births), hx, base - (big ? 28 : 24), hb, { size: B, weight: 800, face: 'display' }); show(g, 'births', hx, base - (big ? 9 : 6), hb, { size: s, color: theme.ink2, weight: 600 });
    if (ctx.phone) { show(g, 'deaths', b.r, base - 30, hd, { size: s, color: theme.ink2, weight: 600, align: 'right' }); show(g, fmt.int(Ger.deaths), b.r - 48, base - 30, hd, { size: B, weight: 800, face: 'display', align: 'right' }); }
    else { const dx = X0 + per * 58 - 4; show(g, fmt.int(Ger.deaths), dx, base - 42, hd, { size: B, weight: 800, face: 'display', align: 'right' }); show(g, 'deaths', dx, base - 23, hd, { size: s, color: theme.ink2, weight: 600, align: 'right' }); }
    // the border
    if (v.border > 0.01) {
      const l = v.border; line(g, X0, bord, lerp(X0, b.r, l), bord, theme.ink, 1.5); show(g, 'the border', b.r, bord - (ctx.phone ? 6 : 9), clamp(l * 4 - 3) * (ctx.phone ? 1 - clamp(v.ar * 4 - 2) : 1), { size: s, color: theme.ink2, align: 'right' });
      const mx = X0 + per * (ctx.phone ? 41 : 53.5), ha = clamp(v.ar * 3 - 2) * l, hg = clamp(v.de * 3 - 2) * l;
      [[Ger.arrivals, 'arrivals', bord - (big ? 28 : ctx.phone ? 19 : 22), ha], [Ger.departures, 'departures', bord + (big ? 50 : ctx.phone ? 30 : 42), hg]].forEach(([n, t, y, a]) => { show(g, fmt.int(n), mx, y, a, { size: B, weight: 800, face: 'display' }); g.save(); g.font = font(B, 800, 'display'); const w = g.measureText(fmt.int(n)).width; g.restore(); show(g, t, mx + w + 8, y, a, { size: s, color: theme.ink2, weight: 600 }); });
    }
  }

  function account(g) {
    const a = clamp(v.acc * 3 - 1.6) * (1 - clamp(v.col * 4)); if (a <= 0.01) return;
    const { sx, first, lh, D, roomy } = G.acc, F = ctx.phone ? 14.5 : roomy ? 23 : 19, s = ctx.phone ? 13 : 16, rx = X0 + (ctx.phone ? 86 : roomy ? 172 : 144), wx = rx + (ctx.phone ? 6 : 14), n = { face: 'display', weight: 700, size: F, align: 'right' }, w = { size: s, color: theme.ink2, weight: 600 }, y0 = first - (roomy ? 14 : ctx.phone ? 5 : 9);
    show(g, fmt.int(Ger.start), rx, y0, a, n); show(g, ctx.phone ? 'on 1 January 2025' : 'people on 1 January 2025', wx, y0, a, w);
    [['+', Ger.births, 'born'], ['−', Ger.deaths, 'died'], ['+', Ger.arrivals, 'arrived'], ['−', Ger.departures, 'left']].forEach(([sg, x, t], l) => { const y = first + lh * (l + 0.5) + F * 0.35; show(g, sg + fmt.int(x), rx, y, a, n); show(g, t, wx, y, a, w); });
    const q = clamp(v.pale * 3 - 2) * a, lx = sx + G.left.cols * D + (ctx.phone ? 10 : 26);
    for (const [l, str, t] of [[1, '−' + fmt.int(Ger.deaths - Ger.births), big && lx + 235 > b.r ? 'more deaths' : 'more deaths than births'], [3, '+' + fmt.int(Ger.arrivals - Ger.departures), big && lx + 235 > b.r ? 'more arrivals' : 'more arrivals than departures']]) { const y = first + lh * l; line(g, lx - (ctx.phone ? 6 : 12), y - lh * 0.8, lx - (ctx.phone ? 6 : 12), y + lh * 0.8, theme.a('ink3', q), 1.5); show(g, str, lx, y + (big ? 2 : 5), q, { ...n, align: 'left', size: ctx.phone ? 17 : roomy ? 28 : 21 }); if (big) show(g, t, lx, y + (roomy ? 24 : 20), q, w); }
    const e = v.sums * a, ys = first + lh * 4 + (roomy ? 32 : ctx.phone ? 17 : 24), yo = ys + (roomy ? 34 : ctx.phone ? 18 : 26); line(g, X0, first + lh * 4 + 4, X0 + (sx - X0) * e, first + lh * 4 + 4, theme.ink, 1.5);
    show(g, fmt.int(Ger.sum), rx, ys, e, n); show(g, ctx.phone ? 'is the sum' : 'is the sum', wx, ys, e, w);
    show(g, fmt.int(Ger.end), rx, yo, e, { ...n, weight: 500 }); const o = b.w < 620 ? 'says the office' : 'says the statistical office', ox = wx + widths(g, o, s) + 14; show(g, o, wx, yo, e, w);
    g.globalAlpha = e; g.beginPath(); g.arc(ox + rh, yo - s * 0.33, rh, 0, TAU); g.strokeStyle = theme.ink; g.lineWidth = 1.5; g.stroke(); g.globalAlpha = 1;
    show(g, ctx.phone ? '7,324 more' : `${fmt.int(Ger.corrections)} more, less than one dot`, ox + rh * 2 + 8, yo, e, { ...w, color: theme.ink });
  }
  const widths = (g, str, size) => { g.save(); g.font = font(size, 600); const w = g.measureText(str).width; g.restore(); return w; };

  // ---------------------------------------------------------------- every country as a dot: natural change across, net migration up, per 1,000 people and year
  const avg = (id, k) => { let t = 0; for (let y = FROM; y <= TO; y++) t += ind.at(id, k, y) / (TO - FROM + 1); return t; };
  const lands = places.filter(p => p.kind === 'country' && p.pop > 1e6).map(p => { let m = 0; for (let y = FROM; y <= TO; y++) m += ind.at(p.id, 'mig', y) / ind.at(p.id, 'pop', y) * 100; return { id: p.id, name: p.name, pop: ind.at(p.id, 'pop', TO), b: avg(p.id, 'cbr'), d: avg(p.id, 'cdr'), m, med: ind.at(p.id, 'med', TO) }; }).sort((p, q) => q.pop - p.pop);
  lands.forEach((p, i) => { p.n = p.b - p.d; p.i = i; });
  function fieldLayout() {
    const xr = [-13, 37], yr = [-20, 29.5], s = Math.min(b.w / (xr[1] - xr[0]), (b.h - 6) / (yr[1] - yr[0])), x0 = b.x + (b.w - s * (xr[1] - xr[0])) / 2 - xr[0] * s, y0 = b.y + (b.h + s * (yr[0] + yr[1])) / 2;
    field = { s, x0, y0, xr, yr, of: {} }; for (const p of lands) { p.x = x0 + p.n * s; p.y = y0 - p.m * s; p.R = Math.max(ctx.phone ? 1.6 : 2.6, Math.sqrt(p.pop / 1.44e9) * s * 3.1); field.of[p.id] = p; }
    // every dot of humanity starts in some country, in proportion to its people
    const all = sum(lands.map(p => p.pop)), W = dots(lands.map(p => p.pop * E.M / all), 1), from = new Uint8Array(E.M).fill(0); let k = 0; const order = [...Array(E.M).keys()].sort((i, j) => rnd(i * 17 + 3) - rnd(j * 17 + 3)); W.forEach((n, i) => { for (; n > 0 && k < E.M; n--) from[order[k++]] = i; }); E.from = from;
  }
  const mine = () => ctx.you.get()?.country;
  const ypos = p => lerp(p.y, field.y0, ease.inOut(v.fall));
  function countries(g, hover) {
    const a = v.field, { s, x0, y0, xr, yr } = field, S = ctx.phone ? 13 : 15; if (a <= 0.01) return;
    const L = x0 + xr[0] * s, Rr = x0 + xr[1] * s, Tp = y0 - yr[1] * s, Bt = y0 - yr[0] * s, q = a * (1 - clamp(v.fall * 2)), z = a * (1 - clamp(v.burst * 3));
    g.save(); g.globalAlpha = 0.6 * q; g.fillStyle = theme.ground2; g.beginPath(); const d0 = Math.max(xr[0], -yr[1]), d1 = Math.min(xr[1], -yr[0]); g.moveTo(x0 + d0 * s, y0 + d0 * s); g.lineTo(x0 + d1 * s, y0 + d1 * s); g.lineTo(L, Bt); g.closePath(); g.fill(); g.restore();
    line(g, L, y0, Rr, y0, theme.a('ink3', z), 1.2); line(g, x0, Tp, x0, Bt, theme.a('ink3', q), 1.2); line(g, x0 + d0 * s, y0 + d0 * s, x0 + d1 * s, y0 + d1 * s, theme.a('ink2', q), 1.6);
    const words = [], put = (str, x, y, o, a = q) => { const w = widths(g, str, o.size), l = x - (o.align === 'right' ? w : o.align === 'center' ? w / 2 : 0); words.push([l, y - o.size * 0.75, l + w, y + o.size * 0.22]); show(g, str, x, y, a, o); };
    const num = { size: Math.max(13, S - 1), color: theme.ink2 }, head = { size: S, weight: 600, color: theme.ink2 }, small = { size: S - 1, align: 'right', color: theme.ink2 }, side = { size: S + 2, weight: 700, color: theme.ink2 };
    for (const t of [-10, 10, 30]) put(fmt.signedInt(t), x0 + t * s, Bt - 2, { ...num, align: 'center' }); for (const t of s < 10 ? [20, -10] : [20, 10, -10]) put(fmt.signedInt(t), x0 - 7, y0 - t * s + 5, { ...num, align: 'right' });   // in a small field +10 would lie on the name of Germany
    put(big ? 'more births than deaths' : 'more births', Rr, y0 - (big ? 10.4 : 8.2) * s, { ...head, align: 'right' }); if (big) { put('per 1,000 people a year', Rr, y0 - 10.4 * s + 19, small); ['colour: median age', 'UN estimates'].forEach((t, j) => put(t, Rr, Bt - 43 + j * 19, small)); } put('more arrivals than departures', x0 + 9, Tp + S - (ctx.phone ? (s < 6 ? 8 : 5) : 2), head);
    const dd = big ? 12.6 : 11.5, sl = dd + (big ? 0 : clamp((6.6 - s) * 1.4, 0, 1.9)), cx = x0 + sl * s, cy = y0 + sl * s; text(g, 'no growth', cx, cy - 8, { size: S, weight: 700, rotate: Math.PI / 4, align: 'center', color: theme.ink, alpha: q, halo: theme.ground }); for (const t of [-1.4, -0.7, 0, 0.7, 1.4]) words.push([cx + (t - 0.5) * S, cy - 8 + (t - 0.9) * S, cx + (t + 0.9) * S, cy - 8 + (t + 0.5) * S]);
    put('grows', x0 + (dd + (ctx.phone ? 5 : 4)) * s, y0 + (dd - 1.4) * s, side); put('shrinks', Math.max(x0 + (dd - 5) * s, x0 + 6 + widths(g, 'shrinks', S + 2)), y0 + (dd + (big ? 0.9 : 1.6)) * s, { ...side, align: 'right' });
    const me = mine(); let own = 0;
    for (const p of lands) {
      const e = p.id === 'DEU' ? clamp(v.col * 5 - 3.6) : ease.out(clamp(a * 2.2 - 1.2 * (p.i / lands.length))), out = 1 - ease.out(clamp(v.burst * 3 - (p.i % 7) / 7)), R = p.R * e * out; if (R <= 0.1) continue; if (p.id === me) own = R;
      dot(g, p.x, ypos(p), R, theme.age(p.med), p.id === me ? theme.you : p === hover ? theme.ink : theme.ground, p.id === me ? 2 : p === hover ? 2 : 0.8);
    }
    const tell = { ...TELL }, bold = { size: S + 1, weight: 700, halo: theme.ground }, k = clamp(q * 3 - 2); if (!big || s < 10) { delete tell.IND; delete tell.CHN; }
    for (const id in tell) {
      const [t, dx, dy] = tell[id], p = field.of[id], half = widths(g, t, S + 1) / 2; let x = p.x + dx * (p.R + 7), y = p.y + (dy > 0 ? p.R + 2 + S : dy ? -p.R - 6 : S * 0.35);
      if (id === 'DEU') x = Math.min(x, Math.max(p.x + p.R + 2, field.of.CAN.x - field.of.CAN.R - 22) - half); if (id === 'JPN') y = Math.min(y, field.of.BGR.y - field.of.BGR.R - 6);   // Germany ends before the dot of Canada, Japan stands above that of Bulgaria
      if (id === 'CHN') { x = x0 + 5 + half; y = Math.max(y, y0 + 2 * half + 10 + S * 0.8); }                                                               // in the corner between the axis and the slanted line
      put(t, x, y, { ...bold, align: dx ? (dx < 0 ? 'right' : 'left') : 'center', color: id === me ? theme.you : theme.ink }, k);
    }
    // the reader's own name slides round its dot to a place in the window where it hides no word and as little as possible of the other dots
    if (me && !tell[me] && field.of[me]) {
      const p = field.of[me], w = widths(g, p.name, S + 1), r = p.R + 6, hits = (c, [l, t, r, b]) => c[0] < r && c[2] > l && c[1] < b && c[3] > t; let best = 1e9, spot;
      for (let y = p.y - r - 2 * S; y < p.y + r + 3 * S; y += 3) for (let i = -6; i <= 6; i += 0.5) {
        const x = clamp(p.x - w / 2 + (i / 4) * (w / 2 + r), 4, ctx.W - 30 - w), c = [x - 4, y - S, x + w + 4, y + 5], away = Math.hypot(Math.max(0, x - p.x, p.x - x - w), Math.max(0, y - S * 0.75 - p.y, p.y - y)) - r; let cost = Math.abs(i) / 10 + Math.max(0, away) / 1.2 + (y > ctx.H - 9 ? 100 : 0);
        for (const q of words) if (hits(c, [q[0] - 6, q[1], q[2] + 6, q[3]])) cost += 30 + 8 * Math.min(c[2] - q[0], q[2] - c[0], c[3] - q[1], q[3] - c[1]); for (const o of lands) if (hits(c, [o.x - o.R, o.y - o.R, o.x + o.R, o.y + o.R])) cost += o === p ? 100 : 0.5 + o.R / 4 + (tell[o.id] ? 5 : 0);
        if (cost < best) { best = cost; spot = [x, y]; }
      }
      put(p.name, ...spot, { ...bold, color: theme.you }, k); if (p.R < 8) dot(g, p.x, ypos(p), own, theme.age(p.med), theme.you, 2);   // a small dot once more, where the name of another country lies on it
    }
  }

  // ---------------------------------------------------------------- the Earth
  const PACE = { b: world.at('births', 2026) / 31536000, d: world.at('deaths', 2026) / 31536000 }, dieAge = (() => { const p = world.pop(2026), m = world.mx(2026); return drawer(Array.from(p, (x, a) => x * m[a])); })();
  function earth(g) {
    if (v.burst <= 0) return; const flat = 1 - ease.in(v.earth);                                                      // earth 0 = a river, 1 = sunk to a line (on the way to step 6)
    if (flat <= 0) return; const m = []; for (let a = 0; a < 102; a++) m.push(mid0 + mid(a)); const done = v.burst >= 1; g.save(); g.globalAlpha = clamp(flat * 3);
    for (let c = 0, k = 0; c < 101; c++) {
      pen(g, E.r); const end = k + E.N[c]; for (; k < end; k++) {
        const f = E.x[k] / per - c, p = phase(k); let x = X0 + E.x[k] + S1[p], y = lerp(m[c], m[c + 1], f) + E.y[k] * flat + S2[p];
        if (!done) { const L = lands[E.from[k]], q = clamp(v.burst * 1.9 - (L.i % 7) / 7 * 0.35 - rnd(k * 5) * 0.55); if (q <= 0) continue; const e = ease.inOut(q), an = rnd(k) * TAU, ra = Math.sqrt(rnd(k + 9)) * L.R; x = lerp(L.x + Math.cos(an) * ra, x, e); y = lerp(field.y0 + Math.sin(an) * ra, y, e); }
        put(g, x, y);
      }
      g.strokeStyle = theme.age(c); g.stroke();
    }
    g.restore(); if (done && v.earth <= 0.01) pulse(g);
  }
  /** single people at true speed. The count starts when the page is opened: ctx.now is the clock of the page */
  function pulse(g) {
    const t = ctx.still ? 60 : ctx.now / 1000, Rp = ctx.phone ? 4.2 : 6, life = 3.2, h0 = (E.N[0] * E.k) / 2, [from, to] = ctx.phone ? [14, 12] : [Math.min(30, b.w / 27), 30];   // a narrow picture begins close to the text
    for (let i = Math.max(0, Math.ceil((t - life) * PACE.d)); i < t * PACE.d; i++) {                                    // out: at any age, sinks to the ground and goes out
      const s = t - i / PACE.d, a = Math.min(100, dieAge(rnd(i * 29 + 3))), q = ease.inOut(clamp((s - 0.35) / 1.3)), n = E.N[a] * E.k, y0 = mid0 + mid(a) + (rnd(i * 7 + 1) - 0.5) * n * 0.8;
      g.globalAlpha = clamp((life - s) / 1.1); dot(g, X0 + (a + 0.5) * per, lerp(y0, base - Rp - 3, q), Rp * ease.out(clamp(s * 5)), theme.age(a), theme.ground, 1.8);
    }
    for (let i = Math.max(0, Math.ceil((t - life) * PACE.b)); i < t * PACE.b; i++) {                                    // in: always at age 0
      const s = t - i / PACE.b, u = (i * 0.618) % 1 - 0.5; g.globalAlpha = clamp((life - s) / 1.4); dot(g, lerp(X0 - from, X0 + to, ease.inOut(clamp(s / life))), mid0 + mid(0) + u * h0 * 1.85, Rp * ease.out(clamp(s * 5)), theme.age(0), theme.ground, 1.8);
    }
    g.globalAlpha = 1;
  }
  function counters(g) {
    const a = clamp(v.burst * 4 - 3) * (1 - clamp(v.earth * 3)); if (a <= 0.01) return; const t = ctx.still ? 60 : ctx.now / 1000, F = ctx.phone ? 27 : big ? 58 : 40, s = ctx.phone ? 13.5 : 16, y = b.y + (ctx.phone ? 20 : big ? 44 : 32), w = ctx.phone ? 0.36 : big ? 0.31 : 0.33;
    [[Math.floor(t * PACE.b), 'births'], [Math.floor(t * PACE.d), 'deaths'], [Math.floor(t * PACE.b) - Math.floor(t * PACE.d), 'more people']].forEach(([n, c], i) => { const x = X0 + b.w * w * i; show(g, (i === 2 ? '+' : '') + fmt.int(n), x - 2, y, a, { size: F, weight: 800, face: 'display' }); show(g, c, x, y + (big ? 26 : 18), a, { size: s, weight: 600 }); });
    show(g, `${ctx.still ? 'in one minute' : 'since you opened this page'}, at the ${ctx.phone && !ctx.still ? '' : 'average '}pace of 2026${ctx.phone ? '' : ' (UN projection)'}`, X0, y + (big ? 49 : 36), a, { size: s - 0.5, color: theme.ink2 });
    const yl = y + (big ? 73 : 55); dot(g, X0 + 4, yl - 5, a * E.r, theme.a('ink', 0.75)); show(g, `${million(E.U)} people`, X0 + 13, yl, a, { size: s - 0.5, color: theme.ink2 });   // up here nobody falls through the words
    if (ctx.phone) show(g, 'UN projection', X0 + b.w, yl, a, { size: 13, color: theme.ink2, align: 'right' });
  }

  // ---------------------------------------------------------------- the last step: a river in the reader's hands
  /** Nudges dots apart that overlap; one run per frame is enough to keep a moving crowd loose. */
  function Pusher() {
    let head = new Int32Array(0), next = new Int32Array(0), fx, fy;
    this.run = (x, y, M, D, force, move) => {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < M; i++) { if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i]; }
      x0 -= D; y0 -= D; const W = Math.ceil((x1 - x0) / D) + 2, H = Math.ceil((y1 - y0) / D) + 2; if (head.length < W * H) head = new Int32Array(W * H); if (next.length < M) { next = new Int32Array(M + 500); fx = new Float32Array(M + 500); fy = new Float32Array(M + 500); }
      head.fill(-1); for (let i = 0; i < M; i++) { const q = (((y[i] - y0) / D) | 0) * W + (((x[i] - x0) / D) | 0); next[i] = head[q]; head[q] = i; fx[i] = fy[i] = 0; }
      for (let i = 0; i < M; i++) {                                                                                     // every pair once: own cell and four neighbours
        const cx = ((x[i] - x0) / D) | 0, cy = ((y[i] - y0) / D) | 0, q = cy * W + cx;
        for (let c = 0; c < 5; c++) for (let j = c === 0 ? next[i] : head[c === 1 ? q + 1 : c === 2 ? q + W : c === 3 ? q + W + 1 : cx ? q + W - 1 : q + W]; j >= 0; j = next[j]) { const dx = x[i] - x[j], dy = y[i] - y[j], s = dx * dx + dy * dy; if (s < D * D && s > 1e-6) { const l = Math.sqrt(s), p = ((D - l) / l) * force; fx[i] += dx * p; fy[i] += dy * p; fx[j] -= dx * p; fy[j] -= dy * p; } }
      }
      for (let i = 0; i < M; i++) if (fx[i] || fy[i]) move(i, fx[i], fy[i]);
    };
  }

  const CAP = 700, COLS = 103, MAXYEARS = 100, shareIn = Array.from(Ger.ages.arrivals, x => x / Ger.arrivals), shareOut = Array.from(Ger.ages.departures, x => x / Ger.departures);
  /** People by single age under fixed crude rates (per 1,000 people and year). The ages of the dead follow the country's death rates, the ages of movers Germany's arrivals and departures. */
  class Sim {
    constructor({ N, mx, rates, year, name, id }) { Object.assign(this, { N0: Float64Array.from({ length: COLS }, (_, a) => N[a] || 0), mx, was: { ...rates }, rates: { ...rates }, year, name, id }); this.push = new Pusher(); this.reset(true); }
    reset(later) { this.N = this.N0.slice(); this.nb = 0; this.t = 0; this.out = []; this.due = { d: 0, m: 0 }; this.seed = 1; this.gen = 0; if (!later) this.fit(); }
    get P() { return sum(this.N) + this.nb; }
    get growth() { const { b, d, m } = this.rates, g = b - d + m; return Math.abs(g) < 0.05 ? 0 : g; }
    fit() { atOnce(this.fitting()); }
    *fitting() {
      const goal = Math.max(1, sum(this.N0) / (ctx.phone ? 3700 : 9200)), p = 10 ** Math.floor(Math.log10(goal)); this.U0 = [1, 2, 2.5, 5, 10].find(x => x * p >= goal) * p; this.U = this.U0;
      this.T0 = b.h * (big ? 0.38 : 0.36); this.mid = b.y + (big ? b.h * 0.64 : Math.min(b.h * 0.66, b.h * 0.73 - 28)); this.room = big ? b.h * 0.5 : Math.min(b.h * 0.42, b.h * 0.66 - 66); this.kap0 = this.T0 / (Math.max(...this.N0) / this.U0); this.z = this.kap0 / this.U0; while (this.zoom() / this.z < 0.999) this.scale(1);
      this.ox = new Float32Array(COLS * CAP); this.oy = new Float32Array(COLS * CAP); this.x = new Float32Array(30000); this.y = new Float32Array(30000); this.ref = new Int32Array(30000); this.col = []; this.settle = 0;
      for (let i = 0; i < 16; i++, yield) this.lay();
    }
    /** px per person: the river may grow until it fills its room, then the picture zooms out, and two dots become one */
    zoom() { return Math.min(this.kap0 / this.U0, this.room / Math.max(...this.N)); }
    scale(f) { this.z = lerp(this.z, this.zoom(), f); while (this.z * this.U < this.kap0 * 0.62) this.U *= 2; while (this.U > this.U0 && this.z * this.U > this.kap0 * 1.5) this.U /= 2; }
    middle(a) { return this.mid + mid(a) * 0.8; }
    /** positions of all dots; dots of a cohort keep their number and their noise while they grow older */
    lay() {
      const { N, U, x, y, ox, oy, ref } = this, k = this.z * U, phi = this.t % 1, D = radius(k) * 2.36, cnt = a => (a < 0 ? this.nb / Math.max(phi, 0.03) : N[a]) / U; let i = 0; this.col.length = 0;
      for (let a = -1; a < COLS - 1; a++) {
        const newborn = a < 0, width = newborn ? phi : 1, n = Math.min(CAP, Math.round(newborn ? this.nb / U : N[a] / U)), nn = cnt(a), nl = a < 0 ? nn : (cnt(a - 1 < 0 && phi < 0.03 ? a : a - 1) + nn) / 2, nr = a < COLS - 2 ? (cnt(a + 1) + nn) / 2 : nn, from = newborn ? 0 : a + phi, id = (this.gen - a + 500) * 97; this.col.push(i);
        for (let j = 0; j < n && i < 30000; j++, i++) { const f = (j & 1 ? 0.75 : 0.25) + (rnd(id + j) - 0.5) * 0.4, q = (a + 1) * CAP + j; ref[i] = q; x[i] = (from + f * width) * per + ox[q]; y[i] = ((j + 0.5) / n - 0.5) * k * lerp(nl, nr, f) + (rnd(id + j * 3) - 0.5) * k * 0.7 + oy[q]; }
      }
      this.col.push(i); this.M = i; this.push.run(x, y, i, D, 0.26, (j, dx, dy) => { const q = ref[j]; ox[q] = (ox[q] + dx) * 0.97; oy[q] = (oy[q] + dy) * 0.97; });
    }
    advance(years) { while (years > 1e-9 && this.t < MAXYEARS) { const s = Math.min(years, 0.02, Math.floor(this.t + 1e-9) + 1 - this.t); this.tick(s); years -= s; } }
    tick(s) {
      const { N, mx, rates } = this, P = this.P, die = (rates.d / 1000) * P * s, mig = ((this.growth ? rates.m : rates.d - rates.b) / 1000) * P * s, w = Float64Array.from(N, (n, a) => n * mx[Math.min(100, a)]), W = sum(w);
      const prof = mig > 0 ? shareIn : shareOut; this.dieW = w; for (let a = 0; a < COLS; a++) N[a] = Math.max(0, N[a] - (w[a] / W) * die + (prof[Math.min(a, 100)] || 0) * (a > 100 ? 0 : mig));
      this.nb += (rates.b / 1000) * P * s; this.due.d += die / this.U; this.due.m += Math.abs(mig) / this.U; this.t += s;
      if (Math.abs(this.t - Math.round(this.t)) < 1e-6) {                                                               // 31 December: everybody moves up one column
        this.t = Math.round(this.t); N[COLS - 2] += N[COLS - 1]; N.copyWithin(1, 0, COLS - 1); N[0] = this.nb; this.nb = 0; this.gen++; for (const o of [this.ox, this.oy]) { o.copyWithin(CAP, 0, (COLS - 1) * CAP); o.fill(0, 0, CAP); }
      }
    }
    /** one dot for every full unit of people who died or moved since the last frame */
    spawn(now) {
      const phi = this.t % 1; for (const kind of ['d', 'm']) for (; this.due[kind] >= 1; this.due[kind]--) { const m = kind === 'm', a = drawer(m ? (this.rates.m > 0 ? shareIn : shareOut) : this.dieW)(rnd(this.seed++ * 3)); if (this.out.length < 700) this.out.push({ a, t0: now, kind: m ? (this.rates.m > 0 ? COME : GO) : DEATH, u: rnd(this.seed * 5) - 0.5, x: (a + phi + rnd(this.seed)) * per }); }
      this.out = this.out.filter(o => now - o.t0 < 1500);
    }
    draw(g, alpha) {
      const { x, y, col } = this, k = this.z * this.U, rad = radius(k), phi = this.t % 1, sw = ease.out(alpha), m = [], gate = Math.max(this.mid - this.room * 0.62 - 20, this.under || 0); for (let a = -1; a < COLS + 1; a++) m.push(this.middle(a));   // gate: where movers come from and go to, under the two rows
      const yy = (px, d) => { const f = clamp(px / per, 0, 102), i = f | 0; return lerp(m[i + 1], m[i + 2], f - i) + d * sw; };
      g.save(); g.globalAlpha = clamp(alpha * 3);
      for (let a = -1; a < COLS - 1; a++) { pen(g, rad); for (let i = col[a + 1]; i < col[a + 2]; i++) { const p = phase(ref97(this.gen - a, i - col[a + 1])); put(g, X0 + Math.max(rad, x[i]) + S1[p], yy(x[i], y[i]) + S2[p]); } g.strokeStyle = theme.age(Math.max(0, a + phi)); g.stroke(); }
      if (this.t > 0) { const e = i => [X0 + (i + 0.5) * per, 0]; for (const s of [-1, 1]) curve(g, 100, i => { const [px] = e(i); return [px, yy(px - X0, (s * this.N0[i] * this.z) / 2)]; }, theme.a('ink', 0.55), 1.4); }
      for (const o of this.out) { const q = clamp((ctx.now - o.t0) / 1500), n = this.N[Math.min(o.a, 101)] * this.z, y0 = yy(o.x, o.u * n * 0.8), e = ease.inOut(clamp(q * 1.3)); g.globalAlpha = o.kind === COME ? clamp(q * 5) : 1 - clamp((q - 0.7) / 0.3); dot(g, X0 + o.x, o.kind === DEATH ? lerp(y0, base - rad - 4, e) : o.kind === COME ? lerp(gate, y0, e) : lerp(y0, gate, e), rad * 1.3, theme.age(o.a), theme.ground, 1); }
      g.restore();
    }
  }
  const ref97 = (id, j) => (id + 500) * 97 + j;

  const yearly = x => fmt.int(x < 1000 ? x : Math.round(x / 1000) * 1000);
  // what one year brings and takes, as two rows of dots: equal rows, level population
  function balance(g, a) {
    const { rates, U } = sim, P = sim.P, n = q => Math.abs(q / 1000) * P / U, high = Math.max(Math.abs(rates.b) + Math.max(0, rates.m), rates.d - Math.min(0, rates.m)) > 24 ? 3 : 2, x0 = X0 + (ctx.phone ? 30 : 42), S = ctx.phone ? 13 : 16, y1 = b.y + (ctx.phone ? 62 : big ? 104 : 92);
    const into = [[0, n(rates.b)], ...(rates.m > 0 ? [[1, n(rates.m)]] : [])], out = [[2, n(rates.d)], ...(rates.m < 0 ? [[3, n(rates.m)]] : [])], len = l => sum(l.map(q => q[1])), most = Math.max(len(into), len(out)), D = Math.min(rh * 2.6, (b.r - x0 - 4) * high / (most + 3)), H = high * D, gap = ctx.phone ? 7 : 12;
    sim.under = y1 + 2 * H + gap + 8; if (!sim.tops || sim.topsAt !== sim.gen) { const q = (w, m = 400) => { const f = drawer(w); return Array.from({ length: m }, (_, i) => f((i + 0.5) / m)); }; sim.tops = [null, q(shareIn), q(Array.from(sim.N, (x, i) => x * sim.mx[Math.min(100, i)])), q(shareOut)]; sim.topsAt = sim.gen; }
    const gr = sim.growth, lvl = gr === 0, tot = [into, out].map(r => Math.round(len(r))); if (lvl) tot.fill(Math.round((len(into) + len(out)) / 2)); else if (tot[0] === tot[1]) tot[gr > 0 ? 0 : 1]++;   // two halves of a dot must not decide what the rows say
    const ends = [into, out].map((row, l) => {
      const y = y1 + l * (H + gap); show(g, l ? 'out' : 'in', X0, y + H / 2 + S * 0.35, a, { size: S + 1, weight: 700 }); let i = 0;
      row.forEach(([w, c], p) => { const from = i, to = p === row.length - 1 ? tot[l] : Math.min(tot[l], Math.round(c)); for (; i < to; i++) { const age = sim.tops[w] ? sim.tops[w][Math.min(399, Math.floor(((i - from + 0.5) / (to - from)) * 400))] : 0; g.globalAlpha = a; dot(g, x0 + (i / high | 0) * D + D / 2, y + (i % high) * D + D / 2, D * 0.45, theme.age(age)); } }); g.globalAlpha = 1; return x0 + Math.ceil(tot[l] / high) * D;
    });
    const short = gr < 0 ? 0 : 1, x1 = Math.min(...ends), x2 = Math.max(...ends), y = y1 + short * (H + gap), room = b.r - x2;
    if (!lvl && x2 - x1 > 1) { g.save(); g.globalAlpha = a; g.strokeStyle = theme.ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x1 + 3, y + 1); g.lineTo(x2, y + 1); g.lineTo(x2, y + H - 1); g.lineTo(x1 + 3, y + H - 1); g.stroke(); g.restore(); }
    const n1 = Math.abs(gr / 1000) * P, str = lvl ? 'Level.' : `${yearly(n1)} ${gr < 0 ? 'fewer' : 'more'}`, ex = lvl || (room > widths(g, str, S + 1) + 24 && n1 >= 0.5) ? x2 + 14 : null;
    if (ex) { show(g, str, Math.min(ex, b.r - 60), (lvl ? y1 + H + gap / 2 : y + H / 2) + S * 0.4, a, { size: lvl ? S + 6 : S + 1, weight: 700, color: theme.ink }); if (lvl && sim.answer && sim.t === 0 && room > 330) show(g, sim.answer, x2 + 92, y1 + H + gap / 2 + S * 0.4, a, { size: S, color: theme.ink2, weight: 600 }); }
  }
  function head(g, a) {
    const tight = b.w < 330, y = b.y + (ctx.phone ? 18 : big ? 40 : 30), F = tight ? b.w / 14.5 : ctx.phone ? 25 : big ? 52 * Math.min(1, b.w / 780) : 38, s = tight ? 12.5 : ctx.phone ? 13 : 16, yr = Math.floor(sim.year + sim.t + 1e-6), gr = sim.growth, dbl = gr ? (Math.log(2) / Math.log(1 + Math.abs(gr) / 1000)) : 0, half = gr < 0 ? Math.log(2) / -Math.log(1 + gr / 1000) : dbl;
    const xs = b.w < 290 ? [0, 0.235, 0.475, 0.755] : tight ? [0, 0.2, 0.458, 0.84] : ctx.phone ? [0, 0.195, 0.47, 0.84] : big ? [0, 0.21, 0.6, 0.86] : [0, 0.2, 0.54, 0.85];
    const wide = widths(g, sim.name, s) > b.w * xs[1] - s / 2; if (wide && !(sim.t > 0)) show(g, sim.name, X0, y + (big ? 44 : 32), a, { size: s, color: theme.ink2, weight: 600 }); // a long name takes a line of its own
    const pace = `${gr > 0 ? 'doubles' : 'halves'} in ${fmt.int(half)} years`, below = b.w < 290 && gr && half < 1000; // on the narrowest phones the pace takes the line below, beside a short name
    if (below && (sim.t > 0 || !wide || widths(g, sim.name, s) < b.w * xs[2] - 8)) show(g, pace, X0 + b.w * xs[2], y + 32, a, { size: s, color: theme.ink2, weight: 600 });
    const col = [[String(yr), sim.t > 0 ? 'simulated' : wide ? '' : sim.name], [b.w < 600 ? fmt.big(sim.P, 4).replace(' million', 'm').replace(' billion', 'bn') : fmt.big(sim.P, 4), 'people'], [(gr ? fmt.signed(gr / 10, 2) : '0') + '%', !gr ? 'a year: level' : below ? 'a year' : half >= 1000 && (ctx.phone || widths(g, pace, s) > b.w * (xs[3] - xs[2]) - 10) ? 'nearly level' : pace], [fmt.num(median([...sim.N]) + 0, 0), 'median age']];
    col.forEach(([n, c], i) => { const F2 = i && !ctx.phone ? F * 0.7 : i ? F * 0.8 : F * (ctx.phone ? 0.8 : 1); show(g, n, X0 + b.w * xs[i] - 2, y, a, { size: F2, weight: 800, face: 'display' }); show(g, c, X0 + b.w * xs[i], y + (big ? 25 : 17), a, { size: s, color: theme.ink2, weight: 600 }); });
    show(g, `${fmt.int(sim.U)} ${sim.U === 1 ? 'person' : 'people'}`, X0 + 12, base - 12, a, { size: ctx.phone ? 13 : 15, color: theme.ink2, halo: theme.ground }); dot(g, X0 + 4, base - 16.5, a * radius(sim.z * sim.U), theme.a('ink', 0.75));
  }

  // ---------------------------------------------------------------- controls
  await ctx.pause();
  const box = ctx.controls(); let running = false; const say = ctx.$('.result');
  const make = async id => {
    if (id === 'DEU') { const P = (Ger.start + Ger.end) / 2000; return new Sim({ id, name: 'Germany', year: 2025, N: Ger.ages.start, mx: Ger.ages.deaths.map((x, a) => x / Ger.ages.start[a]), rates: { b: Ger.births / P, d: Ger.deaths / P, m: (Ger.arrivals - Ger.departures) / P } }); }
    const c = await data.country(id), r = k => { let t = 0; for (let y = FROM; y <= TO; y++) t += c.at(k, y) / 10; return t; }; return new Sim({ id, name: c.name, year: 2024, N: c.pop1(2024), mx: c.mx(2023), rates: { b: r('cbr'), d: r('cdr'), m: r('cnmr') } });
  };
  const per1000 = x => fmt.num(x, 1), knob = {};
  const set = (k, x) => { sim.rates[k] = x; verdict(); };
  ui.country(box, { label: 'Country', value: 'DEU', about: 'deaths', on: async (id, mine) => { const s = await make(id); await slowly(s.fitting()); if (!mine()) return; sim = s; run(false); knobs(); verdict(); ctx.invalidate(); } });
  knob.b = ui.range(box, { label: 'Births per 1,000 people', min: 0, max: 50, step: 0.1, format: per1000, on: x => set('b', x) });
  knob.d = ui.range(box, { label: 'Deaths per 1,000 people', min: 0, max: 30, step: 0.1, format: per1000, on: x => set('d', x) });
  knob.m = ui.range(box, { label: 'Arrivals minus departures', min: -20, max: 30, step: 0.1, format: x => fmt.signed(x, 1), on: x => set('m', x) });
  const row = ui.row(box), go = ui.button(row, { label: 'Let the years run', icon: 'play', kind: 'accent', on: () => run(!running) }); ui.button(row, { label: 'Start again', icon: 'again', kind: 'quiet', on: () => { run(false); sim.rates = { ...sim.was }; sim.reset(); knobs(); verdict(); } });
  const knobs = () => { const { b, d, m } = sim.was; knob.b.bounds(0, Math.max(50, Math.ceil(b))); knob.d.bounds(0, Math.max(30, Math.ceil(d))); knob.m.bounds(Math.min(-20, Math.floor(m)), Math.max(30, Math.ceil(m))); for (const k in knob) knob[k].set(sim.rates[k]); knob.m.el.hidden = sim.id === 'WLD'; };
  function run(on) { say.setAttribute('aria-live', on ? 'off' : 'polite'); if (running && !on) verdict(); running = on; if (on && sim.t >= MAXYEARS) sim.reset(); go.text(on ? 'Pause' : 'Let the years run', on ? 'pause' : 'play'); ctx.invalidate(); }
  /** the task has three answers, one for each slider */
  function verdict() {
    const { rates, was } = sim, moved = Object.keys(was).filter(k => Math.abs(rates[k] - was[k]) > 0.051), gr = sim.growth, n = Math.abs(gr / 1000) * sim.P, name = data.withThe(sim.name), s = /countries$/.test(name) ? '' : 's'; sim.answer = '';
    if (!gr && moved.length === 1 && sim.id === 'DEU' && sim.t === 0) {
      const k = moved[0]; sim.answer = k === 'm' ? `${yearly(Ger.deaths - Ger.births)} more arrivals than departures` : k === 'b' ? `${yearly(Ger.deaths - 235000)} births` : `${yearly(Ger.births + 235000)} deaths`;
      say.textContent = k === 'm' ? `Level: it takes ${yearly(Ger.deaths - Ger.births)} more arrivals than departures. In 2025 there were 235,000.` : k === 'b' ? `Level: it takes ${yearly(Ger.deaths - 235000)} births. In 2025 there were 654,000.` : `Level: deaths would have to fall to ${yearly(Ger.births + 235000)}. In 2025 there were 1,007,000.`;
    } else say.textContent = !gr ? `${data.capital(name)} ${s ? 'is' : 'are'} level: as many come in as go out.` : `${data.capital(name)} ${gr > 0 ? 'gain' : 'lose'}${s} ${n < 0.5 ? 'less than one person' : n < 1.5 ? 'one person' : `${yearly(n)} people`} a year at these rates.`;
  }
  geometry(); sim = await make('DEU'); // (the kit calls resize() next)
  knobs(); verdict();
  ctx.tick(dt => { if (!running || ctx.step !== 6) return false; const y = Math.floor(sim.t); sim.advance((dt / 1000) * 3); sim.spawn(ctx.now); if (sim.t >= MAXYEARS) run(false); else if (sim.growth && Math.floor(sim.t) !== y) verdict(); return true; });

  // ---------------------------------------------------------------- hover
  let hover = null;
  ctx.onPointer({
    move(p) {
      hover = null; if (v.field > 0.9 && v.fall < 0.1) { let best = 14; for (const c of lands) { const d = Math.hypot(c.x - p.x, c.y - p.y) - c.R; if (d < best && (d < 0 ? (best = Math.min(best, d - 100 / c.R)) : true)) { best = Math.min(best, d); hover = c; } } }
      if (hover) return ctx.tip.show(hover.x, hover.y - hover.R, `<b>${hover.name}</b><br>${fmt.num(hover.b, 1)} births, ${fmt.num(hover.d, 1)} deaths<br>${fmt.signed(hover.m, 1)} by moving<br>${fmt.signed(hover.n + hover.m, 1)} a year per 1,000`);
      const a = Math.floor((p.x - X0) / per), i = ctx.step; if (i <= 1 && v.year >= 1 && a >= 0 && a <= 100 && Math.abs(p.y - mid0 - mid(a)) < (G.real[a] * kap) / 2 + 6 && (a > 0 || i === 1)) return ctx.tip.show(p.x, p.y, a ? `Born in ${2025 - a}${a > 99 ? ' or before' : ''}<br><b>${fmt.int(Ger.ages.start[a - 1])}</b> on 1 January 2025` : `Born in 2025<br><b>${fmt.int(Ger.births)}</b>`);
      ctx.tip.hide();
    }, tap(p) { this.move(p); }, leave() { hover = null; ctx.tip.hide(); },
  });

  // ---------------------------------------------------------------- steps
  const at = i => ({ turn: 1, lift: 1, year: 1, stock: +(i <= 1), b: +(i >= 1), d: +(i >= 1), ar: +(i >= 2), de: +(i >= 2), border: +(i === 2), up: +(i === 3 || i === 4), acc: +(i >= 3), pale: +(i >= 3), sums: +(i === 3), col: +(i >= 4), field: +(i === 4 || i === 5), fall: +(i >= 5), burst: +(i >= 5), strip: +(i <= 2 || i >= 5), earth: +(i === 6), play: +(i === 6) });
  const PLAY = [                                                                                                        // how each step is entered from the one before: [value, duration, delay]
    [['turn', 1000, 700], ['lift', 1700, 1750, 'linear'], ['stock', 500, 1500], ['year', 2400, 4300, 'linear']],
    [['stock', 300, 0], ['b', 1700, 150, 'linear'], ['d', 2600, 1700, 'linear']],
    [['stock', 400, 0], ['border', 700, 100], ['ar', 2300, 600, 'linear'], ['de', 2300, 2600, 'linear']],
    [['border', 400, 0], ['strip', 400, 0], ['up', 900, 0], ['acc', 1500, 300, 'linear'], ['pale', 1100, 2000, 'linear'], ['sums', 700, 3100]],
    [['sums', 300, 0], ['col', 1700, 0, 'linear'], ['up', 100, 1700], ['field', 1500, 1300, 'linear']],
    [['fall', 1000, 150], ['burst', 2500, 1300, 'linear'], ['strip', 600, 2600], ['field', 100, 3900]],
    [['earth', 700, 0, 'linear'], ['play', 900, 550, 'linear']],
  ];
  function step(i, prev) {
    if (i !== 6 && running) run(false); hover = null; ctx.tip.hide();
    if (prev === i + 1) v.to(at(i), { dur: 800 });
    else {
      if (prev !== i - 1 || i === 0) v.set(i ? at(i - 1) : { ...at(0), turn: 0, lift: 0, year: 0, stock: 0 });
      const to = at(i); for (const [k, dur, delay, e] of PLAY[i]) { v.to({ [k]: to[k] }, { dur, delay, ease: e }); delete to[k]; } v.to(to, { dur: 500 });
    }
    describe(i);
  }
  /** for a screen reader; again when the window has changed, because in a small picture a dot stands for more people */
  const describe = i => ctx.describe([`Everybody in Germany as a band of dots, one for ${fmt.int(G.U)} people, from the youngest on the left to the oldest on the right. It is widest at the people born in 1964.`, 'Births join the band at its left end, 654,241 of them. Deaths leave it at all ages, mostly at the right end, 1,006,588 of them.', 'Above the band runs the border. 1,479,944 arrivals lie above it, 1,244,944 departures below it, most of them young adults.', 'The four heaps as an account: 83,577,140 plus 654,241 minus 1,006,588 plus 1,479,944 minus 1,244,944 is 83,459,793. The office has 7,324 more.',
    'Countries as dots: births minus deaths across, arrivals minus departures up. Nigeria far right, Qatar high up, Ukraine at the bottom left.', `All people on Earth as a band of dots, one for ${million(E.U)} people, thick at the young end. Single births and deaths appear at true speed.`, 'A band of dots for one country and two rows of dots: who comes in during a year and who goes out.'][i]);

  ctx.numbers(() => {
    const i = ctx.step, k = fmt.int, n1 = x => fmt.signed(x, 1);
    if (i === 4) return { caption: `Per 1,000 people and year, average of ${FROM} to ${TO}, UN estimates`, head: ['Country', 'Births', 'Deaths', 'Net migration', 'Growth'], rows: [...lands].sort((p, q) => p.name.localeCompare(q.name)).map(p => [p.name, fmt.num(p.b, 1), fmt.num(p.d, 1), n1(p.m), n1(p.n + p.m)]) };
    if (i === 5) return { caption: 'The world in 2026, UN projection', head: ['', 'In the year', 'Per second'], rows: [['Births', k(world.at('births', 2026)), fmt.num(PACE.b, 2)], ['Deaths', k(world.at('deaths', 2026)), fmt.num(PACE.d, 2)], ['People on 1 January', k(world.at('pop1', 2026)), '']] };
    if (i === 6) return { caption: `${sim.name}, ${Math.floor(sim.year + sim.t)}, at your rates`, head: ['Age', 'People at the start', 'People now'], rows: Array.from({ length: 21 }, (_, a) => [a < 20 ? `${a * 5} to ${a * 5 + 4}` : '100 and over', k(sum(sim.N0.slice(a * 5, a < 20 ? a * 5 + 5 : COLS))), k(sum(sim.N.slice(a * 5, a < 20 ? a * 5 + 5 : COLS)))]) };
    const A = Ger.ages; return { caption: 'Germany in 2025, people and events by age', head: ['Age', 'People on 1 January', 'Deaths', 'Arrivals', 'Departures'], rows: [...Array.from({ length: 21 }, (_, a) => [a < 20 ? `${a * 5} to ${a * 5 + 4}` : '100 and over', ...['start', 'deaths', 'arrivals', 'departures'].map(q => k(sum(A[q].slice(a * 5, a < 20 ? a * 5 + 5 : 101))))]), ['All', k(Ger.start), k(Ger.deaths), k(Ger.arrivals), k(Ger.departures)]] };
  });

  return {
    step, resize, you() { ctx.invalidate(); },
    frame(dt, now) {
      const { g, W, H } = ctx, t = ctx.still ? 0 : now / 1000, live = v.col < 1 || (v.burst > 0 && v.earth < 1) || v.play > 0, breath = ctx.phone ? 0.6 : 1; g.clearRect(0, 0, W, H);
      for (let i = 0; i < 64; i++) { S1[i] = Math.sin(t * 0.8 + (i / 64) * TAU) * 1.1 * breath; S2[i] = Math.cos(t * 0.65 + (i / 64) * TAU * 3) * 1.2 * breath; }
      if (v.col < 1) { river(g); events(g); account(g); }
      countries(g, hover); earth(g); strip(g); if (v.col <= 0) labels(g); counters(g);
      if (v.play > 0.01 && sim) { if (running) sim.settle = 0; if (sim.settle++ < 60) { sim.scale(ctx.still ? 1 : 1 - Math.exp(-dt / 250)); sim.lay(); } sim.draw(g, v.play); const a = clamp(v.play * 3 - 2); balance(g, a); head(g, a); }
      return !ctx.still && live;
    },
  };
}
