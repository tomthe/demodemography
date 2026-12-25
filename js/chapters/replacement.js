// How many children make a generation? A year's birth rates lie down as a hill over age, pile up into a tower (the total fertility rate), and are
// measured against what it takes to fill the places of 100 women. Then daughters are counted, newborn girls to newborn girls, over four generations.
// Every scene is a function of its own clock (v.intro, v.stack, v.crowd ...), which runs from 0 to 1 once, so that each step also works after a jump.

import { clamp, lerp, ease, smooth, sum, linear, fmt, font, text, block, wrap, line, dot, person, stature, ageGradient, ageStrip, data, demog } from '../kit/index.js';

const LAST = 7, Y = 2023, KID = 4; // children are drawn with the body of a four-year-old and the colour of a newborn
const MS = { intro: 5700, stack: 4800, crowd: 7000, pairs: 5600, duel: 4200, gen: 7400, move: 1900 }, ACT2 = 7400, THINK = 7000; // THINK: time for a guess before the answer comes by itself
const part = (q, from, dur) => clamp((q - from) / dur);
const shuffled = (n, seed) => { const r = demog.rng(seed), a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** the hundred of a grid with so many columns, counted down its columns: by[r] is the place of number r, rank[i] the number of place i. Crowds that move this way do not cross. */
const grids = {}, grid = cols => (grids[cols] ||= (() => { const by = Array.from({ length: 100 }, (_, i) => i).sort((a, z) => (a % cols) - (z % cols) || a - z), rank = []; by.forEach((i, r) => (rank[i] = r)); return { by, rank }; })());

/** What it takes: r children per woman replace a generation, given how births spread over age, the survival of girls and s boys per girl.
 *  r = 2 + (s - 1) + the rest, which makes up for girls who die too early. The counts are for 100 women. */
function need(asfr, lt, s) {
  const tfr = demog.tfr(asfr), nrr = demog.nrr(asfr, lt, 100 * s), r = tfr / nrr, all = Math.round(100 * r), girls = Math.round(all / (1 + s)), dead = girls - 100, mac = Math.round(demog.mac(asfr));
  let by = mac; for (let d = 0; d < 9; d++) { const a = [mac + d, mac - d].find(a => Math.round(girls * (1 - lt.lx[a])) === dead); if (a) { by = a; break; } } // the birthday before which so many have died, close to the mean age of mothers
  return { tfr, nrr, r, s, lt, more: s - 1, lost: r - 1 - s, all, girls, boys: all - girls, dead, by, ages: Array.from({ length: dead }, (_, i) => demog.sampleDeathAge(lt, (i + 0.5) / girls)) };
}

export default async function (ctx) {
  const { theme, ui } = ctx, C = {}, get = async id => (C[id] ||= await data.country(id));
  const [swe] = await Promise.all([data.sweden(), ...['DEU', 'KOR', 'BGD', 'ETH', 'NGA', 'WLD', 'CHN', ctx.home].map(get)]);
  const women = (id, y) => demog.lifeTable(C[id].mx(y, 'f'), { sex: 'f' }), needs = (id, y) => need(C[id].asfr(y), women(id, y), C[id].at('srb', y) / 100);
  // Sweden 1751 to 1800: the death rates of the fifty years averaged; births by age as in 1891, the first year by single ages (mean 32.4, SD 6.5)
  const old = new Float64Array(101); for (let y = 1751; y <= 1800; y++) swe.mx(y, 'f').forEach((m, x) => (old[x] += m / 50));
  const took = {}; for (const [id, y] of [['DEU', Y], ['WLD', Y], ['NGA', Y], ['CHN', 2004]]) { await ctx.pause(); took[id] = needs(id, y); }
  const PLACES = {
    DEU: { ...took.DEU, name: 'Germany, 2023' }, WLD: { ...took.WLD, name: 'World, 2023' }, NGA: { ...took.NGA, name: 'Nigeria, 2023' },
    SWE: { ...need(demog.gammaFertility({ tfr: 4, mac: 32.4, sd: 6.5 }), demog.lifeTable(old, { sex: 'f' }), 1.05), name: 'Sweden, 1751 to 1800' }, CHN: { ...took.CHN, name: 'China, 2004' },
  };
  // The children of 100 women. Germany comes in two acts: first the 144 children of its own rate (act 0), then the rest of those it takes (act 1).
  // mix: place in the first, unsorted crowd, where the children of act 1 stand behind the others; slot: the place of a mother that a daughter takes
  for (const [id, P] of Object.entries(PLACES)) {
    const over = Math.round(100 * P.r) - 200, boys = Math.round((100 * (P.more - P.lost) + over) / 2); P.say = [boys / 100, (over - boys) / 100]; // the two parts as they are written: they add up to the rounded number above them
    await ctx.pause(); const first = Math.round(id === 'DEU' ? 100 * P.tfr : P.all), g1 = id === 'DEU' ? Math.round(100 * P.nrr) : P.girls, mix = shuffled(first, 7 + P.all), die = shuffled(g1, P.all), slots = shuffled(100, 21); let n = 0, m = 0;
    Object.assign(P, { id, first, g1, kids: Array.from({ length: P.all }, (_, j) => {
      const girl = j < P.girls, i = girl ? j : j - P.girls, act = +(girl ? i >= g1 : i >= first - g1), d = !girl ? 1e9 : id === 'DEU' ? P.girls - 1 - i : die.indexOf(i), dies = d < P.dead;
      return { girl, i, act, mix: !act ? mix[m++] : girl ? first + j - g1 : j, dies, age: P.ages[d] ?? 0, slot: girl && !dies ? slots[n++] : -1 };
    }) });
  }
  const now = C.DEU.asfr(Y), then = C.DEU.asfr(1964), rate = ctx.series(101, [...now]);
  const v = ctx.values({ intro: 0, stack: 0, crowd: 0, pairs: 0, duel: 0, gen: 0, hill: 1, was: 1, solid: 1, wide: 1, tow: 0, bar: 0, need: 0, folk: 0, two: 0, race: 0, rows: 0, play: 0, move: 1, base: 1, hmax: 0.19, umax: 2.25 });
  const st = { place: 'DEU', before: null, acts: false, asked: false, picked: null, id: ctx.home, y: Y, shift: 0, tfr: 0, raw: null, N: null, hit: false, from: null, left: 1e9, start: null };
  // from: the step whose hundred girls are on their way into this one, or null. v.move is their clock; left: where it stood when the reader scrolled on; start: where the girls were then

  // ---------------------------------------------------------------- geometry
  let b, a0 = 0, side, X, cw, base, hs, T, U, ub;
  const A1 = 60;
  function layout() {
    b = ctx.box; const ph = ctx.phone, co = ctx.compact; a0 = ph ? 10 : 0; side = ph ? 92 : co ? 210 : 300;
    X = linear([a0, A1], [b.x, lerp(b.r - side, b.r, v.wide)]); cw = X(1) - X(0);
    const low = b.b - (ph ? 30 : 34); base = lerp(b.y + b.h * (ph ? 0.8 : co ? 0.52 : 0.5), low, v.base); hs = (base - b.y - (ph ? 52 : co ? 56 : 84)) / v.hmax;
    ub = low; T = { x: b.r - side + (ph ? 34 : co ? 44 : 62), w: ph ? 46 : co ? 56 : 84 }; U = (ub - b.y - (ph ? 66 : co ? 70 : 96)) / v.umax;
  }
  const uy = c => ub - c * U;

  /** the crowd: 100 places above, girls on the left and boys on the right below, as large as there is room for */
  function crowdGeo(P = PLACES[st.place]) {
    const ph = ctx.phone, w = ph ? b.w : b.w - side - 24, top = b.y + (ph ? 44 : ctx.compact ? 46 : 74), mp = w / 25, fh = mp * 1.72, mh = fh * 1.09, gap = ph ? 14 : 24, bw = (w - gap) / 2, ktop = top + 4 * mh + (ph ? 24 : ctx.compact ? 26 : 46), room = b.b - ktop;
    let p = mp * 1.25; while (Math.ceil(P.boys / Math.floor(bw / p)) * p * 1.1 > room) p -= 0.25;
    const cols = Math.floor(bw / p), both = 2 * cols + 1, at = (x0, n, i) => [x0 + ((i % n) + 0.5) * p, ktop + (Math.floor(i / n) + 1) * p * 1.1];
    return { w, top, fh, mh, ktop, p, kid: (p * 0.94) / stature(KID), bx: b.x + bw + gap, place: i => [b.x + ((i % 25) + 0.5) * mp, top + (Math.floor(i / 25) + 1) * mh], girl: i => at(b.x, cols, i), boy: i => at(b.x + bw + gap, cols, i), mix: i => at(b.x + (w - both * p) / 2, both, i) };
  }

  // ---------------------------------------------------------------- small helpers
  const slim = () => b.w < 290, cap = (g, big, sub, k = 1, room = b.w) => { const ph = ctx.phone, co = ctx.compact, size = ph ? 20 : co ? 24 : 32; g.font = font(size, 800, 'display'); text(g, big, b.x, b.y + (ph ? 8 : co ? 12 : 16), { size: size * Math.min(1, room / g.measureText(big).width), weight: 800, face: 'display', color: theme.ink, alpha: k, halo: theme.ground }); if (sub) text(g, sub, b.x, b.y + (ph ? 26 : co ? 32 : 42), { size: ph ? 13.5 : co ? 14 : 16, color: theme.ink2, alpha: k, halo: theme.ground }); };
  /** an empty place: the outline of a woman, drawn once for each size */
  let mould = null;
  function outline(g, x, y, h, age = 30) {
    const key = h.toFixed(1) + age + ctx.dpr;
    if (mould?.key !== key) {
      const d = ctx.dpr, H = h * stature(age), W = Math.ceil(H * 0.6) + 6, c = document.createElement('canvas'); c.width = W * d; c.height = Math.ceil(H + 6) * d; const q = c.getContext('2d'); q.scale(d, d);
      for (let i = 0; i < 12; i++) person(q, W / 2 + 1.1 * Math.cos(i * 0.5236), H + 3 + 1.1 * Math.sin(i * 0.5236), h, age, theme.ink2); q.globalCompositeOperation = 'destination-out'; person(q, W / 2, H + 3, h, age, '#000'); mould = { key, c, W, H };
    }
    g.drawImage(mould.c, x - mould.W / 2, y - mould.H - 3, mould.W, mould.c.height / ctx.dpr);
  }
  /** somebody lying down, by k from standing; the feet stay, the body comes to rest in the middle of its place */
  const lying = (g, x, y, h, age, color, k, alpha = 1) => { g.save(); g.translate(x + (k * h * stature(age)) / 2, y - k * h * stature(age) * 0.14); g.rotate((-Math.PI / 2) * k); person(g, 0, 0, h, age, color, { alpha }); g.restore(); };

  // ---------------------------------------------------------------- steps 0, 1, 7: the hill
  const lives = (() => { // women on the Lexis diagram, with the births they have at the rates of 2023
    const r = demog.rng(11), all = sum(now), age = () => { let u = r() * all, a = 0; while (a < 100 && (u -= now[a]) > 0) a++; return a + r(); };
    return Array.from({ length: 256 }, (_, i) => ({ born: 1903 + (i * 124) / 256 + r() * 0.4, kids: Array.from({ length: [1, 2, 0, 2, 1, 3, 1, 2][i % 8] }, age) }));
  })();
  const TILL = 2026.8;
  const wall = ctx.plate();
  function lexis(g, q) { // the calendar, the cut, and the column that lies down as the age axis
    const t = ease.inOut(part(q, 1250, 1150)), k = (1 - 0.86 * smooth(part(q, 750, 450))) * (1 - t); if (t >= 1) return; const yx = y => b.r - (TILL - y) * cw, ay = a => base - (a - a0) * cw, top = -5;
    if (k > 0.01) {
      g.save(); g.globalAlpha = k; wall(g, [cw, base, b.x, b.r], q => { // the lives and their births stand still while the picture fades
        q.beginPath(); q.rect(b.x, top, b.w, base - top); q.clip(); q.strokeStyle = ageGradient(q, theme, ay(0), ay(100), 0.6); q.lineWidth = 1.5;
        for (const l of lives) { const e = Math.min(TILL, l.born + A1); q.beginPath(); q.moveTo(yx(l.born + a0), ay(a0)); q.lineTo(yx(e), ay(e - l.born)); q.stroke(); }
        for (const l of lives) for (const a of l.kids) if (l.born + a < TILL) dot(q, yx(l.born + a), ay(a), ctx.phone ? 2.4 : 3.6, theme.age(a), theme.ground, 1);
      }, { box: [b.x, top, b.w, base - top] }); line(g, b.x, base, b.r, base, theme.ink3, 1.5); for (const y of ctx.phone ? [1980, 2000] : [1970, 1980, 1990, 2000, 2010]) if (yx(y) > b.x + 12) text(g, String(y), yx(y), base + 20, { size: 14, color: theme.ink2, align: 'center' });
      const s = ctx.phone ? 13.5 : 16; text(g, 'Women in Germany. A dot is a birth, at the mother’s age.', b.x, b.y - 2, { size: s, weight: 600, color: theme.ink, halo: theme.ground, haloWidth: 7 }); g.restore();
    }
    const cut = smooth(part(q, 350, 400)), w = lerp(cw, 6, t); if (cut <= 0) return;
    g.save(); g.globalAlpha = cut; g.translate(lerp(yx(Y), b.x, t), base + 4 * t); g.rotate((t * Math.PI) / 2); const L = (A1 - a0) * cw; g.fillStyle = ageGradient(g, theme, a0 * cw, a0 * cw - 100 * cw); g.fillRect(0, -L, w, L); g.restore();
    text(g, '2023', yx(Y) + cw / 2, base + 20, { size: 16, weight: 700, color: theme.ink, align: 'center', alpha: cut * (1 - smooth(t * 3)) });
  }
  const land = a => ease.inOut(part(v.stack * MS.stack, 350 + ((Math.min(a, 51) - 13) / 38) * (MS.stack - 1250), 800)); // column a on its way from the hill to the tower
  function hill(g) {
    if (v.hill <= 0.01) return; const ph = ctx.phone, q = v.intro * MS.intro - 1100, up = smooth(part(q, 2350, 500)), hy = r => base - r * hs, gap = cw > 8 ? 1 : 0.4; g.save(); g.globalAlpha = v.hill;
    if (q < 2450) lexis(g, q);
    if (up > 0) {
      g.save(); g.globalAlpha *= up; for (const r of v.hmax > 0.22 ? [100, 200, 300, 400] : [50, 100, 150]) if (r / 1000 < v.hmax * 0.99) { line(g, X(a0), hy(r / 1000), X(A1), hy(r / 1000), theme.rule, 1); text(g, String(r), X(a0), hy(r / 1000) - 5, { size: 14, color: theme.ink2 }); }
      ageStrip(g, X(a0), X(A1), base + 4, theme, { from: a0, to: A1, ticks: ph ? [10, 20, 30, 40, 50] : [0, 10, 20, 30, 40, 50] }); text(g, 'age', X(A1), base + 27, { size: 14, weight: 600, color: theme.ink2, align: 'right' }); g.restore();
    }
    for (let a = a0; a < A1; a++) { const r = rate.v[a]; if (r < 2e-5) continue; const h = r * hs * ease.out(part(q, 2450 + (a - 14) * 28, 850)), p = land(a), k = lerp(p > 0 ? 0.24 : 1, 1, v.solid); g.globalAlpha = v.hill * k; g.fillStyle = theme.age(a + 0.5); g.fillRect(X(a) + gap / 2, base - h, cw - gap, h); }
    g.globalAlpha = v.hill;
    const s = ph ? 14 : 16, was = v.was * smooth(part(q, 3700, 700)), played = st.raw && (v.play > 0.5 || ctx.step > 3), t = played ? st.raw : then;
    if (was > 0.01) { stair(g, t, hy, was); if (!played) { text(g, ph ? '1964' : '1964: highest at 24', X(24.5), hy(then[24]) - 10, { size: s, weight: 700, color: theme.ink, align: 'center', alpha: was, halo: theme.ground }); text(g, ph ? '2023' : '2023: highest at 31', X(36.4), hy(now[34]) - 8, { size: s, weight: 700, color: theme.ink, alpha: was, halo: theme.ground }); } }
    if (!played) cap(g, 'Germany', ph ? 'births per 1,000 women, by age' : 'births per 1,000 women of each age, UN estimate', up);
    g.restore();
  }
  /** the outline of a hill, as a staircase in ink */
  function stair(g, r, hy, k) { g.save(); g.globalAlpha *= k; g.beginPath(); g.moveTo(X(a0), base); for (let a = a0; a < A1; a++) { g.lineTo(X(a), hy(r[a])); g.lineTo(X(a + 1), hy(r[a])); } g.strokeStyle = theme.ink; g.lineWidth = 1.6; g.lineJoin = 'round'; g.stroke(); g.restore(); }

  function walker(g) { // the woman who lives through one year for ever
    if (ctx.step > 3) return; const q = v.stack * MS.stack, k = v.hill * (1 - v.play) * smooth(part(q, 0, 300)); if (k <= 0.01 || q <= 0) return; const a = clamp(13 + ((q - 350) / (MS.stack - 1250)) * 38, 13, 52); person(g, X(a + 0.5), base + 1, ctx.phone ? 58 : ctx.compact ? 74 : 112, a, theme.age(a), { alpha: k });
  }

  // ---------------------------------------------------------------- the ruler: the tower (what a year gives) and the bar (what it takes)
  function ruler(g) {
    const k = Math.max(v.tow, v.bar); if (k <= 0.01) return; const ph = ctx.phone, co = ctx.compact, x0 = T.x - (ph ? 8 : 14), x1 = ph ? b.r + 6 : b.r, room = ph ? 47 : co ? 52 : 70; g.save(); g.globalAlpha = k; // room: what the number on the tower takes up; with less than that below the line of replacement it stands above the line
    for (let c = 0; c <= v.umax + 0.02; c++) { line(g, x0, uy(c), x1, uy(c), c ? theme.rule : theme.ink3, c ? 1 : 1.5); if (c) text(g, String(c), x0 - 7, uy(c) + 5, { size: ph ? 14 : 16, weight: 700, color: theme.ink2, align: 'right' }); }
    // step 1: one child stands on the first line, two on the second, unless on a low stage the number on the full tower takes their place
    const few = ctx.step === 1 ? v.tow : 0, full = uy(sum(now)); if (few > 0.01) for (let c = 1; c <= 2; c++) if (uy(c) > full || uy(c) < full - room) for (let i = 0; i < c; i++) person(g, T.x + T.w + (ph ? 7 : 24) + i * (ph ? 9 : 26), uy(c), ph ? 26 : 64, KID, theme.age(1), { alpha: few });
    g.restore();
    if (v.tow > 0.01) {
      let c = 0, sat = 0; for (let a = 0; a < 101; a++) { const r = rate.v[a]; if (r < 2e-5) continue; const p = land(a), y1 = uy(c + r), h1 = r * U, h0 = r * hs; c += r; if (p <= 0) continue; sat += r * smooth((p - 0.6) / 0.4);
        g.globalAlpha = v.tow; g.fillStyle = theme.age(a + 0.5); const w = lerp(cw - 1, T.w, p), h = lerp(h0, h1, p); g.fillRect(lerp(X(a) + 0.5, T.x, p), lerp(base - h0, y1, p) - Math.sin(Math.PI * p) * (ph ? 16 : 44), w, Math.max(0.4, h - (h > 3 ? 0.6 : 0))); }
      if (sat > 0.005) { const mark = v.need > 0.01 && st.N ? uy(st.N.r) : 0, top = uy(sat), hop = mark && mark < top + 4 && mark > top - room, y = hop ? mark - 2 : top, big = ph ? 28 : co ? lerp(32, 24, v.bar) : lerp(46, 34, v.bar); text(g, fmt.num(sat, 2), T.x, y - (ph || co ? 22 : 30), { size: big, weight: 800, face: 'display', color: theme.ink, alpha: v.tow, halo: theme.ground }); text(g, ph ? 'children' : v.bar > 0.5 ? 'in 2023' : 'children per woman', T.x, y - (ph || co ? 7 : 10), { size: ph ? 13 : 15, weight: 600, color: theme.ink2, alpha: v.tow, halo: theme.ground }); }
    }
    if (v.bar > 0.01) bar(g);
    if (v.need > 0.01 && st.N) { const y = uy(st.N.r), xe = T.x + T.w + (ph ? 10 : 18); line(g, T.x - 8, y, xe, y, theme.ground, 6); line(g, T.x - 8, y, xe, y, theme.ink, 2.5); const under = y > uy(st.tfr) - room; if (!ph) block(g, [fmt.num(st.N.r, 2), co ? 'to replace' : 'would replace', 'a generation'], xe + 8, under ? y + 9 : y - 36, { size: 15, weight: 600, color: theme.ink, alpha: v.need, halo: theme.ground }); }
  }
  /** the parts of replacement level at this moment: two parents, more boys than girls, girls lost too early */
  const clock2 = c => (st.acts ? Math.max(0, c * (ACT2 + MS.crowd / 1.3) - ACT2) * 1.3 : c * MS.crowd); // the clock of the children it takes
  function parts() {
    if (ctx.step === 4) { const P = PLACES.CHN, k = ease.inOut(part(v.pairs * MS.pairs, 2000, 1000)); return { P, two: 2, more: lerp(0.06, P.more, k), lost: P.lost * k }; }
    const P = PLACES[st.place], q = clock2(v.crowd); return { P, two: 2 * ease.inOut(part(q, 300, 1500)), more: P.more * ease.inOut(part(q, 2500, 900)), lost: P.lost * ease.inOut(part(q, 3800, 900)) };
  }
  function bar(g) {
    const { P, two, more, lost } = parts(), co = ctx.compact, x = co ? T.x + T.w * v.tow + 10 * v.tow : T.x + (T.w + 14) * v.tow, w = co ? 34 : 50, lx = x + w + 9; let c = 0; g.save(); g.globalAlpha = v.bar;
    for (const [h, col] of [[two, theme.ink], [more, theme.ink3], [lost, theme.accent]]) { g.fillStyle = col; g.fillRect(x, uy(c + h), w, h * U); c += h; }
    if (two > 0.05) { text(g, fmt.num(c, 2), x, uy(c) - (co ? 22 : 30), { size: co ? 26 : 36, weight: 800, face: 'display', color: theme.ink, halo: theme.ground }); text(g, 'replacement level', x, uy(c) - (co ? 7 : 10), { size: co ? 13 : 15, weight: 600, color: theme.ink2, alpha: clamp(two * 5 - 9), halo: theme.ground }); }
    const s = co ? 14 : 15, L = [[lost, two + more + lost / 2, '+' + fmt.num((lost / P.lost) * P.say[1], 2), ['girls who', 'die young'], theme.accent], [more, two + more / 2, '+' + fmt.num((more / P.more) * P.say[0], 2), ['more boys', 'than girls'], theme.ink2], [two, two / 2, fmt.num(two, 0), ['a son and', 'a daughter'], theme.ink]]; let least = uy(c) + s + 2;
    for (const [h, mid, n, t, col] of L) { if (h < 0.004) continue; const y = Math.max(uy(mid) - 12, least), k = clamp(h * 150); least = y + 3.5 * s * 1.25; text(g, n, lx, y, { size: s + 2, weight: 700, color: col, alpha: k, halo: theme.ground }); block(g, t, lx, y + s * 1.2, { size: s, leading: 1.18, color: theme.ink2, alpha: k, halo: theme.ground }); }
    g.restore();
  }

  // ---------------------------------------------------------------- steps 2, 3: a hundred places
  function crowd(g) {
    if (v.folk <= 0.01) return; const G = crowdGeo(), P = PLACES[st.place], ph = ctx.phone, h = G.fh, coral = theme.age(30), yellow = theme.age(1), q2 = clock2(v.crowd), q = st.acts ? Math.min(MS.crowd, v.crowd * (ACT2 + MS.crowd / 1.3)) : q2, more = st.acts && q2 > 0; g.save(); g.globalAlpha = v.folk;
    if (st.before && q < 450) { const O = PLACES[st.before], GO = crowdGeo(O); g.save(); g.globalAlpha *= 1 - q / 450; for (const k of O.kids) if (!k.girl || k.dies) rest(g, k, GO); g.restore(); }
    const gone = smooth(part(q, 1900, 600)), climb = k => ease.inOut(part(k.act && st.acts ? q2 : q, 4700 + (k.slot % 25) * 26 + Math.floor(k.slot / 25) * 160, 1100)), taken = []; for (const k of P.kids) if (k.slot >= 0 && climb(k) > 0.97) taken[k.slot] = true;
    for (let i = 0; i < 100; i++) { const [x, y] = G.place(i); if (gone > 0 && !taken[i]) { g.save(); g.globalAlpha *= gone; outline(g, x, y, h); g.restore(); } if (gone < 1) person(g, x, y, h, 30, coral, { alpha: (1 - gone) * (st.before ? 1 : smooth(q / 400)) }); }
    for (const k of P.kids) {
      const late = k.act && st.acts, t = late ? q2 : q, p = ease.inOut(part(t, 350 + (k.mix % 37) * 14, 1000)); if (p <= 0) continue;
      const [mx, my] = G.place(k.mix % 100), [x2, y2] = k.girl ? G.girl(k.i) : G.boy(k.i), [x1, y1] = late ? [x2, y2] : G.mix(k.mix), s = ease.inOut(part(t, 2500 + (k.mix % 13) * 20, 850)), fall = part(t, 3800, 700), x = lerp(lerp(mx, x1, p), x2, s), y = lerp(lerp(my, y1, p), y2, s), a = late ? smooth(p * 2) : 1;
      if (!k.girl) { person(g, x, y, G.kid, KID, yellow, { alpha: a * (1 - 0.5 * smooth(part(t, 3300, 500))) }); continue; }
      if (k.dies) { const age = lerp(KID, k.age, smooth(fall)); lying(g, x, y, Math.min(G.kid, (G.p * 0.95) / stature(age)), age, theme.age(lerp(1, k.age, fall)), ease.out(fall), a * (1 - 0.25 * fall)); continue; }
      const u = climb(k), [px, py] = G.place(k.slot); person(g, lerp(x, px, u), lerp(y, py, u), lerp(G.kid, h, u), lerp(KID, 30, u), theme.age(lerp(1, 30, u)), { alpha: a });
    }
    const n1 = st.acts && q2 <= 1200, girls = n1 ? P.g1 : P.girls, boys = n1 ? P.first - P.g1 : P.boys, said = st.acts && more ? 1 : part(q, 3200, 400), died = part(q2, 4300, 400), sz = ph || G.bx - b.x < 170 ? 14 : 16, ly = G.ktop - (ph && G.p >= 10 ? 1 : 4);
    cap(g, P.name, q < 1900 ? '100 women' : q < 6300 ? '100 women leave 100 places' : st.acts && q2 < 6300 ? `${P.g1} places filled, ${100 - P.g1} empty` : slim() ? '100 places, 100 daughters' : '100 places, filled by 100 daughters', 1, b.w - (slim() ? 68 : 0));
    const n = text(g, `${girls} girls`, b.x, ly, { size: sz, weight: 700, color: theme.ink, alpha: said, halo: theme.ground }); text(g, `${P.dead} die${P.dead === 1 ? 's' : ''} by ${ctx.compact || G.bx - b.x < 240 ? '' : 'about '}${P.by}`, b.x + n + 9, ly, { size: sz, weight: 600, color: theme.accent, alpha: died, halo: theme.ground }); text(g, `${boys} boys`, G.bx, ly, { size: sz, weight: 700, color: theme.ink, alpha: said, halo: theme.ground });
    if (ph) { const e = parts(), c = Math.max(e.two + e.more + e.lost, st.acts ? P.tfr : 0); text(g, fmt.num(c, 2), b.r, b.y + 8, { size: 26, weight: 800, face: 'display', color: theme.ink, align: 'right' }); text(g, `2 + ${fmt.num(P.say[0], 2)} + ${fmt.num(P.say[1], 2)}`, b.r, b.y + 26, { size: 13.5, weight: 600, color: theme.ink2, align: 'right', alpha: died }); }
    g.restore();
  }
  const rest = (g, k, G) => (k.girl ? lying(g, ...G.girl(k.i), Math.min(G.kid, (G.p * 0.95) / stature(k.age)), k.age, theme.age(k.age), 1, 0.75) : person(g, ...G.boy(k.i), G.kid, KID, theme.age(1), { alpha: 0.5 }));

  // ---------------------------------------------------------------- step 4: girls who were not born
  function pairGeo() {
    const G = crowdGeo(), ph = ctx.phone, co = ctx.compact, cols = ph ? 20 : 24, p = G.w / cols, y0 = G.top + (ph ? 10 : 14), kid = Math.min(p * 1.25, ph ? Math.min(19, (b.b - y0 - 30) / 12 - 6) : 28), H = kid / stature(KID), lap = 2 * kid + (ph ? 13 : co ? 13 : 24);
    const at = (i, row) => [b.x + ((i % cols) + 0.5) * p, y0 + Math.floor(i / cols) * lap + (row + 1) * (kid + 3)], q = v.pairs * MS.pairs;
    return { G, cols, p, kid, H, at, girl: i => { const u = ease.inOut(part(q, 100 + (i % cols) * 18, 1100)), [x, y] = at(i, 1), [sx, sy] = G.girl(i); return [lerp(sx, x, u), lerp(sy, y, u), lerp(G.kid, H, u)]; } };
  }
  function pairs(g) {
    if (v.two <= 0.01) return; const { G, cols, p, kid, H, at, girl } = pairGeo(), ph = ctx.phone, co = ctx.compact, q = v.pairs * MS.pairs, P = PLACES.CHN, n = Math.round(100 * P.s), miss = Math.round((100 * P.s) / 1.06 - 100), c = theme.age(1); g.save(); g.globalAlpha = v.two;
    const many = smooth(part(q, 2000, 500));
    for (let i = 0; i < n; i++) { const late = i >= 106, u = late ? ease.out(part(q, 2300 + (i - 106) * 70, 600)) : ease.inOut(part(q, 100 + (i % cols) * 18, 1100)); if (u <= 0) continue; const [x, y] = at(i, 0), [sx, sy] = late ? [x, y - 40] : G.boy(i); person(g, lerp(sx, x, u), lerp(sy, y, u), lerp(G.kid, H, u), KID, c, { alpha: late ? u : 1 }); }
    if (st.from !== 4) for (let i = 0; i < 100; i++) person(g, ...girl(i), KID, c); // otherwise they are on their way to Nigeria and Ethiopia
    const gap = smooth(part(q, 3500, 600)); if (gap > 0) { g.save(); g.globalAlpha *= gap; for (let i = 0; i < miss; i++) { const [x, y] = at(100 + i, 1); outline(g, x, y, H, KID); } g.restore(); }
    const [xa, yb] = at(100, 1), [xb] = at(99 + miss, 1), [xl] = at(105, 1), sz = ph ? 14.5 : 17, first = smooth(part(q, 1200, 400)) * (1 - many), by = yb + 9, brace = (x1, k) => { g.save(); g.globalAlpha *= k; g.beginPath(); g.moveTo(xa - p / 2 + 1, by); g.lineTo(xa - p / 2 + 1, by + 6); g.lineTo(x1 + p / 2 - 1, by + 6); g.lineTo(x1 + p / 2 - 1, by); g.strokeStyle = theme.ink; g.lineWidth = 1.8; g.stroke(); g.restore(); };
    brace(xl, first); text(g, '6 more boys than girls', xa - p / 2, by + 26, { size: sz, weight: 700, color: theme.ink, alpha: first }); brace(xb, gap); text(g, `${miss} girls are missing`, xa - p / 2, by + 26, { size: sz, weight: 700, color: theme.ink, alpha: gap });
    cap(g, 'As usual', '106 boys above, 100 girls below', 1 - many); cap(g, 'China, 2004', slim() ? `${n} boys, 100 girls` : `${n} boys above, 100 girls below`, many);
    const late = smooth(part(q, 4300, 700)), lo = co || b.b - 70 < by + 76, yy = b.b - (lo ? 52 : 70); if (!ph && yy > by + 60) { text(g, '45 million', b.x, yy, { size: lo ? 34 : 54, weight: 800, face: 'display', color: theme.ink, alpha: late }); block(g, co ? ['girls missing among the births of 1970 to 2017,', 'by an estimate'] : G.w < 440 ? ['girls missing among the births of 1970', 'to 2017, by an estimate, most of them', 'in China and India'] : ['girls missing among the births of 1970 to 2017, by an estimate,', 'most of them in China and India'], b.x, yy + (lo ? 21 : 28), { size: lo ? 14 : 16, color: theme.ink2, alpha: late }); }
    if (ph) { text(g, fmt.num(sum([2, parts().more, parts().lost]), 2), b.r, b.y + 8, { size: 26, weight: 800, face: 'display', color: theme.ink, align: 'right', alpha: many }); text(g, 'replacement level', b.r, b.y + 26, { size: 13.5, weight: 600, color: theme.ink2, align: 'right', alpha: many }); }
    g.restore();
  }

  // ---------------------------------------------------------------- step 5: which hundred girls have more daughters?
  const DUEL = ['NGA', 'ETH'].map(id => { const N = needs(id, Y), die = shuffled(100, id === 'NGA' ? 3 : 5), dead = Math.round(100 * (1 - N.lt.lx[30])), who = Array.from({ length: 100 }, (_, i) => die.indexOf(i)); return { id, name: C[id].name, asfr: C[id].asfr(Y), ...N, early: dead, girls: who.map(d => (d < dead ? demog.sampleDeathAge(N.lt, (d + 0.5) / 100) : -1)), mothers: who.map((d, i) => (d < dead ? -1 : i)).filter(i => i >= 0), next: Math.round(100 * N.nrr) }; });
  function duelGeo() {
    const ph = ctx.phone, co = ctx.compact, gap = ph ? 14 : co ? 30 : 60, w = (b.w - gap) / 2, tw = ph ? 20 : co ? 34 : 54, top = b.y + (ph ? 66 : co ? 74 : 108), mid = ph ? 48 : co ? 54 : 74, fw = w - tw - (ph ? 12 : 26);
    let p = ph ? 16 : 27; const rows = n => Math.ceil(n / Math.floor(fw / p)); while ((rows(100) + rows(180)) * p * 1.05 + mid > b.b - top - 2) p -= 0.25; const cols = Math.floor(fw / p), left = s => b.x + s * (w + gap), fx = s => left(s) + w - cols * p;
    return { p, cols, tw, mid, top, y2: top + rows(100) * p * 1.05 + mid, H: (p * 0.86) / stature(KID), unit: (b.b - top) / 4.6, left, fx, at: (s, i, y) => [fx(s) + ((i % cols) + 0.5) * p, y + (Math.floor(i / cols) + 1) * p * 1.05] };
  }
  /** the hundred girls of China close up beside Nigeria; a second hundred parts from them and goes on to Ethiopia: [x, feet, height] or null */
  function arrive(s, i, D = duelGeo(), P = pairGeo()) {
    const t = v.move * MS.move, [x, y] = D.at(0, i, D.top); let o = [x, y, D.H]; if (st.from === 4 && t < 1300) { const [ax, ay, h] = P.girl(grid(P.cols).by[grid(D.cols).rank[i]]), u = ease.inOut(part(t, 250 + (i % D.cols) * 6, 580)); o = [lerp(ax, x, u), lerp(ay, y, u), lerp(h, D.H, u)]; }
    if (!s) return o; const e = st.from === 4 ? ease.inOut(part(t, 700 + (D.cols - 1 - (i % D.cols)) * 6, 440)) : 1; return e ? [lerp(o[0], D.at(1, i, D.top)[0], e), ...o.slice(1)] : null;
  }
  function duel(g) {
    if (v.race <= 0.01) return; const ph = ctx.phone, co = ctx.compact, q = v.duel * MS.duel, Q = duelGeo(), { p, cols, tw, mid, top, y2, H, unit } = Q, PG = st.from === 4 ? pairGeo() : null, t = st.from === 4 ? v.move * MS.move : st.from === 5 ? st.left : 1e9;
    g.save(); g.globalAlpha = v.race;
    DUEL.forEach((D, s) => {
      const x = Q.left(s), fx = Q.fx(s), at = (i, y) => Q.at(s, i, y), up = ease.out(part(t, 1000, 500)), here = part(t, 620 + s * 420, 250); let c = 0;
      for (let a = 0; a < 101; a++) if (D.asfr[a] > 0) { const h = D.asfr[a] * up; g.fillStyle = theme.age(a + 0.5); if (up > 0) g.fillRect(x, b.b - (c + h) * unit, tw, Math.max(0.4, h * unit - 0.6)); c += h; }
      text(g, D.name, x, b.y + (ph ? 8 : 16), { size: ph ? 20 : co ? 24 : 32, weight: 800, face: 'display', color: theme.ink, alpha: here }); text(g, ph ? `${fmt.num(D.tfr, 2)} children` : `${fmt.num(D.tfr, 2)} children per woman, 2023`, x, b.y + (ph ? 26 : co ? 34 : 42), { size: ph ? 14 : 16, weight: 600, color: theme.ink2, alpha: part(t, 1050, 300) });
      const sz = ph ? 13.5 : 15, fall = part(q, 200, 700), ink = theme.ink; text(g, '100 newborn girls', fx + p * 0.1, top - 7, { size: sz, weight: 700, color: ink, alpha: part(t, 850 + s * 300, 250) });
      if (st.from !== 5) D.girls.forEach((age, i) => { const o = arrive(s, i, Q, PG); if (!o) return; const [px, py, h] = o; if (t < 1300 && q <= 0) return person(g, px, py, h, KID, theme.age(1)); if (age >= 0) lying(g, px, py, Math.min(H, (p * 0.95) / stature(lerp(KID, age, fall))), lerp(KID, age, fall), theme.age(lerp(1, age, fall)), ease.out(fall), 1 - 0.25 * fall); else { const grow = smooth(part(q, 900, 700)); person(g, px, py, (p * lerp(0.86, 0.95, grow)) / stature(lerp(KID, 30, grow)), lerp(KID, 30, grow), theme.age(lerp(1, 30, grow))); } });
      const ly = y2 - (ph ? 5 : 10); if (q <= 0) { const k = part(t, 1500 + s * 100, 300); text(g, '?', fx + p * 0.1, y2 + (ph ? 40 : 84), { size: ph ? 48 : 96, weight: 800, face: 'display', color: theme.ink3, alpha: k }); text(g, ph ? 'daughters' : 'daughters, at the rates of 2023', fx + p * 0.1, ly, { size: sz, weight: 700, color: theme.ink2, alpha: k }); return; }
      text(g, `${D.early} die before 30`, fx + p * 0.1, y2 - mid + (ph ? 15 : co ? 18 : 21), { size: sz, weight: 600, color: theme.accent, alpha: part(q, 700, 400) });
      for (let j = 0; j < D.next; j++) { const u = ease.inOut(part(q, 1700 + (j % cols) * 30 + Math.floor(j / cols) * 35, 900)); if (u <= 0) continue; const [mx, my] = at(D.mothers[j % D.mothers.length], top), [px, py] = at(j, y2); person(g, lerp(mx, px, u), lerp(my, py, u), H, KID, theme.age(1)); }
      const n = part(q, 3100, 500), tx = text(g, String(D.next), fx + p * 0.1, ly, { size: slim() ? 19 : ph ? 22 : co ? 26 : 34, weight: 800, face: 'display', color: ink, alpha: n, halo: theme.ground }); text(g, 'daughters', fx + p * 0.1 + tx + (slim() ? 4 : 7), ly, { size: slim() ? sz : sz + 1, weight: 700, color: ink, alpha: n, halo: theme.ground });
    }); g.restore();
  }

  // ---------------------------------------------------------------- step 6: four generations, newborn girls to newborn girls
  const FOUR = ['KOR', 'DEU', 'BGD', 'ETH'].map(id => { const N = needs(id, Y); return { id, name: C[id].name, ...N, n: [0, 1, 2, 3].map(k => 100 * N.nrr ** k) }; });
  function loom() {
    const ph = ctx.phone, co = ctx.compact, L = FOUR.filter(f => !ph || f.id !== 'BGD'), D = 13, nw = ph ? 27 : co ? 32 : 44, lab = ph ? 0 : co ? 0 : 118, gap = ph ? 12 : 24, wide = sum(L.map(f => Math.ceil(Math.max(...f.n) / D)));
    const p = (b.w - lab - L.length * nw - (L.length - 1) * gap) / wide, top = b.y + (ph ? 40 : co ? 48 : 70), lap = (b.b - top - D * p) / 3; let x = b.x + lab;
    const cols = L.map(f => { const full = Math.ceil(Math.max(...f.n) / D) * p, cx = x + nw + full / 2; x += nw + full + gap; return { f, full, cx, left: f.n.map(n => cx - (Math.ceil(Math.round(n) / D) * p) / 2) }; });
    return { L, D, p, lab, top, lap, cols, next: nw + gap, at: (c, k, i) => [c.left[k] + (Math.floor(i / D) + 0.5) * p, top + k * lap + ((i % D) + 0.5) * p] };
  }
  /** the first hundred of a country on their way from the pair of countries: people shrink to dots, and whoever had grown up or died is a newborn girl again */
  function descend(g, c, t, D = duelGeo(), M = loom()) { // without g it answers where they are now
    const s = c.f.id === 'ETH' ? 1 : 0, here = [], who = DUEL[s], back = 1 - smooth(part(t, 0, 300)), fall = part(v.duel * MS.duel, 200, 700) * back, grow = smooth(part(v.duel * MS.duel, 900, 700)) * back, to = grid(D.cols).rank, u0 = 250 + M.cols.indexOf(c) * 40;
    for (let i = 0; i < 100; i++) {
      const o = st.start?.[s][i] || D.at(s, i, D.top), age = who.girls[i], lies = age >= 0 && fall > 0, a = age >= 0 ? lerp(KID, age, fall) : lerp(KID, 30, grow), u = ease.inOut(part(t, u0 + (i % D.cols) * 6, 520)), [x, y] = M.at(c, 0, to[i]), size = lerp(D.p * (lies || grow ? 0.95 : 0.86), M.p * 0.84, u), col = theme.age(age >= 0 ? lerp(1, age, fall) : lerp(1, 30, grow));
      if (!g) here[to[i]] = [lerp(o[0], x, u), lerp(o[1] - size / 2, y, u)]; else if (lies && t < 300) lying(g, ...o, Math.min(D.H, (D.p * 0.95) / stature(a)), a, col, ease.out(fall)); else if (size < 7.5 && u > 0.5) dot(g, lerp(o[0], x, u), lerp(o[1] - size / 2, y, u), size / 2, col); else person(g, lerp(o[0], x, u), lerp(o[1], y + size / 2, u), size / stature(a), a, col);
    }
    return here;
  }
  function fabric(g) {
    if (v.rows <= 0.01) return; const ph = ctx.phone, co = ctx.compact, q = v.gen * MS.gen, M = loom(), { L, D, p, lab, top, lap } = M, t = st.from === 5 ? v.move * MS.move : st.from === 6 ? st.left : 1e9, named = part(t, 900, 300), Q = t < 1000 ? duelGeo() : null; g.save(); g.globalAlpha = v.rows;
    if (lab) [['newborn', 'girls'], ['daughters'], ['grand-', 'daughters'], ['great-grand-', 'daughters']].forEach((t, k) => block(g, t, b.x, top + k * lap + (D * p) / 2 + 5 - (t.length - 1) * 9, { size: 16, weight: 600, color: theme.ink2, alpha: k ? part(q, 700 + (k - 1) * 2100, 500) : named }));
    if (!ph) text(g, 'Newborn girls to newborn girls at the rates of 2023, UN estimates', b.x, b.y + (co ? -4 : 8), { size: co ? 14 : 16, color: theme.ink2, alpha: named });
    if (lab) for (let k = 1; k < 4; k++) text(g, 'and sons', b.x, top + k * lap + 1.5 * D * p + 5, { size: 16, weight: 600, color: theme.ink3, alpha: part(q, 1100 + (k - 1) * 2150, 300) * (1 - part(q, 1900 + (k - 1) * 2150, 600)) });
    for (const c of M.cols) {
      const { f, full, cx, left } = c, W = f.n.map(n => (Math.round(n) / D) * p), y = k => top + k * lap;
      const small = f.id !== 'ETH', s = ph ? 14.5 : co ? 15 : 17, nm = wrap(g, f.name, full + M.next - 14, font(s, 700)); block(g, nm, small ? cx - full / 2 - (nm.length > 1 ? 0 : f.id === 'BGD' || !ph ? 14 : 8) : cx, top - (ph ? 12 : 16) - (nm.length - 1) * s * 1.1, { size: s, leading: 1.1, weight: 700, color: theme.ink, align: small ? 'left' : 'center', alpha: named });
      for (let k = 0; k < 4; k++) {
        if (k === 0 && Q) { if (!(st.from === 6 && f === st.lent.f)) descend(g, c, t, Q, M); continue; }
        const n = Math.round(f.n[k]), t0 = 400 + (k - 1) * 2150, at = i => M.at(c, k, i), sons = Math.round(n * f.s);
        if (k) { // threads from mothers to daughters, then the children: girls stay, boys step aside below the row and are not counted on
          const show = ease.inOut(part(q, t0, 1000)), ya = y(k - 1) + D * p + 2, yb = y(k) - 2, m = Math.max(1, Math.min(n, Math.round(Math.max(W[k - 1], W[k]) / (ph ? 3 : 4.2)))); if (show <= 0) continue;
          g.save(); g.beginPath(); g.rect(0, ya, ctx.W, (yb - ya) * show); g.clip(); g.beginPath(); for (let j = 0; j < m; j++) { const e = (j + 0.5) / m, xa = left[k - 1] + e * Math.max(p, W[k - 1]), xb = left[k] + e * Math.max(p, W[k]); g.moveTo(xa, ya); g.bezierCurveTo(xa, lerp(ya, yb, 0.5), xb, lerp(ya, yb, 0.5), xb, yb); }
          const gr = g.createLinearGradient(0, ya, 0, yb); for (let i = 0; i <= 6; i++) gr.addColorStop(i / 6, theme.age(lerp(30, 1, i / 6))); g.strokeStyle = gr; g.lineWidth = ph ? 1 : 1.3; g.globalAlpha *= 0.85; g.stroke(); g.restore();
          const off = part(q, t0 + 1500, 600), dy = Math.max(1, Math.ceil(sons / Math.max(1, Math.ceil(n / D)))) * p;
          if (off < 1) { g.save(); g.globalAlpha *= 0.9 * (1 - off) * part(q, t0 + 700, 300); g.fillStyle = theme.age(1); g.beginPath(); for (let i = 0; i < sons; i++) { const [px, py] = at(i % (n + 1)), u = ease.out(part(q, t0 + 700 + (i % D) * 20, 500)), yy = py + D * p * (0.4 + 0.6 * u) + off * 12; if (yy > y(k) + dy + 14 * p) continue; g.moveTo(px + p * 0.4, yy); g.arc(px, yy, p * 0.4, 0, 6.2832); } g.fill(); g.restore(); }
        }
        const away = st.from === 6 && f === st.lent.f && k < st.lent.rows; // these lie down as the rows of the last step
        g.fillStyle = theme.age(1); g.beginPath(); for (let i = 0; i < n && !away; i++) { const u = k ? ease.out(part(q, t0 + 700 + (i % D) * 20, 500)) : 1; if (u <= 0) continue; const [px, py] = at(i), yy = py - (1 - u) * D * p * 0.6; g.moveTo(px + p * 0.42, yy); g.arc(px, yy, p * 0.42, 0, 6.2832); } g.fill();
        text(g, fmt.int(n), left[k] - 7, y(k) + (Math.min(n, D) * p) / 2 + 6, { size: ph ? 15 : co ? 17 : 22, weight: 800, face: 'display', color: theme.ink, align: 'right', alpha: k ? part(q, t0 + 1400, 400) : named, halo: theme.ground });
      }
    } g.restore();
  }

  // ---------------------------------------------------------------- step 7: the hill in the reader's hand
  const box = ctx.controls('.play'), nice = m => [0.12, 0.19, 0.28, 0.4, 0.6, 0.9, 1.4].find(h => h >= m * 1.02) || 2;
  const shift = ui.range(box, { label: 'Births come later or earlier', min: -5, max: 12, step: 0.5, value: 0, format: s => (Math.abs(s) < 0.01 ? 'as they are' : `${fmt.num(Math.abs(s), s % 1 ? 1 : 0)} year${Math.abs(s) === 1 ? '' : 's'} ${s > 0 ? 'later' : 'earlier'}`), on: s => { st.shift = s; shape(160); } });
  const level = ui.range(box, { label: 'Children per woman', min: 0.5, max: 8, step: 0.01, value: demog.tfr(C[st.id].asfr(Y)), format: x => fmt.num(x, 2), on: x => { st.tfr = x; shape(160); } });
  const who = ui.country(box, { value: st.id, about: 'deaths', on: async id => { await get(id); st.id = id; load(800); } });
  const when = ui.scrub(box, { label: 'Year', min: 1950, max: 2023, value: Y, speed: 8, format: y => String(Math.floor(y + 1e-6)), on: y => { st.y = Math.floor(y + 1e-6); load(when.playing ? 130 : 300); } });
  function load(dur) { st.raw = C[st.id].asfr(st.y); st.lt = women(st.id, st.y); st.shift = 0; st.tfr = demog.tfr(st.raw); shift.set(0); level.set(st.tfr); shape(dur); }
  /** the reader's hill, and what follows from it at the death rates and the sex ratio of the chosen place and year */
  function shape(dur) {
    const a = demog.shiftFertility(st.raw, { tfr: st.tfr, shift: st.shift }); st.N = need(a, st.lt, C[st.id].at('srb', st.y) / 100); st.hit = st.shift >= 9.5;
    if (ctx.step !== LAST) return; rate.to([...a], { dur }); v.to({ hmax: nice(Math.max(...a, ...st.raw)), umax: Math.max(2.4, st.tfr * 1.06, st.N.r * 1.06) }, { dur: Math.max(dur, 260) });
    ctx.describe(`Birth rates by age, ${C[st.id].name} ${st.y}${st.shift ? `, moved by ${st.shift} years` : ''}: ${fmt.num(st.tfr, 2)} children per woman. 100 newborn girls would have ${fmt.int(100 * st.N.nrr)} daughters.`); ctx.invalidate();
  }
  /** the rows of dots on their way out of their column (Germany's, or that of the reader's country if it is among the four) */
  function layDown(g, n, at, size) {
    const t = v.move * MS.move, M = loom(), c = M.cols.find(c => c.f === st.lent.f), k0 = st.lent.rows, mid = st.left < 1000 ? descend(null, c, st.left) : null; g.save(); g.globalAlpha = 1; g.fillStyle = theme.age(1); g.beginPath();
    n.forEach((m, k) => { for (let i = 0; i < m; i++) { if (k >= k0 || i >= Math.round(c.f.n[k])) continue; const u = ease.inOut(part(t, 300 + k * 60 + Math.floor(i / 13) * 10, 500)), [ax, ay] = (!k && mid?.[i]) || M.at(c, k, i), [x, y] = at(k, i), r = lerp(M.p, size, u) * 0.42; g.moveTo(lerp(ax, x, u) + r, lerp(ay, y, u)); g.arc(lerp(ax, x, u), lerp(ay, y, u), r, 0, 6.2832); } });
    if (ctx.phone) g.globalAlpha = 1 - part(t, 950, 250); g.fill(); g.restore();
  }
  function play(g) {
    const lay = st.from === 6 && v.move * MS.move < 1200; if ((v.play <= 0.01 && !lay) || !st.N) return; const ph = ctx.phone, co = ctx.compact, n = [100, 100 * st.N.nrr, 100 * st.N.nrr ** 2].map(Math.round); g.save(); g.globalAlpha = v.play;
    cap(g, `${C[st.id].name}, ${st.y}`, ph ? 'births per 1,000 women, by age' : 'births per 1,000 women of each age, UN estimate');
    const said = n[1] === 100 ? ['Now 100 girls have 100 daughters.'] : st.hit ? [Math.abs(st.tfr - demog.tfr(st.raw)) > 0.02 ? 'The shift adds nothing to the tower.' : `${ph ? 'Nothing. Still' : 'Nothing happens to the tower. Still'} ${fmt.num(st.tfr, 2)}.`, ...(ph ? [] : ['What this hides is the next chapter.'])] : null; if (said) block(g, said, b.x, b.y + (ph ? 46 : co ? 50 : 66), { size: ph ? 15 : co ? 15 : 17, weight: 700, color: theme.accent, halo: theme.ground, haloWidth: 7 });
    if (ph && lay) { g.font = font(15.5, 700); const x = ['', '100 newborn girls → ', `100 newborn girls → ${fmt.int(n[1])} → `].map(s => b.x + g.measureText(s).width); layDown(g, n, (k, i) => [x[k] + (Math.floor(i / 7) + 0.5) * 1.7, b.b - 11 + (i % 7) * 1.7], 1.7); }
    if (ph) { text(g, `100 ${slim() ? '' : 'newborn '}girls → ${fmt.int(n[1])} → ${fmt.int(n[2])}`, b.x, b.b, { size: 15.5, weight: 700, color: theme.ink }); text(g, `line at ${fmt.num(st.N.r, 2)}`, b.r, b.b, { size: 14, weight: 600, color: theme.ink2, align: 'right' }); g.restore(); return; }
    const x0 = b.x + (co ? 128 : 150), w = X(A1) - x0, top = base + (co ? 48 : 66), lap = (b.b - top + 10) / 3, fit = d => Math.min((lap - 14) / d, w / Math.ceil(Math.max(...n) / d)), D = [5, 10, 20].find(d => fit(d) > 3.4) || 20, p = fit(D); if (lay) layDown(g, n, (k, i) => [x0 + (Math.floor(i / D) + 0.5) * p, top + k * lap + ((i % D) + 0.5) * p], p);
    n.forEach((m, k) => { const y = top + k * lap; g.fillStyle = theme.age(1); g.beginPath(); for (let i = lay && k < st.lent.rows ? Math.round(st.lent.f.n[k]) : 0; i < m; i++) { const px = x0 + (Math.floor(i / D) + 0.5) * p, py = y + ((i % D) + 0.5) * p; if (p < 3) g.rect(px - p * 0.42, py - p * 0.42, p * 0.84, p * 0.84); else { g.moveTo(px + p * 0.42, py); g.arc(px, py, p * 0.42, 0, 6.2832); } } g.fill();
      const t = text(g, fmt.int(m), b.x, y + (co ? 20 : 26), { size: co ? 22 : 30, weight: 800, face: 'display', color: theme.ink }); text(g, ['newborn girls', 'daughters', 'granddaughters'][k], b.x, y + (co ? 37 : 46), { size: co ? 14 : 15, weight: 600, color: theme.ink2 }); return t; });
    g.restore();
  }

  // ---------------------------------------------------------------- pointer
  const overHill = p => p.x > X(a0) && p.x < X(A1) && p.y < base + 30 && p.y > b.y + 30; let held = null;
  ctx.onPointer({
    move(p) { const i = ctx.step; if ((i > 1 && i < LAST) || (i === 0 && v.intro < 1)) return ctx.tip.hide(); const a = Math.floor(X.invert(p.x)), on = overHill(p) && rate.v[a] > 5e-5; ctx.cursor(i === LAST && on ? 'grab' : ''); on ? ctx.tip.show(p.x, p.y, `<b>Age ${a}</b><br>${fmt.num(1000 * rate.v[a], rate.v[a] < 0.01 ? 1 : 0)} births per 1,000 women`) : ctx.tip.hide(); },
    leave() { ctx.tip.hide(); ctx.cursor(''); },
    grab(p) { if (ctx.step !== LAST || !overHill(p) || !(rate.v[clamp(Math.floor(X.invert(p.x)), 0, 100)] > 5e-4)) return false; held = { x: p.x, y: p.y, s: st.shift, t: st.tfr }; ctx.tip.hide(); ctx.cursor('grabbing'); return true; },
    drag(p) { const s = clamp(Math.round((held.s + (p.x - held.x) / cw) * 2) / 2, -5, 12), up = held.y - p.y, slack = Math.max(14, 0.35 * Math.abs(p.x - held.x)), t = clamp(held.t * (1 + (Math.abs(up) < slack ? 0 : (up - Math.sign(up) * slack) / 220)), 0.5, 8); st.shift = s; st.tfr = t; shift.set(s); level.set(t); shape(90); },
    drop() { ctx.cursor('grab'); },
  });

  // ---------------------------------------------------------------- the two questions in the text
  const guess = ui.row(ctx.controls('.guess')), answer = id => { st.picked = id; if (!st.asked) reveal(); say(); };
  const btn = Object.fromEntries(['NGA', 'ETH'].map(id => [id, ui.button(guess, { label: C[id].name, kind: 'quiet', on: () => answer(id) })])), told = ctx.$('.answer');
  const reveal = (dur = MS.duel) => { st.asked = true; v.to({ duel: 1 }, { dur, delay: (1 - v.move) * MS.move, ease: 'linear' }); say(); };
  function say() { told.classList.toggle('on', st.asked); ctx.out('verdict', st.picked === 'ETH' ? 'Yes, in Ethiopia.' : 'In Ethiopia.'); ctx.invalidate(); }
  const chips = ui.choice(ctx.controls('.where'), { label: 'Replacement level for', options: [['SWE', 'Sweden, 1751 to 1800'], ['NGA', 'Nigeria'], ['WLD', 'World'], ['DEU', 'Germany']], value: 'SWE', on: id => { cast(id, true); ctx.describe(fills(PLACES[id])); } });
  const fills = P => `${P.name}: 100 women need ${P.all} children, ${P.boys} boys and ${P.girls} girls. ${P.dead > 1 ? `${P.dead} girls lie` : 'One girl lies'} down, 100 fill the places.`;
  function cast(id, run) { st.before = run ? st.place : null; st.place = id; v.set({ crowd: run ? 0 : 1 }); if (run) v.to({ crowd: 1 }, { dur: st.acts ? ACT2 + MS.crowd / 1.3 : MS.crowd, ease: 'linear' }); v.to({ umax: Math.max(2.25, PLACES[id].r * 1.03) }, { dur: 900 }); }

  // ---------------------------------------------------------------- steps
  const start = (key, run) => { v.set({ [key]: run ? 0 : 1 }); if (run) v.to({ [key]: 1 }, { dur: MS[key], ease: 'linear' }); };
  function step(i, prev) {
    const fwd = prev < i, ph = ctx.phone, dur = prev < 0 ? 0 : 700; ctx.tip.hide(); ctx.cursor(''); if (i !== LAST) when.play(false);
    // steps 5 to 7: the hundred girls walk from picture to picture; whatever does not walk with them is gone before the new words come
    const from = fwd && prev === i - 1 && i > 4 && !ctx.still ? prev : null, old = { 4: 'pairs', 5: 'duel', 6: 'gen' }[from], late = i > 4 || prev > 4;
    st.left = st.from != null ? v.move * MS.move : 1e9; st.start = from === 5 && st.left < 1300 ? [0, 1].map(s => DUEL[s].girls.map((_, j) => arrive(s, j) || arrive(0, j))) : from === 6 ? st.start : null;
    if (from === 6) { const f = FOUR.find(f => f.id === st.id && st.y === Y && !(ph && f.id === 'BGD')), seen = [0, 1, 2].filter(k => v.gen * MS.gen >= k * 2150 - 550).length; st.lent = f ? { f, rows: seen } : { f: FOUR[1], rows: 1 }; }
    st.from = from; v.set({ move: from ? 0 : 1 }); if (from) { v.set({ [old]: v[old] }); v.to({ move: 1 }, { dur: MS.move, ease: 'linear' }); }
    if (late && prev >= 0) {
      const now = { hill: i === LAST, tow: i === LAST, need: i === LAST, play: i === LAST, bar: i === 4 && !ph, two: i === 4, race: i === 5, rows: i === 6 }, wait = from === 6 ? { play: 650, hill: 800, tow: 850, need: 1450 } : {};
      for (const [k, on] of Object.entries(now)) if (!on) v.to({ [k]: 0 }, { dur: 250 }); else if (from && from < 6) v.set({ [k]: 1 }); else v.to({ [k]: 1 }, { delay: wait[k] ?? 200, dur: from ? 200 : 350 });
      if (from === 6) { v.set({ base: 0, wide: 0, was: 0 }); v.to({ was: 1 }, { delay: 1500, dur: 300 }); }
    }
    if (i === 0) start('intro', fwd); else v.set({ intro: 1 });
    if (i === 1) start('stack', fwd); else v.to({ stack: +(i > 0) }, { dur: i ? 0 : 500 });
    v.to({ hill: +(i < 2 || i === LAST), was: +(i === 0 || i === LAST), solid: +(i !== 1), wide: +(i === 0), tow: +(i === 1 || i === LAST || (i === 2 && !ph)), bar: +(i > 1 && i < 5 && !ph), need: +(i === LAST), folk: +(i === 2 || i === 3), two: +(i === 4), race: +(i === 5), rows: +(i === 6), play: +(i === LAST), base: +(i !== LAST) }, { dur });
    if (i !== LAST) { rate.to([...now], { dur: prev === LAST ? 500 : 0 }); v.to({ hmax: 0.19 }, { dur }); }
    if (i < 2) v.to({ umax: 2.25 }, { dur });
    st.acts = i === 2; if (i === 2) { cast('DEU', fwd); if (prev < 2) st.before = null; } if (i === 3) { chips.set('SWE'); cast('SWE', fwd); if (prev !== 2) st.before = null; }
    if (i === 4) { start('pairs', fwd); v.to({ umax: 2.4 }, { dur: 900 }); }
    if (i === 5) { st.asked = !fwd; st.picked = null; v.set({ duel: fwd ? 0 : 1 }); say(); }
    if (i === 6) { v.set({ gen: fwd ? 0 : 1 }); if (fwd) v.to({ gen: 1 }, { dur: MS.gen, delay: from ? 700 : 0, ease: 'linear' }); }
    if (i === LAST) load(from ? 0 : dur);
    ctx.describe(['A hill of birth rates by age of mother in Germany in 2023, highest at 31. An outline shows 1964, higher and with its peak at 24.', 'The columns of the hill piled up into a tower 1.44 children high, the total fertility rate.', 'One hundred empty places left by 100 women in Germany. The 70 girls among their 144 children leave 30 empty. It takes 207 children to fill them all: 106 boys, one girl who dies young, and 100 daughters.', fills(PLACES.SWE), 'Boys and girls born in China in 2004, in pairs: 118 boys, 100 girls and the outlines of 11 girls who are missing.', 'Nigeria and Ethiopia: 100 newborn girls each. 22 and 7 of them die before 30. They have 172 and 180 daughters.', 'Rows of newborn girls over four generations. South Korea: 100, 35, 12, 4. Germany: 100, 70, 48, 34. Bangladesh: 100, 101, 103, 104. Ethiopia: 100, 180, 325, 587.'][i] || '');
    if (i === LAST) shape(from ? 0 : dur); if (from === 6) { const full = [...rate.b]; rate.set(rate.b.map(() => 0)); rate.to(full, { delay: 900, dur: 650 }); }
  }
  function frame() {
    const { g, W, H } = ctx; layout(); g.clearRect(0, 0, W, H);
    if (ctx.step === 5 && !st.asked && ctx.stepTime > THINK) reveal(ctx.still ? 0 : MS.duel);
    hill(g); play(g); ruler(g); walker(g); crowd(g); pairs(g); duel(g); fabric(g);
    return ctx.step === 5 && !st.asked;
  }
  ctx.numbers(() => {
    const i = ctx.step, r = PLACES;
    if (i < 2) return { caption: 'Births per 1,000 women in Germany, by age of mother (UN estimates)', head: ['Age', '1964', '2023'], rows: Array.from({ length: 35 }, (_, k) => [15 + k, fmt.num(1000 * then[15 + k], 1), fmt.num(1000 * now[15 + k], 1)]) };
    if (i < 5) return { caption: 'Children per woman needed to replace a generation', head: ['', 'Parents', 'More boys', 'Girls who die young', 'Needed'], rows: ['DEU', 'WLD', 'CHN', 'NGA', 'SWE'].map(k => [r[k].name, 2, fmt.num(r[k].more, 3), fmt.num(r[k].lost, 3), fmt.num(r[k].r, 2)]) };
    if (i < LAST) return { caption: 'Daughters of 100 newborn girls at the rates of 2023, over three generations', head: ['', 'Children per woman', 'Needed', 'Daughters', 'Granddaughters', 'Great-granddaughters'], rows: ['KOR', 'DEU', 'BGD', 'WLD', 'NGA', 'ETH'].map(id => { const N = needs(id, Y); return [C[id].name, fmt.num(N.tfr, 2), fmt.num(N.r, 2), ...[1, 2, 3].map(k => fmt.int(100 * N.nrr ** k))]; }) };
    const a = demog.shiftFertility(st.raw, { tfr: st.tfr, shift: st.shift }); return { caption: `${C[st.id].name}, ${st.y}: births per 1,000 women, by age of mother`, head: ['Age', 'UN estimate', 'Your hill'], rows: Array.from({ length: 45 }, (_, k) => [15 + k, fmt.num(1000 * st.raw[15 + k], 1), fmt.num(1000 * a[15 + k], 1)]) };
  });
  return { step, frame, resize() { st.start = null; layout(); }, you: () => who.set(ctx.home, true) };
}
