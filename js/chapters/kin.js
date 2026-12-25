// The family around one woman.
// Height is age, as on the Lexis diagram: everybody stands at the height of their own age. So the living all climb together, one year per
// year; whoever dies stays behind as a ring at the age they reached; the not yet born wait below the line of age 0 and rise over it.
// Sideways: the father's side left, the mother's side right, her own descendants below her. The woman herself never dies in the model.
// The dots are ONE random family; the averages of the model stand beside it as numbers.

import { pause, clamp, lerp, ease, smooth, sum, fmt, text, block, line, dot, ageGradient, data, demog, TODAY } from '../kit/index.js';

const NOW = 2023, HER = 1988, SEED = { NGA: 171384, KOR: 5263, REAL: 613, PLAY: 5098 }, BELOW = 9;   // BELOW: years under the horizon in which the unborn are visible
const KINDS = [['greatGrandparents', 'great-grandparents', 'great-grandmother', 'great-grandfather'], ['grandparents', 'grandparents', 'grandmother', 'grandfather'], ['parents', 'parents', 'mother', 'father'], ['auntsUncles', 'aunts and uncles', 'aunt', 'uncle'],
  ['siblings', 'siblings', 'sister', 'brother'], ['cousins', 'cousins', 'cousin', 'cousin'], ['children', 'children', 'daughter', 'son'], ['niecesNephews', 'nieces and nephews', 'niece', 'nephew'], ['grandchildren', 'grandchildren', 'granddaughter', 'grandson'], ['greatGrandchildren', 'great-grandchildren', 'great-granddaughter', 'great-grandson']];

// ================================================================ the two models

/** one year's rates for ever; `kids` sets another number of children per woman */
export function always(c, year = NOW, kids) {
  const f = c.asfr(year), now = demog.tfr(f), k = demog.kinship({ asfr: kids ? f.map(v => (v * kids) / now) : f, mxF: c.mx(year, 'f'), mxM: c.mx(year, 'm'), srb: c.at('srb', year) });
  return { count: k.count, ages: k.ages, lost: k.lost, draw: seed => k.sample(demog.rng(seed)) };
}

const N = 101, W = 100, M = 2 * N, LETTERS = [...'abcdghmnpqrstv'], MADE = { children: 'a', grandchildren: 'b', greatGrandchildren: 'c', parents: 'd', grandparents: 'g', greatGrandparents: 'h', siblings: 'mn', niecesNephews: 'pq', auntsUncles: 'rs', cousins: 'tv' };
/** Rates that change from year to year, as they really did (UN estimates to 2023, medium projection after; before 1950 those of 1950). The recursion of
 *  Caswell & Song 2021 with two sexes, on the blocks of demog.kinship(). `draw` makes one family; the averages need `solve()`, about half a second in small slices. */
export function asItWent(c) {
  const made = {}, yr = y => clamp(Math.floor(y), 1950, 2100);
  const blocks = y => (made[y] ||= (() => {
    const f = Float64Array.from(c.asfr(y)), mx = [c.mx(y, 'f'), c.mx(y, 'm')], P = [c.pop(y, 'f'), c.pop(y, 'm')], girls = 100 / (100 + c.at('srb', y)), S = mx.map((m, s) => demog.survivalRatios(demog.lifeTable(m, { sex: 'fm'[s] })));
    const all = p => f.reduce((s, v, x) => s + v * p[x], 0), g = f.map(v => (v * all(P[0])) / all(P[1])), rates = [f, g];     // men have as many children as women
    const pi = rates.map((r, s) => { const p = r.map((v, x) => v * P[s][x]), t = sum(p); return p.map(v => v / t); });       // ages of mothers and fathers at a birth
    return { mx, rates, girls, pi, share: [girls, 1 - girls], surv: S.map(s => s.s), infant: S.map(s => s.birth), birth: rates.map((r, s) => r.map((v, x) => (v + S[s].s[x] * r[Math.min(W, x + 1)]) / 2)), at: pi.map(p => p.map((v, x) => (v + (x ? p[x - 1] : 0)) / 2)) };
  })());

  const table = {}; let K, year = 1950;
  const keep = () => { const o = {}; for (const t in MADE) { const r = (o[t] = new Float32Array(M)); for (const l of MADE[t]) for (let i = 0; i < M; i++) { let q = 0; for (let y = 0, z = i * N; y < N; y++) q += K[l][z + y]; r[i] += q; } } table[year] = o; };
  function next() {
    if (!K) { const b = blocks(1950), k = demog.kinMatrixModel({ n: N, surv: b.surv, birth: b.birth, focal: b.rates[0], share: b.share, infant: b.infant, pi: b.pi, at: b.at }); K = {}; for (const l of LETTERS) K[l] = Float64Array.from(k.living[l]); keep(); return; }
    const b = blocks(year), born = (l, sexes = 2) => x => { let t = 0; for (let s = 0; s < sexes; s++) for (let y = 10, r = x * M + s * N, f = b.birth[s]; y < 60; y++) t += f[y] * K[l][r + y]; return t; };
    const from = { a: x => b.rates[0][x], b: born('a'), c: born('b'), n: born('d', 1), p: born('m'), q: born('n'), s: born('g', 1), t: born('r'), v: born('s') }, next = {};
    for (const l of LETTERS) { const A = K[l], B = (next[l] = new Float64Array(N * M)); for (let x = 0; x < W; x++) { const nb = from[l] ? from[l](x) : 0; for (let s = 0; s < 2; s++) { const i = x * M + s * N, j = i + M, p = b.surv[s]; B[j] += nb * b.share[s] * b.infant[s]; for (let y = 0; y < N; y++) if (A[i + y]) B[j + Math.min(y + 1, W)] += A[i + y] * p[y]; } } }
    K = next; year++;
    const e = blocks(year), parent = e.at[0].map((v, x) => v + e.at[1][x]), had = (l, w) => { const o = new Float64Array(M); for (let x = 0; x < N; x++) if (w[x]) for (let y = 0, r = x * M; y < M; y++) o[y] += w[x] * K[l][r + y]; return o; };
    const d = new Float64Array(M); d.set(e.pi[0]); d.set(e.pi[1], N); K.d.set(d, 0);                                       // what a girl born this year finds: her parents' relatives
    const g = had('d', parent); K.g.set(g, 0); const rest = { h: had('g', parent), m: had('a', e.at[0]), p: had('b', e.at[0]), r: had('m', parent), s: had('n', parent), t: had('p', parent), v: had('q', parent) }; for (const l in rest) K[l].set(rest[l], 0);
    keep();
  }
  let going;
  /** relatives of a woman born at the start of `born` at exact age `a`, both sexes or one; NaN while the year is not calculated yet */
  const read = (t, born, a, sex) => { const at = x => { const r = table[clamp(born + x, 1950, 2100)]?.[t]; return !r ? NaN : (sex === 'm' ? 0 : r[2 * x]) + (sex === 'f' ? 0 : r[2 * x + 1]); }, x = Math.min(W - 1, Math.floor(a)), k = a - x; return k ? lerp(at(x), at(x + 1), k) : at(x); };
  return {
    at: y => blocks(yr(y)),
    async ready() { for (let y = 1950; y <= 2100; y++) { await pause(); blocks(y); } },   // all rates in small pieces, before a family is drawn
    solve(to = 2100) { return (going = (going || Promise.resolve()).then(async () => { let t = performance.now(); while (!K || year < to) { next(); if (performance.now() - t > 7) { await new Promise(r => setTimeout(r)); t = performance.now(); } } })); },
    of: born => ({ count: (t, a, sex) => (t === 'mother' ? read('parents', born, a, 'f') : read(t, born, a, sex)), draw: seed => draw(demog.rng(seed), y => blocks(yr(y)), born) }),
  };
}

