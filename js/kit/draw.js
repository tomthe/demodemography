// Drawing helpers for the 2D canvas. Every function takes the context first and draws in CSS pixels.

import { clamp, lerp, rgba } from './core.js';

const FACE = { text: '"Familjen Grotesk","Helvetica Neue",Arial,sans-serif', display: 'Besley,Rockwell,Georgia,serif', math: '"STIX Two Math","Cambria Math",serif' };
export const font = (size = 15, weight = 500, face = 'text', italic = false) => `${italic ? 'italic ' : ''}${weight} ${size}px ${FACE[face] || face}`;

/** Text with an optional halo in the ground colour, so labels stay readable on top of marks.
 *  text(g, 'Life expectancy', x, y, {size, weight, face:'text'|'display'|'math', color, align, base, halo, alpha, rotate, italic, max}) */
export function text(g, str, x, y, o = {}) {
  const { size = 15, weight = 500, face = 'text', color = '#000', align = 'left', base = 'alphabetic', halo, haloWidth = 5, alpha = 1, rotate = 0, italic = false, max } = o;
  if (alpha <= 0.004) return 0;
  g.save();
  g.globalAlpha *= alpha; g.font = font(size, weight, face, italic); g.textAlign = align; g.textBaseline = base;
  if (rotate) { g.translate(x, y); g.rotate(rotate); x = y = 0; }
  if (halo) { g.strokeStyle = halo; g.lineWidth = haloWidth; g.lineJoin = 'round'; g.strokeText(str, x, y, max); }
  g.fillStyle = color; g.fillText(str, x, y, max);
  const w = g.measureText(str).width;
  g.restore();
  return w;
}

/** Several lines of text; `lines` is an array or a string that gets wrapped to `width`. Returns the block height. */
export function block(g, lines, x, y, o = {}) {
  const { size = 15, leading = 1.28, width, weight = 500, face = 'text', italic } = o;
  if (typeof lines === 'string') lines = wrap(g, lines, width || 220, font(size, weight, face, italic));
  lines.forEach((l, i) => text(g, l, x, y + i * size * leading, o));
  return lines.length * size * leading;
}
export function wrap(g, str, width, f) {
  g.save(); if (f) g.font = f;
  const out = []; let cur = '';
  for (const w of str.split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (cur && g.measureText(t).width > width) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur);
  g.restore(); return out;
}

export function line(g, x0, y0, x1, y1, color, width = 1.5, dash) {
  g.save(); if (dash) g.setLineDash(dash); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.strokeStyle = color; g.lineWidth = width; g.stroke(); g.restore();
}
export function dot(g, x, y, r, color, ring, ringWidth = 2) {
  if (r <= 0) return; g.beginPath(); g.arc(x, y, r, 0, 6.2832); if (ring) { g.strokeStyle = ring; g.lineWidth = ringWidth * 2; g.stroke(); } g.fillStyle = color; g.fill();
}
export function roundRect(g, x, y, w, h, r = 4) { if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; } g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); }

/** Polyline through arrays or a function of index; skips NaN. curve(g, n, i => [x, y], color, width) */
export function curve(g, n, at, color, width = 2.5, o = {}) {
  g.save(); if (o.dash) g.setLineDash(o.dash); if (o.alpha != null) g.globalAlpha *= o.alpha;
  g.beginPath(); let pen = false;
  for (let i = 0; i < n; i++) { const p = at(i); if (!p || !(p[0] === p[0]) || !(p[1] === p[1])) { pen = false; continue; } pen ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); pen = true; }
  g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.lineCap = o.cap || 'round'; g.stroke(); g.restore();
}
/** Filled area between a curve and a baseline y0. */
export function area(g, n, at, y0, fill, alpha = 1) {
  g.save(); g.globalAlpha *= alpha; g.beginPath(); let first, last;
  for (let i = 0; i < n; i++) { const p = at(i); if (!p || !(p[1] === p[1])) continue; if (!first) { first = p; g.moveTo(p[0], y0); } g.lineTo(p[0], p[1]); last = p; }
  if (first) { g.lineTo(last[0], y0); g.closePath(); g.fillStyle = fill; g.fill(); } g.restore();
}

export function arrow(g, x0, y0, x1, y1, color, width = 2, head = 9) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  line(g, x0, y0, x1 - Math.cos(a) * head * 0.7, y1 - Math.sin(a) * head * 0.7, color, width);
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - head * Math.cos(a - 0.42), y1 - head * Math.sin(a - 0.42)); g.lineTo(x1 - head * Math.cos(a + 0.42), y1 - head * Math.sin(a + 0.42)); g.closePath(); g.fillStyle = color; g.fill();
}

/** Annotation: a thin leader from (x,y) to a label at (tx,ty). `lines` = string or array. */
export function callout(g, { x, y, tx, ty, lines, color, halo, size = 15, weight = 600, align, alpha = 1, r = 3.5, width }) {
  if (alpha <= 0.004) return;
  g.save(); g.globalAlpha *= alpha;
  align ||= tx < x - 4 ? 'right' : tx > x + 4 ? 'left' : 'center';
  const L = Array.isArray(lines) ? lines : width ? wrap(g, lines, width, font(size, weight)) : [lines];
  const below = ty > y, pad = align === 'center' ? 0 : align === 'left' ? -6 : 6;
  line(g, x, y, tx + pad, below ? ty - size : ty + 4 - (align === 'center' ? -2 : size * 0.35), color, 1.5);
  if (r) dot(g, x, y, r, color, halo);
  L.forEach((s, i) => text(g, s, tx, ty + (below ? 0 : -(L.length - 1) * size * 1.25) + i * size * 1.25, { size, weight, color, align, halo }));
  g.restore();
}

