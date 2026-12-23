/**
 * demog.js: the demography behind every chapter.
 *
 * Small pure functions on plain arrays. No dependencies, no DOM; runs in browsers and in Node.
 * It is written to be read: if you want to know what a life table, a population projection or a
 * kinship model really does, the answer is usually about ten lines long and stands below.
 *
 * READING THE ARRAYS
 *   The index is age in completed years ("age last birthday"): mx[30] belongs to people between their
 *   30th and their 31st birthday. The last index is an open group: with 101 entries, index 100 means
 *   "100 and older". Every function accepts any length >= 2.
 *     mx    death rate       deaths per person-year lived at that age
 *     asfr  fertility rate   births per woman-year lived at that age
 *     pop   people           number of persons at that age
 *   Rates are per person and year, never per 1000. srb is the sex ratio at birth, boys per 100 girls.
 *   sex is 'f', 'm' or 'b' (both together).
 *   Inputs are never changed. Results are Float64Arrays, numbers or plain objects.
 *
 * WHAT IS WHERE
 *    1  Life tables              a0 lifeTable exAt lxAt probBetween ageAtSurvival ageAtRemaining sampleDeathAge
 *                                cohortRates mortalityForE0 ...
 *    2  Laws of mortality        gompertz siler gammaGompertz meanFrailty fitGompertz fitSiler ...
 *    3  Comparing populations    crude standardize kitagawa arriaga groupSum ...
 *    4  Fertility                tfr mac grr nrr replacementTFR shiftFertility tempoAdjusted ...
 *    5  Projection, stable theory   project1 projectYears lotkaR stablePop leslie momentum ...
 *    6  Migration                rogersCastro gravity
 *    7  Counting                 lexisBox whipple lincolnPetersen chapman
 *    8  Unfinished stories       kaplanMeier coxTwoGroups
 *    9  Health and other states  multistate simulateStates sullivan
 *   10  Kinship                  kinship
 *   11  Age, period, cohort      apcSurface apcTilt
 *   12  Chance                   rng normal gammaSample poisson binomial simulateLife
 *   13  Small numerical tools    linreg ols interp
 *
 * js/DEMOG.md is the short version with one example per function; tests/demog.test.mjs checks the results
 * against life tables of the United Nations and the Human Mortality Database and against published papers.
 */

const total = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };

/** k arrays of length n in one piece of memory, which is several times faster than k separate ones. */
const columns = (k, n) => {
  const memory = new ArrayBuffer(8 * k * n);
  return Array.from({ length: k }, (_, i) => new Float64Array(memory, 8 * i * n, n));
};

// ================================================================ 1  LIFE TABLES

/**
 * Average age at death of the babies who die in their first year, in years.
 *
 * Infant deaths crowd into the first days and weeks, so the answer is far below one half. It is a piecewise linear
 * function of the infant death rate m0, with the coefficients of the Methods Protocol of the Human Mortality Database
 * (version 6, table 3). For 'b' the mean of the two sexes.
 *
 * rule = 'cd' gives the older rule of Coale & Demeny, pattern West, instead. The United Nations use it for countries
 * without complete registers. It changes life expectancy at birth by a few hundredths of a year at most, except where very
 * many babies die (by 0.16 years in Yemen in 1950).
 *
 * Andreev & Kingkade 2015, Demographic Research 33(13), doi:10.4054/DemRes.2015.33.13; Coale & Demeny 1983, Regional
 * Model Life Tables and Stable Populations.
 *
 * @param {number} m0 death rate at age 0, per person-year
 * @param {'f'|'m'|'b'} [sex]
 * @param {'hmd'|'cd'} [rule]
 */
export function a0(m0, sex = 'b', rule = 'hmd') {
  if (sex === 'b') return (a0(m0, 'f', rule) + a0(m0, 'm', rule)) / 2;
  const f = sex === 'f';
  if (rule === 'cd') {
    let a = 0.3;
    for (let i = 0; i < 20; i++) { const q = rateToProb(m0, a); a = q < 0.1 ? (f ? 0.05 + 3 * q : 0.0425 + 2.875 * q) : f ? 0.35 : 0.33; }
    return a;
  }
  if (f) return m0 < 0.01724 ? 0.14903 - 2.05527 * m0 : m0 < 0.06891 ? 0.04667 + 3.88089 * m0 : 0.31411;
  return m0 < 0.02300 ? 0.14929 - 1.99545 * m0 : m0 < 0.08307 ? 0.02832 + 3.26021 * m0 : 0.29915;
}

/**
 * @typedef {Object} LifeTable
 * @property {number} n         number of age groups; the last one is open
 * @property {number} radix     size of the imaginary birth cohort
 * @property {Float64Array} mx  death rate at age x
 * @property {Float64Array} ax  years lived after birthday x by those who die before birthday x+1, on average
 * @property {Float64Array} qx  probability of dying before birthday x+1, for somebody who reaches birthday x
 * @property {Float64Array} lx  survivors to birthday x
 * @property {Float64Array} dx  deaths between birthdays x and x+1
 * @property {Float64Array} Lx  person-years lived between birthdays x and x+1
 * @property {Float64Array} Tx  person-years lived after birthday x
 * @property {Float64Array} ex  remaining life expectancy at birthday x
 * @property {number} e0        life expectancy at birth
 * @property {number} edagger   life years lost per death: the average remaining life expectancy of those who die
 * @property {number} sd        standard deviation of the age at death
 * @property {number} mode      most common age at death of adults (from age 10, open group left out)
 * @property {number} median    age that half of the cohort reaches
 * @property {number} H         life table entropy, edagger / e0: 0 if all die at the same age, 1 if risk never changes
 */

/**
 * The life table: what one year's death rates would do to an imaginary birth cohort that lived its whole
 * life under them.
 *
 *   q(x) = m(x) / (1 + (1 - a(x)) m(x))        the rate turned into a probability
 *   d(x) = l(x) q(x),  l(x+1) = l(x) - d(x)    deaths and survivors
 *   L(x) = l(x) - (1 - a(x)) d(x)              the dead of the year lived only a(x) of it
 *   T(x) = L(x) + L(x+1) + ...,  e(x) = T(x) / l(x)
 *
 * a(x) = 1/2 except in the first year, see a0(), and in the open last group, where a = 1/m: with a constant
 * risk m the time left is 1/m on average. This is the convention of the Human Mortality Database and of the
 * United Nations' World Population Prospects (which take the older rule for a(0) in some countries).
 *
 * Preston, Heuveline & Guillot 2001, Demography, ch. 3. For edagger: Vaupel & Canudas-Romo 2003, Demography
 * 40(2):201-216; for the mode: Kannisto 2001, Population: An English Selection 13(1):159-171; for H: Leser
 * 1955, Population Studies 9(1):67-71, and Keyfitz 1977, Demography 14(4):411-418.
 *
 * Missing rates (NaN) take the value of the age below; an open group without deaths takes the last positive
 * rate, because nobody lives forever.
 *
 * Fast: a few microseconds. Use it in animation frames.
 *
 * @param {ArrayLike<number>} mx death rates by single year of age, last group open
 * @param {{sex?: 'f'|'m'|'b', radix?: number, ax0?: number}} [options] ax0 overrides a0(m0, sex)
 * @returns {LifeTable}
 */
export function lifeTable(mx, { sex = 'b', radix = 1, ax0 } = {}) {
  const n = mx.length, w = n - 1; // w for omega: the open last group
  const [m, ax, qx, lx, dx, Lx, Tx, ex] = columns(8, n);

  for (let x = 0; x < n; x++) m[x] = mx[x] >= 0 ? mx[x] : x ? m[x - 1] : 0;
  if (!(m[w] > 0)) { let x = w; while (x > 0 && !(m[x] > 0)) x--; m[w] = m[x] || 1; }

  // downwards through life: who dies, who is left, how many years were lived
  let l = radix;
  for (let x = 0; x < w; x++) {
    let a = x ? 0.5 : ax0 ?? a0(m[0], sex), q = m[x] / (1 + (1 - a) * m[x]);
    if (q > 1) { q = 1; a = 1 / m[x]; } // such a high rate that nobody sees the next birthday
    const d = l * q;
    ax[x] = a; qx[x] = q; lx[x] = l; dx[x] = d; Lx[x] = l - (1 - a) * d;
    l -= d;
  }
  ax[w] = 1 / m[w]; qx[w] = 1; lx[w] = l; dx[w] = l; Lx[w] = l / m[w];

  // upwards again: years still ahead
  for (let x = w, T = 0; x >= 0; x--) { T += Lx[x]; Tx[x] = T; ex[x] = lx[x] > 0 ? T / lx[x] : 0; }

  // how unequal are the ages at death?
  const e0 = ex[0];
  let lost = dx[w] * ex[w], spread = dx[w] * ((w + ax[w] - e0) ** 2 + ax[w] ** 2);
  for (let x = 0; x < w; x++) {
    const a = ax[x], off = x + a - e0;
    lost += dx[x] * (ex[x] + a * (ex[x + 1] - ex[x])); // life expectancy at the average moment of death
    spread += dx[x] * (off * off + a / (2 - a) - a * a); // between ages + within the year (1/12 if a = 1/2)
  }
  const edagger = lost / radix;
  const lt = {
    n, radix, mx: m, ax, qx, lx, dx, Lx, Tx, ex,
    e0, edagger, sd: Math.sqrt(spread / radix), mode: adultMode(dx), median: 0, H: edagger / e0,
  };
  lt.median = ageAtSurvival(lt, 0.5);
  return lt;
}

/** Peak of the deaths at ages 10 and over, placed inside its year by a parabola through three points (Kannisto 2001). */
function adultMode(dx) {
  const w = dx.length - 1, first = Math.min(10, w - 1);
  let k = first;
  for (let x = first + 1; x < w; x++) if (dx[x] > dx[k]) k = x;
  if (k === first || k === w - 1) return k + 0.5;
  const up = dx[k] - dx[k - 1], down = dx[k] - dx[k + 1];
  return up + down > 0 ? k + up / (up + down) : k + 0.5;
}

// Deaths inside one year of age. They are spread evenly (a = 1/2), except in the first year, where they crowd
// towards birth: the share s of them is complete after s^k years, k = (1 - a) / a. That makes the average
// exactly a, so everything below agrees with the table to the last digit.
const whenDead = (a, share) => (a === 0.5 ? share : share ** ((1 - a) / a));
const shareDead = (a, time) => (a === 0.5 ? time : time ** (a / (1 - a)));

/** Survivors at any exact age, also between birthdays and beyond the last one. Same unit as the radix. */
export function lxAt(lt, age) {
  const w = lt.n - 1;
  if (!(age > 0)) return lt.lx[0];
  if (age >= w) return lt.lx[w] * Math.exp(-lt.mx[w] * (age - w));
  const x = Math.floor(age);
  return lt.lx[x] - lt.dx[x] * shareDead(lt.ax[x], age - x);
}

/** Remaining life expectancy at any exact age, in years. */
export function exAt(lt, age) {
  const w = lt.n - 1;
  if (!(age > 0)) return lt.ex[0];
  if (age >= w) return lt.ex[w];
  const x = Math.floor(age), t = age - x, a = lt.ax[x], dead = shareDead(a, t);
  const alive = lt.lx[x] - lt.dx[x] * dead;
  const restOfYear = lt.lx[x] * (1 - t) - lt.dx[x] * (1 - a) * (1 - t * dead); // integral of l from t to 1
  return alive > 0 ? (lt.Tx[x + 1] + restOfYear) / alive : 0;
}

/** Probability that somebody who is `from` years old lives to the age `to`: l(to) / l(from). */
export function probBetween(lt, from, to) {
  const alive = lxAt(lt, from);
  return alive > 0 ? lxAt(lt, to) / alive : 0;
}

/** Exact age at which the survivors have fallen to `level` (in units of the radix). */
function ageAtLevel(lt, level) {
  const w = lt.n - 1, { lx, dx } = lt;
  if (level >= lx[0]) return 0;
  if (level <= lx[w]) return lx[w] > 0 ? w + Math.log(lx[w] / level) / lt.mx[w] : w;
  let lo = 0, hi = w; // lx[lo] >= level > lx[hi]
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (lx[mid] >= level) lo = mid; else hi = mid; }
  return lo + whenDead(lt.ax[lo], (lx[lo] - level) / dx[lo]);
}

