// Chapter 19: when does old age begin?
// A place in one year is 100 people sorted by age, one row each, the oldest on top: person i has the age below which i + 1/2 of 100 people are.
// A row is a life: solid for the years lived, then one dot for every year still to come on average. Two crowds stand back to back.
// Nobody ever changes height. What changes is the meaning of the horizontal: years since birth, then years to the end (`turn`),
// then the calendar (`slide`), where every life has folded into one dot.

import { clamp, lerp, ease, smooth, linear, fmt, font, text, line, dot, curve, person, wrap, h, ageGradient, data, demog, TODAY } from '../kit/index.js';

const N = 100, { FIRST, EST, LAST: END } = data, EDGE = 104; // EDGE: years from the centre to the edge; nowhere can people expect to get much older
const PAIRS = [['CAN', 'RUS'], ['HKG', 'BLR'], ['SGP', 'MMR'], ['ITA', 'BGR'], ['PAN', 'NPL']]; // 2023: the two rulers disagree on who is older

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;

  // ---------------------------------------------------------------- people
  const places = {};
  async function get(id) { const c = await data.country(id); return (places[id] ||= { c, name: id === 'WLD' ? 'The world' : c.name, tables: {} }); }
  const make = (p, y) => demog.lifeTable(p.c.mx(y), { ax0: p.c.at('a0', y) });
  /** life table of a place; whole years are kept */
  const table = (p, y) => (y % 1 ? make(p, y) : (p.tables[y] ||= make(p, y)));
  const agesOf = pop => Float64Array.from({ length: N }, (_, i) => demog.ageQuantile(pop, (i + 0.5) / N));
  /** per cent of the people who are older than an exact age */
  const above = (pop, age) => (100 * demog.popBetween(pop, age)) / demog.popBetween(pop);
  /** both measures for every year, computed once per place: from which age 15 years are left, and the shares beyond 65 and beyond that age */
  const history = p => (p.history ||= Array.from({ length: END - FIRST + 1 }, (_, i) => { const pop = p.c.pop(FIRST + i), from = demog.ageAtRemaining(table(p, FIRST + i), 15); return { pop, from, by65: above(pop, 65), by15: above(pop, from), ages: null }; }));
  let home = ctx.home; // the reader's country, or Germany
  await Promise.all(['WLD', 'JPN', 'BGR', home].map(get)); const world = places.WLD;

  const side = [-1, 1].map(s => ({ s, A: ctx.series(N), E: ctx.series(N), o: new Float64Array(N) })); // ages, years ahead, how far the birth is from the centre
  function people(S, p, y, dur = 900, { pop = p.c.pop(y), lt = table(p, y), title = null } = {}) {
    const a = agesOf(pop), e = a.map(x => demog.exAt(lt, x)), o = { dur, stagger: i => i * 2 };
    Object.assign(S, { p, y, pop, lt, title }); if (dur) { S.A.to(a, o); S.E.to(e, o); } else { S.A.set(a); S.E.set(e); }
  }

  // The second step: the world of 1950 with its birth and death rates kept for ever, and with one or both of them exchanged. Number d + 2b has the death rates of 2023 if d, the birth rates if b.
  const WHY = [['1950', 'birth and death rates of 1950'], ['Longer lives', 'death rates of 2023'], ['Fewer births', 'birth rates of 2023'], ['Both', 'birth and death rates of 2023']].map((title, i) => {
    const c = world.c, [dead, born] = [i & 1, i & 2].map(on => (on ? EST : FIRST)), F = demog.lifeTable(c.mx(dead, 'f'), { sex: 'f' }), M = demog.lifeTable(c.mx(dead, 'm'), { sex: 'm' }), srb = c.at('srb', born), r = demog.lotkaR(c.asfr(born), F, srb), q = demog.stablePop(F, M, r, srb);
    return { title, r, pop: q.f.map((n, x) => n + q.m[x]), lt: table(world, dead) };
  });
  const why = { now: 0, seen: new Set([0]), done: false }; // which one stands on the right, which ones have been seen, whether the reader has chosen or watched to the end

  // age, left: where the two rulers stand; birth, end: which of them rules; both: whether the count by the other one is written as well
  const v = ctx.values({ run: FIRST, mid: 0, age: 65, left: 15, birth: 0, end: 0, both: 0, law: 0, why: 0, pair: 0, future: 0, say: 0, flip: 0, heads: 1, clash: 0, fold: 0, front: FIRST });
  const open = ctx.series(N), ahead = ctx.series(N), turn = ctx.series(N), slide = ctx.series(N), all = x => new Float64Array(N).fill(x);
  const st = { ruler: 'end', age: 65, left: 15, who: [] }; // what the reader has chosen in the last step
  let hot = null; // what the pointer is on: {S, i}, a person, or {year}

  // ---------------------------------------------------------------- geometry
  let cx, k, gut, top, pitch, lw, X, G, Z, fits; // Z: sizes and places in the header
  const Y = i => top + (N - i - 0.5) * pitch, bottom = () => top + N * pitch, at = (S, years) => cx + S.s * (gut + years * k), high = share => top + (share / 100) * N * pitch;
  /** the first pair of the last step: the reader's country and one on which both rulers agree, so that the task is not solved yet */
  function start() { const rival = ['WLD', 'JPN'].find(id => id !== home && !clash(places[home], EST, places[id], EST)) || 'BGR'; return [{ id: home, y: EST }, { id: rival, y: EST }]; }
  const counts = (p, y) => [65, demog.ageAtRemaining(table(p, y), 15)].map(a => Math.round(above(p.c.pop(y), a)));
  const clash = (p, y, q, z) => { const a = counts(p, y), b = counts(q, z); return Math.sign(a[0] - b[0]) !== Math.sign(a[1] - b[1]); };
  st.who = start();
  function resize() {
    const b = ctx.box, up = clamp(301 - b.h, 0, 14); // a low phone gives the rows above the names, which only the longest names need, to the crowds
    Z = ctx.phone ? { t: 18, ty: 44 - up, n: 29, ny: 78 - up, c: 13, cy: [65 - up, 79 - up], ax: 13, head: 95 - up, fig: 20, say: 22 }
      : ctx.compact ? { t: 24, ty: 48, n: 42, ny: 91, c: 15, cy: [73, 91], ax: 14, head: 111, fig: 26, say: 28 }
      : { t: 34, ty: 34, n: 62, ny: 47, c: 16, cy: [18, 38, 58], ax: 14, head: 100, fig: 52, say: 38 }; if (!ctx.compact && b.w < 760) Object.assign(Z, { n: 48, ny: 40, c: 15 });
    cx = b.x + b.w / 2; gut = ctx.phone ? 3 : 6; k = (b.w / 2 - gut) / EDGE; top = b.y + Z.head; pitch = (b.b - (ctx.compact ? 26 : 34) - top) / N; lw = pitch * 0.56; fits = {};
    X = linear([FIRST, END], [b.x + (ctx.phone ? 20 : 40), b.r - (ctx.phone ? 40 : 156)]); carpet = null; G = ageGradient(ctx.g, theme, 0, 100 * k, 1, true);
    if (ctx.step < 0) for (const S of side) people(S, world, FIRST, 0);
  }

  // ---------------------------------------------------------------- lives
  /** One life at height y, drawn in its own coordinates with the birth at 0, so that one gradient serves everybody. Returns where it stands now. */
  function life(g, S, y, a, e, alpha, { w = lw, dots = Math.min(w, k * 0.66), far = 1, birth = 0, color = G } = {}) {
    const d = ctx.dpr, n = Math.round(e * far);
    g.setTransform(d * S.s, 0, 0, d, d * at(S, birth), d * y); g.globalAlpha = alpha * (1 - v.fold); g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'butt';
    g.beginPath(); g.moveTo(a * k * v.fold, 0); g.lineTo(a * k, 0); g.stroke();
    if (n > 0) { g.lineCap = 'round'; g.lineWidth = dots; g.setLineDash([0, k]); g.beginPath(); g.moveTo((a + 0.5) * k, 0); g.lineTo((a + n - 0.49) * k, 0); g.stroke(); g.setLineDash([]); }
    g.setTransform(d, 0, 0, d, 0, 0); return at(S, birth + a);
  }
  /** weight under the ruler that rules now: 1 for the old, 0 for everybody else, who step back into thinner lines */
  const lit = (a, e) => (a >= v.age ? 1 : 1 - v.birth) * (e < v.left ? 1 : 1 - v.end);
  const dotR = () => Math.min(pitch, (X(1951) - X(1950)) * (ctx.phone ? 2 : 1)) * 0.43;

  function crowd(g, S) {
    const dim = hot?.S ? 0.5 : 1, r = lw * 0.74, R = dotR(), col = X(S.s < 0 ? FIRST : EST); S.old = S.near = 0; g.save();
    for (let i = 0; i < N; i++) {
      const a = S.A.v[i] * open.v[i], e = S.E.v[i], birth = (S.o[i] = turn.v[i] * (EDGE - a - e)), old = lit(a, e), alpha = lerp(0.8, 1, old) * dim; if (a >= v.age) S.old++; if (e < v.left) S.near++;
      const x = life(g, S, Y(i), a, e, alpha, { w: lw * lerp(0.42, 1, old), dots: Math.min(lw, k * 0.66) * lerp(0.75, 1, old), far: ahead.v[i], birth }), s = slide.v[i];
      g.globalAlpha = lerp(alpha, 1, s); dot(g, lerp(x, col, s), Y(i), lerp(r * lerp(0.75, 1, old), R, s), theme.age(a)); if (S.y > EST) dot(g, x, Y(i), r * 0.55, theme.ground);
    }
    g.restore();
    curve(g, N, i => [at(S, S.o[i] + S.A.v[i] + S.E.v[i] * ahead.v[i]), Y(i)], theme.ink2, 1.5, { alpha: 0.7 * ahead.v[50] * (1 - v.fold) * dim }); // where the lives end
  }

  /** a ruler, row by row: straight in its own alignment, bent in the other one */
  function ruler(g, S, key, on) {
    if (on < 0.01) return; const P = [];
    for (let i = N - 1; i >= 0; i--) { const x = S.o[i] + (key === 'birth' ? v.age : S.A.v[i] + S.E.v[i] - v.left); if (x <= EDGE + 0.1) P.push([at(S, x), Y(i)]); } if (!P.length) return;
    P.unshift([P[0][0], top - 7]); if (P.length > N) P.push([P[N][0], bottom() + 5]); curve(g, P.length, i => P[i], theme.ink, 3, { alpha: on, cap: 'butt' });
    text(g, String(Math.round(v[key === 'birth' ? 'age' : 'left'])), at(S, key === 'birth' ? v.age : EDGE - v.left), bottom() + Z.ax + 9, { size: Z.ax + 4, weight: 800, color: theme.ink, align: 'center', alpha: on * clamp(3 * (key === 'birth' ? 1 - v.flip : v.flip) - 2) });
  }

  /** where the reader can take hold of the line */
  const lineX = S => at(S, st.ruler === 'end' ? EDGE - v.left : v.age);
  function grip(g) {
    if (ctx.step !== LAST) return; const q = hot?.S ? { S: hot.S, a: hot.S.A.v[hot.i] } : mine(), T = q && side[q.S === side[0] ? 1 : 0], low = q && (above(q.S.pop, q.a) > 80 || above(T.pop, demog.ageAtRemaining(T.lt, demog.exAt(q.S.lt, q.a))) > 80); // the words of a young person stand where the grip is: it moves up
    const r = ctx.phone ? 8 : 10, y = Y(low ? 44 : 14), w = r * 0.62; g.save(); g.globalAlpha = Math.max(v.birth, v.end) * v.say * clamp(Math.abs(2 * v.flip - 1) * 4 - 3);
    for (const S of side) { const x = lineX(S); dot(g, x, y, r, theme.ink, theme.ground); g.fillStyle = theme.ground; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x + d * w, y); g.lineTo(x + d * w * 0.3, y - w * 0.7); g.lineTo(x + d * w * 0.3, y + w * 0.7); g.fill(); } }
    g.restore();
  }

  function axis(g) {
    const y = bottom() + Z.ax + 9, birth = (1 - v.fold) * clamp(1 - 2 * v.flip) * open.v[0], end = (1 - v.fold) * clamp(2 * v.flip - 1), o = { size: Z.ax, color: theme.ink2, align: 'center' };
    const ticks = (list, place, alpha, now, on) => { for (const S of side) for (const t of list) text(g, String(t), at(S, place(t)), y, { ...o, alpha: alpha * (Math.abs(t - now) < Math.max(ctx.phone ? 14 : 7, (1.5 * Z.ax) / k) ? 1 - on : 1) }); };
    ticks([20, 40, 60, 80, 100], t => t, birth, v.age, v.birth); ticks([0, 15, 30, 45, 60], t => EDGE - t, end, v.left, v.end);
    text(g, ctx.phone ? 'age' : 'years lived', cx, y, { ...o, alpha: birth }); text(g, 'years ahead', cx, y, { ...o, alpha: end });
  }

  // ---------------------------------------------------------------- what the picture says
  const yearOf = S => { const y = String(Math.floor(S.y + 1e-6)); return S.y > EST ? (ctx.phone ? y + ', proj.' : y + ', projection') : y; }, side2 = (S, a, b) => (S.s < 0 ? a : b);
  /** the largest type in which a name fits into a width, on one line or on two */
  function fit(g, name, width) {
    return (fits[name] ||= (() => { for (let size = Z.t; ; size--) { const f = font(size, 800, 'display'), L = wrap(g, name, width, f); g.font = f; const w = Math.max(...L.map(l => g.measureText(l).width)); if (size <= 13 || (w <= width && L.length <= (size > Z.t * 0.6 ? 1 : size > Z.t * 0.5 ? 2 : 3))) return { size, L, w }; } })());
  }
  function heads(g) {
    if (v.heads < 0.01) return; const b = ctx.box, y = b.y, named = ctx.step > 4, ends = v.end > v.birth, on = Math.max(v.birth, v.end), n = Math.round(v.left), a = Math.round(v.age); let plain = true; g.save(); g.globalAlpha = v.heads; g.font = font(Z.n, 800, 'display'); const count = g.measureText('88').width; g.font = font(Z.c); const [free, tight] = ['of 100 have fewer', '(by years ahead: 88)'].map(t => b.w / 2 - gut - 6 - count - 9 - g.measureText(t).width - 14); // between the middle and the words beside the count, in their first two rows and in the third
    for (const S of side) {
      const inner = side2(S, 'right', 'left'), outer = side2(S, 'left', 'right'), rim = side2(S, b.x, b.r), x = cx + S.s * (gut + 6), [name, sub] = S.title ? [S.title[0], ctx.phone ? '' : S.title[1]] : named ? [S.p.name, yearOf(S)] : [yearOf(S), 'the world'], { size, L, w } = fit(g, name, ctx.compact ? b.w / 2 - (S.title ? 14 : 70) : S.title ? 260 : Math.min(185, free)), step = size * 1.05, o = { size: Z.c, color: theme.ink2 };
      L.forEach((l, i) => text(g, l, x, y + Z.ty + (i - (ctx.compact ? L.length - 1 : 0)) * step, { size, weight: 800, face: 'display', color: theme.ink, align: inner }));
      g.font = font(Z.c); const long = g.measureText(sub).width, beside = ctx.compact && gut + 6 + w + 8 + long <= Math.min(cx - 8, ctx.W - 20 - cx), above = ctx.compact && !beside && !S.title, split = !ctx.compact && L.length === 1 && long > tight; // the words stand under the name. Where that row belongs to the count they stand beside the name, or above it if there is no room, and beside a long third row on two lines
      (split ? sub.split(', ') : [sub]).forEach((t, i) => text(g, t, beside ? x + S.s * (w + 8) : x, y + Z.ty + (beside ? 0 : above ? -(L.length - 1) * step - size - 4 : ctx.compact ? 20 : (L.length - 1) * step + 23) + i * 18, { ...o, align: inner }));
      const wide = text(g, String(ends ? S.near : S.old), rim, y + Z.ny, { size: Z.n, weight: 800, face: 'display', color: theme.ink, align: outer, alpha: on });
      [...(ends ? ['of 100 have fewer', `than ${n} years left`] : ['of 100 are', `${a} or older`]), ends ? `(${a} or older: ${S.old})` : `(by years ahead: ${S.near})`].forEach((t, i) => Z.cy[i] && text(g, t, rim - S.s * (wide + 9), y + Z.cy[i], { ...o, align: outer, alpha: on * (i < 2 ? 1 : v.both) }));
      plain &&= L.length === 1 && !above && !split;
    }
    if (plain && ctx.step === LAST) text(g, 'the rulers disagree', cx, ctx.phone ? y + Z.ty - 22 : ctx.compact ? y + Z.cy[0] + 7 : top - 12, { size: Z.c + (ctx.phone ? 0 : 1), weight: 800, color: theme.accent, align: 'center', halo: theme.ground, alpha: v.heads * v.clash });
    g.restore();
  }

  const centre = S => ((S.A.v[49] + S.A.v[50]) / 2) * open.v[50];
  /** the person in the middle: half are younger, half are older */
  function middle(g) {
    const m = v.mid * open.v[50]; if (m < 0.01) return; g.save(); const y = Y(49.5);
    for (const S of side) {
      const a = centre(S), x = life(g, S, y, a, 0, m, { w: lw * 2.2, color: theme.ink }), o = { align: side2(S, 'right', 'left'), halo: theme.ground }; g.globalAlpha = m;
      line(g, x, y, x + S.s * 24, y, theme.ink, 1.5); text(g, String(Math.round(a)), x + S.s * 32, y + Z.say * 0.36, { ...o, size: Z.say * 1.25, weight: 800, face: 'display', color: theme.ink }); text(g, 'median age', x + S.s * 32, y + Z.say * 0.36 + Z.c * 1.3, { ...o, size: Z.c, color: theme.ink2, alpha: S.s > 0 && ctx.phone && pitch < 1.54 ? 1 - v.why : 1 });
    }
    g.restore();
  }

  /** the middle ages of the worlds seen so far, written down where the crowd on the right leaves room. On a low phone the first gives way, which the crowd on the left shows as well; on a very low one the words under the number on the right do too */
  function ledger(g) {
    if (v.why < 0.01) return; const lead = Z.c * 1.5, x = ctx.box.r, y = bottom() - lead * (ctx.phone ? 3 : 3.4), col = Z.c * 2.1;
    if (!ctx.phone) text(g, 'median age', x, y - lead * 1.1, { size: Z.c, color: theme.ink2, align: 'right', alpha: v.why });
    WHY.forEach((w, i) => { if (!why.seen.has(i) || (!i && ctx.phone && pitch < 1.94)) return; const o = { size: Z.c, weight: i === why.now ? 800 : 500, color: i === why.now ? theme.ink : theme.ink2, align: 'right', alpha: v.why }; text(g, String(Math.round(i === why.now && ctx.step === 1 ? centre(side[1]) : demog.medianAge(w.pop))), x, y + i * lead, o); text(g, i ? w.title[0].toLowerCase() : 'rates of 1950', x - col, y + i * lead, o); });
  }

  /** 1889 and 1916, written where the crowd leaves room */
  function law(g) {
    const m = v.law * v.birth, u = smooth((70 - v.age) / 5); if (m < 0.01 || v.age > 70.01) return; const S = side[0], lead = Z.c * 1.25, o = { size: Z.c, color: theme.ink };
    line(g, at(S, 70), top, at(S, 70), bottom(), theme.a('ink', 0.45 * m * u), 1.5);
    for (const [age, year, dx, align, alpha] of [[70, 1889, -9, 'right', m], [65, 1916, 9, 'left', m * smooth(u * 3 - 2)]]) [ctx.phone ? String(year) : `Germany, ${year}:`, ctx.phone ? `from ${age}` : `old from ${age}`].forEach((t, i) => text(g, t, at(S, age) + dx, Y(28) + i * lead, { ...o, align, alpha, weight: i ? 700 : 500 }));
  }

  /** how many years are ahead of somebody aged a, written under the end of that life, in fewer words where the longer of the two lives comes close to the rail or the text, and never under the rail */
  function tail(g, S, a, y, birth, alpha, e = demog.exAt(S.lt, a)) {
    const room = Math.min(ctx.W - 20 - cx, ctx.box.w / 2 + 30) - 5 - gut - k * (a + Math.max(...side.map(S => demog.exAt(S.lt, a)))), word = ctx.compact || room < 5.4 * Z.c ? 'ahead' : 'years ahead', n = String(Math.round(e)), wide = Math.max(...[[word, font(Z.c)], [n, font(Z.say, 800, 'display')]].map(([t, f]) => { g.font = f; return g.measureText(t).width; }));
    const x = cx + S.s * Math.min(gut + k * (birth + a + e) + 5, (S.s < 0 ? Math.min(cx - 3, ctx.box.w / 2 + 20) : ctx.W - 20 - cx) - wide), o = { align: side2(S, 'right', 'left'), halo: theme.ground, alpha };
    text(g, n, x, y + Z.say, { ...o, size: Z.say, weight: 800, face: 'display', color: theme.ink }); text(g, word, x, y + Z.say + Z.c * 1.15, { ...o, size: Z.c, color: theme.ink2 });
  }
  const youngest = (S, a) => { let i = N - 1; while (i > 0 && S.A.v[i - 1] >= a) i--; return i; }; // the row where the people of age a and over begin
  /** two people who have just turned 65 stand where the old begin by birthday */
  function pair(g) {
    if (v.pair < 0.01) return; g.save();
    for (const S of side) {
      const i = youngest(S, 65), e = demog.exAt(S.lt, 65), y = Y(i), birth = turn.v[i] * (EDGE - 65 - e), x = life(g, S, y, 65, e * v.future, v.pair, { w: lw * 1.9, dots: k * 0.85, birth });
      g.globalAlpha = v.pair; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) person(g, x + dx, y + dy, Z.fig, 65, theme.ground); person(g, x, y + lw * 0.9, Z.fig, 65, theme.age(65)); tail(g, S, 65, y, birth, clamp(1 - 3 * v.flip) * smooth(v.future * 4), e * v.future);
    }
    g.restore();
  }

  /** the ages at which the ruler from the end begins to count, written into the space between the crowds */
  function from(g) {
    const alpha = v.say * v.end * clamp(2 * v.flip - 1) * (hot ? 0.4 : 1); if (alpha < 0.01) return; const y = Y(66), n = side.map(S => String(Math.round(demog.ageAtRemaining(S.lt, v.left)))), room = side.map(S => gut + k * Math.min(...S.o.subarray(52, 74))), o = { size: Z.say, weight: 800, face: 'display', color: theme.ink, alpha };
    g.font = font(Z.say, 800, 'display'); if (n.some((t, i) => g.measureText(t).width + 9 > room[i])) return;
    side.forEach((S, i) => text(g, n[i], cx + S.s * (ctx.phone ? 5 : 8), y + Z.say, { ...o, align: side2(S, 'right', 'left') }));
    (ctx.phone ? ['left at', `${Math.round(v.left)} years`] : [`${Math.round(v.left)} years left at`]).forEach((t, i) => text(g, t, cx, y - 6 - i * Z.c * 1.2, { size: Z.c, color: theme.ink2, align: 'center', alpha }));
  }

  // ---------------------------------------------------------------- one person, and the one on the other side with as many years ahead
  function person2(g, S, a, own, color, words) {
    const e = demog.exAt(S.lt, a), y = high(above(S.pop, a)), birth = turn.v[50] * (EDGE - a - e), mid = clamp(at(S, birth + (a + e) / 2), side2(S, ctx.box.x + 70, cx), side2(S, cx, ctx.box.r - 70));
    life(g, S, y, a, e, 1, { w: lw * 1.9, dots: k * 0.85, far: ahead.v[50], birth, color }); g.globalAlpha = 1; dot(g, at(S, birth + a), y, lw * 1.5, color === G ? theme.age(a) : color, theme.ground, 1.5);
    text(g, words(Math.floor(a), Math.round(e)), mid, y < top + 34 ? y + Z.c + 12 : y - 9, { size: Z.c, weight: 700, color: own ? theme.you : theme.ink, align: 'center', halo: theme.ground, haloWidth: 6 });
  }
  /** the reader, if one of the crowds is their country in a year in which they are alive */
  function mine() { const p = ctx.you.get(); if (!p || ctx.step !== LAST) return null; const i = [1, 0].find(i => st.who[i].id === p.country && side[i].y >= p.born + 0.5 && side[i].y <= Math.max(p.born + 100.5, TODAY)); return i == null ? null : { S: side[i], a: side[i].y - p.born, own: true }; }
  function twins(g) {
    const q = hot?.S ? { S: hot.S, a: hot.S.A.v[hot.i] } : mine(); if (!q || v.fold > 0.01 || v.front > FIRST) return; g.save();
    const T = side[q.S === side[0] ? 1 : 0], e = demog.exAt(q.S.lt, q.a), b = demog.ageAtRemaining(T.lt, e), far = ahead.v[50] > 0.5, some = Math.abs(demog.exAt(T.lt, b) - e) < 0.3, say = (a, e) => (far ? `aged ${a}, ${e} ${ctx.compact ? '' : 'years '}ahead` : `aged ${a}`);
    if (far && some) person2(g, T, b, false, G, say); else if (far) text(g, `nobody has ${Math.round(e)} ahead`, at(T, EDGE / 2), Y(50), { size: Z.c, weight: 700, color: theme.ink, align: 'center', halo: theme.ground, haloWidth: 6 });
    person2(g, q.S, q.a, q.own, q.own ? theme.you : G, (a, e) => (q.own ? `you, ${a}: ${e} ahead` : say(a, e))); g.restore();
  }

  // ---------------------------------------------------------------- every year at once
  let carpet = null; const SOFT = 10; // years over which a new column grows
  function field(g) {
    if (v.front <= FIRST) { carpet = null; return; }
    const hist = history(world), skip = ctx.phone ? 2 : 1, R = dotR(), solid = Math.min(END, Math.floor(v.front - SOFT)), n = solid - FIRST + 1, now = EST - FIRST, xy = key => i => [X(FIRST + i), high(hist[i][key])];
    const column = (g, y, s) => { const q = hist[y - FIRST], a = (q.ages ||= agesOf(q.pop)); for (let i = 0; i < N; i++) { const over = N - 0.5 - i, m = over < q.by15 ? 1 : over < q.by65 ? 0.9 : 0.8; g.globalAlpha = m; dot(g, X(y), Y(i), R * s * m * (y > EST ? 0.75 : 1), theme.age(a[i])); } g.globalAlpha = 1; };
    if (!carpet) { carpet = document.createElement('canvas'); carpet.width = ctx.canvas.width; carpet.height = ctx.canvas.height; carpet.g = carpet.getContext('2d'); carpet.g.scale(ctx.dpr, ctx.dpr); carpet.next = FIRST; } // finished columns are kept as a picture
    for (const t = performance.now() + 14; carpet.next <= solid && performance.now() < t; carpet.next += skip) column(carpet.g, carpet.next, 1); if (carpet.next <= solid) ctx.invalidate(); // after a jump the rest follows in the next frames
    if (n > 0) { const w = Math.min(carpet.width, Math.ceil((X(Math.min(solid, carpet.next - 1)) + (X(1951) - X(1950)) / 2) * ctx.dpr)); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(carpet, 0, 0, w, carpet.height, 0, 0, w, carpet.height); g.restore(); }
    for (let y = Math.max(FIRST, solid + 1); y <= Math.min(END, v.front); y++) if ((y - FIRST) % skip === 0) column(g, y, ease.out(clamp((v.front - y) / SOFT)));
    if (n < 2) return;

    const come = y => smooth((v.front - SOFT - y) / 8), small = { size: ctx.phone ? 13 : 15, color: theme.ink2 }, last = come(END - 6), edge = X(EST + 0.5), near = Math.max(0, (ctx.phone ? 21 : 40) - (high(hist[END - FIRST].by65) - high(hist[END - FIRST].by15))) / 2; // the two numbers at the right keep apart
    const fine = ctx.phone && pitch < 1.54; // a very low phone: the two lines run so close together that the thick one and its dark rim would hide the other
    for (const [key, w] of [['by65', fine ? 1.4 : 2.2], ['by15', fine ? 2.8 : ctx.phone ? 3.6 : 5]]) { curve(g, n, xy(key), theme.ground, w + (fine ? 1.4 : 5)); curve(g, Math.min(n, now + 1), xy(key), theme.ink, w); if (n > now + 1) curve(g, n - now, i => xy(key)(now + i), theme.ink, w, { dash: [0.1, w * 1.9] }); }
    const me = marks(hist, solid);
    for (const [key, dy, words] of [['by65', ctx.phone ? 2 : 4, ['are 65', 'or older']], ['by15', 9, ['have fewer than', '15 years left']]]) {
      const [x0, y0] = xy(key)(0), x = X(END), y = high(hist[END - FIRST][key]) + (key === 'by65' ? near : -near), whole = i => String(Math.round(hist[i][key]));
      text(g, whole(0), x0 - 9, y0 + dy, { size: ctx.phone ? 14 : 17, weight: 800, color: theme.ink, align: 'right', alpha: come(FIRST) });
      const yn = xy(key)(now)[1] + (key === 'by15' ? -10 : ctx.phone ? 17 : 21); if ((!ctx.phone || N * pitch > 200) && !me.some(([x, y]) => Math.abs(x - edge - 6) < 56 && Math.abs(y - yn) < 32)) text(g, whole(now), edge + 6, yn, { size: ctx.phone ? 14 : 17, weight: 800, color: theme.ink, halo: theme.ground, alpha: come(EST) });
      const w = text(g, whole(END - FIRST), x + (ctx.phone ? 9 : 12), y + Z.say * 0.36, { size: Z.say, weight: 800, face: 'display', color: theme.ink, alpha: last }); if (!ctx.phone) words.forEach((t, i) => text(g, t, x + w + 20, y - 3 + i * 17, { ...small, alpha: last }));
    }
    if (!ctx.phone) for (const [y, why, below, align] of [[1960, 'famine in China', 'by15', 'left'], [2021, 'COVID-19', 'by65', 'right']]) { const x = X(y), y0 = high(hist[y - FIRST].by15) + 5, y1 = high(hist[y - FIRST][below]) + 22; const near = align === 'right' && me.some(q => Math.abs(q[0] - x) < 70 && Math.abs(q[1] - y1) < 60), y2 = y1 + (near ? 20 : 0); if (near && ctx.you.get().born + 65 > TODAY - 4) continue; line(g, x, y0, x, y2, theme.a('ink', come(y)), 1.5); text(g, why, x + (align === 'right' && !near ? 5 : -5), y2 + 14, { size: 14, color: theme.ink, align: near ? 'left' : align, halo: theme.ground, alpha: come(y) }); } // to the other side of the line if the reader's own passes here // two years whose death rates show in the thick line
    { const i = hist.findIndex(q => q.by65 > q.by15), x = X(FIRST + i - 0.5), y = high(hist[i].by65); line(g, x, top - 4, x, y - 5, theme.a('ink', come(1996)), 1.5); text(g, ctx.phone ? '1995' : 'they cross', x, top - 8, { ...small, align: 'center', alpha: come(1996) }); }
    for (const y of [1950, 2000, 2050, 2100]) text(g, String(y), X(y), bottom() + Z.ax + 9, { size: Z.ax, color: theme.ink2, align: 'center', alpha: come(y - 8) });
    line(g, edge, top - 4, edge, bottom() + 4, theme.a('ink', 0.5 * come(EST)), 1); text(g, 'projection', edge + 6, top - 8, { ...small, alpha: come(EST) });
    text(g, 'The world', X(FIRST), ctx.box.y + Z.ty, { size: Z.t, weight: 800, face: 'display', color: theme.ink, alpha: come(FIRST) }); text(g, ctx.phone ? 'every second year, 100 people each' : 'one column for every year, 100 people in each, the oldest on top', X(FIRST), ctx.box.y + Z.ty + (ctx.compact ? 19 : 23), { size: Z.c, color: theme.ink2, alpha: come(FIRST) });
    reader(g, hist, solid); if (ctx.phone) { const o = { ...small, color: theme.ink, align: 'right', halo: theme.ground, alpha: last }; text(g, 'the last 15 years', X(END), top + (N * pitch > 200 ? 17 : 9), o); text(g, '65 or older', X(END), high(hist[END - FIRST].by65) + 20, o); }
    if (hot?.year) line(g, X(hot.year), top - 4, X(hot.year), bottom() + 4, theme.ink, 1.5);
  }
  /** where the reader stands today, turns 65 and has fewer than 15 years left */
  function marks(hist, solid) { const p = ctx.you.get(); if (!p) return []; const y1 = Math.min(solid, p.born + 99); return [Math.min(Math.floor(TODAY), y1), p.born + 65, crossing(world, p.born)].filter(y => y >= Math.max(FIRST, p.born) && y <= y1).map(y => [X(y), high(above(hist[y - FIRST].pop, y - p.born))]); }
  /** the reader climbs through the crowd, because more and more of it is younger, and crosses both lines */
  function reader(g, hist, solid) {
    const p = ctx.you.get(); if (!p) return; const y0 = Math.max(FIRST, p.born), y1 = Math.min(solid, p.born + 99), now = Math.min(Math.floor(TODAY), y1), P = y => [X(y), high(above(hist[y - FIRST].pop, y - p.born))]; if (y1 <= y0) return;
    curve(g, y1 - y0 + 1, i => P(y0 + i), theme.ground, 7); if (now > y0) curve(g, now - y0 + 1, i => P(y0 + i), theme.you, 3); if (y1 > now) curve(g, y1 - now + 1, i => P(now + i), theme.you, 3, { dash: [0.1, 6.5] });
    const o = { size: Z.c, weight: 700, color: theme.you, halo: theme.ground }, [x, y] = P(now), next = [p.born + 65, crossing(world, p.born)].map((t, i) => (t && t >= FIRST && t <= y1 ? [t, ...P(t), i || t > 2088] : null)); dot(g, x, y, 5.5, theme.you, theme.ground);
    // the word stands at the first place beside the dot that the next two dots and their years leave free
    const busy = next.flatMap((q, i) => { if (!q) return []; const [, X, Y, left] = q; return [[X - 7, X + 7, Y - 7, Y + 7], ...(ctx.phone ? [] : [left ? [X - 46, X - 9, Y + (i ? -21 : -8), Y + (i ? -8 : 5)] : [X + 8, X + 46, Y + 7, Y + 20]])]; });
    text(g, 'you', x + 11, y + ([15, 4, 28, -8, 40].find(d => y + d < bottom() + 2 && y + d - 11 > top && !busy.some(([a, b, c, e]) => x + 38 > a && x + 10 < b && y + d + 4 > c && y + d - 11 < e)) ?? 4), o);
    next.forEach((q, i) => { if (!q) return; const [t, x, y, left] = q; dot(g, x, y, 4, theme.you, theme.ground); if (!ctx.phone) text(g, String(t), x + (left ? -11 : 10), y + (i ? -9 : left ? 4 : 19), { ...o, align: left ? 'right' : 'left' }); });
  }
  /** the year from which on somebody born then has fewer than so many years left, by the death rates of each year; an epidemic can put them beyond the line for a while before */
  function crossing(p, born, left = 15) { let y = END; while (y >= FIRST && y - born >= demog.ageAtRemaining(table(p, y), left)) y--; return y === END ? null : y + 1; }

  // ---------------------------------------------------------------- the two switches of the second step
  const swap = ['Longer lives: death rates of 2023', 'Fewer births: birth rates of 2023'].map(label => ui.toggle(ctx.$('.why'), { label, on: () => { cues = []; why.done = true; settle(); } })), answer = ctx.$('.answer');
  function settle(now = +swap[0].value + 2 * swap[1].value, dur = 1100) {
    why.now = now; why.seen.add(now); swap.forEach((t, i) => t.set(!!(now & (1 << i)))); if (now) answer.classList.add('on');
    people(side[0], world, FIRST, dur, WHY[0]); people(side[1], world, FIRST, dur, WHY[now]); ctx.describe(`${SAY[1]} Now: ${WHY[now].title[1]}, median age ${Math.round(demog.medianAge(WHY[now].pop))}.`); ctx.invalidate();
  }

  // ---------------------------------------------------------------- controls of the last step
  const box = ctx.controls(), said = ctx.$('.verdict'), mineEl = ctx.$('.mine');
  const which = ui.choice(box, { label: 'Measure from', options: [['birth', 'birth'], ['end', 'the end']], value: st.ruler, on: r => { st.ruler = r; play(); } });
  const bars = { birth: ui.range(box, { label: 'Old from the age of', min: 50, max: 85, step: 1, value: st.age, on: x => { st.age = x; play(0); } }), end: ui.range(box, { label: 'Old with fewer than', min: 5, max: 30, step: 1, value: st.left, format: x => `${x} years left`, on: x => { st.left = x; play(0); } }) };
  let next = 0, asked = 0, fresh = -1; // asked: how often two crowds have been wished for; fresh: the wish that came with another country of the reader
  const two = box.appendChild(h('div', { class: 'two', onchange: () => asked++ })), picks = st.who.map((w, i) => { const col = two.appendChild(h('div', { class: 'controls' })); return { id: ui.country(col, { label: i ? 'Right' : 'Left', value: w.id, about: 'deaths', on: async id => { await get(id); if (!i && fresh === asked) choose(start()); else w.id = id; play(); } }), y: ui.scrub(col, { label: 'Year', min: FIRST, max: END, value: w.y, speed: 9, format: y => String(Math.floor(y + 1e-6)), on: y => { w.y = y; play(0); } }) }; });
  ui.button(box, { label: 'Show me two that disagree', kind: 'quiet', on: async () => { const n = ++asked, ids = PAIRS[next++ % PAIRS.length]; await Promise.all(ids.map(get)); if (n !== asked) return; choose(ids.map(id => ({ id, y: EST }))); play(); } });
  const choose = who => who.forEach((w, i) => { Object.assign(st.who[i], w); picks[i].id.set(w.id); picks[i].y.play(false); picks[i].y.set(w.y); });

  function play(dur = 800) {
    if (ctx.step !== LAST) return; const end = st.ruler === 'end'; st.who.forEach((w, i) => { const p = places[w.id]; if (side[i].title || side[i].p !== p || side[i].y !== w.y) people(side[i], p, w.y, dur); });
    bars.birth.el.hidden = end; bars.end.el.hidden = !end; if (v.target('flip') !== +end) swing(+end); rule(st.ruler, dur); v.to({ age: st.age, left: st.left }, { dur: dur / 2 }); tell(); dates(); ctx.invalidate();
  }
  /** what the two rulers say, in words */
  function tell() {
    const year = S => Math.floor(S.y + 1e-6), [L, R] = side, q = side.map(S => ({ n: L.p !== R.p && L.y === R.y ? S.p.c.the : `${S.p.c.the} in ${year(S)}`, birth: Math.round(above(S.pop, st.age)), end: Math.round(above(S.pop, demog.ageAtRemaining(S.lt, st.left))) }));
    const who = r => Math.sign(q[1][r] - q[0][r]), older = r => q[who(r) > 0 ? 1 : 0].n, score = r => `${Math.max(q[0][r], q[1][r])} to ${Math.min(q[0][r], q[1][r])}`, same = who('birth') === who('end'), apart = who('birth') * who('end') < 0, is = r => (/ countries( in |$)/.test(older(r)) ? 'are' : 'is');
    said.innerHTML = `By birthdays ${who('birth') ? `${older('birth')} ${is('birth')} older, ${score('birth')}` : `the two are level at ${q[0].birth}`}. By the years ahead ${who('end') ? (same ? `too, ${score('end')}` : `${who('birth') ? 'it is ' : ''}${older('end')}${who('birth') ? '' : ` ${is('end')} older`}, ${score('end')}`) : `${same ? 'too, ' : 'they are level at '}${q[0].end}`}. <b>${same ? 'The rulers agree.' : apart ? 'The rulers disagree.' : 'One ruler sees a difference, the other none.'}</b>`; v.to({ clash: +apart }, { dur: 300 });
    ctx.describe(`Two crowds of 100 people, ${q[0].n} on the left and ${q[1].n} on the right. ${said.textContent}`);
  }
  /** from when on the reader is old by either ruler as it stands now, in their own country, once its figures are there */
  function dates() {
    const p = ctx.you.get(), q = p && places[p.country]; mineEl.hidden = !q; if (!q) return;
    const a = p.born + st.age, b = crossing(q, p.born, st.left), old = (y, word) => (y == null ? 'will be old only after 2100' : y > TODAY ? `will be old ${word} ${y}` : `have been old since ${y}`);
    mineEl.textContent = `By birthday you ${old(a, 'in')}, when you turn${a > TODAY ? '' : 'ed'} ${st.age}. By the years ahead you ${old(b, 'from about')}, with fewer than ${st.left} left (${b && b <= EST ? '' : 'UN projection for '}${q.c.the}).`;
  }
  /** the reader has changed: the sentence follows, and with another country the first pair of crowds, as if they had chosen it on the left */
  function moved() { dates(); if (ctx.home === home) return; home = ctx.home; fresh = ++asked; picks[0].id.set(home, true); return get(home).then(dates); }

  // ---------------------------------------------------------------- in words and numbers
  const at15 = (p, y) => Math.round(demog.ageAtRemaining(table(p, y), 15)), crowds = 'Two crowds of 100 people back to back, one line for each life, the world of 1950 on the left, of 2023 on the right.';
  const SAY = [
    `${crowds} The person in the middle is ${Math.floor(world.c.at('med', FIRST))} in 1950 and ${Math.floor(world.c.at('med', EST))} in 2023.`,
    'Two crowds of 100 people back to back. On the left the world of 1950 with its birth and death rates kept until its shape no longer changes: the median age is 22. On the right the same world, with the death rates or the birth rates of 2023 if you switch them on: longer lives alone make it younger, 20, fewer births alone make it older, 38.',
    `${crowds} A vertical line at the age of 65: 5 people are beyond it in 1950 and 10 in 2023. Dots add the years ahead of everybody: 11 for somebody aged 65 in 1950, 18 for somebody aged 65 in 2023.`,
    `${crowds} All lives are pushed outwards until their ends meet at the two edges. A line marks the last 15 years: 9 people are beyond it in 1950, 7 in 2023. It lies at the age of ${at15(world, FIRST)} and of ${at15(world, EST)}.`,
    'One column of 100 dots for every year from 1950 to 2100, coloured by age. Of 100 people, 5 were 65 or older in 1950, 10 in 2023, and 24 will be in 2100. Fewer than 15 years were left to 9 in 1950 and to 7 in 2023, and will be to 14 in 2100. The values after 2023 are projections.',
    'Japan on the left and Bulgaria on the right in 2023. 30 of 100 Japanese and 22 of 100 Bulgarians are 65 or older; 18 and 19 have fewer than 15 years left.',
  ];
  ctx.numbers(() => {
    if (ctx.step === 1) return { caption: 'The world with birth and death rates kept for ever (stable populations)', head: ['Rates', 'Median age', '65 or older, %', 'Under 15, %', 'Growth per year, %'], rows: WHY.map(w => [data.capital(w.title[1]), fmt.num(demog.medianAge(w.pop), 1), fmt.num(above(w.pop, 65), 1), fmt.num(100 - above(w.pop, 15), 1), fmt.num(100 * w.r, 1)]) };
    const P = ctx.step === LAST ? [...new Set(st.who.map(w => places[w.id]))] : ctx.step === 5 ? [places.JPN, places.BGR] : [world], one = x => fmt.num(x, 1), ratio = (pop, from) => one((100 * demog.popBetween(pop, from)) / demog.popBetween(pop, 20, from));
    return { caption: `${P.map(p => p.name).join(' and ')}: two measures of ageing. After 2023 projections`, head: ['Year', 'Median age', '65 or older, %', 'Age with 15 years left', 'Beyond that age, %', 'Old-age dependency ratio', 'Prospective ratio'],
      rows: P.flatMap(p => [1950, 1960, 1970, 1980, 1990, 2000, 2010, EST, 2030, 2040, 2050, 2060, 2070, 2080, 2090, END].map(y => { const q = history(p)[y - FIRST]; return [P.length > 1 ? `${p.name} ${y}` : y, one(demog.medianAge(q.pop)), one(q.by65), one(q.from), one(q.by15), ratio(q.pop, 65), ratio(q.pop, q.from)]; })) };
  });

  // ---------------------------------------------------------------- steps
  let cues = []; // [ms since the step began, what happens then], in order of time; all at once when motion is off
  ctx.tick(() => { const n = cues.length; while (cues.length && ctx.stepTime >= cues[0][0]) cues.shift()[1](); return n > 0; });
  /** which ruler rules */
  const rule = (r, dur = 500) => v.to({ birth: +(r === 'birth'), end: +(r === 'end') }, { dur: r ? dur : 900 });
  /** its line comes in from the edge and counts as it goes */
  const sweep = (r, to, dur = 1000) => { v.set(r === 'birth' ? { age: EDGE } : { left: 0 }); rule(r, 300); v.to(r === 'birth' ? { age: to } : { left: to }, { dur }); };
  const swing = on => { turn.to(all(on), { dur: 1300, stagger: i => (N - 1 - i) * 6 }); v.to({ flip: on }, { dur: 1500, delay: 200 }); };

  function step(i, prev) {
    const jump = prev < 0, back = prev === 4, wait = jump ? -1e9 : back ? 1500 : 0, cue = (ms, fn) => cues.push([ms + wait, fn]); cues = []; hot = null; ctx.tip.hide(); // back: the lives unfold out of the calendar first
    for (const p of picks) if (i !== LAST) p.y.play(false);
    if (i === 1) { if (why.done) settle(why.now); else { settle(0); cue(4200, () => settle(1)); cue(8600, () => { why.done = true; settle(2); }); } } // whoever does not touch the switches sees them work
    else if (i <= 4) { people(side[0], world, FIRST, jump ? 0 : 900); people(side[1], world, i === 0 && jump ? FIRST : EST, jump ? 0 : 900); }
    if (i === 0 && jump) { v.to({ run: EST }, { dur: 3400, delay: 2300, ease: 'linear' }); open.to(all(1), { dur: 1000, stagger: r => r * 9 }); } else { v.set({ run: EST }); open.set(all(1)); }
    const drawn = i === 2 && prev < 2; // the line is drawn first, then the years ahead
    v.to({ mid: +(i < 2), why: +(i === 1), heads: +(i !== 4) }, { dur: 600, delay: i === 0 && jump ? 1300 : back ? 300 : 0 }); // the names wait until those of the calendar have gone
    v.to({ pair: +(i === 2 || i === 3) }, { dur: 600, delay: drawn ? 2300 : 0 }); v.to({ law: +drawn }, { dur: 400 }); const quiet = i === 5 && back; v.to({ both: +((i > 4 || i === 3) && !quiet), say: +((i > 4 || i === 3) && !quiet) }, { dur: 500, delay: i === 3 && prev === 2 ? 2900 : 0 });
    ahead.to(all(+(i > 1)), drawn ? { dur: 1000, delay: 4000, stagger: r => r * 9 } : { dur: 600 }); if (!drawn) v.to({ future: +(i > 1) }, { dur: 500 }); else v.to({ future: 1 }, { dur: 1200, delay: 2700, ease: 'linear' });
    if (i === 4) { v.to({ fold: 1 }, { dur: 600 }); slide.to(all(1), { dur: 1100, delay: 450, stagger: r => (N - r) * 4 }); v.to({ front: END + 2 * SOFT }, { dur: 3200, delay: 1700, ease: 'linear' }); rule(null); }
    else { v.to({ front: FIRST }, { dur: 600 }); slide.to(all(0), { dur: 1000, delay: back ? 400 : 0 }); v.to({ fold: 0 }, { dur: 700, delay: back ? 1100 : 0 }); }

    if (i < 3) swing(0); else if (i === 3) swing(1); if (i !== 4 && i !== LAST) v.to({ left: 15 }, { dur: 500 });
    if (i < 2) rule(null);
    if (i === 2) { if (drawn) { cue(0, () => sweep('birth', 70, 900)); cue(1400, () => v.to({ age: 65 }, { dur: 600 })); cue(3700, () => v.to({ law: 0 }, { dur: 400 })); } else { rule('birth'); v.to({ age: 65 }); } }
    if (i === 3) { rule(null); v.to({ age: 65 }); cue(back ? 300 : 2000, () => sweep('end', 15)); }
    if (i === 5) {
      people(side[0], places.JPN, EST, 700); people(side[1], places.BGR, EST, 700); v.to({ age: 65 });
      if (back) { rule(null); turn.to(all(0), { dur: 350 }); v.to({ flip: 0 }, { dur: 350 }); cue(300, () => sweep('birth', 65)); cue(3200, () => { swing(1); rule('end'); }); cue(4600, () => v.to({ both: 1, say: 1 })); } else { swing(1); rule('end'); }
    }
    if (i === LAST) play(); else if (i !== 1) ctx.describe(SAY[i]);
  }

  function frame() {
    const { g, W, H } = ctx; g.clearRect(0, 0, W, H);
    if (ctx.step === 0 && side[1].y !== v.run) people(side[1], world, v.run, 0);
    axis(g); field(g); for (const S of side) crowd(g, S); law(g); ledger(g); for (const S of side) { ruler(g, S, 'birth', v.birth); ruler(g, S, 'end', v.end); } middle(g); pair(g); from(g); if (ctx.step === LAST) for (const S of side) tail(g, S, v.age, Y(youngest(S, v.age)), 0, v.say * v.birth * clamp(1 - 3 * v.flip) * (hot ? 0 : 1)); twins(g); grip(g); heads(g);
  }

  // ---------------------------------------------------------------- pointer
  let touched = -1;
  function point(p) {
    hot = null; const S = side[p.x < cx ? 0 : 1], i = N - 1 - Math.floor((p.y - top) / pitch), held = ctx.step === LAST && Math.abs(p.x - lineX(S)) < 8; ctx.cursor(held ? 'ew-resize' : ''); if (p.touch) touched = ctx.now;
    if (i < 0 || i >= N || p.x < ctx.box.x - 6 || p.x > ctx.box.r + 6 || held) return ctx.tip.hide();
    if (ctx.step !== 4) { hot = { S, i }; return; } const y = Math.round(X.invert(p.x)); if (y < FIRST || y > END || v.front < END) return ctx.tip.hide(); hot = { year: y }; const q = history(world)[y - FIRST];
    ctx.tip.show(X(y), high(q.by65) + 60, `<b>${y}${y > EST ? ', projection' : ''}</b><br>65 or older: ${Math.round(q.by65)} of 100<br>fewer than 15 years left: ${Math.round(q.by15)} of 100, from the age of ${Math.round(q.from)}`);
  }
  ctx.onPointer({
    move: point, tap: point, leave: () => { if (ctx.now === touched) return; hot = null; ctx.tip.hide(); }, // a finger leaves right after its tap
    grab: p => ctx.step === LAST && p.y > top - 10 && p.y < bottom() + 30 && Math.abs(p.x - lineX(side[p.x < cx ? 0 : 1])) < (p.touch ? 18 : 10) && 'x',
    drag: p => { const x = (Math.abs(p.x - cx) - gut) / k; st.ruler === 'end' ? bars.end.set(Math.round(EDGE - x), true) : bars.birth.set(Math.round(x), true); },
  });

  if (ctx.home !== home) moved(); // while the chapter was loading
  return { step, frame, resize, sleep() { carpet = null; }, you: moved };
}
