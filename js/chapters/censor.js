// Unfinished stories: what to do with lives whose end nobody saw (Kaplan & Meier 1958, Cox 1972).
// The first two steps are a Lexis diagram: calendar time to the right, age upwards. From the third on age runs to the right and the share still alive upwards.
// There every person is a ribbon as thick as the weight they carry, the ribbons lie on top of each other, and the upper edge of the pile IS the survival curve.
// No register entry is in this file or in data/sundsvall.json: the people are simulated from published rates, the curves are results for all 4,603.

import { clamp, lerp, ease, smooth, fmt, text, block, line, dot, curve, person, ageGradient, ageStrip, data, demog, TODAY } from '../kit/index.js';

const FROM = 1860, TO = 1880, SEED = { 20: 1011443, 40: 332856 };   // seeds whose people agree best with the registers, by people per line
const FLARE = 1.1, W0 = 1 / 12;                                      // years over which a ribbon swells; the weight everybody starts with
const STUDIES = 100, POOL = 200, ENTRY = 10, ILL = 3, OFTEN = 6;     // last step: people turn 60 over ENTRY years; the ill leave OFTEN times as often in their last ILL years

/** a survival curve is 161 values for ages 60, 60.25 ... 100: the age at which it has fallen to s, and its height at an age */
const ageWhen = (S, s) => { let i = 0; while (i < 160 && S[i + 1] > s) i++; return i >= 160 ? 100 : 60 + (i + (S[i] - s) / (S[i] - S[i + 1] || 1)) / 4; };
const heightAt = (S, a) => { const x = clamp((a - 60) * 4, 0, 160), i = Math.min(159, x | 0); return lerp(S[i], S[i + 1], x - i); };

/** Invented people who enter, die and move away at the rates of the Sundsvall registers; each stands for `per` real ones.
 *  t = year of the 60th birthday, a = age when first seen, end = age when last seen, died or left (moved away) or neither (the study ended),
 *  u = share of all who outlive them, known only to the simulation: the height at which their line would meet the curve */
export function invent(D, per, seed) {
  const r = demog.rng(seed), S = D.S.at(-1), P = [];
  const add = (n, where) => { // chances of survival are spread evenly over a group and shuffled, so that a small group is as mortal as a large one
    const luck = Array.from({ length: n }, (_, k) => (k + r()) / n); for (let k = n - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [luck[k], luck[j]] = [luck[j], luck[k]]; }
    for (let k = 0; k < n; k++) { const [t, a] = where((k + r()) / n), u = luck[k] * heightAt(S, a), dies = ageWhen(S, u), leaves = a + demog.exponential(r, D.lostPerYear), end = Math.min(dies, leaves, TO - t + 60); P.push({ t, a, end, u: u / 1e4, died: end === dies, left: end === leaves }); }
  };
  const spread = w => { const all = w.reduce((s, x) => s + x); return u => { let c = u * all, i = 0; while (c > w[i]) c -= w[i++]; return i + c / w[i]; }; };
  const born = spread(D.turned60.byYear), old = spread(D.older.byAge);
  add(Math.round(D.turned60.n / per), u => [FROM + born(u), 60]); add(Math.round(D.older.n / per), u => { const x = old(u); return [FROM - x, 60 + x]; }); add(Math.round(D.movedIn / per), () => { const a = 60 + 15 * r() ** 2; return [FROM + 20 * r() - (a - 60), a]; });
  return P;
}

/** twelve of them for the pile: whoever comes nearest to a well-spaced order of deaths and (negative) departures */
export const twelve = P => [62, -63.6, 65.2, -66.7, -68.2, 69.7, -71.2, 72.7, -74.2, 75.8, -77.4, -79.2].reduce((T, w) => { let b = null; for (const p of P) if (p.a === 60 && p.died === w > 0 && !T.includes(p) && (!b || Math.abs(p.end - Math.abs(w)) < Math.abs(b.end - Math.abs(w)))) b = p; return [...T, b]; }, []).sort((p, q) => p.end - q.end);

/** the film of the pile. Every event has the number of ribbons before it (r), the height of the pile (S), the thickness of a ribbon (W),
 *  the number of people who inherit (heirs), and the moments t0 and t1 (0 to 1) at which it begins and is over */
export function script(T) {
  let S = 1, t = 0, age = 60;
  const E = T.map((p, k) => {
    const r = T.length - k, W = S / r, heirs = p.died ? 0 : r - 1, e = { p, age: p.end, died: p.died, i: r - 1, r, S, W, heirs, out: p.end + (heirs ? FLARE : 0) };
    e.t0 = t += (p.end - age) * 320; e.t1 = t += (p.died ? 700 : heirs ? 1700 : 1100) * lerp(1.25, 0.8, k / 11); age = e.out; if (p.died) S -= W; return e;
  });
  for (const e of E) { e.t0 /= t; e.t1 /= t; }
  return E;
}

