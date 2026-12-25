// Chapter 13: people who live in another country than the one they were born in. The data are stocks: residents of 2024, whenever they came.
// Cream (ink) is where somebody was born, pink (accent) where they live now. A dot is always a stated number of people; the land is flat shape.
// One projection does everything: a sphere whose curvature `c` along the equator can be taken away. c = 1 is the globe, c = 0 the Equal Earth map.
// The globe is seen through a round lens of radius `win`; `zoom` > 1 brings it nearer without making the picture larger.

import { atOnce, slowly, clamp, lerp, smooth, sum, linear, fmt, font, text, line, dot, person, stature, mix, rgba, h, data } from '../kit/index.js';

const RAD = Math.PI / 180, TAU = 2 * Math.PI, GOLD = Math.PI * (3 - Math.sqrt(5)), MID = 11;          // MID: the map is cut open at 169 degrees west, where no country is
const PER = 1e5, DOTS = 3040, KNOWN = 2819, STEP = 0.78 * RAD;                                        // STEP: distance of two dots in a cluster on the sphere
const SHORT = { 'United States': 'USA', 'United Arab Emirates': 'Emirates', 'United Kingdom': 'UK', 'Saudi Arabia': 'Saudi Arabia', 'Bosnia and Herzegovina': 'Bosnia' };

// ---------------------------------------------------------------- on the sphere
const vec = (lon, lat) => [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
const angle = (a, b) => Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1));
const unit = v => { const k = 1 / Math.hypot(...v); return v.map(x => x * k); };
const slerp = (a, b, t) => { const w = angle(a, b); if (w < 1e-6) return a; const s = Math.sin(w), p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s; return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q]; };
/** Equal Earth (Savric, Patterson and Jenny 2018): half width per radian of longitude, and height, at a latitude given by its sine */
const flatW = s => { const t = Math.asin(0.8660254 * s), q = t * t, q3 = q * q * q; return (1.1547005 * Math.cos(t)) / (0.034164 * q3 * q + 0.006251 * q3 - 0.243318 * q + 1.340264); };
const flatY = s => { const t = Math.asin(0.8660254 * s), q = t * t, q3 = q * q * q; return t * (1.340264 - 0.081106 * q + q3 * (0.000893 + 0.003796 * q)); };

/** shares out `total` dots so that the rounding errors stay below one dot each (largest remainders) */
function share(people, total) {
  const all = sum(people), exact = people.map(p => (p / all) * total), n = exact.map(Math.floor); let left = total - sum(n);
  for (const i of exact.map((x, i) => i).sort((a, b) => exact[b] - n[b] - exact[a] + n[a])) { if (left-- <= 0) break; n[i]++; } return n;
}
/** circles on the sphere, as large as their number of dots, moved apart until none overlaps: [{at, n}] -> centres */
function* apart(list, step) {
  const c = list.map(l => l.at), r = list.map(l => step * Math.sqrt(l.n / Math.PI) + step * 0.7);
  for (let k = 0; k < 160; k++) {
    if (k % 6 === 5) yield;
    let bad = 0;
    for (let i = 0; i < c.length; i++) for (let j = 0; j < i; j++) {
      const a = c[i], b = c[j], dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), want = r[i] + r[j]; if (d >= want) continue; bad = 1;
      const f = ((want - d) / Math.max(d, 1e-5)) * 0.5, wi = (2 * f * list[j].n) / (list[i].n + list[j].n), wj = 2 * f - wi;                // the smaller one gives way
      c[i] = unit([a[0] + dx * wi, a[1] + dy * wi, a[2] + dz * wi]); c[j] = unit([b[0] - dx * wj, b[1] - dy * wj, b[2] - dz * wj]);
    }
    if (!bad) break; if (k < 110) for (let i = 0; i < c.length; i++) { const p = list[i].at; c[i] = unit([lerp(c[i][0], p[0], 0.03), lerp(c[i][1], p[1], 0.03), lerp(c[i][2], p[2], 0.03)]); }
  }
  return c;
}

/** Dots from pairs [origin, destination, dots]; origin -1 = not recorded. Every country has one round cluster at each end. Inside it the dots lie on the
 *  side of the country they belong to, so that people of one origin stay together. */
function* crowd(pairs, at, step) {
  const o = [], d = []; for (const [a, b, n] of pairs) for (let k = 0; k < n; k++) { o.push(a); d.push(b); }
  const N = o.length, place = function* (mine, other) {
    const by = new Map(); mine.forEach((c, k) => c >= 0 && (by.get(c) || by.set(c, []).get(c)).push(k)); const ids = [...by.keys()], c = yield* apart(ids.map(i => ({ at: at[i], n: by.get(i).length })), step), out = new Array(N).fill(null), centre = {};
    ids.forEach((id, i) => {
      const p = c[i], e = unit([-p[1], p[0], 1e-9]), n = [-p[2] * e[1], p[2] * e[0], p[0] * e[1] - p[1] * e[0]], list = by.get(id), bearing = j => { const q = j < 0 ? null : at[j]; return q ? Math.atan2(q[0] * e[0] + q[1] * e[1], q[0] * n[0] + q[1] * n[1] + q[2] * n[2]) : -9; };
      const slots = list.map((_, k) => [step * Math.sqrt((k + 0.5) / Math.PI), ((k * GOLD + Math.PI) % TAU) - Math.PI]).sort((a, b) => a[1] - b[1]); centre[id] = { at: p, r: step * Math.sqrt(list.length / Math.PI), n: list.length };
      const turn = new Map(); for (const k of list) if (!turn.has(other[k])) turn.set(other[k], bearing(other[k])); list.sort((a, b) => turn.get(other[a]) - turn.get(other[b]) || other[a] - other[b]);
      list.forEach((k, s) => { const [r, th] = slots[s], x = Math.sin(r) * Math.sin(th), y = Math.sin(r) * Math.cos(th), z = Math.cos(r); out[k] = [0, 1, 2].map(q => p[q] * z + e[q] * x + n[q] * y); });
    }); return { out, centre };
  }, from = yield* place(o, d), to = yield* place(d, o), ll = v => [Math.atan2(v[1], v[0]), v[2]];
  return { N, o, d, step, from: from.out, to: to.out, homes: from.centre, now: to.centre, fromL: from.out.map(v => v && ll(v)), toL: to.out.map(ll) };
}

