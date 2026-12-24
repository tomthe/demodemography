// Data for every chapter: UN World Population Prospects 2024 (medium variant) for all 237 countries and areas and 14 world
// regions and income groups, the long series for Sweden and France, and any other file in data/.
//
//   const c = await country('DEU');            // ISO 3166 alpha-3, or WLD AFR SSA ASI EUR EUU LAC NAC OCE HIC UMC LMC LIC LDC
//   c.pop(2023, 'f')[30]                        // women aged 30 on 1 July 2023, persons
//   c.mx(2023, 'm'), c.asfr(2023)               // death rates of men, births per woman, by single year of age
//   c.at('tfr', 2023), c.series('e0')           // one number, a yearly series 1950..2100
//
// WHAT A YEAR MEANS. Every function takes y so that a whole number is the MIDDLE of that calendar year:
//   people are counted on 1 July of y, births, deaths, migrants and rates belong to the calendar year y (1 January to 31 December).
//   y may be fractional: y + 0.5 is 1 January of the next year. On an axis of calendar time t, where 2023.0 is 1 January 2023,
//   ask for y = t - 0.5. Years outside 1950..2100 are held at the ends.
// ESTIMATES run to 2023 (EST). From 2024 on everything is the UN's medium projection: say so on the page.
// THE BALANCE P(t+1) = P(t) + births - deaths + net migration holds between two 1 January figures, not between two 1 July
//   figures: at('pop1', y + 1) = at('pop1', y) + at('births', y) - at('deaths', y) + at('mig', y).
// AGE is age at the last birthday. Index 100 is everybody aged 100 and over, in populations and in death rates.
// UNITS are persons, never thousands. cbr, cdr, cnmr are per 1,000 people, imr, q5 per 1,000 births, q1560 per 1,000 alive at 15,
//   gr is per cent per year, rates by age are per person (or woman) per year.
// RATE x PEOPLE gives the published births and deaths only to about 0.1 to 0.5 %: the UN divides by the people of the middle of the year
//   without the migrants of that year. Show at('births', y) and at('deaths', y) as the numbers, use the products for shares by age.
// NET MIGRATION of a single year is what remains when the UN balances its population figures, not a count: Germany 1998 has -754,000, officially
//   +47,000. Show sums or averages over five or ten years.
// SUDDEN FALLS of life expectancy are wars, famines, disasters and epidemics; `crises` in the index names them, with the deaths in the UN's list.
// France is metropolitan France; China is without Hong Kong, Macao and Taiwan; Serbia is without Kosovo (see `note` in the index).
// Togo has the UN's interim update of January 2026. The world and the regions still contain the old Togo (0.03 % and 0.07 % too many).
//
// The packs are written by tools/data/wpp.py, which documents what was taken from which UN file and the storage format.

import { pause, atOnce, slowly } from './core.js';

export const AGES = 101;                          // 0..99 and 100+
export const FIRST = 1950, EST = 2023, LAST = 2100;
const YEARS = LAST - FIRST + 1;

// ------------------------------------------------------------------------------------------------ files

const node = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined';

/** Reads data/<path>. A single-file build may put parsed files (or their text) in globalThis.__INLINE_DATA__ under the same
 *  path ('countries.json', 'c/DEU.json', with or without 'data/' and '.json'); globalThis.__DATA_BASE__ moves the folder. */
async function file(path) {
  const bag = globalThis.__INLINE_DATA__, inline = bag && [path, 'data/' + path, path.slice(0, -5)].map(k => bag[k]).find(v => v !== undefined);
  if (inline !== undefined) return typeof inline === 'string' ? JSON.parse(inline) : inline;
  const base = globalThis.__DATA_BASE__, url = base ? String(base).replace(/\/?$/, '/') + path : new URL('../../data/' + path, import.meta.url).href;
  if (node && !/^https?:/.test(url)) {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(url.startsWith('file:') ? new URL(url) : url, 'utf8'));
  }
  let r; for (let i = 0; ; i++) { // a file that does not come is asked for twice more
    r = await fetch(url).catch(e => (i < 2 ? null : Promise.reject(new Error(`Could not load data/${path} (${e.message})`)))); if (r && (r.ok || r.status < 500 || i > 1)) break;
    await new Promise(ok => setTimeout(ok, 500 + 1500 * i));
  }
  if (!r.ok) throw new Error(`Could not load data/${path} (HTTP ${r.status})`);
  return r.json();
}

