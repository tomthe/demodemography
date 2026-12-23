import { clamp, lerp, ease, smooth, sum, linear, fmt, font, text, line, dot, callout, data, demog, TODAY } from '../kit/index.js';
const TAU = 6.2832;
export default async function (ctx) {
  const { theme } = ctx;
  const G = await data.load('germany');
  const v = ctx.values({ in: 0, year: 0, cy: 0.5, k: 1 });
  const rnd = demog.rng(2025), JX = Float32Array.from({ length: 1024 }, () => rnd() - 0.5), JY = Float32Array.from({ length: 1024 }, () => rnd() - 0.5), PH = Uint8Array.from({ length: 1024 }, () => rnd() * 64);
  const S1 = new Float32Array(64), S2 = new Float32Array(64);
  let U = 10000, N, X, per, kap, r, off, ox, oy;
  const apportion = (a, U) => { const e = a.map(x => x / U), w = e.map(Math.floor); let left = Math.round(sum(a) / U) - sum(w); [...e.keys()].sort((i, j) => (w[i] - e[i]) - (w[j] - e[j])).slice(0, left).forEach(i => w[i]++); return w; };
  const mid = (a, t) => { const b = ctx.box; return b.y + b.h * 0.5 + Math.sin(a / 100 * TAU * 0.92 + 0.35) * b.h * 0.055 + Math.sin(a / 100 * TAU * 2.2 - t * 0.55) * 3.5; };
  function base(c, i, n, nl, nr) { const h = (c * 97 + i) & 1023, f = (i & 1 ? 0.75 : 0.25) + JX[h] * 0.3, u = (i + 0.5) / n - 0.5; return [f, u, h]; }
  function resize() {
    const b = ctx.box; U = ctx.phone ? 25000 : 10000; N = apportion([...G.ages.start], U); X = linear([0, 102], [b.x, b.r]); per = X(1) - X(0);
    const Tmax = Math.min(b.h * 0.51, 420); kap = Tmax / Math.max(...N); r = Math.sqrt(per * kap * 1.1547) * 0.44;
    const t0 = performance.now(); relax(); console.log('relax', performance.now() - t0);
  }
  function relax() {
    const M = sum(N), x = new Float32Array(M), y = new Float32Array(M), x0 = new Float32Array(M), y0 = new Float32Array(M); off = []; let k = 0;
    for (let c = 0; c < 101; c++) { off.push(k); const n = N[c], nl = c ? (N[c - 1] + n) / 2 : n, nr = c < 100 ? (N[c + 1] + n) / 2 : n; for (let i = 0; i < n; i++, k++) { const [f, u, h] = base(c, i, n); x[k] = x0[k] = X(c + f); y[k] = y0[k] = mid(c + f, 0) + u * kap * lerp(nl, nr, f) + JY[h] * kap * 0.7; } }
    const d = Math.sqrt(per * kap * 1.1547) * 1.06, cell = d, W = Math.ceil(ctx.W / cell) + 2, H = Math.ceil(ctx.H / cell) + 2, head = new Int32Array(W * H), next = new Int32Array(M);
    for (let it = 0; it < 14; it++) {
      head.fill(-1); for (let i = 0; i < M; i++) { const q = ((y[i] / cell) | 0) * W + ((x[i] / cell) | 0); next[i] = head[q]; head[q] = i; }
      for (let i = 0; i < M; i++) { const cx = (x[i] / cell) | 0, cy = (y[i] / cell) | 0; let fx = 0, fy = 0;
        for (let a = -1; a <= 1; a++) for (let b2 = -1; b2 <= 1; b2++) for (let j = head[(cy + a) * W + cx + b2]; j >= 0; j = next[j]) { if (j === i) continue; const dx = x[i] - x[j], dy = y[i] - y[j], q = dx * dx + dy * dy; if (q < d * d && q > 1e-6) { const l = Math.sqrt(q), p = (d - l) / l * 0.32; fx += dx * p; fy += dy * p; } }
        x[i] += fx; y[i] += fy; }
    }
    ox = x.map((v, i) => v - x0[i]); oy = y.map((v, i) => v - y0[i]);
  }
  function river(g, now) {
    const t = ctx.still ? 0 : now / 1000;
    for (let i = 0; i < 64; i++) { S1[i] = Math.sin(t * 0.9 + (i / 64) * TAU); S2[i] = Math.cos(t * 0.7 + (i / 64) * TAU * 3); }
    const Y = v.year, wave = c => clamp((Y * 1.3 - (1 - c / 100) * 1) / 0.3);
    g.lineCap = 'round'; g.lineWidth = r * 2;
    for (let c = 0, k = 0; c < 101; c++) {
      const q = clamp((v.in * 1.35 - (1 - c / 100) * 0.35)), e = ease.inOut(q), w = wave(c), a = c * e + ease.inOut(w), hop = Math.sin(w * Math.PI) * -9;
      const n = N[c], nl = c ? (N[c - 1] + n) / 2 : n, nr = c < 100 ? (N[c + 1] + n) / 2 : n;
      const y0 = mid(a, t) + hop, y1 = mid(a + 1, t) + hop;
      g.beginPath();
      for (let i = 0; i < n; i++, k++) {
        const h = (c * 97 + i) & 1023, f = (i & 1 ? 0.75 : 0.25) + JX[h] * 0.3, u = (i + 0.5) / n - 0.5;
        const T = kap * lerp(nl, nr, f), p = PH[h], x = X(a + f) + S1[p] * 1.1 + ox[k], y = lerp(y0, y1, f) + u * T + JY[h] * kap * 0.7 + S2[p] * 1.2 + oy[k];
        g.moveTo(x, y); g.lineTo(x + 0.01, y);
      }
      g.strokeStyle = theme.age(a + 0.5); g.stroke();
    }
  }
  function step(i, prev) {
    if (i === 0) { if (prev < 0) { v.set({ in: 0, year: 0 }); v.to({ in: 1 }, { dur: 2400, delay: 200, ease: 'linear' }); v.to({ year: 1 }, { dur: 2600, delay: 4200, ease: 'linear' }); } else v.to({ in: 1, year: 1 }, { dur: 600 }); }
    else v.to({ in: 1, year: 1 }, { dur: 600 });
  }
  return { step, resize, frame(dt, now) { const { g, W, H } = ctx; g.clearRect(0, 0, W, H); river(g, now); return !ctx.still; } };
}