/** The age that a share p of the newborns reaches: ageAtSurvival(lt, 0.5) is the median age at death. */
export const ageAtSurvival = (lt, p) => ageAtLevel(lt, p * lt.lx[0]);

/**
 * Turns a random number into an age at death, for somebody who is alive at age `from`.
 *
 * u is the share of the cohort that dies earlier: u = 0 dies at once, u = 0.5 dies at the median age. For a
 * crowd without sampling noise use u = (i + 0.5) / N for i = 0 ... N-1. The average of the results is e(from).
 *
 * @param {LifeTable} lt
 * @param {number} u number from 0 up to, not including, 1
 * @param {number} [from] age already reached
 */
export const sampleDeathAge = (lt, u, from = 0) => Math.max(from, ageAtLevel(lt, lxAt(lt, from) * (1 - u)));

/**
 * The exact age at which `years` of life are left on average: the moving threshold of old age.
 *
 * Sanderson & Scherbov 2010, Science 329(5997):1287-1288, call people old from the age at which remaining life
 * expectancy is 15 years. Life expectancy can rise in early childhood; the answer is the highest crossing.
 * Stays within 0 and the start of the open group.
 */
export function ageAtRemaining(lt, years = 15) {
  let x = lt.n - 1;
  if (lt.ex[x] >= years) return x;
  while (x > 0 && lt.ex[x - 1] < years) x--;
  if (x === 0) return 0;
  let lo = x - 1, hi = x;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (exAt(lt, mid) >= years) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/** Death rates of women and men together: the average weighted by the number of women and men at each age. */
export function mixSexes(mxF, mxM, popF, popM) {
  return Float64Array.from(mxF, (f, x) => {
    const n = popF[x] + popM[x];
    return n > 0 ? (f * popF[x] + mxM[x] * popM[x]) / n : (f + mxM[x]) / 2;
  });
}

/** Rate to probability over n years: q = n m / (1 + (n - a) m), a = years lived in the interval by those who die. */
export const rateToProb = (m, a = 0.5, n = 1) => Math.min(1, (n * m) / (1 + (n - a) * m));

/** Probability to rate, the way back: m = q / (n - (n - a) q). */
export const probToRate = (q, a = 0.5, n = 1) => q / (n - (n - a) * q);

/**
 * Moves a whole set of death rates up or down while keeping its character: Brass's relational model with one parameter.
 *
 * The odds of having died by age x are multiplied by the same number at every age, theta = e^(2 level). For the death
 * rates this means
 *     m'(x) = theta m(x) / (l(x) + theta (1 - l(x))),
 * the full factor theta in childhood, and less and less of it towards the oldest ages. That is how mortality has
 * mostly fallen in history. (The factor 2 is Brass's: he worked with half the logarithm of the odds.)
 *
 * Brass 1971, On the scale of mortality, in: Brass (ed.), Biological Aspects of Demography.
 *
 * @param {ArrayLike<number>|LifeTable} mx death rates, or their life table (saves time in loops)
 * @param {number} level 0 = no change, negative = people live longer, positive = shorter
 * @param {'f'|'m'|'b'} [sex]
 * @returns {Float64Array} new death rates
 */
export function relational(mx, level, sex = 'b') {
  const lt = mx.lx ? mx : lifeTable(mx, { sex }), w = lt.n - 1, theta = Math.exp(2 * level);
  return Float64Array.from(lt.mx, (m, x) => {
    const alive = (lt.lx[x] + (x < w ? lt.lx[x + 1] : 0)) / 2 / lt.radix; // l in the middle of the year
    return (theta * m) / (alive + theta * (1 - alive));
  });
}

/**
 * Death rates with a chosen life expectancy at birth: relational() with the level found by trial. For sliders and
 * projections. The further away the target, the more the result is a model and the less it is the country.
 *
 * @param {ArrayLike<number>} mx
 * @param {number} e0 life expectancy at birth you want, in years
 * @param {'f'|'m'|'b'} [sex]
 * @returns {Float64Array}
 */
export function mortalityForE0(mx, e0, sex = 'b') {
  const base = lifeTable(mx, { sex }), gap = level => lifeTable(relational(base, level), { sex }).e0 - e0;
  let lo = -7, hi = 4, fLo = gap(lo), fHi = gap(hi), level = 0, f = base.e0 - e0; // gap falls as the level rises
  if (fLo <= 0) return relational(base, lo);
  if (fHi >= 0) return relational(base, hi);
  for (let i = 0; i < 60 && Math.abs(f) > 1e-10; i++) { // two secant steps, then a bisection, and so on
    if (f > 0) { lo = level; fLo = f; } else { hi = level; fHi = f; }
    level = i % 3 === 2 ? (lo + hi) / 2 : lo + (fLo * (hi - lo)) / (fLo - fHi);
    f = gap(level);
  }
  return relational(base, level);
}

/**
 * The rates that one generation really met: along the diagonal of the Lexis diagram, one step older every year.
 *
 * Somebody born at the moment `birth` is x years old from birth + x to birth + x + 1, a time that usually touches two
 * calendar years. Their rates are averaged by the time spent in each. Works for death rates (then lifeTable() of the result
 * is a cohort life table) and for birth rates (then tfr() is the completed fertility of the cohort).
 *
 * @param {(year: number) => ArrayLike<number>} ratesOf rates by age in a calendar year, for example y => country.mx(y, 'f')
 * @param {number} birth in calendar years, 1965.5 = middle of 1965
 * @param {number} [n] number of ages
 */
export function cohortRates(ratesOf, birth, n = 101) {
  const year = Math.floor(birth), late = birth - year, out = new Float64Array(n);
  for (let x = 0, now = ratesOf(year); x < n; x++) {
    const next = ratesOf(year + x + 1);
    out[x] = now[x] * (1 - late) + next[x] * late;
    now = next;
  }
  return out;
}

// ================================================================ 2  LAWS OF MORTALITY
// Hazards mu(x) at exact age x. The rate mx[x] averages the hazard over the year between two birthdays, so
// compare it with mu(x + 0.5) and draw it there.

const NOBODY_DIED = 1e-5; // rates up to here are gaps in the data, not risks; the fits leave them out

/** Gompertz's law: the risk of death grows exponentially with age, mu(x) = a e^(b x). (Gompertz 1825, Phil. Trans. R. Soc. 115:513-583) */
export const gompertz = (x, a, b) => a * Math.exp(b * x);

/** Survivors under Gompertz's law: S(x) = exp(-(a/b) (e^(b x) - 1)). */
export const gompertzS = (x, a, b) => Math.exp(-cumulative(x, a, b));

const cumulative = (x, a, b) => (b ? (a / b) * Math.expm1(b * x) : a * x); // hazard added up from 0 to x

/**
 * Turns a random number u (0 to 1) into an age at death under Gompertz's law: the age that a share u does not reach. For
 * somebody with frailty z use a z instead of a.
 */
export const gompertzDeathAge = (u, a, b) => (b ? Math.log1p((-b / a) * Math.log1p(-u)) / b : -Math.log1p(-u) / a);

/**
 * Life expectancy at birth under Gompertz's law, exactly: e0 = (1/b) e^(a/b) E1(a/b), with the exponential
 * integral E1. For a << b close to (ln(b/a) - 0.5772) / b.
 */
export const gompertzE0 = (a, b) => (b > 1e-9 ? expE1(a / b) / b : 1 / a);

/** e^z E1(z), by its power series for small z and by a continued fraction for large z. */
function expE1(z) {
  if (z <= 1) {
    let sum = -0.5772156649015329 - Math.log(z), term = 1;
    for (let k = 1; k < 30; k++) { term *= -z / k; sum -= term / k; }
    return Math.exp(z) * sum;
  }
  let b = z + 1, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 300; i++) {
    const p = -i * i;
    b += 2; d = 1 / (p * d + b); c = b + p / c;
    h *= c * d;
    if (Math.abs(c * d - 1) < 1e-15) break;
  }
  return h;
}

/**
 * Fits Gompertz's law to death rates between two ages: a straight line through log m(x), placed at x + 1/2.
 *
 * Without weights every age counts the same. With the number of deaths at each age as weights the result comes
 * close to the maximum likelihood fit, and thin data at the oldest ages stop pulling on the line. Rates below 1 in 100,000
 * are left out: no age is that safe, such numbers mean that nobody happened to die.
 *
 * @param {ArrayLike<number>} mx
 * @param {number} [x0] first age used
 * @param {number} [x1] last age used
 * @param {ArrayLike<number>} [weights] by age, same index as mx
 * @returns {{a: number, b: number, doubling: number, r2: number}} doubling = years in which the risk doubles, ln 2 / b
 */
export function fitGompertz(mx, x0 = 35, x1 = 90, weights) {
  const ages = [], logs = [], w = [];
  for (let x = x0; x <= x1 && x < mx.length; x++) {
    if (mx[x] > NOBODY_DIED) { ages.push(x + 0.5); logs.push(Math.log(mx[x])); w.push(weights ? weights[x] : 1); }
  }
  const { intercept, slope, r2 } = linreg(ages, logs, w);
  return { a: Math.exp(intercept), b: slope, doubling: Math.LN2 / slope, r2 };
}

/**
 * Siler's law: three causes of danger added up. A risk of childhood that wears off, a risk that never changes,
 * and Gompertz's risk of ageing: mu(x) = a1 e^(-b1 x) + a2 + a3 e^(b3 x).
 *
 * Siler 1979, Ecology 60(4):750-757.
 */
export const siler = (x, { a1, b1, a2, a3, b3 }) => a1 * Math.exp(-b1 * x) + a2 + a3 * Math.exp(b3 * x);

/**
 * Fits Siler's law to a whole set of death rates, by least squares on the log scale (Levenberg-Marquardt).
 *
 * The hazard is averaged over each year of age before it is compared with m(x), because in the first year of life it falls
 * too steeply for a midpoint. Left out are the open last group and, as in fitGompertz, rates below 1 in 100,000. The law
 * knows nothing of the extra risk of young adults, so expect a gap there.
 *
 * @param {ArrayLike<number>} mx
 * @param {{from?: number, to?: number, weights?: ArrayLike<number>}} [o] ages used; weights by age, same index as mx
 * @returns {{a1: number, b1: number, a2: number, a3: number, b3: number, rmse: number}} rmse = typical distance on the log
 *          scale: 0.1 is about 10%
 */
export function fitSiler(mx, { from = 0, to = mx.length - 2, weights } = {}) {
  const ages = [], y = [], w = [];
  for (let x = from; x <= to; x++) if (mx[x] > NOBODY_DIED) { ages.push(x); y.push(Math.log(mx[x])); w.push(weights ? weights[x] : 1); }

  // the three terms averaged over [x, x+1), and their derivatives with respect to the logs of the five parameters
  const model = (p, row) => {
    const [a1, b1, a2, a3, b3] = p.map(Math.exp), fall = -Math.expm1(-b1), rise = Math.expm1(b3);
    let sse = 0;
    ages.forEach((x, i) => {
      const h1 = (a1 * Math.exp(-b1 * x) * fall) / b1, h3 = (a3 * Math.exp(b3 * x) * rise) / b3, h = h1 + a2 + h3, miss = y[i] - Math.log(h);
      sse += w[i] * miss * miss;
      row?.([h1 / h, (h1 / h) * (b1 * ((1 - fall) / fall - x) - 1), a2 / h, h3 / h, (h3 / h) * (b3 * (x + (rise + 1) / rise) - 1)], miss, w[i]);
    });
    return sse;
  };

  // a first guess: Gompertz's law for the old, the lowest rate for the middle
  const old = fitGompertz(mx, Math.max(from, 40), Math.min(to, 90), weights);
  const calm = Math.min(...ages.filter(x => x >= 5 && x <= 40).map(x => mx[x]), mx[from] || Infinity);
  let p = [mx[from] * 1.5, 1, calm * 0.5, old.a, old.b].map(v => Math.log(Math.max(v, 1e-9)));
  let sse = model(p), damping = 1e-2;
  for (let round = 0, done = false; round < 200 && !done; round++) {
    const A = Array.from({ length: 5 }, () => new Float64Array(5)), g = new Float64Array(5);
    model(p, (J, miss, k) => { for (let i = 0; i < 5; i++) { g[i] += k * J[i] * miss; for (let j = 0; j < 5; j++) A[i][j] += k * J[i] * J[j]; } });
    done = true;
    for (let attempt = 0; attempt < 12; attempt++) {
      const step = solve(A.map((r, i) => r.map((v, j) => (i === j ? v * (1 + damping) + 1e-12 : v))), g);
      const next = p.map((v, i) => v + Math.max(-1.5, Math.min(1.5, step[i]))), s = model(next);
      if (s < sse) { done = sse - s < 1e-13 * sse; p = next; sse = s; damping /= 5; break; }
      damping *= 4;
    }
  }
  const [a1, b1, a2, a3, b3] = p.map(Math.exp);
  return { a1, b1, a2, a3, b3, rmse: Math.sqrt(sse / total(w)) };
}

