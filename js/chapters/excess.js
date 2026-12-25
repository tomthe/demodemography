// More deaths than expected: the deaths are counted and never move, the line they are measured against is a decision.
// All pictures are one strip of weeks. Wound up it is a clock (one turn a year, zero deaths in the centre), unrolled it is a curve, and `place` below knows every state between.
// The excess is the cream area above the expected line. Four published ways to draw that line: average, trend, ageing, ageing and progress (see the maths block).

import { clamp, lerp, ease, fmt, mix, font, text, block, wrap, line, dot, curve, ageStrip, data } from '../kit/index.js';

const DAY = 864e5, START = Date.UTC(2010, 0, 4), I0 = 260, Y0 = 2015, Y1 = 2026, I2020 = 521, NE = 418;   // week I0 = 2015-W01; expected lines run over the NE weeks to the end of 2022
const BASE = [2015, 2016, 2017, 2018, 2019], BANDS = [101, 95, 90, 85, 80, 75, 70, 65, 60, 50, 40, 25];
const TEAMS = [['De Nicola and others', 29716], ['Levitt and others', 54740], ['Karlinsky and Kobak', 88446], ['The Economist', 113242], ['World Health Organization', 122000, 195000], ['Health Metrics institute, Seattle', 203000]];
const RULERS = [['average', 'expected if every year were', 'the average of 2015 to 2019'], ['trend', 'expected if the trend', 'of those years went on'], ['ageing', 'expected if people aged', 'and risks stood still'], ['progress', 'expected if people aged', 'and risks went on falling']];
const FEW = ['ESP', 'ITA', 'GBR', 'BEL', 'FRA', 'SWE', 'DEU', 'POL', 'BGR', 'ROU', 'PRT', 'DNK'];         // phone: a dozen clocks, a low phone: the first eight
const HEAT = ['DEU', 'BEL', 'FRA'], FLU = [8, 16];
const BACK = 3, SAME = 4, GREW = 5, TEAM = 6, CLOCK = 7;                                                   // the steps: the weeks run in, average and trend, ageing and progress, published answers, thirty-two clocks
const NEXT = { [SAME]: [0, 4100], [GREW]: [0, 0, 900, 7000] };                                           // when a ruler takes over from the one before, ms after the step begins
const FALLS = ['average', 'trend', 'progress', 'ageing'], BY = ['by the average of 2015 to 2019', 'by the trend of those years', 'by ageing and progress', 'by ageing alone', 'by your line'], BEAT = b => 900 + 1050 * b;   // the line above bends, 600 ms later its answer falls on the scale

const iso = i => { const t = new Date(START + (7 * i + 3) * DAY), y = t.getUTCFullYear(); return [y, 1 + Math.floor((t - Date.UTC(y, 0, 1)) / DAY / 7)]; };
const day = (i, plus = 0, year = true) => new Date(START + (7 * i + plus) * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: year ? 'numeric' : undefined, timeZone: 'UTC' });
const round = v => { const a = Math.abs(v), r = a < 1000 ? Math.round(a / 10) * 10 : a < 10000 ? Math.round(a / 100) * 100 : Math.round(a / 1000) * 1000; return (v < 0 && r ? '−' : '') + fmt.int(r); };
const plus = v => (v > 0 && round(v) !== '0' ? '+' : '') + round(v);
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;

/** The deaths of one country from 2015 on, week by week, and what its last five calm years say about the next three. */
function weeks(W, id) {
  const e = W.countries.find(c => c.id === id), at = i => e.deaths[i - e.first] ?? NaN, last = e.first + e.deaths.length;
  const wk = []; for (let i = I0; i < last; i++) { const [y, w] = iso(i); wk.push({ i, y, w, d: at(i) }); }
  const n = {}; for (const k of wk) n[k.y] = Math.max(n[k.y] || 0, k.w);
  for (const k of wk) k.u = k.y + (k.w - 0.5) / Math.max(52, n[k.y]);
  const by = {}; for (const k of wk) if (BASE.includes(k.y)) (by[k.w] ||= []).push([k.y, k.d]);
  const a = []; for (let w = 1; w <= 52; w++) a[w] = mean(by[w].map(p => p[1])); a[53] = (a[52] + a[1]) / 2;
  let xy = 0, xx = 0; for (let w = 1; w <= 52; w++) for (const [y, d] of by[w]) { xy += (y - 2017) * (d - a[w]); xx += (y - 2017) ** 2; }
  return { id, wk, a, by, slope: xy / xx, M: mean(a.slice(1, 53)), max: Math.max(...wk.map(k => k.d || 0)) };
}
/** What only the age pyramid can say: R(y), the deaths that ageing alone would bring; g, the yearly change of the death rates 2010 to 2019; and the ages of those who died. */
function ages(c) {
  const S = ['f', 'm'], X = [...Array(101).keys()], add = (y, r) => S.reduce((t, s, k) => { const P = c.pop(y, s), m = r(s, k); for (const x of X) t += P[x] * m[x]; return t; }, 0);
  const m = S.map(s => { const r = BASE.map(y => c.mx(y, s)); return X.map(x => mean(r.map(q => q[x]))); }), ref = mean(BASE.map(y => add(y, (s, k) => m[k])));
  const R = {}; for (let y = 2010; y <= 2022; y++) R[y] = add(y, (s, k) => m[k]) / ref;
  const pts = []; for (let y = 2010; y <= 2019; y++) pts.push([y - 2014.5, Math.log(BASE.reduce((t, b) => t + add(b, s => c.mx(y, s)), 0))]);
  const g = pts.reduce((t, p) => t + p[0] * p[1], 0) / pts.reduce((t, p) => t + p[0] ** 2, 0);
  const share = {}; for (let y = Y0; y <= 2023; y++) { const q = new Float64Array(101); for (const s of S) { const P = c.pop(y, s), r = c.mx(y, s); for (const x of X) q[x] += P[x] * r[x]; } const all = q.reduce((t, v) => t + v, 0); share[y] = BANDS.map(b => { let t = 0; for (let x = 0; x < b; x++) t += q[x]; return t / all; }); }
  return { R, g, share };
}
/** expected deaths of a week by a ruler; `progress` can be another speed than the country's own */
const expect = (C, k, rule, speed = -C.g) => rule === 'trend' ? C.a[k.w] + C.slope * (k.y - 2017) : C.a[k.w] * (rule === 'average' ? 1 : C.R[k.y]) * (rule === 'progress' ? Math.exp(-speed * (k.y - 2017)) : 1);