export default async function (ctx) {
  const { theme, ui } = ctx, D = await data.load('sundsvall'), LAST = ctx.steps.length - 1, UP = -Math.PI / 4, HR = D.ratio.never[0];
  const v = ctx.values({ lex: 1, zoom: 0, old: 1, needle: 0, c: FROM, open: 0, flat: 0, frame: 0, rib: 0, tau: 0, stairs: 0, wide: 0, low: 0, crowd: 0, rows: 0, groups: 0, h: 1, play: 0, rain: 1 });
  const st = { film: null, n: 60, L: 25, drop: 3, ill: false, seed: 1, pick: 0, none: 0, mean: [0, 0], pack: [9, 9], pile: [0, 0] };

  /** a yearly result, or a whole survival curve, if the study had ended at time c */
  const at = (list, c) => { const x = clamp(c - 1861, 0, 19), j = Math.min(18, x | 0); return lerp(list[j], list[j + 1], x - j); };
  const survival = c => { const x = clamp(c - 1861, 0, 19), j = Math.min(18, x | 0); return D.S[j].map((s, k) => lerp(s, D.S[j + 1][k], x - j) / 1e4); };
  const TRUE = survival(TO), WED = D.married.map(s => s / 1e4), SOLO = D.never.map(s => s / 1e4);

  let P, E, GIFTS, per = 0;
  function people() {
    if (per === (ctx.phone ? 40 : 20)) return; per = ctx.phone ? 40 : 20; ctx.out('per', per);
    P = invent(D, per, SEED[per]); E = script(twelve(ctx.phone ? invent(D, 20, SEED[20]) : P)); // the same twelve everywhere
    GIFTS = E.filter(e => e.heirs); for (const e of E) e.p.one = true;
  }

  // ---------------------------------------------------------------- geometry
  let L, F; // the Lexis diagram; the frame of the survival curve
  function aim() {
    const b = ctx.box, ph = ctx.phone, x0 = b.x + (ph ? 24 : 34), y0 = b.b - (ph ? 20 : 28), up = b.y + (ph ? 16 : 26);
    const all = Math.min((y0 - up) / 37, ph ? (b.r - x0 - 119) / 20 : 99), near = Math.min((b.r - x0 - (ph ? 36 : 62)) / 20, (y0 - up) / 21), span = Math.sqrt(20 * Math.max(1, v.c - FROM)), s = Math.exp(lerp(Math.log(all), Math.log((near * 20) / span), v.zoom)); // close to a young study; the camera draws back as it lasts longer
    L = { s, span, wide: near * 20, x: t => x0 + (t - FROM) * s, y: a => y0 - (a - 60) * s, r: Math.min(x0 + 20 * s, x0 + near * 20), top: y0 - 20.6 * near };
    const l = b.x + (ph ? 36 : 50), r = b.r - (ph ? 2 : 8), top = b.y + (ph ? 20 : 26), base = b.b - (ph ? 22 : 30) - Math.max(v.low * b.h, (ph ? 40 : ctx.compact ? 62 : 0) * (v.rows + v.groups)), k = (r - l) / lerp(20.4, 40, v.wide);
    F = { l, r, top, base, h: base - top, x: a => l + (a - 60) * k, y: q => base - q * (base - top) };
  }
  const over = (g, alpha = 1) => ageGradient(g, theme, F.x(0), F.x(100), alpha, true);
  /** an unfinished story ends in three dots */
  const trail = (g, x, y, angle, color, k = 1, r = ctx.phone ? 1.2 : 1.9) => { if (k > 0) for (let n = 1; n <= 3; n++) dot(g, x + Math.cos(angle) * n * r * 3.4, y + Math.sin(angle) * n * r * 3.4, r * k, color); };

  // ---------------------------------------------------------------- steps 0 and 1: the study as a window in time
  function lexis(g) {
    if (v.lex <= 0.01) return; const ph = ctx.phone, c = v.c, z = v.zoom, x0 = L.x(FROM), x1 = L.x(c), y0 = L.y(60), top = L.y(lerp(97, 60 + c - FROM + 1, z)), size = ph ? 13 : 14;
    g.save(); g.globalAlpha = v.lex; g.fillStyle = theme.ground2; g.fillRect(x0, top, x1 - x0, y0 - top);
    for (let n = 0; n < 35; n++) { const t = FROM + n, y = L.y(60 + n), alpha = n % (z > 0.5 ? 5 : 10) ? z * smooth((11 - L.span) / 3) : 1; if (alpha < 0.01) continue; // single years while the study is young
      if (y > L.top + 1 || z < 0.5) { g.save(); g.globalAlpha *= alpha; line(g, x0, y, L.r, y, theme.rule, 1); g.restore(); text(g, String(60 + n), x0 - 8, y + 5, { size, color: theme.ink2, align: 'right', alpha }); }
      if (n <= 20 && L.x(t) < L.r + 2 && (n % 5 === 0 || !ph)) text(g, String(t), L.x(t), y0 + (ph ? 17 : 22), { size, color: theme.ink2, align: 'center', alpha }); }
    text(g, 'age', x0 - 8, lerp(L.y(97), L.top - (ph ? 12 : 18), z) + (ph ? 2 : 6), { size, color: theme.ink2, align: 'right', weight: 600 });
    for (const young of [false, true]) { // those who were older when the study began recede when the camera turns to the others
      g.globalAlpha = v.lex * (young ? 1 : v.old); if (g.globalAlpha <= 0.01) continue; const list = P.filter(p => (p.a === 60) === young && !(v.flat > 0 && p.one) && c - p.t + 60 > p.a);
      g.beginPath(); for (const p of list) { const a = Math.min(p.end, c - p.t + 60); g.moveTo(L.x(p.t + p.a - 60), L.y(p.a)); g.lineTo(L.x(p.t + a - 60), L.y(a)); }
      g.strokeStyle = ageGradient(g, theme, L.y(0), L.y(100)); g.lineWidth = ph ? 1.3 : lerp(1.7, 2.4, z); g.stroke();
      for (const p of list) {
        const now = c - p.t + 60, a = Math.min(p.end, now), x = L.x(p.t + a - 60), y = L.y(a), col = theme.age(a), past = p.end < now - 1e-6, r = ph ? 2.6 : lerp(3.8, 5, z);
        if (past && p.died) dot(g, x, y, r, col, theme.ground2, ph ? 1 : 1.6); else if (past) { line(g, x, y, x + r * 4, y - r * 4, theme.ground2, r * 2); trail(g, x, y, UP, col, 1, ph ? 1.3 : lerp(2, 2.4, z)); } else { trail(g, x, y, UP, col, v.open, ph ? 1.2 : lerp(1.9, 2.3, z)); if (v.open < 1) dot(g, x, y, (ph ? 1.6 : 2.4) * (1 - v.open), theme.ink); }
      }
    }
    g.globalAlpha = v.lex; line(g, x1, y0, x1, top, theme.ink, ph ? 2 : 2.5);
    const [wide, deep] = ph ? [175, 89] : ctx.compact || L.wide < 400 ? [214, 129] : [0, 0], yr = top + lerp(ph ? -6 : -9, 15, z), aside = v.needle * z * smooth((x0 + wide - x1) / 12); // the room of the words at the upper left; the year stays below them until it is to the right of them
    text(g, z < 0.5 && v.open > 0.5 ? '1 January 1880' : String(Math.floor(c + 1e-6)), x1 + z * (ph ? 24 : 44), Math.max(yr, lerp(yr, L.top + deep, aside)), { size: ph ? 14 : 18, weight: 700, color: theme.ink, align: 'center' }); // close up it stands beside the line, clear of the words at the upper left
    if (z < 1) verdict(g, L.x(TO), v.open * (1 - z)); if (v.needle > 0.01) needle(g, c, x1);
    g.restore();
  }

  /** what became of the 4,603, beside the window */
  function verdict(g, edge, k) {
    if (k <= 0.01) return; const b = ctx.box, ph = ctx.phone, z = ph ? 1 : Math.min(1, (b.r - edge) / 356), x = edge + (ph ? 26 : 74 * z), big = ph ? 46 : ctx.compact ? 92 : 124 * z, s = ph ? 13.5 : 18 * z; let y = Math.max(b.y + b.h * (ph ? 0.3 : 0.36), L.y(97) + 44); // on a tablet the words give way, not the diagram
    g.save(); g.globalAlpha *= Math.min(1, k); text(g, '57%', x - big * 0.03, y, { size: big, weight: 800, face: 'display', color: theme.ink });
    y += s * 1.9; y += block(g, ph ? ['have no ending', 'in the books'] : ['of 4,603 people have no', 'ending in the books'], x, y, { size: ph ? 14.5 : 22 * z, weight: 600, color: theme.ink }) + s * 1.1;
    for (const [n, what, died] of [[D.died, 'died', 1], [D.alive, ph ? 'still alive' : 'were alive at the end'], [D.lost, ph ? 'lost' : 'moved away or lost']]) { const cx = x + (ph ? 4 : 6), col = theme.age(70); died ? dot(g, cx, y - s * 0.33, ph ? 3 : 4.6, col) : trail(g, cx - (ph ? 8 : 13), y - s * 0.33, 0, col, 1, ph ? 1.3 : 2); text(g, fmt.int(n), x + (ph ? 14 : 24), y, { size: s, weight: 700, color: theme.ink }); text(g, what, x + (ph ? 53 : 24 + 52 * z), y, { size: s, color: theme.ink2 }); y += s * 1.55; }
    g.restore();
  }

  /** the average age of those who died, and the trace it leaves when the study ends sooner or later */
  function needle(g, c, x1) {
    const ph = ctx.phone, n = Math.max(2, Math.ceil((c - 1861) * 4) + 1), t = i => Math.min(c, 1861 + i / 4), m = at(D.dead, c);
    g.save(); g.globalAlpha *= v.needle;
    for (const [list, w, dash] of [[D.all, 2, [9, 7]], [D.dead, ph ? 2.5 : 3.5]]) { const p = i => [L.x(t(i)), L.y(at(list, t(i)))]; curve(g, n, p, theme.ground2, w + 6); curve(g, n, p, theme.ink, w, { dash }); }
    dot(g, x1, L.y(m), ph ? 5 : 7, theme.age(m), theme.ink, 2); text(g, fmt.num(m, 1), x1 + (ph ? 10 : 30), L.y(m) + (ph ? 5 : 7), { size: ph ? 15 : 21, weight: 800, face: 'display', color: theme.ink, halo: theme.ground });
    const halo = L.y(61 + c - FROM) < L.top + 60 ? theme.ground2 : theme.ground, mid = !ph && (ctx.compact || L.wide < 400), x = L.x(FROM) + (ph ? 10 : 24), big = ph ? 44 : mid ? 72 : 100; let y = L.top + big * 0.84;
    text(g, fmt.num(m, 1), x, y, { size: big, weight: 800, face: 'display', color: theme.ink, halo });
    y += ph ? 17 : mid ? 25 : 30; text(g, L.wide < 360 ? 'average age of the dead' : 'average age of those who died', x, y, { size: ph ? 13 : mid ? 16 : 18, weight: 600, color: theme.ink, halo });
    y += ph ? 17 : mid ? 22 : 28; text(g, `${fmt.num(at(D.all, c), 1)}${ctx.compact || L.wide < 500 ? ' if all are counted dead' : ' if the others are counted as dead, too'}`, x, y, { size: ph ? 13 : mid ? 15 : 16, color: theme.ink2, halo });
    const m0 = L.wide < 360 ? 7 : mid || L.y(60) - L.top < 500 ? 7.4 : 10.4; if (!ph) text(g, 'nobody has been watched for longer than this', L.x(FROM + m0) - 8, L.y(60 + m0) - 8, { size: 15, color: theme.ink2, align: 'center', rotate: UP, alpha: smooth((c - 1876) / 3) });
    g.restore();
  }

  // ---------------------------------------------------------------- the frame of the curve
  function axes(g) {
    if (v.frame <= 0.01) return; const ph = ctx.phone, size = ph ? 13 : 14, short = ph || v.low > 0.3, wide = v.wide > 0.5;
    g.save(); g.globalAlpha = v.frame;
    for (const s of short ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]) { line(g, F.l, F.y(s), F.r, F.y(s), s ? theme.rule : theme.ink3, s ? 1 : 1.5); text(g, fmt.pct(s), F.l - 8, F.y(s) + 5, { size, color: theme.ink2, align: 'right' }); }
    text(g, 'still alive', F.l + 2, F.top - 8, { size, weight: 600, color: theme.ink2 });
    g.globalAlpha *= Math.abs(v.wide * 2 - 1);
    for (let a = 60; a <= (wide ? 100 : 80); a += wide ? 10 : 5) text(g, a === 60 ? 'age 60' : String(a), F.x(a), F.base + (ph ? 19 : 24), { size, color: theme.ink2, align: a === 60 ? 'left' : a === 100 ? 'right' : 'center' });
    g.globalAlpha = v.frame; const to = 60 + (F.r - F.l) / (F.x(61) - F.l); ageStrip(g, F.l, F.r, F.base + 1, theme, { from: 60, to, height: ph ? 4 : 6 });
    g.restore();
  }

  // ---------------------------------------------------------------- steps 2 and 3: twelve ribbons
  const q = e => clamp((v.tau - e.t0) / (e.t1 - e.t0));
  /** how far slice i has flown (the lowest ribbon is served first), and how much of it has arrived */
  const deal = (e, i) => clamp((q(e) - 0.26 - (0.34 * i) / e.heirs) / 0.4), got = (e, i) => smooth((deal(e, i) - 0.8) / 0.2);
  const flare = (e, a) => smooth((a - e.age) / FLARE);
  /** lower edge of ribbon i at age a, counted from the bottom, as a share of everybody */
  const under = (i, a) => { let y = i * W0; for (const e of GIFTS) if (a > e.age && v.tau > e.t0) { let n = 0; for (let j = 0; j < i && j < e.heirs; j++) n += got(e, j); y += (e.W / e.heirs) * flare(e, a) * n; } return y; };
  /** the age that the film has reached: people walk, and wait while something happens */
  function front(tau) {
    let a = 60, t = 0;
    for (const e of E) { if (tau < e.t0) return lerp(a, e.age, smooth((tau - t) / (e.t0 - t))); if (tau < e.t1) return lerp(e.age, e.out, smooth((tau - e.t0) / (e.t1 - e.t0) / 0.26)); a = e.out; t = e.t1; }
    return a;
  }

  function pile(g) {
    if (v.flat <= 0 || v.rib <= 0.01) return; const ph = ctx.phone, a1 = front(v.tau), pale = lerp(1, 0.42, Math.min(1, v.stairs * 3)), tall = Math.min(46, W0 * F.h * 0.86);
    g.save(); g.globalAlpha = v.rib;
    const knots = to => { const s = [60]; for (const e of GIFTS) for (let n = 0; n <= 8; n++) { const a = e.age + (FLARE * n) / 8; if (a < to - 1e-6) s.push(a); } s.push(to); return s; };
    const edge = (path, xs, ys) => xs.forEach((a, n) => path[n ? 'lineTo' : 'moveTo'](F.x(a), F.y(ys[n])));
    const band = (path, xs, lo, hi) => { edge(path, xs, lo); for (let n = xs.length - 1; n >= 0; n--) path.lineTo(F.x(xs[n]), F.y(hi[n])); path.closePath(); };
    const own = new Path2D(), kin = new Path2D(), seams = new Path2D(), hair = new Path2D();
    for (const e of E) {
      const to = Math.min(a1, e.age); if (to <= 60) continue; const xs = knots(to); let lo = xs.map(a => under(e.i, a)), hi = lo.map(y => y + W0);
      band(own, xs, lo, hi); edge(seams, xs, lo);
      for (const f of GIFTS) if (f.age < to && e.i < f.heirs) { const d = (f.W / f.heirs) * got(f, e.i); lo = hi; hi = xs.map((a, n) => lo[n] + d * flare(f, a)); band(kin, xs, lo, hi); edge(hair, xs, lo); }
    }
    for (const f of GIFTS) if (a1 > f.age) { const xs = Array.from({ length: 9 }, (_, n) => lerp(f.age, Math.min(a1, f.out), n / 8)); band(kin, xs, xs.map(a => under(f.i, a)), xs.map(() => f.S)); } // what a person leaves behind runs out under the level edge
    g.fillStyle = over(g, 0.46 * pale); g.fill(kin); g.fillStyle = over(g, pale); g.fill(own);
    g.strokeStyle = theme.ground; g.lineWidth = ph ? 1.2 : 2; g.stroke(seams); g.lineWidth = 0.8; g.stroke(hair);

    // the lives that are still to come: a line each, with its ending
    E.forEach((e, k) => {
      if (q(e) > 0) return; const f = ease.inOut(clamp(v.flat * 1.7 - (0.7 * k) / 11)), y = F.y(under(e.i, a1)), a = Math.max(60, a1), p = e.p, xa = lerp(L.x(p.t), F.x(a), f), ya = lerp(L.y(60), y, f), xb = lerp(L.x(p.t + p.end - 60), F.x(p.end), f), yb = lerp(L.y(p.end), y, f), gr = g.createLinearGradient(xa, ya, xb + 0.01, yb);
      for (let n = 0; n <= 4; n++) gr.addColorStop(n / 4, theme.age(lerp(a, p.end, n / 4))); line(g, xa, ya, xb, yb, gr, ph ? 1.8 : 3);
      p.died ? dot(g, xb, yb, ph ? 3.4 : 6, theme.age(p.end), theme.ground, 1.5) : trail(g, xb, yb, lerp(UP, 0, f), theme.age(p.end), 1, ph ? 1.4 : 2.2);
    });
    if (v.flat < 1) return g.restore();

    // a weight without an owner is cut into slices that fly to the others
    const step = ph ? 9 : 17;
    for (const f of GIFTS) { const k = q(f); if (k <= 0 || k >= 1) continue; const d = f.W / f.heirs, x0 = F.x(f.age), x1 = F.x(Math.min(a1, f.out));
      for (let i = 0; i < f.heirs; i++) { const p = deal(f, i), s = ease.inOut(p), y = F.y(lerp(f.S - f.W + i * d, under(i, f.out) + f.W, s)), h = d * F.h - 1, dx = Math.sin(Math.PI * p) * (ph ? 16 : 40); g.globalAlpha = v.rib * smooth(k / 0.2) * (1 - got(f, i)); g.beginPath(); g.moveTo(x0 + dx, y); g.lineTo(x1 + dx, y); g.lineTo(x1 + dx, y - h); g.lineTo(x0 + dx, y - lerp(h, 0, s)); g.closePath(); g.fillStyle = theme.ink; g.fill(); }
    }
    g.globalAlpha = v.rib;

    // the upper edge; in the next step a thicker line runs down the stairs
    const now = E.filter(e => q(e) > 0), last = now.at(-1), S = last ? (last.died ? last.S - last.W : last.S) : 1;
    const stairs = to => { g.beginPath(); g.moveTo(F.x(60), F.y(1)); for (const e of now) if (e.died && e.age <= to) { g.lineTo(F.x(e.age), F.y(e.S)); g.lineTo(F.x(e.age), F.y(e.S - e.W)); } g.lineTo(F.x(to), F.y(now.reduce((s, e) => (e.died && e.age <= to ? e.S - e.W : s), 1))); g.stroke(); };
    g.strokeStyle = theme.ink; g.lineJoin = 'round'; g.lineWidth = ph ? 1.6 : 2.5; if (a1 > 60) stairs(a1); if (v.stairs > 0) { g.lineWidth = ph ? 3.4 : 6; stairs(lerp(60, a1, v.stairs)); }

    // the people: they walk at the tips of their ribbons; who dies becomes a dot, who leaves alive stays standing on the edge
    const come = smooth((v.flat - 0.98) * 50);
    for (const e of E) { const k = q(e), y = F.y(under(e.i, Math.min(a1, k > 0 ? e.age : a1))) - 1, x = F.x(Math.min(a1, k > 0 ? e.age : a1)) + step;
      if (!k) person(g, x, y, tall, 60, theme.age(a1), { alpha: come });
      else if (e.died) { const s = smooth(k / 0.45); person(g, lerp(x, F.x(e.age), s), y, lerp(tall, 7, s), 60, theme.age(e.age), { alpha: 1 - s }); dot(g, F.x(e.age), F.y(e.S - e.W), (ph ? 3.6 : 7) * s, theme.age(e.age), theme.ground, 2); }
      else { const s = ease.inOut(clamp(k / 0.3)); person(g, lerp(x, F.x(e.age), s), lerp(y, F.y(e.S) - (ph ? 1 : 2), s) - Math.sin(Math.PI * s) * 14, tall, 60, theme.age(e.age)); }
    }
    if (last === E.at(-1)) trail(g, F.x(last.age) + 6, F.y(S), 0, theme.ink, smooth(q(last)), ph ? 1.4 : 2.2);
    said(g, S, now, tall); sums(g);
    g.restore();
  }

  /** words beside the pile: what just happened, how many are left, for how many people each of them now speaks */
  function said(g, S, now, tall) {
    const ph = ctx.phone, k = 1 - Math.min(1, v.stairs * 3), size = ph ? 13 : 16, mid = !ph && (ctx.compact || F.h < 420), two = ctx.compact || F.h < 620;
    const x = ctx.box.r, y = F.top + (ph ? 24 : mid ? 40 : 84), big = ph ? 34 : mid ? 56 : 76, y1 = y + (ph ? 17 : mid ? 23 : 28), y2 = y + (ph ? 35 : mid ? 44 : 54);
    const taken = k > 0 ? [[big * 2.3, y - big * 0.72, y], [ph ? 51 : 70, y1 - 14, y1 + 1], [two ? size * 5.2 : 251, y2 - size * 0.8, y2 + 2], [size * 6.1, y2 + size * 0.4, y2 + size * 1.15 + 4]].map(([w, a, b]) => [x - w, a, x, b]) : []; // what the words at the upper right cover
    const room = (l, a, w, b) => l + w < x + (ph ? 17 : 12) && !taken.some(t => l + w > t[0] - 2 && l < t[2] + 2 && b > t[1] && a < t[3]) && taken.push([l, a, l + w, b]);
    for (const e of now) { // where there is room the first death and the first departure keep their captions
      const a = smooth(q(e) * 4) * ((e === E[0] && F.x(E[1].age) - F.x(e.age) > 58) || (e === E[1] && (!ctx.compact || k === 1)) ? 1 : k * (1 - smooth((q(e) - 0.8) / 0.2))), o = { size, weight: 600, color: theme.ink, alpha: a, halo: theme.ground, leading: 1.1 }; if (a <= 0.004) continue;
      if (e.died) { const l = F.x(e.age) + (ph ? 7 : 13), b = F.y(e.S - e.W * 0.4) - (ph ? 1 : 3); if (room(l, b - size * 0.5, size * 2.25, b + size * 1.1 + 2)) block(g, ['dies', `at ${Math.floor(e.age)}`], l, b, o); continue; }
      const words = ['last seen', `at ${Math.floor(e.age)}`], m = F.x(e.age), l = m + (ph ? 9 : 16), b = F.y(e.S) - (ph ? 6 : 17), c = F.y(e.S) - tall - size * 0.7, d = size * 1.1, p = E[E.indexOf(e) - 1], h = Math.max(m, p?.died ? F.x(p.age) + size * 2 + 5 : 0);
      const beside = room(l, b - size * 0.8, size * 6.35, b + 3), stacked = !beside && room(l, b - d - size * 0.8, size * 4, b + 3), above = !beside && !stacked && room(h - size * 2, c - d - size * 0.8, size * 4, c + 3); // on the right of the person, in one line or in two, or else over the head
      if (above) block(g, words, h, c - d, { ...o, align: 'center' }); else if (stacked) block(g, words, l, b - d, o); else if (beside) text(g, words.join(' '), l, b, o);
    }
    if (k <= 0) return; g.save(); g.globalAlpha *= k;
    let each = 1; for (const f of GIFTS) for (let i = 0; i < f.heirs; i++) each += (12 * f.W * got(f, i)) / f.heirs ** 2;
    text(g, fmt.pct(S), x, y, { size: big, weight: 800, face: 'display', color: theme.ink, align: 'right' }); text(g, 'still alive', x, y1, { size: ph ? 13 : 18, weight: 600, color: theme.ink, align: 'right' });
    const who = now.length > 10 ? 'the last ribbon' : 'each ribbon', much = `speaks for ${fmt.num(each, 1)}`; block(g, each < 1.005 ? ['one ribbon,', 'one person'] : two ? [who, much] : [`${who} ${much} people`], x, y2, { size, color: theme.ink2, align: 'right', leading: 1.15 });
    const e = E.at(-1); if (q(e) > 0 && !ph) { const o = { size: 16, weight: 600, color: theme.ink, align: 'right', alpha: smooth(q(e) * 2), leading: 1.15 }; text(g, 'own weight', F.x(e.age) - 12, F.y(W0 / 2) + 5, o); block(g, ['taken over from', 'those who left'], F.x(e.age) - 12, F.y(0.23), o); }
    g.restore();
  }

  /** the arithmetic of the staircase: each death multiplies by the share who got past it */
  function sums(g) {
    if (v.stairs <= 0.01) return; const ph = ctx.phone, size = ph ? 13 : ctx.compact ? 15 : 19, to = 60 + 19.5 * v.stairs, bold = { weight: 800, face: 'display', color: theme.ink }, small = ctx.compact, under = small || F.x(E[2].age) - F.x(E[0].age) < 125; let tread = 60;
    for (const e of E) { const alpha = smooth((to - e.age) / 1.2); if (!e.died || alpha <= 0) continue;
      const x = F.x(e.age) - (ph ? 5 : 12), y = Math.max(F.y(e.S - e.W / 2), F.y(e.S) + size * 1.35), w = size * (e.r > 9 ? 1.25 : 0.75), o = { size, weight: 700, color: theme.ink, align: 'center', alpha };
      if (!under) { text(g, e.r - 1, x - w / 2, y - size * 0.28, o); text(g, e.r, x - w / 2, y + size * 0.98, o); line(g, x - w, y + 1, x, y + 1, theme.a('ink', alpha), 1.8); text(g, '×', x - w - 6, y + size * 0.38, { ...o, align: 'right' }); }
      else if (!ph || tread > 60) text(g, `×${e.r - 1}/${e.r}`, F.x(tread) + (ph ? 5 : small ? 11 : tread > 60 ? 11 : 3), F.y(e.S) + (ph ? 34 : small ? 42 : tread > 60 ? 49 : 30), { size: small ? size : 15, weight: 600, color: theme.ink, alpha }); // on a small stage the sum stands under the number that it changes
      text(g, ctx.box.w < 290 ? String(Math.round(100 * (e.S - e.W))) : fmt.pct(e.S - e.W), F.x(e.age) + (ph ? 5 : 11), F.y(e.S - e.W) + size * (ph ? 1.35 : 1.5), { size: ph ? 14 : small ? 17 : 21, ...bold, alpha }); tread = e.age;
    }
  }

  // ---------------------------------------------------------------- curves over age
  /** a survival curve falls in steps; H has a value for every quarter of a year */
  const steps = (g, H, to) => { g.beginPath(); g.moveTo(F.x(60), F.y(H[0])); for (let j = 1; j <= 160 && 60 + j / 4 <= to; j++) { const x = F.x(60 + j / 4); g.lineTo(x, F.y(H[j - 1])); g.lineTo(x, F.y(H[j])); } };
  const draw = (g, H, to, color, width) => { steps(g, H, to); g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(); };
  const shade = (g, H, to, alpha) => { steps(g, H, to); g.lineTo(F.x(to), F.y(0)); g.lineTo(F.x(60), F.y(0)); g.closePath(); g.fillStyle = over(g, alpha); g.fill(); };
  /** lives laid flat under a curve, {a, e, u, died}: a finished one reaches the curve and ends in a dot, an unfinished one stops short of it */
  function lives(g, list, width, r) {
    g.beginPath(); for (const p of list) { const y = F.y(p.u); g.moveTo(F.x(p.a), y); g.lineTo(F.x(p.e), y); } g.strokeStyle = over(g); g.lineWidth = width; g.lineCap = 'butt'; g.stroke();
    for (const p of list) p.died ? dot(g, F.x(p.e), F.y(p.u), r, theme.age(p.e), theme.ground, 1) : trail(g, F.x(p.e), F.y(p.u), 0, theme.age(p.e), 1, r * 0.46);
  }

  // step 4: everybody
  function crowd(g) {
    if (v.crowd <= 0.01) return; const ph = ctx.phone, c = v.c, H = survival(c), to = at(D.to, c), x = clamp(c - 1861, 0, 19), j = Math.min(18, x | 0), se = a => lerp(D.se[j][a], D.se[j + 1][a], x - j) / 1e4, n = Math.floor(to) - 59, side = (a, s) => clamp(H[a * 4] + s * 1.96 * se(a));
    g.save(); g.globalAlpha = v.crowd; shade(g, H, to, 0.14);
    lives(g, P.filter(p => c - p.t + 60 > p.a).map(p => { const now = c - p.t + 60; return { a: p.a, u: p.u, e: Math.min(p.end, now), died: p.died && p.end <= now }; }), ph ? 1.2 : 1.9, ph ? 2 : 3.8);
    g.beginPath(); for (let a = 0; a < n; a++) g.lineTo(F.x(60 + a), F.y(side(a, 1))); for (let a = n - 1; a >= 0; a--) g.lineTo(F.x(60 + a), F.y(side(a, -1))); g.closePath(); g.fillStyle = theme.a('ink', 0.2); g.fill();
    draw(g, H, to, theme.ink, ph ? 2 : 3); g.restore();
  }

  /** two answers on the age axis: they leave a mark for every year in which the study could have ended */
  function rows(g) {
    if (v.rows <= 0.01) return; const ph = ctx.phone, c = v.c, y0 = F.base + (ph ? 35 : 52), gap = ph ? 21 : 40, m = at(D.median, c), x = F.x(m); g.save(); g.globalAlpha = v.rows;
    line(g, F.l, F.y(0.5), x, F.y(0.5), theme.ink, 1); line(g, x, F.y(0.5), x, y0, theme.ink, 1); dot(g, x, F.y(0.5), ph ? 4 : 6, theme.ink, theme.ground, 2);
    [[D.median, 82.6, ph ? 'half pass' : 'half of them pass this age'], [D.dead, 69, ph ? 'average of the dead' : 'average age of those who died']].forEach(([list, at0, what], i) => {
      const y = y0 + i * gap, now = at(list, c); if (!i) { g.strokeStyle = theme.a('ink', 0.35); g.lineWidth = ph ? 5 : 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(F.x(at(D.lo, c)), y); g.lineTo(F.x(at(D.hi, c)), y); g.stroke(); }
      for (let t = 1861; t <= c + 1e-6; t++) dot(g, F.x(at(list, t)), y, ph ? 1.6 : 2.6, theme.a('ink', 0.55)); dot(g, F.x(now), y, ph ? 4.5 : 7.5, theme.age(now), theme.ink, 2);
      const w = text(g, fmt.num(now, 1), F.x(at0), y + (ph ? 5 : 8), { size: ph ? 16 : 25, weight: 800, face: 'display', color: theme.ink }); text(g, what, F.x(at0) + w + (ph ? 6 : 10), y + (ph ? 5 : 7), { size: ph ? 13 : 16, color: theme.ink2 });
    });
    g.restore();
  }

  // step 5: married and never married
  function groups(g) {
    if (v.groups <= 0.01) return; const ph = ctx.phone, h = v.h, size = ph ? 14 : 18, name = { size, weight: 700, color: theme.ink, halo: theme.ground }; g.save(); g.globalAlpha = v.groups;
    draw(g, WED, D.toMarried, over(g), ph ? 3 : 5); draw(g, SOLO, D.toNever, theme.ink, ph ? 1.8 : 2.5);
    curve(g, Math.round((D.toMarried - 60) * 4) + 1, j => [F.x(60 + j / 4), F.y(WED[j] ** h)], theme.accent, ph ? 1.6 : 2.5);
    text(g, 'married', F.x(83) + 10, F.y(heightAt(WED, 83)) - (ph ? 4 : 6), name); const a = ph ? 78 : 71.5; text(g, 'never married', F.x(a) - 12, F.y(heightAt(SOLO, a)) + (ph ? 14 : 20), { ...name, align: 'right' });
    const x = ctx.box.r, y = F.top + (ph ? 62 : Math.min(90, F.h * 0.3)); text(g, `× ${fmt.num(h, 2)}`, x, y, { size: ph ? 36 : Math.min(84, F.h * 0.28), weight: 800, face: 'display', color: theme.accent, align: 'right' }); block(g, ph ? ['the death rate', 'of the married'] : ['the death rate of the married', ...(Math.abs(h - HR) < 0.03 ? ['gives the curve of the never-married'] : [])], x, y + (ph ? 17 : 30), { size: ph ? 13 : Math.min(17, F.h * 0.07), color: theme.ink, align: 'right' });
    [[60, 70], [70, 80], [80, 100]].forEach(([a, b], i) => { const x0 = F.x(a) + 4, x1 = F.x(b) - 4, yy = F.base + (ph ? 28 : 40); g.strokeStyle = theme.ink3; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0, yy + 6); g.lineTo(x1, yy + 6); g.lineTo(x1, yy); g.stroke(); text(g, fmt.num(D.ratio.neverByAge[i][0], 2), (x0 + x1) / 2, yy + (ph ? 23 : 32), { size: ph ? 15 : 22, weight: 800, face: 'display', color: theme.accent, align: 'center' }); });
    text(g, ph ? 'the ratio in each stretch of age alone' : 'the same ratio, measured in each stretch of age alone', F.l, F.base + (ph ? 74 : 100), { size: ph ? 13 : 15, color: theme.ink2 });
    g.restore();
  }

  // ---------------------------------------------------------------- step 6: a hundred studies
  // The same random numbers serve every setting, so that a slider moves the results instead of drawing new ones.
  const luck = new Float32Array(STUDIES * POOL * 3), LIFE = Float32Array.from({ length: 2001 }, (_, i) => ageWhen(TRUE, 1 - i / 2000)), X = ctx.series(2 * STUDIES, 70), Y = ctx.series(2 * STUDIES); let R = [];
  const shuffle = seed => { const r = demog.rng(seed); for (let i = 0; i < luck.length; i++) luck[i] = r(); };
  function run(dur) {
    R = Array.from({ length: STUDIES }, (_, s) => { // half = the age that half pass by Kaplan and Meier's method, mean = the average age of the dead; either may be missing
      const list = [], ends = [], died = []; let sum = 0, dead = 0;
      for (let i = 0; i < st.n; i++) {
        const j = (s * POOL + i) * 3, dies = LIFE[Math.round(luck[j] * 2000)], wait = (-Math.log(1 - luck[j + 2]) * 100) / (st.drop || 1e-9), well = st.ill ? Math.max(0, dies - ILL - 60) : 1e9;
        const e = Math.min(dies, 60 + (wait < well ? wait : well + (wait - well) / OFTEN), 60 + st.L - luck[j + 1] * ENTRY), d = e === dies; list.push({ a: 60, e, u: 1 - luck[j], died: d }); ends.push(e); died.push(d); if (d) { sum += e; dead++; }
      }
      const km = demog.kaplanMeier(ends, died), half = km.find(k => k.S <= 0.5); return { list, km, to: Math.max(...ends), dead, half: half ? half.t : NaN, mean: sum / dead };
    });
    settle(dur);
  }
  const high = () => (0.46 * ctx.box.h - (ctx.phone ? 24 : 34)) / 2, slim = () => !ctx.phone && (ctx.compact || high() < 102), big = () => (ctx.phone ? 2.2 : slim() ? 3.2 : 4.4), deep = row => (!ctx.phone ? 4 : high() > 50 ? 5 : 4 - row); // slim: a row too low for a caption of two lines
  const lean = row => ctx.phone && row && high() < 60, year = () => (F.r - F.l) / 40, beside = row => (lean(row) ? F.r - 135 : Math.min(F.l + 26 * year(), slim() ? ctx.box.r - 214 : 1e9)); // where the words begin; lean: on a low phone the second caption is one line, so that the studies that cannot answer have room below it
  const rise = row => (slim() ? (row ? 16 : -8) : lean(row) ? 12 : row ? 14 : ctx.phone ? -10 : -20), fall = row => (lean(row) ? 21 : ctx.phone ? 37 : slim() ? 32 : 60); // how high a caption may stand in its row, and how far below it the number
  /** every study finds its place in both piles; one that cannot answer stands at the right-hand end. The hundred answers are summed up by the one in the middle */
  function settle(dur = 400) {
    const w = (2 * big() + 0.6) / year(), x = [], y = [];
    ['half', 'mean'].forEach((key, row) => { const n = {}, all = R.map(s => (s[key] === s[key] ? s[key] : 999)).sort((p, q) => p - q), old = 60 + (beside(row) - F.l - 8) / year(); let k = 0, most = 1, under = 0; R.forEach((s, i) => { const ok = s[key] === s[key], bin = ok ? Math.round(s[key] / w) : 'none', j = n[bin] ? n[bin]++ : (n[bin] = 1) - 1; if (ok) { k++; most = Math.max(most, j + 1); if (bin * w > old) under = Math.max(under, j + 1); } x[row * STUDIES + i] = ok ? bin * w : 99.6 - Math.floor(j / deep(row)) * w; y[row * STUDIES + i] = ok ? j : j % deep(row); }); const m = (all[STUDIES / 2 - 1] + all[STUDIES / 2]) / 2; st.mean[row] = m < 200 ? m : NaN; if (!row) st.none = STUDIES - k; st.pack[row] = Math.min(2 * big() + 0.6, (high() * 0.86) / most, under > 1 ? (high() - rise(row) - fall(row) - 2 * big() - 2) / (under - 1) : 1e9); st.pile[row] = Math.max(deep(row) * (2 * big() + 0.6), (under - 1) * st.pack[row] + 2 * big() + 1); });
    X.to(x, { dur, ease: 'out' }); Y.to(y, { dur, ease: 'out' }); tell();
  }
  const tell = () => { if (ctx.step !== LAST) return; const [km, mean] = st.mean.map(m => (m ? fmt.num(m, 1) : 'no answer')); ctx.describe(`A hundred simulated studies as two piles of dots. The age that half pass, by Kaplan and Meier: ${km}. The average age of those who died: ${mean}. The truth: half pass 76. ${verdictOf(ageWhen(TRUE, 0.5))}`); };
  const shown = () => (v.rain < 1 ? Math.min(STUDIES - 1, Math.floor(v.rain * STUDIES)) : st.pick);
  const ground = row => ctx.box.b - (1 - row) * high() - 2;

  /** what the settings have shown, in one line on the stage: the answer to the task, or why something went wrong */
  function verdictOf(truth) {
    const [km, mean] = st.mean; if (!km) return `Too few endings: ${st.none} of 100 curves never fall to half.`;
    if (st.ill && km - truth > 1) return 'Now both answers are wrong: those who stay are healthier than those who left.';
    return Math.abs(mean - truth) < 1 ? `Found. ${st.drop ? 'Hardly anybody' : 'Nobody'} leaves, and after ${st.L} years nearly every story has its ending.` : '';
  }

  function play(g) {
    if (v.play <= 0.01 || !R.length) return; const ph = ctx.phone, me = shown(), s = R[me], half = ageWhen(TRUE, 0.5), xh = F.x(half), n = v.rain < 1 ? me : STUDIES;
    g.save(); g.globalAlpha = v.play;
    const path = r => { g.moveTo(F.x(60), F.y(1)); let y = 1; for (const k of r.km) if (k.t) { g.lineTo(F.x(k.t), F.y(y)); g.lineTo(F.x(k.t), F.y((y = k.S))); } g.lineTo(F.x(r.to), F.y(y)); };
    g.beginPath(); for (let i = 0; i < n; i++) path(R[i]); g.strokeStyle = theme.a('ink', 0.1); g.lineWidth = 1; g.stroke();
    lives(g, s.list, clamp((F.h / st.n) * 0.4, 0.8, ph ? 1.4 : 2.4), clamp((F.h / st.n) * 0.5, 1.2, ph ? 1.8 : 3.4));
    draw(g, TRUE, 97, theme.accent, ph ? 1.8 : 2.5); g.beginPath(); path(s); g.strokeStyle = theme.ink; g.lineWidth = ph ? 2 : 3; g.stroke();
    line(g, F.l, F.y(0.5), xh, F.y(0.5), theme.accent, 1); line(g, xh, F.y(0.5), xh, ground(1), theme.accent, ph ? 1.5 : 2);
    text(g, 'the truth: half pass 76', F.x(77.6), F.y(0.5) + 1, { size: ph ? 13 : 16, weight: 600, color: theme.accent, halo: theme.ground });
    const tight = slim(), said = v.rain < 1 ? '' : verdictOf(half); if (said) block(g, said, ctx.box.r, F.top + Math.min(ph ? 6 : tight ? 14 : 78, F.h / 2 - (ph ? 64 : 50)), { width: ph ? 128 : tight ? 220 : 270, size: ph ? 13 : tight ? 15 : 18, weight: 600, color: theme.ink, align: 'right', leading: 1.2, halo: theme.ground });
    if (!(tight && said) && !ph) { text(g, `Study ${me + 1} of ${STUDIES}`, ctx.box.r, F.top + 14, { size: 18, weight: 700, color: theme.ink, align: 'right' }); text(g, `${s.dead} died, ${st.n - s.dead} unfinished`, ctx.box.r, F.top + 37, { size: 16, color: theme.ink2, align: 'right' }); }
    const k = v.rain < 1 ? smooth(v.rain * 4 - 3) : 1;
    [['Kaplan–Meier:', 'half pass'], lean(1) ? ['Average of the dead'] : ['Average age of', 'those who died']].forEach((what, row) => {
      const y0 = ground(row), top = y0 - high(), m = st.mean[row], xt = beside(row), roof = high() - st.pile[row] - (ph ? 4 : 6); // the words end above the studies that cannot answer and above those that answer with a high age
      const t2 = clamp(roof, rise(row) + fall(row), (ph ? 14 : tight ? 16 : 44) + fall(row)), t1 = t2 - fall(row); line(g, F.l, y0, F.r, y0, theme.rule, 1);
      const spot = i => { const j = row * STUDIES + i, p = clamp((v.rain * 1.3 - i / STUDIES) / 0.3); if (p > 0) dot(g, F.x(X.v[j]), lerp(y0 - high() * 0.95, y0 - big() - 1 - Y.v[j] * st.pack[row], ease.out(p)), big(), R[i][row ? 'mean' : 'half'] > 0 ? theme.age(X.v[j]) : theme.ink3, i === me ? theme.ink : null, 2); };
      for (let i = 0; i < STUDIES; i++) if (i !== me) spot(i); spot(me);
      const flat = !m && (ph ? row && roof < 45 : tight && roof < 32); block(g, !flat ? (tight ? [what.join(' ')] : what) : ph ? ['Average of the', 'dead: no answer'] : [`${what[0]} no answer`], xt, top + (flat && ph ? clamp(roof - 14, 10, 14) : t1), { size: ph ? 13 : 16, weight: 600, color: theme.ink, leading: 1.15 }); if (!flat) text(g, m ? fmt.num(m, 1) : 'no answer', xt, top + (m ? t2 : Math.min(t2, roof)), { size: (ph ? 22 : tight ? 30 : 40) * (m ? 1 : 0.7), weight: 800, face: 'display', color: theme.ink, alpha: k, halo: theme.ground });
      if (!row && st.none && m && !ph && !tight) block(g, [`${st.none} of 100`, 'cannot say'], F.r, y0 - deep(0) * (2 * big() + 0.6) - 23, { size: 15, color: theme.ink2, align: 'right', alpha: k, leading: 1.15 });
    });
    g.restore();
  }

  // ---------------------------------------------------------------- controls
  const until = sel => ui.scrub(ctx.controls(sel), { label: 'The study ends on 1 January', min: 1861, max: TO, value: TO, speed: 3, format: c => String(Math.floor(c + 1e-6)), on: c => { st.film = null; v.set({ c }); } });
  const ends = until('.ends'), film = ui.scrub(ctx.controls('.film'), { label: 'Age', min: 0, max: 1, step: 0.002, value: 1, speed: 1 / 16.5, format: t => String(Math.floor(E ? front(t) : 60)), on: t => { st.film = null; v.set({ tau: t }); } }), watch = until('.watch');
  const ratio = ui.range(ctx.controls('.ratio'), { label: 'Times the rate of the married', min: 1, max: 3, step: 0.01, value: HR, format: x => fmt.num(x, 2), on: h => v.set({ h }) });
  const box = ctx.controls('.play');
  ui.range(box, { label: 'Length of the study', min: 12, max: 40, step: 1, value: st.L, format: x => `${x} years`, on: x => { st.L = x; run(); } });
  ui.range(box, { label: 'People in it', min: 10, max: POOL, step: 10, value: st.n, on: x => { st.n = x; run(); } });
  const drop = ui.range(box, { label: 'Leave every year', min: 0, max: 15, step: 1, value: st.drop, format: x => x + '%', on: x => { st.drop = x; run(); } });
  ui.toggle(box, { label: 'The ill leave six times as often', value: false, on: b => { st.ill = b; if (b && !st.drop) drop.set((st.drop = 3)); run(900); } });
  ui.button(box, { label: 'Another hundred studies', icon: 'again', on: () => { shuffle(++st.seed); run(0); v.set({ rain: 0 }); v.to({ rain: 1 }, { dur: 2800, ease: 'linear' }); } });

  // ---------------------------------------------------------------- pointer
  const nearest = p => { let best = -1, d = 14; for (let j = 0; j < 2 * STUDIES; j++) { const row = +(j >= STUDIES), e = Math.hypot(F.x(X.v[j]) - p.x, ground(row) - big() - 1 - Y.v[j] * st.pack[row] - p.y); if (e < d) { d = e; best = j % STUDIES; } } return best; };
  const bend = p => { const a = clamp(L && 60 + ((p.x - F.l) / (F.r - F.l)) * 40, 63, 88), h = clamp(Math.log(clamp((F.base - p.y) / F.h, 0.001, 0.999)) / Math.log(heightAt(WED, a)), 1, 3); v.set({ h }); ratio.set(h); };
  const onEdge = p => ctx.step === 1 && Math.abs(p.x - L.x(v.c)) < 26 && p.y > L.y(62 + v.c - FROM), onBend = p => ctx.step === 5 && p.x > F.x(62) && p.x < F.x(90) && Math.abs(p.y - F.y(heightAt(WED, 60 + ((p.x - F.l) / (F.r - F.l)) * 40) ** v.h)) < 24;
  function read(p) {
    if (ctx.step === LAST) { const s = nearest(p); if (s >= 0) st.pick = s; ctx.cursor(s >= 0 ? 'pointer' : ''); return; }
    ctx.cursor(onEdge(p) || onBend(p) ? 'grab' : ''); const a = 60 + ((p.x - F.l) / (F.r - F.l)) * 40; if ((ctx.step !== 4 && ctx.step !== 5) || a < 60 || a > 95 || p.y > F.base || p.y < F.top) return ctx.tip.hide();
    const pc = S => fmt.pct(heightAt(S, a)); ctx.tip.show(p.x, p.y, `<b>Past ${Math.floor(a)}</b><br>${ctx.step === 4 ? `${pc(survival(v.c))} of those who reach 60` : `married ${pc(WED)}, never married ${pc(SOLO)}`}`);
  }
  ctx.onPointer({ move: read, tap: read, leave: () => ctx.tip.hide(), grab: p => { if (onEdge(p)) { ends.play(false); return 'x'; } if (onBend(p)) return 'bend'; }, drag: p => { ctx.tip.hide(); if (ctx.step === 1) ends.set(clamp(FROM + 20 * Math.max(0, (p.x - L.x(FROM)) / L.wide) ** 2, 1861, TO), true); else bend(p); }, drop: () => ctx.step === 1 && ends.set(Math.round(v.c), true) });

  // ---------------------------------------------------------------- steps
  const SAY = ['Life lines of old people in the Sundsvall district, 1860 to 1880. More than half of them are cut off when the study ends on 1 January 1880.', 'The people who turned 60 during the study. The average age of those who died climbs from 60 to 67 the longer the study lasts.', 'Twelve lives lie on top of each other as ribbons. When a person leaves alive, the ribbon is cut into slices that make the others thicker.', 'The upper edge of the pile is a staircase: 100, 92, 83, 71, 57 and 38%.', 'The survival curve of all 4,603 people: half of those who reach 60 pass 76. The average age of those who died is 67.', 'Two survival curves. Raising the death rate of the married by 49% turns their curve into that of the never-married.', 'A hundred simulated studies as two piles of dots. The average ages of the dead lie far below the truth, the Kaplan–Meier answers lie around it.'];
  const pick = (i, ...on) => +on.includes(i);
  function step(i, prev) {
    const near = prev >= 0 && Math.abs(i - prev) === 1, dur = near ? 900 : 0, fresh = prev < i && !ctx.still; // whoever comes from below, or without motion, sees the end of the film
    for (const s of [ends, film, watch]) s.play(false); st.film = null; ctx.tip.hide(); ctx.cursor(''); ctx.describe(SAY[i]); tell();
    v.to({ lex: pick(i, 0, 1), zoom: +(i > 0), old: pick(i, 0), needle: pick(i, 1), frame: +(i > 1), rib: pick(i, 2, 3), wide: +(i > 3), low: i === LAST ? 0.46 : i > 3 ? 0.14 : 0, crowd: pick(i, 4), rows: pick(i, 4), groups: pick(i, 5), play: pick(i, LAST) }, { dur });
    v.to({ flat: +(i > 1) }, { dur: i === 2 && near ? 1900 : dur, ease: 'linear' }); v.to({ stairs: pick(i, 3) }, { dur: i === 2 ? 400 : dur });
    v.set({ c: v.c, tau: v.tau }); v.to({ c: TO, tau: 1, open: 1 }, { dur: near ? 500 : 0 }); ends.set(TO); watch.set(TO); film.set(1); // everything at its end, then rewind what this step tells
    if (i === 5) v.set({ h: fresh ? 1 : HR });
    if (!fresh) return;
    if (i === 0) { v.set({ c: FROM, open: 0 }); v.to({ c: TO }, { dur: 4600, delay: 300, ease: 'linear' }); v.to({ open: 1 }, { dur: 700, delay: 4950, ease: 'out' }); }
    if (i === 1 || i === 4) { v.to({ c: 1861 }, { dur: 900, delay: 1000 }); st.film = [2100, i === 1 ? ends : watch, 1861]; }
    if (i === 2) { v.set({ tau: 0 }); film.set(0); st.film = [2100, film, 0]; }
    if (i === 3) { v.set({ stairs: 0 }); v.to({ stairs: 1 }, { dur: 3200, delay: near ? 600 : 0, ease: 'linear' }); }
    if (i === 5) v.to({ h: HR }, { dur: 2400, delay: 1300 });
    if (i === LAST) { v.set({ rain: 0 }); v.to({ rain: 1 }, { dur: 2800, delay: near ? 700 : 0, ease: 'linear' }); }
  }
  function frame() {
    if (st.film && ctx.stepTime > st.film[0]) { const [, s, from] = st.film; s.set(ctx.still ? 1e9 : from, true); s.play(!ctx.still); } // motion switched off before the film began: its last picture
    const g = ctx.g; aim(); g.clearRect(0, 0, ctx.W, ctx.H);
    if (ctx.step === 5) ratio.set(v.h);
    axes(g); lexis(g); pile(g); crowd(g); rows(g); groups(g); play(g);
    return !!st.film;
  }
  ctx.numbers(() => {
    const i = ctx.step, one = x => (x ? fmt.num(x, 1) : 'no answer'), pc = s => fmt.pct(s, 1);
    if (i === 2 || i === 3) return { caption: 'Twelve simulated lives and the pile they make', head: ['Last seen at', 'What happened', 'Followed until then', 'Each speaks for', 'Still alive afterwards'], rows: E.map(e => [one(e.age), e.died ? 'died' : 'left alive', e.r, fmt.num(12 * e.W, 2), pc(e.died ? e.S - e.W : e.S)]) };
    if (i === 5) return { caption: 'Share still alive among people who reach 60, Sundsvall district, 1860 to 1880', head: ['Age', 'Married', 'Never married', `Married, at ${fmt.num(v.h, 2)} times the rate`], rows: [60, 65, 70, 75, 80, 85].map(a => [a, pc(heightAt(WED, a)), pc(heightAt(SOLO, a)), pc(heightAt(WED, a) ** v.h)]) };
    if (i === LAST) return { caption: `One hundred simulated studies of ${st.n} people over ${st.L} years; the truth is ${one(ageWhen(TRUE, 0.5))}`, head: ['Study', 'Died', 'Unfinished', 'Half pass', 'Average of the dead'], rows: R.map((s, k) => [k + 1, s.dead, st.n - s.dead, one(s.half), one(s.mean)]) };
    return { caption: 'What the registers of the Sundsvall district say if the study ends on 1 January of a year. The two averages are for people who turned 60 during the study', head: ['Study ends', 'People', 'Deaths', 'Average age of the dead', 'All counted as dead', 'Half pass (Kaplan–Meier)', '95% interval'], rows: D.ends.map((y, k) => [y, fmt.int(D.n[k]), fmt.int(D.deaths[k]), one(D.dead[k]), one(D.all[k]), one(D.median[k]), `${one(D.lo[k])} to ${one(D.hi[k])}`]) };
  });
  function you() { const a = Math.floor(ctx.you.age() ?? -1); ctx.out('plus', a > 0 ? `you are a ${a}+, last seen today` : '72+ was alive at 72 when last seen'); ctx.$('[data-out="plus"]').classList.toggle('mine', a > 0); } // the reader's own story is unfinished, too
  you();

  function resize() { people(); aim(); if (R.length) settle(0); }
  resize(); shuffle(st.seed); run(0);
  return { step, frame, resize, you };
}
