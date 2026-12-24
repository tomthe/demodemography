// Small maths used everywhere: interpolation, easing, scales, colour, number formatting.

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const unlerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
export const remap = (v, a, b, c, d) => lerp(c, d, clamp(unlerp(a, b, v)));
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const sum = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
export const range = (a, b, step = 1) => { const r = []; for (let v = a; step > 0 ? v < b - 1e-9 : v > b + 1e-9; v += step) r.push(+v.toFixed(10)); return r; };

let slice = -1e9; const FROZEN = typeof location !== 'undefined' && new URLSearchParams(location.search).has('test');   // tests step the clock themselves and want everything at once
/** `await pause()` between two pieces of a long calculation: after every 12 ms of work the browser gets a turn to paint and to answer. */
export async function pause() { if (FROZEN || performance.now() - slice < 12) return; await (globalThis.scheduler?.yield ? scheduler.yield() : new Promise(r => setTimeout(r))); slice = performance.now(); }

/** A long calculation written as a generator that yields between its pieces: `atOnce(calc())` runs it in one go, `await slowly(calc())` lets the page breathe in between. */
export const atOnce = it => { for (;;) { const s = it.next(); if (s.done) return s.value; } };
export const slowly = async it => { for (;;) { await pause(); const s = it.next(); if (s.done) return s.value; } };

export const ease = {
  linear: t => t,
  in: t => t * t * t,
  out: t => 1 - (1 - t) ** 3,
  inOut: t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outExpo: t => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
  inOutQuint: t => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2),
  outBack: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  gravity: t => t * t,
  bounce: t => { const n = 7.5625, d = 2.75; return t < 1 / d ? n * t * t : t < 2 / d ? n * (t -= 1.5 / d) * t + 0.75 : t < 2.5 / d ? n * (t -= 2.25 / d) * t + 0.9375 : n * (t -= 2.625 / d) * t + 0.984375; },
};

/** Exponential approach: moves `v` toward `target`, framerate independent. tau = time constant in ms. */
export const follow = (v, target, dt, tau = 120) => target + (v - target) * Math.exp(-dt / tau);

// ---------------------------------------------------------------- scales

function niceStep(span, n) {
  const raw = span / Math.max(1, n), p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
}

/** Linear scale: s(v) -> pixels, s.invert(px), s.ticks(n). */
export function linear([d0, d1], [r0, r1]) {
  const s = v => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
  s.invert = p => d0 + ((p - r0) / (r1 - r0)) * (d1 - d0);
  s.ticks = (n = 5) => { const lo = Math.min(d0, d1), hi = Math.max(d0, d1), st = niceStep(hi - lo, n), out = []; for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + st * 1e-9; v += st) out.push(+v.toPrecision(12)); return out; };
  s.domain = [d0, d1]; s.range = [r0, r1];
  return s;
}

/** Base-10 logarithmic scale; values <= 0 are clamped to the lower end of the domain. */
export function log([d0, d1], [r0, r1]) {
  const a = Math.log(d0), b = Math.log(d1);
  const s = v => r0 + ((Math.log(Math.max(v, Math.min(d0, d1) * 1e-3)) - a) / (b - a)) * (r1 - r0);
  s.invert = p => Math.exp(a + ((p - r0) / (r1 - r0)) * (b - a));
  s.ticks = () => { const out = []; for (let e = Math.ceil(Math.log10(Math.min(d0, d1)) - 1e-9); 10 ** e <= Math.max(d0, d1) * 1.0001; e++) out.push(+(10 ** e).toPrecision(6)); return out; };
  s.domain = [d0, d1]; s.range = [r0, r1];
  return s;
}

/** Morph between two scales: k = 0 gives a, k = 1 gives b. Use it to melt a linear axis into a log axis. */
export const mixScale = (a, b, k) => v => lerp(a(v), b(v), k);

// ---------------------------------------------------------------- colour

const g8 = v => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
/** OKLCH to sRGB bytes; reduces chroma until the colour fits the gamut. */
export function oklch(L, C, H) {
  const h = (H * Math.PI) / 180;
  for (let c = C, i = 0; ; i++, c *= 0.95) {
    const a = c * Math.cos(h), b = c * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    if (i > 60 || (r > -0.0005 && g > -0.0005 && bl > -0.0005 && r < 1.0005 && g < 1.0005 && bl < 1.0005)) return [g8(clamp(r)), g8(clamp(g)), g8(clamp(bl))];
  }
}