/**
 * Death rate of a population whose members differ in frailty.
 *
 * Everybody follows z a e^(b x), a Gompertz curve multiplied by a personal constant z ("frailty"), which is
 * gamma distributed at birth with mean 1 and variance s2. The frail die first, so the average frailty of the
 * survivors falls and the rate of the population bends away from every individual curve,
 *     mu(x) = a e^(b x) / (1 + s2 (a/b) (e^(b x) - 1)),
 * towards a plateau at b / s2. With s2 = 0 it is Gompertz's law.
 *
 * Vaupel, Manton & Stallard 1979, Demography 16(3):439-454.
 *
 * @param {number} x exact age
 * @param {number} a individual hazard at age 0 for z = 1
 * @param {number} b individual rate of ageing, per year
 * @param {number} s2 variance of frailty at birth
 */
export const gammaGompertz = (x, a, b, s2) => gompertz(x, a, b) * meanFrailty(x, a, b, s2);

/** Survivors of such a population: S(x) = (1 + s2 H(x))^(-1/s2), with H(x) = (a/b)(e^(b x) - 1). */
export const gammaGompertzS = (x, a, b, s2) => {
  const H = cumulative(x, a, b);
  return s2 > 1e-9 ? Math.exp(-Math.log1p(s2 * H) / s2) : Math.exp(-H);
};

/** Average frailty of those still alive at age x: 1 / (1 + s2 H(x)). Starts at 1 and falls. */
export const meanFrailty = (x, a, b, s2) => 1 / (1 + s2 * cumulative(x, a, b));

/**
 * A population made of a few distinct groups, each with its own Gompertz curve: the rate of the whole is the
 * average of the group rates, weighted by who is still alive.
 *
 * Vaupel & Yashin 1985, The American Statistician 39(3):176-185, "Heterogeneity's ruses".
 *
 * @param {number} x exact age
 * @param {{w: number, a: number, b: number}[]} groups w = share at birth
 * @returns {{hazard: number, S: number, shares: number[]}} rate and survivors of the whole; shares among the survivors
 */
export function mixture(x, groups) {
  const alive = groups.map(g => g.w * gompertzS(x, g.a, g.b)), S = total(alive);
  const shares = alive.map(v => (S > 0 ? v / S : 0));
  return { hazard: groups.reduce((s, g, i) => s + shares[i] * gompertz(x, g.a, g.b), 0), S: S / total(groups.map(g => g.w)), shares };
}

// ================================================================ 3  COMPARING POPULATIONS

/** Crude rate: all events divided by all people, i.e. the average of the age-specific rates weighted by age structure. */
export function crude(rates, pop) {
  let events = 0, people = 0;
  for (let x = 0; x < rates.length; x++) { events += rates[x] * pop[x]; people += pop[x]; }
  return people > 0 ? events / people : 0;
}

/**
 * Directly standardised rate: the crude rate a population would have with its own age-specific rates but with
 * somebody else's age structure. Two populations given the same `standardPop` can be compared.
 */
export const standardize = (rates, standardPop) => crude(rates, standardPop);

/**
 * Splits the difference between two crude rates, B minus A, into a part due to different rates and a part due
 * to different age structures. With c(x) = share of the population at age x:
 *
 *     crude(B) - crude(A) = sum (rB - rA) (cA + cB) / 2  +  sum (cB - cA) (rA + rB) / 2
 *                                rate effect                     composition effect
 *
 * Nothing is left over, and exchanging A and B only flips the sign.
 *
 * Kitagawa 1955, Journal of the American Statistical Association 50(272):1168-1194.
 *
 * @returns {{total: number, rate: number, composition: number, byAge: {rate: Float64Array, composition: Float64Array}}}
 */
export function kitagawa(ratesA, popA, ratesB, popB) {
  const n = ratesA.length, NA = total(popA), NB = total(popB);
  const rate = new Float64Array(n), composition = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    const cA = popA[x] / NA, cB = popB[x] / NB;
    rate[x] = ((ratesB[x] - ratesA[x]) * (cA + cB)) / 2;
    composition[x] = ((cB - cA) * (ratesA[x] + ratesB[x])) / 2;
  }
  const r = total(rate), c = total(composition);
  return { total: r + c, rate: r, composition: c, byAge: { rate, composition } };
}

/**
 * Which ages gave us the years? Contribution of every age to the difference in life expectancy e0(B) - e0(A).
 *
 * For somebody who reaches birthday x in A, moving to the risks of B at this age alone changes the years lived
 * within the age, and saves a few people more, each of whom then lives on for eB(x+1) years:
 *
 *     D(x) = lA(x) { [LB(x)/lB(x) - LA(x)/lA(x)] + [qA(x) - qB(x)] eB(x+1) }
 *
 * The same as Arriaga's formula, rearranged. The contributions add up to the difference exactly. The result
 * depends a little on which population is A; { symmetric: true } averages both directions.
 *
 * Arriaga 1984, Demography 21(1):83-96.
 *
 * @param {LifeTable} ltA
 * @param {LifeTable} ltB
 * @returns {Float64Array} years of life expectancy by single age
 */
export function arriaga(ltA, ltB, { symmetric = false } = {}) {
  const n = ltA.n, w = n - 1, out = new Float64Array(n);
  for (let x = 0; x < w; x++) {
    const livedA = 1 - (1 - ltA.ax[x]) * ltA.qx[x], livedB = 1 - (1 - ltB.ax[x]) * ltB.qx[x];
    out[x] = (ltA.lx[x] / ltA.radix) * (livedB - livedA + (ltA.qx[x] - ltB.qx[x]) * ltB.ex[x + 1]);
  }
  out[w] = (ltA.lx[w] / ltA.radix) * (ltB.ex[w] - ltA.ex[w]);
  if (symmetric) { const back = arriaga(ltB, ltA); for (let x = 0; x < n; x++) out[x] = (out[x] - back[x]) / 2; }
  return out;
}

/** Adds up a by-age array between edges: groupSum(a, [0, 1, 15, 65]) gives 0, 1-14, 15-64 and 65+. */
export function groupSum(arr, edges) {
  const out = new Float64Array(edges.length);
  for (let g = 0; g < edges.length; g++) for (let x = edges[g], end = edges[g + 1] ?? arr.length; x < end; x++) out[g] += arr[x];
  return out;
}

/**
 * Number of people between two exact ages, which may lie between birthdays (people are spread evenly within a
 * year of age). The open last group counts in full as soon as `to` is beyond its beginning.
 */
export function popBetween(pop, from = 0, to = Infinity) {
  const w = pop.length - 1;
  let s = to > w && from <= w ? pop[w] : 0;
  for (let x = Math.max(0, Math.floor(from)); x < Math.min(w, to); x++) s += pop[x] * (Math.min(to, x + 1) - Math.max(from, x));
  return s;
}

/** The age below which a share p of the population is: ageQuantile(pop, 0.5) is the median age. */
export function ageQuantile(pop, p = 0.5) {
  const target = p * total(pop);
  let below = 0;
  for (let x = 0; x < pop.length; x++) {
    if (below + pop[x] >= target) return pop[x] > 0 ? x + (target - below) / pop[x] : x;
    below += pop[x];
  }
  return pop.length;
}

/** Median age: half of the people are younger, half are older. */
export const medianAge = pop => ageQuantile(pop, 0.5);

/** Index of dissimilarity between two age structures: the share of people who would have to change their age, 0 to 1. */
export function dissimilarity(popA, popB) {
  const NA = total(popA), NB = total(popB);
  let s = 0;
  for (let x = 0; x < popA.length; x++) s += Math.abs(popA[x] / NA - popB[x] / NB);
  return s / 2;
}

// ================================================================ 4  FERTILITY

/** Total fertility rate: children per woman if this year's rates held for a whole reproductive life. */
export const tfr = asfr => total(asfr);

/** Mean age at childbearing, from the rates (so the age structure of women does not matter). A rate at age x sits at x + 1/2. */
export function mac(asfr) {
  let s = 0, sx = 0;
  for (let x = 0; x < asfr.length; x++) { s += asfr[x]; sx += asfr[x] * (x + 0.5); }
  return s > 0 ? sx / s : NaN;
}

/** Standard deviation of the age at childbearing, in years. */
export function sdac(asfr) {
  const m = mac(asfr);
  let s = 0, v = 0;
  for (let x = 0; x < asfr.length; x++) { s += asfr[x]; v += asfr[x] * (x + 0.5 - m) ** 2; }
  return Math.sqrt(v / s);
}

const girlShare = srb => 100 / (100 + srb);

/** Gross reproduction rate: daughters per woman, before anybody dies. */
export const grr = (asfr, srb = 105) => total(asfr) * girlShare(srb);

/**
 * Net reproduction rate: daughters per newborn girl, counting those who do not live to have them.
 * R0 = sum f(x) L(x) / l(0) x share of girls. Above 1 each generation is larger than the one before.
 */
export function nrr(asfr, ltF, srb = 105) {
  let s = 0;
  for (let x = 0; x < asfr.length; x++) s += asfr[x] * ltF.Lx[x];
  return (s / ltF.radix) * girlShare(srb);
}

/** The total fertility rate that replaces a generation exactly (R0 = 1), with this age pattern, mortality and sex ratio. */
export const replacementTFR = (asfrShape, ltF, srb = 105) => total(asfrShape) / nrr(asfrShape, ltF, srb);

/**
 * Reshapes a fertility schedule: another level, later or earlier, more spread out or more concentrated.
 *
 * The births of each age are moved as a block and cut at the birthdays they land between, so none get lost.
 * A pure shift moves the mean age by exactly `shift`; a stretch keeps it to within 0.01 years.
 *
 * @param {ArrayLike<number>} asfr
 * @param {{tfr?: number, shift?: number, spread?: number}} [change] new total; years later (+) or earlier (-);
 *        factor for the distance from the mean age
 */
export function shiftFertility(asfr, { tfr: level, shift = 0, spread = 1 } = {}) {
  const n = asfr.length, out = new Float64Array(n), now = total(asfr);
  if (!(now > 0)) return out;
  const scale = level === undefined ? 1 : level / now, centre = mac(asfr), width = Math.max(spread, 1e-3);
  for (let x = 0; x < n; x++) {
    if (!asfr[x]) continue;
    const lo = centre + (x - centre) * width + shift, hi = lo + width;
    for (let y = Math.floor(lo); y < hi; y++) {
      const part = (Math.min(hi, y + 1) - Math.max(lo, y)) / width;
      out[Math.max(0, Math.min(n - 1, y))] += asfr[x] * scale * part;
    }
  }
  return out;
}

// Childbearing ages of the model curves: 12 up to the 56th birthday.
const FERTILE = [12, 56];

/** Rates from a density over age, tuned until the finished single-year schedule has the mean and spread asked for. */
function modelFertility(density, { tfr: level = 2.1, mac: mean = 29, sd = 6, n = 101 } = {}) {
  const out = new Float64Array(n), [from, to] = FERTILE;
  let m = mean, s = sd;
  for (let round = 0; round < 60; round++) {
    const logs = density(m, s);
    let sum = 0, top = -Infinity;
    for (let x = from; x < to; x++) top = Math.max(top, (out[x] = logs(x + 0.5)));
    for (let x = from; x < to; x++) sum += out[x] = Math.exp(out[x] - top);
    for (let x = from; x < to; x++) out[x] *= level / sum;
    if (!(level > 0)) break;
    const offMean = mean - mac(out), offSd = sd / sdac(out);
    if (Math.abs(offMean) + Math.abs(offSd - 1) < 1e-10) break;
    m = Math.min(to - 1, Math.max(from + 1, m + offMean)); s = Math.min(20, Math.max(0.3, s * offSd));
  }
  return out;
}

