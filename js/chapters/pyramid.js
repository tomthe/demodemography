// Chapter 5: the population pyramid. Up to three pyramids share the stage; each is two animated arrays of bar lengths.
// A bar is a birth cohort, not an age group: k = 0 are the people born this year, k = 1 those born last year, and so on. While time runs, the bars travel upwards.
// Time t is exact: 2026 is 1 January 2026, 2026.5 the middle of the year.

import { clamp, lerp, ease, smooth, sum, linear, fmt, font, text, line, callout, data, TODAY } from '../kit/index.js';

const NOW = 2026, PER_DOT = 20000, N = 101, GUT = 9, NONE = new Float64Array(N); // NOW is the year in the sentences and in the descriptions, so it stands still while the calendar goes on
const BORN = Math.max(NOW, Math.floor(TODAY)); // the last birth year there is so far; whoever comes later is not born yet

// Cohorts that carry a story, by country: birth years, what happened, which side to write on, and when to show it.
const MARKS = { // t: label, s: short label for phones
  DEU: [
    { b: [1915, 1918], t: ['Not born during the', 'First World War'], s: ['First', 'World War'], side: 1 },
    { b: [1931, 1933], t: ['Not born in the', 'Great Depression'], s: ['Great', 'Depression'], side: 1 },
    { b: [1945, 1946], t: ['Not born at the', 'end of the war'], s: ['1945'], side: 1 },
    { b: [1909, 1927], t: ['Men killed in the', 'Second World War'], s: ['Killed in', 'the war'], side: -1, to: 1996 },
    { b: [1964, 1964], t: ['1964, the largest', 'cohort of the boom'], s: ['Boom,', '1964'], side: 1, from: 1965, out: 0.9 }, // out: how far its bar ever reaches; where the long label has no room beside that, the short one stands
    { b: [1975, 1975], t: ['1975: births are', 'down by 42%'], s: ['1975'], side: -1, from: 1976 },
    { b: [1991, 1995], t: ['Births fall in the', 'east after 1990'], s: ['The east', 'after 1990'], side: 1, from: 1994 },
  ],
  JPN: [{ b: [1966, 1966], t: ['Born in 1966, the', 'year of the Fire Horse'], s: ['1966'], side: 1 }, { b: [1947, 1949], t: ['Post-war boom,', '1947 to 1949'], s: ['Baby', 'boom'], side: 1 }],
  CHN: [{ b: [1959, 1961], t: ['The famine of', '1959 to 1961'], s: ['Famine,', '1959 to 61'], side: 1, at: [72, 73] }],
  // the three shapes: these come one after the other (seq), in the order of the text; `at` is the age at which the words stand, `over` puts them above the bracket
  NER: [{ b: [1996, 2025], t: ['under 30:', 'three of', 'four people'], s: ['under 30:', '3 of 4'], side: 1, seq: 0, over: true, at: [62, 84] }],
  ITA: [{ b: [1968, 1968], t: ['2.5 people', 'aged 57'], s: ['2.5', 'at 57'], side: 1, seq: 1, at: [68, 70] }, { b: [2025, 2025], t: ['for every', 'baby'], s: ['per', 'baby'], side: 1, seq: 1, at: [5, 5] }],
  QAT: [{ b: [1976, 2000], t: ['25 to 49:', 'three men for', 'every woman'], s: ['25 to 49:', '3 men per', 'woman'], side: 1, seq: 2, over: true, at: [60, 60] }],
  ROU: [{ b: [1967, 1967], t: ['Born in 1967,', 'after the ban'], s: ['1967, after', 'the ban'], side: 1, from: 1968 }, { b: [1966, 1966], t: ['Born in 1966'], s: ['1966'], side: -1, from: 1968, up: 5 }], // up: px, off the longer bars below
};
/** Romania: the years pass slowly while the law enters the picture, stand still, and then run on to 2026 */
const law = q => (q < 0.32 ? lerp(1966, 1970, q / 0.32) : q < 0.45 ? 1970 : lerp(1970, NOW, (q - 0.45) / 0.55));
const UNBORN = { b: [BORN + 1, 2100], t: ['Not born yet'], s: ['Not', 'born yet'], side: 1, from: BORN + 1.5 };

