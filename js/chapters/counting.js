// Chapter 3: how to count a crowd.
// The same 400 people stroll in a square, two counts pass over them, they fall in twenty to a row with one corner missing, they shrink to a block that is
// counted a hundred times, and they walk to their age on an axis that lies down under three censuses. Then a hundred women step out of the bars and are asked.
// The first count finds 240 = 12 rows of 20, the second 180 = 9 columns of 20, so every group is a rectangle and the corner can only be 8 x 11.
// A count is a line that passes over the square and leaves a piece of itself with everybody it finds: the first lies under the feet, the second stands beside them.

import { clamp, lerp, ease, smooth, linear, fmt, text, line, dot, person, ageStrip, font, data, demog } from '../kit/index.js';

const N = 400, SIDE = 20, ROWS = 12, COLS = 9, TRIES = 100, HIDE = 80, FIRST = 0.6, SECOND = 0.45;
const SQUARE = 0, AGAIN = 1, FALL_IN = 2, CORNER = 3, HUNDRED = 4, WRONG = 5, AGED = 6, REGISTER = 7, MOTHERS = 8, PLAY = 9; // the steps
const FIELDS = [ // the four groups as blocks of the square: first column, first row, columns, rows
  { c: 0, r: 0, w: COLS, h: ROWS, say: ['on both', 'lists'], s: 'on both' },
  { c: COLS, r: 0, w: SIDE - COLS, h: ROWS, say: ['only on', 'the first'], s: 'first only' },
  { c: 0, r: ROWS, w: COLS, h: SIDE - ROWS, say: ['only on', 'the second'], s: 'second only' },
  { c: COLS, r: ROWS, w: SIDE - COLS, h: SIDE - ROWS, say: ['on neither', 'list'], s: 'on neither' },
];
const found1 = k => k < 2, found2 = k => k === 0 || k === 2;

/** The figure of the kit as a path, 100 px high for an adult, standing on (0, 0): 400 of them can then be filled, tilted or outlined in every frame. */
const figure = age => { const p = new Path2D(), pen = new Proxy(p, { get: (t, k) => (typeof t[k] === 'function' ? t[k].bind(t) : () => 0), set: () => true }); person(pen, 0, 0, 100, age, ''); return p; };

// ------------------------------------------------------------------------------------------------ the crowd

/** 400 ages become a street musician with an audience, a queue, families, friends, couples and people on their own.
 *  A group is {walk, m: [[age, dx, dy], ...]}, measured in body heights. */
function company(ages, r) {
  const pool = ages.slice().sort((a, b) => a - b), G = [];
  const take = (lo, hi) => { let a = pool.findIndex(x => x >= lo); if (a < 0) a = pool.length - 1; let b = pool.findIndex(x => x >= hi); if (b < 0) b = pool.length; return pool.splice(Math.min(pool.length - 1, a + Math.floor(r() * Math.max(1, b - a))), 1)[0]; };
  const some = (lo, hi) => pool.some(a => a >= lo && a < hi), add = (m, walk) => G.push({ m, walk });
  const ring = [[take(22, 34), 0, 0]];
  for (const [n, a, lo, hi] of [[14, 1.7, 3, 12], [20, 2.45, 9, 45], [27, 3.2, 20, 80]]) for (let i = 0; i < n; i++) { const t = ((i + r() * 0.3) / n) * 6.2832; ring.push([take(lo, hi), Math.cos(t) * a, Math.sin(t) * a * 0.54]); }
  add(ring); add(Array.from({ length: 12 }, (_, i) => [take(14, 78), (i - 5.5) * 0.5, Math.sin(i * 0.8) * 0.1]));
  while (some(0, 13)) {
    const kid = take(0, 13), kids = [kid]; if (r() < 0.55 && some(0, 13)) kids.push(take(0, 13)); const two = r() < 0.6, m = [[take(kid + 21, kid + 40), two ? -0.24 : -0.17, 0]];
    if (two) m.push([take(m[0][0] - 4, m[0][0] + 5), 0.24, 0.02]); kids.forEach((a, i) => m.push([a, two ? (i - (kids.length - 1) / 2) * 0.36 : 0.2 + i * 0.33, two ? 0.24 : 0.07])); add(m, r() < 0.3);
  }
  while (some(13, 20)) { const n = 2 + Math.floor(r() * 3), t0 = r() * 6; add(Array.from({ length: n }, (_, i) => [take(13, 20), Math.cos(t0 + (i / n) * 6.28) * 0.34, Math.sin(t0 + (i / n) * 6.28) * 0.24])); }
  while (pool.length) {
    const u = r(), a = take(18, 101), near = () => [take(a - 5, a + 6)];
    if (u < 0.34 || pool.length < 3) add([[a, 0, 0]], r() < 0.42); else if (u < 0.78) add([[a, -0.22, 0], [...near(), 0.22, 0.02]], r() < 0.34); else add([[a, -0.36, 0], [...near(), 0.02, 0.2], [...near(), 0.36, -0.04]]);
  }
  return G;
}

/** Where everybody stands in a square of W x H body heights: the largest groups first, each at the emptiest of some random places; at the end nobody stands on
 *  anybody's feet. With `before`, an earlier arrangement, people move only a few steps. `deep(y)` is the size of a person at depth y. */
function* settle(G, W, H, r, deep, before) {
  const x = new Float32Array(N), y = new Float32Array(N), C = []; let n = 0;
  for (const [k, q] of G.entries()) { if (k % 8 === 7) yield;
    let best = -1, at = [W / 2, H / 2], tries = k ? 34 : 1;
    while (tries--) {
      const b = before?.[k], t = r() * 6.2832, d = lerp(1.6, 5, r()), c = !k ? [W * (b ? 0.36 : 0.5), H * (b ? 0.58 : 0.53)] : b ? [b[0] + Math.cos(t) * d, b[1] + Math.sin(t) * d] : q.walk ? around(q, t, W, H) : [r() * W, r() * H];
      let room = 9; for (const [, dx, dy] of q.m) { const X = c[0] + dx, Y = c[1] + dy, s = deep(Y); if (X < 0.3 || X > W - 0.3 || Y < 0.95 || Y > H - 0.1) { room = -2; break; } for (let j = 0; j < n; j++) { const e = ((x[j] - X) ** 2 + ((y[j] - Y) * 1.7) ** 2) / (s * s); if (e < room) room = e; } }
      if (room > best) { best = room; at = c; if (!before) q.at = t; }
    }
    C.push(at); for (const [, dx, dy] of q.m) { x[n] = at[0] + dx; y[n++] = at[1] + dy; }
  }
  for (let pass = 0; pass < 14; pass++, yield) for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) { const dx = x[j] - x[i], dy = (y[j] - y[i]) * 1.7, want = 0.4 * deep(y[i]), dd = dx * dx + dy * dy; if (dd < want * want) { const d = Math.sqrt(dd) || 0.01, p = ((want - d) / d) * 0.3; x[i] -= dx * p; x[j] += dx * p; y[i] -= (dy * p) / 1.7; y[j] += (dy * p) / 1.7; } }
    x[i] = clamp(x[i], 0.3, W - 0.3); y[i] = clamp(y[i], 0.95, H - 0.1);
  }
  return { x, y, C };
}
/** strollers go round the square on ellipses, half of them each way */
const around = (q, t, W, H) => [W / 2 + Math.cos(t) * W * q.a, H * 0.53 + Math.sin(t) * H * q.b];

