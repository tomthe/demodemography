// Chapter 20: a landscape of mortality.
// Every year and age is one vertex of a single piece of land: time to the right (x), age away from the reader (-z), height = death rate on a
// log scale, or people. WebGL draws the land, the water and the slices; axes, labels and comparison curves are drawn on the 2D canvas above
// them, through the same matrix. The land lies flat as a map, stands up, is flooded, turns from one country into another, and can be cut along
// a year, an age or a birth year: the slice comes out and is the ordinary curve. Without WebGL the camera stays above the map, and only the slices stand up.

import { atOnce, slowly, clamp, lerp, smooth, ease, fmt, oklch, parseColor, font, text, line, dot, curve, area, block, callout, ageGradient, ageStrip, h, data, beside } from '../kit/index.js';

const X0 = 1751, AGES = 101, TALL = 96;                    // world units: x = years since 1751, y = 0..TALL, z = -age * S
const LO = 4e-5, DECADES = Math.log10(0.7 / LO);           // the death rates at the bottom and at the top of the land
const hOf = m => clamp(Math.log10(Math.max(LO, m) / LO) / DECADES), rateAt = y => LO * 10 ** (y * DECADES);
const SUN = [-0.8, 0.6];                                   // where the light comes from, seen from above: the past, and the young

// ---------------------------------------------------------------- from tables to relief

/** Death rates from deaths D and person-years E. Where only a handful of people died, chance alone would raise mountains, so these cells are pooled
 *  with the ages beside them, and with the years beside them where that is not enough. Ages 0 to 3 change too fast to be pooled with others. */
function* pool(D, E, n) {
  const near = new Float64Array(D.length), G = s => Array.from({ length: Math.ceil(s * 2) + 1 }, (_, i) => Math.exp((-0.5 * i * i) / (s * s)));
  for (let i = 0; i < n; i++, i % 24 || (yield)) for (let j = 0; j < AGES; j++) { let d = 0, c = 0; for (let y = Math.max(0, i - 1); y <= Math.min(n - 1, i + 1); y++) for (let a = Math.max(0, j - 2); a <= Math.min(100, j + 2); a++) { d += D[y * AGES + a]; c++; } near[i * AGES + j] = 2500 / Math.max(0.5, j < 4 ? D[i * AGES + j] : d / c); }
  const pass = function* (d, e, width, step, lo, hi) { const d1 = new Float64Array(d.length), e1 = new Float64Array(d.length); for (let k = 0; k < d.length; k++, k % 2400 || (yield)) { const s = width(k), w = s > 0.3 ? G(s) : [1], [a, b] = [lo(k), hi(k)]; let x = 0, y = 0; for (let q = 1 - w.length; q < w.length; q++) if (q >= a && q <= b) { const g = w[Math.abs(q)]; x += g * d[k + q * step]; y += g * e[k + q * step]; } d1[k] = x; e1[k] = y; } return [d1, e1]; };
  const age = k => k % AGES, yr = k => (k / AGES) | 0;
  const [d, e] = yield* pass(...yield* pass(D, E, k => (age(k) < 4 ? 0 : clamp(0.4 * (near[k] - 0.4), 0, 4.5)), 1, k => Math.min(0, 4 - age(k)), k => 100 - age(k)), k => clamp(0.4 * (near[k] / (age(k) < 4 ? 1 : 9) - 0.8), 0, 3), AGES, k => -yr(k), k => n - 1 - yr(k));
  // what is left of the ripples between neighbouring ages is smoothed as long as it is small; cliffs stay
  const y = Float32Array.from(d, (v, k) => hOf(v / e[k])), out = y.slice();
  for (let k = 0; k < y.length; k++, k % 6000 || (yield)) { const j = age(k); if (j < 6) continue; let s = 0, w = 0; for (let q = -4; q <= 4; q++) if (j + q > 4 && j + q < AGES) { const g = Math.exp((-q * q) / 7 - ((y[k + q] - y[k]) / 0.035) ** 2); s += g * y[k + q]; w += g; } out[k] = s / w; }
  return out;
}

/** One landscape. `what`: 'mx' (risk of dying) or 'pop' (share of the population); sex 'b', 'f', 'm'; S = depth of a year of age.
 *  Besides the heights it holds what the light needs: slopes, how high the horizon stands towards the sun (shadows), how open the sky is (dents). */
function* relief(c, id, what, sex, S) {
  const first = c.years ? c.years[0] : 1950, n = (c.hmdTo || data.EST) - first + 1, t0 = first - X0, D = new Float64Array(n * AGES), E = new Float64Array(n * AGES), N = [];
  for (let i = 0; i < n; i++, i % 40 || (yield)) { const m = c.mx(first + i, sex), p = c.pop(first + i, sex); N[i] = p.reduce((a, b) => a + b, 0); for (let a = 0; a < AGES; a++) { E[i * AGES + a] = p[a]; D[i * AGES + a] = m[a] * p[a]; } }
  let y, lines, ticks;                                     // lines [k, k0]: a contour runs wherever k * height + k0 is a whole number; ticks: their names
  if (what === 'mx') { y = c.hmdTo ? yield* pool(D, E, n) : Float32Array.from(D, (d, k) => hOf(E[k] ? d / E[k] : c.mx(first + ((k / AGES) | 0), sex)[k % AGES])); lines = [DECADES, Math.log10(LO)]; ticks = [1e-4, 1e-3, 1e-2, 1e-1].map(m => [hOf(m), '1 in ' + fmt.int(1 / m)]); }
  else { const s = Float32Array.from(E, (p, k) => p / N[(k / AGES) | 0]), max = s.reduce((a, b) => Math.max(a, b), 0), top = 0.72 / max, d = max > 0.035 ? 0.01 : 0.005; y = s.map(v => v * top); lines = [1 / d / top, 0]; ticks = Array.from({ length: Math.floor(max / d) }, (_, i) => [(i + 1) * d * top, fmt.pct((i + 1) * d, d < 0.01 ? 1 : 0)]); }
  // the light: every point looks along a few rays; the table gets a margin of nothing so that no ray has to ask where the land ends
  const P = 64, w = AGES + 2 * P, H = new Float32Array((n + 2 * P) * w).fill(-9), hz = new Float32Array(n * AGES).fill(-1), open = new Float32Array(n * AGES), ray = new Float32Array(n * AGES), px = new Float32Array(n * AGES * 4);
  for (let i = 0; i < n; i++) H.set(y.subarray(i * AGES, (i + 1) * AGES), (i + P) * w + P);
  const look = (dx, dz, s, out) => { const di = Math.round(dx * s), dj = -Math.round((dz * s) / S), o = di * w + dj, k1 = TALL / Math.hypot(di, dj * S); for (let i = 0, k = 0; i < n; i++) for (let j = 0, q = (i + P) * w + P; j < AGES; j++, k++, q++) { const g = (H[q + o] - H[q]) * k1; if (g > out[k]) out[k] = g; } };
  for (const s of [1.2, 2, 3, 4, 6, 8, 11, 15, 21, 29, 40, 56, 78]) { look(...SUN, s, hz); yield; }
  for (let q = 0; q < 8; q++) { ray.fill(0); for (const s of [2, 4, 8, 16, 28]) look(Math.cos((q * Math.PI) / 4), Math.sin((q * Math.PI) / 4), s, ray); yield; for (let k = 0; k < open.length; k++) open[k] += 0.125 / (1 + ray[k] * ray[k]); }
  for (let i = 0, k = 0; i < n; i++) for (let j = 0; j < AGES; j++, k++) { const l = i ? k - AGES : k, r = i < n - 1 ? k + AGES : k, d = j ? k - 1 : k, u = j < 100 ? k + 1 : k; px.set([y[k], ((y[r] - y[l]) * TALL * AGES) / (r - l), ((y[u] - y[d]) * TALL) / (u - d) / S, open[k]], k * 4); }
  return { id, name: c.the || c.name, what, sex, first, last: first + n - 1, n, t0, t1: t0 + n, y, lines, ticks, px, hz,
    /** height at any time and age (cell centres lie at whole numbers + 1/2) */
    at(t, a) { t -= t0; if (t < 0 || t > n) return 0; const x = clamp(t - 0.5, 0, n - 1), z = clamp(a - 0.5, 0, 100), i = Math.min(x | 0, n - 2), j = Math.min(z | 0, 99), k = i * AGES + j; return lerp(lerp(y[k], y[k + 1], z - j), lerp(y[k + AGES], y[k + AGES + 1], z - j), x - i); },
    /** the number behind a cell, not smoothed: death rate, people, share of the population */
    raw(year, age) { const i = year - first, k = i * AGES + age; return { rate: D[k] / E[k], people: E[k], share: E[k] / N[i] }; } };
}

// ---------------------------------------------------------------- the land in WebGL: one mesh, a handful of draw calls

