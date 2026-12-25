// Well, ill, well again: a life as a path through states (multistate life table), and why a survey cannot see the path.
// One picture carries the chapter, a tapestry of 100 lives: age to the right, one life per row, thick while well, a third as wide while ill.
// Read by rows it follows people. Sort every column by itself, and the thick ink sinks: now it is a survey at each age, and its two edges are the
// shares who are alive and who are well. `fall` runs between the two readings. The dead need not move: with the longest life at the bottom,
// each of them already lies on the survival curve.

import { clamp, lerp, ease, smooth, fmt, font, text, block, line, dot, curve, person, ageGradient, ageStrip, data, demog } from '../kit/index.js';

const N = 100, END = 105, COLS = END * 2, SPAN = 16;      // people; the oldest age drawn; columns of half a year; ages that sink at the same time
const FILM = 78, HERO = 56;                               // age at which the film of the rooms stops; the life that is told
// Each life has its own luck, one of 64 streams of random numbers. These were picked so that the hundred together keep within three or four of the exact shares at every age.
const ABC = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_', LUCK = {
  now: 'tuSqfzGhjNBc6XN8FZo5cz2xDUcZaFihWIKNl4iUfk-NWE2uUnuBmPBS8r2lAHO607plLynZff8dkjyFAa-dc4QxYLG5ktOlvIK7',
  long: '67tLd11CzlW0nH0ieLb20eRdT101ip8D2RK9aqaj5v-vzX299nwYpicw8pTdoH2W05qleriS2a9LkxyrzU-5uMYWALyIkbhcpUK4',
  short: 'tSkyLrGnf9_2q8QSMysNcBmm5Lqt4QiZwbKRxMctRvCL5X0X_npTIPoa8fb_hR1V7ENlszoNUjKdH3y_MQ15cGqxgLSPWZiUNkL7' };

const ages = f => Array.from({ length: 101 }, (_, x) => f(x)), falls = (a, b, k, later = 0) => ages(x => a + b * Math.exp(k * (x - later - 50))), heals = (c, k) => ages(x => c * Math.exp(-k * (x - 50)));
/** The model: EU death rates of 2023, the ill die at twice the rate of the well; onset and recovery tuned to the share of people with limits in the EU's survey.
 *  Mortality is split once. A future then changes one thing: illness `later` by years, recovery `heal` times as fast, the death rate of the ill times `die`. */
export function model(mx) {
  const base = demog.splitMortality(mx, { onset: falls(0.02, 0.0227, 0.0619), recovery: heals(0.15, 0.02), ratio: 2 });
  const world = (a, b, k, c, d) => demog.splitMortality(mx, { onset: falls(a, b, k), recovery: heals(c, d), ratio: 2 });
  return { long: world(0.0037, 0.0092, 0.0725, 0.02, 0), short: world(0.0517, 0.0478, 0.0605, 0.4, 0.02),
    now: ({ later = 0, heal = 1, die = 1 } = {}) => ({ onset: falls(0.02, 0.0227, 0.0619, later), recovery: base.recovery.map(r => r * heal), mortH: base.mortH, mortI: base.mortI.map(m => m * die) }) };
}
const streams = new Map(), stream = (i, c) => { const k = i * 64 + c; if (!streams.has(k)) { const r = demog.rng(5000 + k); streams.set(k, Array.from({ length: 48 }, () => -Math.log(1 - r()))); } return streams.get(k); };
/** One life as the ages at which it changes: [born well, falls ill, recovers, ..., dies]. demog.simulateStates does the same with fresh luck each time; here
 *  person i keeps theirs, a store of risk of death and one for every change of state, so that lives stretch smoothly when a rate changes. */
export function live(S, i, c) {
  const path = [0], E = stream(i, c); let D = -Math.log((N - i - 0.5) / N), a = 0, k = 0, C = E[0], ill = 0;
  for (;;) {
    const x = Math.min(100, Math.floor(a + 1e-9)), q = (ill ? S.recovery : S.onset)[x], m = (ill ? S.mortI : S.mortH)[x], year = x < 100 ? x + 1 - a : 1e9, dt = Math.min(year, C / q, D / m);
    if (D / m <= dt) return [...path, a + D / m];
    D -= m * dt; if (C / q <= dt) { path.push(a += dt); ill ^= 1; C = E[++k % 48]; } else { a = x + 1; C -= q * dt; }
  }
}
/** Lives, the longest first (at the bottom), and the place of each in every column once the thick ink has sunk. `every`: 2 keeps every second life. */
export function weave(S, luck, every = 1) {
  const L = []; for (let i = every >> 1; i < N; i += every) L.push({ i, p: live(S, i, ABC.indexOf(luck[i])) });
  L.sort((a, b) => b.p.at(-1) - a.p.at(-1)); const at = L.map(() => 0), M = demog.multistate(S), n = L.length; for (const l of L) l.rank = new Uint8Array(COLS);
  for (let c = 0; c < COLS; c++) { const age = c / 2 + 0.25; let k = 0, alive = 0; while (alive < n && L[alive].p.at(-1) > age) { const p = L[alive].p; while (p[at[alive] + 1] <= age) at[alive]++; alive++; }
    for (const ill of [0, 1]) for (let r = 0; r < alive; r++) if ((at[r] & 1) === ill) L[r].rank[c] = k++; }
  // everybody above moves over by one thread when a life changes its ink; drawn out over three years this is a bend and not a jolt
  const sum = new Float64Array(COLS + 1); for (const l of L) { l.y = new Float32Array(COLS); for (let c = 0; c < COLS; c++) sum[c + 1] = sum[c] + l.rank[c];
    for (let k = 0; k < l.p.length - 1; k++) { const c0 = Math.min(COLS - 1, Math.floor(l.p[k] * 2 + 0.5)), c1 = Math.min(COLS, Math.max(c0 + 1, Math.floor(l.p[k + 1] * 2 + 0.5))); for (let c = c0; c < c1; c++) { const i = Math.max(c0, c - 3), j = Math.min(c1, c + 4); l.y[c] = (sum[j] - sum[i]) / (j - i); } } }
  return { L, M, n };
}
/** share of a cohort at any age; beyond 100 it dies away at the rate of the open last group */
export const share = (v, a, M) => { const i = Math.min(99, a | 0); return a > 100 ? v[100] * Math.exp((-(a - 100) * (M.healthy[100] + M.ill[100])) / (M.LH[100] + M.LI[100])) : lerp(v[i], v[i + 1], a - i); };
const illYears = p => p.reduce((s, a, k) => (k % 2 && k < p.length - 1 ? s + p[k + 1] - a : s), 0);

