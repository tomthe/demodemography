// What we do not know yet. Seven pictures with one idea: what is known is a solid line; it stops; what goes on from there is dotted and has a name.
//   0 answers to "how many people can the Earth support"   1 the peak of the world's population   2 51 countries below 1.5 children
//   3 a thousand people of 110   4 the same with other numbers and another risk   5 one life and ten thousand   6 how we know

import { clamp, lerp, ease, smooth, fmt, linear, log, mixScale, text, block, line, dot, curve, axisX, axisY, callout, font, ageGradient, data, demog } from '../kit/index.js';

// Year and billions of people, read off figure 3 in J. E. Cohen's chapter of 1999 (63 of its 65 answers can be told apart). Leeuwenhoek's 13.4 is exact.
const EARTH = [[1679, 13.4], [1695, 12.5], [1741, 6.6], [1765, 13.5], [1889, 6.2], [1897, 8.4], [1901, 11.1], [1911, 22.5], [1916, 129], [1922, 2.05], [1922, 5.4], [1923, 16], [1923, 12.2], [1924, 6.3], [1934, 6], [1934, 2.7], [1935, 13.5],
  [1939, 13.5], [1944, 2.9], [1945, 5.2], [1945, 8.7], [1946, 10], [1947, 7.5], [1951, 10], [1954, 50], [1956, 7.9], [1957, 28], [1960, 782], [1960, 30.3], [1963, 10.2], [1965, 40], [1965, 30.3], [1967, 989], [1968, 152], [1969, 1], [1970, 1.2],
  [1970, 59.6], [1973, 39], [1973, 97], [1974, 47], [1974, 6.9], [1976, 39], [1978, 971], [1978, 16.9], [1979, 14.1], [1981, 12], [1981, 4.7], [1981, 4], [1983, 32.3], [1983, 7.5], [1984, 6.3], [1986, 285], [1986, 21.5], [1989, 19.1], [1991, 7.8], [1991, 5.6], [1991, 23.5], [1992, 5.6], [1993, 14.2], [1994, 11.1], [1994, 10], [1994, 43], [1994, 3.1]];
const TEAMS = [ // the published peaks; tx, ty: where the label stands (year, billions)
  { year: 2084, bn: 10.29, name: 'United Nations', short: 'UN', tx: 2076, ty: 11.75 }, { year: 2080, bn: 10.13, name: 'IIASA, near Vienna', short: 'IIASA', tx: 2082, ty: 8.55 },
  { year: 2064, bn: 9.73, name: 'IHME, Seattle', short: 'IHME', tx: 2071, ty: 7.55 }, { year: 2056, bn: 9, name: 'Fernández-Villaverde and Norrick', short: 'two economists', few: 'economists, not peer reviewed', about: true, tx: 2050, ty: 6.5 }];
const Q = 0.47, H = -Math.log(1 - Q), RISE = 0.061, CALMENT = 122 + 164 / 365, MOST = 1e5, CROWD = 1000, LAST = 6;
/** the age at death of somebody aged 110 whose luck is e (an exponential number), if the risk grows by the factor exp(b) a year */
const ends = (e, b) => 110 + (b > 1e-5 ? Math.log(1 + (e * b) / H) / b : e / H);
/** the share of groups of n people in which somebody outlives Calment */
const falls = (n, b) => 1 - Math.exp(-n * Math.exp(-(b > 1e-5 ? (H * (Math.exp(b * (CALMENT - 110)) - 1)) / b : H * (CALMENT - 110))));

