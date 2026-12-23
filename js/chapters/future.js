// Chapter 18: projections. First a machine: the pyramid of Canada in dots, five years of age to a layer. One turn moves it five years on, in three moves
// that go in three directions: the layers climb and leave their dead behind (up), newcomers dock at the sides (in), children rain from their mothers
// into the empty layer at the bottom (down). Then the sum of all machines, 200 runs with random rates, eleven old projections, and a machine to play with.
// Filled dots were born before START, rings after it. The machine counts people on 1 January; totals that are quoted are the UN's for 1 July.

import { clamp, lerp, ease, smooth, sum, range, linear, fmt, text, line, dot, curve, data, demog } from '../kit/index.js';

const START = 2025, END = 2100, TURNS = 15, SEXES = [['m', -1], ['f', 1]], RUNS = 200;
// Eleven UN projections of the world in 2000: the year each was made and its error in per cent against the estimate of 1998 (National Research Council 2000)
const MADE = [[1957, 3.6], [1963, 1.2], [1968, 7.1], [1973, 3.1], [1980, 1], [1984, 1], [1988, 3.1], [1990, 3.3], [1992, 2.8], [1994, 1.7], [1996, 0.5]], COUNTED = 6.06e9;
const MISS = [[0, 3], [5, 4.8], [30, 17]];            // years ahead and average error in per cent for a single country, from the same report
const NIGERIA_2012 = 913.8e6;                         // Nigeria in 2100 according to the UN's revision of 2012