/**
 * A smooth fertility schedule in the shape of a gamma curve starting at age 12: a steep rise and a long tail.
 * Simple and well known; betaFertility() is closer to real schedules.
 *
 * Hoem et al. 1981, Demography 18(2):231-244, compare such curves.
 *
 * @param {{tfr?: number, mac?: number, sd?: number, n?: number}} [o] children per woman, mean age, standard deviation
 */
export const gammaFertility = o => modelFertility((m, s) => {
  const k = ((m - FERTILE[0]) / s) ** 2, scale = (s * s) / (m - FERTILE[0]);
  return age => (k - 1) * Math.log(age - FERTILE[0]) - (age - FERTILE[0]) / scale;
}, o);

/**
 * A smooth fertility schedule in the shape of a beta curve between the ages of 12 and 56, nearly symmetric when the mean
 * age is above 30. Given the right mean and spread it puts 4% of the births at a wrong age, the gamma curve 8% (median of
 * the 161 countries with more than a million people, compared with the UN schedules for 2023).
 *
 * @param {{tfr?: number, mac?: number, sd?: number, n?: number}} [o] children per woman, mean age, standard deviation
 */
export const betaFertility = o => modelFertility((m, s) => {
  const [lo, hi] = FERTILE, u = (m - lo) / (hi - lo), k = Math.max(0.5, (u * (1 - u)) / (s / (hi - lo)) ** 2 - 1);
  return age => (u * k - 1) * Math.log(age - lo) + ((1 - u) * k - 1) * Math.log(hi - age);
}, o);

/**
 * Tempo-adjusted total fertility: what the rate would have been had women not postponed births this year,
 * TFR* = TFR / (1 - r). r is the rise of the mean age at birth, in years of age per calendar year.
 *
 * Meant to be applied to first, second, third ... births separately and then added up; one step for all births
 * together is an approximation. If instead every generation has its children g years later than the generation
 * born a year earlier, the period mean age rises by r = g / (1 + g) a year.
 *
 * Bongaarts & Feeney 1998, Population and Development Review 24(2):271-291.
 */
export const tempoAdjusted = (rate, r) => rate / (1 - r);

// ================================================================ 5  PROJECTION AND STABLE POPULATIONS

/** Share of the people aged x now who are alive a year later. The last closed group and the open group merge. */
const survive = (lt, x) => {
  const { n, Lx, Tx } = lt, open = x >= n - 2, from = open ? Tx[n - 2] : Lx[x];
  return from > 0 ? (open ? Tx[n - 1] : Lx[x + 1]) / from : 0;
};

/**
 * Survival of whole age groups over one year, from a life table.
 *
 * People aged x now are anywhere between birthdays x and x+1; a year later L(x+1) / L(x) of them are left. For the last
 * closed group and the open group together it is T(w) / T(w-1). Of the babies born during the year, L(0) / l(0) are
 * alive at its end.
 *
 * @returns {{s: Float64Array, birth: number}} s[x] = share of group x alive a year later
 */
export const survivalRatios = lt => ({ s: Float64Array.from(lt.Lx, (_, x) => survive(lt, x)), birth: lt.Lx[0] / lt.radix });

/**
 * One year of population projection by the cohort-component method: survive, give birth, move.
 *
 *   1. Everybody ages by one year; those who die are left behind (survivalRatios).
 *   2. Births = sum over ages of asfr(x) times the average number of women at age x during the year. They are
 *      split into girls and boys, and L(0)/l(0) of them live to see the end of the year.
 *   3. Half of the net migrants arrive at the start, so they age, have children and die like everybody else; the other
 *      half arrive at the end. With early = 0 all of them come at the end, as in the projections of the United Nations.
 *
 * What comes out balances exactly: new total = old total + births - deaths + mig. Fed with the rates of UN World
 * Population Prospects 2024 it reproduces the UN's own next year to within 0.01% (world, 2022 to 2023).
 *
 * Preston, Heuveline & Guillot 2001, Demography, ch. 6; United Nations 2024, WPP Methodology.
 *
 * @param {{f: ArrayLike<number>, m: ArrayLike<number>}} pop women and men by age
 * @param {Object} rates
 * @param {ArrayLike<number>} [rates.mxF] death rates of women; or give a finished life table as rates.ltF
 * @param {ArrayLike<number>} [rates.mxM] death rates of men; or rates.ltM
 * @param {ArrayLike<number>} rates.asfr births per woman by age
 * @param {number} [rates.srb] boys per 100 girls at birth
 * @param {ArrayLike<number>} [rates.migF] net migrants during the year by age, women (may be negative)
 * @param {ArrayLike<number>} [rates.migM] the same for men
 * @param {number} [rates.early] share of the migrants who arrive at the start of the year
 * @returns {{f: Float64Array, m: Float64Array, births: number, deaths: number, mig: number}}
 */
export function project1(pop, { mxF, mxM, ltF, ltM, asfr, srb = 105, migF, migM, early = 0.5 }) {
  const n = pop.f.length, w = n - 1;
  let births = 0, before = 0, after = 0, mig = 0;
  // net migrants come and go, but nobody can leave who is not there
  const move = (people, migrants, share) => {
    for (let x = 0; x < n; x++) { const next = Math.max(0, people[x] + share * migrants[x]); mig += next - people[x]; people[x] = next; }
  };
  const age = (start, lt, migrants) => {
    let now = start;
    before += total(start);
    if (migrants && early) move((now = Float64Array.from(start)), migrants, early);
    const next = new Float64Array(n);
    for (let x = 0; x < w; x++) next[x + 1] = now[x] * survive(lt, x);
    next[w] += now[w] * survive(lt, w);
    return [now, next];
  };
  ltF ??= lifeTable(mxF, { sex: 'f' }); ltM ??= lifeTable(mxM, { sex: 'm' });
  const [women, f] = age(pop.f, ltF, migF), [, m] = age(pop.m, ltM, migM);

  for (let x = 0; x < n; x++) births += (asfr[x] * (women[x] + f[x])) / 2;
  f[0] = (births * girlShare(srb) * ltF.Lx[0]) / ltF.radix;
  m[0] = (births * (1 - girlShare(srb)) * ltM.Lx[0]) / ltM.radix;

  if (migF && early < 1) move(f, migF, 1 - early);
  if (migM && early < 1) move(m, migM, 1 - early);
  after = total(f) + total(m);
  return { f, m, births, deaths: before + births + mig - after, mig };
}

/**
 * Projects a population over several years.
 *
 * @param {{f: ArrayLike<number>, m: ArrayLike<number>}} pop0
 * @param {number} year0
 * @param {number} years number of steps
 * @param {(year: number) => Object} ratesFn rates for the twelve months that start at `year`, as in project1
 * @returns {{year: number, f: Float64Array, m: Float64Array, total: number, births: number, deaths: number, mig: number}[]}
 *          years + 1 entries; births, deaths and mig are those of the twelve months before (NaN in the first entry)
 */
export function projectYears(pop0, year0, years, ratesFn) {
  let pop = { f: Float64Array.from(pop0.f), m: Float64Array.from(pop0.m), births: NaN, deaths: NaN, mig: NaN };
  const out = [];
  for (let i = 0; ; i++) {
    out.push({ year: year0 + i, total: total(pop.f) + total(pop.m), ...pop });
    if (i >= years) return out;
    pop = project1(pop, ratesFn(year0 + i));
  }
}

/**
 * Intrinsic growth rate r: how fast a closed population grows per year once its age structure has settled down
 * under constant rates. It solves the equation of Euler and Lotka,
 *
 *     sum over x of  f(x) L(x) e^(-r x) = 1       (f in daughters per woman, l(0) = 1).
 *
 * e^(-r x) is averaged here between the start and the end of the year, (e^(-r x) + e^(-r (x+1))) / 2. This makes
 * e^r exactly the growth factor of project1() and leslie(); the textbook midpoint e^(-r (x + 1/2)) differs by less
 * than 0.00001. Solved by Newton's method. Returns -Infinity if nobody has children.
 *
 * Sharpe & Lotka 1911, Philosophical Magazine 21(124):435-438.
 *
 * @returns {number} per year; 0.01 = one per cent
 */
export function lotkaR(asfr, ltF, srb = 105) {
  const v = maternity(asfr, ltF, srb), R0 = total(v);
  if (!(R0 > 0)) return -Infinity;
  let r = Math.log(R0) / mac(v);
  for (let i = 0; i < 60; i++) {
    let s = 0, ds = 0;
    for (let x = 0; x < v.length; x++) {
      if (!v[x]) continue;
      const e = Math.exp(-r * x), e1 = Math.exp(-r * (x + 1));
      s += (v[x] * (e + e1)) / 2; ds += (v[x] * (x * e + (x + 1) * e1)) / 2;
    }
    const step = (Math.log(s) * s) / ds; // Newton on log(sum), which is almost a straight line in r
    r += step;
    if (Math.abs(step) < 1e-15) break;
  }
  return r;
}

/** Net maternity: daughters born at age x per newborn girl, f(x) L(x) / l(0) x share of girls. */
function maternity(asfr, ltF, srb) {
  const k = girlShare(srb) / ltF.radix;
  return Float64Array.from(asfr, (f, x) => f * ltF.Lx[x] * k);
}

/**
 * The stable age structure: the only shape that keeps its proportions when a closed population grows at rate r
 * under constant mortality, c(x) proportional to e^(-r x) L(x).
 *
 * @param {LifeTable} ltF
 * @param {LifeTable} ltM
 * @param {number} r growth rate, for example from lotkaR(); r = 0 gives the stationary population
 * @param {number} [srb]
 * @returns {{f: Float64Array, m: Float64Array}} shares of the whole population; both arrays together add up to 1
 */
export function stablePop(ltF, ltM, r, srb = 105) {
  const shape = (lt, share) => {
    const w = lt.n - 1, out = new Float64Array(lt.n), s = lt.Tx[w] / lt.Tx[w - 1];
    for (let x = 0; x < w; x++) out[x] = (share * lt.Lx[x] * Math.exp(-r * x)) / lt.radix;
    out[w] = (out[w - 1] * s) / (Math.exp(r) - s); // everybody older, as a geometric series
    return out;
  };
  const f = shape(ltF, girlShare(srb)), m = shape(ltM, 1 - girlShare(srb)), sum = total(f) + total(m);
  for (let x = 0; x < f.length; x++) { f[x] /= sum; m[x] /= sum; }
  return { f, m };
}

/**
 * Mean length of a generation T: the time in which a stable population grows by the factor R0, T = ln R0 / r.
 * In years; between 24 and 34 in every country with more than a million people from 1950 to 2023.
 */
export function generationLength(asfr, ltF, srb = 105) {
  const v = maternity(asfr, ltF, srb), r = lotkaR(asfr, ltF, srb);
  return Math.abs(r) > 1e-7 ? Math.log(total(v)) / r : mac(v);
}

/**
 * The echo of the past: how long the waves are that travel through a population while it forgets its history.
 *
 * Euler and Lotka's equation has one real solution, the growth rate, and pairs of complex ones. The leading
 * pair u ± iw is the slowest wave to die out: it comes back every 2 pi / w years, about one generation, and
 * shrinks relative to the growing population by the factor e^(u - r) a year. (Where births are spread over very many
 * ages, as in Mozambique, a second wave of about 21 years dies out almost as slowly.)
 *
 * Coale 1972, The Growth and Structure of Human Populations.
 *
 * @returns {{r: number, period: number, halfLife: number, perCycle: number}} years between crests, years until a
 *          wave has lost half its height, share of the height left after one period
 */