export default async function (ctx) {
  const { theme, ui } = ctx, W = await data.load('weekly'), names = {};
  const [list, pack] = await Promise.all([data.countries(), data.country('DEU')]);
  for (const c of list) names[c.id] = c.name;
  const DE = Object.assign(weeks(W, 'DEU'), ages(pack)), ALL = {}; let C = DE;
  const LAST = ctx.steps.length - 1, two = [I2020 - I0, I2020 - I0 + 105], three = [two[0], NE];
  const v = ctx.values({ pen: 0, one: 0, k: 0, small: 0, u0: Y0, u1: 2020, lo: 0, hi: 30000, top: 0, foot: 1, paper: 0, run: 0, exp: 0, rows: 0, cal: 0, grid: 0, posts: 0 });
  const E = ctx.series(NE), yA = ctx.series(Y1 - Y0 + 1), S = { from: two[0], to: two[1], mine: null, upto: -1, green: false, anchor: 2018, ruler: -1, live: false, beat: 4, tt: 1e9, age: false, speed: 0 };
  E.set(line4('average')); yA.set(yA.v.map((_, j) => +(j < 5)));

  function line4(rule, speed) { const r = []; for (let j = 0; j < NE; j++) r.push(expect(C, C.wk[j], rule, speed)); return r; }
  const own = () => { const r = line4('average'); if (S.mine) for (let j = 0; j < 105; j++) r[two[0] + j] = S.mine[j]; return r; };
  const above = (from, to, line = E.v) => { let s = 0, b = 0; for (let j = from; j < to; j++) if (C.wk[j].d >= 0) { s += C.wk[j].d - line[j]; b += line[j]; } return [s, s / b]; };
  const total = (from, to, f) => { let s = 0; for (let j = from; j < to; j++) s += f(j); return s; };

  // ---------------------------------------------------------------- numbers that text and picture share
  const five = w => mean([-2, -1, 0, 1, 2].map(d => DE.a[w + d])), MAR = five(9), SEP = five(36);
  const around = w => mean(DE.by[w].filter(p => p[0] !== 2018).map(p => p[1])), W18 = DE.wk.filter(k => k.y === 2018), fluWeeks = W18.filter(k => k.w >= FLU[0] && k.w <= FLU[1]), FLUX = fluWeeks.reduce((s, k) => s + k.d - around(k.w), 0);
  ctx.out('mar', fmt.int(Math.round(MAR / 100) * 100)); ctx.out('sep', fmt.int(Math.round(SEP / 100) * 100)); ctx.out('flu', round(FLUX));
  const mineTotal = () => above(...two, own())[0];
  function tell(x = mineTotal()) {
    const on = S.green;
    ctx.out('whose', on ? 'your line' : 'the line'); ctx.out('yours', on ? 'yours' : 'only the average of five years'); ctx.out('mine', x < 0 ? `${round(-x)} fewer deaths than expected` : `${round(x)} more deaths than expected`)
  }
  tell();

  // ---------------------------------------------------------------- geometry
  let F, ring, big, slim;                                // F: the flat chart, ring: the big clock, slim: little room beside it
  function resize() {
    const b = ctx.box, p = ctx.compact, head = p ? (ctx.phone ? 90 : 96) : 122;
    F = { x0: b.x + (p ? 34 : 50), x1: b.r, top: b.y + head, b: b.b - (p ? 22 : 34) };
    let R = Math.min(b.w / 2, b.h / 2) - (p ? 14 : 26), x = p ? (ctx.phone ? b.cx : b.cx + 60) : Math.min(b.r - R - 104, ctx.W - 167 - 0.964 * R);   // the longest note must end before the rail
    slim = !p && x - b.x < 0.707 * R + 128; if (slim) { R = Math.min(R, (ctx.W - b.x - 240) / 1.67); x = ctx.W - 110 - 0.964 * R; }   // else November would stand behind the headline: the notes get narrower, and the clock moves to the right
    ring = { x, y: b.cy, R, s: R / 28000 }; big = ctx.phone ? 30 : p ? 42 : Math.min(62, b.w * 0.07); cells(); if (ctx.step === TEAM) v.set({ foot: FOOT() });
  }
  const X = u => lerp(F.x0, F.x1, (u - v.u0) / (v.u1 - v.u0)), floor = () => lerp(F.top, F.b, v.foot), Y = d => lerp(floor(), F.top, (d - v.lo) / (v.hi - v.lo));
  /** where a week lands: u = calendar time in years, d = deaths. k = 0 wound up, k = 1 flat; between them the strip is a spring that opens */
  function placer() {
    const k = v.k, foot = floor(), px = (F.x1 - F.x0) / (v.u1 - v.u0), per = (foot - F.top) / (v.hi - v.lo);
    if (k > 0.9995) return (u, d) => [F.x0 + (u - v.u0) * px, foot - (Math.max(d, v.lo) - v.lo) * per];
    const c = v.small > 0 ? cell('DEU') : null, s = v.small, cx = lerp(ring.x, c ? c.x : ring.x, s), cy = lerp(ring.y, c ? c.y : ring.y, s), sc = lerp(ring.s, c ? c.r / DE.M : 0, s);
    const turn = 2 * Math.PI * (1 - k), rho = (px * k * k) / turn, ox = lerp(cx, X(S.anchor), k), oy = lerp(cy, foot, k) + rho, lo = v.lo * k;
    return (u, d) => { const a = (u - S.anchor) * turn, r = rho + Math.max(0, d - lo) * lerp(sc, per, k); return [ox + r * Math.sin(a), oy - r * Math.cos(a)]; };
  }
  const deaths = u => { const n = C.wk.length; let j = clamp(Math.floor((u - Y0) * 52.2) - 1, 0, n - 1); while (j < n - 1 && C.wk[j + 1].u <= u) j++; while (j > 0 && C.wk[j].u > u) j--; const p = C.wk[j], q = C.wk[Math.min(n - 1, j + 1)]; return p === q ? p.d : lerp(p.d, q.d, clamp((u - p.u) / (q.u - p.u))); };
  const shown = () => C.wk[Math.min(C.wk.length, two[0] + Math.floor(v.run)) - 1].u;                      // the real weeks are known up to here

  // ---------------------------------------------------------------- the strip
  /** one year, or a part of it, as nested bands of the ages at death: the oldest outside */
  function flesh(g, P, y, ua, ub, alpha) {
    ub = Math.min(ub, y + 1, y >= 2020 ? shown() : y + 1); ua = Math.max(ua, y); if (ub <= ua || alpha < 0.01) return;
    const us = [ua], q = C.share[Math.min(y, 2023)]; for (const k of C.wk) if (k.u > ua && k.u < ub) us.push(k.u); us.push(ub);
    const ds = us.map(u => (y === 2019 && u > 2019.99 ? C.wk[I2020 - I0 - 1].d : deaths(u))), base = v.lo * v.k;
    g.globalAlpha = alpha;
    for (let b = 0; b < BANDS.length; b++) {
      if (b && q[b] * v.hi < base) break; g.beginPath();
      us.forEach((u, i) => { const p = P(u, ds[i] * q[b]); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); });
      if (v.k < 0.9995) for (let i = us.length - 1; i >= 0; i--) { const p = P(us[i], 0); g.lineTo(p[0], p[1]); } else { const y0 = floor(); g.lineTo(P(ub, 0)[0], y0); g.lineTo(P(ua, 0)[0], y0); }
      g.closePath(); g.fillStyle = tint[b]; g.fill();
    }
    g.globalAlpha = 1;
  }
  const tint = BANDS.map((b, i) => mix(theme.ground, theme.age((Math.min(b, 100) + (BANDS[i + 1] ?? 0)) / 2), 0.62));
  /** the space between counted and expected: cream where more people died, a faint veil where fewer did */
  function between(g, at, n, up, down) {
    const paths = [new Path2D(), new Path2D()], quad = (p, ...c) => { p.moveTo(...c[0]); for (let i = 1; i < c.length; i++) p.lineTo(...c[i]); p.closePath(); };
    let a = at(0); for (let j = 1; j < n; j++) {
      const b = at(j); if (a && b) {
        if (a.x > 0 === b.x > 0) quad(paths[a.x > 0 ? 0 : 1], a.d, b.d, b.e, a.e);
        else { const t = a.x / (a.x - b.x), m = [lerp(a.d[0], b.d[0], t), lerp(a.d[1], b.d[1], t)]; quad(paths[a.x > 0 ? 0 : 1], a.d, m, a.e); quad(paths[b.x > 0 ? 0 : 1], m, b.d, b.e); }
      } a = b;
    }
    g.fillStyle = up; g.fill(paths[0]); if (down) { g.fillStyle = down; g.fill(paths[1]); }
  }
  function strip(g) {
    if (v.small > 0.999) return;
    const P = placer(), flat = v.k > 0.9995, wound = 1 - clamp(v.k * 4), solid = 1 - clamp((v.small - 0.72) * 4), N = C.wk.length, end = shown();
    g.save(); if (v.k > 0.85) { g.beginPath(); g.rect(F.x0 - 1, 0, F.x1 - F.x0 + 2, ctx.H); g.clip(); }
    // body
    const pen = Y0 + v.pen, tip = pen < 2020 ? pen : end, order = [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 3];                               // 2018 last: it is the one on top of the ring in the second step
    if (pen < 2020 && v.k < 0.01) { const y = Math.floor(pen); if (y > Y0) flesh(g, P, y - 1, pen - 1, y, 1); flesh(g, P, y, y, pen, 1); }
    else for (const j of v.k < 0.5 && v.one > 0.01 ? order : yA.v.keys()) flesh(g, P, Y0 + j, 0, 9999, yA.v[j] * solid);
    if (flat && v.lo > 1) { const y0 = floor(), h = (y0 - F.top) * 0.16 * clamp(v.lo / (v.hi * 0.33)), gr = g.createLinearGradient(0, y0 - h, 0, y0); gr.addColorStop(0, theme.a('ground', 0)); gr.addColorStop(1, theme.ground); g.fillStyle = gr; g.fillRect(F.x0 - 1, y0 - h, F.x1 - F.x0 + 2, h + 1); }
    // the counted weeks, year by year
    for (let j = 0; j < yA.v.length; j++) {
      const y = Y0 + j, a = solid * (wound > 0 ? (v.one > 0 && j < 5 ? lerp(lerp(1, 0.42, wound), j === 3 ? 1 : 0.22, v.one * wound) : lerp(1, 0.42, wound)) : 1) * yA.v[j]; if (a < 0.01) continue;
      const K = C.wk.filter(k => k.y === y && k.u <= tip); if (!K.length) continue;
      const next = C.wk[C.wk.indexOf(K[K.length - 1]) + 1], join = next && next.u <= tip && next.y > y;
      curve(g, K.length + (join ? 1 : 0), i => (i < K.length ? P(K[i].u, K[i].d) : P(next.u, next.d)), theme.ink, flat ? (ctx.phone ? 1.4 : 1.8) : 1.6, { alpha: a });
    }
    // the winter of 2018 against the four years around it
    if (v.one > 0.01 && v.k < 0.5) {
      const a = v.one * wound; g.globalAlpha = a; between(g, j => { const k = fluWeeks[j], e = around(k.w); return { d: P(k.u, k.d), e: P(k.u, e), x: k.d - e }; }, Math.max(1, Math.ceil(v.one * fluWeeks.length)), theme.ink);
      curve(g, 53, i => { const k = W18[i % 52]; return P(k.u + (i > 51 ? 1 : 0), around(k.w)); }, theme.accent, 2.5); g.globalAlpha = 1;
    }
    // excess and expected line
    const to = Math.min(S.to, N, two[0] + Math.floor(v.run));
    if (v.exp > 0.01) {
      g.globalAlpha = v.exp * solid; if (to > S.from) between(g, j => { const k = C.wk[S.from + j], e = E.v[S.from + j]; return k.d >= 0 ? { d: P(k.u, k.d), e: P(k.u, e), x: k.d - e } : null; }, to - S.from, theme.ink, theme.a('accent', 0.3)); g.globalAlpha = 1;
      const four = ctx.step === SAME || ctx.step === GREW, [a, b] = four || ctx.step === LAST ? [0, NE] : two, ink = S.green && (ctx.step === BACK || (ctx.step === TEAM && S.beat > 3)) ? theme.you : theme.accent;
      if ((four && S.ruler > 0) || (ctx.step === TEAM && S.beat > 0 && S.beat < 4)) curve(g, b, i => P(C.wk[i].u, DE.a[C.wk[i].w]), theme.accent, 1.2, { alpha: 0.6 });       // where the first ruler lay
      curve(g, b - a, i => P(C.wk[a + i].u, E.v[a + i]), theme.ground, 5.5, { alpha: v.exp * solid * 0.7 }); curve(g, b - a, i => P(C.wk[a + i].u, E.v[a + i]), ink, ctx.phone ? 2 : 2.6, { alpha: v.exp * solid });
    }
    g.restore();
    if (v.k < 0.01 && pen < 2020 && v.pen > 0) { const p = P(pen, deaths(pen)); dot(g, ...p, 6, theme.ink, theme.ground, 2); }
    if (flat && ctx.step === BACK && v.run > 0 && v.run < 105) { const p = P(end, deaths(end)); dot(g, ...p, 5, theme.ink, theme.ground, 2); }
    return P;
  }

  // ---------------------------------------------------------------- dials, axes, labels
  const T = (g, s, x, y, o) => text(g, s, x, y, { color: theme.ink, ...o });
  function dial(g) {
    const a = (1 - clamp(v.k * 5)) * (1 - clamp(v.small * 5)); if (a < 0.01) return; g.save(); g.globalAlpha = a;
    const { x, y, R, s } = ring;
    for (const d of [10000, 20000]) { g.beginPath(); g.arc(x, y, d * s, 0, 7); g.strokeStyle = theme.a('ink', 0.28); g.lineWidth = 1; g.stroke(); }
    line(g, x, y, x, y - R, theme.a('ink', 0.4), 1);
    'January February March April May June July August September October November December'.split(' ').forEach((m, i) => { const t = ((i + 0.5) / 12) * 2 * Math.PI, sx = Math.sin(t), r = R + (ctx.compact ? 3 : 8); const mx = x + sx * r, my = y - Math.cos(t) * r + 5; if (ctx.phone && mx < ctx.box.x + 136 && my < ctx.box.y + 66) return; T(g, ctx.phone ? m[0] : m.slice(0, 3), mx, my, { size: ctx.phone ? 13 : 14, color: theme.ink3, align: 'center' }); });
    for (const d of [10000, 20000]) T(g, fmt.int(d), x, y + d * s - 6, { size: ctx.phone ? 13 : 14, color: theme.ink2, align: 'center', halo: d > 15000 ? theme.ground : undefined });
    if (!ctx.compact && v.pen > 0) ageStrip(g, ctx.box.r - 170, ctx.box.r, ctx.box.b - 26, theme, { ticks: [0, 50, 100], size: 14, format: a => (a ? a : 'age 0') });
    g.restore();
  }
  const at = (u, d) => [ring.x + ring.s * d * Math.sin(u * 2 * Math.PI), ring.y - ring.s * d * Math.cos(u * 2 * Math.PI)];
  function note(g, u, d, r, lines, a) {                                                              // a label outside the ring, on the ray of its week
    if (a < 0.01) return; const p = at(u, d), right = Math.sin(u * 6.2832) > 0, b = ctx.box, c = ctx.compact, up = ctx.phone && ctx.H < 330 ? 10 : 0, q = c ? [right ? b.r - 24 : b.x + 24, right ? b.y + 50 - up : b.b - 40] : at(u, r); g.save(); g.globalAlpha = a;   // on small stages in the corner of the stage, on a very low one higher up, clear of the F of February
    line(g, ...p, ...q, theme.ink, 1.5); dot(g, ...p, 4, theme.ink, theme.ground); const x = c ? (right ? b.r : b.x) : q[0] + (right ? 6 : -6), y = c ? (right ? b.y + 24 - up : b.b - 22) : right ? Math.min(q[1] + 5, ring.y - 0.26 * ring.R + 6 - 18 * lines.length) : q[1] + 5;   // above the name of March
    lines.forEach((s, i) => T(g, s, x, y + i * (c ? 16 : 18), { size: i ? (c ? 13 : 14) : 17, weight: i ? 500 : 700, color: i ? theme.ink2 : theme.ink, align: right !== c ? 'left' : 'right', halo: theme.ground })); g.restore();
  }
  const unit = g => { const size = ctx.phone ? 13 : 14; if (floor() - F.top > (bare() ? 120 : 200)) T(g, 'deaths a week', F.x0 + 8, F.top + size + 5, { size, color: theme.ink2, halo: theme.ground }); };
  function axes(g) {
    const a = clamp((v.k - 0.9) * 10) * v.grid; if (a < 0.01) return; g.save(); g.globalAlpha = a;
    const size = ctx.phone ? 13 : 14, foot = floor(), step = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 20000].find(s => (v.hi - v.lo) / s < (foot - F.top < 80 ? 2.5 : foot - F.top < 260 ? 4.5 : 6.5)) || 20000;
    for (let d = Math.ceil(v.lo / step) * step; d <= v.hi; d += step) { const y = Y(d); line(g, F.x0, y, F.x1, y, theme.rule, 1); T(g, fmt.int(d), F.x0 - (ctx.step === LAST ? 11 : 7), y + size * 0.35, { size, color: theme.ink2, align: 'right' }); }
    if (ctx.step !== LAST) unit(g);
    const w = (F.x1 - F.x0) / (v.u1 - v.u0), y1 = Math.ceil(v.u1 - 0.01);
    for (let y = Math.floor(v.u0); y <= y1; y++) { const x = X(y); if (x > F.x0 + 1 && x < F.x1 + 1) line(g, x, foot, x, foot + 6, theme.ink3, 1.5); const m = X(Math.min(y + 0.5, y + (v.u1 - y) / 2)); if (y < y1 && m > F.x0 + 8 && m < F.x1 && (w > size * 2.6 || (y % 2 && w * 2 > size * 2.6))) T(g, y, m, foot + size + 5, { size, color: y >= 2020 && y < 2023 ? theme.ink : theme.ink2, weight: y >= 2020 && y < 2023 ? 650 : 500, align: 'center' }); }
    g.restore();
  }
  function head(g, n, lines, a = 1, color = theme.ink, b = ctx.box) {
    if (a < 0.01) return; g.save(); g.globalAlpha = a; T(g, n, b.x, b.y + big * 0.72, { size: big, weight: 800, face: 'display', color }); const s = ctx.phone ? 13 : 15;
    lines.forEach((t, i) => T(g, t, b.x, b.y + big * 0.72 + (ctx.phone ? 17 : 24) + i * s * 1.28, { size: s, weight: i ? 500 : 600, color: i ? theme.ink2 : theme.ink })); g.restore();
  }

  // ---------------------------------------------------------------- the blank paper and the reader's line
  function paper(g) {
    if (v.paper < 0.01 || v.k < 0.99) return; const x0 = X(2020), x1 = X(2022), foot = floor(); g.save(); g.globalAlpha = v.paper; g.fillStyle = theme.ground2; g.fillRect(x0, F.top, x1 - x0, foot - F.top); g.restore();
  }
  function drawn(g) {
    if (ctx.step !== 2 || v.k < 0.99) return; g.save(); g.globalAlpha = v.paper;
    const from = C.wk[two[0] - 1], u = j => C.wk[two[0] + j].u;
    if (S.mine) {
      curve(g, 106, i => (i ? [X(u(i - 1)), Y(S.mine[i - 1])] : [X(from.u), Y(from.d)]), theme.you, 1.6, { alpha: 0.5 });
      curve(g, S.upto + 2, i => (i ? [X(u(i - 1)), Y(S.mine[i - 1])] : [X(from.u), Y(from.d)]), theme.you, 3.4);
      if (S.upto < 104) dot(g, X(u(S.upto)), Y(S.mine[S.upto]), 6, theme.you, theme.ground);
    } else {
      const s = ctx.phone ? 14 : 18, x = X(2020), k = ctx.still ? 0.5 : (Math.sin(ctx.now / 420) + 1) / 2; dot(g, X(from.u), Y(from.d), 5 + 2.5 * k, theme.you, theme.ground);
      block(g, ctx.phone ? ['Draw from here', 'to the right'] : ['Draw from here to the right:', 'how many people will die', 'in each of these weeks?'], x + (ctx.phone ? 12 : 26), Y(27500) + (ctx.box.w < 290 ? 20 : 0), { size: s, weight: 650, color: theme.you, halo: theme.ground2 });
    }
    g.restore();
  }
  const inPaper = p => ctx.step === 2 && v.k > 0.99 && v.paper > 0.5 && p.x > X(2020) - 24 && p.x < X(2022) + 10 && p.y > F.top - 10 && p.y < floor() + 10;
  function pull(p) {
    const w = v.target('u1') - v.target('u0'), j = clamp(Math.round(((p.x - X(2020)) / (F.x1 - F.x0)) * w * 52.5 - 0.5), 0, 104), d = clamp(v.lo + ((floor() - p.y) / (floor() - F.top)) * (v.hi - v.lo), v.lo, v.hi);
    if (!S.mine) { S.mine = new Float64Array(105).fill(C.wk[two[0] - 1].d); S.upto = -1; S.last = [-1, C.wk[two[0] - 1].d]; }
    const [j0, d0] = S.last && (S.drag || S.upto < 0) ? S.last : [j, d], a = Math.min(j0, j), b = Math.max(j0, j);
    for (let i = Math.max(0, a); i <= b; i++) S.mine[i] = a === b ? d : lerp(d0, d, (i - j0) / (j - j0));
    if (j > S.upto) { if (S.upto >= 0 && !S.drag) for (let i = S.upto; i <= j; i++) S.mine[i] = lerp(S.mine[S.upto], d, (i - S.upto) / (j - S.upto || 1)); S.upto = j > 101 ? 104 : j; for (let i = j; i < 105; i++) S.mine[i] = d; }   // the rest of the line waits, level, until it is drawn
    S.last = [j, d]; S.drag = true; S.green = true; tell();
  }
  const redraw = () => { tell(); if (ctx.step === BACK || (ctx.step === TEAM && S.beat > 3)) E.set(own()); };
  const row = ui.row(ctx.controls('.draw'));
  ui.button(row, { label: 'Repeat the last five years', on: () => { S.mine = Float64Array.from(line4('average').slice(...two)); S.upto = 104; S.green = true; S.last = null; redraw(); } });
  ui.button(row, { label: 'Clear', kind: 'quiet', icon: 'again', on: () => { S.mine = null; S.upto = -1; S.green = false; S.last = null; redraw(); } });

  // ---------------------------------------------------------------- four numbers
  const SCORE = Object.fromEntries(RULERS.map(([r]) => [r, above(...three, line4(r))[0]])), TWO = Object.fromEntries(RULERS.map(([r]) => [r, above(...two, line4(r))[0]]));
  const YEARS = [2020, 2021, 2022].map(y => [y, DE.wk.findIndex(k => k.y === y), y === 2022 ? NE : DE.wk.findIndex(k => k.y === y + 1)]);
  function board(g) {
    if (ctx.step !== SAME && ctx.step !== GREW) return; const b = ctx.box, p = ctx.phone, cw = p ? b.w / 2 : b.w / 4, now = above(...three.map((q, i) => (i ? Math.min(q, two[0] + Math.floor(v.run)) : q)))[0];
    if (!p && v.u1 > 2022.9) YEARS.forEach(([y, a, z]) => { const n = Math.min(z, two[0] + Math.floor(v.run)); if (n > a) T(g, plus(above(a, n)[0]), X(y + 0.42), F.top + 20, { size: ctx.compact ? 14 : 17, weight: 750, align: 'center', halo: theme.ground }); });
    RULERS.forEach(([r, l1, l2], i) => {
      if (i > S.ruler) return; const on = i === S.ruler, x = b.x + (p ? i % 2 : i) * cw, y = b.y + (p ? (i >> 1) * 42 + 14 : 34), s = p ? 21 : ctx.compact ? 26 : Math.min(36, cw * 0.165);
      if (on && !p) line(g, x, y - s * 0.95, x + 46, y - s * 0.95, theme.accent, 3);
      T(g, plus(on ? now : SCORE[r]), x, y, { size: s, weight: 800, face: 'display', color: on ? theme.ink : theme.ink2 });
      if (p) T(g, ['average 2015 to 2019', 'their trend', 'ageing', 'ageing and progress'][i], x, y + 15, { size: 13, color: on ? theme.ink : theme.ink2 }); else if (cw < 190) block(g, i ? `${l1} ${l2}` : 'expected at the average of 2015 to 2019', x, y + 20, { size: ctx.compact ? 13 : 14, width: cw - 12, weight: on ? 600 : 500, color: on ? theme.ink : theme.ink2 }); else [l1, l2].forEach((t, k) => T(g, t, x, y + 22 + k * 18, { size: 14, weight: on ? 600 : 500, color: on ? theme.ink : theme.ink2 }));
    });
  }

  // ---------------------------------------------------------------- the published answers
  const tight = () => ctx.compact || ctx.H < 640, bare = () => ctx.phone && ctx.H < 360, gone = () => (bare() ? clamp((S.tt - TEAMS0() + 300) / 300) : 0), FOOT = () => (ctx.H < (ctx.compact ? 400 : 640) ? 0.24 : ctx.compact ? 0.4 : 0.36), TEAMS0 = () => (S.green ? 6500 : 5700), OWN0 = () => (S.green ? 6400 : BEAT(4));   // how far the chart above shrinks; when the first team arrives; how long our own numbers stand at the top; on a low phone the chart is gone when the teams arrive, and they take its room
  /** where a ruler's answer comes from: the middle of its tallest week, above the line or (ageing alone) below it */
  function crest(L, sum) { let m = two[0], best = -Infinity; for (let j = two[0]; j < two[1]; j++) { const d = Math.sign(sum) * (C.wk[j].d - L[j]); if (d > best) { best = d; m = j; } } return [X(C.wk[m].u), Y((C.wk[m].d + L[m]) / 2)]; }
  const CREST = Object.fromEntries(RULERS.map(([r]) => [r, line4(r)]));
  function fall(g, k, from, to, r, color) { if (k <= 0) return; const e = ease.inOut(k); dot(g, lerp(from[0], to[0], ease.out(k)), lerp(from[1], to[1], e), lerp(8, r, e), mix(theme.ink, color, clamp(e * 3 - 2)), theme.ground); }
  function scale(g) {
    if (v.rows < 0.01) return; const b = ctx.box, p = tight(), tt = S.tt, T0 = TEAMS0(), top = lerp(lerp(F.top, F.b, FOOT()) + (p ? 40 : 66), F.top - 20, ease.inOut(gone())), foot = b.b - (p ? 33 : 74), s = p ? 13 : 16, x = d => lerp(b.x + (p ? 4 : 10), b.r - 8, (d + 20000) / 240000), n = TEAMS.length, gap = (foot - top) / (n + 0.4), y = i => top + gap * (i + 0.6), mine = S.green ? mineTotal() : NaN;
    g.save(); g.globalAlpha = v.rows; line(g, x(-20000), foot, x(220000), foot, theme.ink3, 1.5);
    for (const d of [0, 50000, 100000, 150000, 200000]) { line(g, x(d), foot, x(d), top - 4, theme.rule, 1); T(g, fmt.int(d), x(d), foot + s + 3, { size: p ? 13 : 14, color: theme.ink2, align: 'center' }); }
    if (!p) T(g, 'excess deaths', b.x, top - (mine < 2e4 ? 30 : 14), { size: 15, weight: 600, color: theme.ink }); else T(g, b.w < 400 ? 'on the line: our four rulers' : 'on the line: ageing, ageing and progress, trend, average', b.cx, foot + 32, { size: 13, color: theme.ink2, align: 'center', alpha: v.rows * clamp((tt - BEAT(0) - 950) / 250) });
    const landed = b => clamp((tt - BEAT(b) - 600) / 450), said = b => v.rows * clamp((tt - BEAT(b) - 950) / 250);
    if (mine === mine) { const q = x(clamp(mine, -20000, 220000)), l = q > b.x + b.w * 0.75 ? -1 : 1, late = said(4), q0 = top - (p ? 6 : 8); g.globalAlpha = v.rows; if (late > 0) line(g, q, q0, q, lerp(q0, foot, ease.out(late)), theme.you, 2.5); fall(g, landed(4), crest(own(), mine), [q, q0], p ? 6 : 9, theme.you); g.globalAlpha = late; if (late > 0) T(g, `your line: ${round(mine)}`, q + l * (p ? 10 : 16), top - (p ? 2 : 3), { size: p ? 13 : 17, weight: 750, color: theme.you, align: l < 0 ? 'right' : 'left', halo: theme.ground }); }
    TEAMS.forEach(([who, val, first], i) => {
      const k = ease.out(clamp((tt - T0 - 300 * i) / 500)); if (k <= 0) return; g.globalAlpha = k * v.rows; const slide = first ? ease.inOut(clamp((tt - T0 - 2200) / 1000)) : 0, d = first ? lerp(first, val, slide) : val, left = d > 115000 && (first ? true : d > 150000);
      if (first && slide > 0) { line(g, x(d), y(i), x(first), y(i), theme.a('ink', 0.5), 2); dot(g, x(first), y(i), p ? 3.5 : 5, theme.ink2, theme.ground); if (slide > 0.9) T(g, ctx.phone ? 'first' : 'at first', x(first) + (p ? 7 : 11), y(i) + s * 0.36, { size: p ? 13 : 14, color: theme.ink2 }); }
      const xx = x(d); dot(g, xx, y(i), (p ? 5 : 8) * k, theme.ink, theme.ground);
      const label = `${fmt.int(Math.round(d / 1000) * 1000)}`, dir = left ? -1 : 1; g.font = `800 ${p ? 14 : 20}px Besley`; const w = g.measureText(label).width;
      T(g, label, xx + dir * (p ? 9 : 16), y(i) + s * 0.4, { size: p ? 14 : 20, weight: 800, face: 'display', align: left ? 'right' : 'left', halo: theme.ground }); T(g, p ? (b.w < 290 ? who.replace(' and Kobak', ', Kobak').replace('The ', '') : who).replace('World Health Organization', 'WHO').replace('Health Metrics institute, Seattle', 'IHME, Seattle') : who, xx + dir * ((p ? 14 : 25) + w), y(i) + s * 0.38, { size: s, color: theme.ink2, align: left ? 'right' : 'left', halo: theme.ground });
    });
    FALLS.forEach((r, i) => { const q = x(TWO[r]), l = r === 'progress', o = l ? { align: 'right' } : {}, z = q + (l ? -7 : 7), size = b.w < 640 ? 13 : 14; g.globalAlpha = v.rows; fall(g, landed(i), crest(CREST[r], TWO[r]), [q, foot], p ? 4 : 5, theme.accent); g.globalAlpha = said(i); if (p || !said(i)) return; line(g, q, foot + 26, q, foot + 62, theme.accent, 2); T(g, round(TWO[r]), z, foot + 40, { size, weight: 700, ...o }); T(g, { average: 'average', trend: 'trend', ageing: 'ageing', progress: 'ageing and progress' }[r], z, foot + 58, { size, color: theme.ink2, ...o }); });
    g.restore();
  }

  // ---------------------------------------------------------------- thirty-two clocks
  const grid = {}, READY = {}; let order = [];
  (async () => { for (const { id } of W.countries) { await ctx.pause(); READY[id] ||= weeks(W, id); } })();   // in small pieces, long before the clocks
  function all() {                                                                                    // built when the reader comes near: every country against its own average, and against its trend for the pointer
    if (order.length) return; for (const { id } of W.countries) { const c = id === 'DEU' ? DE : (READY[id] ||= weeks(W, id)), K = c.wk.filter(k => k.y >= 2020 && k.y <= 2022), D = K.reduce((s, k) => s + k.d, 0), sum = r => D / K.reduce((s, k) => s + expect(c, k, r), 0) - 1, worst = K.reduce((m, k) => (k.d / c.a[k.w] > m.d / c.a[m.w] ? k : m)); ALL[id] = { c, K, avg: sum('average'), trend: sum('trend'), worst }; }
    order = Object.keys(ALL).sort((a, b) => ALL[b].avg - ALL[a].avg); order.forEach((id, i) => { let r = 0; Object.keys(ALL).forEach(o => (r += ALL[o].trend > ALL[id].trend)); ALL[id].place = [i + 1, r + 1]; }); cells();
  }
  function cells() {
    if (!order.length || !ctx.box) return; for (const id in grid) delete grid[id]; const b = ctx.box, use = ctx.phone ? order.filter(id => FEW.slice(0, bare() ? 8 : 12).includes(id)) : order, cols = ctx.phone ? 4 : 8, rows = use.length / cols, top = b.y + (ctx.phone ? 40 : ctx.compact ? 68 : 76), w = b.w / cols, h = (b.b - top) / rows, room = ctx.phone ? 26 : 34;
    const gap = ctx.phone ? 5 : -4, r = Math.min(w * 0.26, (h - room - gap) / 3.77), y = Math.max((h - room) / 2, 2.27 * r + gap);   // the highest wave, 2.27 r in Portugal in January 2021, ends below the words above it, the lowest, 1.5 r, above its own name
    use.forEach((id, i) => (grid[id] = { x: b.x + ((i % cols) + 0.5) * w, y: top + Math.floor(i / cols) * h + y, r, foot: top + Math.floor(i / cols + 1) * h - room + 10, w }));
  }
  const cell = id => { all(); return grid[id]; };
  function clocks(g) {
    if (v.small < 0.55) return; const a0 = clamp((v.small - 0.55) / 0.45), words = a0 * (ctx.step === CLOCK ? 1 : clamp(1 - ctx.stepTime / 250)), n = Math.floor(v.cal), hot = hover();
    for (const id in grid) {
      const q = grid[id], { c, K } = ALL[id], s = q.r / c.M, P = (u, d) => { const t = (u - 2021) * 6.28318; return [q.x + Math.sin(t) * d * s, q.y - Math.cos(t) * d * s]; }; g.globalAlpha = a0 * (hot && hot !== id ? 0.4 : 1);
      g.beginPath(); for (let i = 0; i < 52; i++) g.lineTo(...P(2021 + (i + 0.5) / 52, c.a[i + 1])); g.closePath(); g.fillStyle = theme.ground2; g.fill(); g.strokeStyle = theme.accent; g.lineWidth = 1.3; g.stroke();
      const m = Math.min(n, K.length); if (m > 1) { g.save(); g.globalAlpha *= 0.85; between(g, j => ({ d: P(K[j].u, K[j].d), e: P(K[j].u, c.a[K[j].w]), x: K[j].d - c.a[K[j].w] }), m, theme.ink); g.restore(); if (n < K.length) dot(g, ...P(K[m - 1].u, K[m - 1].d), ctx.phone ? 2.5 : 3.2, theme.ink); }
    }
    for (const id in grid) {                                                                          // names last, so that no neighbour's winter lies on them
      const q = grid[id], { avg } = ALL[id]; g.globalAlpha = words * (hot && hot !== id ? 0.4 : 1);
      const size = ctx.compact ? 13 : 14, done = clamp((v.cal - 157) / 12); T(g, names[id], q.x, q.foot, { size: names[id].length > 11 ? 13 : size, weight: 600, align: 'center', halo: theme.ground, max: q.w * 1.2 }); if (done) { g.globalAlpha *= done; T(g, `${fmt.signed(100 * avg)}%`, q.x, q.foot + size + 3, { size, color: theme.ink2, align: 'center', halo: theme.ground }); }
    }
    g.globalAlpha = words; const k = ALL.DEU.K[clamp(n - 1, 0, 156)], sp = grid.ESP, done = v.cal >= 157, d = new Date(START + (7 * k.i + 3) * DAY).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const s = ctx.phone ? 20 : ctx.compact ? 28 : 40; T(g, done ? '2020 to 2022' : d, ctx.box.x, ctx.box.y + s * 0.7, { size: s, weight: 800, face: 'display' }); T(g, ctx.phone ? ctx.box.w < 330 ? `${bare() ? 'eight' : 'twelve'} of 32 in Europe; cream: above average` : `${bare() ? 8 : 12} of 32 in Europe; cream: above the average of 2015 to 2019` : `32 countries in Europe${ctx.compact ? '' : ' with weekly counts'}; cream: more deaths than the average of 2015 to 2019`, ctx.box.x, ctx.box.y + s * 0.7 + (ctx.phone ? 16 : 23), { size: ctx.phone ? 13 : 14.5, color: theme.ink2 });
    if (n > 14 && sp && !hot) { const p = [sp.x + Math.sin(0.2596 * 6.283) * 20967 * sp.r / ALL.ESP.c.M, sp.y - Math.cos(0.2596 * 6.283) * 20967 * sp.r / ALL.ESP.c.M]; g.globalAlpha = words * clamp((n - 14) / 8); T(g, '20,967', Math.max(p[0] - (ctx.phone ? 18 : 17), sp.x + 27), p[1] - sp.r * (ctx.phone ? 0.65 : 0.8), { size: ctx.phone ? 13 : 15, weight: 750, align: 'center', halo: theme.ground }); }
    g.globalAlpha = 1;
  }
  const hover = () => { if (ctx.step !== CLOCK || !ctx.pointer.over || v.small < 1) return null; for (const id in grid) { const q = grid[id]; if (Math.abs(ctx.pointer.x - q.x) < q.w / 2 && ctx.pointer.y > q.y - q.r * 1.9 && ctx.pointer.y < q.foot + 24) return id; } return null; };

  // ---------------------------------------------------------------- the reader's own ruler
  const free = ctx.controls('.play'), label = i => day(C.wk[i].i);
  const ageing = ui.toggle(free, { label: 'Count that the population grows older', value: false, on: b => { S.age = b; rule(); } });
  const speed = ui.range(free, { label: 'Death rates fall every year by', min: 0, max: 2.5, step: 0.1, value: 0, format: x => (x ? `${fmt.num(x, 1)}%` : 'nothing'), on: x => { S.speed = x; rule(); } });
  const posts = [ui.range(free, { label: 'First week', min: 0, max: NE - 1, step: 1, value: three[0], format: label, on: x => post(0, x) }), ui.range(free, { label: 'Last week', min: 0, max: NE - 1, step: 1, value: three[1] - 1, format: i => day(C.wk[i].i, 6), on: x => post(1, x) })];
  const pick = ui.select(free, { label: 'Country', value: 'DEU', options: W.countries.map(c => [c.id, names[c.id]]).sort((a, b) => a[1].localeCompare(b[1])), on: go });
  const pace = () => (Math.abs(S.speed / 100 + C.g) < 0.0005 ? -C.g : S.speed / 100);                 // the country's own speed when the slider stands on it
  const mix4 = () => { const r = []; for (let j = 0; j < NE; j++) { const k = C.wk[j]; r.push(C.a[k.w] * (S.age ? C.R[k.y] : 1) * Math.exp(-pace() * (k.y - 2017))); } return r; };
  function rule(dur = 500) { E.to(mix4(), { dur }); }
  function post(e, x) { let [a, b] = [S.from, S.to - 1]; e ? (b = x) : (a = x); if (a > b) e ? (a = b) : (b = a); S.from = a; S.to = b + 1; posts[0].set(a); posts[1].set(b); }
  async function go(id, mine) {
    const c = id === 'DEU' ? DE : Object.assign(weeks(W, id), ages(await data.country(id))); if (!mine() || ctx.step !== LAST) return;   // the other steps are about Germany; back in the last one the country is asked for again
    C = c; S.id = id; const [lo, hi] = span(); v.set({ lo, hi }); E.set(mix4()); v.set({ run: 400 }); ctx.invalidate();
  }
  const span = () => (C === DE ? [10000, 30000] : [C.M * 0.5, Math.max(C.M * 1.75, C.max * 1.05)]);
  const FOUND = ['Almost none. Then you must believe that these years would have brought no progress, although the ten before them did.', 'Almost none. The price: no progress in these years.', 'Almost none. The price: no progress.'];   // narrow stages have room for two lines beside the number
  function play(g) {
    if (ctx.step !== LAST || v.posts < 0.01) return; const [x, q] = above(S.from, S.to), foot = floor(), all3 = S.from === three[0] && S.to === three[1], hit = C === DE && all3 && Math.abs(x) < 9000, p = ctx.phone, sz = p ? 13 : 15;
    const why = S.age ? (S.speed ? `the population aged and death rates fell by ${fmt.num(S.speed, 1)}% a year` : 'the population aged and every risk stayed as it was') : S.speed ? `death rates fell by ${fmt.num(S.speed, 1)}% a year in a population that did not age` : 'every year were the average of 2015 to 2019';
    head(g, plus(x), [], v.posts); g.font = `800 ${big}px Besley`; const w = g.measureText(plus(x)).width, b = ctx.box; g.save(); g.globalAlpha = v.posts;
    if (!hit || !p) T(g, `${x < 0 && q < 0 ? '−' : '+'}${Math.abs(100 * q).toFixed(1)}%`, b.x + w + (p ? 10 : 18), b.y + big * 0.72, { size: big * 0.5, weight: 700, face: 'display', color: theme.ink2 });
    block(g, `deaths in ${data.withThe(names[C.id])}, compared with a line expected if ${why}`, b.x, b.y + big * 0.72 + (p ? 17 : 24), { size: sz, width: hit && !ctx.compact ? b.w * 0.44 : b.w, weight: 600, color: theme.ink2 });
    if (hit) { const xx = ctx.compact ? b.x + w + (p ? 24 : 150) : b.x + b.w * 0.5, ww = b.r - xx, fs = p ? 13 : 16, s = FOUND.find(s => !ctx.compact || wrap(g, s, ww, font(fs, 650)).length < 3) || FOUND[2]; line(g, xx - (p ? 9 : 14), b.y - (p ? 4 : 0), xx - (p ? 9 : 14), b.y + (p ? 24 : ctx.compact ? 40 : 62), theme.accent, 3); block(g, s, xx, b.y + (p ? 6 : 14), { size: fs, width: ww, weight: 650, color: theme.ink }); }
    g.globalAlpha = v.posts * clamp((v.k - 0.92) * 12.5);
    [S.from, S.to].forEach((j, e) => { const k = C.wk[Math.min(j, NE - 1)], px = X(e ? C.wk[S.to - 1].u + 0.01 : k.u - 0.01); line(g, px, F.top, px, foot, theme.accent, 2); dot(g, px, F.top, p ? 7 : 8, theme.accent, theme.ground); }); unit(g);                           // on top of the posts, which can stand anywhere, and the numbers of the axis clear of the first one
    const x3 = X(2023), stop = theme.ink2; if (!p) T(g, 'no line after 2022', x3 + 10, foot - 14, { size: 14, color: stop, halo: theme.ground });
    if (HEAT.includes(C.id)) { const k = C.wk.find(k => k.y === 2026 && k.w === 26), [hx, hy] = [X(k.u), Y(k.d)]; dot(g, hx, hy, 4, theme.ink, theme.ground); (p ? ['heat, June 2026'] : ['heat of late June 2026', `${fmt.int(k.d)}, provisional`]).forEach((t, i) => T(g, t, b.w < 320 ? hx + 12 : Math.min(hx + 6, F.x1), hy - (p ? 9 : 30) + i * 18, { size: p ? 13 : 14, weight: i ? 500 : 650, color: i ? theme.ink2 : theme.ink, align: 'right', halo: theme.ground })); }
    g.restore();
  }

  // ---------------------------------------------------------------- pointer
  const near = p => [S.from, S.to].map((j, e) => Math.abs(p.x - X(e ? C.wk[S.to - 1].u : C.wk[j].u))), hit = p => { if (ctx.step !== LAST || p.y < F.top - 20 || p.y > floor()) return -1; const d = near(p), e = d[0] < d[1] ? 0 : 1; return d[e] < (p.touch ? 24 : 12) ? e : -1; };
  let held = -1;
  const week = p => clamp(Math.round((((p.x - X(Y0)) / (X(2023) - X(Y0))) * NE) - 0.5), 0, NE - 1);
  function peek(p) {
    if (ctx.step === CLOCK) { const id = hover(); if (!id) return ctx.tip.hide(); const r = ALL[id], s = q => `${q < 0 ? '−' : '+'}${Math.abs(100 * q).toFixed(1)}%`, q = grid[id]; return ctx.tip.show(q.x, q.y - q.r, `<b>${names[id]}, 2020 to 2022</b><br>against the average ${s(r.avg)} (no. ${r.place[0]} from the top)<br>against the trend ${s(r.trend)} (no. ${r.place[1]} from the top)<br>worst week, from ${day(r.worst.i)}: ${fmt.int(r.worst.d)} deaths, average ${fmt.int(r.c.a[r.worst.w])}`); }
    if (![BACK, SAME, GREW, LAST].includes(ctx.step) || v.k < 1 || p.x < F.x0 || p.x > F.x1 || p.y < F.top || p.y > floor()) return ctx.tip.hide();
    const u = lerp(v.u0, v.u1, (p.x - F.x0) / (F.x1 - F.x0)); let j = 0; C.wk.forEach((k, i) => { if (Math.abs(k.u - u) < Math.abs(C.wk[j].u - u)) j = i; }); const k = C.wk[j]; if (k.u > shown() || !(k.d >= 0)) return ctx.tip.hide();
    const e = j < NE && (ctx.step !== BACK || j >= two[0]) ? `<br>expected ${fmt.int(E.v[j])}` : ''; ctx.tip.show(X(k.u), Y(Math.max(k.d, j < NE ? E.v[j] : 0)), `<b>${day(k.i, 0, false)} to ${day(k.i, 6)}</b><br>${fmt.int(k.d)} deaths${e}`);
  }
  ctx.onPointer({
    move(p) { ctx.cursor(inPaper(p) ? 'crosshair' : hit(p) >= 0 ? 'ew-resize' : ''); peek(p); }, leave() { ctx.tip.hide(); },
    grab(p) { S.x0 = p.touch ? p.x : null; if (inPaper(p)) { S.drag = false; if (!p.touch) pull(p); return 'x'; } held = hit(p); return held >= 0 && 'x'; },
    drag(p) { if (S.x0 != null && Math.abs(p.x - S.x0) < 8) return; S.x0 = null; if (ctx.step === 2) pull(p); else if (held >= 0) { post(held, week(p)); ctx.tip.hide(); } }, drop() { S.drag = false; held = -1; }, tap(p) { peek(p); },
  });

  // ---------------------------------------------------------------- choreography
  const SAY = ['A ring like a clock face, one turn a year: weekly deaths in Germany, 2015 to 2019, swollen in winter', 'The same ring with the winter of 2018 standing out from the four years around it', 'Weekly deaths in Germany as a curve up to 2019, and empty paper for 2020 and 2021 to draw on', 'Weekly deaths of 2020 and 2021 above the drawn line', 'Weekly deaths in Germany, 2015 to 2022, above two expected lines: the average of 2015 to 2019, then the trend of those years', 'The same weeks above two higher lines: expected if the population aged, then if death rates went on falling as well', 'Published estimates of excess deaths in Germany in 2020 and 2021 on one scale, from 30,000 to 203,000', 'Thirty-two small rings: weekly deaths in European countries, 2020 to 2022, against the average of 2015 to 2019', 'Weekly deaths from 2015 to 2026 with an adjustable expected line'];
  function step(i, prev) {
    const down = prev === i - 1, first = prev < 0, wide = !ctx.phone, teams = i === TEAM, foot = teams ? FOOT() : 1; ctx.describe(SAY[i]); ctx.tip.hide(); ctx.cursor('');
    if (i !== LAST && C !== DE) { C = DE; }
    if (i === CLOCK || prev === CLOCK) S.anchor = 2021; else if (i < 3) S.anchor = 2018;
    if (i >= TEAM) all();
    yA.to([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(j => +(i === 1 ? j === 3 : i === CLOCK ? j > 4 && j < 8 : i < 3 ? j < 5 : i < LAST ? j < 8 : true)), { dur: i === CLOCK ? 300 : 700 });
    v.to({ small: +(i === CLOCK) }, i === CLOCK ? { dur: 1500, delay: 500 } : { dur: 1100 }); v.to({ rows: 0 }, { dur: 250 });
    v.to({ one: +(i === 1), exp: +(i > 2), paper: +(i === 2 || i === BACK || teams), grid: +(i > 1 && i !== CLOCK), foot }, { dur: 1100 });
    v.to({ posts: +(i === LAST) }, { dur: 700, delay: i === LAST && prev === CLOCK ? 300 : 0 });
    if (i !== CLOCK) v.set({ cal: v.cal });                                                             // the date stands still while the clocks go
    if (i < 2) { v.to({ k: 0, lo: 0, hi: 30000 }, { dur: 1500 }); v.set({ run: 0 }); if (i === 0 && (first || down)) { v.set({ pen: 0 }); v.to({ pen: 5 }, { dur: 5200, delay: 300, ease: 'linear' }); } else v.set({ pen: 5 }); }
    else v.set({ pen: 5 });
    const win = i === SAME || i === GREW ? [2015, 2023] : i === LAST ? [2015, 2026.8] : i === CLOCK ? [2020, 2023] : [wide && !teams ? 2018 : 2019, 2022];
    const near = teams && !S.mine?.some(d => d < 13000 || d > 27000), lo = near ? 13000 : 10000, hi = near ? 27000 : 30000;       // the low chart comes closer, unless the reader's line needs the room
    if (i === 2) {
      v.set({ run: 0 }); S.from = two[0]; S.to = two[1];
      if (v.k < 0.5) { v.set({ u0: 2015, u1: 2020, lo: 0, hi: 30000, paper: 0, grid: 0 }); v.to({ k: 1 }, { dur: 2000 }); v.to({ grid: 1 }, { dur: 500, delay: 1900 }); v.to({ u0: win[0], u1: win[1], lo: 10000 }, { dur: 1300, delay: 2300 }); v.to({ paper: 1 }, { dur: 600, delay: 3200 }); }
      else v.to({ u0: win[0], u1: win[1], lo: 10000, hi: 30000, k: 1 }, { dur: 1000 });
    }
    if (i > 2) {
      if (i !== LAST) { S.from = two[0]; S.to = i === BACK || teams ? two[1] : three[1]; }
      else { posts[0].set(three[0]); posts[1].set(three[1] - 1); S.from = three[0]; S.to = three[1]; }
      if (i === CLOCK) { if (v.k < 0.5) v.set({ k: 0 }); else v.to({ k: 0 }, { dur: 1500 }); v.to({ lo: 0, hi: 30000 }, { dur: 1500 }); v.set({ cal: down ? 0 : 170 }); if (down) v.to({ cal: 170 }, { dur: 6400, delay: 2100, ease: 'linear' }); }
      else { if (v.k < 0.5) v.set({ u0: win[0], u1: win[1], lo, hi }); v.to({ k: 1, u0: win[0], u1: win[1], lo, hi }, { dur: v.k < 0.5 ? 1800 : 1100 }); }
    }
    S.ruler = i === SAME ? (down ? 0 : 1) : i === GREW ? (down ? 1 : 3) : -1; S.live = teams && down && !ctx.still; S.beat = S.live ? -1 : 4;
    if (i === BACK) { E.set(own()); tell(); if (down) { v.set({ run: 0, exp: 1 }); v.to({ run: 105 }, { dur: 6300, delay: 500, ease: 'linear' }); } else v.set({ run: 105 }); }
    if (i === SAME || i === GREW) { const L = line4(RULERS[S.ruler][0]); down ? E.to(L, { dur: 900 }) : E.set(L); if (!down || v.run >= 157) v.set({ run: 157 }); else v.to({ run: 157 }, { dur: 1300, delay: down && i === SAME ? 900 : 0 }); }
    if (teams) {
      if (v.run > 160) v.set({ run: 157 }); v.to({ run: 105 }, { dur: S.live ? 700 : 0 });
      if (S.live) v.to({ rows: 1 }, { dur: 400, delay: 850 }); else { E.set(own()); v.set({ small: 0, k: 1, one: 0, exp: 1, posts: 0, paper: 1, grid: 1, foot, rows: 1, u0: win[0], u1: win[1], lo, hi }); yA.set(yA.b); }   // from below or after a jump: all of it at once
    }
    if (i === CLOCK) { E.to(line4('average'), { dur: 500 }); v.set({ run: 157 }); }
    if (i === LAST) { v.set({ run: 157 }); v.to({ run: 400 }, { dur: 1200, delay: 1500 }); if (pick.value !== C.id) { const id = pick.value; pick.set(C.id); pick.set(id, true); } rule(700); }
  }
  function frame() {
    const g = ctx.g, b = ctx.box; g.clearRect(0, 0, ctx.W, ctx.H);
    const next = NEXT[ctx.step] || []; let q = S.ruler; while (next[q + 1] <= ctx.stepTime) q++;
    if (q > S.ruler) { S.ruler = q; E.to(line4(RULERS[q][0]), { dur: 800, stagger: j => j * 0.9 }); }
    if (ctx.step === TEAM) { S.tt = S.live ? ctx.stepTime : 1e9; const q = Math.min(4, Math.floor((S.tt - BEAT(0)) / 1050)); if (q > S.beat) { S.beat = q; E.to(q > 3 ? own() : line4(FALLS[q]), { dur: 600 }); } }
    const out = gone() * clamp(v.rows * 2); if (out < 1) { paper(g); axes(g); strip(g); }
    if (v.rows > 0.01) { g.globalAlpha = Math.max(out, 0.5 * v.rows * clamp((S.tt - TEAMS0() + 300) / 500)); g.fillStyle = theme.ground; out ? g.fillRect(0, F.top - 8, F.x1 + 2, floor() - F.top + 36) : g.fillRect(F.x0 - 1, F.top - 4, F.x1 - F.x0 + 2, floor() - F.top + 4); g.globalAlpha = 1; }   // the teams' own lines are not known here: the chart above steps back for them
    dial(g); drawn(g);
    if (ctx.step === 0) { head(g, String(Math.min(2019, Y0 + Math.floor(v.pen))), ctx.phone ? ['Germany, deaths a week', 'colour: age at death'] : ['Germany', 'deaths a week,', 'coloured by', 'age at death'], 1 - v.k); const a = clamp((v.pen - 4.5) * 2) * (1 - v.one); note(g, 8.5 / 52, MAR, 29600, [fmt.int(Math.round(MAR / 100) * 100), ...(slim ? ['a week,', 'early March'] : ['a week, early March'])], a); note(g, 35.5 / 52, SEP, 24500, [fmt.int(Math.round(SEP / 100) * 100), ...(slim ? ['early', 'September'] : ['early September'])], a); }
    if (ctx.step === 1) { head(g, '+' + round(FLUX), ctx.phone ? ['19 February to', '22 April 2018'] : ['deaths, 19 February', 'to 22 April 2018,', 'against the four', 'years around it'], v.one); note(g, 9.5 / 52, 26777, 29600, ['26,777', ...(slim ? ['in one week', 'of March'] : ['in one week of March'])], v.one); }
    if (ctx.step === 2) { const s = S.mine ? total(0, 105, j => S.mine[j]) : 0; if (s) head(g, fmt.num(s / 1e6, 2) + ' million', ['deaths in two years, by your line', S.upto < 104 ? 'draw on to the end of 2021' : 'scroll on, and the real weeks will come'], v.paper, theme.you); else head(g, '2019', ['Germany, the last week of the year'], v.paper); }
    if (ctx.step === BACK) { const n = Math.min(two[1], two[0] + Math.floor(v.run)), x = above(two[0], Math.max(two[0], n))[0] || 0; tell(x); head(g, plus(x), [`deaths against ${S.green ? 'your line' : 'the average of 2015 to 2019'}`, n > two[0] ? (v.run >= 105 ? 'Germany, 2020 and 2021' : `up to ${day(C.wk[n - 1].i, 6)}`) : '']); }
    if (ctx.step === TEAM && S.tt < OWN0()) head(g, round(above(...two)[0]), ['excess deaths in Germany, 2020 and 2021,', BY[Math.max(0, S.beat)]], v.rows * clamp((OWN0() - S.tt) / 200), S.green && S.beat > 3 ? theme.you : theme.ink);
    else if (ctx.step === TEAM) head(g, '30,000 to 203,000', [`excess deaths in Germany${ctx.box.w < 330 ? ',' : ' in'} 2020 and 2021${ctx.box.w < 330 ? '' : ', by six teams'}`], v.rows * clamp((S.tt - TEAMS0()) / 300));
    board(g); scale(g); clocks(g); play(g);
    return (ctx.step === 2 && !S.mine && !ctx.still) || S.ruler + 1 < next.length || (ctx.step === TEAM && S.tt < TEAMS0() + 3300) || E.on;
  }
  ctx.numbers(() => {
    if (ctx.step === CLOCK) return { caption: 'Excess deaths 2020 to 2022, per cent of expected', head: ['Country', 'Against the average', 'Against the trend', 'Worst week, against the average'], rows: order.map(id => [names[id], fmt.pct(ALL[id].avg, 1), fmt.pct(ALL[id].trend, 1), `${day(ALL[id].worst.i)}: ${fmt.pct(ALL[id].worst.d / ALL[id].c.a[ALL[id].worst.w] - 1)}`]) };
    const L = Object.fromEntries(RULERS.map(([r]) => [r, line4(r)])), per = [2020, 2021, 2022].map(y => { const a = C.wk.findIndex(k => k.y === y), b = C.wk.findIndex(k => k.y === y + 1); return [y, a, b < 0 ? C.wk.length : b]; });
    return { caption: `Deaths in ${names[C.id]} and the excess by four rulers`, head: ['Year (ISO weeks)', 'Deaths', 'Average', 'Trend', 'Ageing', 'Ageing and progress'], rows: [...per, ['2020 to 2022', per[0][1], per[2][2]]].map(([t, a, b]) => [t, fmt.int(total(a, b, j => C.wk[j].d)), ...RULERS.map(([r]) => fmt.int(above(a, b, L[r])[0]))]) };
  });
  resize();
  return { step, frame, resize };
}