const kept = new Map();
/** One promise per key; a failed one is forgotten, so that a later call can try again. */
function once(key, make) {
  if (!kept.has(key)) kept.set(key, Promise.resolve().then(make).catch(e => { kept.delete(key); throw e; }));
  return kept.get(key);
}

/** Any file in data/: load('weekly') reads data/weekly.json. Every packed array in it becomes a Float64Array (Float32Array if it
 *  was stored on a log scale). The object is shared by all callers: do not change it. */
export const load = name => once('f:' + name, async () => { const o = await file(name.replace(/\.json$/, '') + '.json'); for (const k in o) { o[k] = o[k]?.b === undefined && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? await parts(o[k]) : unpack(o[k]); await pause(); } return o; });
const parts = async o => { for (const k in o) { o[k] = unpack(o[k]); await pause(); } return o; };

/** {n, s, o, b, log?} -> typed array: value = u * s + o with u from base64 little-endian uint16; log: exp(u * s + o), and u = 0 is 0. */
function unpack(o) {
  if (Array.isArray(o)) { if (o[0] && typeof o[0] === 'object') for (let i = 0; i < o.length; i++) o[i] = unpack(o[i]); return o; }
  if (!o || typeof o !== 'object') return o;
  if (typeof o.b !== 'string' || typeof o.n !== 'number' || typeof o.s !== 'number') { for (const k in o) o[k] = unpack(o[k]); return o; }
  const a = bytes(o.b), { n, s, o: off = 0 } = o, out = new (o.log ? Float32Array : Float64Array)(n);
  for (let i = 0; i < n; i++) { const u = a[2 * i] | (a[2 * i + 1] << 8); out[i] = o.log ? (u ? Math.exp(u * s + off) : 0) : u * s + off; }
  return out;
}

function bytes(b64) { const s = atob(b64), a = new Uint8Array(s.length + 8); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }

// ------------------------------------------------------------------------------------------------ the index of places

/** Every place, aggregates first (World, regions, income groups), then countries by name. The array is shared: do not change it.
 *  {id, name, kind: 'country' | 'aggregate', pop (persons, 1 July 2026), area (km2 of land), loc (UN code), wpp? (official name, if different),
 *   countries: region ('Europe'), sub ('Western Europe'), iso2, income? ('HIC' 'UMC' 'LMC' 'LIC', World Bank, May 2024), ldc? (1), alt? (other names),
 *              note? (what is included),
 *              model? (1: the UN takes the age pattern of deaths from a model, not from counted deaths; 119 places, 2.5 billion people),
 *              caution? ({about: 'people' | 'deaths', years: [from, to], text}: jumps in the UN's figures that are no history. Hong Kong 1961 to 1970, Macao 1964 to 1979,
 *              Central African Republic 2009 to 2022),
 *              crises? ([[1994, 'genocide or mass killing', 772438], ...]: crises that killed at least 1 in 2,000 people, by year. Kinds and numbers are
 *              the UN's: conflict, genocide or mass killing, famine or drought, epidemic, COVID-19, earthquake, tsunami, storm, flood, heat wave,
 *              other disaster. Round them to two digits and say "about"; numbers such as 16,000, 64,000 and 128,000 are the lower ends of broad
 *              classes in the source),
 *   aggregates: group ('world' 'region' 'income' 'development'),
 *   peak?: [year of the population peak in the UN's probabilistic projection (median), 95 % interval from, to, probability in % of a peak before 2100];
 *          null = not before 2100. A past peak has only the year} */
export const countries = () => once('index', async () => (await file('countries.json')).places);

/** withThe('Netherlands') -> 'the Netherlands', withThe('Japan') -> 'Japan', withThe('World') -> 'the world' */
export const withThe = name => (name === 'World' ? 'the world' : name === 'European Union (27)' ? 'the European Union' : /countries$/.test(name) ? 'the ' + name[0].toLowerCase() + name.slice(1)
  : /^(US |United |Netherlands|Philippines|Bahamas|Gambia|Maldives|Comoros|Seychelles|Dominican Rep|Central African|DR Congo|Congo|Isle of)|Islands$/.test(name) ? 'the ' + name : name);
export const capital = s => s[0].toUpperCase() + s.slice(1);

const byId = () => once('byId', async () => new Map((await countries()).map(p => [p.id, p])));

// ------------------------------------------------------------------------------------------------ one place

