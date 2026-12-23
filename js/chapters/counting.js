// Chapter 3: how to count a crowd.
// The same 400 people are on stage from the first step to the last. They stroll in a square, two counts pass over them, they fall in twenty to a row with one
// corner missing, they shrink to a block that is counted a hundred times, and they walk to their age on the axis of three censuses.
// The first count finds 240 = 12 rows of 20, the second 180 = 9 columns of 20, so every group is a rectangle and the corner can only be 8 x 11.
// A count is a line that passes over the square and leaves a piece of itself with everybody it finds: the first lies under the feet, the second stands beside them.

import { clamp, lerp, ease, smooth, linear, fmt, font, text, line, dot, person, stature, data, demog } from '../kit/index.js';

const N = 400, SIDE = 20, ROWS = 12, COLS = 9, TRIES = 100, HIDE = 80, FIRST = 0.6, SECOND = 0.45;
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
function settle(G, W, H, r, deep, before) {
  const x = new Float32Array(N), y = new Float32Array(N), C = []; let n = 0;
  G.forEach((q, k) => {
    let best = -1, at = [W / 2, H / 2], tries = k ? 34 : 1;
    while (tries--) {
      const b = before?.[k], t = r() * 6.2832, d = lerp(1.6, 5, r()), c = !k ? [W * (b ? 0.36 : 0.5), H * (b ? 0.58 : 0.53)] : b ? [b[0] + Math.cos(t) * d, b[1] + Math.sin(t) * d] : q.walk ? around(q, t, W, H) : [r() * W, r() * H];
      let room = 9; for (const [, dx, dy] of q.m) { const X = c[0] + dx, Y = c[1] + dy, s = deep(Y); if (X < 0.3 || X > W - 0.3 || Y < 0.95 || Y > H - 0.1) { room = -2; break; } for (let j = 0; j < n; j++) { const e = ((x[j] - X) ** 2 + ((y[j] - Y) * 1.7) ** 2) / (s * s); if (e < room) room = e; } }
      if (room > best) { best = room; at = c; q.at = t; }
    }
    C.push(at); for (const [, dx, dy] of q.m) { x[n] = at[0] + dx; y[n++] = at[1] + dy; }
  });
  for (let pass = 0; pass < 14; pass++) for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) { const dx = x[j] - x[i], dy = (y[j] - y[i]) * 1.7, want = 0.4 * deep(y[i]), d = Math.hypot(dx, dy) || 0.01; if (d < want) { const p = ((want - d) / d) * 0.3; x[i] -= dx * p; x[j] += dx * p; y[i] -= (dy * p) / 1.7; y[j] += (dy * p) / 1.7; } }
    x[i] = clamp(x[i], 0.3, W - 0.3); y[i] = clamp(y[i], 0.95, H - 0.1);
  }
  return { x, y, C };
}
/** strollers go round the square on ellipses, half of them each way */
const around = (q, t, W, H) => [W / 2 + Math.cos(t) * W * q.a, H * 0.53 + Math.sin(t) * H * q.b];

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;
  const [world, heaping] = await Promise.all([data.country('WLD'), data.load('heaping')]);

  // ---------------------------------------------------------------- 400 people: who they are, who finds them, and where they fall in
  const dice = demog.rng(1949), people = company(Array.from({ length: N }, (_, i) => demog.ageQuantile(world.pop(data.EST), (i + 0.5) / N)), dice);
  const age = new Float32Array(N), group = new Uint8Array(N), kind = new Uint8Array(N); { let n = 0; people.forEach((q, k) => { q.a = lerp(0.3, 0.45, dice()); q.b = lerp(0.29, 0.42, dice()); q.turn = (dice() < 0.5 ? -1 : 1) * lerp(0.8, 1.2, dice()); for (const [a] of q.m) { age[n] = a; group[n++] = k; } }); }
  { const order = Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } let n = 0; FIELDS.forEach((f, k) => { for (let j = 0; j < f.w * f.h; j++) kind[order[n++]] = k; }); }
  const col = new Uint8Array(N), row = new Uint8Array(N), shape = Array.from({ length: 101 }, (_, a) => figure(a)), pale = Array.from(age, a => lerp(0.36, 0.17, a / 90));

  // ---------------------------------------------------------------- a hundred pairs of counts
  // Everybody keeps their luck in every try, so that a slider moves the pile instead of shuffling it. The luck of try 0 is made so that it repeats what the reader has seen.
  const plan = { a: FIRST, b: SECOND, hide: 0 }, story = { a: FIRST, b: SECOND, hide: 0 }; let U, E;
  const slot = i => col[i] * SIDE + row[i]; // who avoids both counts: the first columns of the block
  function deal(seed) {
    const r = demog.rng(seed); U = Float32Array.from({ length: TRIES * N * 2 }, r);
    for (let i = 0; i < N; i++) { const s = 2 * slot(i); U[s] = found1(kind[i]) ? U[s] * FIRST : FIRST + U[s] * (1 - FIRST); U[s + 1] = found2(kind[i]) ? U[s + 1] * SECOND : SECOND + U[s + 1] * (1 - SECOND); }
  }
  function count({ a, b, hide }) {
    const list = Array.from({ length: TRIES }, (_, t) => { let n1 = 0, n2 = 0, m = 0; for (let i = hide; i < N; i++) { const k = 2 * (t * N + i), p = U[k] < a, q = U[k + 1] < b; n1 += p; n2 += q; m += p && q; } return { n1, n2, m, est: demog.chapman(n1, n2, m) }; });
    const s = list.map(e => e.est).sort((p, q) => p - q); return { ...{ a, b, hide }, list, lo: s[2], hi: s[96], mean: s.reduce((p, q) => p + q, 0) / TRIES };
  }

  // ---------------------------------------------------------------- what moves
  const px = ctx.series(N), py = ctx.series(N), at = ctx.series(TRIES), up = ctx.series(TRIES); // people; estimates: value on the number line, place in the pile
  const v = ctx.values({ stroll: 1, form: 0, s1: 0, s2: 0, line: 0, marks: 1, join: 0, gap: 0, here: 1, truth: 0, open: 0, guide: 0, frame: 0, close: 0, flick: 0, pile: 0, clock: 0, beat: 0, d0: 270, d1: 470, bin: 5, tile: 20, ghost: 0, crowd: 1, b0: 0, b1: 0, b2: 0 });
  const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), gait = new Float32Array(N).map(() => dice() * 6), order = Array.from({ length: N }, (_, i) => i), lit = new Float32Array(N).fill(1);
  let guess = null, walked = 0, now = 0;

  // ---------------------------------------------------------------- places
  let R, A, B, F, K, u; // the square; two arrangements in it; the formation; the block; a body height
  const deep = y => lerp(0.8, 1.2, y);
  function resize() {
    const b = ctx.box, head = ctx.phone ? 52 : ctx.compact ? 66 : 96;
    R = { x: ctx.compact ? 10 : 26, y: b.y + head - (ctx.compact ? 12 : 26) }; R.w = b.r - R.x + (ctx.compact ? 4 : 10); R.h = ctx.H - (ctx.compact ? 10 : 22) - R.y; u = Math.sqrt((R.w * R.h) / N);
    const W = R.w / u, H = R.h / u, r = demog.rng(7), size = y => deep(y / H), place = p => ({ C: p.C, x: p.x.map(x => R.x + x * u), y: p.y.map(y => R.y + y * u) });
    const a = settle(people, W, H, r, size); A = place(a); B = place(settle(people, W, H, r, size, a.C));
    // the formation: labels beside it where there is room, above and below it on a phone
    const side = !ctx.phone, top = b.y + head + (side ? 0 : 22), gap = ctx.phone ? 6 : 12, ch = (b.b - top - gap - (side ? 0 : 24)) / SIDE, cw = Math.min(ch * 0.96, (b.w - gap - (side ? 230 : 0)) / SIDE);
    F = { side, gap, cw, ch, y: top, w: cw * SIDE + gap, h: ch * SIDE + gap }; F.x = side ? (b.x + b.r - F.w) / 2 : b.cx - F.w / 2;
    line_up();
    K = { p: ctx.phone ? 8 : ctx.compact ? 9.5 : 14, y: b.y + (ctx.phone ? 0 : ctx.compact ? 0 : -8) };
    if (ctx.step < 0) { px.set(A.x); py.set(A.y); } else step(ctx.step, ctx.step);
  }
  /** Everybody gets a place in the block of their group, close to where they stood: the back of the crowd becomes the back rows, the left the left columns. */
  function line_up() { FIELDS.forEach((f, k) => { const q = order.filter(i => kind[i] === k).sort((i, j) => B.y[i] - B.y[j]); for (let r = 0; r < f.h; r++) q.slice(r * f.w, (r + 1) * f.w).sort((i, j) => B.x[i] - B.x[j]).forEach((i, c) => { col[i] = f.c + c; row[i] = f.r + r; }); }); deal(SEED); }
  const inRow = i => F.x + (col[i] + 0.5) * F.cw, inCol = i => F.y + (row[i] + 1) * F.ch - F.ch * 0.1;

  // ---------------------------------------------------------------- drawing: people
  const mine = 0;
  function crowd(g, dt) {
    if (v.crowd <= 0.01) return false; let busy = false; const f = v.form, still = ctx.still || dt === 0;
    if (v.stroll > 0.01 && !ctx.still) { walked += (dt / 1000) * v.stroll; busy = true; }
    const L1 = lerp(R.y + u * 0.6, R.y + R.h + u * 0.8, v.s1), L2 = lerp(R.x - u * 0.6, R.x + R.w + u * 0.8, v.s2), cur = trying(), W = R.w / u, H = R.h / u;
    for (let i = 0; i < N; i++) {
      let x = px.v[i], y = py.v[i]; const q = people[group[i]];
      if (q.walk && v.stroll > 0) { const w = (0.42 * q.turn) / ((q.a * W + q.b * H) / 2), c = around(q, q.at, W, H), d = around(q, q.at + w * walked, W, H); x += (d[0] - c[0]) * u * v.stroll; y += (d[1] - c[1]) * u * v.stroll; }
      if (col[i] >= COLS) x += F.gap * v.gap; if (row[i] >= ROWS) y += F.gap * v.gap;
      const s = f <= 1 ? lerp(u * deep((y - R.y) / R.h), F.ch * 0.9, f) : f <= 2 ? lerp(F.ch * 0.9, K.p * 0.94, f - 1) : lerp(K.p * 0.94, 5, f - 2);
      const way = still ? 0 : Math.hypot(x - X[i], y - Y[i]); if (way < s * 3) gait[i] += Math.min(way / (s * 0.17), dt * 0.02); X[i] = x; Y[i] = y; Z[i] = s;
      if (v.flick > 0) { const j = slot(i), k = 2 * (cur * N + j), to = j >= E.hide && (U[k] < E.a || U[k + 1] < E.b) ? 1 : 0; lit[i] = ctx.still ? to : to + (lit[i] - to) * Math.exp(-dt / 85); if (Math.abs(lit[i] - to) > 0.01) busy = true; }
    }
    order.sort((i, j) => Y[i] - Y[j]);
    const d = ctx.dpr, me = ctx.you.get() ? mine : -1, join = v.join, thick = lerp(Math.max(1.4, u * 0.075), Math.max(1.2, F.ch * 0.07), Math.min(1, f)); g.save();
    for (const i of order) {
      const k = kind[i], x = X[i], y = Y[i], s = Z[i], one = smooth((L1 - y) / (u * 0.5)), two = smooth((L2 - x) / (u * 0.5)), late = k === 3 ? arrival(i) : 1; if (late <= 0) continue;
      let c = found1(k) ? 1 : 1 - one; if (found2(k)) c = Math.max(c, two); c = Math.max(c, v.truth); if (v.flick > 0) c = lerp(c, lit[i], v.flick);
      if (v.marks > 0.01 && f <= 1) { // the pieces of line that the counts have left; in the formation they join up into the rules of a table
        const by = y + s * 0.07; g.globalAlpha = v.marks; g.fillStyle = theme.ink;
        if (found1(k) && one > 0) { const w = lerp(s * 0.27, F.cw / 2 + 0.5, join) * one; g.fillRect(x - w, by - thick / 2, w * 2, thick); }
        if (found2(k) && two > 0) { const h = lerp(s * 0.74, F.ch + 0.5, join) * two, bx = x + lerp(s * 0.27, F.cw / 2, join); g.fillRect(bx - thick / 2, by + thick / 2 - h, thick, h); }
      }
      const from = (1 - late) * (k === 3 ? 1 : 0), swing = still ? 0 : Math.sin(gait[i]) * 0.055, idle = v.stroll > 0.01 && !ctx.still ? Math.sin(walked * (0.7 + (i % 7) * 0.13) + i) * 0.022 * v.stroll : 0, t = (d * s) / 100, cos = Math.cos(swing + idle), sin = Math.sin(swing + idle);
      g.globalAlpha = v.crowd * lerp(pale[i], 1, c) * smooth(late * 2.5); g.fillStyle = i === me ? theme.you : theme.age(age[i]);
      const xx = x + from * F.cw * 5, yy = y + from * F.ch * 1.5 - Math.abs(swing) * s * 0.4;
      if (s < 9) { g.setTransform(d, 0, 0, d, 0, 0); g.beginPath(); g.arc(xx, yy - s * 0.45, s * 0.42, 0, 6.2832); g.fill(); } else { g.setTransform(t * cos, t * sin, -t * sin, t * cos, xx * d, yy * d); g.fill(shape[Math.min(100, age[i] | 0)]); g.setTransform(d, 0, 0, d, 0, 0); }
    }
    g.restore(); return busy;
  }
  /** the 88 leave to the right when the others fall in, and come back from there, one into each outline */
  const arrival = i => ease.out(clamp((v.here * 1500 - (row[i] - ROWS) * 45 - (SIDE - col[i]) * 38) / 700));

  /** the two counts: a line that passes over the square */
  function sweeps(g) {
    for (const [s, k] of [[v.s1, 0], [v.s2, 1]]) { if (s <= 0 || s >= 1) continue; g.save(); g.globalAlpha = smooth(s * 12) * smooth((1 - s) * 12);
      if (k) { const x = lerp(R.x - u * 0.6, R.x + R.w + u * 0.8, s); line(g, x, R.y - 6, x, ctx.H, theme.ink, 3); } else { const y = lerp(R.y + u * 0.6, R.y + R.h + u * 0.8, s); line(g, 0, y, R.x + R.w + 14, y, theme.ink, 3); }
      g.restore(); }
  }

  // ---------------------------------------------------------------- drawing: the head line
  const big = () => (ctx.phone ? 30 : ctx.compact ? 40 : 62), small = () => (ctx.phone ? 13 : ctx.compact ? 15 : 17);
  function heading(g, j, value, caption, { alpha = 1, color = theme.ink, one, two, wide } = {}) {
    if (alpha <= 0.01) return; const b = ctx.box, x = b.x + j * (wide || (ctx.phone ? 86 : ctx.compact ? 158 : 208)), y = b.y + (ctx.phone ? 10 : ctx.compact ? 14 : 18), S = big(), t = small(); g.save(); g.globalAlpha = alpha;
    const w = text(g, value, x, y + S * 0.5, { size: S, weight: 800, face: 'display', color });
    if (one || two) { const h = S * 0.62, X = x + w + S * 0.34, Y = y + S * 0.46; g.fillStyle = theme.ink3; g.translate(X, Y); g.scale(h / 100, h / 100); g.fill(shape[30]); g.setTransform(ctx.dpr, 0, 0, ctx.dpr, 0, 0); const q = Math.max(2, h * 0.09); g.fillStyle = theme.ink; if (one) g.fillRect(X - h * 0.27, Y + h * 0.07 - q / 2, h * 0.54, q); if (two) g.fillRect(X + h * 0.27 - q / 2, Y + h * 0.07 + q / 2 - h * 0.8, q, h * 0.8); }
    text(g, caption, x + 1, y + S * 0.5 + t * 1.35, { size: t, color: theme.ink2 }); g.restore();
  }
  function head(g) {
    const i = ctx.step, first = smooth(v.s1 * 8), second = smooth(v.s2 * 8), square = 1 - smooth(v.form * 3); let n1 = 0, n2 = 0, m = 0;
    if (square > 0) {
      const L1 = lerp(R.y + u * 0.6, R.y + R.h + u * 0.8, v.s1), L2 = lerp(R.x - u * 0.6, R.x + R.w + u * 0.8, v.s2); for (let j = 0; j < N; j++) { const a = found1(kind[j]) && Y[j] < L1, b = found2(kind[j]) && X[j] < L2; n1 += a; n2 += b; m += a && b; }
      heading(g, 0, guess ? fmt.int(guess) : '?', guess ? 'your guess' : 'people', { alpha: square * (1 - first), color: guess ? theme.you : theme.ink });
      heading(g, 0, String(n1), ctx.phone ? 'first count' : 'in the first count', { alpha: square * first, one: true });
      heading(g, 1, String(n2), ctx.phone ? 'second' : 'in the second', { alpha: square * second, two: true });
      heading(g, 2, String(m), 'on both lists', { alpha: square * second, one: true, two: true });
      heading(g, lerp(1, 3, second), '?', ctx.phone ? 'on neither' : 'on neither list', { alpha: square * first, color: theme.ink3 });
    }
    if (v.close > 0) { heading(g, 0, '400', ctx.phone ? 'people' : 'people in the square', { alpha: v.close * (1 - smooth((v.form - 1) * 3)) }); if (guess) heading(g, 1, fmt.int(guess), 'your guess', { alpha: v.close * (1 - smooth((v.form - 1) * 3)), color: theme.you, wide: ctx.phone ? 130 : 230 }); }
  }

  // ---------------------------------------------------------------- drawing: four fields, one of them empty
  function fields(g) {
    const k = clamp(v.open) * (1 - smooth((v.form - 1) * 4)); if (k <= 0.01) return; const { cw, ch } = F, gap = F.gap * v.gap;
    const box = f => ({ x: F.x + f.c * cw + (f.c ? gap : 0), y: F.y + f.r * ch + (f.r ? gap : 0), w: f.w * cw, h: f.h * ch });
    const c = box(FIELDS[3]), n = COLS + 11;
    g.save(); g.globalAlpha = k;
    // rows from the left and columns from above run on into the gap; where they cross, somebody must have stood
    const run = v.guide * (1 - v.close); if (run > 0) { g.strokeStyle = theme.ink3; g.lineWidth = 1.2; g.setLineDash([2, 4]); g.beginPath(); for (let r = 0; r < 8; r++) { const y = c.y + (r + 0.5) * ch, p = ease.out(clamp(v.guide * 1.6 - r * 0.07)); g.moveTo(c.x - gap, y); g.lineTo(c.x - gap + (c.w + gap) * p, y); } for (let q = 0; q < n - COLS; q++) { const x = c.x + (q + 0.5) * cw, p = ease.out(clamp(v.guide * 1.6 - q * 0.05)); g.moveTo(x, c.y - gap); g.lineTo(x, c.y - gap + (c.h + gap) * p); } g.globalAlpha = k * smooth(v.guide * 5) * (1 - v.close); g.stroke(); g.setLineDash([]); }
    let shown = 0; g.strokeStyle = theme.ink; g.lineJoin = 'round';
    for (let r = 0; r < 8; r++) for (let q = 0; q < 11; q++) { const p = clamp(v.frame * 1.5 - (r + q) / 34); if (p <= 0) continue; if (p > 0.3) shown++; const s = ch * 0.9 * lerp(0.6, 1, ease.outBack(p)), d = ctx.dpr; g.setTransform((d * s) / 100, 0, 0, (d * s) / 100, (c.x + (q + 0.5) * cw) * d, (c.y + (r + 1) * ch - ch * 0.1) * d); g.globalAlpha = k * smooth(p * 2); g.lineWidth = (ctx.phone ? 1 : 1.4) / (s / 100); g.fillStyle = theme.ground; g.fill(shape[30]); g.stroke(shape[30]); }
    g.setTransform(ctx.dpr, 0, 0, ctx.dpr, 0, 0); g.globalAlpha = k;
    const ask = 1 - smooth(v.guide * 4); text(g, '?', c.x + c.w / 2, c.y + c.h / 2, { size: c.h * 0.62, weight: 800, face: 'display', color: theme.ink3, align: 'center', base: 'middle', alpha: ask * smooth((v.open - 0.8) * 5) });
    FIELDS.forEach((f, j) => {
      const q = box(f), a = j === 3 ? smooth(v.frame * 4) : 1, value = String(j === 3 ? shown : f.w * f.h); if (a <= 0) return;
      if (F.side) { const S = big() * 0.78, left = !f.c, x = left ? q.x - 18 : q.x + q.w + 18, y = q.y + q.h / 2, o = { align: left ? 'right' : 'left', alpha: a }; text(g, value, x, y, { ...o, size: S, weight: 800, face: 'display', color: theme.ink }); f.say.forEach((s, l) => text(g, s, x, y + small() * (1.5 + l * 1.2), { ...o, size: small(), color: theme.ink2 })); }
      else { const y = f.r ? q.y + q.h + 21 : q.y - 8, w = text(g, value, q.x + (f.c ? 4 : 0), y, { size: 21, weight: 800, face: 'display', color: theme.ink, alpha: a }); text(g, f.s, q.x + (f.c ? 4 : 0) + w + 5, y, { size: 13, color: theme.ink2, alpha: a }); }
    });
    g.restore();
  }

  // ---------------------------------------------------------------- drawing: a hundred estimates
  const SCALE = { story: { d0: 270, d1: 470, bin: 5, ticks: [300, 350, 400, 450] }, play: { d0: 160, d1: 640, bin: 10, ticks: [200, 300, 400, 500, 600] } }, FALL = 480, RUN = 4600;
  const when = t => RUN * Math.sqrt(t / TRIES), trying = () => (v.clock < 1 ? Math.min(TRIES - 1, Math.floor(TRIES * ((v.clock * (RUN + FALL)) / RUN) ** 2)) : Math.max(0, Math.round(TRIES - 1 - v.beat)));
  let scale, base, H;
  /** puts the hundred estimates in their places */
  function stack(e, how, dur, stagger = 0) {
    E = e; const s = SCALE[how], n = {}, val = [], pos = []; let top = 1; for (const { est } of e.list) { const b = clamp(Math.round(est / s.bin) * s.bin, s.d0 + s.bin, s.d1 - s.bin); val.push(b); pos.push((n[b] = (n[b] || 0) + 1) - 1); top = Math.max(top, n[b]); }
    const o = { dur, stagger }; at.to(val, o); up.to(pos, o); v.to({ d0: s.d0, d1: s.d1, bin: s.bin }, { dur }); const q = (s.bin / (s.d1 - s.d0)) * ctx.box.w; v.to({ tile: Math.min(q, (H - K.y - K.p * SIDE - (ctx.phone ? 40 : 70)) / top) }, { dur: dur * 0.7 }); scale = s;
  }
  function pile(g) {
    const b = ctx.box, x = linear([v.d0, v.d1], [b.x, b.r]); K.x = lerp(x(400), b.cx, 0); if (v.pile <= 0.01) return; const q = (v.bin / (v.d1 - v.d0)) * b.w, t = v.tile, kx = x(400), ky = K.y + K.p * SIDE, z = ctx.compact ? 13 : 15; g.save(); g.globalAlpha = v.pile;
    line(g, b.x, base, b.r, base, theme.ink3, 1.5); for (const k of scale.ticks) { line(g, x(k), base, x(k), base + 6, theme.ink3, 1.5); text(g, String(k), x(k), base + 8 + z, { size: z, color: theme.ink2, align: 'center' }); }
    line(g, kx, ky + 8, kx, base, theme.ink, 2); text(g, ctx.phone ? 'truth: 400' : 'the truth: 400', kx + 8, ky + (ctx.phone ? 18 : 28), { size: ctx.phone ? 13.5 : 17, weight: 700, color: theme.ink, halo: theme.ground });
    const T = v.clock * (RUN + FALL), clean = ctx.phone ? 1 : 1.5;
    for (let j = 0; j < TRIES; j++) {
      const p = v.clock >= 1 ? 1 : clamp((T - when(j)) / FALL); if (p <= 0) continue; const X = lerp(kx, x(at.v[j]), smooth(p)), Y = lerp(ky - q, base - (up.v[j] + 1) * t, p * p), w = q - clean, h = Math.max(0.8, t - clean);
      g.fillStyle = j ? theme.ink : theme.accent; g.beginPath(); const l = X - w / 2;
      if (h > 5) { g.moveTo(l, Y); g.lineTo(l + w, Y); g.lineTo(l + w, Y + h * 0.58); g.lineTo(l + w * 0.45, Y + h * 0.58); g.lineTo(l + w * 0.45, Y + h); g.lineTo(l, Y + h); g.closePath(); } else g.rect(l, Y, w, h); g.fill();
    }
    const done = v.clock >= 1 ? 1 : 0, lo = x(E.lo), hi = x(E.hi), by = base + (ctx.compact ? 32 : 40); if (done) { line(g, lo, by, hi, by, theme.ink, 2.5); line(g, lo, by - 6, lo, by + 6, theme.ink, 2.5); line(g, hi, by - 6, hi, by + 6, theme.ink, 2.5); text(g, `95 of 100: ${fmt.int(E.lo)} to ${fmt.int(E.hi)}`, clamp((lo + hi) / 2, b.x + 80, b.r - 80), by + (ctx.compact ? 19 : 24), { size: ctx.phone ? 13.5 : 16, weight: 600, color: theme.ink, align: 'center' }); }
    g.restore();
  }

  // ---------------------------------------------------------------- drawing: three censuses
  const AGES = 90, rows = [['IND', 1991], ['IND', 2011], ['SWE', 2011]].map(([id, y], j) => { const c = heaping.censuses.find(c => c.id === id && c.year === y), all = c.n.reduce((p, q) => p + q, 0) + (c.open || 0); return { c, j, share: Array.from(c.n, x => (100 * x) / all) }; });
  let ax, unit, rowBase;
  function censuses(g) {
    const grow = [v.b0, v.b1, v.b2]; if (Math.max(...grow) <= 0) return; const b = ctx.box, w = ax(1) - ax(0), z = ctx.phone ? 12.5 : 14; g.save();
    for (const { c, j, share } of rows) {
      const k = grow[j], y0 = rowBase[j]; if (k <= 0) continue; const a1 = smooth(k * 4), name = `${c.name} ${c.year}`; line(g, b.x, y0 + 0.75, b.r, y0 + 0.75, theme.ink3, 1.5);
      for (let a = 0; a < AGES; a++) { const h = share[a] * unit * ease.out(clamp(k * 2 - a / AGES)); g.fillStyle = theme.age(a + 0.5); g.fillRect(ax(a) + w * 0.08, y0 - h, w * 0.84, h); }
      const top = y0 - Math.max(...share) * unit; g.globalAlpha = a1; text(g, name, b.r, top + 16, { size: ctx.phone ? 15 : 19, weight: 700, color: theme.ink, align: 'right' });
      [c.register ? 'nobody was asked' : 'people were asked', `Whipple’s index ${Math.round(c.whipple)}`].forEach((s, l) => text(g, s, b.r, top + 16 + (l + 1) * (ctx.phone ? 16 : 20), { size: ctx.phone ? 13 : 16, color: theme.ink2, align: 'right' })); g.globalAlpha = 1;
    }
    g.globalAlpha = smooth(v.b0 * 3); for (let a = 0; a <= AGES; a += 10) text(g, a ? String(a) : ctx.phone ? '0' : 'age 0', ax(a + 0.5), rowBase[2] + z + 6, { size: z, color: theme.ink2, align: 'center' });
    // the two neighbours
    const q = rows[0], say = smooth(v.b0 * 4 - 3), s30 = q.share[30] * unit, s31 = q.share[31] * unit, y = rowBase[0], x30 = ax(30.5), x31 = ax(31.5), sz = ctx.phone ? 13 : 16; g.globalAlpha = say;
    text(g, '34.4 million say 30', x30 - w, y - s30 + sz * 0.3, { size: sz, weight: 600, color: theme.ink, align: 'right', halo: theme.ground }); line(g, x31, y - s31 - 2, x31, y - s30 - 4, theme.ink, 1.5); line(g, x31, y - s30 - 4, x31 + 10, y - s30 - 4, theme.ink, 1.5); text(g, '2.9 million say 31', x31 + 14, y - s30 + sz * 0.3 - 4, { size: sz, weight: 600, color: theme.ink, halo: theme.ground });
    g.restore();
  }

  // ---------------------------------------------------------------- controls
  const ask = ui.range(ctx.controls('.guess'), { label: 'Your guess', min: 0, max: 1000, step: 10, value: 0, format: x => (x ? fmt.int(x) : '?'), on: x => { guess = x || null; } });
  const box = ctx.controls('.play'), again = dur => { stack(count(plan), 'play', dur); tell(); };
  const c1 = ui.range(box, { label: 'The first count finds', min: 0.25, max: 0.95, step: 0.05, value: FIRST, format: x => fmt.pct(x), on: x => { plan.a = x; again(260); } });
  const c2 = ui.range(box, { label: 'The second count finds', min: 0.25, max: 0.95, step: 0.05, value: SECOND, format: x => fmt.pct(x), on: x => { plan.b = x; again(260); } });
  const hd = ui.range(box, { label: 'People who avoid both', min: 0, max: 200, step: 10, value: 0, format: x => `${x} of 400`, on: x => { plan.hide = x; again(260); } });
  const btn = ui.row(box); let seed = SEED;
  ui.button(btn, { label: 'Count 100 times', icon: 'again', on: () => { deal(++seed); stack(count(plan), 'play', 0); v.set({ clock: 0 }); v.to({ clock: 1 }, { dur: RUN + FALL, ease: 'linear' }); tell(); } });
  ui.button(btn, { label: 'Start over', kind: 'quiet', on: () => { Object.assign(plan, story); c1.set(FIRST); c2.set(SECOND); hd.set(0); deal((seed = SEED)); again(700); } });
  const tell = () => ctx.describe(`A hundred simulated pairs of counts of 400 people. 95 of the 100 estimates lie between ${fmt.int(E.lo)} and ${fmt.int(E.hi)}.`);
  ctx.numbers(() => ({ caption: `One hundred pairs of counts of the same 400 people, ${plan.hide} of whom avoid both`, head: ['Try', 'First count', 'Second count', 'On both lists', 'Estimate'], rows: E.list.map((e, i) => [i + 1, e.n1, e.n2, e.m, fmt.int(e.est)]) }));

  // ---------------------------------------------------------------- steps
  let right, hidden;
  function step(i, prev) {
    const jump = prev < 0 || prev === i, D = d => (jump ? 0 : d); const b = ctx.box; base = b.b - (ctx.compact ? 46 : 62); H = base;
    ax = linear([0, AGES], [b.x, b.r]); { const tops = rows.map(q => Math.max(...q.share)), air = ctx.phone ? 14 : 30; unit = (b.b - 22 - b.y + (ctx.compact ? 6 : 20) - air * 2) / (tops[0] + tops[1] + tops[2]); let y = b.y - (ctx.compact ? 6 : 20); rowBase = tops.map(t => (y += t * unit) + 0 * (y += air) - air); }
    right = count(story); hidden = count({ ...story, hide: HIDE }); ctx.out('lo', fmt.int(right.lo)); ctx.out('hi', fmt.int(right.hi)); ctx.out('wrong', fmt.int(Math.round(hidden.mean / 10) * 10));
    const pileOn = i === 5 || i === 6 || i === LAST;
    v.to({ stroll: +(i === 0) }, { dur: i === 0 ? 900 : 1 });
    // positions
    if (i === 1 && prev === 0) { px.set(X); py.set(Y); }
    else if (i <= 1) { px.to(A.x, { dur: D(900) }); py.to(A.y, { dur: D(900) }); }
    else if (i === 2) { const o = { dur: D(1050), stagger: k => (group[k] % 9) * 25 }; px.to(B.x, o); py.to(B.y, o); }
    else if (i <= 4) { const wave = [0, 1150, 0, 1000], o = { dur: D(i === 3 ? 1150 : 700), stagger: k => (i === 3 && !jump ? wave[kind[k]] + (row[k] % 12) * 38 + col[k] * 12 : 0) }; px.to(order.reduce((t, k) => ((t[k] = inRow(k)), t), []), o); py.to(order.reduce((t, k) => ((t[k] = inCol(k)), t), []), o); }
    else if (i === 7) { const o = { dur: D(900), stagger: k => age[k] * 4 }; px.to(Array.from(age, a => ax(a)), o); py.to(new Float32Array(N).fill(rowBase[0]), o); }
    if (pileOn) {
      const how = i === LAST ? 'play' : 'story', s = SCALE[how], kx = lerp(b.x, b.r, (400 - s.d0) / (s.d1 - s.d0)), left = kx - (K.p * SIDE) / 2, o = { dur: D(1000), stagger: k => row[k] * 8 }; px.to(Array.from(age, (_, k) => left + (col[k] + 0.5) * K.p), o); py.to(Array.from(age, (_, k) => K.y + (row[k] + 1) * K.p), o);
      const e = i === 5 ? right : i === 6 ? hidden : count(plan), fresh = i === 5 && prev < 5 && !jump; stack(e, how, v.pile < 0.05 || jump || fresh ? 0 : 1200, i === 6 ? t => t * 9 : 0); if (fresh) { v.set({ clock: 0 }); v.to({ clock: 1 }, { dur: RUN + FALL, delay: 850, ease: 'linear' }); } else v.set({ clock: 1 });
      if (i === 6 && !jump) { v.set({ beat: 16 }); v.to({ beat: 0 }, { dur: 2600, ease: 'linear' }); } if (i === LAST) tell();
    }
    v.to({ form: [0, 0, 0, 1, 1, 2, 2, 3, 2][i] }, { dur: D(i === 3 ? 1600 : 1000) });
    v.to({ s1: +(i > 0) }, i === 1 ? { dur: D(2300), delay: 350, ease: soft } : { dur: D(300) }); v.to({ s2: +(i > 1) }, i === 2 ? { dur: D(2100), delay: 1250, ease: soft } : { dur: D(300) });
    v.to({ marks: +(i > 0 && i < 5) }, { dur: D(500) }); v.to({ join: +(i >= 3), gap: +(i === 3) }, { dur: D(i === 3 ? 900 : 600), delay: i === 3 ? D(1500) : i === 4 ? D(3000) : 0 });
    v.to({ open: +(i === 3 || i === 4) }, { dur: D(700), delay: i === 3 ? D(2300) : 0 });
    v.to({ here: +(i !== 3) }, { dur: D(i === 4 ? 1500 : 600), delay: i === 4 ? D(1700) : 0, ease: 'linear' }); v.to({ truth: +(i > 3) }, { dur: D(i === 4 ? 500 : 300), delay: i === 4 ? D(1700) : 0 });
    v.to({ guide: +(i === 4) }, { dur: D(900) }); v.to({ frame: +(i === 4) }, { dur: D(i === 4 ? 1100 : 300), delay: i === 4 ? D(500) : 0, ease: 'linear' }); v.to({ close: +(i === 4) }, { dur: D(500), delay: i === 4 ? D(3100) : 0 });
    v.to({ pile: +pileOn, flick: +pileOn }, { dur: D(600), delay: i === 5 ? D(400) : 0 }); v.to({ crowd: +(i !== 7) }, { dur: D(500), delay: i === 7 ? D(1000) : 0 });
    ['b0', 'b2', 'b1'].forEach((k, j) => v.to({ [k]: +(i === 7) }, { dur: D(i === 7 ? 1300 : 300), delay: i === 7 ? D(900 + j * 1000) : 0, ease: 'linear' }));
    if (SAY[i]) ctx.describe(SAY[i]);
  }
  const soft = t => t - Math.sin(t * 6.2832) / 14; // nearly constant speed, but no jerk at either end
  const SAY = [];

  function frame(dt) {
    const { g } = ctx; g.clearRect(0, 0, ctx.W, ctx.H); if (ctx.step < 0) return false;
    pile(g); fields(g); const busy = crowd(g, dt); sweeps(g); censuses(g); head(g);
    return busy;
  }
  return { step, frame, resize };
}
const SEED = 20;