export default async function (ctx) {
  const { theme, ui } = ctx, eu = await data.country('EUU'), W = model(Array.from(eu.mx(data.EST))), LAST = ctx.steps.length - 1;
  const v = ctx.values({ a: 0, rest: 0, rooms: 1, out: 0, lay: 0, fall: 0, loose: 1, w: 0, p1: 0, p2: 0, f0: 0, f1: 0, f2: 0, tell: 0, sum: 0, two: 0, three: 0, play: 0, later: 0, heal: 1, die: 1 });
  const R = ctx.series(12), st = { film: false, hover: null }, kept = {};
  /** the tapestry of one panel, woven again only when its rates change */
  const cloth = (slot, key, S, luck, every) => { key += '/' + every; if (kept[slot]?.key !== key) kept[slot] = { key, ...weave(S(), LUCK[luck], every) }; return kept[slot]; };
  const future = (slot, p, every) => cloth(slot, [p.later, p.heal, p.die].map(x => (x || 0).toFixed(3)).join(), () => W.now(p), 'now', every);
  const TODAY = weave(W.now(), LUCK.now), PEOPLE = [...TODAY.L].sort((a, b) => a.i - b.i), hero = TODAY.L.find(l => l.i === HERO);
  const FUTURES = [{ later: 5, heal: 1, die: 1 }, { later: 0, heal: 1, die: 0.5 }, { later: 8, heal: 1, die: 0.5 }];

  // ---------------------------------------------------------------- step 0: three rooms
  // who stands where: everybody has a place of their own among the well and comes back to it; among the ill the first free one; the dead lie in the order of their deaths
  const free = Array.from({ length: 60 }, (_, k) => k); let dead = 0;
  for (const p of PEOPLE) p.stay = [{ a: 0, room: 0, slot: (p.i * 37) % N }];
  for (const e of PEOPLE.flatMap(p => p.p.slice(1).map((a, k) => ({ p, a, k: k + 1 }))).sort((x, y) => x.a - y.a)) {
    const was = e.p.stay.at(-1), room = e.k === e.p.p.length - 1 ? 2 : e.k % 2; if (was.room === 1) { free.push(was.slot); free.sort((x, y) => x - y); }
    e.p.stay.push({ a: e.a, room, slot: room === 2 ? dead++ : room ? free.shift() : e.p.stay[0].slot });
  }
  let G; // the rooms; under, wide: the lower edge and half the width of the large age between them; low: a phone where the words beside the curves have little room
  const slotAt = s => (s.room === 0 ? [G.x0 + ((s.slot % 10) + 0.5) * G.cw, G.y0 + (Math.floor(s.slot / 10) + 1) * G.ch] : s.room === 1 ? [G.x1 + ((s.slot % 6) + 0.5) * G.cw, G.y0 + (Math.floor(s.slot / 6) + 1) * G.ch] : [G.x0 + ((s.slot % 25) + 0.5) * G.dw, G.y2 + (Math.floor(s.slot / 25) + 0.5) * G.dh]);
  function whereabouts(p, a) {
    let k = p.stay.length - 1; while (p.stay[k].a > a) k--; const s = p.stay[k], to = slotAt(s); if (!k) return { x: to[0], y: to[1], dead: 0, room: 0 };
    const q = clamp((a - s.a + v.rest * 2.4) / Math.min(2.4, (p.stay[k + 1]?.a ?? 1e9) - s.a)), from = slotAt(p.stay[k - 1]), f = ease.inOut(q), way = to[0] - from[0];
    // whoever changes rooms hops, or bends down far enough to pass below the large age between the rooms
    let bend = s.room < 2 ? -0.6 * G.ch : 0; if (bend) for (const e of [G.mid - G.wide, G.mid + G.wide]) { const k = (e - from[0]) / way; if (k > 0 && k < 1) bend = Math.max(bend, (G.under + 0.86 * G.ch + (ctx.phone ? 4 : 9) - lerp(from[1], to[1], k)) / Math.sin(Math.PI * k)); }
    return { x: lerp(from[0], to[0], f), y: lerp(from[1], to[1], f) + Math.sin(Math.PI * f) * bend, dead: s.room === 2 ? f : 0, room: s.room, moving: q < 1 };
  }
  function rooms(g) {
    if (v.rooms <= 0.01) return; const ph = ctx.phone, a = Math.min(v.a, 100), x = Math.min(100, a | 0), S = W.now(), n = [0, 0, 0], mid = G.mid, big = ph ? 24 : 40, s = ph ? 13 : 17;
    for (const p of PEOPLE) { let k = p.stay.length - 1; while (p.stay[k].a > a) k--; n[p.stay[k].room]++; }
    g.save(); g.globalAlpha = v.rooms;
    [['well', G.x0, G.y0], ['ill', G.x1, G.y0], ['dead', G.x0, G.y2]].forEach(([name, X, Y], k) => { const w = text(g, String(n[k]), X, Y - (ph ? 5 : 8), { size: big, weight: 800, face: 'display', color: theme.ink }); text(g, name, X + w + (ph ? 6 : 10), Y - (ph ? 5 : 8), { size: s, weight: 700, color: theme.ink }); });
    text(g, 'age', mid, G.under - (ph ? 40 : 74), { size: s, color: theme.ink2, align: 'center' }); text(g, String(Math.floor(a + 1e-6)), mid, G.under, { size: (ph ? 40 : 84) * (a < 100 ? 1 : 0.8), weight: 800, face: 'display', color: theme.age(a), align: 'center' });
    // arrows as wide as the rates: one pixel for one move in a hundred years lived
    const u = ph ? 0.55 : 1.05, gap = G.x1 - G.x0 - 10 * G.cw, l = mid - gap / 2 + (ph ? 5 : 14), r = mid + gap / 2 - (ph ? 3 : 10), y = G.y0 + 10 * G.ch * (ph ? 0.44 : 0.42), dy = Math.max(10 * G.ch * (ph ? 0.36 : 0.3), ph ? 60 : 84), per = q => (q < 0.0095 ? fmt.num(q * 100, 1) : fmt.int(q * 100)) + (ctx.box.w < 290 ? '%' : ctx.box.w < (ctx.box.h < 460 ? 620 : 580) ? ' of 100' : ' of 100 a year');
    const fat = (x0, y0, x1, y1, w) => { const L = Math.hypot(x1 - x0, y1 - y0), head = Math.min(L * 0.5, (ph ? 5 : 9) + w * 0.42), hw = w / 2 + (ph ? 3 : 6); g.save(); g.translate(x0, y0); g.rotate(Math.atan2(y1 - y0, x1 - x0)); g.beginPath(); g.moveTo(0, -w / 2); g.lineTo(L - head, -w / 2); g.lineTo(L - head, -hw); g.lineTo(L, 0); g.lineTo(L - head, hw); g.lineTo(L - head, w / 2); g.lineTo(0, w / 2); g.closePath(); g.fillStyle = theme.ink2; g.fill(); g.restore(); };
    const half = m => Math.max(1, m * 100 * u) / 2 + (ph ? 3 : 6), least = ph ? 23 : 34, under = m => Math.max(least, half(m) + s * 0.72 + 3), back = y + dy + under(S.onset[x]) - least; // words and the lower arrow make way for a wide one
    fat(l, y, r, y, Math.max(1, S.onset[x] * 100 * u)); fat(r, back, l, back, Math.max(1, S.recovery[x] * 100 * u));
    const say = (rows, X, Y, align) => rows.forEach((t, k) => text(g, t, X, Y + k * s * 1.2, { size: k ? (ph ? 13 : 15) : s, weight: k ? 500 : 700, color: k ? theme.ink2 : theme.ink, align }));
    say(['fall ill', per(S.onset[x])], mid, y + under(S.onset[x]), 'center'); say(['recover', per(S.recovery[x])], mid, back + under(S.recovery[x]), 'center');
    const yd = G.y0 + 10 * G.ch + (ph ? 5 : 12), ye = G.y2 - (ph ? 5 : 14); for (const [at, m] of [[G.x0 + (G.ch < 12 && ctx.box.w > 290 ? 5.6 : 6.6) * G.cw, S.mortH[x]], [G.x1 + 1.5 * G.cw, S.mortI[x]]]) { const X = at - Math.max(0, half(m) - (ph ? 10 : 20)); fat(X, yd, X, ye, Math.max(1, m * 100 * u)); say(['die', per(m)], X + Math.max(ph ? 9 : 18, half(m) + 4), (yd + ye) / 2 + (ph ? -1 : -2), 'left'); }
    g.restore();
  }

  // ---------------------------------------------------------------- the tapestry
  const rect = (k, of = R.v) => { const [x, y, w, h] = of.slice(k * 4, k * 4 + 4); return { x, y, w, h, X: a => x + (a / END) * w, Y: q => y - q * h }; };
  const sink = (fall, a) => smooth((fall * (END + SPAN) - a) / SPAN);

  /** the ink of a life between the ages `from` and `to`: a thick path and a thin one */
  function ink(l, r, T, F, fall, from, to, thick, thin) {
    const pitch = F.h / T.n, y = c => F.y - (lerp(r, l.y[c], sink(fall, c / 2)) + 0.5) * pitch, p = l.p;
    for (let k = 0; k < p.length - 1; k++) {
      const a = Math.max(p[k], from), b = Math.min(p[k + 1], to, END); if (p[k] >= to) break; if (b <= a) continue; const path = k % 2 ? thin : thick, c0 = Math.floor(a * 2 + 0.5), c1 = Math.max(c0, Math.ceil(b * 2 - 0.5) - 1); let c = Math.min(c0, COLS - 1), was = y(c), old = was;
      path.moveTo(F.X(a), was); while ((c += 2) <= Math.min(c1, COLS - 1)) { const now = y(c); if (Math.abs(now - was) > 0.05) { if (old === was) path.lineTo(F.X(Math.max(a, c / 2 - 0.75)), was); path.lineTo(F.X(c / 2 + 0.25), now); was = now; } old = now; } path.lineTo(F.X(b), was);
    }
  }
  /** all threads between two ages */
  function weft(g, T, F, fall, from, to) {
    const w = (F.h / T.n) * 0.74, thick = new Path2D(), thin = new Path2D(); T.L.forEach((l, r) => ink(l, r, T, F, fall, from, to, thick, thin));
    g.lineJoin = 'round'; g.strokeStyle = ageGradient(g, theme, F.X(0), F.X(100), 1, true); g.lineWidth = w; g.stroke(thick); g.lineWidth = Math.max(0.6, w / 3); g.stroke(thin);
  }
  /** Each panel has a picture of its threads as they lie loose and one of them sunk, painted once for the place where it comes to rest; on the way there the picture of the nearer size is stretched. While the ink sinks, only the ages at work are drawn */
  const pictures = [0, 1, 2].map(() => [ctx.plate(), ctx.plate()]), seat = [], apart = (F, E) => Math.abs(F.x - E.x) + Math.abs(F.y - E.y) + Math.abs(F.w - E.w) + Math.abs(F.h - E.h) > 1e-3; let woven = 0;
  function tapestry(g, T, F, n, { fall = 0, to = END, alpha = 1, told = 0, tips = false } = {}) {
    if (alpha <= 0.01) return; const rest = rect(n, R.b); if (!seat[n] || !apart(F, rest) || Math.abs(Math.log(F.h / rest.h)) < Math.abs(Math.log(F.h / seat[n].h))) seat[n] = rest;
    const w = (F.h / T.n) * 0.74, E = seat[n], front = fall * (END + SPAN), sunk = clamp(front - SPAN, 0, END), loose = Math.min(front, END), last = Math.min(to, END), kx = F.w / E.w, ky = F.h / E.h; T.id ||= ++woven; g.save(); g.globalAlpha *= alpha;
    const at = apart(F, E) ? [kx, 0, 0, ky, F.x - E.x * kx, F.y - E.y * ky] : undefined, box = [E.x - 1, E.y - E.h - 1, E.w + 2, E.h + 2];
    for (const [state, a, b] of [[0, loose, last], [1, 0, Math.min(sunk, last)]]) if (b > a) pictures[n][state](g, T.id, q => weft(q, T, E, state, 0, END), { box, x0: E.X(a), x1: E.X(b), at });
    if (loose > sunk && last > sunk && fall < 1) { const d = ctx.dpr, x0 = Math.round(F.X(sunk) * d) / d, x1 = Math.round(F.X(Math.min(loose, last)) * d) / d; g.save(); g.beginPath(); g.rect(x0, F.y - F.h - 1, x1 - x0, F.h + 2); g.clip(); weft(g, T, F, fall, sunk - 1, Math.min(loose + 1, last)); g.restore(); }
    if (tips) T.L.forEach((l, r) => { const end = l.p.at(-1); if (end <= Math.min(to, END)) dot(g, F.X(end), F.y - (r + 0.5) * (F.h / T.n), Math.min(4.5, w * 0.7), theme.age(end), theme.ground, 1); });
    const one = told > 0.01 ? T.L.findIndex(l => l.i === HERO) : -1, lit = st.hover?.T === T ? st.hover.r : -1;
    for (const [r, k] of [[one, told], [lit, 1]]) if (r >= 0) { const A = new Path2D(), B = new Path2D(); g.lineJoin = 'round'; ink(T.L[r], r, T, F, fall, 0, to, A, B); g.globalAlpha = alpha * k; g.strokeStyle = theme.ground; g.lineWidth = w + 5; g.stroke(A); g.stroke(B); g.strokeStyle = theme.ink; g.lineWidth = w * 1.2; g.stroke(A); g.lineWidth = Math.max(1, w * 0.4); g.stroke(B); }
    g.restore();
  }
  /** the exact curves of the model over the hundred lives: alive, and alive and well */
  const edges = (g, M, F, color, width, alpha = 1) => { if (alpha > 0.01) for (const f of [a => share(M.healthy, a, M) + share(M.ill, a, M), a => share(M.healthy, a, M)]) curve(g, END + 1, a => [F.X(a), F.Y(f(a))], color, width, { alpha }); };
  function axis(g, F, alpha, ticks = [0, 20, 40, 60, 80, 100]) { const ph = ctx.phone; ageStrip(g, F.X(0), F.X(100), F.y + (ph ? 4 : 7), theme, { height: ph ? 4 : 6, ticks, size: ph ? 13 : 14, alpha }); if (ticks) text(g, 'age', F.X(ph || F.w < 400 ? 10 : 6), F.y + (ph ? 24 : 30), { size: ph ? 13 : 14, color: theme.ink2, align: 'center', alpha }); }

  /** a stroke of thick or thin ink beside a number, instead of a legend */
  const sample = (g, x, y, thin, w = 30) => { const gr = g.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, theme.age(20)); gr.addColorStop(1, theme.age(75)); line(g, x, y, x + w, y, gr, thin ? 2 : 6); };
  function corner(g, F, rows, alpha) { // right-aligned in the empty corner above the curve
    if (alpha <= 0.01) return; const ph = ctx.phone, x = ctx.box.r; let y = F.y - F.h + (ph ? 4 : 10); g.save(); g.globalAlpha *= alpha;
    for (const [n, what, kind] of rows) { const s = ph ? 22 : 38, k = ph ? 13 : 16; if (!n && G.low) { text(g, what, x, F.y - F.h - 5, { size: k, weight: 600, color: theme.ink2, align: 'right' }); continue; } if (n) y += s * 0.8; const w = text(g, n, x, y, { size: s, weight: 800, face: 'display', color: theme.ink, align: 'right', halo: theme.ground }); if (kind != null) sample(g, x - w - (ph ? 26 : 42), y - s * 0.32, kind, ph ? 20 : 32); y += k * 1.15; text(g, what, x, y, { size: k, weight: 600, color: theme.ink2, align: 'right', halo: theme.ground }); y += ph ? 6 : 16; }
    g.restore();
  }
  /** the two inks by name, in the middle of their areas */
  const names = (g, F, alpha) => { const s = ctx.phone ? 17 : 30; text(g, 'well', F.X(33), F.Y(0.42), { size: s, weight: 800, face: 'display', color: theme.ground, align: 'center', halo: theme.age(32), haloWidth: 9, alpha }); text(g, 'ill', F.X(72), F.Y(0.64), { size: s, weight: 800, face: 'display', color: theme.ink, align: 'center', halo: theme.ground, haloWidth: 7, alpha }); };
  const signed = d => (Math.abs(d) < 0.05 ? '±0.0' : fmt.signed(d)), M0 = TODAY.M;

  // ---------------------------------------------------------------- layouts: [x, base, width, height] of the three panels in every step
  function layout(i) {
    const b = ctx.box, ph = ctx.phone, all = [b.x + (ph ? 2 : 6), b.b - (ph ? 26 : 34), b.w - (ph ? 4 : 8), b.h - (ph ? 30 : 42)];
    if (i === 3) { if (ctx.compact) { const h = b.h / 2, k = ph ? 32 : 74; const m = h - k - (ph ? 22 : 30); return [all[0], b.y + k + m, all[2], m, all[0], b.b - (ph ? 24 : 34), all[2], m, all[0], b.y + k + m, all[2], m]; } const w = (b.w - 44) / 2, y = b.b - 74, h = b.h - 74 - 96; return [b.x + 4, y, w, h, b.x + w + 48, y, w - 4, h, b.x + 4, y, w, h]; }
    if (i === 4) { const w = b.w * (ph ? 0.68 : ctx.compact ? 0.7 : 0.74), h = (b.h - (ph ? 22 : 30)) / 3; return [0, 1, 2].flatMap(k => [all[0], b.y + (k + 1) * h - (ph ? 7 : 14), w, h - (ph ? 12 : 26)]); }
    if (i === LAST) { const top = ph ? 26 : 56; const r = [all[0], all[1], all[2], all[3] - top]; return [...r, ...r, ...r]; }
    return [...all, ...all, ...all];
  }

  // ---------------------------------------------------------------- words on the panels
  const list = a => (a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a.at(-1) : a[0]);
  const story = p => { const s = []; for (let k = 1; k < p.length; k += 2) if (k + 1 < p.length) s.push([Math.floor(p[k]), Math.floor(p[k + 1])]); return s; };
  function tellHero(g, F) {
    if (v.tell <= 0.01) return; const ph = ctx.phone, r = TODAY.L.indexOf(hero), end = hero.p.at(-1), x = F.X(end) + (ph ? 5 : 12), y = F.y - (r + 0.5) * (F.h / N), s = ph ? 13 : 15;
    const rows = [...story(hero.p).map(([a, b], k) => `${k ? '' : 'ill '}${a} to ${b}`), `dies at ${Math.floor(end)}`]; g.save(); g.globalAlpha *= v.tell; dot(g, F.X(end), y, ph ? 3.4 : 5.5, theme.ink, theme.ground, 2);
    rows.forEach((t, k) => text(g, t, ctx.box.r, y - (rows.length - 1 - k) * s * 1.25 - (ph ? 9 : 4), { size: s, weight: 600, color: theme.ink, align: 'right', halo: theme.ground })); g.restore();
  }
  function worldWords(g, T, F, k) {
    const alpha = v.two * (k ? v.p1 : 1); if (alpha <= 0.01) return; const ph = ctx.phone, M = T.M, [name, S] = k ? ['Many short illnesses', W.short] : ['Few long illnesses', W.long], n = M.LH.reduce((s, L, x) => s + L * S.onset[x], 0), open = smooth((0.5 - v.loose) * 3), y = F.y - F.h;
    g.save(); g.globalAlpha *= alpha; const title = ctx.box.w < 290 ? 15 : ph ? 16 : 24;
    text(g, open > 0.5 ? name : k ? 'World two' : 'World one', F.x, y - (ph ? 8 : 40), { size: title, weight: 800, face: 'display', color: theme.ink, alpha: Math.abs(open * 2 - 1) });
    const sub = ph && ctx.box.w < 330 ? `${fmt.num(n, 1)} × ${fmt.num(M.unhealthyYears / n, n > 3 ? 1 : 0)} years` : `${fmt.num(n, 1)} per life, ${fmt.num(M.unhealthyYears / n, n > 3 ? 1 : 0)} years each`; ph ? text(g, sub, ctx.box.r, y - 8, { size: 13, color: theme.ink2, align: 'right', alpha: open }) : text(g, sub, F.x, y - 15, { size: 17, color: theme.ink2, alpha: open });
    const ax = F.X(80), p = share(M.ill, 80) / (share(M.ill, 80) + share(M.healthy, 80)); line(g, ax, F.y + (ph ? 4 : 7), ax, F.Y(share(M.ill, 80) + share(M.healthy, 80)) - (ph ? 6 : 12), theme.ink, ph ? 1.5 : 2);
    text(g, ph ? `at 80: ${fmt.pct(p)} ill` : `at 80: ${fmt.pct(p)} of the living are ill`, ctx.compact ? F.X(103) : ax, F.y + (ph ? 24 : ctx.compact ? 30 : 54), { size: ph ? 13 : 16, weight: 700, color: theme.ink, align: ctx.compact ? 'right' : 'center' });
    g.restore();
  }
  const NAMES = [['Illness starts', '5 years later'], ['The ill live as', 'long as the well'], ['Both, illness', '8 years later']];
  function futureWords(g, T, F, k) {
    if (v.three <= 0.01) return; const ph = ctx.compact || ctx.box.h < 500, f = v['f' + k], s = ctx.phone ? 13.5 : ph ? 15 : 18, y = F.y - F.h + (ph ? 8 : 16); g.save(); g.globalAlpha *= v.three; const al = ph ? 'right' : 'left', X = ph ? ctx.box.r : ctx.box.r - 176;
    const foot = G.low; if (k === (foot ? 2 : 0)) text(g, ph ? 'thin: today' : 'thin lines: today', ctx.box.r - (ph ? 0 : 14), foot ? F.y + 21 : y + (ctx.phone ? 71 : ph ? 78 : 134), { size: ph ? 13 : 15, color: theme.ink2, align: 'right', halo: theme.ground });
    NAMES[k].forEach((t, n) => text(g, t, X, y + n * s * 1.2, { size: s, weight: 700, color: theme.ink, align: al, halo: theme.ground }));
    [[T.M.e0 - M0.e0, 'life'], [T.M.unhealthyYears - M0.unhealthyYears, 'ill']].forEach(([d, what], n) => { const yy = y + s * 1.2 + (ph ? 21 : 42) + n * (ph ? 20 : 36), big = ph ? 17 : 32; if (ph) { const w = text(g, what, X, yy, { size: 13, color: theme.ink2, align: 'right', alpha: f, halo: theme.ground }); text(g, signed(d), X - w - 5, yy, { size: big, weight: 800, face: 'display', color: theme.ink, align: 'right', alpha: f, halo: theme.ground }); } else { const w = text(g, signed(d), X, yy, { size: big, weight: 800, face: 'display', color: theme.ink, alpha: f }); text(g, n ? 'years ill' : 'years of life', X + Math.max(w, 78) + 8, yy, { size: 15, color: theme.ink2, alpha: f }); } });
    g.restore();
  }
  /** the two tasks of the last step, answered on the stage */
  function verdict(M) {
    const life = M.e0 - M0.e0, well = M.healthyYears - M0.healthyYears, ill = M.unhealthyYears - M0.unhealthyYears, L = later.value, ph = ctx.compact;
    if (life >= 2.95 && ill < 0.05 && ph) return `+${fmt.num(life, 1)} years, none ill${heal.value > 1 ? '' : `: delay ${L} years`}`;
    if (life >= 2.95 && ill < 0.05) return `${fmt.num(life, 1)} more years, none of them ill` + (heal.value > 1 ? '.' : `. It took ${L} years of delay.`);
    if (life >= 2.95 && well < 1) return `${fmt.num(life, 1)} more years, ${fmt.num(ill, 1)} of them ill` + (ph ? '' : '. Now delay illness.');
    if (Math.abs(life) < 0.05 && Math.abs(ill) < 0.05) return ph ? 'Today: the rates of 2023' : 'Today: a hundred lives at the rates of 2023';
    return `${signed(life)} years${ctx.box.w < 290 ? '' : ' of life'}: ${signed(well)} well, ${signed(ill)} ill`;
  }

  function say(g, t, x) { // in two lines where one would run into the text of the step
    const ph = ctx.phone, o = { size: ph ? 16 : 26, weight: 800, face: 'display', color: theme.ink, alpha: v.play }; g.save(); g.font = font(o.size, 800, 'display'); const cut = t.indexOf('. ') + 1, two = cut && !ph && x + g.measureText(t).width > ctx.box.r; g.restore();
    if (two) { o.size = 23; text(g, t.slice(0, cut), x, ctx.box.y + 6, o); text(g, t.slice(cut + 1), x, ctx.box.y + 34, o); } else text(g, t, x, ctx.box.y + (ph ? 8 : 20), o);
  }

  function frame() {
    const g = ctx.g, ph = ctx.phone, i = ctx.step; g.clearRect(0, 0, ctx.W, ctx.H);
    if (st.film && (!clock.playing || (i === 0 && v.a >= FILM))) { st.film = false; clock.play(false); }
    if (v.target('rest') !== (clock.playing ? 0 : 1)) v.to({ rest: clock.playing ? 0 : 1 }, { dur: clock.playing ? 1 : 500, ease: 'out' }); // a hop that has begun is finished when the film stops
    rooms(g);
    const F0 = rect(0), few = ctx.phone ? 4 : 2, three = v.three > 0.02 && i === 4 || i === 4 && v.w < 0.5;
    const T0 = v.w > 0.5 ? cloth(0, 'long', () => W.long, 'long', ctx.compact ? 2 : 1) : i === 4 ? future(0, mixed(0), few) : i === LAST ? future(0, { later: v.later, heal: v.heal, die: v.die }, 1) : TODAY;
    const upright = 1 - ease.inOut(v.lay), k = lerp(1, Math.min(1, F0.h / F0.w, (F0.w - 4) / (F0.h + 8)), upright) * (1 - 0.16 * Math.sin(Math.PI * upright)), turn = (-Math.PI / 2) * upright, px = F0.x + upright * F0.h * k, py = F0.y;
    const grown = v.a * v.out, fall = i >= 3 ? v.loose : v.fall;
    if (v.out > 0.001) {
      g.save(); g.translate(px, py); g.rotate(turn); g.scale(k, k); g.translate(-F0.x, -F0.y);
      tapestry(g, T0, F0, 0, { fall: v.w > 0.5 || i < 3 ? fall : 1, to: v.out < 1 ? grown : v.a >= 105.9 ? 200 : v.a, told: v.tell, tips: v.out >= 1 }); ageStrip(g, F0.X(0), F0.X(100), F0.y + (ph ? 4 : 7), theme, { height: ph ? 4 : 6, alpha: v.out * (1 - v.three) }); g.restore();
    }
    if (v.out < 1) { // the people themselves, in their rooms or on their way to the ends of their lines
      const c = Math.cos(turn), s = Math.sin(turn); for (const p of PEOPLE) {
        const w = whereabouts(p, v.a), r = TODAY.L.indexOf(p), e = ease.inOut(clamp(v.out * 1.5 - (0.5 * r) / N)), end = p.p.at(-1), a = Math.min(end, v.a), lx = (F0.X(Math.min(end, grown)) - F0.x) * k, ly = -(r + 0.5) * (F0.h / N) * k;
        const x = lerp(w.x, px + lx * c - ly * s, e), y = lerp(w.y - (w.dead ? 0 : 0), py + lx * s + ly * c, e), small = Math.max(w.dead, e), tall = G.ch * 0.84, col = p.i === HERO ? theme.ink : theme.age(a);
        if (small < 0.5) person(g, x, y, tall * (1 - small * 1.6), a, col); else dot(g, x, y, lerp(ph ? 1.4 : 3, lerp(G.r, ph ? 1.6 : 3.4, e), smooth(small * 2 - 1)), col);
      }
    }
    const labels = v.lay * (1 - v.two) * (1 - v.three) * (1 - v.p2) * v.out; if (labels > 0.01) axis(g, F0, labels);
    // the cut that runs through the ages, one survey after the other
    const a = v.fall * (END + SPAN) - 2; if (i < 3 && a > 0 && a < 101) { const x = F0.X(a); line(g, x, F0.y, x, F0.y - F0.h, theme.ink, 2); text(g, String(Math.floor(a)), x, F0.y - F0.h - 7, { size: ph ? 14 : 18, weight: 700, color: theme.ink, align: 'center' }); }
    if (v.sum > 0.01) { edges(g, M0, F0, theme.ink, ph ? 1.6 : 2.5, v.sum); names(g, F0, v.sum); corner(g, F0, [[fmt.num(M0.healthyYears, 1), 'years well', 0], [fmt.num(M0.unhealthyYears, 1), 'years ill', 1], [fmt.num(M0.e0, 1), G.low ? 'in all' : 'years of life']], v.sum); }
    if (v.tell > 0.01) { const s = ph ? 13 : 16, x = ctx.box.r; g.save(); g.globalAlpha = v.tell; ['well', 'ill', 'death'].forEach((t, n) => { const y = F0.y - F0.h + (G.low ? 5 + n * 15.5 : (n + 0.6) * s * 1.7), w = text(g, t, x, y, { size: s, weight: 600, color: theme.ink2, align: 'right' }); n < 2 ? sample(g, x - (ph ? 62 : 82), y - s * 0.32, n, ph ? 22 : 32) : dot(g, x - (ph ? 51 : 66), y - s * 0.32, ph ? 2.5 : 4, theme.age(75)); }); g.restore(); tellHero(g, F0); }
    // two worlds
    if (v.w > 0.5) { const T1 = cloth(1, 'short', () => W.short, 'short', ctx.compact ? 2 : 1), F1 = rect(1); tapestry(g, T1, F1, 1, { fall: v.loose, alpha: v.p1, tips: true });
      [[T0, F0], [T1, F1]].forEach(([T, F], n) => { const on = n ? v.p1 : 1; axis(g, F, v.two * on, ph ? [0, 40] : ctx.compact ? [0, 20, 40] : [0, 20, 40, 60]); if (n) ageStrip(g, F.X(0), F.X(100), F.y + (ph ? 4 : 7), theme, { height: ph ? 4 : 6, alpha: on }); edges(g, T.M, F, theme.ink, ph ? 1.4 : 2, smooth((v.loose - 0.6) * 4) * v.two); worldWords(g, T, F, n); }); }
    // three futures
    if (i === 4) for (const n of [0, 1, 2]) { const T = n ? future(n, mixed(n), few) : T0, F = rect(n); if (v.w > 0.5) continue; if (n) tapestry(g, T, F, n, { fall: 1, alpha: v['p' + n], tips: true }); const on = n ? v['p' + n] : 1; edges(g, T.M, F, theme.ink, ph ? 1.4 : 2.2, on * v.three); edges(g, M0, F, theme.ink, ph ? 0.8 : 1.1, 0.75 * on * v.three); ageStrip(g, F.X(0), F.X(100), F.y + (ph ? 2 : 4), theme, { height: ph ? 3 : 5, alpha: on, ticks: n === 2 ? [0, 20, 40, 60, 80, 100] : null, size: ph ? 13 : 14 }); futureWords(g, T, F, n); }
    if (i === LAST) { const M = T0.M; edges(g, M, F0, theme.ink, ph ? 1.6 : 2.5, v.play); edges(g, M0, F0, theme.ink, ph ? 0.9 : 1.2, 0.8 * v.play); corner(g, F0, [[fmt.num(M.healthyYears, 1), 'years well', 0], [fmt.num(M.unhealthyYears, 1), 'years ill', 1], [fmt.num(M.e0, 1), G.low ? 'in all' : 'years of life'], ['', ctx.compact || ctx.box.w < 640 || ctx.box.h < 560 ? 'thin: today' : 'thin lines: today']], v.play); say(g, verdict(M), F0.x); }
    return st.film || clock.playing;
  }
  const mixed = n => { const p = FUTURES[n], f = v['f' + n]; return { later: p.later * f, heal: 1, die: lerp(1, p.die, f) }; };

  // ---------------------------------------------------------------- the reader's hand
  function read(p) {
    ctx.tip.hide(); st.hover = null; const i = ctx.step, F = [rect(0), rect(1)]; ctx.invalidate(); if (i < 1 || i === 4 || v.out < 1 || v.lay < 1) return;
    for (const n of i === 3 ? [0, 1] : [0]) {
      const f = F[n], T = i === 3 || i === LAST ? kept[n] : TODAY, a = ((p.x - f.x) / f.w) * END, q = (f.y - p.y) / f.h; if (!T || a < 0 || a > 103 || q < 0 || q > 1) continue;
      if ((i === 3 ? v.loose : v.fall) > 0.5) { const [w, s] = [share(T.M.healthy, a, T.M), share(T.M.ill, a, T.M)].map(x => Math.round(x * 100)); return ctx.tip.show(p.x, p.y, `<b>At ${Math.floor(a)}, of 100 born</b><br>${w} well, ${s} ill, ${100 - w - s} dead`); }
      const r = Math.floor(q * T.n), l = T.L[r], end = l?.p.at(-1); if (!l || a > end + 2) return; st.hover = { T, r }; const m = Math.floor(l.p.length / 2) - (l.p.length % 2 ? 0 : 1), y = illYears(l.p);
      return ctx.tip.show(p.x, f.y - (r + 0.5) * (f.h / T.n), `<b>${m ? `Ill ${m === 1 ? 'once' : m === 2 ? 'twice' : m + ' times'}, ${fmt.num(y, y < 10 ? 1 : 0)} years in all` : 'Never ill'}</b><br>dies at ${Math.floor(end)}`);
    }
  }
  ctx.onPointer({ move: read, tap: read, leave: () => { ctx.tip.hide(); st.hover = null; ctx.invalidate(); } });

  const clock = ui.scrub(ctx.controls('.film'), { label: 'Age', min: 0, max: 100, step: 0.5, value: 0, speed: 7, format: a => String(Math.floor(a + 1e-6)), on: a => { if (st.film && ctx.still) clock.set((a = FILM)); if (!clock?.playing) st.film = false; if (ctx.step === 0) v.set({ a }); } }); // motion switched off during the film: its last picture, not that of the slider
  const reading = ui.choice(ctx.controls('.reading'), { label: 'Read the ink', options: [['person', 'person by person'], ['age', 'age by age']], value: 'person', on: x => v.to({ loose: x === 'age' ? 1 : 0 }, { dur: 2200, ease: 'linear' }) });
  const box = ctx.controls('.play'), set = k => x => v.to({ [k]: x }, { dur: 120, ease: 'linear' });
  const later = ui.range(box, { label: 'Illness starts later by', min: 0, max: 10, step: 0.5, value: 0, format: x => (x ? `${x} ${x === 1 ? 'year' : 'years'}` : 'as today'), on: set('later') });
  const heal = ui.range(box, { label: 'Recovery', min: 1, max: 2, step: 0.05, value: 1, format: x => (x > 1 ? `${fmt.num(x, 2)} times as fast` : 'as today'), on: set('heal') });
  const die = ui.range(box, { label: 'The ill die at', min: 0, max: 1, step: 0.05, value: 0, format: x => (x === 1 ? 'the rate of the well' : `${fmt.num(2 - x, 2)} times the rate of the well`), on: x => set('die')(1 - x / 2) });
  ui.button(ui.row(box), { label: 'Back to today', kind: 'quiet', icon: 'again', on: () => { for (const [c, x] of [[later, 0], [heal, 1], [die, 0]]) c.set(x, true); } });

  ctx.numbers(() => ({ caption: 'The model in seven versions. Years per newborn; an illness here is a spell of any length with health limits', head: ['Rates', 'Life', 'Well', 'Ill', 'Ill, share of life', 'Well / ill / dead at 65', 'at 80'],
    rows: [['Today, EU 2023', W.now()], ['Illness starts 5 years later', W.now(FUTURES[0])], ['Recovery twice as fast', W.now({ heal: 2 })], ['The ill die at the rate of the well', W.now(FUTURES[1])], ['The same, illness 8 years later', W.now(FUTURES[2])], ['World of few long illnesses', W.long], ['World of many short illnesses', W.short]].map(([name, S]) => { const M = demog.multistate(S), at = x => [M.healthy[x], M.ill[x], M.dead[x]].map(q => fmt.int(q * 100)).join(' / '); return [name, fmt.num(M.e0, 1), fmt.num(M.healthyYears, 1), fmt.num(M.unhealthyYears, 1), fmt.pct(M.unhealthyYears / M.e0), at(65), at(80)]; }) }));

  const SAY = ['Three rooms: well, ill and dead. A hundred people grow up together and move between them. At 78 more are ill than well.', 'A hundred lives as horizontal lines, the longest at the bottom, thick while well and thin while ill. The thin stretches are scattered and end again.', 'The same ink sorted at every age: below, those who are well, 64.5 years each; above them, those who are ill, 17.0 years each.',
    '', 'Three futures against today: illness starts later, the ill live longer, and both.', 'The tapestry of a hundred lives with sliders for onset, recovery and survival of the ill.'];
  function step(i, prev) {
    ctx.tip.hide(); st.hover = null; ctx.describe(SAY[i]); clock.play(false); st.film = false;
    const on = c => (c ? 1 : 0), first = !(prev > 0);
    if (i === 0) { v.to({ out: 0 }, { dur: 1200 }); v.to({ lay: 0 }, { delay: 1200, dur: 1 }); v.to({ rooms: 1 }, { delay: first ? 0 : 700, dur: 600 }); if (first && !ctx.still) { clock.set(0, true); st.film = true; clock.play(true); } else { clock.set(FILM); v.to({ a: FILM }, { dur: first ? 1 : 700 }); } }
    else { const fresh = v.out < 1 && i === 1; v.to({ rooms: 0 }, { dur: 400 }); v.to({ out: 1 }, { dur: i === 1 ? 1500 : 500 }); v.to({ lay: 1 }, fresh ? { delay: 1600, dur: 900, ease: 'linear' } : { dur: 1 }); v.to({ a: 106 }, fresh ? { delay: 2500, dur: 1300 } : { dur: 1 }); }
    v.to({ tell: on(i === 1) }, { delay: i === 1 ? (prev === 0 ? 3500 : 900) : 0, dur: 500 });
    v.to({ fall: on(i >= 2) }, i === 2 && prev === 1 ? { delay: 300, dur: 3400, ease: 'linear' } : { dur: i > 2 ? 1 : 1400 }); v.to({ sum: on(i === 2) }, { delay: i === 2 ? (prev === 1 ? 3500 : 900) : 0, dur: i === 2 ? 600 : 250 });
    // the worlds change places with today, and back, while the ink is sunk and nobody can see it
    if (i === 3) { reading.set('person'); v.to({ w: 1 }, { dur: 1 }); v.to({ loose: 1 }, { dur: 1 }); v.to({ loose: 0 }, { delay: 2000, dur: 2600, ease: 'linear' }); } else { v.to({ loose: 1 }, { dur: 450 }); v.to({ w: 0 }, { delay: prev === 3 ? 450 : 0, dur: 1 }); }
    v.to({ p1: on(i === 3 || i === 4) }, { dur: i === 3 || i === 4 ? 200 : 700, delay: 0 }); v.to({ p2: on(i === 4) }, { dur: 500 }); v.to({ two: on(i === 3) }, { delay: i === 3 ? 900 : 0, dur: i === 3 ? 500 : 250 });
    v.to({ three: on(i === 4) }, { delay: i === 4 ? 1400 : 0, dur: i === 4 ? 500 : 250 }); for (const n of [0, 1, 2]) v.to({ ['f' + n]: on(i === 4) }, i === 4 ? { delay: 2000 + n * 900, dur: 1100 } : { dur: 1 }); v.to({ play: on(i === LAST) }, { delay: i === LAST ? 800 : 0, dur: 400 });
    R.to(layout(i), { dur: prev == null || prev < 1 ? 1 : 1100, delay: prev === 3 ? 450 : 0 });
  }
  function resize() {
    const b = ctx.box, ph = ctx.phone, head = ph ? 26 : 50, cw = Math.min((b.w * (ph ? 0.49 : 0.46)) / 10, 46), low = ph ? 54 : 112, gap = ph ? 52 : 92, ch = (b.h - head - low - gap) / 10;
    G = { cw, ch, x0: b.x, x1: b.r - 6 * cw, y0: b.y + head, y2: b.b - low, dw: b.w / 25, dh: low / 4, r: ph ? 4.2 : 8.5 }; Object.assign(G, { mid: (G.x0 + 10 * cw + G.x1) / 2, under: G.y0 + (ph ? 26 : 22), wide: ph ? 24 : 52, low: ph && (b.h < 345 || b.w < 290) }); R.set(layout(Math.max(0, ctx.step)));
    const up = ctx.compact; ctx.out('one', up ? 'Above,' : 'On the left'); ctx.out('two', up ? 'Below,' : 'On the right');
    SAY[3] = `Two worlds with the same share of ill people at every age. ${up ? 'Above' : 'On the left'} few long illnesses, ${up ? 'below' : 'on the right'} many short ones.`; if (ctx.step === 3) ctx.describe(SAY[3]);
  }
  resize();
  return { step, frame, resize };
}