export function lotkaWave(asfr, ltF, srb = 105) {
  const v = maternity(asfr, ltF, srb), r = lotkaR(asfr, ltF, srb), born = []; // born = [age, daughters], ages as in lotkaR()
  for (let a = 0; a <= v.length; a++) { const d = ((v[a] || 0) + (v[a - 1] || 0)) / 2; if (d > 0) born.push([a, d]); }
  let best = [-Infinity, NaN];
  // Newton's method for the complex number z = u + iw, from 40 places: periods of 15 to 45 years that die out slowly or fast.
  // Several waves may turn up; the one that dies out most slowly is wanted.
  for (let w0 = 0.14; w0 < 0.43; w0 += 0.04) for (const fall of [0.02, 0.06, 0.1, 0.14, 0.18]) {
    for (let i = 0, u = r - fall, w = w0; i < 40; i++) {
      let re = -1, im = 0, dre = 0, dim = 0; // the sum of d e^(-z a), minus 1, and its derivative
      for (const [a, d] of born) {
        const e = d * Math.exp(-u * a), c = e * Math.cos(w * a), s = -e * Math.sin(w * a);
        re += c; im += s; dre -= a * c; dim -= a * s;
      }
      const q = dre * dre + dim * dim, du = (re * dre + im * dim) / q, dw = (im * dre - re * dim) / q;
      u -= du; w -= dw;
      if (!(Math.abs(u - r) < 1)) break; // gone astray
      if (Math.abs(du) + Math.abs(dw) < 1e-13) { if (w > 0.1 && w < 0.6 && u > best[0]) best = [u, w]; break; }
    }
  }
  const [u, w] = best, period = (2 * Math.PI) / w;
  return { r, period, halfLife: Math.LN2 / (r - u), perCycle: Math.exp((u - r) * period) };
}

/**
 * The Leslie matrix for women: one year of projection as a machine with two kinds of parts. The first row holds
 * the daughters, alive at the end of the year, per woman of age x; the diagonal below it the survivors.
 *
 *     fert[x] = share of girls x L(0)/l(0) x (asfr(x) + S(x) asfr(x+1)) / 2
 *     surv[x] = S(x) = L(x+1) / L(x)
 *
 * The average in fert is there because a woman spends about half the year at each of two ages.
 *
 * Leslie 1945, Biometrika 33(3):183-212.
 *
 * @returns {{fert: Float64Array, surv: Float64Array, last: number}} surv has one entry less than fert; last =
 *          share of the open group that stays alive in it
 */
export function leslie(asfr, ltF, srb = 105) {
  const n = ltF.n, w = n - 1, { s, birth } = survivalRatios(ltF), k = (girlShare(srb) * birth) / 2;
  return { fert: Float64Array.from({ length: n }, (_, x) => k * (asfr[x] + s[x] * asfr[Math.min(w, x + 1)])), surv: s.slice(0, w), last: s[w] };
}

/**
 * One turn of the Leslie machine: out = L vec. `out` may be the same array as `vec`.
 * Fast: a fraction of a microsecond.
 */
export function leslieStep(vec, L, out = new Float64Array(vec.length)) {
  const w = vec.length - 1, { fert, surv, last } = L;
  let births = 0;
  for (let x = 0; x <= w; x++) births += fert[x] * vec[x];
  out[w] = surv[w - 1] * vec[w - 1] + last * vec[w];
  for (let x = w - 1; x > 0; x--) out[x] = surv[x - 1] * vec[x - 1];
  out[0] = births;
  return out;
}

/**
 * Population momentum: the final size, relative to today's, of a population whose fertility drops (or jumps) to
 * replacement at once and stays there, with constant mortality and no migration.
 *
 * Every woman counts by the daughters still ahead of her under replacement rates, her reproductive value v(x). The
 * sum of all v(x) is what the stationary population of the future grows from:
 *     M = [sum v(x) P(x) / sum v(x) L(x)] e0 / sum P(x).
 *
 * For women alone pass their numbers. For the whole population pass { f, m } and the men's life table as the
 * last argument.
 *
 * Keyfitz 1971, Demography 8(1):71-80; Preston & Guillot 1997, Genus 53(3-4):15-31.
 *
 * @param {ArrayLike<number>|{f: ArrayLike<number>, m: ArrayLike<number>}} pop
 * @param {ArrayLike<number>} asfr only its shape matters; it is scaled to replacement level
 * @param {LifeTable} ltF
 * @param {number} [srb]
 * @param {LifeTable} [ltM]
 * @returns {number} 1.4 = will still grow by 40%; 0.8 = will shrink by 20%
 */
export function momentum(pop, asfr, ltF, srb = 105, ltM) {
  const women = pop.f ?? pop, w = ltF.n - 1, R0 = nrr(asfr, ltF, srb), { fert, surv } = leslie(asfr, ltF, srb);
  let v = 0, now = 0, settled = 0;
  for (let x = w; x >= 0; x--) {
    v = fert[x] / R0 + (x < w ? surv[x] * v : 0);
    now += v * women[x]; settled += (v * ltF.Lx[x]) / ltF.radix;
  }
  const girls = now / settled; // newborn girls a year, for ever after
  return pop.f ? (girls * (ltF.e0 + (srb / 100) * ltM.e0)) / (total(pop.f) + total(pop.m)) : (girls * ltF.e0) / total(women);
}

// ================================================================ 6  MIGRATION

/**
 * The simplified basic standard schedule of Rogers & Castro (1981, table 17): what the age profile of moving
 * looks like almost everywhere. Children go with their parents, young adults go most.
 */
export const ROGERS_CASTRO = Object.freeze({ a1: 0.02, alpha1: 0.1, a2: 0.06, mu2: 20, alpha2: 0.1, lambda2: 0.4, c: 0.003 });

/**
 * Men leaving Stockholm in 1974, a schedule with a retirement peak near age 65 (Rogers & Castro 1981, table 1).
 * The table rounds a3 to 0.000; it is recovered here as a2 times the printed ratio a3/a2 = 0.003.
 */
export const ROGERS_CASTRO_STOCKHOLM = Object.freeze({
  a1: 0.033, alpha1: 0.097, a2: 0.059, mu2: 20.8, alpha2: 0.077, lambda2: 0.374,
  a3: 0.000177, mu3: 76.55, alpha3: 0.776, lambda3: 0.145, c: 0.003,
});

/**
 * Model migration schedule: the rate of moving by age as a sum of childhood, working ages, retirement and a
 * constant,
 *     M(x) = a1 e^(-alpha1 x) + a2 e^(-alpha2 (x-mu2) - e^(-lambda2 (x-mu2)))
 *                             + a3 e^(-alpha3 (x-mu3) - e^(-lambda3 (x-mu3))) + c.
 *
 * Rogers & Castro 1981, Model Migration Schedules, IIASA Research Report RR-81-30.
 *
 * @param {ArrayLike<number>|number} ages ages to evaluate, or how many single ages from 0
 * @param {Object} [p] parameters; missing ones are 0, so leave out a3 for a schedule without retirement peak
 * @param {number|null} [sum] the values are scaled to add up to this; null leaves them as they are
 */
export function rogersCastro(ages, p = ROGERS_CASTRO, sum = 1) {
  const { a1 = 0, alpha1 = 0, a2 = 0, mu2 = 0, alpha2 = 0, lambda2 = 0, a3 = 0, mu3 = 0, alpha3 = 0, lambda3 = 0, c = 0 } = p;
  const wave = (x, a, mu, alpha, lambda) => (a ? a * Math.exp(-alpha * (x - mu) - Math.exp(-lambda * (x - mu))) : 0);
  const out = Float64Array.from(typeof ages === 'number' ? { length: ages } : ages, (x, i) => {
    const age = typeof ages === 'number' ? i : x;
    return a1 * Math.exp(-alpha1 * age) + wave(age, a2, mu2, alpha2, lambda2) + wave(age, a3, mu3, alpha3, lambda3) + c;
  });
  if (sum === null) return out;
  const k = sum / total(out);
  return out.map(v => v * k);
}

/** Gravity model of migration: flow = k Pi^alpha Pj^beta / d^gamma. Large places attract, distance deters. */
export const gravity = (Pi, Pj, d, { k = 1, alpha = 1, beta = 1, gamma = 2 } = {}) => (k * Pi ** alpha * Pj ** beta) / d ** gamma;

// ================================================================ 7  COUNTING

/**
 * What happens inside a box on the Lexis diagram: calendar time t0 to t1, exact age x0 to x1.
 *
 * Every life is a line from (birth, 0) to (birth + lifespan, lifespan). The parts of the lines inside the box add
 * up to the exposure, in person-years; deaths divided by exposure is the death rate.
 *
 * @param {ArrayLike<number>} birth moments of birth, in calendar years
 * @param {ArrayLike<number>} lifespan ages at death; Infinity for people still alive
 * @param {{t0: number, t1: number, x0: number, x1: number}} box
 * @returns {{personYears: number, deaths: number, rate: number, segments: {i: number, from: number, to: number, died: boolean}[]}}
 *          segments: which life, and from when to when it is inside
 */
export function lexisBox(birth, lifespan, { t0, t1, x0, x1 }) {
  let personYears = 0, deaths = 0;
  const segments = [];
  for (let i = 0; i < birth.length; i++) {
    const b = birth[i], end = b + lifespan[i], out = Math.min(t1, b + x1);
    const from = Math.max(t0, b + x0), to = Math.min(out, end);
    if (!(to > from)) continue;
    const died = end < out;
    personYears += to - from;
    if (died) deaths++;
    segments.push({ i, from, to, died });
  }
  return { personYears, deaths, rate: personYears > 0 ? deaths / personYears : 0, segments };
}

/**
 * Whipple's index of age heaping: how much more often than expected ages from 23 to 62 were reported with a
 * final digit of 0 or 5. 100 = no preference, 500 = nobody gave any other age.
 */
export function whipple(popByAge) {
  let round = 0, all = 0;
  for (let x = 23; x <= 62; x++) { all += popByAge[x]; if (x % 5 === 0) round += popByAge[x]; }
  return all > 0 ? (500 * round) / all : NaN;
}

/**
 * How many are there, if two independent counts found n1 and n2 people and m of them were in both? The first count
 * caught m of the n2 people of the second, so its coverage is m / n2 and the total N = n1 n2 / m.
 */
export const lincolnPetersen = (n1, n2, m) => (m > 0 ? (n1 * n2) / m : Infinity);

/** Chapman's version (1951), almost unbiased and defined even without overlap: (n1 + 1)(n2 + 1) / (m + 1) - 1. */
export const chapman = (n1, n2, m) => ((n1 + 1) * (n2 + 1)) / (m + 1) - 1;

/** Standard error of Chapman's estimate (Seber 1970, Biometrics 26(1):13-22). */
export const chapmanSE = (n1, n2, m) => Math.sqrt(((n1 + 1) * (n2 + 1) * (n1 - m) * (n2 - m)) / ((m + 1) ** 2 * (m + 2)));

// ================================================================ 8  UNFINISHED STORIES (EVENT HISTORY ANALYSIS)

/**
 * The survival curve of Kaplan and Meier, for data in which some stories were still open when the study ended.
 *
 * At every moment t with d events among n people still under observation, the curve is multiplied by the share who
 * got past it, (1 - d/n). People whose story is cut off ("censored") count among the n until the day they leave;
 * someone leaving at the very moment of an event still counts for it.
 *
 * Kaplan & Meier 1958, JASA 53(282):457-481. se: Greenwood's formula.
 *
 * @param {ArrayLike<number>} times time of the event or of the last contact
 * @param {ArrayLike<number|boolean>} [events] true/1 = event, false/0 = censored; default: all events
 * @returns {{t: number, atRisk: number, d: number, S: number, se: number}[]} one row per event time, first row t = 0, S = 1
 */
export function kaplanMeier(times, events) {
  const order = Array.from(times, (_, i) => i).sort((i, j) => times[i] - times[j]), n = order.length;
  const curve = [{ t: 0, atRisk: n, d: 0, S: 1, se: 0 }];
  let S = 1, greenwood = 0;
  for (let k = 0; k < n; ) {
    const t = times[order[k]], atRisk = n - k;
    let d = 0;
    while (k < n && times[order[k]] === t) { if (!events || events[order[k]]) d++; k++; }
    if (!d) continue;
    S = d === atRisk ? 0 : S * (1 - d / atRisk);
    greenwood += d / (atRisk * (atRisk - d));
    curve.push({ t, atRisk, d, S, se: S > 0 ? S * Math.sqrt(greenwood) : 0 });
  }
  return curve;
}