const VERTEX = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 p;                       // column and row of the mesh
uniform mat4 M;                  // world to screen
uniform sampler2D A, B;          // two landscapes: height, slope in time, slope in age, open sky
uniform vec4 C, L;               // C: first year and number of years of A and of B. L: left and right edge of this piece, each as time + slope * age
uniform vec3 pin;                // a slice has one height across its thickness: (1, time, slope) or (2, age, 0)
uniform vec2 R, G;               // years and ages shown
uniform float X, W, up, S, T, wet, sea;
out vec3 q; out float w, m;
float land(sampler2D s, vec2 c, float t, float a) { return texture(s, vec2(a / 101., (t - c.x) / c.y)).x * step(c.x, t) * step(t, c.x + c.y); }
void main() {
  // the first and last rows of the mesh fall to the foot of the land and become its walls; what lies outside the piece folds up at its edge
  float t = X + p.x + .5, a = p.y - 1.5, ka = max(G.x - a, a - G.y); a = clamp(a, G.x, G.y);
  float l = max(R.x, L.x + L.y * a), r = min(R.y, L.z + L.w * a), kt = max(l - t, t - r); t = clamp(t, l, max(l, r));
  w = max(ka, kt) >= 1. ? 1. : 0.;
  float t1 = pin.x == 1. ? pin.y + pin.z * a : t, a1 = pin.x == 2. ? pin.y : a;
  m = smoothstep(0., 1., (W - t) / 24.);
  float h = mix(land(A, C.xy, t1, a1), land(B, C.zw, t1, a1), m) * (1. - step(r, l)), s = clamp(up * 1.7 - .7 * t / 274., 0., 1.);
  s *= s * (3. - 2. * s);
  float y = wet > .5 ? (w > .5 ? min(h, sea) : max(h, sea)) : (1. - w) * h;
  q = vec3(t, a, wet > .5 ? h : y); gl_Position = M * vec4(t, y * s * T, -a * S, 1.);
}`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2D;
in vec3 q; in float w, m; out vec4 o;
uniform sampler2D A, B, HA, HB, ramp; uniform vec4 C, D; uniform vec3 night, sun, water, wall, ink, soil; uniform float S, T, up, rise, tint, front, lead, wet, sea, shore, glass;
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
float thread(float f, float px) { return 1. - smoothstep(px - .5, px + .5, abs(fract(f - .5) - .5) / max(fwidth(f), 1e-5)); }
void main() {
  if (q.x > front || (q.x > front - 1. && q.y > lead)) discard;
  if (wet > .5) { float d = (sea - q.z) * T; if (d <= 0.) discard; float k = 1. - exp(-d * .05 - .45), rim = w > 0. ? 1. - smoothstep(.8, 1.8, w / fwidth(w)) : 0.; if (w > 0.) k = .55; o = mix(vec4(water * k, k), vec4(ink, 1.), rim * .85); return; }
  vec2 u = vec2(q.y / 101., (q.x - C.x) / C.y), v = vec2(q.y / 101., (q.x - C.z) / C.w);
  vec4 d = mix(texture(A, u), texture(B, v), m); float z = w > 0. ? q.z : d.x, f = m > .5 ? z * D.z + D.w : z * D.x + D.y, r = clamp(up * 1.7 - .7 * q.x / 274., 0., 1.) * rise;
  vec3 alb = lin(texture(ramp, vec2(q.y / 101., .75)).rgb), col; float alpha = 1.;
  if (w > 0.) {                  // a cut face glows in the colours of age and sinks into the night
    float k = 1. - w, rim = 1. - smoothstep(1., 2.5, w / fwidth(w));
    col = mix(lin(night), alb * mix(soil, vec3(1.), max(k * k, rim)), max(mix(wall.y, wall.x, pow(k, wall.z)), rim * .95)); col = mix(col, lin(ink), thread(f, .6) * .22 * smoothstep(0., .2, k)); alpha = mix(1., smoothstep(0., .3, k), glass);
  } else {                       // the land: warm light from low in the west, plum shadows, darker dents, a dark contour for every power of ten
    vec3 n = normalize(vec3(-d.y * r, 1., d.z * r)), s = normalize(sun); float hz = mix(texture(HA, u).x, texture(HB, v).x, m);
    float lit = max(dot(n, s), 0.) * smoothstep(-.1, .1, sun.y / length(sun.xz) - hz * r), sky = mix(1., d.w, r);
    col = alb * vec3(.62, .3, .62) * .5 * (.35 + .65 * sky) + alb * vec3(1., .95, .88) * lit * 1.35; col *= 1. - thread(f, .8) * .5 * smoothstep(0., .4, rise);
  }
  col = pow(col, vec3(1. / 2.2));
  col = mix(col, ink, shore * (1. - smoothstep(.4, 1.4, abs(z - sea) / max(fwidth(z), 1e-5))));
  if (tint < 1.) {               // the flat map: one square per year and age, one hue, bright = many deaths
    int j = int(min(q.y, 100.9)); float cell = m > .5 ? texelFetch(B, ivec2(j, int(clamp(q.x - C.z, 0., C.w - 1.))), 0).x : texelFetch(A, ivec2(j, int(clamp(q.x - C.x, 0., C.y - 1.))), 0).x; vec2 e = fwidth(q.xy), c = fract(q.xy);
    col = mix(mix(texture(ramp, vec2(cell, .25)).rgb, night, step(min(c.x / e.x, c.y / e.y), 1.) * clamp((1. / max(e.x, e.y) - 4.) / 3., 0., 1.)), col, tint);
  }
  o = vec4(col * alpha, alpha);
}`;

const COLS = 278, ROWS = AGES + 4;
function makeLand(canvas, ramp) {
  const gl = canvas.getContext('webgl2', { antialias: true }); if (!gl) return null;
  const P = gl.createProgram(), loc = {}, on = [];
  for (const [type, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(P, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s)); }
  gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) return null; gl.useProgram(P);
  const set = o => { for (const k in o) { const x = o[k], l = (loc[k] ??= gl.getUniformLocation(P, k)); typeof x === 'number' ? gl.uniform1f(l, x) : x.length === 16 ? gl.uniformMatrix4fv(l, false, x) : gl[`uniform${x.length}fv`](l, x); } };
  const pos = new Uint16Array(COLS * ROWS * 2), idx = new Uint16Array((COLS - 1) * (ROWS - 1) * 6);
  for (let i = 0, k = 0, t = 0; i < COLS; i++) for (let j = 0; j < ROWS; j++, k++) { pos[k * 2] = i; pos[k * 2 + 1] = j; if (i < COLS - 1 && j < ROWS - 1) { idx.set([k, k + ROWS, k + ROWS + 1, k, k + ROWS + 1, k + 1], t); t += 6; } }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const tex = (unit, inner, w, n, format, type, v) => { on[unit] ||= gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, on[unit]); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, n, 0, format, type, v); for (const [k, x] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[x]); };
  ['A', 'B', 'HA', 'HB', 'ramp'].forEach((n, i) => gl.uniform1i(gl.getUniformLocation(P, n), i)); tex(4, gl.RGBA8, 256, 2, gl.RGBA, gl.UNSIGNED_BYTE, ramp);
  return { canvas, gl, set, has: [],
    load(slot, t) { if (this.has[slot] === t) return; this.has[slot] = t; tex(slot, gl.RGBA16F, AGES, t.n, gl.RGBA, gl.FLOAT, t.px); tex(slot + 2, gl.R16F, AGES, t.n, gl.RED, gl.FLOAT, t.hz); },
    clear() { gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); },
    /** draws the years R[0]..R[1], or the piece of them that o leaves */
    piece(o, R) { set({ L: [-9e3, 0, 9e3, 0], G: [0, AGES], pin: [0, 0, 0], wet: 0, glass: 0, ...o, R, X: Math.floor(R[0]) - 2 }); gl.drawElements(gl.TRIANGLES, Math.min(COLS - 1, Math.ceil(R[1] - R[0]) + 4) * (ROWS - 1) * 6, gl.UNSIGNED_SHORT, 0); },
    free() { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove(); } };
}

// ---------------------------------------------------------------- camera