/** The Country with this id; cached, so asking again costs nothing. Rejects with a readable Error if there is no such place. */
export function country(id) {
  const key = String(id).toUpperCase();
  return once('c:' + key, async () => {
    const pack = file(`c/${key}.json`).catch(e => e), place = (await byId()).get(key);
    if (!place) throw new Error(`Unknown country id "${id}": use an ISO 3166 alpha-3 code such as DEU, or WLD, AFR, EUR, HIC ... (see countries())`);
    const p = await pack; if (p instanceof Error) throw p;
    return new Country(p, place);
  });
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sexOf = s => { if (s === undefined || s === 'b') return 'b'; if (s === 'f' || s === 'm') return s; throw new Error(`Unknown sex "${s}": use 'f', 'm' or 'b'`); };

export class Country {
  #pack; #pop; #mx = {}; #asfr; #ind; #tot = {};

  constructor(pack, { pop, ...place }) { this.#pack = pack; Object.assign(this, place); }          // all fields of the index but its number `pop`

  /** The name inside a sentence: 'the Netherlands', 'the world', 'Germany'. `in ${c.the}`; at the start of a sentence use capital(c.the) */
  get the() { return withThe(this.name); }

  // Tables are unpacked when they are first needed (1 to 2 ms each).
  get #P() { const p = this.#pack.pop; return (this.#pop ??= { f: cohortTable(p.f, ...p.n), m: cohortTable(p.m, ...p.n) }); }
  #M(sex) {
    const p = this.#pack.mx;
    return (this.#mx[sex] ??= sex === 'b' ? bothTable(p.b, this.#M('f'), this.#M('m'), this.#P, ...p.n) : surfaceTable(p[sex], ...p.n, Uint16Array));
  }
  get #F() { const p = this.#pack.asfr; return (this.#asfr ??= surfaceTable(p.b, ...p.n, Int32Array)); }
  get #I() { const p = this.#pack.ind; return (this.#ind ??= { at: new Map(p.keys.map((k, i) => [k, i])), step: p.steps, u: seriesTable(p.b, ...p.n) }); }

  /** Float32Array(101): persons by single year of age. sex 'f', 'm', or nothing for both. Whole years are the UN's 1 July figures, half years
   *  its 1 January figures; in between everybody ages continuously (people move up one age class during the year). */
  pop(year, sex) {
    const { i, g } = slot(year), s = sexOf(sex), out = new Float32Array(AGES), { f, m } = this.#P, a = i * AGES, b = a + AGES, h = 1 - g;
    for (let x = 0; x < AGES; x++) out[x] = s === 'b' ? (f[a + x] + m[a + x]) * h + (f[b + x] + m[b + x]) * g : s === 'f' ? f[a + x] * h + f[b + x] * g : m[a + x] * h + m[b + x] * g;
    return out;
  }
  /** Float32Array(101): persons by age on 1 January of the calendar year (1950..2101), the UN's starting point for its projection. */
  pop1(year, sex) { return this.pop(year - 0.5, sex); }

  /** Everybody, in persons. Fractional years are interpolated geometrically. */
  total(year, sex) {
    const s = sexOf(sex), t = (this.#tot[s] ??= this.#totals(s)), { i, g } = slot(year), a = t[i], b = t[i + 1], mid = (a + b) / 2;
    return !a || !b ? a + (b - a) * g : g === 0.5 ? mid : g < 0.5 ? a * (mid / a) ** (2 * g) : mid * (b / mid) ** (2 * g - 1);
  }
  #totals(s) { const { f, m } = this.#P, t = new Float64Array(YEARS + 1); for (let i = 0, k = 0; i <= YEARS; i++) for (let x = 0; x < AGES; x++, k++) t[i] += s === 'b' ? f[k] + m[k] : s === 'f' ? f[k] : m[k]; return t; }

  /** People by calendar year of birth, for a pyramid whose bars travel upwards smoothly instead of trading people between age classes.
   *  Four arrays, newest first: born[k] = birth year, lo[k] and hi[k] = exact ages at that moment, n[k] = persons.
   *  k = 0 are the babies born so far this year; the last entry holds everybody born 100 or more years before. */
  cohorts(year, sex) {
    const { i, g } = slot(year), s = sexOf(sex), { f, m } = this.#P, a = i * AGES, b = a + AGES, Y = FIRST + i;
    const at = k => (s === 'b' ? f[k] + m[k] : s === 'f' ? f[k] : m[k]);
    const o = { born: new Int16Array(AGES), lo: new Float32Array(AGES), hi: new Float32Array(AGES), n: new Float32Array(AGES) };
    for (let k = 0; k < AGES; k++) {
      o.born[k] = Y - k; o.lo[k] = Math.max(0, k - 1 + g); o.hi[k] = k + g;
      o.n[k] = k === 0 ? g * at(b) : (1 - g) * (at(a + k - 1) + (k === 100 ? at(a + 100) : 0)) + g * at(b + k);
    }
    return o;
  }
  /** Persons born in this calendar year who live here at that moment (including immigrants, without emigrants). 0 before birth, NaN from age 100 on. */
  cohort(born, year, sex) { const c = this.cohorts(year, sex), k = c.born[0] - Math.floor(born); return k < 0 ? 0 : k > 99 ? NaN : c.n[k]; }

  /** Persons between two exact ages, e.g. count(65, Infinity, 2023) or count(0, 41.5, 2023); people are spread evenly within a year of age. */
  count(from, to, year, sex) {
    const p = this.pop(year, sex); let n = 0;
    for (let x = Math.max(0, Math.floor(from)); x < AGES && x < to; x++) n += p[x] * (Math.min(to, x + 1) - Math.max(from, x));
    return n;
  }
  /** Share of the population (0..1) younger than an exact age. */
  younger(age, year, sex) { return this.count(0, age, year, sex) / this.count(0, Infinity, year, sex); }
  /** Median age: half of the people are younger, half are older. */
  median(year, sex) { const p = this.pop(year, sex); let half = 0, x = 0; for (const v of p) half += v / 2; while (half > p[x]) half -= p[x++]; return x + half / p[x]; }

  /** Float32Array(101): deaths per person-year by single year of age, sex 'f', 'm' or 'b' (both, the default). 100 is the open interval 100+. */
  mx(year, sex) {
    const u = this.#M(sexOf(sex)), { i, g } = middle(year), out = new Float32Array(AGES), a = i * AGES, b = g ? a + AGES : a, r = rates();
    for (let x = 0; x < AGES; x++) out[x] = r[u[a + x]] * (1 - g) + r[u[b + x]] * g;
    return out;
  }

  /** Float32Array(101): births per woman and year by single year of age of the mother (ages 10 to 54). Adds up to the total fertility rate. */
  asfr(year) {
    const u = this.#F, { i, g } = middle(year), { n: [, w], step } = this.#pack.asfr, out = new Float32Array(AGES), a = i * w, b = g ? a + w : a;
    for (let x = 0; x < w; x++) out[10 + x] = (u[a + x] * (1 - g) + u[b + x] * g) * step;
    return out;
  }

  /** One indicator at one moment, linear between years. Keys (persons unless stated):
   *  pop (1 July), popf, popm, pop1 (1 January of that year), births, deaths, nat (births - deaths), mig (immigrants - emigrants),
   *  cbr, cdr, cnmr (per 1,000 people), gr (growth in % per year), dens (persons per km2),
   *  med (median age, from the single ages; the UN's printed figure, medUN, is one year too low everywhere, see tools/data/wpp.py),
   *  tfr, nrr (net reproduction rate), mac (mean age at childbearing), srb (boys per 100 girls at birth),
   *  e0, e0f, e0m, e65, e65f, e65m, e80, e80f, e80m (life expectancy in years at birth, 65 and 80),
   *  imr, q5 (deaths before age 1 and age 5 per 1,000 births), q1560, q1560f, q1560m (deaths between 15 and 60 per 1,000 aged 15), d0, d5 (deaths under 1, under 5),
   *  a0, a0f, a0m (years lived in the first year of life by the children who die in it; lifeTable(c.mx(y, 'f'), { sex: 'f', ax0: c.at('a0f', y) }) from
   *  js/demog.js then gives the UN's life expectancy to 0.004 years) */
  at(key, year) {
    if (key === 'pop') return this.total(year);
    if (key === 'popf') return this.total(year, 'f');
    if (key === 'popm') return this.total(year, 'm');
    if (key === 'pop1') return this.total(year - 0.5);
    if (key === 'dens') return this.total(year) / this.area;
    if (key === 'med') return this.median(year);
    if (key === 'nat') return this.at('births', year) - this.at('deaths', year);
    const { at, u, step } = this.#I, r = at.get(key), { i, g } = middle(year), k = r * YEARS + i;
    if (r === undefined) throw new Error(`Unknown indicator "${key}": use one of pop popf popm pop1 nat dens med ${[...at.keys()].join(' ')}`);
    return (u[k] + (g ? (u[k + 1] - u[k]) * g : 0)) * step[r];
  }
  /** Float32Array(151): the indicator for every year 1950..2100. Use at() where every digit counts: Float32 keeps seven. */
  series(key) { return Float32Array.from({ length: YEARS }, (_, i) => this.at(key, FIRST + i)); }

  /** Whole tables for maps and surfaces: 'mx' (deaths per person-year, 'f' 'm' 'b'), 'pop' (persons on 1 January, 152 rows) or 'asfr' (ages 10..54).
   *  {first, rows, cols, age0, values}, values[row * cols + column], one row per year. */
  surface(what, sex) {
    const s = sexOf(sex), out = (rows, cols, age0, f) => ({ first: FIRST, rows, cols, age0, values: Float32Array.from({ length: rows * cols }, (_, k) => f(k)) });
    if (what === 'mx') { const u = this.#M(s), r = rates(); return out(YEARS, AGES, 0, k => r[u[k]]); }
    if (what === 'pop') { const { f, m } = this.#P; return out(YEARS + 1, AGES, 0, k => (s === 'b' ? f[k] + m[k] : s === 'f' ? f[k] : m[k])); }
    if (what === 'asfr') { const u = this.#F, { n, step } = this.#pack.asfr; return out(...n, 10, k => u[k] * step); }
    throw new Error(`Unknown table "${what}": use 'mx', 'pop' or 'asfr'`);
  }

  /** Float32Array(101): net migrants of a calendar year (fractions are rounded) by age at the end of that year. The UN's data files have only the total;
   *  the ages follow from its own bookkeeping: people on 1 January minus the survivors of those who were here a year earlier (the UN adds the migrants
   *  on 31 December). Checked against the ages the UN used for its projection (R package wpp2024, 2023 to 2100): within 3 persons in 99 % of all cases.
   *  At age 0 only the sum of both sexes is as good (the published sex ratio at birth has one decimal), and 100+ is left at 0.
   *  For countries only: in regions and income groups the ages are distorted, because one life table stands for unlike countries. Zeros for the world. */
  netMig(year, sex) {
    if (sexOf(sex) === 'b') { const f = this.netMig(year, 'f'), m = this.netMig(year, 'm'); return f.map((v, i) => v + m[i]); }
    return this.id === 'WLD' ? new Float32Array(AGES) : this.#unexplained(year, sex);
  }
  /** What births and survival leave unexplained between two 1 January figures, by age at the end of the year. */
  #unexplained(year, s) {
    const out = new Float32Array(AGES), y = Math.round(clamp(year, FIRST, LAST)), i = y - FIRST, P = this.#P[s], u = this.#M(s), r = rates(), srb = this.at('srb', y);
    const born = this.at('births', y) * (s === 'f' ? 100 : srb) / (100 + srb), m = x => r[u[i * AGES + x]];
    const a0 = this.at(s === 'f' ? 'a0f' : 'a0m', y), q0 = m(0) / (1 + (1 - a0) * m(0));
    let q = q0, L = 1 - (1 - a0) * q0;            // L = years lived in this age by those who reach it
    out[0] = P[(i + 1) * AGES] - born * L;
    for (let x = 0; x < 99; x++) { const qn = m(x + 1) / (1 + 0.5 * m(x + 1)), Ln = 1 - 0.5 * qn; out[x + 1] = P[(i + 1) * AGES + x + 1] - (P[i * AGES + x] * (1 - q) * Ln) / L; q = qn; L = Ln; }
    return out;                                   // 100+ stays 0: there the difference is the error of pooling all ages above 100
  }

  /** Everything a cohort-component projection needs for one calendar year, in the form demog.project1 takes:
   *    demog.projectYears({ f: c.pop1(2024, 'f'), m: c.pop1(2024, 'm') }, 2024, 77, y => c.rates(y))
   *  comes out at the UN's medium projection for 1 January 2101, to within 0.15 % for nine places in ten and 0.6 % for the worst (Qatar; the UN moves
   *  people on 31 December, project1 all through the year). For the world, migF and migM are not migrants but a small correction that adds up to about
   *  zero: one life table for everybody hides that survival differs between countries, and without it the total for 2101 is off by 1.4 %. */
  rates(year) { return { mxF: this.mx(year, 'f'), mxM: this.mx(year, 'm'), asfr: this.asfr(year), srb: this.at('srb', year), migF: this.#unexplained(year, 'f'), migM: this.#unexplained(year, 'm') }; }

  /** For the tests: do the unpacked tables have the checksums the pipeline wrote? */
  intact() {
    const { pop, mx, asfr, ind } = this.#pack, P = this.#P;
    return sum31(P.f) === pop.h[0] && sum31(P.m) === pop.h[1] && ['f', 'm', 'b'].every((s, i) => sum31(this.#M(s)) === mx.h[i]) && sum31(this.#F) === asfr.h && sum31(this.#I.u) === ind.h;
  }
}

/** Row and fraction between two 1 January figures. */
function slot(year) { const t = clamp(year + 0.5 - FIRST, 0, YEARS), i = Math.min(Math.floor(t), YEARS - 1); return { i, g: t - i }; }
/** Row and fraction between two calendar years. */
function middle(year) { const t = clamp(year - FIRST, 0, YEARS - 1), i = Math.floor(t); return { i, g: t - i }; }

// ------------------------------------------------------------------------------------------------ all places at once

/** Yearly series for every place in one file (0.5 MB): {years, ids, keys, get(id, key) -> Float32Array(151), at(id, key, year)}.
 *  Keys: pop (persons, 1 July), cbr, cdr, tfr, e0, med, mig (persons), gr, q5, mac, e65, u15 and o65 (% of the population under 15, 65 and over).
 *  Units as in Country.at. Two decimals (tfr, gr three). The arrays are shared: do not change them. */
export const indicators = () => once('all', async () => {
  const d = await file('indicators.json'), n = d.keys.length, u = await slowly(seriesRows(d.b, ...d.n)), v = new Float32Array(u.length), tens = new Set(d.tens);
  const row = new Map(d.ids.map((id, i) => [id, i])), col = new Map(d.keys.map((k, i) => [k, i]));
  if (sum31(u) !== d.h) throw new Error('data/indicators.json is damaged');
  for (let r = 0; r < d.n[0]; r++) { const k = r % n, s = d.keys[k] === 'pop' && tens.has(d.ids[(r / n) | 0]) ? 10 : d.steps[k]; for (let i = r * YEARS; i < (r + 1) * YEARS; i++) v[i] = u[i] * s; }
  const get = (id, key) => {
    const i = row.get(id), k = col.get(key);
    if (i === undefined || k === undefined) throw new Error(i === undefined ? `Unknown country id "${id}"` : `Unknown indicator "${key}": use one of ${d.keys.join(' ')}`);
    const a = (i * n + k) * YEARS; return v.subarray(a, a + YEARS);
  };
  const at = (id, key, year) => { const s = get(id, key), { i, g } = middle(year); return g ? s[i] + (s[i + 1] - s[i]) * g : s[i]; };
  return { years: Array.from({ length: YEARS }, (_, i) => FIRST + i), ids: d.ids, keys: d.keys, get, at };
});

// ------------------------------------------------------------------------------------------------ Sweden since 1751, France since 1816

/** Death rates and population by single year of age over the whole series: Human Mortality Database up to hmdTo, then the UN's medium projection.
 *  {id, name, years: [from, to], hmdTo, est (last year that is not a projection), note, caveats}. Years outside are held at the ends. */
export class LongSeries {
  #d; #w;
  constructor(d) { this.#d = d; this.#w = AGES; const { id, name, years, hmdTo, est, note, caveats, territory } = d; Object.assign(this, { id, name, years, hmdTo, est, note, caveats, territory }); }
  #at(year) { const [y0, y1] = this.years, t = clamp(year - y0, 0, y1 - y0), i = Math.floor(t); return { i, g: t - i }; }
  #row(v, year) { const { i, g } = this.#at(year), w = this.#w, a = i * w, b = g ? a + w : a, out = new Float32Array(w); for (let x = 0; x < w; x++) out[x] = v[a + x] * (1 - g) + v[b + x] * g; return out; }
  #one(v, year) { const { i, g } = this.#at(year); return g ? v[i] + (v[i + 1] - v[i]) * g : v[i]; }

  /** Float32Array(101): deaths per person-year, sex 'f', 'm' or 'b' (both, the default). */
  mx(year, sex) { return this.#row(this.#d.mx[sexOf(sex)], year); }
  /** Float32Array(101): people in the middle of the year (person-years lived in that year), 'f', 'm' or nothing for both. */
  pop(year, sex) { const s = sexOf(sex), { f, m } = this.#d.pop; if (s !== 'b') return this.#row(s === 'f' ? f : m, year); const a = this.#row(f, year), b = this.#row(m, year); return a.map((v, i) => v + b[i]); }
  /** Everybody, in persons. */
  total(year, sex) { let n = 0; for (const v of this.pop(year, sex)) n += v; return n; }
  /** Live births in the calendar year. */
  births(year) { return this.#one(this.#d.births, year); }
  /** Deaths in the calendar year. */
  deaths(year) { return this.#one(this.#d.deaths, year); }
  /** Period life expectancy at birth, as published by the source. */
  e0(year, sex) { return this.#one(this.#d.e0[sexOf(sex)], year); }
  /** The whole table as in Country.surface: 'mx' or 'pop'. */
  surface(what, sex) {
    const s = sexOf(sex), d = this.#d, rows = this.years[1] - this.years[0] + 1, v = what === 'mx' ? d.mx[s] : what !== 'pop' ? null : s !== 'b' ? d.pop[s] : d.pop.f.map((x, i) => x + d.pop.m[i]);
    if (!v) throw new Error(`Unknown table "${what}": use 'mx' or 'pop'`);
    return { first: this.years[0], rows, cols: AGES, age0: 0, values: Float32Array.from(v) };
  }
}
const long = name => once('l:' + name, async () => new LongSeries(await load(name)));
/** Sweden 1751..2100. */
export const sweden = () => long('sweden');
/** France 1816..2100 (metropolitan France in the borders of each year). */
export const france = () => long('france');

// ------------------------------------------------------------------------------------------------ the storage format (see tools/data/wpp.py)

/** The scale of the stored death rates: 0, then 1e-8 growing by a factor 1.0005 per step. Built by multiplication, exactly as in the pipeline. */
let scale;
function rates() { if (!scale) { const r = [0, 1e-8]; while (r[r.length - 1] < 3) r.push(r[r.length - 1] * 1.0005); scale = Float64Array.from(r); } return scale; }
const HALF = 1.0002499687578;

class Reader {
  constructor(b64) { this.a = bytes(b64); this.p = 0; }
  /** the next 32 bits, without moving on */
  look() { const { a, p } = this, i = p >>> 3, r = p & 7; return ((((a[i] << 24) | (a[i + 1] << 16) | (a[i + 2] << 8) | a[i + 3]) << r) | (a[i + 4] >>> (8 - r))) >>> 0; }
  bits(n) { if (!n) return 0; const v = this.look() >>> (32 - n); this.p += n; return v; }
  /** a non-negative integer in Rice code with parameter k; twenty ones announce 32 plain bits */
  rice(k) { const q = Math.clz32(~this.look()); if (q >= 20) { this.p += 20; return this.bits(32); } this.p += q + 1; return k ? ((q << k) | this.bits(k)) >>> 0 : q; }
}
const signed = z => (z >>> 1) ^ -(z & 1);
const digits = n => 32 - Math.clz32(n);
const sum31 = u => { let h = 0; for (let i = 0; i < u.length; i++) h = (Math.imul(h, 31) + u[i]) | 0; return h >>> 0; };

/** Year x age table of smooth rates: per row one of four predictions from the two rows above and the cell to the left. */
function surfaceTable(b64, rows, cols, Type) {
  const r = new Reader(b64), U = new Type(rows * cols); let up = new Uint32Array(cols + 1), now = new Uint32Array(cols + 1);
  for (let y = 0, i = 0; y < rows; y++) {
    const mode = r.bits(2), p1 = i - cols, p2 = p1 - cols; let z1 = 0, z2 = 0;
    for (let x = 0; x < cols; x++, i++) {
      const z = (now[x] = r.rice(digits((z1 + z2 + up[x] + up[x + 1]) >>> 3))); z2 = z1; z1 = z;
      let p;
      if (y === 0) p = x ? U[i - 1] : 0;
      else if (y === 1) p = x ? U[p1 + x] + U[i - 1] - U[p1 + x - 1] : U[p1];
      else if (!x) p = mode === 1 ? 2 * U[p1] - U[p2] : U[p1];
      else {
        const u = U[p1 + x], d = U[p1 + x - 1], a = u + U[i - 1] - d;
        if (mode === 0) p = a; else if (mode === 3) p = d + u - U[p2 + x - 1];
        else { const b = U[i - 1] + 2 * (u - d) - (U[p2 + x] - U[p2 + x - 1]); p = mode === 1 ? b : (a + b) >> 1; }
      }
      U[i] = p + signed(z);
    }
    [up, now] = [now, up];
  }
  return U;
}

/** 1 January x age table: a cohort should change by the factor the cohort before it had at the same age; the error made at the previous ages (t) is passed on. */
function cohortTable(b64, rows, cols) {
  const r = new Reader(b64), U = new Int32Array(rows * cols), last = cols - 1; let up = new Uint32Array(cols + 1), now = new Uint32Array(cols + 1);
  const ratio = (a, b, c) => (c > 0 ? Math.floor((a * b) / c + 0.5) : a);
  for (let y = 0, i = 0; y < rows; y++) {
    const mode = r.bits(2), p1 = i - cols, p2 = p1 - cols; let z1 = 0, z2 = 0, t1 = 0, t2 = 0;
    for (let x = 0; x < cols; x++, i++) {
      const z = (now[x] = r.rice(digits((z1 + z2 + up[x] + up[x + 1]) >>> 3))); z2 = z1; z1 = z;
      let p, q = 0;
      if (y === 0) p = x ? U[i - 1] : 0;
      else if (y === 1) p = U[x ? p1 + x - 1 : p1];
      else {
        if (!x) p = q = 2 * U[p1] - U[p2];
        else if (x === last) p = q = ratio(U[p1 + x - 1] + U[p1 + x], U[p1 + x], U[p2 + x - 1] + U[p2 + x]);
        else { q = ratio(U[p1 + x - 1], U[p1 + x], U[p2 + x - 1]); p = q + (mode === 0 ? 0 : mode === 1 ? t1 : mode === 2 ? (t1 + t2) >> 1 : (3 * t1 - t2) >> 1); }
        if (p < 0) p = 0;
      }
      U[i] = p + signed(z);
      t2 = t1; t1 = x ? U[i] - q : 0;
    }
    [up, now] = [now, up];
  }
  return U;
}

/** Rates of both sexes: the first guess weights the rates of women and men with the mid-year population, stored is the difference in steps of the scale. */
function bothTable(b64, F, M, P, rows, cols) {
  const r = new Reader(b64), U = new Uint16Array(rows * cols), R = rates(), k0 = Math.log(1e-8), k1 = Math.log(1.0005); let up = new Uint32Array(cols + 1), now = new Uint32Array(cols + 1);
  for (let y = 0, i = 0; y < rows; y++) {
    let z1 = 0, z2 = 0;
    for (let x = 0; x < cols; x++, i++) {
      const z = (now[x] = r.rice(digits((z1 + z2 + up[x] + up[x + 1]) >>> 3))); z2 = z1; z1 = z;
      const f = P.f[i] + P.f[i + cols], m = P.m[i] + P.m[i + cols], est = f + m > 0 ? (R[F[i]] * f + R[M[i]] * m) / (f + m) : R[F[i]];
      let g = est > 0 ? Math.max(1, Math.round((Math.log(est) - k0) / k1) + 1) : 0;      // close; the comparisons make it exact on every machine
      while (est > R[g] * HALF) g++;
      while (g > 0 && est <= R[g - 1] * HALF) g--;
      U[i] = g + signed(z);
    }
    [up, now] = [now, up];
  }
  return U;
}

/** Rows of yearly values, each predicted from the last value or from the last two. */
const seriesTable = (...a) => atOnce(seriesRows(...a));
function* seriesRows(b64, rows, cols) {
  const r = new Reader(b64), U = new Int32Array(rows * cols);
  for (let y = 0, i = 0; y < rows; y++) {
    const line = r.bits(1); let z1 = 0, z2 = 0;
    for (let x = 0; x < cols; x++, i++) {
      const z = x < 2 ? r.bits(r.bits(5)) : r.rice(digits((z1 + z2) >>> 2)); z2 = x < 2 ? z : z1; z1 = z;
      U[i] = (x === 0 ? 0 : x === 1 || !line ? U[i - 1] : 2 * U[i - 1] - U[i - 2]) + signed(z);
    }
    if (y % 60 === 59) yield;
  }
  return U;
}
