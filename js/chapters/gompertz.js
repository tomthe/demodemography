// Chapter 7: the law of mortality. One age axis from the first step to the last. Height is always the chance of dying within a year, q(x).
// A field of 20,000 people drops its dead onto that axis; the heaps become columns, the columns a wall; the reader climbs it in steps of seven years;
// then the axis is squeezed until every doubling is equally high, and the wall lies down along the reader's own staircase.

import { atOnce, font, clamp, lerp, ease, smooth, mix, fmt, text as write, line, dot, curve, arrow, callout, ageGradient, ageStrip, data, demog } from '../kit/index.js';

const N = 101, CROWD = 20000, COLS = 250, ROWS = 80, STOPS = [10, 30, 50, 70, 90], LN2 = Math.LN2;
const START = 3000, FIRST = 1900, PACE = 112;                      // step 0: ms before the ageing begins, the first death comes earlier by FIRST, ms per year of age
const FROM = 50, TREAD = 7, TAPS = 5, WAIT = 6500, BEAT = 1500;    // step 2: the staircase climbs by itself if nobody taps
const LO = 2e-5, HI = 0.62;                                        // the logarithmic axis
const toQ = m => m / (1 + m / 2);
const logs = mx => Float64Array.from(mx, m => Math.log(Math.max(1e-6, toQ(m))));
const at = (L, x) => { const t = clamp(x, 0, N - 1), i = Math.min(N - 2, Math.floor(t)); return Math.exp(lerp(L[i], L[i + 1], t - i)); }; // chance at any age, read off the curve

// Sweden, both sexes, split after Makeham: rate at age x = c + L 2^((x + 0.5 - 60) / T), per 1,000, maximum likelihood at ages 30 to 89.
// [first year, last year, c, L, T]. Computed from data/sweden.json.
const SPLIT = [[1901, 1910, 5.57, 12.55, 6.47], [1911, 1920, 5.87, 11.93, 6.36], [1921, 1930, 3.66, 12.74, 6.58], [1931, 1940, 2.52, 13.67, 6.64], [1941, 1950, 1.41, 12.49, 6.56], [1951, 1960, 0.59, 11.49, 6.46],
  [1961, 1970, 0.52, 10.47, 6.45], [1971, 1980, 0.52, 9.94, 6.67], [1981, 1990, 0.44, 8.55, 6.62], [1991, 2000, 0.4, 6.89, 6.4], [2001, 2010, 0.34, 5.44, 6.17], [2011, 2019, 0.41, 4.19, 5.9], [2020, 2024, 0.38, 3.68, 5.81]];
