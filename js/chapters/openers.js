// The openers of parts 2 to 7: six moving posters, ink on flat colour, one idea each.
// They run only while they are on screen. With motion switched off they show one good moment and stay there.

import { clamp, lerp, ease, smooth, sum, person, stature, line, dot, text, roundRect, data, demog } from '../kit/index.js';

/** the empty space above the words */
function room(ctx) {
  const s = ctx.stage.getBoundingClientRect(), t = ctx.$('.txt').getBoundingClientRect(), pad = parseFloat(getComputedStyle(ctx.$('.txt')).paddingTop) || 0;
  return { x: ctx.phone ? 18 : ctx.W * 0.05, r: ctx.W - (ctx.phone ? 26 : ctx.W * 0.05), top: ctx.compact ? 74 : 84, base: Math.max(200, t.top - s.top + pad - (ctx.compact ? 46 : 58)), W: ctx.W, H: ctx.H };
}
/** a figure that waddles along: phase drives the step */
function walker(g, x, y, h, age, color, phase, o) {
  const H = h * stature(age), sw = Math.sin(phase);
  g.save(); g.translate(x, y - Math.abs(sw) * H * 0.03); g.rotate(sw * 0.05); person(g, 0, 0, h, age, color, o); g.restore();
}

const ART = {
  // everybody in order of age, everybody one year older every year
  'opener-age': async ctx => {
    let R, h, gap, n; const T = 100, speed = 2.4;
    return {
      resize() { R = room(ctx); const w = R.r - R.x; n = clamp(Math.round((w * 2.35) / ((R.base - R.top) * 0.7)) + 1, 5, 21); gap = T / (n - 1); h = Math.min((w / (n - 1)) * 2.35, (R.base - R.top) * 0.9); },
      frame(g, t) {
        const X = a => lerp(R.x, R.r, a / T), y = R.base - 26, ink = ctx.theme.ink;
        for (let a = 0; a <= 100; a += ctx.phone ? 20 : 10) text(g, String(a), X(a), R.base + 2, { size: ctx.compact ? 15 : 17, weight: 600, color: ink, align: 'center' });
        const first = (t * speed) % gap;
        for (let i = 0; i <= n; i++) { const a = first + (i - 1) * gap; if (a < -gap * 0.4 || a > T + 3) continue; const k = smooth((a + gap * 0.4) / (gap * 0.4)) * smooth((T + 3 - a) / 3); walker(g, X(a), y, h, Math.max(0, a), ink, t * (7.4 / Math.sqrt(stature(Math.max(0, a)))) + i * 2.1 - Math.floor((t * speed) / gap) * 2.1, { alpha: k }); }
      },
    };
  },

  // the same walk under the death rates of Sweden in 1800
  'opener-death': async ctx => {
    const swe = await data.sweden(), lt = demog.lifeTable(swe.mx(1800, 'b')), r = demog.rng(1800), speed = 3.1; let R, rows = [];
    return {
      resize() {
        R = room(ctx); const n = ctx.phone ? 5 : 7, region = R.base - R.top, front = clamp(region * 0.27, 40, 118); rows = [];
        for (let k = 0; k < n; k++) { const f = k / (n - 1), h = lerp(front * 0.42, front, f); const every = Math.max(2.3, (h * 34) / (R.r - R.x)); rows.push({ h, every, y: lerp(R.top + front * 0.42, R.base - 6, f ** 1.12), alpha: lerp(0.3, 1, f), shift: r() * every, death: Array.from({ length: 400 }, () => demog.sampleDeathAge(lt, r())) }); }
      },
      frame(g, t) {
        const ink = ctx.theme.ink, X = a => lerp(R.x, R.r, a / 100);
        for (const row of rows) {
          const every = row.every, clockAge = t * speed + row.shift, k0 = Math.floor(clockAge / every);
          for (let j = 0; j * every < 112; j++) {
            const a = clockAge - (k0 - j) * every, d = row.death[(((k0 - j) % 400) + 400) % 400]; if (a > 104) break;
            if (a < d) walker(g, X(a), row.y, row.h, a, ink, a * 3.1, { alpha: row.alpha * smooth(a / 1.2 + 0.2) * smooth((104 - a) / 4) });
            else { const p = clamp((a - d) / 1.1), fade = 1 - clamp((a - d - 9) / 7); if (fade <= 0) continue; if (p < 1) person(g, X(d), row.y, row.h * (1 - ease.in(p)), d, ink, { alpha: row.alpha }); dot(g, X(d), row.y - 2, Math.max(1.5, row.h * 0.045) * p, ctx.theme.a('ink', row.alpha * fade)); }
          }
        }
      },
    };
  },

  // life lines; a birth is a drop from the mother's line to age 0, where a new line begins
  'opener-birth': async ctx => {
    const r = demog.rng(7), L = [], span = 2400, want = 15, near = b => L.some(l => Math.abs(l.b - b) < 3.2), alive = t => L.reduce((n, l) => n + (l.b <= t && l.b + l.d > t), 0);
    const add = (b, m) => L.push({ b, d: 66 + 30 * Math.sqrt(r()), m });
    for (let i = 0; i < want; i++) add(-240 + i * 5, null);
    for (let i = 0; i < L.length; i++) { // daughters; the number is nudged so that this small population neither dies out nor explodes
      L.sort((p, q) => p.b - q.b); const l = L[i]; if (l.b > span) break; const u = r() + 0.3 * clamp((want - alive(l.b)) / want, -1, 1), k = u < 0.24 ? 0 : u < 0.74 ? 1 : 2;
      for (let c = 0, a = 20; c < k; c++) { let tries = 0; do a = 20 + r() * 18; while (near(l.b + a) && ++tries < 40); add(l.b + a, l); }
    }
    let R, s, base;
    return {
      still: 320,
      resize() { R = room(ctx); base = R.base - 2; s = (base - R.top) / 100; },
      frame(g, t) {
        const ink = ctx.theme.ink, now = (t * 9 + 260) % (span - 100), X = y => R.r + 6 - (now - y) * s, Y = a => base - a * s, w = clamp(s * 1.05, 2.6, 5);
        g.lineCap = 'round'; g.strokeStyle = ink; g.lineWidth = w; g.beginPath();
        for (const l of L) { const a = Math.min(l.d, now - l.b); if (a <= 0 || X(l.b + a) < -20) continue; g.moveTo(X(l.b), Y(0)); g.lineTo(X(l.b + a), Y(a)); }
        g.stroke(); g.lineWidth = w * 0.42; g.beginPath();
        for (const l of L) if (l.m && l.b <= now && X(l.b) > -20) { const a = l.b - l.m.b, k = clamp((now - l.b) / 1.6); g.moveTo(X(l.b), Y(a)); g.lineTo(X(l.b), Y(a * (1 - ease.in(k)))); }
        g.stroke(); for (const l of L) { if (l.b > now || X(l.b) < -20) continue; const k = l.m ? clamp((now - l.b) / 1.6) : 1; if (l.m) dot(g, X(l.b), Y(l.b - l.m.b), w * 1.15, ink); if (k >= 1) dot(g, X(l.b), Y(0), w * 1.7, ink); }
      },
    };
  },

  // everybody going somewhere, nobody going the same way
  'opener-movement': async ctx => {
    const r = demog.rng(304); let R, rows = [];
    const someone = () => { const u = r(); return u < 0.62 ? 18 + r() * 17 : u < 0.82 ? 35 + r() * 20 : u < 0.93 ? 4 + r() * 11 : 58 + r() * 22; };
    return {
      resize() {
        R = room(ctx); const n = ctx.phone ? 4 : 5, region = R.base - R.top, front = clamp(region * 0.42, 70, 190); rows = [];
        for (let k = 0; k < n; k++) { const f = k / (n - 1), h = lerp(front * 0.34, front, f ** 1.25), dir = k % 2 ? 1 : -1, list = []; let x = 0; const loop = R.W + h * 3; while (x < loop) { const age = someone(); list.push({ x, age, bag: age > 16 && r() < 0.42, p: r() * 6 }); x += h * 0.44 * stature(age) + h * (r() < 0.35 ? 0.05 : 0.15 + r() * 0.75); if (age > 24 && age < 45 && r() < 0.22) { list.push({ x: x - h * 0.05, age: 3 + r() * 9, p: r() * 6 }); x += h * 0.42; } } rows.push({ h, y: lerp(R.top + front * 0.36, R.base, f ** 1.15), dir, list, loop: Math.max(loop, x), v: h * lerp(0.2, 0.27, r()), alpha: lerp(0.28, 1, f) }); }
      },
      frame(g, t) {
        for (const w of rows) for (const p of w.list) {
          const x = ((((p.x + w.dir * w.v * t) % w.loop) + w.loop) % w.loop) - w.h * 1.5, H = w.h * stature(p.age), ph = (t * w.v * 7) / w.h / Math.sqrt(stature(p.age)) + p.p; if (x < -w.h || x > R.W + w.h) continue;
          walker(g, x, w.y, w.h, p.age, ctx.theme.ink, ph, { alpha: w.alpha });
          if (p.bag) { const bw = H * 0.19, bh = H * 0.15, bx = x - w.dir * H * 0.25 - bw / 2, by = w.y - bh - H * 0.02 - Math.abs(Math.sin(ph)) * H * 0.03; g.save(); g.globalAlpha = w.alpha; g.fillStyle = g.strokeStyle = ctx.theme.ink; roundRect(g, bx, by, bw, bh, H * 0.02); g.fill(); g.lineWidth = H * 0.018; roundRect(g, bx + bw * 0.3, by - bh * 0.28, bw * 0.4, bh * 0.4, H * 0.012); g.stroke(); g.restore(); }
        }
      },
    };
  },

  // three and a half centuries of one country, side by side
  'opener-change': async ctx => {
    const swe = await data.sweden(), P = []; let R, w, h;
    for (let y = 1755; y <= 2100; y += 15) { const f = swe.pop(y, 'f'), m = swe.pop(y, 'm'), t = sum(f) + sum(m), five = a => Array.from({ length: 20 }, (_, i) => sum(a.slice(i * 5, i === 19 ? 101 : i * 5 + 5)) / t); P.push({ y, f: five(f), m: five(m) }); }
    const top = Math.max(...P.flatMap(p => [...p.f, ...p.m]));
    return {
      still: 40,
      resize() { R = room(ctx); h = Math.min(R.base - 34 - R.top, 400); w = clamp(h * 0.6, 92, 210); },
      frame(g, t) {
        const loop = P.length * w + w * 1.2, off = (t * w * 0.17) % loop, ink = ctx.theme.ink, base = R.base - 30, rh = h / 20, gap = Math.max(1.2, rh * 0.16), half = w * 0.43;
        for (let j = 0; j < P.length; j++) {
          let x = R.x + w * 0.4 + j * w - off; if (x < -w) x += loop; if (x > R.W + w) continue; const p = P[j];
          g.fillStyle = ink; g.beginPath(); for (let i = 0; i < 20; i++) { const y = base - (i + 1) * rh + gap / 2; g.rect(x - 1.2, y, (-p.m[i] / top) * half, rh - gap); g.rect(x + 1.2, y, (p.f[i] / top) * half, rh - gap); }
          if (p.y > data.EST) { g.strokeStyle = ink; g.lineWidth = 1.5; g.stroke(); text(g, 'projection', x, base + (ctx.compact ? 42 : 46), { size: ctx.compact ? 13 : 15, weight: 600, color: ink, align: 'center' }); } else g.fill();
          text(g, String(p.y), x, base + 26, { size: ctx.compact ? 15 : 18, weight: 700, color: ink, align: 'center' });
        }
      },
    };
  },

  // at which age people die: one ridge for each period, the oldest at the back. The hump walks from the cradle to old age
  'opener-frontier': async ctx => {
    const swe = await data.sweden(), y0 = 1751, y1 = 2023, Z = []; let R, n, dy, amp, step;
    return {
      still: 9,
      resize() {
        R = room(ctx); n = ctx.phone ? 30 : 44; step = (y1 - y0) / (n - 1); amp = (R.base - R.top) * 0.27; dy = (R.base - 40 - R.top - amp * 1.45) / (n - 1); Z.length = 0;
        for (let k = 0; k < n; k++) { const d = demog.lifeTable(swe.mx(Math.round(y0 + k * step), 'b')).dx; Z.push(Float32Array.from({ length: 101 }, (_, a) => ((a < 100 ? d[a] : d[99] * 0.8) / 0.04) ** 0.75)); }
      },
      frame(g, t) {
        const ink = ctx.theme.ink, wide = Math.min(R.r - R.x, 1180), x0 = R.x + (R.r - R.x - wide) / 2, lit = (t * 3.2) % (n + 8), base = R.base - 40;
        const X = a => x0 + (a / 100) * wide; const trace = (z, y) => { for (let a = 0; a <= 100; a++) { const v = y - Math.min(z[a], 1.45) * amp; a ? g.lineTo(X(a), v) : g.moveTo(X(a), v); } };
        g.lineJoin = 'round';
        for (let k = 0; k < n; k++) {
          const y = base - (n - 1 - k) * dy, near = Math.max(0, 1 - Math.abs(k - lit) / 1.6);
          g.beginPath(); trace(Z[k], y); g.lineTo(X(100), y + dy + 2); g.lineTo(X(0), y + dy + 2); g.closePath(); g.fillStyle = ctx.theme.ground; g.fill();
          g.beginPath(); trace(Z[k], y); g.globalAlpha = lerp(0.55, 1, near); g.strokeStyle = ink; g.lineWidth = lerp(1.3, 3, near); g.stroke(); g.globalAlpha = 1;
        }
        const at = Math.min(n - 1, lit), i = Math.min(n - 2, Math.floor(at)), tip = k => base - (n - 1 - k) * dy - Z[k][97] * amp - 12, alpha = 1 - clamp((lit - n - 3) / 3); // one running year, riding on the lit ridge
        if (alpha > 0) text(g, String(Math.round(y0 + at * step)), X(100), lerp(tip(i), tip(i + 1), at - i), { size: ctx.compact ? 20 : 28, weight: 800, face: 'display', color: ink, align: 'right', alpha, halo: ctx.theme.ground, haloWidth: 9 });
        for (const a of ctx.phone ? [0, 50, 100] : [0, 20, 40, 60, 80, 100]) text(g, a ? String(a) : 'died at age 0', X(a) + (a ? 0 : -2), base + 28, { size: ctx.compact ? 15 : 17, weight: 600, color: ink, align: a === 100 ? 'right' : a ? 'center' : 'left' });
      },
    };
  },
};

export default async function (ctx) {
  const art = await ART[ctx.id](ctx); let t = art.still ?? 12;
  return { resize: () => art.resize(), frame(dt) { if (!ctx.still) t += dt / 1000; ctx.g.clearRect(0, 0, ctx.W, ctx.H); art.frame(ctx.g, t); return !ctx.still; } };
}