export default async function (ctx) {
  const { theme, ui } = ctx, [M, L, P] = await Promise.all([data.load('migration'), data.load('land'), data.countries()]), LAST = ctx.steps.length - 1;
  const C = M.countries.map(c => { const p = P.find(p => p.id === c.id); return { ...c, name: p.name, the: data.withThe(p.name), short: SHORT[p.name] || p.name, at: vec(c.lon * RAD, c.lat * RAD), share: Math.min(1, c.in24 / c.pop) }; }), AT = C.map(c => c.at), ix = Object.fromEntries(C.flatMap((c, i) => (c.in24 == null || c.id === 'BES' ? [] : [[c.id, i]])));   // ix: only places the UN has figures for
  const km = (a, b) => 6371 * angle(AT[a], AT[b]), TEN = M.pairs.slice(0, 10), mio = n => fmt.num(n / 1e6, 1);

  // ---------------------------------------------------------------- 3,040 dots for 304 million people
  const W1 = await (async () => {
    const known = C.map(() => 0); for (const p of M.pairs) known[p[1]] += p[2] || 0;
    const all = share(C.map(c => c.in24), DOTS), lost = share(C.map((c, i) => Math.max(0, c.in24 - known[i])), DOTS - KNOWN), into = all.map((n, i) => n - Math.min(n, lost[i])), outOf = share(C.map(c => c.out24), sum(into));
    const cell = M.pairs.map(p => { const n = Math.min(Math.floor((p[2] || 0) / PER), into[p[1]], outOf[p[0]]); into[p[1]] -= n; outOf[p[0]] -= n; return n; });
    for (const strict of [1, 1, 0, 0, 0]) for (const k of M.pairs.map((_, k) => k).sort((a, b) => (M.pairs[b][2] || 0) - cell[b] * PER - (M.pairs[a][2] || 0) + cell[a] * PER)) { const [o, d] = M.pairs[k]; if (into[d] > 0 && (!strict || outOf[o] > 0)) { cell[k]++; into[d]--; outOf[o]--; } }
    return slowly(crowd([...M.pairs.map((p, k) => [p[0], p[1], cell[k]]).filter(p => p[2]), ...lost.map((n, i) => [-1, i, Math.min(n, all[i])]).filter(p => p[2])], AT, STEP));
  })();
  const far = W1.o.map((o, k) => (o < 0 ? Infinity : km(o, W1.d[k]))), rank = far.map((_, k) => k).sort((a, b) => far[a] - far[b] || W1.d[a] - W1.d[b] || W1.o[a] - W1.o[b]);
  const HALF = (() => { const q = M.pairs.filter(p => p[2]).map(p => [km(p[0], p[1]), p[2]]).sort((a, b) => a[0] - b[0]), all = sum(q.map(x => x[1])); let s = 0; for (const [d, n] of q) if ((s += n) >= all / 2) return d; })();

  // ---------------------------------------------------------------- land: every point once, with all that does not depend on the view
  const rings = [], pts = []; L.countries.forEach(c => { const i = ix[c.id]; for (const r of c.rings) { rings.push({ i, a: pts.length, n: r.length, mid: sum(r.map(p => p[0])) / r.length * RAD }); for (const p of r) pts.push(p); } });
  const NP = pts.length, LON = Float64Array.from(pts, p => p[0] * RAD), SIN = Float64Array.from(pts, p => Math.sin(p[1] * RAD)), COS = Float64Array.from(pts, p => Math.cos(p[1] * RAD)), EX = COS.map((k, i) => k * Math.cos(LON[i])), EY = COS.map((k, i) => k * Math.sin(LON[i])), WID = SIN.map(flatW), HGT = SIN.map(flatY), SX = new Float32Array(NP), SY = new Float32Array(NP);

  // ---------------------------------------------------------------- what moves
  const v = ctx.values({ win: 300, zoom: 1, cx: 0, cy: 0, lon: 11, lat: 22, open: 0, globe: 1, bend: 1, folk: 1, out: 1, dots: 0, go: 0, ghost: 0, pick: 0, line: 0, dist: 0, block: 0, apart: 0, lit: 0, lit2: 0, pair: 0, wide: 0, pair2: 0, was: 0, shade: 0, mine: 0, said: 1, told: 1, names: 0 });
  const st = { path: 0, id: ctx.home in ix ? ctx.home : 'DEU', way: 'came', sel: 0, hover: -1 }; let touring = false, homing = false, mine = null, lists = {}, title = ['', ''], cam;
  let W, H, b, R, cx, cy, c, sp, cp, u, lon0, cl, sl;
  const SEA = theme.ground2, LAND = mix(theme.ground2, theme.card, 0.95), LIT = mix(LAND, theme.ink, 0.3), INK = theme.ink, ACC = theme.accent;

  // ---------------------------------------------------------------- the projection
  let X = 0, Y = 0;                                        // the last projected point
  /** puts lon (already near lon0) and the parts of the latitude on the stage; false = on the far side, then the point lies on the rim */
  function put(lon, s, k, w, y) {
    const a = (lon - lon0) * c, sa = Math.sin(a), z = k * Math.cos(a), yy = u ? lerp(s, y, u) : s, zz = yy * sp + z * cp; let px = (u ? lerp(k, w, u) : k) * sa / c, py = yy * cp - z * sp;
    if (zz >= 0) { X = cx + px * R; Y = cy - py * R; return true; }
    if (u < 0.02) { const f = 1 / Math.hypot(px, py); px *= f; py *= f; } else { px = ((u ? lerp(k, w, u) : k) / c) * (a > 0 ? 1 : -1); py = yy * cp; }
    X = cx + px * R; Y = cy - py * R; return false;
  }
  const near = l => l - Math.round((l - lon0) / TAU) * TAU;
  const spot = (l, s) => put(near(l), s, Math.sqrt(Math.max(0, 1 - s * s)), u ? flatW(s) : 0, u ? flatY(s) : 0);
  const spotOf = a => { // a place given as a vector; on the plain globe this is one rotation
    if (u) return spot(Math.atan2(a[1], a[0]), a[2]); const x = a[1] * cl - a[0] * sl, q = a[0] * cl + a[1] * sl; X = cx + x * R; Y = cy - (a[2] * cp - q * sp) * R; return a[2] * sp + q * cp >= 0;
  };
  function look() {
    const t = v.open, bend = v.bend; u = t; c = Math.max(1e-4, 1 - t); lon0 = v.lon * RAD; cl = Math.cos(lon0); sl = Math.sin(lon0); const p = v.lat * RAD * (1 - smooth(t * 2.4)); sp = Math.sin(p); cp = Math.cos(p);
    const full = v.win * v.zoom, wide = ctx.compact ? b.w : W - 36 - b.x + 12, map = Math.min(wide / 5.42, (b.h - head() - 16) / 2.66); R = Math.exp(lerp(Math.log(full), Math.log(map), t)); cx = lerp(v.cx, ctx.compact ? b.cx : b.x - 12 + wide / 2, smooth(t)); cy = lerp(v.cy, b.y + head() + (b.h - head()) * 0.47, smooth(t));
    if (bend > 0) { const top = lerp(v.cy - v.win, b.cy + 90 * cam.k, smooth(bend)); R = 1 / lerp(1 / full, 1 / (b.w * 14), bend); cy = top + R; }
  }

  // ---------------------------------------------------------------- the globe
  function silhouette(g) { g.beginPath(); if (v.zoom > 1.001 && u < 0.001) return g.arc(cx, cy, lerp(v.win, Math.max(v.win, R), clamp(u * 1000)), 0, TAU); if (u < 0.001) return g.arc(cx, cy, R, 0, TAU);
    const edge = Math.min(Math.PI, Math.PI / 2 / c), side = q => { for (let i = 0; i <= 60; i++) { const s = Math.sin(((i / 60) * 180 - 90) * q * RAD), k = Math.sqrt(1 - s * s), w = lerp(k, flatW(s), u); g.lineTo(cx + (q * w * Math.sin(edge * c)) / c * R, cy - lerp(s, flatY(s), u) * R * cp); } }; side(1); side(-1); g.closePath(); }
  const shades = Array.from({ length: 9 }, (_, i) => mix(LAND, INK, (i / 8) * 0.92));
  const tone = i => (C[i] ? Math.min(8, Math.round(C[i].share * 11)) : 0);          // Antarctica and other places without a count stay dark
  function globe(g, lit = []) {
    if (v.globe < 0.01) return; const a = v.globe * (1 - smooth(v.bend * 1.3 - 0.3)); g.save(); g.globalAlpha *= a; silhouette(g); g.fillStyle = SEA; g.fill(); g.clip();
    if (!u) { // the plain globe is a rotation, and that is quick
      for (const r of rings) { let any = false; for (let i = r.a, e = r.a + r.n; i < e; i++) { let x = EY[i] * cl - EX[i] * sl; const q = EX[i] * cl + EY[i] * sl; let y = SIN[i] * cp - q * sp; if (SIN[i] * sp + q * cp >= 0) any = true; else { const f = 1 / Math.sqrt(x * x + y * y); x *= f; y *= f; } SX[i] = cx + x * R; SY[i] = cy - y * R; } r.on = any; }
    } else for (const r of rings) { const sh = Math.round((r.mid - lon0) / TAU) * TAU; let any = false; for (let i = r.a, e = r.a + r.n; i < e; i++) { if (put(LON[i] - sh, SIN[i], COS[i], WID[i], HGT[i])) any = true; SX[i] = X; SY[i] = Y; } r.on = any; }
    const path = r => { let x = SX[r.a], y = SY[r.a]; g.moveTo(x, y); for (let i = r.a + 1, e = r.a + r.n; i < e; i++) { const dx = SX[i] - x, dy = SY[i] - y; if (dx * dx + dy * dy < 2) continue; g.lineTo((x = SX[i]), (y = SY[i])); } g.closePath(); };   // steps of about a pixel are enough
    g.strokeStyle = SEA; g.lineWidth = clamp(R / 520, 0.6, 1.8); g.lineJoin = 'round';
    const sets = v.shade > 0.02 ? shades.map((_, q) => [mix(LAND, shades[q], v.shade), r => tone(r.i) === q]) : [[LAND, () => true]];
    for (const [col, f] of sets) { g.beginPath(); for (const r of rings) if (r.on && f(r)) path(r); g.fillStyle = col; g.fill('evenodd'); g.stroke(); }
    for (const [i, k, col] of lit) if (k > 0.01) { g.globalAlpha = a * k; g.beginPath(); for (const r of rings) if (r.on && r.i === i) path(r); if (col) { g.fillStyle = LIT; g.fill('evenodd'); } g.strokeStyle = col || INK; g.lineWidth = 2; g.stroke(); }
    g.restore(); ghosts(g, W1, v.ghost * v.dots);
  }
  /** the globe stands still while people move: then it is drawn once and kept */
  const kept = document.createElement('canvas'), kg = kept.getContext('2d'); let last = '', have = '';
  function ground(g, lit) {
    if (v.globe < 0.01) return; const now = [R, cx, cy, lon0, sp, u, v.win, v.zoom, v.globe, v.bend, v.shade, v.ghost * v.dots, W, H, ctx.dpr, ...lit.map(l => l[0] + ':' + l[1])].join();
    if (now !== last) { last = now; return globe(g, lit); }
    if (have !== now) { have = now; kept.width = Math.round(W * ctx.dpr); kept.height = Math.round(H * ctx.dpr); kg.setTransform(ctx.dpr, 0, 0, ctx.dpr, 0, 0); globe(kg, lit); } g.drawImage(kept, 0, 0, W, H);
  }
  /** which country lies under the pointer: small ones by their centre, the others by their outline */
  function under(x, y) {
    if (v.globe < 0.9 || (v.open < 0.5 && Math.hypot(x - cx, y - cy) > v.win)) return -1; let best = 9, hit = -1;
    C.forEach((q, i) => { if (q.pop < 3e6 && q.id in ix && spotOf(q.at)) { const d = Math.hypot(X - x, Y - y); if (d < best) { best = d; hit = i; } } }); if (hit >= 0) return hit;
    const inside = new Map(); for (const r of rings) if (r.on) { let o = false; for (let i = r.a, j = r.a + r.n - 1; i < r.a + r.n; j = i++) if (SY[i] > y !== SY[j] > y && x < ((SX[j] - SX[i]) * (y - SY[i])) / (SY[j] - SY[i]) + SX[i]) o = !o; if (o) inside.set(r.i, !inside.get(r.i)); }
    for (const [i, on] of inside) if (on) return i ?? -1; return -1;
  }

  // ---------------------------------------------------------------- the crowd of dots
  const pile = { x: new Float32Array(DOTS), y: new Float32Array(DOTS), bx: new Float32Array(DOTS), by: new Float32Array(DOTS), r: 2, br: 2, flee: new Uint8Array(DOTS) };
  const BIN = 500, BINS = 38; let km2x, base, gap = 0;
  function piles() { // two pictures without a map: dots by distance, dots in six columns
    const n = Array(BINS).fill(0); for (const d of far) if (d < Infinity) n[Math.floor(d / BIN)]++; const top = b.y + head() + (ctx.phone ? 4 : 0); base = b.b - (ctx.compact ? 26 : 30); km2x = linear([0, BINS * BIN], [b.x, b.r]);
    const bw = b.w / BINS; let m = 3; while (m < 9 && Math.ceil(Math.max(...n) / m) * (bw / (m + 0.6)) > base - top) m++; const p = bw / (m + 0.6); pile.r = p * 0.42; n.fill(0);
    for (const k of rank) { if (far[k] === Infinity) { pile.x[k] = b.r + 60; pile.y[k] = base; continue; } const q = Math.floor(far[k] / BIN), j = n[q]++; pile.x[k] = km2x(q * BIN) + (0.8 + (j % m)) * p; pile.y[k] = base - (0.7 + Math.floor(j / m)) * p; }
    pile.top = base - Math.ceil(Math.max(...n) / m) * p;
    // six columns; the last holds 517 dots, a sixth of all
    let cols = 8, size = 0; for (let q = 6; q < 24; q++) { const x = Math.min((b.b - top - 34) / Math.ceil(517 / q), b.w / (q * 6 + 9)); if (x > size) { size = x; cols = q; } } const order = [...rank.filter(k => far[k] < Infinity), ...rank.filter(k => far[k] === Infinity)], x0 = b.x, y1 = b.b - 4; pile.br = size * 0.4; gap = size * 3;
    const flee = i => Math.floor((i * 517) / DOTS) !== Math.floor(((i + 1) * 517) / DOTS); let f = 0, s = 0;
    order.forEach((k, i) => { const out = flee(i), j = out ? f++ : s++, per = Math.ceil(2523 / 5), col = out ? 5 : Math.floor(j / per), q = out ? j : j % per; pile.flee[k] = +out; pile.bx[k] = x0 + (col * (cols + 1.2) + (q % cols) + 0.5) * size; pile.by[k] = y1 - (Math.floor(q / cols) + 0.5) * size; });
    pile.size = size; pile.cols = cols;
  }
  const bins = { pale: { a: new Float32Array(DOTS * 3) }, dim: { a: new Float32Array(DOTS * 3) }, lit: { a: new Float32Array(DOTS * 3) } };
  const outside = (x, y) => u < 0.001 && v.zoom > 1.001 && (x - cx) ** 2 + (y - cy) ** 2 > (v.win - 3) ** 2;
  /** Circles that would overlap have been pushed aside, some of them over a border. While single paths are shown, the countries where they end have their circles at their own places, and those who came by the chosen path stand in the middle, round the end of the road. */
  const ENDS = [...new Set(TEN.map(p => p[1]))].map(d => ({ d, all: [...W1.d.keys()].filter(k => W1.d[k] === d), at: atOnce(crowd([[d, d, W1.now[d].n]], AT, STEP)).to.sort((p, q) => angle(p, AT[d]) - angle(q, AT[d])) })); let home = new Map();
  const settle = ([o, d]) => { const own = k => W1.o[k] === o && W1.d[k] === d; home = new Map(ENDS.flatMap(e => [...e.all].sort((j, k) => own(k) - own(j)).map((k, i) => [k, e.at[i]]))); };
  /** one frame of dots: sorted into a few looks, each drawn as a single path */
  function dots(g, S, alpha, lit) {
    if (alpha < 0.01) return; const go = v.go, flat = v.open > 0.5, dist = v.dist, block = v.block, back = S === W1 ? v.pick : 0, r0 = Math.max(0.8, S.step * 0.43 * R), add = (key, x, y, r) => { const q = bins[key]; q.a[q.n++] = x; q.a[q.n++] = y; q.a[q.n++] = r; }; for (const key in bins) bins[key].n = 0;
    for (let k = 0; k < S.N; k++) {
      let on = false, x = 0, y = 0; const A = S.fromL[k], B = S.toL[k]; if (!A && go < 0.92) continue;
      if (v.globe > 0.01 || (dist > 0 && dist < 1 && !block) || (homing && block > 0)) {
        if (go >= 1 || !A) { const q = back > 0 && home.get(k); on = spotOf(!q ? S.to[k] : back < 1 ? slerp(S.to[k], q, back) : q); } else if (go <= 0) on = spotOf(S.from[k]);
        else if (flat) { // straight across the map, a little bowed, never over its edge
          const l = near(A[0]), m = near(B[0]), p = Math.asin(A[1]), q = Math.asin(B[1]), t = clamp((go * 1.12 - ((k * 0.618) % 1) * 0.12)); on = spot(lerp(l, m, t), Math.sin(clamp(lerp(p, q, t) + Math.sin(Math.PI * t) * 0.13 * Math.abs(m - l) * Math.cos(p), -1.4, 1.45)));
        } else { const q = unit(slerp(S.from[k], S.to[k], go)); on = spotOf(q); }
        x = X; y = Y; if (outside(x, y)) on = false;
      }
      if (S !== W1) { if (on) add(lit?.(k) ? 'lit' : 'dim', x, y, r0); continue; }
      let r = r0; if (dist > 0 || block > 0) {
        const lost = far[k] === Infinity, e = v.globe < 0.01 && block ? 1 : lost ? dist : smooth(clamp(dist * 1.35 - 0.35 * Math.min(1, far[k] / 14000))), f = smooth(block); if (!on && Math.max(e, f) < 0.05) continue;
        const px = lerp(x, pile.x[k], e), py = lerp(y, pile.y[k], e); x = lerp(px, pile.bx[k] + (pile.flee[k] ? gap * v.apart : 0), f); y = lerp(py, pile.by[k], f); r = lerp(lerp(r0, pile.r, e), pile.br, f) * (homing && !on ? Math.max(e, f) : 1);              // on the way home those of the far side go out
        if (lost && block < 0.5 && dist > 0.5) continue; add(homing || block > 0.4 ? (pile.flee[k] ? 'lit' : 'pale') : dist > 0.6 && far[k] > HALF + 1 ? 'pale' : 'lit', x, y, r); continue;
      }
      if (on) add(lit ? (lit(k) ? 'lit' : 'dim') : 'lit', x, y, r);
    }
    const arrive = mix(INK, ACC, smooth(go * 1.5 - 0.5)), look = { dim: [arrive, 1 - 0.62 * v.pick], lit: [arrive, 1], pale: [homing ? mix(ACC, theme.ink3, smooth(block * 1.5 - 0.3)) : theme.ink3, 1] };
    for (const key of ['pale', 'dim', 'lit']) { const { a: q, n } = bins[key]; if (!n) continue; g.save(); g.globalAlpha *= alpha * look[key][1]; g.fillStyle = look[key][0]; g.beginPath(); for (let i = 0; i < n; i += 3) { g.moveTo(q[i] + q[i + 2], q[i + 1]); g.arc(q[i], q[i + 1], q[i + 2], 0, TAU); } g.fill(); g.restore(); }
  }
  /** where they were born: a faint trace of every cluster that was left behind */
  function ghosts(g, S, alpha) {
    if (alpha < 0.01 || v.globe < 0.5) return; const r = Math.max(0.7, S.step * 0.4 * R); g.save(); g.globalAlpha *= alpha; g.fillStyle = INK; g.beginPath();
    for (const p of S.from) if (p && spotOf(p) && !outside(X, Y)) { g.moveTo(X + r, Y); g.arc(X, Y, r, 0, TAU); } g.fill(); g.restore();
  }

  // ---------------------------------------------------------------- a path: a still line, as wide as its number of people, from cream to pink
  function road(g, a, z, width, k, alpha, was = 0, ring = 0, top = 1) { // ring: how wide it was in 1990, drawn as an outline as strong as `was`; top: how high it may rise above the globe
    if (k <= 0.01 || alpha <= 0.01) return; const n = 48, lift = Math.min(top, 0.05 + 0.16 * angle(a, z)), way = []; for (let i = 0; i <= n * k + 1e-6; i++) { const t = i / n, f = 1 + lift * Math.sin(Math.PI * t), on = spotOf(unit(slerp(a, z, t))), x = (X - cx) * f, y = (Y - cy) * f, h = Math.hypot(x, y); way.push({ x, y, h, on: on || h > R }); }
    const q = way.map((p, i) => { const e = p.on ? 1 : way[i - 1]?.on || way[i + 1]?.on ? R / p.h : 0; return e && [cx + p.x * e, cy + p.y * e]; }); // what is behind the globe is hidden; the path ends at the globe's edge
    spotOf(a); const x0 = X, y0 = Y; spotOf(z); const grad = g.createLinearGradient(x0, y0, X + 0.01, Y + 0.01); grad.addColorStop(0.1, INK); grad.addColorStop(0.9, ACC);
    g.save(); g.beginPath(); g.arc(cx, cy, v.win * 1.25, 0, TAU); g.clip(); g.beginPath(); g.rect(0, foot + 6, W, H - foot - (ctx.compact ? 26 : 36)); g.clip(); g.globalAlpha *= alpha; g.lineCap = 'butt'; g.lineJoin = 'round'; const more = ring - width; for (const [col, x, s] of [[theme.ground, 4, 1], ...(was > 0.01 ? [[INK, more + 3, was], [theme.ground, more, was]] : []), [grad, 0, 1]]) { g.globalAlpha = alpha * s; g.beginPath(); let pen = false; for (const p of q) { if (!p) { pen = false; continue; } pen ? g.lineTo(...p) : g.moveTo(...p); pen = true; } g.strokeStyle = col; g.lineWidth = width + x; g.stroke(); } g.restore();
  }
  const label = (g, str, x, y, o = {}) => { const q = { size: ctx.compact ? 14 : 16.5, weight: 700, color: INK, align: 'center', halo: v.globe > 0.5 ? theme.ground : undefined, haloWidth: 5, ...o }; g.font = font(q.size, q.weight); const w = q.align === 'center' ? g.measureText(str).width / 2 : 30; text(g, str, clamp(x, b.x + w, b.r - w), y, q); };

  // ---------------------------------------------------------------- step 1: twenty-seven people
  const AGES27 = [34, 8, 61, 27, 45, 5, 38, 72, 19, 30, 52, 12, 41, 66, 24, 3, 36, 29, 57, 15, 48, 33, 9, 78, 22, 43, 31], ONE = 17;
  function folk(g) {
    if (v.folk < 0.01) return; const big = cam.k, ht = Math.min(ctx.phone ? 34 : ctx.compact ? 46 : 62, v.win * 0.27) * v.folk, d = (v.win * 122 * RAD) / 26, shift = -v.win * 20 * RAD * (1 - v.bend), k = v.out, k1 = smooth(k * 5), k2 = smooth((k - 0.14) / 0.86);
    for (let i = 0; i < 27; i++) { const me = i === ONE, s = me ? lerp((i - 13) * d + shift, v.win * 68 * RAD, k2) : (i - 13) * d + shift, th = s / R, up = me ? lerp(0, 9 * big, k1) * (1 - k2) : 0, sw = me && k > 0 && k < 1 ? Math.sin(k * 46) * 0.055 : 0;
      g.save(); g.translate(cx + Math.sin(th) * (R - up), cy - Math.cos(th) * (R - up)); g.rotate(th + sw); person(g, 0, 0, ht * (me ? lerp(1, 1.12, k1) : 1), AGES27[i], me ? mix(INK, ACC, k1) : INK, { alpha: smooth(v.folk * 2) }); g.restore(); }
    if (v.bend > 0) { g.save(); g.globalAlpha *= smooth(v.bend * 3) * v.folk; g.beginPath(); for (let i = -40; i <= 40; i++) { const s = (i / 40) * b.w * 0.5, th = s / R; g.lineTo(cx + Math.sin(th) * R, cy - Math.cos(th) * R); } g.strokeStyle = theme.ink3; g.lineWidth = 1.5; g.stroke(); g.restore(); }
  }

  // ---------------------------------------------------------------- step 2: names on the map
  function names(g) {
    if (v.names < 0.01) return; const born = 1 - smooth(v.go * 4), here = smooth(v.go * 4 - 3), ph = ctx.phone;
    const put1 = (S, id, n, k, dx, dy, al) => { const q = S[ix[id]]; if (!q || k < 0.01) return; spotOf(q.at); const s = ph ? 12.5 : 15.5, r = q.r * R, x = X + dx * (r + 5), y = Y + dy * (r + 5) + (dy < 0 ? -s : dy > 0 ? s * 0.8 : -s * 0.2); g.save(); g.globalAlpha *= k * v.names; label(g, C[ix[id]].short, x, y, { size: s, align: al }); label(g, mio(n), x, y + s * 1.08, { size: s, weight: 500, align: al }); g.restore(); };
    for (const [id, dx, dy, al] of ph ? [['IND', 0, 1, 'center'], ['MEX', -1, 0, 'right'], ['UKR', 0, -1, 'center']] : [['IND', 0, 1, 'center'], ['MEX', -1, 0, 'right'], ['CHN', 1, 0, 'left'], ['UKR', 0, -1, 'center'], ['VEN', 1, 0, 'left'], ['PHL', 1, 0, 'left']]) put1(W1.homes, id, C[ix[id]].out24, born, dx, dy, al);
    for (const [id, dx, dy, al] of ph ? [['USA', -1, 0, 'right'], ['SAU', 0, 1, 'center'], ['DEU', 0, -1, 'center']] : [['USA', -1, 0, 'right'], ['SAU', 0, 1, 'center'], ['DEU', 0, -1, 'center'], ['AUS', 0, 1, 'center'], ['RUS', 1, 0, 'left']]) put1(W1.now, id, C[ix[id]].in24, here, dx, dy, al);
  }

  // ---------------------------------------------------------------- step 4: how far
  function distance(g) {
    const k = smooth(v.dist * 4 - 3) * (1 - smooth(v.block * 4)); if (k < 0.01) return; const sz = ctx.compact ? 13 : 15; g.save(); g.globalAlpha *= k; line(g, b.x, base, b.r, base, theme.ink3, 1.5);
    for (const d of ctx.phone ? [0, 5000, 10000, 15000] : [0, 2500, 5000, 7500, 10000, 12500, 15000]) text(g, d === 0 ? '0' : fmt.int(d) + (d === (ctx.phone ? 10000 : 15000) ? ' km' : ''), km2x(d), base + sz + 7, { size: sz, color: theme.ink2, align: d ? 'center' : 'left' });
    const x = km2x(HALF), top = Math.min(b.y + head() + 6, pile.top - sz - 8); line(g, x, base, x, top + 4, INK, 2); text(g, ctx.phone ? 'half' : 'one half', x - 9, top + sz, { size: ctx.compact ? 13.5 : 16.5, weight: 700, color: ACC, align: 'right', halo: theme.ground }); text(g, 'the other half', x + 9, top + sz, { size: ctx.compact ? 13.5 : 16.5, weight: 700, color: theme.ink2, halo: theme.ground });
    const x2 = km2x(13250), y2 = base - (ctx.phone ? 48 : 96); text(g, 'from India and the', x2 + 10, y2 - sz * 2.2, { size: sz, weight: 600, color: INK, align: ctx.phone ? 'right' : 'center' }); text(g, 'Philippines to the USA', x2 + 10, y2 - sz, { size: sz, weight: 600, color: INK, align: ctx.phone ? 'right' : 'center' });
    g.restore();
  }
  function flee(g) {
    const k = smooth(v.block * 5 - 4) * v.apart; if (k < 0.01) return; g.save(); g.globalAlpha *= k; const s = ctx.compact ? 13.5 : 16.5, w = pile.size, x = b.x + 5 * (pile.cols + 1.2) * w + gap, y = b.b - 4 - Math.ceil(517 / pile.cols) * w - 12;
    text(g, 'one in six', x + pile.cols * w, y, { size: s, weight: 700, color: ACC, align: 'right' }); text(g, 'all other migrants', b.x, y, { size: s, weight: 700, color: theme.ink2 }); g.restore();
  }

  // ---------------------------------------------------------------- step 6: one road in two books. Here a dot is 100 people, and here they really travel
  const FLOW = ['BGR,DEU', 'NOR,SWE'].map(s => { const [a, z] = s.split(','), f = M.flows.pairs.find(f => f.from === a && f.to === z), k = M.flows.years.indexOf(2023); return { a: ix[a], z: ix[z], sent: f.sent[k], got: f.received[k] }; });
  const TOWN = { BGR: [23.3, 42.7], DEU: [10, 51], NOR: [9.6, 60.2], SWE: [17.4, 59.6] };                // where the roads begin and end
  function books(g) {
    if (v.lit < 0.004) return; const u1 = cam.k, low = cam.win < 150; // on a low stage the roads are short: Germany's name stands beside its dot, below the words about Sweden, and each sentence takes one line
    FLOW.forEach((f, q) => {
      const on = q ? v.lit2 : v.lit; if (on < 0.01) return; const end = i => { const [lo, la] = TOWN[C[i].id]; spot(lo * RAD, Math.sin(la * RAD)); return [X, Y]; }, [ax, ay] = end(f.a), [zx, zy] = end(f.z), len = Math.hypot(zx - ax, zy - ay), nx = (zy - ay) / len, ny = -(zx - ax) / len, r = 3.5 * u1;
      for (const [n, side, col, run] of [[Math.round(f.sent / 100), q ? 1 : -1, INK, q ? v.pair2 : v.pair], [Math.round(f.got / 100), q ? -1 : 1, ACC, q ? v.pair2 : v.wide]]) { if (run < 0.004) continue;
        const rows = Math.ceil(n / 49), per = Math.ceil(n / rows), bow = side * (q ? 0.62 : 0.34) * len, mx = (ax + zx) / 2 + nx * bow * 2, my = (ay + zy) / 2 + ny * bow * 2, pitch = 7.4 * u1; g.save(); g.globalAlpha *= on; g.fillStyle = col; g.beginPath();
        for (let k = 0; k < n; k++) { const row = k % rows, i = Math.floor(k / rows), goal = 0.09 + 0.82 * (1 - (i + 0.5) / per), t = goal * smooth(clamp(run * 1.5 - (0.5 * i) / per)), s = 1 - t, x = s * s * ax + 2 * s * t * mx + t * t * zx, y = s * s * ay + 2 * s * t * my + t * t * zy, tx = s * (mx - ax) + t * (zx - mx), ty = s * (my - ay) + t * (zy - my), l = Math.hypot(tx, ty), o = side * (row - (rows - 1) / 2) * pitch * Math.min(1, t * 9 + 0.1); g.moveTo(x + (ty / l) * o + r, y - (tx / l) * o); g.arc(x + (ty / l) * o, y - (tx / l) * o, r, 0, TAU); }
        g.fill(); const lab = smooth(run * 5 - 4), off = bow + side * ((rows * pitch) / 2 + (q ? 13 : ctx.phone ? 46 : 20) * u1), px = (ax + zx) / 2 + nx * off, py = (ay + zy) / 2 + ny * off, al = q ? 'center' : side < 0 ? 'left' : 'right'; g.globalAlpha *= lab;
        const who = (col === INK ? C[f.a] : C[f.z]).name, s1 = ctx.phone ? 17 : ctx.compact ? 20 : 27, y0 = py + (q ? (py < ay ? -s1 * 0.95 : s1 * 0.9) : side < 0 ? s1 * 0.2 : -s1 * 0.2), s2 = ctx.phone ? 12.5 : ctx.compact ? 13.5 : 15.5, went = col === INK ? 'left' : 'arrived', told = ctx.phone && !q && !low ? [`${went},`, `says ${who}`] : [`${went}, says ${who}`];
        g.font = font(s2, 600); const tx = al === 'right' ? Math.max(px, b.x + Math.max(...told.map(t => g.measureText(t).width))) : px;
        text(g, fmt.int(col === INK ? f.sent : f.got), tx, y0, { size: s1, weight: 800, face: 'display', color: col, align: al, halo: theme.ground, haloWidth: 6 }); told.forEach((str, j) => text(g, str, tx, y0 + (ctx.phone ? 14 + j * 14 : ctx.compact ? 16 : 20), { size: s2, weight: 600, color: INK, align: al, halo: theme.ground, haloWidth: 5 })); g.restore();
      }
      for (const [i, x, y, d] of [[f.a, ax, ay, 1], [f.z, zx, zy, q ? 1 : -1]]) { g.save(); g.globalAlpha *= on; const by = q ? (i === f.a ? -1 : 1) : low && i === f.z ? -1 : 0; dot(g, x, y, 5 * u1, theme.ground, INK, 1); label(g, C[i].name, x + by * 10, by ? y + 5 : y + d * 24 * Math.max(0.75, u1) + 5, { align: by < 0 ? 'right' : by ? 'left' : 'center' }); g.restore(); }
    });
  }

  // ---------------------------------------------------------------- the number above the picture
  const head = () => (ctx.phone ? 66 : ctx.compact ? 78 : 104);
  function say(big, sub) { const shown = v.target('told') === 1; if (shown && title[0] === big && String(title[1]) === String(sub)) return; const same = shown && title[0] === big; title = [big, sub]; if (!same) v.set({ told: 0 }); v.to({ told: 1 }, { dur: 420 }); v.set({ said: 0 }); v.to({ said: 1 }, { dur: 420 }); }
  let foot = 0; // the baseline of its last line
  function heading(g) { if (!title[0]) return; const s = ctx.phone ? (b.w < 290 ? 24 : 30) : ctx.compact ? 38 : 52, lines = []; g.font = font(ctx.phone ? 13.5 : 16.5, 500); for (const l of [].concat(title[1])) for (const [n, w] of l.split(' ').entries()) { const long = `${lines.at(-1)} ${w}`; if (n && g.measureText(long).width < b.w + 6) lines[lines.length - 1] = long; else lines.push(w); } text(g, title[0], b.x, b.y + s * 0.74, { size: s, weight: 800, face: 'display', color: INK, alpha: v.told }); lines.forEach((l, i) => text(g, l, b.x, (foot = b.y + s * 0.74 + (ctx.phone ? 18 : 25) + i * (ctx.phone ? 16 : 21)), { size: ctx.phone ? 13.5 : 16.5, weight: 500, color: theme.ink2, alpha: v.said })); }
  function key(g, x, y, k, size = '100,000', born = true) { if (k < 0.01) return; g.save(); g.globalAlpha *= k; const s = ctx.phone ? 13 : 15, w = str => { g.font = font(s, 500); return g.measureText(str).width; }; for (const [col, a, str] of [[ACC, 1, ctx.phone ? 'live here now' : `${size} people who live here now`], [INK, 0.5, ctx.phone ? 'were born here' : 'the same people, where they were born']].slice(0, born ? 2 : 1)) { g.globalAlpha = k * a; dot(g, x + 5, y - 5, 5, col); g.globalAlpha = k; text(g, str, x + 16, y, { size: s, color: theme.ink2 }); x += w(str) + 44; } g.restore(); }

  // ---------------------------------------------------------------- where the camera stands
  const LOOK = { 0: [-99, 38, 1.45], 1: [61, 27, 1.9], 2: [36, 34, 2.5], 3: [40, 51, 2.5], 4: [67, 20, 1.7] };                                  // the first five corridors: longitude, latitude, zoom
  function lens(i) {
    const list = ctx.compact ? 0 : 250, title1 = head(), k = ctx.phone ? 0.5 : ctx.compact ? 0.72 : 1;
    if (i === 0) { const win = Math.min(b.w / 2 - (ctx.phone ? 40 : 74), (b.h - title1 * 0.4) / 2 - (ctx.phone ? 26 : 40)); return { win, cx: b.cx, cy: b.b - win - 4, k }; }
    if (i === 5) { const win = Math.min(b.w / 2, b.h / 2); return { win, cx: b.cx, cy: b.cy, k: ctx.phone ? 0.52 : ctx.compact ? 0.66 : 1 }; }
    const win = Math.min((b.w - list) / 2, (b.h - title1) / 2 + (ctx.compact ? 0 : 6)); return { win, cx: list ? b.x + win : b.cx, cy: b.b - win, k };
  }
  /** turns the shorter way round */
  function turn(lon, lat, zoom, o) { const now = v.target('lon'), to = now + ((((lon - now) % 360) + 540) % 360) - 180; v.to({ lon: to, lat, zoom }, o); }
  function follow(j, dur = 1500) { const p = TEN[j]; st.path = j; settle(p); let q = LOOK[j]; if (!q) { const m = unit(slerp(AT[p[0]], AT[p[1]], 0.5)), w = angle(AT[p[0]], AT[p[1]]) / RAD; q = [Math.atan2(m[1], m[0]) / RAD, clamp(Math.asin(m[2]) / RAD, -30, 45), clamp(38 / w, 1, 2.6)]; if (w > 90) q[1] = 38; }
    turn(...q, { dur }); v.set({ line: 0 }); v.to({ line: 1 }, { dur: dur && 900, delay: dur * 0.75 }); v.set({ was: 0 }); if (p[3] > p[2] * 1.1) v.to({ was: 1 }, { dur: dur && 600, delay: dur * 0.75 + 800 }); mark(lists.ten, j); say(`${mio(p[2])} million`, `born in ${C[p[0]].the}, living in ${C[p[1]].the}`); ctx.describe(`Globe with the path from ${C[p[0]].name} to ${C[p[1]].name}: ${mio(p[2])} million people in 2024.`); }

  // ---------------------------------------------------------------- lists beside the globe; in the narrow layout they stand in the text
  function mark(l, j) { l?.querySelectorAll('button').forEach((e, i) => { e.classList.toggle('now', i === j); e.setAttribute('aria-pressed', i === j); }); }
  const row = (cells, on) => h('button', { type: 'button', class: 'row', onclick: on }, cells.map(t => h('span', {}, t)));
  lists.ten = h('div', { class: 'paths' }, h('div', { class: 'row head' }, ['born in', 'living in', 'million'].map(t => h('span', {}, t))), TEN.map((p, j) => row([C[p[0]].short, C[p[1]].short, mio(p[2])], () => { touring = false; follow(j, 1200); ctx.invalidate(); })));
  lists.mine = h('div', { class: 'paths one' });
  const [slot1, slot2] = ctx.$$('.slot'), shelve = () => { // twelve lines of text are 225 px high; a low window takes the rest from the gaps between them, so that the lists end above the key
    const wide = !ctx.compact, y = b.y + head(), gap = clamp((H - 34 - y - 225) / 24, 3, 7), top = Math.min(y + 40, H - 34 - 225 - 24 * gap); for (const [l, s] of [[lists.ten, slot1], [lists.mine, slot2]]) { (wide ? ctx.over : s).append(l); l.style.setProperty('--gap', gap + 'px'); ctx.place(l, wide ? { left: b.r - 226, top } : { left: null, top: null }); }
  };
  /** beside the globe the lists come and go with what they describe */
  const show = () => { for (const [l, k] of [[lists.ten, v.pick], [lists.mine, v.mine]]) { l.hidden = !ctx.compact && k < 0.02; l.style.opacity = ctx.compact ? '' : k; } };

  // ---------------------------------------------------------------- one country: who came, who left
  const partners = () => { const i = ix[st.id], came = st.way === 'came'; return M.pairs.filter(p => p[came ? 1 : 0] === i && p[2]).map(p => ({ o: p[0], d: p[1], n: p[2], other: p[came ? 0 : 1] })).sort((a, b) => b.n - a.n); };
  /** everybody who is not among the first k of the list; the UN names an origin only where it knows it, and pairs under 1,000 people are not in our data */
  const others = (all, k, n) => [st.way === 'came' ? 'other or unknown' : 'other countries', Math.max(0, n - sum(all.slice(0, k).map(p => p.n)))];
  const OVER = C.filter(q => q.share > 0.5 && q.pop > 1e6).sort((a, b) => b.share - a.share);
  function open(id = st.id, dur = 1400) {
    st.id = id; const me = C[ix[id]], came = st.way === 'came', n = came ? me.in24 : me.out24, all = partners(), known = sum(all.map(p => p.n)), total = came ? n : known, size = [10, 100, 1000, 1e4, 1e5].find(s => total / s < 1800) || 1e5, step = (6.5 * RAD) / Math.sqrt(Math.max(30, total / size) / Math.PI), list = [...all.map(p => [p.o, p.d, Math.round(p.n / size)]), [-1, ix[id], Math.round((total - known) / size)]].filter(p => p[2] > 0);
    mine = { S: atOnce(crowd(list, AT, Math.min(step, 1.4 * RAD))), all, size, i: ix[id] }; st.sel = 0; st.hover = -1;
    const rest = others(all, 10, n); lists.mine.replaceChildren(h('div', { class: 'row head' }, h('span', {}, came ? 'born in' : 'living in'), h('span', {}, 'people')), ...all.slice(0, 10).map((p, j) => row([C[p.other].name.replace('United Arab Emirates', 'Emirates'), fmt.short(p.n)], () => { choose(j, true); ctx.invalidate(); })), ...(rest[1] ? [h('div', { class: 'row' }, h('span', {}, rest[0]), h('span', {}, fmt.short(rest[1])))] : [])); mark(lists.mine, 0);
    say(came ? fmt.pct(me.share, me.share < 0.1 ? 1 : 0) : fmt.big(n), came ? `of the residents of ${me.the} came from abroad: ${fmt.big(n).replace(' ', '\u00a0')}` : `born in ${me.the}, living in another country`);
    if (ctx.step !== LAST) return;
    turn(me.lon, clamp(me.lat * 0.75, -35, 40), 1, { dur }); aim(); v.set({ go: 0, line: 0 }); v.to({ go: 1 }, { dur: 1900, delay: dur * 0.6 }); v.to({ line: 1 }, { dur: 700, delay: dur * 0.6 + 1900 });
    ctx.describe(`Globe turned to ${me.name}: ${fmt.big(me.in24)} residents were born abroad, ${fmt.pct(me.share, 1)} of the population; ${fmt.big(me.out24)} people born there live in other countries.`); ctx.invalidate();
  }
  function choose(j, swing) { const p = mine.all[j]; if (!p) return; st.sel = j; mark(lists.mine, j); v.set({ line: 0 }); if (swing) { const m = slerp(AT[mine.i], AT[p.other], 0.5); turn(Math.atan2(m[1], m[0]) / RAD, clamp(Math.asin(clamp(unit(m)[2], -1, 1)) / RAD, -40, 45), 1, { dur: 1000 }); aim(); } v.to({ line: 1 }, { dur: 600, delay: swing ? 600 : 0 }); }
  const box = ctx.controls(), who = ui.country(box, { label: 'Country', value: st.id, aggregates: false, file: false, on: id => { if (id in ix) open(id); } });
  who.ready.then(() => [...who.input.options].forEach(o => o.value in ix || o.remove()));
  const way = ui.choice(box, { label: 'Show', options: [['came', 'who came'], ['left', 'who left']], value: st.way, on: x => { st.way = x; open(st.id, 300); } });
  const two = box.appendChild(h('div', { class: 'pair' })), free = () => v.to({ lon: v.target('lon') + ((yaw.value - v.target('lon') + 540) % 360) - 180, lat: tilt.value }, { dur: 200, ease: 'out' });
  const yaw = ui.range(two, { label: 'Turn', min: -180, max: 180, step: 1, value: 10, format: x => Math.round(Math.abs(x)) + '°' + (x < 0 ? ' W' : ' E'), on: free }), tilt = ui.range(two, { label: 'Tilt', min: -60, max: 75, step: 1, value: 35, format: x => Math.round(Math.abs(x)) + '°' + (x < 0 ? ' S' : ' N'), on: free });
  function aim() { yaw.set(((((v.target('lon') + 180) % 360) + 360) % 360) - 180); tilt.set(v.target('lat')); }
  function twist(dx, dy) { const k = 57.3 / R; v.set({ lon: v.lon - dx * k, lat: clamp(v.lat + dy * k, -60, 75) }); aim(); }

  // ---------------------------------------------------------------- pointer
  function point(p) {
    if (ctx.step < 1 || ctx.step > LAST || (ctx.step > 2 && ctx.step < LAST) || v.globe < 0.9) return ctx.tip.hide(); const i = under(p.x, p.y); if (i < 0) { st.hover = -1; return ctx.tip.hide(); } const q = C[i];
    if (ctx.step === LAST && mine && i !== mine.i) { const j = mine.all.findIndex(p => p.other === i), came = st.way === 'came'; st.hover = j; const n = mine.all[j]?.n; ctx.tip.show(p.x, p.y, `<b>${q.name}</b><br>${fmt.pct(q.share, q.share < 0.1 ? 1 : 0)} of the residents came from abroad<br>${n ? fmt.big(n) : 'fewer than 1,000'} ${came ? `born here live in ${C[mine.i].the}` : `born in ${C[mine.i].the} live here`}${n ? '' : ', or the number is not known'}`); return; }
    st.hover = -1; ctx.tip.show(p.x, p.y, `<b>${q.name}</b><br>${fmt.big(q.in24)} residents came from abroad (${fmt.pct(q.share, q.share < 0.1 ? 1 : 0)})<br>${fmt.big(q.out24)} born here live abroad`);
  }
  const can = p => ctx.step === LAST && Math.hypot(p.x - cx, p.y - cy) < v.win;
  let touched = -1; // a finger leaves right after its tap
  ctx.onPointer({ // a finger turns the globe sideways and never takes the scrolling away
    move(p) { if (p.touch && ctx.pointer.down) { if (can(p)) twist(p.dx, 0); return; } ctx.cursor(can(p) ? 'grab' : ''); point(p); },
    leave() { if (ctx.now === touched) return; st.hover = -1; ctx.tip.hide(); }, grab(p) { if (p.touch || !can(p)) return false; ctx.cursor('grabbing'); ctx.tip.hide(); return true; }, drag(p) { twist(p.dx, p.dy); }, drop() { ctx.cursor('grab'); },
    tap(p) { if (ctx.step !== LAST) { point(p); touched = ctx.now; return; } const i = under(p.x, p.y); if (i >= 0 && i !== mine.i) { who.set(C[i].id); open(C[i].id, 1100); } },
  });

  ctx.numbers(() => ctx.step === LAST && mine ? { caption: `${st.way === 'came' ? 'Residents of' : 'People born in'} ${C[mine.i].the}${st.way === 'came' ? ' by country of birth' : ' by the country they live in'}, 2024`, head: ['Country', 'People'], rows: [...mine.all.slice(0, 40).map(p => [C[p.other].name, p.n]), others(mine.all, 40, C[mine.i][st.way === 'came' ? 'in24' : 'out24'])].filter(r => r[1]).map(r => [r[0], fmt.int(r[1])]) }
    : { caption: 'The largest migrant stocks by country of birth and country of residence. United Nations; borders of today in both years', head: ['Born in', 'Living in', '1990', '2024'], rows: M.pairs.slice(0, 25).map(p => [C[p[0]].name, C[p[1]].name, p[3] == null ? 'not known' : fmt.int(p[3]), fmt.int(p[2])]) });

  // ---------------------------------------------------------------- steps
  const LASTPATH = 3, YEAR = () => ['2023', ctx.compact ? '' : ['now one dot is', '100 people who moved']];             // the tour ends where the border moved
  const SAYS = ['Twenty-seven people stand on the rim of a globe. One of them has left the row and stands apart.', 'A world map with 3,040 dots, 100,000 people each, that have gone from where they were born to where they live now. The largest clusters are in the United States, Germany and Saudi Arabia.', '', 'All dots piled up by the distance between the country of birth and the country of residence. Half lie below 2,200 kilometres.', 'The dots in six columns. One column, 51.7 million refugees and others in need of protection, stands a little apart.', 'Europe. Between Bulgaria and Germany two strings of dots for the same people: 2,760 left according to Bulgaria, 29,387 arrived according to Germany. Between Norway and Sweden the two strings are almost equal: 2,902 and 2,669.'];
  function step(i, prev) {
    const jump = prev < 0, dur = jump ? 0 : 1500, first = i === 1 && (jump || prev === 0); cam = lens(i); touring = false; v.set({ dots: v.dots, zoom: v.zoom, lit: v.lit, lit2: v.lit2 }); homing = i === 5 && prev < i && !jump && !ctx.still && (prev === 3 || prev === 4);   // what an interrupted step had still planned is called off
    const dark = v.globe < 0.05; st.hover = -1; ctx.tip.hide(); if (SAYS[i]) ctx.describe(SAYS[i]);
    const map = i === 1, hidden = i === 3 || i === 4; if (jump) v.set({ globe: +!hidden });
    if (i === 0) { if (jump || prev === 0) { v.set({ out: 0, bend: 1 }); v.to({ out: 1 }, { dur: 2300, delay: 800, ease: 'linear' }); v.to({ bend: 0 }, { dur: 1700, delay: 1300 }); } else v.set({ out: 1, bend: 0 }); } else v.to({ out: 1, bend: 0 }, { dur: 300 });
    v.to({ win: cam.win, cx: cam.cx, cy: cam.cy }, { dur: (prev === 3 || prev === 4) && dark || (i === 5 && !homing) ? 0 : dur }); v.to({ folk: +(i === 0) }, { dur: 600, delay: i === 0 && prev > 0 ? 1100 : 0 });
    v.to({ open: +map }, { dur: map ? 2000 : jump ? 0 : 1300, delay: map && !jump ? 250 : 0 }); if (hidden) { v.to({ globe: 0 }, { dur: 900 }); } else v.to({ globe: 1 }, { dur: i === 5 && !homing ? 0 : 800 });
    if (i === 0) turn(11, 22, 1, { dur }); if (map) turn(MID, 0, 1, { dur: 1100 }); if (i === 5) { const near = [17.8, 51.9, 4.35]; if (homing) { turn(...near.slice(0, 2), 1, { dur: dark ? 0 : 900 }); v.to({ zoom: near[2] }, { dur: 1100, delay: 850 }); } else turn(...near, { dur: 0 }); }
    v.to({ dots: +(i >= 1 && i <= 4) }, { dur: homing ? 550 : 500, delay: first ? 1700 : homing ? 1250 : 0 }); v.to({ ghost: i === 1 ? 0.42 : i === 2 ? 0 : 0 }, { dur: 600, delay: first ? 3600 : 0 }); v.to({ names: +map }, { dur: 500, delay: first ? 2100 : map ? 1300 : 0 });
    if (first) { v.set({ go: 0 }); v.to({ go: 1 }, { dur: 2500, delay: 3700 }); } else if (i < LAST) v.set({ go: 1 });
    v.to({ pick: +(i === 2) }, { dur: 700, delay: i === 2 ? 900 : 0 }); if (i !== 2 && i !== LAST) v.to({ line: 0 }, { dur: 250 });
    v.to({ dist: +(i === 3) }, { dur: i === 3 || prev === 3 ? 2300 : 900, ease: 'linear' }); if (i === 4 && prev === 3) v.to({ dist: 1 }, { dur: 0 }); if (i > 4 || i === 2) v.to({ dist: 0 }, { dur: homing && prev === 4 ? 500 : 1300 });
    if (i === 4 && prev > 4) v.set({ dist: 1, block: 1, apart: 1, globe: 0, dots: 1, lit: 0, lit2: 0 }); if (i === LAST) v.set({ dots: 0 }); v.to({ block: +(i === 4) }, { dur: homing ? 1250 : i > 4 ? 0 : 1700, ease: 'linear' }); v.to({ apart: +(i === 4) }, { dur: 1500, delay: i === 4 ? 1900 : 0 });
    if (i !== 5) v.to({ lit: 0, lit2: 0 }, { dur: 200 }); else if (!homing) v.set({ lit: 1, lit2: 1, pair: 1, wide: 1, pair2: 1 });
    else { v.set({ lit: 0, lit2: 0, pair: 0, wide: 0, pair2: 0 }); v.to({ lit: 1 }, { dur: 450, delay: 1750 }); v.to({ pair: 1 }, { dur: 1700, delay: 2200, ease: 'linear' }); v.to({ wide: 1 }, { dur: 1900, delay: 3700, ease: 'linear' }); v.to({ lit2: 1 }, { dur: 400, delay: 5500 }); v.to({ pair2: 1 }, { dur: 1800, delay: 5800, ease: 'linear' }); }
    v.to({ shade: +(i === LAST), mine: +(i === LAST) }, { dur: i === 5 && !homing ? 0 : 700, delay: i === LAST ? 300 : 0 });
    if (i === 0) say('1 in 27', ctx.phone ? 'lives in another country' : ['lives in a country', 'they were not born in']); if (map) say('304 million', where()); if (i === 2) { touring = !ctx.still && prev < 2 && !jump; follow(touring ? 0 : LASTPATH, touring ? 1500 : 0); }
    if (i === 3) say(`${fmt.int(Math.round(HALF / 100) * 100)} km`, ctx.phone ? 'or less for half of all migrants' : 'or less between the two countries, for half of all migrants'); if (i === 4) say('51.7 million', 'refugees and others in need of protection abroad'); if (i === 5) homing ? v.to({ told: 0, said: 0 }, { dur: 250 }) : say(...YEAR()); if (i === LAST) { title = ['', '']; open(st.id, 1300); }
  }
  ctx.tick(() => { if (homing && ctx.stepTime > 1350) say(...YEAR()); if (!touring) return false; const j = [4900, 7900, 10900].filter(t => ctx.stepTime >= t).length; if (j === st.path) return false; follow(j); return true; });
  const where = () => (v.go < 0.5 && !ctx.still ? 'where they were born, in millions' : 'where they live now, in millions');

  function frame() {
    const g = ctx.g; g.clearRect(0, 0, W, H); look(); const i = ctx.step;
    if (i === 1) say('304 million', where());
    const p = TEN[st.path], own = v.mine > 0.01 && mine, chosen = own ? mine.all[st.hover >= 0 ? st.hover : st.sel] : null;
    ground(g, [...(v.pick > 0.01 && !own ? [[p[0], v.pick, INK], [p[1], v.pick, ACC]] : []), ...(v.lit > 0.004 ? FLOW.flatMap((f, q) => [[f.a, q ? v.lit2 : v.lit, INK], [f.z, q ? v.lit2 : v.lit, ACC]]) : []), ...(own ? [[mine.i, v.mine, INK]] : [])]);
    dots(g, W1, v.dots, v.pick > 0.01 ? k => W1.o[k] === p[0] && W1.d[k] === p[1] : null); names(g); folk(g); distance(g); flee(g); books(g);
    if (v.pick > 0.01 && v.line > 0) { const k = v.pick, [a, to] = p.map(i => AT[i]), ring = STEP * Math.sqrt(p[2] / PER / Math.PI), z = slerp(to, a, ring / angle(a, to)); road(g, a, z, (p[2] / TEN[0][2]) * 24 * cam.k, v.line, k, v.was, (p[3] / TEN[0][2]) * 24 * cam.k); if (v.was > 0.01) { const m = unit(slerp(a, z, 0.5)), f = 1 + 0.05 + 0.16 * angle(a, z); spotOf(m); label(g, `in 1990: ${mio(p[3])} million`, cx + (X - cx) * f + 14 * cam.k + 4, cy + (Y - cy) * f + (ctx.compact ? 16 : 22), { size: ctx.compact ? 13 : 15, weight: 600, align: 'left', alpha: k * v.was }); } for (const e of [0, 1]) { spotOf(AT[p[e]]); const south = C[p[e]].lat < C[p[1 - e]].lat, r = Math.max(10, e * ring * R); g.save(); g.globalAlpha *= k * smooth(v.line * 3); label(g, C[p[e]].name, X, Y + (south ? r + 16 : -r - 8)); g.restore(); } }
    if (own) {
      g.save(); g.globalAlpha *= v.mine; ghosts(g, mine.S, 0.4 * smooth(v.go * 3 - 0.5)); dots(g, mine.S, 1, k => !chosen || v.line < 0.1 || (mine.S.o[k] === chosen.o && mine.S.d[k] === chosen.d)); g.restore();
      const under = foot + (C[mine.i].share > 0.5 ? (ctx.phone ? 34 : 43) : 0); if (chosen) road(g, AT[chosen.o], AT[chosen.d], clamp((chosen.n / mine.all[0].n) * 12, 1.5, 12) * Math.max(0.6, cam.k), v.line, v.mine, 0, 0, clamp((cy - under - 14) / R - 1, 0.04, 0.18)); // low enough to be seen whole, also on its way to the other side
      const end = i => (spotOf(AT[i]) ? [X, Y] : null), a = chosen && end(chosen.other), z = end(mine.i), roof = under + (ctx.compact ? 18 : 22), floor = H - (ctx.compact ? 21 : 34); // at the rim of a turned globe the names keep clear of the heading and of the key
      let up = chosen && C[chosen.other].lat >= C[mine.i].lat; if (a && z && Math.abs(a[1] - z[1]) > 25) up = a[1] < z[1]; // the northern end has its name above it, unless the globe is seen from over the pole
      if (a) label(g, C[chosen.other].short, a[0], up ? clamp(a[1] - 14, roof, floor - 17) : clamp(a[1] + 26, roof + 17, floor), { alpha: v.line * v.mine }); if (z) label(g, C[mine.i].short, z[0], chosen && !up ? clamp(z[1] - 18, roof, floor - 17) : clamp(z[1] + 26, roof + 17, floor), { alpha: v.mine });
      if (mine.S.N) ctx.compact ? scaleOf(g, mine.size, v.mine) : key(g, b.x, H - 16, v.mine, fmt.int(mine.size), mine.all.length > 0);
    }
    if (v.pick > 0.01) scaleOf(g, PER, v.pick);
    if (i === 1) key(g, b.x, b.b - 4, smooth(v.names * 2 - 1)); if (v.lit > 0.004 && ctx.compact) text(g, 'now one dot is 100 people who moved in 2023', b.cx, Math.min(b.b + 24, H - 6), { size: ctx.phone ? 13 : 15, color: theme.ink2, align: 'center', alpha: v.lit });
    show(); heading(g); if (own && C[mine.i].share > 0.5) answer(g);
  }
  const scaleOf = (g, n, k) => text(g, `one dot is ${fmt.int(n)} people`, ctx.compact ? b.cx : b.x, H - (ctx.compact ? 5 : 16), { size: ctx.phone ? 12.5 : ctx.compact ? 13.5 : 15, color: theme.ink2, align: ctx.compact ? 'center' : 'left', alpha: k });
  function answer(g) { // below the last line of the title
    const n = OVER.map(c => c.the.replace('United Arab ', '')), s = ctx.phone ? 12.5 : 15;
    (ctx.compact ? ['Found. Four have over a million people:', `${n.slice(0, -1).join(', ')} and ${n.at(-1)}.`] : ['Found. Of the countries with over a million people there are four:', `${n.map((x, j) => `${x} ${fmt.pct(OVER[j].share)}`).join(', ')}.`]).forEach((l, j) => text(g, l, b.x, foot + (ctx.phone ? 18 : 23) + j * (ctx.phone ? 16 : 20), { size: s, weight: 600, color: ACC, halo: theme.ground, haloWidth: 5, alpha: v.mine }));
  }
  function resize() { ({ W, H, box: b } = ctx); piles(); const i = Math.max(0, ctx.step); cam = lens(i); shelve(); v.set({ win: cam.win, cx: cam.cx, cy: cam.cy }); if (ctx.step < 0) { v.set({ out: 0, bend: 1 }); say('1 in 27', ''); } }
  return { step, frame, resize, sleep() { kept.width = 0; have = last = ''; }, you: p => { if (p?.country in ix) { who.set(p.country); st.id = p.country; if (ctx.step === LAST) open(p.country); } } };
}