const OLD = 5, NOW = 12; // the 1950s and the 2020s in this table

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;
  const [deu, swe, home] = await Promise.all([data.country('DEU'), data.sweden(), data.country(ctx.home)]);
  const D = logs(deu.mx(2023)), FIT = demog.fitGompertz(D.map(Math.exp));
  const pooled = SPLIT.map(([a, b]) => { const d = new Float64Array(N), e = new Float64Array(N); for (let y = a; y <= b; y++) { const m = swe.mx(y), p = swe.pop(y); for (let x = 0; x < N; x++) { d[x] += m[x] * p[x]; e[x] += p[x]; } } return logs(d.map((v, x) => v / e[x])); });

  const v = ctx.values({ turn: 0, field: 1, narrow: 0, rise: 0, top: 0.45, log: 0, fill: 1, stair: 0, climb: 0, more: 0, exact: 0, tilt: 0, ruler: 0, land: 0, swe: 0, wave: 0, pool: 0, slide: 0, play: 0, pair: 0 });
  const own = ctx.series(N, logs(home.mx(2023))), oth = ctx.series(N, own.v), cur = new Float64Array(N); // own: the curve of the play step (the reader's age belongs on the reader's curve), oth: the same for the other sex, cur: the curve on the stage
  const you = () => { const a = ctx.you.get() && ctx.you.age(); return a >= 1 && a <= 90 ? Math.floor(a) : null; };
  const st = { taps: null, push: null, done0: false, a: you() ?? 35, b: 0, year: 2023, sex: 'b', c: home, saw: {}, both: false, lies: false }; st.b = Math.min(100, st.a + 15);

  // ---------------------------------------------------------------- geometry
  let Q = {}; const text = (g, str, x, yy, o) => write(g, str, x, yy, { ...o, size: o.size * Q.z }); // the narrow layout on a tablet has larger type
  function layout() {
    const b = ctx.box, ph = ctx.compact, x0 = b.x + (ph ? (ctx.phone ? 36 : 44) : 58), W = b.r - x0, floor = b.b - (ph ? 34 : 46), size = ph ? 12.5 : 14.5, hw = (W * 20) / N - (ph ? 5 : 14), fy = b.y + (ph ? 48 : 92);
    const most = lost(90) / hw, room = floor - fy - (ph ? 42 : 70), p = Math.min((ph ? b.w : W) / COLS, (Math.sqrt(ROWS * ROWS + 4 * most * room) - ROWS) / (2 * most)), per = Math.floor(hw / p); // the field and the highest heap share the height
    Q = { ph, slim: !ph && b.w < 630, z: ctx.phone || !ph ? 1 : 1.15, x0, W, u: W / N, floor, size, H: floor - b.y - (ph ? 0 : 6), fx: b.r - Math.max(p * COLS, ph ? (ctx.phone ? 270 : 310) : W), p, per, fy, hw: per * p, big: ph ? 30 : b.w < 630 ? 44 : 60 };
    Q.wall = Math.max(0.445, (Q.H * per) / (CROWD * p)); // the top of the ordinary axis at which a column is exactly as high as the heap it is made of
    Q.near = Math.min((0.03 * Q.H) / (floor - (ph ? 20 : 44)), (at(D, 78) * Q.H) / (floor + 5)); // 3% just under the upper edge, the risk at 78 just above it
    field = null;
  }
  const px = a => Q.x0 + (a + 0.5) * Q.u, age = x => (x - Q.x0) / Q.u - 0.5;
  const yLin = q => Q.floor - (q / v.top) * Q.H, yLog = q => Q.floor - (Math.log(Math.max(q, LO) / LO) / Math.log(HI / LO)) * Q.H, y = q => (v.log <= 0 ? yLin(q) : lerp(yLin(q), yLog(q), v.log));
  const qAt = yy => LO * Math.exp(((Q.floor - yy) / Q.H) * Math.log(HI / LO));
  const pct = q => (q >= 0.0995 ? fmt.pct(q) : q >= 0.00995 ? fmt.pct(q, 1) : fmt.pct(q, 2));

  // ---------------------------------------------------------------- step 0: twenty thousand people of one age
  let field = null; const seat = (() => { const r = demog.rng(1825), p = Int32Array.from({ length: CROWD }, (_, i) => i); for (let i = CROWD - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } return p; })();
  const lost = a => Math.round(CROWD * at(D, a)), t0 = () => (st.done0 ? 1e9 : ctx.stepTime - START);
  const seatAt = i => [Q.fx + ((seat[i] % COLS) + 0.5) * Q.p, Q.fy + (Math.floor(seat[i] / COLS) + 0.5) * Q.p];
  function* plant() { const w = COLS * Q.p, h = ROWS * Q.p, k = ctx.dpr; const make = () => { const c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); return c; }; field = { dots: make(), tint: make(), age: -1 }; const f = field.dots.getContext('2d'); f.scale(k, k); const r = Q.p * 0.4, tint = field.tint.getContext('2d'); for (let j = 0; j < ROWS; j++) { f.beginPath(); for (let i = 0; i < COLS; i++) { const x = (i + 0.5) * Q.p, yy = (j + 0.5) * Q.p; f.moveTo(x + r, yy); f.arc(x, yy, r, 0, 6.2832); } f.fill(); if (j % 4 === 3) { tint.drawImage(field.dots, 0, 0, 1, 1, 0, 0, 1, 1); yield; } } }
  /** The 20,000 dots are drawn once, as a stencil, and coloured by one rectangle per year of age. */
  function drawField(g, a) {
    const w = COLS * Q.p, h = ROWS * Q.p, k = ctx.dpr; if (!field) atOnce(plant());
    const yr = Math.floor(a); if (field.age !== yr) { field.age = yr; const f = field.tint.getContext('2d'); f.globalCompositeOperation = 'copy'; f.fillStyle = theme.age(yr); f.fillRect(0, 0, w * k, h * k); f.globalCompositeOperation = 'destination-in'; f.drawImage(field.dots, 0, 0); }
    g.drawImage(field.tint, Q.fx, Q.fy, field.tint.width / k, field.tint.height / k);
    const n = lost(a), p = Q.p; g.fillStyle = theme.ground; for (let i = 0; i < n; i++) { const [x, yy] = seatAt(i); g.fillRect(x - p / 2, yy - p / 2, p, p); }
  }
  /** Those who die within the year leave the field and lie down over their age; later the heap narrows to one column. */
  function drawHeaps(g) {
    const t = t0(), k = v.narrow, w = lerp(1, Q.u / Q.hw, k), p = Q.p, r = p * 0.8; if (k >= 1 && v.rise >= 1) return; let busy = false;
    for (const a of STOPS) {
      const s = t - (a - 10) * PACE + (a === 10 ? FIRST : 0); if (s <= 0) { busy = true; continue; } const n = lost(a), c = px(a), big = n < 20 ? Math.max(1, (Q.ph ? 3.4 : 5) / r) : 1, across = Math.min(n, Q.per); g.fillStyle = theme.age(a); g.beginPath();
      for (let i = 0; i < n; i++) {
        const q = ease.inOut(clamp((s - (i / n) * Math.min(900, n * 60)) / 1000)); if (q <= 0) { busy = true; continue; } if (q < 1) busy = true;
        const gap = n < 20 ? p * big * 1.5 : p, hx = c + ((i % Q.per) - (across - 1) / 2) * gap * w, hy = Q.floor - (Math.floor(i / Q.per) + 0.5) * p - (big > 1 ? r * big * 0.3 : 0), [fx, fy] = q < 1 ? seatAt(i) : [hx, hy], z = r * lerp(1, big * (1 - k), clamp(q * 6)) || r, x = lerp(fx, hx, q), yy = lerp(fy, hy, q);
        if (big > 1) { g.moveTo(x + z / 2, yy); g.arc(x, yy, z / 2, 0, 6.2832); } else g.rect(x - (z * w) / 2, yy - z / 2, Math.max(z * w, 0.4), k > 0.6 ? p : z);
      }
      g.fill(); const show = smooth((s - 700) / 700) * (1 - smooth(k * 3)), top = Q.floor - Math.ceil(n / Q.per) * p - (big > 1 ? 6 : 0);
      text(g, fmt.int(n), c, top - (Q.ph ? 9 : 14), { size: Q.ph ? 17 : 30, weight: 700, face: 'display', color: theme.ink, align: 'center', alpha: show });
    }
    return busy;
  }
  function crowd(g) {
    if (v.field <= 0.004 && v.narrow >= 1 && v.rise >= 1) return false; const t = t0(), a = clamp(10 + t / PACE, 10, 90), whole = Math.floor(a), n = lost(whole), out = v.field * smooth(v.turn * 2.5 - 1.5); let busy = false;
    if (out > 0.004) { g.save(); g.globalAlpha = out; g.translate(0, (1 - out) * -30); drawField(g, whole); const X = Q.fx, b = Q.fy - (Q.ph ? 12 : 20);
      const w = text(g, `Age ${whole}`, X, b, { size: Q.big, weight: 800, face: 'display', color: theme.ink }); const L = Q.ph ? [`${fmt.int(n)} of 20,000 ${n === 1 ? 'dies' : 'die'}`, 'before the next birthday'] : [`${fmt.int(n)} of 20,000 ${ctx.box.w < 720 ? '' : 'people '}${n === 1 ? 'dies' : 'die'} before the next birthday`, `Germany 2023, UN estimate. One dot is one person.`];
      L.forEach((s, i) => text(g, s, Q.ph ? ctx.box.r : X + Math.max(w, Q.big * 3.6) + 26, b - (1 - i) * (Q.ph ? 16 : 24) - (Q.ph ? 0 : 3), { size: Q.ph ? 13 : i ? 15 : ctx.box.w < 720 ? 16 : 18, weight: i && !Q.ph ? 500 : 700, color: i && !Q.ph ? theme.ink2 : theme.ink, align: Q.ph ? 'right' : 'left' })); g.restore(); }
    busy = drawHeaps(g) || t < 80 * PACE; return busy;
  }

  // ---------------------------------------------------------------- the axis of ages and the lines of risk
  function drawAges(g) {
    const k = v.turn, th = (1 - k) * -Math.PI / 2, len = lerp(Math.min(Q.W, Q.H * 0.9), Q.W, k), yy = Q.floor + 5; g.save(); g.translate(Q.x0, yy); g.rotate(th); ageStrip(g, 0, len, 0, theme, { height: Q.ph ? 5 : 7 }); g.restore();
    for (const a of Q.ph ? [10, 30, 50, 70, 90] : [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]) { const r = ((a + 0.5) / N) * len, d = Q.size + (Q.ph ? 8 : 11); text(g, String(a), Q.x0 + Math.cos(th) * r + Math.sin(-th) * d, yy + Math.sin(th) * r + Math.cos(th) * d, { size: Q.size, weight: 600, color: theme.ink2, align: 'center' }); }
    text(g, 'age', Q.x0 - (Q.ph ? 10 : 14), yy + Q.size + (Q.ph ? 8 : 11), { size: Q.size, weight: 600, color: theme.ink2, align: 'right', alpha: smooth(k * 4 - 3) });
  }
  function rule(g, q, str, alpha, soft) { const yy = y(q); if (alpha <= 0.01 || yy < 4 || yy > Q.floor + 1) return; g.save(); g.globalAlpha *= alpha * smooth((Q.floor - yy) / 14); line(g, Q.x0, yy, ctx.box.r, yy, theme.rule, soft ? 0.8 : 1.4); if (str && !(Q.named > 0.05 && Math.abs(yy + Q.size * 0.35 - Q.titleY) < Q.size)) text(g, str, Q.x0 - 8, yy + Q.size * 0.35, { size: Q.size, weight: 500, color: theme.ink2, align: 'right' }); g.restore(); }
  function drawRisk(g) {
    const on = v.rise * (1 - v.log), far = smooth((v.top - 0.06) / 0.1); Q.titleY = ctx.box.y - (Q.ph ? 8 : 26); Q.named = smooth(v.rise * 3 - 2) * (1 - v.stair * (1 - v.log)); // while the axis is stretched, its numbers pass its title
    for (const q of [0.1, 0.2, 0.3, 0.4]) rule(g, q, fmt.pct(q), on * far); for (const q of [0.02, 0.03]) rule(g, q, fmt.pct(q), on * (1 - far)); rule(g, 0.01, '1%', v.rise * (1 - far));
    const k = v.climb > 0 || ctx.step > 2 ? smooth(v.more * 2) : 0; for (let e = -8; e <= 5; e++) if (e) rule(g, 0.01 * 2 ** e, '', k, true); // every one of these lines is twice the one below
    for (const q of [0.0001, 0.001, 0.1]) rule(g, q, fmt.pct(q, q < 0.001 ? 2 : q < 0.01 ? 1 : 0), smooth(v.log * 2 - 1));
    const w = text(g, 'chance of dying within a year', ctx.box.x, Q.titleY, { size: Q.size, weight: 600, color: theme.ink2, alpha: Q.named }); Q.head = [ctx.box.x, 0, ctx.box.x + w, ctx.box.y - (Q.ph ? 4 : 22)];
  }

  // ---------------------------------------------------------------- the curve
  const split = t => { const i = clamp(Math.floor(t), 0, NOW - 1), f = t - i, a = SPLIT[i], b = SPLIT[i + 1]; return { c: lerp(a[2], b[2], f) / 1000, L: Math.exp(lerp(Math.log(a[3]), Math.log(b[3]), f)) / 1000, T: lerp(a[4], b[4], f) }; };
  const ramp = (s, x) => s.L * 2 ** ((x + 0.5 - 60) / s.T);
  function mixCurve() { const t = v.wave + v.slide, i = clamp(Math.floor(t), 0, NOW - 1), f = t - i, A = pooled[i], B = pooled[i + 1], o = own.v; for (let a = 0; a < N; a++) cur[a] = lerp(v.swe > 0 ? lerp(D[a], lerp(A[a], B[a], f), v.swe) : D[a], o[a], v.play); }
  const up = a => ease.out(clamp(v.rise * 1.6 - (a / N) * 0.6));
  function drawWall(g) {
    if (v.rise <= 0 && v.narrow < 1) return; g.save(); const gap = Q.u > 5 ? 0.7 : 0;
    g.globalAlpha = v.fill;
    if (v.log > 0) { g.beginPath(); g.moveTo(Q.x0, Q.floor); for (let a = 0; a < N; a++) { const yy = Math.max(-5, y(Math.exp(cur[a]))); g.lineTo(Q.x0 + a * Q.u, yy); g.lineTo(Q.x0 + (a + 1) * Q.u, yy); } g.lineTo(Q.x0 + Q.W, Q.floor); g.fillStyle = ageGradient(g, theme, px(0), px(100), 1, true); g.fill(); }
    else for (let a = 0; a < N; a++) { const made = STOPS.includes(a), k = made ? (v.narrow >= 1 ? 1 : v.rise > 0 ? smooth(v.narrow * 3 - 2) : 0) : up(a); if (k <= 0) continue; const h = (Q.floor - y(Math.exp(cur[a]))) * (made ? 1 : k); g.fillStyle = theme.age(a, made ? k : 1); g.fillRect(Q.x0 + a * Q.u, Q.floor - Math.min(h, Q.floor + 5), Q.u - gap + (gap ? 0 : 0.5), Math.min(h, Q.floor + 5)); }
    if (v.log > 0) { const f = g.createLinearGradient(0, Q.floor - Q.H * 0.2, 0, Q.floor); f.addColorStop(0, theme.a('ground', 0)); f.addColorStop(1, theme.a('ground', 0.92 * v.log)); g.globalAlpha = 1; g.fillStyle = f; g.fillRect(Q.x0, Q.floor - Q.H * 0.2, Q.W + 1, Q.H * 0.2 + 1); } // a logarithmic axis has no floor
    g.restore(); if (v.log > 0) trace(g, cur, ageGradient(g, theme, px(0), px(100), 1, true), lerp(0, Q.ph ? 4 : 6, v.log));
  }
  const trace = (g, L, color, width, o = {}) => curve(g, N, a => (a < (o.from || 0) || a > (o.to || 100) || a + (o.shift || 0) > 100.4 ? null : [px(a + (o.shift || 0)), y(Math.exp(L[a]))]), color, width, o);
  const ruler = x => Math.exp(Math.log(FIT.a) + FIT.b * (x + 0.5));

  // ---------------------------------------------------------------- the staircase: seven years on, about twice the risk
  const taps = () => (st.taps != null ? st.taps : ctx.step === 2 ? clamp(1 + Math.floor((ctx.stepTime - WAIT) / BEAT), 1, TAPS) : TAPS);
  const chance = a => (v.exact <= 0 ? at(D, a) : Math.exp(lerp(Math.log(at(D, a)), Math.log(ruler(a)), v.exact)));
  function drawStair(g) {
    if (v.stair <= 0.01) return; g.save(); const sx = a => px(a) - (Q.u / 2) * (1 - v.log); // along the edges of the columns, later through the points of the curve
    g.globalAlpha *= v.stair; const n = v.climb + v.more * 2, P = [[sx(FROM), y(chance(FROM))]], W = Q.ph ? 2.6 : 4; let end = FROM;
    for (let i = 0; i < Math.ceil(n - 1e-6); i++) { const a = FROM + i * TREAD, k = clamp(n - i), q0 = chance(a), q1 = chance(a + TREAD), tr = smooth(k / 0.45), ri = smooth((k - 0.45) / 0.55); P.push([sx(a + TREAD * tr), y(q0)]); if (ri > 0) P.push([sx(a + TREAD), lerp(y(q0), y(q1), ri)]); end = a + TREAD * tr; }
    const B = [[sx(FROM), y(chance(FROM))]]; for (let i = 0; i < 2 && v.more > 0; i++) { const a = FROM - i * TREAD, k = clamp(v.more * 2 - i), q0 = chance(a), q1 = chance(a - TREAD), ri = smooth(k / 0.55), tr = smooth((k - 0.55) / 0.45); if (ri > 0) B.push([sx(a), lerp(y(q0), y(q1), ri)]); if (tr > 0) B.push([sx(a - TREAD * tr), y(q1)]); }
    const path = B.reverse().concat(P.slice(1)), pale = smooth(v.ruler); g.beginPath(); path.forEach(([x, yy], i) => (i ? g.lineTo(x, yy) : g.moveTo(x, yy))); g.strokeStyle = mix(theme.ground, theme.ink, pale); g.lineWidth = lerp(W, 1.8, pale); g.lineJoin = 'miter'; g.stroke();
    // what each riser multiplies the risk by
    for (let i = v.more > 0.9 ? -2 : 0; i < 7; i++) { const a = FROM + i * TREAD, k = i < 0 ? 1 : smooth((n - i - 0.8) * 5); if (k <= 0 || a + TREAD > 100) continue; const q0 = chance(a), q1 = chance(a + TREAD), yy = Math.max(Q.ph ? 16 : v.log < 0.02 ? 84 : 30, y(q1) - (Q.ph ? 6 : 9) - (Q.ph && !i ? v.land * Math.max(0, y(q1) - y(at(D, 0)) + 17) : 0)); // 84: below the buttons of the page; the first factor keeps off the words about the first year
      if (y(q0) < 24 || (v.log > 0 && y(q1) < 14) || (v.log > 0.5 && (i === -1 || (Q.ph && i % 2)))) continue;
      text(g, '× ' + fmt.num(q1 / q0, 1), sx(a + TREAD) - (y(q1) < 20 ? Q.u * 1.2 : v.log < 0.02 ? (Q.ph ? 6 : 11) : -2), yy, { size: Q.ph ? 13 : 17, weight: 700, color: theme.ink, align: 'right', halo: theme.ground, alpha: k * (1 - v.exact) }); }
    if (v.log < 0.02) { const [x, yy] = P[P.length - 1]; if (yy > 6) dot(g, x, yy, Q.ph ? 5 : 8, theme.age(end), theme.ink, 1.6); else arrow(g, x, Q.ph ? 26 : 104, x, Q.ph ? 4 : 66, theme.ground, 3, 12); stairNote(g, Math.min(end, FROM + TAPS * TREAD), v.climb); if (n > 0.5) text(g, '7 years', sx(FROM) + 2, y(chance(FROM)) + (Q.ph ? 15 : 20), { size: Q.size, weight: 700, color: theme.ground, alpha: smooth(n * 3 - 1) }); }
    g.restore();
  }
  function stairNote(g, end, n) {
    const a = Math.round(end), q = at(D, end), X = px(Q.ph ? 1 : 3), Y = ctx.box.y + (Q.ph ? 22 : 70), k = 1 - v.more * 3; g.save(); g.globalAlpha *= clamp(k);
    text(g, fmt.pct(q, q > 0.0995 ? 0 : q < 0.01 ? 2 : 1), X, Y, { size: Q.ph ? 40 : 84, weight: 800, face: 'display', color: theme.ink }); const L = Q.ph ? [`die within a year at ${a}`, fmt.oneIn(q)] : [`of people aged ${a} die within a year`, fmt.oneIn(q) + ' (Germany 2023)']; const s = Q.ph ? 13.5 : 18; L.forEach((t, i) => text(g, t, X, Y + (Q.ph ? 20 : 34) + i * s * 1.35, { size: s, weight: i ? 500 : 700, color: i ? theme.ink2 : theme.ink, halo: theme.ground }));
    const f = smooth((n - TAPS + 0.2) * 5), yy = Y + (Q.ph ? 74 : 116); (Q.ph ? ['35 years later:', '34 times the risk.', ...(ctx.box.w < 290 ? ['Five doublings', 'are 32.'] : ['Five doublings are 32.'])] : [...(Q.slim ? ['35 years later,', 'the risk is 34 times as high.'] : ['35 years later, the risk is 34 times as high.']), 'Five doublings make 32.']).forEach((t, i) => text(g, t, X, yy + i * s * 1.35, { size: s, weight: 700, color: theme.accent, alpha: f, halo: theme.ground })); g.restore();
  }

  // ---------------------------------------------------------------- what the squeeze brings to light
  function drawLand(g) {
    const k = v.land; if (k > 0.01) { g.save(); g.globalAlpha *= k; const ph = Q.ph, s = ph ? 13 : 16, yb = y(at(D, 0)); line(g, px(0) + 5, yb, px(52), yb, theme.ink, 1.4); dot(g, px(0), yb, ph ? 3.5 : 5, theme.ink, theme.ground, 1.5); dot(g, px(52), yb, ph ? 3.5 : 5, theme.ink, theme.ground, 1.5);
      text(g, ph || Q.u < 7.4 ? 'first year of life = age 52' : 'the first year of life is as dangerous as a year at 52', px(0) + (ph ? 6 : 10), yb - (ph ? 8 : 11), { size: s, weight: 700, color: theme.ink, halo: theme.ground });
      const tip = (a, tx, ty, lines, align) => callout(g, { x: px(a), y: y(at(D, a)), tx, ty, lines, color: theme.ink, halo: theme.ground, size: s, weight: 700, align }); tip(10, px(ph ? 14.5 : 10), y(ph ? 0.00062 : 0.0002), ph ? ['safest at 10'] : ['safest at 10:', fmt.oneIn(at(D, 10))], 'center'); if (!ph) tip(18, px(20), y(0.00075), ['a step up', 'at 14 to 20'], 'left'); g.restore(); }
    const w = smooth(v.rise * 4 - 3) * (1 - smooth(v.stair * 3)) * smooth((v.top - 0.3) / 0.12) * (1 - v.log); if (w <= 0.01) return; g.save(); g.globalAlpha *= w; // step 1: the same numbers over the wall
    for (const a of Q.ph ? [10, 50, 90] : [10, 30, 50, 70, 90]) { const yy = y(at(D, a)), low = a < 80, s = Q.ph ? 14 : 19, up = Q.ph ? 24 : 38, ten = yy - y(0.1), lift = Math.abs(up + s * 0.36 - ten) < s * 0.36 + 5 ? ten + 6 : up; if (low) { line(g, px(a), yy - 3, px(a), yy - lift + (Q.ph ? 6 : 8), theme.ink3, 1.4); } text(g, fmt.oneIn(at(D, a)), px(a) - (low ? 0 : Q.u * 1.1), low ? yy - lift : yy + 5, { size: s, weight: 700, color: theme.ink, align: low ? 'center' : 'right', halo: theme.ground }); }
    text(g, fmt.oneIn(at(D, 100)), px(100) + Q.u / 2, y(at(D, 100)) - (Q.ph ? 8 : 12), { size: Q.ph ? 14 : 19, weight: 700, color: theme.ink, align: 'right' }); title(g, 'Germany', '2023, UN estimate', 1); g.restore();
  }
  function title(g, a, b, k, Y = ctx.box.y + (Q.ph ? 26 : 52)) { const X = px(Q.ph ? 9 : 12), S = Q.ph ? 24 : 46; g.save(); g.font = font(S, 800, 'display'); const fits = Math.min(1, (px(Q.ph ? 80 : 70) - X) / g.measureText(a).width); g.restore(); const w = text(g, a, X, Y, { size: Math.max(13, S * fits), weight: 800, face: 'display', color: theme.ink, alpha: k, halo: theme.ground }), w1 = text(g, b, X, Y + (Q.ph ? 17 : 27), { size: Q.ph ? 13 : 16, weight: 500, color: theme.ink2, alpha: k, halo: theme.ground }); return [[X, Y - S * 0.8, X + w + 8, Y + S * 0.25], [X, Y, X + w1 + 8, Y + (Q.ph ? 21 : 32)]]; }

  // ---------------------------------------------------------------- step 4: Gompertz lays a line along it
  function drawRuler(g) {
    if (v.ruler <= 0.01) return; const k = v.ruler, f = x => Math.exp(lerp(Math.log(ruler(35)), Math.log(ruler(x)), v.tilt)); g.save(); g.globalAlpha *= k; const p = x => [px(x), y(f(x))], [ax, ay] = p(12), [bx, by] = p(100), [cx, cy] = p(35), [dx, dy] = p(90);
    line(g, ax, ay, bx, by, theme.ground, 5); line(g, ax, ay, bx, by, theme.ink, 1.3); line(g, cx, cy, dx, dy, theme.ground, Q.ph ? 7 : 10); line(g, cx, cy, dx, dy, theme.ink, Q.ph ? 3.6 : 5); const s = Q.ph ? 13.5 : 18, q = smooth(v.tilt * 5 - 4); g.globalAlpha *= q;
    const low = y(ruler(Q.ph ? 40 : 57)) < ctx.box.y + (Q.ph ? 150 : 218), X = px(low ? 98 : Q.ph ? 40 : 57), Y = low ? y(ruler(68)) + (Q.ph ? 40 : 64) : y(ruler(Q.ph ? 40 : 57)) - (Q.ph ? 78 : 118); // in a low window the title fills the place above the line
    text(g, Q.ph ? 'twice the risk' : 'twice the risk every', X, Y, { size: s, weight: 700, color: theme.ink, align: 'right', halo: theme.ground }); text(g, Q.ph ? 'every 7 years' : '7 years', X, Y + (Q.ph ? 19 : 46), { size: Q.ph ? 17 : 46, weight: 800, face: Q.ph ? 'text' : 'display', color: theme.ink, align: 'right', halo: theme.ground });
    callout(g, { x: px(24), y: y(at(D, 24)), tx: px(Q.ph ? 17 : 20), ty: y(at(D, 24)) - (Q.ph ? 34 : 60), lines: Q.ph ? ['above the line'] : ['young adults:', 'above the line'], color: theme.ink2, halo: theme.ground, size: Q.ph ? 13 : 15, align: 'center' }); g.restore();
  }

  // ---------------------------------------------------------------- steps 5 and 6: Sweden
  function drawSweden(g) {
    if (v.swe <= 0.01) return; const s = split(v.wave + v.slide), ph = Q.ph, moved = smooth(v.slide * 3), k = v.swe * smooth(v.pool) * (1 - smooth(v.slide / 3)); g.save(); g.globalAlpha *= smooth(v.swe * 3 - 2);
    const line60 = (z, x0 = 30) => curve(g, 60, i => [px(x0 + i), y(toQ(ramp(z, x0 + i)))], theme.ink, ph ? 2 : 2.6);
    if (k > 0.01) { // the background is level water that lies on the ramp
      const s0 = split(0), t0 = y(toQ(s0.c)), e0 = 59.5 + s0.T * Math.log2(s0.c / s0.L); if (v.wave > 0.3) curve(g, 4, i => [[px(30), t0], [px(e0), t0], [px(30), y(toQ(ramp(s0, 30)))], [px(30), t0]][i], theme.a('ink', 0.3), 1.2, { alpha: k * clamp(v.wave * 3 - 1) }); // the basin as it was
      const shore = clamp(59.5 + s.T * Math.log2(s.c / s.L), 30, 90), top = y(toQ(s.c)); g.save(); g.globalAlpha *= k; g.beginPath(); g.moveTo(px(30), top); g.lineTo(px(shore), top); for (let x = shore; x >= 30; x -= 0.5) g.lineTo(px(x), y(toQ(ramp(s, x)))); g.closePath(); g.save(); g.fillStyle = theme.ground; g.fill(); g.fillStyle = theme.a('ink', 0.24); g.fill(); g.restore(); line(g, px(30), top, px(shore), top, theme.ink, 1.6);
      line60(s); const w = 1 - moved, X = px(ph ? 46 : 47), Y = y(ph ? 0.00022 : 0.0003), sz = ph ? 13 : 16, mx = lerp(30, shore, 0.35); g.globalAlpha *= w;
      line(g, px(mx), y(toQ(s.c)) + 5, px(mx), Y - (ph ? 7 : 16), theme.ink, 1.3); line(g, px(mx), Y - (ph ? 7 : 16), X - 7, Y - (ph ? 7 : 16), theme.ink, 1.3); text(g, fmt.num(SPLIT[Math.round(v.wave + v.slide)][2], 1), X, Y, { size: ph ? 26 : 52, weight: 800, face: 'display', color: theme.ink }); (ph ? ['in 1,000 a year,', 'the same at all adult ages'] : ['deaths in 1,000 a year,', 'the same at every adult age']).forEach((t, i) => text(g, t, X, Y + (ph ? 17 : 27) + i * sz * 1.3, { size: sz, weight: 600, color: theme.ink, halo: ph && theme.ground }));
      text(g, ph ? 'grows with age' : 'the part that grows with age', px(99), y(toQ(ramp(s, 99 - (ph ? 92 * Q.z : 205) / Q.u))) + (ph ? 22 : 24), { size: sz, weight: 700, color: theme.ink, align: 'right', halo: ph && theme.ground }); g.restore();
    }
    const i = Math.round(v.wave + v.slide), [a, b] = SPLIT[clamp(i, 0, NOW)]; g.save(); g.globalAlpha *= smooth(v.swe * 4 - 3); title(g, `${a} to ${b}`, ctx.box.w < 290 ? 'Sweden' : 'Sweden, both sexes', 1); g.restore();
    if (v.wave > 0.05) { const o = (ctx.step === 5 ? 1 : 1 - v.slide / (NOW - OLD)) * clamp(v.wave * 3); trace(g, pooled[0], theme.a('ink', 0.45), 1.5, { alpha: o }); text(g, '1901 to 1910', px(ph ? 3 : 5), y(at(pooled[0], 5)) - (ph ? 8 : 8), { size: ph ? 13 : 15, weight: 600, color: theme.ink2, halo: theme.ground, alpha: o }); }
    if (moved > 0) drawPush(g, moved); g.restore();
  }
  const answer = ctx.$('.answer'), lies = () => { if (st.lies) return; st.lies = true; answer.classList.remove('wait'); }; answer.classList.add('wait');
  const autoPush = () => (st.push != null ? st.push : ctx.step === 6 ? 10 * ease.inOut(clamp((ctx.stepTime - 7000) / 2600)) : 0);
  function drawPush(g, k) {
    const n = autoPush(), L = pooled[OLD], ph = Q.ph; g.save(); g.globalAlpha *= k; if (n > 0.2) trace(g, L, theme.a('ink', 0.3), 1.5, { from: 25 }); trace(g, L, theme.ground, ph ? 5 : 7, { shift: n, from: 25 }); trace(g, L, theme.ink, ph ? 2.2 : 3, { shift: n, from: 25 });
    const q = at(L, 60), yy = y(q), x0 = px(60), x1 = px(60 + n), told = n >= 8.8 && n <= 10.6, flat = ph && yy < ctx.box.y + 105; text(g, '1950s', px(ph ? 75 : 84) - (ph ? 10 : 16), y(at(L, ph ? 75 : 84)) - (ph ? 6 : 4), { size: ph ? 13 : 16, weight: 700, color: theme.ink, align: 'right', halo: theme.ground }); if (n < 0.4) text(g, ph ? '2020s' : 'the 2020s', px(76) + (ph ? 10 : 18), y(at(pooled[NOW], 76)) + (ph ? 16 : 20), { size: ph ? 13 : 16, weight: 700, color: theme.ink, halo: theme.ground });
    if (n > 0.4) { arrow(g, x0, yy, x1, yy, theme.accent, ph ? 3 : 4.5, ph ? 9 : 14); dot(g, x0, yy, ph ? 4 : 6, theme.age(60), theme.ink, 1.5); const X = px(60) - (ph ? 10 : 18); if (!flat || !told) text(g, `${fmt.num(n, n % 1 && st.push != null ? 1 : 0)} ${n === 1 ? 'year' : 'years'}`, X, ph ? Math.max(yy + 4, ctx.box.y + (told ? 121 : 0)) : yy + 8, { size: ph ? 19 : 34, weight: 800, face: 'display', color: theme.accent, align: 'right', halo: theme.ground }); }
    if (told) { const s = ph ? 13 : 17, low = !ph && yy < ctx.box.y + 168; (flat ? ['Ten years. A Swede of 70', 'today has the risk', 'of one of 60', 'in the 1950s.'] : ph ? ['Ten years. A Swede of 70', 'today has the risk of one', 'of 60 in the 1950s.'] : ['About ten years. A Swede of 70 today has', 'the risk that a Swede of 60 had in the 1950s.']).forEach((t, i) => text(g, t, px(ph ? 9 : low ? 99 : 12), (low ? Q.floor - 54 : ctx.box.y + (ph ? 66 : 122)) + i * s * 1.35, { size: s, weight: 700, color: theme.accent, align: low ? 'right' : 'left', halo: theme.ground })); } g.restore(); // in a low window the arrow takes the sentence's place, on a flat phone the sentence that of the number
  }

  // ---------------------------------------------------------------- the last step: two ages on any curve
  const free = ([l, t, r, b], taken) => taken.every(([L, T, R, B]) => l > R || r < L || t > B || b < T);
  /** is there room for the box [left, top, right, bottom]? Inside the axes, off all that is taken, and wholly above or wholly below each curve */
  const clear = ([l, t, r, b], taken) => l > Q.x0 && t > 2 && b < Q.floor && free([l, t, r, b], taken) && (v.pair > 0.01 ? [own, oth] : [own]).every(c => { let over = true, under = true; for (let a = Math.max(0, age(l)); a <= Math.min(100, age(r)); a += 0.5) { const yy = y(at(c.v, a)); over &&= b < yy - 3; under &&= t > yy + 3; } return over || under; });
  const factor = r => fmt.num(r, r >= 9.95 ? 0 : r >= 0.95 ? 1 : r >= 0.0095 ? 2 : 4);
  function drawPlay(g) {
    const k = v.play; if (k <= 0.01) return; const ph = Q.ph, q0 = at(own.v, st.a), q1 = at(own.v, st.b), x0 = px(st.a), x1 = px(st.b), y0 = y(q0), y1 = y(q1), d = st.b - st.a, mine = you() === st.a, twice = hit(), X = px(ph ? 9 : 12), top = ctx.box.y; g.save(); g.globalAlpha *= smooth(k * 3 - 2);
    if (v.pair > 0.01) { trace(g, oth.v, theme.a('ground', 0.8), 4, { alpha: v.pair }); trace(g, oth.v, theme.a('ink', 0.75), 1.5, { alpha: v.pair }); } // the other sex as a thin line
    const under = d < 0 && y1 > y0, yt = under ? y1 : y0, xr = under ? x0 : x1, ym = (y0 + y1) / 2; // the tread lies at the lower risk, away from the title; the riser stands at xr
    for (const [c, w] of [[theme.ground, ph ? 6 : 8], [theme.ink, ph ? 2.6 : 3.4]]) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(xr, yt); g.lineTo(x1, y1); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }
    const high = !clock.playing && (v.pair > 0.01 ? [own, oth] : [own]).some(c => [15, 25, 35, 45].some(a => y(at(c.v, a)) < top + (ph ? 56 : 96))); // in Rwanda in 1994 the curve runs where the title stands: there the title goes to the foot
    const fixed = [Q.head, ...title(g, st.c.name, `${Math.floor(st.year + 1e-6)}${{ b: '', f: ', women', m: ', men' }[st.sex]}, UN estimate`, 1, high ? Q.floor - (ph ? 34 : 56) : undefined)];
    const R = ph ? 7 : 11, s = ph ? 13 : 16; dot(g, x0, y0, R, theme.age(st.a), mine ? theme.you : theme.ink, 2.4); dot(g, x1, y1, R, theme.age(st.b), theme.ink, 2.4);
    fixed.push(...[[x0, y0], [x1, y1]].map(([x, yy]) => [x - R - 3, yy - R - 3, x + R + 3, yy + R + 3]), [Math.min(x0, x1), yt - 2, Math.max(x0, x1), yt + 2], [xr - 2, Math.min(y0, y1), xr + 2, Math.max(y0, y1)]);
    const slide = (x, yy, side, by, n = 10) => Array.from({ length: n + 1 }, (_, i) => [x, yy + i * by, side]);
    let taken, marks, miss; // the boxes that are no longer free, what is written, and how badly it fits
    /** puts lines at the first of their places [x, baseline, the side that lies at x] that is free, with a gap beside them. `ok` may refuse one, and is asked less strictly for lines that must not be missing, before they go to `or`, free or not */
    const put = (lines, o, places, or, ok = () => true) => {
      const h = o.size * Q.z; g.font = font(h, o.weight, o.face); const W = lines.map(u => g.measureText(u).width), w = Math.max(...W), boxes = ([x, yy, side]) => { const l = Math.min(ctx.box.r, x + (side === 'right' ? 0 : side === 'center' ? w / 2 : w)) - w; return W.map((w, i) => [l, yy + h * (1.3 * i - 0.78), l + w, yy + h * (1.3 * i + 0.22)]); };
      const all = places.map(boxes), open = B => B.every(b => clear(b, taken)); let B = all.find(B => open(B) && ok(B[0])) || (or && all.find(B => open(B) && ok(B[0], true))); if (!B && or) { B = boxes(or); miss += B.every(b => free(b, taken)) ? 1 : 3; } if (B) { taken.push(...B.map(([l, t, r, b]) => [l - 8, t, r + 8, b])); B.forEach((b, i) => marks.push([lines[i], b[0], b[3] - h * 0.22, o])); } return B;
    };
    const apart = Math.hypot(x1 - x0, y1 - y0) > 3 * R, off = ([l, t, r, b], x, yy) => Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - yy, 0, yy - b)), bold = { size: s, weight: 700, color: theme.ink }; // a name stands closer to the other age only where no other place is free
    const name = (str, color, x, yy, X, Y, n, or) => put([str], { ...bold, color }, [...[[x - R - 8, yy - R - 4, 'right'], ...slide(x + R + 8, yy - R - 8, 'left', -8, n), ...slide(x + R, yy + R + s + 2, 'left', 8, n)].sort((m, n) => Math.abs(m[1] - yy) - Math.abs(n[1] - yy)), [x + R + 8, yy + s * 0.35, 'left'], [x - R - 8, yy + s * 0.35, 'right']], or, (b, lax) => { const mine = off(b, x, yy), other = off(b, X, Y); return !apart || mine + 4 < other || (lax && (mine < other + 12 || other > 40)); });
    const must = () => { name(`${mine ? 'you, ' : 'at '}${st.a}: ${fmt.oneIn(q0)}`, mine ? theme.you : theme.ink, x0, y0, x1, y1, 14, y0 + R + s + 6 < Q.floor ? [x0 + R, y0 + R + s + 2, 'left'] : [x0 + R + 8, y0 - R - 8, 'left']);
      const high = ym + (ph ? 8 : 14); put(['×\u2009' + factor(q1 / q0)], { size: ph ? 24 : 44, weight: 800, face: 'display', color: twice ? theme.accent : theme.ink }, [...slide(xr + R + 10, high, 'left', 8), ...slide(xr + R, yt + s + (ph ? 36 : 58), 'right', 8), ...slide(xr + R + 10, high, 'left', -8, 16), ...slide(xr - R - 10, high, 'right', 8), ...slide((x0 + x1) / 2, yt + s + (ph ? 36 : 58), 'center', 8, 24), ...slide(xr + R + 10, high + 88, 'left', 8, 24)], [xr + R + 10, high, 'left']); };
    const may = () => { if (apart) name(`at ${ages(st.b)}`, theme.ink, x1, y1, x0, y0, 3);
      if (d) { const n = Math.abs(d), str = `${ages(n)} ${n === 1 ? 'year' : 'years'}`, long = str + (d < 0 ? ' younger' : !ph && n * Q.u > 90 ? ' older' : ''), below = [...slide((x0 + x1) / 2, yt + s + 8, 'center', 4, 6), ...slide(Math.min(x0, x1), yt + s + 8, 'left', 4, 6)], above = slide((x0 + x1) / 2, yt - 10, 'center', -4, 6), places = under || y1 <= y0 && d > 0 ? [...below, ...above] : [...above, ...below]; put([long], bold, places) || put([str], bold, places) || put([long], bold, slide((x0 + x1) / 2, yt + s + 36, 'center', 4, 14)); }
      if (v.pair > 0.01) { const men = st.sex === 'f', near = x => Math.min(Math.abs(x - st.a), Math.abs(x - st.b)); put([men ? 'men' : 'women'], { ...bold, color: theme.ink2, alpha: v.pair }, [28, 50, 74].sort((m, n) => near(n) - near(m)).flatMap(a => { const yy = y(at(oth.v, a)), over = [px(a) - 8, yy - 8, 'right'], below = [px(a) + 8, yy + s + 5, 'left']; return men ? [over, below] : [below, over]; })); } }; // named where neither age stands
    const tell = (halves, yy, alpha) => { const o = { size: ph ? 14 : 20, weight: 700, color: theme.accent, alpha }, up = ph ? 18 : 28; const B = put([halves.join(' ')], o, [[X, yy, 'left']]) || put(halves, o, [[X, yy, 'left'], [X, yy - up, 'left'], ...[1.6, 2.6, 3.6, 4.6, 1.4].flatMap(n => slide(ctx.box.r, Q.floor - n * up, 'right', 0, 8).map(([x, y, side], i) => [x - i * 25, y, side]))], [X, yy - up, 'left']); if (B?.[0]) taken.push([B[0][0] - 6, B[0][1] - 3, Math.max(...B.map(b => b[2])) + 6, B.at(-1)[3] + 3]); }; // where a high curve takes the corner, there is room below it
    const red = () => { if (twice) tell([`${twice} the risk,`, `${ages(d)} years on.`], top + (ph ? 66 : 122), 1); if (v.pair > 0.01) tell(sexes(), top + (ph ? 84 : 150), v.pair); };
    let best = { miss: 99 }; for (const order of [[must, may, red], [must, red, may], [red, must, may]]) { taken = [...fixed]; marks = []; miss = 0; for (const f of order) f(); if (miss < best.miss) best = { marks, miss }; if (!miss) break; } // the red sentences take what is left, and choose earlier where that is not enough
    for (const [str, x, yy, o] of best.marks) text(g, str, x, yy, { ...o, halo: theme.ground }); g.restore();
  }
  /** how the two sexes compare at the first age, in one sentence of two halves. Where fewer than ten women or men die at that age in the year, one death more would change it */
  const sexes = () => { if (st.sex === 'b') return st.pair || []; const few = ['f', 'm'].some(s => st.c.mx(st.year, s)[st.a] * st.c.pop(st.year, s)[st.a] < 10), o = at(oth.b, st.a) / at(own.b, st.a), r = st.sex === 'f' ? o : 1 / o, k = r < 1 ? 1 / r : r, w = st.a < 18 ? ['boy', 'girl'] : ['man', 'woman'], [hi, lo] = r < 1 ? [w[1], w[0]] : w; return (st.pair = few ? [`At ${st.a} too few people die here`, 'to compare the sexes.'] : k < 1.05 ? [`At ${st.a} a ${w[0]} and a ${w[1]}`, 'run about the same risk.'] : [`At ${st.a} a ${hi} has ${fmt.num(k, 1)} times`, `the risk of a ${lo}.`]); };
  /** the second ages whose factor reads 2.0, and where no half year gives that, the one that comes nearest */
  const hit = () => { const miss = b => Math.abs(at(own.b, b) / at(own.b, st.a) - 2), m = miss(st.b); if (st.b <= st.a || m >= 0.15) return ''; if (factor(at(own.b, st.b) / at(own.b, st.a)) === '2.0') return 'Twice'; for (let b = st.a + 0.5; b <= 100; b += 0.5) if (miss(b) < m) return ''; return 'About twice'; };

  // ---------------------------------------------------------------- controls
  const step = ui.button(ctx.controls('.climb'), { label: 'Seven years older', on: () => tap() });
  const tap = () => { st.taps = taps() >= TAPS ? 0 : taps() + 1; climb(900); };
  const name = () => { const all = taps() >= TAPS; step.text(all ? 'Start again at 50' : 'Seven years older', all ? 'again' : undefined); };
  const climb = dur => { v.to({ climb: taps() }, { dur }); name(); say(); };
  const push = ui.range(ctx.controls('.push'), { label: 'Push the 1950s to the right', min: 0, max: 15, step: 0.5, value: 0, format: x => `${fmt.num(x, x % 1 ? 1 : 0)} ${x === 1 ? 'year' : 'years'}`, on: x => { st.push = x; say(); } });
  const box = ctx.controls('.play'), verdict = ctx.$('.verdict'), ages = x => fmt.num(x, x % 1 ? 1 : 0);
  const A = ui.range(box, { label: 'The first age', min: 0, max: 95, step: 1, value: st.a, on: x => { st.a = x; say(); } }), B = ui.range(box, { label: 'The second age', min: 0, max: 100, step: 0.5, value: st.b, format: ages, on: x => { st.b = x; say(); } });
  const where = ui.country(box, { value: home.id, about: 'deaths', on: async id => { st.c = await data.country(id); show(900); } }), sex = ui.choice(box, { label: 'Of', options: [['b', 'everyone'], ['f', 'women'], ['m', 'men']], value: 'b', on: x => { st.sex = x; if (x !== 'b') { if (st.saw.age !== st.a) st.saw = { age: st.a }; st.saw[x] = true; st.both ||= !!(st.saw.f && st.saw.m); } show(600); v.to({ pair: +(st.both && x !== 'b') }, { dur: 400, delay: x === 'b' ? 0 : 500 }); } });
  const clock = ui.scrub(box, { label: 'Year', min: 1950, max: 2023, value: 2023, speed: 12, on: x => { st.year = x; show(0); } });
  function show(dur) { own.to(logs(st.c.mx(st.year, st.sex)), { dur }); if (st.sex !== 'b') oth.to(logs(st.c.mx(st.year, st.sex === 'f' ? 'm' : 'f')), { dur }); say(); }
  function say() {
    const f = demog.fitGompertz(own.b.map(Math.exp)), who = { b: '', f: ' for women', m: ' for men' }[st.sex];
    verdict.textContent = `In ${st.c.the} in ${Math.floor(st.year)} the risk${who} doubles every ${fmt.num(f.doubling, 1)} years on average from 35 to 90.`;
    const n = taps(); ctx.describe([`A field of 20,000 people, first of age 10, then older. Of those aged 10, 30, 50, 70 and 90, ${STOPS.map(a => fmt.int(lost(a))).join(', ')} die within a year in Germany in 2023.`,
      'The chance of dying within a year at every age, on an ordinary axis: flat until about 60, then a wall that reaches 43% at 100.', `A staircase of seven-year steps up the wall. After ${n} ${n === 1 ? 'step' : 'steps'} from age 50 the chance of dying is ${pct(at(D, FROM + n * TREAD))}.`,
      'The same curve on a logarithmic axis: high at birth, lowest at 10, a rise between 14 and 20, then a straight ramp to 100.', 'A straight line lies along the ramp from 35 to 90. The risk doubles every seven years.',
      'Sweden. Between 1901 and 1960 the part of the risk that is the same at every adult age falls from 5.6 to 0.6 in 1,000, while the part that grows with age hardly changes.', 'Sweden. Since the 1950s the curve has moved to the right by about ten years.',
      `${st.c.name}, ${Math.floor(st.year)}. At ${st.a} the chance of dying within a year is ${fmt.oneIn(at(own.b, st.a))}, at ${ages(st.b)} it is ${factor(at(own.b, st.b) / at(own.b, st.a))} times as high.${st.both && st.sex !== 'b' ? ` ${sexes().join(' ')}` : ''}`][Math.max(0, ctx.step)]);
  }
  ctx.numbers(() => ctx.step === LAST ? { caption: `${st.c.name}, ${Math.floor(st.year)}: chance of dying within a year`, head: ['Age', 'Per cent', 'One in'], rows: [0, 1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100].map(a => [a, fmt.num(at(own.b, a) * 100, 3), fmt.oneIn(at(own.b, a)).replace('1 in ', '')]) }
    : ctx.step >= 5 ? { caption: 'Sweden: the risk of adults in two parts, deaths per 1,000 a year', head: ['Years', 'Same at all ages', 'Growing part, at 60', 'It doubles every'], rows: SPLIT.map(r => [`${r[0]} to ${r[1]}`, fmt.num(r[2], 1), fmt.num(r[3], 1), fmt.num(r[4], 1) + ' years']) }
    : { caption: 'Germany 2023: chance of dying within a year', head: ['Age', 'Per cent', 'Of 20,000 people'], rows: [0, 5, 10, 15, 20, 30, 40, 50, 57, 60, 64, 70, 71, 78, 80, 85, 90, 100].map(a => [a === 100 ? '100+' : a, fmt.num(at(D, a) * 100, 3), fmt.int(lost(a))]) });

  let held = null; const near = p => { if (ctx.step === LAST) { const d = [[st.a, 'a'], [st.b, 'b']].map(([a, k]) => [Math.hypot(p.x - px(a), p.y - y(at(own.v, a))), k]).sort((m, n) => m[0] - n[0])[0]; return d[0] < 34 ? d[1] : null; } if (ctx.step === 6 && v.slide > 6.9) { const n = autoPush(), a = age(p.x) - n; return a > 28 && a < 92 && Math.abs(p.y - y(at(pooled[OLD], a))) < 30 ? 'push' : null; } return null; };
  ctx.onPointer({
    move(p) { ctx.cursor(near(p) ? 'grab' : ctx.step === 2 ? 'pointer' : ''); }, leave() { ctx.cursor(''); },
    grab(p) { held = near(p); if (held === 'push') { st.from = age(p.x) - autoPush(); } if (held) ctx.cursor('grabbing'); return held; },
    drag(p) { const a = age(p.x); if (held === 'a') { st.a = Math.round(clamp(a, 0, 95)); A.set(st.a); } else if (held === 'b') { st.b = Math.round(clamp(a, 0, 100) * 2) / 2; B.set(st.b); } else if (held === 'push') { st.push = Math.round(clamp(a - st.from, 0, 15) * 2) / 2; push.set(st.push); } say(); },
    drop() { held = null; ctx.cursor(''); }, tap() { if (ctx.step === 2) tap(); },
  });

  layout();
  if (ctx.home !== home.id) where.set(ctx.home, true); // the reader has chosen a country while the figures were on their way
  return {
    *resize() { layout(); v.set({ top: ctx.step === 0 || ctx.step === 1 || ctx.step < 0 ? Q.wall : Q.near }); yield; yield* plant(); },
    sleep() { field = null; },
    step(i, prev) {
      const from = prev >= 0 ? prev : i, back = prev > i; st.done0 = i > 0 || back; if (i === 2) st.taps = null; if (i === 6) { st.push = back ? 10 : null; push.set(st.push || 0); } if (i > 6 || (i === 6 && (back || ctx.still))) lies(); if (i !== 2) st.taps = null;
      v.to({ turn: 1 }, { dur: 900 }); v.to({ field: i === 0 ? 1 : 0 }, { dur: 600 });
      v.to({ narrow: i >= 1 ? 1 : 0 }, { dur: 900 }); v.to({ rise: i >= 1 ? 1 : 0 }, { dur: 1700, delay: i >= 1 && !back ? 400 : 0, ease: 'linear' });
      v.to({ top: i >= 2 ? Q.near : Q.wall }, { dur: 1300 }); v.to({ stair: i >= 2 && i <= 4 ? 1 : 0 }, { dur: 500, delay: i === 2 && !back ? 1100 : 0 });
      if (i === 2) { if (!back) v.set({ climb: 0 }); v.to({ climb: taps() }, { dur: 900, delay: 1500 }); } else v.to({ climb: i > 2 ? TAPS : 0 }, { dur: 500 });
      v.to({ more: i >= 3 ? 1 : 0 }, { dur: 900, delay: i === 3 && !back ? 400 : 0 }); v.to({ log: i >= 3 ? 1 : 0 }, { dur: 2300, delay: i === 3 && !back ? 700 : 0, ease: 'inOut' });
      v.to({ fill: i <= 3 ? 1 : i === 4 ? 0.42 : 0.2 }, { dur: 900 }); v.to({ land: i === 3 ? 1 : 0 }, { dur: 500, delay: i === 3 ? (back ? 700 : 2800) : 0 });
      v.to({ ruler: i === 4 ? 1 : 0 }, { dur: 400 }); v.to({ tilt: i >= 4 ? 1 : 0 }, { dur: 1500, delay: i === 4 && from < 4 ? 350 : 0 }); v.to({ exact: i >= 4 ? 1 : 0 }, { dur: 700, delay: i === 4 && from < 4 ? 1700 : 0 });
      v.to({ swe: i === 5 || i === 6 ? 1 : 0 }, { dur: 1200 }); v.to({ pool: i === 5 || i === 6 ? 1 : 0 }, { dur: 600, delay: i === 5 && !back ? 1100 : 0 });
      if (i === 5 && !back) v.set({ wave: 0 }); v.to({ wave: i >= 5 ? OLD : 0 }, { dur: i === 5 ? 4600 : 300, delay: i === 5 && !back ? 2300 : 0, ease: 'linear' }); v.to({ slide: i >= 6 ? NOW - OLD : 0 }, { dur: i === 6 ? 4200 : 900, delay: i === 6 && !back ? 700 : 0, ease: 'inOut' });
      v.to({ play: i === LAST ? 1 : 0 }, { dur: 1100 }); name(); say();
    },
    you(p) { const a = you(); if (a != null) { st.a = a; st.b = Math.min(100, a + 15); A.set(st.a); B.set(st.b); say(); } if (p) where.set(p.country, true); },
    frame() {
      const g = ctx.g; g.clearRect(0, 0, ctx.W, ctx.H); mixCurve();
      if (ctx.step === 2 && st.taps == null && taps() !== v.target('climb')) climb(1100); if (ctx.step === 6 && st.push == null && Math.abs(push.value - autoPush()) > 0.26) push.set(autoPush());
      if (ctx.step === 6 && v.slide > 6.9 && autoPush() >= 9 && autoPush() <= 10.6) lies();
      drawRisk(g); drawWall(g); drawAges(g); const busy = crowd(g); drawSweden(g); drawStair(g); drawRuler(g); drawLand(g); if (v.log > 0.9 && v.swe < 0.3 && v.play < 0.3) title(g, 'Germany', '2023, UN estimate', smooth(v.log * 10 - 9) * (1 - smooth(v.swe * 4)) * (1 - smooth(v.play * 4))); drawPlay(g);
      return (ctx.step === 0 && busy) || (ctx.step === 2 && st.taps == null && taps() < TAPS) || (ctx.step === 6 && st.push == null && ctx.stepTime < 9700);
    },
  };
}
