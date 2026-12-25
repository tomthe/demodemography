// Chapter 14: when and where people move. Two acts.
// Act 1 (steps 0, 1): a wall of 200 people of every age; those who move drop out of it and pile up as the age curve, then split into arrivals and departures of a capital.
// Act 2 (steps 2 to 7): a net is a set of places with the true flows between them. Every place is a ring as large as the number who really arrived.
// Dots are sent out by a law, so many from each place as really left it. Pink dots are where they belong; a law that sends too many overflows the ring.
// "Right" is min(law, fact) added up over all pairs of places. The numbers are exact, the dots are rounded.

import { atOnce, clamp, lerp, ease, smooth, sum, mix, fmt, font, text, line, curve, linear, ageStrip, data, demog } from '../kit/index.js';

const OF = 200, GOLD = Math.PI * (3 - Math.sqrt(5)), LAWS = ['equal', 'size', 'both'], SAY = ['equal shares', 'by size', 'size ÷ distance'];
// Rogers & Castro 1981, table 9: moves into and out of Tokyo, 1970
const INTO = { a1: .008, alpha1: .149, a2: .096, mu2: 15.74, alpha2: .134, lambda2: .577, c: .002, old: [.00131, 0] }, OUTOF = { a1: .019, alpha1: .157, a2: .064, mu2: 20.70, alpha2: .111, lambda2: .204, c: .003, old: [.00002, .061] };
/** great-circle distance in km, at least 50 */
const km = (a, b) => { const r = Math.PI / 180, q = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2; return Math.max(50, 12742 * Math.asin(Math.sqrt(q))); };
/** whole numbers with the sum n for the shares w; `carry` hands the rounding error of a column on to the next row, so that columns come out right as well.
 *  Which places are rounded up is free: `prefer` pushes the wanted ones forward */
function whole(w, n, carry, prefer = () => 0) {
  const m = w.length, out = new Array(m), rank = new Float64Array(m); let left = n; for (let j = 0; j < m; j++) { const x = w[j] * n + carry[j], k = Math.max(0, Math.floor(x)); out[j] = k; left -= k; rank[j] = w[j] > 0 ? x - k + prefer(j, k) : -9; }
  if (left > 0) { const cut = rank.slice().sort()[Math.max(0, m - left)]; for (const above of [true, false]) for (let j = 0; j < m && left > 0; j++) if (above ? rank[j] > cut : rank[j] === cut) { out[j]++; left--; } }
  for (; left; left -= Math.sign(left)) { let k = -1; for (let j = 0; j < m; j++) if ((left > 0 ? w[j] > 0 : out[j] > 0) && (k < 0 || (left > 0 ? rank[j] > rank[k] : rank[j] < rank[k]))) k = j; out[k] += Math.sign(left); }
  for (let j = 0; j < m; j++) carry[j] += w[j] * n - out[j]; return out;
}