// The age ramp. Lightness falls steadily with age, so the order survives in greyscale and for colour-blind readers.
const RAMP = {
  light: [[0.82, 0.165, 85], [0.75, 0.18, 58], [0.66, 0.215, 32], [0.56, 0.22, 8], [0.43, 0.18, 335], [0.33, 0.14, 295], [0.24, 0.09, 275]],
  dark: [[0.92, 0.15, 95], [0.84, 0.17, 70], [0.74, 0.19, 40], [0.66, 0.22, 12], [0.6, 0.22, 345], [0.58, 0.2, 310], [0.62, 0.16, 282]],
};
const lut = {};
/** 101 RGB triples, one per year of age, for a 'light' or 'dark' ground. */
export function ageLUT(ground = 'light') {
  if (lut[ground]) return lut[ground];
  const R = RAMP[ground], out = new Uint8ClampedArray(303);
  for (let a = 0; a <= 100; a++) {
    const t = Math.min((a / 100) * (R.length - 1), R.length - 1.0001), i = t | 0, f = t - i, p = R[i], q = R[i + 1];
    let dh = q[2] - p[2]; if (dh > 180) dh -= 360; if (dh < -180) dh += 360;
    out.set(oklch(lerp(p[0], q[0], f), lerp(p[1], q[1], f), p[2] + dh * f), a * 3);
  }
  return (lut[ground] = out);
}

/** "#rrggbb" or "rgb(...)" -> [r,g,b]; mixing two colours in sRGB is enough for small UI blends. */
export function parseColor(c) {
  if (Array.isArray(c)) return c;
  c = c.trim();
  if (c[0] === '#') { const h = c.length < 6 ? c.slice(1).replace(/./g, '$&$&') : c.slice(1); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
  return (c.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
}
export const rgba = (c, a = 1) => { const [r, g, b] = parseColor(c); return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`; };
export const mix = (c, d, t) => { const p = parseColor(c), q = parseColor(d); return `rgb(${p.map((v, i) => Math.round(lerp(v, q[i], t))).join(',')})`; };

// ---------------------------------------------------------------- numbers as people read them

const nf = {};
const fixed = d => (nf[d] ||= new Intl.NumberFormat('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const fmt = {
  /** 1234567 -> "1,234,567" */
  int: v => fixed(0).format(Math.round(v)),
  /** fixed decimals: fmt.num(1.456, 2) -> "1.46" (true minus sign) */
  num: (v, d = 1) => fixed(d).format(v).replace('-', '−'),
  /** 8.19e9 -> "8.19 billion"; 84100000 -> "84.1 million"; 12345 -> "12,345" */
  big: (v, sig = 3) => { const a = Math.abs(v); const [u, w] = a >= 999.5e6 ? [1e9, ' billion'] : a >= 999.5e3 ? [1e6, ' million'] : [1, '']; const x = v / u; const d = w ? Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(x) || 1))) : 0; return fixed(d).format(x).replace('-', '−') + w; },
  /** compact for axes: 84.1M, 1.2bn, 350k */
  short: v => { const a = Math.abs(v); const f = (x, u) => (Math.abs(x) >= 100 || Number.isInteger(+x.toFixed(2)) ? fixed(0) : fixed(1)).format(x).replace('-', '−') + u; return a >= 1e9 ? f(v / 1e9, 'bn') : a >= 1e6 ? f(v / 1e6, 'M') : a >= 1e3 ? f(v / 1e3, 'k') : f(v, ''); },
  /** share 0..1 -> "12.3%" */
  pct: (v, d = 0) => fixed(d).format(v * 100).replace('-', '−') + '%',
  signed: (v, d = 1) => (v >= 0 ? '+' : '−') + fixed(d).format(Math.abs(v)),
  signedInt: v => (v >= 0 ? '+' : '−') + fixed(0).format(Math.abs(Math.round(v))),
  /** probability -> "1 in 8,300" with sensible rounding */
  oneIn: p => { if (!(p > 0)) return 'never'; const n = 1 / p; if (n < 1.15) return 'almost certain'; const r = n < 10 ? Math.round(n * 10) / 10 : n < 100 ? Math.round(n) : +n.toPrecision(2); return '1 in ' + (r < 10 && r % 1 ? fixed(1) : fixed(0)).format(r); },
  year: v => String(Math.round(v)),
};
