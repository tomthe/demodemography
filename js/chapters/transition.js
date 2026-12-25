// Chapter: the demographic transition. One set of marks from the first step to the last. Two pens write births and deaths; what comes out of the gap between them
// is people, who drop into a crowd. Then the same years fold into one dot per country, and the dots run through time, line up at a common start, and end in the reader's hand.
// Two clocks. In the chart t is exact: 1950.5 is the middle of 1950, where the rates of that calendar year belong. In the field a whole number is that same middle of the year, as in the data.

import { clamp, lerp, ease, smooth, linear, mix, fmt, font, text, line, dot, curve, person, axisX, axisY, data, demog } from '../kit/index.js';

const TOP = 57, FOLD = 2900, PHI = 0.61803398875; // top of the rate scale, for both countries; length of the fold in ms; spreads things evenly without chance
const BIG = ['CHN', 'IND', 'KEN', 'SWE', 'USA', 'NGA', 'JPN', 'BRA', 'RUS', 'IDN'], FEW = ['CHN', 'IND', 'KEN', 'SWE', 'USA'];
const NAMED = ['GBR', 'USA', 'EGY', 'KEN', 'NGA', 'BRA', 'TUR', 'MEX', 'BGD', 'KOR', 'THA', 'IRN', 'CHN'], SOME = ['GBR', 'USA', 'EGY', 'KEN', 'BRA', 'KOR', 'IRN', 'CHN'];
const DIVES = [{ id: 'KHM', y: 1975, t: 'Cambodia, 1975 to 1979' }, { id: 'PRK', y: 1951, t: 'North Korea, 1950 to 1953' }, { id: 'CHN', y: 1961, t: 'China, 1959 to 1961', below: true }, { id: 'SWZ', y: 2004, t: 'Eswatini 2004: 43.9 years', far: true }]; // threads that plunge: war, mass killing, famine, AIDS
const AIDS = ['ZAF', 'ZWE', 'BWA', 'NAM', 'LSO', 'SWZ'], HOLD = 1500, RUN = 13000, AT = 54 / 73; // southern Africa; the run through the years stops at 2004, so that they can be seen
const pause = p => { const t = p * (RUN + HOLD); return t < AT * RUN ? t / RUN : Math.max(AT, (t - HOLD) / RUN); };
const mod = (k, n) => ((k % n) + n) % n, frac = x => x - Math.floor(x);