/** One family drawn person by person from rates that change; the same output as demog.kinship().sample(): years since her birth at the start of `born` */
function draw(rand, rates, born) {
  const fam = [], B = born;
  const end = (s, b, from = 0) => { let h = -Math.log(1 - rand()), x = from; for (; x < 110; x = Math.floor(x) + 1) { const m = rates(B + b + x).mx[s][Math.min(W, Math.floor(x))], w = Math.floor(x) + 1 - x; if (h < m * w) return b + x + h / m; h -= m * w; } return b + x; };
  const add = (type, s, b, died, via) => fam.push({ type, sex: 'fm'[s], born: b, died, via }) - 1;
  const down = (types, s, b, died, via) => { for (let x = 10; x < 70 && b + x < Math.min(died, W); x++) { const r = rates(B + b + x); if (!(rand() < r.rates[s][x])) continue; const c = b + x + rand(); if (c >= Math.min(died, W)) continue; const k = rand() < r.girls ? 0 : 1, d = end(k, c), me = add(types[0], k, c, d, via); if (types.length > 1) down(types.slice(1), k, c, d, me); } };
  const up = (gen, b, via) => { for (let s = 0; s < 2; s++) { const p = rates(B + b).pi[s]; let u = rand(), x = 0; while (x < W && (u -= p[x]) >= 0) x++; const age = x + rand(), c = b - age, d = end(s, c, age), me = add(['parents', 'grandparents', 'greatGrandparents'][gen], s, c, d, via);
    if (!s && gen < 2) down(gen ? ['auntsUncles', 'cousins'] : ['siblings', 'niecesNephews'], s, c, d, me); if (gen < 2) up(gen + 1, c, me); } };
  down(['children', 'grandchildren', 'greatGrandchildren'], 0, 0, Infinity, -1); up(0, 0, -1); return fam;
}

// ================================================================ who stands where

/** Gives everybody a column (x, in dot widths). All living people move at the same speed, so two of them collide only if they were born within `gy` years of each other. */
export function arrange(fam, gy) {
  const her = { type: 'self', born: 0, died: Infinity, x: 0 }, P = fam.map(p => ({ ...p })), kids = new Map(); her.up = [];
  P.forEach(p => { p.to = p.via < 0 ? her : P[p.via]; if (/parents|Parents/.test(p.type)) (p.to.up ||= []).push(p); else kids.set(p.to, [...(kids.get(p.to) || []), p]); });
  const seen = p => p.died > 0 || (kids.get(p) || []).some(seen);                                    // nobody who was dead before her birth, unless a line of descent leads through them
  const hit = (a, b, dx = 0) => (a.x + dx - b.x) ** 2 + ((a.born - b.born) / gy) ** 2 < 1;
  const settle = (group, placed, dir, dx = 0) => { while (group.some(a => placed.some(b => hit(a, b, dx)))) dx += dir * 0.1; for (const a of group) a.x += dx; placed.push(...group); };
  const below = p => {                                                                               // p with all descendants, p at x = 0
    const k = (kids.get(p) || []).filter(seen).sort((a, b) => a.born - b.born), placed = []; p.x = 0;
    k.forEach((q, i) => settle(below(q), placed, 1, i ? k[i - 1].x + 0.62 : 0));
    if (k.length) { const mid = (k[0].x + k.at(-1).x) / 2; for (const q of placed) q.x -= mid; } return [p, ...placed];
  };
  const all = [], flat = below(her); all.push(...flat); const [ma, pa] = her.up;
  const near = (a, b) => Math.abs(a.born) - Math.abs(b.born), mine = kids.get(ma) || []; kids.set(ma, []);
  mine.filter(seen).sort(near).forEach((q, i) => settle(below(q), all, i % 2 ? 1 : -1, i % 2 ? 0.9 : -0.9));
  ma.x = 1; pa.x = -1; all.push(ma, pa);
  for (const [p, dir] of [[ma, 1], [pa, -1]]) {
    const [gm, gf] = p.up, au = (kids.get(gm) || []).filter(seen).sort((a, b) => Math.abs(a.born - p.born) - Math.abs(b.born - p.born)); kids.set(gm, []);
    for (const q of au) settle(below(q), all, dir, p.x + dir);
    const xs = [p, ...au].map(q => q.x), mid = (Math.min(...xs) + Math.max(...xs)) / 2; gm.x = 0; gf.x = 0; settle([gm], all, dir, mid + dir * 0.75); settle([gf], all, dir, mid - dir * 0.75);
    for (const q of [gf, gm]) for (const [i, z] of q.up.entries()) { z.x = 0; settle([z], all, dir, q.x + (i ? -0.6 : 0.6)); }
  }
  return { her, all: all.filter(p => p !== her) };
}
const lives = (p, T) => p.born <= T && p.died > T, living = (F, T, type) => F.all.reduce((n, p) => n + (lives(p, T) && (!type || p.type === type)), 0);

/** ages of the relatives of one kind, cut into equal shares: the age below which a share u of them is */
function shares(ages) { const t = sum(ages), q = []; let c = 0, x = 0; for (let i = 0; i <= 40; i++) { while (x < W && c + ages[x] < ((i + 0.5) / 41) * t) c += ages[x++]; q.push(x); } return u => q[clamp(Math.round(u * 40), 0, 40)]; }

/** a hundred mothers in the order in which they die: [her age when the child was born, the child's age when she dies]; `pi` ages of mothers at a birth, `mx(b, x)` her risk at age x, b years after the birth */
function mothers(pi, mx) {
  const rand = demog.rng(7), out = [], t = sum(pi);
  for (let i = 0; i < 1000; i++) { let u = ((i + 0.5) / 1000) * t, x = 0; while (x < W && (u -= pi[x]) >= 0) x++; const a = x + rand(); let h = -Math.log(1 - rand()), y = a; for (;;) { const r = mx(y - a, Math.min(W, Math.floor(y))), w = Math.floor(y) + 1 - y; if (h < r * w) { y += h / r; break; } h -= r * w; y += w; } out.push([a, y - a]); }
  return out.sort((a, b) => a[1] - b[1]).filter((_, i) => i % 10 === 5);
}