/** Height of a Kaplan-Meier curve at time t (it is a staircase). */
export function kmAt(curve, t) {
  let S = 1;
  for (const row of curve) { if (row.t > t) break; S = row.S; }
  return S;
}

/**
 * Cox regression with a single yes/no characteristic: by what factor is the risk of one group higher than that of
 * the other at any moment, without having to say how the risk itself changes over time?
 *
 * At each event the only question is which group it happened to, given who was still at risk. Newton's method on the
 * partial likelihood.
 *
 * Cox 1972, Journal of the Royal Statistical Society B 34(2):187-202; ties: Efron 1977, JASA 72(359):557-565.
 *
 * @param {ArrayLike<number>} times
 * @param {ArrayLike<number|boolean>} events
 * @param {ArrayLike<number|boolean>} group 0 = reference, 1 = compared with it
 * @returns {{hr: number, logHR: number, se: number, lo: number, hi: number}} hazard ratio, its logarithm with standard
 *          error, and a 95% confidence interval for the ratio
 */
export function coxTwoGroups(times, events, group) {
  const order = Array.from(times, (_, i) => i).sort((i, j) => times[i] - times[j]), n = order.length, sets = [];
  let n1 = 0, n0 = 0;
  for (const i of order) if (group[i]) n1++; else n0++;
  for (let k = 0; k < n; ) { // who is at risk, and who has the event, at each event time
    const t = times[order[k]], row = { n0, n1, d: 0, d1: 0 };
    for (; k < n && times[order[k]] === t; k++) {
      const i = order[k], g = group[i] ? 1 : 0;
      if (events[i]) { row.d++; row.d1 += g; }
      if (g) n1--; else n0--;
    }
    if (row.d) sets.push(row);
  }
  let beta = 0, info = 0;
  for (let round = 0; round < 50; round++) {
    let score = 0;
    info = 0;
    for (const s of sets) {
      score += s.d1;
      for (let l = 0; l < s.d; l++) {
        const f = l / s.d, a = (s.n1 - f * s.d1) * Math.exp(beta), p = a / (a + s.n0 - f * (s.d - s.d1));
        score -= p; info += p * (1 - p);
      }
    }
    const step = info > 0 ? Math.max(-2, Math.min(2, score / info)) : 0;
    beta += step;
    if (Math.abs(step) < 1e-12) break;
  }
  const se = 1 / Math.sqrt(info);
  return { hr: Math.exp(beta), logHR: beta, se, lo: Math.exp(beta - 1.959964 * se), hi: Math.exp(beta + 1.959964 * se) };
}

// ================================================================ 9  HEALTH AND OTHER STATES

/**
 * g(A) for the 2 x 2 matrix A = [[-(o + mh), o], [r, -(r + mi)]], where g is known on the eigenvalues (Sylvester's
 * formula). A has real eigenvalues c ± q, because people can move both ways between two states.
 */
function matrixFunction(o, r, mh, mi, g, slope) {
  const c = -(o + mh + r + mi) / 2, half = (r + mi - o - mh) / 2, q = Math.sqrt(half * half + o * r);
  const mean = (g(c + q) + g(c - q)) / 2, diff = q > 1e-7 ? (g(c + q) - g(c - q)) / (2 * q) : slope(c);
  return [mean + diff * half, diff * o, diff * r, mean - diff * half]; // hh, hi, ih, ii
}
const exposure = z => (Math.abs(z) > 1e-8 ? Math.expm1(z) / z : 1 + z / 2); // integral of e^(z t) from 0 to 1
const exposureSlope = z => (Math.abs(z) > 1e-3 ? (Math.exp(z) * (z - 1) + 1) / (z * z) : 0.5 + z / 3 + (z * z) / 8);

/**
 * A life with two living states, healthy and ill, and one final one. People fall ill, recover and die at rates that
 * depend on their age and on the state they are in; the rates are constant within a year of age.
 *
 * Within each year the answer is exact, not a simulation in small steps: with the matrix Q of the rates, the shares
 * after one year are e^Q times those before, and the time spent in each state is the integral of e^(Q t). The last
 * age group is open.
 *
 * Schoen 1988, Modeling Multigroup Populations; Rogers, Rogers & Belanger 1990, The Gerontologist 30(5):640-649.
 *
 * @param {{onset: ArrayLike<number>, recovery: ArrayLike<number>, mortH: ArrayLike<number>, mortI: ArrayLike<number>}} rates
 *        per person-year by age: healthy to ill, ill to healthy, healthy to dead, ill to dead
 * @param {{ages?: number, startHealthy?: number}} [o] number of age groups; share of newborns who are healthy
 * @returns {{healthy: Float64Array, ill: Float64Array, dead: Float64Array, LH: Float64Array, LI: Float64Array,
 *            ex: Float64Array, hx: Float64Array, ux: Float64Array, e0: number, healthyYears: number, unhealthyYears: number}}
 *          healthy, ill, dead: shares of the birth cohort at exact age x. LH, LI: person-years between birthdays x and x+1.
 *          ex = hx + ux: years left, healthy years left, unhealthy years left for the average survivor at age x
 */
export function multistate({ onset, recovery, mortH, mortI }, { ages = onset.length, startHealthy = 1 } = {}) {
  const w = ages - 1, [healthy, ill, dead, LH, LI, ex, hx, ux] = columns(8, ages);
  let h = startHealthy, i = 1 - startHealthy;
  for (let x = 0; x < ages; x++) {
    const o = onset[x], r = recovery[x], mh = mortH[x], mi = mortI[x];
    healthy[x] = h; ill[x] = i; dead[x] = 1 - h - i;
    if (x === w) { // for the rest of life: minus the inverse of Q
      const det = (o + mh) * (r + mi) - o * r;
      LH[x] = (h * (r + mi) + i * r) / det; LI[x] = (h * o + i * (o + mh)) / det;
    } else {
      const E = matrixFunction(o, r, mh, mi, exposure, exposureSlope), P = matrixFunction(o, r, mh, mi, Math.exp, Math.exp);
      LH[x] = h * E[0] + i * E[2]; LI[x] = h * E[1] + i * E[3];
      [h, i] = [h * P[0] + i * P[2], h * P[1] + i * P[3]];
    }
  }
  for (let x = w, TH = 0, TI = 0; x >= 0; x--) {
    TH += LH[x]; TI += LI[x];
    const alive = healthy[x] + ill[x];
    if (alive > 0) { hx[x] = TH / alive; ux[x] = TI / alive; ex[x] = hx[x] + ux[x]; }
  }
  return { healthy, ill, dead, LH, LI, ex, hx, ux, e0: ex[0], healthyYears: hx[0], unhealthyYears: ux[0] };
}

/**
 * Splits known death rates between the healthy and the ill, so that a multistate model reproduces them.
 *
 * If the ill die `ratio` times as fast as the healthy and a share p(x) of the living is ill at age x, then
 * mortH = m / (1 - p + ratio p). The shares follow from the rates of falling ill and recovering, age by age.
 *
 * @param {ArrayLike<number>} mx death rates of everybody, for example of a real country
 * @param {{onset: ArrayLike<number>, recovery: ArrayLike<number>, ratio?: number}} o
 * @returns {{onset: ArrayLike<number>, recovery: ArrayLike<number>, mortH: Float64Array, mortI: Float64Array}} for multistate()
 */
export function splitMortality(mx, { onset, recovery, ratio = 3 }) {
  const n = mx.length, mortH = new Float64Array(n), mortI = new Float64Array(n);
  let h = 1, i = 0;
  for (let x = 0; x < n; x++) {
    let p = i / (h + i);
    for (let round = 0; round < 4; round++) { // the share of the ill changes during the year: take its average
      mortH[x] = mx[x] / (1 - p + ratio * p); mortI[x] = ratio * mortH[x];
      const E = matrixFunction(onset[x], recovery[x], mortH[x], mortI[x], exposure, exposureSlope);
      const H = h * E[0] + i * E[2], I = h * E[1] + i * E[3];
      p = I / (H + I);
    }
    const next = matrixFunction(onset[x], recovery[x], mortH[x], mortI[x], Math.exp, Math.exp);
    [h, i] = [h * next[0] + i * next[2], h * next[1] + i * next[3]];
  }
  return { onset, recovery, mortH, mortI };
}

/**
 * One random life in the same model: a list of moments at which the state changes.
 *
 * @param {() => number} r random numbers, see rng()
 * @param {{onset: ArrayLike<number>, recovery: ArrayLike<number>, mortH: ArrayLike<number>, mortI: ArrayLike<number>}} rates
 * @param {'healthy'|'ill'} [start]
 * @returns {{age: number, state: 'healthy'|'ill'|'dead'}[]} the first entry is age 0, the last one is the death
 */
export function simulateStates(r, { onset, recovery, mortH, mortI }, start = 'healthy') {
  const w = onset.length - 1, path = [{ age: 0, state: start }];
  let age = 0, state = start;
  while (state !== 'dead') {
    const x = Math.min(w, Math.floor(age)), change = state === 'healthy' ? onset[x] : recovery[x], die = state === 'healthy' ? mortH[x] : mortI[x];
    if (x === w && !(change + die > 0)) { path.push({ age: Infinity, state: 'dead' }); break; } // no way out: immortal
    const wait = -Math.log(1 - r()) / (change + die);
    if (x < w && !(age + wait < x + 1)) { age = x + 1; continue; } // nothing happens before the next birthday
    age += wait;
    state = r() * (change + die) < die ? 'dead' : state === 'healthy' ? 'ill' : 'healthy';
    path.push({ age, state });
  }
  return path;
}

/**
 * Healthy life expectancy by Sullivan's method, from a life table and the share of unhealthy people at each age (as
 * surveys measure it): the unhealthy person-years are simply left out of L(x).
 *
 * Sullivan 1971, HSMHA Health Reports 86(4):347-354.
 *
 * @param {LifeTable} lt
 * @param {ArrayLike<number>} prevalence share of people in bad health by age, 0 to 1
 * @param {number} [age] whole years
 */
export function sullivan(lt, prevalence, age = 0) {
  let s = 0;
  for (let x = age; x < lt.n; x++) s += lt.Lx[x] * (1 - prevalence[x]);
  return s / lt.lx[age];
}

// ================================================================ 10  KINSHIP

/**
 * How many times more relatives of both sexes there are than in the female line alone (daughters, mother, mother's
 * mother, sisters, daughters of sisters ...), if men had the same rates as women and as many boys as girls were born:
 * a factor 2 for every person on the way from Focal to the relative who could be a man as well as a woman.
 *
 * Goodman, Keyfitz & Pullum 1974, Theoretical Population Biology 5(1):1-27; the factors as listed by Caswell 2022.
 */
export const GKP_FACTORS = Object.freeze({
  children: 2, grandchildren: 4, greatGrandchildren: 8, parents: 2, grandparents: 4, greatGrandparents: 8,
  siblings: 2, niecesNephews: 4, auntsUncles: 4, cousins: 8,
});

/** Types of relatives, and the letters of Caswell's kinship diagram they are made of. */
const KIN = {
  children: 'a', grandchildren: 'b', greatGrandchildren: 'c', parents: 'd', grandparents: 'g', greatGrandparents: 'h',
  siblings: 'mn', niecesNephews: 'pq', auntsUncles: 'rs', cousins: 'tv',
  // parts of the above
  olderSiblings: 'm', youngerSiblings: 'n', mother: 'd', father: 'd',
};
export const KIN_TYPES = Object.freeze(Object.keys(GKP_FACTORS));

