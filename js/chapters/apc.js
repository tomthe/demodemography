// Age, period and cohort, and why death rates alone cannot tell them apart.
// The plane is the Lexis plane: calendar years to the right, ages upwards, one scale for both. Frost's table and the Swedish map lie at their true
// places in it and one camera visits both. Colour is age, brightness is the death rate. Below the plane there are always three columns, age, year and
// birth year: first three clocks, then three sets of effects, one stem for every row, column and diagonal of the map.
// ln m = mu + A(age) + P(year) + C(born). Each set hangs on a lever L; the map is right whenever the three levers stand at the same place.

import { clamp, lerp, ease, smooth, fmt, rgba, parseColor, font, text, wrap, line, dot, arrow, person, curve, ageGradient, data, h } from '../kit/index.js';

// Frost 1939: deaths from tuberculosis per 100,000 men, Massachusetts; rows are ages 10-19 to 70 and over
const FY = [1880, 1890, 1900, 1910, 1920, 1930], FA = ['10–19', '20–29', '30–39', '40–49', '50–59', '60–69', '70+'];
const FROST = [[126, 115, 90, 63, 49, 21], [444, 361, 288, 207, 149, 81], [378, 368, 296, 253, 164, 115], [364, 336, 253, 253, 175, 118], [366, 325, 267, 252, 171, 127], [475, 346, 304, 246, 172, 95], [672, 396, 343, 163, 127, 95]];
const LEVELS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2], MAX = 0.19;
const NAME = ['Age', 'Year', 'Born'], HOME = [25, 1900, 1875], WALK = [[10, 0, -10], [0, 10, 10], [10, 10, 0]];                // up, right, diagonal
const START = [45, 1965, 1920], ROUTE = WALK.map(w => w.map(n => n * 3.5));                                                    // Sweden: up, then right; or along the diagonal

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;
  const [F, swe] = await Promise.all([data.load('apc-sweden'), data.sweden()]);

  // ---------------------------------------------------------------- the model
  const N = [50, 75, 124], FROM = [F.ages[0], F.years[0], F.births[0]], MID = [F.centre.age, F.centre.year, F.centre.born], BEND = [F.kA, F.kP, F.kC];
  const S1 = F.agePlusYear, S2 = F.yearPlusBorn, STORY = { times: S1 - S2, born: S1, none: 0 };
  /** the straight trend of each set when its lever stands at L */
  const slope = (j, L) => (j === 0 ? L : j === 1 ? S1 - L : S2 - S1 + L), lever = (j, s) => (j === 0 ? s : j === 1 ? S1 - s : s - S2 + S1);
  const effect = (j, i, L, k = 1) => slope(j, L) * (FROM[j] + i - MID[j]) * k + BEND[j][i];
  const cell = (a, y) => (a - FROM[0]) * N[1] + y - FROM[1];
  const raw = new Float64Array(N[0] * N[1]), fitted = raw.slice(), now = raw.slice();
  for (let y = 1950; y <= 2024; y++) { const m = swe.mx(y, 'b'); for (let a = 40; a < 90; a++) { raw[cell(a, y)] = Math.log(m[a]); fitted[cell(a, y)] = F.mu + effect(0, a - 40, S1) + effect(1, y - 1950, S1) + effect(2, y - a - FROM[2], S1); } }

  const v = ctx.values({ cam: 0, frost: 1, read: 0, close: 0, clocks: 0, walk: 0, moves: 0, swe: 0, trip: 0, route: 0, apart: 0, harp: 0, fit: 0, err: 0, gauge: 0, L0: STORY.times, L1: STORY.times, L2: STORY.times, was: 0, fan: 0, lo: 0, hi: 0, fold: 0, mag: 0, notes: 0, left: 0, still: 0 });
  const cur = { L: STORY.born, moves: 'all', hold: null, hover: null, film: null };                                              // film: when the swing of step 5 began

  // ---------------------------------------------------------------- where things stand
  let G;
  function layout() {
    const b = ctx.box, ph = ctx.phone, k = ctx.compact, dpr = ctx.dpr;
    const left = ph ? 22 : 32, under = ph ? 22 : 28, over = ph ? 6 : k ? 16 : 22, side = ph ? 92 : k ? 190 : 236, low = b.h * (ph ? 0.5 : 0.47);
    let s = Math.min((b.h - low - under - over) / 50, (b.w - left - side) / 75); if (s >= 4) s = Math.floor(s * dpr) / dpr;
    const map = { s, x: Math.round(b.x + left), y: Math.round(b.y + over), w: 75 * s, h: 50 * s }, top = map.y + map.h + under + (ph ? 10 : k ? 12 : 26);
    const gap = ph ? 10 : 32, first = b.x + (ph ? 20 : k ? 34 : Math.max(0, 64 - b.x)), cw = (b.r - first - 2 * gap) / 3, head = ph ? 45 : k ? 42 : 50, foot = ph ? 17 : 22;
    const plot = { y: top + head, b: b.b - foot }; plot.mid = (plot.y + plot.b) / 2; plot.h = (plot.b - plot.y) / 2;
    // Frost's table with the profile on its right. On a very low stage the curves carry their names and no captions stand below: the squares need the height for their numbers
    const lean = ph && b.h < 270, fl = ph ? 40 : 60, fr = ph ? 86 : 312, rest = lean ? 42 : ph ? 92 : 78, S = Math.min((b.h - rest) / 7, (b.w - fl - fr) / 6), ft = (ph ? 20 : 40) + Math.max(0, b.h - 7 * S - rest) * 0.5;
    const S2x = Math.min((top - b.y - (ph ? 30 : 44)) / 2, b.w * 0.25);
    G = { map, top, plot, cw, lean, words: first - b.x, col: [0, 1, 2].map(j => first + j * (cw + gap)), dial: ph ? clamp(cw * 0.2, 17, 21) : k ? 34 : clamp(cw * 0.225, 40, 84), side: { x: map.x + map.w + (ph ? 14 : 84), r: b.r }, u0: plot.h / 6.55, u1: (plot.h * 0.86) / 0.186,
      // the three places of the camera: pixels per year, x of the year 1900, y of age 0
      cams: [{ s: S / 10, x: b.x + fl + 2.5 * S, y: b.y + ft + 8 * S }, { s: S2x / 10, x: b.cx - S2x / 2, y: b.y + (ph ? 6 : 8) + 4 * S2x }, { s, x: map.x - 50 * s, y: map.y + 90 * s }] };
  }
  /** between two places the camera zooms about the one point that both pictures have at the same spot */
  const cam = { X: t => t, Y: a => a, s: 1 };
  function aim() {
    const i = Math.min(1, Math.floor(v.cam)), k = v.cam - i, p = G.cams[i], q = G.cams[i + 1], s = p.s * (q.s / p.s) ** k, m = Math.abs(q.s - p.s) < 1e-6 ? k : (s - p.s) / (q.s - p.s), x = lerp(p.x, q.x, m), y = lerp(p.y, q.y, m);
    cam.s = s; cam.X = t => x + (t - 1900) * s; cam.Y = a => y - a * s;
  }
  const unit = () => G.u0 * (G.u1 / G.u0) ** v.mag;
  const PX = (j, i) => G.col[j] + ((i + 0.5) / N[j]) * G.cw, PY = e => G.plot.mid - e * unit();

  // ---------------------------------------------------------------- the map
  const small = document.createElement('canvas'); small.width = N[1]; small.height = N[0];
  const sg = small.getContext('2d'), img = sg.createImageData(N[1], N[0]), dark = parseColor(theme.ground);
  /** contour lines through the middles of the cells, as pairs of points [year, age] */
  const contours = z => LEVELS.map(p => {
    const L = Math.log(p), out = [], W = N[1];
    for (let a = 0; a < N[0] - 1; a++) for (let y = 0; y < W - 1; y++) {
      const q = a * W + y, z0 = z[q] - L, z1 = z[q + 1] - L, z2 = z[q + W + 1] - L, z3 = z[q + W] - L, up = (z0 > 0) + (z1 > 0) + (z2 > 0) + (z3 > 0); if (up === 0 || up === 4) continue;
      const t = 1950.5 + y, h = 40.5 + a, n = out.length;
      if (z0 > 0 !== z1 > 0) out.push(t + z0 / (z0 - z1), h); if (z1 > 0 !== z2 > 0) out.push(t + 1, h + z1 / (z1 - z2)); if (z2 > 0 !== z3 > 0) out.push(t + z3 / (z3 - z2), h + 1); if (z3 > 0 !== z0 > 0) out.push(t, h + z0 / (z0 - z3));
      if ((out.length - n) % 4) out.length = n;
    }
    return out;
  });
  let iso = contours(raw), worst = 0, stamp = ''; const truth = contours(fitted);
  /** the map as the three sets of effects make it, and the largest change of any of its 3,750 log rates */
  function rebuild() {
    const key = [v.L0, v.L1, v.L2, v.fit].join(); if (key === stamp) return; stamp = key; worst = 0;
    const [A, P, C] = [0, 1, 2].map(j => Float64Array.from({ length: N[j] }, (_, i) => effect(j, i, v['L' + j])));
    for (let a = 0; a < N[0]; a++) {
      const c = theme.ageRGB(40 + a);
      for (let y = 0; y < N[1]; y++) {
        const q = a * N[1] + y, m = F.mu + A[a] + P[y] + C[y - a + 49], p = ((N[0] - 1 - a) * N[1] + y) * 4; worst = Math.max(worst, Math.abs(m - fitted[q]));
        now[q] = lerp(raw[q], m, v.fit); const f = 0.07 + 0.93 * clamp((now[q] + 7.7) / 6.5); for (let k = 0; k < 3; k++) img.data[p + k] = lerp(dark[k], c[k], f); img.data[p + 3] = 255;
      }
    }
    sg.putImageData(img, 0, 0); iso = contours(now);
  }
  function isolines(g, set, color, dash, k = 1) {
    g.save(); g.strokeStyle = color; g.lineCap = dash ? 'butt' : 'round'; if (dash) g.setLineDash(dash);
    set.forEach((s, i) => { g.beginPath(); for (let n = 0; n < s.length; n += 4) { g.moveTo(cam.X(s[n]), cam.Y(s[n + 1])); g.lineTo(cam.X(s[n + 2]), cam.Y(s[n + 3])); } g.lineWidth = (i % 3 ? 1 : 2) * (ctx.phone ? 0.75 : 1) * k; g.globalAlpha = i % 3 ? 0.55 : 0.95; g.stroke(); });
    g.restore();
  }
  function drawMap(g) {
    const k = v.swe; if (k <= 0.01) return;
    const { X, Y, s } = cam, ph = ctx.phone, size = ph ? 12.5 : 14, x0 = X(1950), y1 = Y(90), away = v.apart > 0 && v.apart < 1 ? smooth(v.apart / 0.2) * (1 - smooth((v.apart - 0.7) / 0.3)) : 0;
    g.save(); g.globalAlpha = k * lerp(1, 0.3, away); g.imageSmoothingEnabled = false; g.drawImage(small, x0, y1, 75 * s, 50 * s);
    if (s >= 4) { g.beginPath(); for (let t = 1; t < 75; t++) { g.moveTo(x0 + t * s, y1); g.lineTo(x0 + t * s, y1 + 50 * s); } for (let a = 1; a < 50; a++) { g.moveTo(x0, y1 + a * s); g.lineTo(x0 + 75 * s, y1 + a * s); } g.strokeStyle = rgba(theme.ground, 0.55); g.lineWidth = 1; g.stroke(); }
    if (worst > 0.02 && v.gauge > 0.01) isolines(g, truth, theme.ink3, [3, 4], 0.8);
    isolines(g, iso, theme.ink);
    if (v.still > 0.01) { g.globalAlpha = k * v.still; g.strokeStyle = theme.ink; g.lineWidth = 1.5; g.strokeRect(x0 - 3, y1 - 3, 75 * s + 6, 50 * s + 6); }       // stands while the levers swing and the map does not
    g.globalAlpha = k * clamp((v.cam - 1.9) * 10);
    for (let t = 1950; t <= 2020; t += ph ? 20 : 10) text(g, String(t), X(t + 0.5), Y(40) + (ph ? 15 : 19), { size, color: theme.ink2, align: 'center' });
    for (let a = 40; a <= 90; a += ph ? 20 : 10) if (a < 90) text(g, String(a), x0 - 7, Y(a + 0.5) + 5, { size, color: theme.ink2, align: 'right' });
    text(g, ph ? 'Sweden: the brighter, the deadlier' : 'Sweden, all causes: the brighter, the deadlier', x0, y1 - 8, { size, color: theme.ink2 });
    // contour labels, where the lines leave the map on the right
    if (!ph) for (const [i, name] of [[0, '1 in 1,000'], [3, '1 in 100'], [6, '1 in 10']]) { const L = Math.log(LEVELS[i]); for (let a = 40; a < 89; a++) if (now[cell(a, 2024)] <= L && now[cell(a + 1, 2024)] > L) { text(g, name, x0 + 75 * s + 8, Y(a + 1) + 5, { size, color: theme.ink2 }); break; } }
    g.restore();
  }

  // ---------------------------------------------------------------- Frost's table
  const inFour = (r, c) => (r === 1 || r === 2) && (c === 2 || c === 3);
  function drawFrost(g) {
    const k = v.frost; if (k <= 0.01) return;
    const { X, Y, s } = cam, S = 10 * s, ph = ctx.phone, col = clamp(v.read), dia = clamp(v.read - 1), far = 1 - v.close;
    const onCol = (r, c) => c === 5, onDia = (r, c) => c - r === 1;
    g.save();
    FROST.forEach((row, r) => row.forEach((n, c) => {
      const x = X(FY[c] - 5), y = Y(10 * r + 20), four = inFour(r, c), lit = Math.max(onCol(r, c) * col, onDia(r, c) * dia), a = k * lerp(1, four ? 1 : 0, v.close); if (a <= 0.01) return;
      const f = clamp((Math.log(n) - 2.7) / 3.6) * lerp(lerp(1, lerp(0.42, 1, lit), Math.max(col, dia)), 0.34, v.close);
      g.globalAlpha = a; g.fillStyle = rgba(theme.ageRGB(15 + 10 * r).map((q, i) => lerp(dark[i], q, 0.1 + 0.8 * f))); g.fillRect(x + 1, y + 1, S - 2, S - 2);
      const bright = f > 0.62; text(g, String(n), x + S / 2, y + S / 2 + S * 0.09, { size: clamp(S * 0.27, 13, 27), weight: 700, color: bright ? theme.ground : theme.ink, align: 'center', alpha: far * lerp(1, lerp(0.75, 1, lit), Math.max(col, dia)) });
    }));
    const seen = clamp(1 - v.close * 3); g.globalAlpha = k * seen;                // row and column names and the profiles go first
    if (seen > 0.01) {
      const size = ph ? 12.5 : 15, x0 = X(1875), xr = X(1935), px = n => xr + (ph ? 16 : 30) + (n / 300) * (ph ? ctx.box.r - xr - 34 : clamp(ctx.box.r - xr - 182, 110, 240)), py = r => Y(10 * r + 15);
      FA.forEach((t, r) => text(g, r || ph ? t : 'age ' + t, x0 - 8, py(r) + 5, { size, color: theme.ink2, align: 'right' }));
      FY.forEach((t, c) => (S > 33 || c % 2) && text(g, String(t), X(t), Y(10) + (ph ? 17 : 22), { size, weight: c === 5 ? 700 : 500, color: c === 5 ? theme.ink : theme.ink2, align: 'center' }));
      text(g, 'Deaths from tuberculosis per 100,000 men' + (ph ? '' : ', Massachusetts'), ph ? ctx.box.x : x0, Y(80) - (ph ? 11 : 14), { size: ph ? 14 : 17, weight: 600, color: theme.ink });
      // the outlines of the column and of the diagonal
      const frame = (cells, a, color, w) => { if (a <= 0) return; g.save(); g.globalAlpha *= a; g.strokeStyle = color; g.lineWidth = w; for (const [r, c] of cells) g.strokeRect(X(FY[c] - 5) + 1.5, Y(10 * r + 20) + 1.5, S - 3, S - 3); g.restore(); };
      // the numbers leave the table along their rows and stand where they belong on the scale at the right
      const out = (cells, p, thick) => {
        if (p <= 0) return; const at = cells.map(([r, c], i) => { const e = ease.inOut(clamp((p - i * 0.05) / 0.72)); return [lerp(X(FY[c]), px(FROST[r][c]), e), py(r), e]; }), done = smooth((p - 0.72) / 0.28);
        if (thick) frame(cells, smooth(p / 0.2), theme.ink, 3); else { g.save(); g.globalAlpha *= smooth(p / 0.2); g.strokeStyle = theme.ink; g.lineWidth = 1.5; g.strokeRect(X(1925) - 1, Y(80) - 1, S + 2, 7 * S + 2); g.restore(); }
        g.save(); g.globalAlpha *= done; curve(g, at.length, i => at[i], thick ? ageGradient(g, theme, Y(0), Y(100)) : theme.ink, thick ? 5 : 1.8); g.restore();
        at.forEach(([x, y, e], i) => { if (e > 0) dot(g, x, y, (thick ? (ph ? 5 : 8) : (ph ? 3 : 5)) * smooth(e * 4), theme.age(15 + 10 * cells[i][0]), theme.ground, 1.5); });
      };
      const column = FA.map((_, r) => [r, 5]), diagonal = [0, 1, 2, 3, 4].map(r => [r, r + 1]);
      g.save(); g.globalAlpha *= smooth(col * 3); for (const n of [0, 100, 200, 300]) { line(g, px(n), Y(10), px(n), Y(80), theme.rule, 1); text(g, String(n), px(n), Y(10) + (ph ? 17 : 22), { size: ph ? 12.5 : 14, color: theme.ink2, align: 'center', alpha: ph && n % 300 ? 0 : 1 }); } g.restore();
      out(column, col, false); out(diagonal, dia, true);
      const a1 = smooth((col - 0.8) * 5), a2 = smooth((dia - 0.8) * 5), L = (s1, s2, r, n, al) => { const x = px(n) + 14, o = { size: 16, weight: 700, color: theme.ink, halo: theme.ground, alpha: al }; text(g, s1, x, py(r) - 4, o); text(g, s2, x, py(r) + 15, { ...o, weight: 500 }); };
      if (!ph) { L('In 1930:', 'worst at 50 to 59', 4, 127, a1); L('Born in the 1870s:', 'worst at 20 to 29', 1, 288, a2); }
      else if (G.lean) [[['1930'], 95, 6, a1], [['born', '1870s'], 127, 4, a2]].forEach(([t, n, r, a]) => t.forEach((s, i) => text(g, s, px(n) + 11, py(r) + 5 + (i - (t.length - 1) / 2) * 15, { size: 13, weight: 600, color: theme.ink, halo: theme.ground, alpha: a })));
      else [['In 1930: worst at 50 to 59', a1], ['Born in the 1870s: worst at 20 to 29', a2]].forEach(([t, a], i) => { const y = Y(10) + 42 + i * 21; g.save(); g.globalAlpha *= a; line(g, x0, y - 5, x0 + 26, y - 5, i ? theme.age(25) : theme.ink, i ? 5 : 1.8); dot(g, x0 + 13, y - 5, i ? 5 : 3, i ? theme.age(25) : theme.age(55), theme.ground, 1.5); text(g, t, x0 + 36, y, { size: 14, weight: 600, color: theme.ink }); g.restore(); });
    }
    g.restore();
  }

  // ---------------------------------------------------------------- three clocks
  /** one turn is sixty years. `from` is where the hand stood before the last move */
  function clock(g, j, value, from, k) {
    const ph = ctx.phone, r = G.dial, cx = G.col[j] + r + 2 - G.words, cy = G.top + r + (ph ? 4 : 10), a = q => (q / 60) * 6.2832 - 1.5708, moved = Math.abs(value - from) > 0.05;
    g.save(); g.globalAlpha = k;
    g.beginPath(); g.arc(cx, cy, r, 0, 6.2832); g.strokeStyle = theme.ink3; g.lineWidth = ph ? 1.5 : 2; g.stroke();
    for (let q = 0; q < 60; q += 5) { const c = Math.cos(a(q)), s = Math.sin(a(q)), l = q % 15 ? 0.9 : 0.82; line(g, cx + c * r * l, cy + s * r * l, cx + c * r * 0.97, cy + s * r * 0.97, theme.ink3, ph ? 1 : 1.5); }
    if (moved) { g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r * 0.8, a(from), a(value), value < from); g.closePath(); g.fillStyle = theme.a('accent', 0.38); g.fill(); }
    line(g, cx, cy, cx + Math.cos(a(value)) * r * 0.8, cy + Math.sin(a(value)) * r * 0.8, moved ? theme.accent : theme.ink, ph ? 2.5 : 4); dot(g, cx, cy, ph ? 2.5 : 4.5, moved ? theme.accent : theme.ink);
    const x = cx + r + (G.cw < 80 ? 5 : ph ? 8 : 16); text(g, NAME[j], x, cy - (ph ? 7 : ctx.compact ? 14 : r * 0.23), { size: ph ? 13 : 17, weight: 600, color: theme.ink2 });
    text(g, String(Math.round(value)), x, cy + (ph ? 13 : ctx.compact ? 24 : r * 0.39), { size: G.cw < 80 ? 16 : ph ? 17 : ctx.compact ? 27 : r * 0.61, weight: 800, face: 'display', color: theme.ink });
    g.restore(); return { x, y: cy + r, cx };
  }
  const sign = d => (d ? fmt.signedInt(d) : '0'), RATE = ['+10.7%', '−1.5%', '+9.1%'];     // mean slopes of the observed log rates along the three walks

  function drawClocks(g) {
    const k = v.clocks; if (k <= 0.01) return;
    const ph = ctx.phone, S = 10 * cam.s, near = v.close * v.frost * clamp(1.2 - Math.abs(v.cam - 1) * 6), go = clamp(v.walk, 0, 3), leg = Math.min(2, Math.floor(go)), f = go - leg, moved = ease.inOut(clamp(f / 0.62)), swe = v.cam > 1;
    let value, was, done, table;                                               // what the clocks say, where they stood, how many rows of the table below are finished
    if (!swe) { const out = moved - (leg < 2 ? ease.inOut(clamp((f - 0.86) / 0.14)) : 0); was = HOME; value = HOME.map((q, j) => q + WALK[leg][j] * out); done = go; table = WALK.map(w => w.map(sign)); }
    else if (v.route <= 0) { const p = smooth(v.cam - 1); was = value = START.map((q, j) => lerp(HOME[j] + WALK[2][j], q, p)); done = 0; table = []; }
    else { const p = Math.min(2, Math.floor(v.route)), e = ease.inOut(clamp((v.route - p) / 0.82)); was = p === 1 ? START.map((q, j) => q + ROUTE[0][j]) : START; value = was.map((q, j) => q + ROUTE[p][j] * e); done = v.route; table = WALK.map((w, r) => [...w.map(n => sign(n / 10)), RATE[r]]); }
    const at = [0, 1, 2].map(j => clock(g, j, value[j], was[j], k)), q = G.dial / 62, size = ph ? (swe ? 14 : 16) : ctx.compact ? 18 : 24 * q, row1 = ph ? 44 : ctx.compact ? 42 : 56 * q, wide = ph || ctx.compact ? 27 : 42 * q, press = Math.min(1, (ctx.box.b + 5 - at[0].y) / (row1 + 2 * wide)), gap = wide * press, top = at[0].y + row1 * press; // in a low window the rows move together
    // below them, what every step does to every clock, and in Sweden to the death rate
    const fade = v.moves * k * (swe ? 1 : clamp((1.4 - v.cam) * 4 - 0.6)), end = ctx.box.r + (G.cw < 80 ? 8 : 0);
    if (swe) text(g, 'death rate', end, top - gap * 0.92, { size: ph ? 12.5 : 15, color: theme.ink2, align: 'right', alpha: fade * smooth((done - 0.5) / 0.2) });
    table.forEach((row, r) => {
      const a = fade * smooth((done - r - 0.5) / 0.2), y = top + r * gap, d = ph ? 6 : ctx.compact ? 8 : 11, o = at[0].cx, my = y - size * 0.34; if (a <= 0.01) return;
      g.save(); g.globalAlpha = a; arrow(g, o - (r ? d : 0), my + (r !== 1 ? d : 0), o + (r ? d : 0), my - (r !== 1 ? d : 0), theme.accent, ph ? 2 : 3, ph ? 7 : 11);
      row.forEach((t, j) => text(g, t, j < 3 ? at[j].x : end, y, { size, weight: t === '0' ? 500 : 700, color: t === '0' ? theme.ink3 : j < 3 ? theme.ink : theme.accent, align: j < 3 ? 'left' : 'right' }));
      g.restore();
    });
    if (near <= 0.01) return;
    // the walker on Frost's squares: one figure stays at home, one goes
    const P = ([a, t]) => [cam.X(t), cam.Y(a)], h = S * 0.5, home = P(HOME), type = ph ? 12.5 : ctx.compact ? 14.5 : Math.min(17, (ctx.box.w / 2 - 10 * G.cams[1].s - 18) / 10.7);   // the longest line ends at the edge of the box
    const words = [[['Age 35 in 1900'], 'older men, born 1865', -1], [['Age 25 in 1910'], 'the same age, born 1885', 1], [['Age 35 in 1910'], 'the same men, born 1875', 1]];
    g.save(); g.globalAlpha = near;
    const label = (bold, plain, side, y, a) => { const x = side < 0 ? cam.X(1895) - (ph ? 8 : 18) : cam.X(1915) + (ph ? 8 : 18), o = { size: type, color: theme.ink, align: side < 0 ? 'right' : 'left', alpha: a }; const rows = ph ? [...bold.split(' in ').map((t, i) => (i ? 'in ' : '') + t), ...plain.split(', ').slice(S < 70 ? -1 : 0)] : [bold, plain]; rows.forEach((t, i) => text(g, t, x, y + (i - (rows.length - 1) / 2) * type * 1.3 + 5, { ...o, weight: i < (ph ? 2 : 1) ? 700 : 500 })); };
    for (const t of [1900, 1910]) text(g, String(t), cam.X(t), cam.Y(20) + (ph ? 17 : 24), { size: ph ? 13 : 16, color: theme.ink2, align: 'center' });
    WALK.forEach((w, r) => {
      const e = r < leg ? 1 : r === leg ? moved : 0; if (e <= 0) return; const to = P([HOME[0] + w[0] * e, HOME[1] + w[1] * e]), dx = to[0] - home[0], dy = to[1] - home[1], n = Math.hypot(dx, dy) || 1, c = S * 0.3;
      if (n > 2 * c) arrow(g, home[0] + (dx / n) * c, home[1] + (dy / n) * c, to[0] - (dx / n) * c, to[1] - (dy / n) * c, theme.accent, ph ? 2.5 : 4, ph ? 9 : 14);
      person(g, to[0], to[1] + h / 2, h, HOME[0] + w[0] * e, theme.age(HOME[0] + w[0] * e));
      label(words[r][0][0], words[r][1], words[r][2], P([HOME[0] + w[0], 0])[1], smooth((e - 0.8) * 5));
    });
    person(g, home[0], home[1] + h / 2, h, 25, theme.age(25)); label('Age 25 in 1900', 'born 1875', -1, home[1], 1);
    g.restore();
  }

  // ---------------------------------------------------------------- two routes to one square
  function drawRoutes(g) {
    const k = v.trip * v.swe; if (k <= 0.01) return;
    const { X, Y, s } = cam, ph = ctx.phone, at = (a, t) => [X(t + 0.5), Y(a + 0.5)], p = i => ease.inOut(clamp((v.route - i) / 0.82)), w = ph ? 2.5 : 4;
    const A = at(45, 1965), B = at(80, 1965), D = at(80, 2000), go = (P, Q, e) => [lerp(P[0], Q[0], e), lerp(P[1], Q[1], e)];
    const path = (P, Q, e) => { if (e <= 0) return; const q = go(P, Q, e); line(g, ...P, ...q, theme.ground, w + 4); line(g, ...P, ...q, theme.ink, w); };
    const square = ([x, y], fill) => { const r = Math.max(s * 0.72, 4); g.fillStyle = theme.ground; g.fillRect(x - r - 3, y - r - 3, 2 * r + 6, 2 * r + 6); g.fillStyle = fill; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
    g.save(); g.globalAlpha = k; path(A, B, p(0)); path(B, D, p(1)); path(A, D, p(2)); square(A, theme.ink); square(p(1) ? go(B, D, p(1)) : go(A, B, p(0)), theme.ink);
    const o = { size: ph ? 13.5 : ctx.compact ? 16 : 19, weight: 700, color: theme.ink, halo: theme.ground, haloWidth: 6 };
    text(g, RATE[0], A[0] + (ph ? 6 : 14), lerp(A[1], B[1], clamp(1.42 / s, 0.62, 0.76)), { ...o, alpha: smooth((v.route - 0.7) * 5) });
    text(g, RATE[1], (B[0] + D[0]) / 2, B[1] - (ph ? 8 : 14), { ...o, align: 'center', alpha: smooth((v.route - 1.7) * 5) });
    text(g, RATE[2], lerp(A[0], D[0], 0.45) + (ph ? 8 : 14), lerp(A[1], D[1], 0.45) + (ph ? 12 : 16), { ...o, alpha: smooth((v.route - 2.7) * 5) });
    if (v.route > 1.98) { const e = p(2), [x, y0] = go(A, D, e), y = y0 - Math.max(s * 0.72, 4) - 2, age = 45 + 35 * e, h = Math.min(clamp(s * 6.6, 22, 46), 9.5 * s - 4), d = ph ? 2 : 3; for (const [a, b] of [[-d, 0], [d, 0], [0, -d], [0, d]]) person(g, x + a, y + b, h, age, theme.ground); person(g, x, y, h, age, theme.age(age)); }
    g.restore();
  }

  // ---------------------------------------------------------------- three sets of effects
  /** progress of row, column or diagonal i on its way from the map to its place in the panel */
  const START_AT = [0, 0.21, 0.44], flight = (j, i) => (v.apart >= 1 ? 1 : clamp((v.apart - START_AT[j] - (i / N[j]) * 0.2) / 0.36)), landed = j => clamp((v.apart - START_AT[j] - 0.49) / 0.07);
  /** where that row, column or diagonal lies on the map */
  function strip(j, i) {
    if (j === 0) return [cam.X(1950), cam.Y(40.5 + i), cam.X(2025), cam.Y(40.5 + i)]; if (j === 1) return [cam.X(1950.5 + i), cam.Y(40), cam.X(1950.5 + i), cam.Y(90)];
    const c = FROM[2] + i, a0 = Math.max(40, 1950 - c), a1 = Math.min(90, 2025 - c); return [cam.X(c + a0), cam.Y(a0), cam.X(c + a1), cam.Y(a1)];
  }
  const inkOf = (j, i, a = 1) => (j ? rgba(theme.ink, a) : theme.age(40 + i, a));
  const trace = (g, j, L, color, width, k = 1, dash) => curve(g, N[j], i => [PX(j, i), PY(effect(j, i, L, 1 - v.fold))], color, width, { alpha: k, dash });
  const pivot = j => [PX(j, MID[j] - FROM[j]), G.plot.mid];

  function reading(j, L) {
    const s = slope(j, L), q = Math.exp(s) - 1, flat = Math.abs(s) < (j ? 0.0005 : 0.002); if (j === 0) return flat ? ['no trend', 'with age'] : ['risk doubles', `every ${fmt.num(Math.LN2 / s)} years`];
    return flat ? ['no trend', ''] : [`${fmt.num(Math.abs(q) * 100)}% ${q < 0 ? 'safer' : 'deadlier'}`, j === 1 ? 'every year' : 'every birth year'];
  }
  function drawPanels(g) {
    const k = v.harp; if (k <= 0.01) return;
    const ph = ctx.phone, { plot, cw, col } = G, mag = v.mag, size = ph ? 12.5 : 14, U = unit();
    g.save(); g.globalAlpha = k;
    // the scale: multiples of the average, or per cent from the straight trend once the picture is enlarged
    const rows = (list, a) => { if (a > 0.01) for (const [e, name] of list) { const y = PY(e); g.font = `500 14px "Familjen Grotesk"`; if (y < plot.y - 2 || y > plot.b + 2 || (v.left > 0.01 && y < G.top + 62)) continue; g.save(); g.globalAlpha *= a; col.forEach(x => line(g, x, y, x + cw, y, theme.rule, 1)); text(g, name, ph ? col[0] - 4 : Math.max(col[0] - 9, 6 + g.measureText(name).width), y + 5, { size: ph ? 12.5 : 14, color: theme.ink3, align: 'right' }); g.restore(); } };
    const few = Math.log(10) * G.u0 < 12;                                      // every other name where they would touch
    rows([[Math.log(100), ph ? '100' : '× 100'], [Math.log(10), few ? '' : ph ? '10' : '× 10'], [0, ph ? '1' : 'average'], [-Math.log(10), few ? '' : ph ? '1/10' : '÷ 10'], [-Math.log(100), few ? '1/100' : ph ? '' : '÷ 100']], 1 - smooth(mag * 3)); rows([[Math.log(1.1), '+10%'], [0, ph ? '0' : 'trend'], [Math.log(0.9), '−10%']], smooth(mag * 3 - 2));
    col.forEach((x, j) => {
      line(g, x, plot.mid, x + cw, plot.mid, theme.ink3, 1.5);
      const t = (ph ? [[50, 80], [1960, 2010], [1880, 1960]] : [[40, 60, 80], [1960, 1990, 2020], [1870, 1920, 1970]])[j]; for (const q of t) text(g, String(q), PX(j, q - FROM[j]), plot.b + (ph ? 13 : 17), { size, color: theme.ink2, align: 'center' });
      const y = G.top + (ph ? 8 : 12), [r1, r2] = v.fold > 0.5 ? [['bends up', 'around 65'], ['bends down', 'around 1980'], ['bends down', 'around 1930']][j] : reading(j, v['L' + j]), there = landed(j);
      text(g, NAME[j], x, y, { size: ph ? 14 : 18, weight: 700, color: theme.ink });
      if (ph) { text(g, r1, x, y + 15, { size, color: theme.ink2, alpha: there }); text(g, cw < 80 ? r2.replace(/^every (?=\d)/, 'in ') : r2, x, y + 29, { size, color: theme.ink2, alpha: there }); } else { const s = ctx.compact || cw < 170 ? 14 : 15, one = r1 + ' ' + r2; g.font = font(s); (g.measureText(one).width > cw + (j < 2 ? 20 : 8) ? [r1, r2] : [one]).forEach((t, n) => text(g, t, x, y + 20 + n * 17, { size: s, color: theme.ink2, alpha: there })); }
    });

    for (let j = 0; j < 3; j++) {
      const L = v['L' + j], thin = Math.max(0.8, (cw / N[j]) * (j === 2 ? 0.62 : 0.5));
      if (v.was > 0.01) trace(g, j, STORY.times, theme.ink3, 1.5, v.was, [4, 4]);
      if (v.fan > 0.01) for (let n = 0; n < 20; n++) trace(g, j, lerp(v.lo, v.hi, n / 19), j ? theme.ink : ageGradient(g, theme, PX(0, -40), PX(0, 60), 1, true), 1, v.fan * (j ? 0.3 : 0.62) * (ph ? 0.7 : 1) * lerp(1, 0.3, v.fold));
      for (let i = 0; i < N[j]; i++) {
        const p = flight(j, i); if (p <= 0) continue; const e = effect(j, i, L, 1 - v.fold), x = PX(j, i), y = PY(e), f = ease.inOut(p), a = lerp(j ? 0.7 : 0.9, 0.55 * (1 - v.fan * (1 - v.fold)) * lerp(1, 0.5, mag), smooth(f)) * smooth(p * 8);
        if (p >= 1) { g.globalAlpha = k; line(g, x, plot.mid, x, y, inkOf(j, i, a), thin); continue; }
        const [x0, y0, x1, y1] = strip(j, i); g.globalAlpha = k; line(g, lerp(x0, x, f), lerp(y0, plot.mid, f), lerp(x1, x, f), lerp(y1, y, f), inkOf(j, i, a), lerp(cam.s * [0.62, 0.36, 0.24][j], thin, f));
      }
      g.globalAlpha = k;
      trace(g, j, L, j ? theme.ink : ageGradient(g, theme, PX(0, -40), PX(0, 60), 1, true), ph ? 2.2 : 3.2, landed(j));
      if (v.fold < 0.99) { const [x, y] = pivot(j); dot(g, x, y, ph ? 3 : 4.5, theme.ground, theme.ink, 1); }
    }
    if (v.left > 0.01) text(g, cw < 80 ? 'With both: risk doubles in 6.8 to 8.0 years' : 'With both: the risk doubles every 6.8 to 8.0 years', col[0], G.top + (ph ? 54 : 56), { size: cw < 80 ? 13 : ph ? 14 : 17, weight: 700, color: theme.ink, halo: theme.ground, haloWidth: 6, alpha: v.left });
    if (v.notes > 0.01) {
      const o = { size: ph ? 12.5 : 15, weight: 700, color: theme.ink, halo: theme.ground, align: 'center' }, at = (j, q, dy, s, al = 'center') => { const i = q - FROM[j], y = PY(BEND[j][i]); text(g, s, PX(j, i), y + dy, { ...o, align: al, alpha: v.notes }); };
      at(0, 65, ph ? 18 : 28, '65'); at(1, 1978, ph ? -10 : -16, '1980'); at(1, 2020, ph ? -8 : -12, '2020'); at(2, 1931, ph ? -8 : -14, '1930');
    }
    g.restore();
  }

  // ---------------------------------------------------------------- right of the map: the story and the needle
  const TITLE = [['times', 'It’s the', 'times'], ['born', 'It’s the', 'generations'], ['none', 'Nobody', 'ages']];
  function drawSide(g) {
    const ph = ctx.phone, cp = ctx.compact, { side, map } = G, q = cp ? 1 : map.h / 350, small_ = ph ? 12.5 : cp ? 15 : clamp(15 * q, 13.5, 17);
    // a caption stands in the lines given, or breaks anew where the space beside the map is too narrow for them
    const say = (list, y, step) => { const f = font(small_), w = side.r - side.x; g.font = f; (!ph && list.some(s => g.measureText(s).width > w) ? wrap(g, list.join(' '), w, f) : list).forEach((s, i) => text(g, s, side.x, y + i * step, { size: small_, color: theme.ink2 })); };
    if (v.trip > 0.01) { // the death rate in the square that the traveller stands on
      const p = Math.min(2, Math.floor(v.route)), e = 35 * ease.inOut(clamp((v.route - p) / 0.82)), a = Math.round(p === 1 ? 80 : 45 + e), t = Math.round(p ? 1965 + e : 1965), m = Math.exp(raw[cell(a, t)]) * 1000;
      g.save(); g.globalAlpha = v.trip * v.swe; text(g, fmt.num(m, 1), side.x, map.y + (ph ? 40 : 60 * q), { size: ph ? 28 : 56 * q, weight: 800, face: 'display', color: theme.ink });
      say(ph ? ['deaths per', '1,000 people', 'in this square'] : ['deaths per 1,000 people', 'a year in this square'], map.y + (ph ? 60 : 60 * q + 28), ph ? 15 : 20); g.restore();
    }
    const k = Math.max(v.err, v.gauge); if (k <= 0.01) return;
    const L = v.L0, link = Math.max(Math.abs(v.L0 - v.L1), Math.abs(v.L1 - v.L2), Math.abs(v.L0 - v.L2)) < 2e-4, near = TITLE.find(([n]) => link && (cur.film == null ? Math.abs(L - STORY[n]) < 6e-4 : Math.abs(L - STORY[n]) < SLOW * 1.2 && slows())), name = v.fold > 0.5 ? ['Every', 'story'] : near ? near.slice(1) : link ? ['Fits', 'as well'] : ['Does not', 'fit'];
    g.save(); g.globalAlpha = k; name.forEach((s, i) => text(g, s, side.x, map.y + (ph ? 12 : 26 * q) + i * (ph ? 17 : cp ? 28 : 33 * q), { size: ph ? 15 : cp ? 23 : 30 * q, weight: ph ? 700 : 800, face: ph ? 'text' : 'display', color: theme.ink })); g.restore();
    const seen = q => clamp(q * 2 - 1);                                        // they share a place: one is gone before the other comes
    if (v.err > 0.5) { g.save(); g.globalAlpha = seen(v.err); text(g, '3.4%', side.x, map.y + (ph ? 64 : cp ? 120 : 170 * q), { size: ph ? 28 : cp ? 40 : 56 * q, weight: 800, face: 'display', color: theme.ink }); say(ph ? ['typical error', 'of the', 'rebuilt map'] : ['typical error of the map', 'rebuilt from 249 numbers'], map.y + (ph ? 81 : cp ? 142 : 170 * q + 28), ph ? 15 : 20); g.restore(); }
    if (v.gauge > 0.5) {
      const low = ph && map.h < 130, r = ph ? 34 : cp ? 52 : 92 * q, gx = side.x + r + (ph ? 4 : 8), gy = map.y + (low ? 32 : ph ? 86 : cp ? 128 : 200 * q), ang = e => Math.PI * (1 + clamp(e / Math.log(1000))), end = Math.PI * 2;
      g.save(); g.globalAlpha = seen(v.gauge);
      if (!low) {
        g.beginPath(); g.arc(gx, gy, r, Math.PI, end); g.strokeStyle = theme.ink3; g.lineWidth = 2; g.stroke();
        ['0', '× 10', '× 100', '× 1,000'].forEach((s, i) => { const a = ang(i * Math.LN10), c = Math.cos(a), n = Math.sin(a); line(g, gx + c * r * 0.88, gy + n * r * 0.88, gx + c * r, gy + n * r, theme.ink2, 2); if (!cp) text(g, s, Math.min(gx + c * (r + 12), side.r - 20), gy + n * (r + 10) + (i % 3 ? 2 : 18), { size: 13, color: theme.ink2, align: i % 3 ? (c < 0 ? 'right' : 'left') : 'center' }); });
        const a = ang(worst); line(g, gx, gy, gx + Math.cos(a) * r * 0.86, gy + Math.sin(a) * r * 0.86, theme.accent, ph ? 3 : 5); dot(g, gx, gy, ph ? 4 : 7, theme.accent);
      }
      const big = worst < 5e-6 ? '0.000%' : worst < Math.LN2 ? fmt.num((Math.exp(worst) - 1) * 100, 0) + '%' : '× ' + fmt.int(+Math.exp(worst).toPrecision(2));
      text(g, big, side.x, gy + (ph ? 32 : cp ? 42 : 72 * q), { size: ph ? (big.length > 8 ? 17 : 21) : cp ? 30 : 42 * q, weight: 800, face: 'display', color: theme.ink });
      say(ph ? ['largest change', 'in the map'] : ['largest change of any square', 'of the map'], gy + (ph ? 48 : cp ? 62 : 72 * q + 24), ph ? 14 : 19);
      g.restore();
    }
  }

  // ---------------------------------------------------------------- playing
  const box = ctx.controls('.play'), close = (a, b) => Math.abs(a - b) < 6e-4;
  const creed = h('div', { class: 'beliefs', role: 'group' }, h('p', {}, 'Over the whole period, which do you believe?')); box.append(creed);
  const years = ui.toggle(creed, { label: 'The years got no deadlier', on: () => believe() });
  const births = ui.toggle(creed, { label: 'The generations got no weaker', on: () => believe() });
  const slider = ui.range(box, { label: 'Lever', min: 0, max: MAX, step: 0.0002, value: STORY.born, format: L => reading(cur.moves === 'all' ? 0 : +cur.moves, L).join(' '), on: L => pull(L, 0) });
  const tales = ui.choice(box, { label: 'Story', value: 'born', options: [['times', 'It’s the times'], ['born', 'It’s the generations'], ['none', 'Nobody ages']], on: n => { const L = STORY[n]; if (L < bounds()[0] - 1e-9) years.set(false); if (L > bounds()[1] + 1e-9) births.set(false); cur.moves = 'all'; hang.set('all'); fence(); pull(L, 700); } });
  const hang = ui.choice(box, { label: 'The lever moves', value: 'all', options: [['all', 'all three'], ['0', 'only age'], ['1', 'only year'], ['2', 'only born']], on: m => { cur.moves = m; if (m !== 'all') cur.L = v.target('L' + m); pull(cur.L, 600); } });
  // the lever of step 5 goes along with the swing until the reader takes it
  const lever5 = ui.range(ctx.controls('.pull'), { label: 'Lever for all three', min: 0, max: MAX, step: 0.0002, value: STORY.born, format: L => reading(0, L).join(' '), on: L => take(L) });
  lever5.el.append(h('div', { class: 'marks', 'aria-hidden': 'true' }, ...[['born', 'the generations'], ['times', 'the times']].map(([n, t]) => h('span', { class: n, style: `--at:${STORY[n] / MAX}` }, t))));
  /** the reader has the lever: the swing stops where it is. Near a story the lever snaps into place, but not for the small steps of the arrow keys */
  function take(L) {
    if (cur.film != null) { cur.film = null; v.to({ hi: MAX, fan: 1 }, { dur: 400 }); }
    if (L == null) { v.set(levers(v.L0)); return; }
    const s = Object.values(STORY).find(q => Math.abs(q - L) < 0.0018 && Math.abs(L - v.L0) > 0.0005); if (s != null) lever5.set(L = s);
    v.set({ ...levers(L), still: 1 }); v.to({ still: 0 }, { dur: 400, delay: 500 });
  }
  lever5.input.addEventListener('pointerdown', () => cur.film != null && take());
  /** the levers that the switched-on beliefs allow: no upward trend over the years, none over the generations */
  const bounds = () => [years.value ? S1 : 0, births.value ? S1 - S2 : MAX];
  const fence = (dur = 700) => { const [lo, hi] = bounds(); v.to({ lo, hi }, { dur }); v.to({ left: +(years.value && births.value) }, { dur: 400, delay: years.value && births.value ? dur : 0 }); };
  function believe() { cur.moves = 'all'; hang.set('all'); fence(); pull(cur.L, 700); }
  function pull(L, dur) {
    const [lo, hi] = cur.moves === 'all' ? bounds() : [0, MAX]; cur.L = clamp(L, lo, hi); slider.set(cur.L); const to = cur.moves === 'all' ? { L0: cur.L, L1: cur.L, L2: cur.L } : { ['L' + cur.moves]: cur.L };
    dur ? v.to(to, { dur }) : v.set(to); tales.set(Object.keys(STORY).find(n => cur.moves === 'all' && close(STORY[n], cur.L)) || ''); ctx.invalidate();
  }
  const panelAt = p => (p.y > G.plot.y - 14 && p.y < G.plot.b + 10 ? G.col.findIndex(x => p.x >= x - 6 && p.x <= x + G.cw + 6) : -1);
  const cellAt = p => { const t = Math.floor(1900 + (p.x - cam.X(1900)) / cam.s), a = Math.floor((cam.Y(0) - p.y) / cam.s); return ctx.step >= 2 && t >= 1950 && t <= 2024 && a >= 40 && a < 90 ? { a, t } : null; };
  const pointAt = p => { cur.hover = cellAt(p); if (!cur.hover) return ctx.tip.hide(); const { a, t } = cur.hover; ctx.tip.show(cam.X(t + 0.5), cam.Y(a + 1), `Age ${a} in ${t}, born ${t - a}<br><b>${fmt.num(Math.exp(now[cell(a, t)]) * 1000, 1)}</b> deaths per 1,000`); };
  ctx.onPointer({
    move(p) { pointAt(p); ctx.cursor(ctx.step === LAST && panelAt(p) >= 0 ? 'grab' : cur.hover ? 'crosshair' : ''); }, leave() { cur.hover = null; ctx.tip.hide(); }, tap: pointAt,
    grab(p) {
      const j = ctx.step === LAST ? panelAt(p) : -1; if (j < 0) return false; const [x0] = pivot(j), arm = p.x - x0; if (Math.abs(arm) < G.cw * 0.12) return false;
      const i = clamp(Math.round(((p.x - G.col[j]) / G.cw) * N[j] - 0.5), 0, N[j] - 1); if (p.touch && Math.abs(PY(effect(j, i, v['L' + j])) - p.y) > 26) return false;
      cur.hold = { j, y: p.y, s: slope(j, v['L' + j]), years: (arm / G.cw) * N[j] }; if (cur.moves !== 'all') { cur.moves = String(j); hang.set(cur.moves); } ctx.cursor('grabbing'); return true;
    },
    drag(p) { const h = cur.hold; pull(lever(h.j, h.s + (h.y - p.y) / unit() / h.years), 0); }, drop() { cur.hold = null; ctx.cursor('grab'); },
  });

  function drawHover(g) {
    const h = cur.hover; if (!h || v.swe < 0.9) return; const { X, Y, s } = cam, ph = ctx.phone, c = h.t - h.a, i = [h.a - 40, h.t - 1950, c - FROM[2]];
    g.save(); g.globalAlpha = 0.9; [[0, 1], [1, 1], [2, 1]].forEach(([j]) => { const q = strip(j, i[j]); line(g, ...q, j ? theme.ink : theme.age(h.a), 1.5); }); g.strokeStyle = theme.ink; g.lineWidth = 2; g.strokeRect(X(h.t) - 1, Y(h.a + 1) - 1, s + 2, s + 2);
    if (v.harp > 0.5) for (let j = 0; j < 3; j++) dot(g, PX(j, i[j]), PY(effect(j, i[j], v['L' + j], 1 - v.fold)), ph ? 4 : 6, j ? theme.ink : theme.age(h.a), theme.ground, 2); g.restore();
  }
  /** the reader's own generation, if it was over 40 in these years */
  function drawYou(g) {
    const p = ctx.you.get(), i = p ? p.born - FROM[2] : -1; if (!p || i < 0 || i >= N[2] || v.swe < 0.01) return; const q = strip(2, i), ph = ctx.phone;
    g.save(); g.globalAlpha = v.swe * (1 - v.trip); line(g, ...q, theme.ground, 5); line(g, ...q, theme.you, 2.5); if (v.harp > 0.5) { const x = PX(2, i), y = PY(effect(2, i, v.L2, 1 - v.fold)); dot(g, x, y, ph ? 4 : 6, theme.you, theme.ground, 2); } g.restore();
  }

  // ---------------------------------------------------------------- the steps
  const OFF = { frost: 0, read: 2, close: 1, clocks: 0, walk: 3, moves: 0, swe: 1, trip: 0, route: 3, apart: 1, harp: 0, fit: 1, err: 0, gauge: 0, was: 0, fan: 0, fold: 0, mag: 0, notes: 0, left: 0, still: 0 };
  const levers = L => ({ L0: L, L1: L, L2: L });
  const END = [
    { cam: 0, frost: 1, close: 0, swe: 0, apart: 0, fit: 0 }, { cam: 1, frost: 1, clocks: 1, moves: 1, swe: 0, apart: 0, fit: 0 }, { cam: 2, clocks: 1, moves: 1, trip: 1, apart: 0, fit: 0 },
    { cam: 2, harp: 1, err: 1, ...levers(STORY.times) }, { cam: 2, harp: 1, gauge: 1, was: 0.8, ...levers(0) }, { cam: 2, harp: 1, gauge: 1, fan: 1, lo: 0, hi: MAX, ...levers(STORY.born) }, { cam: 2, harp: 1, gauge: 1, fan: 1, lo: 0, hi: MAX, fold: 1, mag: 1, notes: 1, ...levers(STORY.born) }, { cam: 2, harp: 1, gauge: 1, fan: 1 },
  ].map(e => ({ ...OFF, ...e }));
  const FILM = ['read', 'walk', 'route', 'apart'];                            // these run like a film and only forwards
  // the swing of step 5, from "nobody ages" to the far end and back: [where to, ms]. It slows down as it passes the generations and, on the way back, the times
  const SLOW = 0.0012, PATH = [[STORY.born - SLOW, 800], [STORY.born + SLOW, 400], [MAX, 850], [STORY.times + SLOW, 650], [STORY.times - SLOW, 400], [STORY.born, 500]], SWING = 3600;
  const swing = t => { let a = 0; for (const [to, ms] of PATH) { if (t < ms) return lerp(a, to, Math.abs(to - a) < 3 * SLOW ? Math.max(0, t) / ms : ease.inOut(Math.max(0, t) / ms)); t -= ms; a = to; } return a; };
  const slows = () => { const t = ctx.now - cur.film; return Math.abs(swing(t + 8) - swing(t - 8)) < 4e-4; };
  function step(i, prev) {
    cur.film = null; const to = { ...END[i] }, on = i === prev + 1, film = {}; for (const f of FILM) { film[f] = to[f]; delete to[f]; } if (i === LAST) Object.assign(to, levers(cur.L));
    if (Math.abs(i - prev) > 1) { v.set({ cam: to.cam }); delete to.cam; }
    if (!on || ctx.still) { v.set(film); v.to(to, { dur: 700 }); if (i === LAST) { fence(); cur.moves = 'all'; hang.set('all'); pull(cur.L, 700); } return; }
    const go = (...own) => { for (const [part] of own) for (const k in part) delete to[k]; v.to(to, { dur: 700 }); for (const [part, o] of own) v.to(part, o); };      // some targets move on their own clock, the rest at once
    if (i === 0) { v.set({ ...to, read: 0 }); v.to({ read: 2 }, { dur: 3600, delay: 500, ease: 'linear' }); }
    if (i === 1) { v.set({ walk: 0 }); go([{ cam: 1, close: 1 }, { dur: 1400 }], [{ clocks: 1 }, { dur: 500, delay: 900 }], [{ walk: 3 }, { dur: 4500, delay: 1400, ease: 'linear' }]); }
    if (i === 2) { v.set({ route: 0, apart: 0 }); go([{ cam: 2 }, { dur: 1800, ease: smooth }], [{ frost: 0 }, { dur: 1000, delay: 250 }], [{ swe: 1 }, { dur: 600, delay: 250 }], [{ trip: 1 }, { dur: 400, delay: 1600 }], [{ route: 3 }, { dur: 4500, delay: 1900, ease: 'linear' }]); }
    if (i === 3) { v.set({ apart: 0, ...levers(STORY.times) }); go([{ clocks: 0, trip: 0 }, { dur: 350 }], [{ harp: 1 }, { dur: 400, delay: 300 }], [{ apart: 1 }, { dur: 3600, delay: 500, ease: 'linear' }], [{ fit: 1 }, { dur: 700, delay: 3200 }], [{ err: 1 }, { dur: 500, delay: 3900 }]); }
    if (i === 4) go(...['L0', 'L1', 'L2'].map((n, j) => [{ [n]: 0 }, { dur: [1100, 1100, 1500][j], delay: [600, 2700, 5800][j] }]));      // broken, worse, held for two seconds, healed
    if (i === 5) {                                                             // levers that are not level yet come to rest first: whoever scrolls on early sees the whole swing, too
      const wait = [v.L0, v.L1, v.L2].every(L => close(L, 0)) ? 200 : 700, heal = 500, all = wait + SWING; cur.film = ctx.now + wait; v.set({ lo: 0, hi: 0 });
      const way = ['L0', 'L1', 'L2'].map(n => { const a = v[n], b = STORY.born, at = t => (t < wait ? a * (1 - ease.inOut(clamp(t / heal))) : swing(t - wait)); return [{ [n]: b }, { dur: all, ease: p => (at(p * all) - a) / (b - a || 1) }]; });
      go(...way, [{ hi: MAX }, { dur: 2050, delay: wait, ease: p => swing(p * 2050) / MAX }], [{ fan: 1 }, { dur: 300, delay: wait }], [{ still: 1 }, { dur: 250, delay: wait - 200 }]);
    }
    if (i === 6) go([{ fold: 1 }, { dur: 1300 }], [{ mag: 1 }, { dur: 1300, delay: 1500 }], [{ notes: 1 }, { dur: 400, delay: 2800 }]);
    if (i === LAST) { go([{ mag: 0 }, { dur: 900 }], [{ fold: 0 }, { dur: 900, delay: 800 }]); fence(); cur.moves = 'all'; hang.set('all'); pull(cur.L, 700); }
  }
  const SAY = [
    'Death rates from tuberculosis among men in Massachusetts by age and year, 1880 to 1930, with two profiles: the column of 1930 peaks at ages 50 to 59, the generation born in the 1870s at 20 to 29.',
    'Four squares of the table and three clocks. One step up changes age and birth year, one step right changes year and birth year, one step along the diagonal changes age and year.',
    'A map of Swedish death rates, ages 40 to 89, 1950 to 2024. Up the column the rate rises by 10.7% a year of age, along the row it falls by 1.5% a year, along the diagonal it rises by 9.1% a year.',
    'The map, and below it three curves: the effects of age, year and birth year. The risk doubles every 6.8 years of age, every year is 1.6% safer, the generations show no trend. Typical error of the rebuilt map: 3.4%.',
    'The age curve is flat, every calendar year is 9.0% deadlier and every birth year 9.7% safer. The map breaks when only one or two of the curves are changed. With all three it is the same as before.',
    'All three curves have swung through a fan of possible trends. The map has not changed. One curve in each fan is bright: the risk doubles every 8.0 years of age, the years show no trend, each birth year is 1.6% safer.',
    'The three curves without their straight trends, enlarged: age bends upwards around 65, the years bend downwards around 1980 and 2020 stands out, the generations bend downwards around 1930.',
    'The map of Swedish death rates above the three fans of age, year and birth year, with a lever that tilts them. With both beliefs switched on, only stories remain in which the risk doubles every 6.8 to 8.0 years.',
  ];
  // the table: Frost's numbers for the first two steps, then the effects under the story that is on the stage
  ctx.numbers(() => {
    if (ctx.step < 2) return { caption: 'Deaths from tuberculosis per 100,000 men, Massachusetts', head: ['Age', ...FY], rows: FA.map((t, r) => [t, ...FROST[r]]) };
    const rows = [[0, 40, 85, 5], [1, 1950, 2020, 10], [2, 1870, 1980, 10]].flatMap(([j, from, to, by]) => Array.from({ length: (to - from) / by + 1 }, (_, n) => from + n * by).map(q => { const i = q - FROM[j], e = Math.exp(effect(j, i, v.target('L' + j))), k = (Math.exp(BEND[j][i]) - 1) * 100; return [`${NAME[j]} ${q}`, e < 0.1 ? fmt.num(e, 3) : fmt.num(e, 2), (k < 0 ? '−' : '+') + fmt.num(Math.abs(k), 1)]; }));
    return { caption: 'Sweden, ages 40 to 89, 1950 to 2024: effects in the story now on the stage', head: ['', 'Times the average', 'Distance from the straight trend, %'], rows };
  });

  return {
    step(i, prev) { step(i, prev); ctx.describe(SAY[i]); },
    resize() { layout(); },
    frame() {
      const { g, W, H } = ctx; g.clearRect(0, 0, W, H); aim(); if (v.swe > 0.01) rebuild();
      if (cur.film != null && (ctx.still || ctx.now >= cur.film + SWING)) { cur.film = null; v.to({ still: 0 }, { dur: 400 }); }
      if (ctx.step === 5 && Math.abs(lever5.value - v.L0) > 1.5e-4) lever5.set(v.L0);
      g.save(); g.beginPath(); g.rect(0, 0, ctx.compact ? W : ctx.box.r + 8, H); g.clip();
      drawFrost(g); drawMap(g); drawRoutes(g); drawClocks(g); drawPanels(g); drawSide(g); drawYou(g); drawHover(g); g.restore();
    },
  };
}
