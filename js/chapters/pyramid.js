// Chapter 5: the population pyramid. Up to three pyramids share the stage; each is two animated arrays of bar lengths.

import { clamp, lerp, ease, smooth, sum, linear, fmt, font, text, line, callout, data, TODAY } from '../kit/index.js';

const NOW = Math.floor(TODAY), PER_DOT = 20000, N = 101, GUT = 9;

// Cohorts that carry a story, by country: birth years, what happened, which side to write on, and when to show it.
const MARKS = { // t: label, s: short label for phones
  DEU: [
    { b: [1915, 1919], t: ['Not born during the', 'First World War'], s: ['First', 'World War'], side: 1 },
    { b: [1931, 1934], t: ['Not born in the', 'Great Depression'], s: ['Great', 'Depression'], side: 1 },
    { b: [1945, 1946], t: ['Not born in 1945'], s: ['1945'], side: 1 },
    { b: [1909, 1927], t: ['Men killed in the', 'Second World War'], s: ['Killed in', 'the war'], side: -1, to: 1996 },
    { b: [1963, 1965], t: ['1964, the largest', 'cohort of the boom'], s: ['Boom,', '1964'], side: 1, from: 1964 },
    { b: [1974, 1979], t: ['Ten years later,', 'almost half as many'], s: ['Ten years', 'later'], side: -1, from: 1976 },
    { b: [1992, 1995], t: ['Births collapse in the', 'east after 1990'], s: ['The east', 'after 1990'], side: 1, from: 1994 },
  ],
  JPN: [{ b: [1966, 1966], t: ['Born in 1966, the', 'year of the Fire Horse'], s: ['1966'], side: 1 }, { b: [1947, 1949], t: ['Post-war boom,', '1947 to 1949'], s: ['Baby', 'boom'], side: 1 }],
  CHN: [{ b: [1959, 1961], t: ['The famine of', '1959 to 1961'], s: ['Famine,', '1959 to 61'], side: 1 }],
};