/** Names for legends: both sexes, women, men. */
export const KIN_NAMES = Object.freeze({
  children: ['children', 'daughters', 'sons'], grandchildren: ['grandchildren', 'granddaughters', 'grandsons'],
  greatGrandchildren: ['great-grandchildren', 'great-granddaughters', 'great-grandsons'], parents: ['parents', 'mother', 'father'],
  grandparents: ['grandparents', 'grandmothers', 'grandfathers'],
  greatGrandparents: ['great-grandparents', 'great-grandmothers', 'great-grandfathers'],
  siblings: ['siblings', 'sisters', 'brothers'], niecesNephews: ['nieces and nephews', 'nieces', 'nephews'],
  auntsUncles: ['aunts and uncles', 'aunts', 'uncles'], cousins: ['cousins', 'female cousins', 'male cousins'],
});

/**
 * The kinship machine of Caswell: the relatives of a person ("Focal") are treated as a population of their own, which
 * ages and dies like any other but gets its newborns from another kind of relative.
 *
 *     k(x+1) = U k(x) + births by the source of k,      k(0) = the relatives alive when Focal is born
 *
 * k(x) is the age distribution of one kind of relative at Focal's age x; U lets everybody grow a year older or die.
 * Nieces, for example, are born to sisters and aunts to grandmothers, but no parents are born to anybody. And what
 * Focal finds at birth is what her parents had at that moment: her older sisters are the children her mother already
 * has, her grandparents are the parents of her parents. How old her parents were is not known, so an average is taken
 * over all ages at which people have children.
 *
 *                                              alive at Focal's birth      newborns come from
 *     a  children                              none                        Focal
 *     b  grandchildren                         none                        a
 *     c  great-grandchildren                   none                        b
 *     d  parents                               both, at the ages pi        nobody
 *     g  grandparents                          d of her parents            nobody
 *     h  great-grandparents                    g of her parents            nobody
 *     m  older brothers and sisters            a of her mother             nobody
 *     n  younger brothers and sisters          none                        d, the mother
 *     p  their children, of m                  b of her mother             m
 *     q  their children, of n                  none                        n
 *     r  parents' older brothers, sisters      m of her parents            nobody
 *     s  parents' younger brothers, sisters    n of her parents            g, the grandmothers
 *     t  cousins, children of r                p of her parents            r
 *     v  cousins, children of s                q of her parents            s
 *
 * Children of Focal's ancestors are counted through the mothers only, or they would be counted twice.
 *
 * This function is the bare recursion on given building blocks; kinship() below prepares the blocks from death and
 * birth rates. With the matrices of Caswell's papers it returns the numbers of his own Matlab programs.
 *
 * Caswell 2019, Demographic Research 41(24), doi:10.4054/DemRes.2019.41.24 (women only);
 * Caswell 2022, Demographic Research 47(13), doi:10.4054/DemRes.2022.47.13 (both sexes).
 *
 * @param {Object} k
 * @param {number} k.n number of ages
 * @param {[ArrayLike<number>, ArrayLike<number>]} k.surv for women and men: share of age x that is alive at age x+1 one
 *        year later; the last entry is the share that stays in the open last group
 * @param {[ArrayLike<number>, ArrayLike<number>]} k.birth children born per woman and per man of age x during the year
 * @param {ArrayLike<number>} k.focal children born to a woman between her birthdays x and x+1: to Focal, and before that to
 *        Focal's mother
 * @param {ArrayLike<number>} [k.man] the same for a man, if Focal is one
 * @param {[number, number]} k.share share of girls and of boys among the newborn
 * @param {[number, number]} k.infant share of newborn girls and boys alive at the end of the year
 * @param {[ArrayLike<number>, ArrayLike<number>]} k.pi ages of mothers and fathers at the birth of a child, each adding
 *        up to 1 (all zero for men: female line only)
 * @param {[ArrayLike<number>, ArrayLike<number>]} [k.at] the same as weights for looking up what relatives the parent had;
 *        default pi
 * @returns {{living: Object<string, Float64Array>, count: Object<string, Float64Array>, lost: Object<string, Float64Array>}}
 *        by letter. living[k][x * 2n + s * n + y] = expected number of relatives of sex s (0 women, 1 men) and age y at Focal's
 *        age x; count[k][2x + s] = the same for all ages y together; lost[k][2x + s] = number who died since Focal was born
 */
export function kinMatrixModel({ n, surv, birth, focal, man, share, infant, pi, at = pi }) {
  const N = 2 * n, living = {}, count = {}, lost = {}; // rows of N numbers: women by age, then men by age
  const parent = Float64Array.from({ length: n }, (_, x) => at[0][x] + at[1][x]), mother = at[0];

  // the relatives a parent had when Focal was born, averaged over the parent's age
  const had = (kin, weights) => {
    const K = living[kin], out = new Float64Array(N);
    for (let x = 0; x < n; x++) if (weights[x]) for (let y = 0, row = x * N; y < N; y++) out[y] += weights[x] * K[row + y];
    return out;
  };
  // the children born to some relatives in the year after Focal's birthday x; sexes = 1 counts only those of the women
  const bornTo = (kin, sexes = 2) => x => {
    const K = living[kin];
    let b = 0;
    for (let s = 0; s < sexes; s++) for (let y = 0, row = x * N + s * n, f = birth[s]; y < n; y++) if (f[y]) b += f[y] * K[row + y];
    return b;
  };
  // Focal's life, year by year: relatives grow older, some die, some are born
  const live = (kin, first, newborn) => {
    const K = (living[kin] = new Float64Array(n * N)), alive = (count[kin] = new Float64Array(N)), dead = (lost[kin] = new Float64Array(N));
    if (first) { K.set(first); for (let y = 0; y < N; y++) alive[y < n ? 0 : 1] += first[y]; }
    for (let x = 0; x < n - 1; x++) {
      const births = newborn ? newborn(x) : 0;
      for (let s = 0; s < 2; s++) {
        const now = x * N + s * n, next = now + N, p = surv[s], born = births * share[s];
        let sum = (K[next] = born * infant[s]), gone = born - sum;
        for (let y = 0; y < n; y++) {
          const k = K[now + y], stay = k * p[y];
          if (k) { K[next + Math.min(y + 1, n - 1)] += stay; sum += stay; gone += k - stay; }
        }
        alive[2 * x + 2 + s] = sum; dead[2 * x + 2 + s] = dead[2 * x + s] + gone;
      }
    }
  };

  const parents = new Float64Array(N);
  parents.set(pi[0]); parents.set(pi[1], n);
  live('a', null, x => focal[x]); // the descendants of a woman, which m and p need below for Focal's mother
  live('b', null, bornTo('a'));
  live('d', parents);
  live('g', had('d', parent));
  live('h', had('g', parent));
  live('m', had('a', mother));
  live('n', null, bornTo('d', 1));
  live('p', had('b', mother), bornTo('m'));
  live('q', null, bornTo('n'));
  live('r', had('m', parent));
  live('s', had('n', parent), bornTo('g', 1));
  live('t', had('p', parent), bornTo('r'));
  live('v', had('q', parent), bornTo('s'));
  if (man) { live('a', null, x => man[x]); live('b', null, bornTo('a')); }
  live('c', null, bornTo('b'));
  return { living, count, lost };
}

/**
 * The family around one person: expected number and ages of living relatives at every age of "Focal", in a population
 * where everybody has the given death and birth rates and they have never changed.
 *
 * With women's rates only, sons and fathers are given the women's risks of dying, and as many children per man as it
 * takes for every child to have one father. The numbers then equal the female line multiplied by the factors of
 * Goodman, Keyfitz and Pullum (GKP_FACTORS, if srb = 100). Add mxM, and if known the age gap between parents, for a real
 * two-sex model: then mothers outlive fathers.
 *
 * Reading the numbers: they are averages. count('parents', 40, 'f') is the chance that the mother of a 40-year-old is
 * alive. Birth at one age is taken to be independent of births at other ages, so the size of families varies a lot,
 * and an average person has about TFR brothers and sisters, not TFR - 1: large families have more children to ask.
 *
 * Details: ages in completed years and Focal at her exact birthday; babies are born throughout the year (Caswell's
 * programs put them at its end). This follows project1() and agrees with a simulation of individual families within
 * its random error (see the tests).
 *
 * Fast: two or three milliseconds.
 *
 * @param {Object} o
 * @param {ArrayLike<number>} o.asfr births per woman by age
 * @param {ArrayLike<number>} o.mxF death rates of women
 * @param {ArrayLike<number>} [o.mxM] death rates of men; default: those of women
 * @param {number} [o.gap] years by which fathers are older than mothers at the birth of a child
 * @param {ArrayLike<number>} [o.asfrM] births per man by age, instead of women's rates shifted by `gap`; only the shape
 *        counts, the level is set so that men and women have the same number of children in total
 * @param {number} [o.srb] boys per 100 girls at birth
 * @param {'f'|'m'} [o.focal] sex of Focal
 * @param {boolean} [o.femaleLine] true: only women related through women (daughters, mother, sisters, maternal aunts ...)
 * @returns {Kinship}
 *
 * @typedef {Object} Kinship
 * @property {string[]} types children, grandchildren, greatGrandchildren, parents, grandparents, greatGrandparents,
 *           siblings, niecesNephews, auntsUncles, cousins. Also understood: olderSiblings, youngerSiblings, mother, father
 * @property {(type: string, age: number, sex?: 'f'|'m') => number} count living relatives at Focal's age (fractions allowed)
 * @property {(type: string, age: number, sex?: 'f'|'m') => Float64Array} ages the same by age of the relative
 * @property {(type: string, age: number, sex?: 'f'|'m') => number} lost relatives who died since Focal was born
 * @property {number} r growth rate of the population
 * @property {number} motherAge mean age of mothers at the birth of a child
 * @property {number} fatherAge mean age of fathers
 * @property {(r: () => number) => Relative[]} sample one random family living under the same rates
 */
export function kinship({ asfr, mxF, mxM = mxF, gap = 0, asfrM, srb = 105, focal = 'f', femaleLine = false }) {
  const n = mxF.length, w = n - 1, girls = femaleLine ? 1 : girlShare(srb);
  const ltF = lifeTable(mxF, { sex: 'f' }), ltM = mxM === mxF ? ltF : lifeTable(mxM, { sex: 'm' });
  const S = [survivalRatios(ltF), survivalRatios(ltM)], r = lotkaR(asfr, ltF, srb);
  const f = femaleLine ? Float64Array.from(asfr, v => v * girlShare(srb)) : asfr;

  // fathers: men in the stable population must have as many children as women
  const older = Float64Array.from(asfrM ?? (gap ? shiftFertility(asfr, { shift: gap }) : asfr));
  let byWomen = 0, byMen = 0;
  for (let x = 0; x < n; x++) {
    const discount = Math.exp(-r * x);
    byWomen += f[x] * girls * ltF.Lx[x] * discount; byMen += older[x] * (1 - girls) * ltM.Lx[x] * discount;
  }
  const g = older.map(v => (femaleLine ? 0 : (v * byWomen) / byMen));

  const ages = (rates, lt) => { // of parents when a child is born
    const p = Float64Array.from(rates, (v, x) => v * lt.Lx[x] * Math.exp(-r * x)), s = total(p) || 1;
    return p.map(v => v / s);
  };
  const pi = [ages(f, ltF), ages(g, ltM)];
  // children per person in a year that is spent at two ages, as in leslie()
  const birth = [f, g].map((v, k) => Float64Array.from({ length: n }, (_, x) => (v[x] + S[k].s[x] * v[Math.min(w, x + 1)]) / 2));
  // a parent aged "30" in completed years stands between two birthdays, 30 and 31
  const at = pi.map(p => Float64Array.from({ length: n }, (_, x) => (p[x] + (x ? p[x - 1] : 0)) / 2));
  const share = [girls, 1 - girls];
  const model = kinMatrixModel({
    n, surv: [S[0].s, S[1].s], birth, focal: f, man: focal === 'm' ? g : undefined, share, infant: [S[0].birth, S[1].birth], pi, at,
  });

  const which = (type, sex) => { // letters and sexes to add up
    if (!KIN[type]) throw new Error(`Unknown relative "${type}". Known: ${Object.keys(KIN).join(', ')}`);
    const s = type === 'mother' ? 'f' : type === 'father' ? 'm' : sex;
    return [KIN[type], s === 'f' ? [0] : s === 'm' ? [1] : [0, 1]];
  };
  const between = age => { const a = Math.min(w, Math.max(0, age)), x = Math.min(w - 1, Math.floor(a)); return [x, a - x]; };
  const read = table => (type, age, sex) => {
    const [letters, sexes] = which(type, sex), [x, t] = between(age);
    let v = 0;
    for (const k of letters) for (const s of sexes) v += table[k][2 * x + s] * (1 - t) + table[k][2 * x + 2 + s] * t;
    return v;
  };

  return {
    types: KIN_TYPES, n, r, motherAge: mac(pi[0]), fatherAge: femaleLine ? NaN : mac(pi[1]),
    count: read(model.count),
    lost: read(model.lost),
    ages(type, age, sex) {
      const [letters, sexes] = which(type, sex), [x, t] = between(age), out = new Float64Array(n);
      for (const k of letters) for (const s of sexes) {
        const K = model.living[k], now = (2 * x + s) * n, next = now + 2 * n;
        for (let y = 0; y < n; y++) out[y] += K[now + y] * (1 - t) + (t ? K[next + y] * t : 0);
      }
      return out;
    },
    sample: rand => sampleFamily(rand, { n, lt: [ltF, ltM], rates: [f, g], girls, pi, focal: focal === 'm' ? 1 : 0, femaleLine }),
  };
}