export default async function (ctx) {
  const { theme, ui } = ctx;
  const C = {}; const get = async id => (C[id] ||= await data.country(id));
  await Promise.all(['DEU', 'NER', 'ITA', 'QAT', 'JPN', 'CHN', 'ROU', ctx.home].map(get));

  // three slots; x and w are fractions of the box
  const S = [0, 1, 2].map(i => ({ f: ctx.series(N), m: ctx.series(N), id: null, t: NOW, v: ctx.values({ x: i, w: 1, a: 0, solo: 1, room: 0 }) }));
  const v = ctx.values({ year: NOW, law: 1, dots: 0, marks: 0, you: 0, head: 0, axis: 0, s0: 0, s1: 0, s2: 0 });
  const ghost = ctx.$('.year');
  const st = { id: ctx.home, vs: '', abs: false, year: NOW };
  const setYear = t => { const y = String(Math.floor(t + 1e-6)); if (ghost.textContent !== y) ghost.textContent = y; };

  /** people by birth cohort at time t, newest first */
  const count = (id, t) => ({ f: C[id].cohorts(t - 0.5, 'f').n, m: C[id].cohorts(t - 0.5, 'm').n });
  const share = (id, t) => { const p = count(id, t), all = sum(p.f) + sum(p.m); return { f: p.f.map(x => x / all), m: p.m.map(x => x / all) }; };
  const maxes = {};
  /** longest bar a place ever has, as persons or as a share, so that a fixed scale shows change */
  const longest = (id, how, y0 = 1950, y1 = 2100) => (maxes[id + how.name + y0 + y1] ||= (() => { let mx = 0; for (let y = y0; y <= y1; y += 5) { const p = how(id, y); for (const s of ['f', 'm']) for (const x of p[s]) if (x > mx) mx = x; } return mx * 1.03; })());

  /** give slot i a place and a time; bars are lengths between 0 and 1 of the half width */
  function fill(i, id, t, { abs = true, max, dur = 900, delay = 0 } = {}) {
    const s = S[i], p = (abs ? count : share)(id, t), k = 1 / (max || longest(id, count));
    Object.assign(s, { id, t, abs, unit: 1 / k });
    const o = { dur, delay, stagger: a => (dur ? a * 2.2 : 0) }; dur ? (s.f.to(p.f.map(x => x * k), o), s.m.to(p.m.map(x => x * k), o)) : (s.f.set(p.f.map(x => x * k)), s.m.set(p.m.map(x => x * k)));
  }
  const alone = (dur = 900) => S.forEach((s, i) => s.v.to(i ? { a: 0 } : { x: 0, w: 1, a: 1, solo: 1, room: 0 }, { dur }));
  /** several countries side by side. One percent has the same length everywhere, so a country with a longer longest bar gets a wider slot;
   *  room[i] is empty space in px to the right of a pyramid, for its labels; at the left stands the age axis they share. A new shape opens where it stands.
   *  The name below a shape stays with it: when the next step makes another country of it, the name fades first */
  function sideBySide(ids, room = [], dur = 900) {
    const m = ids.map(id => { const p = share(id, NOW); return Math.max(...p.f, ...p.m); }), left = ctx.compact ? 22 : 32, air = (GUT + 5) * 2 * ids.length + sum(room) + left, k = (ctx.box.w - air) / (2 * sum(m)); let x = left / ctx.box.w;
    S.forEach((s, i) => { if (i >= ids.length) return s.v.to({ a: 0 }, { dur }); const r = room[i] || 0, w = (2 * (m[i] * k + GUT + 5) + r) / ctx.box.w; const fresh = i && s.v.a < 0.02 && dur; if (fresh) { s.v.set({ x, w, solo: 0, room: r }); s.f.set(NONE); s.m.set(NONE); } s.name = C[ids[i]].name; fill(i, ids[i], NOW, { abs: false, max: m[i], dur, delay: fresh ? 460 : 0 }); s.v.to({ x, w, a: 1, solo: 0, room: r }, fresh ? { dur: 300, delay: 460 } : { dur }); x += w; });
  }

  // ---------------------------------------------------------------- geometry
  let Y, row, dots = null, hover = null, at = null; // at: where the pointer rests
  const geo = s => { const b = ctx.box, w = s.v.w * b.w - s.v.room, x = b.x + s.v.x * b.w, k = s.v.solo, gut = lerp(GUT, ctx.compact ? 17 : 22, k), pad = lerp(5, ctx.phone ? 4 + 50 * v.marks : ctx.compact ? 70 : 96, k); return { cx: x + w / 2, half: Math.max(1, w / 2 - gut - pad), gut, x, w }; };
  /** the age axis; it moves down a little when numbers stand above the picture */
  function layout() { const b = ctx.box, top = b.y + (ctx.compact ? 26 : 30) + v.head * (ctx.phone ? 40 : ctx.compact ? 44 : 62), base = b.b - (ctx.compact ? 40 : 48); row = (base - top) / N; Y = a => base - a * row; }
  /** exact ages of cohort k at time t: from lo to hi */
  const lo = (k, t) => Math.max(0, k - 1 + (t % 1)), hi = (k, t) => k + (t % 1), born = (k, t) => Math.floor(t) - k;

  // ---------------------------------------------------------------- drawing
  function pyramid(g, s) {
    if (s.v.a <= 0.01 || !s.id) return; const { cx, half, gut } = geo(s), t = s.t, gap = row > 4.5 ? 1 : row > 3 ? 0.5 : 0, me = youIn(s);
    g.save(); g.globalAlpha = s.v.a * (1 - v.dots); g.lineCap = 'round';
    for (let k = 0; k < N; k++) {
      const y0 = Y(lo(k, t)), y1 = Y(hi(k, t)), h = y0 - y1 - gap; if (h <= 0.2) continue; const c = theme.age((lo(k, t) + hi(k, t)) / 2);
      if (born(k, t) <= BORN) { g.fillStyle = c; g.fillRect(cx - gut, y1, -s.m.v[k] * half, h); g.fillRect(cx + gut, y1, s.f.v[k] * half, h); continue; }
      const w = Math.max(1.4, h - 0.6), y = y1 + h / 2; g.strokeStyle = c; g.lineWidth = w; g.setLineDash([0.01, w * 1.5]); g.beginPath();
      for (const [d, len] of [[-1, s.m.v[k] * half], [1, s.f.v[k] * half]]) if (len > w * 0.6) { g.moveTo(cx + d * (gut + w / 2), y); g.lineTo(cx + d * (gut + Math.max(w / 2 + 0.1, len - w / 2)), y); }
      g.stroke();
    }
    g.setLineDash([]);
    if (me != null) {
      const y1 = Y(hi(me, t)), h = Y(lo(me, t)) - y1; g.globalAlpha = v.you * s.v.a; g.fillStyle = theme.you; g.fillRect(cx - gut, y1 - 1, -s.m.v[me] * half - 5, h + 1); g.fillRect(cx + gut, y1 - 1, s.f.v[me] * half + 5, h + 1);
    }
    if (hover?.s === s && !v.dots) { const k = hover.k, y1 = Y(hi(k, t)), h = Y(lo(k, t)) - y1; g.globalAlpha = 1; g.strokeStyle = theme.ink; g.lineWidth = 2; g.strokeRect(cx - gut - s.m.v[k] * half - 1, y1 - 1, s.m.v[k] * half + 2, h + 1); g.strokeRect(cx + gut - 1, y1 - 1, s.f.v[k] * half + 2, h + 1); }
    g.restore();
  }
  /** the reader's words at the end of their bar: on the men's side if the women's side has other words, the name of a second country (p) or, close to a child's bar, those for the layers not born yet */
  function reader(g, p) {
    const s = S[0], k = youIn(s); if (k == null || !s.id) return; const { cx, half, gut } = geo(s), t = s.t, side = p || (BORN + 1 - born(k, t)) * row < 48 ? -1 : 1, size = ctx.phone ? 15 : 17, str = `You, born ${born(k, t)}`, near = Math.ceil(9 / row);
    let len = side > 0 ? s.f.v[k] : 0; if (side < 0) for (let j = Math.max(0, k - near); j <= Math.min(N - 1, k + near); j++) len = Math.max(len, s.m.v[j], p ? p.m[j] / s.unit : 0);
    g.save(); g.globalAlpha = v.you * s.v.a; g.font = font(size, 700); const w = g.measureText(str).width, x = cx + side * (gut + len * half + 12);
    text(g, str, side > 0 ? Math.min(x, ctx.W - (ctx.compact ? 18 : 34) - w) : Math.max(x - w, ctx.box.x - 11), (Y(lo(k, t)) + Y(hi(k, t))) / 2 + 5, { size, weight: 700, color: theme.you, halo: theme.ground, haloWidth: 6 }); g.restore();
  }
  const youIn = s => { const p = ctx.you.get(); if (!p || v.you < 0.02 || s !== S[0]) return null; const k = Math.floor(s.t) - p.born; return k >= (s.t % 1 ? 0 : 1) && k < 100 ? k : null; };

  function frameOf(g, s, k) { // names, ages, scale
    if (s.v.a <= 0.01 || !s.id) return; const { cx, half, gut } = geo(s), solo = s.v.solo > 0.5; g.save(); g.globalAlpha = s.v.a * k * (solo ? s.v.solo * 2 - 1 : clamp(1 - 3 * S[0].v.solo));
    if (solo) {
      for (let a = 0; a <= 100; a += row > 1.5 ? 10 : 20) text(g, String(a), cx, Y(a) + 5, { size: ctx.compact ? 13 : 14, color: theme.ink2, align: 'center' });
      const size = ctx.compact ? 16 : 18; text(g, 'Men', cx - gut, Y(103) - 2, { size, weight: 700, color: theme.ink, align: 'right' }); text(g, 'Women', cx + gut, Y(103) - 2, { size, weight: 700, color: theme.ink });
      const m = s.unit, sc = linear([0, m], [0, half]), tk = sc.ticks(ctx.compact ? 2 : 3).filter(t => t > 0), f = s.abs ? t => fmt.short(t) : t => fmt.pct(t, 1); g.font = font(14); const each = tk.length > 1 && sc(tk[0]) < g.measureText(f(tk[1])).width + 5 ? 2 : 1; // two numbers that would touch: the outer one stays
      for (const [i, t] of [0, ...tk].entries()) for (const d of [-1, 1]) { const x = cx + d * (gut + sc(t)); line(g, x, Y(0) + 3, x, Y(0) + 8, theme.ink3, 1.5); if (t && (tk.length - i) % each === 0) text(g, f(t), x, Y(0) + 24, { size: 14, color: theme.ink2, align: 'center' }); }
    } else {
      const size = ctx.phone ? 13 : ctx.compact ? 15 : 16, tight = +!(ctx.phone && s.id === 'ITA'); text(g, 'Men', cx - gut, Y(103) - 2, { size, weight: 600, color: theme.ink, align: 'right', alpha: tight }); text(g, 'Women', cx + gut, Y(103) - 2, { size, weight: 600, color: theme.ink, alpha: tight });
      text(g, s.name, cx, Y(0) + 26, { size: ctx.phone ? 15 : 19, weight: 700, color: theme.ink, align: 'center' }); text(g, String(NOW), cx, Y(0) + 45, { size: 14, color: theme.ink2, align: 'center' });
    }
    g.restore();
  }

  /** side by side: one age axis at the left, its lines run behind all the shapes */
  function shared(g) {
    if (v.axis <= 0.01) return; const x = ctx.box.x, r = Math.max(...S.filter(s => s.v.a > 0.5 && s.v.solo < 0.5).map(s => { const q = geo(s); return q.cx + q.gut + q.half; }), x + 60), size = ctx.compact ? 13 : 14; g.save(); g.globalAlpha = v.axis;
    for (let a = 0; a <= 100; a += 20) { line(g, x + (a > 99 ? 26 : 20), Y(a), r, Y(a), theme.rule, 1); text(g, String(a), x + 16, Y(a) + 5, { size, color: theme.ink2, align: 'right' }); } g.restore();
  }

  function marks(g, s, p) { // p: the shares of the second country, whose contour the words of the last step keep clear of
    if (s.v.a < 0.5 || !s.id) return; const { cx, half, gut } = geo(s), solo = s.v.solo > 0.5, t = s.t, list = ctx.step < LAST && (v.marks > 0.01 || ctx.step === 1) ? [...(MARKS[s.id] || [])] : []; if (solo && t > UNBORN.from) list.push(UNBORN);
    const L = []; for (const m of list) {
      const a0 = Math.max(0, t - m.b[1] - 1), a1 = Math.min(100, t - m.b[0]); if (t - m.b[1] - 1 > 97 || a1 < 0.4) continue;
      const k = smooth(clamp((t - (m.from ?? 1950)) / 2 + (m.from ? 0 : 1))) * smooth(((m.to ?? 2300) - t) / 4) * smooth((98 - a0) / 5) * (m === UNBORN ? 1 : m.seq == null ? v.marks : v['s' + m.seq]); if (k <= 0.01) continue;
      const arr = (m.side > 0 ? s.f : s.m).v; let len = 0; for (let j = Math.floor(t) - m.b[1]; j <= Math.floor(t) - m.b[0]; j++) if (j >= 0 && j < N) len = Math.max(len, arr[j], m === UNBORN && p ? p.f[j] / s.unit : 0);
      L.push({ ...m, k, a0, a1, y: Y((a0 + a1) / 2), on: m.at ? Y(m.at[ctx.phone ? 1 : 0]) : null, x: cx + m.side * (gut + len * half + 5), t: ctx.phone ? m.s : m.t });
    }
    const size = ctx.compact ? 14 : 16, lead = size * 1.22, gap = size * 0.75;
    g.font = font(size, 600); const wide = t => Math.max(...t.map(s => g.measureText(s).width)), right = ctx.W - (ctx.compact ? 26 : 34), left = Math.max(8, ctx.box.x - 20); for (const l of L) { if (cx + gut + l.out * half + 15 > right - wide(l.t)) l.t = l.s; l.w = wide(l.t); }
    for (const side of [-1, 1]) { const q = L.filter(l => l.side === side).sort((p, r) => p.y - r.y); let last = solo ? Y(103) - 2 - gap / 2 : -1e9, low = Y(0) + size;
      for (const l of q) { const hgt = l.t.length * lead; l.ty = Math.max((l.on ?? l.y) - (l.up || 0) - hgt / 2 + size * 0.8, last + gap + size * 0.8); if (l.over) l.ty = Math.min(l.ty, Y(l.a1) - 8 - hgt + lead); last = l.ty + hgt - size * 0.8; }
      for (const l of q.reverse()) { l.ty = Math.min(l.ty, low - l.t.length * lead + size * 0.8); low = l.ty - size * 0.8 - gap; } } // where the pile would reach the scale it moves up
    for (const l of L) {
      const free = l.side > 0 ? right - l.w : left + l.w, stay = x => (l.side > 0 ? Math.min(x, free) : Math.max(x, free)), edge = solo ? cx + l.side * (gut + half + (ctx.phone ? -2 : 0)) : cx + l.side * half * 0.62, reach = ctx.phone ? 22 : ctx.compact ? 90 : 130, far = stay(l.side > 0 ? Math.max(l.x + (ctx.phone ? 16 : 26), Math.min(edge, l.x + reach)) : Math.min(l.x - (ctx.phone ? 16 : 26), Math.max(edge, l.x - reach)));
      if (l.over) { // the bracket grows over its layers and runs on to the words above it, which keep clear of the bars beside them
        const p = clamp(l.k * 1.6), up = Y(l.a1), low = l.ty + (l.t.length - 1) * lead + 6, right = l.seq ? 'left' : 'right', x = l.seq ? Math.min(l.x + 2, ctx.W - (ctx.compact ? 24 : 34) - l.w) : ctx.phone ? l.x + 6 : Math.max(l.x + 18, cx + gut + Math.max(...s.f.v.slice(Math.floor((Y(0) - low) / row))) * half + 8 + l.w); g.save(); g.globalAlpha = s.v.a; line(g, l.x, Y(l.a0), l.x, lerp(Y(l.a0), up, p), theme.ink, 2.5);
        for (const a of [l.a0, l.a1]) if (p >= 1 || a === l.a0) line(g, l.x - 5, Y(a), l.x + 1, Y(a), theme.ink, 2.5); const q = clamp(l.k * 2.5 - 1.5); if (q > 0) line(g, l.x, up, l.x, lerp(up, low, q), theme.ink, 1.5); l.t.forEach((str, i) => text(g, str, x, l.ty + i * lead, { size, weight: 600, color: theme.ink, align: right, halo: theme.ground, haloWidth: 6, alpha: q })); g.restore(); continue;
      }
      if (l.b === UNBORN.b && ctx.phone && far < l.x + 14) { line(g, l.x, Y(l.a0), l.x, Y(l.a1), theme.a('ink', l.k * s.v.a), 2.5); l.t.forEach((str, i) => text(g, str, ctx.W - 26, Y(l.a1) - 7 - (l.t.length - 1 - i) * lead, { size, weight: 600, color: theme.ink, align: 'right', halo: theme.ground, alpha: l.k * s.v.a })); continue; } // no room beside the bars
      g.save(); g.globalAlpha = l.k * s.v.a; const midY = l.ty + ((l.t.length - 1) * lead) / 2 - size * 0.33;
      line(g, l.x, Y(l.a0), l.x, Y(l.a1), theme.ink, 2.5); g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(lerp(l.x, far, 0.45), l.y); g.lineTo(far - l.side * 6, midY); g.strokeStyle = theme.ink; g.lineWidth = 1.5; g.stroke();
      l.t.forEach((str, i) => text(g, str, far, l.ty + i * lead, { size, weight: 600, color: theme.ink, align: l.side > 0 ? 'left' : 'right', halo: theme.ground, haloWidth: 6 })); g.restore();
    }
  }

  // the opening: the period cut, one dot per 20,000 people, sliding out to both sides
  function buildDots() { const p = count('DEU', NOW), D = []; for (let k = 1; k < N; k++) for (const [d, arr] of [[-1, p.m], [1, p.f]]) { const n = Math.round(arr[k] / PER_DOT); for (let j = 0; j < n; j++) D.push([k - 1, d, j]); } return D; }
  function drawDots(g) {
    if (v.dots <= 0.01) return false; dots ||= buildDots(); const s = S[0], { cx, half, gut } = geo(s), dw = (PER_DOT / s.unit) * half, r = Math.min(row * 0.46, dw * 0.46, 4), t = ctx.step ? 1e9 : ctx.stepTime - 900; let on = false;
    g.save(); g.globalAlpha = v.dots; let a0 = -1;
    for (const [a, d, j] of dots) { const p = ease.out(clamp((t - a * 7 - j * 16) / 1000)); if (p < 1) on = true; if (a !== a0) { if (a0 >= 0) g.fill(); g.beginPath(); g.fillStyle = theme.age(a + 0.5); a0 = a; } const x = cx + d * lerp(0, gut + (j + 0.5) * dw, p), y = Y(a + 0.5); g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); }
    g.fill(); g.restore();
    const k = 1 - smooth(t / 500); if (k > 0.01) { g.save(); g.globalAlpha = k; line(g, cx, Y(-1.5), cx, Y(104), theme.ink, 2.5); text(g, `Germany, 1 January ${NOW}`, cx, Y(104) - 9, { size: 17, weight: 700, color: theme.ink, align: 'center' }); g.restore(); }
    return on;
  }

  /** the word that belongs to every picture after 2023; it stands under the big year */
  function projected(g) { const k = ctx.step === LAST ? smooth((st.year - 2023) * 2) : 0; if (k < 0.01) return; g.save(); g.globalAlpha = k; text(g, 'projection', ctx.W - (ctx.compact ? 26 : 54), ctx.H - (ctx.compact ? 14 : 28), { size: ctx.compact ? 14 : 17, weight: 600, color: theme.ink2, align: 'right', halo: theme.ground }); g.restore(); }

  function outline(g, p) { // second country as an ink contour
    if (!p) return; const s = S[0], t = st.year, { cx, half, gut } = geo(s), u = half / s.unit;
    for (const [d, arr] of [[-1, p.m], [1, p.f]]) { g.beginPath(); g.moveTo(cx + d * gut, Y(0)); for (let k = 0; k < N; k++) { const x = cx + d * (gut + arr[k] * u); g.lineTo(x, Y(lo(k, t))); g.lineTo(x, Y(hi(k, t))); } g.strokeStyle = theme.ground; g.lineWidth = 4.5; g.stroke(); g.strokeStyle = theme.ink; g.lineWidth = 2; g.stroke(); }
    const size = ctx.phone ? 15 : 17, lines = C[st.vs].name.split(/ |(?<=-)/).reduce((l, w) => { const i = l.length - 1, s = l[i] && l[i] + (l[i].endsWith('-') ? '' : ' ') + w; if (s && s.length <= 16) l[i] = s; else l.push(w); return l; }, []); g.font = font(size, 600); const wide = Math.max(...lines.map(s => g.measureText(s).width)), more = lines.length - 1;
    const ty = Math.max(Y(63) - 40 - more * size, Y(103) + size * (1 + 1.25 * more)), k = Math.min(63, Math.floor((Y(0) - ty) / row - 30 / row)), x = cx + gut + p.f[k] * u; // on a low stage a long name begins under the word for the women and points at a younger age
    callout(g, { x, y: Y(k - 0.5), tx: Math.min(ctx.W - (ctx.compact ? 24 : 36) - wide, x + (ctx.phone ? 40 : 60)), ty, lines, color: theme.ink, halo: theme.ground, size, align: 'left' });
  }

  // ---------------------------------------------------------------- controls
  const box = ctx.controls(), LAST = ctx.steps.length - 1;
  const who = ui.country(box, { value: st.id, on: async id => { await get(id); st.id = id; show(900); } });
  const when = ui.scrub(box, { label: 'Year', min: 1950, max: 2100, value: NOW, speed: 9, format: y => String(Math.floor(y + 1e-6)), on: y => { st.year = y; show(0); } });
  const vs = ui.country(box, { label: 'Draw another country on top', value: '', on: async id => { if (id) await get(id); st.vs = id; if (id) { st.abs = false; num.set(false); } show(600); } });
  vs.ready.then(() => { vs.input.prepend(new Option('Nobody', '')); vs.input.value = ''; });
  const num = ui.toggle(box, { label: 'Show numbers instead of shares, to see growth', value: false, on: b => { st.abs = b; if (b) { st.vs = ''; vs.set(''); } show(700); } });
  const ro = ctx.add('div', { class: 'readouts' }), R = [ui.readout(ro, {}), ui.readout(ro, {}), ui.readout(ro, {}), ui.readout(ro, {})];

  const placeName = id => (C[id].the || C[id].name);
  function show(dur) {
    if (ctx.step !== LAST) return; // the figures have come late, or the reader has said who they are, in another step
    const c = C[st.id], t = st.year, y = ctx.you.get(), all = c.cohorts(t - 0.5).n, total = sum(all), med = c.median(t - 0.5), old = c.count(65, Infinity, t - 0.5) / total;
    fill(0, st.id, t, st.abs ? { abs: true, dur } : { abs: false, max: Math.max(0.0125, longest(st.id, share), st.vs ? longest(st.vs, share) : 0), dur });
    R[0].set(fmt.big(total), ctx.phone ? 'people' : `people in ${placeName(st.id)}`); R[1].set(fmt.num(med, 1), 'median age'); R[2].set(fmt.pct(old), ctx.phone ? 'aged 65+' : 'aged 65 or over');
    const k = y ? Math.floor(t) - y.born : -1; if (k > 0 && k < 100) { const q = sum(all.slice(0, k)) / total; R[3].set(fmt.pct(Math.min(q, 0.999), q > 0.99 ? 1 : 0), ctx.phone ? 'younger' : 'born after you'); /* never all of them: there are older people */ } R[3].el.hidden = !(k > 0 && k < 100);
    setYear(t); ctx.describe(`Population pyramid of ${placeName(st.id)} on 1 January ${Math.floor(t)}: median age ${fmt.num(med, 1)}, ${fmt.pct(old)} aged 65 or over.`); ctx.invalidate();
  }
  ctx.numbers(() => { const s = S[0], t = Math.floor(s.t), f = C[s.id].pop1(t, 'f'), m = C[s.id].pop1(t, 'm'), rows = []; for (let a = 0; a < 100; a += 5) rows.push([`${a} to ${a + 4}`, fmt.int(sum(m.slice(a, a + 5))), fmt.int(sum(f.slice(a, a + 5)))]); rows.push(['100 and over', fmt.int(m[100]), fmt.int(f[100])]); return { caption: `${C[s.id].name}, 1 January ${t}`, head: ['Age', 'Men', 'Women'], rows }; });

  // ---------------------------------------------------------------- one bar under the pointer
  function point(p) {
    at = p; const s = S.find(s => { if (s.v.a < 0.5 || !s.id) return false; const q = geo(s); return p.x >= q.x && p.x < q.x + q.w; }), a = (Y(0) - p.y) / row; hover = null;
    if (s && a >= 0 && a < 101) { const k = clamp(Math.floor(a - (s.t % 1)) + 1, 0, 100), { cx, half, gut } = geo(s); if (Math.abs(p.x - cx) < gut + half + 30) hover = { s, k, id: s.id, t: s.t }; }
    if (!hover) return ctx.tip.hide(); const { k } = hover, t = s.t, f = C[s.id].cohorts(t - 0.5, 'f').n[k], m = C[s.id].cohorts(t - 0.5, 'm').n[k], old = Math.floor(t) - 1 - born(k, t);
    ctx.tip.show(p.x, p.y, `${s.v.solo < 0.5 ? C[s.id].name + '<br>' : ''}<b>Born ${k === 100 ? `${born(k, t)} or earlier` : born(k, t)}</b>${k === 100 ? '' : `, aged ${t % 1 ? `${Math.max(0, old)} or ${old + 1}` : old}`}<br>${fmt.big(f + m)} people${m > 0 && f + m > 2000 ? `<br>${Math.round((100 * f) / m)} women per 100 men` : ''}`);
  }
  ctx.onPointer({ move: point, tap: point, leave: () => { hover = null; ctx.tip.hide(); } });

  // ---------------------------------------------------------------- steps
  const scale = (id = 'DEU') => longest(id, count, id === 'DEU' ? 1950 : 1966, 2026);
  const SAY = [ctx.$('canvas').getAttribute('aria-label'), 'Three population pyramids for 2026: Niger, widest at age 0 and narrower with every age; Italy, widest in the fifties on a narrow foot; Qatar, with a bulge of men of working age.', 'The pyramid of Germany in 1950, with dents at the ages of those not born in the First World War, the Great Depression and at the end of the war, and too few men between 25 and 39.', 'The pyramid of Germany from 1950 to 2026. The dents climb by one year of age per year, and the baby boom with its peak of 1964 follows below them.', 'The pyramids of Japan and China in 2026. Japan has a notch one year wide at the people born in 1966, China a gap at those born from 1959 to 1961.', 'The pyramid of Romania from 1966 to 2026. The people born in 1967 stand out like a shelf below those born in 1966.'];
  function step(i, prev) {
    if (i < LAST) ctx.describe(SAY[i]); const jump = prev < 0; hover = null; ctx.tip.hide(); ro.hidden = i !== LAST; ghost.style.opacity = i === 1 || i === 4 ? 0 : ''; if (i !== LAST) when.play(false);
    if (i === 0 || i === 2) setYear(i ? 1950 : NOW); v.to({ head: +(i === LAST) }, { dur: 700 });
    if (i === 4 && prev !== 4) v.set({ marks: 0 }); v.to({ dots: +(i === 0) }, { dur: i === 0 ? 1 : 700 }); v.to({ marks: +(i > 1 && i < LAST), you: +(i === LAST) }, { dur: 700, delay: i === 2 ? 900 : i === 4 && prev !== 4 ? 1000 : 0 });
    if (i === 0) { fill(0, 'DEU', NOW, { max: scale(), dur: 0 }); alone(jump ? 0 : 700); }
    const pair = i === 1 || i === 4; v.to({ axis: +pair }, { dur: pair ? 500 : 250, delay: pair ? 600 : 0 });
    if (i !== 1) v.to({ s0: 0, s1: 0, s2: 0 }, { dur: 200 }); else [0, 1, 2].forEach(n => v.to({ ['s' + n]: 1 }, { dur: 900, delay: prev === 0 ? 1100 + n * 1500 : prev === 1 ? 0 : 500, ease: 'linear' }));
    if (i === 1) sideBySide(['NER', 'ITA', 'QAT'], ctx.phone ? [26, 24, 40] : ctx.compact ? [24, 30, 60] : [34, 40, 70]);
    if (i === 2) { fill(0, 'DEU', 1950, { max: scale(), dur: 1100 }); alone(); }
    if (i === 3) { alone(); fill(0, 'DEU', prev === 2 || jump ? 1950 : NOW, { max: scale(), dur: prev === 2 ? 0 : 800 }); if (prev === 2 || jump) { v.set({ year: 1950 }); v.to({ year: NOW }, { dur: 17000, delay: 700, ease: 'linear' }); } else setYear(NOW); }
    if (i === 4) sideBySide(['JPN', 'CHN'], ctx.phone ? [42, 70] : ctx.compact ? [150, 100] : [178, 118]);
    if (i === 5) { const run = prev === 4 || jump; alone(); fill(0, 'ROU', (shown = run ? 1966 : NOW), { max: scale('ROU'), dur: 900 }); setYear(shown); v.set({ law: run ? 0 : 1 }); if (run) v.to({ law: 1 }, { dur: 13000, delay: 1500, ease: 'linear' }); }
    if (i === LAST) { alone(); show(900); }
  }
  let shown = 0;
  function frame() {
    const { g, W, H } = ctx; layout(); g.clearRect(0, 0, W, H);
    const id = { 3: 'DEU', 5: 'ROU' }[ctx.step], year = ctx.step === 3 ? v.year : law(v.law);
    if (id && year !== shown) { shown = year; fill(0, id, year, { max: scale(id), dur: 0 }); S[0].f._update(0); S[0].m._update(0); setYear(year); }
    if (hover && (hover.t !== hover.s.t || hover.id !== hover.s.id)) point(at); // the note follows the years, and another country
    const said = ctx.step === 0 ? smooth((ctx.stepTime - 1500) / 700) : 1;
    const p = ctx.step === LAST && C[st.vs] ? share(st.vs, st.year) : null;
    shared(g); const on = drawDots(g); for (const s of S) { pyramid(g, s); frameOf(g, s, said); } outline(g, p); for (const s of S) marks(g, s, p); reader(g, p); projected(g);
    return on || (ctx.step === 0 && ctx.stepTime < 2300);
  }
  function resize() {
    const b = ctx.box; layout();
    ctx.place(ghost, { right: ctx.compact ? 26 : 50, bottom: ctx.compact ? 40 : 60 }); ctx.place(ro, { left: b.x, top: ctx.compact ? 10 : 62 });
    if (ctx.step < 0) { fill(0, 'DEU', NOW, { max: scale(), dur: 0 }); S[0].v.set({ x: 0, w: 1, a: 1, solo: 1 }); v.set({ dots: 1 }); ro.hidden = true; setYear(NOW); }
    else if (ctx.step === 1 || ctx.step === 4) step(ctx.step, ctx.step);
  }
  return { step, frame, resize, you: () => who.set(ctx.home, true) };
}