// ================================================================ the picture

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;
  const [NGA, KOR, DEU] = await Promise.all(['NGA', 'KOR', 'DEU'].map(data.country));
  const v = ctx.values({ solo: 1, two: 0, square: 0, went: 0, play: 0, kids: 4, trace: 0, names: 0, pop: 1, mine: 20, wide: 0, tab: 1, light: 0 });       // wide: the family has the whole stage; tab: the table is there; light: she passes the age of a parent
  await ctx.pause(); const first = always(NGA); await ctx.pause();
  const models = { NGA: { always: first }, KOR: { always: always(KOR), went: asItWent(KOR) } };
  await models.KOR.went.ready();
  const solved = models.KOR.went.solve(HER + 36).then(() => ctx.invalidate()); if (/[?&]test/.test(location.search)) await solved; // the averages of step 5 may come later

  // ---------------------------------------------------------------- families
  /** `model` is where the averages come from, `fam` the drawn family; fit() gives everybody a column and finds the width u of a dot's place in px */
  const family = (name, model, seed, more) => ({ name, model, seed, fam: model.draw(seed), ...more });
  await ctx.pause();
  const A = family('Nigeria', models.NGA.always, SEED.NGA), B = family('South Korea', models.KOR.always, SEED.KOR), C = family('South Korea', models.KOR.went.of(HER), SEED.REAL, { born: HER });
  const my = { id: 'NGA', mode: 'always', born: 1985, seed: SEED.PLAY, own: false }; let P;   // own: the reader's year and country; then no parent on the stage is named
  let sky, sq, col, reg, mums;                                // geometry: the sky, the rows of step 5, the column at the right, the places of the families
  function fit(f, w, most) {
    let u = most, best;                                 // larger dots need more columns: look for the largest that fit
    for (let i = 0; i < 9; i++) {
      const F = arrange(f.fam, u / sky.q), xs = F.all.filter(p => p.born < 82).map(p => p.x), lo = Math.min(...xs, 0), hi = Math.max(...xs, 0), n = hi - lo + 1, r = { F, u, lo, hi };
      if (n * u <= w ? !best || !best.ok || u > best.u : !best || (!best.ok && u < best.u)) best = { ...r, ok: n * u <= w };
      if (best.ok && best.u >= most) break; u = Math.min(most, Math.sqrt((u * w) / n) * (i > 4 ? 0.97 : 1));
    }
    Object.assign(f, best); const { all, her } = f.F, s = Math.min(f.u, w / (f.hi - f.lo + 1)), r = s * 0.41, z = ctx.phone ? 12.5 : 15.5, left = w / 2 - ((f.lo + f.hi) / 2) * s;
    // The words "mother" and "father" stand beside the dot, on the outer side if they can, or above, below or at a corner of it: where in the life of the two they cover the fewest others, the living above all, and where nobody alive seems nearer to the word than the one it names. The ages at which the picture rests count more
    const gap = (b, x, y, R) => Math.hypot(Math.max(b[0] - x, x - b[2], 0), Math.max(b[1] - y, y - b[3], 0)) - R;
    const seem = (b, x, y, R, g = gap(b, x, y, R)) => (x < b[0] || x > b[2] ? g - 9 * clamp(2 - Math.abs(y - (b[1] + b[3]) / 2) / 5) * clamp((18 - g) / 12) : g + Math.abs(x - (b[0] + b[2]) / 2) / 4 - 2);   // a dot seems nearest close beside the word at its height, then above or below its middle
    const ways = her.up.map((p, i) => {
      const W = z * (i ? 2.68 : 3.18), h = z * 0.72, out = x => (i ? -x - W : x), c = r * 0.7 + 3, at = left + p.x * s;
      return [[out(r + 6), 5], [out(-r - 6 - W), 5], [-W / 2, -r - 6], [-W / 2, r + z], [out(c), 1 - c], [out(c), c + h - 2], [out(-c - W), 1 - c], [out(-c - W), c + h - 2]].map(([x, y], k) => {
        const box = [x, y - h, x + W, y + 1], own = seem(box, 0, 0, r); let cost = 2 * k + (at + x < -4 || at + x + W > w + 12 ? 9999 : 0);
        for (const o of [...all, her]) {
          const dx = (o.x - p.x) * s, R = o === her ? r * 1.35 + 4 : r, par = o.type === 'parents', edge = (i ? w - x - W - at : x + at) < 7 * z; if (o === p || (!par && Math.max(x - dx, dx - x - W) > R + 24)) continue;
          for (let t = Math.max(0, Math.ceil(o.born)); t < p.died; t++) {
            const lives = t < o.died, dy = (t - p.born - Math.min(t, o.died) + o.born) * sky.q, g = gap(box, dx, dy, R);
            const on = g < -1 || (par && !lives && (g < 2 || ((i ? x + W > dx : x < dx) && dy > box[1] - 3 && dy < box[3] + (edge ? z + 6 : 3))));   // the ring of a parent who has died has a line and a name as far as the edge of the sky
            cost += (on ? (lives || par ? 6 : 0.3) : lives ? 4 * clamp(1 - (seem(box, dx, dy, R) - own) / 8) : 0) * ((f === A ? t % 35 : t - 20) ? 1 : 20);
          }
        }
        return { x, y, box, cost };
      });
    }), [ma, pa] = her.up, dx = (pa.x - ma.x) * s, dy = (pa.born - ma.born) * sky.q; let least = Infinity;
    for (const a of ways[0]) for (const b of ways[1]) { const p = a.box, q = b.box, c = a.cost + b.cost + (p[0] < q[2] + dx + 6 && q[0] + dx < p[2] + 6 && p[1] < q[3] + dy + 2 && q[1] + dy < p[3] + 2 ? 999 : 0); if (c < least) { least = c; ma.word = a; pa.word = b; } }
    return f;
  }
  const total = (m, a) => KINDS.reduce((s, [k]) => s + m.count(k, a), 0), show1 = n => (Number.isFinite(n) ? fmt.num(n, 1) : '…'), show0 = n => (Number.isFinite(n) ? fmt.int(n) : '…');

  // ---------------------------------------------------------------- the clock: her age
  let T = -10, legs = [];
  const go = (...l) => { let t = ctx.now, a = T; legs = l.map(([to, ms, e = 'inOut', on]) => { const q = { a, to, t, ms, e, on }; t += ms; a = to; return q; }); };
  const even = x => { const s = 0.07, k = 1 / (1 - s); return x < s ? (k * x * x) / (2 * s) : x > 1 - s ? 1 - (k * (1 - x) ** 2) / (2 * s) : k * (x - s / 2); };     // real time: steady, with soft ends
  /** While the clock of steps 0 to 2 runs, the family has the stage for itself. When it stops, the family makes room and the table comes, row by row. */
  let film = false, lit = 1; const ROWS = 40 * KINDS.length + 300;
  const alone = () => { film = true; v.to({ wide: 1 }, { dur: 600 }); v.to({ tab: 0 }, { dur: 200, ease: 'linear' }); };
  const settle = () => { film = false; v.to({ wide: 0 }, { dur: 600, delay: 400 }); v.to({ tab: 1 }, { dur: ROWS, delay: 900, ease: 'linear' }); if (ctx.step === 0) v.to({ names: 1 }, { dur: 500, delay: 1000 }); };
  function tick() {
    if (!legs.length) return false; const end = legs.at(-1); if (ctx.still || ctx.now >= end.t + end.ms) { T = end.to; legs = []; v.to({ light: 0 }, { dur: 200 }); if (film) settle(); return true; }
    for (const l of legs) if (l.on && ctx.now >= l.t) { l.on(); l.on = null; }
    const l = legs.findLast(q => ctx.now >= q.t) || legs[0], x = clamp((ctx.now - l.t) / l.ms); T = lerp(l.a, l.to, l.e === 'even' ? even(x) : ease[l.e](x)); return true;
  }

  // ---------------------------------------------------------------- where things stand
  function* layout() {
    const b = ctx.box, ph = ctx.phone, k = ctx.compact, head = ph ? 66 : k ? 72 : 88, key = ph ? 16 : 26, q = (b.h - head - key) / (100 + BELOW), x0 = b.x + (ph ? 26 : 48);
    sky = { x0, q, base: b.b - key - BELOW * q, top: b.y + head, r: b.r }; const w = b.r - x0;
    col = ph ? null : { x: b.r - (k ? 196 : 226), r: b.r }; { const w = (col?.r ?? 0) - (col?.x ?? 0); mums = ctx.H < 760 ? { cols: 20, c: w / 20 } : { cols: 10, c: w / 13 }; } const free = (col ? col.x - (k ? 20 : 44) : b.r) - x0;
    reg = { solo: [x0 + 8, free - 8], a: [x0 + 8, w * 0.66], b: [x0 + w * 0.74, w * 0.26], b2: [x0 + 8, w * 0.2], c: [x0 + w * (ph ? 0.27 : 0.27), w * (ph ? 0.46 : 0.45)], area: [x0 + w * (ph ? 0.78 : 0.77), w * (ph ? 0.22 : 0.23)] };
    const most = ph ? 14 : k ? 20 : 32; fit(A, reg.solo[1], most); yield; fit(B, reg.b2[1], A.u); yield; fit(C, reg.c[1], A.u); yield; if (P) fit(P, reg.solo[1], most); A.tags = null;
    const L = ph ? 27 : k ? 34 : 48, c = Math.min(b.w / 8.05, (b.h - 3 * L) / 6.1, 86); sq = { c, L, x: b.x + (ph || k ? 0 : 10), y: b.y + (b.h - 3 * L - 6.1 * c) / 3 };
  }
  const Y = a => sky.base - a * sky.q, skyR = () => (col ? col.x - 24 : ctx.box.r);
  /** centre line and scale of a family in a region [x, w] */
  const place = (f, [x, w], wide = 1) => { const s = Math.min(1, w / ((f.hi - f.lo + 1) * f.u)), sx = s * wide; w *= wide; return { s, sx, x: x + w / 2 - ((f.lo + f.hi) / 2) * f.u * sx }; };      // wide: the columns move apart, the dots stay as they are
  const between = (a, b, k) => ({ s: lerp(a.s, b.s, k), sx: lerp(a.sx, b.sx, k), x: lerp(a.x, b.x, k) });
  const at = (f, o, p, t) => { const a = t - p.born; return [o.x + p.x * f.u * o.sx, Y(a < 0 ? a : Math.min(a, p.died - p.born, 104))]; };

  // ---------------------------------------------------------------- the family in the sky
  const spots = [];                                     // what the pointer can find
  const ring = (g, x, y, r, color, w) => { if (r <= w) return; g.beginPath(); g.arc(x, y, r - w / 2, 0, 6.2832); g.strokeStyle = color; g.lineWidth = w; g.stroke(); };
  function drawFamily(g, f, o, t, a, { gone, tags, right = skyR() } = {}) {
    if (a <= 0.01 || !f.F) return; const ph = ctx.phone, r = f.u * o.s * 0.41, lw = Math.max(1, r * 0.17), { all, her } = f.F, pop = p => (v.pop >= 1 || f !== shown() ? 1 : ease.out(clamp(v.pop * 1.7 - 0.05 * Math.abs(p.x))));
    g.save(); g.globalAlpha = a; g.lineWidth = ph ? 1 : 1.4;
    const deep = p => clamp(1 - (p.born - t) / BELOW);                                              // how near an unborn person is to the horizon
    for (const p of all) {                                                                          // lines of descent
      const q = p.to; if (t < p.born && deep(p) <= 0) continue; const [x, y] = at(f, o, p, t), [x1, y1] = at(f, o, q, t), on = (lives(p, t) && (q === her || lives(q, t)) ? 0.42 : 0.15) * (t < p.born ? deep(p) * 0.6 : 1) * pop(p), m = (y + y1) / 2;
      g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x, m, x1, m, x1, y1); g.strokeStyle = theme.a('ink', on * (gone ? 1 - gone(p) : 1)); g.stroke();
    }
    for (const p of [...all.filter(p => p.died <= t), ...all.filter(p => p.died > t)]) {                // the dead behind the living
      if (gone?.(p) >= 1) continue; const age = t - p.born, k = pop(p) * (gone ? 1 - gone(p) : 1); if (k <= 0.01) continue;
      const [x, y] = at(f, o, p, t);
      if (age < 0) { const d = deep(p); if (d <= 0) continue; g.save(); g.globalAlpha = a * Math.sqrt(d) * k; g.setLineDash([Math.max(1, r * 0.2), Math.max(1.6, r * 0.42)]); ring(g, x, y, r * 0.8, theme.ink2, Math.max(1, lw * 0.7)); g.restore(); }
      else { const dead = clamp((t - p.died) / 0.9), d = Math.min(age, p.died - p.born), born = smooth(age / 0.8), rr = r * lerp(0.8, 1, born) * (gone ? 1 : k);
        g.globalAlpha = a * k * lerp(1, 0.62, dead); if (dead < 1) { g.save(); g.globalAlpha *= 1 - dead; dot(g, x, y, rr, theme.age(d), dead ? null : theme.ground, ph ? 0.6 : 1); g.restore(); } if (dead > 0) { g.globalAlpha *= dead; dot(g, x, y, rr * 0.86 - lw, theme.ground); ring(g, x, y, rr * 0.86, theme.age(d), lw); } }
      if (a > 0.5 && k > 0.5) spots.push({ x, y, r, p, f, t });
    }
    g.globalAlpha = a;
    const [hx, hy] = [o.x, Y(t)];
    if (t >= 0) { if (gone) g.globalAlpha = a * (1 - gone(her)); const R = r * (ph ? 1.3 : 1.35); dot(g, hx, hy, R + (ph ? 2 : 4), theme.ink); dot(g, hx, hy, R + (ph ? 0.6 : 1.2), theme.ground); dot(g, hx, hy, R - (ph ? 0.6 : 1), theme.age(t)); }
    // her mother and father by name; when they have died the label moves to the edge of the sky, at the age they reached, and its line ends at their ring, also where one of the living has climbed there
    if (tags && t >= 0) for (const p of her.up) {
      const [x, y] = at(f, o, p, t), left = p.sex === 'm', name = left ? 'father' : 'mother', sz = ph ? 12.5 : 15.5, k = smooth((t - p.died - 0.3) / 1.2), edge = left ? sky.x0 + (ph ? 4 : 10) : right, d = p.died - p.born, lab = `${name}, died at ${Math.floor(d)}`, hit = f === A && p === her.up[lit] ? v.light : 0, q = f.F.her.up[+!left], [qx, qy] = at(f, o, q, t), B = q.word.box; g.font = `600 ${sz}px "Familjen Grotesk"`;
      const wide = g.measureText(lab).width + 4, high = y - qy - (B[1] + B[3]) / 2, over = t < q.died + 1 && high > -1 && high < sz * 1.1 + 8 && (left ? qx + B[0] < edge + wide : qx + B[2] > edge - wide) ? 1 : t > d ? 1 - smooth(t - d - 28 / sky.q) : 0;   // over: she stands just above, or the word of the living parent climbs through, so the words go below the line
      p.over = over; text(g, name, x + p.word.x, y + p.word.y, { size: sz, weight: 600, color: theme.ink, halo: theme.ground, alpha: tags * (1 - smooth((t - p.died) / 0.3)) });
      if (k > 0) { g.globalAlpha = a * tags * k; dot(g, x, y, r * 0.86 + 1, theme.ground); ring(g, x, y, r * 0.86, theme.age(d), lw); line(g, edge, y, x + (left ? -r : r), y, theme.a('ink', lerp(0.45, 1, hit)), 1 + 1.5 * hit); if (hit > 0.01) { g.globalAlpha *= hit; dot(g, x, y, r * 0.86, theme.age(d)); ring(g, x, y, r + (ph ? 3 : 6), theme.ink, ph ? 1.5 : 2.5); g.globalAlpha = a * tags * k; } const o = { size: sz, weight: 600, color: theme.ink, align: left ? 'left' : 'right', halo: theme.ground }; if (over < 1) text(g, lab, edge, y - 6, { ...o, alpha: 1 - over }); if (over > 0) text(g, lab, edge, y + sz + 2, { ...o, alpha: over }); }
    }
    g.restore();
  }
  /** at her birth every kind of relative is named once, beside a dot that has room for the name */
  function names(g, f, o, k) {
    if (k <= 0.01) return; const sz = ctx.phone ? 12.5 : 15; g.save(); g.font = `600 ${sz}px "Familjen Grotesk"`;
    if (!f.tags) {
      const r = f.u * o.s * 0.41, near = f.F.all.filter(p => p.born < BELOW - 2).map(p => at(f, o, p, 0)).concat([[o.x, Y(0)]]), boxes = f.F.her.up.map(p => { const [x, y] = at(f, o, p, 0), b = p.word.box; return [x + b[0] - 4, y + b[1] - 3, x + b[2] + 4, y + b[3] + 3]; }).concat([[o.x - r * 1.35 - 4, Y(0) - r * 1.35 - 16, o.x + r * 1.35 + 4, Y(0) + r * 1.35 + 16]]); f.tags = [];
      for (const [kind, many, she, he] of KINDS) { if (kind === 'parents') continue; const who = f.F.all.filter(p => p.type === kind && lives(p, 0.01)); if (!who.length) continue; const s = who.length > 1 ? many : who[0].sex === 'f' ? she : he, w = g.measureText(s).width;
        let best; for (const p of who.sort((a, b) => Math.abs(b.x) - Math.abs(a.x))) for (const d of [Math.sign(p.x) || 1, -(Math.sign(p.x) || 1)]) { if (best) break; const [x, y] = at(f, o, p, 0), a = d > 0 ? x + r + 5 : x - r - 5 - w, q = [a, y - sz * 0.62, a + w, y + sz * 0.62]; if (a < sky.x0 + 4 || q[2] > (col ? col.x - 12 : ctx.box.r) || boxes.some(z => z[0] < q[2] && z[2] > q[0] && z[1] < q[3] && z[3] > q[1]) || near.some(([nx, ny]) => nx > q[0] - r - (d < 0 ? 12 : 0) && nx < q[2] + r + (d > 0 ? 12 : 0) && ny > q[1] - r && ny < q[3] + r)) continue; best = q; }
        if (best) { boxes.push(best); f.tags.push([s, best[0], (best[1] + best[3]) / 2 + sz * 0.34]); } }
    }
    for (const [s, x, y] of f.tags) text(g, s, x, y, { size: sz, weight: 600, color: theme.ink, halo: theme.ground, alpha: k }); g.restore();
  }

  function axis(g, t, k, right) {
    if (k <= 0.01) return; const ph = ctx.phone, x = sky.x0, sz = ph ? 12.5 : 14; g.save(); g.globalAlpha = k;
    for (let a = 20; a <= 100; a += 20) line(g, x, Y(a), right, Y(a), theme.rule, 1); line(g, x, Y(0), right, Y(0), theme.ink3, 1.5);
    g.fillStyle = ageGradient(g, theme, Y(0), Y(100)); g.fillRect(x - (ph ? 4 : 6), Y(100), ph ? 4 : 6, Y(0) - Y(100));
    for (let a = 0; a <= 100; a += 20) if (Math.abs(Y(a) - Y(Math.max(0, t))) > (ph ? 15 : 24)) text(g, String(a), x - (ph ? 7 : 12), Y(a) + 5, { size: sz, color: theme.ink2, align: 'right' });
    if (t >= 0) { line(g, x, Y(t), right, Y(t), theme.a('ink', 0.5 + 0.5 * v.light), 1.5 + 1.5 * v.light); text(g, String(Math.floor(t + 1e-6)), x - (ph ? 6 : 11), Y(t) + (ph ? 6 : 9), { size: ph ? 17 : 27, weight: 800, face: 'display', color: theme.ink, align: 'right' }); }
    g.restore();
  }
  function key(g, k) {
    if (k <= 0.01) return; const b = ctx.box, ph = ctx.phone, sz = ph ? 12.5 : 14.5, r = sz * 0.38, y = b.b - 1; let x = sky.x0; g.save(); g.globalAlpha = k; g.font = `500 ${sz}px "Familjen Grotesk"`;
    for (const [i, s] of ['alive', ctx.compact ? 'died at that age' : 'dead, at the age they reached', 'not yet born'].entries()) { const cy = y - sz * 0.34; if (!i) dot(g, x + r, cy, r, theme.ink2); else { g.save(); if (i > 1) g.setLineDash([1.6, 2.4]); ring(g, x + r, cy, r, theme.ink2, 1.5); g.restore(); } text(g, s, x + r * 2 + 6, y, { size: sz, color: theme.ink2 }); x += r * 2 + 6 + g.measureText(s).width + (ph ? 14 : 24); }
    g.restore();
  }

  // ---------------------------------------------------------------- words and numbers
  function heading(g, f, t, k) {                        // one family
    if (k <= 0.01) return; const b = ctx.box, ph = ctx.phone, y = b.y + (ph ? 6 : 12); g.save(); g.globalAlpha = k;
    const size = ph ? 14.5 : 19, room = (col ? col.x - 12 : b.r) - b.x; let name = f.title || `${f.name}, if the rates of ${NOW} had always held`; g.font = `700 ${size}px "Familjen Grotesk"`; if (g.measureText(name).width > room) name = name.replace(/, if the rates of \d+ had always held| woman born/, m => (m[0] === ',' ? '' : ' born')).replace(': a born', ', born'); // the longest names
    text(g, name, b.x, y, { size, weight: 700, color: theme.ink, max: room });
    if (ph) { if (f !== P) { const w = text(g, `${living(f.F, t)} living relatives here`, b.x, y + 20, { size: 14, color: theme.ink2 }); text(g, `, ${show1(total(f.model, Math.max(0, t)))} on average`, b.x + w, y + 20, { size: 14, color: theme.ink2, alpha: v.tab }); } }
    else text(g, f.sub || 'One invented family, drawn at random. Rates: UN estimates.', b.x, y + 23, { size: 15, color: theme.ink2, max: room }); g.restore();
  }
  function average(g, f, x, t, k, what) {               // two families side by side: only the averages
    if (k <= 0.01) return; const b = ctx.box, ph = ctx.phone, c = ctx.compact, S = ph ? 30 : c ? 36 : 50, y = b.y + (ph ? 4 : 10); g.save(); g.globalAlpha = k;
    text(g, ph && v.went > 0.5 ? (f === C ? 'born 1988' : 'Korea') : f.name, x, y, { size: ph ? 14 : 18, weight: 700, color: theme.ink }); const w = text(g, show0(total(f.model, Math.max(0, t))), x, y + S * 0.92 + 3, { size: S, weight: 800, face: 'display', color: theme.ink });
    if (!ph) block(g, ['living relatives', 'on average'], x + w + 10, y + S * 0.92 - 16, { size: 14.5, color: theme.ink2 }); block(g, what, x, y + S * 0.92 + (ph ? 18 : 24), { size: ph ? 12.5 : 14.5, color: theme.ink2, leading: 1.2, halo: theme.ground }); g.restore();
  }
  function table(g, f, t, k, y, dy, here = 1) {                       // here: how far the rows have come, one after the other from the top
    if (k <= 0.01 || here <= 0 || !col) return; let n = 0; const come = () => smooth(clamp((here * ROWS - n * 40) / 300)); dy = Math.min(dy, (ctx.box.b - 22 - y) / 11.2); const T1 = Math.max(0, t), sz = Math.min(ctx.compact ? 13.5 : 15.5, dy * 0.8), x1 = col.r - (ctx.compact ? 58 : 62); g.save(); g.globalAlpha = k * come();   // in low windows the last row still ends above the key
    text(g, 'here', x1, y, { size: 13.5, color: theme.ink2, align: 'right' }); text(g, 'average', col.r, y, { size: 13.5, color: theme.ink2, align: 'right' }); y += dy * 0.35; line(g, col.x, y, col.r, y, theme.ink3, 1); y += dy * 0.85;
    const row = (name, q, m, o) => { g.globalAlpha = k * come(); n++; text(g, name, col.x, y, o); text(g, String(q), x1, y, { ...o, weight: 700, align: 'right' }); text(g, show1(m), col.r, y, { ...o, align: 'right' }); y += dy; };
    row('all living', living(f.F, t), t < -0.01 ? NaN : total(f.model, T1), { size: sz, weight: 700, color: theme.ink });
    for (const [kind, name] of KINDS) { const n = living(f.F, t, kind), m = t < -0.01 ? NaN : f.model.count(kind, T1); row(name, n, m, { size: sz, color: n || !(m < 0.05) ? theme.ink2 : theme.ink3 }); } g.restore();
  }

  // ---------------------------------------------------------------- siblings are a line, cousins a square
  const byKids = [], means = kids => { const i = clamp(Math.round((kids - 1) * 20), 0, 60); return (byKids[i] ||= (() => { const m = always(DEU, NOW, 1 + i / 20), n = t => m.count(t, 35); return { s: n('siblings'), au: n('auntsUncles'), gone: 0, c: n('cousins'), ages: ['siblings', 'auntsUncles', 'cousins'].map(t => shares(m.ages(t, 35))) }; })()); };
  /** n columns and m rows of dots, cut where the numbers end; every dot has flown in from the relative it was in the sky */
  function block2(g, x, y, n, m, age, from, k, dead = 0) {
    const c = sq.c, r = c * 0.42, rows = Math.ceil(m - 1e-3), cols = Math.ceil(n - 1e-3);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const fx = Math.min(1, n - i), fy = Math.min(1, m - j), z = i * rows + j, src = from[z], e = smooth(clamp(k * 1.7 - 0.7 * ((i + j / rows) / Math.max(1, cols)))); if (e <= 0) continue;
      const cx = x + (i + 0.5) * c, cy = y + (j + 0.5) * c, px = src ? lerp(src[0], cx, e) : cx, py = src ? lerp(src[1], cy, e) : cy, rr = src ? lerp(src[2], r, e) : r * e, a = age(1 - (i + (j + 0.5) / m) / n);
      g.save(); if (e > 0.98 && (fx < 1 || fy < 1)) { g.beginPath(); g.rect(x + i * c, y + j * c, fx * c, fy * c); g.clip(); } else if (fx * fy < 0.98) g.globalAlpha *= lerp(1, fx * fy, e);
      const d = clamp(dead - i); if (d < 1) { g.save(); if (d > 0) { g.beginPath(); g.rect(x + (i + d) * c, y, c, c * m); g.clip(); } dot(g, px, py, rr, theme.age(a)); g.restore(); }
      if (d > 0) { g.save(); g.beginPath(); g.rect(x + i * c, y, d * c, c); g.clip(); g.globalAlpha *= 0.65 * e; ring(g, px, py, rr, theme.age(a), Math.max(1.5, rr * 0.12)); g.restore(); } g.restore();
    }
  }
  function squares(g, k, o) {
    if (k <= 0.01) return; const m = means(v.kids), four = means(4), { c, L, x } = sq, ph = ctx.phone, lab = smooth(k * 3 - 2);
    const src = t => A.F.all.filter(p => p.type === t && lives(p, T)).sort((a, b) => a.x - b.x).map(p => [...at(A, o, p, T), A.u * o.s * 0.41]);
    const W1 = 2 * m.s, H1 = m.c / W1, W4 = 2 * four.s, H4 = four.c / W4, dead = Math.max(0, W1 - m.au); let y = sq.y;
    const title = (n, s, more) => { const S = ph ? 21 : ctx.compact ? 26 : 34, w = text(g, n, x, y + L - (ph ? 7 : 11), { size: S, weight: 800, face: 'display', color: theme.ink, alpha: lab }); const w2 = text(g, s, x + w + 8, y + L - (ph ? 7 : 11), { size: ph ? 14 : 18, weight: 700, color: theme.ink, alpha: lab }); if (more) text(g, more, x + w + 16 + w2, y + L - (ph ? 7 : 11), { size: ph ? 12.5 : 15, color: theme.ink2, alpha: lab }); y += L; };
    const trace = (w, h) => { if (v.trace > 0.01) { g.save(); g.strokeStyle = theme.a('ink2', 0.7 * v.trace * lab); g.lineWidth = 1.5; g.strokeRect(x - 1, y - 1, w * c + 2, h * c + 2); g.restore(); } };
    title(show1(m.s), 'siblings on average', ph ? '' : 'a line'); trace(four.s, 1); block2(g, x, y, m.s, 1, m.ages[0], src('siblings'), k); y += c + 4;
    title(show1(m.au), 'aunts and uncles', ph ? 'twice as long' : 'another line, twice as long, for two parents'); trace(W4, 1); block2(g, x, y, W1, 1, m.ages[1], src('auntsUncles'), k, dead); y += c + 4;
    title(show1(m.c), 'cousins', ph ? 'their children: a rectangle' : 'the children of each of them, in columns: a rectangle'); trace(W4, H4); block2(g, x, y, W1, H1, m.ages[2], src('cousins'), k);
  }

  // ---------------------------------------------------------------- children per woman in every year, at the height of the people born in it
  function births(g, t, k) {
    if (k <= 0.01) return; const ph = ctx.phone, [x, w] = reg.area, y0 = 1950, tfr = y => KOR.at('tfr', clamp(y, y0, 2100)), s = w / 6.6, now = HER + t, n = Math.max(2, Math.ceil((now - y0) * 2)), P0 = i => { const y = lerp(y0, now, i / (n - 1)); return [x + tfr(y) * s, Y(now - y)]; };
    g.save(); g.globalAlpha = k; g.beginPath(); g.moveTo(x, Y(0)); g.lineTo(x, Y(now - y0)); for (let i = 0; i < n; i++) g.lineTo(...P0(i)); g.closePath(); g.fillStyle = theme.a('ink', 0.13); g.fill();
    g.beginPath(); for (let i = 0; i < n; i++) g.lineTo(...P0(i)); g.strokeStyle = theme.ink2; g.lineWidth = 2; g.stroke(); line(g, x, Y(0), x, Y(now - y0), theme.ink3, 1);
    for (const y of [1960, HER, NOW]) { const q = smooth((now - y) / 3 + (y === NOW ? 1 : 0)); if (q <= 0) continue; const yy = Y(now - y), sz = ph ? 13 : 17, n = fmt.num(tfr(y), 1); if (!ph) line(g, x - 22, yy, x, yy, theme.a('ink2', 0.7 * q), 1); dot(g, x + tfr(y) * s, yy, ph ? 2.5 : 4, theme.ink); const inside = tfr(y) > 3; text(g, n, x + (inside ? tfr(y) * s - 8 : tfr(y) * s + 8), yy + (ph ? 4 : 6), { size: sz + 3, weight: 800, face: 'display', color: theme.ink, align: inside ? 'right' : 'left', alpha: q }); text(g, String(y), inside ? (ph ? x + 4 : x + 6) : x + tfr(y) * s + (ph ? 8 : 42), yy + (ph ? (y === NOW && ctx.box.b - Y(0) < 32 ? -12 : 18) : 6), { size: ph ? 12.5 : 14.5, color: theme.ink2, alpha: q }); }   // on a low stage the last year stands above its number, clear of the key
    block(g, ph ? ['children', 'per woman'] : ['children per woman', 'in each year of birth', '(UN estimates)'], x, ctx.box.y + (ph ? 4 : 10), { size: ph ? 12.5 : 14.5, color: theme.ink2 }); g.restore();
  }

  // ---------------------------------------------------------------- a hundred mothers
  const lost = a => 1 - P.model.count('mother', Math.max(0, a));
  function hundred(g, t, k) {
    if (k <= 0.01) return; const ph = ctx.phone, b = ctx.box, n = lost(t), cols = ph ? 50 : mums.cols, c = ph ? (b.r - sky.x0) / 50 : mums.c, x = ph ? sky.x0 : col.x, y = ph ? b.y + 15 : b.y + 34, r = c * 0.4, got = Number.isFinite(n) ? Math.round(100 * n) : P.mums.filter(([, d]) => d <= t).length;   // until the averages are calculated: the hundred themselves
    g.save(); g.globalAlpha = k;
    if (!ph) text(g, `Mothers of 100 people of ${Math.floor(t + 1e-6)}`, x, b.y + 12, { size: ctx.compact ? 14 : 16, weight: 700, color: theme.ink });
    P.mums.forEach(([a, d], i) => { const cx = x + (i % cols + 0.5) * c, cy = y + (Math.floor(i / cols) + 0.5) * c, dead = i < got; if (dead) { g.save(); g.globalAlpha *= 0.62; ring(g, cx, cy, r * 0.9, theme.age(a + Math.min(d, t)), Math.max(1, r * 0.2)); g.restore(); } else dot(g, cx, cy, r, theme.age(a + t)); });
    const yy = ph ? y + 2 * c + 15 : y + (100 / cols) * c + (ctx.compact ? 20 : 26), hit = P.half != null && Math.abs(t - P.half) < 0.6;
    text(g, hit ? (ph ? `At ${Math.round(P.half)}, half have lost their mother.` : `At ${Math.round(P.half)}, half have`) : ph ? `${got} of 100${b.w < 290 ? '' : ` people of ${Math.floor(t + 1e-6)}`} have lost their mother` : `${got} have lost`, x, yy, { size: ph ? 14 : 18, weight: 700, color: hit ? theme.accent : theme.ink });
    if (!ph) text(g, hit ? 'lost their mother.' : 'their mother', x, yy + 21, { size: 18, weight: 700, color: hit ? theme.accent : theme.ink }); g.restore();
  }

  // ---------------------------------------------------------------- play
  let ticket = 0;
  async function mine(fresh) {
    const me = ++ticket, c = await data.country(my.id), m = (models[my.id] ||= {}); if (me !== ticket) return;
    if (my.mode === 'always') m.always ||= always(c); else { m.went ||= asItWent(c); await m.went.ready(); if (me !== ticket) return; }
    const model = my.mode === 'always' ? m.always : m.went.of(my.born), pi = my.mode === 'always' ? model.ages('parents', 0, 'f') : m.went.at(my.born).pi[0], mx = my.mode === 'always' ? c.mx(NOW, 'f') : null, all = mx ? null : m.went;
    const born = my.mode === 'always' ? null : my.born;
    P = family(c.name, model, my.seed, { c, born, mums: mothers(pi, mx ? (_, x) => mx[x] : (y, x) => all.at(my.born + y).mx[0][x]), title: born ? `${c.name}: a woman born in ${born}` : `${c.name}, if the rates of ${NOW} had always held`, sub: born ? 'One invented family, with the rates that followed year by year.' : null });
    const top = born ? Math.min(100, 2100 - born) : 100; age.bounds(0, top); if (age.value > top) { age.set(top); v.set({ mine: top }); } // the projection ends in 2100
    if (sky) fit(P, reg.solo[1], ctx.phone ? 14 : ctx.compact ? 20 : 32); if (fresh && shown() === P) { v.set({ pop: 0 }); v.to({ pop: 1 }, { dur: 900, ease: 'linear' }); }
    half(); ctx.invalidate();
    if (born) m.went.solve().then(() => { if (me === ticket) { half(); ctx.invalidate(); ctx._fillNumbers?.(); } });
  }
  function half() { P.half = null; for (let a = 0.05; a < 100; a += 0.05) if (lost(a) >= 0.5) { P.half = a; break; } say(); }
  function say() {
    const t = age.value, hit = P.half && Math.abs(t - P.half) < 0.6, a = hit ? Math.round(P.half) : Math.floor(t + 1e-6), n = lost(t), of = P.born ? `Of 100 people born in ${P.c.the} in ${P.born},` : `At the rates of ${NOW} in ${P.c.the},`; if (!Number.isFinite(n)) { ctx.out('mum', 'Calculating year by year …'); return; }
    const y = P.born && P.born + a > NOW ? ` That is ${P.born + a}, a projection.` : '';
    ctx.out('mum', hit ? (P.born ? `Found: half of all people born in ${P.c.the} in ${P.born} have lost their mother by ${a}.${y}` : `Found: at the rates of ${NOW} in ${P.c.the}, half of all people of ${a} have lost their mother.`) : P.born ? `${of} ${Math.round(100 * n)} have lost their mother by ${a}.${y}` : `${of} ${Math.round(100 * n)} of 100 people of ${a} have lost their mother.`);
  }
  const tell = () => { const [ma, pa] = [0, 1].map(i => A.fam.filter(p => p.type === 'parents')[i]).map(p => p.died - p.born); ctx.out('older', pa < 80 ? `At ${Math.floor(pa) + 1} she is older than her father ever was.` : ma < 80 ? `At ${Math.floor(ma) + 1} she is older than her mother ever was.` : 'In this family both parents live past 80.'); };
  const again = f => { f.seed = (f.seed * 7919 + 13) % 99991; f.fam = f.model.draw(f.seed); f.tags = null; fit(f, reg.solo[1], ctx.phone ? 14 : ctx.compact ? 20 : 32); v.set({ pop: 0 }); v.to({ pop: 1 }, { dur: 900, ease: 'linear' }); };
  ui.button(ctx.controls('.draw'), { label: 'Another family', icon: 'again', kind: 'quiet', on: () => { again(A); tell(); } });
  const kids = ui.range(ctx.controls('.kids'), { label: 'Children per woman', min: 1, max: 4, step: 0.05, value: 2, format: n => fmt.num(n, 1), on: n => v.set({ kids: n }) });
  const cb = ctx.controls('.play'), age = ui.scrub(cb, { label: 'Age', min: 0, max: 100, value: 20, speed: 6, format: a => String(Math.floor(a + 1e-6)), on: a => { v.set({ mine: a }); if (P) say(); } });
  const land = ui.country(cb, { value: my.id, on: id => { my.id = id; my.own = false; return mine(true); } });
  const mode = ui.choice(cb, { label: 'Birth and death rates', options: [['always', `${NOW} for ever`], ['went', 'as they really went']], value: 'always', on: m => { my.mode = m; year.el.hidden = m === 'always'; return mine(true); } });
  const year = ui.range(cb, { label: 'Year of birth', min: 1950, max: 2023, step: 1, value: my.born, on: y => { my.born = y; my.own = false; return mine(false); } }); year.el.hidden = true;
  const row = ui.row(cb); ui.button(row, { label: 'Another family', icon: 'again', kind: 'quiet', on: () => { my.seed = P.seed; again(P); my.seed = P.seed; } });
  const own = ui.button(row, { label: 'My year and country', kind: 'quiet', on: async () => {
    const p = ctx.you.get(), me = ticket, was = land.value; if (!p) return; await data.country(p.country); if (me !== ticket || land.value !== was) return;   // the controls move only when the figures are there, and not if another one has been used since
    my.id = p.country; my.born = clamp(p.born, 1950, 2023); my.mode = 'went'; my.own = true; land.set(my.id); mode.set('went'); year.set(my.born); year.el.hidden = false; age.set(clamp(Math.floor(TODAY) - my.born, 0, 100)); v.to({ mine: age.value }, { dur: 1200 }); return mine(true);
  } });
  const offer = p => { own.el.hidden = !p; if (p) own.text(p.born < 1950 ? 'My country, born in 1950' : p.born > 2023 ? 'My country, born in 2023' : 'My year and country'); }; offer(ctx.you.get());

  const shown = () => (v.play > 0.5 ? P : A);
  await mine(); tell();

  // ---------------------------------------------------------------- pointer
  let hold = false;
  ctx.onPointer({
    move(p) { let best, d = 26 ** 2; for (const s of spots) { const e = (s.x - p.x) ** 2 + (s.y - p.y) ** 2; if (e < d && e < (s.r + 7) ** 2) { d = e; best = s; } } if (hold) return; ctx.cursor(v.play > 0.5 && Math.abs(p.y - Y(v.mine)) < 12 && p.x < sky.r ? 'ns-resize' : best ? 'help' : ''); if (!best) return ctx.tip.hide();
      const { p: q, t, f } = best, a = t - q.born, [, many, she, he] = KINDS.find(k => k[0] === q.type), who = data.capital(q.sex === 'f' ? she : he), m = f.model.count(q.type, Math.max(0, t));
      ctx.tip.show(best.x, best.y - best.r - 4, `<b>${who}</b>, ${a < 0 ? 'not yet born' : t >= q.died ? 'died at ' + Math.floor(q.died - q.born) : Math.floor(a)}<br>${show1(m)} living ${many} on average`); },
    leave() { ctx.tip.hide(); },
    grab(p) { return (hold = v.play > 0.5 && Math.abs(p.y - Y(v.mine)) < 14); },
    drag(p) { age.play(false); age.set(clamp((sky.base - p.y) / sky.q, 0, 100), true); }, drop() { hold = false; },
  });
  ctx.numbers(() => { const i = ctx.step, sets = i === 3 ? [[A, T], [B, T]] : i === 5 ? [[B, T], [C, T]] : i >= LAST ? [[P, v.mine]] : [[A, T]];
    return { caption: 'Living relatives of a woman: averages of the model' + (sets.length < 2 ? ', and the invented family in the picture' : ''), head: ['', ...sets.flatMap(([f, t]) => [`${f.name}${f.born ? `, born ${f.born}` : ''}, at ${Math.floor(Math.max(0, t) + 1e-6)}, average`, ...(sets.length < 2 ? ['this family'] : [])])],
      rows: [['', 'all living'], ...KINDS].map(([k, name]) => [name, ...sets.flatMap(([f, t]) => [show1(k ? f.model.count(k, Math.max(0, t)) : total(f.model, Math.max(0, t))), ...(sets.length < 2 ? [living(f.F, t, k || undefined)] : [])])]) }; });

  const SAY = ['A family drawn as dots at the height of their age, on the day a girl is born in Nigeria: older relatives above, rings for the dead, dotted circles for those not yet born.', 'The same family 35 years later. The living have climbed together, the dead have stayed at the age they reached.', 'The same family when she is 80. Nearly all living relatives are now younger than she is.', 'Two families at 35: Nigeria, 43 living relatives on average, wide; South Korea, 6, narrow. Rates of 2023 for ever.', 'Average siblings as a line of dots, cousins as a rectangle. With half as many children the line is half as long and a quarter of the rectangle remains.', 'South Korea at 35: 6 relatives if the rates of 2023 had always held, 29 for a woman born in 1988 with the rates that really followed.', 'A random family of the chosen country beside the mothers of 100 people; rings are mothers who have died.'];

  return {
    resize: layout,
    step(i, prev) {
      const down = prev === i - 1; v.to({ solo: +(i < 3), two: +(i === 3), went: +(i === 5), play: +(i >= LAST) }, { dur: 900 }); v.to({ names: 0, light: 0 }, { dur: 200 }); ctx.describe(SAY[i]); ctx.tip.hide();
      if (i === 0 && prev < 0 && !ctx.still) v.set({ wide: 1, tab: 0 });
      if (i < 3 && down && !ctx.still) alone(); else { film = false; v.to({ wide: 0 }, { dur: 600 }); v.to({ tab: 1 }, { dur: 300, delay: i < 3 ? 0 : 900 }); }
      v.to({ square: +(i === 4) }, { dur: i === 4 ? 1900 : 700, ease: 'linear' });
      if (i === 4) { v.set({ kids: 4, trace: 0 }); v.to({ trace: 1 }, { dur: 500, delay: 2900 }); v.to({ kids: 2 }, { dur: 1700, delay: 3200 }); }
      if (i === 0) { if (prev < 0) T = -10; go([0, prev < 0 ? 3200 : 1300]); if (!film) v.to({ names: 1 }, { dur: 500, delay: 1300 }); }
      if (i === 1) down ? go([T, 500], [35, 9000 * Math.min(1, (35 - T) / 35), 'even']) : go([35, 1500]);   // whoever has only looked back for a moment does not wait for the last years as long as for all
      if (i === 2) {                                                                                  // the clock stops for a moment where she becomes older than her father, or, if he lives past 80, than her mother
        const ends = A.fam.filter(p => p.type === 'parents').map(p => p.died - p.born); lit = ends[1] < 80 ? 1 : 0; const stop = Math.floor(ends[lit]) + 1, ms = 11000 / Math.max(45, 80 - T);
        if (!down) go([80, 1500]); else if (stop > T + 1 && stop < 80) go([T, 500], [stop, (stop - T) * ms, 'even'], [stop, 900, 'even', () => v.to({ light: 1 }, { dur: 250 })], [80, (80 - stop) * ms, 'even', () => v.to({ light: 0 }, { dur: 700 })]); else go([T, 500], [80, (80 - T) * ms, 'even']);
      }
      if (i === 3) down ? go([0, 1300], [35, 5500, 'even']) : go([35, 900]);
      if (i === 4) go([35, 500]);
      if (i === 5) down ? go([0, 1100], [35, 6000, 'even']) : go([35, 900]);
      if (i < LAST) age.play(false);
    },
    you: offer,
    frame() {
      const g = ctx.g, b = ctx.box, moving = tick(); g.clearRect(0, 0, ctx.W, ctx.H); spots.length = 0; const s = v.square, up = 1 - s;
      const oneA = v.solo + v.two + s > 0 ? clamp(v.solo + v.two + s) : 0, t = v.play > 0.5 ? v.mine : T, right = lerp(b.r, skyR(), clamp(v.solo * (1 - v.wide) + v.play)), rightW = lerp(right, reg.area[0] - 18, v.went);
      axis(g, t, clamp(1 - s * 1.5) * (Math.abs(v.play - 0.5) * 2 || 0), rightW); key(g, clamp(1 - s * 1.5));
      const oa = between(place(A, reg.solo, col ? lerp(1, (b.r - reg.solo[0] - 8) / reg.solo[1], v.wide) : 1), place(A, reg.a), smooth(clamp(v.two + s + v.went)));
      const flown = new Set(['siblings', 'auntsUncles', 'cousins']);
      drawFamily(g, A, oa, T, smooth(clamp(v.solo + v.two + s)) * (1 - v.went) * (1 - v.play), { gone: s > 0.001 ? p => (flown.has(p.type) && lives(p, T) ? 1 : clamp(s * 2.5)) : null, tags: v.solo, right });
      names(g, A, oa, v.names * v.solo * (T > -0.5 && T < 1.5 ? 1 : 0)); heading(g, A, T, clamp(v.solo * 2 - 1)); 
      if (col && v.solo > 0.01) { const k = clamp(v.solo * 2 - 1), S = ctx.compact ? 46 : 74, y = b.y + S * 0.74; g.save(); g.globalAlpha = k; const w = text(g, String(living(A.F, T)), col.x, y, { size: S, weight: 800, face: 'display', color: theme.ink }); block(g, ['living relatives', 'in this family'], col.x + w + 12, y - 20, { size: 16, weight: 600, color: theme.ink }); g.restore(); table(g, A, T, k, y + (ctx.compact ? 50 : 66), ctx.compact ? 21 : 28, v.tab); }
      const ob = between(place(B, reg.b), place(B, reg.b2), smooth(v.went)); drawFamily(g, B, ob, T, clamp(v.two + v.went) * up);
      drawFamily(g, C, place(C, reg.c), T, v.went * up); births(g, T, clamp(v.went * 2 - 1));
      const iff = ctx.phone ? ['if 2023 had', 'always held'] : ['if the rates of 2023', 'had always held'], pair = clamp(v.two * 8 - 7), late = clamp(v.went * 8 - 7);     // one pair of numbers is gone before the other comes; the numbers do not travel with the families
      average(g, A, sky.x0 + 8, T, pair, ctx.phone ? iff : [iff.join(' ')]); average(g, B, reg.b[0], T, pair, iff); average(g, B, reg.b2[0], T, late, iff); average(g, C, reg.c[0] + (ctx.box.w < 290 ? 16 : ctx.phone ? 10 : 0), T, late, ctx.phone ? ['with the rates', 'that followed'] : [`with the rates that followed, born in ${HER}`]);
      squares(g, s, oa); if (ctx.step === 4 && Math.abs(kids.value - v.kids) > 0.024) kids.set(v.kids);
      if (v.play > 0.01 && P.F) { const k = clamp(v.play * 2 - 1); drawFamily(g, P, place(P, reg.solo), v.mine, k, { tags: my.own ? 0 : 1 }); heading(g, P, v.mine, k); hundred(g, v.mine, k); if (col) { table(g, P, v.mine, k, b.y + 34 + (100 / mums.cols) * mums.c + (ctx.compact ? 66 : ctx.H < 560 ? 76 : 94), ctx.compact ? 18 : 26); } if (P.born) { const y = P.born + v.mine, sz = ctx.phone ? 13 : 16, ma = P.F.her.up[0], near = (ma.died - ma.born - v.mine) * sky.q, low = !my.own && v.mine > ma.died && near > 0 && near < sz + (ma.over ? 24 : 6);   // the year stands on her line, and below it while she comes to the line of her dead mother or to the words below that line
          text(g, Math.floor(y + 1e-6) + (y >= NOW + 1 ? ', projection' : ''), right, Y(v.mine) + (low ? sz + 1 : -7), { size: sz, weight: 700, color: theme.ink, align: 'right', halo: theme.ground, alpha: k }); } }
      return moving;
    },
  };
}