export default async function (ctx) {
  const { theme, ui } = ctx;
  const [world, india, heaping] = await Promise.all([data.country('WLD'), data.country('IND'), data.load('heaping')]);

  // ---------------------------------------------------------------- 400 people: who they are, who finds them, and where they fall in
  const folk = world.pop(data.EST), dice = demog.rng(1949), people = company(Array.from({ length: N }, (_, i) => demog.ageQuantile(folk, (i + 0.5) / N)), dice); await ctx.pause();
  const age = new Float32Array(N), group = new Uint8Array(N), kind = new Uint8Array(N); { let n = 0; people.forEach((q, k) => { q.a = lerp(0.3, 0.45, dice()); q.b = lerp(0.29, 0.39, dice()); q.turn = (dice() < 0.5 ? -1 : 1) * lerp(0.8, 1.2, dice()); for (const [a] of q.m) { age[n] = a; group[n++] = k; } }); }
  { const order = Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } let n = 0; FIELDS.forEach((f, k) => { for (let j = 0; j < f.w * f.h; j++) kind[order[n++]] = k; }); }
  const col = new Uint8Array(N), row = new Uint8Array(N), shape = Array.from({ length: 101 }, (_, a) => figure(a)), pale = Array.from(age, a => lerp(0.36, 0.17, a / 90));

  // ---------------------------------------------------------------- a hundred pairs of counts
  // Everybody keeps their luck in every try, so that a slider moves the pile instead of shuffling it. The luck of try 0 is made so that it repeats what the reader has seen.
  const story = { a: FIRST, b: SECOND, hide: 0, tie: false }, plan = { ...story }; let U, E;
  // `hide`: so many people avoid both counts. With `tie` one and the same luck decides both counts for two people in three.
  const saw = (e, t, i) => { const k = 2 * (t * N + i); return i < e.hide ? 0 : (U[k] < e.a) + 2 * (U[e.tie && i % 3 < 2 ? k : k + 1] < e.b); };
  const slot = i => col[i] * SIDE + row[i]; // who avoids both counts: the first columns of the block
  function deal(seed) {
    const r = demog.rng(seed); U = Float32Array.from({ length: TRIES * N * 2 }, r);
    for (let i = 0; i < N; i++) { const s = 2 * slot(i); U[s] = found1(kind[i]) ? U[s] * FIRST : FIRST + U[s] * (1 - FIRST); U[s + 1] = found2(kind[i]) ? U[s + 1] * SECOND : SECOND + U[s + 1] * (1 - SECOND); }
  }
  function count(e) {
    const list = Array.from({ length: TRIES }, (_, t) => { const n = [0, 0, 0, 0]; for (let i = 0; i < N; i++) n[saw(e, t, i)]++; const n1 = n[1] + n[3], n2 = n[2] + n[3], m = n[3]; return { n1, n2, m, est: demog.chapman(n1, n2, m) }; });
    const s = list.map(q => q.est).sort((p, q) => p - q), sum = f => list.reduce((p, q) => p + f(q), 0); return { ...e, list, lo: s[2], hi: s[96], max: s[99], mean: sum(q => q.est) / TRIES, agree: sum(q => q.m) / sum(q => q.n2) };
  }

  // ---------------------------------------------------------------- what moves
  const px = ctx.series(N), py = ctx.series(N), at = ctx.series(TRIES), up = ctx.series(TRIES); // people; estimates: value on the number line, place in the pile
  const v = ctx.values({ stroll: 1, out: 1, form: 0, axis: 0, turn: 1, strip: 0, dim: 0, women: 0, task: 0, s1: 0, s2: 0, line: 0, marks: 1, join: 0, gap: 0, here: 1, truth: 0, open: 0, guide: 0, frame: 0, close: 0, flick: 0, pile: 0, clock: 0, beat: 0, d0: 270, d1: 470, bin: 5, lo: 366, hi: 428, tile: 20, crowd: 1, b0: 0, b1: 0, b2: 0 });
  const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), gait = new Float32Array(N).map(() => dice() * 6), order = Array.from({ length: N }, (_, i) => i), lit = new Float32Array(N).fill(1);
  const tier = Array.from(age, (a, i) => { let n = 0; for (let j = 0; j < i; j++) n += (age[j] | 0) === (a | 0); return n; }); // place among the people of the same age
  let guess = null, walked = 0, seen = -1; const found = ctx.$('.found');

  // ---------------------------------------------------------------- places
  let R, A, B, F, K, u; // the square; two arrangements in it; the formation; the block; a body height
  const deep = y => lerp(0.8, 1.2, y);
  function* resize() {
    const b = ctx.box, head = ctx.phone ? 52 : ctx.compact ? 66 : 96;
    R = { x: ctx.compact ? 10 : 26, y: b.y + head - (ctx.compact ? 12 : 18) }; R.w = b.r - R.x + (ctx.compact ? 4 : 10); R.h = ctx.H - (ctx.compact ? 10 : 10 + ctx.H * 0.04) - R.y; /* beside the text the stage still stands that much too low when the first step is read */ u = Math.sqrt((R.w * R.h) / N);
    const W = R.w / u, H = R.h / u, r = demog.rng(7), size = y => deep(y / H), place = p => ({ C: p.C, x: p.x.map(x => R.x + x * u), y: p.y.map(y => R.y + y * u) });
    const a = yield* settle(people, W, H, r, size); A = place(a); B = place(yield* settle(people, W, H, r, size, a.C));
    // the formation: labels beside it where there is room, above and below it on a phone
    const side = !ctx.phone, top = b.y + head + (side ? 0 : 27), gap = ctx.phone ? 6 : 12, ch = (b.b - top - gap - (side ? 0 : 22)) / SIDE, cw = Math.min(ch * 0.96, (b.w - gap - (side ? 230 : 0)) / SIDE);
    F = { side, gap, cw, ch, y: top, w: cw * SIDE + gap, h: ch * SIDE + gap }; F.x = side ? (b.x + b.r - F.w) / 2 : b.cx - F.w / 2;
    line_up();
    const [most, rest] = ctx.phone ? [8, 129] : ctx.compact ? [9.5, 186] : [14, 202]; K = { p: Math.min(most, (b.h - rest) / SIDE), y: b.y + (ctx.compact ? 0 : -8) }; // in a low window the block gives way, not the pile of estimates below it
    places(); if (ctx.step < 0) { px.set(A.x); py.set(A.y); } else step(ctx.step, ctx.step);
  }
  /** Everybody gets a place in the block of their group, close to where they stood: the back of the crowd becomes the back rows, the left the left columns. */
  function line_up() { FIELDS.forEach((f, k) => { const q = order.filter(i => kind[i] === k).sort((i, j) => B.y[i] - B.y[j]); for (let r = 0; r < f.h; r++) q.slice(r * f.w, (r + 1) * f.w).sort((i, j) => B.x[i] - B.x[j]).forEach((i, c) => { col[i] = f.c + c; row[i] = f.r + r; }); }); deal(seed); }
  const inRow = i => F.x + (col[i] + 0.5) * F.cw, inCol = i => F.y + (row[i] + 1) * F.ch - F.ch * 0.1;

  // ---------------------------------------------------------------- drawing: people
  /** the reader is one of the 88 whom nobody saw */
  let mine = -1; const find_me = () => { mine = -1; if (!ctx.you.get()) return; const a = ctx.you.age(); for (let i = 0; i < N; i++) if (kind[i] === 3 && (mine < 0 || Math.abs(age[i] - a) < Math.abs(age[mine] - a))) mine = i; }; find_me();
  function crowd(g, dt) {
    if (v.crowd <= 0.01) return false; let busy = false; const f = v.form, still = ctx.still || dt === 0;
    if (v.stroll > 0.01 && !ctx.still) { walked += (dt / 1000) * v.stroll; busy = true; }
    const L1 = sweep1(), L2 = sweep2(), cur = trying(), W = R.w / u, H = R.h / u;
    for (let i = 0; i < N; i++) {
      let x = px.v[i], y = py.v[i]; const q = people[group[i]];
      if (q.walk && v.out > 0) { const w = (0.63 * q.turn) / ((q.a * W + q.b * H) / 2), c = around(q, q.at, W, H), d = around(q, q.at + w * walked, W, H); x += (d[0] - c[0]) * u * v.out; y += (d[1] - c[1]) * u * v.out; }
      if (col[i] >= COLS) x += F.gap * v.gap; if (row[i] >= ROWS) y += F.gap * v.gap;
      let s = f <= 1 ? lerp(u * deep((y - R.y) / R.h), F.ch * 0.9, f) : lerp(F.ch * 0.9, K.p * 0.94, f - 1);
      const to_age = v.axis > 0 ? ease.inOut(clamp(v.axis * 1.5 - age[i] / 200)) : 0; if (to_age) { const [ex, ey] = on_axis(Math.min(age[i], AGES - 1) + 0.5, (tier[i] + 0.4) * (ctx.phone ? 4 : 7)); x = lerp(x, ex, to_age); y = lerp(y, ey, to_age); s = lerp(s, ctx.phone ? 4.5 : 7.5, to_age); }
      const way = still ? 0 : Math.hypot(x - X[i], y - Y[i]); if (way < s * 3) gait[i] += Math.min(way / (s * 0.17), dt * 0.02); X[i] = x; Y[i] = y; Z[i] = s;
      if (v.flick > 0) { const to = saw(E, cur, slot(i)) ? 1 : 0; lit[i] = ctx.still ? to : to + (lit[i] - to) * Math.exp(-dt / 85); if (Math.abs(lit[i] - to) > 0.01) busy = true; }
    }
    order.sort((i, j) => Y[i] - Y[j]);
    const d = ctx.dpr, join = v.join, thick = lerp(Math.max(1.4, u * 0.075), Math.max(1.2, F.ch * 0.07), Math.min(1, f)); g.save();
    for (const i of order) {
      const k = kind[i], x = X[i], y = Y[i], s = Z[i], one = smooth((L1 - y) / (u * 0.5)), two = smooth((L2 - x) / (u * 0.5)), late = k === 3 ? arrival(i) : 1; if (late <= 0) continue;
      let c = found1(k) ? 1 : 1 - one; if (found2(k)) c = Math.max(c, two); c = Math.max(c, v.truth); if (v.flick > 0) c = lerp(c, lit[i], v.flick);
      if (v.marks > 0.01 && f <= 1) { // the pieces of line that the counts have left; in the formation they join up into the rules of a table
        const by = y + s * 0.07; g.globalAlpha = v.marks; g.fillStyle = theme.ink;
        if (found1(k) && one > 0) { const w = lerp(s * 0.27, F.cw / 2 + 0.5, join) * one; g.fillRect(x - w, by - thick / 2, w * 2, thick); }
        if (found2(k) && two > 0) { const h = lerp(s * 0.74, F.ch + 0.5, join) * two, bx = x + lerp(s * 0.27, F.cw / 2, join); g.fillRect(bx - thick / 2, by + thick / 2 - h, thick, h); }
      }
      const from = (1 - late) * (k === 3 ? 1 : 0), swing = still ? 0 : Math.sin(gait[i]) * 0.055, idle = v.stroll > 0.01 && !ctx.still ? Math.sin(walked * (0.7 + (i % 7) * 0.13) + i) * 0.022 * v.stroll : 0, t = (d * s) / 100, cos = Math.cos(swing + idle), sin = Math.sin(swing + idle);
      g.globalAlpha = v.crowd * lerp(pale[i], 1, c) * smooth(late * 2.5); g.fillStyle = i === mine ? theme.you : theme.age(age[i]);
      const xx = x + from * F.cw * 5, yy = y + from * F.ch * 1.5 - Math.abs(swing) * s * 0.4;
      if (s < 9) { g.setTransform(d, 0, 0, d, 0, 0); g.beginPath(); g.arc(xx, yy - s * 0.45, s * 0.42, 0, 6.2832); g.fill(); } else { g.setTransform(t * cos, t * sin, -t * sin, t * cos, xx * d, yy * d); g.fill(shape[Math.min(100, age[i] | 0)]); g.setTransform(d, 0, 0, d, 0, 0); }
    }
    g.restore(); return busy;
  }
  /** the 88 leave to the right when the others fall in, and come back from there, one into each outline */
  const arrival = i => ease.out(clamp((v.here * 1500 - (row[i] - ROWS) * 45 - (SIDE - col[i]) * 38) / 700));

  const sweep1 = () => lerp(R.y + u * 0.6, R.y + R.h + u * 0.8, v.s1), sweep2 = () => lerp(R.x - u * 0.6, R.x + R.w + u * 0.8, v.s2);
  /** the two counts: a line that passes over the square, below the words */
  function sweeps(g) {
    for (const [s, k] of [[v.s1, 0], [v.s2, 1]]) { if (s <= 0 || s >= 1) continue; g.save(); g.globalAlpha = smooth(s * 12) * smooth((1 - s) * 12);
      if (k) { const x = sweep2(); line(g, x, R.y + (ctx.compact ? 7 : -1), x, ctx.H, theme.ink, 3); } else { const y = sweep1(); line(g, 0, y, R.x + R.w + 14, y, theme.ink, 3); }
      g.restore(); }
  }

  // ---------------------------------------------------------------- drawing: the head line
  const slim = () => ctx.box.w < 290, big = () => (ctx.phone ? (slim() ? 25 : 30) : ctx.compact ? 40 : 62), small = () => (ctx.phone ? 13 : ctx.compact ? 15 : 17);
  function heading(g, j, value, caption, { alpha = 1, color = theme.ink, one, two, wide } = {}) {
    if (alpha <= 0.01) return; const b = ctx.box, x = b.x + j * (wide || (ctx.phone ? (slim() ? 70 : 86) : ctx.compact ? 158 : 208)), y = b.y + (ctx.phone ? 10 : ctx.compact ? 14 : 18), S = big(), t = small(); g.save(); g.globalAlpha = alpha;
    const w = text(g, value, x, y + S * 0.5, { size: S, weight: 800, face: 'display', color });
    if (one || two) { const h = S * 0.62, X = x + w + S * 0.34, Y = y + S * 0.46; g.fillStyle = theme.ink3; g.translate(X, Y); g.scale(h / 100, h / 100); g.fill(shape[30]); g.setTransform(ctx.dpr, 0, 0, ctx.dpr, 0, 0); const q = Math.max(2, h * 0.09); g.fillStyle = theme.ink; if (one) g.fillRect(X - h * 0.27, Y + h * 0.07 - q / 2, h * 0.54, q); if (two) g.fillRect(X + h * 0.27 - q / 2, Y + h * 0.07 + q / 2 - h * 0.8, q, h * 0.8); }
    text(g, caption, x + 1, y + S * 0.5 + t * 1.35, { size: t, color: theme.ink2 }); g.restore();
  }
  function head(g) {
    const go = smooth(v.s1 * 9), first = smooth(v.s1 * 12 - (guess ? 1.2 : 0.7)), over = 1 - smooth(v.s2 * 20), second = smooth(v.s2 * 10 - 0.5), then = smooth(v.s2 * 10 - 1.2), square = 1 - smooth(v.form * 3); let n1 = 0, n2 = 0, m = 0;
    if (square > 0) {
      const L1 = sweep1(), L2 = sweep2(); for (let j = 0; j < N; j++) { const a = found1(kind[j]) && Y[j] < L1, b = found2(kind[j]) && X[j] < L2; n1 += a; n2 += b; m += a && b; }
      if (guess) heading(g, go, fmt.int(guess), 'your guess', { alpha: square * over, color: theme.you }); // makes room for the count and stands beside it
      else heading(g, 0, '?', 'people', { alpha: square * (1 - smooth(v.s1 * 20)) });
      heading(g, 0, String(n1), ctx.phone ? 'first count' : 'in the first count', { alpha: square * first, one: true });
      heading(g, 1, String(n2), ctx.phone ? 'second' : 'in the second', { alpha: square * then, two: true }); // when the question mark has left their place
      heading(g, 2, String(m), slim() ? 'on both' : 'on both lists', { alpha: square * then, one: true, two: true });
      heading(g, lerp(!guess ? 1 : ctx.phone && guess > 999 ? 2.3 : 2, 3, second), '?', second < 0.02 ? 'missed' : ctx.phone ? 'on neither' : 'on neither list', { alpha: square * first, color: theme.ink3 });
    }
    if (v.close > 0) { heading(g, 0, '400', ctx.phone ? 'people' : 'people in the square', { alpha: v.close * (1 - smooth((v.form - 1) * 3)) }); if (guess) heading(g, 1, fmt.int(guess), 'your guess', { alpha: v.close * (1 - smooth((v.form - 1) * 3)), color: theme.you, wide: ctx.phone ? 130 : 230 }); }
  }

  // ---------------------------------------------------------------- drawing: four fields, one of them empty
  function fields(g) {
    const k = clamp(v.open) * (1 - smooth((v.form - 1) * 4)); if (k <= 0.01) return; const { cw, ch } = F, gap = F.gap * v.gap;
    const box = f => ({ x: F.x + f.c * cw + (f.c ? gap : 0), y: F.y + f.r * ch + (f.r ? gap : 0), w: f.w * cw, h: f.h * ch });
    const c = box(FIELDS[3]);
    g.save(); g.globalAlpha = k;
    // rows from the left and columns from above run on into the gap; where they cross, somebody must have stood
    const run = v.guide * (1 - v.close); if (run > 0) { g.strokeStyle = theme.ink3; g.lineWidth = 1.2; g.setLineDash([2, 4]); g.beginPath(); for (let r = 0; r < 8; r++) { const y = c.y + (r + 0.5) * ch, p = ease.out(clamp(v.guide * 1.6 - r * 0.07)); g.moveTo(c.x - gap, y); g.lineTo(c.x - gap + (c.w + gap) * p, y); } for (let q = 0; q < SIDE - COLS; q++) { const x = c.x + (q + 0.5) * cw, p = ease.out(clamp(v.guide * 1.6 - q * 0.05)); g.moveTo(x, c.y - gap); g.lineTo(x, c.y - gap + (c.h + gap) * p); } g.globalAlpha = k * smooth(v.guide * 5) * (1 - v.close); g.stroke(); g.setLineDash([]); }
    let shown = 0; g.strokeStyle = theme.ink; g.lineJoin = 'round';
    for (let r = 0; r < 8; r++) for (let q = 0; q < 11; q++) { const p = clamp(v.frame * 1.5 - (r + q) / 34); if (p <= 0) continue; if (p > 0.3) shown++; const s = ch * 0.9 * lerp(0.6, 1, ease.outBack(p)), d = ctx.dpr; g.setTransform((d * s) / 100, 0, 0, (d * s) / 100, (c.x + (q + 0.5) * cw) * d, (c.y + (r + 1) * ch - ch * 0.1) * d); g.globalAlpha = k * smooth(p * 2); g.lineWidth = (ctx.phone ? 1 : 1.4) / (s / 100); g.fillStyle = theme.ground; g.fill(shape[30]); g.stroke(shape[30]); }
    g.setTransform(ctx.dpr, 0, 0, ctx.dpr, 0, 0); g.globalAlpha = k;
    const ask = 1 - smooth(v.guide * 4); text(g, '?', c.x + c.w / 2, c.y + c.h / 2, { size: c.h * 0.62, weight: 800, face: 'display', color: theme.ink3, align: 'center', base: 'middle', alpha: ask * smooth((v.open - 0.8) * 5) });
    FIELDS.forEach((f, j) => {
      const q = box(f), a = j === 3 ? smooth(v.frame * 4) : 1, value = String(j === 3 ? shown : f.w * f.h); if (a <= 0) return;
      if (F.side) { const S = big() * 0.78, left = !f.c, x = left ? q.x - 18 : q.x + q.w + 18, y = q.y + q.h / 2, o = { align: left ? 'right' : 'left', alpha: a }; text(g, value, x, y, { ...o, size: S, weight: 800, face: 'display', color: theme.ink }); f.say.forEach((s, l) => text(g, s, x, y + small() * (1.5 + l * 1.2), { ...o, size: small(), color: theme.ink2 })); }
      else { const y = f.r ? q.y + q.h + 21 : q.y - 8, wide = (s, ...f) => { g.font = font(...f); return g.measureText(s).width; }; g.save(); const w = wide(value, 21, 800, 'display') + 5, s = w + 4 + wide(f.s, 13) > q.w + F.gap ? f.s.replace(/^on | only$/, '') : f.s, x = f.c ? q.x + 4 : q.x + Math.min(0, q.w + gap - w - 4 - wide(s, 13)); g.restore(); text(g, value, x, y, { size: 21, weight: 800, face: 'display', color: theme.ink, alpha: a }); text(g, s, x + w, y, { size: 13, color: theme.ink2, alpha: a }); } // where the left half is narrower than its label, the label begins before it
    });
    g.restore();
  }

  // ---------------------------------------------------------------- drawing: a hundred estimates
  const SCALE = { story: { d0: 270, d1: 470, bin: 5, ticks: [300, 350, 400, 450] }, play: { d0: 60, d1: 580, bin: 10, ticks: [100, 200, 300, 400, 500] } }, FALL = 480, RUN = 4600;
  const when = t => RUN * Math.sqrt(t / TRIES), trying = () => (v.clock < 1 ? Math.min(TRIES - 1, Math.floor(TRIES * ((v.clock * (RUN + FALL)) / RUN) ** 2)) : Math.max(0, Math.round(TRIES - 1 - v.beat)));
  let scale, base, H;
  /** puts the hundred estimates in their places */
  function stack(e, how, dur, stagger = 0) {
    E = e; const s = SCALE[how], n = {}, val = [], pos = []; let top = 1; for (const { est } of e.list) { const b = clamp(Math.round(est / s.bin) * s.bin, s.d0 + s.bin, s.d1 - s.bin); val.push(b); pos.push((n[b] = (n[b] || 0) + 1) - 1); top = Math.max(top, n[b]); }
    const o = { dur, stagger }; at.to(val, o); up.to(pos, o); v.to({ d0: s.d0, d1: s.d1, bin: s.bin }, { dur }); const q = (s.bin / (s.d1 - s.d0)) * ctx.box.w; v.to({ tile: Math.min(q, (H - K.y - K.p * SIDE - (ctx.phone ? 40 : 70)) / top) }, { dur: dur * 0.7 }); v.to({ lo: e.lo, hi: e.hi }, { dur, delay: stagger ? 500 : 0 }); scale = s;
  }
  function pile(g) {
    const b = ctx.box, x = linear([v.d0, v.d1], [b.x, b.r]); if (v.pile <= 0.01) return; const q = (v.bin / (v.d1 - v.d0)) * b.w, t = v.tile, kx = x(400), ky = K.y + K.p * SIDE, z = ctx.compact ? 13 : 15; g.save(); g.globalAlpha = v.pile;
    line(g, b.x, base, b.r, base, theme.ink3, 1.5); for (const k of scale.ticks) { line(g, x(k), base, x(k), base + 6, theme.ink3, 1.5); text(g, String(k), x(k), base + 8 + z, { size: z, color: theme.ink2, align: 'center' }); }
    line(g, kx, ky + 8, kx, base, theme.ink, 2); text(g, ctx.phone ? 'truth: 400' : 'the truth: 400', kx + 8, ky + (ctx.phone ? 18 : 28), { size: ctx.phone ? 13.5 : 17, weight: 700, color: theme.ink, halo: theme.ground });
    const T = v.clock * (RUN + FALL), clean = ctx.phone ? 1 : 1.5;
    for (let j = 0; j < TRIES; j++) {
      const p = v.clock >= 1 ? 1 : clamp((T - when(j)) / FALL); if (p <= 0) continue; const X = lerp(kx, x(at.v[j]), smooth(p)), Y = lerp(ky - q, base - (up.v[j] + 1) * t, p * p), w = q - clean, h = Math.max(0.8, t - clean);
      g.fillStyle = j ? theme.ink : theme.accent; g.beginPath(); const l = X - w / 2;
      if (h > 5) { g.moveTo(l, Y); g.lineTo(l + w, Y); g.lineTo(l + w, Y + h * 0.58); g.lineTo(l + w * 0.45, Y + h * 0.58); g.lineTo(l + w * 0.45, Y + h); g.lineTo(l, Y + h); g.closePath(); } else g.rect(l, Y, w, h); g.fill();
    }
    const done = v.clock >= 1 ? 1 : 0, lo = x(v.lo), hi = x(v.hi), by = base + (ctx.compact ? 32 : 40); if (done) { line(g, lo, by, hi, by, theme.ink, 2.5); line(g, lo, by - 6, lo, by + 6, theme.ink, 2.5); line(g, hi, by - 6, hi, by + 6, theme.ink, 2.5); text(g, `95 of 100: ${fmt.int(v.lo)} to ${fmt.int(v.hi)}`, clamp((lo + hi) / 2, b.x + 80, b.r - 80), by + (ctx.compact ? 19 : 24), { size: ctx.phone ? 13.5 : 16, weight: 600, color: theme.ink, align: 'center' }); }
    if (v.task > 0) { // how well the two lists agree, and the answer to the task
      const S = big() * 0.78, z = small(), y = K.y + S * 0.8; g.globalAlpha = v.pile * v.task; text(g, fmt.pct(E.agree), b.x, y, { size: S, weight: 800, face: 'display', color: theme.ink }); (ctx.phone ? ['of the second list', 'is on the first'] : ['of the second list', 'is on the first list too']).forEach((s, l) => text(g, s, b.x + 1, y + z * (1.45 + l * 1.25), { size: z, color: theme.ink2 }));
      if (done && missed()) (ctx.compact ? ['All 100 miss, yet the', 'lists agree better', 'than before.'] : ['All 100 estimates miss,', 'yet the lists agree better', 'than before.']).forEach((s, l) => text(g, s, b.x + 1, y + z * (4.6 + l * 1.3), { size: z, weight: 700, color: theme.ink }));
    }
    g.restore();
  }

  // ---------------------------------------------------------------- drawing: three censuses
  const AGES = 90, rows = [['IND', 1991], ['IND', 2011], ['SWE', 2011]].map(([id, y], j) => { const c = heaping.censuses.find(c => c.id === id && c.year === y), all = c.n.reduce((p, q) => p + q, 0) + (c.open || 0); return { c, j, share: Array.from(c.n, x => (100 * x) / all) }; });
  let ax, unit, rowBase;
  /** The axis of age stands upright, as in the first chapter, and lies down about its lower end. A place on it: age, and height above it. */
  function on_axis(a, up) { const t = (v.turn * Math.PI) / 2, x0 = ax(0) + v.turn * (ctx.phone ? 34 : 60), y0 = rowBase[2], long = lerp(ax(AGES) - ax(0), y0 - ctx.box.y, v.turn), d = (a / AGES) * long, c = Math.cos(t), s = Math.sin(t); return [x0 + d * c - up * s, y0 - d * s - up * c]; }
  function strip(g) {
    if (v.strip <= 0.01) return; const z = ctx.phone ? 13 : 14, [x0, y0] = on_axis(0, 0), [x1, y1] = on_axis(AGES, 0); g.save(); g.globalAlpha = v.strip; g.translate(x0, y0); g.rotate(-v.turn * Math.PI / 2); ageStrip(g, 0, Math.hypot(x1 - x0, y1 - y0), 1, theme, { to: AGES }); g.restore();
    for (let a = 0; a <= AGES; a += 10) { const [x, y] = on_axis(a + 0.5 * (1 - v.turn), -lerp(z + 9, 16, v.turn)); text(g, a ? String(a) : ctx.phone ? '0' : 'age 0', Math.min(x, ctx.box.r - 4), y + v.turn * 5, { size: z, color: theme.ink2, align: v.turn > 0.5 ? 'left' : 'center', alpha: v.strip }); }
  }
  function censuses(g) {
    const grow = [v.b0, v.b1, v.b2]; if (Math.max(...grow) <= 0) return; const b = ctx.box, w = ax(1) - ax(0); g.save();
    for (const { c, j, share } of rows) {
      const k = grow[j], y0 = rowBase[j], here = c.register ? 1 : 1 - 0.82 * v.dim; if (k <= 0) continue; const a1 = smooth(k * 4) * here; g.globalAlpha = here; const name = `${c.name} ${c.year}`; line(g, b.x, y0 + 0.75, b.r, y0 + 0.75, theme.ink3, 1.5);
      for (let a = 0; a < AGES; a++) { const h = share[a] * unit * ease.out(clamp(k * 2 - a / AGES)); g.fillStyle = theme.age(a + 0.5); g.fillRect(ax(a) + w * 0.08, y0 - h, w * 0.84, h); }
      const top = y0 - Math.max(...share) * unit, size = ctx.phone ? 13 : 16, index = `Whipple’s index ${Math.round(c.whipple)}`, o = { size, color: theme.ink2, align: 'right', halo: theme.ground }; g.globalAlpha = a1;
      g.font = font(size); const from = Math.floor((b.r - g.measureText(index).width - 4 - ax(0)) / w), low = j && y0 - Math.max(...share.slice(from)) * unit < top + (ctx.phone ? 36 : 60); // the bars under the words reach up to them: the words go above the row, in one line
      if (c.register || low) { const said = c.register ? 'nobody was asked, ' : 'people were asked, ', w = text(g, !ctx.phone ? said + index : c.register ? `${said}index ${Math.round(c.whipple)}` : index, b.r, top - 7, o); text(g, name, b.r - w - 8, top - 7, { size: ctx.phone ? 15 : 19, weight: 700, color: theme.ink, align: 'right' }); }
      else { text(g, name, b.r, top + 16, { size: ctx.phone ? 15 : 19, weight: 700, color: theme.ink, align: 'right' }); (ctx.phone ? [index] : ['people were asked', index]).forEach((s, l) => text(g, s, b.r, top + 16 + (l + 1) * (ctx.phone ? 16 : 20), o)); }
      g.globalAlpha = 1;
    }
    // the two neighbours
    const q = rows[0], say = smooth(v.b0 * 4 - 3) * (1 - v.dim), s30 = q.share[30] * unit, s31 = q.share[31] * unit, y = rowBase[0], x30 = ax(30.5), x31 = ax(31.5), sz = ctx.phone ? 13 : 16; g.globalAlpha = say;
    text(g, slim() ? '34.4m said 30' : '34.4 million said 30', x30 - w, y - s30 + sz * 0.3, { size: sz, weight: 600, color: theme.ink, align: 'right', halo: theme.ground }); line(g, x31, y - s31 - 2, x31, y - s30 - 4, theme.ink, 1.5); line(g, x31, y - s30 - 4, x31 + 10, y - s30 - 4, theme.ink, 1.5); text(g, slim() ? '2.9m said 31' : '2.9 million said 31', x31 + 14, y - s30 + sz * 0.3 - 4, { size: sz, weight: 600, color: theme.ink, halo: theme.ground });
    g.restore();
  }

  // ---------------------------------------------------------------- a hundred women
  // Invented women, real rates: India 1991. Every woman has lived so many years since her 15th birthday, in each of them she had a child with the probability of
  // that age, and each child has been exposed to the death rates of its first years for as long as it has been born.
  const YEAR = 1991, WOMEN = 100, births = india.asfr(YEAR), table = demog.lifeTable(india.mx(YEAR)), dead_by = x => 1 - demog.lxAt(table, x) / table.lx[0];
  const open = ctx.series(WOMEN); let women, queue, born, lost, G, pointed = -1, by_hand = false, crop = CROP;
  function invite(seed) {
    const r = demog.rng(seed); queue = []; women = Array.from({ length: WOMEN }, () => { const a = 20 + 5 * r(), kids = []; for (let x = 14; x < a; x += 0.1) if (r() < births[x | 0] * 0.1) kids.push(r() < dead_by(a - x)); return { age: a, kids: kids.sort((p, q) => p - q) }; });
    born = women.reduce((n, w) => n + w.kids.length, 0); lost = women.reduce((n, w) => n + w.kids.filter(d => d).length, 0);
  }
  invite(crop);
  const asked = () => { const s = new Set(queue); return Array.from({ length: WOMEN }, (_, i) => +s.has(i)); };
  /** everybody who has not been asked yet: the first few slowly, the others faster and faster */
  function ask_all(wait = 0, now = false) {
    const from = queue.length; for (let i = 0; i < WOMEN; i++) if (!queue.includes(i)) queue.push(i);
    const turn = []; queue.forEach((i, k) => { turn[i] = k < from ? 0 : wait + 4300 * Math.sqrt((k - from) / WOMEN); }); open.to(asked(), { dur: now ? 0 : 900, stagger: now ? 0 : i => turn[i] });
  }
  function places() {
    const b = ctx.box, p = ctx.phone, top = b.y + (p ? 32 : ctx.compact ? 40 : 50), left = p ? 0 : ctx.compact ? 130 : 190, step = (b.w - left) / 62, tracks = Math.max(p ? 124 : ctx.compact ? 158 : 190, (p ? 90 : 105) + 6 * step), tall = b.b - tracks - top, n = tall < 120 ? 20 : 10; // two rows of dots, three high, and the lines below them; on a low stage the women stand in five rows, or they would be too small to see
    G = { top, n, w: b.w / n, h: (tall * n) / WOMEN, y1: b.b - tracks + (p ? 26 : 34), step, x: b.x + left };
    G.y2 = G.y1 + G.step * 3 + (p ? 24 : 26); G.s = Math.min(G.h * 0.84, 46);
  }
  const stand = i => [ctx.box.x + ((i % G.n) + 0.5) * G.w - Math.min(G.w * 0.28, G.s * 0.55), G.top + (((i / G.n) | 0) + 1) * G.h - G.h * 0.06];
  const pool = (k, y) => [G.x + (((k / 3) | 0) + 0.5) * G.step, y + ((k % 3) + 0.5) * G.step];
  function mothers(g) {
    if (v.women <= 0.01) return; const b = ctx.box, d = ctx.dpr, z = small(), p = ctx.phone, r = Math.max(1.8, G.step * 0.4), ink = { size: z, color: theme.ink2 }; g.save(); const show = smooth(v.women * 3 - 2);
    const fig = (a, x, y, s, alpha = 1) => { g.globalAlpha = alpha; g.fillStyle = theme.age(a); g.setTransform((d * s) / 100, 0, 0, (d * s) / 100, x * d, y * d); g.fill(shape[a | 0]); g.setTransform(d, 0, 0, d, 0, 0); };
    // the key
    const y0 = b.y + (p ? 4 : 2), tight = p || b.w < 640; g.globalAlpha = show; const w0 = text(g, tight ? 'India 1991' : '100 women aged 20 to 24, India 1991', b.x, y0 + z * 0.4, { size: z, weight: 700, color: theme.ink }); text(g, b.w < 330 ? 'invented, real rates' : tight ? 'invented women, real rates' : 'Invented women, real rates.', b.x + w0 + 10, y0 + z * 0.4, ink);
    const kx = b.r - (p ? 92 : 128); fig(2, kx, y0 + z * 0.45, p ? 40 : 52, show); g.globalAlpha = show; text(g, 'alive', kx + 9, y0 + z * 0.4, ink); dot(g, kx + (p ? 50 : 68), y0 + z * 0.08, p ? 3 : 4, theme.age(0)); text(g, 'died', kx + (p ? 58 : 78), y0 + z * 0.4, ink);
    // the women step out of the bars of their ages; her children open beside her and are counted below, all in the first pool, those alive in the second
    let n = 0, alive = 0, died = 0, N1 = 0, N2 = 0, N3 = 0, aloud = -1; const gx = k => Math.min(G.s * 0.33, G.n > 10 ? (G.w - G.s * 0.53) / k : (G.w * 0.66) / 5), say = [];
    queue.concat(women.map((_, i) => i).filter(i => !queue.includes(i))).forEach((i, k) => {
      const w = women[i], [x, y] = stand(i), t = ease.inOut(clamp(v.women * 1.7 - (i % G.n) / (2.6 * G.n) - ((i / G.n) | 0) / 26)), o = open.v[i], X0 = lerp(ax(w.age), x, t), Y0 = lerp(rowBase[0], y, t); fig(w.age, X0, Y0, G.s * lerp(0.5, 1, t), smooth(v.women * 6) * (o > 0 || queue.length < 1 ? 1 : 0.8));
      w.kids.forEach((dead, j) => {
        const a = ease.out(clamp(o * 3 - j * 0.2)), fly = ease.inOut(clamp(o * 2 - 1)), cx = x + G.s * 0.36 + j * gx(w.kids.length), k1 = n++, k2 = dead ? born - 1 - died++ : alive++; if (a <= 0) return;
        if (dead) { g.globalAlpha = a * v.women; dot(g, cx, y - G.s * 0.07, Math.max(1.8, G.s * 0.075), theme.age(0)); } else fig(1.5, cx, y, G.s * a, v.women);
        if (fly <= 0) return; if (fly > 0.97) { N1++; dead ? N3++ : N2++; } g.globalAlpha = show; const at = pool(k1, G.y1), to = pool(k2, G.y2); if (dead) to[0] += G.step; const from = [cx, y - G.s * 0.12];
        dot(g, lerp(from[0], at[0], fly), lerp(from[1], at[1], fly), r, theme.age(0)); dot(g, lerp(from[0], to[0], fly), lerp(from[1], to[1], fly), r, theme.age(1));
      });
      if (o > 0.05 && (i === pointed || (by_hand && k === queue.length - 1))) say.push(i); else if (o > 0.05 && o < 1 && k < 4 && !by_hand && !ctx.still) aloud = i;
    });
    g.globalAlpha = show; [[N1, 'children born', G.y1], [N2, 'are alive', G.y2]].forEach(([k, s, y]) => {
      if (p) { const w = text(g, String(k), b.x, y - 5, { size: 17, weight: 800, face: 'display', color: theme.ink }); text(g, s, b.x + w + 5, y - 5, ink); }
      else if (!ctx.compact && G.y2 - G.y1 < 56) { const w = text(g, String(k), b.x, y + G.step * 1.5 + 10, { size: 30, weight: 800, face: 'display', color: theme.ink }); text(g, s, b.x + w + 7, y + G.step * 1.5 + 10, ink); }
      else { const S = ctx.compact ? 26 : 34; text(g, String(k), b.x, y + G.step * 1.5 + S * 0.1, { size: S, weight: 800, face: 'display', color: theme.ink }); text(g, s, b.x, y + G.step * 1.5 + S * 0.1 + z * 1.15, ink); }
    });
    const all = queue.length === WOMEN && open.v.every(o => o >= 1), x1 = pool(born - 1, 0)[0] + G.step * 1.6, x2 = pool(born - lost, 0)[0] + G.step * 0.4, y = G.y2 + G.step * 3 + 5, yy = b.b + (p ? 4 : 8);
    if (all) { line(g, x2, y, x1, y, theme.ink, 2.5); line(g, x2, y - 4, x2, y + 4, theme.ink, 2.5); line(g, x1, y - 4, x1, y + 4, theme.ink, 2.5); text(g, `${N3} have died: ${Math.round((100 * lost) / born)} in 100`, x1, y + z + 7, { size: z, weight: 700, color: theme.ink, align: 'right' }); text(g, `${p ? 'UN estimate for' : 'The UN’s estimate for all of'} India in 1991: ${Math.round(100 * dead_by(2))} in 100 die before their second birthday`.replace(p ? ' die before their second birthday' : ' ', p ? ' before age 2' : ' '), b.r, yy, { ...ink, align: 'right' }); }
    else if (N1 < 1 || by_hand) text(g, p ? 'Tap a woman.' : 'Tap a woman to ask her.', b.x, yy, ink);
    if (aloud >= 0) say.push(aloud); for (const i of new Set(say)) { const w = women[i], [x, y] = stand(i), k = w.kids.length, a = w.kids.filter(q => !q).length, s = k ? `${k} born, ${a} alive` : 'no children', half = (s.length * z) / 4; text(g, s, clamp(x + G.w * 0.2, b.x + half, b.r - half), y - G.s - 4, { size: z, weight: 700, color: theme.ink, align: 'center', halo: theme.ground }); }
    g.restore();
  }
  const woman_at = ({ x, y }) => { if (ctx.step !== MOTHERS || !G) return -1; const c = Math.floor((x - ctx.box.x) / G.w), r = Math.floor((y - G.top) / G.h); return c >= 0 && c < G.n && r >= 0 && r < WOMEN / G.n ? r * G.n + c : -1; };
  ctx.onPointer({
    move(p) { const i = woman_at(p); if (i !== pointed) { pointed = i; ctx.cursor(i < 0 ? '' : 'pointer'); } }, leave() { pointed = -1; },
    tap(p) { const i = woman_at(p); pointed = i; if (i < 0) return; if (open.v[i] <= 0) { queue = queue.filter(k => open.v[k] > 0); by_hand = true; queue.push(i); } open.to(asked(), { dur: 900 }); ctx.invalidate(); },
  });

  // ---------------------------------------------------------------- controls
  const soft = t => t - Math.sin(t * 6.2832) / 14; // nearly constant speed, but no jerk at either end
  /** everybody stops, and the first count passes over the square; a count that has been left half-way goes on from there */
  function first_count(delay) {
    const begun = v.s1 > 0; if (!begun) v.set({ stroll: 1, s1: 0 });
    v.to({ stroll: 0 }, { dur: 350, delay: begun ? 0 : delay }); v.to({ s1: 1 }, { dur: 2300 * (1 - v.s1), delay: begun ? 0 : delay + 350, ease: soft });
  }
  const WAIT = 9000, guesser = ui.range(ctx.controls('.guess'), { label: 'Your guess', min: 0, max: 1000, step: 10, value: 0, format: x => (x ? fmt.int(x) : '?'), on: x => { guess = x || null; if (ctx.step === SQUARE) first_count(WAIT); } });
  guesser.input.addEventListener('change', () => { if (ctx.step === SQUARE) first_count(700); }); // the hand has let go of the slider
  const ask_box = ui.row(ctx.controls('.mothers'));
  ui.button(ask_box, { label: 'Ask everybody', on: () => { by_hand = false; if (open.v.every(o => o === open.v[0])) { invite(crop); open.set(new Array(WOMEN).fill(0)); } ask_all(); } }); // nobody or everybody has answered: from the beginning
  ui.button(ask_box, { label: 'Another hundred', kind: 'quiet', icon: 'again', on: () => { by_hand = false; invite(++crop); open.set(new Array(WOMEN).fill(0)); ask_all(); } });
  const box = ctx.controls('.play'), again = dur => { stack(count(plan), 'play', dur); tell(); }, missed = () => E.max < 395 && E.agree > right.agree + 0.02;
  const c1 = ui.range(box, { label: 'The first count finds', min: 0.25, max: 0.95, step: 0.05, value: FIRST, format: x => fmt.pct(x), on: x => { plan.a = x; again(260); } });
  const c2 = ui.range(box, { label: 'The second count finds', min: 0.25, max: 0.95, step: 0.05, value: SECOND, format: x => fmt.pct(x), on: x => { plan.b = x; again(260); } });
  const tie = ui.toggle(box, { label: 'Who hides from one mostly hides from both', on: x => { plan.tie = x; again(700); } });
  const btn = ui.row(box); let seed = SEED;
  ui.button(btn, { label: 'Count 100 times', icon: 'again', on: () => { deal(++seed); stack(count(plan), 'play', 0); v.set({ clock: 0 }); v.to({ clock: 1 }, { dur: RUN + FALL, ease: 'linear' }); tell(); } });
  ui.button(btn, { label: 'Start over', kind: 'quiet', on: () => { Object.assign(plan, story); c1.set(FIRST); c2.set(SECOND); tie.set(false); deal((seed = SEED)); again(700); } });
  const tell = () => ctx.describe(`A hundred simulated pairs of counts of 400 people. 95 of the 100 estimates lie between ${fmt.int(E.lo)} and ${fmt.int(E.hi)}. ${fmt.pct(E.agree)} of the second list is on the first list too.`);
  ctx.numbers(() => ({ caption: `One hundred pairs of counts of the same 400 people${plan.tie ? '; for two people in three the same luck decides both counts' : ''}`, head: ['Try', 'First count', 'Second count', 'On both lists', 'Estimate'], rows: count(plan).list.map((e, i) => [i + 1, e.n1, e.n2, e.m, fmt.int(e.est)]) }));

  // ---------------------------------------------------------------- steps
  const SAY = {
    [SQUARE]: 'A town square with 400 people of all ages. They stop, a line passes over them and underlines the 240 whom the first count finds. The others turn pale.',
    [AGAIN]: 'The people have moved to other places. A second line crosses the square and marks 180 people, 108 of whom are underlined already.',
    [FALL_IN]: 'The people who were seen stand in rows of twenty: 108 on both lists, 132 only on the first, 72 only on the second. The fourth corner is empty.',
    [CORNER]: 'Rows and columns run on into the empty corner and cross 88 times. The 88 people whom nobody saw take their places: 400 people in a full square.',
    [HUNDRED]: 'A hundred estimates pile up on a number line around the true number, 400.',
    [WRONG]: 'With 80 people who avoid both counts the pile is as narrow as before, but it stands around 320 and does not reach the true number, 400.',
    [AGED]: 'Bars of the population by single year of age. India 1991 has tall spikes at every age ending in 0 or 5, India 2011 smaller ones, Sweden 2011 none.',
    [REGISTER]: 'The same bars of age. Sweden 2011, taken from a register, stands out; the two Indian censuses are faint.',
    [MOTHERS]: 'A hundred invented women aged 20 to 24, with the birth and death rates of India in 1991. Each is asked how many children she has had and how many are alive. About one child in ten has died.',
  };
  const GLIDE = ['stroll', 'out', 'form', 'axis', 'turn', 'strip', 'dim', 'women', 'task', 's1', 's2', 'marks', 'join', 'gap', 'here', 'truth', 'open', 'guide', 'frame', 'close', 'flick', 'pile', 'crowd', 'b0', 'b1', 'b2'];
  let right, hidden;
  function step(i, prev) {
    const same = prev === i, jump = prev < 0 || Math.abs(i - prev) !== 1, D = d => (jump ? 0 : d), b = ctx.box; base = b.b - (ctx.compact ? 46 : 62); H = base; places();
    if (!same) for (const k of GLIDE) if (v[k] !== v.target(k)) v.set({ [k]: v[k] }); // whoever scrolls on early does not wait for the rest of the step before: every movement starts anew from where it is
    ax = linear([0, AGES], [b.x, b.r]); { const tops = rows.map(q => Math.max(...q.share)), air = ctx.phone ? 25 : 34; unit = (b.b - 26 - b.y + (ctx.compact ? 6 : 20) - air * 2) / (tops[0] + tops[1] + tops[2]); let y = b.y - (ctx.compact ? 6 : 20) - air; rowBase = tops.map(t => (y += t * unit + air)); }
    right = count(story); hidden = count({ ...story, hide: HIDE }); ctx.out('lo', fmt.int(right.lo)); ctx.out('hi', fmt.int(right.hi)); ctx.out('wrong', fmt.int(Math.round(hidden.mean / 10) * 10));
    const pileOn = i === HUNDRED || i === WRONG || i === PLAY, aged = i === AGED || i === REGISTER;
    // the first count waits for a guess, but not for ever
    if (i === SQUARE) { v.to({ out: 1 }, { dur: D(900) }); if (!same) first_count(ctx.still ? 0 : WAIT); }
    else v.to({ stroll: 0, out: 0 }, { dur: D(900) });
    const late = i === AGAIN && v.s1 < 0.6 && !jump ? 1300 : 0; if (i > SQUARE) v.to({ s1: 1 }, { dur: late || D(300) }); // somebody scrolled past the first count: catch up with it
    // positions
    if (i === SQUARE) { px.to(A.x, { dur: D(900) }); py.to(A.y, { dur: D(900) }); }
    else if (i === AGAIN) { const o = { dur: D(1050), stagger: k => (jump ? 0 : late + (group[k] % 9) * 25) }; px.to(B.x, o); py.to(B.y, o); }
    else if (i <= CORNER) { const wave = [0, 1150, 0, 1000], all = Array.from({ length: N }, (_, k) => k), o = { dur: D(i === FALL_IN ? 1150 : 700), stagger: k => (i === FALL_IN && !jump ? wave[kind[k]] + (row[k] % 12) * 38 + col[k] * 12 : 0) }; px.to(all.map(inRow), o); py.to(all.map(inCol), o); }
    else {
      const s = SCALE[i === PLAY ? 'play' : 'story'], kx = lerp(b.x, b.r, (400 - s.d0) / (s.d1 - s.d0)), left = kx - (K.p * SIDE) / 2, o = { dur: D(1000), stagger: k => (jump ? 0 : row[k] * 8) }; px.to(Array.from(age, (_, k) => left + (col[k] + 0.5) * K.p), o); py.to(Array.from(age, (_, k) => K.y + (row[k] + 1) * K.p), o);
    }
    if (pileOn) {
      const how = i === PLAY ? 'play' : 'story', e = i === HUNDRED ? right : i === WRONG ? hidden : count(plan), fresh = i === HUNDRED && prev < HUNDRED && !jump; stack(e, how, v.pile < 0.05 || jump || fresh ? 0 : 1200, i === WRONG && !jump ? t => t * 9 : 0); if (fresh) { v.set({ clock: 0 }); v.to({ clock: 1 }, { dur: RUN + FALL, delay: 850, ease: 'linear' }); } else v.set({ clock: 1 });
      if (i === WRONG && !jump) { v.set({ beat: 16 }); v.to({ beat: 0 }, { dur: 2600, ease: 'linear' }); } if (i === PLAY) tell();
    }
    v.to({ form: i <= AGAIN ? 0 : i <= CORNER ? 1 : 2, task: +(i === PLAY) }, { dur: D(i === FALL_IN ? 1600 : 1000) });
    v.to({ s2: +(i > SQUARE) }, i === AGAIN && !jump ? { dur: 2100, delay: 1250 + late, ease: soft } : { dur: D(300) });
    v.to({ marks: +(i <= CORNER) }, { dur: D(500) }); v.to({ join: +(i >= FALL_IN), gap: +(i === FALL_IN) }, { dur: D(i === FALL_IN ? 900 : 600), delay: D(i === FALL_IN ? 1500 : i === CORNER ? 3000 : 0) });
    v.to({ open: +(i === FALL_IN || i === CORNER) }, { dur: D(700), delay: i === FALL_IN ? D(2300) : 0 });
    v.to({ here: +(i !== FALL_IN) }, { dur: D(i === CORNER ? 1500 : 600), delay: i === CORNER ? D(1700) : 0, ease: 'linear' }); v.to({ truth: +(i >= CORNER) }, { dur: D(i === CORNER ? 500 : 300), delay: i === CORNER ? D(1700) : 0 });
    v.to({ guide: +(i === CORNER) }, { dur: D(900) }); v.to({ frame: +(i === CORNER) }, { dur: D(i === CORNER ? 1100 : 300), delay: i === CORNER ? D(500) : 0, ease: 'linear' }); v.to({ close: +(i === CORNER) }, { dur: D(500), delay: i === CORNER ? D(3100) : 0 });
    v.to({ pile: +pileOn, flick: +pileOn }, { dur: D(600), delay: i === HUNDRED ? D(400) : 0 });
    // the axis of age: people line up on it, it lies down, the bars grow out of it
    const lie = aged && v.axis < 0.05 && !jump && prev < i; if (lie) v.set({ turn: 1 }); v.to({ axis: +(i >= AGED && i <= MOTHERS) }, { dur: D(1000), ease: 'linear' }); v.to({ strip: +aged }, { dur: D(500), delay: lie ? 300 : 0 }); v.to({ turn: 0 }, { dur: lie ? 900 : D(400), delay: lie ? 1150 : 0 });
    v.to({ crowd: +(i < AGED || i === PLAY) }, { dur: D(500), delay: lie ? 2300 : 0 }); v.to({ dim: +(i === REGISTER) }, { dur: D(700) });
    ['b0', 'b2', 'b1'].forEach((k, j) => v.to({ [k]: +aged }, { dur: D(aged ? 1100 : 300), delay: lie ? 1950 + j * 850 : 0, ease: 'linear' }));
    // the women: whoever does not tap anybody sees them all answer
    v.to({ women: +(i === MOTHERS) }, { dur: D(i === MOTHERS ? 1300 : 300), ease: 'linear' }); if (i === MOTHERS && !same) { by_hand = false; pointed = -1; if (queue.length < WOMEN || jump) ask_all(4500, jump); }
    if (SAY[i]) ctx.describe(SAY[i]);
  }

  function frame(dt) {
    const told = smooth(v.s1 * 10 - 9); if (told !== seen) { seen = told; found.style.setProperty('--told', told); found.classList.toggle('wait', told === 0); } // the number stays a secret until the count has passed over the square
    const { g } = ctx; g.clearRect(0, 0, ctx.W, ctx.H); if (ctx.step < 0) return false;
    pile(g); fields(g); censuses(g); strip(g); const busy = crowd(g, dt); sweeps(g); mothers(g); head(g);
    return busy;
  }
  return { step, frame, resize, you: find_me };
}
const SEED = 20, CROP = 51;