const bn = (v, d = 1) => fmt.num(v / 1e9, d), nice = x => { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
/** the UN's rates for every year from START to END in the form demog.project1 takes; like the UN, it lets migrants arrive at the end of the year */
const ratesOf = c => range(START, END + 1).map(y => ({ ...c.rates(y), early: 0 }));
const startOf = c => ({ f: c.pop1(START, 'f'), m: c.pop1(START, 'm') });

/** Turns of five years, in persons: how many of each layer begin, come and die. Entry i is the layer that ends up in row i; entry 0 are the children born during the turn */
function turnsOf(c) {
  const R = ratesOf(c), P = demog.projectYears(startOf(c), START, 5 * TURNS, y => R[y - START]);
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
function luck(c, I) {
  const r = demog.rng(2100), n = 101, years = END - START, R = ratesOf(c).slice(0, years), at = (k, b, y) => bound(I, 0, k, b, y);
  // survival by age for the UN's rates, and how much it changes for one more year of life expectancy; the change is worked out for four years and blended between them
  const life = (mx, s) => demog.lifeTable(mx, { sex: s }), S = lt => Float64Array.from({ length: n + 1 }, (_, x) => (x ? (x < n - 1 ? lt.Lx[x] / lt.Lx[x - 1] : lt.Tx[n - 1] / lt.Tx[n - 2]) : lt.Lx[0])); // [0] = newborns, [n] = 100 and over
  const table = SEXES.map(([s]) => { const mx = i => R[i][s === 'f' ? 'mxF' : 'mxM'], plain = R.map((_, i) => S(life(mx(i), s))), more = [0, 25, 50, 74].map(i => S(life(demog.mortalityForE0(mx(i), life(mx(i), s).e0 + 2, s), s)).map((v, x) => (v - plain[i][x]) / 2));
    return plain.map((p, i) => { const k = Math.min(i / 25, 2.999), j = Math.floor(k); return { p, d: p.map((_, x) => lerp(more[j][x], more[j + 1][x], k - j)) }; }); });
  return range(0, RUNS).map(() => {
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
  });
}
/** one of the UN's published bounds (b: 0 = lower 95%, 1 = lower 80%, 2 = upper 80%, 3 = upper 95%) for place number i, straight between the years it is given for */
function bound(I, i, key, b, y) {
  const Y = I.years, n = Y.length; let k = 0; while (k < n - 2 && Y[k + 1] <= y) k++; const a = key === 'pop' ? I.pop[i] : I[key], o = (key === 'pop' ? b : i * 4 + b) * n + k;
  return a ? lerp(a[o], a[o + 1], clamp((y - Y[k]) / (Y[k + 1] - Y[k]))) : NaN;
}

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;
  const [can, w, I] = await Promise.all([data.country('CAN'), data.country('WLD'), data.load('un-intervals')]);
  const turns = turnsOf(can), runs = luck(w, I), W = y => w.at('pop', y), PEAK = range(START, END).reduce((a, y) => (W(y) > W(a) ? y : a), START);
  const one = turns[0]; for (const [k, x] of [['born', one.births], ['dead', one.dead], ['come', one.come]]) ctx.out(k, fmt.big(x));

  const v = ctx.values({ shrink: 0, wave: 0, stack: 1, fan: 0, grow: 0, past: 0, run: 0, play: 0, draw: 0, xa: 1947, xb: 2103, ya: 0, yb: 11, pct: 0 });
  const big = ctx.add('div', { class: 'big', 'aria-hidden': 'true' }), num = big.appendChild(document.createElement('span')), sub = big.appendChild(document.createElement('small'));
  const say = (a, b) => { if (num.textContent !== a) num.textContent = a; if (sub.innerHTML !== b) sub.innerHTML = b; };
  let since = 0, seen = false;                        // the clock of the turns; seen = the step was entered from below, so its end is shown
  const time = () => (seen ? 1e9 : Math.min(ctx.stepTime, ctx.now - since));

  // ---------------------------------------------------------------- where things stand
  let P, D, plot, col, mini, chart, strips;
  function resize() {
    const b = ctx.box, ph = ctx.phone, k = ctx.compact, Q = k ? 2 : 3, most = Math.max(...turns.flatMap(t => SEXES.flatMap(([s]) => t[s].map(q => q.end))));
    // the machine: rows of five years, Q dots high, as many people to a dot as the width asks for
    const base = b.b - (k ? 22 : 30), row = (base - b.y - (k ? 16 : 24)) / 21, p = (row * 0.91) / Q, gut = ph ? 13 : 24, half = ph ? b.w / 2 - gut - 6 : k ? 200 : 330, per = nice((most * p) / (half * Q));
    P = { cx: ph ? b.cx : b.x + half + gut + (k ? 40 : 36), gut, base, row, p, Q, per, r: p * 0.43 }; if (D?.per !== per) D = Object.assign(inDots(turns, per), { per }); ctx.out('dot', fmt.int(per));
    // the plane of years and billions, shared by the columns, the threads and the old projections
    const right = ph ? 54 : k ? 96 : 118; plot = { x: b.x + (ph ? 0 : 6), r: b.r - right, base: b.b - (k ? 24 : 36), y: b.y + (ph ? 64 : k ? 30 : 24) }; plot.w = plot.r - plot.x; plot.h = plot.base - plot.y;
    const dt = ph ? 10 : 5, unit = ph ? 1e8 : 5e7, pitch = Math.min(((plot.w * dt) / 156) / 3.15, (plot.h * 3 * unit) / 11e9); col = { dt, unit, pitch, views: { all: { xa: 1947, xb: 2103, ya: 0, yb: ((plot.h / pitch) * 3 * unit) / 1e9 }, fan: { xa: 2016, xb: END, ya: 7.6, yb: 13.1 }, past: { xa: 1954, xb: 2000, ya: 0, yb: 7 } } };
    columns(); ctx.out('unit', fmt.big(unit, 2)); ctx.out('canada', unit > 5e7 ? 'half a dot' : 'a single dot'); v.set(col.views[view]);
    ctx.place(big, { left: b.x, top: b.y - (ph ? 2 : 0) });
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
    const o = P, m = machine(), T = turns[m.t], sz = ctx.compact ? 12.5 : 14, k = 1 - v.shrink, ph = ctx.phone, b = ctx.box;
    g.save(); if (v.shrink) { const s1 = (2.2 * col.r) / (21 * o.row), s = s1 ** v.shrink, [px, py] = spot(), fx = (px - o.cx * s1) / (1 - s1), fy = (py - (o.base - 10.5 * o.row) * s1) / (1 - s1); g.translate(fx, fy); g.scale(s, s); g.translate(-fx, -fy); }
    const { U, M, B } = turn(g, m.t, m.q, m.calm, m.rest); g.restore(); if (k < 0.99) return m.on;
    for (let a = 0; a <= 100; a += ph ? 20 : 10) text(g, String(a), o.cx, o.base - (a / 5) * o.row + 5, { size: sz, color: theme.ink2, align: 'center' });
    const top = o.base - 21 * o.row - 4; if (!ph) { text(g, 'Men', o.cx - o.gut, top, { size: 17, weight: 700, color: theme.ink, align: 'right' }); text(g, 'Women', o.cx + o.gut, top, { size: 17, weight: 700, color: theme.ink }); }
    // the books: the total falls with the dead and rises with those who come and those who are born
    const first = ctx.step === 0, now = first ? T.from - T.dead * smooth(U) + T.come * smooth(M) + T.births * smooth(B) : lerp(T.from, T.to, smooth(m.q)), year = START + 5 * (m.t + (first ? +(m.q >= 1) : m.t || m.q === 1 ? smooth(m.q) : 1));
    say(String(Math.round(year)), `<b>${fmt.big(now)}</b> people in Canada${year > START ? ',<br>UN projection' : ''}`);
    if (first && !ph) {
      // right-hand end of the marks in three neighbouring rows, with the dead and the newcomers
      const F = D[0].f, reach = r => o.cx + o.gut + 30 + (Math.max(...[r - 1, r, r + 1].map(i => (F[i] ? F[i].n - F[i].dead + F[i].come + (F[i + 1]?.dead || 0) + o.Q : 0))) / o.Q) * o.p;
      const move = (row, title, lines, a) => { if (a <= 0) return; const X = reach(row), y = o.base - (row + 0.5) * o.row; text(g, title, X, y - 4, { size: 18, weight: 700, color: theme.ink, alpha: a, halo: theme.ground }); lines.forEach((s, n) => text(g, s, X, y + 16 + n * 19, { size: 15.5, color: theme.ink2, alpha: a, halo: theme.ground })); };
      move(17, '1  Survive', [`${fmt.big(T.dead)} people die`], smooth(U * 5)); move(5, '2  Move', [`${fmt.big(T.come)} more`, 'come than go'], smooth(M * 4 - 3)); move(0, '3  Give birth', [`${fmt.big(T.births)} children`], smooth(B * 5));
    }
    if (first && ph) { const [s, a] = B > 0 ? [['3 Give birth', '+' + fmt.short(T.births)], B] : M > 0 ? [['2 Move', '+' + fmt.short(T.come)], M] : [['1 Survive', '−' + fmt.short(T.dead)], U]; s.forEach((str, i) => text(g, str, b.r + 4, b.y + 12 + i * 17, { size: 14.5, weight: i ? 500 : 700, color: i ? theme.ink2 : theme.ink, align: 'right', alpha: smooth(a * 6) })); }
    if (m.t || (!first && m.q === 1 && !m.calm)) { // the line between those who were there at the start and those who came after
      const rise = m.t + ease.inOut(clamp(m.q / 0.6)), y = o.base - rise * o.row, a = smooth(rise - 0.4), out = o.gut + 27 * o.p; line(g, o.cx - out, y, o.cx + out, y, theme.a('accent', a), ph ? 2 : 2.5);
      if (!ph) { text(g, 'born before 2025', o.cx + out + 10, y - 9, { size: 15.5, weight: 600, color: theme.accent, alpha: a }); text(g, 'not born yet', o.cx + out + 10, y + 20, { size: 15.5, weight: 600, color: theme.accent, alpha: a }); }
    }
    key(g, o.cx, b.b, ph ? '1 dot = 50,000 people' : `1 dot = ${fmt.int(o.per)} people`);
    return m.on;
  }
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
  const spot = () => cell(col.n.length - 1, col.can);  // the dot that is Canada in 2100
  function world(g) {
    const a = v.stack; if (a <= 0.01) return; const z = Math.sqrt(zoom()), r = col.r * z, last = col.n.length - 1; g.save(); g.globalAlpha = a;
    col.bins.forEach((bin, b) => { g.beginPath(); for (let q = 0; q < bin.length; q += 2) { const c = bin[q], i = bin[q + 1], s = c === last && i === col.can ? clamp((v.shrink - 0.86) / 0.14) * (col.unit > 5e7 ? 0.74 : 1) : ease.out(clamp((v.wave * 1.03 - (c / last) * 0.86 - (i / col.n[c]) * 0.14) / 0.03)); if (s > 0) { const [x, y] = cell(c, i); put(g, x, y, (b % 2 ? rim(r) : r) * s); } } ink(g, theme.age(b >> 1), b % 2, r); });
    g.restore();
  }
  /** the total as a line: solid as far as the UN's estimates go, dotted beyond; drawn up to year `to` */
  function edge(g, from, to, a = 1) {
    const at = y => [X(y), lerp(Y(W(y) / 1e9), E(0), v.pct)], w0 = ctx.phone ? 2.5 : 3.2; if (to > from) curve(g, Math.floor(Math.min(to, 2023) - from) + 1, i => at(from + i), theme.ink, w0, { alpha: a });
    if (to > 2023) curve(g, Math.floor(to - 2023) + 1, i => at(2023 + i), theme.ink, w0, { dash: [0.1, w0 * 1.9], alpha: a });
  }
  const years = (g, list, a = 1) => { const sz = ctx.compact ? 12.5 : 14; for (const y of list) { const x = X(y), k = a * clamp((x - plot.x + 14) / 14) * clamp((plot.r + 14 - x) / 14); if (k > 0.01) text(g, String(y), x, plot.base + sz + 10, { size: sz, color: theme.ink2, align: 'center', alpha: k }); } };
  const label = (g, str, x, y, o) => text(g, str, x, y, { size: ctx.phone ? 13 : 16, weight: 700, color: theme.ink, halo: theme.ground, haloWidth: 6, ...o });
  function total(g) {
    const ph = ctx.phone, to = lerp(1945, END, v.wave), a = v.wave * v.stack; if (v.wave > 0.02) edge(g, 1950, Math.max(1950, to), clamp(v.stack + v.fan + v.past)); if (a < 0.01) return;
    years(g, ph ? [1950, 2000, 2050, 2100] : [1950, 1975, 2000, 2025, 2050, 2075, 2100], a);
    const mark = (y, lines, dx, align, at0 = y) => { const k = v.stack * smooth((to - at0 - 2) / 10), x = X(y), t = Y(W(y) / 1e9); if (k <= 0.01) return; dot(g, x, t, ph ? 4 : 5.5, theme.a('ink', k), theme.ground, 2); lines.forEach((s, i) => label(g, s, x + dx, t - (ph ? 10 : 16) - (lines.length - 1 - i) * (ph ? 16 : 19), { align, alpha: k, weight: i ? 500 : 700, color: i ? theme.ink2 : theme.ink })); };
    mark(1950, [`${bn(W(1950))} billion`], ph ? -6 : -10, 'left'); mark(2024, [ph ? '8.2' : `${bn(W(2024))} billion`, '2024'], ph ? -4 : -8, 'right'); mark(PEAK, [ph ? '10.3' : `${bn(W(PEAK))} billion`, String(PEAK)], 0, 'center');
    const k = v.stack * smooth((v.wave - 0.97) * 40); if (k > 0) { const y = Y(W(END) / 1e9); label(g, `${bn(W(END))}${ph ? '' : ' billion'}`, plot.r + (ph ? 4 : 8), y + 5, { alpha: k }); label(g, 'projection', X(2028), Y(W(2024) / 1e9) - (ph ? 26 : 54), { alpha: k, weight: 500, color: theme.ink2, align: 'left' });
      const [x, y1] = spot(), tx = plot.r + (ph ? 6 : 26); g.beginPath(); g.arc(x, y1, col.r + 2.5, 0, 6.2832); g.strokeStyle = theme.a('ink', v.stack); g.lineWidth = 2; g.stroke(); line(g, x + col.r + 3, y1, tx - 3, y1, theme.a('ink', v.stack), 1.5); label(g, 'Canada', tx, y1 + 5, { alpha: v.stack }); }
  }

  // ---------------------------------------------------------------- 3 the threads
  let aim = null;                                      // number of the thread under the pointer
  const lucky = () => (ctx.phone ? runs.slice(0, RUNS / 2) : runs);
  function fan(g) {
    if (v.fan <= 0.01) return; const ph = ctx.phone, to = v.grow * (END - START), list = lucky(), U = (b, y) => bound(I, 0, 'pop', b, y) / 1e9, sz = ctx.compact ? 12.5 : 14; g.save(); g.globalAlpha = v.fan;
    for (const b of ph ? [8, 10, 12] : [8, 9, 10, 11, 12, 13]) { line(g, plot.x, Y(b), plot.r, Y(b), theme.rule, 1); text(g, ph ? String(b) : `${b} billion`, plot.x, Y(b) - 6, { size: sz, color: theme.ink2, halo: theme.ground }); }
    years(g, [2025, 2050, 2075, 2100]);
    // a total of 1 January stands half a year to the left of the UN's figures for 1 July
    const thread = (q, color, width) => { const n = Math.floor(to), e = to - n; g.beginPath(); q.total.slice(0, n + 1).forEach((t, i) => (i ? g.lineTo : g.moveTo).call(g, X(START - 0.5 + i), Y(t / 1e9))); if (e > 0 && n < END - START) g.lineTo(X(START - 0.5 + to), Y(lerp(q.total[n], q.total[n + 1], e) / 1e9)); g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.stroke(); };
    g.globalAlpha = v.fan * (aim == null ? (ph ? 0.6 : 0.5) : 0.2); for (const q of list) thread(q, theme.age(q.med), ph ? 1 : 1.3); g.globalAlpha = v.fan;
    if (aim != null) { thread(list[aim], theme.ground, 6); thread(list[aim], theme.age(list[aim].med), 3); }
    for (const b of [0, 3]) curve(g, END - START + 1, i => (i <= to ? [X(START + i), Y(U(b, START + i))] : null), theme.ink, 1.6, { dash: [0.1, 5] });
    edge(g, 2010, START + to);
    for (const y of [2050, END]) { const a = smooth((START + to - y + (y === END ? 1.5 : 0)) / 1.5), end = y === END, x = X(y) + (end ? (ph ? 5 : 10) : 0); if (a <= 0) continue; g.globalAlpha = v.fan * a;
      line(g, x, Y(U(0, y)), x, Y(U(3, y)), theme.ground, 8); line(g, x, Y(U(1, y)), x, Y(U(2, y)), theme.ink, 5); line(g, x, Y(U(0, y)), x, Y(U(3, y)), theme.ink, 1.8); for (const b of [0, 3]) line(g, x - 6, Y(U(b, y)), x + 6, Y(U(b, y)), theme.ink, 1.8);
      if (end) for (const [b, q] of [[0, 0], [3, 0], [-1, 1]]) label(g, (b < 0 ? bn(W(y)) : fmt.num(U(b, y), 1)) + (ph ? '' : ' billion'), x + (ph ? 8 : 14), Y(b < 0 ? W(y) / 1e9 : U(b, y)) + 5, { weight: q ? 700 : 600 });
      else label(g, `${fmt.num(U(0, y), 1)} to ${fmt.num(U(3, y), 1)}`, x, Y(U(3, y)) - 14, { align: 'center' }); }
    if (aim != null) { const q = list[aim], y = Y(q.total[END - START] / 1e9), L = [`${fmt.num(q.total[END - START] / 1e9, 1)} billion in 2100`, `${fmt.num(q.kids, 2)} children per woman, life`, `expectancy ${fmt.num(q.life, 0)}, median age ${fmt.num(q.med, 0)}`]; L.forEach((s, i) => label(g, s, X(2062), Y(12.7) + i * 20, { size: i ? 15 : 17, weight: i ? 500 : 700, color: i ? theme.ink2 : theme.ink })); }
    g.restore();
  }

  // ---------------------------------------------------------------- 4 what earlier projections were worth
  const E = e => plot.base - plot.h / 2 - (e / 21) * (plot.h / 2);
  function past(g) {
    if (v.past <= 0.01) return; const ph = ctx.phone, to = lerp(1956, 2000, v.run), sz = ctx.compact ? 12.5 : 14; g.save(); g.globalAlpha = v.past;
    for (const e of [-20, -10, 10, 20]) { line(g, plot.x, E(e), plot.r, E(e), theme.rule, 1); text(g, fmt.signedInt(e) + '%', plot.x, E(e) - 6, { size: sz, color: theme.ink2 }); }
    years(g, ph ? [1960, 1980, 2000] : [1960, 1970, 1980, 1990, 2000]);
    // the funnel: a projection for one country made in 1970, with the average error of such projections
    const [[h0, e0], [h1, e1]] = MISS, miss = h => (h < h0 ? (e0 * h) / h0 : lerp(e0, e1, (h - h0) / (h1 - h0))), h = Math.min(h1, to - 1970);
    if (h > 0) { g.beginPath(); g.moveTo(X(1970), E(0)); for (const s of [1, -1]) for (const t of s > 0 ? [h0, h] : [h, h0]) if (t <= h) g.lineTo(X(1970 + t), E(s * miss(t))); g.closePath(); g.fillStyle = theme.a('accent', 0.2); g.fill();
      for (const t of [h0, h1]) { const a = smooth(h - t + 1); if (a > 0) { const x = X(1970 + t) + (t === h1 ? (ph ? 5 : 10) : 0); g.globalAlpha = v.past * a; line(g, x, E(-miss(t)), x, E(miss(t)), theme.accent, 2); for (const s of [1, -1]) line(g, x - 6, E(s * miss(t)), x + 6, E(s * miss(t)), theme.accent, 2); label(g, `${fmt.num(miss(t), 0)}%`, t === h1 ? x + 12 : x, t === h1 ? E(-miss(t)) + 5 : E(-miss(t)) + 22, { color: theme.accent, align: t === h1 ? 'left' : 'center' }); } } g.globalAlpha = v.past;
      label(g, ph ? 'one country' : 'one country, on average', X(ph ? 1987 : 1986), E(-6), { color: theme.accent, align: 'center', alpha: smooth((to - 1992) / 6) }); }
    line(g, plot.x, E(0), plot.r, E(0), theme.ink, ph ? 2.5 : 3.2); label(g, ph ? 'estimate of 1998' : 'the estimate of 1998: 6.06 billion', plot.x, E(0) + (ph ? 18 : 24), { size: ph ? 13 : 15, weight: 600 });
    MADE.forEach(([y, e], i) => { if (to <= y) return; const f = (to - y) / (2000 - y), on = aim === i, named = [1957, 1968, 1996].includes(y); line(g, X(y), E(0), X(to), E(e * f), on ? theme.accent : theme.ink, on ? 4 : ph ? 1.8 : 2.4); dot(g, X(y), E(0), ph ? 3 : 4, on ? theme.accent : theme.ink); if (f >= 1 && (on || (named && aim == null))) label(g, `${ph ? '' : y + ': '}+${fmt.num(e, 1)}%`, plot.r + (ph ? 14 : 24), E(e) + (y === 1996 ? 8 : 5), { color: on ? theme.accent : theme.ink }); });
    g.restore();
  }

  // ---------------------------------------------------------------- steps
  let view = 'all';
  function step(i, prev) {
    const jump = prev < 0, next = prev === i - 1, dur = d => (jump ? 0 : d); seen = prev > i; since = 0; aim = null; ctx.tip.hide();
    view = i === 3 ? 'fan' : i === 4 ? 'past' : 'all'; v.to(col.views[view], { dur: dur(1500), delay: i === 4 ? 200 : 0 });
    v.to({ shrink: +(i >= 2) }, { dur: dur(i === 2 ? 1300 : 700), delay: 0 }); v.to({ wave: +(i >= 2) }, { dur: dur(i === 2 ? 2600 : 400), delay: next && i === 2 ? 1300 : 0, ease: 'linear' }); v.to({ stack: +(i <= 2) }, { dur: dur(900), delay: i === 3 ? 500 : 0 });
    v.to({ fan: +(i === 3) }, { dur: dur(500), delay: i === 3 ? 1000 : 0 }); if (i === 3 && next && !jump) v.set({ grow: 0 }); v.to({ grow: +(i >= 3) }, { dur: dur(3000), delay: 1300, ease: 'linear' });
    v.to({ pct: +(i >= 4) }, { dur: dur(1100), delay: i === 4 ? 700 : 0 }); v.to({ past: +(i === 4) }, { dur: dur(600), delay: i === 4 ? 1300 : 0 }); if (i === 4 && next) v.set({ run: 0 }); v.to({ run: +(i >= 4) }, { dur: dur(2600), delay: 1700, ease: 'linear' });
    v.to({ play: +(i === LAST), draw: +(i === LAST) }, { dur: dur(900), delay: i === LAST ? 300 : 0 });
  }

  function frame() {
    const { g, W: wide, H } = ctx, i = ctx.step; g.clearRect(0, 0, wide, H); let on = false;
    if (v.shrink < 1) on = pyramid(g);
    if (v.shrink > 0.8 && v.play < 1) { g.save(); g.globalAlpha = 1 - v.play; world(g); total(g); g.restore(); }
    fan(g); past(g);
    if (i === 2) { const y = v.wave < 1 ? Math.round(lerp(1950, END, v.wave)) : PEAK; say(`${bn(W(y))} billion`, v.wave < 1 ? `people on 1 July ${y}` : `people in ${PEAK}: the peak of the UN’s medium projection`); }
    if (i === 3) say(`${fmt.num(bound(I, 0, 'pop', 0, END) / 1e9, 1)} to ${fmt.num(bound(I, 0, 'pop', 3, END) / 1e9, 1)} billion`, 'people in 2100: the middle 95 per cent of the UN’s runs');
    if (i === 4) say('+2.8%', 'average error of eleven UN projections for the year 2000');
    return on;
  }
  ctx.onPointer({
    move(p) {
      const old = aim; aim = null;
      if (ctx.step === 3 && v.grow === 1 && p.x > X(START) && p.x < plot.r + 8) { const k = clamp((p.x - X(START - 0.5)) / (X(START + 0.5) - X(START - 0.5)), 0, END - START), n = Math.min(END - START - 1, Math.floor(k)); let best = 14; lucky().forEach((q, i) => { const d = Math.abs(Y(lerp(q.total[n], q.total[n + 1], k - n) / 1e9) - p.y); if (d < best) { best = d; aim = i; } }); }
      if (ctx.step === 4 && v.run === 1 && p.x > plot.x && p.x < plot.r + 60) { let best = 12; MADE.forEach(([y, e], i) => { if (p.x < X(y) - 6) return; const d = Math.abs(E(e * clamp((p.x - X(y)) / (X(2000) - X(y)))) - p.y); if (d < best) { best = d; aim = i; } }); }
      if (old !== aim) ctx.invalidate();
    },
    leave() { aim = null; },
  });
  ui.button(ctx.controls('.again'), { label: 'Turn it again', kind: 'quiet', icon: 'again', on: () => { since = ctx.now - LEAD; seen = false; } });
  return { step, frame, resize };
}