export default async function (ctx) {
  const { theme, ui } = ctx, NOW = 2026.5; // the middle of the year in the sentences: 8.3 billion people. It stands still while the calendar goes on
  const [world, un, all, places, de] = await Promise.all([data.country('WLD'), data.load('un-intervals'), data.indicators(), data.countries(), data.country('DEU')]);
  const popAt = t => world.at('pop', t - 0.5) / 1e9, today = popAt(NOW); // on an axis of time the middle of 2023 is 2023.5
  const range = (row, t) => { const Y = un.years, y = clamp(t - 0.5, Y[0], 2100); let i = 0; while (i < Y.length - 2 && Y[i + 1] < y) i++; return lerp(un.pop[0][row * Y.length + i], un.pop[0][row * Y.length + i + 1], (y - Y[i]) / (Y[i + 1] - Y[i])) / 1e9; };
  const slope = popAt(NOW + 0.5) - popAt(NOW - 0.5);
  /** from today to a peak: leaves with today's growth and arrives level */
  const toPeak = (year, bn) => { const L = Math.max(year - NOW, 0.01), m = Math.min(slope * L, 3 * Math.max(0, bn - today)); return k => { const a = k * k * (3 - 2 * k), b = k * (1 - k) * (1 - k); return [NOW + L * k, today + (bn - today) * a + m * b]; }; };

  await ctx.pause();
  const LOW = places.filter(c => c.kind !== 'aggregate' && all.at(c.id, 'pop', 2023) > 1e6).map(c => {
    let from = 0; for (let y = 1950; y <= 2023 && !from; y++) if (all.at(c.id, 'tfr', y) < 1.5) from = y;
    return from && { id: c.id, name: c.name, from, n: 2023 - from, tfr: Array.from({ length: 2024 - from }, (_, i) => all.at(c.id, 'tfr', from + i)), med: Array.from({ length: 2024 - from }, (_, i) => all.at(c.id, 'med', from + i)), last: all.at(c.id, 'tfr', 2100) };
  }).filter(Boolean).sort((a, b) => b.n - a.n);

  const v = ctx.values({ earth: 1, peak: 0, zoom: 0, near: 0, teams: 0, low: 0, burst: 0, next: 0, old: 0, a1: 125, b: 0, n: 3, play: 0, life: 0, a0: 110, map: 0, lit: 0, words: 0 });
  const my = { year: 2027, bn: 8.4, moved: false, open: false }, st = { run: -1e9, seed: 14, single: null, before: [], one: -1e9, crowd: null, means: [], many: -1e9, found: {}, hover: null, auto: false };
  let L, R, T, B, W, ph, P, F, M; // edges of the box; scales

  function layout() {
    const b = ctx.box; ph = ctx.phone; [L, R, T, B, W] = [b.x, b.r, b.y, b.b, b.w];
    F = { x: linear([0, 50], [L + (ph ? 26 : 40), L + W * (ph ? 0.66 : 0.72)]), y: linear([0.6, 2.35], [B - (ph ? 34 : 50), T + 8]), end: L + W * (ph ? 0.75 : 0.82), all: L + W * (ph ? 0.86 : 0.915) };
    map();
  }

  // ---------------------------------------------------------------- 0 and 1: the world among the answers, then alone
  /** the two axes melt from one question into the other; `near` leans in on the peaks */
  function aim() {
    const k = v.zoom, x0 = L + (ph ? 34 : 56), x1 = R - (ph ? 4 : 10), y0 = B - (ph ? 24 : 34), y1 = T + (ph ? 10 : 14);
    const from = lerp(lerp(1665, 1950, k), 2000, v.near), to = lerp(2040, 2104, k), lo = lerp(0, 5, v.near), hi = lerp(12.4, 12, v.near), x = linear([from, to], [x0, x1]);
    const y = mixScale(log([0.8, 1500], [y0, y1]), linear([lo, hi], [y0, y1]), k); P = { x, y, x0, x1, y0, y1, lo, hi, from, to };
  }
  const clip = (g, f) => { g.save(); g.beginPath(); g.rect(P.x0 - 1, P.y1 - 12, P.x1 - P.x0 + 14, P.y0 - P.y1 + 13); g.clip(); f(); g.restore(); };
  const people = g => { const a = Math.max(1950, P.from); curve(g, 75, i => { const t = lerp(a, 2023.5, i / 74); return [P.x(t), P.y(popAt(t))]; }, theme.ink, ph ? 3 : 4.5); dots(g, 12, i => { const t = lerp(2023.5, NOW, i / 11); return [P.x(t), P.y(popAt(t))]; }, theme.ink, ph ? 1.4 : 2.2); };
  /** a dotted path with even gaps, whatever its shape */
  function dots(g, n, at, color, r, upTo = 1) {
    g.save(); g.setLineDash([0.01, r * 3.4]); g.lineCap = 'round'; g.lineWidth = r * 2; g.strokeStyle = color; g.beginPath(); for (let i = 0; i < n; i++) { const k = i / (n - 1); if (k > upTo) break; const [x, y] = at(i); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.restore();
  }

  function earth(g) {
    if (v.earth <= 0.01 && v.peak <= 0.01) return;
    const k = v.zoom, a = Math.max(v.earth, v.peak), size = ph ? 13 : 14; g.save(); g.globalAlpha = a;
    const o = { color: theme.ink2, rule: theme.rule, size };
    axisY(g, P.y, P.x0, { ...o, ticks: [1, 10, 100, 1000], format: t => fmt.int(t), grid: P.x1, alpha: smooth(1 - k * 2.5) }); axisX(g, P.x, P.y0, { ...o, ticks: ph ? [1700, 1800, 1900, 2000] : [1700, 1750, 1800, 1850, 1900, 1950, 2000], alpha: smooth(1 - k * 2.5), tick: 4 });
    const late = smooth(k * 2.5 - 1.5); axisY(g, P.y, P.x0, { ...o, ticks: [0, 2, 4, 6, 8, 10, 12].filter(t => t >= P.lo - 0.01 && t <= P.hi), grid: P.x1, alpha: late }); axisX(g, P.x, P.y0, { ...o, ticks: (ph ? [1950, 2000, 2050, 2100] : [1950, 1975, 2000, 2025, 2050, 2075, 2100]).filter(t => t >= P.from - 1), alpha: late, tick: 4 });
    text(g, k > 0.5 ? 'billion people, UN estimates' : 'billion people', P.x0 + (ph ? 4 : 6), P.y1 - (ph ? 4 + 13 * v.near : 8), { size, weight: 600, color: theme.ink2, alpha: 1, halo: theme.ground });
    clip(g, () => {
      const run = ctx.step === 0 && st.arrive ? clamp((ctx.stepTime - 500) / 3200) : 1, until = lerp(1670, 2010, run), fade = v.earth * smooth(1 - k * 1.6);
      if (fade > 0.01) {
        const y = P.y(today), w = smooth((run - 0.8) * 5); line(g, P.x0, y, lerp(P.x0, P.x(NOW), w), y, theme.a('accent', fade * 0.8), 1.5);
        g.globalAlpha = a * fade; EARTH.forEach(([yr, bn], i) => { const p = clamp((until - yr) / 14); if (p > 0) dot(g, P.x(yr + 0.5), P.y(bn), (ph ? 3.6 : 6) * ease.out(p) * (st.hover === i ? 1.5 : 1), i ? theme.a('ink', 0.85) : theme.accent, theme.ground, 1); });
        const name = (yr, bn, tx, ty, lines, al) => callout(g, { x: P.x(yr + 0.5), y: P.y(bn), tx: P.x(tx), ty: P.y(ty), lines, color: theme.ink, halo: theme.ground, size: ph ? 13 : 16, r: 0, align: 'left', alpha: al });
        name(1679, 13.4, 1682, ph ? 55 : 48, ph ? ['1679: as full', 'as Holland, 13.4'] : ['Leeuwenhoek, 1679: 13.4 billion', 'if habitable land were as full as Holland'], smooth(run * 6)); name(1978, 971, ph ? 1800 : 1802, ph ? 330 : 420, ph ? ['1978: a garden', 'city, 1,000'] : ['Marchetti, 1978: a thousand billion', 'in a garden city around the globe'], smooth(run * 6 - 5));
        text(g, ph ? 'in 2026, 8.3 billion' : 'in 2026: 8.3 billion people', P.x(ph ? 1753 : 1775), y + (ph ? 17 : 24), { size: ph ? 13 : 18, weight: 700, color: theme.accent, alpha: w, halo: theme.ground });
      }
      const n = ctx.step === 0 ? smooth(run * 5 - 4) : 1; if (n > 0.01) { g.globalAlpha = a * n; people(g); const who = [ph ? 'people' : 'the world’s people', 'since 1950']; if (fade > 0.01) block(g, P.y(1) - P.y(2.05) < 42 ? [who.join(' ')] : who, P.x(1945), Math.max(P.y(ph ? 1.45 : 1.65), P.y(2.05) + (ph ? 17 : 22)), { size: ph ? 13 : 16, weight: 700, color: theme.ink, align: 'right', alpha: fade, halo: theme.ground, leading: 1.2 }); g.globalAlpha = a; }
    });
    g.restore();
  }

  function peak(g) {
    if (v.peak <= 0.01) return; const size = ph ? 13 : 16, tip = [P.x(NOW), P.y(today)]; g.save(); g.globalAlpha = v.peak;
    if (v.teams > 0) clip(g, () => {
      const far = lerp(NOW, 2100, ease.out(clamp(v.teams * 1.6))), n = 50; g.beginPath(); for (let i = 0; i <= n; i++) { const t = lerp(NOW, far, i / n); g.lineTo(P.x(t), P.y(lerp(today, range(3, t), clamp((t - NOW) / 4)))); } for (let i = n; i >= 0; i--) { const t = lerp(NOW, far, i / n); g.lineTo(P.x(t), P.y(lerp(today, range(0, t), clamp((t - NOW) / 4)))); } g.closePath(); g.fillStyle = theme.a('ink', 0.1); g.fill();
    });
    const said = v.words * smooth((ctx.step === 1 ? ctx.stepTime - 1500 : 1e9) / 500);
    if (said > 0.01) nobody(g, P.x(2032), P.y(ph ? 3.6 : 4.4), said, { size: Math.min(ph ? 30 : 64, (R - P.x(2032)) / 4.25), leading: 1.06 });
    line(g, tip[0], tip[1] + 12, tip[0], P.y0, theme.a('ink', 0.35), 1); text(g, '2026', tip[0] + (ph ? 5 : 8), P.y0 - 8, { size, weight: 600, color: theme.ink2 });
    const grown = TEAMS.map((_, i) => (v.teams > 0 ? clamp(v.teams * 2.4 - 0.3 - i * 0.35) : 0)), path = (way, ...o) => dots(g, 40, j => { const [x, y] = way(j / 39); return [P.x(x), P.y(y)]; }, ...o);
    TEAMS.forEach((t, i) => { if (grown[i] > 0) path(i ? toPeak(t.year + 0.5, t.bn) : k => { const y = lerp(NOW, t.year + 0.5, k); return [y, popAt(y)]; }, theme.ink, ph ? 1.1 : 1.8, ease.inOut(grown[i])); });
    if (my.moved) path(toPeak(my.year + 0.5, my.bn), theme.you, ph ? 1.6 : 2.6); // all ways first: the names stand on them
    TEAMS.forEach((t, i) => {
      const end = smooth(grown[i] * 5 - 4), x = P.x(t.year + 0.5), y = P.y(t.bn); if (end <= 0) return;
      dot(g, x, y, (ph ? 4 : 7) * end, theme.ground, theme.ink, ph ? 1 : 1.5); const tx = ph ? P.x([2062, 2077, 2060, 2036][i]) : Math.min(P.x(t.tx), R - (t.about ? 325 : 180)), ty = P.y(ph ? [11.6, 8.5, 7.5, 6.55][i] : t.ty), up = ty < y; g.save(); g.globalAlpha *= end;
      const y1 = ty + (up ? (ph ? 5 : 26) : -(ph ? 14 : 24)); line(g, x, y + (up ? -1 : 1) * (ph ? 6 : 10), tx + (ph ? 8 : 12), y1, theme.a('ink', 0.5), 1);
      const o = { size: ph ? 13 : 21, weight: 800, face: 'display', color: theme.ink, halo: theme.ground }, at = `${t.about ? 'around ' : ''}${t.year}: ${t.about ? 'about ' : ''}${fmt.num(t.bn, t.about ? 0 : 1)}${ph ? '' : ' billion'}`;
      if (ph) { text(g, t.few || t.short, tx, ty - (up ? 14 : -14), { size: 13, weight: 600, color: theme.ink2, halo: theme.ground }); text(g, at, tx, ty, o); } else { text(g, at, tx, ty, o); text(g, t.name, tx, ty + 19, { size: 15, color: theme.ink2, halo: theme.ground }); if (t.about) text(g, 'not peer reviewed', tx, ty + 37, { size: 15, color: theme.ink2, halo: theme.ground }); }
      g.restore();
    });
    if (v.teams > 0.5) text(g, '95% range of the UN', P.x(2057), Math.max(P.y(10.8), P.y(12) + (ph ? 55 : 72)), { size: ph ? 13 : 14, color: theme.ink2, align: 'right', alpha: smooth(v.teams * 4 - 3), halo: theme.ground });
    const x = P.x(my.year + 0.5), y = P.y(my.bn), r = ph ? 9 : 12; dot(g, x, y, r, theme.you, theme.ground, 2); // the reader's own answer
    // its number steps back when the four answers come: they need the room, and the verdict and the two sliders say it
    if (!my.moved) text(g, 'drag', x + r + 7, y + lerp(-8, 20, v.near), { size, weight: 700, color: theme.you, halo: theme.ground });
    else text(g, `${my.year}: ${fmt.num(my.bn, 1)}${ph ? '' : ' billion'}`, clamp(x, P.x0 + (y > P.y1 + 36 ? 70 : ph ? 206 : 280), P.x1 - (ph ? 40 : 82)), y - r - (ph ? 8 : 12), { size: ph ? 14 : 20, weight: 800, face: 'display', color: theme.you, align: 'center', halo: theme.ground, alpha: smooth(1 - v.near * 2.5) });
    if (v.teams > 0.9 && my.moved) block(g, verdict(), P.x0 + (ph ? 6 : 14), P.y(12) + (ph ? 22 : 34), { width: ph ? 156 : 240, size: ph ? 13 : 16, weight: 600, color: theme.you, alpha: smooth(v.teams * 10 - 9), leading: 1.2, halo: theme.ground });
    g.restore();
  }
  const verdict = () => { const near = [...TEAMS].sort((a, b) => Math.hypot((a.year - my.year) / 20, a.bn - my.bn) - Math.hypot((b.year - my.year) / 20, b.bn - my.bn))[0], t = my.year + 0.5, lo = range(0, t), hi = range(3, t), then = ph ? '' : ` for ${my.year}`; return my.year < NOW + 2 ? 'Nobody here expects it so soon.' : my.bn < lo - 0.05 ? `Below the UN’s range${then}. Closest: ${near.short}.` : my.bn > hi + 0.05 ? `Above the UN’s range${then}.` : `Closest to yours: ${near.short}.`; };
  /** the sentence at which the picture stops */
  const nobody = (g, x, y, alpha, o = {}) => block(g, o.one ? ['Nobody knows.'] : ['Nobody', 'knows.'], x, y, { size: ph ? 30 : 64, weight: 800, face: 'display', color: theme.ink, leading: 1.02, alpha, ...o });

  // ---------------------------------------------------------------- 2: 51 countries from one start
  function births(g) {
    if (v.low <= 0.01) return; const size = ph ? 13 : 14, far = v.burst * 48, o = { color: theme.ink2, rule: theme.rule, size }; g.save(); g.globalAlpha = v.low;
    axisY(g, F.y, F.x(0), { ...o, ticks: [1, 1.5, 2], format: t => fmt.num(t, 1), grid: F.x(50) }); axisX(g, F.x, F.y(0.6), { ...o, ticks: [0, 10, 20, 30, 40], tick: 4 }); text(g, ph ? 'years since fall below 1.5' + (ctx.box.w < 290 ? '' : ', UN') : 'years since births fell below 1.5, UN estimates', F.x(0), F.y(0.6) + (ph ? 34 : 44), { size, weight: 600, color: theme.ink2 });
    text(g, 'children per woman', F.x(0) - (ph ? 24 : 34), F.y(2.35) + 2, { size, weight: 600, color: theme.ink2 });
    const roof = smooth((v.burst - 0.55) * 4), yr = F.y(2.1); line(g, F.x(0), yr, lerp(F.x(0), F.all, roof), yr, theme.ink, 2); text(g, ph ? '2.1 replaces a generation' : '2.1: enough to replace a generation', F.x(0) + 4, yr - (ph ? 7 : 11), { size: ph ? 14 : 18, weight: 700, color: theme.ink, alpha: roof });
    const pick = st.hover; const paths = {}; LOW.forEach((c, i) => { const upTo = Math.min(far, c.n); for (let j = 1; j <= Math.ceil(upTo); j++) { const k = Math.min(1, upTo - j + 1), a = c.med[j] | 0; (paths[a] ||= []).push([F.x(j - 1), F.y(c.tfr[j - 1]), F.x(j - 1 + k), F.y(lerp(c.tfr[j - 1], c.tfr[j], k)), i]); } });
    g.lineCap = 'round'; for (const a in paths) { g.beginPath(); for (const [x, y, x1, y1] of paths[a]) { g.moveTo(x, y); g.lineTo(x1, y1); } g.strokeStyle = theme.age(+a, pick != null ? 0.25 : 0.8); g.lineWidth = ph ? 1.2 : 2; g.stroke(); }
    if (v.next > 0) LOW.forEach((c, i) => { if (pick != null && pick !== i) return; const x0 = F.x(c.n), y0 = F.y(c.tfr[c.n]), y1 = F.y(c.last); dots(g, 24, j => { const k = j / 23; return [lerp(x0, F.end, k), lerp(y0, y1, smooth(k))]; }, theme.age(48, pick === i ? 1 : 0.55), pick === i ? 1.6 : ph ? 0.6 : 0.9, v.next); dot(g, F.end, y1, (ph ? 2 : 3.2) * smooth(v.next * 6 - 5), theme.ground, theme.age(48), 0.8); });
    LOW.forEach((c, i) => { const n = Math.min(far, c.n), j = Math.min(c.n, Math.floor(n)), y = lerp(c.tfr[j], c.tfr[Math.min(c.n, j + 1)], n - j); if (v.burst > 0) dot(g, F.x(n), F.y(y), ph ? 2.4 : 4, theme.age(c.med[c.n], pick != null && pick !== i ? 0.35 : 1), theme.ground, 1); });
    if (v.next > 0) { const a = smooth(v.next * 3 - 2), h = { size: ph ? 13 : 15, weight: 600, color: theme.ink, halo: theme.ground, alpha: a }; const y = F.y(0.6) + (ph ? 19 : 19); text(g, '2100', (F.end + F.all) / 2, y, { ...h, align: 'center' }); text(g, 'projection', (F.end + F.all) / 2, y + (ph ? 15 : 18), { size: h.size, color: theme.ink2, align: 'center', alpha: a });
      block(g, ph ? ['the 51,', 'UN'] : ['these 51,', 'by the UN'], F.end, F.y(1.0), { ...h, align: 'center' }); line(g, F.end, F.y(1.08), F.end, F.y(1.18), theme.a('ink', 0.4 * a), 1);
      [[1.84, 'UN'], [1.59, 'IHME']].forEach(([t, who]) => { dot(g, F.all, F.y(t), (ph ? 4 : 6.5) * a, theme.ground, theme.ink, 1.2); text(g, fmt.num(t, 2), F.all + (ph ? 9 : 14), F.y(t) + 4, { size: ph ? 14 : 20, weight: 800, face: 'display', color: theme.ink, alpha: a }); text(g, who, F.all + (ph ? 9 : 14), F.y(t) + (ph ? 18 : 22), { size: ph ? 13 : 15, color: theme.ink2, alpha: a }); }); text(g, ph ? 'world' : 'the world', F.all, F.y(1.84) - (ph ? 12 : 20), { ...h, align: 'center' }); }
    if (ctx.step === 2 && !ctx.still && v.burst >= 1 && v.next < 0.2) nobody(g, R, F.y(1.05), smooth((ctx.stepTime - 3600) / 400) * (1 - v.next * 5), { align: 'right', size: ph ? 26 : 56 });
    const lab = (i, rest) => {
      const c = LOW[i], x = F.x(c.n), y = F.y(c.tfr[c.n]), size = ph ? 13 : 15, s = `${c.name} ${fmt.num(c.tfr[c.n], 2)}`, over = c.n > 38; g.font = font(size, 700); const w = g.measureText(s).width + 20;
      const back = rest && !over && x - w > 4 && LOW.some(d => d.n > c.n && F.x(d.n) < x + w && Math.abs(F.y(d.tfr[d.n]) - y) < 8); // left of its dot, where on the right the words would hide the dot of another country
      text(g, s, x + (over ? 2 : back ? -8 : 8), y + (over ? -10 : 5), { size, weight: 700, color: theme.ink, halo: theme.ground, align: over ? 'center' : back ? 'right' : 'left', alpha: smooth(v.burst * 5 - 4) });
    };
    if (pick != null) { const c = LOW[pick]; curve(g, c.n + 1, j => [F.x(j), F.y(c.tfr[j])], theme.ink, ph ? 2.4 : 3.5); dot(g, F.x(c.n), F.y(c.tfr[c.n]), ph ? 4 : 6, theme.ink); lab(pick); } else (ph ? ['KOR', 'BGR'] : ['DEU', 'BGR', 'KOR']).forEach(id => { const i = LOW.findIndex(c => c.id === id); if (i >= 0) lab(i, true); });
    g.restore();
  }

  // ---------------------------------------------------------------- 3 and 4: everyone here is 110
  const luck = new Float32Array(MOST), place = new Float32Array(MOST); let field = [];
  function draw(seed) { const r = demog.rng(seed * 7919 + 11); for (let i = 0; i < MOST; i++) { luck[i] = -Math.log(1 - r()); place[i] = r(); } gather(); }
  /** who is drawn: everybody in a small group; of a large one those who live longest, the ground below them is full anyway */
  function gather() { const n = Math.round(10 ** v.target('n')), least = n > 1500 ? Math.log(n / 1300) : -1; field = []; for (let i = 0; i < n; i++) if (luck[i] > least) field.push(i); field.sort((a, b) => luck[a] - luck[b]); st.n = n; }
  const YEARS = [1100, 1000, 850, 700, 600, 500], AT = [900]; for (let i = 0; i < 40; i++) AT.push(AT[i] + (YEARS[i] ?? 430)); // each year of age takes its time, with a rest at every birthday
  function front() { const t = ctx.still || ctx.step > 3 ? 1e9 : ctx.now - st.run; if (t < AT[0]) return 0; if (t >= AT[40]) return 99; let i = 0; while (t >= AT[i + 1]) i++; return i + ease.inOut(clamp((t - AT[i]) / ((AT[i + 1] - AT[i]) * 0.82))); }
  const HUNDRED = Array(100).fill(0); // a hundred equally likely fates of a group
  const record = (i, n) => { const u = (i + 0.5) / 100; return -Math.log(-Math.expm1(Math.log(u) / n)); };

  function limit(g) {
    if (v.old <= 0.01) return; g.save(); g.globalAlpha = v.old;
    const y0 = B - (ph ? 20 : 30), top = T + (ph ? 6 : 10), py = (y0 - top) / (v.a1 - 110), Y = a => y0 - (a - 110) * py, x0 = L + lerp(ph ? 82 : 128, ph ? 40 : 60, v.play), spare = lerp(ph ? 8 : 16, ph ? 74 : 130, v.play), band = Math.min(W * 0.34, W - (x0 - L) - spare - 40), n = st.n, b = v.b, size = ph ? 13 : 15, F0 = front(), a0 = 1;
    const X = (i, T0) => x0 + place[i] * Math.min(band, Math.max(4, R - spare - x0 - (T0 - 110) * py));
    const rows = Math.floor(v.a1 - 110), each = v.play > 0.5 || py < (ph ? 15 : 18) ? (py < 9 || ph ? 5 : 2) : 1; text(g, 'age', L + (ph ? 26 : 34), top + 2, { size, weight: 600, color: theme.ink2, align: 'right' });
    if (v.play < 0.5) text(g, 'alive', L + (ph ? 36 : 50), top + 2, { size, weight: 600, color: theme.ink2, alpha: 1 - v.play * 2 });
    const lives = field.map(i => ends(luck[i], b)), best = field.length ? lives[lives.length - 1] : 110; let alive = 0; const passed = a => { if (n > 1500) return n; let lo = 0, hi = lives.length; while (lo < hi) { const m = (lo + hi) >> 1; lives[m] > a ? (hi = m) : (lo = m + 1); } return lives.length - lo; };
    for (let k = 0; k <= rows; k += each) { const y = Y(110 + k); if (y < top + 14) break; const gone = k > 1 && !passed(109 + k); line(g, L + (ph ? 32 : 42), y, R - (v.play > 0.5 ? 0 : 0), y, theme.rule, 1); text(g, 110 + k, L + (ph ? 26 : 34), y + 5, { size, weight: k % 5 ? 500 : 700, color: theme.ink2, align: 'right' }); if (v.play < 0.5 && F0 >= k && !gone) text(g, fmt.int(k ? passed(110 + k) : n), L + (ph ? 36 : 50), y + 5, { size: ph ? 13 : 16, weight: 700, color: theme.ink, alpha: (1 - v.play * 2) * smooth((F0 - k) * 6 + 0.2), halo: theme.ground }); }
    // the lives, 45 degrees: a year up is a year to the right
    const live = theme.age(100), thick = clamp((band / n) * 0.8, ph ? 0.8 : 1.1, 3.2); g.save(); g.beginPath(); g.rect(L, top - 6, W + 30, y0 - top + 20); g.clip();
    if (n > 1500) { const e = Math.log(n / 1300), a = Math.min(ends(e, b) - 110, F0); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + a * py, y0 - a * py); const wide = Math.min(band, Math.max(4, R - spare - x0 - a * py)); g.lineTo(x0 + wide + a * py, y0 - a * py); g.lineTo(x0 + wide, y0); g.closePath(); g.fillStyle = theme.age(100, 0.75); g.fill(); }
    const last = Math.min(F0, best - 110); g.beginPath(); lives.forEach((d, j) => { const e = Math.min(d - 110, F0), x = X(field[j], d); g.moveTo(x, y0); g.lineTo(x + e * py, y0 - e * py); }); g.strokeStyle = theme.age(100, 0.62); g.lineWidth = thick; g.stroke();
    g.beginPath(); const r = clamp((band / n) * 1.4, ph ? 1.1 : 1.6, 4); lives.forEach((d, j) => { const e = d - 110; if (e > F0) return; const x = X(field[j], d) + e * py, y = y0 - e * py; g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); }); g.fillStyle = live; g.fill();
    if (F0 < best - 110) { const r1 = clamp(r * 1.2, 1.6, 5); g.beginPath(); lives.forEach((d, j) => { if (d - 110 <= F0) return; alive++; const x = X(field[j], d) + F0 * py, y = y0 - F0 * py; g.moveTo(x + r1, y); g.arc(x, y, r1, 0, 6.2832); }); g.fillStyle = theme.ink; g.fill(); }
    const foot = field.length ? X(field[field.length - 1], best) : x0; if (field.length) { const x = foot, few = F0 >= 99 ? 1 : smooth((F0 - (best - 110) + 3) / 3); line(g, x, y0, x + last * py, y0 - last * py, theme.a('ink', few), ph ? 2 : 3.5); if (ctx.step === 4) st.white = { x, y: y0, p: py, best }; if (F0 >= best - 110) dot(g, x + last * py, y0 - last * py, ph ? 4 : 7, live, theme.ink, 1.5); }
    g.restore();
    const yc = Y(CALMENT); const xc = lerp(x0 - (ph ? 10 : 20), L + (ph ? 40 : 60), v.play); line(g, xc, yc, R, yc, theme.ink, 1.5);
    const words = [], say = (lines, x, y, o, al = 1) => lines.forEach((s, i) => { const yy = y + i * o.size * (o.leading || 1), w = text(g, s, x, yy, { color: theme.ink, halo: theme.ground, ...o }); if (w) words.push([o.align === 'right' ? x - w : x, yy - o.size * 0.75, w, o.size * 0.95, al]); });
    say([ph ? 'Calment, 122.4' : 'Jeanne Calment, 122.4'], xc, yc - (ph ? 6 : 9), { size: ph ? 13 : 17, weight: 700 });
    if (v.play < 0.5) { // the count in the empty corner: at the lower right, in low and narrow pictures at the upper left. It goes before the words of the next picture come
      const al = 1 - v.play * 2, t = ctx.step === 3 ? ctx.now - st.run : 1e9, mid = ctx.compact || W < 760 || y0 - top < 500, x = mid ? x0 : R, y = mid ? Y(ph && ctx.H < 360 ? 117.6 : 118.7) : y0 - 86, k = Math.floor(F0), done = F0 >= best - 110, big = { size: ph ? 34 : mid ? 50 : 76, weight: 800, face: 'display', color: theme.ink, align: mid ? 'left' : 'right', alpha: al, halo: theme.ground }, small = { size: ph ? 13 : 17, color: theme.ink, align: mid ? 'left' : 'right', alpha: al, halo: theme.ground, leading: 1.2 };
      if (done) { const sz = ph ? 18 : mid ? Math.min(ctx.compact ? 26 : 40, py * 1.2) : 40, yy = mid ? Math.max(y, yc + 8 + sz * 2.75) : y; say(['Calment’s', 'record', best > CALMENT ? 'falls.' : 'stands.'], x, yy - sz * 2, { ...big, size: sz, leading: 1.05 }, al); if (!mid || foot + y0 - yy > x + (ph ? 114 : 156)) say(mid ? ['The last one', `died at ${Math.floor(best)}.`] : [`The last of these thousand died at ${Math.floor(best)}.`], x, yy + (ph ? 20 : ctx.compact ? 26 : 32), small, al); }
      else { text(g, fmt.int(F0 ? alive : n), x, y, big); block(g, F0 ? ['alive at ' + (110 + k)] : ['people, everyone', 'is 110'], x, y + (ph ? 17 : 30), small); }
    }
    if (v.play > 0.01) { // the records of a hundred groups at the right
      const al = v.play, bin = ph ? 0.6 : 0.5, step = Math.min(bin * py * 1.02, ph ? 5.4 : 12), N = 10 ** v.n, ages = HUNDRED.map((_, i) => ends(record(i, N), b)), slot = a => Math.floor((a - CALMENT) / bin), most = {}, seen = {}; let over = 0; for (const a of ages) most[slot(a)] = (most[slot(a)] || 0) + 1; const wide = Math.min(step, (spare - 14) / Math.max(...Object.values(most))), rr = Math.min(step, wide * 1.35) * 0.44; g.globalAlpha = v.old * al; line(g, R, top, R, y0, theme.rule, 1.5);
      for (const a of ages) { const k = slot(a), s = (seen[k] = (seen[k] || 0) + 1), up = a > CALMENT; over += up; const y = Y(CALMENT + (k + 0.5) * bin); if (y > top) dot(g, R - 6 - rr - (s - 1) * wide, y, rr, up ? theme.ink : live); }
      const late = clamp(al * 2 - 1), low = !ph && y0 - top < 455, few = ph || low, big = ph ? 28 : low ? (y0 - top) * 0.125 : 62, sz = ph ? 13 : low ? 14 : 17, x = L + (ph ? 40 : 60), y = top + (ph ? 34 : low ? big * 0.9 : 76); // low: a frame in which the sentences would reach down to Calment's line
      g.globalAlpha = v.old * late; say([`${over} of 100`], x, y, { size: big, weight: 800, face: 'display' }, late); say(ph ? ['groups break the record'] : ['groups of this size have somebody', 'who outlives Calment'], x, y + (ph ? 17 : low ? 19 : 28), { size: sz, leading: 1.22 }, late);
      const f = st.found; let yy = y + (ph ? 38 : low ? 55 : 88); for (const [k, what] of few ? [['same', 'same risk: about '], ['more', 'rising risk: about ']] : [['same', 'With the same risk it takes about '], ['more', 'With a rising risk it takes about ']]) if (f[k]) { say([`${what}${fmt.int(f[k])}${few ? '' : ' people'}`], x, yy, { size: sz, weight: 700, color: theme.accent }, late); yy += few ? 17 : 25; }
      text(g, ph ? 'each dot: the oldest of a group' : 'each dot: the oldest person of one group of this size', R, y0 + (ph ? 17 : 24), { size: ph ? 13 : 14, color: theme.ink2, align: 'right' });
    } else text(g, 'each line is one person, simulated', x0, y0 + (ph ? 17 : 24), { size: ph ? 13 : 14, color: theme.ink2 });
    if (field.length && F0 >= best - 110) { // the age at the end of the longest line stands left of it; where it would come up against the words, on the right, if there is room
      const y = Y(best), size = ph ? 17 : 28, s = fmt.num(Math.floor(best * 10) / 10, 1), w = size * 2.65, off = ph ? 9 : 16, down = ph ? 5 : 8, near = y > yc ? 14 * smooth((28 + yc - y) / 10) : 0, tip = foot + (best - 110) * py, x = Math.min(R, tip - off - near), yy = y + down + near, o = { size, weight: 800, face: 'display', color: theme.ink, halo: theme.ground };
      const hit = Math.max(0, ...words.map(([a, b, c, d, al]) => (a + c > x - w - 14 && a < x + 4 && b + d > yy - size * 0.75 - 2 && b < yy + 4 ? al : 0)));
      g.globalAlpha = v.old; text(g, s, x, yy, { ...o, align: 'right', alpha: clamp(1 - hit * 2) }); if (hit) text(g, s, tip + off, y > yc ? Math.max(y + down, yc + size * 0.8 + 3) : y + down, { ...o, alpha: hit * clamp((lerp(R + 20, R - spare, v.play) - tip - off - w) / 10) });
    }
    g.restore();
  }

  // ---------------------------------------------------------------- 5: one life, ten thousand lives
  const table = demog.lifeTable(de.mx(2023)), endOf = u => demog.sampleDeathAge(table, u, 40), chance = demog.rng(2023);
  const S = Array.from({ length: 107 }, (_, a) => (a <= 40 ? 1 : demog.lxAt(table, a) / demog.lxAt(table, 40)));
  function one() { if (st.single != null) st.before.unshift(st.single); st.before.length = Math.min(st.before.length, 40); st.single = endOf(chance()); st.one = ctx.still ? -1e9 : ctx.now; ctx.invalidate(); }
  function many() {
    if (st.crowd) st.means.unshift(st.crowd.mean); st.means.length = Math.min(st.means.length, 4); const n = new Float64Array(120), list = []; let s = 0; for (let i = 0; i < 1e4; i++) { const a = endOf(chance()); s += a; n[Math.min(110, Math.floor(a))]++; }
    for (let a = 40; a < 112; a++) for (let j = 0, k = Math.round(n[a] / 10); j < k; j++) list.push([a, j, ((a * 37 + j * 61) % 97) / 97]); st.crowd = { list, mean: s / 1e4, n }; st.many = ctx.still ? -1e9 : ctx.now; ctx.invalidate();
  }
  let busy = false;
  function life(g) {
    if (v.life <= 0.01) return; g.save(); g.globalAlpha = v.life; const size = ph ? 13 : 14, y0 = B - (ph ? 20 : 34), x0 = L + (ph ? 34 : 52), top = T + 8, p1 = Math.min((y0 - top) / 106, (R - x0 - 8) / 104), low = !ph && p1 < 4.3, tight = ph && p1 < 2.7, rim = a => x0 + 2 + (S[a] - S[Math.min(106, a + 1)]) * 1000 * gap; // low: a frame in which only the short words have room beside the line; tight: not even these; rim: the edge of the pile
    // coming from step 4 the view draws back along the longest life: from its last years after 110 to a whole life, of which only the first forty years are certain
    const z = st.z, tz = z && !ctx.still ? ctx.now - z.at : 1e9, on = (at, dur) => smooth((tz - at) / dur), away = z ? ease.inOut(clamp((tz - 250) / 1200)) : 1, p = away < 1 ? z.p * (p1 / z.p) ** away : p1, w = away < 1 && z.p !== p1 ? (z.p - p) / (z.p - p1) : 1, x110 = lerp(z ? z.x : 0, x0 + (ph ? 6 : 14) + 110 * p1, w), y110 = lerp(z ? z.y : 0, y0 - 110 * p1, w), Y = a => y110 - (a - 110) * p, X = a => x110 + (a - 110) * p, rest = v.life * on(1900, 400); if (tz < 2900) busy = true;
    const ink = { size: ph ? 13 : 17, color: theme.ink, halo: theme.ground, leading: 1.2 };
    for (const a of [0, 20, 40, 60, 80, 100]) { if (Y(a) > ctx.H) continue; line(g, x0, Y(a), clamp(X(a), x0, R), Y(a), theme.rule, 1); text(g, a, x0 - 8, Y(a) + 5, { size, color: theme.ink2, align: 'right' }); } text(g, 'age', x0 - 8, Y(106) + 4, { size, weight: 600, color: theme.ink2, align: 'right', alpha: on(1450, 300) });
    const born = Math.floor(NOW) - 40; for (const a of ph ? [0, 40, 80] : [0, 20, 40, 60, 80, 100]) text(g, born + a, X(a), y0 + (ph ? 17 : 22), { size, color: a > 40 ? theme.ink3 : theme.ink2, align: 'center', alpha: on(1450, 300) });
    // the pile at the left, the crowd on its way
    const c = st.crowd, t = (ctx.now - st.many) / 1000, reach = c ? (ctx.still ? 200 : 40 + Math.max(0, t - 0.2) * 19) : 0, half = ph ? 7 : 15, rr = Math.min(p * 0.45, 3.2), gap = p * 0.96;
    g.globalAlpha = rest; if (c) {
      const top1 = Math.min(105, reach); g.beginPath(); for (let a = 40; a <= top1; a += 1) g.lineTo(X(a) - half * S[a | 0] * 0.7, Y(a) - half * S[a | 0] * 0.7); for (let a = Math.floor(top1); a >= 40; a--) g.lineTo(X(a) + half * S[a] * 0.7, Y(a) + half * S[a] * 0.7); g.closePath(); g.fillStyle = ageGradient(g, theme, Y(0), Y(100), 0.5); g.fill();
      for (const [a, j, u] of c.list) { const q = clamp((reach - a - u) / 14); if (q <= 0) { busy = true; continue; } if (q < 1) busy = true; dot(g, lerp(X(a + 0.5), x0 + rr + 2 + j * gap, ease.out(q)), Y(a + 0.5), rr, theme.age(a)); }
    }
    g.globalAlpha = v.life; const o = smooth(c ? 1 : 0.55); curve(g, Math.ceil(66 * clamp((tz - 1900) / 700)), i => { const a = 40 + i; return [rim(a), Y(a + 0.5)]; }, theme.a('ink', o), ph ? 1.3 : 2);
    const flat = p1 < 2.4; block(g, flat ? ['the line: what the rates foretell'] : ph || low ? ['the line: what', 'the rates foretell'] : ['the line: what the death rates', 'foretell for ten thousand'], x0 + (flat ? 22 : (ph ? 49 : 47) * gap), flat ? Y(100) - 6 : Y(94), { ...ink, size: ph ? 13 : low ? 14 : 15, color: theme.ink2, alpha: on(2400, 300) });
    // the one
    const g40 = ageGradient(g, theme, Y(0), Y(100)); line(g, X(0), Y(0), X(40), Y(40), g40, ph ? 4 : 7); const to = st.single, s = to == null ? 40 : ctx.still ? to : Math.min(to, 40 + Math.max(0, ctx.now - st.one) * 0.03), stopped = to != null && s >= to; if (to != null && !stopped) busy = true;
    if (tz < 1900) { // the rest of the long life: a line, then dots, then nothing
      const q = clamp((tz - 1450) / 450), a = lerp(z.best, 40, ease.inOut(q)), solid = v.life * (1 - smooth(q * 3)); g.globalAlpha = solid; const low = tz < 500 ? 110 - 12 * smooth((tz - 220) / 280) : 40; line(g, X(low), Y(low), X(a), Y(a), theme.ink, ph ? 2 : 3.5);
      g.globalAlpha = v.life * 0.7 * smooth(q * 3) * smooth((1 - q) * 4); dots(g, 2, i => [X(lerp(40, a, i)), Y(lerp(40, a, i))], theme.ink, ph ? 1.3 : 2.2); g.globalAlpha = solid; dot(g, X(a), Y(a), ph ? 4 : 7, theme.age(100), theme.ink, 1.5);
    }
    g.globalAlpha = rest;
    for (const a of st.before) dot(g, X(a), Y(a), ph ? 2.5 : 4, theme.age(a), theme.ground, 1);
    if (to != null) dots(g, 60, i => { const a = lerp(40, s, i / 59); return [X(a), Y(a)]; }, theme.ink, ph ? 1.3 : 2.2); g.globalAlpha = v.life; dot(g, X(s), Y(s), (ph ? 5 : 9) * ease.out(clamp((tz - 1700) / 300)), theme.age(s), theme.ink, ph ? 1.2 : 2); g.globalAlpha = rest;
    if (s < 41) text(g, ph ? '40 in 2026' : '40 years old in 2026', X(40) - (ph ? 11 : 20), Y(40) + 6, { ...ink, weight: 700, align: 'right' });
    const x = R, y = Math.min(Y(ph ? 24 : 21), Y(1) - (ph ? 52 : 76)), since = ctx.now - st.one; if (to == null || since < 250) nobody(g, x, Y(8), to == null ? on(2000, 400) : 1 - since / 250, { align: 'right', one: true, size: ph ? 27 : clamp(p1 * 10, 38, 64) }); if (to != null) {
      g.globalAlpha = rest * smooth((since - 200) / 200); text(g, Math.floor(s), x, y, { size: ph ? 44 : 96, weight: 800, face: 'display', color: theme.age(s), align: 'right', halo: theme.ground }); text(g, stopped ? 'one life ends at this age' : 'one life', x, y + (ph ? 18 : 30), { ...ink, align: 'right' });
      if (stopped && st.before.length) text(g, 'before: ' + st.before.slice(0, 5).map(Math.floor).join(', '), x, y + (ph ? 36 : 56), { ...ink, color: theme.ink2, align: 'right' });
    }
    if (c && reach > 105) { const few = ctx.compact || low, z = low ? p1 / 4.3 : 1, size1 = ph ? 24 : 46 * z, yy = tight ? y - 84 : Y(low ? 59 : few ? 57 : 51), at = tight ? R : Math.max(x0 + (few ? 26 : 58), rim(Math.ceil((y0 - yy + size1 * 0.72) / p - 0.5)) + (ph ? 3 : 6)), align = tight ? 'right' : 'left', k = ctx.still ? 1 : smooth((reach - 105) / 8); text(g, fmt.num(c.mean, 1), at, yy, { size: size1, weight: 800, face: 'display', color: theme.ink, halo: theme.ground, alpha: k, align }); block(g, [few || p1 < 6 ? 'average of 10,000' : 'average age, ten thousand lives', ...(st.means.length ? ['before: ' + st.means.slice(0, few ? 2 : 3).map(m => fmt.num(m, 1)).join(', ')] : [])], at, yy + (ph ? 16 : 26 * z), { ...ink, size: ph ? 13 : Math.max(13, 16 * z), alpha: k, align }); const w = text(g, '10 people, simulated', R, Y(1), { size, color: theme.ink2, alpha: k, align: 'right' }); dot(g, R - w - 9, Y(1) - 4, rr, theme.age(80)); if (reach < 114) busy = true; }
    g.restore();
  }

  // ---------------------------------------------------------------- 6: how we know
  const land = { at: null, list: [] }; let shapes = null;
  const Ay = [1.340264, -0.081106, 0.000893, 0.003796], globe = (lon, lat) => { const t = Math.asin((Math.sqrt(3) / 2) * Math.sin((lat * Math.PI) / 180)), t2 = t * t, t6 = t2 * t2 * t2; return [(2 * Math.sqrt(3) * ((lon * Math.PI) / 180) * Math.cos(t)) / (3 * (9 * Ay[3] * t6 * t2 + 7 * Ay[2] * t6 + 3 * Ay[1] * t2 + Ay[0])), t * (Ay[3] * t6 * t2 + Ay[2] * t6 + Ay[1] * t2 + Ay[0])]; }; // Equal Earth projection: areas are true
  data.load('land').then(d => { shapes = d.countries.filter(c => c.id !== 'ATA').map(c => ({ id: c.id, rings: c.rings.map(r => r.map(([a, b]) => globe(a, b))) })); map(); ctx.invalidate(); });
  function map() {
    const s = Math.min(W / 5.42, (B - T - (ph ? 140 : 220)) / 2.4), cx = L + W / 2 - 0.06 * s, cy = T + (B - T) * (ph ? 0.49 : 0.47); land.top = cy - 1.15 * s; land.low = cy + 1.2 * s; land.at = (lon, lat) => { const [x, y] = globe(lon, lat); return [cx + x * s, cy - (y - 0.17) * s]; };
    if (!shapes) return; const by = new Map(places.map(p => [p.id, p]));
    land.list = shapes.map(c => { const path = new Path2D(); let west = 9; for (const r of c.rings) { r.forEach(([x, y], i) => { west = Math.min(west, x); path[i ? 'lineTo' : 'moveTo'](cx + x * s, cy - (y - 0.17) * s); }); path.closePath(); } return { p: by.get(c.id), path, west }; });
  }
  const dim = places.filter(p => p.model && p.kind !== 'aggregate'), dimPeople = dim.reduce((s, p) => s + p.pop, 0);
  ctx.out('dim', fmt.big(dimPeople, 2));
  const TOOLS = [ // where, label place (share of the box; room: px that it and its neighbour need up to the right edge), lines: [desktop], [phone]
    { at: [10, 56], x: 0.31, room: 446, top: true, big: '6 million', lines: ['people in Denmark’s registers,', 'followed day by day'], few: ['in Denmark’s', 'daily registers'] },
    { at: [32, 49], x: 0.65, room: 234, top: true, big: '5.3 million', lines: ['displaced in Ukraine in three weeks,', 'seen through Facebook’s users'], few: ['displaced in Ukraine,', 'seen on Facebook'] },
    { at: [-112, 38], x: 0.02, top: false, big: '13 million', lines: ['people in one family tree,', 'joined from online profiles'], few: ['people in one', 'family tree'] },
    { at: [22, -6], x: 0.39, room: 336, top: false, big: '17,554', lines: ['districts in 99 countries,', 'mapped by child deaths'], few: ['districts mapped', 'by child deaths'] }];
  function knowing(g) {
    if (v.map <= 0.01 || !land.list.length) return; g.save(); g.globalAlpha = v.map; const hot = st.hover;
    for (const c of land.list) { const k = smooth(v.lit * 1.5 - (c.west + 2.7) / 5.4 * 0.5), med = c.p ? all.at(c.p.id, 'med', 2023) : NaN, counted = c.p && !c.p.model; g.fillStyle = !(med > 0) ? theme.a('ink', 0.08) : theme.age(med, counted ? lerp(0.2, 1, k) : 0.2); g.fill(c.path, 'evenodd'); g.strokeStyle = hot === c ? theme.ink : theme.ground; g.lineWidth = hot === c ? 2 : 0.6; g.stroke(c.path); }
    TOOLS.forEach((t, i) => {
      const a = smooth(v.lit * 5 - 2 - i * 0.6); if (a <= 0) return; const [x, y] = land.at(...t.at), phx = [0, 0.55, 0, 0.55][i], tx = L + (ph ? W * phx : Math.min(W * t.x, W - (t.room || 0))), ty = ph ? (t.top ? T + 14 : B - 66) : t.top ? Math.max(T + 26, land.top - 86) : Math.min(B - 68, land.low + 60); g.save(); g.globalAlpha *= a;
      const n = ph ? 2 : 2, low = ty + (ph ? 34 : 50), lx = clamp(x, tx + 10, tx + (ph ? 90 : 150)); line(g, x, y, lx, t.top ? low + 4 : ty - (ph ? 18 : 30), theme.a('ink', 0.7), 1.2); dot(g, x, y, ph ? 3.5 : 5, theme.ink, theme.ground, 1.5);
      text(g, t.big, tx, ty, { size: ph ? 18 : 30, weight: 800, face: 'display', color: theme.ink, halo: theme.ground }); block(g, ph ? t.few : t.lines, tx, ty + (ph ? 16 : 22), { size: ph ? 13 : 15, color: theme.ink, halo: theme.ground, leading: 1.2 }); g.restore();
    });
    if (!ph) { const few = ctx.compact || W < 700, x = L + W * (few ? 0.69 : 0.72), y = Math.min(B - 68, land.low + 60); text(g, fmt.big(dimPeople, 2), x, y, { size: 30, weight: 800, face: 'display', color: theme.accent, alpha: smooth(v.lit * 5 - 4) }); block(g, few ? ['people live where ages at', 'death are modelled (dim)'] : ['people live where ages at', 'death come from a model (dim)'], x, y + 22, { size: 15, color: theme.ink, leading: 1.2, alpha: smooth(v.lit * 5 - 4) }); }
    text(g, 'colour: median age, UN estimates 2023', L, B + (ph ? -2 : B - land.low < 138 ? 2 : -8), { size: ph ? 13 : 14, color: theme.ink2 });
    g.restore();
  }

  // ---------------------------------------------------------------- controls
  const guess = ctx.controls('.guess'), touch = () => { my.moved = true; if (v.target('words')) v.to({ words: 0 }, { dur: 300 }); };
  const year = ui.range(guess, { label: 'Your peak: the year', min: 2027, max: 2100, step: 1, value: my.year, on: x => { my.year = x; touch(); } }), size = ui.range(guess, { label: 'and the size', min: 8.4, max: 12, step: 0.1, value: my.bn, format: x => fmt.num(x, 1) + ' billion', on: x => { my.bn = x; touch(); } });
  const show = ui.button(guess, { label: 'Show the four answers', on: () => { my.open = !my.open; reveal(); } });
  function reveal(dur = 2600) { show.text(my.open ? 'Hide the answers' : 'Show the four answers'); v.to({ near: +my.open }, { dur: dur && 900 }); v.to({ teams: +my.open }, { dur: my.open ? dur : dur && 300, delay: my.open && dur ? 500 : 0, ease: 'linear' }); if (my.open) v.to({ words: 0 }, { dur: 300 }); }
  const roof = () => { const e = field.length ? ends(luck[field[field.length - 1]], 0) : 0; const up = (T - B + (ph ? 26 : 40)) / ((ph ? 100 : 160) - W); return Math.max(125, e + 1.2, 110 + (e - 110) * up); }; // the longest line has to fit into the width, too
  ui.button(ctx.controls('.again'), { label: 'Another thousand', icon: 'again', on: () => { draw(++st.seed); st.run = ctx.now; v.to({ a1: roof() }, { dur: 500 }); } });
  const box = ctx.controls('.play'), settle = () => { const f = falls(10 ** v.target('n'), v.target('b')); if (Math.abs(f - 0.5) < 0.035) st.found[v.target('b') ? 'more' : 'same'] = v.target('b') ? 96000 : 1900; }, round = n => +n.toPrecision(2);
  const crowd = ui.range(box, { label: 'People who reach 110', min: 2, max: 5, step: 0.02, value: 3, format: x => fmt.int(round(10 ** x)), on: x => { v.set({ n: x }); gather(); settle(); } });
  ui.choice(box, { label: 'The risk after 110', options: [['same', 'stays the same'], ['more', 'keeps rising']], value: 'same', on: x => { v.to({ b: x === 'more' ? RISE : 0 }, { dur: 1100 }); settle(); } });
  const row = ui.row(ctx.controls('.lives')); ui.button(row, { label: 'One life', icon: 'play', on: () => { st.auto = false; one(); } }); ui.button(row, { label: 'Ten thousand', kind: 'accent', icon: 'play', on: many });

  // ---------------------------------------------------------------- pointer
  const atPeak = p => ctx.step === 1 && P && Math.hypot(p.x - P.x(my.year + 0.5), p.y - P.y(my.bn)) < 34;
  function read(p) {
    let hit = null, say = ''; const s = ctx.step;
    if (s === 0 && P) { let d = 14; EARTH.forEach(([y, b], i) => { const e = Math.hypot(P.x(y + 0.5) - p.x, P.y(b) - p.y); if (e < d) { d = e; hit = i; } }); if (hit != null) say = `<b>${EARTH[hit][0]}</b><br>${hit ? 'about ' : ''}${fmt.int(EARTH[hit][1]) === String(EARTH[hit][1]) || EARTH[hit][1] >= 20 ? fmt.int(EARTH[hit][1]) : fmt.num(EARTH[hit][1], 1)} billion`; }
    if (s === 2) { let d = 16; LOW.forEach((c, i) => { const j = clamp(Math.round(F.x.invert(p.x)), 0, c.n), e = Math.hypot(F.x(j) - p.x, (F.y(c.tfr[j]) - p.y)); if (e < d) { d = e; hit = i; say = `<b>${c.name}, ${c.from + j}</b><br>${fmt.num(c.tfr[j], 2)} children per woman`; } }); }
    if (s === LAST) { const c = land.list.find(c => ctx.g.isPointInPath(c.path, p.x * ctx.dpr, p.y * ctx.dpr, 'evenodd')); if (c?.p) { hit = c; say = `<b>${c.p.name}</b><br>median age ${fmt.num(all.at(c.p.id, 'med', 2023), 0)}<br>${c.p.model ? 'ages at death from a model' : 'ages at death from counts'}`; } }
    st.hover = hit; say ? ctx.tip.show(p.x, p.y, say) : ctx.tip.hide(); ctx.cursor(atPeak(p) ? 'grab' : '');
  }
  ctx.onPointer({ move: read, tap: read, leave: () => { st.hover = null; ctx.tip.hide(); }, grab: p => atPeak(p), drag: p => { my.year = clamp(Math.round(P.x.invert(p.x) - 0.5), 2027, 2100); my.bn = clamp(Math.round(P.y.invert ? P.y.invert(p.y) * 10 : lerp(P.lo, P.hi, (P.y0 - p.y) / (P.y0 - P.y1)) * 10) / 10, 8.4, 12); year.set(my.year); size.set(my.bn); touch(); } });

  // ---------------------------------------------------------------- steps
  const SAY = ['Sixty-three published answers since 1679 to the question how many people the Earth can support, on a logarithmic axis, from about one to about a thousand billion. In 2026 there are 8.3 billion people.', 'World population from 1950 to 2026, a solid line that stops at 8.3 billion. The reader sets a peak; four teams have it in 2084, 2080, 2064 and around 2056.', 'Births per woman in 51 countries of over a million people from the year they fell below 1.5. None has been above 2.1 since. Dotted lines lead to the UN’s projection for 2100, between 1.2 and 1.7.', 'A thousand simulated people aged 110. About half die every year, and one line gets far beyond the rest.', 'The same with another number of people or a rising risk. A hundred dots show the highest age reached in groups of that size, against Jeanne Calment’s 122.', 'One life line to the age of 40 and a possible end. Beside it the ages at death of ten thousand such lives, a pile with the same shape every time.', 'World map in the colours of median age. In 119 places, drawn dim, the UN takes ages at death from a model.'];
  function step(i, prev) {
    const near = prev >= 0 && Math.abs(i - prev) === 1, d = near ? 800 : 0, fresh = i > prev && !ctx.still, on = (...k) => +k.includes(i); st.hover = null; st.arrive = fresh; ctx.tip.hide(); ctx.cursor(''); ctx.describe(SAY[i]);
    v.to({ earth: on(0), zoom: +(i > 0) }, { dur: i < 2 && near ? 1500 : d }); for (const [k, there] of [['peak', on(1)], ['old', on(3, 4)], ['life', on(5)], ['map', on(6)]]) v.to({ [k]: there }, { dur: d && (there ? (i === 1 ? 900 : 650) : 320), delay: d && there && i > 2 ? 280 : 0 }); // the old picture goes before the new one comes
    v.to({ low: on(2) }, { dur: d && (i === 2 ? 500 : 320) });
    v.to({ words: +(i === 1 && !my.open && !my.moved) }, { dur: d }); if (i === 1) reveal(0); else v.to({ near: 0, teams: 0 }, { dur: d && 400 });
    if (i === 2) { st.fly = near && fresh && P ? [P.x(NOW), P.y(today)] : null; if (fresh) { // the tip of the world’s line becomes the start of the 51
      v.set({ burst: 0, next: 0 }); v.to({ burst: 1 }, { dur: 3000, delay: near ? 500 : 0, ease: 'linear' }); v.to({ next: 1 }, { dur: 1500, delay: near ? 4600 : 4000, ease: 'linear' }); } else v.set({ burst: 1, next: 1 }); }
    if (i === 3) { v.to({ n: 3, b: 0, a1: roof() }, { dur: d }); gather(); st.run = fresh ? ctx.now + 300 : -1e9; }
    if (i === 4) { const same = box.querySelector('input[type=radio]')?.checked; v.to({ n: crowd.value, b: same === false ? RISE : 0, a1: ph ? 138 : 134 }, { dur: near && prev < 4 ? 1300 : 0 }); gather(); }
    if (i === 3 && prev < 3) v.set({ play: 0 }); if (i === 3 || i === 4) v.to({ play: on(4) }, { dur: near && prev < 5 ? 1100 : 0 });
    if (i === 5 && (st.z = near && fresh && st.white ? { ...st.white, at: ctx.now } : null)) v.set({ life: 1 });
    if (i === 5 && st.single == null) { st.auto = fresh; if (!fresh) { one(); many(); st.one = st.many = -1e9; } }
    if (i === LAST) { if (fresh) { v.set({ lit: 0 }); v.to({ lit: 1 }, { dur: 3600, delay: near ? 300 : 0, ease: 'linear' }); } else v.set({ lit: 1 }); }
  }
  function frame() {
    const g = ctx.g, s = ctx.step; g.clearRect(0, 0, ctx.W, ctx.H); busy = false; aim();
    if (st.auto && s === 5 && ctx.stepTime > (st.z ? 4400 : 2600)) { st.auto = false; one(); }
    earth(g); peak(g); births(g); if (s === 2 && st.fly && ctx.stepTime < 620 && !ctx.still) { const k = ease.inOut(ctx.stepTime / 620); dot(g, lerp(st.fly[0], F.x(0), k), lerp(st.fly[1], F.y(1.45), k), ph ? 6 : 10, theme.ink); } limit(g); life(g); knowing(g);
    return (s === 0 && st.arrive && ctx.stepTime < 3900) || (s === 1 && ctx.stepTime < 2100) || (s === 2 && ctx.stepTime < 6500) || (s === 3 && ctx.now - st.run < AT[Math.min(40, Math.ceil(roof() - 110) + 1)] + 400 && !ctx.still) || (s === 5 && (busy || st.auto));
  }
  ctx.numbers(() => {
    const i = ctx.step, one1 = x => fmt.num(x, 1), two = x => fmt.num(x, 2);
    if (i === 0) return { caption: 'Published answers to the question how many people the Earth can support, read off a figure by J. E. Cohen (1999)', head: ['Year', 'Billion people, about'], rows: EARTH.map(([y, b]) => [y, b]) };
    if (i === 1) return { caption: 'The peak of the world’s population, in billions', head: ['Who', 'Year', 'Size'], rows: [...TEAMS.map(t => [t.name, t.year, two(t.bn)]), ...(my.moved ? [['Your answer', my.year, one1(my.bn)]] : [])] };
    if (i === 2) return { caption: 'Children per woman in the 51 countries that fell below 1.5, UN estimates to 2023 and medium projection for 2100', head: ['Country', 'Below 1.5 in', 'Highest since', '2023', '2100'], rows: LOW.map(c => [c.name, c.from, two(Math.max(...c.tfr)), two(c.tfr[c.n]), two(c.last)]) };
    if (i === 3 || i === 4) return { caption: 'In how many of 100 groups somebody outlives Jeanne Calment, and the age that the oldest passes in half of the groups', head: ['People who reach 110', 'Same risk', 'Oldest', 'Rising risk', 'Oldest'], rows: [100, 1000, 1900, 1e4, 96000, 1e5].map(n => [fmt.int(n), fmt.num(100 * falls(n, 0), 0), one1(ends(-Math.log(-Math.expm1(Math.log(0.5) / n)), 0)), fmt.num(100 * falls(n, RISE), 0), one1(ends(-Math.log(-Math.expm1(Math.log(0.5) / n)), RISE))]) };
    if (i === 5) return { caption: 'Of 10,000 people aged 40, how many die at which age, by Germany’s death rates of 2023 and in the last simulated crowd', head: ['Age', 'By the rates', 'Simulated'], rows: [40, 50, 60, 70, 80, 90].map(a => { let s = 0, m = 0; for (let k = a; k < (a === 90 ? 120 : a + 10); k++) { s += st.crowd?.n[k] || 0; } m = demog.lxAt(table, a) - (a === 90 ? 0 : demog.lxAt(table, a + 10)); return [a === 90 ? '90 and over' : `${a} to ${a + 9}`, fmt.int((1e4 * m) / demog.lxAt(table, 40)), st.crowd ? fmt.int(s) : 'not yet drawn']; }) };
    return { caption: 'The largest places where the UN takes ages at death from a model, millions of people in 2026', head: ['Place', 'People'], rows: [...dim].sort((a, b) => b.pop - a.pop).slice(0, 20).map(p => [p.name, one1(p.pop / 1e6)]) };
  });
  draw(st.seed); layout();
  return { step, frame, resize: layout };
}
