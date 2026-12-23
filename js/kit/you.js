// The reader. Birth year and country are optional, live only in this browser, and are drawn in green everywhere.

import { lifeTable, cohortRates, lxAt, ageAtSurvival } from '../demog.js';

const KEY = 'lifeline.you';
let me = null;
const subs = new Set();
try { me = JSON.parse(localStorage.getItem(KEY)) || null; } catch {}

export const TODAY = (() => { const d = new Date(), y = d.getFullYear(); return y + (d - new Date(y, 0, 1)) / (new Date(y + 1, 0, 1) - new Date(y, 0, 1)); })();

/** How old the people born in one year in one country get, women and men apart: half of those alive today will pass the age `f` / `m`.
 *  Follows them through time (death rates of each year they live in: estimates to 2023, then the UN's medium projection), so it is higher than the life expectancy
 *  of one year. c = await data.country('DEU'); outlook(c, 1985) -> { f: 91.2, m: 88.5, ages: {f, m}, left: {f, m} };
 *  ages.f(0.25) = the age that a quarter will pass, left.f(80) = the share still there at 80.
 *  Say "half will pass 91", never a date or a single age for the reader. */
export function outlook(c, born, now = TODAY) {
  const age = Math.max(0, now - born - 0.5), out = { ages: {}, left: {} };
  for (const s of ['f', 'm']) {
    const lt = lifeTable(cohortRates(y => c.mx(Math.min(2100, Math.max(1950, y)), s), born + 0.5), { sex: s }), here = lxAt(lt, age);
    out.ages[s] = p => ageAtSurvival(lt, (here * p) / lt.lx[0]); out[s] = out.ages[s](0.5); out.left[s] = a => lxAt(lt, a) / here;
  }
  return out;
}

export const you = {
  /** {born: 1985, country: 'DEU'} or null */
  get: () => me,
  set(p) { me = p && p.born ? { born: Math.round(p.born), country: p.country || 'DEU' } : null; try { me ? localStorage.setItem(KEY, JSON.stringify(me)) : localStorage.removeItem(KEY); } catch {} subs.forEach(f => f(me)); },
  on(f) { subs.add(f); return () => subs.delete(f); },
  /** age in years, assuming a mid-year birthday; null if unknown */
  age: (year = TODAY) => (me ? year - (me.born + 0.5) : null),
};
