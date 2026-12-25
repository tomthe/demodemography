// Chapter 6: the comparison trap. One geometry from the first step to the last: a horizon, country A above it, country B below it,
// the totals at the left, the ages to the right.
// A bar is one year of age: width = share of the population, height = death rate, so area = deaths. The same area poured into a column
// 1/17 as wide is the crude rate. Between the two skylines a cloth ties equal ages together: its upper edge is A's thousand people in
// order of age, its lower edge B's. Standardising straightens the cloth: only widths change.

import { clamp, lerp, ease, smooth, sum, mix, linear, fmt, font, text, line, dot, arrow, area, axisX, axisY, ageStrip, ageGradient, roundRect, wrap, data, demog } from '../kit/index.js';

const N = 101, OLD = 90, YEAR = 2023; // from age 90 on all bars share one height, the death rate of everybody aged 90 or older

// Share of country pairs, in percent, that the crude rate puts in the wrong order, 1950 to 2023. Pairs of the 161 countries with at least a million people
// in which one has the lower death rate at each of the 101 ages (4,062 to 6,109 pairs a year). Computed from data/c; too heavy to repeat in the browser.
const WRONG = [1, 1.2, 1.4, 1.5, 1.3, 1.5, 1.7, 2.1, 1.7, 2, 2.4, 2.8, 3, 3, 4.3, 4, 4.6, 5.7, 6.3, 6.8, 7.1, 7.8, 8.4, 8.7, 9.3, 8.9, 9.1, 11, 11.2, 11.7, 12.3, 12.1, 12.7, 13, 15.3, 15.4, 16.4, 17.4, 17.4, 17.8, 18.2, 17.9, 18.1, 18, 18.6, 19.4, 19.3,
  20.1, 20.8, 20.7, 22.2, 22.7, 23.5, 24.6, 25, 26.1, 27.7, 29.1, 30.2, 31.9, 31.5, 34.1, 35.6, 37.1, 37.9, 39.8, 42.4, 43, 44.2, 46.5, 53.8, 55, 54.3, 55.1];

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;
  const P = {}; // id -> {m: rates per 1,000, h: the same with one rate from 90 on, c: share of the population}
  async function get(id) {
    if (P[id]) return P[id]; const c = await data.country(id), pop = c.pop(YEAR), all = sum(pop), m = Array.from(c.mx(YEAR), r => r * 1000);
    const top = w => { let d = 0, q = 0; for (let a = OLD; a < N; a++) { d += w[a] * m[a]; q += w[a]; } return d / q; }, roof = top(pop) || top(P.WLD.c); // in Nauru nobody is that old: there the ages of the world stand in
    return (P[id] = { id, name: c.name, the: c.the, e0: c.at('e0', YEAR), m, h: m.map((r, a) => (a < OLD ? r : roof)), c: Array.from(pop, p => p / all) });
  }
  await Promise.all(['DEU', 'EGY', 'WLD'].map(get));

  // side 0 is above the horizon, side 1 below
  const S = [0, 1].map(() => ({ m: ctx.series(N), h: ctx.series(N), c: ctx.series(N) })), std = ctx.series(N);
  const v = ctx.values({ crowd: 1, beads: 0, axis: 0, turn: 0, grow: 0, tall: 0, own: 0, mix: 0, pour: 0, sky: 1, fall: 0, trail: 0, words: 1, cloud: 0, join: 0, zoom: 0, u: 14, k: 0.8, old: 0 });
  const st = { ids: ['DEU', 'EGY'], std: 'WLD', guess: null, far: 0, year: YEAR };

  function put(ids, s, dur = 900) {
    ids.forEach((id, i) => { for (const k of ['m', 'h', 'c']) dur && S[i].id ? S[i][k].to(P[id][k], { dur }) : S[i][k].set(P[id][k]); S[i].id = id; });
    dur ? std.to(P[s].c, { dur }) : std.set(P[s].c); st.shown = s;
    v.to(room(ids, s), { dur });
  }
  const rate = (id, s) => { const m = P[id].m, c = P[s].c; let t = 0; for (let a = 0; a < N; a++) t += m[a] * c[a]; return t; };

  // ---------------------------------------------------------------- geometry
  let Q = {};
  /** the two scales: k, pixels of skyline per death per 1,000, and u, pixels of the total column. The column is 17 times as narrow as the skyline; where a total
   *  would not fit, it becomes lower and wider, and at last the skyline lower, so that both always have the same area. Beyond the column stands the name; in small windows Q.head is high enough for a name of one row, and further rows need more */
  function room(ids, s) {
    if (!Q.half) return {}; const top = Math.max(...ids.flatMap(id => [rate(id, id), rate(id, s)])), k = (Q.half - (ctx.phone ? 10 : 18)) / Math.max(370, ...ids.map(id => P[id].h[N - 1])), u = Math.min(17 * k, (Q.half - Q.head - Math.max(0, ...ids.map(id => (rows(P[id].name).length - 1) * Q.long * 1.2 - (ctx.compact ? 9 : 49)))) / top);
    return { u, k: Math.min(k, (u * (Q.side - (ctx.phone ? 12 : 26))) / Q.W) };
  }
  const rows = name => wrap(ctx.g, name, Q.side + 8, font(Q.long, 700)); // a long name takes two or three
  function layout() {
    const b = ctx.box, ph = ctx.phone, co = ctx.compact, side = ph ? 76 : co ? 128 : 150, gap = ph ? 60 : co ? 84 : 116, thin = ph ? 22 : 30, half = b.h / 2 - gap / 2, wide = b.h / 2 - thin / 2, head = ph ? 58 : co ? 74 : 96;
    const L = Math.min((wide - head) / 0.692, (wide - (ph ? 20 : 28)) / 0.88);
    Q = { side, x0: b.x + side, W: b.w - side, cy: b.cy, gap, thin, half, head, L, u1: L / 17.74, k: v.k, num: ph ? 25 : co ? 34 : 46, name: ph ? 15 : 21, long: ph ? 13 : 16, small: ph ? 13 : 14 };
  }
  const X = [new Float64Array(N + 1), new Float64Array(N + 1)], T = [0, 0], part = [new Float64Array(N), new Float64Array(N)]; // edges of the bars in 0..1, totals, contributions by age
  function measure() {
    for (const i of [0, 1]) { const { m, c } = S[i], to = std.v; let x = 0, t = 0, all = 0; for (let a = 0; a < N; a++) all += lerp(c.v[a], to[a], v.mix);
      for (let a = 0; a < N; a++) { const w = lerp(c.v[a], to[a], v.mix) / all; X[i][a] = x; x += lerp(1 / N, w, v.own); part[i][a] = w * m.v[a]; t += part[i][a]; } X[i][N] = x; T[i] = t; }
  }
  const sgn = i => (i ? 1 : -1), px = (i, a) => Q.x0 + X[i][a] * Q.W;
  const gapNow = () => lerp(Q.thin, Q.gap, v.own) / 2, edge = i => Q.cy + sgn(i) * gapNow(), unit = () => lerp(Q.u1, v.u, v.tall), colW = () => lerp(ctx.phone ? 16 : 30, (Q.W * Q.k) / v.u, v.tall);
  const tall = (i, a) => { const m = S[i].m.v[a], n = S[1 - i].m.v[a]; return lerp((Q.L * m) / (m + n || 1), S[i].h.v[a] * Q.k, v.tall); };
  const rise = a => ease.out(clamp(v.grow * 1.7 - (a / N) * 0.7));

  // ---------------------------------------------------------------- step 0: a thousand people each, some of whom died
  let crowd = null;
  function people() { const rng = demog.rng(7), take = n => { const s = new Set(); while (s.size < n) { const j = Math.floor(rng() * 1000), c = j % 50; if (c > 2 && c < 48 && ![j - 1, j + 1, j - 50, j + 50, j - 49, j + 49, j - 51, j + 51].some(x => s.has(x))) s.add(j); } return [...s].sort((a, b) => (a % 50) - (b % 50)); }; return [take(12), take(5)]; }
  function drawCrowd(g) {
    if (v.crowd <= 0.004) return; crowd ||= people(); const cols = 50, d = Q.W / cols, dy = Math.min(d, (Q.half - 10) / 20), r = Math.min(d, dy) * 0.34, sink = 1 - v.crowd;
    for (const i of [0, 1]) {
      const at = j => { const c = j % cols, k = smooth(clamp(sink * 1.5 - (c / cols) * 0.5)); return [Q.x0 + (c + 0.5) * d, edge(i) + sgn(i) * (Math.floor(j / cols) + 0.7) * dy * (1 - k) - sgn(i) * k * gapNow()]; };
      g.save(); g.fillStyle = theme.ink; g.globalAlpha = 0.34 * clamp(v.crowd * 3); g.beginPath();
      for (let j = 0; j < 1000; j++) { if (crowd[i].includes(j)) continue; const [x, y] = at(j); g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); } g.fill(); g.restore();
      const w = ctx.phone ? 16 : 30, u = Q.u1, big = Math.min(u, w) * 0.4; g.save(); g.globalAlpha = clamp(v.crowd * 2);
      crowd[i].forEach((j, n) => { const p = ease.inOut(clamp((v.beads * 3400 - 350 - n * 165) / 1150)), [x, y] = at(j); if (p < 1) { g.strokeStyle = theme.ink; g.lineWidth = 1; } dot(g, lerp(x, ctx.box.x + w / 2, p), lerp(y, edge(i) + sgn(i) * (n + 0.5) * u, p), lerp(r, big, smooth(p * 1.4)), theme.ink); });
      g.restore();
    }
  }

  // ---------------------------------------------------------------- the axis lies down, then it is woven into the cloth
  function drawAxis(g) {
    if (v.axis <= 0.01 || v.turn >= 1) return; const k = v.turn, len = lerp(Math.min(Q.half, Q.W), Q.W, k); g.save(); g.globalAlpha *= v.axis; g.translate(Q.x0, edge(0) + gapNow()); g.rotate((-Math.PI / 2) * (1 - k));
    ageStrip(g, 0, len, -gapNow(), theme, { height: gapNow() * 2 }); g.restore();
    for (const a of [20, 40, 60, 80]) { const r = (len * (a + 0.5)) / N, th = (Math.PI / 2) * (1 - k); text(g, String(a), Q.x0 + Math.cos(th) * r, Q.cy - Math.sin(th) * r + 5, { size: Q.small, weight: 700, align: 'center', color: a < 45 ? theme.ink : theme.ground, alpha: v.axis }); }
  }
  function drawCloth(g) {
    if (v.turn < 1 || v.sky <= 0.01) return; const y0 = edge(0), y1 = edge(1), mid = Q.cy, pale = 0.62 * v.own; g.save(); g.globalAlpha *= v.sky;
    const thread = (a, move) => { const p = px(0, a), q = px(1, a); if (move) { g.moveTo(p, y0); g.bezierCurveTo(p, mid, q, mid, q, y1); } else { g.lineTo(q, y1); g.bezierCurveTo(q, mid, p, mid, p, y0); } };
    for (let a = 0; a < N; a++) { g.beginPath(); thread(a, true); const p = a + 1 < N ? 0.6 : 0, q = px(1, a + 1) + p, r = px(0, a + 1) + p; g.lineTo(q, y1); g.bezierCurveTo(q, mid, r, mid, r, y0); g.closePath(); g.fillStyle = mix(theme.age(a), theme.ground, pale); g.fill(); }
    if (v.own > 0.01) for (let a = 5; a < N; a += 5) { g.beginPath(); thread(a, true); g.strokeStyle = theme.age(a, (a % 10 ? 0.35 : 0.95) * v.own); g.lineWidth = a % 10 ? 1 : 1.6; g.stroke(); }
    let last = -99; for (const a of [0, 20, 40, 60, 80]) { const x = lerp(px(0, a), px(1, a), 0.5) + (a ? lerp((Q.W / N) * 0.5, 0, v.own) : ctx.phone ? 5 : 9); if (!a && v.own < 0.5 && ctx.phone) continue; if (x - last < 26 || x > Q.x0 + Q.W - 9) continue; last = x;
      const col = a < 45 ? theme.ink : mix(theme.ground, theme.ink, v.own); text(g, a ? String(a) : ctx.phone ? '0' : 'age 0', x, mid + 5, { size: ctx.phone ? 13 : 15, weight: 700, align: a ? 'center' : 'left', color: col, halo: v.own > 0.6 ? mix(theme.age(a), theme.ground, 0.62) : null, haloWidth: 5 }); }
    g.restore();
  }

  // ---------------------------------------------------------------- the skylines
  function drawBars(g) {
    if (v.sky <= 0.01 || v.grow <= 0.001) return;
    for (const i of [0, 1]) {
      const y = edge(i), s = sgn(i); rails(g, i);
      for (let a = 0; a < N; a++) { const x = px(i, a), w = px(i, a + 1) - x, hh = tall(i, a) * rise(a) * v.sky; g.fillStyle = theme.age(a); g.fillRect(x, y, w > 4 ? w - 0.6 : w + (a < N - 1 ? 0.4 : 0), s * hh); }
      const w90 = px(i, N) - px(i, OLD); if (w90 < 1.2 && v.tall > 0.5) { g.fillStyle = theme.age(95); g.fillRect(px(i, N) - 1.2, y, 1.2, s * tall(i, OLD) * v.sky); }
    }
    equal(g); eighties(g);
  }
  /** a fine line at the height of three roofs: when the widths change, every roof slides along its line. Below the cloth the label of 90 stands inside its line and the others outside, so they need twice the room */
  function rails(g, i) {
    const k = smooth(v.tall * 3 - 2) * v.sky * v.own; if (k <= 0.01) return; const s = sgn(i), y = edge(i), said = !i && turned(g); g.save(); g.globalAlpha *= k; let last = -99;
    for (const a of ctx.phone ? [80, OLD] : [70, 80, OLD]) {
      const hh = S[i].h.v[a] * Q.k, yy = y + s * hh, x = (px(i, a) + px(i, a === OLD ? N : a + 1)) / 2; if (hh - last < Q.small + 4 || (i && a < OLD && S[i].h.v[OLD] * Q.k - hh < Q.small * 2 + 6)) continue; last = hh; if (said && yy > said.y - said.size && yy - Q.small < said.end + 8) continue; // the sentence stands there
      line(g, Q.x0, yy, Q.x0 + Q.W, yy, theme.rule, 1.2); dot(g, x, yy, ctx.phone ? 2 : 2.6, theme.ink);
      text(g, `${a === OLD ? '90 and older' : (ctx.phone ? 'at ' : 'at age ') + a}: ${fmt.int(S[i].h.v[a])}${a === OLD && !ctx.phone ? ' deaths per 1,000' : ''}`, Q.x0 + (ctx.phone ? 14 : 24), yy + (s < 0 || a === OLD ? -5 : Q.small + 1), { size: Q.small, color: theme.ink2, weight: 500, halo: theme.ground });
    }
    g.restore();
  }
  /** step 1: where every bar would end if the two countries had the same rate */
  function equal(g) {
    const k = smooth(v.grow * 3 - 2) * (1 - smooth(v.tall * 3)); if (k <= 0.01) return; const y = edge(0) - Q.L / 2; g.save(); g.globalAlpha *= k;
    line(g, ctx.box.x + 40, y, Q.x0 + Q.W, y, theme.ink3, 1.5); text(g, ctx.phone ? 'bars would reach here if rates were equal' : 'every bar would reach up to here if the two rates were equal', Q.x0 + Q.W, y - 9, { size: Q.small, color: theme.ink2, align: 'right', weight: 600 });
    const down = Math.max(0, tall(1, 20) - tall(1, 1) + (ctx.phone ? 17 : 22)); // on a low stage the first row moves down, because its words run on under the second number
    for (const a of [1, 20, 50, 75, 100]) { const x = px(1, a) + Q.W / N / 2, yy = edge(1) + tall(1, a), r = S[1].m.v[a] / S[0].m.v[a], d = a === 1 ? down : 0; line(g, x, yy + 2, x, yy + 8 + d, theme.ink, 1.5); text(g, '× ' + fmt.num(r, 1), x, yy + d + (ctx.phone ? 21 : 26), { size: ctx.phone ? 13 : 17, weight: 700, color: theme.ink, align: a === 1 ? 'left' : a === 100 ? 'right' : 'center', halo: theme.ground }); }
    text(g, ctx.phone ? 'Germany’s rate' : 'how many times Germany’s rate', px(1, 1) + (ctx.phone ? 40 : 52), edge(1) + tall(1, 1) + down + (ctx.phone ? 21 : 26), { size: Q.small, color: theme.ink2 });
    const y1 = ctx.you.get() ? ctx.you.age() : -1; if (y1 >= 0 && y1 <= 100) { const a = Math.floor(y1), x = px(1, a) + Q.W / N / 2, roof = edge(0) - tall(0, a); line(g, x, roof - 3, x, edge(1) + tall(1, a) + 3, theme.you, Math.max(3, Q.W / N)); text(g, `you, ${a}: × ${fmt.num(S[1].m.v[a] / S[0].m.v[a], 1)}`, x, roof - (ctx.phone ? 22 : 24) < y ? y - (ctx.phone ? 26 : 31) : roof - 11, { size: ctx.phone ? 14 : 16, weight: 700, color: theme.you, align: a > 80 ? 'right' : a < 10 ? 'left' : 'center', halo: theme.ground }); } // above the words where there is no room under the line
    g.restore();
  }
  function eighties(g) {
    const k = v.old * v.sky; if (k <= 0.01) return; g.save(); g.globalAlpha *= k;
    for (const i of [0, 1]) {
      const s = sgn(i), n = 1000 * (X[i][90] - X[i][80]), xa = px(i, 80), xb = px(i, 90), y = edge(i) + s * tall(i, 84) * 0.42, tx = Q.x0 + Q.W * (ctx.phone ? 0.52 : Q.W < 450 ? 0.48 : 0.6), ty = edge(i) + s * Q.half * (i ? (ctx.box.w < 290 ? 0.36 : 0.52) : 0.38), size = ctx.phone ? 22 : ctx.compact ? 28 : 34;
      g.beginPath(); g.moveTo((xa + xb) / 2, y); g.lineTo(Math.min(xa - 12, tx + (ctx.phone ? 66 : 96)), ty - size * 0.3); g.lineTo(tx + 6 + (n > 9.5 ? size * 1.28 : size * 0.72), ty - size * 0.3); g.strokeStyle = theme.ground; g.lineWidth = 4; g.stroke(); g.strokeStyle = theme.ink; g.lineWidth = 1.4; g.stroke(); dot(g, (xa + xb) / 2, y, 3, theme.ink, theme.ground, 1);
      text(g, fmt.int(n), tx, ty, { size, weight: 700, face: 'display', color: theme.ink, halo: theme.ground }); text(g, ctx.phone ? 'of 1,000 in' : 'of 1,000 people', tx, ty + (ctx.phone ? 14 : 20), { size: Q.small, weight: 600, color: theme.ink2, halo: theme.ground }); text(g, ctx.phone ? 'their eighties' : 'are in their eighties', tx, ty + (ctx.phone ? 28 : 38), { size: Q.small, weight: 600, color: theme.ink2, halo: theme.ground });
    }
    g.restore();
  }

  // ---------------------------------------------------------------- the totals: a column, in step 4 on a floor of its own, in step 5 a dot
  const F = () => { const b = ctx.box, cw = ctx.phone ? 30 : 58, floor = b.b - (ctx.phone ? 42 : 58), top = b.y + (ctx.phone ? 40 : 62); return { cw, floor, u: (floor - top) / 23, x: [b.r - cw, b.x], a: b.x + cw + (ctx.phone ? 12 : 26), b: b.r - (ctx.phone ? 86 : 136) }; };
  function column(i) { const f = F(), u = unit(), w = colW(), y = edge(i), hh = T[i] * u, k = v.fall; return { x: lerp(ctx.box.x, f.x[i], k), w: lerp(w, f.cw, k), y: lerp(y, f.floor, k), y1: lerp(y + sgn(i) * hh, f.floor - T[i] * f.u, k) }; }
  function drawTotals(g) {
    const solid = 1 - v.crowd; if (solid <= 0.004) return; const gone = v.cloud; if (gone >= 1) return;
    for (const i of [0, 1]) {
      let { x, w, y, y1 } = column(i); if (gone > 0) { const p = spot(st.ids0[i], st.year), r = p.r; x = lerp(x, p.x - r, gone); w = lerp(w, 2 * r, gone); y = lerp(y, p.y + r, gone); y1 = lerp(y1, p.y - r, gone); }
      g.save(); g.globalAlpha *= smooth(solid * 1.6); if (gone > 0) { roundRect(g, x, y1, w, y - y1, (w / 2) * gone); g.clip(); }
      g.fillStyle = theme.ink; g.fillRect(x, Math.min(y, y1), w, Math.abs(y1 - y));
      if (v.pour > 0) { const q = (y1 - y) / (T[i] || 1); let from = y; for (let a = 0; a < N; a++) { const hh = part[i][a] * q, p = ease.inOut(clamp(v.pour * 1.55 - (a / N) * 0.55)); g.fillStyle = theme.age(a);
        if (p >= 1) g.fillRect(x, from, w, a < N - 1 ? hh + Math.sign(q) * 0.8 : hh); else if (p > 0) { const bx = px(i, a), bw = Math.max(0.05, px(i, a + 1) - bx), nw = bw ** (1 - p) * w ** p, nh = (bw * tall(i, a)) / nw; g.fillRect(lerp(bx, x, p), lerp(edge(i), from, p), nw, sgn(i) * nh); } from += hh; } }
      g.restore();
    }
    // step 3 and the play step: where the totals stood before
    if (v.mix > 0.01 && v.fall < 0.01) for (const i of [0, 1]) { const t = rate(S[i].id, S[i].id), y = edge(i) + sgn(i) * t * unit(); if (Math.abs(t - T[i]) * unit() < 5) continue; g.save(); g.globalAlpha *= smooth(v.mix * 4); g.strokeStyle = theme.ink3; g.lineWidth = 1.4; g.strokeRect(ctx.box.x + 0.5, Math.min(y, edge(i)), colW() - 1, Math.abs(y - edge(i))); g.restore(); }
  }
  function names(g) {
    const k = (1 - smooth(v.cloud * 2.5)) * v.words; if (k <= 0.01) return; const hidden = v.crowd > 0.5; g.save(); g.globalAlpha *= k * Math.abs(v.crowd * 2 - 1);
    for (const i of [0, 1]) {
      const s = sgn(i), c = column(i), was = v.mix > 0.01 && v.fall < 0.01 ? rate(S[i].id, S[i].id) * unit() : 0, end = i && v.fall < 0.5 ? Math.max(c.y1, c.y + was) : Math.min(c.y1, c.y - was, c.y), up = !i || v.fall >= 0.5, right = !i && v.fall > 0.5, x = right ? ctx.box.r : ctx.box.x, align = right ? 'right' : 'left', n = Q.num;
      if (v.fall > 0 && v.fall < 1) g.globalAlpha = k * Math.abs(v.fall * 2 - 1);
      const str = hidden ? String(Math.round(clamp((v.beads * 3400 - 900) / (165 * [12, 5][i] + 500)) * [12, 5][i])) : fmt.num(T[i], 1), name = hidden ? ['Country A', 'Country B'][i] : P[S[i].id].name, size = fit(g, name, Q.name, Q.x0 - ctx.box.x - (ctx.phone ? 6 : 10));
      const sub = v.fall > 0.5 ? '' : hidden ? 'of 1,000 died' : ctx.phone ? 'per 1,000' : 'deaths per 1,000', yn = up ? end - 10 - Q.small * 1.25 * (sub ? 1 : 0) : end + n * 0.86 + 6;
      text(g, str, x, yn, { size: n, weight: 700, face: 'display', color: theme.ink, align, halo: theme.ground }); if (sub) text(g, sub, x, yn + Q.small * 1.35, { size: Q.small, color: theme.ink2, weight: 500, halo: theme.ground });
      const y = up ? yn - n * 0.92 : yn + Q.small * 1.35 + Q.name * 1.2;
      if (size < Q.name * (ctx.phone ? 0.87 : 0.75)) rows(name).forEach((s, j, l) => text(g, s, x, y + (up ? j - l.length + 1 : j) * Q.long * 1.2, { size: Q.long, weight: 700, color: theme.ink, align, halo: theme.ground }));
      else text(g, name, x, y, { size, weight: 700, color: theme.ink, align, halo: theme.ground });
      if (st.guess === i && v.fall < 0.5 && ctx.step < 2) { const yy = up ? y - Q.name * 1.1 : y + Q.name * 1.05; text(g, 'your guess', x, yy, { size: Q.small, weight: 700, color: theme.you }); }
    }
    g.restore();
  }
  function fit(g, str, size, w) { g.font = font(size, 700); const m = g.measureText(str).width; return m > w ? Math.max(12, (size * w) / m) : size; }

  // ---------------------------------------------------------------- step 4: from Egypt's rate to Germany's, along the ages
  let K = null;
  function kitagawa() {
    const q = c => ({ m: P[c].m.map(x => x / 1000), c: P[c].c }), e = q('EGY'), d = q('DEU'), k = demog.kitagawa(e.m, e.c, d.m, d.c), run = (a, from) => { const r = [from]; for (const x of a) r.push(r[r.length - 1] + 1000 * x); return r; };
    const one = run(k.byAge.composition, rate('EGY', 'EGY')), two = run(k.byAge.rate, one[N]); return { one, two, age: k.composition * 1000, risk: k.rate * 1000 };
  }
  function drawTrail(g) {
    const show = smooth(v.fall * 3 - 2) * (1 - smooth(v.cloud * 4)) * v.words; if (show <= 0.01) return; K ||= kitagawa(); const f = F(), ph = ctx.phone, co = ctx.compact || ctx.box.w < 700, y = t => f.floor - t * f.u, wall = (f.b - f.a - (ph ? 20 : 46)) / 2, x1 = f.a, x2 = f.b - wall; g.save(); g.globalAlpha *= show;
    line(g, f.x[1], f.floor + 0.5, f.x[0] + f.cw, f.floor + 0.5, theme.rule, 1.5);
    for (const [t, from, to] of [[K.one[0], f.x[1] + f.cw, f.x[0]], [K.two[N], f.x[1] + f.cw, f.x[0]]]) line(g, from, y(t), to, y(t), theme.ink3, 1.1);
    const way = (r, x, p) => { if (p <= 0) return; const n = p * N, at = a => { const j = Math.min(N - 1, Math.floor(a)); return [x + (a / N) * wall, y(lerp(r[j], r[j + 1], a - j))]; };
      area(g, Math.ceil(n) + 1, a => at(Math.min(n, a)), y(r[0]), ageGradient(g, theme, x, x + wall, 0.2, true));
      g.lineCap = 'round'; g.lineWidth = ph ? 5 : 9; for (let a = 0; a < Math.ceil(n); a++) { const [p0, q0] = at(a), [p1, q1] = at(Math.min(n, a + 1)); g.strokeStyle = theme.age(a); g.beginPath(); g.moveTo(p0, q0); g.lineTo(p1, q1); g.stroke(); }
      const ey = at(n)[1], ax = x + wall + (ph ? 9 : 15); if (Math.abs(ey - y(r[0])) > 14) arrow(g, ax, y(r[0]), ax, ey, theme.ink, ph ? 2 : 2.6, ph ? 9 : 13); };
    const p1 = ease.inOut(clamp(v.trail)), p2 = ease.inOut(clamp(v.trail - 1)); way(K.one, x1, p1); way(K.two, x2, p2);
    for (const x of [x1, x2]) ageStrip(g, x, x + wall, f.floor + 8, theme, { ticks: co ? (x === x1 ? [0, 50] : [0, 50, 100]) : [0, 20, 40, 60, 80, 100], size: ph ? 13 : 14 });
    if (!ph) text(g, 'age', x1 - 12, f.floor + 32, { size: 14, color: theme.ink2, align: 'right' });
    const say = (n, l, x, yy, a, end = 1e9) => { g.font = font(ph ? 13 : 16, 600); x = Math.min(x, end - Math.max(...l.map(s => g.measureText(s).width))); text(g, fmt.signed(n, 1), x, yy, { size: ph ? 24 : co ? 32 : 46, weight: 700, face: 'display', color: theme.ink, alpha: a, halo: theme.ground }); l.forEach((s, j) => text(g, s, x, yy + (ph ? 17 : 25) + j * (ph ? 15 : 20), { size: ph ? 13 : 16, weight: 600, color: theme.ink2, alpha: a, halo: theme.ground })); };
    const hi = y(K.two[N]), lo = y(K.one[0]), up = Math.min(y(ph ? 16 : 16.5), hi - (ph ? 40 : 54)); // the words keep off the two levels, on a low stage too
    say(K.age, co ? ['older', 'population'] : ['because the population', 'is older'], x1 + wall * 0.08, up, smooth(p1 * 4 - 3), x1 + (K.one.findIndex(t => y(t) < up + (ph ? 36 : 50)) / N) * wall - (ph ? 7 : 12)); // the words end before the curve, which is nearest at their foot
    say(K.risk, co ? (lo - hi < (ph ? 57 : 76) ? ['lower death rates'] : ['lower', 'death rates']) : ['because the death rates', 'are lower'], x2 + wall * 0.08, Math.max(y(ph ? 9.4 : 9.6), hi + (ph ? 23 : 31)), smooth(p2 * 4 - 3));
    g.restore();
  }

  // ---------------------------------------------------------------- step 5: 161 countries, 1950 to 2023
  let I = null, big = [], sx, sy, seat = 0;
  const loadCloud = async () => { if (I) return; const [ind, list] = await Promise.all([data.indicators(), data.countries()]); big = list.filter(c => c.kind === 'country' && ind.at(c.id, 'pop', YEAR) >= 1e6).sort((a, b) => ind.at(b.id, 'pop', YEAR) - ind.at(a.id, 'pop', YEAR)); I = ind; ctx.invalidate(); };
  loadCloud();
  const val = (id, key, t) => { const y = Math.min(YEAR, Math.floor(t)), f = t - y; return f > 0 && y < YEAR ? lerp(I.at(id, key, y), I.at(id, key, y + 1), f) : I.at(id, key, y); };
  function scales() { const b = ctx.box, ph = ctx.phone; const z = v.zoom; sx = linear([lerp(25, 52, z), 87], [b.x + (ph ? 26 : 40), b.r - 4]); sy = linear([0, lerp(40, b.h > 640 ? 19 : ph || b.h > 440 ? 24 : 28, z)], [b.b - (ph ? 38 : 46), b.y + 40]); }
  /** the place of a country in year t; `a` lets it fade at the edges, because the worst years lie far outside: in Rwanda in 1994 life expectancy was 12 years, and 154 of 1,000 people died */
  const spot = (id, t) => { scales(); if (!I) return { x: ctx.box.cx, y: ctx.box.cy, r: 5 }; const e0 = val(id, 'e0', t), cdr = val(id, 'cdr', t), x = sx(e0), y = sy(cdr); return { e0, cdr, x, y, a: clamp(1.6 - Math.max(sx.range[0] - x, sy.range[1] - y) / 10), r: (ctx.phone ? 1.5 : 3) + Math.sqrt(val(id, 'pop', t) / 1.4e9) * (ctx.phone ? 11 : 24) * (1 + 0.3 * v.zoom) }; };
  function drawCloud(g) {
    if (v.cloud <= 0.01 || !I) return; const ph = ctx.phone, k = smooth(v.cloud * 2 - 1), t = st.year; scales(); g.save(); g.globalAlpha *= k;
    axisY(g, sy, sx.range[0] - (ph ? 0 : 4), { ticks: v.zoom > 0.5 ? [0, 5, 10, 15, 20].filter(x => x < sy.domain[1]) : [0, 10, 20, 30, 40], color: theme.ink2, rule: theme.rule, grid: ctx.box.r, size: ph ? 13 : 14 }); text(g, 'deaths per 1,000 people', sx.range[0] - (ph ? 24 : 34), sy.range[1] - (ph ? 12 : 16), { size: ph ? 13 : 15, weight: 600, color: theme.ink });
    axisX(g, sx, sy(0), { ticks: (ph ? [30, 50, 60, 70, 80] : [30, 40, 50, 60, 70, 80]).filter(x => x > sx.domain[0] && (!ph || v.zoom > 0.5 || x < 80 && x !== 60)), color: theme.ink2, rule: theme.rule, size: ph ? 12.5 : 14, tick: 4 }); text(g, ph ? 'life expectancy' : 'life expectancy, years', ctx.box.r, sy(0) + (ph ? 32 : 40), { size: ph ? 13 : 15, weight: 600, color: theme.ink, align: 'right' });
    const own = ctx.you.get()?.country, q = big.map(c => ({ c, ...spot(c.id, t) })), join = c => (st.ids0.includes(c.id) ? 1 : v.join); g.save();
    for (const p of q) { const s = join(p.c) * p.a; if (s <= 0.01) continue; g.globalAlpha = k * s; dot(g, p.x, p.y, p.r * (0.4 + 0.6 * s), theme.age(val(p.c.id, 'med', t)), theme.ground, 0.6); } g.restore();
    const [d, e] = ['DEU', 'EGY'].map(id => q.find(p => p.c.id === id)); line(g, d.x, d.y, e.x, e.y, theme.ground, 6); line(g, d.x, d.y, e.x, e.y, theme.ink, 2.5); for (const p of [d, e]) dot(g, p.x, p.y, p.r, theme.age(val(p.c.id, 'med', t)), theme.ink, 1.5);
    const runs = clock.playing || auto, out = v.zoom < 0.02 && !runs ? q.filter(p => p.a < 0.5) : []; // while the years stand still, the one or two that lie outside are named
    const names = [[d, 'Germany', d.r + 8, -d.r - 6, d.x > sx(74) ? 'right' : 'left', 1], ctx.box.w < 290 && e.x - e.r - 50 < sx.range[0] ? [e, 'Egypt', -4, e.r + 17, 'left', 1] : [e, 'Egypt', -e.r - 7, e.r + (ph ? 9 : 12), 'right', 1]], as = main => [main ? (ph ? 15 : 18) : ph ? 12.5 : 14, main ? 700 : 600], wide = (s, ...z) => ((g.font = font(...z)), g.measureText(s).width), low = ph && ctx.H < 400;
    for (const [id, y0] of [['QAT', 2005], ['NGA', 1953], ['BGR', ph ? 2013 : 1993]]) { const p = q.find(p => p.c.id === id), top = id === 'NGA'; if (!(p?.a > 0.5 && t > y0) || own === id || (ph && id === 'QAT') || (low && id === 'BGR')) continue;
      names.push([p, p.c.name, ...(top && low && out.length && p.x > ctx.box.r - 235 && p.y - p.r < ctx.box.y + 142 ? [-p.r - 5, p.r + 11, 'right'] : top ? [0, -p.r - 7, 'center'] : [-p.r - 7, 5, 'right']), 0, v.join * smooth((t - y0) / 2)]); } // on a low stage the words about the countries outside reach the place above Nigeria
    if (own && own !== 'DEU' && own !== 'EGY') { const p = q.find(p => p.c.id === own); if (p?.a > 0.5) { dot(g, p.x, p.y, p.r + 1, theme.age(val(own, 'med', t)), theme.you, 1.8);
        const size = ph ? 14 : 16, w = wide(p.c.name, size, 700), side = p.r + 7, up = p.y - p.r - 9, down = p.y + p.r + size + 3, [foot, room] = !ph ? [172, 190] : out.length ? [134, 205] : [94, 112];
        const [x, ...xs] = [p.x > sx(70) ? w : w / 2, w / 2, 0, w].map(dx => clamp(p.x - dx, sx.range[0] + 6, ctx.box.r + 4 - w)), tries = [[x, up], [x, down], ...xs.flatMap(x => [[x, up], [x, down]]), [p.x + side, p.y + 5], [p.x - side - w, p.y + 5], ...[x, ...xs].flatMap(x => [[x, up - size - 3], [x, down + size + 3]])];
        const free = ([l, y]) => l > sx.range[0] && l + w < ctx.box.r + 5 && y < sy(0) && y - size > sy.range[1] - 8 && (y - size > ctx.box.y + foot || l + w < ctx.box.r - room) && [d, e].every(n => n.x + n.r + 3 < l || n.x - n.r - 3 > l + w || n.y + n.r + 2 < y - size * 0.75 || n.y - n.r - 3 > y)
          && names.every(([n, s, dx, dy, align, main]) => { const m = wide(s, ...as(main)), x0 = n.x + dx - (align === 'left' ? 0 : align === 'right' ? m : m / 2); return Math.abs(y - n.y - dy) > size + 2 || l >= x0 + m + 4 || l + w <= x0 - 4; }), [l, y] = tries[(seat = runs && free(tries[seat]) ? seat : Math.max(0, tries.findIndex(free)))]; // not on the pair, a name, the axis or the words at the top; while the years run it stays on its side as long as it can
        text(g, p.c.name, l, y, { size, weight: 700, color: theme.you, halo: theme.ground }); } }
    for (const [p, s, dx, dy, align, main, a = 1] of names) { const [size, weight] = as(main); g.save(); g.globalAlpha *= a; text(g, s, p.x + dx, p.y + dy, { size, weight, color: main ? theme.ink : theme.ink2, align, halo: theme.ground, haloWidth: 6 }); g.restore(); }
    if (hover?.id) { const p = q.find(p => p.c.id === hover.id); if (p?.a > 0.5) dot(g, p.x, p.y, p.r, theme.age(val(hover.id, 'med', t)), theme.ink, 1.5); }
    const X1 = ctx.box.r, y = ctx.box.y + (ph ? 44 : 86); g.globalAlpha = k * v.join; text(g, String(Math.floor(t + 1e-6)), X1, y - (ph ? 18 : 24), { size: ph ? 34 : 66, weight: 700, face: 'display', color: theme.ink, align: 'right' });
    text(g, fmt.pct(WRONG[Math.min(YEAR, Math.floor(t + 1e-6)) - 1950] / 100), X1, y + (ph ? 18 : 40), { size: ph ? 26 : 46, weight: 700, face: 'display', color: theme.ink, align: 'right' }); (ph ? ['of clear pairs in', 'the wrong order'] : ['of the clear pairs are', 'in the wrong order']).forEach((s, j) => text(g, s, X1, y + (ph ? 35 : 66) + j * (ph ? 15 : 20), { size: ph ? 13 : 16, weight: 600, color: theme.ink2, align: 'right', halo: theme.ground }));
    const z = ph ? 12.5 : 14, head = 'outside the picture:', both = p => `${fmt.int(p.e0)} years, ${fmt.int(p.cdr)} per 1,000`;
    if (out.length) (!ph ? [head, ...out.map(p => `${p.c.name}: ${both(p)}`)] : out[1] ? [head, out.map(p => p.c.name).join(', ')] : [`${head} ${out[0].c.name},`, both(out[0])]).forEach((s, j) => text(g, s, ph ? X1 : X1 - 190, (ph ? y + 70 : sy.range[1] + 24) + j * z * 1.25, { size: z, weight: s === head ? 500 : 600, color: theme.ink2, align: 'right', halo: theme.ground }));
    text(g, ctx.box.w < 290 ? 'colour: age, size: population' : 'colour: median age, size: population', ctx.compact ? ctx.box.x : sx.range[0], sy(0) + (ph ? 32 : 40), { size: ph ? 12.5 : 14, color: theme.ink2 });
    g.restore();
  }

  // ---------------------------------------------------------------- the last step: lend a country the ages of another
  const box = ctx.controls('.play'), clock = ui.scrub(ctx.controls('.years'), { label: 'Year', min: 1950, max: YEAR, value: YEAR, speed: 9, format: y => String(Math.floor(y + 1e-6)), on: y => { auto = false; st.year = y; ctx.invalidate(); } });
  const guess = ui.choice(ctx.controls('.guess'), { label: 'People live longer in', options: [['0', 'Country A'], ['1', 'Country B']], on: x => { st.guess = +x; ctx.invalidate(); } });
  const far = ui.range(box, { label: 'How far', min: 0, max: 100, step: 1, value: 0, format: x => (x ? (x === 100 ? 'all the way' : x + '% of the way') : 'their own ages'), on: x => { st.far = x / 100; v.set({ mix: st.far }); say(); } });
  const lend = ui.choice(box, { label: 'Lend both countries the ages of', options: [['b', 'Egypt'], ['a', 'Germany'], ['WLD', 'the world'], ['NGA', 'Nigeria'], ['JPN', 'Japan']], value: 'b', on: x => play({ std: x }) });
  const pick = [0, 1].map(i => ui.country(box, { label: i ? 'Below' : 'Above', value: ['DEU', 'EGY'][i], aggregates: false, about: 'deaths', on: id => { const ids = [...want.ids]; ids[i] = id; return play({ ids }); } }));
  const pair = document.createElement('div'); pair.className = 'two'; pair.append(...pick.map(p => p.el)); box.append(pair);
  const swap = ui.button(box, { label: 'United States and Czechia', kind: 'quiet', on: () => play(want.ids.join() === 'USA,CZE' ? { ids: ['DEU', 'EGY'], std: 'b', far: 0 } : { ids: ['USA', 'CZE'], std: 'NGA', far: 1 }) });
  const verdict = ctx.$('.verdict'), whose = (ids, l) => ({ a: ids[0], b: ids[1] })[l] || l, std0 = () => whose(st.ids, st.lend); st.lend = 'b'; st.ids0 = ['DEU', 'EGY']; let turn = 0;
  const want = { ids: st.ids, lend: 'b' }; // what the reader has chosen; st holds what is loaded and shown, and counts again when a file does not come
  async function play(o) {
    const me = ++turn; Object.assign(want, { ids: o.ids || want.ids, lend: o.std || want.lend }); const twin = want.ids.indexOf(want.lend); if (twin >= 0) want.lend = 'ab'[twin]; const { ids, lend: l } = want;
    try { await Promise.all([...ids, whose(ids, l)].map(get)); } catch (e) { if (me === turn) Object.assign(want, { ids: st.ids, lend: st.lend }); throw e; }
    if (me !== turn) return; const was = st.ids; Object.assign(st, want); pick.forEach((p, i) => { if (o.far != null || p.value === was[i]) p.set(st.ids[i]); }); // any other list holds a choice that is still on its way
    lend.set(st.lend); const spans = lend.el.querySelectorAll('span'); spans[0].textContent = P[st.ids[1]].the; spans[1].textContent = P[st.ids[0]].the; ['NGA', 'JPN'].forEach((id, j) => (spans[3 + j].parentElement.style.display = st.ids.includes(id) ? 'none' : '')); swap.text(st.ids.join() === 'USA,CZE' ? 'Back to Germany and Egypt' : 'United States and Czechia');
    if (o.far != null) { st.far = o.far; far.set(o.far * 100); v.to({ mix: o.far }, { dur: 1200 }); }
    if (ctx.step === LAST) { put(st.ids, std0()); layout(); say(); } ctx.invalidate();
  }
  /** how far along the way from their own ages to the lent ones the two totals are equal */
  function meet() { const [a, b] = st.ids, s = std0(), d0 = rate(a, a) - rate(b, b), d1 = rate(a, s) - rate(b, s); return d0 * d1 < 0 ? { at: d0 / (d0 - d1), top: d0 > 0 ? 0 : 1 } : null; }
  function say() {
    const [a, b] = st.ids.map(id => P[id]), low = a.m.filter((m, i) => m < b.m[i]).length, low2 = b.m.filter((m, i) => m < a.m[i]).length;
    verdict.textContent = a === b ? 'Choose two different countries.' : !low2 || !low ? `The death rate is lower in ${(low ? a : b).the} at every single age. Whatever ages both share, it comes out lower.` : `At ${low} of 101 ages the death rate is lower in ${a.the}, at ${low2} in ${b.the}. Which of the two comes out lower can depend on the ages you lend.`;
    ctx.describe(`Deaths per 1,000 people, by the UN’s estimates for ${YEAR}: ${a.name} ${fmt.num(rate(a.id, a.id))}, ${b.name} ${fmt.num(rate(b.id, b.id))}. With the ages of ${P[std0()].the}: ${fmt.num(rate(a.id, std0()))} and ${fmt.num(rate(b.id, std0()))}.`);
  }
  /** the sentence that stands above the cloth once the order has turned: its lines, and the baselines of the first and the last */
  function turned(g) {
    const q = ctx.step === LAST && meet(), ph = ctx.phone, x = Q.x0 + (ph ? 14 : 24), high = S[0].h.v[N - 1] * Q.k, size = ph ? 14 : ctx.compact ? 16 : 20; if (!q || st.far < q.at) return null;
    const [hi, lo] = q.top ? [st.ids[1], st.ids[0]] : st.ids, where = q.at >= 2 / 3 && q.at < 2 / 3 + 0.012 ? 'Just past two thirds of the way' : `${Math.ceil(q.at * 100)}% of the way`, lines = [`${where},`, `${P[hi].the} comes out`, `below ${P[lo].the}.`]; g.font = font(size, 700); if (g.measureText(lines[1]).width > Q.x0 + Q.W - x - (ph ? 20 : 40)) lines.splice(1, 2, P[hi].the, `comes out below ${P[lo].the}.`); if (g.measureText(lines[2]).width > Q.x0 + Q.W - x - 8) lines.splice(0, 3, P[hi].the[0].toUpperCase() + P[hi].the.slice(1), 'comes out below', `${P[lo].the}.`);
    const over = -Q.small - 14, two = `${P[hi].the} comes out below ${P[lo].the}.`; let more = (lines.length - 1) * size * 1.25, y = edge(0) - high + (high > 160 ? high * 0.42 - size * 1.25 : size * 1.4 + more < high - 5 ? size * 1.4 : over - more); // above the skyline where it is too low
    if (y < size) { if (g.measureText(two).width < Q.x0 + Q.W - x - 8) lines.splice(0, 3, `${where},`, two), (more = size * 1.25); y = Math.max(size, edge(0) - high + over - more); } // on a low stage two long lines have room there, three do not
    return { lines, size, x, y, end: y + more };
  }
  function answer(g) { const r = turned(g); r?.lines.forEach((s, j) => text(g, s, r.x, r.y + j * r.size * 1.25, { size: r.size, weight: 700, color: theme.ink, halo: theme.ground, alpha: v.sky })); }

  const hint = ctx.add('div', { class: 'hint' }, 'drag the cloth');

  // ---------------------------------------------------------------- pointer: read any age, drag the cloth
  let hover = null, hold = null;
  const inSky = () => (ctx.step >= 1 && ctx.step <= 3) || ctx.step === LAST;
  const ageAt = (i, x) => { const t = (x - Q.x0) / Q.W; if (t < 0 || t > 1.004) return -1; let a = 0; while (a < N - 1 && X[i][a + 1] < t) a++; return a; };
  function look(p) {
    hover = null; if (ctx.step === LAST) ctx.cursor(onCloth(p) ? 'ew-resize' : '');
    if (inSky() && v.sky > 0.9) { const i = p.y < Q.cy ? 0 : 1, a = ageAt(i, p.x); if (a >= 0 && Math.abs(p.y - Q.cy) < Q.half + Q.gap / 2) { hover = { a }; const r = j => `${P[S[j].id].name}: ${fmt.num(S[j].m.v[a], S[j].m.v[a] < 10 ? 2 : 1)} deaths per 1,000`, w = j => fmt.num(1000 * (X[j][a + 1] - X[j][a]), 1);
      ctx.tip.show(p.x, p.y, `<b>Age ${a === 100 ? '100 and older' : a}</b><br>${r(0)}<br>${r(1)}${v.own > 0.9 ? `<br>${w(0)} and ${w(1)} of 1,000 people are this old` : ''}`); return; } }
    if (ctx.step === 5 && I && v.cloud > 0.9) { let best = 26; for (const c of big) { const q = spot(c.id, st.year), d = Math.hypot(q.x - p.x, q.y - p.y) - q.r; if (q.a > 0.5 && d < best && d < 10) { best = d; hover = { id: c.id, name: c.name }; } }
      if (hover) { const q = spot(hover.id, st.year); ctx.tip.show(q.x, q.y - q.r, `<b>${hover.name}</b>, ${Math.floor(st.year)}<br>${fmt.num(val(hover.id, 'cdr', st.year))} deaths per 1,000<br>Life expectancy ${fmt.num(val(hover.id, 'e0', st.year))}<br>Median age ${fmt.num(val(hover.id, 'med', st.year))}`); return; } }
    ctx.tip.hide();
  }
  const onCloth = p => Math.abs(p.y - Q.cy) < gapNow() + 4 && p.x > Q.x0 && p.x < Q.x0 + Q.W;
  function drawHover(g) { if (hover?.a == null || v.sky < 0.9 || !inSky()) return; const { a } = hover; g.save(); g.beginPath(); for (const i of [0, 1]) g.rect(px(i, a) - 0.5, edge(i), Math.max(1.5, px(i, a + 1) - px(i, a)) + 0.5, sgn(i) * tall(i, a)); g.strokeStyle = theme.ink; g.lineWidth = 1.6; g.stroke(); if (v.turn >= 1) { const m = i => (px(i, a) + px(i, a + 1)) / 2; g.beginPath(); g.moveTo(m(0), edge(0)); g.bezierCurveTo(m(0), Q.cy, m(1), Q.cy, m(1), edge(1)); g.stroke(); } g.restore(); }
  /** the grabbed thread follows the hand: solve for the mixture that puts this age under the pointer */
  function pull(p) { const { i, a } = hold, own = S[i].c.v, to = std.v; let x0 = 0, x1 = 0; for (let j = 0; j < a; j++) { x0 += own[j]; x1 += to[j]; } if (Math.abs(x1 - x0) < 0.02) return; const t = clamp(((p.x - Q.x0) / Q.W - x0 - hold.off) / (x1 - x0)); far.set(Math.round(t * 100), true); }
  ctx.onPointer({
    move: look, tap: look, leave: () => { hover = null; ctx.tip.hide(); ctx.cursor(''); },
    grab(p) { if (ctx.step !== LAST || !onCloth(p)) return false; const c = [0, 1].map(i => { let x0 = 0, x1 = 0; const a = clamp(ageAt(i, p.x), 1, N - 1); for (let j = 0; j < a; j++) { x0 += S[i].c.v[j]; x1 += std.v[j]; } return { i, a, reach: Math.abs(x1 - x0) }; }), pickOne = c[0].reach >= c[1].reach ? c[0] : c[1]; hold = { ...pickOne, off: (p.x - Q.x0) / Q.W - X[pickOne.i][pickOne.a] }; ctx.tip.hide(); hover = null; return true; },
    drag: pull, drop: () => { hold = null; },
  });

  ctx.numbers(() => {
    const [a, b] = ctx.step === LAST ? st.ids : ['DEU', 'EGY'], s = ctx.step === LAST ? std0() : 'WLD', cut = [0, 1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 101], rows = cut.slice(0, -1).map((x, i) => { const y = cut[i + 1], pick = (id, w) => { let n = 0, d = 0; for (let j = x; j < y; j++) { n += P[w].c[j]; d += P[w].c[j] * P[id].m[j]; } return [n * 1000, d / n]; };
      return [x === 90 ? '90 or older' : x === y - 1 ? String(x) : `${x} to ${y - 1}`, fmt.num(pick(a, a)[0]), fmt.num(pick(b, b)[0]), fmt.num(pick(s, s)[0]), ...[a, b].map(id => { const r = pick(id, id)[1]; return r >= 0 ? fmt.num(r, 1) : '–'; })]; });
    rows.push(['All ages, own', '1,000', '1,000', '1,000', fmt.num(rate(a, a), 1), fmt.num(rate(b, b), 1)], [`With the ages of ${P[s].the}`, '', '', '', fmt.num(rate(a, s), 1), fmt.num(rate(b, s), 1)]);
    return { caption: `People by age, per 1,000 of the population, and deaths per 1,000 people of that age, ${YEAR}`, head: ['Age', `People, ${P[a].name}`, `People, ${P[b].name}`, `People, ${P[s].name}`, `Deaths, ${P[a].name}`, `Deaths, ${P[b].name}`], rows };
  });

  // ---------------------------------------------------------------- steps
  let auto = false; // the years start by themselves, unless the reader has moved them before
  function step(i, prev) {
    const jump = prev < 0, down = i > prev, last = i === LAST; hint.hidden = !last; hover = null; ctx.tip.hide(); clock.play(false); auto = false;
    if (last) { put(st.ids, std0()); layout(); } else if (S[0].id !== 'DEU' || S[1].id !== 'EGY' || st.shown !== 'WLD' || jump) { put(['DEU', 'EGY'], 'WLD', jump ? 0 : 700); layout(); }
    if (i === 0) { if (down) { v.set({ beads: 0 }); v.to({ beads: 1 }, { dur: 3400, ease: 'linear' }); } else v.set({ beads: 1 }); } else v.to({ beads: 1 }, { dur: 300 });
    v.to({ crowd: +(i === 0) }, { dur: 900 });
    const first = i === 1 && prev <= 0; // the axis falls over before the bars grow
    v.to({ axis: +(i > 0) }, { dur: i ? 300 : 500 }); v.to({ turn: +(i > 0) }, first ? { dur: 1000, delay: 350 } : { dur: i ? 0 : 700 }); v.to({ grow: +(i > 0) }, first ? { dur: 1300, delay: 1300, ease: 'linear' } : { dur: i ? 300 : 400 });
    const two = i === 2 && prev === 1; v.to({ tall: +(i > 1) }, { dur: 1000 }); v.to({ own: +(i > 1) }, { dur: 1400, delay: two ? 1000 : 0 }); v.to({ pour: +(i > 1) }, { dur: 1500, delay: two ? 2300 : 0, ease: 'linear' });
    v.to({ old: +(i === 2 || i === 3) }, { dur: 500, delay: two ? 3400 : i === 3 && prev === 4 ? 700 : 0 });
    v.to({ mix: i === 3 ? 1 : last ? st.far : 0 }, { dur: i === 3 ? 2200 : 900, delay: i === 3 && down ? 300 : 0 });
    v.to({ sky: +(i !== 4 && i !== 5) }, { dur: 700, delay: i === 4 || i === 5 ? 0 : 300 }); v.to({ fall: +(i === 4 || i === 5) }, { dur: 1000, delay: i === 4 && down ? 350 : 0 });
    v.to({ trail: i === 4 ? 2 : 0 }, i === 4 ? { dur: 2600, delay: down ? 1200 : 500, ease: 'linear' } : { dur: 300, delay: 500 });
    v.to({ words: +(i !== 5) }, { dur: i === 5 ? 200 : 400, delay: i !== 5 && prev === 5 ? 500 : 0 }); // the numbers are gone before the columns turn into dots
    v.to({ cloud: +(i === 5) }, { dur: 1100, delay: i === 5 ? 200 : 0 }); v.to({ join: +(i === 5) }, { dur: 900, delay: i === 5 ? 800 : 0 });
    if (i === 5) { if (down && !ctx.still) { clock.set(1950, true); auto = true; } else clock.set(YEAR, true); v.set({ zoom: +(st.year >= YEAR) }); }
    ctx.describe(['A thousand people in each of two countries. Twelve died in country A, five in country B.', 'Death rates at every age from birth to 100: at each age the larger part of the bar belongs to Egypt.', 'Death rates as skylines over age. Egypt’s towers are higher, Germany’s are wider: 64 of 1,000 people in Germany are in their eighties, 4 in Egypt.', 'With the ages of the world for both, Germany has 4.7 deaths per 1,000 and Egypt 11.1.',
      'From Egypt’s 5.5 to Germany’s 12.3: the older population adds 16.3, the lower death rates take away 9.5.', '161 countries by life expectancy and crude death rate. In 1950 they lie on a falling line, in 2023 they form a cloud.'][i] || '');
    if (last) say();
  }
  function frame() {
    const { g, W, H } = ctx; layout(); measure(); g.clearRect(0, 0, W, H);
    if (auto && ctx.stepTime > 2600) { auto = false; clock.play(true); }
    if (ctx.step === 5) v.to({ zoom: +(st.year >= YEAR) }, { dur: 1400, delay: st.year >= YEAR ? 300 : 0 }); // at the end the axes close in on the cloud
    drawCrowd(g); drawAxis(g); drawBars(g); drawCloth(g); drawTrail(g); drawTotals(g); names(g); drawCloud(g); drawHover(g); answer(g); source(g);
    return auto;
  }
  function source(g) { const ph = ctx.phone; if (v.crowd < 0.5) text(g, `${ctx.step === LAST && ctx.box.w < 290 ? 'UN' : 'UN estimate'}${ctx.step === 5 ? 's' : `, ${YEAR}`}`, ctx.compact && ctx.step === 5 ? ctx.box.x : ctx.box.r, ctx.H - (ph ? 4 : ctx.compact ? 7 : 16), { size: ph ? 13 : 14, color: theme.ink3, align: ctx.compact && ctx.step === 5 ? 'left' : 'right' }); }
  function resize() { layout(); ctx.place(hint, { left: Q.x0, bottom: ctx.phone ? 2 : ctx.compact ? 4 : 10 }); if (ctx.step < 0) put(['DEU', 'EGY'], 'WLD', 0); layout(); v.set(room(S.map(s => s.id), st.shown)); }
  return { step, frame, resize };
}
