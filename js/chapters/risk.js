// Chapter: a count is not a risk. Two squares of the Lexis diagram hold the same number of deaths. The pieces of life lines
// inside them are cut out, laid flat and set in rows like type: the time that people lived there, their person-years.
// Everything is a target (v), so that any step can be entered from anywhere; frame() draws the state.

import { clamp, lerp, ease, smooth, sum, fmt, text, line, dot, ageGradient, arrow, data, demog } from '../kit/index.js';

const PER = 4050; // people per line and deaths per dot: with this number both squares hold ten dots
const Y0 = 1751, NY = 274, AGES = 101;
// The two squares, the old one above as in the diagram. The seeds give ten deaths each and the person-years of the real square to within half a percent.
const SQUARES = [{ a: 80, seed: 21243 }, { a: 20, seed: 7130 }];
const ROW = 1000, ROWS = 20; // the wall in the last step: 20 rows of 1,000 years lived
const PERYEAR = { births: 0.1106, moves: 0.4153 }; // per person-year: women of 30 (UN, Sweden 2023), people reaching 23 (Statistics Sweden, 2024)

export default async function (ctx) {
  const { theme, ui } = ctx, s = await data.sweden(), LAST = ctx.steps.length - 1;

  // ---------------------------------------------------------------- the real numbers: deaths and person-years in any box, from running totals
  const w1 = AGES + 1, cumD = new Float64Array((NY + 1) * w1), cumE = new Float64Array((NY + 1) * w1), cell = new Float64Array(NY * AGES);
  for (let i = 0; i < NY; i++) {
    if (i % 16 === 0) await ctx.pause(); const y = Y0 + i, mf = s.mx(y, 'f'), mm = s.mx(y, 'm'), pf = s.pop(y, 'f'), pm = s.pop(y, 'm'); let d = 0, e = 0;
    for (let a = 0; a < AGES; a++) { const c = (cell[i * AGES + a] = mf[a] * pf[a] + mm[a] * pm[a]), k = (i + 1) * w1 + a + 1; d += c; e += pf[a] + pm[a]; cumD[k] = cumD[k - w1] + d; cumE[k] = cumE[k - w1] + e; }
  }
  /** years y .. y + ny - 1, ages a .. a + na - 1 */
  function count(y, ny, a, na) {
    const i0 = (y - Y0) * w1, i1 = i0 + ny * w1, f = T => T[i1 + a + na] - T[i0 + a + na] - T[i1 + a] + T[i0 + a], D = f(cumD), E = f(cumE); return { D, E, n: E / D };
  }

  // the map: one dot for every 4,050 deaths, placed by counting through all years and ages
  const DOTS = []; { const r = demog.rng(9); let acc = PER / 2; for (let i = 0; i < NY; i++) for (let a = 0; a < AGES; a++) for (acc += cell[i * AGES + a]; acc >= PER; acc -= PER) DOTS.push([Y0 + i + r(), a + (a ? r() : r() ** 3)]); }

  // the lives inside a square: people who are there on 1 January 1860, oldest first, then the birthdays at its lower edge; that is the order of birth
  const yearly = {}, mx = y => (yearly[y] ||= s.mx(y));
  function pieces({ a: A, seed }) {
    const r = demog.rng(seed), P = [], gates = []; let acc = 0, next = r(), at = 0;
    for (let k = 9; k >= 0; k--) gates.push([0, k, s.pop(1859.5)[A + k]]);
    for (let k = 0; k < 10; k++) gates.push([k, -1, (s.pop(1860 + k)[A - 1] + s.pop(1860 + k)[A]) / 2]);
    for (const [t, k, people] of gates) { const n = people / PER; while (next < acc + n) {
      const u = (next - acc) / n, t0 = k < 0 ? t + u : 0, a0 = k < 0 ? 0 : k + 1 - u, stay = Math.min(10 - t0, 10 - a0), end = demog.simulateLife(r, (x, y) => mx(Math.min(2024, Math.floor(y)))[Math.min(100, x)], 1860 + t0 - A - a0, A + a0) - A - a0;
      P.push({ t0, a0, len: Math.min(stay, end), dies: end < stay }); next += 0.35 + 1.3 * r();
    } acc += n; }
    P.forEach((p, i) => { p.o = i / (P.length - 1); p.u0 = at; at += p.len; });
    P.filter(p => p.dies).forEach((p, j) => { p.j = j; }); return { P, E: at };
  }
  const SQ = SQUARES.map(q => ({ ...q, ...pieces(q), ...(({ D, E, n }) => ({ D, years: E, n }))(count(1860, 10, q.a, 10)), name: `Aged ${q.a} to ${q.a + 9}` })), TIMES = SQ[1].years / SQ[0].years;

  // what else can happen in 157 years: fixed places along the ribbon, one in each equal part
  const LONG = SQ[1].n, spread = (n, seed) => { const r = demog.rng(seed); return Array.from({ length: n }, (_, j) => ((j + 0.5 + (r() - 0.5) * 0.86) / n) * LONG); };
  const births = spread(Math.round(LONG * PERYEAR.births), 3), moves = spread(Math.round(LONG * PERYEAR.moves), 5), track = (() => { const r = demog.rng(2); let y = 0; return [0, ...moves.map(() => (y = [-1, 0, 1].filter(z => z !== y)[r() < 0.5 ? 0 : 1]))]; })();

  const v = ctx.values({ map: 1, sq: 0, lines: 0, shrink: 0, tip: 0, fly: 0, even: 0, wrap: 0, any: 0, beat: 0, born: 0, moved: 0, rest: 1, land: 0, say: 0, wall: 0, sweep: 0, drop: 0, play: 0, ln: Math.log(LONG) });
  const st = { y: 1860, ny: 10, a: 20, na: 10, pick: null, found: {}, best: {} };

  // ---------------------------------------------------------------- geometry
  const G = {}; let MAP = null, WALLMAP = null;
  function layout() {
    const b = ctx.box, ph = ctx.phone, c = ctx.compact, head = ph ? 22 : 34, foot = ph ? 20 : 26, gap = ph ? 4 : 12;
    // first picture: two large squares on the left, the map they come from on the right
    const S = Math.min(b.w * (ph ? 0.44 : 0.38), (b.h - 2 * head - 2 * foot - gap) / 2), link = ph ? 30 : 74, m = { x: b.x + S + link, r: b.r - (ph ? 16 : 30), y: b.y + (ph ? 6 : 12), b: b.b - 24 };
    m.s = (m.b - m.y) / 101; m.t0 = 1865 - (m.r - m.x) / 2 / m.s; m.X = t => m.x + (t - m.t0) * m.s; m.Y = a => m.b - a * m.s; m.t1 = m.t0 + (m.r - m.x) / m.s;
    const big = [b.y + head, b.y + head * 2 + S + foot + gap].map(y => ({ x: b.x, y, S })), small = SQUARES.map(q => ({ x: m.X(1860), y: m.Y(q.a + 10), S: 10 * m.s }));
    // the rows: 26 of them have to fit, ten for the old and sixteen for the young
    const top = ph ? 34 : 58, p = Math.min((b.h - 2 * top - (ph ? 0 : 6)) / 25.6, ph ? 28 : (b.h - 172) / 20, 28), band = p * 0.7, S2 = Math.min(9 * p + band, b.w * (ph ? 0.22 : 0.3)), rx = b.x + S2 + (ph ? 18 : 44), y = [b.y + top, b.y + 2 * top + 10 * p];
    const flat = y.map(y => ({ x: b.x, y, S: S2 }));
    // the last step: 274 years at the same scale in both directions. In a low window the last two steps get smaller words, and the map gets narrower to leave the wall its room
    const low = c || b.h < 500, tight = ph && b.h < 330, axis = ph ? 26 : 36, say = ph ? (tight ? 72 : 90) : low ? 78 : 104, note = ph ? 30 : 24;
    const w = { x: b.x + (ph ? 22 : 30), y: b.y + (c ? 0 : 4) }; w.s = Math.min((b.r - w.x) / NY, (b.b - w.y - axis - say - note - ROWS * (ph ? 1.6 : 4)) / AGES); w.r = w.x + NY * w.s; w.b = w.y + AGES * w.s; w.X = t => w.x + (t - Y0) * w.s; w.Y = a => w.b - a * w.s;
    const num = w.b + axis, wy = num + say, wp = Math.min(20, (b.b - wy - note) / ROWS);
    Object.assign(G, { S, m, big, small, flat, p, band, rx, y, k: (b.r - rx) / Math.max(LONG, SQ[1].E / 10), w, num, wy, wp, low, tight });
  }
  /** where a square is now: in the map, large, or beside its rows */
  const square = i => { const mix = (p, q, k) => ({ x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), S: lerp(p.S, q.S, k) }); return mix(mix(G.small[i], G.big[i], v.sq), G.flat[i], v.shrink); };

  /** dots of all deaths, painted once per size; with lines, every dot gets the life that ends in it */
  function* paint(m, t0, t1, r, lines, hole) {
    const e = document.createElement('canvas'), g = e.getContext('2d'), { dpr } = ctx; e.width = ctx.W * dpr; e.height = ctx.H * dpr; g.scale(dpr, dpr);
    g.beginPath(); g.rect(m.X(t0), m.Y(101), m.X(t1) - m.X(t0), m.Y(-1) - m.Y(101)); g.clip();
    if (lines) { g.strokeStyle = ageGradient(g, theme, m.Y(0), m.Y(100), 1); g.lineWidth = Math.max(0.6, m.s * 0.12); // opaque, in bundles; the whole sheet is laid on at a fifth of its strength
      for (let k = 0; k < 24; k++, done(e), yield) { g.beginPath(); for (let i = k; i < DOTS.length; i += 24) { const [t, a] = DOTS[i]; if (t > t0 && t - a < t1) { g.moveTo(m.X(t - a), m.Y(0)); g.lineTo(m.X(t), m.Y(a)); } } g.stroke(); } }
    else for (const [i, [t, a]] of DOTS.entries()) if (t > t0 && t < t1) { if (i % 500 === 499) { done(e); yield; } g.fillStyle = theme.age(a); g.beginPath(); g.arc(m.X(t), m.Y(a), r, 0, 6.3); g.fill(); }
    if (hole) for (const q of SQUARES) g.clearRect(m.X(1860), m.Y(q.a + 10), 10 * m.s, 10 * m.s);
    done(e); return e;
  }
  const done = e => ctx.g.drawImage(e, 0, 0, 1, 1, 0, 0, 1, 1);   // copying a pixel makes the browser do the work now, a piece at a time
  function* maps() { const { m, w } = G; MAP = null; WALLMAP = null; const a = yield* paint(m, m.t0, m.t1, Math.max(1.1, m.s * 0.3), false, true); yield; const l = yield* paint(m, m.t0, m.t1, 0, true, true); yield; WALLMAP = yield* paint(w, Y0, Y0 + NY, Math.max(0.75, w.s * 0.38)); MAP = [a, l]; }
  const stamp = (g, e) => g.drawImage(e, 0, 0, ctx.W, ctx.H);

  // ---------------------------------------------------------------- first picture: map, squares, lines
  function drawMap(g) {
    if (v.map <= 0.01) return; const { m, small } = G, size = ctx.phone ? 13 : 14; g.save(); g.globalAlpha = v.map;
    for (let a = 0; a <= 100; a += ctx.phone ? 50 : 20) { line(g, m.x, m.Y(a), m.r, m.Y(a), theme.rule, 1); text(g, a ? String(a) : ctx.phone ? '0' : 'age 0', m.r + (ctx.phone ? 1 : 6), m.Y(a) + 5, { size, color: theme.ink2 }); }
    g.globalAlpha = v.map * lerp(1, 0.6, v.sq); stamp(g, MAP[0]); if (v.lines > 0.01) { g.globalAlpha = v.map * v.lines * 0.2; stamp(g, MAP[1]); } g.globalAlpha = v.map;
    for (let t = Math.ceil((m.t0 + 2) / 20) * 20; t < m.t1 - 2; t += 20) { line(g, m.X(t), m.Y(0), m.X(t), m.Y(0) + 5, theme.ink3, 1.5); text(g, String(t), m.X(t), m.Y(0) + 20, { size, color: theme.ink2, align: 'center' }); }
    if (!ctx.phone || v.sq < 0.5) text(g, 'Sweden', m.x + 4, m.y + (ctx.phone ? 6 : 2), { size: ctx.phone ? 14 : 17, weight: 700, color: theme.ink, halo: theme.ground });
    small.forEach((q, i) => { const r = square(i); mini(g, i, q); g.globalAlpha = v.map * v.sq; for (const d of [0, 1]) line(g, r.x + r.S, r.y + d * r.S, q.x, q.y + d * q.S, theme.ink3, 1.2); g.globalAlpha = v.map; g.strokeStyle = theme.ink; g.lineWidth = 2; g.strokeRect(q.x, q.y, q.S, q.S); });
    g.restore();
  }
  function mini(g, i, r) { hatch(g, i, r, v.lines * 0.8); const u = r.S / 10; for (const p of SQ[i].P) if (p.dies) dot(g, r.x + (p.t0 + p.len) * u, r.y + r.S - (p.a0 + p.len) * u, Math.max(1.3, u * 0.32), theme.age(SQ[i].a + p.a0 + p.len)); }
  function hatch(g, i, r, alpha) {
    if (alpha <= 0.01) return; const u = r.S / 10, yb = r.y + r.S, A = SQ[i].a; g.save(); g.globalAlpha *= alpha; g.beginPath();
    for (const p of SQ[i].P) { g.moveTo(r.x + p.t0 * u, yb - p.a0 * u); g.lineTo(r.x + (p.t0 + p.len) * u, yb - (p.a0 + p.len) * u); }
    g.strokeStyle = ageGradient(g, theme, yb + A * u, yb - (100 - A) * u); g.lineWidth = Math.max(0.5, u * 0.045); g.stroke(); g.restore();
  }

  const named = () => smooth((v.sq - 0.7) / 0.3) * smooth(1 - v.shrink * 2); // the words at the large squares
  /** the frame of a square and what is written around it */
  function drawSquare(g, i) {
    const k = clamp(1 - v.any * 2.5) * (1 - v.play); if (k <= 0.01 || v.sq <= 0.01) return; const q = SQ[i], r = square(i), ph = ctx.phone, near = 1 - v.shrink;
    g.save(); g.globalAlpha = k * clamp(v.sq * 3); g.fillStyle = theme.ground; g.fillRect(r.x, r.y, r.S, r.S);
    if (v.tip > 0.01) hatch(g, i, r, 0.22 * v.tip);
    const lab = named(), yb = r.y + r.S;
    if (lab > 0.01) {
      g.globalAlpha = k * lab; text(g, q.name, r.x, r.y - (ph ? 7 : 11), { size: ph ? 15 : 18, weight: 700, color: theme.ink });
      if (G.big[i].S < 290) text(g, `${fmt.int(q.D)} deaths`, r.x, yb + (ph ? 16 : 19), { size: 15, weight: 600, color: theme.ink });
      else {
        text(g, `${fmt.int(q.D)} deaths`, r.x + r.S, r.y - 11, { size: 22, weight: 800, face: 'display', color: theme.ink, align: 'right' });
        for (const d of [0, 1]) text(g, String(1860 + d * 10), r.x + d * r.S, yb + 20, { size: 14, color: theme.ink2, align: d ? 'right' : 'left' });
        text(g, `${fmt.int(Math.round(q.years / 1e4) * 1000)} people at any time`, r.x + r.S / 2, yb + 20, { size: 15, weight: 600, color: theme.ink, align: 'center', alpha: smooth(v.lines * 3 - 2) });
      }
    }
    if (near < 0.5) text(g, ph ? `${q.a} to ${q.a + 9}` : q.name, r.x, r.y - (ph ? 7 : 11), { size: ph ? 14 : 17, weight: 700, color: theme.ink, alpha: (0.5 - near) * 2 });
    g.restore();
  }

  /** the edges, on top of the lines */
  function edges(g) { const k = clamp(1 - v.any * 2.5) * (1 - v.play) * clamp(v.sq * 3); if (k > 0.01) for (const i of [0, 1]) { const r = square(i); g.save(); g.globalAlpha = k; g.strokeStyle = theme.ink; g.lineWidth = st.pick === i ? 5 : 2; g.strokeRect(r.x, r.y, r.S, r.S); g.restore(); } }

  // ---------------------------------------------------------------- the ribbon
  const SOFT = 0.55; // the ribbon is paler than the dots on it
  const FLIGHT = 1.5; // later pieces start later; a piece needs 1 / (1 + FLIGHT) of the time
  function ribbon(g, i) {
    const k = clamp(1 - v.any * 2.5) * (1 - v.play); if (k <= 0.01 || v.sq < 0.05) return;
    const q = SQ[i], r = square(i), u = r.S / 10, yb = r.y + r.S, per = q.E / 10, w = 100 * (per / 100) ** v.wrap, up = 1 - v.tip, { p: pitch, band, k: px, rx } = G, ry = G.y[i], thin = Math.max(0.7, u * 0.042), now = v.lines * 10, even = v.even;
    g.save(); g.lineCap = 'butt';
    const place = q => { const row = Math.floor(q / w + 1e-7); return [rx + (q - row * w) * px, ry + (row + 0.5) * pitch - (pitch - band) / 2]; };
    if (now > 0.01) for (const p of q.P) {
      const f = ease.inOut(clamp(v.fly * (1 + FLIGHT) - FLIGHT * p.o)), end = p.u0 + p.len;
      for (let ua = p.u0; ua < end - 1e-6;) { // a piece that does not fit into its row is broken, like a word
        const ub = Math.min(end, (Math.floor(ua / w + 1e-7) + 1) * w), fa = ua - p.u0, fb = Math.min(ub - p.u0, now - p.t0); if (fb <= fa) break;
        const xs = r.x + (p.t0 + fa) * u, xe = r.x + (p.t0 + fb) * u, ys = yb - (p.a0 + fa * up) * u, ye = yb - (p.a0 + fb * up) * u; let x0 = xs, x1 = xe, y0 = ys, y1 = ye;
        if (f > 0) { const [xd, yd] = place(ua), len = (ub - ua) * px, cut = len > 2 ? 0.55 * f : 0; x0 = lerp(xs, xd, f) + (ua === p.u0 ? cut : 0); x1 = lerp(xe, xd + len, f) - (ub === end ? cut : 0); y0 = lerp(ys, yd, f); y1 = lerp(ye, yd, f); }
        const c = g.createLinearGradient(x0, 0, x1 + 0.01, 0); c.addColorStop(0, theme.age(q.a + p.a0 + fa)); c.addColorStop(1, theme.age(q.a + p.a0 + fb));
        g.globalAlpha = k * lerp(0.9, SOFT, f); g.strokeStyle = c; g.lineWidth = lerp(thin, band, f); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); ua = ub;
      }
    }
    // the reader's choice is written on the lines and beneath the dots; in a small square one word above the other, left of the first dot, and where that is not possible either the thick edge has to do
    g.globalAlpha = k; if (st.pick === i && named() > 0.01) { const ph = ctx.phone; (G.S < 90 ? [] : G.S < (ph ? 170 : 220) ? ['your', 'pick'] : ['your pick']).forEach((t, j) => text(g, t, r.x + (ph ? 7 : 14), r.y + (ph ? 19 : 27) + j * (ph ? 15 : 19), { size: ph ? 14 : 17, weight: 700, color: theme.ink, halo: theme.ground, haloWidth: 7, alpha: named() })); }
    for (const p of q.P) if (p.dies) {
      const f = ease.inOut(clamp(v.fly * (1 + FLIGHT) - FLIGHT * p.o)), [xd, yd] = place(lerp(p.u0 + p.len, (p.j + 1) * per, even) - 1e-4);
      dot(g, lerp(r.x + (p.t0 + p.len) * u, xd, f), lerp(yb - (p.a0 + p.len * up) * u, yd, f), lerp(lerp(G.m.s * 0.32, ctx.phone ? 4 : 6.5, v.sq), band * 0.56, f), theme.age(q.a + p.a0 + p.len), theme.ground, ctx.phone ? 1.4 : 2);
    }
    g.restore();
  }
  function sayRibbon(g) {
    const k = clamp(1 - v.any * 2.5) * (1 - v.play) * v.shrink; if (k <= 0.01) return; const { rx, y, k: px, p, band } = G, ph = ctx.phone, c = ctx.compact, r = ctx.box.r;
    g.save(); g.globalAlpha = k; const set = smooth((v.fly - 0.9) * 10), done = smooth((v.wrap - 0.985) * 66), rows = set * (1 - smooth(v.even * 3)) * (1 - smooth(v.wrap * 12)), big = ph ? 30 : c ? 40 : 62, tight = 100 * px < 290, narrow = ctx.box.w < 315, slim = ctx.box.w < 290; // tight: rows so short that the words beside and above them need a second line
    SQ.forEach((q, i) => {
      let end = 0; const n = q.years * ease.out(clamp(v.fly)); if (v.fly > 0.01) { const w = text(g, fmt.int(set >= 1 ? q.years : n), rx, y[i] - (ph ? 16 : 26), { size: ph ? 17 : 24, weight: 800, face: 'display', color: theme.ink }); end = rx + w + 7 + text(g, 'years lived', rx + w + 7, y[i] - (ph ? 16 : 26), { size: ph ? 14 : 16, weight: 600, color: theme.ink2 }); }
      // the ruler above the first row, with its length where that does not run into the words before it
      const span = i ? lerp(100, LONG, v.wrap) : 0, k2 = i ? Math.max(rows, done) : 0; if (k2 > 0.01) { const yy = y[1] - (ph ? 5 : 9), x1 = rx + span * px; g.save(); g.globalAlpha *= k2; line(g, rx, yy, x1, yy, theme.ink, 1.5); for (const x of [rx, x1]) line(g, x, yy - 4, x, yy + 4, theme.ink, 1.5); const side = tight && done < 0.5; if (side || x1 - (ph ? 56 : 70) > end + 6) text(g, done > 0.5 ? '157 years' : '100 years', x1 + (side ? 7 : ph ? -1 : -8), yy + (side ? 4 : -6), { size: ph ? 13 : 15, weight: 600, color: theme.ink, align: side ? 'left' : 'right' }); g.restore(); }
    });
    if (rows > 0.01) { const x = rx + 100 * px + (ph ? 8 : 22), yy = Math.min(y[1] + (ph ? 44 : 100), ctx.box.b - 40); text(g, String(Math.round(TIMES)), x, yy, { size: ph ? 36 : c ? 48 : 84, weight: 800, face: 'display', color: theme.ink, alpha: rows }); (tight ? ['times as', 'much life'] : ['times as much life']).forEach((t, j) => text(g, t, x, yy + (ph ? 18 : 26) + j * (ph ? 16 : 21), { size: ph ? 14 : c ? 15 : 18, weight: 600, color: theme.ink, alpha: rows })); }
    if (done > 0.01) SQ.forEach((q, i) => {
      const x = i ? rx : rx + (q.E / 10) * px + (ph ? 14 : 34), yy = i ? y[1] + 10 * p + big * 0.86 : y[0] + 5 * p - (ph ? 4 : 12), w = text(g, fmt.int(q.n), x, yy, { size: big, weight: 800, face: 'display', color: theme.ink, alpha: done }), L = ph && i && !slim ? ['years lived for every death'] : ['years lived', 'for every death'];
      if (!ph || i || slim) L.forEach((t, j) => text(g, t, x + w + (narrow ? 8 : 12), yy - (L.length - 1 - j) * (slim ? 15 : c ? 18 : 24), { size: narrow ? 14 : ph ? 15 : c ? 16 : 20, weight: 700, color: theme.ink, alpha: done })); else text(g, 'years lived for every death', x + w + 8, yy, { size: narrow ? 14 : 15, weight: 700, color: theme.ink, alpha: done });
      const rate = fmt.num(1000 / q.n, q.n > 50 ? 1 : 0), way = ph ? [`${rate} deaths per 1,000 years`] : [`${fmt.int(q.D)} deaths ÷ ${fmt.int(q.years)} years`, `= ${rate} per 1,000 years`];
      (tight && !i ? way : [way.join(' ')]).forEach((t, j) => text(g, t, x, yy + (ph ? 20 : 32) + j * 21, { size: ph ? 13 : 16, color: theme.ink2, alpha: done }));
    });
    g.restore();
  }

  // ---------------------------------------------------------------- the same length of life, other events
  function drawAny(g) {
    const k = clamp(v.any * 2), landed = +(v.land >= 1); if (k <= 0.01 || (v.rest <= 0.01 && landed >= 1)) return; const b = ctx.box, ph = ctx.phone, c = G.low, e = ease.inOut(v.any), h = (b.h - (ph ? 24 : 40)) / 3, band = ph ? 20 : c ? 26 : 52, px = b.w / LONG;
    g.save(); g.globalAlpha = k; const Y = j => b.y + h * j + (ph ? 0.72 : 0.7) * h, told = smooth((v.any - 0.75) * 4), h1 = G.wp * 0.72, kr = k * v.rest * told; // on the way back the first row flies alone, without the other rows and their words
    // the first row of the young, taken out of its block; in the last step it lands as the beginning of the wall
    if (landed < 1) { const q = SQ[1], l = v.land, k1 = k * (moved() ? v.rest : 1 - landed), x0 = lerp(G.rx, b.x, e), kk = lerp(lerp(G.k, px, e), b.w / ROW, l) * (LONG / (q.E / 10)), y = lerp(lerp(G.y[1] + G.band / 2, Y(0), e), G.wy + h1 / 2, l), t = lerp(lerp(G.band, band, e), h1, l); for (const p of q.P) { if (p.u0 >= q.E / 10) break; const u1 = Math.min(p.u0 + p.len, q.E / 10); g.globalAlpha = k1 * lerp(SOFT, 0.3, l); g.fillStyle = theme.age(q.a + p.a0 + p.len / 2); g.fillRect(x0 + p.u0 * kk + 0.5, y - t / 2, Math.max(0.6, (u1 - p.u0) * kk - 1.1), t); } g.globalAlpha = moved() ? k1 : k; const P = q.P.find(p => p.j === 0); dot(g, x0 + (q.E / 10) * kk - (ph ? 3 : 6) * e * (1 - l), y, lerp(lerp(G.band * 0.56, ph ? 7 : 14, e), h1 * 0.62, l) * (1 + 0.4 * Math.sin(Math.PI * v.beat)), theme.age(q.a + P.a0 + P.len), theme.ground, ph ? 1.6 : 2.5); }
    if (kr <= 0.01) { g.restore(); return; }
    const gap = ph ? 0.5 : 1, up1 = v.born * LONG, up2 = v.moved * LONG;
    // women of 30: each lives one year of the ribbon at most; at a birth a new line starts
    { const y = Y(1), upto = up1; g.globalAlpha = kr * SOFT; g.fillStyle = theme.age(30.5); for (let u = 0; u < upto; u++) g.fillRect(b.x + u * px, y - band / 2, Math.min(1, upto - u, LONG - u) * px - gap, band); g.globalAlpha = kr; const L = Math.min(ph ? 22 : c ? 34 : 64, y - band / 2 - (b.y + h + (ph ? 24 : c ? 32 : 48)) - 8); for (const u of births) { const f = clamp((upto - u) / 9); if (f <= 0) continue; const x = b.x + u * px, yy = y - band / 2; line(g, x, yy, x + L * f, yy - L * f, theme.age(1), ph ? 2.2 : 4.5); dot(g, x, yy, ph ? 3.4 : 7, theme.age(0), theme.ground, ph ? 1 : 2); } }
    // people of 23: at a move the line goes on at another address
    { const y = Y(2), t = band * 0.4, off = band * 0.44, upto = up2; g.globalAlpha = kr * SOFT; g.fillStyle = theme.age(23.5); moves.concat(LONG).forEach((u1, j) => { const u0 = j ? moves[j - 1] : 0; if (u0 < upto) g.fillRect(b.x + u0 * px, y + track[j] * off - t / 2, (Math.min(u1, upto) - u0) * px, t); }); g.globalAlpha = kr; moves.forEach((u, j) => { if (u < upto) dot(g, b.x + u * px, y + track[j + 1] * off, ph ? 2.4 : 4.6, theme.ground, theme.age(23.5), ph ? 0.8 : 1.4); }); }
    const rows = [[b.w < 290 ? 'Ages 20 to 29, 1860 to 1869' : 'People in their twenties, 1860 to 1869', 1, 'death'], ['Women aged 30, in 2023', births.length, 'births'], ['People turning 23, in 2024', moves.length, 'moves']];
    rows.forEach(([name, n, what], j) => { const y = b.y + h * j + (ph ? 24 : c ? 32 : 48), a = j ? smooth((j > 1 ? v.moved : v.born) * 4) : 1; text(g, name, b.x, y, { size: ph ? 14 : c ? 16 : 19, weight: 700, color: theme.ink, alpha: a }); const w = text(g, what, b.r, y, { size: ph ? 14 : 19, weight: 700, color: theme.ink, align: 'right', alpha: a }); const m = j === 1 ? births.filter(u => u <= up1).length : j ? moves.filter(u => u <= up2).length : n; text(g, String(m), b.r - w - (ph ? 5 : 9), y + (ph ? 1 : 3), { size: ph ? 24 : 46, weight: 800, face: 'display', color: theme.ink, align: 'right', alpha: a }); });
    const y = b.b - (ph ? 12 : 14), mid = b.cx, tw = ph ? 62 : 72; g.globalAlpha = kr; arrow(g, mid - tw, y, b.x, y, theme.ink2, 1.5, 7); arrow(g, mid + tw, y, b.r, y, theme.ink2, 1.5, 7); text(g, '157 years lived', mid, y + 5, { size: ph ? 14 : 16, weight: 600, color: theme.ink, align: 'center' });
    g.restore();
  }

  // ---------------------------------------------------------------- the last step: a box on 274 years
  const years = n => fmt.int(n < 1e4 ? n : Math.round(n / 10) * 10), long = n => (n < 9.95 ? fmt.num(n, 1) : years(n)), to = (a, n) => (n > 1 ? `${a} to ${a + n - 1}` : String(a)), ages = q => (q.a + q.na > 100 ? (q.a ? `ages ${q.a} and over` : 'all ages') : `${q.na > 1 ? 'ages' : 'age'} ${to(q.a, q.na)}`);
  const frameOf = () => { const { w } = G, x = w.X(st.y), y = w.Y(st.a + st.na), W = st.ny * w.s, H = st.na * w.s, off = Math.min(W, H) < 14 ? 10 : 0; return { x, y, W, H, hx: x + W + off, hy: y - off, off }; };
  const moved = () => st.y !== 1860 || st.ny !== 10 || st.a !== 20 || st.na !== 10; // the reader has moved the box: the row of the step before is not the beginning of this wall
  function drawPlay(g) {
    const shown = v.play; if (shown <= 0.01) return; const { w, num, wy, wp, low: c, tight } = G, b = ctx.box, ph = ctx.phone, size = ph ? 13 : 14, axes = shown * smooth(v.sweep * 5); g.save(); g.globalAlpha = axes;
    for (let a = 0; a <= 100; a += ph ? 50 : 20) { line(g, w.x, w.Y(a), w.r, w.Y(a), theme.rule, 1); text(g, String(a), w.x - 7, w.Y(a) + 5, { size, color: theme.ink2, align: 'right' }); }
    g.save(); g.beginPath(); g.rect(0, 0, w.X(Y0 + NY * v.sweep), ctx.H); g.clip(); stamp(g, WALLMAP); g.restore();
    for (let t = w.s < 1 ? 1900 : 1800; t <= (ph ? 1900 : w.s < 2 ? 1950 : 2000); t += ph ? 100 : 50) { line(g, w.X(t), w.b, w.X(t), w.b + 5, theme.ink3, 1.5); text(g, String(t), w.X(t), w.b + 19, { size, color: theme.ink2, align: 'center' }); } text(g, String(Y0), w.x, w.b + 19, { size, color: theme.ink2 }); text(g, '2024', w.r, w.b + 19, { size, color: theme.ink2, align: 'right' });
    const you = ctx.you.get(), f = frameOf(), t = you && you.born < 2024 ? you.born + 0.5 : 0, e = Math.min(2025 - t, 101); g.globalAlpha = shown * smooth(v.sweep * 10 - 9); if (t) line(g, w.X(t), w.Y(0), w.X(t + e), w.Y(e), theme.you, 3);

    // the box is set down on the map
    const set = shown * smooth(v.drop * 2.5), z = lerp(1.6, 1, v.drop), cx = f.x + f.W / 2, cy = f.y + f.H / 2; g.save(); g.translate(cx, cy); g.scale(z, z); g.translate(-cx, -cy); g.fillStyle = theme.ground; g.globalAlpha = set * 0.25; g.fillRect(f.x, f.y, f.W, f.H); g.globalAlpha = set;
    g.strokeStyle = theme.ground; g.lineWidth = 6; g.strokeRect(f.x, f.y, f.W, f.H); g.strokeStyle = theme.ink; g.lineWidth = 2.5; g.strokeRect(f.x, f.y, f.W, f.H); if (f.off) line(g, f.x + f.W, f.y, f.hx, f.hy, theme.ink, 2); dot(g, f.hx, f.hy, ph ? 6 : 7, theme.ink, theme.ground, 2); g.restore();
    if (t) { // the word beside the reader's line is left out while the edge of the box or its handle lies on it
      const x = w.X(t) - 6, y = w.Y(0) - 6, r = f.x + f.W, low = f.y + f.H, apart = x + 4 < f.x || x - 30 > r || low < y - 15, inside = x - 30 > f.x && x + 4 < r && f.y < y - 15 && low > y + 3;
      if ((apart || inside) && Math.hypot(f.hx - clamp(f.hx, x - 26, x), f.hy - clamp(f.hy, y - 11, y + 4)) > 12) text(g, 'you', x, y, { size: 15, weight: 700, color: theme.you, align: 'right', halo: theme.ground });
    }
    g.globalAlpha = shown * v.say;

    // one death's worth of life
    const q = count(st.y, st.ny, st.a, st.na), few = q.D < 29.5, big = ph ? 34 : c ? 46 : b.w < 640 ? 54 : 62, n = few ? 0 : Math.exp(v.ln), today = count(2015, 10, st.a, st.na), ty = num + big * 0.8; let x = b.x;
    if (few) text(g, 'Too few deaths to say much', b.x, ty, { size: ph ? 20 : b.w < 720 ? 22 : 30, weight: 800, face: 'display', color: theme.ink });
    else { x += text(g, long(q.n), x, ty, { size: big, weight: 800, face: 'display', color: theme.ink }) + (ph ? 8 : 14); const L = ['years lived', 'for every death']; L.forEach((t, j) => text(g, t, x, ty - (1 - j) * (ph ? 16 : 23), { size: ph ? 14 : c ? 16 : 19, weight: 700, color: theme.ink })); }
    const right = [`${to(st.y, st.ny)}, ${ages(st)}`, `${fmt.int(q.D)} deaths ÷ ${fmt.big(q.E)} years`]; right.forEach((t, j) => text(g, t, ph ? b.x : b.r, ph ? ty + 18 + j * 16 : ty - (1 - j) * 23, { size: ph ? 13 : c ? 14 : 16, weight: j ? 500 : 700, color: j ? theme.ink2 : theme.ink, align: ph ? 'left' : 'right' }));
    if (st.said && !tight) text(g, st.said, b.x, ty + (ph ? 51 : c ? 22 : 28), { size: ph ? 13 : c ? 15 : 17, weight: 700, color: theme.ink });

    // the wall: always the same amount of life, with a dot for every death that falls into it. Here the crowd of dots does show the danger
    const kx = b.w / ROW, h = wp * 0.72, wall = shown * +(v.land >= 1), end = lerp(moved() ? 0 : LONG, ROWS * ROW, v.wall);
    const shades = T => { const gr = g.createLinearGradient(b.x, 0, b.x + b.w, 0); for (let j = 0; j <= st.na; j++) gr.addColorStop(clamp(count(st.y, st.ny, st.a, j)[T] / (q[T] || 1)), theme.age(st.a + j)); return gr; }; // every age is as wide as its share: of the years lived in the rows, of the deaths in the dots
    g.fillStyle = shades('E'); g.globalAlpha = wall * 0.3; for (let r = 0; r < ROWS; r++) g.fillRect(b.x, wy + r * wp, b.w * clamp(end / ROW - r), h); g.globalAlpha = wall;
    if (n) {
      const gap = n * kx, tall = Math.max(clamp(gap * 0.17, 0.5, ph ? 1.5 : 2.4), h * lerp(0.62, 1, clamp((v.ln - 6) / 3))), rad = clamp(gap * 0.44, 0.5, tall); g.fillStyle = shades('D'); g.beginPath();
      for (let u = n; u <= end + 1e-6; u += n) { const row = Math.floor(u / ROW - 1e-9), x = b.x + (u - row * ROW) * kx, y = wy + row * wp + h / 2; g.moveTo(x + rad, y); g.ellipse(x, y, rad, tall, 0, 0, 6.2832); } // crowded dots get narrow, never low, so that the wall fills up
      if (gap > 9) { g.strokeStyle = theme.ground; g.lineWidth = Math.min(2.5, tall); g.stroke(); } g.fill();
    }
    g.globalAlpha = shown * smooth(v.wall * 5 - 4); const note = [few ? '20,000 years lived' : '20,000 years lived at this rate, a dot for every death', ...(tight && st.said ? [st.said] : !few && today.D >= 29.5 && st.y + st.ny < 2016 ? [`${b.w < 290 ? '' : ph ? 'Same ages, ' : 'At the same ages in '}2015 to 2024: ${long(today.n)} years for every death`] : [])]; const under = b.w < 750; note.forEach((t, j) => text(g, t, under || !j ? b.x : b.r, wy + ROWS * wp + (ph ? 11 : 17) + (under ? j * (ph ? 15 : 19) : 0), { size: ph ? 13 : c ? 14 : 15, weight: t === st.said ? 700 : 500, color: t === st.said ? theme.ink : theme.ink2, align: under || !j ? 'left' : 'right' }));
    g.restore();
  }

  // ---------------------------------------------------------------- controls
  const guess = ctx.$('.guess'), said = ctx.$('.said'), told = ctx.$('.told');
  const pick = i => { st.pick = i; ask.set(i); said.textContent = `Your pick: people in their ${i ? 'twenties' : 'eighties'}. Read on, the dots leave something out.`; ctx.invalidate(); };
  const ask = ui.choice(guess, { label: 'More dangerous was life', value: null, options: [[0, 'in the eighties'], [1, 'in the twenties']], on: i => pick(+i) });

  const box = ctx.controls(), pair = () => { const e = document.createElement('div'); e.className = 'pair'; box.append(e); return e; }, p1 = pair(), p2 = pair();
  const R = {
    y: ui.range(p1, { label: 'First year', min: Y0, max: 2015, step: 1, value: st.y, on: x => put({ y: x }) }), a: ui.range(p1, { label: 'Youngest age', min: 0, max: 91, step: 1, value: st.a, on: x => put({ a: x }) }),
    ny: ui.range(p2, { label: 'Years', min: 1, max: 50, step: 1, value: st.ny, on: x => put({ ny: x }) }), na: ui.range(p2, { label: 'Ages', min: 1, max: AGES, step: 1, value: st.na, on: x => put({ na: x }) }),
  };
  const chips = ui.row(box), nOf = (...q) => long(count(...q).n);
  const PRESETS = [ // label, box, what to say about it
    ['Famine, 1773', [1773, 1, 0, 101], () => `All of Sweden in the famine year: one death for every ${nOf(1773, 1, 0, 101)} years lived. Three years earlier it was ${nOf(1770, 1, 0, 101)}.`],
    ['Influenza, 1918', [1918, 1, 20, 10], () => `People in their twenties, one death for every ${nOf(1918, 1, 20, 10)} years lived. The year before it was ${nOf(1917, 1, 20, 10)}.`],
    ['Twenties, 1800', [1800, 1, 20, 10], () => `${fmt.int(count(1800, 1, 20, 10).D)} deaths. Now look at the eighties of the same year.`],
    ['Eighties, 1800', [1800, 1, 80, 10], () => `${fmt.int(count(1800, 1, 80, 10).D)} deaths, about as many as in the twenties. But the twenties had ${fmt.int(count(1800, 1, 20, 10).E / count(1800, 1, 80, 10).E)} times as much life.`],
    ['Infants, 1800', [1800, 1, 0, 1], () => `The first year of life in 1800: one death for every ${nOf(1800, 1, 0, 1)} years lived.`],
    ['Infants, 2024', [2024, 1, 0, 1], () => `The first year of life in 2024: one death for every ${nOf(2024, 1, 0, 1)} years lived. In 1800 it was ${nOf(1800, 1, 0, 1)}.`],
    ['Age 10, now', [2015, 10, 10, 1], () => `Ten-year-olds, 2015 to 2024: ${fmt.int(count(2015, 10, 10, 1).D)} deaths in ten years. With so few the last digits are chance.`],
  ];
  for (const [label, [y, ny, a, na], say] of PRESETS) ui.button(chips, { label, kind: 'quiet', on: () => { put({ y, ny, a, na }, 700); told.textContent = say(); } });
  ui.button(chips, { label: 'Back to ten by ten', kind: 'quiet', icon: 'again', on: () => put({ y: 1860, ny: 10, a: 20, na: 10 }, 700) });

  // the two answers of the task, found by trying every square of ten by ten
  const BEST = { dead: null, safe: null }; for (let y = Y0; y <= 2015; y++) for (let a = 0; a <= 91; a++) { const n = count(y, 10, a, 10).n; if (a <= 15 && !(n >= BEST.dead?.n)) BEST.dead = { y, a, n, ny: 10, na: 10 }; if (!(n <= BEST.safe?.n)) BEST.safe = { y, a, n, ny: 10, na: 10 }; }
  /** move the box; everything on the stage follows from it */
  const THERE = { play: 1, rest: 0, land: 1, say: 1, wall: 1, sweep: 1, drop: 1 };
  function put(q, dur = 0) {
    if (ctx.step === LAST && Object.keys(q).length) v.set(THERE); // whoever moves the box does not wait for the picture to be built
    Object.assign(st, q); st.ny = clamp(st.ny, 1, 50); st.na = clamp(st.na, 1, AGES); st.y = clamp(st.y, Y0, Y0 + NY - st.ny); st.a = clamp(st.a, 0, AGES - st.na); R.y.bounds?.(Y0, Y0 + NY - st.ny); R.a.bounds?.(0, AGES - st.na); for (const k in R) R[k].set(st[k]);
    const { D, n } = count(st.y, st.ny, st.a, st.na); if (D >= 29.5) v.to({ ln: Math.log(n) }, { dur }); told.textContent = ''; st.said = '';
    if (st.ny === 10 && st.na === 10) {
      if (st.a <= 15 && n < BEST.dead.n * 1.05) { st.found.dead = true; st.said = tell('deadliest', 'under 25', BEST.dead, st.found.safe ? '' : ' Now the safest.'); }
      if (n > BEST.safe.n * 0.95) { st.found.safe = true; st.said = tell('safest', 'of all', BEST.safe, st.found.dead ? '' : ' Now the deadliest.'); }
      const T = st.best; if (st.a <= 15 && !(n >= T.dead)) T.dead = n; if (!(n <= T.safe)) T.safe = n; told.textContent = T.dead ? `Your squares so far: the deadliest under 25 had one death every ${long(T.dead)} years, the safest of all one every ${long(T.safe)}.` : '';
    }
    ctx.describe(`Map of deaths in Sweden by year and age with a box on ${to(st.y, st.ny)}, ${ages(st)}: ${D < 29.5 ? 'too few deaths to say much' : `one death for every ${long(n)} years lived`}.`); ctx.invalidate();
  }
  const tell = (word, where, q, more) => (ctx.phone ? `Found the ${word}: ${to(q.y, 10)}, ages ${to(q.a, 10)}.` : `Found. The ${word} square ${where} is ${to(q.y, 10)}, ages ${to(q.a, 10)}: ${long(q.n)} years.${ctx.box.w > (G.low ? 620 : 700) ? more : ''}`);

  // ---------------------------------------------------------------- pointer
  const hit = p => { const f = frameOf(), pad = p.touch ? 24 : 6; const far = Math.hypot(p.x - f.hx, p.y - f.hy); return far < (p.touch ? 26 : 14) && far < Math.hypot(p.x - f.x - f.W / 2, p.y - f.y - f.H / 2) ? 'size' : p.x > f.x - pad && p.x < f.x + f.W + pad && p.y > f.y - pad && p.y < f.y + f.H + pad ? 'box' : null; };
  const inMap = p => { const { w } = G; return p.x >= w.x && p.x <= w.r && p.y >= w.y - 4 && p.y <= w.b + 4; }, which = p => SQ.findIndex((_, i) => { const r = square(i); return p.x > r.x && p.x < r.x + r.S && p.y > r.y - 20 && p.y < r.y + r.S; }), guessing = () => ctx.step === 0 || ctx.step === 1;
  const centre = p => put({ y: Math.round(Y0 + (p.x - G.w.x) / G.w.s - st.ny / 2), a: Math.round((G.w.b - p.y) / G.w.s - st.na / 2) }); let held = null;
  ctx.onPointer({
    move: p => ctx.cursor(guessing() && which(p) >= 0 ? 'pointer' : ctx.step === LAST ? (hit(p) === 'size' ? 'nesw-resize' : hit(p) ? 'grab' : inMap(p) ? 'crosshair' : '') : ''),
    tap: p => { if (guessing()) { const i = which(p); if (i >= 0) pick(i); } else if (ctx.step === LAST && !hit(p) && inMap(p)) centre(p); },
    grab: p => { if (ctx.step !== LAST) return; const h = hit(p); if (!h && (p.touch || !inMap(p))) return; if (!h) centre(p); held = { what: h || 'box', x: p.x, y: p.y, q: { ...st } }; ctx.cursor(h === 'size' ? 'nesw-resize' : 'grabbing'); return true; },
    drag: p => { const dx = Math.round((p.x - held.x) / G.w.s), dy = Math.round((held.y - p.y) / G.w.s), q = held.q; if (held.what === 'box') put({ y: q.y + dx, a: q.a + dy }); else put({ ny: clamp(q.ny + dx, 1, Math.min(50, Y0 + NY - q.y)), na: clamp(q.na + dy, 1, AGES - q.a), y: q.y, a: q.a }); },
    drop: () => { held = null; ctx.cursor('grab'); },
  });

  ctx.numbers(() => {
    const row = (name, q) => [name, fmt.int(q.D), fmt.int(q.E), long(q.n), fmt.num(1000 / q.n, 2)];
    return { caption: 'Sweden, both sexes', head: ['Box', 'Deaths', 'Years lived', 'Years for every death', 'Deaths per 1,000 years'], rows: [...SQUARES.map(q => row(`1860 to 1869, ages ${q.a} to ${q.a + 9}`, count(1860, 10, q.a, 10))), ...(ctx.step === LAST ? [row(`Your box: ${to(st.y, st.ny)}, ${ages(st)}`, count(st.y, st.ny, st.a, st.na))] : []), row('1773, all ages', count(1773, 1, 0, 101)), row('1918, ages 20 to 29', count(1918, 1, 20, 10)), row('2024, all ages', count(2024, 1, 0, 101))] };
  });

  // ---------------------------------------------------------------- steps
  const SAY = ['Dots for deaths in Sweden by year and age. Two squares of ten years by ten ages are enlarged, each with ten dots.', 'The same squares with the life lines: 319 lines in the square of the twenties, 16 in that of the eighties.', 'The pieces of the lines set in rows of 100 years: almost sixteen rows for the twenties, half a row for the eighties.', 'Both ribbons in ten rows with one death each: a row is 157 years long for the twenties and 5 for the eighties.', 'Three ribbons of 157 years: one death, 17 births, 65 moves.'];
  function step(i, prev) {
    const jump = i >= 4 && prev !== i - 1 && prev !== i + 1, quick = jump ? 0 : prev < 0 ? 0.6 : 1, go = (t, dur, delay = 0, ease = 'inOut') => v.to(t, { dur: dur * quick, delay: delay * quick, ease }), back = prev > i;
    go({ map: +(i < 2) }, 500, i < 2 && back ? 500 : 0); go({ sq: 1 }, 1000, prev < 0 && i === 0 ? 350 : 0);
    go({ lines: +(i >= 1) }, i === 1 ? 2200 : 400, i === 1 ? 150 : 0, 'linear'); go({ shrink: +(i >= 2) }, 600, back ? 500 : 0);
    go({ tip: +(i >= 2) }, 800, back ? 300 : 450); go({ fly: +(i >= 2) }, back ? 700 : 1700, back ? 0 : 1250, 'linear');
    go({ even: +(i >= 3) }, 800, back ? 300 : 150); go({ wrap: +(i >= 3) }, 1300, back ? 0 : 950);
    // one row after the other: the row of the 157 years, the births, the moves
    go({ any: +(i >= 4) }, 900);
    if (i === 4 && prev === 3) { v.set({ beat: 0, born: 0, moved: 0 }); go({ beat: 1 }, 300, 850, 'linear'); go({ born: 1 }, 1600, 1100, 'linear'); go({ moved: 1 }, 1600, 3000, 'linear'); }
    else if (i === 4 || jump) v.set({ beat: 1, born: 1, moved: 1 }); else if (i === LAST) go({ beat: 1, born: 1, moved: 1 }, 1, 400);
    // the last step: the first row becomes the beginning of the wall, the wall grows, the map is drawn, the box is set down
    if (i !== LAST) { const d = prev === LAST ? 1 : 0, by = i === 4; go({ play: 0 }, 220 * d); go({ land: 0 }, by ? 450 * d : d, by ? 180 : 900); go({ rest: 1 }, by ? 250 * d : d, by ? 350 : 900); if (!d) v.set({ say: 0, wall: 0, sweep: 0, drop: 0 }); ctx.describe(SAY[i]); }
    else {
      if (jump) v.set(THERE); else { const t = moved() ? 650 : 0; v.set({ play: 1, say: 0, wall: 0, sweep: 0, drop: 0 }); go({ rest: 0 }, 300); go({ land: 1 }, 700, 300); go({ say: 1 }, 250, 950 - t); go({ wall: 1 }, 900, 1050 - t, 'linear'); go({ sweep: 1 }, 1000, 1800 - t); go({ drop: 1 }, 350, 2750 - t, 'out'); }
      put({});
    }
  }
  function frame() {
    const { g, W, H } = ctx; g.clearRect(0, 0, W, H); drawMap(g);
    for (const i of [0, 1]) drawSquare(g, i); for (const i of [0, 1]) ribbon(g, i); edges(g); sayRibbon(g); drawAny(g); drawPlay(g); return false;
  }
  function* resize() { layout(); yield* maps(); }
  return { step, frame, resize, sleep() { MAP = WALLMAP = null; }, you: () => ctx.invalidate() };
}
