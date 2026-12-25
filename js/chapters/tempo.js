// Chapter 12: fewer or later? Period and cohort fertility.
// An invented country in which everything can be counted. Every line is a woman, 2.5 are born each year, and each has two births on her line.
// Below, the same births stand in columns of two years: ten dots for five women. The lever moves births up their own lines, and the columns sink.
// Then the tops of the columns become the rate of a real country, and each generation of women gets its dot.

import { clamp, lerp, ease, smooth, follow, mix, linear, fmt, font, text, line, dot, curve, person, ageGradient, h, data } from '../kit/index.js';

const T = 58, BIN = 2, PER = 2.5;            // years in the picture, years to a column, women born per year
const ON = 8, FIRST = 19, SPAN = 20;         // the year the first woman waits, the youngest mother, how many years of birth wait
const C0 = ON - FIRST, CUT = 22, WEEKS = 52; // birth year of the first who wait; the column that every sum is about
const Y0 = 1960, NY = 65, B0 = 1935, NB = 40; // real countries: calendar years and years of birth
const ORD = 'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth'.split(' ');

const halton = (i, b) => { let f = 1, r = 0; for (i++; i; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
/** the two ages at birth of woman i, spread evenly over the same two distributions in every generation */
const agesOf = i => { const u = halton(i, 2), a = FIRST + 7 * (u < 0.5 ? Math.sqrt(u / 2) : 1 - Math.sqrt((1 - u) / 2)); return [a, a + 2 + 3 * halton(i, 3)]; };

/** The invented country. s: each generation has its children s years later than the one born a year earlier; q: children per woman in the generations that wait.
 *  The expected number of births up to any moment is known exactly. The births keep their order in time and take their places on that curve,
 *  so that no column is ever off by more than rounding; on her line a birth moves by a few weeks at most for this. */
function makeModel() {
  const women = Array.from({ length: Math.ceil((T + 46) * PER) }, (_, i) => ({ w: -45 + (i + 0.5) / PER, a: agesOf(i) })), S0 = -10, N = 190, H = 0.5;
  const births = women.flatMap((m, i) => m.a.map((a, k) => ({ i, k, w: m.w, a }))).filter(b => b.w + b.a >= S0), kernel = Array.from({ length: 64 }, (_, i) => agesOf(i)).flat(), cum = new Float64Array(N);
  const M = { women, births, s: NaN, q: NaN, t: new Float64Array(births.length), keep: new Uint8Array(births.length), slot: new Int16Array(births.length), col: new Int16Array(births.length) };
  let shift = 0;
  /** births up to time t */
  M.upTo = t => { const x = clamp((t - S0) / H, 0, N - 1.001), i = Math.floor(x); return lerp(cum[i], cum[i + 1], x - i); };
  /** children per woman in the two years from t on */
  M.rate = t => (M.upTo(t + BIN) - M.upTo(t)) / (PER * BIN);
  M.set = (s, q) => {
    if (s === M.s && q === M.q) return false; M.s = s; M.q = q;
    for (let j = 0; j < N; j++) { let n = 0; const t = S0 + j * H; for (const a of kernel) { const x = t - a, c = x < C0 ? x : x < C0 + SPAN * (1 + s) ? C0 + (x - C0) / (1 + s) : x - s * SPAN; n += c + (q / 2 - 1) * clamp(c - C0, 0, SPAN); } cum[j] = (n / kernel.length) * 2 * PER; }
    const base = cum[0]; for (let j = 0; j < N; j++) cum[j] -= base;
    const nominal = births.map(b => b.w + b.a + s * clamp(b.w - C0, 0, SPAN)), order = births.map((_, i) => i).sort((a, b) => nominal[a] - nominal[b]);
    let n = 0, j = 0, share = 0.5; const cols = {};
    for (const i of order) {
      const b = births[i]; share += b.w > C0 && b.w < C0 + SPAN ? q / 2 : 1; M.keep[i] = share >= 1 ? 1 : 0; if (share >= 1) share -= 1; else { M.t[i] = nominal[i]; M.col[i] = Math.floor(nominal[i] / BIN); M.slot[i] = 5; continue; }
      const want = n + 0.5 + shift; while (j < N - 2 && cum[j + 1] < want) j++; M.t[i] = S0 + (j + (want - cum[j]) / (cum[j + 1] - cum[j])) * H; n++;
      const c = (M.col[i] = Math.floor(M.t[i] / BIN + 1e-9)); (cols[c] ||= []).push(i);
    }
    for (const c in cols) cols[c].sort((a, b) => M.t[a] - births[a].w - (M.t[b] - births[b].w)).forEach((i, k) => { M.slot[i] = k; });   // young mothers at the bottom
    M.gone = 50 * (2 - q) + 5 * SPAN * s; M.ends = C0 + SPAN * (1 + s) + 31;   // births that never come, and when the last birth of the waiting generations has come
    const r = Array.from({ length: T / 0.5 }, (_, i) => M.rate(i / 2)), dip = 2 - Math.min(...r) >= Math.max(...r) - 2; M.low = dip ? Math.min(...r) : Math.max(...r); M.dip = dip; M.calm = Math.abs(M.low - 2) < 0.015;
    M.from = r.findIndex(v => Math.abs(v - M.low) < 0.012) / 2; M.till = r.findLastIndex(v => Math.abs(v - M.low) < 0.012) / 2;
    return true;
  };
  M.set(0, 2); let d = 0; births.forEach((b, i) => { d += b.w + b.a - M.t[i]; }); shift = Math.round((d / births.length) * 2 * PER * 10) / 10; M.s = NaN; M.set(0, 2);
  /** what a newspaper makes of the column that begins at t */
  M.news = t => {
    const r = M.rate(t), up = Math.round(Math.abs(r / M.low - 1) * 100), year = ORD[clamp(Math.ceil(t + 1 - ON), 1, 20) - 1];
    if (M.calm || t <= ON - 1) return 'Two children per woman';
    if (t < M.from) return `Births ${M.dip ? 'fall' : 'rise'} for the ${year} year`;
    if (t <= M.till) { const n = r.toFixed(Math.abs(r - 2) < 0.05 ? 2 : 1); return M.dip ? `Births at record low: ${n}` : `Baby boom: ${n} per woman`; }
    if (t > M.ends + 6) return 'Two children per woman';
    return M.dip ? (up < 4 ? 'Births rise again' : `Baby boom: births up ${up}%`) : up < 4 ? 'Births fall again' : `Births down ${up}%`;
  };
  return M;
}

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1, M = makeModel(), nB = M.births.length;
  const REAL = {}; for (const c of (await data.load('cohort-fertility')).countries) {
    const p = c.period, k = c.cohort, tfr = [], x = [], y = [], a = []; let nP = 0, nC = 0, from = -1;
    for (let i = 0; i < NY; i++) { const v = p.tfr[Y0 + i - p.from]; if (v > 0) nP = i + 1; tfr.push(v > 0 ? v : tfr.at(-1)); }
    for (let j = 0; j < NB; j++) { const v = k.ccf[B0 + j - k.from]; if (v > 0) { nC = j + 1; if (from < 0) from = j; } const m = k.mab[B0 + j - k.from]; y.push(v > 0 ? v : y.at(-1) ?? k.ccf[0]); a.push(m > 0 ? m : a.at(-1) ?? k.mab[0]); x.push(B0 + j + a.at(-1)); }
    REAL[c.id] = { id: c.id, name: c.name, tfr, x, y, a, nP, nC, from };
  }
  const SWE = REAL.SWE, ESP = REAL.ESP, NOTE = { CZE: 'Mostly later', ESP: 'Fewer and later' };

  const v = ctx.values({ sweep: 0, s: 0, q: 2, cut: CUT, cutA: 0, ex: 0, dim: 0, year: 0, life: 0, brk: 0, tag: 1, real: 0, mark: 0, guess: 0, swing: 1, ans: 0, strike: 0, duo: 0, bot: 0.9, cap: 3.05 });
  const rate = ctx.series(NY, SWE.tfr), gx = ctx.series(NB, SWE.x), gy = ctx.series(NB, SWE.y), ga = ctx.series(NB, SWE.a);
  const st = { left: SWE, other: 'CZE', hover: -1, guessed: false, bot: 0.9, cap: 3.05 }, stands = new Map();
  const cx = new Float64Array(nB), cy = new Float64Array(nB), on = new Float64Array(nB).fill(1); let snap = true;
  /** five women whose dots leave a trace when they move */
  const SHOWN = [-13, -5, 3, 11, 21].map(w => M.women.findIndex(m => m.w > w));

  // ---------------------------------------------------------------- the newspaper
  const date = h('span'), reply = h('b'), old = h('span', { class: 'old' }), fresh = h('span'), paper = ctx.add('div', { class: 'paper', 'aria-hidden': 'true' }, h('div', { class: 'date' }, date, reply), h('div', { class: 'say' }, old), h('div', { class: 'say' }, fresh)), setting = new Map();
  /** words that stand already stay, the others are set one after the other */
  function print(el, str, delay = 0, gap = 75) {
    if (el.dataset.is === str) return; const was = (el.dataset.is || '').split(' '), words = str ? str.split(' ') : []; el.dataset.is = str; let i = 0; while (i < words.length && words[i] === was[i]) i++;
    while (el.childNodes.length > 2 * i) { setting.delete(el.lastChild); el.lastChild.remove(); }
    words.slice(i).forEach((w, k) => { const s = h('span', {}, w); el.append(s, ' '); setting.set(s, ctx.now + delay + k * gap); s.style.opacity = 0; });
  }
  function press() { for (const [s, t0] of setting) { const k = ctx.still ? 1 : ease.out(clamp((ctx.now - t0) / 420)); s.style.opacity = k; s.style.transform = k < 1 ? `translateY(${(1 - k) * 0.22}em)` : ''; if (k >= 1) setting.delete(s); } return setting.size > 0; }

  // ---------------------------------------------------------------- where things stand
  let L, x, yA, full, halves;
  function layout() {
    const b = ctx.box, ph = ctx.phone, k = ctx.compact, head = ph ? 82 : k ? 84 : 106, beside = ph && b.h < 350, foot = beside ? 22 : ph ? 66 : 26, gap = ph ? 16 : k ? 26 : 42, lab = ph ? 22 : 32, side = beside ? 78 : ph ? 0 : k ? 150 : 158;
    const a0 = 15, a1 = ph ? 42 : 45, rows = 12.5, room = b.h - head - foot - gap, p = Math.min((b.w - lab - side) / T, room / (a1 - a0 + rows * 1.35)), d = Math.min(2 * p, (room - (a1 - a0) * p) / rows);
    const X0 = b.x + lab, top = b.y + head, low = top + (a1 - a0) * p, base = b.b - foot;
    L = { p, d, a0, a1, X0, r: X0 + T * p, top, low, base, r1: Math.min(p * (ph ? 0.72 : 0.5), 6.5), r2: d * (ph ? 0.44 : 0.42), sx: X0 + T * p + (ph ? 12 : k ? 16 : 26), ph, k, beside, flat: beside && base - 10 * d - 14 < top + 94, slim: b.w < 330 }; // flat: the two sums stand so close that their births have to stand beside the numbers
    x = t => X0 + t * p; yA = a => low - (a - a0) * p;
    ctx.place(paper, { left: b.x, top: b.y, width: b.w }); paper.style.setProperty('--fit', `${b.w / 17.4}px`); // beside the text there is room for one line of headline: the longest, "Births rise for the seventh year", is 17.4 em wide
    const hy = b.y + (ph ? 108 : k ? 158 : 188), right = b.r - (ph ? 4 : 12); full = { x: b.x + lab + 4, r: right, y: hy, b: b.b - (ph ? 20 : 26) };
    const mid = (b.x + lab + 4 + right) / 2, my = (b.y + b.b) / 2;
    halves = k ? [{ x: full.x, r: right, y: b.y + (ph ? 44 : 50), b: my - (ph ? 22 : 26) }, { x: full.x, r: right, y: my + (ph ? 52 : 68), b: full.b }] : [{ x: full.x, r: mid - 26, y: b.y + 78, b: full.b }, { x: mid + 26, r: right, y: b.y + 78, b: full.b }];
    snap = true; stands.clear();
  }
  const slotX = c => x((c + 0.5) * BIN), slotY = i => L.base - (i + 0.5) * L.d;

  // ---------------------------------------------------------------- the invented country
  const wall = ctx.plate(); // the lines of all women stand still: painted once, shown as far as time has come
  function lines(g, k, to) {
    g.save(); g.globalAlpha *= k; wall(g, [L.X0, L.low, L.p], q => {
      q.beginPath(); q.rect(L.X0, L.top, L.r - L.X0, L.low - L.top); q.clip(); q.strokeStyle = ageGradient(q, theme, yA(0), yA(100)); q.lineWidth = L.ph ? 0.9 : 1.2;
      for (const m of M.women) { q.beginPath(); q.moveTo(x(m.w + L.a0), L.low); q.lineTo(x(m.w + L.a1), L.top); q.stroke(); }
    }, { box: [L.X0 - 1, L.top - 1, L.r - L.X0 + 2, L.low - L.top + 2], x1: x(Math.min(to, T)) }); g.restore();
  }
  /** the line of one woman, drawn strongly, with her two births; trace: where they were before anybody waited */
  function woman(g, i, k, trace) {
    if (k <= 0.01) return; const m = M.women[i]; g.save(); g.globalAlpha *= k; g.save(); g.beginPath(); g.rect(L.X0, L.top, L.r - L.X0, L.low - L.top); g.clip();
    line(g, x(m.w + L.a0), L.low, x(m.w + L.a1), L.top, ageGradient(g, theme, yA(0), yA(100)), L.ph ? 1.8 : 2.6);
    M.births.forEach((b, j) => {
      if (b.i !== i || !M.keep[j]) return; const t = M.t[j], t0 = b.w + b.a;
      if (trace && t - t0 > 0.5) { line(g, x(t0), yA(t0 - b.w), x(t), yA(t - b.w), theme.ink, L.ph ? 2 : 3); dot(g, x(t0), yA(b.a), L.r1 * 0.55, theme.ink); }
      dot(g, x(t), yA(t - b.w), L.r1 * 1.4, theme.age(t - b.w), theme.ground, 2);
    });
    g.restore(); g.restore();
  }
  /** births in a diagram dot and in the column; falling while the cut goes by for the first time */
  function births(g, k, dim, sweep, dt) {
    const real = v.real, ease1 = smooth(real); let busy = false; const c = Math.round(v.cut / BIN), P = { year: [], life: [] };
    for (let i = 0; i < nB; i++) {
      const b = M.births[i], t = M.t[i], a = t - b.w, tx = slotX(M.col[i]), ty = slotY(M.slot[i]);
      if (snap || ctx.still) { cx[i] = tx; cy[i] = ty; on[i] = M.keep[i]; } else {
        const far = Math.abs(cx[i] - tx) + Math.abs(cy[i] - ty) + 9 * Math.abs(on[i] - M.keep[i]); if (far > 0.3) { cx[i] = follow(cx[i], tx, dt, 110); cy[i] = follow(cy[i], ty, dt, 110); on[i] = follow(on[i], M.keep[i], dt, 120); busy = true; } else { cx[i] = tx; cy[i] = ty; on[i] = M.keep[i]; }
      }
      if (t < 0 || t >= T || t > sweep) continue; const own = M.col[i] === c, mine = b.w >= 0 && b.w < BIN; if (M.keep[i]) { if (own) P.year.push(i); if (mine) P.life.push(i); }
      const lit = Math.max(own ? smooth(v.year * 3) : 0, mine ? smooth(v.life * 3) : 0), color = theme.age(a), px = x(t), py = yA(a);
      const A = k * lerp(1, lerp(0.16, 1, lit), dim); if (A > 0.01) { g.globalAlpha = A; dot(g, px, py, L.r1 * on[i] * (1 + 0.25 * lit * dim), color); }
      const f = clamp((sweep - t) / 6.5), fall = f < 1 ? f * f : 1; let qx = lerp(px, cx[i], fall), qy = lerp(py, cy[i], fall), r = lerp(L.r1, L.r2, fall) * on[i], C = lerp(1, own ? 1 : 0.22, dim);
      if (real > 0) { const u = t / T, [ex, ey] = top(u, 1); qx = lerp(qx, ex, ease1); qy = lerp(qy, ey, ease1); r = lerp(r, 2, ease1); C *= 1 - smooth((real - 0.6) / 0.4); }
      if (C > 0.01) { g.globalAlpha = C; dot(g, qx, qy, r, color); }
    }
    g.globalAlpha = 1; snap = false; for (const q in P) P[q].sort((i, j) => M.t[i] - M.t[j]); P.busy = busy; return P;
  }
  /** a sum: its number, its words, and the counted births standing on the five women who share them */
  function tally(g, X, Y, n, words, list, k, alpha) {
    if (alpha <= 0.01) return; const ph = L.ph, S = ph ? 25 : L.k ? 38 : 50, w = ph ? 12.5 : 16, lead = w * 1.2; g.save(); g.globalAlpha *= alpha;
    text(g, n, X - 1, Y, { size: S, weight: 800, face: 'display', color: theme.ink }); words.forEach((s, i) => text(g, s, X, Y + (i + 1) * lead + (ph ? 1 : 5), { size: w, color: theme.ink2 }));
    if (k > 0) {
      const z = clamp((10 * L.d - 68) / 110, 0.5, 1), step = ph ? 10 : L.k ? 14 : 23 * z, r = step * 0.42, H = ph ? 14 : L.k ? 16 : 38 * z, x0 = L.flat ? X + 64 + r : L.k && !L.beside ? X + 104 : X + r, foot = L.flat ? Y + 12 : L.beside ? Y + words.length * lead + 42 : ph ? Y + 12 : L.k ? Y + 3 : Y + words.length * lead + 26 * z + H + 2 * step, kp = smooth(k * 4);
      for (let i = 0; i < 5; i++) person(g, x0 + i * step, foot, H, 30, theme.ink3, { alpha: kp });
      list.forEach((i, j) => { const e = ease.inOut(clamp((k * 1.6 - (j / list.length) * 0.6))); if (e <= 0) return; const b = M.births[i], t = M.t[i], tx = x0 + (j % 5) * step, ty = foot - H - 4 - r - Math.floor(j / 5) * step; dot(g, lerp(x(t), tx, e), lerp(yA(t - b.w), ty, e), lerp(L.r1 * 1.25, r, e), theme.age(t - b.w)); });
    }
    g.restore();
  }
  function invented(g, k, dt) {
    const ph = L.ph, sz = ph ? 12.5 : 14, sweep = v.sweep, dim = v.dim, c = v.cut, done = smooth((sweep - T) / 3), tick = { size: sz, color: theme.ink2 };
    g.save(); g.globalAlpha *= k;
    for (const a of ph ? [20, 30, 40] : [15, 25, 35, 45]) { line(g, L.X0, yA(a), L.r, yA(a), theme.rule, 1); text(g, String(a), L.X0 - 7, yA(a) + 5, { ...tick, align: 'right' }); }
    for (let t = 0; t < T; t += ph ? 20 : 10) text(g, t ? String(t) : 'year 0', x(t), L.base + sz + 7, { ...tick, align: t ? 'center' : 'left' });
    if (v.cutA > 0.01) { g.fillStyle = theme.a('accent', 0.13 * v.cutA); g.fillRect(x(c), L.top - 4, BIN * L.p, L.base - L.top + 4); for (const e of [0, BIN]) line(g, x(c + e), L.top - 4, x(c + e), L.base, theme.a('accent', 0.75 * v.cutA), 1.5); }
    if (v.life > 0.01) { const f = smooth(v.life * 3); g.save(); g.beginPath(); g.rect(L.X0, L.top, L.r - L.X0, L.low - L.top); g.clip(); g.beginPath(); g.moveTo(x(L.a0), L.low); g.lineTo(x(L.a0 + BIN), L.low); g.lineTo(x(L.a1 + BIN), L.top); g.lineTo(x(L.a1), L.top); g.closePath(); g.fillStyle = theme.a('ink', 0.13 * f); g.fill(); g.restore(); }
    lines(g, 0.42 * lerp(1, 0.4, dim), sweep);
    line(g, L.X0, L.base, L.r, L.base, theme.ink3, 1.5); hollow(g, v.brk);
    text(g, 'births, two years to a column', L.X0, L.base - 10 * L.d - (ph ? 5 : 10), { size: ph ? 13 : 16, weight: 600, color: theme.ink2, alpha: v.tag }); g.restore();
    const P = births(g, k, dim, sweep, dt); g.save(); g.globalAlpha *= k;
    for (const i of SHOWN) woman(g, i, v.ex * (1 - dim), true); if (st.hover >= 0 && dim < 0.5) woman(g, st.hover, 1, true);
    if (sweep < T) line(g, x(sweep), L.top - 4, x(sweep), L.base, theme.accent, 2);
    text(g, 'age of the mother', L.X0 + (ph ? 5 : 9), L.top + (ph ? 13 : 20), { size: ph ? 13 : 16, weight: 600, color: theme.ink2, halo: theme.ground, haloWidth: 4 });
    const some = v.q < 1.995, w = L.beside ? (some ? ['twenty', 'generations'] : ['along', 'the lives']) : ph ? [some ? 'in the twenty generations' : 'along the lives'] : some ? ['children per woman', 'in the twenty', 'generations'] : ['children per woman,', 'counted along', 'their lives'], u = ph ? [`in year ${Math.round(c + 1)}`] : ['children per woman,', 'counted in', `year ${Math.round(c + 1)}`];
    if (L.beside) { tally(g, L.sx, L.top + 22, v.q.toFixed(2), w, P.life, v.life, done); tally(g, L.sx, L.base - 10 * L.d + 8, M.rate(c).toFixed(2), u, P.year, v.year, done); }
    else if (ph) { tally(g, ctx.box.x, ctx.box.b - 16, v.q.toFixed(2), w, P.life, v.life, done); tally(g, ctx.box.x + 176, ctx.box.b - 16, M.rate(c).toFixed(2), u, P.year, v.year, done); }
    else { const S = L.k ? 34 : 42; tally(g, L.sx, L.top + S, v.q.toFixed(2), w, P.life, v.life, done); tally(g, L.sx, L.base - 10 * L.d + (L.k ? 6 : 30), M.rate(c).toFixed(2), u, P.year, v.year, done); }
    g.restore(); return P.busy;
  }
  /** the level that the columns had, and a bracket over what is missing (or was added) */
  function hollow(g, k) {
    if (k <= 0.01) return; const ph = L.ph, gone = M.gone, more = gone < -0.5, n = Math.round(Math.abs(gone)); g.save(); g.globalAlpha *= k * (1 - 0.6 * v.dim);
    const lev = L.base - 10 * L.d; if (!more) { g.fillStyle = theme.a('ink', 0.09); g.beginPath(); g.moveTo(L.X0, lev); for (let t = 0; t < T; t += BIN) { const y = lev + Math.max(0, 10 - PER * BIN * M.rate(t)) * L.d; g.lineTo(x(t), y); g.lineTo(x(t + BIN), y); } g.lineTo(L.r, lev); g.fill(); } line(g, L.X0, lev, L.r, lev, theme.ink3, 1);
    if (n) {
      const x0 = x(ON + 0.6), x1 = x(Math.min(T, M.ends)), y = lev - (ph ? 4 : 7), t = ph ? 5 : 8, S = ph ? 20 : L.k ? 28 : 42, mid = (x0 + x1) / 2;
      if (!more) for (const [a, b, c, d] of [[x0, y, x1, y], [x0, y, x0, y + t], [x1, y, x1, y + t]]) line(g, a, b, c, d, theme.ink, ph ? 1.8 : 2.4);
      g.font = `800 ${S}px Besley, serif`; const num = String(n), wn = g.measureText(num).width, words = more ? (ph ? 'births early' : 'births ahead of time') : n === 1 ? 'birth that never came' : 'births that never came', ws = ph ? 13.5 : 18; g.font = `600 ${ws}px "Familjen Grotesk", sans-serif`; const X = more ? Math.min(x(36), L.r - wn - 8 - g.measureText(words).width) : mid - (wn + 8 + g.measureText(words).width) / 2, Y = y - (ph ? 5 : 9);
      text(g, num, X, Y, { size: S, weight: 800, face: 'display', color: theme.ink, halo: theme.ground }); text(g, words, X + wn + 8, Y, { size: ws, weight: 600, color: theme.ink, halo: theme.ground });
    }
    g.restore();
  }

  // ---------------------------------------------------------------- real countries
  const lo = () => lerp(1.25, v.bot - (L.k ? 0.18 : 0), smooth(v.duo)), hi = () => lerp(2.6, v.cap, smooth(v.duo)), rect = (a, b, k) => ({ x: lerp(a.x, b.x, k), r: lerp(a.r, b.r, k), y: lerp(a.y, b.y, k), b: lerp(a.b, b.b, k) });
  const place = q => ({ x: linear([Y0, Y0 + NY - 1], [q.x, q.r]), y: linear([lo(), hi()], [q.b, q.y]) });
  /** the point at share u of the width: on the tops of the columns (k = 0) or on Sweden's rate (k = 1) */
  function top(u, k) { const S = place(full), i = clamp(u, 0, 0.9999) * (NY - 1), j = Math.floor(i), t = u * T; return [lerp(x(t), S.x(Y0 + i), k), lerp(L.base - 5 * M.rate(clamp(t - 1, 0, T)) * L.d, S.y(lerp(rate.v[j], rate.v[j + 1], i - j)), k)]; }
  const at = (a, y) => { const i = clamp(y - Y0, 0, NY - 1.001), j = Math.floor(i); return lerp(a[j], a[j + 1], i - j); };

  /** where the words about single generations stand, in the picture at rest: as close to their own dot as the line, the other dots and the words under the lowest point allow. Where one line finds no room, a wide window takes two */
  function stand(g, C, js, side, dip) {
    if (stands.has(C.id)) return stands.get(C.id); const q = halves[side], x0 = q.x - (side && !L.k ? 28 : 0), ph = L.ph, h = ph ? 10 : 12, m = ph ? 5 : 7, lead = ph ? 15 : 18, X = linear([Y0, Y0 + NY - 1], [q.x, q.r]), Y = linear([st.bot - (L.k ? 0.18 : 0), st.cap], [q.b, q.y]), rows = [], pts = [], low = Y(C.tfr[dip]) + (L.k ? 18 : 26), mid = X(Y0 + dip);
    for (let i = 0; i < C.nP - 1; i += 0.1) rows.push([X(Y0 + i), Y(at(C.tfr, Y0 + i))]); for (let j = C.from; j < C.nC; j++) pts.push([X(C.x[j]), Y(C.y[j])]); for (let d = dip > 58 ? -86 : -42; d <= (dip > 58 ? 0 : 42); d += 6) pts.push([mid + d, low], [mid + d, low - h]); pts.push(...rows);
    g.font = font(ph ? 13 : 16, 600); const out = js.map(j => { const x = X(C.x[j]), y = Y(C.y[j]), a = `born in ${B0 + j}:`, b = C.y[j].toFixed(2); let best = [j, [`${a} ${b}`], 6, ph ? -10 : -16], near = 1e9, W = 0, D = 0;
      for (const said of ctx.box.w < 290 ? [[`${a} ${b}`], [`${B0 + j}: ${b}`]] : ph ? [[`${a} ${b}`]] : [[`${a} ${b}`], [a, b]]) { const w = Math.max(...said.map(s => g.measureText(s).width)), deep = (said.length - 1) * lead, less = deep || said[0][0] !== 'b' ? 8 : 0;
        for (let dy = -70; dy <= 70; dy += 2) for (let dx = -w - m - 5; dx <= m + 5; dx += 2) { const l = x + dx, t = y + dy - h, r = l + w, u = y + dy + deep, nx = clamp(x, l, r), ny = clamp(y, t, u); let far = Math.hypot(nx - x, ny - y) + (dx < 0 ? 2 : 0) + less; if (far >= near || l < x0 || r > q.r + 6 || t < q.y - 8 || u > q.b - 4 || pts.some(([e, f]) => e > l - m && e < r + m && f > t - m && f < u + m)) continue;
          if (rows.some(([e, f]) => { const k = ((e - x) * (nx - x) + (f - y) * (ny - y)) / (far * far); return k > 0.15 && k < 1 && Math.hypot(x + k * (nx - x) - e, y + k * (ny - y) - f) < 2; })) far += 16; if (far < near) { near = far; best = [j, said, dx, dy]; W = w; D = deep; } } }
      for (let d = 0; d <= W; d += 6) for (let e = -h; e <= D; e += 6) pts.push([x + best[2] + d, y + best[3] + e]); return best; });
    stands.set(C.id, out); return out;
  }

  /** one country: the rate as a line, the generations as dots. C holds what is known, D the values drawn at the moment */
  function chart(g, C, D, q, { k = 1, ans = 1, small = false, title = 0, side = 0, words = 1 } = {}) {
    if (k <= 0.01) return; const S = place(q), ph = L.ph, sz = ph ? 12.5 : 14, bold = { size: ph ? 13 : 16, weight: 600, color: theme.ink, halo: theme.ground }; g.save(); g.globalAlpha *= k;
    for (const t of small && ph ? [1, 2, 3] : [1, 1.5, 2, 2.5, 3]) { if (t < lo() || t > hi()) continue; line(g, q.x, S.y(t), q.r, S.y(t), theme.rule, 1); if (!side || L.k) text(g, t.toFixed(1), q.x - 8, S.y(t) + 5, { size: sz, color: theme.ink2, align: 'right'}); }
    let dip = 10; if (small) for (let i = 10; i < C.nP; i++) if (C.tfr[i] < C.tfr[dip]) dip = i; if (C.id === 'ESP') dip = 38;
    const said = S.y(C.tfr[dip]) + (L.k ? 18 : 26), wide = ph ? 50 : 58, taken = t => small && said > q.b + sz * 0.3 + 3 && Math.abs(S.x(t) + (t === 1960 ? 14 : 0) - S.x(Y0 + dip) + (dip > 58 ? wide - 13 : 0)) < wide; // in a low picture the words under the lowest point reach down to the years and take the place of one
    for (const t of small ? [1960, 1980, 2000, 2020] : [1960, 1970, 1980, 1990, 2000, 2010, 2020]) if ((!ph || t % 20 === 0) && !taken(t)) text(g, String(t), S.x(t), q.b + sz + 6, { size: sz, color: theme.ink2, align: t === 1960 ? 'left' : 'center', alpha: side ? words : 1 });
    curve(g, C.nP, i => [S.x(Y0 + i), S.y(D.tfr[i])], theme.ink, ph ? 2.2 : small ? 2.6 : 3);
    for (let j = C.from; j < C.nC; j++) { const e = ease.inOut(clamp(ans * 1.8 - ((j - C.from) / NB) * 0.8)); if (ans <= 0) break; dot(g, S.x(D.x[j]), S.y(lerp(at(D.tfr, D.x[j]), D.y[j], e)), (ph ? 3.4 : small ? 4.6 : 6.5) * clamp(ans * 6), theme.age(D.a[j])); }
    // what the picture says in numbers
    const say = (X, Y, s, o = {}) => text(g, s, X, Y, { ...bold, ...o }), tip = (y, s, dx, dy, o) => { const X = S.x(y), Y = S.y(D.tfr[y - Y0]); dot(g, X, Y, ph ? 3.5 : 5, theme.ink, theme.ground, 2); say(X + dx, Y + dy, s, o); };
    if (small && words > 0.01) {
      g.save(); g.globalAlpha *= words; const b = Math.max(C.from, 15), e = C.id === 'CZE' ? 35 : C.nC - 1, f = smooth(ans * 2 - 1), low = C.y[e] < 1.75;
      tip(Y0 + dip, `${C.tfr[dip].toFixed(2)} in ${Y0 + dip}`, dip > 58 ? -6 : 0, L.k ? 18 : 26, { align: dip > 58 ? 'right' : 'center' });
      if (f > 0) for (const [j, said, dx, dy] of stand(g, C, low ? [e, b] : [e], side, dip)) said.forEach((s, n) => say(S.x(D.x[j]) + dx, S.y(D.y[j]) + dy + n * (ph ? 15 : 18), s, { alpha: f }));
      g.restore();
    }
    if (title > 0.01) { const T1 = ph ? 21 : L.k ? 26 : Math.min(34, (q.r - q.x + 10) / 9.3), name = NOTE[C.id] || C.name; g.font = font(T1, 900, 'display'); text(g, name, q.x, q.y - (ph ? 14 : 20), { size: T1 * Math.min(1, (q.r - q.x + 26) / g.measureText(name).width), weight: 900, face: 'display', color: theme.ink, alpha: title }); text(g, NOTE[C.id] ? C.name : 'children per woman', q.x + 1, q.y - (ph ? 14 : 20) - T1 * 1.12, { size: ph ? 13 : 16, weight: 600, color: theme.ink2, alpha: title }); }
    g.restore();
  }
  function sweden(g, k) {
    if (k <= 0.01) return; const S = place(full), ph = L.ph, W = { size: ph ? 13 : 16, weight: 600, color: theme.ink, halo: theme.ground }; g.save(); g.globalAlpha *= k;
    const spot = (y, s, dx, dy, align) => { const X = S.x(y), Y = S.y(at(SWE.tfr, y)); dot(g, X, Y, ph ? 3.6 : 5, theme.ink, theme.ground, 2); text(g, s, X + dx, Y + dy, { ...W, align }); };
    const under = S.y(SWE.tfr[4]) < full.y + (ph ? 20 : 25); // on a low stage the headline of two lines ends right above this point
    spot(1964, '2.48 in 1964', ph && !under ? 6 : 10, under ? (ph ? 4 : 5) : ph ? -7 : -10, 'left'); spot(1999, '1.51 in 1999', 0, ph ? 18 : 28, 'center'); spot(1990, '2.14 in 1990', 0, ph ? Math.min(-8, S.y(SWE.y[20]) - S.y(at(SWE.tfr, 1990)) - 26) : -13, 'center'); spot(2024, '1.43 in 2024', ph ? 2 : 0, ph ? 18 : 28, 'right');
    text(g, ph ? 'rate of the year' : 'the rate of each year', S.x(ph ? 2011.3 : 2012.5), S.y(L.beside ? 1.5 : 1.6), { ...W, weight: 500, color: theme.ink2, align: 'center' });
    if (v.guess > 0.01) {
      const m = 1.87, f = v.guess; curve(g, 46, i => [S.x(Y0 + i), S.y(m + v.swing * (SWE.tfr[i] - m))], theme.accent, ph ? 2.6 : 3.4, { alpha: lerp(1, 0.45, v.ans) * f });
      const yl = S.y(m + v.swing * (at(SWE.tfr, 1982) - m)); text(g, 'your line', S.x(1983), yl + (ph ? 17 : 24), { ...W, color: theme.accent, align: 'center', alpha: f * lerp(1, 0.7, v.ans) });
    }
    const f = smooth(v.ans * 2.5 - 1.5); if (f > 0) {
      const e = NB - 1, X = j => S.x(SWE.x[j]), Y = j => S.y(SWE.y[j]);
      const few = L.k || Y(20) - S.y(at(SWE.tfr, 1990)) < 20; // in a low window the long words would reach into those of 1990
      const name = few ? 'the generations' : 'children of each generation', l = S.x(1967.9), r = S.x(1989.5); g.font = font(W.size, 700); const w = g.measureText(name).width; // the words stand between the fall and the next rise of the rate
      text(g, name, Math.max(X(few ? 14 : 15), Math.min(l + 6 + w / 2, (l + r) / 2)), Y(20) - (ph ? 11 : 18), { ...W, size: Math.max(12.5, W.size * Math.min(1, (r - l - 7) / w)), weight: 700, align: 'center', alpha: f });
      const y40 = ph ? S.y(at(SWE.tfr, 1973)) + 14 : Y(5) + 46; line(g, X(5), Y(5) + (ph ? 5 : 9), X(5), y40 - (ph ? 12 : 15), theme.a('ink', f), 1.5); // which of the forty dots
      if (ph) ['born in', '1940'].forEach((s, i) => text(g, s, X(5), y40 + 15 * i, { ...W, align: 'center', alpha: f })); else text(g, 'born in 1940', X(5) + 14, y40, { ...W, align: 'right', alpha: f });
      let y74 = Y(e); for (let j = e; X(j) > X(e) - (ph ? 44 : 52); j--) y74 = Math.min(y74, Y(j)); text(g, 'born in 1974', X(e), y74 - (ph ? 8 : 13), { ...W, align: 'center', alpha: f }); // the row rises to the left, under the words
    }
    g.restore();
  }

  // ---------------------------------------------------------------- controls
  const how = p => (p >= 97 ? 'all of it' : p <= 2 ? 'none of it' : `${Math.round(p)}% of it`);
  ui.range(ctx.controls('.guess'), { label: 'How much was in the families', min: 0, max: 100, step: 1, value: 100, format: how, on: p => { v.set({ swing: p / 100 }); st.guessed = true; } });
  const list = Object.values(REAL).filter(c => c.id !== 'ESP').sort((a, b) => a.name.localeCompare(b.name));
  ui.select(ctx.controls('.other'), { label: 'In place of Czechia', options: list.map(c => [c.id, c.name]), value: 'CZE', on: id => { st.other = id; show(REAL[id], 900); describe(); } });
  const play = ctx.controls('.play'), weeks = n => (n === 0 ? 'no longer' : `${Math.abs(n)} week${Math.abs(n) === 1 ? '' : 's'} ${n > 0 ? 'longer' : 'less'}`);
  const later = ui.range(play, { label: 'Each generation waits', min: -10, max: 26, step: 1, value: 7, format: weeks, on: () => pull() });
  const fewer = ui.range(play, { label: 'Children per woman', min: 1.2, max: 2, step: 0.1, value: 2, format: n => n.toFixed(1), on: () => pull() });
  const year = ui.range(play, { label: 'Paper of year', min: 1, max: 56, step: 1, value: CUT + 1, on: y => { v.set({ cut: y - 1 }); result(); } });
  function pull(dur = 260) { v.to({ s: later.value / WEEKS, q: fewer.value }, { dur, ease: 'out' }); result(); }
  const won = () => (ctx.step === LAST && M.news(v.cut) === 'Births at record low: 1.5' ? (v.target('q') === 2 ? 'Later: still two children each' : later.value === 0 ? 'Fewer: 1.5 children each' : '') : '');
  function result() {
    const n = later.value, q = fewer.value, r = q / (1 + n / WEEKS), gone = Math.round(50 * (2 - q) + (5 * SPAN * n) / WEEKS), c = v.target('cut'); M.set(n / WEEKS, q);
    // before and after the low the paper counts the children of other women than the sliders change
    const born = M.births.filter((b, j) => M.keep[j] && M.t[j] >= c && M.t[j] < c + BIN), k = c < M.from || c > M.till ? born.filter(b => b.w < C0 || b.w > C0 + SPAN).length / born.length : 0;
    const others = k ? `${k === 1 ? 'The' : k < 0.5 ? 'Some' : 'Most'} mothers of year ${Math.round(c + 1)} were born ${c > M.till ? 'later' : 'earlier'}, and they have two children each.` : '';
    ctx.out('result', n === 0 && q === 2 ? 'Nobody waits, every woman has two children, and there is nothing to report.'
      : n < 0 && q === 2 ? `Every woman still has two children, only sooner. In the paper that is a baby boom. In the United States in 1947 the rates added up to 1.3 first children per woman, on paper.`
      : q === 2 ? `The rate falls to ${r.toFixed(2)}, and every woman still has two children. The paper cannot see that. ${gone} births never come.`
      : n === 0 ? `The rate falls to ${r.toFixed(2)}, and this time it is true: that is how many children these women have. ${others || 'The headline is the same.'}`
      : `The rate ${M.calm ? 'stays at' : M.dip ? 'falls to' : 'rises to'} ${r.toFixed(2)}, the women end up with ${q.toFixed(1)}. ${others || (n > 0 ? 'Part of the low is waiting, part is smaller families.' : 'Early births hide how much smaller the families are.')}`);
  }
  result();
  function show(C, dur) { st.left = C; rate.to(C.tfr, { dur }); gx.to(C.x, { dur }); gy.to(C.y, { dur }); ga.to(C.a, { dur }); stands.clear(); st.bot = Math.min(0.9, Math.min(...C.tfr) - 0.12); st.cap = Math.max(3.05, Math.max(...C.tfr) + 0.05); v.to({ bot: st.bot, cap: st.cap }, { dur }); }

  // ---------------------------------------------------------------- pointer
  let touched = -1;
  const inModel = () => v.target('real') < 0.5, inside = p => p.x > L.X0 && p.x < L.r && p.y > L.top && p.y < L.base;
  ctx.onPointer({
    move(p) {
      st.hover = -1; if (!inModel()) { probe(p); return; } const near = v.target('cutA') > 0 && Math.abs(p.x - x(v.cut + 1)) < L.p + 12 && inside(p); ctx.cursor(near ? 'ew-resize' : '');
      if (near || p.touch || !inside(p) || p.y > L.low || ctx.step === 2) { ctx.tip.hide(); return; }
      const w = (p.x - L.X0) / L.p - (L.a0 + (L.low - p.y) / L.p), i = Math.round((w + 45) * PER - 0.5), m = M.women[i]; if (!m || v.sweep < T) return ctx.tip.hide(); st.hover = i;
      const a = M.births.flatMap((b, j) => (b.i === i && M.keep[j] ? [Math.floor(M.t[j] - b.w)] : [])); ctx.tip.show(p.x, p.y - 8, a.length > 1 ? `Two children, at ${a[0]} and ${a[1]}` : a.length ? `One child, at ${a[0]}` : 'No children');
    },
    leave() { if (ctx.now === touched) return; st.hover = -1; ctx.cursor(''); ctx.tip.hide(); }, // a finger leaves right after its tap
    grab(p) { if (!inModel() || v.target('cutA') < 1 || !inside(p) || Math.abs(p.x - x(v.cut + 1)) > L.p + (p.touch ? 18 : 12)) return false; ctx.tip.hide(); return true; },
    drag(p) { const c = clamp((p.x - L.X0) / L.p - 1, 0, T - BIN); v.set({ cut: c }); if (ctx.step === LAST) { year.set(Math.round(c + 1)); result(); } },
    tap(p) { if (!inModel()) { probe(p); touched = ctx.now; } },
  });
  function probe(p) {
    const two = v.target('duo') > 0.5, qs = two ? halves : [full], n = qs.findIndex(q => p.x > q.x - 10 && p.x < q.r + 10 && p.y > q.y - 20 && p.y < q.b + 10); if (n < 0) return ctx.tip.hide();
    const C = n ? ESP : two ? st.left : SWE, S = place(qs[n]), y = Math.round(S.x.invert(p.x)), i = clamp(y - Y0, 0, C.nP - 1); let j = -1; if (v.target('ans') > 0.5) for (let m = C.from; m < C.nC; m++) if (Math.abs(C.x[m] - y) < 1.2 && (j < 0 || Math.abs(C.x[m] - y) < Math.abs(C.x[j] - y))) j = m;
    ctx.tip.show(S.x(Y0 + i), S.y(Math.max(C.tfr[i], j < 0 ? 0 : C.y[j])) - 6, `<b>${C.name}, ${Y0 + i}</b><br>rate of the year: ${C.tfr[i].toFixed(2)}${j < 0 ? '' : `<br>women born in ${B0 + j}: ${C.y[j].toFixed(2)}`}`);
  }

  function describe() {
    const i = ctx.step; ctx.describe(i === 0 ? 'An invented country: each woman is a line rising with her age, each birth a dot on it. Below, the births are stacked in columns, two years to a column. All columns are ten births high.'
      : i === 2 ? 'The births of year 23 light up twice: along the lives, where five women have ten children, and in the column of that year, where eight births stand for five women, 1.6 each.'
      : i === 3 ? 'The same country in year 47. The columns are ten births high again, 25% more than in year 23, and the headline reports a baby boom. The 25 births that never came stay missing.'
      : i < 4 ? 'The same women, but for twenty years of birth each generation has its children 13 weeks later than the one before. The columns sink from ten births to eight and fill up again; a bracket marks 25 births that never came. Along the lives every woman still has two children.'
      : i === 4 ? 'Total fertility rate of Sweden, 1960 to 2024: 2.48 in 1964, 1.60 in 1978, 2.14 in 1990, 1.51 in 1999, 1.43 in 2024. The reader’s guess for the generations lies over it.'
      : i === 5 ? 'Sweden: the yearly rate goes up and down between 2.5 and 1.4, while the children per woman of each generation born 1940 to 1974 form a flat line close to 2.'
      : i === 6 ? `Two charts. ${st.left.name}: rate of the year and children of each generation. Spain: both lines fall, the rate to 1.12, the generations from 2.15 to 1.40.` : 'The invented country again, with two sliders for twenty generations: how much later each has its children, and how many. A newspaper headline follows the yearly rate.');
  }
  ctx.numbers(() => { const C = REAL[st.other], f = (a, i, n, from = 0) => (i >= from && i < n ? a[i].toFixed(2) : ''); return { caption: 'Children per woman: the rate of each calendar year, and the children that women born in that year ended up with', head: ['Year', 'Sweden, rate', 'Sweden, born then', `${C.name}, rate`, `${C.name}, born then`, 'Spain, rate', 'Spain, born then'],
    rows: Array.from({ length: 90 }, (_, k) => [B0 + k, ...[SWE, C, ESP].flatMap(c => [f(c.tfr, B0 + k - Y0, c.nP), f(c.y, k, c.nC, c.from)])]) }; });

  return {
    resize: layout,
    step(i, prev) {
      ctx.tip.hide(); const model = i < 4 || i === LAST, near = Math.abs(i - prev) === 1 && prev >= 0;
      if (i === 0 && prev < 0) { v.set({ sweep: 0 }); v.to({ sweep: T + 7 }, { dur: 6400, ease: 'linear' }); } else if (v.sweep < T + 7) v.to({ sweep: T + 7.001 }, { dur: 500, ease: 'out' }); // also for a reader who opens the page in a later step
      const go = i === 3; if (model) v.to({ cut: go ? 46 : CUT }, { dur: go ? 6000 : 900, ease: go ? 'linear' : 'inOut', delay: go ? 300 : 0 });
      if (i === LAST) { year.set(CUT + 1); pull(near ? 1200 : 900); } else v.to({ s: i === 0 ? 0 : 0.25, q: 2 }, { dur: i === 1 ? 3200 : 900, delay: i === 1 ? 300 : 0 });
      v.to({ tag: i === 0 ? 1 : 0, cutA: model && i > 0 ? 1 : 0, ex: i === 1 ? 1 : 0, brk: model && i > 0 ? 1 : 0, dim: i === 2 ? 1 : 0 }, { dur: 600 });
      v.to({ year: i === 2 ? 1 : 0 }, { dur: i === 2 ? 1500 : 500, delay: i === 2 ? 500 : 0, ease: 'linear' }); v.to({ life: i === 2 ? 1 : 0 }, { dur: i === 2 ? 1500 : 500, delay: i === 2 ? 2300 : 0, ease: 'linear' });
      v.to({ real: model ? 0 : 1 }, { dur: 1600 }); v.to({ mark: i === 4 || i === 5 ? 1 : 0 }, { dur: 300, delay: i === 4 ? 1500 : 0 }); v.to({ guess: i === 4 || (i === 5 && st.guessed) ? 1 : 0 }, { dur: 500, delay: i === 4 ? 1500 : 0 });
      v.to({ ans: i === 5 || i === 6 ? 1 : 0 }, { dur: i === 5 ? 2200 : 500, delay: i === 5 ? 200 : 0, ease: 'linear' }); v.to({ strike: i === 5 || i === 6 ? 1 : 0 }, { dur: model ? 0 : 800, delay: i === 5 ? 1900 : 0 });
      v.to({ duo: i === 6 ? 1 : 0 }, { dur: 1500 }); if (!model) show(i === 6 ? REAL[st.other] : SWE, 1500); describe();
    },
    frame(dt) {
      const g = ctx.g, i = ctx.step; g.clearRect(0, 0, ctx.W, ctx.H); M.set(v.s, v.q);
      const model = 1 - v.real, k = smooth(model * 2 - 1); let busy = false;
      if (model > 0.001) busy = invented(g, k, dt);
      if (v.real > 0.001) {
        const D = { tfr: rate.v, x: gx.v, y: gy.v, a: ga.v }, d = smooth(v.duo), kr = smooth(v.real * 2.2 - 1.2), words = smooth(d * 8 - 7), own = i === 4 || i === 5 ? 0 : words; // the words come when the two charts stand, and go before they slide over each other
        if (v.real < 1) curve(g, 90, n => top(n / 89, smooth(v.real)), theme.ink, L.ph ? 2.2 : 3, { alpha: smooth(v.real * 3) * (1 - kr) });
        if (d > 0.01) { const mixed = (a, b) => a.map((q, n) => lerp(q, b[n], d)); chart(g, ESP, { tfr: mixed(SWE.tfr, ESP.tfr), x: mixed(SWE.x, ESP.x), y: mixed(SWE.y, ESP.y), a: mixed(SWE.a, ESP.a) }, rect(full, halves[1], d), { k: kr * smooth(d * 2), small: d > 0.6, title: words, side: 1, words }); }
        chart(g, st.left, D, rect(full, halves[0], d), { k: kr, ans: v.ans, small: d > 0.6, title: own, words: own }); sweden(g, v.mark * kr * smooth(1 - 3 * d));
      }
      // the paper
      const real = v.target('real') > 0.5, gone = clamp(v.duo * 3), out = clamp(1 - gone); paper.style.opacity = out; paper.style.visibility = out ? '' : 'hidden'; old.style.setProperty('--struck', v.strike * 100 + '%'); old.style.color = mix(theme.ink, theme.ink3, v.strike);
      const sweeping = v.sweep < T && i === 0, said = won(); date.textContent = real ? 'Sweden, 1999' : `An invented country${(i === 0 && !sweeping) || (said && L.slim) ? '' : `, year ${Math.round(sweeping ? v.sweep : v.cut + 1)}`}`;
      print(old, real ? 'Births at record low' : M.news(i === 0 ? 0 : v.cut)); const answer = i === 5 || i === 6 ? 'Swedish women have their children later' : ''; print(fresh, answer, 2600); print(reply, said);
      return press() || busy;
    },
  };
}
