// Opening picture and chapter 1: the Lexis diagram.
// World coordinates are (t, a) = (calendar year, age). One camera looks at them with the same scale on both axes,
// so every life runs at 45 degrees at every zoom level.

import { clamp, lerp, ease, follow, fmt, font, text, block, line, dot, person, ageGradient, callout, roundRect, h, rgba, data, demog, TODAY, outlook, beside } from '../kit/index.js';
import { askYou, goOn } from '../kit/app.js';

const FROM = 1751, NOW = TODAY;
const CAST = {
  anna: { name: 'Anna', b: 1900.3, end: 84.4 },
  karl: { name: 'Karl', b: 1902.4, end: 2.1 },
  elsa: { name: 'Elsa', b: 1896.6, end: 97.2 },
  nils: { name: 'Nils', b: 1879.5, end: 24.1, leaves: true },
  mirjana: { name: 'Mirjana', b: 1944.3, start: 24.2, end: 77.6 },
};

/** of 100 Swedes born in that year, how many turned 65: cohort life tables of the Human Mortality Database, both sexes (37.64 and 77.47) */
const REACH65 = { 1820: 38, 1930: 77 }, RUN = 1.12; // time runs a little beyond today (1), so that the last people can settle

export default async function line_(ctx) {
  const { theme } = ctx;
  const { lives: raw } = await data.load('lives'), N = raw.n;
  // birth, lifespan; the order is shuffled, so any prefix is an unbiased sample
  const B = new Float32Array(N), D = new Float32Array(N); let acc = 0;
  for (let i = 0; i < N; i++) { acc += raw.b[i]; B[i] = acc / 100; D[i] = raw.d[i] / 100; }

  const v = ctx.values({ t: 1920, a: 48, ls: Math.log(5.6), crowd: 1, few: 0, cast: 0, others: 0, movers: 0, axes: 0, period: 0, age: 0, cohort: 0, title: 1, slide: 0, T: 1950, A: 65, C: 1900, you: 1, lean: 0, cap: 1,
    dim: 0, drop: 1, th: 90, pt: 1950, pa: 65, split: 0, run: 0, climb: 0, counts: 0 }); // the knife: how far it has fallen, its angle (90 = a period, 0 = an age, 45 = a cohort), the point (year, age) it turns about, the width of the band; then time that runs along it
  const cur = { life: 0, told: -1, toldT: -9e9, hover: -1, mode: 'period', row: 0 };
  let hero, SAMPLE = [], sweep0 = null;

  // ---------------------------------------------------------------- camera
  const cam = { s: 5, X: t => t, Y: a => a, T: x => x, A: y => y };
  function aim() {
    const b = ctx.box, s = Math.exp(v.ls), t0 = v.t, a0 = v.a;
    cam.s = s; cam.X = t => b.cx + (t - t0) * s; cam.Y = a => b.cy - (a - a0) * s; cam.T = x => t0 + (x - b.cx) / s; cam.A = y => a0 - (y - b.cy) / s;
  }
  /** camera that shows years t0..t1 and ages a0..a1 inside the free part of the stage */
  function fit(t0, t1, a0, a1, pad = { l: 34, r: ctx.box.w < 345 && ctx.step < 3 ? 24 : 14, t: 10, b: 34 }) { // on a narrow phone “84 years” needs more room before the rail
    const b = ctx.box, w = b.w - pad.l - pad.r, k = b.h - pad.t - pad.b, s = Math.min(w / (t1 - t0), k / (a1 - a0));
    return { t: (t0 + t1) / 2 + (pad.r - pad.l) / 2 / s, a: (a0 + a1) / 2 + (pad.t - pad.b) / 2 / s, ls: Math.log(s) };
  }
  function heroCam() {
    const { W, H, box: b } = ctx, base = ctx.compact ? (beside() ? H - 82 : H * 0.9) : H * 0.925, top = ctx.compact ? H * (ctx.phone ? 0.36 : 0.34) : Math.max(H * 0.31, 236), s = (base - top) / 100, right = NOW + 20;
    return { t: right - (W - b.cx) / s, a: (base - b.cy) / s, ls: Math.log(s), s, base, right };
  }

  // ---------------------------------------------------------------- the big picture, painted once and revealed by the sweep
  function paintHero() {
    const { W, H, dpr } = ctx, c = heroCam(), X = t => ctx.box.cx + (t - c.t) * c.s, Y = a => c.base - a * c.s;
    const make = () => { const e = document.createElement('canvas'); e.width = W * dpr; e.height = H * dpr; const g = e.getContext('2d'); g.scale(dpr, dpr); return [e, g]; };
    const [past, g] = make(), [future, f] = make();
    g.strokeStyle = f.strokeStyle = ageGradient(g, theme, c.base, c.base - 100 * c.s, 0.78); g.lineWidth = f.lineWidth = Math.max(0.7, c.s * 0.17); g.globalCompositeOperation = 'multiply'; f.setLineDash([1.4, 4]);
    const n = Math.min(N, Math.round(N * clamp((W / c.s / 245) * 0.36 + (c.s / 5.6) * 0.1 - 0.02, 0.26, 0.5))), left = cam.T0 = c.t - ctx.box.cx / c.s;
    // 34 bundles of lines, then the dots at their ends. At the start they are painted a few at a time, so that the page never stops: the sweep has not reached them yet
    let k = 0;
    const next = () => {
      if (k < 34) {
        g.beginPath(); f.beginPath(); f.lineDashOffset = (k * 2.09) % 5.4; // staggered, or the dashes line up into a pattern
        for (let i = k; i < n; i += 34) {
          const b = B[i], d = D[i]; if (b + d < left - 2) continue;
          const e = Math.min(d, NOW - b), s = Math.max(0, FROM - b);
          if (e > s) { g.moveTo(X(b + s), Y(s)); g.lineTo(X(b + e), Y(e)); }
          if (b + d > NOW) { const s2 = Math.max(0, NOW - b); f.moveTo(X(b + s2), Y(s2)); f.lineTo(X(b + d), Y(d)); }
        }
        g.stroke(); f.stroke();
      } else {
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.95;
        for (let i = 0; i < n; i++) { const e = B[i] + D[i]; if (e > NOW || e < left) continue; g.fillStyle = theme.age(D[i]); g.beginPath(); g.arc(X(e), Y(D[i]), Math.max(0.9, c.s * 0.27), 0, 6.3); g.fill(); }
      }
      return ++k < 35;
    };
    const paint = all => { let j = 0, more; do more = next(); while (more && (all || ++j < 2)); if (!more) hero.paint = null; ctx.g.drawImage(past, 0, 0, 1, 1, 0, 0, 1, 1); ctx.g.drawImage(future, 0, 0, 1, 1, 0, 0, 1, 1); }; // (copying a pixel makes the browser do the work now)
    // the life that opens the page: long, over by now, and born about a fifth of the way across
    let first = 0, best = 1e9; for (let i = 0; i < n; i++) { const off = Math.abs(X(B[i]) - W * 0.2); if (off < best && D[i] > 80 && D[i] < 90 && B[i] > Math.max(left + 2, FROM + 1) && B[i] + D[i] < NOW - 2) { best = off; first = i; } }
    hero = { past, future, X, Y, n, left, paint, first, ...c };
  }

  // ---------------------------------------------------------------- small pieces
  /** where (time, age) is on the stage. With lean = 1 the picture is sheared until lives stand upright and dates run obliquely: Lexis's own version */
  const at = (t, a) => cam.X(t - v.lean * a);
  /** the ages stand left of the picture; where the text ends close to it, they need some of its room */
  const inset = () => (ctx.compact ? 24 : ctx.box.w < 660 ? 20 : 0);
  const grad = (g, alpha = 1) => ageGradient(g, theme, cam.Y(0), cam.Y(100), alpha);
  /** from one number of the calendar to the next: on a low phone twenty years are as narrow as their number */
  const years = s => (s > 1.8 ? 20 : 40);

  function grid(g, k) {
    if (k <= 0.01) return;
    const { W, H, box: b } = ctx, s = cam.s, stepT = s > 42 ? 1 : s > 16 ? 5 : s > 7.5 ? 10 : years(s), stepA = s > 42 ? 1 : s > 16 ? 5 : s > 5 ? 10 : 20;
    const y0 = cam.Y(0), x0 = b.x + inset();
    g.save(); g.globalAlpha *= k;
    for (let a = Math.max(0, Math.ceil(cam.A(H) / stepA) * stepA); a <= Math.min(110, cam.A(0)); a += stepA) { const y = cam.Y(a); line(g, x0, y, W, y, theme.rule, 1); if (y > 8) text(g, a === 0 ? 'age 0' : String(a), x0 - 8, y + 5, { size: 14, color: theme.ink2, align: 'right' }); }
    const aTop = cam.A(0); for (let t = Math.ceil(cam.T(x0) / stepT) * stepT; cam.X(t) < W + v.lean * aTop * s; t += stepT) { const x = cam.X(t); if (x > W && !v.lean) continue; if (y0 > 0) { g.save(); g.beginPath(); g.rect(x0, 0, W, H); g.clip(); line(g, x, Math.min(H, y0), at(t, aTop), 0, theme.rule, 1); g.restore(); } if (x > W - 36) continue; if (y0 + 24 < H + 10) text(g, String(t), x, y0 + 21, { size: 14, color: theme.ink2, align: 'center' }); }
    line(g, x0, y0, W, y0, theme.ink3, 1.5);
    g.restore();
  }

  function life(g, L, { upto = L.end, alpha = 1, width = 5, label = true, tip = true, note, side = 'end' } = {}) {
    if (alpha <= 0.01) return; const s = L.start || 0, e = Math.min(L.end, upto); if (e < s) return;
    g.save(); g.globalAlpha *= alpha;
    const x0 = cam.X(L.b + s), y0 = cam.Y(s), x1 = cam.X(L.b + e), y1 = cam.Y(e);
    line(g, x0, y0, x1, y1, grad(g), width); g.lineCap = 'round';
    if (L.start) dot(g, x0, y0, 7, theme.ground, theme.age(s), 1.5); else dot(g, x0, y0, 5, theme.age(0));
    const ended = upto >= L.end;
    if (tip) { if (!ended) person(g, x1, y1 + 2, clamp(cam.s * 1.3, 46, 76), e, theme.age(e)); else if (L.leaves) dot(g, x1, y1, 7, theme.ground, theme.age(e), 1.5); else dot(g, x1, y1, 7, theme.age(e), theme.ground, 2); }
    if (label && (ended || side === 'start')) {
      const L2 = note ?? `${Math.floor(L.end)} years`, big = { size: 18, weight: 700, color: theme.ink, halo: theme.ground }, small = { size: 15, color: theme.ink2, halo: theme.ground };
      if (side === 'start') { text(g, L.name, x0 + 14, y0 + 9, big); text(g, L2, x0 + 14, y0 + 27, small); }
      else if (side === 'before') { const x = Math.max(x1 - 12, L.leaves ? ctx.box.x + 112 : 0); text(g, L.name, x, y1 - (L.leaves ? 29 : 21), { ...big, align: 'right' }); text(g, L2, x, y1 - (L.leaves ? 12 : 4), { ...small, align: 'right' }); }
      else if (side === 'row') { const w = text(g, L.name, x1 + 13, y1 + 1, big); text(g, L2, x1 + 19 + w, y1 + 1, small); }
      else { text(g, L.name, x1 + 13, y1 - 3, big); text(g, L2, x1 + 13, y1 + 15, small); }
    }
    g.restore();
  }

  /** the reader's own line: solid to today; beyond, it gets paler as fewer of the people born that year are left */
  let mine = null;
  async function setYou(p) {
    mine = null; paintCTA(p); if (!p) return;
    const m = { b: p.born + 0.5, age: NOW - p.born - 0.5 }; mine = m; ctx.invalidate();
    try {
      const c = await data.country(p.country), o = outlook(c, p.born); if (mine !== m) return;
      m.left = a => (o.left.f(a) + o.left.m(a)) / 2; ctx.invalidate();
      paintCTA(p, `Of the people born that year in ${c.the} and alive today, half of the women are expected to pass ${Math.floor(o.f)}, half of the men ${Math.floor(o.m)}.`);
    } catch (e) { console.warn(e); }
  }
  function drawYou(g, X, Y, k, grow = 1, lean = 0, under = false) { // under: the name of a very old reader stands below the dot, because the title reaches down to it
    if (!mine || k <= 0.01 || mine.age < 0) return; g.save(); g.globalAlpha *= k;
    const a = mine.age * grow, x = X(mine.b + a * (1 - lean)), y = Y(a);
    line(g, X(mine.b), Y(0), x, y, theme.ground, 9); line(g, X(mine.b), Y(0), x, y, theme.you, 4);
    // the future: one dot after the other, each as strong as the share of the reader's year that is expected to be there still. The line thins out, it has no end
    if (mine.left && grow >= 1) { const da = Math.max(0.2, 7 / (Y(0) - Y(1)) / Math.SQRT2), k0 = g.globalAlpha; for (let b = a + da; b < 112; b += da) { const s = mine.left(b); if (s < 0.02) break; g.globalAlpha = k0 * s; dot(g, X(mine.b + b * (1 - lean)), Y(b), 1.7, theme.you); } g.globalAlpha = k0; }
    dot(g, x, y, 8, theme.you, theme.ground, 3); dot(g, X(mine.b), Y(0), 5, theme.you, theme.ground, 2);
    // left of the line; in Lexis's version the words of the cut stand at the left edge, and close to them the name goes to the other side
    const x0 = ctx.box.x + inset(), right = lean > 0.5 && x < x0 + 194, nx = right ? Math.max(x + 14, x0 + 126) : x - (under ? 40 : 14), ny = right ? y + 1 : under ? y + 24 : lift(y - 10); cur.name = { x: right ? nx - 6 : nx - 74, y: ny };
    if (grow >= 1) text(g, `You, ${Math.floor(mine.age)}`, nx, ny, { size: 18, weight: 700, color: theme.you, halo: theme.ground, align: right ? 'left' : 'right', haloWidth: 7 });
    g.restore();
  }
  /** the reader's name goes above the words beside the hundred people, where a small picture has both in one place */
  const lift = y => (v.counts > 0.01 && cam.s < 2.6 && Math.abs(y - cur.row) < 17 ? cur.row - 17 : y);

  // ---------------------------------------------------------------- the slices
  function pickSample() {
    // enough lives to read as a population, few enough to follow one by eye
    const want = ctx.compact ? 260 : 430; SAMPLE = [];
    for (let i = 0, n = 0; i < N && n < want; i++) if (B[i] + D[i] > 1849 && B[i] < NOW) { SAMPLE.push(i); if (B[i] < 2024) n++; } // the births of the years since come on top, so that the picture reaches up to today
  }
  const caughtBy = {
    period: () => { const T = v.T, r = []; for (const i of SAMPLE) { const a = T - B[i]; if (a >= 0 && a < D[i]) r.push([i, T, a]); } return r; },
    age: () => { const A = v.A, r = []; for (const i of SAMPLE) { const t = B[i] + A; if (D[i] > A && t > 1850 && t <= NOW) r.push([i, t, A]); } return r; },
    cohort: () => { const r = []; for (const i of SAMPLE) if (B[i] >= v.C && B[i] < v.C + 10) r.push([i, B[i], 0]); return r; },
  };

  /** the knife (or, with off, the second edge of the band) as [year, age, year, age]: a straight line through its pivot, as far as the picture goes. Raised by 1 - drop until its tip is above the stage */
  function edge(x0, off = 0) {
    const r = (v.th * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), up = (1 - v.drop) * (cam.A(0) + 10 / cam.s), pt = v.pt + off; let u0 = -400, u1 = 400;
    if (c > 1e-3) { u0 = Math.max(u0, (cam.T(x0) + v.lean * v.pa * (1 - clamp(v.th / 45)) - pt) / c); u1 = Math.min(u1, (NOW - pt) / c); }
    if (s > 1e-3) { u0 = Math.max(u0, (up - (8 / cam.s) * clamp((v.th - 45) / 45) - v.pa) / s); u1 = Math.min(u1, (up + 106 - v.pa) / s); }
    u1 = Math.max(u0, u1); return [pt + u0 * c, v.pa + u0 * s, pt + u1 * c, v.pa + u1 * s];
  }
  /** a hundred people, and how many of them came this far */
  function hundred(g, n, year, k, y, right) {
    if (k <= 0) return; const gap = 5.4, side = 10 * gap, lab = `born in ${year}`, big = 30, w = side + 10 + 82, x = right ? cam.X(year + 65) + 6 - w : cam.X(year + 65) - 2, top = y - side, a = clamp(k * 5); if (right) cur.row = y;
    g.save(); g.globalAlpha *= a; line(g, cam.X(year + 65), cam.Y(65), cam.X(year + 65), y + 4, theme.ink, 1.5);
    g.fillStyle = theme.a('ground', 0.45); for (const o of [8, 6, 4, 2]) { roundRect(g, x - o, top - o, w + 2 * o - 4, side + 2 * o, o + 2); g.fill(); } // the lives behind it grow pale
    for (let j = 0; j < 100; j++) { const on = j < n * ease.out(k); dot(g, x + ((j % 10) + 0.5) * gap, y - (((j / 10) | 0) + 0.5) * gap, on ? 2.3 : 1.3, on ? theme.age(65) : theme.ink3); }
    text(g, String(Math.round(n * ease.out(k))), x + side + 10, top + 23, { size: big, weight: 800, face: 'display', color: theme.ink }); text(g, 'of 100', x + side + 10, top + 39, { size: 14, weight: 600, color: theme.ink }); text(g, lab, x + side + 10, top + 54, { size: 14, weight: 600, color: theme.ink });
    g.restore();
  }

  /** all the lives, each up to its end or to today. They stand still while the knife is at work, so they are painted once, for the place where the camera comes to rest; on its way there, and while the picture leans over, the picture is moved */
  const crowd = ctx.plate(); let seat = null;
  function lives(g, alpha) {
    const { cx, cy } = ctx.box, s = cam.s, up = v.lean >= 1 ? 1 : 0, lean = v.lean - up; if (!seat || v.target('few') > 0) seat = { s: Math.exp(v.target('ls')), t: v.target('t'), a: v.target('a') };
    const z = s / seat.s, at = [z, 0, lean * z, z, cx + s * (seat.t - v.t - lean * seat.a) - z * cx - lean * z * cy, cy - s * (seat.a - v.a) - z * cy], rest = Math.abs(z - 1) < 1e-6 && !lean && Math.abs(at[4]) + Math.abs(at[5]) < 1e-3;
    g.globalAlpha = alpha; crowd(g, [up, seat.s, seat.t, seat.a], q => {
      const X = t => cx + (t - seat.t) * seat.s, Y = a => cy - (a - seat.a) * seat.s; q.strokeStyle = ageGradient(q, theme, Y(0), Y(100)); q.lineWidth = 1.7;
      for (const i of SAMPLE) { const s = Math.max(0, 1850 - B[i]), e = Math.min(D[i], NOW - B[i]); if (e <= s) continue; q.beginPath(); q.moveTo(X(B[i] + s * (1 - up)), Y(s)); q.lineTo(X(B[i] + e * (1 - up)), Y(e)); q.stroke(); }
    }, rest ? {} : { at });
  }

  let words = []; // what is written on a cut waits for marks()
  function slices(g) {
    const kP = v.period, kA = v.age, kC = v.cohort, dim = v.dim, few = v.few; words = []; if (few <= 0.01) return;
    const { box: b, W } = ctx, x0 = b.x + inset(), inC = i => B[i] >= v.C && B[i] < v.C + 10, till = lerp(v.C, NOW, v.climb); // till: the year that the colour in the band has reached
    g.save(); g.beginPath(); g.rect(x0 - 2, 0, W, ctx.H); g.clip(); g.lineCap = 'butt'; g.strokeStyle = grad(g);
    const pale = few * lerp(lerp(0.62, 0.3, dim), 0.14, kC); lives(g, pale);
    if (kC > 0.01) for (const pass of [1, 2]) for (const i of SAMPLE) { // the cohort is drawn on top, everything else recedes
      if (!inC(i)) continue; const s = Math.max(0, 1850 - B[i]), e = Math.min(D[i], (pass === 2 ? till : NOW) - B[i]); if (e <= s) continue;
      g.globalAlpha = pass === 2 ? few * kC : 1 - (1 - few * lerp(lerp(0.62, 0.3, dim), 0.22, kC)) / (1 - pale); g.lineWidth = pass === 2 ? 3 : 1.7; g.beginPath(); g.moveTo(at(B[i] + s, s), cam.Y(s)); g.lineTo(at(B[i] + e, e), cam.Y(e)); g.stroke();
    }
    for (const i of SAMPLE) { const e = B[i] + D[i]; if (e < NOW && e > 1850) { g.globalAlpha = few * (kC > 0 ? (inC(i) ? (e < till ? 0.8 : lerp(0.8, 0.25, kC)) : lerp(0.8, 0.25, kC)) : 0.8); dot(g, at(e, D[i]), cam.Y(D[i]), 2.4, theme.age(D[i])); } }
    if (kC > 0.01 && v.climb > 0 && v.climb < 1) { g.globalAlpha = few * kC; for (const i of SAMPLE) { const a = till - B[i]; if (inC(i) && a >= 0 && a < D[i]) dot(g, at(till, a), cam.Y(a), 3.4, theme.age(a), theme.ground, 0.7); } }
    g.globalAlpha = few; line(g, cam.X(NOW), cam.Y(0), at(NOW, 104), cam.Y(104), theme.ink3, 1.5, [3, 4]);
    // when the picture leans over, the word stands to the right of the line, as far up as the rail asks for. Upright it makes way: for the knife and the people standing on it, for the band (on a phone always, elsewhere where it passes), and for the name of a very old reader; leaning, for the people on a cut soon after birth
    const foot = Math.max(0, cam.X(NOW) + 62 - W) / cam.s, end = cam.X(v.C + 114) - cam.X(NOW), shy = lerp(Math.max(kP * clamp((cam.X(v.T) - cam.X(NOW) + 58) / 8), ctx.phone ? kC : kC * clamp((end + 46) / 4) * clamp((10 * cam.s + 8 - end) / 4), kA * clamp((cam.Y(104) + 46 - cam.Y(v.A)) / 8), mine && lift(cam.Y(mine.age) - 10) < cam.Y(104) + 21 ? 1 : 0), kA * clamp(((foot - v.A) * cam.s - 4) / 4), v.lean);
    text(g, 'today', lerp(at(NOW, 104) - 6, at(NOW, foot) + 6, v.lean), lerp(cam.Y(104) + 4, cam.Y(foot) - 8, v.lean), { size: 14, color: theme.ink2, align: v.lean > 0.5 ? 'left' : 'right', halo: ctx.phone ? theme.ground : null, alpha: 1 - shy });

    // one knife for all three cuts: it falls, turns and leans, and for a cohort it splits in two
    const E = edge(x0), draw = e => line(g, at(e[0], e[1]), cam.Y(e[1]), at(e[2], e[3]), cam.Y(e[3]), theme.ink, lerp(2.5, 1.5, v.split / 10));
    if (v.split > 0.05) {
      const F = edge(x0, v.split), q = (t, a) => g.lineTo(at(t, a), cam.Y(a)); g.beginPath(); q(E[0], E[1]); q(E[2], E[3]); q(F[2], F[3]); q(F[0], F[1]); g.closePath(); g.fillStyle = rgba(theme.accent, 0.13); g.fill(); draw(F);
    }
    draw(E);
    if (kP > 0.01) {
      const x = a => at(v.T, a), tip = E[1]; g.globalAlpha = few * kP;
      const bins = {}, r = clamp(cam.s * 0.46, 2.1, 3.9), gap = r * 2 + 0.8;
      for (const [i, , a] of caughtBy.period().sort((p, q) => p[2] - q[2])) { const k = (a / (gap / cam.s)) | 0, j = (bins[k] = (bins[k] || 0) + 1), aa = lerp(a, (k + 0.5) * (gap / cam.s), v.slide); if (a >= tip) dot(g, x(aa) + v.slide * (j * gap + 5), cam.Y(aa), r, theme.age(a), theme.ground, 0.7); }
      const top = v.lean ? Math.min(106, (v.T - cam.T(x0)) / v.lean) : 106; // leaning over, the cut leaves the picture before it is through
      words.push([g.globalAlpha, fmtDay(v.T), clamp(x(top), x0 + 60, W - (ctx.phone ? 80 : 84)), cam.Y(top) - 9, { size: 17, weight: 700, color: theme.ink, align: 'center', halo: theme.ground, alpha: clamp(v.drop * 6 - 5) }]);
    }
    if (kA > 0.01) {
      const y = cam.Y(v.A), tl = cam.T(x0) + v.lean * v.A, till = lerp(tl, NOW, v.run); g.globalAlpha = few * kA; // time runs along the knife, and everybody who turns 65 is dropped onto it as it passes
      const bins = {}, r = clamp(cam.s * 0.46, 2.1, 3.9), gap = r * 2 + 0.8; let rows = 0;
      for (const [, t] of caughtBy.age().sort((p, q) => p[1] - q[1])) { const w = 10, k = Math.floor(t / w), per = Math.max(1, Math.floor((Math.min(w, NOW - k * w) * cam.s - 4) / gap)), j = (bins[k] = (bins[k] || 0) + 1) - 1, col = j % per, row = (j / per) | 0; rows = Math.max(rows, row + 1); if (t > till && v.run < RUN) continue; const px = at(k * w, v.A) + 4 + col * gap + r, py = y - 6 - r - row * gap, f = v.run >= RUN ? 1 : ease.out(clamp((till - t) / 14)); dot(g, lerp(at(t, v.A), px, f), lerp(y, py, f), r, theme.age(v.A), theme.ground, 0.7); }
      if (v.run > 0 && v.run < 1) line(g, at(till, v.A), y - 11, at(till, v.A), y + 11, theme.ink, 2.5);
      if (v.counts > 0.01) { g.save(); g.globalAlpha *= v.counts; const y1 = y - 14 - rows * gap, k = year => (v.run >= RUN ? 1 : clamp((till - year) / 16)); if (!ctx.phone) hundred(g, REACH65[1820], 1820, k(1885), y1); hundred(g, REACH65[1930], 1930, k(1995), y1, true); g.restore(); }
      words.push([g.globalAlpha, `${Math.round(v.A)}th birthday`.replace(/(^|[^1])1th/, '$11st').replace(/(^|[^1])2th/, '$12nd').replace(/(^|[^1])3th/, '$13rd'), x0 + 8, y + 20 > cam.Y(0) - 4 ? cam.Y(0) + 42 : y + 20, { size: 17, weight: 700, color: theme.ink, halo: theme.ground }]);
    }
    if (kC > 0.01) {
      g.globalAlpha = few * kC;      const c = v.C;
      text(g, `Born ${Math.round(c)} to ${Math.round(c) + 9}`, clamp(cam.X(c + 5), x0 + 72, W - 106), cam.Y(0) + 42, { size: 17, weight: 700, color: theme.ink, align: 'center', halo: theme.ground, alpha: v.split / 10 });
    }
    g.restore();
  }
  /** the words of a cut, and what the band meets on its way. Drawn after the reader's own line, which may pass here */
  function marks(g) {
    const own = mine && cur.name; // the date goes above the name of a very old reader
    for (const [a, str, x, y, o] of words) { const up = own && o.align === 'center' && Math.abs(y - own.y) < 17 ? clamp((x + 53 - own.x) / 10) * (own.y - 18 - y) : 0; g.save(); g.globalAlpha = a; text(g, str, x, y + up, o); g.restore(); }
    if (v.cohort <= 0.01 || v.few <= 0.01) return; const c = v.C, till = lerp(c, NOW, v.climb), x0 = ctx.box.x + inset();
    g.save(); g.beginPath(); g.rect(x0 - 2, 0, ctx.W, ctx.H); g.clip(); g.globalAlpha = v.few * v.cohort;
    let low = cam.Y(0) - 7; g.font = font(15, 600); // the words stay above the axis and above each other, and they leave the reader's name alone
    for (const [t, name] of [[1918.8, 'Influenza, 1918'], [1939.7, 'Second World War'], [1956.7, 'Television']]) { const a = t - (c + 5); if (a < 6 || a > 92) continue; const tx = at(t, a) + 26; let ty = Math.min(cam.Y(a) + 30, low); if (own && Math.abs(ty - own.y) < 19 && tx + g.measureText(name).width > own.x && tx < own.x + 74) ty = own.y - 19; low = ty - 17; callout(g, { x: at(t, a), y: cam.Y(a), tx, ty, lines: name, color: theme.ink, halo: theme.ground, alpha: v.climb >= 1 ? 1 : clamp((till - t) / 12) }); }
    g.restore();
  }
  const fmtDay = T => `1 January ${Math.round(T)}`;

  // ---------------------------------------------------------------- opening
  const heroEl = ctx.$('.hero');
  function drawHero(g, now) {
    if (v.crowd <= 0.004) return;
    const { W, H } = ctx, hs = hero, z = cam.s / hs.s, moving = Math.abs(v.ls - Math.log(hs.s)) > 1e-3 || Math.abs(v.t - hs.t) > 1e-2;
    sweep0 ??= now; const t = ctx.still ? 1e9 : now - sweep0, p = clamp((t - 900) / 3800), from = Math.max(hs.left, FROM), front = lerp(from, NOW, 1 - (1 - p) ** 2), after = clamp((t - 4700) / 1200), x = hs.X(front);
    hs.paint?.(ctx.still || (moving && p > 0) || t > 800);
    g.save(); g.globalAlpha = v.crowd;
    if (moving) {
      const ox = cam.X(cam.T0), oy = cam.Y(0) - hs.base * z; if (p > 0) g.drawImage(hs.past, 0, 0, x * ctx.dpr, H * ctx.dpr, ox, oy, x * z, H * z);
      if (after > 0) { g.globalAlpha = v.crowd * after; g.drawImage(hs.future, ox, oy, W * z, H * z); g.globalAlpha = v.crowd; } firstLine(g, t, from); g.restore(); return;
    }
    if (p > 0) g.drawImage(hs.past, 0, 0, x * ctx.dpr, H * ctx.dpr, 0, 0, x, H);
    if (after > 0) { g.globalAlpha = v.crowd * after; g.drawImage(hs.future, 0, 0, W, H); g.globalAlpha = v.crowd; }
    // the living, at the moving edge of the present
    const r = Math.max(1.1, hs.s * 0.33); if (p > 0) for (let i = 0; i < hs.n; i++) { const a = front - B[i]; if (a >= 0 && a < D[i]) { g.fillStyle = theme.age(a); g.fillRect(x - r, hs.Y(a) - r, r * 2, r * 2); } }
    line(g, Math.max(0, hs.X(FROM)), hs.base, W, hs.base, theme.ink, 1.5); const every = years(hs.s);
    for (let t = Math.ceil(Math.max(hs.left, FROM) / every) * every; t < hs.right; t += every) { const xx = hs.X(t); if (xx < 24 || xx > W - 36) continue; line(g, xx, hs.base, xx, hs.base + 6, theme.ink, 1.5); text(g, String(t), xx, hs.base + 23, { size: 14, weight: 600, color: theme.ink, align: 'center' }); }
    const room = W - x > 84; firstLine(g, t, from);
    // a large year is pushed along by the present, then makes way for "today"
    const big = ctx.phone ? 46 : clamp(W * 0.066, 60, 104); if (p < 1) text(g, String(Math.floor(front)), x + big * 0.2, hs.Y(42), { size: big, weight: 800, face: 'display', color: theme.ink, halo: theme.ground, haloWidth: 9, alpha: clamp((W - x - big * 2.7) / 70) * clamp((t - 800) / 250) });
    text(g, 'today', room ? x + 8 : x - 8, Math.min(hs.Y(100) - 8, mine ? hs.Y(mine.age) - (mine.age > 94 ? 14 : 32) : 1e9), { size: 17, weight: 800, face: 'display', color: theme.ink, align: room ? 'left' : 'right', halo: theme.ground, haloWidth: 7, alpha: after });
    captions(g, clamp((t - 5900) / 600));
    g.restore();

    if (after >= 1 && ctx.step <= 0) tell(g, now, t);
    drawYou(g, hs.X, hs.Y, v.crowd * v.you * after, ctx.still ? 1 : ease.inOut(clamp((now - (cur.youAt ?? sweep0 + 4850)) / 1800)), 0, mine?.age > 94);
    // the ages come last: on a phone the line of an old reader passes behind them
    for (const a of [20, 40, 60, 80]) if (!(mine && (ctx.phone || !room) && Math.abs(hs.Y(a) - hs.Y(mine.age) + 10) < 20) && !(cur.said?.r > W - 92 && Math.abs(hs.Y(a) + 5 - cur.said.y) < 18)) text(g, a === 80 ? 'age 80' : String(a), W - 34, hs.Y(a) + 5, { size: 14, weight: 600, color: theme.ink, align: 'right', halo: rgba(theme.ground, 0.85), alpha: v.crowd * after });
    return true;
  }
  /** the first line of the page: one life climbs alone, waits for the others and becomes one of them */
  function firstLine(g, t, from) {
    const i = hero.first, l = D[i], b = B[i], gone = 900 + 3800 * (1 - Math.sqrt(1 - (Math.min(b + l + 40, NOW) - from) / (NOW - from))), k = clamp((t - gone) / 500); if (k >= 1) return;
    const a = l * (1 - (1 - clamp(t / 1100)) ** 1.6), x0 = cam.X(b), y0 = cam.Y(0), x1 = cam.X(b + a), y1 = cam.Y(a);
    g.save(); g.lineCap = 'round'; if (k > 0) line(g, x0, y0, x1, y1, grad(g), lerp(3, 1, k)); g.globalAlpha *= 1 - k;
    if (t > 900) line(g, x0, y0, x1, y1, theme.ground, 7); line(g, x0, y0, x1, y1, theme.ink, 3); dot(g, x0, y0, 5, theme.ink); if (t > 1050) dot(g, x1, y1, 5.5 * ease.out(clamp((t - 1050) / 200)), theme.ink, theme.ground, 2);
    g.restore();
  }
  /** what the picture shows, in the free corner of the wall. The words step aside for a line that comes through them, and for its words */
  const SAYS = () => (hero.left > FROM ? ['Sweden. Every line', 'is a life, simulated.'] : ['Sweden since 1751.', 'Every line is a life, simulated.']), capX = () => Math.max(parseFloat(getComputedStyle(heroEl).left) || 24, hero.X(FROM) + 10);
  function captions(g, k) {
    if (k <= 0) return; const hs = hero, o = { size: 16, weight: 700, color: theme.ink, halo: theme.ground, haloWidth: 7 }, two = ctx.compact, y = hs.base - 13, says = SAYS();
    if (hs.capL == null) { const w = s => { g.save(); g.globalAlpha = 0.005; const n = text(g, s, 0, -99, o); g.restore(); return n; }; hs.capL = capX(); hs.capR = hs.capL + (two ? Math.max(...says.map(w)) : w(says.join(' '))); hs.capH = two ? 50 : 30; hs.capF = ['from here on,', 'projection'].map(w); }
    const cross = b => { const x0 = hs.X(b); return x0 > hs.capL - hs.capH - 6 && x0 < hs.capR + 4; }, i = ctx.pointer.over && cur.hover >= 0 ? cur.hover : cur.told;
    v.to({ cap: +!(ctx.step <= 0 && ((mine && cross(mine.b)) || (i >= 0 && ctx.now - cur.toldT < 5000 && cross(B[i])) || (cur.said && cur.said.x < hs.capR + 6 && cur.said.y > hs.base - hs.capH - 6))) }, { dur: 300 });
    (two ? says : [says.join(' ')]).forEach((s, j, l) => text(g, s, hs.capL, y - (l.length - 1 - j) * 20, { ...o, alpha: k * v.cap }));
    const x = hs.X(NOW) + 10, room = ctx.W - 26 - x, words = room > hs.capF[0] ? ['from here on,', 'a projection'] : ['from here', 'on, a', 'projection']; if (!ctx.phone && room > hs.capF[1] && !(mine && mine.age < 18)) block(g, words, x, y - 19 * (words.length - 1), { size: 15, weight: 600, color: theme.ink, halo: theme.ground, haloWidth: 6, alpha: cur.hover >= 0 && ctx.pointer.over && B[cur.hover] > NOW - 18 ? 0 : k });
  }
  /** would the words beside this life run into the reader's own line or name? */
  const meets = i => { if (!mine) return false; const hs = hero, up = (mine.age - D[i]) * hs.s, x = hs.X(B[i] + D[i]), r = x < Math.max(ctx.W - 210, 172), own = hs.X(mine.b + Math.min(D[i], mine.age)); return up > -22 && (r ? x + 185 : x) > own - (up < 22 ? 90 : 14) && (r ? x : x - 185) < own + 26; };
  /** in a compact window the headline lies over the wall: would it cover the words beside this life? */
  const under = i => {
    if (!ctx.compact) return false; const hs = hero;
    if (!hs.head) { const r = document.createRange(); r.selectNodeContents(heroEl.querySelector('h1')); const q = [...r.getClientRects()].pop(), c = ctx.$('canvas').getBoundingClientRect(); hs.head = { r: q.right - c.left, b: q.bottom - c.top - q.height * 0.16 }; }
    const x = hs.X(B[i] + D[i]), r = x < Math.max(ctx.W - 210, 172); return hs.Y(D[i]) - 26 < hs.head.b && (r ? x : x - 185) < hs.head.r + 8;
  };
  /** every few seconds one line comes forward and says how long it was; the pointer can ask for any other. Without motion it stays with the first one */
  function tell(g, now, since) {
    const hs = hero, P = ctx.pointer; let i = cur.told, k = 1, a1 = 1; cur.said = null;
    if (ctx.phone && i < 0 && since < 10500 && !P.over) return; // on a phone the lines and the words need the same place: the words first
    if (P.over && cur.hover >= 0) { i = cur.hover; cur.toldT = now - 1500; }
    else { const t = now - cur.toldT; if ((t > 5200 && !ctx.still) || i < 0) { cur.toldT = now; for (let tries = 0; tries < 400; tries++) { const c = (cur.seed = ((cur.seed || 7) * 16807) % 2147483647) % hs.n, e = B[c] + D[c]; if (e < NOW - 4 && D[c] > 12 && B[c] > Math.max(hs.left + 4, 1752) && hs.X(e) < ctx.W - 120 && D[c] < (ctx.phone ? 76 : 90) && (ctx.phone || hs.X(B[c]) > hs.capR + 6 || hs.X(B[c]) < hs.capL - hs.capH - 6) && !meets(c) && !under(c)) { cur.told = c; break; } } i = cur.told; } if (!ctx.still) { k = 1 - clamp((now - cur.toldT - 4300) / 700); a1 = ease.inOut(clamp((now - cur.toldT) / 1500)); } }
    if (i < 0) return; const e = D[i] * a1, x0 = hs.X(B[i]), y0 = hs.base, x1 = hs.X(B[i] + e), y1 = hs.Y(e);
    g.save(); g.globalAlpha = k * v.crowd; line(g, x0, y0, x1, y1, theme.ground, 7); line(g, x0, y0, x1, y1, theme.ink, 2.5); dot(g, x0, y0, 4, theme.ink); dot(g, x1, y1, 5, theme.ink, theme.ground, 2);
    if (a1 >= 1 || P.over) { const alive = B[i] + D[i] > NOW, yrs = Math.floor(D[i]); const s = alive ? `born ${Math.floor(B[i])}, still alive today` : `${Math.floor(B[i])} to ${Math.floor(B[i] + D[i])}, ${yrs === 0 ? 'less than a year' : yrs === 1 ? 'one year old' : yrs + ' years'}`; g.font = font(16, 700); const w = g.measureText(s).width, right = x1 < Math.max(ctx.W - 210, w + 16), x = right ? Math.min(x1 + 11, ctx.W - 24 - w) : x1 - 11 - w, y = y1 - (right && x < x1 + 9 ? 17 : 9); // right of the end or left of it, and above it where neither side has the room
      text(g, s, x, y, { size: 16, weight: 700, color: theme.ink, halo: theme.ground, haloWidth: 7 }); cur.said = { x, y, r: right ? x + w : x1 }; }
    g.restore();
  }
  function nearest(x, y, X, Y, s, list, n) {
    const T = (x - X(0)) / s, A = (Y(0) - y) / s; let best = -1, bd = 5 / s + 0.35;
    for (let k = 0; k < n; k++) { const i = list ? list[k] : k, dd = Math.abs(B[i] - (T - A)) * 0.71; if (dd < bd && A > -1 && A < Math.min(D[i], NOW - B[i]) + 1) { bd = dd; best = i; } } return best;
  }

  // ---------------------------------------------------------------- "when were you born?"
  function paintCTA(p, far) {
    for (const e of ctx.$$('.hero-you')) {
      const on = goOn(); // for readers who were here before; then there is no room for more words
      e.replaceChildren(p ? h('p', { class: 'you-on' }, h('b', {}, `You are the green line, born in\u00a0${p.born}.`), ' ', far && !on && h('span', {}, far, ' '), h('button', { type: 'button', class: 'link', onclick: askYou }, 'Change')) : h('button', { type: 'button', class: 'btn', onclick: askYou }, 'Add your own line'), ...(on ? [on] : []));
    }
  }

  // ---------------------------------------------------------------- playing with slices
  const box = ctx.controls(), caught = ctx.$('.caught');
  const mode = ctx.ui.choice(box, { label: 'Cut by', value: 'period', options: [['period', 'Period'], ['age', 'Age'], ['cohort', 'Cohort']], on: m => { cur.mode = m; turn(m); limits(); tellCaught(); } });
  const slider = ctx.ui.range(box, { label: 'Position', min: 1860, max: 2024, step: 1, value: 1950, format: x => (cur.mode === 'age' ? `age ${x}` : cur.mode === 'cohort' ? `born ${x} to ${x + 9}` : String(x)), on: x => { hold(x); tellCaught(); } });
  const upright = ctx.ui.toggle(box, { label: 'Draw it as Lexis did in 1875', value: false, on: () => { lean(); limits(); tellCaught(); } });
  const lean = () => v.to({ lean: +(ctx.step === LAST && upright.value) }, { dur: 1500 });
  const KEY = { period: 'T', age: 'A', cohort: 'C' };
  /** where the knife lies in each of the three cuts, and the whole state once a cut is made */
  const pose = m => { if (m === 'period') return { th: 90, pt: v.target('T'), pa: 65 }; if (m === 'age') return { th: 0, pt: v.target('pt'), pa: v.target('A') }; const c = v.target('C'), a = Math.min(65, (NOW - c) * 0.6); return { th: 45, pt: c + a, pa: a }; };
  const made = m => ({ ...pose(m), period: +(m === 'period'), age: +(m === 'age'), cohort: +(m === 'cohort'), split: m === 'cohort' ? 10 : 0, dim: 1, drop: 1, slide: 1, run: RUN, climb: 1, counts: 0 });
  const hold = x => { v.set({ [KEY[cur.mode]]: x }); v.set(pose(cur.mode)); };
  /** the reader changes the cut: the same knife turns, in 400 ms */
  function turn(m) {
    if (v.target(m) === 1) return; const p = pose(m); v.to({ period: 0, age: 0, cohort: 0, counts: 0 }, { dur: 150 }); v.to({ drop: 1, dim: 1 }, { dur: 150 }); if (m !== 'cohort') v.to({ split: 0 }, { dur: 200 }); v.to(p, { dur: 400 });
    v.to({ [m]: 1 }, { dur: 200, delay: 330 }); if (m === 'cohort') { v.set({ climb: 1 }); v.to({ split: 10 }, { dur: 200, delay: 400 }); } if (m === 'period') { v.set({ slide: 0 }); v.to({ slide: 1 }, { dur: 500, delay: 550, ease: 'outBack' }); } if (m === 'age') { v.set({ run: 0 }); v.to({ run: RUN }, { dur: 600, delay: 400, ease: 'linear' }); }
  }
  /** how far each cut can go: a date only as far back as the picture, a birthday not before the first */
  const range = m => { if (m === 'age') return [1, 100]; const w = wide(), lo = Math.max(1851, Math.ceil(w.t + (ctx.box.x + inset() - ctx.box.cx) / Math.exp(w.ls)) + 1); return m === 'period' ? [lo + (upright.value ? 45 : 0), 2024] : [upright.value ? lo : 1850, 2014]; };
  function limits() { const [lo, hi] = range(cur.mode), at = Math.round(v.target(KEY[cur.mode])), x = clamp(at, lo, hi); slider.bounds(lo, hi); slider.set(x); if (x !== at && ctx.step === LAST) hold(x); }
  function tellCaught() {
    const list = caughtBy[cur.mode](), n = list.length;
    if (cur.mode === 'period') { const ages = list.map(r => r[2]).sort((a, b) => a - b); caught.textContent = `On 1 January ${Math.round(v.T)} the cut meets ${n} of the ${SAMPLE.length} lives drawn here. Half of these people are younger than ${Math.round(ages[n >> 1] || 0)}.`; }
    else if (cur.mode === 'age') { const early = list.filter(r => r[1] < 1937).length; caught.textContent = `${n} of the lives drawn here reach age ${Math.round(v.A)}: ${early} of them before 1937, ${n - early} since.`; }
    else { const done = list.filter(([i]) => B[i] + D[i] < NOW).map(([i]) => D[i]).sort((a, b) => a - b), dead5 = done.filter(d => d < 5).length; caught.textContent = `${n} people drawn here were born in these ten years. ${dead5 ? `${dead5} of them died before age five.` : v.C + 15 > NOW ? 'None of them has died before age five so far.' : 'All of them lived past age five.'}`; }
  }
  const fromPointer = p => { const a = cam.A(p.y), t = cam.T(p.x) + v.lean * a; const x = Math.round(clamp({ period: t, age: a, cohort: t - Math.max(0, a) - 5 }[cur.mode], ...range(cur.mode))); hold(x); slider.set(x); tellCaught(); };
  // a finger takes hold of the cut itself, so that a swipe anywhere else still scrolls the page; a tap brings the cut to the finger
  const onCut = p => { const a = cam.A(p.y), t = cam.T(p.x) + v.lean * a; return Math.abs(cur.mode === 'period' ? t - v.T : cur.mode === 'age' ? a - v.A : t - a - 5 - v.C) * cam.s < (cur.mode === 'cohort' ? 5 * cam.s + 20 : 26); }, inPlay = p => ctx.step === LAST && p.x > ctx.box.x - 10;
  ctx.onPointer({
    move: p => { if (ctx.step <= 0) { cur.hover = nearest(p.x, p.y, hero.X, hero.Y, hero.s, null, hero.n); ctx.cursor(cur.hover >= 0 ? 'crosshair' : ''); } else ctx.cursor(ctx.step === LAST && p.x > ctx.box.x - 10 ? 'grab' : ''); },
    leave: () => { cur.hover = -1; }, tap: p => { if (ctx.step <= 0) cur.hover = nearest(p.x, p.y, hero.X, hero.Y, hero.s, null, hero.n); else if (inPlay(p)) fromPointer(p); },
    grab: p => { if (inPlay(p) && (!p.touch || onCut(p))) { fromPointer(p); ctx.cursor('grabbing'); return true; } }, drag: fromPointer, drop: () => ctx.cursor('grab'),
  });

  // ---------------------------------------------------------------- steps
  const LAST = ctx.steps.length - 1;
  const cast = { anna: 0, others: 0, movers: 0 };
  /** from here to today; on a low phone the height decides about the scale, and the picture begins earlier instead of leaving its right side empty */
  const wide = () => { const b = ctx.box; return fit(ctx.phone ? clamp(2027 - (106 * (b.w - 32)) / (b.h - 76), 1850, 1902) : ctx.compact ? 1880 : 1878, 2027, 0, 106, { l: ctx.compact ? 26 : 8, r: 6, t: 26, b: 50 }); };
  const SAY = [ctx.$('canvas').getAttribute('aria-label'), 'One line on a grid of calendar years and ages: Anna, born in Sweden in 1900, climbs at 45 degrees until she is 84.', 'Three lines beside each other. Karl’s ends at 2, Anna’s at 84, Elsa’s at 97.', 'Two more lines. Nils’s stops at 24, when he leaves in 1903. Mirjana’s begins at 24, when she arrives in 1968.', 'Hundreds of life lines, cut by a vertical line on 1 January 1950. A dot marks everybody alive that day, at their age.', 'The same lives, cut by a horizontal line at the 65th birthday. A dot marks everybody who reaches it, at the year when they do. Of 100 people born in 1820, 38 reach it; of 100 born in 1930, 77.', 'The same lives with a diagonal band around the people born from 1900 to 1909. It passes the influenza of 1918, the Second World War and the arrival of television.', 'The same lives with a cut to move: a period, an age or a cohort. The sentence beside the picture says whom it meets.'];
  function step(i, prev) {
    const quick = prev < 0 ? 0 : 1; lean(); ctx.describe(SAY[i]);
    heroEl.classList.toggle('gone', i > 0);
    // whoever comes back from below finds the wall complete
    if (i === 0) { if (prev > 0) sweep0 = -1e9; v.to({ ...only(heroCam()), axes: 0, cast: 0, few: 0, others: 0, movers: 0, period: 0, age: 0, cohort: 0 }, { dur: 1100 * quick }); v.to({ crowd: 1 }, { dur: 700 * quick, delay: 400 * quick }); return; }
    v.to({ crowd: 0 }, { dur: 600 * quick });
    if (i <= 3) { v.to({ cast: 1, axes: 1, few: 0, period: 0, age: 0, cohort: 0, others: +(i >= 2), movers: +(i === 3) }, { dur: 700 }); if (i === 1) { if (prev !== 1) growAnna(); } else v.to(i === 2 ? fit(1893, 1998, 0, 100) : fit(ctx.compact ? 1876 : 1874, 2026, 0, 100), { dur: 1200 }); return; }
    // from the step before, the knife is seen at work; from below and after a jump, its work is done
    const next = i === prev + 1, m = i === 4 ? 'period' : i === 5 ? 'age' : i === 6 ? 'cohort' : cur.mode;
    v.to({ cast: 0, others: 0, movers: 0, axes: 1, few: 1 }, { dur: i === 4 && next ? 500 : next ? 800 : 0 }); v.to(wide(), { dur: next ? 1100 : 0 });
    v.to(i === 4 ? { T: 1950 } : i === 5 ? { A: 65 } : i === 6 ? { C: 1900 } : {}, { dur: 0 });
    if (!next) v.set({ ...made(m), counts: +(i === 5) });
    else if (i === 4) { // it falls through the lives, and those it caught slide aside
      v.set({ ...made(m), period: 1, dim: 0, drop: 0, slide: 0 }); v.to({ drop: 1 }, { dur: 450, delay: 300, ease: 'gravity' }); v.to({ dim: 1 }, { dur: 450, delay: 300 }); v.to({ slide: 1 }, { dur: 600, delay: 950, ease: 'outBack' });
    } else if (i === 5) { // it turns about the age of 65 in 1950, and time runs along it
      v.to({ slide: 0, drop: 1, dim: 1 }, { dur: 250 }); v.to({ period: 0 }, { dur: 200, delay: 200 }); v.to({ th: 0, pt: 1950, pa: 65 }, { dur: 900, delay: 250 });
      v.set({ run: 0, counts: 1 }); v.to({ age: 1 }, { dur: 200, delay: 1050 }); v.to({ run: RUN }, { dur: 2500 * RUN, delay: 1200, ease: 'linear' });
    } else if (i === 6) { // it leans until it lies along the lives, splits, and the colour climbs with the people between its edges
      v.to({ age: 0, period: 0, counts: 0 }, { dur: 250 }); v.to(pose(m), { dur: 800, delay: 250 }); v.set({ climb: 0, drop: 1, dim: 1 }); v.to({ split: 10, cohort: 1 }, { dur: 350, delay: 1050 }); v.to({ climb: 1 }, { dur: 2500, delay: 1500, ease: 'linear' });
    }
    if (i === LAST) { if (next) turn(cur.mode); limits(); tellCaught(); }
  }
  const only = ({ t, a, ls }) => ({ t, a, ls });
  // Anna grows up: the camera starts close and backs away just fast enough to keep her in frame
  let grow0 = null;
  function growAnna() { grow0 = ctx.now + 250; }
  function annaAge() { if (ctx.step !== 1) return 200; if (ctx.still) return 200; const t = (ctx.now - grow0) / 1000; return t < 0 ? 0 : t < 3 ? t * 2.2 : t < 11 ? 6.6 + (84.4 - 6.6) * ease.inOut((t - 3) / 8) : 84.4 + (t - 11) * 10; }

  function frame(dt, now) {
    const { g, W, H, box: b } = ctx; let busy = false;
    if (ctx.step === 1 && !ctx.still) { // camera follows Anna
      const a = clamp(annaAge(), 0, 84.4), f = fit(CAST.anna.b - 1.4 - a * 0.05, CAST.anna.b + Math.max(9, a * 1.12 + 2), 0, Math.max(9, a * 1.12 + 2)), k = 1 - Math.exp(-dt / 170);
      if (ctx.stepTime > 40) v.set({ t: lerp(v.t, f.t, k), a: lerp(v.a, f.a, k), ls: lerp(v.ls, f.ls, k) }); busy = annaAge() < 90 || ctx.stepTime < 2500;
    } else if (ctx.step === 1) v.set(fit(CAST.anna.b - 6, CAST.anna.b + 96, 0, 96));
    aim(); if (ctx.step > 0) hero.paint?.(); // the reader went on before the wall was painted: the rest, a little at a time
    g.clearRect(0, 0, W, H);
    grid(g, v.axes);
    slices(g);
    if (drawHero(g, now)) busy = true;
    if (v.cast > 0.01) {
      g.save(); g.beginPath(); g.rect(b.x - (ctx.compact ? 0 : 34), 0, W, H); g.clip();
      const A = CAST.anna, a = annaAge(), t = clamp((ctx.stepTime - 200) / 900);
      life(g, A, { upto: a, alpha: v.cast, note: ctx.phone && ctx.step === 3 ? '' : '84 years' });
      if (ctx.step === 1 && a < 84.4) { const x = cam.X(A.b + a), y = cam.Y(a); line(g, x, y, x, cam.Y(0), theme.ink3, 1.5, [2, 5]); line(g, x, y, b.x, y, theme.ink3, 1.5, [2, 5]); text(g, String(Math.floor(A.b + a)), x, cam.Y(0) + 48, { size: 26, weight: 800, face: 'display', color: theme.ink, align: 'center', halo: theme.ground }); text(g, `Anna, ${Math.floor(a)}`, x - 26, y - 22, { size: 22, weight: 800, face: 'display', color: theme.ink, align: 'right', halo: theme.ground }); }
      if (v.others > 0.01) { const k = ctx.step === 2 && !ctx.still ? ease.inOut(clamp((ctx.stepTime - 500) / 2600)) * 100 : 200; life(g, CAST.karl, { upto: k, alpha: v.others * v.cast, note: '2 years', side: 'row' }); life(g, CAST.elsa, { upto: k, alpha: v.others * v.cast, side: ctx.compact || ctx.box.w < 660 ? 'before' : 'end' }); if (ctx.step === 2 && k < 100) busy = true; }
      if (v.movers > 0.01) { const k = ctx.step === 3 && !ctx.still ? clamp((ctx.stepTime - 700) / 2400) : 1; life(g, CAST.nils, { upto: k * 24 + (k >= 1 ? 1 : 0), alpha: v.movers * v.cast, note: 'leaves at 24', side: 'before' }); life(g, CAST.mirjana, { upto: 24.2 + k * 54, alpha: v.movers * v.cast, note: 'arrives at 24', side: 'start' }); if (ctx.step === 3 && k < 1) busy = true; }
      g.restore();
    }
    if (ctx.step >= 4) drawYou(g, cam.X, cam.Y, v.few * 0.95, 1, v.lean);
    marks(g);
    return busy;
  }

  function* resize() { paintHero(); if (sweep0 != null || ctx.still) while (hero.paint) { yield; hero.paint(); } pickSample(); if (ctx.step <= 0) v.set(only(heroCam())); else step(ctx.step, ctx.step); }
  ctx.you.on(p => { cur.youAt = ctx.now + 200; setYou(p); }); setYou(ctx.you.get()); limits();
  ctx.numbers(() => { const rows = []; for (let y = 1860; y <= 2020; y += 20) { const T = v.target('T'); v._c.T.v = y; const l = caughtBy.period(); v._c.T.v = T; const ages = l.map(r => r[2]).sort((a, b) => a - b); rows.push([y, l.length, Math.round(ages[l.length >> 1] || 0), l.filter(r => r[2] >= 65).length]); } return { caption: `Lives caught by a period cut, out of the ${SAMPLE.length} simulated lives in the picture`, head: ['1 January', 'alive', 'median age', 'aged 65 or over'], rows }; });
  return { step, frame, resize, sleep() { if (hero?.past) hero.past.width = hero.future.width = 0; } };
}
