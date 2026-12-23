// The reader. Birth year and country are optional, live only in this browser, and are drawn in green everywhere.

const KEY = 'lifeline.you';
let me = null;
const subs = new Set();
try { me = JSON.parse(localStorage.getItem(KEY)) || null; } catch {}

export const TODAY = (() => { const d = new Date(), y = d.getFullYear(); return y + (d - new Date(y, 0, 1)) / (new Date(y + 1, 0, 1) - new Date(y, 0, 1)); })();

export const you = {
  /** {born: 1985, country: 'DEU'} or null */
  get: () => me,
  set(p) { me = p && p.born ? { born: Math.round(p.born), country: p.country || 'DEU' } : null; try { me ? localStorage.setItem(KEY, JSON.stringify(me)) : localStorage.removeItem(KEY); } catch {} subs.forEach(f => f(me)); },
  on(f) { subs.add(f); return () => subs.delete(f); },
  /** age in years, assuming a mid-year birthday; null if unknown */
  age: (year = TODAY) => (me ? year - (me.born + 0.5) : null),
};