export default async function (ctx) {
  const { theme, ui } = ctx;
  const [S, M, land, places] = await Promise.all([data.load('sweden-moves'), data.load('migration'), data.load('land'), data.countries()]);
  const v = ctx.values({ turn: 0, wall: 0, fade: 0, fall: 0, split: 0, pile: 1, note: 0, cap: 0, map: 0, world: 0, tint: 0, now: 0, s0: 0, s1: 0, s2: 0, c0: 0, c1: 0, w0: 0, w1: 0, w2: 0, bars: 1, real: 0, hill: 0 });
  const LAST = ctx.steps.length - 1, rng = demog.rng(14);

  // ================================================================ act 1: the ages of those who move
  const rate = S.between.both, P = [];                                                     // P: movers among 200 people of each age, a: age, k: place in the pile, row: place in the wall
  for (let a = 1; a < 100; a++) { const rows = Array.from({ length: OF }, (_, i) => i); for (let i = OF - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; } const n = Math.round((rate[a] / 1000) * OF); rows.slice(0, n).sort((p, q) => p - q).forEach((row, k) => P.push({ a, k, row })); }
  const tokyo = [INTO, OUTOF].map(p => { const m = demog.rogersCastro(100, p, null).map((y, x) => (x && x < 90 ? y + p.old[0] * Math.exp(p.old[1] * x) : 0)); const t = sum(m); return Array.from(m, x => x / t); });       // from age 1 on, area 1
  const young = tokyo.map(m => sum(m.slice(15, 30)));
  { const half = [P.length >> 1, P.length - (P.length >> 1)], list = tokyo.flatMap((m, d) => whole(m, half[d], new Array(100).fill(0)).flatMap((n, a) => Array.from({ length: n }, (_, k) => ({ b: a, up: d ? -1 : 1, kb: k })))).sort((p, q) => p.b - q.b || q.up - p.up); P.forEach((p, i) => Object.assign(p, list[i])); }

  let b, X, per, base, wallH, pitch, r1, mid, low, foot, wallPic = null;
  function layoutAges() {
    b = ctx.box; low = ctx.phone && b.h < 282; foot = b.b + (low ? 6 : 0); const x0 = b.x + (ctx.phone ? 24 : 34); X = linear([0, 100], [x0, b.r]); per = (b.r - x0) / 100; base = b.b - (ctx.compact ? 26 : 34);
    wallH = Math.min(base - b.y - (ctx.phone ? 6 : 10), OF * 3.4); pitch = Math.min(per * (ctx.phone ? 2 : 1.5), (base - b.y - (ctx.compact ? 46 : 110)) / 40); r1 = Math.min(per, pitch) * 0.46; wallPic = null;
    const up = Math.max(...P.filter(p => p.up > 0).map(p => p.kb)) + 1, down = Math.max(...P.filter(p => p.up < 0).map(p => p.kb)) + 1; const room = b.h - (up + down) * pitch - 46; mid = b.y + up * pitch + Math.max(ctx.phone ? 20 : 34, room * 0.5);
  }
  /** those who stay, drawn once */
  function wall() {
    if (wallPic) return wallPic; const w = Math.ceil(per * 100), h = Math.ceil(wallH), c = document.createElement('canvas'), k = ctx.dpr, q = wallH / OF; c.width = w * k; c.height = h * k; const g = c.getContext('2d'); g.scale(k, k);
    const gone = new Set(P.map(p => p.a * 1000 + p.row)), rad = Math.min(per, q) * 0.42; g.lineCap = 'round'; g.lineWidth = rad * 2;
    for (let a = 1; a < 100; a++) { g.beginPath(); for (let i = 0; i < OF; i++) if (!gone.has(a * 1000 + i)) { const x = (a + 0.5) * per, y = wallH - (i + 0.5) * q; g.moveTo(x, y); g.lineTo(x + 0.01, y); } g.strokeStyle = theme.age(a + 0.5); g.stroke(); }
    return (wallPic = { c, w, h });
  }
  /** where mover p is now */
  function spot(p, i) {
    const q = wallH / OF, f = clamp(v.fall * 1.5 - 0.5 * (p.row / OF)), s = ease.inOut(clamp(v.split * 1.5 - 0.5 * (p.b / 100))), e = ease.inOut(f);
    p.r = lerp(Math.min(per, q) * 0.42, r1, e); p.x = lerp(X(p.a + 0.5), X(p.b + 0.5), s);
    p.y = lerp(lerp(base - 6 - (p.row + 0.5) * q, base - 6 - (p.k + 0.5) * pitch, e), mid - p.up * (p.kb + 0.5) * pitch + (p.up > 0 ? -6 : 14), s); return s;
  }
  function ages(g) {
    if (v.pile <= 0.01 || v.map >= 1) return; const big = !ctx.compact, a1 = v.pile; g.save(); g.globalAlpha = a1;
    const th = ((1 - ease.inOut(v.turn)) * Math.PI) / 2, L = lerp(Math.min(base - b.y - 4, 100 * per), 100 * per, v.turn), y0 = lerp(base, mid + 1, ease.inOut(v.split)), x0 = X(0), flat = v.turn >= 1;
    if (v.wall > 0 && v.fade < 1) { const { c, w, h } = wall(), top = a => ease.out(clamp(v.wall * 1.6 - (0.6 * a) / 100)) * h; g.save(); g.beginPath(); g.moveTo(x0, base); for (let a = 0; a <= 100; a += 2) g.lineTo(X(a), base - 6 - top(a)); g.lineTo(X(100), base); g.clip(); g.globalAlpha = a1 * (1 - v.fade); g.drawImage(c, x0, base - 6 - h, w, h); g.restore(); }
    // the axis of the curve
    if (v.fall > 0.3) { const k = smooth((v.fall - 0.3) / 0.5) * (1 - smooth(v.split * 3)) * a1, size = ctx.phone ? 13 : 14; for (const q of [5, 10, 15, 20]) { const y = base - 6 - (q / 0.5) * pitch; g.globalAlpha = k; line(g, x0, y, b.r, y, theme.rule, 1); text(g, q + '%', x0 - 7, y + 5, { size, color: theme.ink2, align: 'right' }); if (q === 20) text(g, ctx.phone ? 'moved' : 'moved within the year', x0, y - 8, { size, color: theme.ink2 }); } g.globalAlpha = a1; }
    if (v.wall > 0.1) { let age = -1; g.lineCap = 'round'; for (const p of P) { const s = spot(p), a = Math.round(lerp(p.a, p.b, s)), shown = v.fall > 0 ? 1 : ease.out(clamp(v.wall * 1.6 - (0.6 * p.a) / 100)) * wallH >= base - 6 - p.y; if (!shown) continue; if (a !== age) { if (age >= 0) g.stroke(); g.beginPath(); g.strokeStyle = theme.age(a + 0.5); g.lineWidth = p.r * 2; age = a; } g.moveTo(p.x, p.y); g.lineTo(p.x + 0.01, p.y); } if (age >= 0) g.stroke(); }
    g.save(); g.translate(x0, y0); g.rotate(-th); ageStrip(g, 0, L, 0, theme, { height: 5 }); g.restore();
    const size = ctx.phone ? 13 : 14; if (v.split < 0.02 || v.split > 0.98) for (const q of [0, 20, 40, 60, 80, 100]) { const s = (q / 100) * L, x = x0 + s * Math.cos(th) + 16 * Math.sin(th), y = y0 - s * Math.sin(th) + (v.split > 0.5 ? 0 : 21) * Math.cos(th) + 5 * Math.sin(th); if (v.split < 0.5) text(g, flat && !q ? 'age 0' : String(q), x, y, { size, weight: 600, color: theme.ink2, align: flat && q ? (q === 100 ? 'right' : 'center') : 'left' }); }
    if (v.note > 0.01) { g.globalAlpha = v.note * a1; notesPile(g, big); } if (v.cap > 0.01) { g.globalAlpha = v.cap * a1; notesTokyo(g, big); }
    g.restore();
  }
  const YP = n => base - 6 - n * pitch;
  function notesPile(g, big) {
    const x = b.x + b.w * (ctx.phone ? 0.42 : 0.44), y = b.y + (big ? 62 : ctx.phone ? 34 : 44), size = ctx.phone ? 14 : 17, ink = theme.ink;
    text(g, '1 in 5', x, y, { size: ctx.phone ? 36 : big ? 76 : 54, weight: 800, face: 'display', color: ink });
    text(g, ctx.phone ? '21-year-olds moved within' : '21-year-olds in Sweden moved to', x, y + size * 1.55, { size, weight: 600, color: theme.ink2, halo: theme.ground }); text(g, ctx.phone ? 'a year, Sweden 2024' : 'another municipality in 2024', x, y + size * 2.85, { size, weight: 600, color: theme.ink2, halo: theme.ground });
    const lab = (a, n, lines, dx, dy, al = 'left') => { const px = X(a + 0.5), py = YP(n) - 4; line(g, px, py - 3, px + dx * 0.7, py - dy + 4, theme.ink2, 1.3); lines.forEach((s, i) => text(g, s, px + dx, py - dy + (i - lines.length + 1) * size * 1.2, { size: size - 1, weight: i ? 500 : 700, color: i ? theme.ink2 : ink, align: al, halo: theme.ground })); };
    lab(1, 13, ctx.phone ? ['age 1', '1 in 15'] : ['age 1: 1 in 15', 'with their', 'parents'], ctx.phone ? 0 : 2, ctx.phone ? 26 : 34);
    lab(35, 13, ['age 35: 1 in 15'], ctx.phone ? 14 : 30, ctx.phone ? 24 : 34); lab(80, 2, ['age 80: 1 in 100'], ctx.phone ? -6 : 0, ctx.phone ? 34 : 50, 'center');
  }
  function notesTokyo(g, big) {
    const size = ctx.phone ? 14 : 17, x = X(ctx.phone ? 42 : 40), ink = theme.ink;
    [[1, 'into Tokyo', young[0]], [-1, 'out of Tokyo', young[1]]].forEach(([d, s, q]) => {
      const y = d > 0 ? mid - (ctx.phone ? 86 : big ? 200 : 130) : Math.min(mid + (ctx.phone ? 96 : 150), b.b - size * 2.9), n = Math.max(...P.filter(p => p.up === d).map(p => p.kb)) + 1, yb = d > 0 ? mid - 6 - n * pitch - 9 : mid + 14 + n * pitch + 9;
      line(g, X(15), yb, X(30), yb, ink, 2); line(g, X(15), yb, X(15), yb + d * 6, ink, 2); line(g, X(30), yb, X(30), yb + d * 6, ink, 2); text(g, '15 to 29', X(22.5), yb + (d > 0 ? -7 : 18), { size: size - 1, weight: 600, color: theme.ink2, align: 'center' });
      text(g, `${Math.round(q * 100)} of 100`, x, y, { size: ctx.phone ? 25 : big ? 46 : 36, weight: 800, face: 'display', color: ink }); text(g, `${s} are 15 to 29`, x, y + size * 1.5, { size, weight: 600, color: theme.ink2 }); text(g, (ctx.phone ? 'if ages are equally large' : 'if all ages are equally large'), x, y + size * 2.75, { size, weight: 600, color: theme.ink2 });
    });
    for (const q of [20, 40, 60, 80]) text(g, String(q), X(q), mid + 7, { size: ctx.phone ? 13 : 14, weight: 700, color: theme.ink, align: 'center', halo: theme.ground, haloWidth: 5 });
  }

  // ================================================================ act 2: places, flows and the law
  /** a net: places p with lon, lat, pop; F[i][j] true flows; `unit`: how many one dot stands for */
  function net(p, F, units) {
    const n = p.length, D = p.map(a => p.map(c => km(a, c))), out = F.map(r => sum(r)), all = sum(out), into = p.map((_, j) => sum(F.map(r => r[j]))), N = { p, F, D, n, out, all, into, units, cache: {} };
    /** share of its leavers that place i sends to each other place */
    N.law = (i, size, g) => { const w = p.map((q, j) => (j === i ? 0 : (size ? q.pop : 1) / D[i][j] ** g)), t = sum(w); return w.map(x => x / t); };
    N.score = (size, g) => (N.cache[size + '/' + g.toFixed(3)] ??= (() => { let ok = 0; for (let i = 0; i < n; i++) if (out[i]) { const w = N.law(i, size, g); for (let j = 0; j < n; j++) ok += Math.min(F[i][j], out[i] * w[j]); } return ok / all; })());
    N.arrive = (size, g) => { const a = new Float64Array(n); for (let i = 0; i < n; i++) if (out[i]) N.law(i, size, g).forEach((w, j) => (a[j] += w * out[i])); return a; };
    return N;
  }
  const big1m = M.countries.map((c, i) => ({ ...c, i })).filter(c => c.pop >= 1e6), at = new Map(big1m.map((c, k) => [c.i, k])), nm = new Map(places.map(p => [p.id, p.name]));
  const FW = big1m.map(() => new Array(big1m.length).fill(0)); for (const [o, d, n] of M.pairs) if (n && at.has(o) && at.has(d)) FW[at.get(o)][at.get(d)] = n;
  const SWE = net(S.counties, S.flows.map((r, i) => Array.from(r, (x, j) => (i === j ? 0 : x))), [100, 200]), WLD = net(big1m.map(c => ({ ...c, name: nm.get(c.id) || c.id })), FW, [1e5, 2e5]);
  const id = s => WLD.p.findIndex(c => c.id === s);

  /** dots of a net: o origin, t true destination, d where the law has put it, ok; seen: ok as painted, it changes when the dot arrives; x, y now, fx, fy from, tx, ty to, t0 start, len duration */
  function people(N) {
    N.U = N.units[+ctx.phone]; const carry = new Float64Array(N.n), slip = { c: 0 }; N.q = N.out.map(o => { const w = o / N.U + slip.c, k = Math.round(w); slip.c = w - k; return k; }); const m = sum(N.q);
    N.m = m; for (const k of ['o', 't', 'd', 'rank']) N[k] = new Int16Array(m); N.ok = new Uint8Array(m); N.seen = new Uint8Array(m); for (const k of ['x', 'y', 'fx', 'fy', 'tx', 'ty', 't0', 'len']) N[k] = new Float64Array(m);
    let k = 0; N.true = N.F.map((r, i) => (N.q[i] ? whole(r.map(x => x / N.out[i]), N.q[i], carry) : [])); for (let i = 0; i < N.n; i++) N.true[i].forEach((c, j) => { for (; c > 0; c--, k++) { N.o[k] = i; N.t[k] = j; N.d[k] = i; } });
    N.count = new Int32Array(N.n); N.hold = new Int32Array(N.n); N.t.forEach(j => N.hold[j]++); N.state = null; N.dealt = new Map();
  }
  /** whole dots for a law. Rounding small flows loses matches, so it leans towards the truth just as far as the share of right dots needs to equal the exact one */
  function* dealing(N, size, g) {
    const known = N.dealt.get(size + ' ' + g); if (known) return known.map(c => c && c.slice());   // a law is dealt out once; assign() uses up its copy
    const laws = N.q.map((q, i) => (q ? N.law(i, size, g) : null)), goal = N.score(size, g) * N.m; let lo = 0, hi = 1, best = null, gap = 1e9;
    for (let it = 0; it < 7 && gap > N.m * 0.003; it++, yield) {
      const lean = it ? (lo + hi) / 2 : (N.lean ?? 0.4), carry = new Float64Array(N.n); let hits = 0;
      const caps = laws.map((w, i) => { if (!w) return null; const T = N.true[i], c = whole(w, N.q[i], carry, (j, n) => (T[j] > n ? lean : 0)); for (let j = 0; j < N.n; j++) hits += Math.min(c[j], T[j]); return c; });
      if (Math.abs(hits - goal) < gap) { gap = Math.abs(hits - goal); best = caps; N.lean = lean; } if (hits < goal) lo = lean; else hi = lean;
    }
    return best;
  }
  const deal = (...a) => atOnce(dealing(...a));
  /** sends everybody out by a law. A dot that is wrong and may stay where it is, stays */
  function assign(N, state) {
    N.state = state; const { m, o, t, d, ok } = N;
    if (state === 'home') { d.set(o); ok.fill(0); } else if (state === 'real') { d.set(t); ok.fill(1); } else {
      const [size, g] = state, caps = deal(N, size, g); let k = 0;
      for (let i = 0; i < N.n; i++) if (N.q[i]) {
        const cap = caps[i], end = k + N.q[i], rest = [];
        for (let q = k; q < end; q++) if (cap[t[q]] > 0) { cap[t[q]]--; d[q] = t[q]; ok[q] = 1; } else rest.push(q);
        const lost = rest.filter(q => { ok[q] = 0; if (d[q] !== i && cap[d[q]] > 0) { cap[d[q]]--; return false; } return true; });
        if (N.n < 50) { // everybody who has to move goes to the nearest place that has room
          const open = [...N.p.keys()].filter(j => cap[j] > 0), ways = [...new Set(lost.map(q => d[q]))].flatMap(a => open.map(j => [a, j, N.D[a][j]])).sort((a, b) => a[2] - b[2]), from = new Map(); for (const q of lost) (from.get(d[q]) || from.set(d[q], []).get(d[q])).push(q);
          for (const [a, j] of ways) for (const l = from.get(a); l.length && cap[j] > 0; cap[j]--) d[l.pop()] = j;
        } else { let j = 0; for (const q of lost) { while (!cap[j]) j++; cap[j]--; d[q] = j; } } k = end;
      }
    }
    N.count.fill(0); for (const w of [1, 0]) for (let q = 0; q < m; q++) if (ok[q] === w) N.rank[q] = N.count[d[q]]++;
  }
  /** Two beats. First only those who change their place turn light and fly, the longest way first; the others are dim and wait. Then all pools close their gaps
   *  and right and wrong get their colours. Those who were still on their way from the step before fly on from where they are */
  function beats(N, before) {
    const now = ctx.now, was = N.beat, move = new Uint8Array(N.m), way = new Float64Array(N.m); let most = 1;
    for (let q = 0; q < N.m; q++) { const c = N.at[N.d[q]], ra = N.c * Math.sqrt(N.rank[q] + 0.5), an = N.rank[q] * GOLD; N.fx[q] = N.x[q]; N.fy[q] = N.y[q]; N.tx[q] = c.x + ra * Math.cos(an); N.ty[q] = c.y + ra * Math.sin(an); if (N.d[q] !== before[q] || (was ? was.move[q] && N.len[q] : N.len[q])) { move[q] = 1; most = Math.max(most, (way[q] = Math.hypot(N.tx[q] - N.x[q], N.ty[q] - N.y[q]))); } }
    for (let q = 0; q < N.m; q++) { N.t0[q] = now + (move[q] ? 300 + 600 * (1 - way[q] / most) : 1700); N.len[q] = move[q] ? 800 : 500; }
    N.beat = { t0: now, move, way, from: was ? was.up : 0, up: was ? was.up : 0, close: 0 }; ctx.invalidate();
  }
  /** a point on the way of dot q, a little bowed to the side */
  const onWay = (N, q, e) => { const dx = N.tx[q] - N.fx[q], dy = N.ty[q] - N.fy[q], s = Math.sin(e * Math.PI) * 0.12; return [N.fx[q] + dx * e - dy * s, N.fy[q] + dy * e + dx * s]; };
  /** aim every dot at its place in its pool; moves take their time from the distance */
  function aim(N, dur = 1300, spread = 700) {
    N.beat = null; const now = ctx.now; for (let q = 0; q < N.m; q++) {
      const c = N.at[N.d[q]], ra = N.c * Math.sqrt(N.rank[q] + 0.5), an = N.rank[q] * GOLD; N.fx[q] = N.x[q]; N.fy[q] = N.y[q]; N.tx[q] = c.x + ra * Math.cos(an); N.ty[q] = c.y + ra * Math.sin(an);
      const far = Math.hypot(N.tx[q] - N.x[q], N.ty[q] - N.y[q]); N.t0[q] = now + (far > 12 * N.c ? ((q * 0.618034) % 1) * spread : 0); N.len[q] = far > 12 * N.c ? dur : dur * 0.6;
      if (ctx.still || !dur) { N.x[q] = N.tx[q]; N.y[q] = N.ty[q]; N.len[q] = 0; N.seen[q] = N.ok[q]; }
    }
    ctx.invalidate();
  }
  function fly(N) {
    let on = false; const now = ctx.now;
    if (N.beat) {
      const B = N.beat, t = now - B.t0; B.close = smooth(clamp((t - 1700) / 500)); B.up = lerp(B.from, 1, smooth(clamp(t / 300))) * (1 - B.close);
      if (t >= 2200 || ctx.still) { N.beat = null; N.x.set(N.tx); N.y.set(N.ty); N.len.fill(0); N.seen.set(N.ok); return true; }
      for (let q = 0; q < N.m; q++) { if (!N.len[q]) continue; const p = clamp((now - N.t0[q]) / N.len[q]); if (p <= 0) continue; if (B.move[q]) [N.x[q], N.y[q]] = onWay(N, q, ease.inOut(p)); else { const e = ease.inOut(p); N.x[q] = lerp(N.fx[q], N.tx[q], e); N.y[q] = lerp(N.fy[q], N.ty[q], e); } if (p >= 1) N.len[q] = 0; }
      return true;
    } for (let q = 0; q < N.m; q++) { if (!N.len[q]) continue; const p = clamp((now - N.t0[q]) / N.len[q]); if (p >= 1) { N.x[q] = N.tx[q]; N.y[q] = N.ty[q]; N.len[q] = 0; N.seen[q] = N.ok[q]; continue; } on = true; if (p > 0.8) N.seen[q] = N.ok[q]; const e = ease.inOut(p), dx = N.tx[q] - N.fx[q], hop = Math.sin(e * Math.PI) * Math.min(60, Math.abs(dx) * 0.16 + 4) * (Math.abs(dx) > 10 * N.c ? 1 : 0); N.x[q] = N.fx[q] + dx * e; N.y[q] = lerp(N.fy[q], N.ty[q], e) - hop; }
    return on;
  }

  // ---------------------------------------------------------------- the map: rings near their true positions, pushed apart until they fit
  function* settle(N, area, project, c) {
    N.c = c; const pt = N.p.map(p => project(p)), xs = pt.map(p => p[0]), ys = pt.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = area.pad;
    const k = Math.min((area.w - 2 * pad) / (x1 - x0), (area.h - 2 * pad) / (y1 - y0)), cx = area.x + area.w / 2, cy = area.y + area.h / 2; N.map = p => { const q = project(p); return { x: cx + (q[0] - (x0 + x1) / 2) * k, y: cy + (q[1] - (y0 + y1) / 2) * k }; };
    const all = N.n > 50, expect = N.arrive(1, 1), even = N.m / N.n; N.at = N.p.map((p, j) => { const q = N.map(p); return { ...q, hx: q.x, hy: q.y, R: c * Math.sqrt(N.into[j] / N.U), need: c * Math.sqrt(Math.max(N.into[j] / N.U, all ? (ctx.phone ? 0.7 : 0.85) * expect[j] / N.U : even * 0.55)) + (all ? 1.2 : 4) }; });
    const A = N.at; for (let it = 0; it < 260; it++) {
      if (it % 12 === 11) yield;
      const pull = it < 200 ? 0.03 : 0; for (const a of A) { a.x += (a.hx - a.x) * pull; a.y += (a.hy - a.y) * pull; }
      for (let i = 0; i < N.n; i++) for (let j = i + 1; j < N.n; j++) { const p = A[i], q = A[j], dx = q.x - p.x, dy = q.y - p.y, need = p.need + q.need, d2 = dx * dx + dy * dy; if (d2 >= need * need) continue; const d = Math.sqrt(d2) || 1, s = (need - d) / d / 2; p.x -= dx * s; p.y -= dy * s; q.x += dx * s; q.y += dy * s; }
      for (const a of A) { a.x = clamp(a.x, area.x + a.need, area.x + area.w - a.need); a.y = clamp(a.y, area.y + a.need + 20, area.y + area.h - a.need - 18); }
    }
  }
  const rings = { SWE: land.countries.find(c => c.id === 'SWE').rings };
  let panel, chart;
  function* layoutMaps() {
    const big = !ctx.compact, ph = ctx.phone, sw = ph ? b.w * 0.56 : big ? Math.min(b.w * 0.56, 520) : b.w * 0.55, wh = b.h * (ph ? 0.6 : big ? 0.7 : 0.66);
    for (const N of [SWE, WLD]) { people(N); for (const w of [[0, 0], [1, 0], [1, 1]]) { yield; const c = yield* dealing(N, ...w); N.dealt.set(w.join(' '), c); } yield; }
    yield* settle(SWE, { x: b.x - (ph ? 8 : 6), y: b.y - (ph ? 4 : 20), w: sw, h: b.h + (ph ? 2 : 34), pad: ph ? 14 : 26 }, p => [p.lon * 0.47, -p.lat], big ? Math.min(2.75, b.h / 290) : ph ? Math.min(1.95, b.h / 150) : 1.9);
    yield* settle(WLD, { x: b.x - 4, y: b.y - (ph ? 10 : 20), w: b.w + 8, h: wh, pad: ph ? 14 : 30 }, p => [p.lon * Math.cos((p.lat * Math.PI) / 260), -p.lat * 1.25], big ? Math.min(2.6, b.w / 330) : ph ? 1.35 : b.w / 330);
    panel = { S: { x: b.x + sw + (ph ? 2 : 34), y: b.y + (big ? 10 : 0), w: b.w - sw - (ph ? 0 : 34) }, W: { x: b.x, y: b.y + wh - (ph ? 0 : 4), w: b.w, sky: Math.max(...WLD.at.map(a => a.y + a.R)) } };
  }

  const DASH = [3.5, 3.5], wrongInk = () => theme.ink2, lawful = WLD.arrive(1, 1), ghosts = ['IND', 'CHN'].map(c => [id(c), lawful[id(c)]]);        // the pools of the law that vanish in step 6
  /** one net with its rings; k: size of the picture, (ox, oy): the point that stays, `lit`: only the leavers of this place */
  function drawNet(g, N, alpha, k, ox, oy, lit) {
    if (alpha <= 0.01) return; g.save(); g.globalAlpha = alpha; g.translate(ox, oy); g.scale(k, k); g.translate(-ox, -oy);
    const rad = N.c * 0.8;
    g.lineCap = 'round'; g.lineWidth = rad * 2; const paint = (test, col, a) => { g.beginPath(); for (let q = 0; q < N.m; q++) if (test(q)) { g.moveTo(N.x[q], N.y[q]); g.lineTo(N.x[q] + 0.01, N.y[q]); } g.strokeStyle = col; g.globalAlpha = alpha * a; g.stroke(); };
    const plain = N.state === 'home' ? theme.ink : wrongInk();
    if (N === SWE && v.tint > 0.01) { for (let a = 1; a < 100; a++) paint(q => N.age?.[q] === a, mix(theme.age(a), plain, 1 - v.tint), 1); }
    else if (lit != null) { paint(q => N.o[q] !== lit, plain, 0.28); paint(q => N.o[q] === lit && !N.seen[q], theme.ink, 1); paint(q => N.o[q] === lit && N.seen[q], theme.accent, 1); }
    else if (N.beat) {
      const { move, up, close, way } = N.beat, now = ctx.now, dim = 1 - 0.65 * up; paint(q => !move[q] && !N.seen[q], plain, dim); paint(q => !move[q] && N.seen[q], theme.accent, dim);
      for (let s = 0; s < 3; s++) { // a tail of 60 px at most, in three pieces
        g.beginPath(); for (let q = 0; q < N.m; q++) { if (!move[q] || !N.len[q]) continue; const p = (now - N.t0[q]) / N.len[q]; if (p <= 0 || p >= 1) continue; const e = ease.inOut(p), back = Math.min(e, 60 / Math.max(1, way[q]), e - ease.inOut(Math.max(0, p - 0.14))); g.moveTo(...onWay(N, q, e - (back * s) / 3)); g.lineTo(...onWay(N, q, e - (back * (s + 1)) / 3)); }
        g.strokeStyle = theme.ink; g.lineWidth = rad * (1.5 - s * 0.35); g.globalAlpha = alpha * [0.5, 0.3, 0.14][s]; g.stroke();
      }
      g.lineWidth = rad * (2 + up); paint(q => move[q] && !N.ok[q], mix(plain, theme.ink, up || 1 - close), 1); paint(q => move[q] && N.ok[q], mix(theme.accent, theme.ink, up), 1);
    } else { paint(q => !N.seen[q], plain, 1); paint(q => N.seen[q], theme.accent, 1); }
    g.beginPath(); for (const a of N.at) if (a.R > 1.5) { g.moveTo(a.x + a.R + rad * 0.6, a.y); g.arc(a.x, a.y, a.R + rad * 0.6, 0, 6.2832); } g.strokeStyle = theme.ink; g.globalAlpha = alpha * (N === SWE ? 0.75 : 0.6); g.lineWidth = N === SWE && !ctx.phone ? 1.4 : 1; g.stroke();
    if (N === WLD && v.real > 0.01) { g.beginPath(); for (const [j, n] of ghosts) { const a = N.at[j], R = N.c * Math.sqrt(n / N.U) + rad; g.moveTo(a.x + R, a.y); g.arc(a.x, a.y, R, 0, 6.2832); } g.globalAlpha = alpha * v.real; g.strokeStyle = wrongInk(); g.lineWidth = 1.2; g.setLineDash(DASH); g.stroke(); g.setLineDash([]); }
    g.restore();
  }
  /** step 4: a ring that opens from Stockholm to its neighbours, the sign for distance */
  function reach(g, alpha) {
    const t = ctx.step === 4 && SWE.beat ? ctx.now - SWE.beat.t0 : 0; if (t < 300 || t > 1500 || alpha < 0.01) return; const a = SWE.at[0], e = ease.out(clamp((t - 300) / 600)), far = SWE.at.map(q => Math.hypot(q.x - a.x, q.y - a.y)).sort((p, q) => p - q)[4];
    g.save(); g.globalAlpha = alpha * smooth(clamp((t - 300) / 150)) * (1 - smooth(clamp((t - 900) / 600))); g.beginPath(); g.arc(a.x, a.y, lerp(a.R, far, e), 0, 7); g.strokeStyle = theme.ink; g.lineWidth = 2; g.stroke(); g.restore();
  }
  function shore(g, alpha) { // Sweden's coast, very faint: only to say where north is
    if (alpha <= 0.01) return; g.save(); g.globalAlpha = alpha; g.beginPath(); for (const ring of rings.SWE) ring.forEach(([lon, lat], i) => { const q = SWE.map({ lon, lat }); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); }); g.fillStyle = theme.ground2 || theme.rule; g.fill(); g.restore();
  }

  // names and the side of the pool on which they stand
  const NAMES = { S: { Stockholm: 'r', Skåne: 'b', 'Västra Götaland': 't', Uppsala: 'r', Gotland: 'r', Norrbotten: 't', Jämtland: 't', Västerbotten: 'r' }, W: { USA: 't', IND: 'b', CHN: 't', DEU: 't', SAU: 'b', RUS: 't', CAN: 'r', AUS: 'b', BRA: 'r' } }, FEW = ['Stockholm', 'Skåne', 'Norrbotten', 'USA', 'IND', 'CHN', 'DEU', 'AUS'];
  const SHORT = { USA: 'United States' }, TOLD = ['USA', 'IND', 'CHN'];
  /** where a line of half width h goes, so that it lies on nobody else's ring: [aside, away from its own ring] */
  const aside = (N, j, x, y, h, size, up) => {
    const near = N.at.filter((a, i) => i !== j && (a.R > 1.5 || N.hold[i])); let to = [0, 0], best = -1e9;
    for (let e = 0; e <= 9; e += 3) for (let d = -24; d <= 24; d += 3) { const X = x + d, Y = y + (up ? -e : e); if ((d && X < h + 8) || (e && Y < size * 2.4)) continue; const free = Math.min(5, ...near.map(a => Math.hypot(Math.max(0, Math.abs(a.x - X) - h), Math.max(0, Math.abs(a.y - Y + size * 0.35) - size * 0.45)) - Math.max(a.R, 2))) - (Math.abs(d) + e) * 0.05; if (free > best) { best = free; to = [d, Y - y]; } } return to;
  };
  function names(g, k) {
    const W = v.world > 0.5, N = W ? WLD : SWE, ph = ctx.phone, size = ph ? 13 : 15, alpha = k * Math.abs(v.world * 2 - 1);
    for (let [n, side] of Object.entries(NAMES[W ? 'W' : 'S'])) {
      if (ph && !FEW.includes(n)) continue; if (ctx.compact && ['CAN', 'SAU', 'Västra Götaland', 'Gotland'].includes(n)) continue; if (ph && n === 'Norrbotten') side = 'l'; const j = W ? id(n) : SWE.p.findIndex(p => p.name === n), a = N.at[j], name = SHORT[n] || N.p[j].name, R = Math.max(a.R, N.c * Math.sqrt(W ? Math.max(N.hold[j], (lawful[j] / N.U) * (TOLD.includes(n) ? 1 : 1 - v.real)) : Math.max(N.hold[j], N.m / N.n))) + 4; g.font = font(size, 600); const half = g.measureText(name).width / 2, x = side === 'l' ? a.x - R - 2 : side === 'r' ? a.x + R + 2 : Math.max(a.x, half + 6), y = a.y + (side === 't' ? -R - 3 : side === 'b' ? R + size * 0.9 : 5), o = { size, weight: 600, color: theme.ink, align: side === 'l' ? 'right' : side === 'r' ? 'left' : 'center', halo: theme.ground, haloWidth: 5 };
      if (W && v.hill > 0.5 && st.won.W && (n === 'AUS' || y > panel.W.y - 20)) continue;                    // the words at the top of the hill need the place
      // a phone names Stockholm only between bars or axis and the key; Canada and Germany have a name where the word does not cover another large pool
      if (n === 'CAN' || n === 'DEU' ? low || N.at.some((c, i) => i !== j && c.R > a.R / 2 && Math.hypot(Math.max(0, Math.abs(c.x - x - (n === 'CAN' ? half : 0)) - half), Math.max(0, Math.abs(c.y - y + 5) - 5)) < c.R - 1) : n === 'Stockholm' ? ph && (y - size < (v.hill > 0.5 ? Math.min(b.y + 236, foot - 94) + 20 : b.y + (low ? 175 : 211)) || y > foot - 73) : low && n === 'AUS' && v.real > 0.5) continue;
      const told = W && v.real > 0.01 && TOLD.includes(n) && !(ph && n === 'CHN'), up = told && side === 't' ? size * 1.2 : 0; let dx = 0, dy = 0;
      if (told) { const m = x => fmt.num(x / 1e6, x < 1e7 ? 1 : 0), str = `${m(N.into[j])} million, law ${m(lawful[j])}`, y2 = y - up + size * 1.2, h = g.measureText(str).width / 2, x2 = Math.max(x, h + 8); [dx, dy] = aside(N, j, x2, y2, h, size, side === 't'); text(g, str, x2 + dx, y2 + dy, { ...o, color: theme.ink2, alpha: alpha * v.real }); }
      text(g, name, x + dx * v.real, y + (dy - up) * v.real, { ...o, alpha });
    }
  }

  // ---------------------------------------------------------------- numbers beside the map
  function board(g) {
    const k = v.map; if (k < 0.01) return; const W = v.world > 0.5, ph = ctx.phone, big = !ctx.compact, N = W ? WLD : SWE, q = W ? panel.W : panel.S, a = k * Math.abs(v.world * 2 - 1), num = ph ? 40 : big ? 92 : 62, size = ph ? 13 : 16, old = 1 - clamp(v.real / 0.09), fresh = clamp((v.real - 0.5) * 2); g.save(); g.globalAlpha = a;                    // with 700 ms: gone after 200, there from 350
    const what = W ? 'country' : 'county', nx = q.x, ny = q.y + num * 0.82, beside = !ph || (low && !W), gap = ph ? 8 : 12, wide = (W ? q.w * (b.w < 700 ? 0.46 : 0.42) - 14 : q.w) - gap;
    if (v.now > 0.004) {
      const s = String(Math.round(v.now * 100)), o = { size: size + (ph ? 0 : 2), weight: 600, color: theme.ink }, len = (t, ...f) => { g.font = font(...f); return g.measureText(t).width; };
      const fit = beside ? Math.min(1, (wide - len('right ' + what, o.size, 600)) / len('100', num, 800, 'display')) : 1, tall = num * lerp(1, fit, clamp(v.now * 10 - 9)), wx = nx + (beside ? gap + len(s, tall, 800, 'display') : 0);                    // three digits: smaller where the words beside them have no room
      g.globalAlpha = a * old; text(g, s, nx, ny, { size: tall, weight: 800, face: 'display', color: theme.accent }); text(g, 'of 100 in the', wx, ny + (beside ? -size * 1.25 : 19), o); text(g, 'right ' + what, wx, ny + (beside ? 0 : 35), o);
      if (v.bars > 0.01) { // what every ingredient has added
        const slim = big && b.w < 700, bx = W ? q.x + q.w * (slim ? 0.42 : 0.36) : q.x, by = W ? q.y + (low ? 0 : ph ? 8 : 14) : ny + (low ? 30 : ph ? 66 : 64), bw = W ? q.w - (bx - q.x) : q.w - (ph ? 0 : 20), row = ph ? (W ? 31 : 44) : W ? Math.min(slim ? 40 : big ? 44 : 38, (foot - by) / 2 - 29) : 58, val = W ? [v.w0, v.w1, v.w2] : [v.s0, v.s1, v.s2], X = x => bx + x * (bw - (ph ? 24 : 36)); let last = -1; val.forEach((x, i) => { if (x > 0.005) last = i; });
        val.forEach((x, i) => { if (x <= 0.005) return; const y = by + i * row, on = i === last; g.globalAlpha = a * v.bars * old; text(g, SAY[i], bx, y + size * 0.8, { size, weight: 600, color: on ? theme.ink : theme.ink2 }); const yb = y + size * 1.45, h = ph ? 5 : 8; g.fillStyle = theme.rule; g.fillRect(bx, yb, X(1) - bx, h); g.fillStyle = on ? theme.accent : theme.ink2; g.fillRect(bx, yb, X(x) - bx, h); text(g, String(Math.round(x * 100)), X(1) + (ph ? 5 : 9), yb + h / 2 + 5, { size, weight: 700, color: on ? theme.accent : theme.ink2 });
          if (W) { const s = X(SWE.score(+(i > 0), +(i > 1))); line(g, s, yb - 4, s, yb + h + 4, theme.ink, 2); if (!i) { const f = [ph ? 13 : size - 1, 600]; text(g, 'Sweden', Math.max(s, bx + len(SAY[0], size, 600) + 14 + len('Sweden', ...f) / 2), yb - 9, { size: f[0], weight: 600, color: theme.ink, align: 'center' }); } } });
      }
    }
    g.globalAlpha = a; key(g, q, W, N, what, size); if (W && fresh > 0) { g.globalAlpha = a * fresh; corridors(g, true, q.x, q.y + (low ? 18 : ph ? 14 : 24), q.w, size); } if (!W && big && v.bars > 0.01 && v.c0 > 0) { g.globalAlpha = a * v.bars; corridors(g, false, q.x, ny + 262, q.w, size, Math.max(0, Math.floor((b.b - 74 - ny - 262) / 172))); } if (v.hill > 0.01) { g.globalAlpha = a * v.hill; hill(g, q, W, N, size); }
    g.restore();
  }
  /** what a dot is, what a ring is; where everybody stands in the right country, the rings of the law take the place of the wrong dots */
  function key(g, q, W, N, what, size) {
    const ph = ctx.phone, slim = W && b.w < 740, real = W && v.real > 0.5, law = [null, 'sent by the law', DASH], where = W && b.w < 640 ? '' : ' ' + what, L = [[theme.accent, 'right' + where], [wrongInk(), 'wrong' + where], [null, ph || slim ? 'really arrived' : 'as many as really arrived']], unit = W ? `1 dot = ${fmt.int(N.U)} people${b.w < 290 ? '' : ph || slim ? ' (UN, 2024)' : ', UN estimate 2024'}` : `1 dot = ${N.U} moves`, r = ph ? 3 : 4.5; let x = q.x, y = foot - (ph ? 0 : 4);
    const put = ([c, s, dash], x, y) => { if (c) { g.beginPath(); g.arc(x + r, y - size * 0.32, r, 0, 7); g.fillStyle = c; g.fill(); } else { g.beginPath(); g.arc(x + r, y - size * 0.32, r + 1, 0, 7); g.strokeStyle = dash ? wrongInk() : theme.ink; g.lineWidth = 1.4; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); } text(g, s, x + r * 2 + 7, y, { size: size - (ph ? 0 : 1), color: theme.ink2 }); g.font = font(size - (ph ? 0 : 1), 500); return r * 2 + 7 + g.measureText(s).width + (ph ? 12 : 22); };
    if (!W) { const lh = size * 1.45, y0 = y - lh * 3; text(g, unit, x, y0, { size: size - (ph ? 0 : 1), weight: 600, color: theme.ink2 }); L.forEach((l, i) => put(l, x, y0 + lh * (i + 1))); return; }
    if (ph) L.splice(0, 3, ...(real ? [law] : [[theme.accent, 'right'], [wrongInk(), 'wrong']])); else if (real) L.splice(1, 2, L[2], law); text(g, unit, x, y, { size: ph ? size : size - 1, weight: 600, color: theme.ink2 }); g.font = font(ph ? size : size - 1, 600); x += g.measureText(unit).width + (ph ? 16 : 26); const a = g.globalAlpha; for (const [i, l] of L.entries()) { g.globalAlpha = a * (ph || i ? Math.abs(v.real * 2 - 1) : 1); x += put(l, x, y); }
  }
  const PAIRS = { W: [['IND', 'CHN', 'India to China'], ['MEX', 'USA', 'Mexico to the United States', 'Mexico to the USA']].map(([o, d, ...name]) => ({ o: id(o), d: id(d), name })), S: [['Uppsala', 1], ['Västra Götaland', 1]].map(([n]) => ({ o: 0, d: SWE.p.findIndex(p => p.name === n), name: [`Stockholm to ${n}`] })) };
  const sent = (N, p, size, g) => N.law(p.o, size, g)[p.d] * N.out[p.o];
  /** two corridors, law above and fact below, in the dots of the map; across (world) or one below the other (Sweden) */
  function corridors(g, W, x, y, w, size, upTo = 2) {
    const ph = ctx.phone, tight = W && b.h < 640, N = W ? WLD : SWE, U = N.U, row = tight ? 4 : 5, gap = ph ? 14 : 40, cw = W ? (w - gap) / 2 : w, most = W ? 113 : 98, dy = ph ? 14 : W ? 18 : 9, more = ph ? 22 : !W ? 28 : tight ? 24 : 34, room = W ? foot - y - dy - more - size * 2.1 - (ph ? 4 : 10) : 1e3;      // room: for the rows of dots of law and fact, above the key
    const s = Math.min(ph ? 5 : tight ? 6 : 9, room / (row * 2), (cw - (W && !ph ? 110 : 0)) / Math.ceil((most * 1e5) / (W ? U : U * 1000) / row));
    PAIRS[W ? 'W' : 'S'].slice(0, upTo).forEach((p, i) => {
      const x0 = W ? x + i * (cw + gap) : x, y0 = W ? y : y + i * (row * s * 2 + size * 5.6), n = W ? sent(N, p, 1, 1) : v['c' + i], F = N.F[p.o][p.d]; text(g, (ph && p.name[1]) || p.name[0], x0, y0, { size: size + (W ? 1 : 0), weight: 700, color: theme.ink });
      [[n, 'law', wrongInk()], [F, 'fact', theme.accent]].forEach(([n, l, c], j) => { const y = y0 + dy + j * (row * s + more); text(g, `${l}: ${n > 1e5 ? fmt.num(n / 1e6, 1) + ' million' : fmt.int(j ? n : Math.round(n / 100) * 100)}`, x0, y + size * 0.7, { size: W ? size : size - 1, weight: 600, color: j ? theme.accent : theme.ink2 }); g.fillStyle = c; g.beginPath(); for (let k = 0; k < Math.round(n / U); k++) { const x = x0 + s * (0.5 + Math.floor(k / row)), yy = y + size * 1.1 + s * (0.5 + (k % row)); g.moveTo(x + s * 0.42, yy); g.arc(x, yy, s * 0.42, 0, 7); } g.fill(); });
    });
  }

  // ---------------------------------------------------------------- the last step: a hill that the reader walks along
  const st = { where: 'S', g: { S: 0.3, W: 0.3 }, seen: { S: [0.3, 0.3], W: [0.3, 0.3] }, won: { S: false, W: false }, real: false }, GMAX = 4, TOP = { S: 1, W: 2.35 }, FIT = { S: 0.74, W: 1.32 };
  function hill(g, q, W, N, size) {
    const ph = ctx.phone, w = st.where, x0 = W ? q.x + q.w * (ph ? 0.36 : b.w < 700 ? 0.46 : 0.42) : q.x, x1 = b.r - (ph ? 2 : 6), y1 = W ? foot - (ph ? 40 : 62) : ph ? Math.min(q.y + 236, foot - 94) : Math.min(q.y + 400, b.b - 150), y0 = W ? Math.max(q.y + (ph ? 0 : 10), q.sky + (ph ? 36 : 48)) : ph ? Math.min(q.y + 128, y1 - 84) : Math.max(q.y + 130, y1 - 210), X = linear([0, GMAX], [x0, x1]), Y = linear(W ? [0, 0.3] : [0.4, 0.88], [y1, y0]), [a, c] = st.seen[w], f = x => N.score(1, x);
    line(g, x0, y1, x1, y1, theme.ink3, 1.2); for (const t of ph ? [0, 2, 4] : [0, 1, 2, 3, 4]) text(g, String(t), X(t), y1 + 16, { size: ph ? 13 : size - 1, color: theme.ink2, align: t ? (t === GMAX ? 'right' : 'center') : 'left' });
    if (!ph) text(g, 'strength of distance', x1, y1 + 35, { size: ph ? 13 : size - 1, color: theme.ink2, align: 'right' });
    line(g, X(FIT[w]), y1, X(FIT[w]), y1 - 9, theme.ink, 2); text(g, String(FIT[w]), X(FIT[w]) + (b.w < 290 ? 5 : ph ? 0 : 3), ph ? y1 + 16 : y1 - 14, { size: ph ? 13 : 14, weight: 600, color: ph ? theme.ink : theme.ink2, align: ph ? 'center' : 'right' });
    const n = Math.max(2, Math.round((c - a) / 0.05) + 1); curve(g, n, i => { const x = a + ((c - a) * i) / (n - 1); return [X(x), Y(f(x))]; }, theme.ink, 2.2);
    const x = X(st.g[w]), y = Y(f(st.g[w])); line(g, x, y1, x, y, theme.accent, 1.4); g.beginPath(); g.arc(x, y, ph ? 5 : 7, 0, 7); g.fillStyle = theme.accent; g.fill(); chart = { x0, x1, y0, y1 };
    if (st.won[w]) { const lines = W ? ['The top, at 2.35:', '71 of 100 stay wrong'] : ['The top, at 1.0:', 'twice as far, half as many'], tx = clamp(X(TOP[w]), x0 + (ph ? 62 : 90), x1 - (ph ? 60 : 90)); lines.forEach((s, i) => text(g, s, W ? tx : tx + (ph ? 0 : 0), Y(f(TOP[w])) - (ph ? 24 : 34) + i * (size + 3), { size: ph ? 13 : size, weight: 700, color: theme.ink, align: 'center', halo: theme.ground })); }
  }

  // ---------------------------------------------------------------- controls
  const setLaw = (N, w, dur, spread) => { const before = dur === 'beats' && N.d.slice(); assign(N, w); before ? beats(N, before) : aim(N, dur, spread); };
  const LAW = i => (i === 'home' || i === 'real' ? i : [+(i > 0), +(i > 1)]);
  let plan = [], hot = null;
  const chips = ui.choice(ctx.controls('.three'), { label: 'Send them out', options: [['0', 'equal shares'], ['1', 'by size'], ['2', 'size ÷ distance']], value: '2', on: i => { plan = []; world(+i); } });
  /** the world with the first i ingredients */
  function world(i, dur = 1300) { setLaw(WLD, LAW(i), dur); chips.set(String(i)); const s = [0, 1, 2].map(k => WLD.score(+(k > 0), +(k > 1))); v.to({ now: s[i], w0: s[0], w1: i > 0 ? s[1] : 0, w2: i > 1 ? s[2] : 0 }, { dur: 900 }); }
  function sweden(i, dur = 1300) { setLaw(SWE, LAW(i), dur); const s = [0, 1, 2].map(k => SWE.score(+(k > 0), +(k > 1))), n = i === 'home' ? -1 : i; v.to({ now: n < 0 ? 0 : s[n], s0: n >= 0 ? s[0] : 0, s1: n > 0 ? s[1] : 0, s2: n > 1 ? s[2] : 0, c0: n < 0 ? 0 : sent(SWE, PAIRS.S[0], +(n > 0), +(n > 1)), c1: n < 0 ? 0 : sent(SWE, PAIRS.S[1], +(n > 0), +(n > 1)) }, dur === 'beats' ? { dur: 500, delay: 1700 } : { dur: dur ? 1000 : 0, delay: dur ? 300 : 0 }); }
  const box = ctx.controls('.play');
  const which = ui.choice(box, { label: 'Where', options: [['S', 'Sweden'], ['W', 'the world']], value: 'S', on: w => { st.where = w; lever.set(st.g[w]); play(true); } });
  const lever = ui.range(box, { label: 'Strength of distance', min: 0, max: GMAX, step: 0.05, value: 0.3, format: x => fmt.num(x, 2), on: x => { const w = st.where, s = st.seen[w]; st.g[w] = x; s[0] = Math.min(s[0], x); s[1] = Math.max(s[1], x); if (Math.abs(x - TOP[w]) < 0.051) st.won[w] = true; st.real = false; truth.set(false); play(false, 420); } });
  const truth = ui.toggle(box, { label: 'Show where they really went', value: false, on: r => { st.real = r; play(false); } });
  function play(change, dur = 1100) {
    const W = st.where === 'W', N = W ? WLD : SWE; v.to({ world: +W }, { dur: change ? 1100 : 700 }); setLaw(N, st.real ? 'real' : [1, st.g[st.where]], dur, dur > 1000 ? 600 : 100); v.to({ now: st.real ? 1 : N.score(1, st.g[st.where]) }, { dur: 350 });
    ctx.describe(st.real ? `${W ? 'The world' : 'Sweden'}, everybody where they really went: 100 of 100 people are in the right ${W ? 'country' : 'county'}.` : `${W ? 'The world' : 'Sweden'} with a strength of distance of ${fmt.num(st.g[st.where], 2)}: ${Math.round(N.score(1, st.g[st.where]) * 100)} of 100 people are in the right ${W ? 'country' : 'county'}.`);
  }

  // ---------------------------------------------------------------- pointer: whose place is this?
  function point(p) {
    hot = null; const W = v.world > 0.5, N = W ? WLD : SWE;
    if (ctx.step < 2) { const a = Math.floor(X.invert(p.x)); if (ctx.step === 0 && a > 0 && a < 100 && p.y > b.y && v.fall > 0.9) return ctx.tip.show(p.x, p.y, `<b>Aged ${a}</b><br>${Math.round(rate[a])} of 1,000 moved`); return ctx.tip.hide(); }
    let best = 1e9; N.at.forEach((a, j) => { const d = Math.hypot(p.x - a.x, p.y - a.y), R = Math.max(a.R, N.c * Math.sqrt(N.count[j])) + 5; if (d < R && d - R < best) { best = d - R; hot = j; } });
    if (hot == null || N.state === 'home') { hot = null; return ctx.tip.hide(); } const a = N.at[hot], n = x => (x >= 1e6 ? fmt.num(x / 1e6, 1) + ' million' : fmt.int(Math.round(x / 100) * 100)), sends = N.state === 'real' ? null : N.arrive(...N.state)[hot];
    ctx.tip.show(p.x, p.y, `<b>${N.p[hot].name}</b><br>${sends == null ? '' : `the law sends ${n(sends)}<br>`}${W ? 'living there' : 'really arrived'}: ${n(N.into[hot])}<br>Lit: the ${n(N.out[hot])} ${W ? 'born there' : 'who left'}`);
  }
  let touched = -1; // a finger leaves right after its tap
  ctx.onPointer({ move: point, tap(p) { point(p); touched = ctx.now; }, leave: () => { if (ctx.now === touched) return; hot = null; ctx.tip.hide(); } });

  ctx.numbers(() => {
    if (ctx.step < 2) return { caption: 'Moves to another municipality within Sweden, per 1,000 people of that age, 2024', head: ['Age', 'Everyone', 'Women', 'Men'], rows: [1, 5, 10, 14, 17, 18, 19, 20, 21, 22, 23, 24, 25, 30, 35, 40, 50, 60, 70, 80, 90].map(a => [a, ...['both', 'women', 'men'].map(s => fmt.num(S.between[s][a], 1))]) };
    const W = v.target('world') > 0.5, N = W ? WLD : SWE, A = [N.arrive(0, 0), N.arrive(1, 0), N.arrive(1, 1)], by = [...N.p.keys()].sort((i, j) => N.into[j] - N.into[i]).slice(0, 25);
    return { caption: W ? 'Migrants by country of residence, 2024: the 25 largest' : 'Arrivals from other counties of Sweden, 2024', head: [W ? 'Country' : 'County', 'In fact', 'Equal shares', 'By size', 'Size ÷ distance'], rows: by.map(j => [N.p[j].name, ...[N.into[j], ...A.map(a => a[j])].map(x => fmt.int(Math.round(x / (W ? 1000 : 1)) * (W ? 1000 : 1)))]) };
  });

  // ---------------------------------------------------------------- steps
  const later = (t, f) => plan.push([t, f]);
  function step(i, prev) {
    plan = []; hot = null; ctx.tip.hide(); const down = prev < i;
    if (i < 2) {
      ctx.describe(i ? `Moves into Tokyo in 1970 by age above a line, moves out of it below. If every age had equally many people, ${Math.round(young[0] * 100)} of 100 who came and ${Math.round(young[1] * 100)} of 100 who left would be aged 15 to 29.` : 'A wall of people of every age. Those who moved within a year fall out of it and form a curve with its peak at 21.');
      if (i === 0 && prev < 0 && !ctx.still) { v.set({ turn: 0, wall: 0, fade: 0, fall: 0, split: 0, pile: 1, map: 0, note: 0, cap: 0 }); v.to({ turn: 1 }, { dur: 900, ease: 'linear' }); v.to({ wall: 1 }, { dur: 1100, delay: 750, ease: 'linear' }); v.to({ fade: 1 }, { dur: 800, delay: 2300 }); v.to({ fall: 1 }, { dur: 1500, delay: 2800, ease: 'linear' }); v.to({ note: 1 }, { dur: 600, delay: 4100 }); }
      else { v.set({ turn: 1, wall: 1, fade: 1, fall: 1 }); v.to({ split: +(i === 1) }, { dur: 1600, ease: 'linear' }); v.to({ note: +(i === 0), cap: +(i === 1) }, { dur: 400, delay: 0 }); v.to({ cap: 0, note: 0 }, { dur: 200 }); v.to(i ? { cap: 1 } : { note: 1 }, { dur: 500, delay: prev === 2 ? 300 : 1400 }); v.to({ pile: 1, map: 0 }, { dur: 600 }); if (prev >= 2) v.set({ split: i }); }
      return;
    }
    v.set({ turn: 1, wall: 1, fade: 1, fall: 1, split: 1 }); v.to({ note: 0, cap: 0 }, { dur: 1 }); v.to({ map: 1 }, { dur: 700 }); v.set({ pile: 0 }); if (i < 5 && prev > 4) v.set({ world: 0, real: 0, hill: 0 }); v.to({ world: +(i === 5 || i === 6 || (i === LAST && st.where === 'W')), real: +(i === 6), bars: +(i < LAST), hill: +(i === LAST) }, { dur: i === 5 || (i === 4 && prev === 5) ? 1500 : 700 }); if (prev !== 1 || i !== 2) v.to({ tint: 0 }, { dur: 200 });
    if (i === 2) {
      if (prev === 1 && !ctx.still) { spotAll(); assign(SWE, 'home'); SWE.age = new Uint8Array(SWE.m); for (let q = 0; q < SWE.m; q++) { const p = P[Math.floor((q * P.length) / SWE.m)]; SWE.x[q] = p.x; SWE.y[q] = p.y; SWE.age[q] = p.b; } aim(SWE, 1500, 500); v.set({ map: 1, tint: 1, now: 0, s0: 0, s1: 0, s2: 0 }); v.to({ tint: 0 }, { dur: 1700 }); later(3000, () => sweden(0)); }
      else sweden(0, prev > 2 ? 0 : 1300);
    }
    if (i === 3 || i === 4) sweden(i - 2, prev === i - 1 && !ctx.still ? 'beats' : 0);
    if (i === 5) { sweden(2, 0); if (down && !ctx.still) { setLaw(WLD, 'home', 0); v.set({ now: SWE.score(1, 1) }); v.to({ now: 0, w0: 0, w1: 0, w2: 0 }, { dur: 500 }); later(2300, () => world(0)); later(4700, () => world(1)); later(7100, () => world(2)); } else world(2); }
    if (i === 6) { const go = () => { setLaw(WLD, 'real', 1800, 1200); v.to({ now: 1 }, { dur: 800 }); };
      if (ctx.still || WLD.state === 'real' || String(WLD.state) === '1,1') go(); else { world(2, down ? 900 : 0); later(down ? 1900 : 900, go); } }                 // a fast reader sees the law first, too
    if (i === LAST) return play(false);
    ctx.describe(['', '', 'Sweden: 58 of 100 moves placed in the right county if every county gets the same share.', 'Sweden: 74 of 100 with shares by size.', 'Sweden: 85 of 100 with size divided by distance.', 'The world: 12, 13 and 21 of 100 people in the right country.', 'Everybody where they really live: the ring of the United States fills, India empties.'][i]);
  }
  const spotAll = () => P.forEach(spot);

  function frame() {
    const { g, W, H } = ctx; g.clearRect(0, 0, W, H); while (plan.length && ctx.stepTime >= plan[0][0]) plan.shift()[1]();
    ages(g); let on = plan.length > 0;
    if (v.map > 0.01) {
      on = fly(SWE) | fly(WLD) | on; const z = v.world, o = WLD.at[id('SWE')], e = Math.log(22);
      if (z < 1) { const k = Math.exp(-z * e), ox = lerp(b.cx, o.x, z), oy = lerp(b.cy, o.y, z); shore(g, v.map * (1 - z * 3)); reach(g, v.map * (1 - z)); g.save(); if (z > 0) g.translate(ox - b.cx, oy - b.cy); drawNet(g, SWE, v.map * (1 - z ** 3), k, b.cx, b.cy, z < 0.1 ? hot : null); g.restore(); }
      if (z > 0) { g.save(); if (z < 1) { g.beginPath(); g.rect(0, 0, b.r + 16, H); g.clip(); } drawNet(g, WLD, v.map * smooth((z - 0.45) / 0.5), Math.exp((1 - z) * e * 0.5), o.x, o.y, z > 0.9 ? hot : null); g.restore(); }
      names(g, v.map * (1 - v.tint)); board(g);
    }
    return !!on;
  }
  function* resize() { layoutAges(); yield* layoutMaps(); for (const N of [SWE, WLD]) { assign(N, 'home'); aim(N, 0); } if (ctx.step >= 2) { const i = ctx.step; plan = []; i < 5 ? sweden(i - 2, 0) : i === 5 ? world(2, 0) : i === 6 ? setLaw(WLD, 'real', 0) : play(false, 0); if (i >= 5) setLaw(SWE, i === LAST && st.where === 'S' ? [1, st.g.S] : [1, 1], 0); } }
  return { step, frame, resize, sleep() { wallPic = null; } };
}