/** Horizontal axis. ticks: values; format: v => string. Set grid to a top y to draw recessive grid lines up to it. */
export function axisX(g, s, y, { ticks, format = String, color, rule, label, size = 14, grid, tick = 6, alpha = 1, labelAt } = {}) {
  if (alpha <= 0.004) return; g.save(); g.globalAlpha *= alpha;
  for (const v of ticks) { const x = s(v); if (grid != null) line(g, x, y, x, grid, rule, 1); if (tick) line(g, x, y, x, y + tick, rule, 1.5); text(g, format(v), x, y + tick + size + 1, { size, color, align: 'center' }); }
  if (label) { const x = labelAt ?? s(ticks[ticks.length - 1]); text(g, label, x, y + tick + size * 2.5, { size, weight: 600, color, align: labelAt != null ? 'left' : 'right' }); }
  g.restore();
}
/** Vertical axis at x; labels to the left (side:'left') or right. grid: far x for grid lines. */
export function axisY(g, s, x, { ticks, format = String, color, rule, label, size = 14, grid, side = 'left', alpha = 1, halo } = {}) {
  if (alpha <= 0.004) return; g.save(); g.globalAlpha *= alpha;
  const dir = side === 'left' ? -1 : 1;
  for (const v of ticks) { const y = s(v); if (grid != null) line(g, x, y, grid, y, rule, 1); text(g, format(v), x + dir * 8, y + size * 0.35, { size, color, align: side === 'left' ? 'right' : 'left', halo }); }
  if (label) text(g, label, side === 'left' ? x - 8 : x + 8, s(ticks[ticks.length - 1]) - size * 1.5, { size, weight: 600, color, align: 'left', halo });
  g.restore();
}

/** Approximate body height by age, as a share of adult height (for the little people). */
export const stature = a => (a < 20 ? lerp(0.3, 1, clamp(a / 18) ** 0.72) : 1 - 0.05 * clamp((a - 55) / 40));

/** A small standing person with feet at (x, y). `h` is adult height in px; children are smaller with larger heads.
 *  Below about 7 px it becomes a dot, so the same call works for a portrait and for a crowd. */
export function person(g, x, y, h, age, color, { alpha = 1, scale = true } = {}) {
  const H = h * (scale ? stature(age) : 1);
  if (alpha <= 0.004) return;
  g.save(); g.globalAlpha *= alpha;
  if (H < 7) { dot(g, x, y - H / 2, Math.max(0.8, H * 0.36), color); g.restore(); return; }
  g.translate(x, y); g.fillStyle = color;
  const kid = 1 - clamp(age / 16), r = H * lerp(0.135, 0.215, kid), top = 2 * r + H * 0.03 - H, s = H * lerp(0.17, 0.2, kid), f = H * lerp(0.095, 0.15, kid);
  g.beginPath(); g.arc(0, r - H, r, 0, 6.2832); g.fill();
  g.beginPath(); g.moveTo(-s, top + s * 0.95); g.bezierCurveTo(-s, top + s * 0.2, -s * 0.62, top, 0, top); g.bezierCurveTo(s * 0.62, top, s, top + s * 0.2, s, top + s * 0.95);
  g.lineTo(f, -f * 0.8); g.quadraticCurveTo(f, 0, f * 0.35, 0); g.lineTo(-f * 0.35, 0); g.quadraticCurveTo(-f, 0, -f, -f * 0.8); g.closePath(); g.fill();
  g.restore();
}

/** Vertical gradient that maps the age axis to the age ramp: y0 = pixel of age 0, y100 = pixel of age 100. */
export function ageGradient(g, theme, y0, y100, alpha = 1, horizontal = false) {
  const gr = horizontal ? g.createLinearGradient(y0, 0, y100, 0) : g.createLinearGradient(0, y0, 0, y100);
  for (let i = 0; i <= 12; i++) gr.addColorStop(i / 12, rgba(theme.ageRGB((i / 12) * 100), alpha));
  return gr;
}

/** The strip of age colours that goes under every horizontal age axis: from age 0 at x0 to age `to` at x1, its top at y.
 *  With ticks it also writes the ages below: ageStrip(g, x0, x1, y, theme, { ticks: [0, 20, 40, 60, 80, 100], label: 'age' }). */
export function ageStrip(g, x0, x1, y, theme, { from = 0, to = 100, height = 6, ticks, label, size = 14, alpha = 1, color, format = String } = {}) {
  if (alpha <= 0.01) return; g.save(); g.globalAlpha *= alpha;
  const k = (x1 - x0) / (to - from), grad = g.createLinearGradient(x0, 0, x1, 0);
  for (let i = 0; i <= 40; i++) grad.addColorStop(i / 40, theme.age(from + ((to - from) * i) / 40)); g.fillStyle = grad; g.fillRect(Math.min(x0, x1), y, Math.abs(x1 - x0), height);
  if (ticks) for (const a of ticks) text(g, format(a), x0 + (a - from) * k, y + height + size + 3, { size, weight: 600, color: color || theme.ink2, align: 'center' });
  if (label) text(g, label, x1, y + height + size * 2 + 7, { size, color: color || theme.ink3, align: 'right' });
  g.restore();
}
