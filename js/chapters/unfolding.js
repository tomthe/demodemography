// Chapter 9: how life expectancy rose. One set of 274 survival curves (Sweden, 1751 to 2024) carries the first three steps:
// as ropes, as the gap between two ropes coloured by the age that made it, and cut to their middle half and stood upright.
// The last two steps show the record of the best country, with time to the right and years of life upwards.

import { clamp, lerp, ease, smooth, fmt, font, text, line, dot, curve, callout, ageGradient, ageStrip, data, demog } from '../kit/index.js';

const Y0 = 1751, Y1 = 2024, N = Y1 - Y0 + 1, BANDS = 21, CUT = 10; // 21 groups of five ages, the last is 100 and over; every middle piece has 10 segments
const U0 = data.FIRST, U1 = data.EST;                  // the years of the UN's estimates
const END = 2100;                                      // the last year of the last step
const RICH = [72.7, 87.3]; // expected age at death of American men of 40, poorest and richest one per cent, 2001 to 2014 (Chetty et al. 2016)
// Highest national life expectancy of women and men together, 1840 to 2023, in tenths of a year: same database, same countries as data/record.json
const BOTH = '440451428439441460480448451480495497485487516504504502516499500476476476488504499479472493509497500497478476468498518531519504484496508510517517522525504510528526519540538540546516535546565550561551569569563583580580580589585584581590562585589617628629629632632628637631649653656660666665667670674677667670690687680684695700711715716725726732733734735734734736741736736735737739741742740741747746747749750753767761764766766766771771775778782786785790790793793794798797804806806806812815818819822820824826827830830827832834837839841842843844847846841842'.match(/.../g).map(d => d / 10);
// Announced ceilings. `on` is the line they were meant for, `broke` the first year in which that line lies above them.
const LIMITS = [
  { who: 'Louis Dublin', y: 1928, v: 64.75, on: 'both', left: 11 }, { who: 'Dublin and Lotka', y: 1936, v: 69.93, on: 'both' },
  { who: 'Bourgeois-Pichat', y: 1952, v: 78.2, on: 'women' }, { who: 'Olshansky and others', y: 1990, v: 85, on: 'both' },
];
const LAND = { SWE: 'Sweden', NOR: 'Norway', DNK: 'Denmark', ISL: 'Iceland', AUS: 'Australia', NLD: 'the Netherlands', JPN: 'Japan' };
const HOLE = { 1773: 'a year of famine', 1857: 'a deadly year', 1918: 'the year of the influenza' }; // fifty years that begin here gain more than they should

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;
  const [swe, rec, jpn] = await Promise.all([data.sweden(), data.load('record'), data.country('JPN')]);

  // ---------------------------------------------------------------- the numbers
  const T = []; for (let i = 0; i < N; i++) { if (i % 16 === 0) await ctx.pause(); T.push(demog.lifeTable(swe.mx(Y0 + i))); }
  const W = Array.from(rec.e0), R0 = rec.years[0], R1 = rec.years[1], NOW = W[R1 - R0];
  const e0 = i => T[i].e0, l = (i, a) => T[i].lx[a];
  /** middle piece of a rope: ages at which 75, 70, ... 25 of 100 are alive */
  const PIECE = T.map(t => Float64Array.from({ length: CUT + 1 }, (_, p) => demog.ageAtSurvival(t, 0.75 - p / (2 * CUT))));
  // Who made the years? Year by year, both directions averaged. years[i][x] is what age x has added to life expectancy since the first year y0;
  // gap[i] holds the same for every point of the rope: how much higher it hangs at age a because of what changed in age group b.
  async function weave(T, y0) {
  const n = T.length, years = [new Float64Array(101)], gap = [new Float32Array(BANDS * 101)];
  for (let i = 1; i < n; i++) {
    if (i % 8 === 0) await ctx.pause(); const A = T[i - 1], B = T[i], d = demog.arriaga(A, B, { symmetric: true }), G = gap[i - 1].slice(); years.push(years[i - 1].map((s, x) => s + d[x]));
    for (let x = 0; x < 100; x++) { const b = Math.floor(x / 5) * 101, f = A.lx[x] / B.lx[x] - A.lx[x + 1] / B.lx[x + 1], s = B.lx[x] / A.lx[x] - B.lx[x + 1] / A.lx[x + 1]; for (let a = x + 1; a <= 100; a++) G[b + a] += (B.lx[a] * f - A.lx[a] * s) / 2; }
    gap.push(G);
  }
  return { y0, n, years, gap, lx: T.map(t => t.lx), thread: [] };
  }
  const SWEDEN = await weave(T, Y0); let D = SWEDEN;                 // D: the ropes in hand; only theLand() takes others, and puts these back
  const between = (arr, t) => { const i = clamp(Math.floor(t - D.y0), 0, D.n - 1), k = t - D.y0 - i, j = Math.min(D.n - 1, i + 1); return k > 0 ? x => lerp(arr[i][x], arr[j][x], k) : x => arr[i][x]; };
  const ropeAt = t => between(D.lx, t);
  /** years gained from y0 to y1 by the ages from a to b */
  function gain(y0, y1, a = 0, b = 100) { const p = between(D.years, y0), q = between(D.years, y1); let s = 0; for (let x = a; x <= b; x++) s += q(x) - p(x); return s; }
  const signed = v => fmt.signed(Math.round(10 * v) / 10 || 0, 1); // no minus before a nought
  const shares = (y0, y1) => { const all = gain(y0, y1); return [[0, 14], [15, 64], [65, 100]].map(([a, b]) => gain(y0, y1, a, b) / all); };

  // The other ropes, loaded when they are chosen: death rates of women and men together, estimated by the United Nations
  const LANDS = { WLD: { name: 'The world', said: 'The world gained 27 years in 73. More than half of them came from children under 15.' }, BGD: { name: 'Bangladesh', low: 1971, said: 'Bangladesh gained 37 years in 73. Six in ten of them came from children under 15. The rope falls deep in 1971, a year of war.' } };
  async function ropesOf(id) { const c = await data.country(id), list = []; for (let y = U0; y <= U1; y++) { if (y % 8 === 0) await ctx.pause(); list.push(demog.lifeTable(c.mx(y))); } return weave(list, U0); }

  // ---------------------------------------------------------------- state
  // turn: age axis upright 0, lying 1 · sag: rope taut 0, hanging 1 · year: how far the threads are woven · film: the two eras, 0 to 1
  // land: the same film for the world or for Bangladesh · cut: pieces 0 on their ropes, 1 lying flat, 2 standing · names: the words around them · one: the bar of 1840 · rec: how far the record is told · t0 t1 a0 a1: the window of the time pictures
  const v = ctx.values({ turn: 1, sag: 1, year: Y1, ropes: 1, film: 1, eras: 0, land: 1, cut: 0, piece: 0, names: 0, one: 0, rec: R1, record: 0, now: 0, refs: 0, t0: Y0, t1: Y1, a0: 0, a1: 100 });
  const st = { from: null, land: null, mine: null, pen: null, done: false };

  // ---------------------------------------------------------------- geometry
  let L;
  function layout() {
    const b = ctx.box, ph = ctx.phone, c = ctx.compact || b.w < 720 || b.h < 560, low = ph && b.h < 270, head = low ? 64 : ph ? 78 : c ? 94 : 130; // c: a small picture has small words, also beside the text; low: a phone with little height
    L = { ph, c, low, x0: b.x + (ph ? 32 : 46), x1: b.r - (ph ? 8 : 26), y0: b.y + head, y1: b.b - (low ? 28 : ph ? 34 : c ? 42 : 50), size: ph ? 13 : c ? 14 : 16, axis: ph ? 13 : 14, big: ph ? 30 : c ? 40 : 60, mid: low ? 18 : ph ? 22 : c ? 28 : 40, head: b.y + (low ? 18 : ph ? 28 : c ? 38 : 56) };
    L.w = L.x1 - L.x0; L.h = L.y1 - L.y0; L.flat = ph && L.h < (L.w < 285 ? 258 : 230);
  }
  const far = () => 2024 + (!L ? 74 : L.ph ? 62 : Math.max(74, (273 * 116) / (L.w - 116))); // the year at the right edge: room for the words beside the present, 116 px at least
  const edge = i => (i < 3 ? far() : i === 3 ? (L?.ph ? 2026 : 2028) : !L ? 2125 : END + (150 * (L.ph ? 72 : 96)) / (L.w - (L.ph ? 72 : 96))); // the same for every step; in the last one the names of the lines stand to the right of 2100
  const AX = a => L.x0 + (a / 100) * L.w, AY = s => L.y1 - s * L.h, age = x => clamp(((x - L.x0) / L.w) * 100, 0, 100); // age to the right, survivors upwards
  const X = t => L.x0 + ((t - v.t0) / (v.t1 - v.t0)) * L.w, Y = a => L.y1 - ((a - v.a0) / (v.a1 - v.a0)) * L.h; // time to the right, years of life upwards
  const said = [], box = (w, x, y, { size = L.size, align }) => { const l = x - w * (align === 'right' ? 1 : align === 'center' ? 0.5 : 0); return [l, y - size * 0.75, l + w, y + size * 0.2]; }; // the room the words of this frame have taken, for those that look for a place after them
  const hit = (p, q, dx, dy) => p[0] < q[2] + dx && q[0] < p[2] + dx && p[1] < q[3] + dy && q[1] < p[3] + dy;
  const label = (g, str, x, y, o = {}) => { const w = text(g, str, x, y, { size: L.size, weight: 600, color: theme.ink, halo: theme.ground, ...o }); said.push(box(w, x, y, o)); return w; };
  const quiet = o => ({ size: L.axis, weight: 500, color: theme.ink2, ...o });
  const fade = (g, k, fn) => { if (k > 0.005) { g.save(); g.globalAlpha *= clamp(k); fn(); g.restore(); } };

  // ---------------------------------------------------------------- steps 1 and 2: the ropes
  const ropePath = f => { const p = new Path2D(); for (let a = 0; a <= 100; a += a < 10 ? 1 : 2) p.lineTo(AX(a), AY(f(a))); return p; };

  function axes(g, k) {
    fade(g, k, () => {
      for (const s of [0, 0.25, 0.5, 0.75, 1]) { fade(g, smooth(v.turn * 3 - 2), () => { line(g, L.x0, AY(s), L.x1, AY(s), theme.rule, 1); text(g, String(s * 100), L.x0 - 8, AY(s) + 5, quiet({ align: 'right' })); }); }
      fade(g, smooth(v.turn * 3 - 2), () => text(g, 'alive, of 100 newborns', L.x0 + 2, AY(1) - 9, quiet()));
      if (v.turn >= 1) return ageStrip(g, L.x0, L.x1, L.y1 + 3, theme, { ticks: [0, 20, 40, 60, 80, 100], size: L.axis, format: a => (a ? String(a) : 'age 0') });
      g.save(); g.translate(L.x0, L.y1); g.rotate((v.turn - 1) * Math.PI / 2); ageStrip(g, 0, lerp(L.h, L.w, v.turn), 3, theme, { ticks: [0, 20, 40, 60, 80, 100], size: L.axis }); g.restore(); // the age axis lies down
    });
  }

  /** one thread for every year. They lie still, so each is drawn only once, when its year comes */
  function threads(g, upTo, alpha) {
    if (alpha < 0.005) return; const n = clamp(Math.floor(upTo - D.y0) + 1, 0, D.n), loom = ((D.looms ||= {})[alpha] ||= { plate: ctx.plate(), n: 0, run: 0 }); if (n < loom.n) loom.run++;
    loom.plate(g, loom.run, q => { loom.n = 0; q.strokeStyle = ageGradient(q, theme, L.x0, L.x1, 1, true); q.lineWidth = L.ph ? 0.6 : 0.9; q.globalAlpha = alpha; },
      { box: [L.x0 - 2, L.y0 - 2, L.w + 4, L.h + 4], more: q => { for (; loom.n < n; loom.n++) q.stroke(D.thread[loom.n] ||= ropePath(a => D.lx[loom.n][a])); } });
  }
  function rope(g, f, { width = L.ph ? 4 : 7, alpha = 1, color } = {}) {
    if (alpha < 0.005) return; const p = ropePath(f); g.save(); g.globalAlpha *= alpha; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = theme.ground; g.lineWidth = width + 4; g.stroke(p); g.strokeStyle = color || ageGradient(g, theme, L.x0, L.x1, 1, true); g.lineWidth = width; g.stroke(p); g.restore();
  }
  function headline(g, items, k) { // big numbers above the picture: [number, words]
    fade(g, smooth(k * 2 - 1), () => { let x = L.x0 - (L.ph ? 26 : 0); for (const [big, small, gap] of items) { const w = text(g, big, x, L.head, { size: L.big, weight: 800, face: 'display', color: theme.ink }), s = text(g, small, x + 1, L.head + (L.ph ? 17 : L.c ? 22 : 30), quiet({ size: L.ph ? 13 : 15 })); x += Math.max(w, s, gap || 0) + (L.ph ? 18 : 40); } });
  }

  function theRope(g) {
    if (v.ropes < 0.005) return; const t = v.year, f = ropeAt(t), sag = v.sag, k = v.ropes, end = smooth((t - Y1 + 2) / 2);
    fade(g, k, () => {
      threads(g, t, sag < 1 ? 0 : 0.5); if (v.turn < 1) return; if (t > Y0 + 1) rope(g, a => l(0, a), { width: L.ph ? 2 : 3 });
      rope(g, a => lerp(1, f(a), sag)); const s = f(65), n = Math.round(100 * s);
      if (sag < 1) return;
      const of100 = near => (ctx.box.w < 290 && !near ? '' : ' of 100'); // to the right of the dot the narrowest phones have no room for it
      const g65 = (i, near, down) => { const y = AY(l(i, 65)); dot(g, AX(65), y, L.ph ? 4 : 6, theme.ink, theme.ground, 2); const q = `${Math.round(100 * l(i, 65))}${of100(near)} reach 65`; label(g, q, AX(65) + (near ? -12 : 12), y + down, { align: near ? 'right' : 'left', haloWidth: 7 }); };
      line(g, AX(65), AY(0), AX(65), AY(s), theme.ink3, 1);
      if (end > 0) { fade(g, end, () => { g65(N - 1, true, L.ph ? 22 : 30); g65(0, L.w < 420, L.w < 420 ? 20 : -8); label(g, '2024', AX(L.ph ? 89 : 87.5), AY(l(N - 1, 86)) - 6, {}); label(g, '1751', AX(12), AY(l(0, 12)) + (L.ph ? 20 : 30), {}); if (!L.ph) label(g, '1773, a year of famine', AX(9), AY(l(22, 9)) + 26, quiet({ halo: theme.ground })); }); }
      if (end < 1) fade(g, 1 - end, () => { dot(g, AX(65), AY(s), L.ph ? 4 : 6, theme.ink, theme.ground, 2); label(g, `${n}${of100()} reach 65`, AX(65) + 12, AY(s) - 10, { haloWidth: 7 }); });
    });
    headline(g, [[String(Math.floor(t + 0.001)), 'Sweden', L.ph ? 74 : 190], [fmt.num(lerp(e0(Math.floor(t) - Y0), e0(Math.min(N - 1, Math.floor(t) - Y0 + 1)), t % 1), 1), L.ph || ctx.box.w < 600 ? 'years of life expectancy' : 'years of life expectancy: the area under the rope']], k * sag);
  }

  // ---------------------------------------------------------------- step 2: the gap, by the age that made it
  // The film: 1900 grows into 1950, the layers leave the gap for a column under the rope; the same for 2000 and 2024.
  const ERAS = [{ from: 1900, to: 1950, run: [0.06, 0.34], move: [0.36, 0.58] }, { from: 2000, to: 2024, run: [0.62, 0.78], move: [0.8, 1] }];
  const part = ([a, b], t) => clamp((t - a) / (b - a));
  function layers(g, y0, y1, place) { // place(band) -> null to stay in the gap, or how far the layer has moved to its slot
    const base = ropeAt(y0), p = between(D.gap, y0), q = between(D.gap, y1), lo = new Float64Array(101), hi = new Float64Array(101); for (let a = 0; a <= 100; a++) hi[a] = base(a);
    for (let b = 0; b < BANDS; b++) {
      let far = 0; for (let a = 0; a <= 100; a++) { lo[a] = hi[a]; const d = q(b * 101 + a) - p(b * 101 + a); hi[a] += d; far = Math.max(far, Math.abs(d)); } if (far < 1e-5) continue;
      const slot = place?.(b), k = slot ? slot.k : 0; if (slot && k <= 0) continue; const s = b * 5;
      g.beginPath(); // the upper edge from left to right, the lower one back: in the gap or, stretched into a rectangle, in the column
      const pt = (a, y, edge) => (k ? [lerp(AX(a), slot.x + ((a - s) / (100 - s || 1)) * slot.w, k), lerp(AY(y), edge, k)] : [AX(a), AY(y)]);
      for (let a = s; a <= 100; a++) g.lineTo(...pt(a, hi[a], slot?.top)); for (let a = 100; a >= s; a--) g.lineTo(...pt(a, lo[a], slot?.foot)); g.closePath();
      const c = theme.age(b * 5 + 2.5); g.fillStyle = c; g.fill(); if (k === 0 || k === 1) { g.strokeStyle = c; g.lineWidth = 0.7; g.stroke(); }
    }
  }
  /** the column: one slot per age group, youngest at the bottom; k(b) tells how far each layer has come */
  function column(g, y0, y1, x, k, { low = AY(0) - 1, share = L.ph ? 0.47 : 0.5, years = 19, left = false, under = y0 } = {}) { // under: the rope that hangs over it
    const w = L.ph ? 26 : L.c ? 44 : 66, unit = (L.h * share) / years, foot = low, slot = []; let y = foot, top = foot;
    for (let b = 0; b < BANDS; b++) { const s = gain(y0, y1, b * 5, Math.min(100, b * 5 + 4)) * unit; slot.push({ x, w, foot: y, top: y - s }); y -= s; top = Math.min(top, y); }
    layers(g, y0, y1, b => ({ ...slot[b], k: k(b) }));
    return { x0: x, x: x + w, top, unit, foot, left, under };
  }
  function words(g, y0, y1, col, k, brief) { // what the column says, group by group: shares, or years where shares make no sense (a small gain, a loss, one group against the others); brief: only the largest share
    fade(g, k, () => {
      const sh = shares(y0, y1), all = gain(y0, y1), odd = all < 1 || sh.some(s => s < -0.005 || s > 1.005), size = L.size, names = L.ph || odd || L.w < 700 ? ['under 15', '15 to 64', L.flat && !odd ? '65+' : '65 and over'] : ['children under 15', 'ages 15 to 64', '65 and over'], gap = L.ph ? 6 : 12, side = col.left ? { align: 'right' } : {}, x = col.left ? col.x0 - gap : col.x + gap, edge = col.left ? col.x : col.x0, lead = size * 1.3; let y = col.foot, last = col.foot - 3 + lead;
      sh.forEach((s, i) => { const len = s * all * col.unit, mid = y - len * (i || brief ? 0.5 : 0.68) + size * 0.35, strong = Math.abs(s) === Math.max(...sh.map(Math.abs)); y -= len; if (!strong && (brief || (L.flat && !odd && Math.abs(s) < 0.15))) return;
        const pct = `${Math.round(100 * s)}%`, say = odd ? [`${names[i]}: ${signed(s * all)}${L.flat ? '' : ' years'}`] : brief && !i ? [pct, names[i]] : [`${pct} ${names[i]}`]; last = odd ? last - lead : Math.min(mid - (say.length - 1) * lead * 0.5, last - lead); say.forEach((q, j) => label(g, q, x, last + j * lead, { weight: strong ? 700 : 500, color: strong ? theme.ink : theme.ink2, size, ...side })); });
      const top = Math.min(col.top, last - size) - (L.flat ? 6 : L.ph ? 10 : 14); label(g, `${y0} to ${y1}`, edge, top, { ...side, size: L.axis, weight: 500, color: theme.ink2 });
      const n = `${signed(all)} years`, base = top - size * 1.25, full = L.ph && x > AX(40) ? 18 : L.mid; let z = full; g.font = font(full, 800, 'display'); const w = g.measureText(n).width / full, hang = ropeAt(col.under);
      if (!col.left) while (z > full * 0.75 && AY(hang(Math.min(100, Math.ceil(age(edge + w * z + 4))))) > base - z * 0.75 - 4) z -= 0.5; // a smaller number where the rope comes down
      label(g, n, edge, base, { ...side, size: z, weight: 800, face: 'display' });
    });
  }
  /** the years beside their ropes, [year, the other year, age]: above the rope that hangs higher, below the other, near the given age, where the year lies on none of the words and least on the ropes */
  function tags(g, list, ropes) {
    const s = L.size, tall = s * 0.75;
    for (const [t, other, near] of list) {
      const f = ropeAt(t), h = ropeAt(other); g.font = font(s, 600); const w = g.measureText(String(t)).width; let spot, least = 1e9;
      for (let a = 5; a <= 95; a++) for (const shift of [0, 0.5]) {
        const up = f(a) >= h(a), x = AX(a) + (up ? 4 - shift * w : (shift - 1) * w - 7), y = AY(f(a)) + (up ? (L.ph ? -5 : -8) : tall + 5), p = [x, y - tall, x + w, y]; if (p[1] < L.y0 + 2 || y > L.y1 - 5 || p[2] > L.x1 + 8) continue;
        let bad = Math.abs(a - near) * 0.03; for (const q of said) if (hit(p, q, 9, L.flat ? 9 : 5)) bad += 50;
        for (const r of ropes) { const q = ropeAt(r), d = Math.min(y + 3 - AY(q(Math.floor(age(x - 2)))), AY(q(Math.ceil(age(x + w + 2)))) - p[1] + 3); if (d > 0) bad += d * (r === t ? 0.25 : 1); } // how deep the rope runs through the word: ropes only fall, so their heights at its two ends tell
        if (bad < least) { least = bad; spot = p; }
      }
      if (spot) label(g, String(t), spot[0], spot[3]);
    }
  }
  /** the world or Bangladesh: the rope of 1950 grows into that of 2023, then the layers move into one column */
  function theLand(g) {
    const Q = st.land, f = v.land, t = lerp(U0, U1, ease.inOut(part([0.03, 0.7], f))), on = part([0.72, 1], f); D = Q.ropes;
    fade(g, v.eras, () => {
      threads(g, U1, 0.13); layers(g, U0, t); const col = on > 0 ? column(g, U0, U1, AX(L.ph ? 5 : 7), b => ease.inOut(clamp(on * 1.9 - (b / BANDS) * 0.9)), { share: L.flat ? 0.25 : L.ph ? 0.35 : 0.4, years: 37.3 }) : null;
      if (Q.low) fade(g, smooth(f * 12 - 11), () => { g.strokeStyle = theme.ink3; g.lineWidth = L.ph ? 1 : 1.3; g.stroke(ropePath(ropeAt(Q.low))); });
      for (const y of [t, U0]) rope(g, ropeAt(y), { width: L.ph ? 1.8 : 2.5, color: theme.ink }); if (col) words(g, U0, U1, col, smooth(on * 4 - 3));
      fade(g, smooth(f * 12 - 11), () => { tags(g, [[U1, U0, 62], [U0, U1, 62]], [U0, U1, ...(Q.low ? [Q.low] : [])]); if (Q.low) label(g, L.ph ? '1971, war' : '1971, a year of war', AX(L.ph ? 47 : 50), AY(L.ph ? 0.05 : 0.045), quiet({ halo: theme.ground })); });
      if (f < 1) label(g, String(Math.floor(t + 0.01)), AX(76), AY(ropeAt(t)(76)) - 12, { size: L.size + 2, weight: 700 });
    });
    D = SWEDEN; headline(g, [[Q.name, L.ph ? 'UN estimates. Colour: the age that made the gain' : 'UN estimates. Colour: the age whose better survival made the gain']], v.eras);
  }
  function theEras(g) {
    if (v.eras < 0.005) return; if (st.land) return theLand(g); const s = st.from;
    fade(g, v.eras, () => {
      threads(g, Y1, 0.13);
      const xs = [AX(L.ph ? 5 : 7), AX(L.flat ? 46 : L.ph ? 43 : 44)];
      if (s != null) {
        const e = s + 50; layers(g, s, e); for (const [t, up] of [[e, 1], [s, 0]]) { rope(g, ropeAt(t), { width: L.ph ? 1.8 : 2.5, color: theme.ink }); }
        // while the ropes hang low, or the first one lower than the column is tall, the room is to the right of them; later it is underneath. One scale for all: the largest gain, 27.2 years, takes 54% of the height
        const all = gain(s, e), scale = { share: 0.54, years: 27.2 }, early = ropeAt(e)(76) < 0.3 || (all / 27.2) * 0.54 + 0.12 > ropeAt(s)(30);
        const col = early ? column(g, s, e, AX(L.ph ? 88 : 90), () => 1, { ...scale, left: true, low: Math.max(AY(Math.max(lerp(0.7, 0.3, clamp(all / 26)), ropeAt(e)(60) - 0.18)), L.y0 + (L.ph ? 72 : L.size * 8)) }) : column(g, s, e, xs[0], () => 1, scale);
        words(g, s, e, col, 1); return tags(g, [[e, s, 47], [s, e, 62]], [s, e]);
      }
      const f = v.film, runs = ERAS.map(E => ease.inOut(part(E.run, f))), glide = f < ERAS[0].move[0] ? lerp(1900, 1950, runs[0]) : f < ERAS[1].run[0] ? lerp(1950, 2000, ease.inOut(part([0.52, 0.62], f))) : lerp(2000, 2024, runs[1]);
      ERAS.forEach((E, i) => {
        const t = lerp(E.from, E.to, runs[i]); if (f < E.run[0]) return; layers(g, E.from, t);
        const on = part(E.move, f), k = b => ease.inOut(clamp(on * 1.9 - (b / BANDS) * 0.9)), col = on > 0 ? column(g, E.from, E.to, xs[i], k, { under: 1900, ...(L.flat && { share: 0.36 }) }) : null;
        rope(g, ropeAt(E.from), { width: L.ph ? 1.6 : 2.2, color: theme.ink }); if (!i && f >= 0.52) rope(g, ropeAt(E.to), { width: L.ph ? 1.6 : 2.2, color: theme.ink });
        if (col) words(g, E.from, E.to, col, smooth(on * 4 - 3), L.flat);
      });
      rope(g, ropeAt(glide), { width: L.ph ? 2.4 : 3.5, color: theme.ink });
      fade(g, smooth(f * 12 - 11), () => tags(g, [[1900, 1950, 66], [1950, 1900, 53], [2024, 2000, 86]], [1900, 1950, 2000, 2024]));
      if (f < 1) label(g, String(Math.floor(glide + 0.01)), AX(76), AY(ropeAt(glide)(76)) - 12, { size: L.size + 2, weight: 700 });
    });
    headline(g, [HOLE[s] ? [String(s), `${HOLE[s]}: the count starts in a hole`] : ['Whose years?', s != null && gain(s, s + 50) < -0.05 ? 'Colour: the age whose worse survival made the loss' : s != null && !L.ph ? 'Colour: the age whose better survival made the gain' : L.ph ? 'Colour: the age whose better survival made them' : 'Colour: the age whose better survival made the gain. Sweden']], v.eras);
  }

  // ---------------------------------------------------------------- step 3: the middle half
  const strip = document.createElement('canvas'), upright = ctx.plate(), flat1 = ctx.plate(); strip.width = 800; strip.height = 4; // the colours of a hundred years, to be laid along a turning piece: far cheaper than a gradient for each
  { const q = strip.getContext('2d'); q.fillStyle = ageGradient(q, theme, 0, 800, 1, true); q.fillRect(0, 0, 800, 4); }
  /** all pieces upright, one beside the other, in the frame of step 3; and all of them lying, one above the other */
  const standing = (g, o) => upright(g, '', q => { const all = far() - Y0; q.strokeStyle = ageGradient(q, theme, L.y1, L.y1 - L.h); q.lineWidth = Math.max(L.ph ? 0.9 : 1.4, (L.w / all) * 0.86); PIECE.forEach((P, i) => { const x = L.x0 + ((i + 0.5) / all) * L.w; q.beginPath(); q.moveTo(x, L.y1 - (P[0] / 100) * L.h); q.lineTo(x, L.y1 - (P[CUT] / 100) * L.h); q.stroke(); }); }, { box: [L.x0 - 1, L.y0 - 8, L.w + 2, L.h + 9], ...o });
  const lying = g => flat1(g, '', q => { q.strokeStyle = ageGradient(q, theme, L.x0, L.x1, 1, true); q.lineWidth = L.ph ? 0.8 : 1.3; PIECE.forEach((P, i) => { const y = AY((i + 0.5) / N); q.beginPath(); q.moveTo(AX(P[0]), y); q.lineTo(AX(P[CUT]), y); q.stroke(); }); }, { box: [L.x0 - 1, L.y0 - 1, L.w + 2, L.h + 2] });
  function pieces(g) {
    if (Math.max(v.piece, v.one) < 0.005) return; const flat = clamp(v.cut), up = clamp(v.cut - 1), wide = Math.max(L.ph ? 0.9 : 1.4, (X(1) - X(0)) * 0.86), d = ctx.dpr;
    fade(g, v.piece * (1 - flat), () => { threads(g, Y1, 0.13); for (const [s, q, x, align] of [[0.75, 'a quarter have died', L.x1, 'right'], [0.25, 'three quarters have died', L.x0 + 8, 'left']]) { line(g, L.x0, AY(s), L.x1, AY(s), theme.ink, 1.5); fade(g, smooth(v.piece * 2 - 1), () => label(g, q, x, AY(s) - 7, { align, size: L.axis })); } }); // each at the end of its line where no rope passes
    fade(g, 1, () => {
      g.lineCap = 'butt'; g.lineJoin = 'round';
      if (up >= 1) { // they stand: one picture, stretched while the camera moves. Nothing leaves the frame
        const all = far() - Y0, kx = all / (v.t1 - v.t0), ky = 100 / (v.a1 - v.a0), at = [kx, 0, 0, ky, X(Y0) - kx * L.x0, Y(0) - ky * L.y1], room = [L.x0 - 1, L.y0 - 8, L.w + 2, L.h + 9]; g.beginPath(); g.rect(...room); g.clip(); g.globalAlpha = v.piece;
        standing(g, { at: Math.abs(at[4]) + Math.abs(at[5]) < 1e-6 && kx === 1 && ky === 1 ? undefined : at });
        if (v.one > v.piece) { const x = X(R0 + 0.5); g.strokeStyle = ageGradient(g, theme, Y(0), Y(100)); g.lineWidth = wide; g.globalAlpha = 1 - (1 - v.one) / (1 - v.piece); g.beginPath(); g.moveTo(x, Y(PIECE[R0 - Y0][0])); g.lineTo(x, Y(PIECE[R0 - Y0][CUT])); g.stroke(); } return;
      }
      const oy = i => AY((i + 0.5) / N); g.globalAlpha = v.piece * lerp(0.55, 1, flat);
      if (flat < 1) { // on their way from the ropes to the pile
        g.strokeStyle = ageGradient(g, theme, L.x0, L.x1, 1, true); g.lineWidth = L.ph ? 0.8 : 1.3;
        for (let i = 0; i < N; i++) { g.beginPath(); for (let p = 0; p <= CUT; p++) g.lineTo(AX(PIECE[i][p]), lerp(AY(0.75 - p / (2 * CUT)), oy(i), flat)); g.stroke(); }
        return;
      }
      const turn = i => ease.inOut(clamp(up * 2.2 - (i / N) * 1.2)); let i0 = 0, i1 = N; while (i0 < N && turn(i0) >= 1) i0++; while (i1 > i0 && turn(i1 - 1) <= 0) i1--; // from i0 to i1 they are turning
      if (i0) standing(g, { x1: X(Y0 + i0) }); if (i1 < N) { g.save(); g.beginPath(); g.rect(L.x0 - 1, L.y0 - 1, L.w + 2, AY(i1 / N) - L.y0 + 1); g.clip(); lying(g); g.restore(); }
      for (let i = i0; i < i1; i++) {
        const P = PIECE[i], k = turn(i), c = Math.cos((k * Math.PI) / 2), s = Math.sin((k * Math.PI) / 2), r = lerp(L.w, L.h, k) / 100, w = lerp(L.ph ? 0.8 : 1.3, wide, k);
        g.setTransform(d * c * r, -d * s * r, d * s, d * c, d * lerp(L.x0, X(Y0 + i + 0.5), k), d * lerp(oy(i), L.y1, k)); g.drawImage(strip, P[0] * 8, 1, (P[CUT] - P[0]) * 8, 2, P[0], -w / 2, P[CUT] - P[0], w);
      }
      g.setTransform(d, 0, 0, d, 0, 0);
    });
    fade(g, v.piece * (up > 0 ? 1 : smooth(flat * 4 - 3)), () => { const k = ease.inOut(up); if (k >= 1) return; g.save(); g.translate(L.x0, L.y1); g.rotate((-k * Math.PI) / 2); ageStrip(g, 0, lerp(L.w, L.h, k), k > 0.5 ? -9 : 3, theme, {}); g.restore(); });
    headline(g, [['The middle half', 'of all deaths, by age. Sweden']], v.piece * v.names);
    fade(g, v.piece * smooth(flat * 6 - 5) * smooth(1 - up * 5), () => { label(g, '1751', AX(74), AY(0.005)); label(g, '2024', AX(95), AY(0.97)); }); // the pile while it lies: old years below, new ones on top
    const k = v.piece * v.names * smooth(up * 5 - 4); if (k < 0.005) return;
    fade(g, k, () => {
      const gr = ageGradient(g, theme, Y(0), Y(100)); g.fillStyle = gr; g.fillRect(L.x0 - 8, Y(100), 5, Y(0) - Y(100));
      for (const a of [0, 20, 40, 60, 80, 100]) text(g, a ? String(a) : L.ph ? '0' : 'age 0', L.x0 - 13, Y(a) + 5, quiet({ align: 'right' }));
      for (const t of L.ph ? [1751, 1900, 2024] : [1751, 1800, 1850, 1900, 1950, 2024]) text(g, String(t), X(t + 0.5), L.y1 + 19, quiet({ align: 'center' }));
      const z = L.ph ? 15 : 22, one = X(1751), two = X(2025), P = PIECE[0], Q = PIECE[N - 1], tight = L.ph || L.w < 600;
      label(g, '65 years', one + 4, Y(L.ph ? 88 : 86), { size: L.mid, weight: 800, face: 'display' }); label(g, tight ? 'ages 3 to 68, in 1751' : 'between the ages 3 and 68, in 1751', one + 5, Y(L.ph ? 88 : 86) + z, quiet({ size: L.ph ? 13 : 15 }));
      const yy = Y(L.ph ? 27 : 48); label(g, '13 years', two, yy, { size: L.mid, weight: 800, face: 'display', align: 'right' }); label(g, tight ? 'ages 79 to 92, in 2024' : 'between 79 and 92, in 2024', two, yy + z, quiet({ size: L.ph ? 13 : 15, align: 'right' }));
      for (const [x, p] of [[one, P], [two, Q]]) { line(g, x, Y(p[0]), x, Y(p[CUT]), theme.ink, L.ph ? 2 : 3); }
      line(g, two, yy - L.mid * 0.9, two, Y(Q[0]) + 4, theme.ink, 1);
      label(g, 'a quarter die younger', X(L.ph ? 1912 : 1945), Y(L.ph ? 6 : 20), quiet({ halo: theme.ground })); label(g, 'a quarter die older', X(L.ph ? 1893 : 1885), Y(L.ph ? 95 : 93), quiet({ halo: theme.ground }));
      if (st.hover != null) { const x = X(Y0 + st.hover + 0.5); line(g, x, Y(PIECE[st.hover][0]), x, Y(PIECE[st.hover][CUT]), theme.ink, L.ph ? 2 : 4); }
      // the gap inside one country, on the same scale of ages
      const x = X(2024) + (ctx.box.w < 290 ? 15 : ctx.box.w < 310 ? 22 : L.ph ? 26 : tight ? 28 : 46), y = RICH.map(Y); line(g, x, y[0], x, y[1], theme.ink, 1.5); for (const q of y) line(g, x - 5, q, x + 5, q, theme.ink, 2.5);
      const s = L.ph ? 13 : 14; if (L.ph) { const mid = (y[0] + y[1]) / 2 + 4, d = Math.max(16, (y[0] - y[1]) / 2); label(g, 'richest', x + 9, mid - d, { size: s }); label(g, 'poorest', x + 9, mid + d, { size: s }); label(g, 'US men', x + 9, mid, quiet({ size: s })); } else { label(g, 'richest 1%: 87.3', x + 11, y[1] + 2, { size: s }); label(g, 'poorest 1%: 72.7', x + 11, y[0] + 8, { size: s }); ['expected age at', 'death, men of 40,', 'United States,', '2001 to 2014'].forEach((q, i) => label(g, q, x + 11, y[0] + 30 + i * 18, quiet({ size: s }))); }
    });
  }

  // ---------------------------------------------------------------- steps 4 and 5: the record
  const women = t => { const i = clamp(t - R0, 0, W.length - 1), j = Math.floor(i); return lerp(W[j], W[Math.min(j + 1, W.length - 1)], i - j); };
  for (const m of LIMITS) { const s = m.on === 'both' ? BOTH : W; m.broke = null; for (let i = m.y - R0; i < s.length; i++) if (s[i] > m.v) { m.broke = R0 + i; break; } }
  const FIT = rec.fit['1840-2000'], PACE = [FIT.perYear, rec.fit['2000-2023'].perYear], fit = t => FIT.at2000 + (t - 2000) * FIT.perYear;
  const TOLD = 9000, DRAWN = (900 / TOLD) * (R1 - R0); // ms for the whole record; the straight line comes when the dots have reached 2000, in 900 ms
  function record(g) {
    if (v.record < 0.005) return; const t = v.rec, n = Math.min(W.length, Math.floor(t - R0 + 1e-6) + 1), small = v.now, r = lerp(L.ph ? 1.7 : L.c ? 2.4 : 3, L.ph ? 2.4 : 4, small);
    fade(g, v.record, () => {
      const shown = a => smooth((Y(a) - L.y0 + Math.min(30, L.h * 0.19)) / 24) * smooth((L.y1 + 6 - Y(a)) / 6); g.save(); if (small > 0) { g.beginPath(); g.rect(L.x0 - 1, 0, ctx.W, L.y1 + 8); g.clip(); }
      const end = Math.min(L.x1, X(END)); for (let a = 40; a <= 100; a += 10) { const k = shown(a); fade(g, k, () => line(g, L.x0, Y(a), end, Y(a), theme.rule, 1)); }
      if (!small || v.now < 1) fade(g, 1 - small, () => { const e = lerp(R0, 2000, ease.inOut(clamp((t - 2000) / DRAWN))); if (e > R0) line(g, X(R0), Y(fit(R0)), X(e), Y(fit(e)), theme.accent, L.ph ? 1.5 : 2); });
      curve(g, n, i => [X(R0 + i), Y(BOTH[i])], theme.ink3, L.ph ? 1.4 : 2);
      curve(g, n, i => [X(R0 + i), Y(W[i])], theme.ink, 1, { alpha: 0.35 }); g.fillStyle = theme.ink; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(X(R0 + i), Y(W[i]), r, 0, 6.2832); g.fill(); }
      for (const m of LIMITS) limit(g, m, t); g.restore();
      for (let a = 40; a <= 100; a += 10) { const k = shown(a); fade(g, k, () => text(g, String(a), L.x0 - 8, Y(a) + 5, quiet({ align: 'right' }))); }
      const tick = (list, k) => fade(g, k, () => { for (const y of list) text(g, String(y), clamp(X(y), L.x0 + 4, L.x1 - 12), L.y1 + 22, quiet({ align: 'center' })); });
      line(g, L.x0, L.y1, end, L.y1, theme.rule, 1.5); tick(L.ph ? [1840, 1900, 1950, 2000] : [1840, 1860, 1880, 1900, 1920, 1940, 1960, 1980, 2000, 2023], 1 - smooth(small * 3)); tick(ctx.box.w < 290 ? [1950, 2023, 2100] : L.ph ? [1950, 2023, 2050, 2100] : [1950, 1975, 2000, 2023, 2050, 2075, 2100], smooth(small * 3 - 2));
      const i = n - 1, done = smooth((t - R1 + 3) / 3) * (1 - small);
      if (done < 1 && !small) { dot(g, X(R0 + i), Y(W[i]), r * 2, theme.ink, theme.ground); label(g, LAND[rec.who[i]], X(R0 + i) + 12, Y(W[i]) + 22); }
      fade(g, done, () => {
        for (const [y, a, q, al] of L.ph ? [[1866, L.flat ? 42 : 45.5, 'Norway']] : [[1842, 42.2, 'Sweden'], [1868, 45.2, 'Norway'], [1932, 59.6, 'Australia'], [1966, 71.2, 'Iceland'], ...(L.c ? [] : [[1991, 77.6, 'Japan']])]) label(g, q, X(y), Y(a), { align: al || (y < 1850 ? 'left' : 'center'), color: theme.ink2, size: L.size });
        label(g, 'women', X(2024), Y(88.9), { align: 'right', size: Math.max(13, L.size - 1) }); label(g, L.c ? 'both sexes' : 'women and men', X(2024), L.ph ? Y(78.2) + 33 : Y(L.c ? 77 : 80.5), { align: 'right', size: Math.max(13, L.size - 1), color: theme.ink2 });
        dial(g);
      });
      if (born()) fade(g, small ? 1 : done, () => dot(g, X(born()), Y(women(born())), L.ph ? 5 : 7, theme.you, theme.ground));
    });
    const y = Math.floor(t + 1e-6), i = y - R0; headline(g, [[String(y), L.ph ? LAND[rec.who[i]] : `the record was held by ${LAND[rec.who[i]]}`, L.ph ? 84 : 200], [fmt.num(W[i], 1), 'years, women']], v.record * (1 - small));
  }
  /** the reader's own year: its words stand to the left of the dot or, where others stand already, below both lines at the end of a stem that runs behind everything */
  const born = () => { const y = ctx.you.get()?.born; return y >= (v.now ? 1953 : 1850) && y <= R1 ? y : 0; };
  function me(g) {
    const y = born(), now = v.now; if (!y || v.record < 0.005) return;
    const a = women(y), x = X(y), names = L.c ? ['you'] : [`you, born ${y}: ${fmt.num(a, 1)}`, 'you'], both = px => Y(BOTH[clamp(Math.round(v.t0 + ((px - L.x0) / L.w) * (v.t1 - v.t0)), R0, y) - R0]);
    fade(g, v.record * (now ? Math.max(1 - now * 6, now * 3 - 2) : smooth((v.rec - R1 + 3) / 3)), () => { // while the camera moves only the dot is there
      g.font = font(L.size, 700); const wide = names.map(q => g.measureText(q).width), tries = names.map((q, i) => [i, x - (L.ph ? 7 : 11) - wide[i], Y(a) - (L.ph ? 5 : L.c ? 3 : 8)]);
      for (let at = both(x) + L.size + 2; at < L.y1 - 14; at += 3) for (const s of [0.5, 0, 1]) { const l = clamp(x - s * wide[0], L.x0, L.x1 + 8 - wide[0]); if (at - L.size > both(l)) tries.push([0, l, at, true]); }
      const last = names.length - 1; tries.push([last, clamp(x - wide[last] / 2, L.x0, L.x1 - wide[last]), Y(a) - 12]); // no room anywhere else: above the dot
      const free = on => tries.find(([i, l, at]) => l >= L.x0 && !said.some(q => q[4] !== on && hit(box(wide[i], l, at, {}), q, 4, 4))), [i, l, at, stem] = free('') || free('plank') || tries[0]; // rather on a fallen plank than on a word
      if (stem) { g.save(); g.globalCompositeOperation = 'destination-over'; line(g, x, Y(a), x, at - L.size, theme.you, 1.5); g.restore(); } label(g, names[i], l, at, { color: theme.you, weight: 700 });
    });
  }
  /** a ceiling: a beam from the year it was announced; when the line of its own group rises through it, it breaks there and the far piece hangs down */
  function limit(g, m, t) {
    const show = smooth((t - m.y + 1) / 2), old = v.now * (m.broke ? 1 : 0); if (show < 0.01 || old >= 1) return;
    const snap = m.broke ? ease.out(clamp((t - m.broke) / 5)) : 0, h = L.ph ? 3 : 5, y = Y(m.v), xa = X(m.y), xe = m.broke ? X(m.broke) : X(R1) + (L.ph ? 6 : 14), far = m.broke ? (L.ph ? 30 : 62) : 0;
    fade(g, show * (1 - old), () => {
      g.fillStyle = theme.ink; g.fillRect(xa, y - h / 2, xe - xa, h); if (far) { g.save(); g.translate(xe + snap * 3, y); g.rotate(snap * 0.62); g.globalAlpha *= lerp(1, 0.45, snap); g.fillRect(0, -h / 2, far, h); g.restore(); }
      said.push([xa, y - h, xe, y + h]); for (let i = 0; i < far; i += 8) { const c = Math.cos(snap * 0.62), s = Math.sin(snap * 0.62), j = Math.min(far, i + 8); said.push([xe + i * c, y + i * s - h, xe + j * c, y + j * s + h, 'plank']); }
      line(g, xa, y - h * 1.6, xa, y + h * 1.6, theme.ink, h * 0.6);
      const z = L.ph ? 12.5 : L.c ? 13 : 15, who = L.ph ? m.who.split(' ').pop().replace('others', 'Olshansky').replace('-Pichat', ctx.box.w < 290 ? '-P.' : '-Pichat') : m.who, x = xa - 9 - (m.left ? X(m.left) - X(0) : 0);
      fade(g, 1 - v.now * 2, () => { label(g, L.c && !L.ph ? `${m.on === 'both' ? 'both sexes' : 'women'}, ${who}, ${m.y}: ${m.v}` : `${who}, ${m.y}: ${m.v}`, x, y + (L.c ? 4 : -4), { align: 'right', size: z, haloWidth: 4 }); if (!L.c) label(g, `${m.on === 'both' ? 'women and men' : 'women'}${m.broke ? (snap > 0.5 ? `, passed in ${m.broke}` : '') : ', holds: 84.2 in 2023'}`, x, y + z * 1.2 - 4, quiet({ align: 'right', size: z - 1, halo: theme.ground })); });
    });
  }
  /** a day of 24 hours that gives six back */
  function dial(g) {
    const low = L.c || L.h < 450, r = L.low ? 22 : L.ph ? 26 : low ? Math.min(44, L.h * 0.14) : 74, cx = L.ph ? L.x1 - 112 : L.x1 - (low ? 200 : 292), cy = L.y1 - r - (L.low ? 7 : L.ph ? 12 : 26), a = (FIT.perYear * 24 / 24) * 6.2832; // low: the falling planks need the room above it
    said.push([cx - r * 0.75, cy - r, L.x1, cy + r]); g.beginPath(); g.arc(cx, cy, r, 0, 6.2832); g.fillStyle = theme.ground; g.fill(); g.strokeStyle = theme.ink; g.lineWidth = L.ph ? 1.5 : 2.5; g.stroke();
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r - (L.ph ? 3 : 6), -Math.PI / 2, -Math.PI / 2 + a); g.closePath(); g.fillStyle = theme.accent; g.fill();
    if (!L.ph) for (let i = 0; i < 24; i++) { const q = (i / 24) * 6.2832, c = Math.sin(q), s = -Math.cos(q), d = i % 6 ? 5 : 11; line(g, cx + c * (r - 1), cy + s * (r - 1), cx + c * (r - d), cy + s * (r - d), theme.ink, i % 6 ? 1 : 2.5); }
    const x = cx + r + (L.ph ? 9 : 18); text(g, L.ph ? '+6 h' : '+6 hours', x, cy + (L.ph ? 3 : 8), { size: low ? Math.min(L.mid, 28) : L.mid, weight: 800, face: 'display', color: theme.ink }); text(g, L.ph ? 'every day' : 'every day, until 2000', x + 1, cy + (L.ph ? 20 : 32), quiet({ size: L.ph ? 13 : 15 }));
  }

  // ---------------------------------------------------------------- step 5: your line
  const reach = f => { for (let y = R1; y <= 2400; y++) if (f(y) >= 100) return y; return null; };
  const refs = PACE.map(p => y => NOW + (y - R1) * p), WHEN = refs.map(reach); // six hours a day, three hours a day, and the first year at 100
  const UN = y => jpn.at('e0f', y);
  const mineAt = y => st.mine?.[y - R1], hours = () => { const m = st.mine, k = m.findIndex(a => a >= 100), i = k > 0 ? k : m.length - 1; return ((m[i] - NOW) / Math.max(1, i)) * 24; }; // the pace up to the year of 100, if the line gets there
  function yours(g) {
    if (v.now < 0.005) return; const m = st.mine;
    fade(g, smooth(v.now * 3 - 2), () => {
      line(g, X(2016), Y(100), X(END), Y(100), theme.ink, 1.5); label(g, '100 years', X(2016) - 8, Y(100) + 5, { align: 'right' }); if (!L.ph) ['women,', 'best country'].forEach((q, i) => label(g, q, X(1952), Y(84) + i * 17, quiet({ halo: theme.ground }))); label(g, L.ph ? 'ceiling for both sexes: 85' : L.c ? 'the ceiling of 1990, for both sexes: 85' : 'the ceiling of 1990, for women and men together: 85', X(R1) + (L.ph ? 12 : 24), Y(85) + (L.flat ? 9 : 5), quiet({ size: L.ph ? 13 : 14, halo: theme.ground }));
      fade(g, v.refs, () => {
        for (const r of refs) curve(g, END - R1 + 1, i => [X(R1 + i), Y(r(R1 + i))], theme.ink, 2, { dash: [0.1, 5.5] }); curve(g, END - R1, i => [X(R1 + 1 + i), Y(UN(R1 + 1 + i))], theme.ink3, 2, { dash: [0.1, 5.5] });
        const x = X(END) + (L.ph ? 11 : 14), size = L.ph ? 13 : 14, un = Y(UN(END)) - size * 1.2 - 5, name = (a, b, y, color = theme.ink) => { label(g, a, x, y, { size, color }); label(g, b, x, y + size * 1.2, { size, color }); }; // at the ends of the lines, where the reader's own line does not get
        name('old pace:', `100 in ${WHEN[0]}`, Math.min(Y(refs[0](END)) - size * 0.9, un - size * 2.7)); name('UN projection', L.ph ? '97.4' : 'for Japan: 97.4', un, theme.ink2); name(L.ph ? 'since 2000:' : 'pace since 2000:', `100 in ${WHEN[1]}`, Y(refs[1](END)) + size * 0.75 + 5);
      });
      if (m) {
        curve(g, m.length, i => [X(R1 + i), Y(m[i])], theme.ground, 8); curve(g, m.length, i => [X(R1 + i), Y(m[i])], theme.you, L.ph ? 3.4 : 4.5, { dash: [0.1, L.ph ? 6 : 8] });
        const i = m.findIndex(a => a >= 100), y = R1 + (i < 0 ? m.length - 1 : i); dot(g, X(y), Y(m[y - R1]), L.ph ? 6 : 8, theme.you, theme.ground); if (st.done && i >= 0) { line(g, X(y), L.y1 - 26, X(y), L.y1, theme.you, 2.5); label(g, `yours: ${y}`, X(y) - 8, L.y1 - 11, { color: theme.you, weight: 700, size: L.size + 2, align: 'right' }); }
      } else { const x = X(R1), y = Y(NOW), s = L.ph ? 0.6 : 1, w = ctx.still ? 0 : Math.sin(ctx.now / 500) * 4; dot(g, x, y, L.ph ? 9 : 12, theme.you, theme.ground); curve(g, 20, i => [x + (20 + i * 5 + w) * s, y - (6 + i * 1.6 + (i * i) / 30) * s], theme.you, 3, { dash: [0.1, 7] }); label(g, 'draw from here', x + (L.flat ? 78 : L.ph ? 30 : 126), y - (L.flat ? 24 : L.ph ? 44 : 46), { color: theme.you, weight: 700 }); }
      label(g, '87.2', X(R1) - 6, Y(NOW) - 14, { align: 'right', weight: 700 });
    });
    headline(g, [[m ? (reachOf(m) ? String(reachOf(m)) : `Not by ${R1 + m.length - 1}`) : 'When?', m ? (L.ph ? 'the record at 100, by your line' : 'the year in which the record reaches 100, by your line') : L.ph ? 'the year the record reaches 100' : 'the year in which the best country reaches 100 years, for women']], v.now);
  }
  const reachOf = m => { const i = m.findIndex(a => a >= 100); return i < 0 ? null : R1 + i; };
  function verdict() {
    const m = st.mine; if (!m || !st.done) return ctx.out('result', 'When your line is drawn, others appear beside it.');
    const y = reachOf(m), h = hours(); ctx.out('result', `${y ? `You say ${y}` : `You say not before ${R1 + m.length - 1}`}, at ${h < 0 ? 'minus ' : ''}${fmt.num(Math.abs(h), 1)} hours a day on average. The old pace gives ${WHEN[0]}, the pace since 2000 gives ${WHEN[1]}. In 2002 the authors of the record line expected 100 in about six decades, if it went on.`);
  }
  function finish() { st.done = true; v.to({ refs: 1 }, { dur: 900, delay: 200 }); verdict(); }
  const start = ui.range(ctx.controls('.slide'), { label: 'Fifty years from', min: Y0, max: Y1 - 50, step: 1, value: 1900, format: y => `${y} to ${y + 50}`, on: y => { st.from = y; st.land = null; where.set('SWE'); tell(); ctx.invalidate(); } });
  const where = ui.choice(ctx.controls('.slide'), { label: 'Whose years', options: [['SWE', 'Sweden, any fifty years'], ['WLD', 'The world, 1950 to 2023'], ['BGD', 'Bangladesh, 1950 to 2023']], value: 'SWE', on: async id => {
    if (id === 'SWE') { st.land = null; st.from = start.value; tell(); return ctx.invalidate(); }
    const Q = LANDS[id]; try { Q.ropes ||= await ropesOf(id); } catch { if (where.value === id) { where.set(st.land ? (st.land === LANDS.WLD ? 'WLD' : 'BGD') : 'SWE'); ctx.out('whose', 'The figures did not arrive. Please try again.'); } return; }
    if (where.value !== id || st.land === Q) return; st.land = Q; v.set({ land: 0 }); v.to({ land: 1 }, { dur: 5600, delay: 100, ease: 'linear' }); tell(); ctx.invalidate();
  } });
  const fifty = s => { const by = (a, b) => signed(gain(s, s + 50, a, b)); return `Survival curves of Sweden for ${s} and ${s + 50} and the gap between them, coloured by age. Life expectancy changes by ${by(0, 100)} years: under 15 ${by(0, 14)}, 15 to 64 ${by(15, 64)}, 65 and over ${by(65, 100)}.`; };
  const CALM = ctx.$('[data-out="whose"]').textContent, tell = () => { ctx.out('whose', st.land ? st.land.said : CALM); if (ctx.step === 1) ctx.describe(st.land ? `Survival curves of ${st.land.name === 'Bangladesh' ? 'Bangladesh' : 'the world'} for 1950 and 2023, UN estimates, with the gap between them coloured by the age whose better survival made it. ${st.land.said}` : st.from != null ? fifty(st.from) : SAY[1]); };
  const pace = ui.range(ctx.controls('.play'), { label: 'Hours gained every day', min: 0, max: 10, step: 0.1, value: 4, format: () => (st.mine ? fmt.num(hours(), 1) : 'draw or drag'), on: h => { st.mine = Array.from({ length: END - R1 + 1 }, (_, i) => NOW + (i * h) / 24); pace.set(h); finish(); ctx.invalidate(); } });
  const again = ui.button(ctx.controls('.play'), { label: 'Start again', kind: 'quiet', icon: 'again', on: () => { st.mine = null; st.done = false; v.to({ refs: 0 }, { dur: 300 }); pace.set(4); verdict(); ctx.invalidate(); } });
  verdict();

  function pen(p, first) {
    const y = clamp(Math.round(R1 + ((p.x - X(R1)) / (X(END) - X(R1))) * (END - R1)), R1 + 1, END), a = clamp(v.a0 + ((L.y1 - p.y) / L.h) * (v.a1 - v.a0), 66, 109);
    if (first) { st.mine = [NOW]; st.done = false; v.to({ refs: 0 }, { dur: 200 }); }
    const m = st.mine, from = first ? R1 : st.pen.y, was = first ? NOW : st.pen.a; if (y >= m.length + R1 || y > from) for (let q = from + 1; q <= y; q++) m[q - R1] = lerp(was, a, (q - from) / (y - from)); else { m.length = y - R1 + 1; m[y - R1] = a; } // going back shortens the line
    st.pen = { y, a }; ctx.invalidate();
  }
  const near = p => { if (ctx.step !== LAST || p.x < X(R1) - 24 || p.y > L.y1 || p.y < L.y0) return false; const y = Math.round(clamp(R1 + ((p.x - X(R1)) / (X(END) - X(R1))) * (END - R1), R1, END)), a = mineAt(y) ?? NOW; return (!L.ph && !p.touch) || Math.hypot(p.x - X(R1), p.y - Y(NOW)) < 44 || (st.mine && Math.abs(p.y - Y(a)) < 30); };
  function tip(p) {
    if (ctx.step === LAST) ctx.cursor(near(p) ? 'crosshair' : ''); else ctx.cursor('');
    if (ctx.step === 3 || ctx.step === LAST) { const y = Math.round(v.t0 + ((p.x - L.x0) / L.w) * (v.t1 - v.t0)), i = y - R0; if (i >= 0 && i < W.length && p.y > L.y0 && p.y < L.y1 && Math.abs(p.y - Y(W[i])) < 60) return ctx.tip.show(p.x, p.y, `<b>${y}: ${fmt.num(W[i], 1)}</b><br>women, ${data.capital(LAND[rec.who[i]])}<br>${fmt.num(BOTH[i], 1)} women and men, best country`); }
    if (ctx.step === 2 && v.cut >= 2) { const i = Math.floor(v.t0 + ((p.x - L.x0) / L.w) * (v.t1 - v.t0)) - Y0; if (i >= 0 && i < N && p.y > L.y0 && p.y < L.y1) { st.hover = i; ctx.invalidate(); return ctx.tip.show(p.x, p.y, `<b>${Y0 + i}</b><br>middle half of deaths: ${fmt.num(PIECE[i][0], 0)} to ${fmt.num(PIECE[i][CUT], 0)}<br>life expectancy ${fmt.num(e0(i), 1)}`); } }
    if (ctx.step === 0 && v.year >= Y1) { const a = Math.round(((p.x - L.x0) / L.w) * 100), s = (L.y1 - p.y) / L.h; if (a > 0 && a < 100 && s > l(22, a) - 0.02 && s < l(N - 1, a) + 0.03) { let b = 0; for (let i = 0; i < N; i++) if (Math.abs(l(i, a) - s) < Math.abs(l(b, a) - s)) b = i; st.hover = b; ctx.invalidate(); return ctx.tip.show(p.x, p.y, `<b>${Y0 + b}</b><br>${Math.round(100 * l(b, a))} of 100 reach ${a}<br>life expectancy ${fmt.num(e0(b), 1)}`); } }
    if (st.hover != null) { st.hover = null; ctx.invalidate(); } ctx.tip.hide();
  }
  ctx.onPointer({ move: tip, tap: tip, leave: () => { st.hover = null; ctx.tip.hide(); ctx.invalidate(); }, grab: p => { if (near(p)) { ctx.tip.hide(); pen(p, true); return true; } }, drag: p => pen(p, false), drop: () => { const m = st.mine; if (m.length < 4) { st.mine = null; return ctx.invalidate(); } if (m.length > END - R1 - 5) while (m.length <= END - R1) m.push(m[m.length - 1]); /* as good as at the edge */ pace.set(clamp(Math.round(hours() * 10) / 10, 0, 10)); finish(); ctx.invalidate(); } });

  // ---------------------------------------------------------------- steps
  const SAY = ['Survival curves for Sweden for every year from 1751 to 2024. In 1751 28 of 100 newborns would reach 65, in 2024 93. Life expectancy rose from 38.4 to 83.8 years.',
    'The gap between the survival curves of 1900 and 1950, coloured by the age whose better survival made it, and the same for 2000 and 2024. The first gain is 18.9 years, 56% from children under 15. The second is 4.1 years, 63% from people aged 65 and over.',
    'For every year since 1751 an upright bar from the age at which a quarter have died to the age at which three quarters have. It shrinks from 3 to 68 in 1751 to 79 to 92 in 2024.',
    'The highest life expectancy of women in any country, 1840 to 2023, rises from 46 to 87 years along a nearly straight line and passes the ceilings announced in 1928, 1936 and 1952.',
    'The record from 1950 to 2023 with room to draw it on to 2100.'];
  function step(i, prev) {
    const fresh = prev < i && !ctx.still, near = prev >= 0 && Math.abs(i - prev) === 1, dur = near ? 700 : 0; ctx.tip.hide(); ctx.cursor(''); ctx.describe(SAY[i]); st.hover = null;
    if (i === 1) { st.from = st.land = null; start.set(1900); where.set('SWE'); tell(); }
    const enter = i === 3 && prev === 2, camera = enter && v.cut >= 2; // from the bars to the record: the words go, the window moves, and where Sweden's bar of 1840 stood its dot lands
    if (camera) { v.to({ names: 0 }, { dur: 300 }); v.to({ piece: 0 }, { dur: 600, delay: 700 }); v.to({ one: 0 }, { dur: 350, delay: 1300 }); v.to({ record: 1 }, { dur: 250, delay: 1250 }); }
    else if (enter) { v.to({ names: 0, piece: 0, one: 0 }, { dur: 250 }); v.to({ record: 1 }, { dur: 300, delay: 300 }); }
    const told = v.record > 0.01, back = i === 2 && prev === 3;
    if (prev === 3) { // the camera may be on its way: let go of what was still to come
      v.set({ piece: v.piece, one: v.one, names: v.names, record: v.record });
      if (back) { v.to({ record: 0 }, { dur: 150 }); v.to({ piece: 1, one: 1, names: 1 }, { dur: 450, delay: told ? 150 : 0 }); } else v.to({ piece: 0, one: 0, names: 0 }, { dur: 200 });
    }
    v.to({ ropes: +(i === 0), eras: +(i === 1), piece: +(i === 2), names: +(i === 2), one: +(i === 2), record: +(i > 2), now: +(i === LAST) }, { dur: i === LAST || prev === LAST ? 1100 : dur });
    v.set({ turn: v.turn, sag: v.sag, year: v.year, film: v.film, rec: v.rec, cut: v.cut }); // stop the film of the step before
    v.to({ turn: 1, sag: 1, year: Y1, film: 1, rec: R1, cut: i < 2 ? 0 : 2 }, { dur: i < 2 && prev >= 2 ? 0 : dur ? 1 : 0, delay: enter && !camera ? 260 : 0 });
    const win = i < 3 ? [Y0, edge(i), 0, 100] : i === 3 ? [1838, edge(i), 40, 90] : [1950, edge(i), 66, 109]; v.to({ t0: win[0], t1: win[1], a0: win[2], a1: win[3] }, camera ? { dur: 1000, delay: 300 } : enter ? { dur: 1, delay: 260 } : back ? { dur: told ? 1 : 450, delay: told ? 150 : 0 } : { dur: i === 2 || !near ? 0 : 1200 });
    if (!fresh) return;
    if (i === 0) { v.set({ turn: 0, sag: 0, year: Y0 }); v.to({ turn: 1 }, { dur: 900, delay: 250 }); v.to({ sag: 1 }, { dur: 1000, delay: 1200 }); v.to({ year: Y1 }, { dur: 9000, delay: 2900, ease: 'linear' }); }
    if (i === 1) { v.set({ film: 0 }); v.to({ film: 1 }, { dur: 9500, delay: 300, ease: 'linear' }); }
    if (i === 2) { v.set({ cut: 0 }); v.to({ cut: 1 }, { dur: 1100, delay: 1500 }); st.up = true; }
    if (i === 3) { v.set({ rec: R0 }); v.to({ rec: R1 }, { dur: TOLD, delay: camera ? 1500 : 600, ease: 'linear' }); }
  }
  function frame() {
    const g = ctx.g; g.clearRect(0, 0, ctx.W, ctx.H); said.length = 0;
    if (st.up && ctx.step === 2 && ctx.stepTime > 2900) { st.up = false; v.to({ cut: 2 }, { dur: 2600, ease: 'linear' }); }
    axes(g, Math.max(v.ropes, v.eras, v.piece * clamp(1 - v.cut * 3)));
    theRope(g); if (st.hover != null && ctx.step === 0) rope(g, a => l(st.hover, a), { width: 3 });
    theEras(g); pieces(g); record(g); yours(g); me(g);
    return (st.up && ctx.step === 2) || (ctx.step === LAST && !st.mine && !ctx.still);
  }
  const other = () => { if (!st.land) return []; D = st.land.ropes; const row = [`${st.land.name}, ${U0} to ${U1}, UN estimates`, signed(gain(U0, U1)), ...[[0, 14], [15, 64], [65, 100]].map(q => signed(gain(U0, U1, ...q)))]; D = SWEDEN; return [row]; };
  ctx.numbers(() => {
    if (ctx.step >= 3) return { caption: 'Highest national life expectancy at birth, years', head: ['Year', 'Women', 'Country', 'Women and men'], rows: [1840, 1860, 1880, 1900, 1920, 1940, 1960, 1980, 2000, 2010, 2020, 2023].map(y => [y, fmt.num(W[y - R0], 1), data.capital(LAND[rec.who[y - R0]]), fmt.num(BOTH[y - R0], 1)]) };
    if (ctx.step === 1) return { caption: 'Years of life expectancy gained in Sweden, and the ages they came from', head: ['Years', 'Gain', 'Under 15', '15 to 64', '65 and over'], rows: [[1751, 1800], [1800, 1850], [1850, 1900], [1900, 1950], [1950, 2000], [2000, 2024], ...(st.from != null ? [[st.from, st.from + 50]] : [])].map(([a, b]) => [`${a} to ${b}`, signed(gain(a, b)), ...[[0, 14], [15, 64], [65, 100]].map(q => signed(gain(a, b, ...q)))]).concat(other()) };
    return { caption: 'Sweden, women and men together, under the death rates of each year', head: ['Year', 'Life expectancy', 'Reach 65, of 100', 'Middle half of deaths'], rows: [1751, 1773, 1800, 1850, 1900, 1918, 1950, 2000, 2024].map(y => { const i = y - Y0; return [y, fmt.num(e0(i), 1), Math.round(100 * l(i, 65)), `${fmt.num(PIECE[i][0], 0)} to ${fmt.num(PIECE[i][CUT], 0)}`]; }) };
  });
  return { step, frame, resize() { layout(); if (v.target('t1') !== edge(ctx.step)) v.set({ t1: edge(ctx.step) }); for (const s of [SWEDEN, LANDS.WLD.ropes, LANDS.BGD.ropes]) if (s) s.thread = []; } };
}
