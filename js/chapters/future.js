// Chapter 18: projections. First a machine: the pyramid of Canada in dots, five years of age to a layer. One turn moves it five years on, in three moves
// that go in three directions: the layers climb and leave their dead behind (up), newcomers dock at the sides (in), children rain from their mothers
// into the empty layer at the bottom (down). Then the sum of all machines, 200 runs with random rates, the UN's old projections, and a machine to play with.
// Filled dots were born before START, rings after it. The machine counts people on 1 January; totals that are quoted are the UN's for 1 July.

import { pause, clamp, lerp, ease, smooth, sum, range, linear, fmt, h, text, font, line, dot, curve, data, demog, TODAY } from '../kit/index.js';

const START = 2025, END = 2100, TURNS = 15, SEXES = [['m', -1], ['f', 1]], RUNS = 200;
const MISS = [[0, 3], [5, 4.8], [30, 17]];            // years ahead and average error in per cent of a projection for a single country (National Research Council 2000)
const NAMED = { IRN: 'Iran', BGD: 'Bangladesh', NGA: 'Nigeria', CHN: 'China', DEU: 'Germany', IND: 'India', ESP: 'Spain' };

const bn = (v, d = 1) => fmt.num(v / 1e9, d), nice = x => { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
/** the UN's rates for every year from START to END in the form demog.project1 takes; like the UN, it lets migrants arrive at the end of the year */
const ratesOf = async c => { const R = []; for (let y = START; y <= END; y++) { await pause(); R.push({ ...c.rates(y), early: 0 }); } return R; };
const startOf = c => ({ f: c.pop1(START, 'f'), m: c.pop1(START, 'm') });

/** Turns of five years, in persons: how many of each layer begin, come and die. Entry i is the layer that ends up in row i; entry 0 are the children born during the turn */
async function turnsOf(c) {
  const R = await ratesOf(c); await pause(); const P = demog.projectYears(startOf(c), START, 5 * TURNS, y => R[y - START]);
  return range(0, TURNS).map(t => {
    const a = 5 * t, T = { from: P[a].total, births: 0, mothers: new Float64Array(21) };
    for (let i = a; i < a + 5; i++) { T.births += P[i + 1].births; R[i].asfr.forEach((f, x) => (T.mothers[Math.min(20, Math.floor(x / 5))] += (f * (P[i].f[x] + P[i + 1].f[x])) / 2)); }
    for (const [s] of SEXES) {
      const layer = (p, k) => (k > 20 ? 0 : k === 20 ? p[s][100] : sum(p[s].slice(5 * k, 5 * k + 5))), srb = R[a].srb;
      T[s] = range(0, 22).map(i => {
        const start = i ? layer(P[a], i - 1) : (T.births * (s === 'f' ? 100 : srb)) / (100 + srb), end = layer(P[a + 5], i); let come = 0;
        for (let y = 0; y < 5; y++) for (let j = 0; j < 5; j++) come += R[a + y][s === 'f' ? 'migF' : 'migM'][5 * i - 4 + j + y] || 0;
        return { start, end, come, dead: start + come - end };
      });
    }
    T.come = sum(SEXES.flatMap(([s]) => T[s].map(q => q.come))); T.dead = T.from + T.births + T.come - P[a + 5].total; T.to = P[a + 5].total; return T;
  });
}
/** The same in dots of `per` people. Rounding is carried on from layer to layer, so that sums are right and no layer is off by more than a dot */
function inDots(turns, per) {
  const carry = () => { let r = 0; return v => { const x = v / per + r, n = Math.round(x); r = x - n; return n; }; }, r = demog.rng(7); let now = null;
  return turns.map(t => {
    const D = {}, next = {};
    for (const [s] of SEXES) {
      const a = carry(), b = carry(), c = carry(); next[s] = [];
      D[s] = t[s].map((q, i) => { const n = i && now ? now[s][i - 1] : a(q.start), come = b(q.come), d = Math.max(0, c(q.dead)), dead = q.end ? clamp(d + Math.trunc(n + come - d - q.end / per), 0, n) : n; next[s][i] = n + come - dead; return { n, come, dead }; });
    }
    // each child starts from the layer of its mother, as many from each layer as the rates say, in random order; boys and girls take turns
    const K = D.m[0].n + D.f[0].n, all = sum(t.mothers), order = range(0, K).map(i => [r(), i]).sort((p, q) => p[0] - q[0]), place = { m: 0, f: 0 }; let k = 0, below = 0;
    const mum = range(0, K).map(i => { while (below + t.mothers[k] < ((i + 0.5) / K) * all) below += t.mothers[k++]; return k; });
    D.kids = order.map(([, i], o) => { const s = (o % 2 && place.f < D.f[0].n) || place.m >= D.m[0].n ? 'f' : 'm'; return { row: mum[i], j: Math.floor(r() * D.f[mum[i]].n * 0.9), dir: s === 'f' ? 1 : -1, to: place[s]++, t: o / K }; });
    now = next; return D;
  });
}

/** The world RUNS times, each time with its own luck: births per woman and life expectancy wander inside the UN's 95% ranges, and people survive and give
 *  birth as in demog.project1, written out in one loop because it runs 15,000 times. A run that is high tends to stay high (phi) */
async function luck(c, I) {
  const r = demog.rng(10), n = 101, years = END - START, R = (await ratesOf(c)).slice(0, years), at = (k, b, y) => bound(I, 0, k, b, y);
  // survival by age for the UN's rates, and how much it changes for one more year of life expectancy; the change is worked out for four years and blended between them
  const life = (mx, s) => demog.lifeTable(mx, { sex: s }), S = lt => Float64Array.from({ length: n + 1 }, (_, x) => (x ? (x < n - 1 ? lt.Lx[x] / lt.Lx[x - 1] : lt.Tx[n - 1] / lt.Tx[n - 2]) : lt.Lx[0])); // [0] = newborns, [n] = 100 and over
  const table = []; for (const [s] of SEXES) { await pause(); const mx = i => R[i][s === 'f' ? 'mxF' : 'mxM'], plain = R.map((_, i) => S(life(mx(i), s))), more = []; await pause(); for (const i of [0, 25, 50, 74]) { more.push(S(life(demog.mortalityForE0(mx(i), life(mx(i), s).e0 + 2, s), s)).map((v, x) => (v - plain[i][x]) / 2)); await pause(); }
    table.push(plain.map((p, i) => { const k = Math.min(i / 25, 2.999), j = Math.floor(k); return { p, d: p.map((_, x) => lerp(more[j][x], more[j + 1][x], k - j)) }; })); }
  const out = [], once = () => {
    let zf = demog.normal(r), zl = demog.normal(r), pop = SEXES.map(([s]) => Float64Array.from(c.pop1(START, s))), kids, years0; const total = [sum(pop[0]) + sum(pop[1])];
    for (let i = 0; i < years; i++) {
      const y = START + i, T = c.at('tfr', y), E = c.at('e0', y), q = R[i]; if (i) { zf = 0.98 * zf + Math.sqrt(1 - 0.98 ** 2) * demog.normal(r); zl = 0.99 * zl + Math.sqrt(1 - 0.99 ** 2) * demog.normal(r); }
      kids = T + (zf / 1.96) * (zf > 0 ? at('tfr', 3, y) - T : T - at('tfr', 0, y)); const more = (zl / 1.96) * (zl > 0 ? at('e0', 3, y) - E : E - at('e0', 0, y)); years0 = E + more;
      const next = pop.map((p, s) => { const o = new Float64Array(n), { p: a, d } = table[s][i]; for (let x = 1; x < n; x++) o[x] = p[x - 1] * (a[x] + more * d[x]); return o; }); let births = 0;
      for (let x = 10; x < 55; x++) births += ((q.asfr[x] * kids) / T) * (pop[1][x] + next[1][x]) / 2;
      next.forEach((o, s) => { const { p: a, d } = table[s][i], g = s ? q.migF : q.migM; o[n - 1] = (pop[s][n - 2] + pop[s][n - 1]) * (a[n - 1] + more * d[n - 1]); o[0] = ((births * (s ? 100 : q.srb)) / (100 + q.srb)) * (a[0] + more * d[0]); for (let x = 0; x < n; x++) o[x] += g[x]; });
      pop = next; total.push(sum(pop[0]) + sum(pop[1]));
    }
    return { total, kids, life: years0, med: demog.medianAge(pop[0].map((v, x) => v + pop[1][x])) };
  };
  for (let i = 0; i < RUNS; i++) { out.push(once()); await pause(); } return out;
}
/** The machine for one country with three levers. kids: children per woman more than the UN has, phased in over ten years; life: years of life expectancy
 *  more in 2100, growing in a straight line; come: net arrivals more in every year, half of them women, at the ages at which people usually move */
const GAINS = [-10, -5, 0, 5, 10, 15, 20, 25], PULL = Array.from(demog.rogersCastro(101), v => v / 2);
async function machineOf(c) {
  const R = await ratesOf(c), start = startOf(c), life = (mx, s) => demog.lifeTable(mx, { sex: s }), mx = (i, s) => R[i][s === 'f' ? 'mxF' : 'mxM'];
  // moving 150 sets of death rates to a new life expectancy is slow, so the change is worked out for four years and eight gains and blended between them
  const bend = []; for (const [s] of SEXES) { const four = []; for (const i of [0, 25, 50, 75]) { await pause(); const e = life(mx(i, s), s).e0; four.push(GAINS.map(g => Array.from(demog.mortalityForE0(mx(i, s), e + g, s), (v, x) => Math.log(v / mx(i, s)[x]) || 0))); } bend.push(four); }
  await pause();
  const plain = R.map((_, i) => SEXES.map(([s]) => life(mx(i, s), s)));
  const tables = gain => !gain ? plain : R.map((_, i) => SEXES.map(([s], q) => { const g = (gain * i) / 75, j = clamp(Math.floor(g / 5) + 2, 0, GAINS.length - 2), k = (g - GAINS[j]) / 5, n = Math.min(2, Math.floor(i / 25)), u = i / 25 - n, [a, b] = [bend[q][n], bend[q][n + 1]];
    return life(Array.from(mx(i, s), (v, x) => v * Math.exp(lerp(lerp(a[j][x], a[j + 1][x], k), lerp(b[j][x], b[j + 1][x], k), u))), s); }));
  return ({ kids = 0, life = 0, come = 0 }) => { const L = tables(life); return demog.projectYears(start, START, END - START, y => { const i = y - START, r = R[i], T = c.at('tfr', y), f = kids ? 1 + (kids * ramp(y)) / T : 1, more = g => (come ? Array.from(g, (v, x) => v + come * PULL[x]) : g);
    return { ltM: L[i][0], ltF: L[i][1], asfr: kids ? Array.from(r.asfr, v => v * f) : r.asfr, srb: r.srb, migF: more(r.migF), migM: more(r.migM), early: 0 }; }); };
}
/** people aged 65 and over for every 100 aged 20 to 64 */
const ratioOf = ({ f, m }) => { let old = 0, work = 0; for (let x = 20; x <= 100; x++) x >= 65 ? (old += f[x] + m[x]) : (work += f[x] + m[x]); return work ? (100 * old) / work : Infinity; };
const ramp = y => clamp((y - START + 1) / 10);
/** the setting of one lever that ends with `goal` people, by the secant method; null if it lies outside [lo, hi] */
async function priceOf(run, key, goal, first, lo, hi) {
  const off = v => run({ [key]: v }).at(-1).total - goal; let a = 0, b = first, fa = off(a), fb = off(b); await pause();
  for (let i = 0; i < 8 && Math.abs(fb) > goal * 1e-4; i++) { const n = clamp(b - (fb * (b - a)) / (fb - fa || 1), lo, hi); if (n === b) break; a = b; fa = fb; b = n; fb = off(b); await pause(); }
  return Math.abs(fb) < goal * 2e-3 ? b : null;
}
/** one of the UN's published bounds (b: 0 = lower 95%, 1 = lower 80%, 2 = upper 80%, 3 = upper 95%) for place number i, straight between the years it is given for */
function bound(I, i, key, b, y) {
  const Y = I.years, n = Y.length; let k = 0; while (k < n - 2 && Y[k + 1] <= y) k++; const a = key === 'pop' ? I.pop[i] : I[key], o = (key === 'pop' ? b : i * 4 + b) * n + k;
  return a ? lerp(a[o], a[o + 1], clamp((y - Y[k]) / (Y[k + 1] - Y[k]))) : NaN;
}

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1, first = ctx.home; // the country that stands in the machine of the last step to begin with
  const [can, w, I, OLD] = await Promise.all([data.country('CAN'), data.country('WLD'), data.load('un-intervals'), data.load('unpast'), data.country(first)]);
  const turns = await turnsOf(can), runs = await luck(w, I), W = y => w.at('pop', y), PEAK = range(START, END).reduce((a, y) => (W(y) > W(a) ? y : a), START);
  const one = turns[0]; for (const [k, x] of [['born', one.births], ['dead', one.dead], ['come', one.come]]) ctx.out(k, fmt.big(x));

  const v = ctx.values({ shrink: 0, wave: 0, stack: 1, fan: 0, grow: 0, past: 0, run: 0, wide: 0, land: 0, play: 0, draw: 0, top: 1, xa: 1947, xb: 2103, ya: 0, yb: 11, pct: 0 });
  const big = ctx.add('div', { class: 'big', 'aria-hidden': 'true' }), num = big.appendChild(document.createElement('span')), sub = big.appendChild(document.createElement('small')), ratio = big.appendChild(h('div', { class: 'ratio', hidden: true })), num2 = ratio.appendChild(document.createElement('span')), sub2 = ratio.appendChild(document.createElement('small'));
  const write = (n, s, a, b) => { if (n.textContent !== a) n.textContent = a; if (s.dataset.now !== b) s.innerHTML = s.dataset.now = b; }, say = (a, b) => write(num, sub, a, b);
  let since = 0, seen = false;                        // the clock of the turns; seen = the step was entered from below, so its end is shown
  const time = () => (seen || ctx.still ? 1e9 : since ? ctx.now - since : ctx.stepTime);

  // ---------------------------------------------------------------- where things stand
  let P, D, plot, col, own;
  function resize() {
    const b = ctx.box, ph = ctx.phone, k = ctx.compact, Q = k ? 2 : 3, most = Math.max(...turns.flatMap(t => SEXES.flatMap(([s]) => t[s].map(q => q.end))));
    // the machine: rows of five years, Q dots high, as many people to a dot as the width asks for; beside the text its three moves need room on the right
    const base = b.b - (k ? 22 : 30), row = (base - b.y - (k ? 16 : 24)) / 21, p = (row * 0.91) / Q, gut = ph ? 13 : 24, half = ph ? b.w / 2 - gut - 6 : k ? 200 : Math.min(330, b.w / 2 - 120), per = (k ? nice : step)((most * p) / (half * Q));
    // on a phone the number stands beside the top of the pyramid, which moves to the right as far as its rows there ask for
    const wing = Math.ceil(most / per / Q) * p, near = range(0, 21).filter(i => base - (i + 1) * row < b.y + 52 && base - i * row > b.y + 34), top = (Math.max(...turns.flatMap(t => near.map(i => t.m[i].end))) / per / Q + 1) * p;
    P = { cx: ph ? clamp(b.x + 110 + gut + top, b.cx, Math.max(b.cx, b.r - gut - wing)) : b.x + (k ? 264 : b.w < 700 ? Math.min(326, b.w / 2) : 390), gut, base, row, p, Q, per, r: p * 0.43, wing }; if (D?.per !== per) D = Object.assign(inDots(turns, per), { per }); ctx.out('dot', fmt.int(per));
    // the plane of years and billions, shared by the columns, the threads and the old projections; the columns stay so low that the word above the line in 2045 (9.55 billion) clears the headline, and so does the 12 billion of the threads
    const right = ph ? 54 : k ? 122 : 118; plot = { x: b.x + (ph ? 0 : 6), r: b.r - right, base: b.b - (k ? 24 : 36), y: b.y + (ph ? 64 : k ? 30 : 24) }; plot.w = plot.r - plot.x; plot.h = plot.base - plot.y;
    const dt = ph ? 10 : 5, unit = ph ? 1e8 : 5e7, pitch = Math.min(((plot.w * dt) / 156) / 3.15, (k ? plot.h / 11e9 : (plot.h - 102) / 9.55e9) * 3 * unit); col = { dt, unit, pitch, views: { all: { xa: 1947, xb: 2103, ya: 0, yb: ((plot.h / pitch) * 3 * unit) / 1e9 }, fan: { xa: 2016, xb: END, ya: 7.6, yb: 7.6 + Math.max(5.5, (4.4 * plot.h) / (plot.h - (ph ? 28 : 96))) }, past: { xa: 1955, xb: 2020.4, ya: 0, yb: 7 } } };
    columns(); ctx.out('unit', fmt.big(unit, 2)); ctx.out('runs', ph ? RUNS / 2 : RUNS); ctx.out('canada', unit > 5e7 ? 'half a dot' : 'a single dot'); v.set(col.views[view]);
    // the reader's machine: chart, pyramid and, where there is room, the three assumptions below
    const low = !k && b.h > 640, foot = b.b - (low ? 236 : ph ? 38 : k ? 44 : 60), head = b.y + (ph ? 72 : k ? 96 : 132), ptop = b.y + (ph ? 72 : 44), prow = (foot - ptop) / 21, pq = ph || prow < 17 ? 2 : 3, w3 = (b.w - 72) / 3;
    own = { head, x: b.x + (ph ? 0 : 6), r: b.x + b.w * (ph ? 0.55 : 0.57), y: head, base: foot + (ph && b.h < 280 ? 16 : 0), pyr: { cx: b.x + b.w * (ph ? 0.8 : 0.805), gut: ph ? 11 : 19, base: foot, row: prow, Q: pq, p: (prow * 0.91) / pq, r: ((prow * 0.91) / pq) * 0.43, half: b.w * (ph ? 0.2 : 0.195) - (ph ? 11 : 19) }, strips: low ? range(0, 3).map(i => ({ x: b.x + 6 + i * (w3 + 36), r: b.x + i * (w3 + 36) + w3 - 66, y: b.b - 104, base: b.b - 24 })) : [] };
    ctx.place(big, { left: b.x, top: b.y - (ph ? 2 : 0) }); headroom();
  }

  // ---------------------------------------------------------------- 1 the machine
  const at = (o, dir, j) => o.cx + dir * (o.gut + (Math.floor(j / o.Q) + 0.5) * o.p), up = (o, k, j) => o.base - k * o.row - (o.row - o.Q * o.p) / 2 - ((j % o.Q) + 0.5) * o.p;
  const put = (g, x, y, r) => { if (r > 0.15) { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); } };
  /** fills or strokes the path of a layer: filled for people born before START, a ring for people born after it */
  const ink = (g, color, ring, r) => { if (ring) { g.strokeStyle = color; g.lineWidth = Math.max(1, r * 0.36); g.stroke(); } else { g.fillStyle = color; g.fill(); } };
  const rim = r => r - Math.max(1, r * 0.36) / 2;     // radius of a ring that looks as large as a filled dot of radius r

  /** Turn t at moment q (0 to 1). In the first turn (calm) every move waits for the one before, later they overlap. rest = 1 keeps the dead in sight and the newcomers apart */
  function turn(g, t, q, calm, rest) {
    const T = D[t], o = P, r = o.r, ph = (a, b) => clamp((q - a) / (b - a)), U = calm ? ph(0, 0.3) : ph(0, 0.6), M = calm ? ph(0.35, 0.6) : ph(0.25, 0.8), B = calm ? ph(0.66, 1) : ph(0.4, 1);
    const wait = (u, s, spread) => clamp(u * (1 + spread) - s * spread), dim = calm ? 1 - 0.72 * smooth(ph(0.6, 0.68)) * smooth((1 - q) / 0.06) : 1, side = ctx.box.w * 0.5;
    for (const [s, dir] of SEXES) T[s].forEach(({ n, come, dead }, i) => {
      if (!i) return; const k = i - 1, e = ease.inOut(wait(U, (20 - k) / 20, 1.6)), color = theme.age(5 * (k + e) + 2.5), late = k < t, stay = n - dead + Math.min(0, come), rr = late ? rim(r) : r; if (k === 20 && !n) return;
      g.globalAlpha = s === 'f' && i >= 3 && i <= 9 ? 1 : dim; g.beginPath(); for (let j = 0; j < stay; j++) put(g, at(o, dir, j), up(o, k + e, j), rr); ink(g, color, late, r);
      // the dead stay in the row where they were, beyond everybody who now lives there
      const f = ease.out(wait(U, (20 - k) / 20, 1.6)), fade = calm ? 1 - 0.55 * f : 1 - f; if (dead && f > 0 && fade * rest > 0.02) {
        const free = Math.ceil(Math.max(n - dead, i > 1 ? T[s][i - 1].n - T[s][i - 1].dead + T[s][i - 1].come : 0) / o.Q) * o.Q + o.Q; g.globalAlpha = fade * dim * (calm ? rest : 1); g.beginPath();
        for (let j = 0; j < dead; j++) put(g, lerp(at(o, dir, n - dead + j), at(o, dir, free + j), f), up(o, k, j), late ? rim(r * 0.86) : r * 0.86); ink(g, theme.age(5 * k + 4), late, r * 0.86);
      } else if (dead && f <= 0) { g.globalAlpha = 1; g.beginPath(); for (let j = n - dead; j < n; j++) put(g, at(o, dir, j), up(o, k, j), rr); ink(g, color, late, r); }
      // those who leave fly out, those who come fly in along their row and dock
      if (come) { const c2 = theme.age(5 * i + 2.5); g.globalAlpha = come > 0 ? dim : dim * (1 - M); g.beginPath(); for (let j = 0; j < Math.abs(come); j++) { const m = come > 0 ? ease.out(wait(M, j / come, 0.7)) : ease.in(M), x = at(o, dir, stay + j); if (come < 0 || m > 0) put(g, come > 0 ? lerp(o.cx + dir * (side + (calm ? 60 : 0) + j * 9), x + dir * o.p * 0.8 * rest * calm, m) : x + dir * 150 * m, up(o, come > 0 ? i : k + e, come > 0 ? j + stay : stay + j), rr * (come > 0 ? Math.min(1, m * 5) : 1)); } ink(g, c2, late, r); }
    });
    // the rain of children
    const c0 = theme.age(1), R0 = rim(r), small = T.m[0], girls = T.f[0]; g.globalAlpha = 1; g.beginPath();
    for (const c of T.kids) { const f = wait(B, c.t, 1.5); if (f <= 0) continue; put(g, lerp(at(o, 1, c.j), at(o, c.dir, c.to), ease.inOut(f)), lerp(up(o, c.row, c.j), up(o, 0, c.to), ease.in(f) * 0.6 + f * f * 0.4), R0 * Math.min(1, f * 6)); }
    for (const [q0, dir] of [[small, -1], [girls, 1]]) for (let j = 0; j < q0.come; j++) { const m = ease.out(wait(B, j / q0.come, 0.5)); if (m > 0) put(g, lerp(o.cx + dir * side, at(o, dir, q0.n + j) + dir * o.p * 0.8 * rest * calm, m), up(o, 0, q0.n + j), R0); }
    g.fillStyle = theme.ground; g.fill(); ink(g, c0, true, r); g.globalAlpha = 1;
    return { U, M, B };
  }
  const span = range(0, TURNS - 1).map(i => 1250 * 0.885 ** i), CALM = 7200, LEAD = 700, REST = 450;
  /** where the machine stands: turn, moment within it, calm or fast, and how far the first turn has been tidied up */
  function machine() {
    const t = time(); if (ctx.step === 0) return { t: 0, q: clamp((t - LEAD) / CALM), calm: 1, rest: 1, on: t < LEAD + CALM };
    if (ctx.step > 1) return { t: TURNS - 1, q: 1, calm: 0, rest: 0 }; if (t < REST) return { t: 0, q: 1, calm: 1, rest: 1 - t / REST, on: true };
    let a = REST; for (let i = 0; i < span.length; i++) { if (t < a + span[i]) return { t: i + 1, q: (t - a) / span[i], calm: 0, rest: 0, on: true }; a += span[i]; } return { t: TURNS - 1, q: 1, calm: 0, rest: 0 };
  }
  function pyramid(g) {
    const o = P, m = machine(), T = turns[m.t], sz = ctx.phone ? 13 : 14, k = 1 - v.shrink, ph = ctx.phone, b = ctx.box;
    g.save(); if (v.shrink) { const s1 = (2.2 * col.r) / (21 * o.row), s = s1 ** v.shrink, [px, py] = spot(), fx = (px - o.cx * s1) / (1 - s1), fy = (py - (o.base - 10.5 * o.row) * s1) / (1 - s1); g.translate(fx, fy); g.scale(s, s); g.translate(-fx, -fy); }
    const { U, M, B } = turn(g, m.t, m.q, m.calm, m.rest); g.restore(); if (k < 0.99) return m.on;
    for (let a = 0; a <= 100; a += ph ? 20 : 10) text(g, String(a), o.cx, o.base - (a / 5) * o.row + 5, { size: sz, color: theme.ink2, align: 'center' });
    const top = o.base - 21 * o.row - 4; if (!ph) { text(g, 'Men', o.cx - o.gut, top, { size: 17, weight: 700, color: theme.ink, align: 'right' }); text(g, 'Women', o.cx + o.gut, top, { size: 17, weight: 700, color: theme.ink }); }
    // the books: the total falls with the dead and rises with those who come and those who are born
    const first = ctx.step === 0, now = first ? T.from - T.dead * smooth(U) + T.come * smooth(M) + T.births * smooth(B) : lerp(T.from, T.to, smooth(m.q)), year = START + 5 * (m.t + (first ? +(m.q >= 1) : m.t || m.q === 1 ? smooth(m.q) : 1));
    say(String(Math.round(year)), `<b>${fmt.big(now)}</b> people${ph && year > START ? ',<br>projected' : ' in Canada'}${!ph && year > START ? ',<br>UN projection' : ''}`);
    if (first && !ph) {
      // right-hand end of the marks in three neighbouring rows, with the dead and the newcomers
      const F = D[0].f, reach = r => o.cx + o.gut + 30 + (Math.max(...[r - 1, r, r + 1].map(i => (F[i] ? F[i].n - F[i].dead + F[i].come + (F[i + 1]?.dead || 0) + o.Q : 0))) / o.Q) * o.p;
      const move = (row, title, lines, a) => { if (a <= 0) return; const X = reach(row), y = o.base - (row + 0.5) * o.row; text(g, title, X, y - 4, { size: 18, weight: 700, color: theme.ink, alpha: a, halo: theme.ground }); lines.forEach((s, n) => text(g, s, X, y + 16 + n * 19, { size: 15.5, color: theme.ink2, alpha: a, halo: theme.ground })); };
      move(17, '1  Survive', [`${fmt.big(T.dead)} people die`], smooth(U * 5)); move(5, '2  Move', [`${fmt.big(T.come)} more`, 'come than go'], smooth(M * 4 - 3)); move(0, '3  Give birth', [`${fmt.big(T.births)} children`], smooth(B * 5));
    }
    if (first && ph) { const [s, a] = B > 0 ? [['3 Give birth', '+' + fmt.short(T.births)], B] : M > 0 ? [['2 Move', '+' + fmt.short(T.come)], M] : [['1 Survive', '−' + fmt.short(T.dead)], U]; s.forEach((str, i) => text(g, str, b.r + 4, b.y + 12 + i * 17, { size: 14.5, weight: i ? 500 : 700, color: i ? theme.ink2 : theme.ink, align: 'right', alpha: smooth(a * 6) })); }
    if (m.t || (!first && m.q === 1 && !m.calm)) { // the line between those who were there at the start and those who came after
      const rise = m.t + ease.inOut(clamp(m.q / 0.6)), y = o.base - rise * o.row, a = smooth(rise - 0.4), out = o.gut + o.wing; line(g, o.cx - out, y, o.cx + out, y, theme.a('accent', a), ph ? 2 : 2.5);
      if (!ph) { text(g, 'born before 2025', o.cx + out + 10, y - 9, { size: 15.5, weight: 600, color: theme.accent, alpha: a }); text(g, 'not born yet', o.cx + out + 10, y + 20, { size: 15.5, weight: 600, color: theme.accent, alpha: a }); }
    }
    const foot = ph ? Math.min(o.cx, b.r - 104) : o.cx; key(g, foot, b.b, `1 dot = ${fmt.int(o.per)} people`); if (ph) sides(g, foot, b.b, 69);
    return m.on;
  }
  /** on phones the names of the two sides stand at the foot, because there is no room for them at the top */
  const sides = (g, x, y, off) => { text(g, 'Men', x - off, y, { size: 13, weight: 600, color: theme.ink, align: 'right' }); text(g, 'Women', x + off, y, { size: 13, weight: 600, color: theme.ink }); };
  const key = (g, x, y, str) => text(g, str, x, y, { size: ctx.phone ? 13 : 15, color: theme.ink2, align: 'center' });

  // ---------------------------------------------------------------- 2 the world in columns
  /** One dot = col.unit people, stacked from the youngest to the oldest, so every dot has an age. Sorted into bins of one colour each to be drawn quickly */
  function columns() {
    const bins = (col.bins = []); col.n = []; col.r = col.pitch * 0.43;
    range(1950, END + 1, col.dt).forEach((y, c) => {
      const p = w.pop(y), all = sum(p), n = Math.round(all / col.unit); let x = 0, below = 0; col.n.push(n);
      for (let i = 0; i < n; i++) { const rank = ((i + 0.5) / n) * all; while (x < 100 && below + p[x] < rank) below += p[x++]; const age = x + (rank - below) / p[x]; (bins[2 * Math.min(100, x) + (y + 0.5 - age > START)] ||= []).push(c, i); if (y === END && age < 48) col.can = i; }
    });
  }
  const X = y => plot.x + ((y - v.xa) / (v.xb - v.xa)) * plot.w, Y = b => plot.base - ((b - v.ya) / (v.yb - v.ya)) * plot.h;
  const cell = (c, i) => [X(1950 + c * col.dt) + ((i % 3) - 1) * col.pitch * zoom(), Y(((Math.floor(i / 3) + 0.5) * 3 * col.unit) / 1e9)], zoom = () => (col.views.all.xb - col.views.all.xa) / (v.xb - v.xa);
  /** how many people in the world are younger than the reader, in a year (1 July) */
  const younger = (born, y) => { const a = y + 0.5 - born, p = w.pop(y), k = Math.floor(a); return a < 0 || a >= 100 ? NaN : sum(p.slice(0, k)) + (a - k) * p[k]; };
  const spot = () => cell(col.n.length - 1, col.can);  // the dot that is Canada in 2100
  function world(g) {
    const a = v.stack; if (a <= 0.01) return; const z = Math.sqrt(zoom()), r = col.r * z, last = col.n.length - 1; g.save(); g.globalAlpha = a;
    col.bins.forEach((bin, b) => { g.beginPath(); for (let q = 0; q < bin.length; q += 2) { const c = bin[q], i = bin[q + 1], s = c === last && i === col.can ? clamp((v.shrink - 0.86) / 0.14) * (col.unit > 5e7 ? 0.74 : 1) : ease.out(clamp((v.wave * 1.03 - (c / last) * 0.86 - (i / col.n[c]) * 0.14) / 0.03)); if (s > 0) { const [x, y] = cell(c, i); put(g, x, y, (b % 2 ? rim(r) : r) * s); } } ink(g, theme.age(b >> 1), b % 2, r); });
    g.restore();
  }
  /** the total as a line: solid as far as the UN's estimates go, dotted beyond; drawn up to year `to` */
  function edge(g, from, to, a = 1) {
    const at = y => [X(y), lerp(Y(W(y) / 1e9), E(0), v.pct)], w0 = ctx.phone ? 2.5 : 3.2; g.save(); g.beginPath(); g.rect(plot.x - 6, 0, plot.w + 12, ctx.H); g.clip(); if (to > from) curve(g, Math.floor(Math.min(to, 2023) - from) + 1, i => at(from + i), theme.ink, w0, { alpha: a });
    if (to > 2023) curve(g, Math.floor(to - 2023) + 1, i => at(2023 + i), theme.ink, w0, { dash: [0.1, w0 * 1.9], alpha: a }); g.restore();
  }
  const years = (g, list, a = 1) => { const sz = ctx.phone ? 13 : 14; for (const y of list) { const x = X(y), k = a * clamp((x - plot.x + 14) / 14) * clamp((plot.r + 14 - x) / 14); if (k > 0.01) text(g, String(y), x, plot.base + sz + 10, { size: sz, color: theme.ink2, align: 'center', alpha: k }); } };
  const label = (g, str, x, y, o) => text(g, str, x, y, { size: ctx.phone ? 13 : 16, weight: 700, color: theme.ink, halo: theme.ground, haloWidth: 6, ...o });
  function total(g) {
    const ph = ctx.phone, to = lerp(1932, END, v.wave), a = v.wave * v.stack; if (v.wave > 0.02) edge(g, 1950, Math.max(1950, to), clamp(v.stack + v.fan + v.past + +(ctx.step === 3 || ctx.step === 4))); const c = v.stack * smooth((v.shrink - 0.9) * 10); if (c > 0) { const [x, y1] = spot(), tx = plot.r + (ph ? 9 : 26); label(g, 'Canada', tx, y1 + 5, { alpha: c }); line(g, x + col.r + 3, y1, tx - 3, y1, theme.a('ink', c), 1.5); g.beginPath(); g.arc(x, y1, col.r + 2.5, 0, 6.2832); g.strokeStyle = theme.a('ink', c); g.lineWidth = 2; g.stroke(); }
    if (a < 0.01) return;
    years(g, ph ? [1950, 2000, 2050, 2100] : [1950, 1975, 2000, 2025, 2050, 2075, 2100], a);
    const mark = (y, lines, dx, align, at0 = y) => { const k = v.stack * smooth((to - at0 - 2) / 10), x = X(y), t = Y(W(y) / 1e9); if (k <= 0.01) return; dot(g, x, t, ph ? 4 : 5.5, theme.a('ink', k), theme.ground, 2); lines.forEach((s, i) => label(g, s, x + dx, t - (ph ? 10 : 16) - (lines.length - 1 - i) * (ph ? 16 : 19), { align, alpha: k, weight: i ? 500 : 700, color: i ? theme.ink2 : theme.ink })); };
    const me = ctx.you.get()?.born; if (me) { // everybody below the green line is younger than the reader
      const at = y => (y <= to ? [X(y), Y(younger(me, y) / 1e9)] : null); for (const [y0, y1, dash] of [[Math.max(1950, Math.floor(me)), 2023, []], [2023, END, [0.1, 7]]]) { curve(g, y1 - y0 + 1, i => at(y0 + i), theme.ground, 8, { alpha: v.stack }); curve(g, y1 - y0 + 1, i => at(y0 + i), theme.you, 3.5, { dash, alpha: v.stack }); }
      const y = clamp(Math.floor(TODAY), 2026, 2099), n = younger(me, y); if (n > 0) label(g, ph ? 'you' : `you: ${bn(n)} billion are younger`, X(y) + (ph ? 10 : 16), Math.min(plot.base - (ph ? 1 : 5), Y(n / 1e9) + (ph ? 14 : 18)), { color: theme.you, alpha: v.stack * smooth((to - y) / 8) }); }
    mark(1950, [`${bn(W(1950))} billion`], ph ? -6 : -10, 'left'); mark(2024, [ph ? '8.2' : `${bn(W(2024))} billion`, '2024'], ph ? -4 : -8, 'right'); mark(PEAK, ph && ctx.box.w < 290 ? ['10.3'] : [ph ? '10.3' : `${bn(W(PEAK))} billion`, String(PEAK)], 0, 'center'); // on the narrowest phones the caption gives the year
    const k = v.stack * smooth((v.wave - 0.97) * 40); if (k > 0) { const y = Y(W(END) / 1e9); label(g, `${bn(W(END))}${ph ? '' : ' billion'}`, plot.r + (ph ? 4 : 8), y + 5, { alpha: k }); if (!ph) label(g, 'projection', X(2045), Y(W(2045) / 1e9) - 18, { alpha: k, weight: 500, color: theme.ink2, align: 'right' }); }
  }

  // ---------------------------------------------------------------- 3 the threads
  let aim = null;                                      // number of the thread under the pointer
  const lucky = () => (ctx.phone ? runs.slice(0, RUNS / 2) : runs);
  function fan(g) {
    if (v.fan <= 0.01) return; const ph = ctx.phone, to = v.grow * (END - START), list = lucky(), U = (b, y) => bound(I, 0, 'pop', b, y) / 1e9, sz = ctx.phone ? 13 : 14; g.save(); g.globalAlpha = v.fan;
    for (const b of ph ? [8, 10, 12] : [8, 9, 10, 11, 12]) { line(g, plot.x, Y(b), plot.r, Y(b), theme.rule, 1); text(g, ph ? String(b) : `${b} billion`, b === 8 && !ph ? X(2027) : plot.x, Y(b) - 6, { size: sz, color: theme.ink2, halo: theme.ground }); }
    years(g, [2025, 2050, 2075, 2100]);
    // a total of 1 January stands half a year to the left of the UN's figures for 1 July
    const thread = (q, color, width) => { const n = Math.floor(to), e = to - n; g.beginPath(); q.total.slice(0, n + 1).forEach((t, i) => (i ? g.lineTo : g.moveTo).call(g, X(START - 0.5 + i), Y(t / 1e9))); if (e > 0 && n < END - START) g.lineTo(X(START - 0.5 + to), Y(lerp(q.total[n], q.total[n + 1], e) / 1e9)); g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.stroke(); };
    g.globalAlpha = v.fan * (aim == null ? 0.42 : 0.16); for (const q of list) thread(q, theme.accent, ph ? 1 : 1.2); g.globalAlpha = v.fan;
    if (aim != null) { thread(list[aim], theme.ground, 6); thread(list[aim], theme.accent, 3.5); }
    for (const b of [0, 3]) curve(g, END - START + 1, i => (i <= to ? [X(START + i), Y(U(b, START + i))] : null), theme.ink, 1.6, { dash: [0.1, 5] });
    edge(g, 2010, START + to);
    for (const y of [2050, END]) { const a = smooth((START + to - y + (y === END ? 1.5 : 0)) / 1.5), end = y === END, x = X(y) + (end ? (ph ? 5 : 10) : 0); if (a <= 0) continue; g.globalAlpha = v.fan * a;
      line(g, x, Y(U(0, y)), x, Y(U(3, y)), theme.ground, 8); line(g, x, Y(U(1, y)), x, Y(U(2, y)), theme.ink, 5); line(g, x, Y(U(0, y)), x, Y(U(3, y)), theme.ink, 1.8); for (const b of [0, 3]) line(g, x - 6, Y(U(b, y)), x + 6, Y(U(b, y)), theme.ink, 1.8);
      if (end) for (const [b, q] of [[0, 0], [3, 0], [-1, 1]]) label(g, (b < 0 ? bn(W(y)) : fmt.num(U(b, y), 1)) + (ph ? '' : ' billion'), x + (ph ? 8 : 14), Y(b < 0 ? W(y) / 1e9 : U(b, y)) + 5, { weight: q ? 700 : 600 });
      else label(g, `${fmt.num(U(0, y), 1)} to ${fmt.num(U(3, y), 1)}`, x, Y(U(3, y)) - 14, { align: 'center' }); }
    if (aim != null) { const q = list[aim], y = Y(q.total[END - START] / 1e9), L = [`${fmt.num(q.total[END - START] / 1e9, 1)} billion in 2100`, `${fmt.num(q.kids, 2)} children per woman, life`, `expectancy ${fmt.num(q.life, 0)}, median age ${fmt.num(q.med, 0)}`]; const low = ph && plot.h < 200; L.forEach((s, i) => label(g, s, X(low ? 2045 : ph ? 2044 : 2060), low ? Y(9.05) + 13 + i * 16 : Y(ph ? 8.85 : 8.8) + i * 20, { size: low ? 13.5 - i / 4 : i ? 15 : 17, weight: i ? 500 : 700, color: i ? theme.ink2 : theme.ink })); }
    g.restore();
  }

  // ---------------------------------------------------------------- 4 what earlier projections were worth
  /** every old projection as its error in per cent against the UN's present estimate, in the years it was given for; first the world, then single countries from 1992 on */
  const LINES = [...OLD.revisions.filter(r => r.rev <= 2015).map(r => ({ rev: r.rev, name: 'the world', pts: r.years.map((y, i) => [y, r.pop[i], OLD.actual.pop[y - OLD.actual.from]]) })),
    ...OLD.places.filter(p => p.revisions[0].rev === 1992).map(p => ({ rev: 1992, id: p.id, name: NAMED[p.id] || { KOR: 'South Korea', BRA: 'Brazil' }[p.id], pts: p.revisions[0].pop.map((v, i) => [1990 + 5 * i, v, p.actual.pop[i]]) }))]
    .map(l => ({ ...l, pts: l.pts.filter(([y, , a]) => y <= 2020 && y >= l.rev - 4 && a).map(([y, a, b]) => [y, (a / b - 1) * 100]) }));
  const IRAN = LINES.find(l => l.id === 'IRN').pts.at(-1)[1], OLDEST = LINES.filter(l => !l.id).length;
  const errorAt = ({ pts }, y) => { const k = pts.findIndex(p => p[0] >= y); return k < 0 || y < pts[0][0] ? NaN : k ? lerp(pts[k - 1][1], pts[k][1], (y - pts[k - 1][0]) / (pts[k][0] - pts[k - 1][0])) : pts[0][1]; };
  const E = e => { const lo = lerp(-9, -24, v.wide), hi = lerp(10.5, 63, v.wide); return plot.base - ((e - lo) / (hi - lo)) * plot.h; };
  function past(g) {
    if (v.past <= 0.01) return; const ph = ctx.phone, to = lerp(1957, 2020, v.run), then = lerp(1990, 2020, v.land), sz = ctx.phone ? 13 : 14; g.save(); g.globalAlpha = v.past;
    // while the scale changes, its lines come in through the headline and the years: each shows only once it has left them behind. On a flat stage a projection starts where −5% would stand
    const flat = ph && plot.h < 300, seen = e => smooth((E(e) - ctx.box.y - (ph ? 80 : 104)) / 12) * smooth((plot.base - 3 - E(e)) / 4);
    for (const [list, a] of [[[-5, 5], 1 - smooth(v.wide * 1.6)], [[-20, 20, 40], v.wide]]) for (const e of list) { const k = a * seen(e); if (k < 0.01) continue; g.globalAlpha = v.past * k; line(g, plot.x, E(e), plot.r, E(e), theme.rule, 1); if (e !== -5 || !flat) text(g, fmt.signedInt(e) + '%', plot.x, E(e) - 6, { size: sz, color: theme.ink2 }); } g.globalAlpha = v.past;
    years(g, ph ? [1960, 1990, 2020] : [1960, 1970, 1980, 1990, 2000, 2010, 2020]);
    // behind everything: how far the average projection for one country is off, by years ahead
    if (v.land > 0) {
      const miss = h => { const k = h < MISS[1][0] ? 0 : 1; return lerp(MISS[k][1], MISS[k + 1][1], (h - MISS[k][0]) / (MISS[k + 1][0] - MISS[k][0])); }, H = Math.max(0, then - 1992); g.beginPath(); for (const s of [1, -1]) for (let i = 0; i <= 28; i++) { const h = Math.min(H, s > 0 ? i : 28 - i); g.lineTo(X(1992 + h), E(s * miss(h))); } g.closePath(); g.fillStyle = theme.a('accent', 0.2); g.fill();
      label(g, ph ? 'average miss' : 'the average miss for one country', X(2020), E(-miss(28)) + (ph ? 17 : 24), { size: ph ? 13 : 15, weight: 600, color: theme.accent, align: 'right', alpha: smooth(v.land * 4 - 3) });
    }
    line(g, plot.x, E(0), plot.r, E(0), theme.ink, ph ? 2.5 : 3.2);
    const draw = (l, end, color, width) => { const p = l.pts.filter(q => q[0] <= end), e = errorAt(l, end); if (e === e) p.push([end, e]); curve(g, p.length, i => [X(p[i][0]), E(p[i][1])], color, width); if (p.length) dot(g, X(p[0][0]), E(p[0][1]), width * 1.25, color); };
    LINES.forEach((l, i) => { if (aim === i) return; g.globalAlpha = v.past * (aim == null ? 1 : 0.4) * (l.id ? 1 : lerp(0.9, 0.55, v.wide)); l.id ? v.land > 0 && draw(l, then, theme.accent, ph ? 2 : 2.8) : draw(l, to, theme.ink, ph ? 1.2 : lerp(2, 1.4, v.wide)); }); g.globalAlpha = v.past;
    label(g, ph ? '0 = the estimate of 2024' : 'zero is the UN’s estimate of 2024', plot.x, E(lerp(-9, -20, v.wide)) + (v.wide > 0.5 ? 22 : -12), { size: ph ? 13 : 15, weight: 500, color: theme.ink2, alpha: 1 - (flat ? smooth(v.wide * 3) : v.land) });
    label(g, ph ? 'the world' : `the world, ${OLDEST} projections`, X(1957), E(0) - (ph ? 10 : 14), { alpha: smooth(v.wide * 3 - 2) });
    if (aim == null) LINES.forEach(l => { if (!NAMED[l.id] || (ph && !['IRN', 'NGA', 'ESP'].includes(l.id))) return; const e = l.pts.at(-1)[1], a = smooth(v.land * 8 - 7), s = fmt.signedInt(e) + '%'; if (ph) { label(g, l.name, X(2020) + 5, E(e) - 2, { alpha: a, color: theme.accent }); label(g, s, X(2020) + 5, E(e) + 13, { alpha: a, weight: 500 }); } else label(g, `${l.name} ${s}`, X(2020) + 10, E(e) + 5, { size: 15, alpha: a, color: theme.accent }); });
    else { const l = LINES[aim], [y, e] = l.pts.at(-1); draw(l, 2020, theme.ground, 8); draw(l, 2020, l.id ? theme.accent : theme.ink, 4); const L = [`${l.name[0].toUpperCase() + l.name.slice(1)}, projection of ${l.rev}`, `${fmt.signed(e, 1)}% in ${y}`]; L.forEach((s, i) => label(g, s, ph ? plot.x + 44 : X(1958), ph ? E(40) - 6 + i * 18 : E(34) + i * 20, { size: ph ? 13 : 16, weight: i ? 500 : 700 })); }
    g.restore();
  }

  // ---------------------------------------------------------------- 5 the reader's machine
  let my = null, asked = 0;                             // the country in the machine; the number of the last request, so that a slow answer cannot overwrite a newer one
  const KEYS = ['kids', 'life', 'come'], ownX = y => lerp(own.x, own.r, (y - 1950) / (END - 1950)), dp = (v, s) => Number(v.toPrecision(s));
  async function open(id) {
    const n = ++asked, c = await data.country(id); if (n !== asked) return;
    const run = await machineOf(c), start = startOf(c), size = sum(start.f) + sum(start.m), T = c.at('tfr', END), L = c.at('e0', END), M = sum(range(START, END).map(y => c.at('mig', y))) / (END - START);
    const five = y => sum(range(-2, 3).map(d => c.at('mig', clamp(y + d, 1950, END - 1)))) / 5, Y = range(1950, END + 1), step = 10 ** Math.max(0, Math.floor(Math.log10(size)) - 5);
    const price = { kids: await priceOf(run, 'kids', size, 0.3, 0.3 - T, 5.5 - T), life: await priceOf(run, 'life', size, 5, -10, 25), come: id === 'WLD' ? null : await priceOf(run, 'come', size, size / 600, -size / 20, size / 20) }; // nobody arrives in the world
    if (n !== asked) return;
    // the levers show the values of 2100 and, for arrivals, the average of all years
    const wide = nice(Math.max(1.8 * Math.abs(price.come || 0), size * 0.003)), mid = Math.round(M / step) * step;
    // departures end where an age has nobody left who could go: as long as enough are there, the total of END falls in a straight line
    const base = run({}), T0 = base.at(-1).total, per = (run({ come: size / 1000 }).at(-1).total - T0) / (size / 1000), short = x => run({ come: x }).at(-1).total - T0 - per * x > size / 500; let low = -wide, enough = 0;
    if (id !== 'WLD' && short(low)) { for (let i = 0; i < 9; i++) { await pause(); const x = (low + enough) / 2; short(x) ? (low = x) : (enough = x); } low = Math.ceil(Math.min(enough, 1.04 * (price.come || 0)) / step) * step; if (n !== asked) return; }
    const next = { id, c, the: c.the, place: I.ids.indexOf(id), run, size, price, base, P: base, set: { kids: 0, life: 0, come: 0 }, moved: [], year: END, now: { kids: T, life: L, come: M }, path: { kids: Y.map(y => c.at('tfr', y)), life: Y.map(y => c.at('e0', y)), come: Y.map(five) }, goal: ratioOf(base[0]), near: {} };
    next.levers = { kids: [0.3, Math.max(4, dp(T + 1.5, 2)), 0.01, dp(T, 3)], life: [Math.round(L - 10), Math.round(L + 25), 0.1, Math.round(L * 10) / 10], come: [mid + low, mid + wide, step, mid] };
    // how close each lever alone gets to the ratio of START: nothing if it gets there
    for (const k of KEYS) { if (k === 'come' && id === 'WLD') continue; const [a, b, , x] = next.levers[k], off = []; for (let i = 0; i <= 4; i++) { off.push(ratioOf(run({ [k]: lerp(a, b, i / 4) - x }).at(-1)) - next.goal); await pause(); } if (n !== asked) return;
      const best = off.reduce((p, q) => (Math.abs(q) < Math.abs(p) ? q : p)); if (off.every(q => q * off[0] > 0) && Math.round(next.goal + best) !== Math.round(next.goal)) next.near[k] = Math.round(next.goal + best); }
    my = next; ctx.out('land', c.the); ctx.out('size', fmt.big(size)); // all at once: until here the country before it is in the picture
    KEYS.forEach(k => { const [a, b, s, x] = my.levers[k]; knob[k].input.step = s; knob[k].bounds(a, b); knob[k].set(x); }); knob.come.disable(id === 'WLD');
    v.set({ top: topOf() }); if (ctx.step === LAST) { v.set({ draw: 0 }); v.to({ draw: 1 }, { dur: 1100 }); } told(); headroom(); ctx.invalidate();
  }
  const topOf = () => 1.06 * Math.max(my.size * 1.1, ...my.P.map(p => p.total), ...range(START, END + 1, 5).map(y => bound(I, my.place, 'pop', 3, y)).filter(x => x > 0), ...range(1950, START).map(y => my.c.at('pop1', y)));
  /** a lever was moved: run the machine again */
  function pull(key, value) {
    if (!my) return; const x0 = my.levers[key][3]; my.set[key] = Math.abs(value - x0) < my.levers[key][2] / 2 ? 0 : value - x0; my.moved = KEYS.filter(k => my.set[k]);
    // within a hair of the one-lever answer the machine takes the exact answer
    const only = my.moved.length === 1 ? my.moved[0] : null, best = only && my.price[only]; my.done = best != null && best !== 0 && Math.abs(my.set[only] - best) <= Math.max(0.6 * my.levers[only][2], 0.02 * Math.abs(best)); if (my.done) my.set[only] = best; my.P = my.moved.length ? my.run(my.set) : my.base; my.last = key; v.to({ top: topOf() }, { dur: 300 }); told();
  }
  const CALL = { kids: 'the birth rate', life: 'life expectancy', come: 'migration' };
  const show = { kids: x => fmt.num(x, 2), life: x => fmt.num(x, 0), come: x => fmt.num(dp(x, 3), 0) }, worth = k => (my.price[k] == null ? null : my.now[k] + my.price[k]);
  const say1 = { kids: x => `${x} children per woman`, life: x => `a life expectancy of ${x} years`, come: x => (x[0] === '−' ? `${x.slice(1)} net departures a year` : `${x} net arrivals a year`) };
  const cost = () => { const L = KEYS.map(k => [k, worth(k)]).filter(q => q[1] != null).map(([k, x]) => say1[k](show[k](x))); return L.length > 1 ? L.slice(0, -1).join(', ') + ' or ' + L.at(-1) : L[0]; };
  /** the two numbers over the chart: how many people, and how many of 65 and over there are for every 100 of 20 to 64 */
  function figures() {
    const y = my.year, p = my.P[y - START], now = Math.round(ratioOf(p)), was = Math.round(my.goal), [lo, hi] = [0, 3].map(b => bound(I, my.place, 'pop', b, y - 0.5)), done = my.done && y === END && now !== was;
    say(fmt.big(p.total), `people in ${my.the} in ${y}${done ? '.' : ','}<br>${done ? `<strong>Same size, ${my.c.kind === 'country' ? 'another country' : 'other ages'}:</strong>` : !my.moved.length ? 'UN medium projection' : !(hi > 0) ? 'with your assumptions' : p.total > hi || p.total < lo ? 'outside the UN’s 95% range' : 'inside the UN’s 95% range'}`);
    write(num2, sub2, now < 1000 ? String(now) : p.total < 1 ? '–' : '1,000+', `${ctx.phone ? '' : 'people '}aged 65 and over for every 100 aged 20 to 64. In ${START}${ctx.phone ? ':' : ' it was'} ${was}${ctx.phone ? '' : '.'}`);
  }
  /** the chart begins below the two numbers, however many lines they need */
  function headroom() {
    if (!my) return; const now = [num.textContent, sub.dataset.now || '']; figures(); big.classList.add('wide'); ratio.hidden = false; own.y = Math.max(own.head, ctx.box.y + big.offsetHeight + (ctx.phone ? 18 : 34)); ratio.hidden = ctx.step !== LAST; big.classList.toggle('wide', ctx.step > 1); if (ctx.step !== LAST) say(...now); // only measured: the headline of another step comes back
  }
  /** the sentence under the levers, and whether the task is done. Whoever has brought back the size is asked for the ages */
  function told() {
    const gap = my.P[END - START].total - my.size, hit = my.done || Math.abs(gap) < 0.004 * my.size;
    const far = k => { const x = worth(k), [lo, hi] = [0, 3].map(b => bound(I, my.place, k === 'kids' ? 'tfr' : 'e0', b, END)); return k !== 'come' && x != null && (x > hi || x < lo); }, out = KEYS.filter(far), names = { kids: 'the number of children', life: 'the life expectancy' };
    const now = Math.round(ratioOf(my.P[END - START])), was = Math.round(my.goal), size = fmt.big(my.P[END - START].total), [least, most, , x0] = my.levers[my.last] || [], x = x0 + my.set[my.last], than = 'aged 65 and over for every 100 aged 20 to 64', ages = now < 1000 ? `${now} ${than}` : 'hardly any aged 20 to 64'; if (my.done) my.second = true;
    const shy = KEYS.filter(k => my.near[k] != null), alone = shy.map((k, i) => `${CALL[k]} alone${i ? '' : ' gets'} no closer than ${my.near[k]}`).join(', ');
    answer.innerHTML = my.done && now !== was ? `<p>Reached, with one lever. But in ${END} there are ${now} people ${than}, against ${was} in ${START}. Now try to bring back the ${was}.${shy.length === KEYS.length ? ' No slider does it alone.' : ''}</p><p>For the size, one lever alone takes ${cost()}.${my.price.life == null ? ' No life expectancy on the slider is enough.' : ''}${out.length ? ` Outside the UN’s 95% range: ${out.map(k => names[k]).join(' and ')}.` : ''}</p>`
      : my.second && my.moved.length && now === was ? `<p>The ${was} is back, with ${size} people in ${END}. In ${START} there were ${fmt.big(my.size)}.</p>${shy.length ? `<p>On these sliders ${alone}.</p>` : ''}`
      : my.second ? `<p>${my.moved.length && (x < least + 1e-6 || x > most - 1e-6) ? `This slider ends here, at ${size} people and` : 'There are'} ${ages}. Try to bring back the ${was}.</p>`
      : `<p>${hit && my.moved.length > 1 ? 'Reached, with more than one lever. Now try it with one.' : `${fmt.big(dp(Math.abs(gap), 3))} people ${gap < 0 ? 'too few' : 'too many'} in ${END}.`}</p>`;
    if (ctx.step === LAST) ctx.describe(`${TOLD[LAST]} Now: ${size} people in ${END}, and ${ages}; in ${START} there were ${was}${now < 1000 ? '' : ` ${than}`}.`);
  }
  const step = x => { const p = 10 ** Math.floor(Math.log10(x)); return p * [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(f => f * p >= x * 0.9999); };
  /** a pyramid in dots for a year; filled for those born before START, rings for those born later */
  function shape(g, a) {
    const o = own.pyr, y = my.year, p = my.P[y - START], q = my.base[y - START], rows = (d, s) => range(0, 21).map(k => (k === 20 ? d[s][100] : sum(d[s].slice(5 * k, 5 * k + 5)))), ph = ctx.phone, sz = ctx.phone ? 13 : 14, cap = Math.floor(o.half / o.p) * o.Q;
    const biggest = Math.max(...[my.P, my.base].flatMap(d => [0, 25, 50, 75].flatMap(i => SEXES.flatMap(([s]) => rows(d[i], s))))), per = step(biggest / cap), rr = rim(o.r);
    for (const [s, dir] of SEXES) { const N = rows(p, s), U = rows(q, s); let carry = 0;
      N.forEach((n, k) => { const x = n / per + carry, count = Math.round(x); carry = x - count; const old = clamp(k === 20 ? 1 : (5 * k + 5 - (y - START)) / 5), solid = Math.round(count * old), color = theme.age(5 * k + 2.5); for (const ring of [false, true]) { g.beginPath(); for (let j = ring ? solid : 0; j < (ring ? count : solid); j++) if (j < count * a) put(g, at(o, dir, j), up(o, k, j), ring ? rr : o.r); ink(g, color, ring, o.r); } });
      if (my.moved.length) { g.beginPath(); g.moveTo(o.cx + dir * o.gut, o.base); U.forEach((n, k) => { const x = o.cx + dir * (o.gut + (n / per / o.Q) * o.p + 2); g.lineTo(x, o.base - k * o.row); g.lineTo(x, o.base - (k + 1) * o.row); }); g.strokeStyle = theme.ink; g.lineWidth = 1.6; g.stroke(); } }
    for (const k of [20, 65]) for (const [, dir] of SEXES) line(g, o.cx + dir * o.gut, o.base - (k / 5) * o.row, o.cx + dir * (o.gut + o.half), o.base - (k / 5) * o.row, theme.a('ink', 0.7), 1.2); // the two limits of the ratio
    for (const k of [0, 20, 40, 65, 80, 100]) text(g, String(k), o.cx, o.base - (k / 5) * o.row + 5, { size: sz, color: theme.ink2, align: 'center' });
    if (!ph) { text(g, 'Men', o.cx - o.gut, o.base - 21 * o.row - 8, { size: 16, weight: 700, color: theme.ink, align: 'right' }); text(g, 'Women', o.cx + o.gut, o.base - 21 * o.row - 8, { size: 16, weight: 700, color: theme.ink }); }
    const y0 = o.base + (ph ? 17 : 24); if (ph) sides(g, o.cx, y0, 20); text(g, String(y), o.cx, y0, { size: ph ? 14 : 17, weight: 700, color: theme.ink, align: 'center' }); text(g, ph ? `1 dot = ${fmt.short(per)}${my.moved.length ? ', line: UN' : ''}` : `1 dot = ${fmt.int(per)}${my.moved.length && ctx.compact ? ', line: the UN’s' : ' people'}`, o.cx, y0 + (ph ? 16 : 21), { size: ph ? 13 : 15, color: theme.ink2, align: 'center' });
    if (my.moved.length && !ctx.compact) text(g, 'line: the UN’s projection', o.cx, y0 + 41, { size: 15, color: theme.ink2, align: 'center' });
  }
  function graph(g, a) {
    const ph = ctx.phone, sz = ctx.phone ? 13 : 14, Yo = n => own.base - (n / v.top) * (own.base - own.y), to = START + a * (END - START), c = my.c, tick = nice(v.top / (ph ? 3 : 5)), T = i => START + i, level = Yo(my.size), past = y => [ownX(y), Yo(c.at('pop1', y))];
    for (let n = tick; n < v.top * 0.98; n += tick) { line(g, own.x, Yo(n), own.r, Yo(n), theme.rule, 1); } line(g, own.x, own.base, own.r, own.base, theme.ink3, 1.5);
    for (const y of ph ? [1950, 2100] : [1950, 2000, 2050, 2100]) text(g, String(y), ownX(y), own.base + sz + 9, { size: sz, color: theme.ink2, align: y === 1950 ? 'left' : y === 2100 ? 'right' : 'center' });
    // a word stands where no line of the chart and no other word is in its way: the size of today over or under its line, left or right of 2025, a number over or under its grid line or, if there is no room, not at all
    const i = my.year - START, ex = ownX(my.year), ey = Yo(my.P[i].total), er = ph ? 5 : 7, strokes = [range(1950, START + 1).map(past), ...[my.base, my.P].map(d => d.map((p, i) => [ownX(T(i)), Yo(p.total)])), [[ex - er, ey - er], [ex + er, ey + er]]], words = [], wide = (s, size, weight) => { g.font = font(size, weight); return g.measureText(s).width; };
    const place = (w, spots, last) => { const q = spots.find(([x, y]) => y < own.base - 4 && !strokes.some(l => l.some(([p, q], i) => { const [p0, q0] = l[i ? i - 1 : 0]; return Math.max(p, p0) > x - 4 && Math.min(p, p0) < x + w + 4 && Math.max(q, q0) > y - sz - 1 && Math.min(q, q0) < y + 6; })) && !words.some(([p, q, r]) => p < x + w + 8 && x < p + r + 8 && Math.abs(q - y) < sz + 3)) || last; if (q) words.push([...q, w]); return q; };
    const now = ph ? fmt.big(my.size) : `${fmt.big(my.size)}, as in 2025`, nowW = wide(now, ph ? 13 : 16, 700), x0 = ownX(START), over = [x0 - 8 - nowW, level - 10], under = level + (ph ? 19 : 24), crest = Math.min(level, ...strokes[0].filter(([p]) => p > over[0] - 6 && p < x0 - 2).map(q => q[1])), spotNow = place(nowW, [over, [over[0], under], [x0 + 12, level - 10], [x0 + 12, under], [x0 + 12, level - 27], [over[0], Math.max(crest, level - 30) - 8]], over);
    const U = b => i => (T(i) <= to ? [ownX(T(i)), Yo(bound(I, my.place, 'pop', b, T(i) - 0.5))] : null), n = END - START + 1, lo = U(0)(Math.floor(to) - START);
    if (lo?.[1] > 0) { g.beginPath(); for (let i = 0; i < n; i++) { const q = U(3)(i); if (q) g.lineTo(...q); } for (let i = n - 1; i >= 0; i--) { const q = U(0)(i); if (q) g.lineTo(...q); } g.closePath(); g.fillStyle = theme.a('ink', 0.14); g.fill(); const un = ph ? 'UN’s 95%' : 'the UN’s 95% range', w = wide(un, ph ? 13 : 15, 500), spot = place(w, [lo[1] + (ph ? 16 : 20), U(3)(Math.floor(to) - START)[1] - 9].filter((y, i) => (!ph || y > own.y + 8) && Math.abs(y - 5 - level) >= (i ? 11 : 16)).map(y => [own.r - w, y]));
      if (spot) label(g, un, ...spot, { size: ph ? 13 : 15, weight: 500, color: theme.ink2, alpha: smooth(a * 4 - 3) }); }
    line(g, x0, level, own.r, level, theme.ink, 2); curve(g, 75, i => past(1950 + i), theme.ink, ph ? 2.5 : 3.2); label(g, now, ...spotNow, { size: ph ? 13 : 16 });
    for (let n = tick; n < v.top * 0.98; n += tick) { const s = ph ? fmt.short(n) : fmt.big(n, 2), q = place(wide(s, sz, 500), [[own.x, Yo(n) - 5], [own.x, Yo(n) + sz + 2]]); if (q) text(g, s, ...q, { size: sz, color: theme.ink2, halo: theme.ground }); }
    const w0 = ph ? 2.4 : 3, path = (d, color, width) => curve(g, n, i => (T(i) <= to ? [ownX(T(i)), Yo(d[i].total)] : null), color, width, { dash: [0.1, width * 1.9] });
    path(my.base, theme.ink, w0); if (my.moved.length) path(my.P, theme.accent, w0 + 1.2); if (my.year <= to) { const hue = my.done ? theme.ink : my.moved.length ? theme.accent : theme.ink; if (my.year < END) line(g, ex, ey, ex, own.base, theme.ink3, 1.5); dot(g, ex, ey, er, hue, theme.ground, 2); }
  }
  /** one assumption over time: past, the UN's path with its 95% range, the reader's path, and once the task is done the value that would do it alone */
  function strip(g, o, key, title, a) {
    const p = my.path[key], d = my.set[key], x = y => lerp(o.x, o.r, (y - 1950) / 150), dev = y => (y < START ? 0 : key === 'kids' ? d * ramp(y) : key === 'life' ? (d * (y - START)) / 75 : d), un = { kids: 'tfr', life: 'e0' }[key], B = (b, y) => (un ? bound(I, my.place, un, b, y) : NaN);
    const prize = my.done ? worth(key) : null, all = [...p, p.at(-1) + d, prize, B(0, END), B(3, END), key === 'life' ? null : 0].filter(q => q === q && q != null), lo = Math.min(...all), hi = Math.max(...all), y = q => o.base - ((q - lo) / (hi - lo || 1)) * (o.base - o.y), end = key === 'come' ? my.now.come + d : p[150] + d, val = key === 'come' ? q => fmt.short(dp(q, 3)) : q => show[key](q);
    text(g, title, o.x, o.y - 16, { size: 15, weight: 700, color: theme.ink }); if (lo <= 0) line(g, o.x, y(0), o.r, y(0), theme.ink3, 1.2);
    if (B(0, END) === B(0, END)) { g.beginPath(); for (let t = START; t <= END; t++) g.lineTo(x(t), y(B(3, t))); for (let t = END; t >= START; t--) g.lineTo(x(t), y(B(0, t))); g.closePath(); g.fillStyle = theme.a('ink', 0.14); g.fill(); }
    curve(g, 74, i => [x(1950 + i), y(p[i])], theme.ink, 2.4); curve(g, 77, i => [x(2023 + i + 1), y(p[74 + i])], theme.ink, 2.2, { dash: [0.1, 4.4] }); if (d) curve(g, 76, i => [x(START + i), y(p[75 + i] + dev(START + i))], theme.accent, 3.4, { dash: [0.1, 6] });
    if (prize != null) { dot(g, o.r, y(prize), 7, theme.ink); dot(g, o.r, y(prize), 4, theme.ground); text(g, val(prize), o.r + 13, y(prize) + 5, { size: 16, weight: 700, color: theme.ink }); } const yEnd = y(p[150] + d); if (prize == null || Math.abs(y(prize) - yEnd) > 19) text(g, val(end), o.r + 13, yEnd + 5, { size: 16, weight: prize == null ? 700 : 500, color: d ? theme.accent : theme.ink2 });
    for (const [t, align] of [[1950, 'left'], [START, 'center'], [END, 'right']]) text(g, String(t), x(t), o.base + 21, { size: 14, color: theme.ink2, align });
  }
  function mine(g) {
    const a = ease.out(v.draw); g.save(); g.globalAlpha = v.play; graph(g, a); shape(g, a); own.strips.forEach((o, i) => strip(g, o, KEYS[i], ['Children per woman', 'Life expectancy', 'Net arrivals per year'][i], a));
    if (my.done && own.strips.length) text(g, `One lever alone: ${cost().replace('a life expectancy of ', '').replace(' years,', ' years of life,').replace(/ years or/, ' years of life or')}`, ctx.box.x + 6, own.strips[0].y - 42, { size: 17, weight: 700, color: theme.ink, max: ctx.box.w });
    g.restore();
  }

  // ---------------------------------------------------------------- steps
  let view = 'all';
  function enter(i, prev) {
    const jump = prev < 0, next = prev === i - 1, dur = d => (jump ? 0 : d); seen = prev > i; since = 0; aim = null; ctx.tip.hide();
    view = i === 3 ? 'fan' : i === 4 ? 'past' : 'all'; v.to(col.views[view], { dur: dur(1500), delay: i === 4 ? 200 : 0 });
    v.to({ shrink: +(i >= 2) }, { dur: dur(i === 2 ? 1300 : 700), delay: 0 }); v.to({ wave: +(i >= 2) }, { dur: dur(i === 2 ? 2600 : 400), delay: next && i === 2 ? 1300 : 0, ease: 'linear' }); v.to({ stack: +(i <= 2) }, { dur: dur(900), delay: i === 3 ? 500 : 0 });
    v.to({ fan: +(i === 3) }, { dur: dur(500), delay: i === 3 ? 1000 : 0 }); if (i === 3 && next && !jump) v.set({ grow: 0 }); v.to({ grow: +(i >= 3) }, { dur: dur(3000), delay: 1300, ease: 'linear' });
    v.to({ pct: +(i >= 4) }, { dur: dur(1000), delay: i === 4 ? 500 : 0 }); v.to({ past: +(i === 4) }, { dur: dur(600), delay: i === 4 ? 800 : 0 }); if (i === 4 && next) v.set({ run: 0, wide: 0, land: 0 });
    v.to({ run: +(i >= 4) }, { dur: dur(2000), delay: 1300, ease: 'linear' }); v.to({ wide: +(i >= 4) }, { dur: dur(1000), delay: 3500 }); v.to({ land: +(i >= 4) }, { dur: dur(1500), delay: 4300, ease: 'linear' });
    v.to({ play: +(i === LAST) }, { dur: dur(700), delay: i === LAST ? 300 : 0 }); if (i >= LAST - 1 && !asked) open(first); if (i === LAST && next && !jump) v.set({ draw: 0 }); v.to({ draw: 1 }, { dur: dur(1300), delay: 300 });
    big.classList.toggle('wide', i > 1); ratio.hidden = i !== LAST || !my; ctx.describe(TOLD[i]); if (i === LAST && my) told(); ctx._fillNumbers?.();
  }
  const TOLD = ['Population pyramid of Canada made of dots. In one turn of five years the layers climb, the dead stay behind, newcomers dock at the sides and children fill the bottom layer.', 'The same pyramid after fifteen turns, in 2100. Below the age of 75 it consists of rings, people who were not born in 2025.',
    'The world in columns of dots from 1950 to 2100, stacked by age. The total rises from 2.5 billion to 10.3 billion in 2084 and ends at 10.2 billion.', 'Simulated futures of the world population fan out from 2025. The 95% range of the United Nations for 2100 runs from 9.0 to 11.4 billion.',
    'Errors of past projections. Those for the world stay within about 5%, those for single countries run apart, up to 51% too high for Iran.', 'A chart of one country’s population to 2100, its pyramid in 2100 and the three assumptions behind it, which the controls change.'];

  function frame() {
    const { g, W: wide, H } = ctx, i = ctx.step; g.clearRect(0, 0, wide, H); let on = false;
    if (v.shrink < 1) on = pyramid(g);
    if (v.shrink > 0.8 && v.play < 1) { g.save(); g.globalAlpha = 1 - v.play; world(g); total(g); g.restore(); }
    fan(g); past(g); if (v.play > 0.01 && my) mine(g);
    if (i === 2 && !v.wave) say(fmt.big(turns.at(-1).to), 'people in Canada in 2100,<br>UN projection'); else if (i === 2) { const y = v.wave < 1 ? Math.round(Math.max(1950, lerp(1932, END, v.wave))) : PEAK; say(`${bn(W(y))} billion`, v.wave < 1 ? `people on 1 July ${y}` : `people in ${PEAK}: the peak of the UN’s medium projection`); }
    if (i === 3) say(`${fmt.num(bound(I, 0, 'pop', 0, END) / 1e9, 1)} to ${fmt.num(bound(I, 0, 'pop', 3, END) / 1e9, 1)} billion`, 'people in 2100: the middle 95% of the UN’s runs');
    if (i === 4) v.land > 0 ? say(fmt.signedInt(IRAN) + '%', 'Iran in 2020, as projected in 1992, against the estimate') : say('±5%', `world totals for 1980 to 2020, in every projection since ${LINES[0].rev}`);
    if (i === LAST && my) { figures(); const a = String(Math.round(100 * v.play) / 100); if (ratio.style.opacity !== a) ratio.style.opacity = a; }
    return on;
  }
  let touched = -1;
  ctx.onPointer({
    move(p) {
      const old = aim; aim = null;
      if (ctx.step === 3 && v.grow === 1 && p.x > X(START) && p.x < plot.r + 8) { const k = clamp((p.x - X(START - 0.5)) / (X(START + 0.5) - X(START - 0.5)), 0, END - START), n = Math.min(END - START - 1, Math.floor(k)); let best = 14; lucky().forEach((q, i) => { const d = Math.abs(Y(lerp(q.total[n], q.total[n + 1], k - n) / 1e9) - p.y); if (d < best) { best = d; aim = i; } }); }
      if (ctx.step === 4 && v.land === 1 && p.x > plot.x && p.x < plot.r + 60) { const y = clamp(v.xa + ((p.x - plot.x) / plot.w) * (v.xb - v.xa), 1955, 2020); let best = 12; LINES.forEach((l, i) => { const e = errorAt(l, y), d = Math.abs(E(e) - p.y); if (d < best) { best = d; aim = i; } }); }
      if (ctx.step === LAST && my) { const y = p.x > own.x + (own.r - own.x) * 0.45 && p.x < own.r + 12 && p.y > own.y - 20 && p.y < own.base + 20 ? clamp(Math.round(START + ((p.x - ownX(START)) / (ownX(END) - ownX(START))) * (END - START)), START, END) : END; if (y !== my.year) { my.year = y; ctx.invalidate(); } }
      if (old !== aim) ctx.invalidate();
    },
    tap(p) { this.move(p); touched = ctx.now; },
    leave() { if (ctx.now === touched) return; aim = null; if (my) my.year = END; }, // a finger leaves right after its tap
  });
  ui.button(ctx.controls('.again'), { label: 'Turn it again', kind: 'quiet', icon: 'again', on: () => { since = ctx.now - LEAD; seen = false; } });
  const box = ctx.controls('.play'), answer = ctx.$('.result'), knob = {};
  const land = ui.country(box, { value: first, on: open });
  knob.kids = ui.range(box, { label: 'Children per woman in 2100', min: 0.3, max: 4, step: 0.01, value: 1.6, format: x => fmt.num(x, 2), on: x => pull('kids', x) });
  knob.life = ui.range(box, { label: 'Life expectancy in 2100', min: 60, max: 120, step: 0.1, value: 90, format: x => fmt.num(x, 1), on: x => pull('life', x) });
  knob.come = ui.range(box, { label: 'Net arrivals per year', min: -1e6, max: 1e6, step: 1000, value: 0, format: x => show.come(x), on: x => pull('come', x) });
  ui.button(ctx.controls('.undo'), { label: 'Back to the UN’s path', kind: 'quiet', icon: 'again', on: () => my && KEYS.forEach(k => { knob[k].set(my.levers[k][3]); pull(k, my.levers[k][3]); }) });

  ctx.numbers(() => {
    const i = ctx.step, m = x => fmt.num(x / 1e6, 1), b1 = x => fmt.num(x / 1e9, 2), ten = [2024, 2030, 2040, 2050, 2060, 2070, 2080, 2090, 2100];
    if (i < 2) return { caption: 'Canada, thousands of people. Population on 1 January; births, deaths and net migration in the five years after. UN medium projection, turned by our machine', head: ['Year', 'People', 'Births', 'Deaths', 'Net migration'], rows: turns.map((t, k) => [START + 5 * k, ...[t.from, t.births, t.dead, t.come].map(x => fmt.int(x / 1e3))]) };
    if (i === 2) return { caption: 'The world on 1 July, billions of people. UN estimates to 2023, medium projection afterwards', head: ['Year', 'All', 'Under 15', '15 to 64', '65 and over'], rows: [1950, 1975, 2000, ...ten.slice(0, 7), PEAK, ...ten.slice(7)].map(y => [y, b1(W(y)), b1(w.count(0, 15, y)), b1(w.count(15, 65, y)), b1(w.count(65, Infinity, y))]) };
    if (i === 3) return { caption: 'World population, billions, and the UN’s prediction intervals', head: ['Year', 'Medium', '80% from', 'to', '95% from', 'to'], rows: ten.slice(1).map(y => [y, b1(W(y)), ...[1, 2, 0, 3].map(b => b1(bound(I, 0, 'pop', b, y)))]) };
    if (i === 4) return { caption: 'UN projections against the UN’s present estimate, per cent', head: ['Projection', '1980', '1990', '2000', '2010', '2020'], rows: LINES.map(l => [`${l.name[0].toUpperCase() + l.name.slice(1)}, ${l.rev}`, ...[1980, 1990, 2000, 2010, 2020].map(y => { const e = l.pts.find(p => p[0] === y)?.[1]; return e == null || y < l.rev ? '' : fmt.signed(e, 1); })]) };
    if (!my) return { caption: '', head: [], rows: [] };
    return { caption: `${data.capital(my.the)}, millions of people on 1 January`, head: ['Year', 'UN medium', 'Your machine', 'UN 95% from', 'to', '65 and over per 100 aged 20 to 64, UN', 'the same, your machine'], rows: [START, ...ten.slice(1)].map(y => [y, m(my.base[y - START].total), m(my.P[y - START].total), ...[0, 3].map(b => { const x = bound(I, my.place, 'pop', b, y - 0.5); return x > 0 ? m(x) : ''; }), ...[my.base, my.P].map(P => fmt.num(ratioOf(P[y - START]), 0))]) };
  });
  const you = p => { if (p?.country && p.country !== land.value) land.set(p.country, true); };
  if (ctx.home !== first) you(ctx.you.get()); // the reader has changed the country while the chapter was loading
  return { step: enter, frame, resize, you };
}