/**
 * @typedef {Object} Relative
 * @property {string} type one of KIN_TYPES
 * @property {'f'|'m'} sex
 * @property {number} born years after Focal's birth, negative = before
 * @property {number} died the same for the death
 * @property {number} via index in the list of the relative who connects this one to Focal, -1 = Focal herself
 */

/**
 * One family drawn at random, person by person: when each relative is born and dies. Averaged over many draws the
 * numbers are those of kinship(). Focal herself does not die, so that the family can be followed to her 100th birthday.
 */
function sampleFamily(rand, { n, lt, rates, girls, pi, focal, femaleLine }) {
  const family = [], horizon = n - 1;
  const add = (type, sex, born, died, via) => family.push({ type, sex: sex ? 'm' : 'f', born, died, via }) - 1;

  // all children of somebody born at `born` who dies at `died`, and their children, as far as `types` goes
  const descend = (types, sex, born, died, via) => {
    const f = rates[sex], end = Math.min(died, horizon);
    for (let x = 0; x < n && born + x < end; x++) {
      if (!(f[x] > 0) || rand() >= f[x]) continue;
      const birth = born + x + rand();
      if (birth >= end) continue;
      const s = rand() < girls ? 0 : 1, death = birth + sampleDeathAge(lt[s], rand());
      const me = add(types[0], s, birth, death, via);
      if (types.length > 1) descend(types.slice(1), s, birth, death, me);
    }
  };
  // the parents of somebody born at `born`: they were alive then, at an age drawn from pi
  const ascend = (generation, born, via) => {
    for (let s = 0; s < (femaleLine ? 1 : 2); s++) {
      let u = rand(), x = 0;
      while (x < n - 1 && (u -= pi[s][x]) >= 0) x++;
      const age = x + rand(), birth = born - age, death = birth + sampleDeathAge(lt[s], rand(), age);
      const me = add(['parents', 'grandparents', 'greatGrandparents'][generation], s, birth, death, via);
      if (s === 0 && generation === 0) descend(['siblings', 'niecesNephews'], s, birth, death, me); // through the mother only
      if (s === 0 && generation === 1) descend(['auntsUncles', 'cousins'], s, birth, death, me);
      if (generation < 2) ascend(generation + 1, birth, me);
    }
  };
  descend(['children', 'grandchildren', 'greatGrandchildren'], focal, 0, Infinity, -1);
  ascend(0, 0, -1);
  return family;
}

// ================================================================ 11  AGE, PERIOD, COHORT

/**
 * Adds three sets of effects up to a surface: Y[age][period] = mu + a[age] + p[period] + c[cohort].
 *
 * With A ages and P periods there are A + P - 1 cohorts; the cohort of age i in period j is k = j - i + A - 1, so
 * index 0 is the oldest one (highest age in the first period).
 *
 * @param {{mu?: number, a: ArrayLike<number>, p: ArrayLike<number>, c: ArrayLike<number>}} effects
 * @returns {Float64Array} row by row, one row per age: Y[i * P + j]
 */
export function apcSurface({ mu = 0, a, p, c }) {
  const A = a.length, P = p.length, Y = new Float64Array(A * P);
  for (let i = 0; i < A; i++) for (let j = 0; j < P; j++) Y[i * P + j] = mu + a[i] + p[j] + c[j - i + A - 1];
  return Y;
}

/**
 * Tilts the three sets of effects without changing the surface: adds a trend of `slope` per year to the age effects,
 * takes it away from the period effects and gives it to the cohorts. Because cohort = period - age, the three trends
 * cancel at every point. Data on the surface can therefore never tell which tilt is the true one.
 *
 * Mason et al. 1973, American Sociological Review 38(2):242-258; Clayton & Schifflers 1987, Statistics in Medicine
 * 6(4):469-481.
 *
 * @param {{mu?: number, a: ArrayLike<number>, p: ArrayLike<number>, c: ArrayLike<number>}} effects
 * @param {number} slope per year
 */
export function apcTilt({ mu = 0, a, p, c }, slope) {
  const tilt = (v, k) => Float64Array.from(v, (e, i) => e + k * (i - (v.length - 1) / 2));
  return { mu, a: tilt(a, slope), p: tilt(p, -slope), c: tilt(c, slope) };
}

// ================================================================ 12  CHANCE

/**
 * Random numbers that can be repeated: the same seed gives the same sequence. Returns a function that yields numbers
 * from 0 up to, not including, 1. (mulberry32 by Tommy Ettinger, public domain)
 */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal random number (mean 0, variance 1), by the method of Box and Muller. r comes from rng(). */
export const normal = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Waiting time until the next event that happens at `rate` per year. */
export const exponential = (r, rate) => -Math.log(1 - r()) / rate;

/**
 * Gamma random number with the given shape and scale 1 (mean = variance = shape). Frailty with mean 1 and variance s2 is
 * s2 * gammaSample(r, 1 / s2). Marsaglia & Tsang 2000, ACM Transactions on Mathematical Software 26(3):363-372.
 */
export function gammaSample(r, shape) {
  if (shape < 1) return gammaSample(r, shape + 1) * (1 - r()) ** (1 / shape);
  const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const z = normal(r), v = (1 + c * z) ** 3;
    if (v > 0 && Math.log(1 - r()) < (z * z) / 2 + d - d * v + d * Math.log(v)) return d * v;
  }
}

/**
 * Number of events when `lambda` are expected. Multiplies uniform numbers for small lambda (Knuth); for large lambda
 * transformed rejection (Hörmann 1993, Insurance: Mathematics and Economics 12(1):39-45), exact as well and equally fast for
 * ten or ten million.
 */
export function poisson(r, lambda) {
  if (!(lambda > 0)) return 0;
  if (lambda < 10) {
    const limit = Math.exp(-lambda);
    let k = 0;
    for (let p = 1 - r(); p > limit; p *= 1 - r()) k++;
    return k;
  }
  const root = Math.sqrt(lambda), logL = Math.log(lambda), b = 0.931 + 2.53 * root, a = -0.059 + 0.02483 * b;
  const alpha = 1.1239 + 1.1328 / (b - 3.4), vr = 0.9277 - 3.6224 / (b - 2);
  for (;;) {
    const u = r() - 0.5, v = 1 - r(), us = 0.5 - Math.abs(u), k = Math.floor(((2 * a) / us + b) * u + lambda + 0.43);
    if (us >= 0.07 && v <= vr) return k;
    if (k < 0 || (us < 0.013 && v > us)) continue;
    if (Math.log((v * alpha) / (a / (us * us) + b)) <= k * logL - lambda - logFactorial(k)) return k;
  }
}

/** ln k!, exactly for small k and by Stirling's series above. */
function logFactorial(k) {
  if (k < 10) { let p = 1; for (let i = 2; i <= k; i++) p *= i; return Math.log(p); }
  const x = k + 1, x2 = x * x;
  return (x - 0.5) * Math.log(x) - x + 0.9189385332046727 + (1 / 12 - (1 / 360 - 1 / (1260 * x2)) / x2) / x;
}

/** How many of n independent trials succeed, each with probability p. Jumps from success to success: time about n p. */
export function binomial(r, n, p) {
  if (!(p > 0)) return 0;
  if (p >= 1) return n;
  if (p > 0.5) return n - binomial(r, n, 1 - p);
  const q = Math.log1p(-p);
  let hits = 0;
  for (let i = Math.floor(Math.log(1 - r()) / q); i < n; i += 1 + Math.floor(Math.log(1 - r()) / q)) hits++;
  return hits;
}

/**
 * The length of one life lived through real history: born at the moment `birth`, exposed at every age to the death rate
 * of the calendar year in which that age is reached.
 *
 * The life line climbs through the Lexis diagram and meets a new rate at every birthday and at every New Year; between
 * two such moments the risk is constant and the time to death is exponential.
 *
 * @param {() => number} r random numbers, see rng()
 * @param {(age: number, year: number) => number} mxAt death rate for completed age and calendar year; must itself decide what
 *        to return beyond the ages and years it knows
 * @param {number} birth in calendar years, 1890.25 = early April 1890
 * @param {number} [from] age already reached
 * @returns {number} exact age at death, 130 at most
 */
export function simulateLife(r, mxAt, birth, from = 0) {
  let age = from, left = -Math.log(1 - r()); // the cumulative risk this person will survive
  while (age < 130) {
    const x = Math.floor(age + 1e-9), year = Math.floor(birth + age + 1e-9);
    const next = Math.min(x + 1, year + 1 - birth), risk = mxAt(x, year) * (next - age);
    if (risk >= left) return age + (left / risk) * (next - age);
    left -= risk; age = next;
  }
  return 130;
}

// ================================================================ 13  SMALL NUMERICAL TOOLS

/** Straight line through points by (weighted) least squares: y = intercept + slope x. */
export function linreg(x, y, w) {
  let s = 0, sx = 0, sy = 0;
  for (let i = 0; i < x.length; i++) { const k = w ? w[i] : 1; s += k; sx += k * x[i]; sy += k * y[i]; }
  const mx = sx / s, my = sy / s;
  let xx = 0, xy = 0, yy = 0;
  for (let i = 0; i < x.length; i++) { const k = w ? w[i] : 1, a = x[i] - mx, b = y[i] - my; xx += k * a * a; xy += k * a * b; yy += k * b * b; }
  const slope = xy / xx;
  return { slope, intercept: my - slope * mx, r2: yy > 0 ? (xy * xy) / (xx * yy) : 1 };
}

/**
 * Multiple regression by least squares. For a gravity model: ols(rows.map(d => [1, ln Pi, ln Pj, ln d]), rows.map(d => ln flow)).
 *
 * @param {ArrayLike<number>[]} X one row of explanatory variables per observation; include a 1 for the constant
 * @param {ArrayLike<number>} y
 * @returns {{coef: Float64Array, r2: number}} r2 relative to the mean of y
 */
export function ols(X, y) {
  const k = X[0].length, A = Array.from({ length: k }, () => new Float64Array(k)), b = new Float64Array(k);
  X.forEach((row, i) => { for (let p = 0; p < k; p++) { b[p] += row[p] * y[i]; for (let q = 0; q < k; q++) A[p][q] += row[p] * row[q]; } });
  const coef = solve(A, b), mean = total(y) / y.length;
  let res = 0, all = 0;
  X.forEach((row, i) => { let fit = 0; for (let p = 0; p < k; p++) fit += coef[p] * row[p]; res += (y[i] - fit) ** 2; all += (y[i] - mean) ** 2; });
  return { coef, r2: 1 - res / all };
}

/** Solves the linear equations A x = b by Gaussian elimination with row exchanges. */
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]), x = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = c + 1; i < n; i++) { const f = M[i][c] / M[c][c]; for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j]; }
  }
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

/** Value of an array at a fractional index, linear in between, constant beyond the ends. */
export function interp(arr, x) {
  const w = arr.length - 1;
  if (!(x > 0)) return arr[0];
  if (x >= w) return arr[w];
  const i = Math.floor(x), t = x - i;
  return arr[i] * (1 - t) + arr[i + 1] * t;
}