export default async function (ctx) {
  const { theme, ui } = ctx;
  const C = {}; const get = async id => (C[id] ||= await data.country(id));
  await Promise.all(['DEU', 'NGA', 'ITA', 'QAT', 'JPN', 'CHN', ctx.home].map(get));

  // three slots; x and w are fractions of the box
  const S = [0, 1, 2].map(i => ({ f: ctx.series(N), m: ctx.series(N), id: null, year: NOW, title: '', v: ctx.values({ x: i, w: 1, a: 0, solo: 1, room: 0 }) }));
  const v = ctx.values({ year: NOW, dots: 0, marks: 0, you: 0, head: 0 });
  const ghost = ctx.$('.year');
  const st = { id: ctx.home, vs: '', abs: false, year: NOW, other: null };

  const share = (id, year) => { const f = C[id].pop(year, 'f'), m = C[id].pop(year, 'm'), t = sum(f) + sum(m); return { f: f.map(x => x / t), m: m.map(x => x / t), total: t }; };
  const count = (id, year) => ({ f: C[id].pop(year, 'f'), m: C[id].pop(year, 'm') });
  const maxes = {};
  /** longest bar this country ever has (persons), so a fixed scale shows growth */
  const maxOf = (id, y0 = 1950, y1 = 2100) => (maxes[id + y0 + y1] ||= (() => { let mx = 0; for (let y = y0; y <= y1; y += 5) for (const s of ['f', 'm']) for (const p of C[id].pop(y, s)) if (p > mx) mx = p; return mx * 1.04; })());

  /** give slot i a country and year; bars are lengths between 0 and 1 of the half width */
  function fill(i, id, year, { abs = true, max, dur = 900, title } = {}) {
    const s = S[i], p = abs ? count(id, year) : share(id, year), k = 1 / (max || (abs ? maxOf(id) : 0.0125));
    Object.assign(s, { id, year, abs, unit: 1 / k, title: title ?? C[id].name });
    const o = { dur, stagger: a => (dur ? a * 2.2 : 0) }; dur ? (s.f.to(p.f.map(x => x * k), o), s.m.to(p.m.map(x => x * k), o)) : (s.f.set(p.f.map(x => x * k)), s.m.set(p.m.map(x => x * k)));
  }
  const alone = (dur = 900) => S.forEach((s, i) => s.v.to(i ? { a: 0 } : { x: 0, w: 1, a: 1, solo: 1, room: 0 }, { dur }));
  /** several countries side by side. One percent has the same length everywhere, so a country with a longer longest bar gets a wider slot;
   *  room[i] is empty space in px to the right of a pyramid, for its labels */
  function sideBySide(ids, room = [], dur = 900) {
    const m = ids.map(id => { const p = share(id, NOW); return Math.max(...p.f, ...p.m); }), air = (GUT + 5) * 2 * ids.length + sum(room), k = (ctx.box.w - air) / (2 * sum(m)); let x = 0;
    S.forEach((s, i) => { if (i >= ids.length) return s.v.to({ a: 0 }, { dur }); const r = room[i] || 0, w = (2 * (m[i] * k + GUT + 5) + r) / ctx.box.w; fill(i, ids[i], NOW, { abs: false, max: m[i], dur }); s.v.to({ x, w, a: 1, solo: 0, room: r }, { dur }); x += w; });
  }

  // ---------------------------------------------------------------- drawing
  let Y, row, dots = null;
  const geo = s => { const b = ctx.box, w = s.v.w * b.w - s.v.room, x = b.x + s.v.x * b.w, k = s.v.solo, gut = lerp(GUT, ctx.compact ? 17 : 22, k), pad = lerp(5, ctx.phone ? 4 + 50 * v.marks : ctx.compact ? 70 : 96, k); return { cx: x + w / 2, half: Math.max(1, w / 2 - gut - pad), gut, x, w }; };
  /** the age axis; it moves down a little when numbers stand above the picture */
  function layout() { const b = ctx.box, top = b.y + (ctx.compact ? 26 : 30) + v.head * (ctx.phone ? 40 : ctx.compact ? 44 : 62), base = b.b - (ctx.compact ? 40 : 48); row = (base - top) / N; Y = a => base - a * row; }

  function pyramid(g, s) {
    if (s.v.a <= 0.01 || !s.id) return; const { cx, half, gut } = geo(s), gap = row > 4.5 ? 1 : row > 3 ? 0.5 : 0, me = youAge(s);
    g.save(); g.globalAlpha = s.v.a * (1 - v.dots);
    for (let a = 0; a < N; a++) { g.fillStyle = theme.age(a + 0.5); const y = Y(a + 1); g.fillRect(cx - gut, y, -s.m.v[a] * half, row - gap); g.fillRect(cx + gut, y, s.f.v[a] * half, row - gap); }
    if (me != null) { const a = Math.floor(me), y = Y(a + 1); g.globalAlpha = v.you; g.fillStyle = theme.you; g.fillRect(cx - gut, y - 1, -s.m.v[a] * half - 5, row + 1); g.fillRect(cx + gut, y - 1, s.f.v[a] * half + 5, row + 1); text(g, `You, ${a}`, cx + gut + s.f.v[a] * half + 12, y + row / 2 + 5, { size: 17, weight: 700, color: theme.you, halo: theme.ground }); }
    g.restore();
  }
  const youAge = s => { const p = ctx.you.get(); if (!p || v.you < 0.02 || s !== S[0]) return null; const a = s.year - p.born; return a >= 0 && a <= 100 ? a : null; };

  function frameOf(g, s, k) { // names, ages, scale
    if (s.v.a <= 0.01 || !s.id) return; const { cx, half, gut } = geo(s), solo = s.v.solo > 0.5; g.save(); g.globalAlpha = s.v.a * k * Math.abs(s.v.solo * 2 - 1);
    if (solo) {
      for (let a = 0; a <= 100; a += 10) text(g, String(a), cx, Y(a) + 5, { size: ctx.compact ? 13 : 14, color: theme.ink2, align: 'center' });
      const size = ctx.compact ? 16 : 18; text(g, 'Men', cx - gut, Y(103) - 2, { size, weight: 700, color: theme.ink, align: 'right' }); text(g, 'Women', cx + gut, Y(103) - 2, { size, weight: 700, color: theme.ink });
      const m = s.unit, sc = linear([0, m], [0, half]), tk = sc.ticks(ctx.compact ? 2 : 3).filter(t => t > 0), f = s.abs ? t => fmt.short(t) : t => fmt.pct(t, 1);
      for (const t of [0, ...tk]) for (const d of [-1, 1]) { const x = cx + d * (gut + sc(t)); line(g, x, Y(0) + 3, x, Y(0) + 8, theme.ink3, 1.5); if (t) text(g, f(t), x, Y(0) + 24, { size: 14, color: theme.ink2, align: 'center' }); }
    } else {
      text(g, s.title, cx, Y(0) + 26, { size: ctx.phone ? 15 : 19, weight: 700, color: theme.ink, align: 'center' }); text(g, String(Math.round(s.year)), cx, Y(0) + 45, { size: 14, color: theme.ink2, align: 'center' });
    }
    g.restore();
  }

  function marks(g, s) {
    const M = MARKS[s.id]; if (!M || v.marks <= 0.01 || s.v.a < 0.5) return; const { cx, half, gut } = geo(s), solo = s.v.solo > 0.5;
    const L = []; for (const m of M) { const y = s.year, a0 = y - m.b[1], a1 = y - m.b[0] + 1; if (a0 > 96 || a1 < 0.5) continue; const k = smooth(clamp((y - (m.from ?? 1950)) / 2 + (m.from ? 0 : 1))) * smooth(((m.to ?? 2200) - y) / 4) * smooth((97 - a0) / 6); if (k > 0.01) { const a = clamp(((Math.max(0, a0) + a1) / 2) | 0, 0, 100), len = (m.side > 0 ? s.f : s.m).v[a] * half; L.push({ ...m, k, y: Y((Math.max(0, a0) + a1) / 2), x: cx + m.side * (gut + len + 5), a0: Math.max(0, a0), a1 }); } }
    const size = ctx.compact ? 14 : 16, lead = size * 1.22, gap = size * 0.75; if (ctx.phone) for (const l of L) l.t = l.s;
    g.font = font(size, 600); for (const l of L) l.w = Math.max(...l.t.map(t => g.measureText(t).width));
    for (const side of [-1, 1]) { const q = L.filter(l => l.side === side).sort((p, r) => p.y - r.y); let last = -1e9; for (const l of q) { const hgt = l.t.length * lead; l.ty = Math.max(l.y - hgt / 2 + size * 0.8, last + gap + size * 0.8); last = l.ty + hgt - size * 0.8; } }
    for (const l of L) {
      const free = l.side > 0 ? ctx.W - 26 - l.w : 8 + l.w, stay = x => (l.side > 0 ? Math.min(x, free) : Math.max(x, free)), edge = solo ? cx + l.side * (gut + half + (ctx.phone ? -2 : 0)) : cx + l.side * half * 0.62, reach = ctx.phone ? 22 : ctx.compact ? 40 : 130, far = stay(l.side > 0 ? Math.max(l.x + (ctx.phone ? 16 : 26), Math.min(edge, l.x + reach)) : Math.min(l.x - (ctx.phone ? 16 : 26), Math.max(edge, l.x - reach)));
      g.save(); g.globalAlpha = v.marks * l.k * s.v.a; const midY = l.ty + ((l.t.length - 1) * lead) / 2 - size * 0.33;
      line(g, l.x, Y(l.a0), l.x, Y(l.a1), theme.ink, 2.5); g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(lerp(l.x, far, 0.45), l.y); g.lineTo(far - l.side * 6, midY); g.strokeStyle = theme.ink; g.lineWidth = 1.5; g.stroke();
      l.t.forEach((t, i) => text(g, t, far, l.ty + i * lead, { size, weight: 600, color: theme.ink, align: l.side > 0 ? 'left' : 'right', halo: theme.ground, haloWidth: 6 })); g.restore();
    }
  }

  // the opening: the period cut, one dot per 20,000 people, sliding out to both sides
  function buildDots() { const p = count('DEU', NOW), D = []; for (let a = 0; a < N; a++) for (const [d, arr] of [[-1, p.m], [1, p.f]]) { const n = Math.round(arr[a] / PER_DOT); for (let j = 0; j < n; j++) D.push([a, d, j]); } return D; }
  function drawDots(g) {
    if (v.dots <= 0.01) return false; dots ||= buildDots(); const s = S[0], { cx, half, gut } = geo(s), dw = (PER_DOT / s.unit) * half, r = Math.min(row * 0.46, dw * 0.46, 4), t = ctx.stepTime - 900; let on = false;
    g.save(); g.globalAlpha = v.dots; let a0 = -1;
    for (const [a, d, j] of dots) { const p = ease.out(clamp((t - a * 7 - j * 16) / 1000)); if (p < 1) on = true; if (a !== a0) { if (a0 >= 0) g.fill(); g.beginPath(); g.fillStyle = theme.age(a + 0.5); a0 = a; } const x = cx + d * lerp(0, gut + (j + 0.5) * dw, p), y = Y(a + 0.5); g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832); }
    g.fill(); g.restore();
    const k = 1 - smooth(t / 500); if (k > 0.01) { g.save(); g.globalAlpha = k; line(g, cx, Y(-1.5), cx, Y(104), theme.ink, 2.5); text(g, `Germany, ${NOW}`, cx, Y(104) - 9, { size: 17, weight: 700, color: theme.ink, align: 'center' }); g.restore(); }
    return on;
  }

  function outline(g) { // second country as an ink contour
    if (!st.other || ctx.step !== LAST) return; const s = S[0], { cx, half, gut } = geo(s), p = share(st.vs, st.year), k = 1 / s.unit;
    for (const [d, arr] of [[-1, p.m], [1, p.f]]) { g.beginPath(); g.moveTo(cx + d * gut, Y(0)); for (let a = 0; a < N; a++) { const x = cx + d * (gut + arr[a] * k * half); g.lineTo(x, Y(a)); g.lineTo(x, Y(a + 1)); } g.strokeStyle = theme.ground; g.lineWidth = 4.5; g.stroke(); g.strokeStyle = theme.ink; g.lineWidth = 2; g.stroke(); }
    const a = 62, x = cx + gut + p.f[a] * k * half; callout(g, { x, y: Y(a), tx: Math.min(ctx.W - 120, x + 60), ty: Y(a) - 40, lines: C[st.vs].name, color: theme.ink, halo: theme.ground, size: 17, align: 'left' });
  }

  // ---------------------------------------------------------------- controls
  const box = ctx.controls(), LAST = ctx.steps.length - 1;
  const who = ui.country(box, { value: st.id, on: async id => { await get(id); st.id = id; show(900); } });
  const when = ui.scrub(box, { label: 'Year', min: 1950, max: 2100, value: NOW, speed: 11, on: y => { st.year = y; show(0); } });
  const vs = ui.country(box, { label: 'Draw another country on top', value: '', on: async id => { if (id) await get(id); st.vs = id; st.other = id || null; if (id) { st.abs = false; num.set(false); } show(600); } });
  vs.ready.then(() => { vs.input.prepend(new Option('Nobody', '')); vs.input.value = ''; });
  const num = ui.toggle(box, { label: 'Show numbers instead of shares, to see growth', value: false, on: b => { st.abs = b; if (b) { st.vs = ''; st.other = null; vs.set(''); } show(700); } });
  const ro = ctx.add('div', { class: 'readouts' }), R = [ui.readout(ro, {}), ui.readout(ro, {}), ui.readout(ro, {}), ui.readout(ro, {})];

  function stats(id, year) { const p = C[id].pop(year), t = sum(p); let c = 0, med = 0; for (let a = 0; a < N; a++) { if (c + p[a] >= t / 2) { med = a + (t / 2 - c) / p[a]; break; } c += p[a]; } let old = 0; for (let a = 65; a < N; a++) old += p[a]; return { t, med, old: old / t, p }; }
  function show(dur) {
    fill(0, st.id, st.year, st.abs ? { abs: true, dur } : { abs: false, max: 0.0125, dur }); const q = stats(st.id, st.year), y = ctx.you.get();
    R[0].set(fmt.big(q.t), `people in ${C[st.id].name}`); R[1].set(fmt.num(q.med, 1), 'median age'); R[2].set(fmt.pct(q.old), 'aged 65 or over');
    const a = y ? st.year - y.born : -1; if (a >= 0 && a < 100) { let c = 0; for (let i = 0; i < Math.floor(a); i++) c += q.p[i]; R[3].set(fmt.pct(c / q.t), 'younger than you'); } R[3].el.hidden = !(a >= 0 && a < 100);
    ghost.textContent = Math.round(st.year); ctx.describe(`Population pyramid of ${C[st.id].name} in ${Math.round(st.year)}: median age ${fmt.num(q.med, 1)}, ${fmt.pct(q.old)} aged 65 or over.`); ctx.invalidate();
  }
  ctx.numbers(() => { const p = C[S[0].id].pop(S[0].year, 'f'), m = C[S[0].id].pop(S[0].year, 'm'), rows = []; for (let a = 0; a < 100; a += 5) rows.push([`${a} to ${a + 4}`, fmt.int(sum(m.slice(a, a + 5))), fmt.int(sum(p.slice(a, a + 5)))]); rows.push(['100 and over', fmt.int(m[100]), fmt.int(p[100])]); return { caption: `${C[S[0].id].name}, ${Math.round(S[0].year)}`, head: ['Age', 'Men', 'Women'], rows }; });

  // ---------------------------------------------------------------- steps
  function step(i, prev) {
    const jump = prev < 0; ro.hidden = i !== LAST; ghost.style.opacity = i === 1 || i === 4 ? 0 : ''; if (i !== LAST) when.play(false);
    if (i === 0 || i === 2) ghost.textContent = i ? 1950 : NOW; v.to({ head: +(i === LAST) }, { dur: 700 });
    v.to({ dots: +(i === 0) }, { dur: i === 0 ? 1 : 700 }); v.to({ marks: +(i === 2 || i === 3 || i === 4), you: +(i === LAST) }, { dur: 700, delay: i === 2 ? 900 : i === 4 ? 700 : 0 });
    if (i === 0) { fill(0, 'DEU', NOW, { max: maxOf('DEU', 1950, 2026), dur: 0 }); alone(jump ? 0 : 700); }
    if (i === 1) sideBySide(['NGA', 'ITA', 'QAT']);
    if (i === 2) { fill(0, 'DEU', 1950, { max: maxOf('DEU', 1950, 2026), dur: 1100 }); alone(); }
    if (i === 3) { alone(); fill(0, 'DEU', prev === 2 || jump ? 1950 : NOW, { max: maxOf('DEU', 1950, 2026), dur: prev === 2 ? 0 : 800 }); if (prev === 2 || jump) { v.set({ year: 1950 }); v.to({ year: NOW }, { dur: 17000, delay: 700, ease: 'linear' }); } }
    if (i === 4) sideBySide(['JPN', 'CHN'], ctx.phone ? [42, 70] : ctx.compact ? [150, 100] : [178, 118]);
    if (i === LAST) { alone(); show(900); }
  }
  let shown = 0;
  function frame() {
    const { g, W, H } = ctx; layout(); g.clearRect(0, 0, W, H);
    if (ctx.step === 3 && v.year !== shown) { shown = v.year; fill(0, 'DEU', v.year, { max: maxOf('DEU', 1950, 2026), dur: 0 }); S[0].f._update(0); S[0].m._update(0); ghost.textContent = Math.floor(v.year); }
    const said = ctx.step === 0 ? smooth((ctx.stepTime - 1500) / 700) : 1;
    const on = drawDots(g); for (const s of S) { pyramid(g, s); frameOf(g, s, said); marks(g, s); } outline(g);
    return on || (ctx.step === 0 && ctx.stepTime < 2300);
  }
  function resize() {
    const b = ctx.box; layout();
    ctx.place(ghost, { right: ctx.compact ? 26 : 50, bottom: ctx.compact ? 40 : 60 }); ctx.place(ro, { left: ctx.compact ? b.x : b.x + 70, top: ctx.compact ? 10 : 24 });
    if (ctx.step < 0) { fill(0, 'DEU', NOW, { max: maxOf('DEU', 1950, 2026), dur: 0 }); S[0].v.set({ x: 0, w: 1, a: 1, solo: 1 }); v.set({ dots: 1 }); ro.hidden = true; ghost.textContent = NOW; }
    else if (ctx.step === 1 || ctx.step === 4) step(ctx.step, ctx.step);
  }
  return { step, frame, resize, you: async () => { if (ctx.step === LAST) { st.id = ctx.home; await get(st.id); who.set(st.id); show(700); } } };
}