/** Right, up, and back towards the viewer. Positive yaw looks from the right: time runs towards the reader. */
const axes = (yaw, pitch) => { const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(pitch), d = Math.sin(pitch); return [[a, 0, -b], [-b * d, c, -a * d], [b * c, d, a * c]]; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** World to screen, from straight above without perspective (the map) to a low flight; the point t lands on the pixel (cx, cy) */
function matrix(c, W, H) {
  const t = [c.tx, c.ty, c.tz], [X, Y, Z] = axes(c.yaw, c.pitch).map(v => [...v, -dot3(v, t)]), ky = Math.exp(c.zoom), kx = ky * Math.exp(c.wide), ox = (2 * c.cx) / W - 1, oy = 1 - (2 * c.cy) / H, m = new Float32Array(16);
  for (let i = 0; i < 4; i++) { const w = +(i > 2) - c.persp * Z[i]; m.set([(2 * kx * X[i]) / W + ox * w, (2 * ky * Y[i]) / H + oy * w, -Z[i] / 900, w], i * 4); }
  return m;
}
const shift = (m, x, y, z) => { const o = m.slice(); for (let i = 0; i < 4; i++) o[12 + i] += m[i] * x + m[4 + i] * y + m[8 + i] * z; return o; };

export default async function (ctx) {
  const { theme, ui } = ctx, INK = theme.ink, DARK = theme.ground, LAST = ctx.steps.length - 1, rad = d => (d * Math.PI) / 180;
  const places = { SWE: await data.sweden() }, S = () => (ctx.compact ? 2.1 : 1.6);

  // ---------------------------------------------------------------- landscapes, made when needed
  const get = async id => (places[id] ||= await (id === 'FRA' ? data.france() : data.country(id)));
  const lands = {}, make = (id, what, sex) => (lands[[id, what, sex, S()]] ??= atOnce(relief(places[id], id, what, sex, S())));
  /** the same in small pieces, one step before it is needed */
  const ahead = async (id, what, sex) => { const k = [id, what, sex, S()]; await get(id); if (lands[k]) return; const l = await slowly(relief(places[id], id, what, sex, k[3])); lands[k] ??= l; };
  await ahead('SWE', 'mx', 'b');
  let A = make('SWE', 'mx', 'b'), B = null, goal = A, asked = '';      // A stands on the stage, B rolls over it like a wave from left to right, goal is where it ends
  const v = ctx.values({ yaw: 0, pitch: Math.PI / 2, persp: 0, zoom: 1, wide: 0, tx: 0, ty: 0, tz: 0, cx: 0, cy: 0, scan: 0, up: 0, tint: 0, sun: 7, sea: -0.02, shore: 0, wave: 0, rise: 1, head: 0, crop: 0, runs: 0, liftA: 0, atA: 1773, liftB: 0, atB: 1918 });
  const rest = (o, how) => { for (const k in o) if (v.target(k) === o[k] && v[k] !== o[k]) v.set({ [k]: v[k] }); return v.to(o, how); };   // `to` alone would keep the old pace of a value that is already on its way
  let next = null, was = null;                             // a landscape with another meaning never rolls in: the old one sinks away first, then `next` rises from the flat ground; was: the edges before
  function become(t, dur) {
    if (t.what !== goal.what) { next = t; if (v.target('rise')) v.to({ rise: 0 }, { dur: 900 }); return; }
    next = null; if (!v.target('rise')) v.to({ rise: 1 }, { dur: 900 }); if (goal === t) return;
    if (B) A = B; goal = t; B = A === t ? null : t; if (B) v.set({ wave: Math.max(A.t0, v.crop) }).to({ wave: Math.max(A.t1, B.t1) + 24 }, { dur, ease: 'linear' });
  }
  /** the camera and the land move together, as soon as the land is made */
  async function show([id, what, sex], fly, dur = 2200) {
    const key = (asked = id + what + sex); if (!lands[[id, what, sex, S()]]) { await ahead(id, what, sex); if (asked !== key) return; }
    const t = make(id, what, sex); if (dur) become(t, dur); else { A = goal = t; B = next = null; v.set({ rise: 1 }); } rest(view(here), fly); ctx.invalidate(); ctx._fillNumbers?.();
  }
  /** first and last edge of the land. Where the new land is shorter the wave takes the surplus with it, where it is longer it grows out of the edge */
  function edges() {
    if (!B) { const e = [Math.max(A.t0, v.crop), A.t1]; if (v.rise === 1) was = null; return was ? e.map((x, i) => lerp(was[i], x, smooth(v.rise * 2.5))) : e; } const p = smooth((v.wave - Math.max(A.t0, v.crop)) / (v.target('wave') - Math.max(A.t0, v.crop)));
    return [Math.max(B.t0 > A.t0 ? clamp(v.wave, A.t0, B.t0) : lerp(A.t0, B.t0, clamp(p * 2)), v.crop), lerp(A.t1, B.t1, p)];
  }
  /** height of the land as it is drawn now */
  function ground(t, a) { const m = B ? smooth((v.wave - t) / 24) : 0; return v.rise * ((m < 1 ? A.at(t, a) * (1 - m) : 0) + (m > 0 ? B.at(t, a) * m : 0)); }

  let W, H, M, b, west = 0, east = A.t1;                   // stage, matrix of this frame, free area, edges of the land
  let here = -1;                                           // the step whose picture is on the stage. While the figures of its country are on their way, ctx.step is ahead of it
  let noGL = false;                                        // no WebGL here: everything happens on the flat map
  const lab = ctx.series(LAST + 1), top = ctx.series(LAST + 1);                        // how visible the labels and the titles of each step are
  const see = (x, y, z, m = M) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * W) / 2, ((1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * H) / 2]; };
  const pt = (t, a) => { const [dx, dz] = aside(t, a); return see(t + dx, ground(t, a) * TALL, dz - a * S()); };

  // ---------------------------------------------------------------- the knife
  // Two slots, so that one slice can return while the next one comes out. A slice is one year, one age or one birth year thick.
  const knives = [{ lift: 'liftA', at: 'atA', kind: 'year' }, { lift: 'liftB', at: 'atB', kind: 'year' }]; let held = null;
  function cut(kind, at, delay = 0) {
    if (held && held.kind === kind && v.target(held.at) === at) return;
    if (held) { v.to({ [held.lift]: 0 }, { dur: 750, delay: 100, ease: 'linear' }); held = null; }
    if (!kind) return;
    held = v[knives[0].lift] <= v[knives[1].lift] ? knives[0] : knives[1]; held.kind = kind; v.set({ [held.at]: at, [held.lift]: 0 }).to({ [held.lift]: 1 }, { dur: 1700, delay, ease: 'linear' });
  }
  const main = () => (v[knives[0].lift] >= v[knives[1].lift] ? knives[0] : knives[1]);
  const place = k => v[k.at] - (k.kind === 'age' ? 0 : X0), slit = k => 7 * smooth(v[k.lift] * 4);
  /** how far a point of the land has moved aside for the open slit */
  function aside(t, a) {
    const k = main(), g = noGL ? 0 : slit(k) / 2; if (!g) return [0, 0]; const T = place(k) + 0.5, s = S(), n = Math.hypot(s, 1);
    if (k.kind === 'age') return [0, a > T ? -g : g]; const x = (k.kind === 'year' ? t : t - a) > T ? g : -g; return k.kind === 'year' ? [x, 0] : [(x * s) / n, x / n];
  }
  /** where the slices are shown: a chart in the upper part of the free area. In the last step, and wherever there is little room, its title stands above it, and on a low phone it then leaves half of the height to the land */
  const low = () => ctx.compact || b.h < 700, board = (head = v.head) => { const p = ctx.phone, c = low(), y0 = b.y + (p ? lerp(28, 62, head) : lerp(c ? 40 : 14, 64, head)); return { x0: b.x + (p ? 64 : 84), x1: b.r - (p ? 2 : 10), y0, y1: y0 + Math.min(b.h * (c ? 0.36 : lerp(0.37, 0.33, head)), p ? lerp(b.h, (b.h - 110) / 2, head) : b.h) }; };
  /** the matrix of a slice: first straight up out of the land, then turning to the reader until it lies flat in the board */
  function slab(k) {
    const l = v[k.lift], r = board(), m = new Float32Array(16), sx = (2 * (r.x1 - r.x0)) / W; m[15] = 1; m[14] = -0.95;
    if (k.kind === 'age') { m[0] = sx / (east - west); m[12] = (2 * r.x0) / W - 1 - m[0] * west; } else { m[8] = -sx / (AGES * S()); m[12] = (2 * r.x0) / W - 1; }
    m[5] = (2 * (r.y1 - r.y0)) / H / TALL; m[13] = 1 - (2 * r.y1) / H;
    const from = shift(M, 0, 100 * smooth(l / 0.55), 0), f = smooth((l - 0.3) / 0.7); return m.map((x, i) => lerp(from[i], x, f));
  }
  /** height of a slice at an age (or, for an age, at a time) */
  const along = (k, q) => { const T = place(k) + 0.5; return k.kind === 'age' ? ground(q, T) : k.kind === 'year' ? ground(T, q) : T + q < west || T + q > east ? NaN : ground(T + q, q); };

  // ---------------------------------------------------------------- WebGL: made when the chapter is on the screen, thrown away when it leaves
  let land = null, queued = false, lost = 0;
  const ramp = new Uint8Array(2048), hue = t => oklch(0.15 + 0.83 * t ** 1.45, 0.02 + 0.17 * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 1.2, 285);   // first row: the single hue of the flat map; second row: the colours of age
  for (let i = 0; i < 256; i++) { const a = clamp((i / 255) * AGES - 0.5, 0, 99.99), p = theme.ageRGB(a), q = theme.ageRGB(a + 1); ramp.set([...hue(i / 255), 255], i * 4); ramp.set([0, 1, 2].map(k => lerp(p[k], q[k], a % 1)).concat(255), 1024 + i * 4); }
  const rgb = c => parseColor(c).map(x => x / 255), colours = { night: rgb(DARK), ink: rgb(INK), water: [0.12, 0.15, 0.42], soil: [0.9, 0.4, 0.55] };
  function wake() {
    if (land || noGL) return;
    const c = h('canvas', { 'aria-hidden': 'true' }); ctx.canvas.before(c); land = makeLand(c, ramp); if (!land) { c.remove(); flatten(); return; }
    c.addEventListener('webglcontextlost', e => { e.preventDefault(); if (land?.canvas === c) { land = null; c.remove(); if (++lost > 3) flatten(); ctx.invalidate(); } });
  }
  function flatten() { noGL = true; pair.hidden = hint.hidden = true; what.el.querySelectorAll('.lab, legend').forEach(e => (e.textContent = 'Brightness shows')); ctx.steps[1].querySelector('p').after(h('p', {}, 'This browser cannot draw the land in three dimensions. You see it from above: the brighter, the higher.')); v.set(view(here)); }
  function paint() {
    queued = false; if (!land || !ctx.canvas.width) return;
    const c = land.canvas, w = ctx.canvas.width, k = ctx.canvas.height; if (c.width !== w || c.height !== k) { c.width = w; c.height = k; }
    land.load(0, A); if (B) land.load(1, B); land.clear();
    const e = rad(v.sun), R = [west, east], n = B || A, T = main(), g = slit(T), at = place(T), s = S(), d = Math.hypot(s, 1), pen = v.scan < 1 ? scan() : null;
    land.set({ ...colours, C: [A.t0, A.n, n.t0, n.n], D: [...A.lines, ...n.lines], W: B ? v.wave : -1e4, up: v.up, S: s, T: TALL * v.rise, rise: v.rise, wall: [0.7, 0.02, 6], sun: [SUN[0] * Math.cos(e), Math.sin(e), SUN[1] * Math.cos(e)], tint: v.tint, sea: v.sea, shore: v.shore, front: pen ? pen.front : 1e4, lead: pen ? pen.lead : 1e4 });
    if (!g) land.piece({ M }, R);
    else if (T.kind === 'age') { land.piece({ M: shift(M, 0, 0, g / 2), G: [0, at] }, R); land.piece({ M: shift(M, 0, 0, -g / 2), G: [at + 1, AGES] }, R); }
    else { const q = +(T.kind === 'born'), x = q ? (g * s) / d / 2 : g / 2, z = q ? g / d / 2 : 0; land.piece({ M: shift(M, -x, 0, -z), L: [-9e3, 0, at, q] }, R); land.piece({ M: shift(M, x, 0, z), L: [at + 1, q, 9e3, 0] }, R); }
    if (v.sea > 0) land.piece({ M, wet: 1 }, R);
    for (const k of knives) if (v[k.lift] > 0) { const t = place(k), q = +(k.kind === 'born'); land.piece({ M: slab(k), wall: [0.95, 0.12, 0.7], glass: 1, ...(k.kind === 'age' ? { G: [t, t + 1], pin: [2, t + 0.5, 0] } : { L: [t, q, t + 1, q], pin: [1, t + 0.5, q] }) }, R); }
  }

  // ---------------------------------------------------------------- views: which part of the land fills which part of the stage
  const nudge = { yaw: 0, pitch: 0 };                      // what the reader has added by dragging
  /** the camera that makes the years t0..t1 and ages a0..a1 fill the rectangle; foot: how much of the walls below counts */
  function fit({ yaw, pitch, persp = 1 / 480, t = [(next || goal).t0, (next || goal).t1], a = [0, AGES], foot = 1 }, [x0, y0, x1, y1]) {
    const s = S(), y = rad(clamp(yaw + nudge.yaw, -86, 86)), p = rad(clamp(pitch + nudge.pitch, 8, 90)), [X, Y, Z] = axes(y, p), c = [(t[0] + t[1]) / 2, TALL * 0.4, (-s * (a[0] + a[1])) / 2], q = [1e9, 1e9, -1e9, -1e9];
    const add = (x, h, z) => { const d = [x - c[0], h - c[1], z - c[2]], w = 1 - persp * dot3(d, Z), sx = dot3(d, X) / w, sy = -dot3(d, Y) / w; q[0] = Math.min(q[0], sx); q[1] = Math.min(q[1], sy); q[2] = Math.max(q[2], sx); q[3] = Math.max(q[3], sy); };
    for (let i = 0; i <= 12; i++) for (const [x, g] of [[lerp(...t, i / 12), a[0]], [lerp(...t, i / 12), a[1]], [t[0], lerp(...a, i / 12)], [t[1], lerp(...a, i / 12)]]) { const L = next || goal, h = L.at(clamp(x, L.t0, L.t1), g) * TALL; add(x, h, -g * s); add(x, h * (1 - foot), -g * s); }
    const k = Math.min((x1 - x0) / (q[2] - q[0]), (y1 - y0) / (q[3] - q[1]));
    return { yaw: y, pitch: p, persp, zoom: Math.log(k), wide: 0, tx: c[0], ty: c[1], tz: c[2], cx: (x0 + x1 - k * (q[0] + q[2])) / 2, cy: (y0 + y1 - k * (q[1] + q[3])) / 2 };
  }
  const sheet = () => (ctx.phone ? { x0: b.x + 26, x1: b.r - 4, y0: b.y + 52, y1: b.b - 62 } : { x0: b.x + 42, x1: b.r - 6, y0: b.y + 108, y1: b.b - 84 });   // the flat map
  const FRESH = { id: 'SWE', what: 'mx', sex: 'b', kind: 'age' }, play = { ...FRESH, at: { year: 1809, age: 20, born: ctx.you.get()?.born || 1894 }, turn: 38, tilt: 34 };
  function view(i) {
    const p = ctx.phone, c = ctx.compact, y = board(+(i === LAST)).y1 + (p ? 34 : 50), x0 = b.x + (p ? 0 : 10), x1 = b.r + (p ? 0 : 16), y1 = b.b - (p ? 14 : 18), whole = [b.x + (p ? 62 : 80), b.y + (c ? 54 : 40), b.r - (p ? 26 : 36), b.b - (p ? 16 : 26)];
    if (i <= 0 || noGL) {
      const L = next || goal, r = i <= 0 ? sheet() : { x0: board().x0, x1: b.r - (p ? 48 : 44), y0: i > 2 && i !== 6 ? y : b.y + (p ? 56 : 96), y1: b.b - (p ? 18 : 24) }, t0 = i <= 0 ? 0 : i === 6 ? 139 : L.t0, t1 = i <= 0 ? 274 : L.t1, s = S(), ky = (r.y1 - r.y0) / AGES / s, kx = (r.x1 - r.x0) / (t1 - t0);
      return { yaw: 0, pitch: Math.PI / 2, persp: 0, zoom: Math.log(ky), wide: Math.log(kx / ky), tx: (t0 + t1) / 2, ty: 0, tz: -50.5 * s, cx: (r.x0 + r.x1) / 2, cy: (r.y0 + r.y1) / 2 };
    }
    if (i <= 2) return fit({ yaw: c ? 54 : 57, pitch: c ? 38 : 34 }, whole);
    if (i === 3) return fit({ yaw: 54, pitch: 28, persp: 1 / 420, t: [0, 96], foot: 0.4 }, [x0, y, x1, y1]);
    if (i === 4) return fit({ yaw: 50, pitch: 32, persp: 1 / 420, t: [100, 216], foot: 0.4 }, [x0, y + (p ? 20 : 40), x1, y1]);
    if (i === 5) return fit({ yaw: 46, pitch: 34, persp: 1 / 420, t: [100, 250], foot: 0.4 }, [x0, y, x1, y1 + 40]);
    if (i === 6) return fit({ yaw: -37, pitch: 48, t: [139, (next || goal).t1], foot: 0.6 }, [b.x + (p ? 30 : 40), b.y + (p ? 56 : 90), b.r - (p ? 20 : 40), y1]);
    return fit({ yaw: play.turn, pitch: play.tilt, foot: 0.7 }, [x0 + 20, y, x1 - (p ? 20 : 50), y1]);
  }

  // ---------------------------------------------------------------- the scan: one column fills from the newborns up, then the next one, faster and faster; when the stage is full, time is squeezed
  /** n: columns so far, the last one filled up to the age `lead`; front: its right edge in years; k: width of a year (k1 in the finished map); say: the numbers beside the first column */
  function scan() {
    const r = sheet(), full = r.x1 - r.x0, t = v.scan, u = 1 - (1 - clamp((t - 0.36) / 0.64)) ** 1.6, n = t < 0.36 ? ease.inOut(clamp(t / 0.24)) : 1 + (273 * Math.expm1(7 * u)) / Math.expm1(7), front = clamp(Math.ceil(n - 1e-6), 1, 274);
    return { n, front, lead: (n - front + 1) * AGES, k: (full * -Math.expm1((-(ctx.phone ? 40 : 64) * Math.max(1, n)) / full)) / Math.max(1, n), k1: full / 274, say: 1 - clamp((t - 0.33) / 0.03) };
  }

  // ---------------------------------------------------------------- labels
  const z = () => (ctx.phone ? 13 : 15), quiet = o => ({ size: z(), color: theme.ink2, ...o });
  function sign(g, t, a, lines, dx, dy, o) { const [x, y] = pt(t, a); callout(g, { x, y, tx: x + dx, ty: y + dy, lines, color: INK, halo: DARK, size: z() + 1, ...o }); }
  /** the large word and the line under it that say what the picture is about */
  function title(g, x, y, big, small, o = {}) { const p = ctx.phone; text(g, big, x, y + (p ? 24 : 38), { size: p ? 28 : 46, weight: 800, face: 'display', color: INK, ...o }); [].concat(small).forEach((s, i) => text(g, s, x + (p ? 0 : 2), y + (p ? 42 : 62) + i * (z() + 5), quiet({ max: b.r - x }))); }

  function mapLabels(g) {
    const r = sheet(), s = scan(), p = ctx.phone, y = a => r.y1 - ((a + 0.5) / AGES) * (r.y1 - r.y0) + z() * 0.35, going = 1 - smooth((v.scan - 0.96) / 0.04), big = p ? 38 : 80;
    for (const a of [0, 20, 40, 60, 80, 100]) text(g, a === 100 && !p ? 'age 100' : a, r.x0 - 8, y(a), quiet({ align: 'right' }));
    if (p) text(g, 'age', r.x0 - 8, r.y0 - 8, quiet({ weight: 600, align: 'right' }));
    for (const q of [1751, 1800, 1850, 1900, 1950, 2000]) if (q - X0 < s.front) text(g, q, r.x0 + s.k * (q - X0), r.y1 + z() + 6, quiet({ align: q === 1751 ? 'left' : 'center' }));
    text(g, X0 + s.front - 1, clamp(r.x0 + s.k * s.front, r.x0 + big * 2.7, r.x1), r.y0 - (p ? 10 : 18), { size: big, weight: 800, face: 'display', color: INK, align: 'right', alpha: going });
    text(g, 'Sweden, 1751 to 2024', r.x0, r.y0 - (p ? 9 : 40), { size: p ? 15 : 20, weight: 700, color: INK, alpha: 1 - going }); if (!p) text(g, 'one square for every year and age, 27,674 in all', r.x0, r.y0 - 14, quiet({ size: 16, alpha: 1 - going }));
    // the scale of the brightness
    const w = Math.min(p ? 236 : 430, r.x1 - r.x0), x0 = Math.round(r.x1 - w), y0 = b.b - (p ? 24 : 28); for (let i = 0; i < w; i += 2) { g.fillStyle = `rgb(${hue(i / w)})`; g.fillRect(x0 + i, y0, 2, p ? 8 : 10); }
    for (const [u, s] of A.ticks.slice(p ? 1 : 0)) text(g, s, x0 + u * w, y0 + (p ? 21 : 26), quiet({ size: p ? 13 : 14, align: 'center' }));
    if (b.w < 290) text(g, 'death rate', b.x, y0 + 21, quiet({ size: 13 })); else text(g, 'death rate', x0 - 12, y0 + (p ? 8 : 10), quiet({ align: 'right' }));
    // the first column says its numbers
    if (s.say > 0) for (const a of [0, 10, 30, 50, 70, 90]) text(g, `age ${a}: ${fmt.num(100 * A.raw(1751, a).rate, a === 10 ? 1 : 0)} per 100`, r.x0 + s.k + 14, Math.max(y(a), a ? 0 : y(10) + z() + 3), { size: z() + 1, weight: 600, color: INK, alpha: s.say * clamp((s.lead - a) / 6) });
  }
  /** years along the foot of the near wall, ages along the foot of the side wall; the place of the cut is named in bold and pushes its neighbours away, and no name is written over another */
  function footLabels(g, k) {
    const right = v.yaw >= 0, side = right ? east : west, out = right ? 1 : -1, s = S(), long = east - west > 120, said = [];
    const name = (str, p, q, x, y, o) => {
      if (!(q[0] > b.x - 24 && q[0] < W - 40 && q[1] < H - 22 && q[1] > b.y)) return; o = quiet({ halo: DARK, haloWidth: 4, ...o }); g.font = font(o.size, o.weight); const w = g.measureText(str).width, x0 = x - w * { left: 0, center: 0.5, right: 1 }[o.align];
      if (!said.some(([a, c, d]) => x0 < c + 4 && x0 + w > a - 4 && Math.abs(y - d) < z() - 3)) { said.push([x0, x0 + w, y]); line(g, ...p, ...q, theme.ink3, 1.5); text(g, str, x, y, o); }
    };
    const year = (t, str, o) => { const [dx] = aside(t, 0), q = see(t + dx, 0, 5); name(str, see(t + dx, 0, 0), q, q[0], q[1] + z(), { align: 'center', ...o }); return q; };
    const age = (a, str, o) => { const [dx, dz] = aside(side, a), q = see(side + dx + 5 * out, 0, dz - a * s); name(str, see(side + dx, 0, dz - a * s), q, q[0] + 5 * out, q[1] + z() * 0.5, { align: right ? 'left' : 'right', ...o }); return q; };
    const bold = { color: INK, weight: 700, size: z() + 2 }, T = k && place(k) + 0.5, c = k && v[k.at], mark = !k ? null : k.kind === 'age' ? age(T, `age ${Math.round(c)}`, bold) : T >= west ? year(T, Math.round(c), bold) : null, near = q => mark && Math.hypot(q[0] - mark[0], q[1] - mark[1]) < 3 * z();
    const m = k || !ctx.you.get() ? null : ends(), under = q => m && q[0] + 5 < m[0] + 14 + 5.4 * z() && q[0] + 48 > m[0] + 6 && q[1] + z() * 0.5 > m[1] - 10 - z() && q[1] - z() * 0.5 < m[1] - 2; // the reader's year of birth stands there
    for (let y = 1750; y <= 2020; y += (long ? 50 : 10) * (here === LAST && (ctx.compact || !long) ? 2 : 1)) { const t = y - X0; if (t > west - 3 && t < east && !near(see(t + aside(t, 0)[0], 0, 5))) year(t, y); }
    for (const a of [60, 40, 80, 20, 100, 0]) if (!(a === 0 && !right) && !near(see(side + 5 * out, 0, -a * s)) && !under(see(side + 5 * out, 0, -a * s))) age(a, a === 60 ? 'age 60' : a);
  }
  /** the names of the levels, the highest first; on a small stage every other one gives way */
  const levels = at => { let last = -99; return [...goal.ticks].reverse().map(([u, s]) => [at(u), s]).filter(([q]) => q && q[1] - last >= 11 && ((last = q[1]), true)); };
  /** what the lines on the walls mean, written up the corner that stands farthest out */
  function levelLabels(g) { if (noGL) return; const right = v.yaw >= 0, t = right ? west : east; const rim = ground(clamp(t, west + 0.01, east - 0.01), 0.5); for (const [[x, y], s] of levels(u => u < rim && see(t, u * TALL, 0))) text(g, s, x + (right ? -9 : 9), y + 5, quiet({ size: Math.max(13, z() - 1), align: right ? 'right' : 'left', halo: DARK, haloWidth: 4 })); }

  // ---------------------------------------------------------------- around a slice: axes, comparison and remarks
  /** mean height at each age over some years: what was usual */
  const usual = (t, ...spans) => Float32Array.from({ length: AGES }, (_, a) => { let s = 0, n = 0; for (const [y0, y1] of spans) for (let y = y0; y <= y1; y++) { s += rateAt(t.y[(y - t.first) * AGES + a]); n++; } return hOf(s / n); });
  /** two threads from the ends of the slit to the foot of the slice */
  function threads(g, k) {
    const T = place(k) + 0.5, m = slab(k), q = +(k.kind === 'born'), ends = k.kind === 'age' ? [[west, T], [east, T]] : [0, AGES].map(a => { const t = clamp(T + q * a, west, east); return [t, q ? clamp(t - T, 0, AGES) : a]; });
    for (const [t, a] of ends) line(g, ...see(t, 0, -a * S(), m), ...see(t, ground(t, a) * TALL, -a * S()), theme.ink3, 1.2, [2, 4]);
  }
  function boardLabels(g, k, { ghost, usually, big, small, brief = [], at = 22, mark, meet, spike }) {
    threads(g, k); footLabels(g, k);
    const r = board(), byAge = k.kind !== 'age', long = east - west > 120, y = u => r.y1 - u * (r.y1 - r.y0), x = byAge ? a => lerp(r.x0, r.x1, a / AGES) : t => lerp(r.x0, r.x1, (t - west) / (east - west)), print = { size: z() + 1, weight: 600, color: DARK }, foot = o => quiet({ align: 'center', halo: DARK, haloWidth: 4, ...o }); // the threads run behind the names under the slice
    for (const [u] of goal.ticks) line(g, r.x0 - 5, y(u), r.x0, y(u), theme.ink3, 1.5); for (const [[x, q], s] of levels(u => [r.x0 - 9, y(u)])) text(g, s, x, q + 5, quiet({ size: Math.max(13, z() - 1), align: 'right' }));
    if (byAge) { ageStrip(g, r.x0, r.x1, r.y1, theme, { height: 5 }); for (let a = 0; a <= 100; a += 20) if (a !== 20 || b.w > 290) text(g, a ? a : 'age 0', a ? x(a + 0.5) : r.x0, r.y1 + z() + 8, foot({ align: a ? 'center' : 'left' })); }
    else for (let q = 1750; q <= 2020; q += long ? 50 : 10) if (q - X0 >= west) text(g, q, x(q - X0), r.y1 + z() + 3, foot());
    if (ghost) { const p = a => [x(a + 0.5), y(ghost[a])]; curve(g, AGES, p, DARK, 4.5, { dash: [7, 6], alpha: 0.5, cap: 'butt' }); curve(g, AGES, p, INK, 2, { dash: [7, 6], cap: 'butt' }); }
    if (usually) { const [a, s, dy] = usually; text(g, s, x(a), y(ghost[a]) + dy, print); }
    if (meet) text(g, meet, r.x1 - 8, y(ghost[76]) + Math.min(34, (r.y1 - r.y0) / 4), { ...print, color: INK, align: 'right' });
    if (spike && !ctx.phone) text(g, spike[1], x(spike[0]) - 8, y(along(k, spike[0] + 0.5)) + 16, quiet({ color: INK, weight: 600, align: 'right' }));
    if (mark) { const [a, s, long] = mark, y0 = y(ghost[a]), y1 = y(along(k, a + 0.5)); line(g, x(a + 0.5), y0 - 3, x(a + 0.5), y1 + 2, DARK, 2); text(g, ctx.phone ? s : long, x(a + 0.5) - 1, y1 - 7, { ...print, weight: 700, color: INK }); }
    if (!low() && here !== LAST) title(g, x(at), r.y0, big, small);
    else { const x0 = ctx.phone ? b.x : r.x0, y0 = b.y + (ctx.phone ? 14 : 22), w = text(g, big, x0, y0, { size: ctx.phone ? 24 : low() ? 32 : 40, weight: 800, face: 'display', color: INK }) + (ctx.phone ? 9 : 16); const o = quiet({ size: z() + (ctx.phone ? 0 : 2) }), room = b.r + (ctx.phone ? 14 : 4) - x0 - w; g.save(); g.font = `500 ${o.size}px "Familjen Grotesk"`; const s = [small, ...brief], t = s.find(s => g.measureText(s).width <= room) || s.at(-1); g.restore(); text(g, t, x0 + w, y0, { ...o, max: room }); }
    return { x, y, r };
  }

  const swe = A, G = { 1773: usual(swe, [1766, 1770], [1775, 1779]), 1918: usual(swe, [1913, 1917], [1921, 1925]) };
  /** 1918 against the years around it, for the ages a0 to a1 */
  const extra = (sex, a0, a1) => { const c = places.SWE, m = years => { let d = 0, e = 0; for (const y of years) { const M = c.mx(y, sex), P = c.pop(y, sex); for (let a = Math.max(0, a0); a <= Math.min(100, a1); a++) { d += M[a] * P[a]; e += P[a]; } } return d / e; }; return m([1918]) / m([1913, 1914, 1915, 1916, 1917, 1921, 1922, 1923, 1924, 1925]); };
  const times = q => (q >= 1.5 ? `${fmt.num(q, 1)} times the usual risk` : q >= 1.045 ? `${fmt.num(100 * (q - 1), 0)}% more than usual` : 'no more than usual');
  let women = null;                                        // the women born in France in 1894, for comparison with the men
  const born = (c, y, sex) => Float32Array.from({ length: AGES }, (_, a) => hOf(Math.sqrt(c.mx(y + a, sex)[a] * c.mx(y + a + 1, sex)[a])));
  const WHO = { b: '', f: 'women in ', m: 'men in ' }, meaning = t => (t.what === 'mx' ? 'risk of dying' : 'share of the population');
  const shows = s => (noGL ? 'brightness: ' : 'height: ') + s;
  const corner = (g, big, small) => title(g, b.x + (ctx.phone ? 0 : 6), b.y - (ctx.phone ? 6 : 0), big, small);
  /** the reader's birth cohort walks across the land */
  const ends = () => { const T = ctx.you.get().born - X0 + 0.5, n = Math.min(100, Math.floor(east - T)); return n - Math.max(0, Math.ceil(west - T)) < 2 ? null : pt(T + n, n); };
  function mine(g) {
    const me = ctx.you.get(); if (!me) return; const T = me.born - X0 + 0.5, a0 = Math.max(0, Math.ceil(west - T)), n = Math.min(100, Math.floor(east - T)) - a0; if (n < 2) return;
    const p = i => pt(T + a0 + i, a0 + i); curve(g, n + 1, p, DARK, 6, { alpha: 0.6 }); curve(g, n + 1, p, theme.you, 3); const q = p(n), o = { size: z() + 1, weight: 700, color: theme.you, halo: DARK }; dot(g, ...q, 5, theme.you, DARK);
    if (noGL) { const [x, y] = p(0); text(g, `born ${me.born}`, x - 9, y - 11, { ...o, align: 'right' }); } else { const s = `born ${me.born}`; g.font = font(z() + 1, 700); const out = q[0] + 10 + g.measureText(s).width > b.r + 6; text(g, s, q[0] + (out ? 5 : 10), q[1] - (out ? 13 : 6), out ? { ...o, align: 'right' } : o); } // on the flat map the line ends at the edge, and so do the oldest on the land
  }
  const colour = () => (ctx.phone || noGL ? [] : ['colour: age']);
  /** the titles come first, so that nobody sees a landscape rise without knowing what its height means */
  const titles = { 1: g => corner(g, 'Sweden', [shows('risk of dying'), ...colour()]), 2: g => corner(g, `1 in ${fmt.int(+(1 / rateAt(v.sea)).toPrecision(2))}`, ctx.compact || ctx.H < 600 ? 'water level, risk per year' : 'the water level, as a yearly risk of dying'),
    6: g => corner(g, 'France', [shows(ctx.phone ? 'people, share of all' : 'people of each age, as a share of the population'), ...colour()]) };
  const drawn = [
    mapLabels,
    g => { const p = ctx.phone; footLabels(g); levelLabels(g); mine(g); sign(g, 36, 0.5, 'newborns', p ? 24 : 40, p ? -24 : -44); sign(g, 264, 9, ['the valley,', 'around age 10'], p ? Math.max(-96, 96 - pt(264, 9)[0]) : -190, p ? (noGL ? -40 : 0) : 12, { align: 'right' }); if (!p) sign(g, 118, 88, 'the slope up to old age', 60, -58); },
    g => { const p = ctx.phone; footLabels(g); mine(g); g.globalAlpha *= clamp((v.sea / hOf(0.01) - 0.9) * 10); sign(g, 4.5, 29, ['ashore at 29', 'in the 1750s'], p ? 10 : 30, ctx.compact || ctx.H < 700 ? -22 : -46, { align: 'left' }); sign(g, 271, 67, ['ashore at 67', 'in the 2020s'], p ? -26 : -46, p ? -46 : -86, { align: 'right' }); },
    g => boardLabels(g, main(), { ghost: G[1773], usually: [34, 'the years around it', 22], big: '1773', small: 'Sweden: risk of dying by age', mark: [9, 'almost 4 times', 'almost 4 times at 5 to 14'] }),
    g => boardLabels(g, main(), { ghost: G[1918], usually: [30, 'the years around it', 22], big: '1918', small: 'Sweden: risk of dying by age', mark: [27, '3.4 times', '3.4 times at 25 to 29'], meet: ctx.phone ? 'the same' : 'from 75 on, the same' }),
    g => boardLabels(g, main(), { ghost: (women ||= born(places.FRA, 1894, 'f')), usually: [30, 'women born in 1894', 22], big: 'Born 1894', small: ctx.W < 380 ? 'men in France, by age' : 'men in France: risk of dying by age', at: 27, spike: [20, '1914 to 1918'] }),
    g => { const p = ctx.phone; footLabels(g); levelLabels(g); for (const [y, s] of [[1937, '21 in 1937'], [1977, '61 in 1977'], [2006, '90 in 2006']]) if (!p || y !== 1977) sign(g, y - X0 + 0.5, y - 1916 + 0.5, s, (p ? 30 : 60) * (noGL && y > 2000 ? -1 : 1), p ? -14 : -22); }, // on the flat map the ages stand to the right of the last sign
    g => {
      if (!held) return; const c = Math.round(v.target(held.at)), t = goal, p = ctx.phone, un = !places[t.id].hmdTo;
      const { x, y, r } = boardLabels(g, held, { big: held.kind === 'age' ? `Age ${c}` : held.kind === 'year' ? c : `Born ${c}`, small: `${WHO[t.sex]}${t.name}: ${meaning(t)}, by ${held.kind === 'age' ? 'year' : 'age'}${un ? ' (UN estimate)' : ''}`, brief: [`${WHO[t.sex]}${t.name}, by ${held.kind === 'age' ? 'year' : 'age'}${un ? ' (UN)' : ''}`, WHO[t.sex] + t.name] });
      if (!task()) { if (!noGL) mine(g); return; } if (B || next) return; solved ||= v[held.at] >= 74.5;
      // the wall of 1918 in the slice says how high it is, and the line under the title gives the answer once the wall is gone
      const x0 = x(1918 - X0 + 0.5), y0 = y(along(held, 1918 - X0 + 0.5)), under = b.y + (p ? 33 : 48) + (solved ? 2 * 1.25 * (z() + 1) : 0); if (y0 - 21 - z() > under) { line(g, x0, y0 - 4, x0, y0 - 16, INK, 1.5); text(g, `1918: ${times(extra(t.sex, c - 2, c + 2))}`, x0 + (p ? 6 : 0), y0 - 21, { size: z() + 1, weight: 700, color: INK, halo: DARK, align: p ? 'center' : 'left' }); }
      if (solved) { const s = `At 25 to 34 the influenza trebled the risk, at 65 to 69 it added ${fmt.num(100 * (extra('b', 65, 69) - 1), 0)}%, from 75 on nothing.`; block(g, s, p ? b.x : r.x0, b.y + (p ? 33 : 48), { size: z() + (p ? 0 : 1), leading: 1.25, width: b.r - (p ? b.x : r.x0), weight: 600, color: theme.accent }); }
    },
  ];

  // ---------------------------------------------------------------- the pointer: a ray to the first ground it meets, and turning the land
  function under(x, y) {
    if (noGL) { const [t, a] = [(x - see(0, 0, 0)[0]) / (see(1, 0, 0)[0] - see(0, 0, 0)[0]), (see(0, 0, 0)[1] - y) / (see(0, 0, 0)[1] - see(0, 0, -S())[1])]; if (here) return t >= west && t < east && a >= 0 && a < AGES ? [t, a] : null; }
    if (here < 1) { const r = sheet(), t = (x - r.x0) / scan().k, a = ((r.y1 - y) / (r.y1 - r.y0)) * AGES; return t >= 0 && t < Math.floor(scan().n + 1e-6) && a >= 0 && a < AGES ? [t, a] : null; }
    const [X, Y, Z] = axes(v.yaw, v.pitch), k = Math.exp(v.zoom), sx = (x - v.cx) / k, sy = (v.cy - y) / k, s = S(), at = q => { const w = 1 - v.persp * q; return [v.tx, v.ty, v.tz].map((c, i) => c + (X[i] * sx + Y[i] * sy) * w + Z[i] * q); };
    const p = at(0), d = at(1).map((q, i) => q - p[i]), top = (TALL - p[1]) / d[1], end = -p[1] / d[1], n = Math.ceil(Math.abs(top - end) * 2);   // from the top of the world down to its floor
    for (let i = 0; i <= n; i++) { const q = lerp(top, end, i / n), t = p[0] + d[0] * q, a = -(p[2] + d[2] * q) / s; if (t >= west && t < east && a >= 0 && a < AGES && p[1] + d[1] * q <= ground(t, a) * TALL) return [t, a]; }
    return null;
  }
  let spot = null;
  function read(p) {
    spot = (v.up === 1 || v.up === 0) && !next && v.rise === 1 ? under(p.x, p.y) : null; if (!spot || B) { spot = null; ctx.tip.hide(); return; }
    const y = X0 + Math.floor(spot[0]), a = Math.min(100, Math.floor(spot[1])), r = A.raw(y, a);
    ctx.tip.show(p.x, p.y, `<b>${y}, ${a === 100 ? '100 or older' : 'age ' + a}</b><br>${A.what === 'pop' ? `${fmt.big(r.people)} people, ${fmt.pct(r.share, 1)} of all` : r.rate > 0 ? `1 death per ${fmt.num(1 / r.rate, 1 / r.rate < 10 ? 1 : 0)} people` : 'no deaths'}`);
  }
  const twist = (dx, dy) => { if (here === LAST) { play.turn = clamp(play.turn - dx * 0.35, -80, 80); play.tilt = clamp(play.tilt + dy * 0.25, 12, 90); turn.set(Math.round(play.turn)); tilt.set(Math.round(play.tilt)); } else { nudge.yaw -= dx * 0.35; nudge.pitch += dy * 0.25; } rest(view(here), { dur: 140, ease: 'out' }); hint.hidden = true; };
  ctx.onPointer({
    // fingers turn the land sideways only and never take the scroll away, so this must not become a drag for the kit
    move(p) { if (p.touch && ctx.pointer.down) { if (here > 0 && !noGL) twist(p.dx, 0); return; } ctx.cursor(!noGL && here > 0 && p.x > b.x - 20 ? 'grab' : ''); read(p); },
    leave() { spot = null; ctx.tip.hide(); }, tap: read,
    grab(p) { if (p.touch || noGL || here < 1 || p.x < b.x - 20) return false; ctx.cursor('grabbing'); spot = null; ctx.tip.hide(); return true; },
    drag(p) { twist(p.dx, p.dy); }, drop() { ctx.cursor('grab'); },
  });
  const hint = ctx.add('div', { class: 'hint', hidden: true }, 'drag to turn the land');

  // ---------------------------------------------------------------- the reader's controls
  const box = ctx.controls(), again = () => { if (here !== LAST) return; bounds(); return show(surfaceOf(LAST), { dur: 1400 }, 1600); };
  const span = () => { const c = places[play.id], y0 = c.years ? c.years[0] : 1950, y1 = c.hmdTo || data.EST; return play.kind === 'age' ? [0, 100] : play.kind === 'year' ? [y0, y1] : [y0 - 80, y1 - 5]; };
  function bounds() { const [lo, hi] = span(), k = play.kind; play.at[k] = clamp(play.at[k], lo, hi); where.bounds(lo, hi); where.set(play.at[k]); where.el.querySelector('label span').textContent = { age: 'Age', year: 'Year', born: 'Year of birth' }[k]; if (held?.kind === k) rest({ [held.at]: play.at[k] }, { dur: 200, ease: 'out' }); }
  const task = () => goal.id === 'SWE' && goal.what === 'mx' && held?.kind === 'age'; let solved = false;
  const along3 = ui.choice(box, { label: 'Cut along', options: [['age', 'an age'], ['year', 'a year'], ['born', 'a birth year']], value: play.kind, on: x => { play.kind = x; bounds(); cut(x, play.at[x]); } });
  const where = ui.range(box, { label: 'Age', min: 0, max: 100, step: 1, value: play.at.age, on: x => { play.at[play.kind] = x; if (held) rest({ [held.at]: x }, { dur: 200, ease: 'out' }); } });
  const what = ui.choice(box, { label: 'Height shows', options: [['mx', 'risk of dying'], ['pop', 'people']], value: play.what, on: x => { play.what = x; return again(); } });
  const who = ui.choice(box, { label: 'Of', options: [['b', 'everyone'], ['f', 'women'], ['m', 'men']], value: play.sex, on: x => { play.sex = x; return again(); } });
  const land0 = ui.country(box, { label: 'Country', value: play.id, about: 'deaths', on: async (id, mine) => { await get(id); if (!mine()) return; play.id = id; return again(); } });
  const pair = box.appendChild(h('div', { class: 'pair' })), aim = () => rest(view(here), { dur: 200, ease: 'out' });
  const turn = ui.range(pair, { label: 'Turn', min: -80, max: 80, step: 1, value: play.turn, format: x => fmt.num(x, 0) + '°', on: x => { play.turn = x; aim(); } });
  const tilt = ui.range(pair, { label: 'Tilt', min: 12, max: 90, step: 1, value: play.tilt, format: x => (x >= 90 ? 'from above' : x + '°'), on: x => { play.tilt = x; aim(); } });
  ui.button(ui.row(box), { label: 'Back to Sweden', kind: 'quiet', icon: 'again', on: () => { Object.assign(play, FRESH, { turn: 38, tilt: 34 }); play.at.age = 20; solved = false; along3.set('age'); what.set('mx'); who.set('b'); land0.set('SWE'); turn.set(38); tilt.set(34); again(); cut('age', 20); } });

  // ---------------------------------------------------------------- without WebGL: the flat map, with the shore, the cut and the slice drawn on it
  const picture = t => (t.map ||= (() => { const c = h('canvas', { width: t.n, height: AGES }), k = c.getContext('2d'), im = k.createImageData(t.n, AGES); for (let i = 0; i < t.n; i++) for (let a = 0; a < AGES; a++) im.data.set([...hue(t.y[i * AGES + a]), 255], ((100 - a) * t.n + i) * 4); k.putImageData(im, 0, 0); return c; })());
  function flat(g) {
    const s = S(), pen = v.scan < 1 ? scan() : null, put = (t, t0, t1, a1 = AGES) => { t0 = Math.max(t0, t.t0); t1 = Math.min(t1, t.t1); if (t1 <= t0) return; const [x0, y0] = see(t0, 0, 0), [x1, y1] = see(t1, 0, -a1 * s); g.drawImage(picture(t), t0 - t.t0, AGES - a1, t1 - t0, a1, x0, y1, x1 - x0, y0 - y1); };
    g.save(); g.globalAlpha = v.rise; g.imageSmoothingEnabled = false;
    if (pen) { put(A, 0, pen.front - 1); put(A, pen.front - 1, pen.front, Math.max(0.01, pen.lead)); } else { put(A, Math.max(west, B ? v.wave : west), east); if (B) put(B, west, Math.min(east, v.wave)); }
    g.restore();
    if (v.shore > 0) curve(g, Math.floor(east - west), i => { let a = 100; while (a > 0 && ground(west + i + 0.5, a) > v.sea) a--; return see(west + i + 0.5, 0, -a * s); }, INK, 2, { alpha: v.shore });
    for (const k of knives) if (v[k.lift] > 0) {
      const T = place(k) + 0.5, r = board(), age = k.kind === 'age', n = age ? Math.ceil(east - west) : AGES, on = clamp(v[k.lift] * 2), up = smooth(v[k.lift]);
      g.save(); g.globalAlpha *= on; line(g, ...(age ? see(west, 0, -T * s) : see(T, 0, 0)), ...(age ? see(east, 0, -T * s) : k.kind === 'year' ? see(T, 0, -AGES * s) : see(Math.min(east, T + AGES), 0, -Math.min(AGES, east - T) * s)), INK, 2.5);
      area(g, n, i => [lerp(r.x0, r.x1, (i + 0.5) / n), r.y1 - (r.y1 - r.y0) * up * along(k, age ? west + i + 0.5 : i + 0.5)], r.y1, age ? theme.age(T) : ageGradient(g, theme, r.x0, r.x1, 1, true)); g.restore();
    }
  }

  // ---------------------------------------------------------------- the steps
  const FIRST = ctx.canvas.getAttribute('aria-label'), REST = [0, 2500, 700, 2500, 3000, 3200, 2000, 1500], TOP = [0, 600, 200, 0, 0, 0, 1000, 0];
  const surfaceOf = i => (i < 5 ? ['SWE', 'mx', 'b'] : i === 5 ? ['FRA', 'mx', 'm'] : i === 6 ? ['FRA', 'pop', 'b'] : [play.id, play.what, play.sex]);
  const SAYS = ['', 'The map of Swedish death rates as a landscape: time runs towards the reader, age to the back, height is the risk of dying. Newborns are a cliff, age 10 a valley, old age a long slope. The land sinks from 1751 to 2024.', 'The same landscape flooded up to a risk of 1 in 100 a year. The shore lies at age 29 in the 1750s and at 67 in the 2020s.',
    'The slice of 1773, taken out of the Swedish landscape: a curve of risk by age that lies above the years around it at every age, most at 5 to 14.', 'The slice of 1918: risk higher than in the years around it between 1 and 74, most at 25 to 29, the same from 75 on.', 'A diagonal slice from the landscape of French men: the risk of dying of the men born in 1894, with a steep rise at 20 to 24. A dashed line shows the women born in the same year.',
    'A landscape of the French population since 1890, height is people. A furrow runs diagonally from the births of 1916 to age 90 in 2006.', 'A landscape of death rates or people for a country of your choice, and the slice you cut out of it.'];
  ctx.numbers(() => {
    const t = next || goal, unit = t.what === 'mx' ? 'deaths per 1,000 people a year' : 'people', of = (y, a) => { const q = t.raw(y, a); return t.what === 'mx' ? fmt.num(1000 * q.rate, 1000 * q.rate < 10 ? 2 : 0) : fmt.int(q.people); }, name = `${WHO[t.sex]}${t.name}`, est = places[t.id].hmdTo ? '' : ', UN estimates';
    const years = held?.kind === 'year' ? [Math.round(v.target(held.at))] : [], every = [1751, 1773, 1800, 1850, 1900, 1918, 1950, 1975, 2000, 2023].filter(y => y >= t.first && y <= t.last), ages = [0, 1, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90];
    if (held?.kind === 'age') { const a = Math.round(v.target(held.at)), ys = Array.from({ length: t.n }, (_, i) => t.first + i).filter(y => y % 10 === 0 || (y >= 1910 && y < 1922) || y === t.last); return { caption: `${name}, age ${a}: ${unit}${est}`, head: ['Year', unit], rows: ys.map(y => [y, of(y, a)]) }; }
    if (held?.kind === 'born') { const y = Math.round(v.target(held.at)); return { caption: `${name}, born ${y}: ${unit} at each age${est}`, head: ['Age', 'Year', unit], rows: ages.filter(a => y + a >= t.first && y + a <= t.last).map(a => [a, y + a, of(y + a, a)]) }; }
    const ys = [...new Set([...years, ...every])]; return { caption: `${name}: ${unit}, by age and year${est}`, head: ['Age', ...ys], rows: ages.map(a => [a, ...ys.map(y => of(y, a))]) };
  });
  get('FRA').catch(() => {});                              // a large file; if it does not come now, the steps that need it ask again

  /** A step takes the stage when the figures of its country are there. Until then the picture of the step before stays, with its own words; whoever comes straight to France waits in Sweden. */
  let wish = 0, note = null;
  function come(i) {
    const t = ++wish, [id] = surfaceOf(i), retry = () => t === wish && come(i); note?.remove(); if (places[id]) return enter(i); if (here < 0) enter(4);
    get(id).then(() => t === wish && enter(i), () => {
      if (t !== wish) return; addEventListener('online', retry, { once: true });
      ctx.steps[i].firstElementChild.append((note = h('div', { class: 'controls' }, h('p', { class: 'missed', role: 'status' }, 'The figures of France did not arrive.'), h('button', { type: 'button', class: 'btn quiet', onclick: retry }, 'Try again'))));
    });
  }
  function enter(i) {
    const prev = here, up = +(i > 0 && !noGL), first = prev === 0 && i === 1, late = first ? (v.scan < 1 ? 450 : 150) : 0, other = surfaceOf(i)[1] !== goal.what && prev >= 0 ? 900 : 0; here = i; nudge.yaw = nudge.pitch = 0;
    if (i === 0 && prev < 0) v.set({ scan: 0 }).to({ scan: 1 }, { dur: 10500, ease: 'linear' }); else rest({ scan: 1 }, { dur: 450 });
    ctx.describe(SAYS[i] || FIRST); if (i > 2 && i < LAST) ahead(...surfaceOf(i + 1)).catch(() => {});
    show(surfaceOf(i), { dur: prev < 0 ? 0 : other ? 2300 : first ? 2000 : 1700, delay: late }, prev < 0 ? 0 : 2200); rest({ head: +(i === LAST) }, { dur: 700 });
    rest({ up }, { dur: up ? 2400 : 1100, delay: late * 1.5 }); rest({ tint: up, sun: up ? 30 : 7 }, { dur: up ? 2100 : 900, delay: late * 1.5 });
    rest({ sea: i === 2 ? hOf(0.01) : -0.02, shore: +(i === 2) }, { dur: i === 2 ? 2600 : 900 }); rest({ crop: i === 6 ? 139 : 0, runs: +(i > 2 && i < 6) }, { dur: 1400 });
    if (i === 3) cut('year', 1773, 900 + other); else if (i === 4) cut('year', 1918, 1300 + other); else if (i === 5) cut('born', 1894, 1600 + other); else if (i === LAST) { bounds(); cut(play.kind, play.at[play.kind], 700 + other); } else cut(null);
    lab.to(Array.from({ length: LAST + 1 }, (_, k) => +(k === i)), { dur: 260, stagger: k => (k === i && prev >= 0 ? REST[i] + other : 0) }); top.to(Array.from({ length: LAST + 1 }, (_, k) => +(k === i)), { dur: 260, stagger: k => (k === i && prev >= 0 ? (i === 6 ? other : TOP[i]) : 0) }); hint.hidden = i !== 1 || noGL; ctx._fillNumbers?.();
  }

  return {
    *resize() {
      ({ W, H, box: b } = ctx); for (const t of [A, B, goal, next]) if (t && !lands[[t.id, t.what, t.sex, S()]]) lands[[t.id, t.what, t.sex, S()]] = yield* relief(places[t.id], t.id, t.what, t.sex, S()); [A, B, goal, next] = [A, B, goal, next].map(t => t && make(t.id, t.what, t.sex));          // the land is deeper in the narrow layout
      v.set(view(here)); ctx.place(hint, { left: b.x + 6, bottom: ctx.compact ? 6 : 26 });
    },
    leave() { land?.free(); land = null; },
    you(p) { if (p) play.at.born = p.born; if (here === LAST) bounds(); },
    step: come,
    frame() {
      const g = ctx.g; g.clearRect(0, 0, W, H);
      if (next && v.rise <= 0.001) { was = [west, east]; A = goal = next; B = next = null; v.to({ rise: 1 }, { dur: 1500 }); }
      if (B && v.wave >= v.target('wave')) { A = B; B = null; } [west, east] = edges();
      const c = {}; for (const k of ['yaw', 'pitch', 'persp', 'zoom', 'wide', 'tx', 'ty', 'tz', 'cx', 'cy']) c[k] = v[k];
      if (v.scan < 1) { const s = scan(); c.wide += Math.log(s.k / s.k1); c.cx += (s.k - s.k1) * 137; }
      M = matrix(c, W, H); wake();
      // the tests step through many frames in one go, and only the last of them can be seen: the land is drawn once per task
      if (land) { if (!queued) { queued = true; queueMicrotask(paint); } } else flat(g);
      // where the picture is lower than the window, the land that runs out of it below fades away instead of ending in a straight cut
      if (land && v.runs > 0 && beside() && H < innerHeight - 4) { const f = g.createLinearGradient(0, H - 90, 0, H), n = parseColor(DARK).slice(0, 3); f.addColorStop(0, `rgba(${n},0)`); f.addColorStop(1, `rgb(${n})`); g.save(); g.globalAlpha = v.runs; g.fillStyle = f; g.fillRect(0, H - 90, W, 90); g.restore(); }
      for (let i = 0; i <= LAST; i++) if (lab.v[i] > 0.004) { g.save(); g.globalAlpha = lab.v[i]; drawn[i](g); g.restore(); }
      for (const i in titles) if (top.v[i] > 0.004) { g.save(); g.globalAlpha = top.v[i]; titles[i](g); g.restore(); }
      if (spot) { const [x, y] = here ? pt(...spot) : [ctx.pointer.x, ctx.pointer.y]; dot(g, x, y, 5, INK, DARK); }
      return false;
    },
  };
}