export default async function (ctx) {
  const { theme, ui } = ctx, LAST = ctx.steps.length - 1;
  const [V, coh, swe, ken, all, list] = await Promise.all([data.load('sweden-vitals'), data.load('cohort-fertility'), data.sweden(), data.country('KEN'), data.indicators(), data.countries()]);
  const C = list.filter(c => c.kind === 'country').map(c => ({ ...c, pop: all.get(c.id, 'pop'), tfr: all.get(c.id, 'tfr'), e0: all.get(c.id, 'e0'), med: all.get(c.id, 'med') })), by = Object.fromEntries(C.map(c => [c.id, c]));
  // Sweden's dot has a past: children per woman since 1891 from the Human Fertility Database, life expectancy and ages from the Human Mortality Database. The UN takes over in 1950.
  by.SWE.past = coh.countries.find(c => c.id === 'SWE').period.tfr.slice(0, 59); by.SWE.past = Array.from(by.SWE.past, (f, j) => [f, swe.e0(1891 + j), demog.medianAge(swe.pop(1891 + j))]);

  /** Births, deaths and people of one country for the pens; entry j belongs to the middle of year y0 + j. grow is births minus deaths since the beginning. */
  async function land(c, y0, n, get) {
    const L = { c, y0, b: [], d: [], N: [], grow: [0], old: [], ages: [], air: new Set() }; let was = 0;
    for (let j = 0; j < n; j++) {
      if (j % 4 === 0) await ctx.pause(); const q = get(y0 + j, j); L.b.push(q.b); L.d.push(q.d); L.N.push(q.N); if (j) L.grow.push(L.grow[j - 1] + (was + q.nat) / 2); was = q.nat;
      L.old.push(demog.medianAge(q.pop.map((p, a) => p * q.mx[a]))); L.ages.push(Array.from({ length: 33 }, (_, i) => demog.ageQuantile(q.pop, i / 32)));
    }
    return L;
  }
  const S = await land(by.SWE, 1750, V.pop.length, (y, j) => { const h = clamp(y, 1751, swe.hmdTo); return { b: V.cbr[j], d: V.cdr[j], nat: V.births[j] - V.deaths[j], N: ((j ? V.pop[j - 1] : 1764724) + V.pop[j]) / 2, pop: swe.pop(h), mx: swe.mx(h, 'b') }; });
  const K = await land(by.KEN, 1950, 74, y => ({ b: ken.at('cbr', y), d: ken.at('cdr', y), nat: ken.at('nat', y), N: ken.at('pop', y), pop: ken.pop(y), mx: ken.mx(y, 'b') }));
  S.wide = [1858, 1867]; K.wide = [1963, 1972]; // the ten years in a row with the largest mean gap
  const at = (L, a, t) => { const u = clamp(t - L.y0 - 0.5, 0, a.length - 1), j = Math.min(u | 0, a.length - 2); return lerp(a[j], a[j + 1], u - j); };
  const ageAt = (L, t, f) => { const u = clamp(t - L.y0 - 0.5, 0, L.ages.length - 1), j = Math.min(u | 0, L.ages.length - 2), q = clamp(f) * 32, i = Math.min(q | 0, 31), m = A => lerp(A[i], A[i + 1], q - i); return lerp(m(L.ages[j]), m(L.ages[j + 1]), u - j); };
  const mean = (a, L, y0, y1) => { let s = 0; for (let y = y0; y <= y1; y++) s += a[y - L.y0]; return s / (y1 - y0 + 1); };

  /** children per woman, life expectancy and median age of a country at a moment */
  const val = (a, y) => { const u = clamp(y - 1950, 0, 150), j = Math.min(u | 0, 149); return a[j] + (a[j + 1] - a[j]) * (u - j); };
  const spot = (c, y) => (y < 1950 && c.past ? c.past[Math.max(0, Math.round(y) - 1891)] : [val(c.tfr, y), val(c.e0, y), val(c.med, y)]);

  // The race: from the last year above six children to the first year below three, for places with a million people or more. The UK and the USA were done before 1950 (Our World in Data).
  // Those that had not come below three by 2023 run too, as unfinished stories in a block of their own: leaving them out would make the fall look quicker than it is.
  const racers = [{ c: by.GBR, n: 95 }, { c: by.USA, n: 82 }];
  for (const c of C) {
    if (c.pop[73] < 1e6) continue; let a = 73; while (a >= 0 && !(c.tfr[a] > 6)) a--; if (a < 0 || a === 73) continue; let z = a + 1; while (z <= 73 && !(c.tfr[z] < 3)) z++;
    racers.push({ c, from: 1950 + a, n: Math.min(z, 73) - a, open: z > 73 });
  }
  const ran = racers.filter(r => r.from), done = ran.filter(r => !r.open).map(r => r.n).sort((p, q) => p - q), HALF = done[(done.length - 1) >> 1], HALF_ALL = demog.kaplanMeier(ran.map(r => r.n), ran.map(r => !r.open)).find(r => r.S <= 0.5).t; // 25 and 30 years
  const larger = C.filter(c => c.pop[73] >= 1e6), world = all.get('WLD', 'e0')[0]; racers.sort((p, q) => !!p.open - !!q.open || q.n - p.n); racers.forEach(r => (r.c.racer = r));

  const st = { id: by[ctx.you.get()?.country] ? ctx.home : 'KOR', year: 1950, all: false };
  /** what every step looks like at rest */
  const rest = i => ({ now: i ? 2025.5 : 1811.5, pack: +(i > 1), kin: +(i > 1), ken: 2023.5, fold: i > 2 ? FOLD : 0, arrive: +(i > 2), year: i === 3 ? 1950 : i === LAST ? st.year : 2023, corner: +(i === 3 || i === 4), trace: +(i === 4), race: +(i === 5), run: i === 5 ? 97 : 0, play: +(i === LAST) });
  const v = ctx.values(rest(0)), ghost = ctx.$('.year'), count = ctx.$('.count'), say = (e, s) => { if (e.textContent !== s) e.textContent = s; };

  // ---------------------------------------------------------------- geometry
  let P, R, G1, G2, GK, Fx, Fy, Rx, U = 100000, big, small, axis, rk, later; // later: where the word 'projection' stands
  /** The present is the right edge. At first the paper only runs to the left; later it is squeezed so that 1750 stays in the picture. */
  const px = () => Math.min((P.x1 - P.x0) / 61.5, (P.x1 - P.x0) / Math.max(1, v.now - 1750)), X = t => P.x1 - (v.now - t) * px();
  function resize() {
    const b = ctx.box, ph = ctx.phone, co = ctx.compact; U = ph ? 250000 : 100000; big = ph ? 14 : co ? 16 : 17; small = ph ? 13 : co ? 14 : 15; axis = ph ? 13 : co ? 14 : 15;
    P = { x0: b.x + (co ? 20 : 26), x1: b.r - (ph ? 50 : co ? 68 : 86), top: b.y + (co ? 4 : 10), base: b.y + b.h * (ph ? 0.55 : co ? 0.56 : 0.62) }; R = linear([0, TOP], [P.base, P.top]);
    const gap = ph ? 2 : 3, group = (rows, cols, wide, x1, base) => { const pitch = Math.min(wide / cols, ((base - P.base - axis - (ph ? 12 : 18)) / rows - gap) / 2.8); return { rows, pitch, h: pitch * 2.8, dy: pitch * 2.8 + gap, x1, base }; }; // the last row stays below the years
    G1 = group(ph ? 2 : 3, ph ? 21.5 : 36, P.x1 - P.x0 - (ph ? 62 : co ? 100 : 128), P.x1, b.b - (co ? 18 : 24)); const lowest = b.b - (ph ? 20 : co ? 40 : 46), [rows, cols, part] = !ph ? [7, 80, 0.75] : lowest - P.base < 105 ? [4, 56, 0.77] : [5, 45, 0.75]; GK = group(rows, cols, b.w * part, b.r, lowest); G2 = { ...GK, x1: b.r - b.w * part - (ph ? 26 : 52) };
    for (const L of [S, K]) { L.drops = []; for (let j = 1; j < L.grow.length; j++) { const p = L.grow[j - 1] / U, q = L.grow[j] / U; for (let k = Math.floor(p) + 1; k <= q; k++) L.drops[k] = L.y0 + j - 0.5 + (k - p) / (q - p); } L.was = null; L.air.clear(); } rain.length = 0;
    Fx = linear([0, 9], [b.x + (co ? 22 : 28), b.r]); Fy = linear([10, 100], [b.b - (co ? 34 : 46), b.y + (co ? 17 : 22)]); rk = Math.min(ph ? 27 : co ? 36 : 62, b.h * 0.1) / Math.sqrt(1.43e9); later = [ctx.W - (co ? 26 : 64), Fy(100) + (ph ? -5 : co ? 128 : 226)];
    Rx = linear([0, 95], [b.x + 8, b.r - 8]); const low = b.h < 620, named = co ? SOME : low ? [...SOME, 'TUR', 'MEX'] : NAMED, fat = co ? (b.h < 350 ? 6 : 5) : low ? 5 : 3, space = 5, tall = ph ? 17 : co ? 18 : 20, u = (b.h - (co ? 36 : 48) - 2 * tall) / racers.reduce((s, r) => s + ((r.named = named.includes(r.c.id)) ? (r.from ? fat : 0) : 1), space); let y = b.y; for (const [j, r] of racers.entries()) { if (r.open && !racers[j - 1].open) { y += space * u; Rx.mid = y - (space * u) / 2; }  const w = r.from ? (r.named ? fat : 1) * u : tall; r.y = y + w / 2; r.h = w * (r.from ? (r.named ? 0.66 : 0.6) : 0.88); y += w; } Rx.y = y + 4;
    let next = 1e9; for (const r of racers.toReversed()) if (r.named) next = r.at = Math.min(r.y, next - 14); // the height of a name: beside its bar, but never on the name below
    ctx.place(ghost, { right: co ? 22 : 60, top: b.y + (co ? 8 : 22) }); ctx.place(count, { right: co ? 22 : 60, bottom: ctx.H - Rx.y + (co ? 14 : 26) });
    film.width = Math.round(ctx.W * ctx.dpr); film.height = Math.round(ctx.H * ctx.dpr); exposed = 1950;
  }

  // ---------------------------------------------------------------- the pens and the paper
  function chart(g) {
    const F = v.fold, k = 1 - smooth(F / 450), sw = lerp(1, 0.5, v.kin); if (F >= FOLD) return;
    if (k > 0.01) {
      g.save(); g.globalAlpha = k; axisY(g, R, P.x0, { ticks: [0, 10, 20, 30, 40, 50], color: theme.ink2, rule: theme.rule, grid: P.x1, size: axis });
      text(g, ctx.phone ? 'per 1,000 people' : 'Births and deaths per 1,000 people', P.x0 + 2, P.top + (ctx.phone ? 0 : ctx.compact ? 6 : 10), { size: axis, weight: 600, color: theme.ink2, halo: theme.ground });
      const w = px(); for (let y = 1750; y <= 2020; y += 10) { const x = X(y), a = (y % 50 ? smooth((w * 10 - 46) / 24) : 1) * smooth(((v.kin > 0.5 ? Math.abs(X(v.ken) - x) : P.x1 - x) - 34) / 22) * +(x > P.x0 - 1); if (a > 0.01) { line(g, x, P.base, x, P.base + 5, theme.ink3, 1.5); text(g, String(y), x, P.base + axis + 8, { size: axis, color: theme.ink2, align: 'center', alpha: a }); } }
      const y = v.kin > 0.5 ? v.ken : v.now; text(g, String(Math.floor(y)), X(y), P.base + axis + 8, { size: axis + 1, weight: 700, color: theme.ink, align: 'center', halo: theme.ground });
      gap(g, S, v.now, lerp(0.3, 0.16, v.kin), sw); if (v.kin > 0.01) gap(g, K, v.ken, 0.3 * v.kin, v.kin);
      g.restore();
    }
    pair(g, S, v.now, sw); if (v.kin > 0.01) pair(g, K, v.ken, v.kin);
    if (k > 0.01) { g.save(); g.globalAlpha = k; notes(g); pens(g, S, v.now, 1 - v.kin); pens(g, K, v.ken, v.kin); g.restore(); }
  }
  /** births above deaths: the gap, and in it one dot for every figure that it has made */
  function gap(g, L, t, veil, alpha) {
    const n = Math.min(L.b.length - 1, t - L.y0 - 0.5), xs = []; for (let j = 0; j <= n; j++) xs.push([X(L.y0 + j + 0.5), L.b[j], L.d[j]]); xs.push([X(t), at(L, L.b, t), at(L, L.d, t)]);
    g.beginPath(); for (const [x, b, d] of xs) g.lineTo(x, R(Math.max(b, d))); for (const [x, , d] of xs.reverse()) g.lineTo(x, R(d)); g.closePath(); g.fillStyle = theme.a('accent', veil); g.fill();
    const r = ctx.phone ? 1.6 : ctx.compact ? 1.8 : 2.3; g.beginPath(); for (let k = 1; k < L.drops.length; k++) if (L.drops[k] <= t) { const [x, y] = birthplace(L, k); g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); } g.fillStyle = theme.age(0, alpha); g.fill();
  }
  const birthplace = (L, k) => { const t = L.drops[k]; return [X(t), lerp(R(at(L, L.b, t)), R(at(L, L.d, t)), 0.12 + 0.76 * frac(k * PHI))]; };

  /** The two lines of a country. While v.fold runs, the births of every year lie down on the axis of children, the deaths stand up against the axis of life expectancy, and then the two points of a year meet. */
  function pair(g, L, t, alpha) {
    const F = v.fold, n = Math.min(L.b.length - 1, t - L.y0 - 0.5), end = [X(t), at(L, L.b, t), at(L, L.d, t)], from = L === S ? 1891 : 1950, w = ctx.phone ? 2.2 : 3; g.save(); g.lineJoin = g.lineCap = 'round';
    const stay = F > 0 ? 1 - smooth(F / 350) : 1; // years without a place in the field stay behind and fade
    if (stay > 0.01) {
      const m = F > 0 ? from - L.y0 : n; g.globalAlpha = alpha * stay; if (m > 0) curve(g, Math.floor(m) + 1 + (F > 0 ? 0 : 1), j => (j > n ? [end[0], R(end[1])] : [X(L.y0 + j + 0.5), R(L.b[j])]), theme.age(0), w);
      for (let j = 0; j < m; j++) { const x1 = j + 1 > n ? end[0] : X(L.y0 + j + 1.5), d1 = j + 1 > n ? end[2] : L.d[j + 1]; g.beginPath(); g.moveTo(X(L.y0 + j + 0.5), R(L.d[j])); g.lineTo(x1, R(d1)); g.strokeStyle = theme.age(L.old[j]); g.lineWidth = w; g.stroke(); }
    }
    if (F > 0) {
      const old = [null, null], bead = ctx.phone ? 1.5 : 2.3; g.globalAlpha = lerp(alpha, 1, smooth(F / 600));
      for (let y = from; y <= Math.min(2023, t - 0.5); y++) {
        const j = y - L.y0, q = (y - from) / (2023 - from), a = ease.inOut(clamp((F - 200 - q * 250) / 800)), z = ease.inOut(clamp((F - 1500 - q * 300) / 950)), [f, e, med] = spot(L.c, y), tx = Fx(f), ty = Fy(e), x = X(y + 0.5);
        const now = [[lerp(x, tx, a), lerp(lerp(R(L.b[j]), Fy(10), a), ty, z), 0], [lerp(lerp(x, Fx(0), a), tx, z), lerp(R(L.d[j]), ty, a), L.old[j]]];
        const early = y < 1950 ? z : 0; now.forEach(([x, y, age], i) => { const k = theme.age(lerp(age, med, z)), c = early ? mix(k, theme.ink, early * 0.8) : k; if (old[i]) line(g, ...old[i], x, y, c, lerp(w, 1.6, a)); dot(g, x, y, bead * smooth(a * 3) * (1 - early), c); old[i] = [x, y]; });
      }
    }
    g.restore();
  }
  function pens(g, L, t, alpha) {
    if (alpha < 0.01) return; const x = X(t), avg = a => { let s = 0; for (let i = 0; i < 5; i++) s += at(L, a, t - i); return s / 5; }, num = ctx.phone ? 19 : ctx.compact ? 23 : 28, tall = num + small * 1.35;
    g.save(); g.globalAlpha *= alpha; dot(g, x, R(at(L, L.b, t)), 5, theme.age(0), theme.ground); dot(g, x, R(at(L, L.d, t)), 5, theme.age(at(L, L.old, t)), theme.ground);
    const b = R(avg(L.b)), d = R(avg(L.d)), c = clamp((b + d) / 2, P.top + tall, P.base - tall - 2), half = Math.max((d - b) / 2, tall / 2 + 3), X1 = P.x1 + (ctx.phone ? 9 : 14);
    [[c - half, 'births', at(L, L.b, t), 0], [c + half, 'deaths', at(L, L.d, t), at(L, L.old, t)]].forEach(([y, word, n, age]) => { text(g, fmt.num(n, 1), X1, y + num * 0.28, { size: num, weight: 800, face: 'display', color: theme.age(age) }); text(g, word, X1 + 1, y + num * 0.28 + small * 1.2, { size: small, weight: 600, color: theme.age(age) }); });
    g.restore();
  }
  /** what the lines cannot say by themselves: two bad years, 36 years apart, whose words fade before they run into each other; the age of the dead, and how wide the gaps are */
  function notes(g) {
    const ph = ctx.phone, alone = 1 - v.kin, near = smooth((36 * px() - (ph ? 108 : ctx.compact ? 250 : 190)) / (ph ? 8 : 40)), T = (s, x, y, o) => text(g, s, x, y, { size: big, weight: 600, color: theme.ink, halo: theme.ground, ...o });
    const a73 = alone * smooth((v.now - 1774) / 3), a09 = alone * near * smooth((v.now - 1810) / 1.4), x73 = X(1773.5) + (ph ? 7 : 10);
    if (a73 > 0.01) { T('1773', x73, R(51), { alpha: a73, weight: 700 }); if (!ph || near > 0.5) T(ph ? 'famine' : 'famine and epidemics', x73, R(51) + big * 1.2, { alpha: a73 * near, size: small, color: theme.ink2 }); }
    if (a09 > 0.01) { T('1809', X(1809.5), R(43.5) - big * 1.2, { alpha: a09, align: 'right', weight: 700 }); T(ph ? 'epidemics' : 'war and epidemics', X(1809.5), R(43.5), { alpha: a09, align: 'right', size: small, color: theme.ink2 }); }
    const aged = alone * smooth((v.now - 2010) / 12), o = { size: ph ? 13 : 15 };
    if (aged > 0.01) { const c = theme.age(S.old[23]); T('in 1773 half of the', X(1773.5) - (ph ? 14 : 0), R(17), { ...o, alpha: aged, color: c }); T('dead were under 21', X(1773.5) - (ph ? 14 : 0), R(17) + big * 1.15, { ...o, alpha: aged, color: c }); T('in 2024 half were over 83', P.x1 - 8, R(3), { ...o, alpha: aged, color: theme.age(S.old[274]), align: 'right' }); }
    // deaths begin to fall sixty years before births: a bracket from the one turn to the other
    const lag = alone * smooth((v.now - 1905) / 15); if (lag > 0.01) {
      const xa = X(1820.5), xb = X(1880.5), ya = R(S.d[70]), yb = R(S.b[130]), y = R(44); g.save(); g.globalAlpha *= lag;
      line(g, xa, ya - 5, xa, y, theme.ink, 1.5); line(g, xb, yb - 5, xb, y, theme.ink, 1.5); line(g, xa, y, xb, y, theme.ink, 1.5); dot(g, xa, ya, ph ? 3.5 : 5, theme.age(S.old[70]), theme.ground); dot(g, xb, yb, ph ? 3.5 : 5, theme.age(0), theme.ground);
      T(ph ? '60 years' : 'deaths fall sixty years before births', ph ? (xa + xb) / 2 : xa, y - 7, { ...o, align: ph ? 'center' : 'left' }); g.restore();
    }
    // what is said about Kenya in 1950 stands right of the words about Sweden and above Sweden's births
    const young = v.kin * smooth((v.ken - 1952) / 3), thin = X(1950) - X(1863) < 181, words = thin ? ['in 1950 half', 'of the dead', 'were under 4'] : ['in 1950 half of the', 'dead were under 4'], lead = big * 1.15, Yk = Math.min(Math.max(R(32), R(41.5) + 60), R(at(S, S.b, 1950 - (thin ? 100 : 140) / px()) + 1) - 5 - lead * (words.length - 1));
    if (young > 0.01 && !ctx.compact) words.forEach((s, i) => T(s, X(1950) - 12, Yk + i * lead, { ...o, alpha: young, color: theme.age(K.old[0]), align: 'right' }));
    for (const [L, a] of [[S, v.kin], [K, v.kin * smooth((v.ken - 1973) / 4)]]) {
      if (a < 0.01) continue; const [y0, y1] = L.wide, b = mean(L.b, L, y0, y1), d = mean(L.d, L, y0, y1), x = X((y0 + y1 + 1) / 2), side = L === S ? 1 : -1; g.save(); g.globalAlpha *= a; line(g, x, R(b), x, R(d), theme.ground, 7); line(g, x, R(b), x, R(d), theme.ink, 3); for (const r of [b, d]) line(g, x - 7, R(r), x + 7, R(r), theme.ink, 3);
      const X0 = L === S ? Math.min(x, X(1950) - 70) : X(1950) - (ph ? 6 : 12), Y0 = L === S ? R(b) - (ph ? 30 : 46) : ctx.compact ? R(ph ? 40 : 41.5) : Math.min(R(41.5), Yk - 60), o = { align: L === S ? 'center' : 'right' }; T(fmt.num(b - d, 0), X0, Y0, { ...o, size: ph ? 26 : 46, weight: 800, face: 'display' }); T(L.c.name, X0, Y0 + (ph ? 15 : 21), { ...o, weight: 700 }); if (!ph) T(`${y0} to ${y1}`, X0, Y0 + 40, { ...o, size: small, color: theme.ink2 }); g.restore();
    }
  }

  // ---------------------------------------------------------------- the crowd
  const seat = (G, k, s) => [G.x1 - (s / G.rows) * G.pitch, G.base - mod(k, G.rows) * G.dy];
  /** A population in order of age, the youngest on the right. Figure k moves to the left while others are born behind it, and grows up on the way; at the left end people come and go with migration. In the fold everybody runs into one dot. */
  function crowd(g, L, t, A, B, m, alpha) {
    const grown = at(L, L.grow, t) / U, N = at(L, L.N, t) / U, F = v.fold, [f, e] = spot(L.c, 2023), D = [Fx(f), Fy(e)], h = lerp(A.h, B.h, m), wait = smooth(F / 500); if (F >= FOLD || alpha < 0.01) return;
    for (let k = Math.floor(grown); k > grown - N - 1; k--) {
      if (L.air.has(k)) continue; const s = grown - k, out = smooth((s - N + 0.7) / 0.4), p = ease.inOut(clamp((F - 1300 - 650 * (s / N)) / 950)); if (p >= 1) continue;
      const a = ageAt(L, t, s / N), q = seat(A, k, s), r = m > 0 ? seat(B, k, s) : q, H = h * lerp(1, 0.14, p) * clamp(s * 4 + 0.2);
      person(g, lerp(lerp(q[0], r[0], m) - out * 14, D[0], p), lerp(lerp(q[1], r[1], m), D[1] + H / 2, p), H, a, theme.age(a), { alpha: alpha * (1 - out) * lerp(1, 0.3, wait * (1 - smooth(p * 5))) });
    }
  }
  const rain = [];
  /** each time births have outrun deaths by another figure, a dot leaves the gap at the pen; its figure stands up where it lands */
  function drip(L, t, on) { const n = at(L, L.grow, t) / U, was = L.was ?? n; L.was = n; if (on && !ctx.still && n > was && n - was < 12) for (let k = Math.floor(was) + 1; k <= n; k++) if (L.drops[k]) { L.air.add(k); rain.push({ L, k, t0: ctx.now }); } }
  function fall(g, tS) {
    const any = rain.length > 0, r = ctx.phone ? 2.2 : 3.4; g.fillStyle = theme.age(0); // a figure that lands now stands up in the next frame
    for (let i = rain.length - 1; i >= 0; i--) { const { L, k, t0 } = rain[i], p = (ctx.now - t0) / 650; if (p >= 1 || v.fold > 0) { L.air.delete(k); rain.splice(i, 1); continue; } const [x, y] = birthplace(L, k), t = L === K ? v.ken : tS, [X1, Y1] = seat(L === K ? GK : v.pack > 0.5 ? G2 : G1, k, at(L, L.grow, t) / U - k); dot(g, lerp(x, X1, p), lerp(y, Y1 - 5, p * p), r, theme.age(0)); }
    return any;
  }
  function people(g) {
    const F = v.fold; if (F >= FOLD) return; const tS = lerp(v.now, v.ken, v.pack), m = ease.inOut(v.pack), k = 1 - smooth(F / 450);
    drip(S, tS, v.pack === 0 || v.pack === 1); drip(K, v.ken, v.kin > 0.5); crowd(g, S, tS, G1, G2, m, 1); if (v.kin > 0.01) crowd(g, K, v.ken, GK, GK, 1, v.kin);
    const on = fall(g, tS); if (k < 0.01) return on; g.save(); g.globalAlpha = k;
    const n1 = at(S, S.N, tS), x = G1.x1 - (n1 / U / G1.rows) * G1.pitch - (ctx.phone ? 10 : 18), yc = b => b + small + (ctx.phone ? 4 : 9), y = Math.min(G1.base - G1.dy * (G1.rows - 1) * 0.5, yc(G1.base) - 14 - small * 1.25), num = ctx.phone ? 28 : ctx.compact ? 38 : 52, a1 = 1 - smooth(v.pack * 2.5), a2 = smooth(v.pack * 2.5 - 1.5);
    text(g, fmt.num(n1 / 1e6, 1), x, y - 2, { size: num, weight: 800, face: 'display', color: theme.ink, align: 'right', alpha: a1 }); text(g, ctx.phone ? 'million' : 'million people', x, y + small * 1.25, { size: small + 1, weight: 600, color: theme.ink2, align: 'right', alpha: a1 });
    text(g, `One figure is ${fmt.int(U)} people`, G1.x1, yc(G1.base), { size: small, color: theme.ink2, align: 'right', alpha: a1 });
    for (const [L, G, t, a] of [[S, G2, tS, a2], [K, GK, v.ken, a2 * v.kin]]) { // a line as long as the block was in 1950
      if (a < 0.01) continue; const n0 = at(L, L.N, 1950.5), y = G.base + (ctx.phone ? 4 : 6); g.save(); g.globalAlpha *= a; line(g, G.x1 - (n0 / U / G.rows) * G.pitch, y, G.x1, y, theme.ink, ctx.phone ? 2 : 3);
      const now = fmt.num(at(L, L.N, t) / 1e6, 1), under = (s, dy, o) => { g.font = font(o.size, o.weight); text(g, s, Math.max(G.x1, ctx.box.x + g.measureText(s).width), y + dy, { ...o, align: 'right' }); }; under(ctx.phone ? `${L.c.name} ${now}m` : `${L.c.name} ${now} million`, big + (ctx.phone ? 2 : 5), { size: big, weight: 700, color: theme.ink });
      if (!ctx.phone) under(`the line: ${fmt.num(n0 / 1e6, 1)} million in 1950`, big + 5 + small * 1.3, { size: small, weight: 500, color: theme.ink2 });
      g.restore();
    }
    g.restore(); return on;
  }

  // ---------------------------------------------------------------- the field
  /** where every dot is now: its place in the field, or on the way to its lane in the race */
  function locate() {
    const y = v.year, F = v.fold, A = by.SWE, B = by.KEN, far = Fx(9) - Fx(0); let total = 0;
    for (const c of C) {
      c.f = val(c.tfr, y); c.e = val(c.e0, y); c.m = val(c.med, y); c.p = val(c.pop, y); total += c.p; c.x = Fx(c.f); c.y = Fy(c.e); c.r = Math.max(ctx.phone ? 1.3 : 1.9, rk * Math.sqrt(c.p)); c.a = 1; c.ink = null;
      if (c === A || c === B) c.r *= Math.sqrt(clamp((F - 1950) / 850));
      else { const near = Math.min(Math.hypot(c.x - A.x, c.y - A.y), Math.hypot(c.x - B.x, c.y - B.y)) / far; c.r *= v.arrive >= 1 ? 1 : Math.max(0, ease.outBack(clamp((v.arrive - 0.62 * clamp(near * 1.6)) / 0.38))); }
      if (v.race > 0.001) { const q = c.racer; if (!q) c.r *= 1 - smooth(v.race * 2.5); else { const k = ease.inOut(clamp((v.race - 0.35 * (racers.indexOf(q) / racers.length)) / 0.65)), t = Math.min(v.run, q.n); c.x = lerp(c.x, Rx(t), k); c.y = lerp(c.y, q.y, k); c.r = lerp(c.r, q.h * 0.5 + (q.named ? 2 : 1), k); if (q.from) c.m = lerp(c.m, val(c.med, q.from + t), k); else if (k > 0.5) c.ink = theme.ink; } }
    }
    return total;
  }
  const low4 = () => Fy(10) - Fy(100) < (ctx.phone ? 330 : ctx.compact ? 0 : 705);  // too low for the words to stand under the number: China would cover them
  let caption = null; // where the words in the upper corner stand
  function field(g, total) {
    const F = v.fold, a = smooth((F - 650) / 500) * (1 - smooth(v.race * 3)); if (a < 0.01) return; g.save(); g.globalAlpha = a; const ph = ctx.phone;
    axisX(g, Fx, Fy(10), { ticks: ph ? [0, 2, 4, 6, 8] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], color: theme.ink2, rule: theme.rule, grid: Fy(100), size: axis, tick: ph ? 3 : 6 }); axisY(g, Fy, Fx(0), { ticks: ph ? [20, 40, 60, 80] : [10, 20, 30, 40, 50, 60, 70, 80, 90], color: theme.ink2, rule: theme.rule, grid: Fx(9), size: axis });
    text(g, 'Children per woman', Fx(9), Fy(10) + (ph ? 30 : 41), { size: axis + 1, weight: 700, color: theme.ink, align: 'right' }); text(g, 'Life expectancy at birth', Fx(0) - (ph ? 18 : 24), Fy(100) - (ctx.compact ? 5 : 7), { size: axis + 1, weight: 700, color: theme.ink });
    if (v.corner > 0.01) {
      g.globalAlpha = a * v.corner; g.fillStyle = theme.a('ink', 0.055); g.fillRect(Fx(5), Fy(50), Fx(9) - Fx(5), Fy(10) - Fy(50)); g.fillRect(Fx(0), Fy(100), Fx(2.5) - Fx(0), Fy(70) - Fy(100));
      let low = 0, high = 0; for (const c of C) { if (c.f > 5 && c.e < 50) low += c.p; if (c.f < 2.5 && c.e > 70) high += c.p; } const pc = s => fmt.pct(s, s > 0.0005 && s < 0.0095 ? 1 : 0), flat = low4(), num = Math.min(ph ? 27 : ctx.compact ? 40 : flat ? 46 : 60, (Fy(10) - Fy(100)) / 10), o = { size: num, weight: 800, face: 'display', color: theme.ink, halo: theme.ground }, q = { size: small, weight: 500, color: theme.ink2, halo: theme.ground };
      const say2 = ctx.compact ? [['of humanity'], ['of humanity']] : [['of humanity: more than five', 'children, life expectancy below 50'], ['of humanity: fewer than', '2.5 children, above 70']], lead = small * 1.25, m = ph ? 6 : 12;
      const y1 = Fy(10) - m - lead * (say2[0].length - 1); text(g, pc(low / total), Fx(9) - m, y1 - lead, { ...o, align: 'right' }); say2[0].forEach((s, i) => text(g, s, Fx(9) - m, y1 + i * lead - 2, { ...q, align: 'right' }));
      const x2 = Fx(0) + m, y2 = Fy(100) + num * 0.78 + m, w2 = text(g, pc(high / total), x2, y2, o), side = ctx.compact ? !ph || flat : flat, n = say2[1].length, X = x2 + (side ? w2 + (ctx.compact ? 8 : 10) : 0), Y = i => y2 + (i + 1) * lead + (side ? -n * lead : 2);
      caption = [Fx(0), Fy(100), Math.max(x2 + w2, ...say2[1].map((s, i) => X + text(g, s, X, Y(i), q))) + 4, Y(n - 1) + 4];
    }
    g.restore();
  }
  /** the way of a country through the field, one bead per year, so that wide steps are fast years; what is only projected is dotted */
  function path(g, c, from, to, { alpha = 1, w = 1.6, bead = ctx.phone ? 1.5 : 2.1, rim = false } = {}) {
    const L = []; let last = null; for (let y = from; y <= to + 0.001; y++) { const [f, e, m] = spot(c, y), q = [Fx(f), Fy(e), theme.age(m), y]; if (y <= 2023 || Math.hypot(q[0] - last[0], q[1] - last[1]) > bead * 3.4) L.push((last = q)); }
    g.save(); g.globalAlpha *= alpha; const past = L.filter(q => q[3] <= 2023); if (rim) { curve(g, past.length, i => past[i], theme.ground, w + 5); for (const q of L) dot(g, q[0], q[1], bead + 2.4, theme.ground); }
    for (let i = 1; i < past.length; i++) line(g, past[i - 1][0], past[i - 1][1], past[i][0], past[i][1], past[i][2], w); for (const [x, y, k] of L) dot(g, x, y, bead, k); g.restore(); return L;
  }
  /** Sweden before the UN's figures begin: where it was from 1891 to 1950, in ink and without beads, because everybody else has only just arrived */
  const earlier = (g, alpha) => { if (alpha < 0.01) return; const q = by.SWE.past; curve(g, q.length + 1, i => { const [f, e] = spot(by.SWE, 1891 + i); return [Fx(f), Fy(e)]; }, theme.ink, ctx.phone ? 1.1 : 1.5, { alpha: 0.75 * alpha }); text(g, ctx.phone ? '1891' : 'Sweden 1891', Fx(q[0][0]), Fy(q[0][1]) + (ctx.phone ? 14 : 18), { size: small, align: 'center', weight: 600, color: theme.ink, halo: theme.ground, alpha: alpha * smooth(v.arrive * 3) * (1 - v.trace * smooth((v.year - 1985) / 6)) }); };
  /** the paths of all countries, a hair wide, drawn year by year on a canvas of their own */
  const film = document.createElement('canvas'), fg = film.getContext('2d'); let exposed = 1950;
  function threads(g, alpha, y1) {
    if (alpha < 0.01) return; if (y1 < exposed) { exposed = 1950; fg.setTransform(1, 0, 0, 1, 0, 0); fg.clearRect(0, 0, film.width, film.height); }
    if (y1 > exposed) {
      const a = exposed - 1950, z = y1 - 1950, ink = {}; fg.setTransform(ctx.dpr, 0, 0, ctx.dpr, 0, 0); fg.lineWidth = 1.1; fg.lineJoin = 'round';
      for (const c of larger) { let k = -1, p; for (let j = a; j < z; j++) { const m = c.med[j] | 0; if (m !== k) { p = ink[(k = m)] ||= new Path2D(); p.moveTo(Fx(c.tfr[j]), Fy(c.e0[j])); } p.lineTo(Fx(c.tfr[j + 1]), Fy(c.e0[j + 1])); } }
      for (const m in ink) { fg.strokeStyle = theme.age(+m, 0.45); fg.stroke(ink[m]); } exposed = y1;
    }
    g.save(); g.globalAlpha = alpha; g.drawImage(film, 0, 0, ctx.W, ctx.H); g.restore();
  }
  function dots(g) {
    const hollow = smooth((v.year - 2023) / 1.5) * (1 - v.race), L = C.filter(c => c.r > 0.2).sort((p, q) => q.r - p.r);
    for (const c of L) {
      const ink = c.ink || theme.age(c.m); g.beginPath(); g.arc(c.x, c.y, c.r, 0, 6.2832);
      if (hollow < 1) { g.globalAlpha = 1 - hollow; if (c.r > 2.2) { g.strokeStyle = theme.ground; g.lineWidth = 2.4; g.stroke(); } g.fillStyle = ink; g.fill(); }
      if (hollow > 0) { g.globalAlpha = hollow; g.fillStyle = theme.a('ground', 0.72); g.fill(); g.strokeStyle = ink; g.lineWidth = c.r > 8 ? 2 : 1.4; g.stroke(); }
      g.globalAlpha = 1;
    }
  }

  /** how far a box is from a dot and its ring: below zero they touch */
  const apart = ([x0, y0, x1, y1], o) => { const x = Math.max(x0 - o.x, 0, o.x - x1), y = Math.max(y0 - o.y, 0, o.y - y1); return Math.sqrt(x * x + y * y) - o.R; };
  /** does the outline of a dot run through this box? */
  const crossed = (b, o) => apart(b, o) < 0 && Math.hypot(Math.max(o.x - b[0], b[2] - o.x), Math.max(o.y - b[1], b[3] - o.y)) > o.r;
  // Names. A name sits inside its dot where the outlines of others leave room, or beside it where no other dot is as near as its own, or it lies across its own dot; some may stand further off, at the end of a line. Nobody else's name touches the followed dot. A name fades before it changes places, and stays away if there is no such place.
  const names = {}, INSIDE = [0, -0.25, 0.25, -0.5, 0.5, -0.75, 0.75, -1, 1].flatMap(b => [0, -0.5, 0.5, -1, 1].map(a => [a, b])), AROUND = [0, 8, 14, 2, 10, 6, 12, 4, 15, 1, 9, 7, 13, 11, 3, 5].map(k => [Math.cos(k * Math.PI / 8), Math.sin(k * Math.PI / 8)]), LINES = [[1, -0.42], [1, 0.5], [-1, -0.42], [-1, 0.5], [1, -1], [1, 1], [-1, -1], [-1, 1], [0, 1], [0, -1]]; let stood = [1950, 0]; // the year, and since when it has stood still
  function label(g, dt, want, taken) {
    if (v.year !== stood[0]) stood = [v.year, ctx.now]; const ph = ctx.phone, calm = ctx.still || ctx.now - stood[1] > 250; let busy = !calm; const [slack, lazy] = !calm ? [1.3, 300] : ctx.step === LAST ? [1.1, 40] : [1, 0]; // while the years run a name keeps a tolerable place, at rest it takes the best
    for (const id in names) if (!want.includes(id)) names[id].a = 0;
    for (const c of C) { c.mine = c.id === st.id && v.play > 0.5; c.R = c.mine ? Math.max(c.r, ph ? 6 : 8) + 5 : ringed(c.id) > 0.3 ? Math.max(c.r, 3) + 4 : c.r; } const top = C.find(c => c.mine); // R: as far as it reaches with its ring
    for (const id of want) {
      const c = by[id], n = (names[id] ||= { a: 0, at: -1 }), mine = c.mine, size = mine ? big + 1 : big, ask = mine && waits(), sub = ask ? 'Pull this dot' : mine ? `${fmt.num(c.f, 1)} children, ${fmt.num(c.e, 0)} years` : id === 'SWZ' && !ph && v.trace > 0.5 ? `${fmt.num(c.e, 1)} years` : ''; g.font = font(small, 500); const w2 = sub ? g.measureText(sub).width : 0; g.font = font(size, 700); const w = g.measureText(c.name).width, W2 = Math.max(w, w2), low = sub ? small * 1.3 : 0;
      const up = size * 0.72, m = up / 2, R = c.R, r = c.r - 2, hw = w / 2 + 2, hh = m + 2, fits = !mine && hw * hw + hh * hh < r * r, Y = fits ? Math.sqrt(r * r - hw * hw) - hh : 0, star = mine || id === ctx.home || ['CHN', 'IND', 'SWE', 'KEN', 'SWZ'].includes(id), S = [], out = (t, h) => clamp(t * 1.5, -1, 1) * h; // [x, y, kind, cost]; every place keeps its number
      INSIDE.forEach(([a, b], i) => S.push(fits && [c.x + a * (Math.sqrt(r * r - (Math.abs(b) * Y + hh) ** 2) - hw) - w / 2, c.y + b * Y + m, 1, i * 6])); AROUND.forEach(([a, b], i) => S.push([c.x + a * (R + 5) + out(a, W2 / 2) - W2 / 2, c.y + b * (R + 5) + out(b, b < 0 ? m + low : m) + m, 0, i * 8 + (fits ? 150 : 0)]));
      for (let i = 0; i < 21; i++) S.push(!mine && w < 2.5 * c.r && [c.x + [0, -0.35, 0.35][i / 7 | 0] * c.r - w / 2, c.y + INSIDE[i % 7 * 5][1] * c.r + m, 3, (fits ? 500 : 800) + i * 20]); if (star) for (const d of ph ? [26, 44, 64] : [44, 70, 96]) for (const [a, b] of LINES) S.push([a ? (a > 0 ? c.x + R + d : c.x - R - d - W2) : c.x - W2 / 2, a ? c.y + b * d : c.y + b * (R + d) + (b > 0 ? up : -low), 2, (fits ? 1000 : 700) + d]);
      const far = R + W2 + (star ? 110 : 24), T = Math.min(ph ? 3 : 5, c.r * 0.8), like = o => o.r > T || o.R > o.r || want.includes(o.id), others = C.filter(o => o !== c && o.R > 1.5 && Math.abs(o.x - c.x) - o.R < far && Math.abs(o.y - c.y) - o.R < far), way = ([x, y]) => { const X = clamp(c.x, x - 5, x + W2 + 5), Y = X !== c.x ? y - m : c.y < y ? y - up - 5 : y + low + 6, q = Math.max(2.5, R) / Math.hypot(X - c.x, Y - c.y); return [lerp(c.x, X, q), lerp(c.y, Y, q), X, Y]; }; // like: these could be taken for the owner of the name; smaller ones only make a place dearer
      const cost = (i, bound) => {
        if (!S[i]) return 1e9; const [x, y, kind, base] = S[i], b = [x - 1, y - up, x + W2 + 1, y + low + 2], room = i === n.at && !calm ? -9 : 7; let k = base, near = 1e9, tight = 0; if (k >= bound || x < Fx(0) + 5 || x + W2 > ctx.W - 29 || y - size < Fy(100) || y + low + 1 > Fy(10) || taken.some(t => t[0] < b[2] + 2 && t[2] > b[0] - 2 && t[1] < b[3] + 3 && t[3] > b[1] - 3)) return 1e9;
        for (const o of others) {
          if (kind % 2 && o.r > c.r && !o.mine) continue; const q = apart(b, o); if (q < near && like(o)) { near = q; if (kind === 0 && !mine && near < room) return 1e9; } else if (kind === 0 && !mine && q < room && o.r > 4) { if (q < -2) return 1e9; tight = 500; } if (q > 2) continue; if (o.mine || (kind === 3 && o.r > w / 2 && q < -8)) return 1e9;
          if (q < 0) k += (kind === 3 ? 1.2 : 2.5) * Math.max(0, Math.min(b[2], o.x + o.r) - Math.max(b[0], o.x - o.r)) * Math.max(0, Math.min(b[3], o.y + o.r) - Math.max(b[1], o.y - o.r)) + (kind === 1 && crossed(b, o) ? 240 : 0); if (k >= bound) return 1e9;
        }
        if (kind === 0) k += near < room ? 3000 : Math.max(0, 18 - near) * 4 + tight; for (const [x, y] of trail) if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) k += kind === 1 ? 300 : 60;
        if (kind === 2) { const [x0, y0, x1, y1] = way(S[i]), dx = x1 - x0, dy = y1 - y0; k += near < 1 ? 600 : near < 7 ? 200 : 0; for (let j = 0; j < 7; j++) { const x = x0 + dx * j / 6, y = y0 + dy * j / 6; if (taken.some(t => t[0] < x && t[2] > x && t[1] < y && t[3] > y)) return 1e9; } for (const o of others) { const t = clamp(((o.x - x0) * dx + (o.y - y0) * dy) / (dx * dx + dy * dy)); if (Math.hypot(x0 + t * dx - o.x, y0 + t * dy - o.y) < o.R + 1 && like(o)) k += o.mine ? 1e9 : 30 + 20 * o.r * t; } }
        return k > (mine ? 1e8 : kind === 3 && fits ? 4000 : 1300) ? 1e9 : k;
      };
      let k = n.at, now = cost(k, 1e9), least = now; if (now > lazy) { for (let i = 0; i < S.length; i++) { const q = cost(i, least); if (q < least) { least = q; k = i; } } if (now < 1e9 && now < least * slack + lazy) { k = n.at; least = now; } }
      const free = least < 1e9 && c.r > 0.5 && !(top && !mine && Math.hypot(c.x - top.x, c.y - top.y) + c.r / 2 < top.R), on = free && (k === n.at || n.a < 0.05); if (on) n.at = k;
      n.a = ctx.still || dt > 400 ? +on : on ? Math.min(1, n.a + dt / 260) : Math.max(0, n.a - dt / 160); if (n.a !== +on || (free && !on)) busy = true; if (n.a < 0.02 || !S[n.at]) continue;
      const [x, y, kind] = S[n.at], side = clamp((c.x - x) / W2), a = n.a * (1 - smooth(v.race * 4)), dark = kind === 1 && v.year < 2023.6; taken.push([x - 3, y - size, x + W2 + 3, y + 5 + low]); if (kind === 2) { const [x0, y0, x1, y1] = way(S[n.at]); g.save(); g.globalAlpha = a; line(g, x0, y0, x1, y1, theme.ink, 1.3); g.restore(); for (let j = 0; j < 7; j++) { const x = lerp(x0, x1, j / 6), y = lerp(y0, y1, j / 6); taken.push([x - 4, y - 4, x + 4, y + 4]); } }
      text(g, c.name, x + (W2 - w) * side, y, { size, weight: 700, color: dark ? theme.ground : theme.ink, halo: kind === 1 ? null : theme.ground, alpha: a }); if (sub) text(g, sub, x + (W2 - w2) * side, y + low, { size: small, weight: ask ? 700 : 500, color: ask ? theme.accent : theme.ink, halo: theme.ground, alpha: a });
    }
    return busy;
  }
  /** the average of 1950, and what the plunging threads are */
  let far = 0; // how far the words about the average reach
  function lines(g, a) {
    if (a < 0.01) return; const y = Fy(world), ph = ctx.phone, x = Fx(0) + (ph ? 5 : 11), end = s => { g.font = font(small, 600); return x + g.measureText(s).width; }; g.save(); g.globalAlpha = a; line(g, Fx(0), y, Fx(9), y, theme.ink2, 1.3, [2, 4]);
    const s = `${ph ? '' : 'World average in '}1950: ${fmt.num(world, 0)}${ph && Fy(10) - Fy(100) < 260 ? '' : ' years'}`, t = end(s) < Fx(4.142) - 54 ? s : s.replace(' average', ''); far = end(t); text(g, t, x, y - (ph ? 5 : 8), { size: small, weight: 600, color: theme.ink, halo: theme.ground }); // "Sweden 1891" stands on the same height; in a low phone stage South Africa sinks onto the last word
    let floor = 1e9; for (const d of DIVES) {
      if (ph && !d.far) continue; let y = d.y, low = 99; for (let t = d.y - 2; t <= d.y + 4; t++) if (val(by[d.id].e0, t) < low) low = val(by[d.id].e0, (y = t)); const [f, e] = spot(by[d.id], y), Y = Math.min(Fy(e) + (d.below ? 19 : ph ? 15 : 5), d.below || d.far ? 1e9 : floor); if (!d.below) floor = Y - small * 1.2; // in a low window two of them would touch
      const k = v.trace * smooth((v.year - d.y - (d.far ? -4 : 3)) / 4); if (k > 0.01) text(g, ph ? 'Eswatini 2004' : d.t, Fx(f - (d.far ? 0.36 : 0)) - (d.below ? 0 : 9), Y, { size: small, weight: d.far ? 700 : 500, color: d.far ? theme.ink : theme.ink2, halo: theme.ground, align: d.below ? 'center' : 'right', alpha: k });
    }
    g.restore();
  }

  /** southern Africa from its best year before AIDS on: six countries sink and are ringed while the years stand still; Eswatini's way down and back stays */
  const ringed = id => (AIDS.includes(id) ? v.trace * smooth((v.year - 1990) / 6) * (id === 'SWZ' ? 1 : 1 - smooth((v.year - 2006) / 6)) : 0);
  function sunk(g, a, ring) { // the paths lie under the dots, the rings above them
    if (a > 0.01) for (const id of AIDS) {
      const k = a * ringed(id), c = by[id]; if (k < 0.01) continue; if (!ring) { path(g, c, 1988, v.year, { alpha: k, w: 2.2, rim: true }); continue; }
      const r = Math.max(c.r, 3); g.save(); g.globalAlpha = k; dot(g, c.x, c.y, r + 2.5, theme.ink, theme.ground); dot(g, c.x, c.y, r, theme.age(c.m)); g.restore();
    }
  }

  // ---------------------------------------------------------------- the race
  function race(g) {
    const a = smooth(v.race * 3 - 2); if (a < 0.01) return; const ph = ctx.phone; g.save(); g.globalAlpha = a;
    axisX(g, Rx, Rx.y, { ticks: ph ? [0, 25, 50, 75] : [0, 10, 20, 30, 40, 50, 60, 70, 80, 90], color: theme.ink2, rule: theme.rule, grid: ctx.box.y, size: axis, tick: ph ? 2 : 5 }); text(g, ph ? 'years' : 'years from more than six children per woman to fewer than three', ctx.box.r, Rx.y + (ph ? 16 : 38), { size: axis, weight: 600, color: theme.ink, align: 'right' });
    for (const q of racers) {
      const t = Math.min(v.run, q.n), y = q.y - q.h / 2; if (!q.from) { g.fillStyle = theme.ink; g.fillRect(Rx(0), y, Rx(t) - Rx(0), q.h); continue; }
      for (let j = 0; j < t; j++) { g.fillStyle = theme.age(q.c.med[q.from - 1950 + j]); const x = Math.round(Rx(j)); g.fillRect(x, y, (j + 1 > t ? Rx(t) : Math.round(Rx(j + 1))) - x, q.h); }
      if (q.open && t >= q.n) for (let i = 1; i <= 4; i++) dot(g, Rx(q.n) + i * (q.named ? (ph ? 7 : 12) : ph ? 4 : 6) + (q.named ? 4 : 2), q.y, q.named ? (ph ? 1.6 : 2.6) : ph ? 0.9 : 1.2, theme.age(q.c.med[73], 1 - i * 0.2));
    }
    const o = { size: ph ? 13 : 15, weight: 600, color: theme.ink, align: 'right', halo: theme.ground }; text(g, `${done.length} came below three`, ctx.box.r, (by.EGY.racer.y + by.BRA.racer.y) / 2 + 5, o); text(g, `${ran.length - done.length} had not by 2023`, ctx.box.r, by.KEN.racer.y - Rx.mid < 22 ? by.KEN.racer.y + 21 : Rx.mid + (ph ? 13 : 20), o); // under Kenya's name where there is no room above it
    g.restore();
  }
  function finish(g) { // names stand where the bars have stopped
    if (v.race < 0.9) return; const ph = ctx.phone, co = ctx.compact, half = smooth((v.run - HALF) / 3), all = smooth((v.run - 48) / 3); // the second line waits until the last unfinished bar has been counted
    for (const [x, y, a, c, w] of [[Rx(HALF), Rx.mid, half, theme.ink, 1.5], [Rx(HALF_ALL), Rx.y, all, theme.accent, 2.5]]) if (a > 0.01) { g.save(); g.globalAlpha = a; line(g, x, ctx.box.y, x, y, c, w); g.restore(); }
    for (const q of racers) {
      if (!q.named) continue; const a = smooth((v.run - q.n) / 2); if (a < 0.01) continue; const size = ph ? 13 : co ? 14 : 16, name = ph && q.c.id === 'GBR' ? 'UK' : ph && q.c.id === 'USA' ? 'USA' : q.c.name, s = `${name} ${q.n}${q.open ? ' so far' : ''}`, long = q.n > 70, x = long ? Rx(q.n) - q.h * 0.5 - 8 : Rx(q.n) + (q.open ? (ph ? 40 : 66) : q.h * 0.5 + 9);
      g.font = font(size, 700); const w = g.measureText(s).width; q.end = x + w; text(g, s, x, q.at + size * 0.35, { size, weight: 700, color: long ? theme.ground : theme.ink, align: long ? 'right' : 'left', alpha: a, halo: long ? null : theme.ground }); if (!co && q.from) text(g, q.open ? `since ${q.from}` : `${q.from} to ${q.from + q.n}`, x + w + 9, q.at + size * 0.35, { size: small, color: theme.ink2, alpha: a, halo: theme.ground });
    }
    const o = { size: ph ? 13 : 15, weight: 600, halo: theme.ground }; text(g, `${HALF} years: half of the ${done.length}`, Rx(ph && by.CHN.racer.end > Rx(HALF) - 1 ? HALF_ALL : HALF) + (ph ? 5 : 10), co ? by.CHN.racer.y + 5 : (by[by.THA.racer.named ? 'THA' : 'KOR'].racer.y + by.IRN.racer.y) / 2 + 5, { ...o, color: theme.ink, alpha: half }); text(g, `${HALF_ALL} years: half of all ${ran.length}`, Rx(HALF_ALL) + (ph ? 5 : 10), Rx.y - (ph ? 5 : 9), { ...o, weight: 700, color: theme.accent, alpha: all });
  }

  // ---------------------------------------------------------------- the reader's turn
  /** the answers: two years in which a large country falls below 2.1, and with it the share of humanity left of the line leaps. Each is written down when the reader comes past. */
  const share = y => { let s = 0, t = 0; for (const c of C) { const p = val(c.pop, y); t += p; if (val(c.tfr, y) < 2.1) s += p; } return s / t; };
  const LEAPS = [[1991, 'China'], [2020, 'India']].map(([y, name]) => ({ y, s: `${y}: ${name}, from ${fmt.pct(share(y - 1), 0)} to ${fmt.pct(share(y), 0)}`, short: `${y}: ${name}, ${fmt.pct(share(y - 1), 0)} to ${fmt.pct(share(y), 0)}`, found: false })), look = y => { for (const l of LEAPS) if (Math.abs(y - l.y) < 0.6) l.found = true; };
  /** two countries whose dots turn round: the least and the most children per woman since 2000. Written down once the reader has followed one of them so far. */
  const TURNS = [['DZA', 2002, 2015], ['KAZ', 2000, 2021]].map(([id, y0, y1]) => { const n = y => fmt.num(val(by[id].tfr, y), 1), c = by[id].name; return { id, y1, long: `${c}: ${n(y0)} children per woman in ${y0}, ${n(y1)} in ${y1}`, short: `${c}: ${n(y0)} in ${y0}, ${n(y1)} in ${y1}`, found: false }; }), turned = () => TURNS.find(q => q.id === st.id && q.found);
  const foot = () => Fy(ctx.phone ? (ctx.box.h < 350 ? 30.5 : 26) : 25); // where the share of humanity left of the line stands
  function play(g, total) {
    const a = v.play * (1 - smooth(v.race * 3)); if (a < 0.01) return; const ph = ctx.phone, x = Fx(2.1); let left = 0; for (const q of C) if (q.f < 2.1) left += q.p;
    g.save(); g.globalAlpha = a; line(g, x, Fy(100), x, Fy(10), theme.accent, 2); const s = left / total, num = ph ? Math.min(27, (x - Fx(0) - 8) / 2.67) : ctx.compact ? 40 : Math.min(56, (x - Fx(0) - 16) / 2.7), y = foot(), o = { align: 'right', halo: theme.ground };
    text(g, fmt.pct(s, s < 0.0095 ? 1 : 0), x - (ph ? 6 : 12), y, { ...o, size: num, weight: 800, face: 'display', color: theme.accent }); (!ph ? ['of humanity is', 'left of this line'] : x - Fx(0) < 64 ? ['of', 'humanity'] : ['of humanity']).forEach((s, i) => text(g, s, x - (ph ? 6 : 12), y + (i + 1) * small * 1.3 + 3, { ...o, size: small, color: theme.ink2 })); text(g, '2.1', x + 6, Fy(100) + axis, { size: axis + 1, weight: 700, color: theme.accent, halo: theme.ground });
    if (v.year > 2023.5) text(g, 'projection', ...later, { size: big, weight: 600, color: theme.ink2, align: 'right', alpha: smooth((v.year - 2023) / 2) }); g.restore();
  }
  let said = []; // where these lines stand
  /** what the reader has found: above the path of the followed country, which would cut the words, and below its dot. On a phone the lines go to the top while that dot, or the year in which the reader was born, is down where they stand. */
  function answers(g, c, own) {
    const ph = ctx.phone, size = ph ? small : big, x = ph ? Fx(9) : Fx(2.1) + 14, y = ph ? ([[c.x, c.y], own].some(q => q && q[0] > x - 200 && q[1] > Fy(13) - 72) ? Fy(100) + 52 : Fy(13)) - 36 : Fy(25), wide = s => { g.font = font(size, 700); return g.measureText(s).width; };
    const write = (s, y) => { const w = wide(s), X = ph ? x - w : x; text(g, s, X, y, { size, weight: 700, color: theme.accent, halo: theme.ground }); said.push([X - 4, y - size, X + w + 4, y + 5]); };
    LEAPS.filter(l => l.found).forEach((l, i) => write(ctx.box.w < 290 ? l.short : l.s, y + i * (ph ? 18 : big * 1.5))); const t = turned(); if (t) write(t[wide(t.long) < Fx(9) - Fx(2.1) - 14 ? 'long' : 'short'], y + (ph ? 36 : -big * 1.6));
  }
  /** the followed country lies on top of everything: its rail, the year the reader was born, and the dot to pull */
  let mark = null, self = null, trail = []; // where the words of the reader stand: no country's name may lie on them; and the way of the followed dot, point by point
  function follow(g) {
    mark = null; said = []; trail = []; const a = v.play * (1 - smooth(v.race * 3)); if (a < 0.01) return; const c = by[st.id], ph = ctx.phone, me = ctx.you.get(), born = me && me.born >= 1950 && me.born <= 2023 ? spot(c, me.born) : null, own = born && [Fx(born[0]), Fy(born[1])], hollow = v.year > 2023.5; g.save(); g.globalAlpha = a; path(g, c, c.past ? 1891 : 1950, 2100, { w: ph ? 1.8 : 2.4, bead: ph ? 1.7 : 2.5, rim: true }).forEach(([x, y], i, L) => { const [X, Y] = L[i - 1] || [x, y], n = Math.ceil(Math.hypot(x - X, y - Y) / 5) || 1; for (let j = 1; j <= n; j++) trail.push([lerp(X, x, j / n), lerp(Y, y, j / n)]); }); answers(g, c, own);
    const r = Math.max(c.r, ph ? 6 : 8); const ring = (R, w, color) => { g.beginPath(); g.arc(c.x, c.y, R, 0, 6.2832); g.strokeStyle = color; g.lineWidth = w; g.stroke(); };
    if (waits() && !ctx.still) { const k = (ctx.now / 2200) % 1; ring(r + 3 + 20 * ease.out(k), 2.5, theme.a('accent', 1 - k)); }
    dot(g, c.x, c.y, r, hollow ? theme.a('ground', 0.72) : theme.age(c.m)); ring(r + 4, 2, theme.ground); ring(r + 1.5, 3, theme.ink); if (hollow) ring(r - 1.5, 3, theme.age(c.m));
    if (own) { // on top of the followed dot; the words start outside its ring
      const [X, Y] = own, s = `you, ${me.born}`, size = small + 1, R = r + 6; dot(g, X, Y, ph ? 5 : 6.5, theme.you, theme.ground); g.font = font(size, 700); const w = g.measureText(s).width, near = Math.hypot(X - c.x, Y - c.y) < R + 6, [x0, y0, d] = near ? [c.x, c.y, R + 4] : [X, Y, 11];
      const free = ([x, y]) => x + w < ctx.W - 26 && x > Fx(0) && Math.hypot(clamp(c.x, x, x + w) - c.x, clamp(c.y, y - size, y + 4) - c.y) > R, at = [...(near && born[0] < 2.1 ? [[x0 - d - w, y0 + 5]] : []), [x0 + d, y0 - 6], [x0 + d, y0 - 14], [x0 - d - w, y0 + 16], [x0 - d - w, y0 - 6], [x0 + d, y0 + 16], [x0 - w / 2, y0 - d - 4], [x0 - w / 2, y0 + d + 15]], [x, y] = at.find(free) || at[2];
      text(g, s, x, y, { size, weight: 700, color: theme.you, halo: theme.ground }); mark = [x - 3, y - size, x + w + 3, y + 5]; { const d = ph ? 5 : 7; self = [X - d, Y - d, X + d, Y + d]; }
    }
    g.restore();
  }
  const box = ctx.controls(), who = ui.country(box, { label: 'Follow a country', value: st.id, aggregates: false, about: 'deaths', file: false, on: id => { st.id = id; tell(); } });
  const when = ui.scrub(box, { label: 'Year', min: 1950, max: 2100, value: st.year, speed: 9, on: y => { st.year = y; look(y); if (ctx.step === LAST) v.set({ year: y }); tell(); } });
  ui.toggle(box, { label: 'Show every country’s path', value: false, on: b => { st.all = b; } });

  // ---------------------------------------------------------------- pointer
  let grip = null, over = null, held = false, touched = -1;
  /** the smallest dot under the pointer, or the nearest one close by */
  const hit = p => { if (v.fold < FOLD || v.race > 0.5) return null; let best = null, least = p.touch ? 22 : 10; for (const c of C) { const d = Math.hypot(c.x - p.x, c.y - p.y) - c.r, q = d < 0 ? c.r / 1e3 - 1 : d; if (q < least) { least = q; best = c; } } return best; };
  const about = c => { const y = Math.round(v.year), k = (c.crises || []).filter(q => q[0] === y).sort((p, q) => q[2] - p[2])[0]; return `<b>${c.name}, ${y}</b><br>${fmt.num(c.f, 1)} children per woman<br>${fmt.num(c.e, 1)} years of life expectancy<br>${fmt.big(c.p)} people${k ? `<br>${k[1]}` : ''}`; };
  function pull(p) { // along the path to the nearest year, but never far in one go, because a path may cross itself
    const c = by[st.id], x = p.x + grip.x, y = p.y + grip.y; let best = st.year, least = 1e9; for (let t = 1950; t <= 2100; t += 0.25) { const [f, e] = spot(c, t), d = Math.hypot(Fx(f) - x, Fy(e) - y) + Math.abs(t - st.year) * 0.6; if (d < least) { least = d; best = t; } } when.play(false); when.set(best, true);
  }
  ctx.onPointer({
    move(p) {
      over = null; if (ctx.step < 3 && v.fold === 0) { const L = v.kin > 0.5 && p.x > X(1950) && R.invert(p.y) > 14 ? K : S, t = v.now - (P.x1 - p.x) / px(), y = Math.floor(t), j = y - L.y0; if (p.y > P.top - 6 && p.y < P.base + 24 && j >= 0 && j < L.b.length && t < (L === K ? v.ken : v.now) + 0.5) ctx.tip.show(p.x, p.y, `<b>${L.c.name}, ${y}</b><br>${fmt.num(L.b[j], 1)} births, ${fmt.num(L.d[j], 1)} deaths per 1,000<br>${fmt.big(L.N[j])} people`); else ctx.tip.hide(); return; }
      if (v.race > 0.9) { const q = racers.find(q => Math.abs(p.y - q.y) < Math.max(4, q.h * 0.8)); q && p.x > Rx(0) - 8 ? ctx.tip.show(p.x, p.y, `<b>${q.c.name}</b><br>${q.open ? `${q.n} years so far, since ${q.from}` : `${q.n} years${q.from ? `, ${q.from} to ${q.from + q.n}` : ', from the 19th century'}`}`) : ctx.tip.hide(); return; }
      over = hit(p); ctx.cursor(over && ctx.step === LAST ? 'grab' : ''); over ? ctx.tip.show(over.x, over.y - over.r, about(over)) : ctx.tip.hide();
    },
    leave() { if (ctx.now === touched) return; over = null; ctx.tip.hide(); ctx.cursor(''); }, // a finger leaves right after its tap
    grab(p) { if (ctx.step !== LAST) return null; const c = hit(p); if (!c || (p.touch && c.id !== st.id)) return null; if (c.id !== st.id) { st.id = c.id; who.set(c.id); } grip = { x: c.x - p.x, y: c.y - p.y }; held = true; ctx.tip.hide(); ctx.cursor('grabbing'); return true; },
    drag: pull, drop() { ctx.cursor('grab'); },
    tap(p) { touched = ctx.now; const c = hit(p); if (!c) return this.move(p); if (ctx.step === LAST) { st.id = c.id; who.set(c.id); tell(); } ctx.tip.show(c.x, c.y - c.r, about(c)); },
  });
  const waits = () => ctx.step === LAST && v.play > 0.95 && !held && v.year < 1950.5; // nobody has pulled yet: the words under the name say so, and a ring runs out from the dot

  // ---------------------------------------------------------------- words for the picture
  function tell() {
    const i = ctx.step, c = by[st.id], y = Math.round(st.year), [f, e] = spot(c, st.year); for (const q of TURNS) if (i === LAST && q.id === st.id && st.year > q.y1 - 0.6) q.found = true;
    ctx.describe(['Births and deaths per 1,000 people in Sweden from 1750 to 1811, two high and nervous lines close together. In 1773 deaths are twice as high as births. Below, small figures stand for 2.4 million people.',
      'Sweden from 1750 to 2025. The death rate falls from about 1820, the birth rate from about 1880, and by 2025 both have met at 9 per 1,000. The crowd below has grown from 1.8 to 10.6 million people.',
      'Kenya’s births and deaths from 1950 to 2023 on the same scale as Sweden’s. The gap is 39 per 1,000 at its widest, against 14 in Sweden, and the crowd grows from 5.8 to 55 million people.',
      'Every country in 1950 as a dot: children per woman across, life expectancy upwards. Most dots crowd at five to eight children and 30 to 50 years; a smaller crowd has two to three children and 60 to 70 years.',
      'The same dots in 2023. Most have moved to the upper left, to fewer than 2.5 children and more than 70 years. Thin threads show their paths since 1950. In southern Africa they sink from about 1990, with AIDS, and rise again: Eswatini falls from 61.9 years in 1988 to 43.9 in 2004 and is back at 64.1 in 2023.',
      'Bars for the years from more than six to fewer than three children per woman: United Kingdom 95, United States 82, Egypt 49, Brazil 29, South Korea 18, Iran 9, China 7. Below them, with dotted ends, the 39 countries that had not come below three by 2023. Half of the 53 that did took 25 years or less; with the unfinished ones counted it is 30.',
      `Every country in ${y}. ${c.name} has ${fmt.num(f, 1)} children per woman and a life expectancy of ${fmt.num(e, 0)} years.${turned() ? ` ${turned().long}.` : ''}`][i] || '');
  }
  ctx.numbers(() => {
    const i = ctx.step; if (i < 3) { const rows = []; for (let y = 1750; y <= 2020; y += 10) { const m = (L, a) => (y >= L.y0 && y + 9 < L.y0 + a.length ? fmt.num(mean(a, L, y, y + 9), 1) : ''); rows.push([`${y} to ${y + 9}`, m(S, S.b), m(S, S.d), m(K, K.b), m(K, K.d)]); } rows.pop(); return { caption: 'Births and deaths per 1,000 people and year, means of ten years', head: ['Years', 'Births, Sweden', 'Deaths, Sweden', 'Births, Kenya', 'Deaths, Kenya'], rows }; }
    if (i === 5) return { caption: 'From the last year above six to the first year below three children per woman', head: ['Place', 'Years', 'From', 'To'], rows: racers.map(q => [q.c.name, q.open ? `${q.n} so far` : q.n, q.from || '19th century', q.open ? '' : q.from ? q.from + q.n : '']) };
    const y = Math.round(v.target('year')), rows = [...C].sort((p, q) => val(q.pop, y) - val(p.pop, y)).slice(0, 40).map(c => [c.name, fmt.num(val(c.tfr, y), 2), fmt.num(val(c.e0, y), 1), fmt.big(val(c.pop, y)), fmt.num(val(c.med, y), 1)]); return { caption: `The 40 largest countries in ${y}${y > 2023 ? ' (projection)' : ''}`, head: ['Country', 'Children per woman', 'Life expectancy', 'People', 'Median age'], rows };
  });
  const area = L => { let s = 0; for (let j = 0; j < L.b.length; j++) s += (L.b[j] - L.d[j]) / 1000; return s; }; ctx.out('area', fmt.num(area(S), 2)); ctx.out('factor', fmt.num(Math.exp(area(S)), 1)); ctx.out('areaK', fmt.num(area(K), 2));

  // ---------------------------------------------------------------- steps
  function step(i, prev) {
    const on = prev < i, to = (k, dur, delay = 0, e = 'inOut') => v.to({ [k]: rest(i)[k] }, { dur, delay, ease: e }); ctx.tip.hide(); over = null; if (i !== LAST) when.play(false);
    for (const k in rest(i)) v.set({ [k]: v[k] }); // whatever is still running stops here
    if (Math.abs(i - prev) > 1) v.set(rest(on ? Math.max(0, i - 1) : i)); // a jump: begin where the step before ends, or be there
    if (on) {
      if (i === 0) { v.set({ now: 1750.5 }); to('now', 5600, 300, 'linear'); }
      if (i === 1) to('now', 12000, 200, 'linear');
      if (i === 2) { to('now', 400); v.set({ ken: 1950.5 }); K.was = null; to('pack', 1100); to('kin', 500, 700); to('ken', 6600, 1500, 'linear'); }
      if (i === 3) { to('ken', 500); v.set({ year: 2023 }); to('fold', FOLD, 0, 'linear'); to('year', 950, FOLD + 150); to('arrive', 1500, FOLD + 1000, 'linear'); to('corner', 500, FOLD + 2300); }
      if (i === 4) { v.set({ year: 1950 }); to('year', RUN + HOLD, 500, pause); to('trace', 1); }
      if (i === 5) { v.set({ run: 0 }); to('race', 1500, 150, 'linear'); to('run', 8600, 1800, 'linear'); }
      if (i === LAST) { to('race', 1200, 0, 'linear'); to('play', 600, 900); }
    } else { if (i === 2) { to('arrive', 500, 0, 'linear'); to('fold', 1500, 350, 'linear'); } if (i === 4) to('corner', 500, 900); if (i === 5) { v.set({ run: 95 }); to('race', 1300, 0, 'linear'); } if (i === 0) to('now', 1500); if (i === 3) to('year', 1500); }
    v.to(rest(i), { dur: 700 }); tell(); // everything that has no time of its own
  }
  function frame(dt) {
    const { g, W, H } = ctx, i = ctx.step; g.clearRect(0, 0, W, H); const total = locate(), flat = (1 - smooth(v.race * 4)); let busy = false;
    chart(g); busy = people(g) || busy; field(g, total); lines(g, v.corner * flat); threads(g, flat * (v.play > 0.01 && st.all ? v.play : v.trace), v.play > 0.01 ? 2023 : Math.floor(v.year)); race(g); play(g, total);
    if (v.fold >= FOLD) { const a = flat * (1 - v.play); if (a > 0.01) { path(g, by.KEN, 1950, v.year, { alpha: a }); path(g, by.SWE, 1950, v.year, { alpha: a }); earlier(g, a); if (v.trace > 0.01) for (const id of ['CHN', 'IND']) path(g, by[id], 1950, v.year, { alpha: a * v.trace }); } }
    if (v.fold > 1900) {
      const guide = smooth((v.fold - 2100) / 500) * (1 - smooth(v.arrive * 5)); if (guide > 0.01) for (const c of [by.SWE, by.KEN]) { g.save(); g.globalAlpha = guide; line(g, c.x, c.y, c.x, Fy(10), theme.ink2, 1.2, [2, 4]); line(g, c.x, c.y, Fx(0), c.y, theme.ink2, 1.2, [2, 4]); g.restore(); }
      sunk(g, flat); dots(g); sunk(g, flat, true); follow(g); if (over) { g.beginPath(); g.arc(over.x, over.y, over.r + 2.5, 0, 6.2832); g.strokeStyle = theme.ink; g.lineWidth = 2.5; g.stroke(); }
      if (v.race < 0.3) {
        const ph = ctx.phone, taken = [], w = ph ? 76 : ctx.compact ? 215 : 236, h = ph ? 46 : ctx.compact ? 84 : 112; if (v.corner > 0.5) taken.push([Fx(9) - w, Fy(10) - h, Fx(9), Fy(10)], caption, [Fx(0), Fy(world) - 22, far + 4, Fy(world)], [Fx(4.142) - (ph ? 18 : 48), Fy(51) + 2, Fx(4.142) + (ph ? 18 : 48), Fy(51) + 23]); if (v.trace > 0.5) taken.push([Fx(3.4) - (ph ? 100 : 200), Fy(43.9) - (ph ? 2 : 14), Fx(3.8), Fy(43.9) + (ph ? 20 : 8)]); if (v.play > 0.5) taken.push([Fx(0), foot() - (ph ? 24 : 48), Fx(2.1), Fy(10)], [Fx(2.1), Fy(100) - 20, Fx(2.1) + 32, Fy(100) + axis + 6], ...(v.year > 2023.5 ? [[later[0] - big * 5, later[1] - big, later[0], later[1] + 4]] : []));
        taken.push(...said); if (mark) taken.push(mark, self); const me = by[ctx.you.get()?.country] ? [ctx.home] : [], main = ph ? FEW : BIG; busy = label(g, dt, v.arrive < 0.5 ? ['SWE', 'KEN'] : [...new Set([...(i === LAST ? [st.id] : v.trace > 0.5 && v.year > 2022.5 ? ['SWZ', 'NGA'] : []), ...me, ...main])], taken) || busy;
      }
      finish(g);
    }
    const y = v.fold > 0 ? Math.round(v.year) : v.pack > 0 ? Math.floor(lerp(v.now, v.ken, v.pack)) : Math.floor(v.now); say(ghost, String(y)); say(count, String(Math.floor(Math.min(v.run, 95)))); ghost.style.opacity = v.race > 0.2 ? 0 : ''; count.style.opacity = v.race > 0.8 ? '' : 0;
    return busy || (waits() && !ctx.still);
  }
  return { step, frame, resize, sleep() { film.width = 0; }, you: p => { if (by[p?.country]) { st.id = p.country; who.set(st.id); if (ctx.step === LAST) tell(); } } };
}
