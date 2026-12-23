// Tests of js/demog.js:  node --test tests/demog.test.mjs
//
// Three kinds of evidence, in this order of weight:
//   1. published numbers: UN World Population Prospects 2024, Human Mortality Database, and papers whose results can be
//      recomputed (Caswell 2019 and 2022, Rogers & Castro 1981, the leukaemia trial that every textbook uses)
//   2. laws that must hold exactly: parts that add up, populations that stay as they are, inverse functions
//   3. simulation of individuals, which knows nothing of the formulas it is compared with
// The fixtures are made by tests/fixtures/make_fixtures.py. Random numbers have fixed seeds, so results never change.
// The examples in js/DEMOG.md are run as well, with the files in data/.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../js/demog.js';

const load = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const wpp = load('wpp'), hmd = load('hmd');
const sum = a => a.reduce((s, v) => s + v, 0);
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const near = (actual, expected, tolerance, what = '') => assert.ok(Math.abs(actual - expected) <= tolerance, `${what} got ${actual}, expected ${expected} ± ${tolerance}`);
const allNear = (a, b, tolerance, what = '') => { assert.equal(a.length, b.length, `${what} length`); for (let i = 0; i < a.length; i++) near(a[i], b[i], tolerance, `${what}[${i}]`); };
const integrate = (f, a, b, n = 20000) => { const h = (b - a) / n; let s = (f(a) + f(b)) / 2; for (let i = 1; i < n; i++) s += f(a + i * h); return s * h; };

const table = (id, year, sex) => wpp.lifeTables.find(t => t.id === id && t.year === year && t.sex === sex);
const lt = (id, year, sex) => D.lifeTable(table(id, year, sex).mx, { sex });
const schedule = (id, year) => { const f = new Float64Array(101); wpp.fertility.find(t => t.id === id && t.year === year).asfr15to49.forEach((v, i) => { f[15 + i] = v / 1000; }); return f; };
const srb = (id, year) => wpp.fertility.find(t => t.id === id && t.year === year).SRB;

// ------------------------------------------------------------------------------------------------ 1  life tables

describe('life tables', () => {
  test('reproduce the United Nations (WPP 2024: Germany, Japan, Nigeria, the world, 1950 and 2023)', () => {
    for (const t of wpp.lifeTables) {
      const what = `${t.id} ${t.year} ${t.sex}`, world = t.id === 'WLD';
      // The UN takes Andreev and Kingkade's a(0) for Germany and Japan, Coale and Demeny's for Nigeria, a mixture for the world.
      const own = D.lifeTable(t.mx, { sex: t.sex, radix: 1e5, ax0: world ? t.a0 : D.a0(t.mx[0], t.sex, t.id === 'NGA' ? 'cd' : 'hmd') });
      near(own.ax[0], t.a0, 5e-6, `${what} a0`);
      allNear(own.ex, t.ex, 6e-5, `${what} e`); // printed with four decimals
      allNear(own.lx, t.lx, 0.005, `${what} l`); // of 100,000
      // UN: Sx = survival INTO age group x; the last value pools ages 99 and over (for the world the UN adds up countries, so it differs)
      const { s, birth } = D.survivalRatios(own);
      near(birth, t.Sx[0], 1e-7, `${what} S birth`); allNear(s.slice(0, world ? 99 : 100), t.Sx.slice(1, world ? 100 : 101), 1e-7, `${what} S`);
      // with the default a(0) the difference is small everywhere, and none from age 1 on
      const plain = D.lifeTable(t.mx, { sex: t.sex });
      near(plain.e0, t.ex[0], 0.035, `${what} e0 with the default a0`); near(plain.ex[1], t.ex[1], 6e-5, what);
    }
  });

  test('reproduce the Human Mortality Database (Sweden, France, Denmark, Japan, 1751 to 2022, ages to 110+)', () => {
    for (const t of hmd.lifeTables) {
      const own = D.lifeTable(t.mx, { sex: t.sex, radix: 1e5 }), what = `${t.country} ${t.year} ${t.sex}`;
      assert.equal(own.n, 111);
      near(own.ax[0], t.a0, 0.0051, `${what} a0`);
      // published with two decimals (e) and from rates with five decimals, so these are the limits of the printed digits
      for (let x = 0; x <= 110; x++) { near(own.ex[x], t.ex[x], 0.0065, `${what} e(${x})`); near(own.lx[x], t.lx[x], 4, `${what} l(${x}) of 100,000`); }
    }
  });

  test('a(0): the coefficients meet at their break points, and babies die early', () => {
    for (const [sex, points] of [['f', [0.01724, 0.06891]], ['m', [0.023, 0.08307]]]) for (const p of points) near(D.a0(p - 1e-9, sex), D.a0(p + 1e-9, sex), 1e-4, `${sex} ${p}`);
    near(D.a0(0.01, 'b'), (D.a0(0.01, 'f') + D.a0(0.01, 'm')) / 2, 1e-15);
    assert.ok(D.a0(0.003, 'f') > 0.13 && D.a0(0.003, 'f') < 0.15);
    near(D.a0(0.2, 'f', 'cd'), 0.35, 1e-12); near(D.a0(0.2, 'm', 'cd'), 0.33, 1e-12);
  });

  test('add up', () => {
    const t = D.lifeTable(table('DEU', 2023, 'f').mx, { sex: 'f', radix: 1000 });
    near(sum(t.dx), 1000, 1e-9); near(sum(t.Lx), t.Tx[0], 1e-6); near(t.Tx[0] / 1000, t.e0, 1e-12);
    near(sum(t.dx.map((d, x) => d * (x + t.ax[x]))) / 1000, t.e0, 1e-10, 'mean age at death = life expectancy');
    assert.equal(t.lx[0], 1000); assert.equal(t.qx[100], 1); assert.equal(t.n, 101);
    const same = lt('DEU', 2023, 'f'); near(same.e0, t.e0, 1e-12); near(same.edagger, t.edagger, 1e-12); near(same.sd, t.sd, 1e-10); near(same.median, t.median, 1e-10);
  });

  test('constant risk m: life expectancy is 1/m at every age and entropy 1', () => {
    const t = D.lifeTable(new Float64Array(101).fill(0.02));
    for (const e of t.ex) near(e, 50, 1e-10);
    near(t.H, 1, 1e-12); near(t.edagger, 50, 1e-10); near(t.sd, 50, 0.01); near(t.mode, 10.5, 1e-12, 'most adults die at the youngest age, 10');
  });

  test('dispersion agrees with integrals of the survival curve', () => {
    for (const id of [['DEU', 2023, 'f'], ['NGA', 1950, 'm']]) {
      const t = lt(...id), l = x => D.lxAt(t, x), infancy = f => integrate(u => f(u ** 8) * 8 * u ** 7, 0, 1), whole = f => infancy(f) + integrate(f, 1, 260, 259 * 100);
      near(whole(l), t.e0, 2e-5, 'e0'); near(Math.sqrt(whole(x => 2 * x * l(x)) - t.e0 ** 2), t.sd, 3e-5, 'sd');
      near(whole(x => (l(x) > 0 ? -l(x) * Math.log(l(x)) : 0)) / t.edagger, 1, 0.01, 'edagger = minus the integral of l ln l (the usual sum takes e(x) as a straight line in the first year)');
    }
  });

  test('everyone dies at 80: no inequality at all', () => {
    const mx = new Float64Array(101); mx[80] = 1e9;
    const t = D.lifeTable(mx); near(t.e0, 80, 1e-6); near(t.sd, 0, 1e-3); near(t.edagger, 0, 1e-6); near(t.median, 80, 1e-6);
    assert.equal(D.exAt(t, 90.5), 0); assert.equal(D.probBetween(t, 85, 90), 0); assert.ok(t.mode >= 79 && t.mode <= 81);
  });

  test('mode: ln(b/a)/b under the law of Gompertz', () => {
    const a = 2e-5, b = 0.1, t = D.lifeTable(range(101, x => (D.gompertz(x, a, b) * Math.expm1(b)) / b));
    near(t.mode, Math.log(b / a) / b, 0.05);
    const late = new Float64Array(101).fill(1e-4); late[99] = 1; assert.equal(D.lifeTable(late).mode, 99.5, 'at the last closed age'); assert.equal(D.lifeTable([0.1, 0.1, 0.1, 0.1, 0.1]).mode, 3.5, 'a short table');
  });

  test('exact ages: l, e and probabilities between birthdays', () => {
    const t = lt('DEU', 1950, 'm');
    for (const x of [0, 1, 20, 65, 99, 100]) { near(D.lxAt(t, x), t.lx[x], 1e-12); near(D.exAt(t, x), t.ex[x], 1e-10); if (x) near(D.exAt(t, x + 1e-9), t.ex[x], 1e-5); }
    for (const x of [0.02, 0.5, 33.3, 71.8, 104]) near(D.exAt(t, x), integrate(y => D.lxAt(t, y), x, 300, 300000) / D.lxAt(t, x), 1e-3, `e(${x})`);
    near(D.probBetween(t, 20, 65), t.lx[65] / t.lx[20], 1e-12); near(D.probBetween(t, 20.5, 40.5) * D.probBetween(t, 40.5, 90.5), D.probBetween(t, 20.5, 90.5), 1e-12);
    near(D.lxAt(t, D.ageAtSurvival(t, 0.3)), 0.3, 1e-12); assert.equal(D.ageAtSurvival(t, 1), 0); near(D.lxAt(t, t.median), 0.5, 1e-12);
    near(D.exAt(t, D.ageAtRemaining(t, 15)), 15, 1e-6); assert.equal(D.ageAtRemaining(t, 500), 0); assert.equal(D.ageAtRemaining(t, 0.1), 100);
  });

  test('sampled ages at death: quantiles, average, survivors of a given age', () => {
    const t = lt('NGA', 2023, 'f'), N = 20000;
    for (const u of [0.001, 0.03, 0.2, 0.5, 0.9, 0.9999]) near(D.lxAt(t, D.sampleDeathAge(t, u)), 1 - u, 1e-12);
    for (const from of [0, 0.4, 30, 67.25, 101]) near(sum(range(N, i => D.sampleDeathAge(t, (i + 0.5) / N, from))) / N - from, D.exAt(t, from), 0.003, `from ${from}`);
    assert.equal(D.sampleDeathAge(t, 0, 50), 50); assert.ok(D.sampleDeathAge(t, 1 - 1e-12) > 100);
  });

  test('odd input: missing rates, empty last group, short tables, impossible rates', () => {
    const mx = Float64Array.from(table('DEU', 2023, 'f').mx); mx[12] = NaN; mx[100] = 0;
    const t = D.lifeTable(mx); assert.ok(Number.isFinite(t.e0)); assert.equal(t.mx[12], t.mx[11]); assert.equal(t.mx[100], t.mx[99]);
    const two = D.lifeTable([0.1, 0.2]); near(two.e0, two.Lx[0] + two.lx[1] * 5, 1e-12);
    const hard = D.lifeTable([3, 3, 3]); assert.ok(hard.lx.every(v => v >= 0) && hard.e0 > 0 && hard.e0 < 1);
    assert.ok(Object.values(D.lifeTable(new Float64Array(101))).flatMap(v => (v.length ? [...v] : [v])).every(Number.isFinite));
  });

  test('rates and probabilities are inverse; both sexes together lie in between', () => {
    near(D.probToRate(D.rateToProb(0.3, 0.4), 0.4), 0.3, 1e-12); near(D.probToRate(D.rateToProb(0.02, 2.5, 5), 2.5, 5), 0.02, 1e-12); near(D.rateToProb(0.02), 0.02 / 1.01, 1e-15); assert.equal(D.rateToProb(10), 1);
    const both = D.mixSexes([0.1, 0.2], [0.3, 0.4], [10, 0], [30, 0]); allNear(both, [0.25, 0.3], 1e-12);
  });

  test('mortality moved to another life expectancy', () => {
    const base = table('DEU', 1950, 'f').mx;
    for (const e0 of [30, 55, 69.2683, 83.7559, 95]) near(D.lifeTable(D.mortalityForE0(base, e0, 'f'), { sex: 'f' }).e0, e0, 1e-8);
    allNear(D.relational(base, 0, 'f'), base, 1e-15); allNear(D.relational(D.lifeTable(base, { sex: 'f', radix: 1e5 }), 0.2), D.relational(base, 0.2, 'f'), 1e-15); assert.ok(D.relational(base, -0.5, 'f').every((m, x) => m < base[x]));
    near(D.lifeTable(D.mortalityForE0(base, 83.7559, 'f'), { sex: 'f' }).ex[65], table('DEU', 2023, 'f').ex[65], 1.5, 'and e(65) of Germany 2023 comes out roughly right, 73 years later');
    // the odds of dying before any birthday change by the same factor
    const a = D.lifeTable(range(101, x => D.gompertz(x + 0.5, 3e-5, 0.1))), b = D.lifeTable(D.relational(a, 0.3)), odds = (t, x) => (1 - t.lx[x]) / t.lx[x];
    for (const x of [20, 50, 80, 95]) near(odds(b, x) / odds(a, x), Math.exp(0.6), 0.01);
  });

  test('along the diagonal of the Lexis diagram', () => {
    allNear(D.cohortRates(y => new Float64Array(5).fill(y), 1990.25, 5), [1990.25, 1991.25, 1992.25, 1993.25, 1994.25], 1e-9);
    allNear(D.cohortRates(y => [y, 10 * y, 100 * y], 2000, 3), [2000, 20010, 200200], 1e-9);
  });
});

// ------------------------------------------------------------------------------------------------ 2  laws of mortality

describe('laws of mortality', () => {
  const a = 3e-5, b = 0.1, s2 = 0.2;

  test('Gompertz: life expectancy, survival, random ages, fit', () => {
    for (const [p, q] of [[a, b], [0.001, 0.05], [0.3, 0.1], [0.02, 1e-12]]) near(D.gompertzE0(p, q), integrate(x => D.gompertzS(x, p, q), 0, 1000, 400000), 1e-3);
    for (const u of [0, 0.01, 0.5, 0.999]) near(D.gompertzS(D.gompertzDeathAge(u, a, b), a, b), 1 - u, 1e-12);
    near(D.gompertzDeathAge(0.5, 0.02, 0), Math.LN2 / 0.02, 1e-9);
    const fit = D.fitGompertz(range(101, x => (D.gompertz(x, a, b) * Math.expm1(b)) / b));
    near(fit.b, b, 1e-10); near(fit.a / a, 1, 1e-3); near(fit.doubling, Math.LN2 / b, 1e-8); near(fit.r2, 1, 1e-10);
    const gaps = range(101, x => (D.gompertz(x, a, b) * Math.expm1(b)) / b * (x === 50 ? 9 : 1)); for (const x of [36, 41, 77]) gaps[x] = 5e-6; // three placeholders as in the UN's file for Australia, and one wrong rate without weight
    const again = D.fitGompertz(gaps, 35, 90, range(101, x => (x === 50 ? 0 : x))); near(again.b, b, 1e-10); near(again.a, fit.a, 1e-12);
  });

  test('Gompertz in real life: for Germans aged 35 to 90 the risk doubles every 6.6 to 7.4 years', () => {
    for (const sex of 'fm') for (const year of [1950, 2023]) { const fit = D.fitGompertz(table('DEU', year, sex).mx); assert.ok(fit.doubling > 6.6 && fit.doubling < 7.4 && fit.r2 > 0.99, JSON.stringify(fit)); }
  });

  test('Siler: the fit finds the parameters again, and follows Sweden in 1751 and 1900', () => {
    const p = { a1: 0.12, b1: 0.9, a2: 0.003, a3: 8e-5, b3: 0.095 }, yearly = x => integrate(y => D.siler(y, p), x, x + 1, 2000);
    const fit = D.fitSiler(range(101, yearly)); for (const k in p) near(fit[k] / p[k], 1, 1e-4, k); near(fit.rmse, 0, 1e-5);
    const gaps = range(101, x => (x % 9 === 5 ? 5e-6 : yearly(x) * (x === 30 ? 9 : 1))), again = D.fitSiler(gaps, { from: 0, to: 95, weights: range(101, x => (x === 30 ? 0 : 1)) }); for (const k in p) near(again[k] / p[k], 1, 1e-4, `${k} from data with gaps`);
    for (const [i, typical] of [[0, 0.18], [2, 0.11]]) assert.ok(D.fitSiler(hmd.lifeTables[i].mx, { to: 95 }).rmse < typical);
  });

  test('frailty: hazard, survival, plateau at b/s2, average frailty of the living', () => {
    for (const x of [0, 40, 80, 110]) near(D.gammaGompertz(x, a, b, s2), -(Math.log(D.gammaGompertzS(x + 1e-4, a, b, s2)) - Math.log(D.gammaGompertzS(Math.max(0, x - 1e-4), a, b, s2))) / (x ? 2e-4 : 1e-4), 1e-6);
    near(D.gammaGompertz(300, a, b, s2), b / s2, 1e-9); near(D.gammaGompertz(70, a, b, 0), D.gompertz(70, a, b), 1e-15); near(D.gammaGompertzS(70, a, b, 1e-12), D.gompertzS(70, a, b), 1e-9);
    const r = D.rng(3), z = range(60000, () => s2 * D.gammaSample(r, 1 / s2)); // a crowd in which everybody has an own frailty
    for (const x of [60, 85, 100]) {
      const alive = z.map(v => D.gompertzS(x, v * a, b));
      near(sum(alive) / z.length, D.gammaGompertzS(x, a, b, s2), 0.006); near(sum(alive.map((l, i) => l * z[i])) / sum(alive), D.meanFrailty(x, a, b, s2), 0.012);
    }
  });

  test('two groups: the rate of the whole bends away from both', () => {
    const groups = [{ w: 0.7, a, b }, { w: 0.3, a: 6 * a, b }];
    for (const x of [30, 70, 95]) near(D.mixture(x, groups).hazard, -(Math.log(D.mixture(x + 1e-4, groups).S) - Math.log(D.mixture(x - 1e-4, groups).S)) / 2e-4, 1e-6);
    near(D.mixture(0, groups).shares[1], 0.3, 1e-12); assert.ok(D.mixture(90, groups).shares[1] < 0.1);
  });
});

// ------------------------------------------------------------------------------------------------ 3  comparing populations

describe('comparing populations', () => {
  const A = { m: table('NGA', 2023, 'f').mx, p: D.stablePop(lt('NGA', 2023, 'f'), lt('NGA', 2023, 'm'), 0.025).f };
  const B = { m: table('DEU', 2023, 'f').mx, p: D.stablePop(lt('DEU', 2023, 'f'), lt('DEU', 2023, 'm'), -0.005).f };

  test('Kitagawa: two parts, nothing left over, same answer from both sides', () => {
    const k = D.kitagawa(A.m, A.p, B.m, B.p), back = D.kitagawa(B.m, B.p, A.m, A.p), gap = D.crude(B.m, B.p) - D.crude(A.m, A.p);
    near(k.total, gap, 1e-15); near(k.rate + k.composition, gap, 1e-15); near(sum(k.byAge.rate), k.rate, 1e-15); near(sum(k.byAge.composition), k.composition, 1e-15);
    near(back.rate, -k.rate, 1e-15); near(back.composition, -k.composition, 1e-15);
    assert.ok(k.rate < 0 && k.composition > 0, 'lower rates, but an older population');
    near(k.rate, (D.standardize(B.m, A.p) - D.standardize(A.m, A.p) + D.standardize(B.m, B.p) - D.standardize(A.m, B.p)) / 2, 1e-15, 'the mean of two direct standardisations');
  });

  test('crude and standardised rates by hand', () => {
    near(D.crude([0.01, 0.1], [90, 10]), 0.019, 1e-15); near(D.standardize([0.01, 0.1], [50, 50]), 0.055, 1e-15);
  });

  test('Arriaga: contributions add up, and equal the formula in the textbooks', () => {
    for (const [p, q] of [[lt('DEU', 1950, 'f'), lt('DEU', 2023, 'f')], [lt('NGA', 1950, 'm'), lt('JPN', 2023, 'm')], [lt('JPN', 2023, 'f'), lt('WLD', 1950, 'f')]]) {
      const c = D.arriaga(p, q); near(sum(c), q.e0 - p.e0, 1e-11);
      near(sum(D.arriaga(p, q, { symmetric: true })), q.e0 - p.e0, 1e-11);
      for (let x = 0; x < 100; x++) { // Preston, Heuveline and Guillot 2001, section 3.10: direct effect, indirect effect and interaction
        const direct = p.lx[x] * (q.Lx[x] / q.lx[x] - p.Lx[x] / p.lx[x]), other = q.Tx[x + 1] * (p.lx[x] / q.lx[x] - p.lx[x + 1] / q.lx[x + 1]);
        near(c[x], direct + other, 1e-12, `age ${x}`);
      }
    }
    const radix = D.arriaga(D.lifeTable(table('DEU', 1950, 'f').mx, { sex: 'f', radix: 1e5 }), D.lifeTable(table('DEU', 2023, 'f').mx, { sex: 'f', radix: 100 }));
    allNear(radix, D.arriaga(lt('DEU', 1950, 'f'), lt('DEU', 2023, 'f')), 1e-10, 'whatever the radix');
  });

  test('age groups, median age, dissimilarity', () => {
    const pop = new Float64Array(101).fill(10);
    allNear(D.groupSum(pop, [0, 15, 65]), [150, 500, 360], 1e-9); near(D.popBetween(pop, 20.5, 30.25), 97.5, 1e-9); near(D.popBetween(pop, 65), 360, 1e-9); near(D.popBetween(pop, 0, 0.5), 5, 1e-9); near(D.popBetween(pop), 1010, 1e-9);
    near(D.medianAge(pop), 50.5, 1e-9); near(D.ageQuantile(pop, 0.25), 25.25, 1e-9); near(D.dissimilarity([1, 1, 0], [0, 1, 1]), 0.5, 1e-12); near(D.dissimilarity([1, 2, 3], [10, 20, 30]), 0, 1e-12);
  });
});

// ------------------------------------------------------------------------------------------------ 4  fertility

describe('fertility', () => {
  test('TFR, mean age and net reproduction rate of the United Nations', () => {
    for (const u of wpp.fertility) {
      const f = schedule(u.id, u.year), t = D.lifeTable(table(u.id, u.year, 'f').mx, { sex: 'f', ax0: table(u.id, u.year, 'f').a0 }), what = `${u.id} ${u.year}`;
      // The UN file by single ages has only 15 to 49. Births before and after matter in Nigeria and in the world, hardly in Germany and Japan.
      const few = u.id === 'DEU' || u.id === 'JPN';
      near(D.tfr(f) / u.TFR, 1, few ? 4e-4 : 0.016, `${what} TFR`); near(D.mac(f), u.MAC, few ? 0.012 : 0.21, `${what} MAC`);
      near((D.nrr(f, t, u.SRB) * u.TFR) / D.tfr(f), u.NRR, few ? 3e-4 : 0.012, `${what} NRR`);
      near(D.nrr(f.map(v => (v * D.replacementTFR(f, t, u.SRB)) / D.tfr(f)), t, u.SRB), 1, 1e-12, `${what} NRR at replacement`);
      near(D.grr(f, u.SRB), (D.tfr(f) * 100) / (100 + u.SRB), 1e-12);
    }
    near(D.replacementTFR(schedule('DEU', 2023), lt('DEU', 2023, 'f'), 105.6), 2.07, 0.006); near(D.replacementTFR(schedule('NGA', 1950), lt('NGA', 1950, 'f'), 103.8), 3.7, 0.05);
  });

  test('shifting a schedule loses no births and moves the mean by the shift', () => {
    const f = schedule('JPN', 2023);
    for (const shift of [-3, -0.4, 0.25, 2.7]) { const g = D.shiftFertility(f, { shift }); near(D.tfr(g), D.tfr(f), 1e-12); near(D.mac(g), D.mac(f) + shift, 1e-10); }
    const g = D.shiftFertility(f, { shift: 1 }); near(g[31], f[30], 1e-12);
    const s = D.shiftFertility(f, { tfr: 3, spread: 1.2 }); near(D.tfr(s), 3, 1e-12); near(D.mac(s), D.mac(f), 0.01); near(D.sdac(s) / D.sdac(f), 1.2, 0.01);
    for (const [shift, age] of [[-60, 0], [200, 100]]) near(D.shiftFertility(f, { shift })[age], D.tfr(f), 1e-12, 'nothing falls over the edge');
    allNear(D.shiftFertility(f), f, 1e-15); near(D.tfr(D.shiftFertility(new Float64Array(101), { tfr: 2 })), 0, 0);
  });

  test('model schedules have exactly the level, mean and spread asked for', () => {
    for (const make of [D.gammaFertility, D.betaFertility]) for (const o of [{ tfr: 1.4, mac: 31.5, sd: 5.4 }, { tfr: 6.5, mac: 29, sd: 7.5 }, { tfr: 2, mac: 24, sd: 4 }]) {
      const f = make(o); assert.equal(f.length, 101); near(D.tfr(f), o.tfr, 1e-10); near(D.mac(f), o.mac, 1e-7); near(D.sdac(f), o.sd, 1e-7); assert.ok(f.every(v => v >= 0) && f[11] === 0 && f[56] === 0);
    }
    // and exactly the shapes they are named after: the logarithm is a straight line in ln(age - 12) and ln(56 - age) or age
    const ages = range(40, i => 14 + i), straight = (f, last) => D.ols(ages.map(x => [1, Math.log(x - 11.5), last(x)]), ages.map(x => Math.log(f[x]))).r2;
    near(straight(D.betaFertility({ tfr: 2, mac: 29, sd: 6 }), x => Math.log(55.5 - x)), 1, 1e-12); near(straight(D.gammaFertility({ tfr: 2, mac: 29, sd: 6 }), x => x), 1, 1e-12);
    for (const f of [D.betaFertility(), D.gammaFertility()]) { near(D.tfr(f), 2.1, 1e-10); near(D.mac(f), 29, 1e-7); near(D.sdac(f), 6, 1e-7); }
    const real = schedule('DEU', 2023), model = D.betaFertility({ tfr: D.tfr(real), mac: D.mac(real), sd: D.sdac(real) }); assert.ok(D.dissimilarity(real, model) < 0.05);
  });

  test('tempo: every woman has two children, each cohort g years later, and the period rate dips', () => {
    const g = 0.12, age = (x, cohort) => Math.exp(-0.5 * ((x - 27 - g * cohort) / 5) ** 2) / (5 * Math.sqrt(2 * Math.PI)); // rate of a cohort at age x, two children = 2 x
    const period = t => { const f = x => 2 * age(x, t - x), T = integrate(f, 0, 70), M = integrate(x => x * f(x), 0, 70) / T; return { T, M }; };
    const r = period(1).M - period(0).M; near(r, g / (1 + g), 1e-6); near(period(0).T, 2 / (1 + g), 1e-6); near(D.tempoAdjusted(period(0).T, r), 2, 1e-6);
  });
});

// ------------------------------------------------------------------------------------------------ 5  projection and stable populations

describe('projection', () => {
  const P = load('wpp-projection'), rates = (m, year = 2023) => { const f = new Float64Array(101); m.asfr15to49.forEach((v, i) => { f[15 + i] = v / 1000; }); return { mxF: m.mxF, mxM: m.mxM, asfr: f, srb: m.SRB, year }; };
  const people = p => sum(p.f) + sum(p.m);

  test('the world from 1 January 2022 to 1 January 2023, as the United Nations have it', () => {
    const out = D.project1(P.step.start, rates(P.step));
    near(people(out) / people(P.step.end), 1, 1e-4); near(out.births / P.step.Births, 1, 0.004, 'births; the rates lack mothers under 15 and over 49'); near(out.deaths / P.step.Deaths, 1, 2e-4);
    for (let x = 1; x < 85; x++) near((out.f[x] + out.m[x]) / (P.step.end.f[x] + P.step.end.m[x]), 1, 0.002, `age ${x}`);
  });

  test('the balance is exact, also with migrants, and nobody becomes a negative number', () => {
    const start = P.step.start, r = rates(P.step), migF = range(101, x => 20 * Math.sin(x)), migM = range(101, x => (x > 90 ? -1e9 : 500));
    for (const early of [0, 0.5, 1]) {
      const out = D.project1(start, { ...r, migF, migM, early });
      near(people(out), people(start) + out.births - out.deaths + out.mig, 1e-5); assert.ok(out.m.every(v => v >= 0) && out.deaths > 0);
    }
    near(D.project1(start, { ...r, migF, migM: new Float64Array(101) }).mig, sum(migF), 1e-6);
    // at the end of the year they are simply added, at the start they live through the year like everybody else, and the default is half of each
    const all = range(101, x => 3000 + 10 * x), none = D.project1(start, r), late = D.project1(start, { ...r, migF: all, migM: all, early: 0 }), soon = D.project1(start, { ...r, migF: all, migM: all, early: 1 }), half = D.project1(start, { ...r, migF: all, migM: all }), moved = D.project1({ f: start.f.map((v, x) => v + all[x]), m: start.m.map((v, x) => v + all[x]) }, r);
    for (const sex of 'fm') { allNear(late[sex], none[sex].map((v, x) => v + all[x]), 1e-6, `late ${sex}`); allNear(soon[sex], moved[sex], 1e-6, `early ${sex}`); allNear(half[sex], late[sex].map((v, x) => (v + soon[sex][x]) / 2), 1e-3, `half ${sex}`); }
  });

  test('momentum: the projection of the United Nations with fertility at replacement from 2024', () => {
    for (const m of P.momentum) {
      const base = rates(m), ltF = D.lifeTable(m.mxF, { sex: 'f' }), ltM = D.lifeTable(m.mxM, { sex: 'm' }), asfr = D.shiftFertility(base.asfr, { tfr: D.replacementTFR(base.asfr, ltF, m.SRB) });
      const path = D.projectYears(m.start, 2024, 1500, () => ({ ltF, ltM, asfr, srb: m.SRB })), at = y => path[y - 2024];
      for (const year of [2025, 2030, 2040, 2050, 2060, 2075, 2090, 2100]) near(at(year).total / m.un[year].pop, 1, 0.004, `${m.id} ${year}`);
      near(D.momentum(m.start, base.asfr, ltF, m.SRB, ltM), path[1500].total / path[0].total, 1e-6, `${m.id} formula against 1,500 years of projection`);
      near(D.momentum(m.start.f, base.asfr, ltF, m.SRB), sum(path[1500].f) / sum(path[0].f), 1e-6, `${m.id} women`);
      assert.equal(path.length, 1501); assert.ok(Number.isNaN(path[0].births)); near(path[1].total, path[0].total + path[1].births - path[1].deaths, 1e-6);
    }
    const [DEU, NGA] = P.momentum; assert.ok(D.momentum(NGA.start.f, rates(NGA).asfr, D.lifeTable(NGA.mxF, { sex: 'f' })) > 1.4); assert.ok(D.momentum(DEU.start.f, rates(DEU).asfr, D.lifeTable(DEU.mxF, { sex: 'f' })) < 0.85);
  });

  test('a stationary population is stationary, a stable one keeps its shape', () => {
    for (const [id, year] of [['DEU', 2023], ['NGA', 1950], ['JPN', 1950]]) {
      const ltF = lt(id, year, 'f'), ltM = lt(id, year, 'm'), f = schedule(id, year), s = srb(id, year);
      for (const asfr of [f, D.shiftFertility(f, { tfr: D.replacementTFR(f, ltF, s) })]) {
        const r = D.lotkaR(asfr, ltF, s), start = D.stablePop(ltF, ltM, r, s), next = D.project1(start, { ltF, ltM, asfr, srb: s });
        near(people(start), 1, 1e-12); allNear(next.f, start.f.map(v => v * Math.exp(r)), 1e-13, `${id} women`); allNear(next.m, start.m.map(v => v * Math.exp(r)), 1e-13, `${id} men`);
        if (asfr !== f) { near(r, 0, 1e-14); near(next.births, next.deaths, 1e-13); }
        near(Math.exp(r * D.generationLength(asfr, ltF, s)), D.nrr(asfr, ltF, s), 1e-6, 'one generation multiplies by R0');
      }
    }
    assert.equal(D.lotkaR(new Float64Array(101), lt('DEU', 2023, 'f')), -Infinity);
  });

  test('growth rate: the solution of the textbook equation, and of the matrix', () => {
    for (const [id, year] of [['DEU', 2023], ['NGA', 2023], ['WLD', 1950]]) {
      const ltF = lt(id, year, 'f'), f = schedule(id, year), s = srb(id, year), r = D.lotkaR(f, ltF, s), k = 100 / (100 + s);
      near(sum(range(101, x => f[x] * k * ltF.Lx[x] * Math.exp(-r * (x + 0.5)))), 1, 3e-4, `${id} midpoint form of Euler and Lotka's equation`);
      const L = D.leslie(f, ltF, s); let v = new Float64Array(101).fill(1), growth = 1;
      for (let i = 0; i < 2500; i++) { const t = D.leslieStep(v, L), size = sum(t); growth = size / sum(v); v = t.map(q => q / size); }
      near(Math.log(growth), r, 1e-13, `${id} dominant eigenvalue`);
    }
  });

  test('the size of the life table does not matter, and 105 boys per 100 girls are the default', () => {
    const f = schedule('DEU', 2023), small = [lt('DEU', 2023, 'f'), lt('DEU', 2023, 'm')], big = ['f', 'm'].map(sex => D.lifeTable(table('DEU', 2023, sex).mx, { sex, radix: 1e5 })), pop = D.stablePop(small[0], small[1], 0.01);
    for (const [name, use] of Object.entries({
      nrr: (F, M, s) => [D.nrr(f, F, s)], replacementTFR: (F, M, s) => [D.replacementTFR(f, F, s)], grr: (F, M, s) => [D.grr(f, s)], lotkaR: (F, M, s) => [D.lotkaR(f, F, s)], generationLength: (F, M, s) => [D.generationLength(f, F, s)],
      lotkaWave: (F, M, s) => Object.values(D.lotkaWave(f, F, s)), stablePop: (F, M, s) => D.stablePop(F, M, 0.01, s).m, leslie: (F, M, s) => D.leslie(f, F, s).fert, survivalRatios: F => [...D.survivalRatios(F).s, D.survivalRatios(F).birth],
      momentum: (F, M, s) => [D.momentum(pop, f, F, s, M), D.momentum(pop.f, f, F, s)], project1: (F, M, s) => { const p = D.project1(pop, { ltF: F, ltM: M, asfr: f, srb: s }); return [...p.f, ...p.m, p.births, p.deaths]; },
      sullivan: F => [D.sullivan(F, F.lx.map((_, x) => x / 200), 65)], arriaga: (F, M) => D.arriaga(F, M), lxAt: F => [D.lxAt(F, 70.3) / F.radix, D.exAt(F, 70.3), D.probBetween(F, 3, 70.3), D.ageAtSurvival(F, 0.2), D.sampleDeathAge(F, 0.7, 20), D.ageAtRemaining(F, 15)],
    })) { const want = use(...small, 105); allNear(use(...big, 105), want, 1e-9, `${name} radix`); allNear(use(...small), want, 0, `${name} default`); }
    allNear([D.sullivan(small[0], new Float64Array(101).fill(0.25), 65)], [0.75 * small[0].ex[65]], 1e-10);
  });

  test('the Leslie matrix does what the projection does', () => {
    const ltF = lt('NGA', 2023, 'f'), ltM = lt('NGA', 2023, 'm'), asfr = schedule('NGA', 2023), L = D.leslie(asfr, ltF, 103.8), start = { f: P.step.start.f, m: P.step.start.m };
    const full = D.project1(start, { ltF, ltM, asfr, srb: 103.8 }), one = D.leslieStep(start.f, L); allNear(one, full.f, 1e-6);
    const self = Float64Array.from(start.f); D.leslieStep(self, L, self); allNear(self, one, 0, 'in place'); assert.equal(L.fert.length, 101); assert.equal(L.surv.length, 100);
  });

  test('waves: the second solution of the equation, one generation long', () => {
    for (const [id, year] of [['DEU', 2023], ['NGA', 1950], ['JPN', 1950]]) {
      const ltF = lt(id, year, 'f'), f = schedule(id, year), w = D.lotkaWave(f, ltF, srb(id, year)), L = D.leslie(f, ltF, srb(id, year)), u = w.r - Math.LN2 / w.halfLife, v = (2 * Math.PI) / w.period;
      let re = 0, im = 0, l = 1; for (let x = 0; x < 60; x++) { re += L.fert[x] * l * Math.exp(-u * (x + 1)) * Math.cos(v * (x + 1)); im += L.fert[x] * l * Math.exp(-u * (x + 1)) * Math.sin(v * (x + 1)); l *= L.surv[x]; }
      near(re, 1, 1e-10); near(im, 0, 1e-10); near(w.period / D.mac(f), 1, 0.12); near(w.perCycle, 2 ** (-w.period / w.halfLife), 1e-12);
    }
    // the slowest wave out of many: period and half-life from the eigenvalues of the matrix (numpy.linalg.eigvals). In the first schedule a second wave of 21 years dies out almost as slowly
    for (const [tfr, mac, sd, period, halfLife] of [[6.5, 29, 8.5, 31.237775161, 9.887937179], [6, 31, 7.5, 31.46964353, 16.551508924], [2, 30, 4, 30.3114126, 59.110977983]]) { const w = D.lotkaWave(D.betaFertility({ tfr, mac, sd }), lt('NGA', 1950, 'f')); near(w.period, period, 1e-7); near(w.halfLife, halfLife, 1e-7); }
    assert.ok(Number.isNaN(D.lotkaWave(new Float64Array(101), lt('DEU', 2023, 'f')).period), 'no children, no waves');
  });
});

// ------------------------------------------------------------------------------------------------ 6, 7  migration, counting

describe('migration', () => {
  test('Rogers and Castro 1981, table 1: men leaving Stockholm, 1974', () => {
    const x = range(12001, i => i / 100), m = D.rogersCastro(x, D.ROGERS_CASTRO_STOCKHOLM, null), top = (from, to, sign = 1) => x.slice(from * 100, to * 100).reduce((k, _, i) => (sign * m[from * 100 + i] > sign * m[k] ? from * 100 + i : k), from * 100);
    assert.deepEqual(D.ROGERS_CASTRO, { a1: 0.02, alpha1: 0.1, a2: 0.06, mu2: 20, alpha2: 0.1, lambda2: 0.4, c: 0.003 }, 'table 17, the simplified basic standard schedule');
    assert.deepEqual(D.ROGERS_CASTRO_STOCKHOLM, { a1: 0.033, alpha1: 0.097, a2: 0.059, mu2: 20.8, alpha2: 0.077, lambda2: 0.374, a3: 0.059 * 0.003, mu3: 76.55, alpha3: 0.776, lambda3: 0.145, c: 0.003 }, 'table 1; a3 from the printed ratio a3/a2');
    // printed there: low point 16.39, high peak 24.68, retirement peak 64.80, jump 0.029. The parameters are rounded to three decimals.
    near(x[top(5, 22, -1)], 16.39, 0.2); near(x[top(18, 40)], 24.68, 0.1); near(x[top(55, 80)], 64.8, 0.1); near(m[top(18, 40)] - m[top(5, 22, -1)], 0.029, 0.002);
  });
  test('scaled to a total; gravity falls with the square of distance', () => {
    const m = D.rogersCastro(101); near(sum(m), 1, 1e-12); near(m.indexOf(Math.max(...m)), 23, 1); near(sum(D.rogersCastro([0, 1, 2], D.ROGERS_CASTRO, 500)), 500, 1e-9);
    near(D.gravity(10, 20, 2), 50, 1e-12); near(D.gravity(10, 20, 4), 12.5, 1e-12); allNear(D.rogersCastro([0, 10], { a1: 1, alpha1: 0.1 }, null), [1, Math.exp(-1)], 1e-12); allNear(D.rogersCastro([0, 10], { c: 0.5 }, null), [0.5, 0.5], 1e-12); near(D.gravity(1e6, 2e6, 300, { k: 2, alpha: 0.5, beta: 0.5, gamma: 1 }), (2 * Math.sqrt(2) * 1e6) / 300, 1e-6);
  });
});

describe('counting', () => {
  test('a box on the Lexis diagram, by hand', () => {
    const box = { t0: 2000, t1: 2010, x0: 0, x1: 5 };
    //  born 1998 dies at 3.5 (inside); born 2004 lives on (leaves at age 5); born 2008 lives on (time is up); born 1990 too old; born 2003 dies at 7 (after leaving)
    const b = D.lexisBox([1998, 2004, 2008, 1990, 2003], [3.5, Infinity, Infinity, 80, 7], box);
    near(b.personYears, 1.5 + 5 + 2 + 5, 1e-9); assert.equal(b.deaths, 1); near(b.rate, 1 / 13.5, 1e-12); assert.deepEqual(b.segments.map(s => s.i), [0, 1, 2, 4]); assert.deepEqual(b.segments[0], { i: 0, from: 2000, to: 2001.5, died: true });
    assert.equal(D.lexisBox([], [], box).rate, 0); near(D.lexisBox([2009.5], [0.25], box).rate, 4, 1e-9, 'one death in a quarter of a person-year');
  });
  test('occurrence over exposure finds the death rate that a crowd was simulated with', () => {
    const r = D.rng(11), birth = range(30000, () => 1900 + 60 * r()), life = birth.map(b => D.simulateLife(r, x => 0.002 * Math.exp(0.05 * x), b));
    const box = D.lexisBox(birth, life, { t0: 1970, t1: 1990, x0: 40, x1: 41 }); near(box.rate, 0.002 * Math.exp(2), (4 * box.rate) / Math.sqrt(box.deaths));
  });
  test('Whipple: 100 without heaping, 500 if every age ends in 0 or 5', () => { near(D.whipple(new Float64Array(101).fill(7)), 100, 1e-12); near(D.whipple(range(101, x => (x % 5 ? 0 : 3))), 500, 1e-12); near(D.whipple(range(101, x => (x % 10 === 7 ? 9 : 0))), 0, 1e-12); });
  test('counting twice: 1,000 people, two counts that find 60 and 50 per cent', () => {
    near(D.lincolnPetersen(600, 500, 300), 1000, 1e-12); assert.equal(D.lincolnPetersen(5, 5, 0), Infinity); near(D.chapman(600, 500, 300), (601 * 501) / 301 - 1, 1e-9); near(D.chapmanSE(600, 500, 300), 25.695777145, 1e-8);
    const r = D.rng(5), est = [], se = []; for (let i = 0; i < 6000; i++) { const m = D.binomial(r, 1000, 0.3), n1 = m + D.binomial(r, 1000 - m, 0.3 / 0.7), n2 = m + D.binomial(r, 1000 - n1, 0.5); est.push(D.chapman(n1, n2, m)); se.push(D.chapmanSE(n1, n2, m)); }
    const mean = sum(est) / est.length, sd = Math.sqrt(sum(est.map(v => (v - mean) ** 2)) / est.length); near(mean, 1000, (4 * sd) / Math.sqrt(est.length)); near(sum(se) / se.length / sd, 1, 0.05);
  });
});

// ------------------------------------------------------------------------------------------------ 8  event history

describe('unfinished stories', () => {
  // Weeks in remission of 42 children with leukaemia, 21 on 6-MP and 21 on placebo: Freireich et al. 1963, Blood 21:699-716,
  // the example in Cox 1972 and most textbooks. The expected values were computed with statsmodels 0.15 and lifelines 0.30.
  const drug = [[10, 1], [7, 1], [32, 0], [23, 1], [22, 1], [6, 1], [16, 1], [34, 0], [32, 0], [25, 0], [11, 0], [20, 0], [19, 0], [6, 1], [17, 0], [35, 0], [6, 1], [13, 1], [9, 0], [6, 0], [10, 0]];
  const placebo = [1, 22, 3, 12, 8, 17, 2, 11, 8, 12, 2, 5, 4, 15, 8, 23, 5, 11, 4, 1, 8];

  test('Kaplan-Meier', () => {
    const km = D.kaplanMeier(drug.map(d => d[0]), drug.map(d => d[1]));
    assert.deepEqual(km.map(k => [k.t, k.atRisk, k.d]), [[0, 21, 0], [6, 21, 3], [7, 17, 1], [10, 15, 1], [13, 12, 1], [16, 11, 1], [22, 7, 1], [23, 6, 1]]);
    allNear(km.map(k => k.S), [1, 0.857143, 0.806723, 0.752941, 0.690196, 0.627451, 0.537815, 0.448179], 6e-7);
    allNear(km.slice(1).map(k => k.se / k.S), [0.089087, 0.107764, 0.127964, 0.15476, 0.181773, 0.238435, 0.300307], 6e-7);
    near(D.kmAt(km, 5.99), 1, 0); near(D.kmAt(km, 6), 18 / 21, 1e-12); near(D.kmAt(km, 99), 0.448179, 6e-7);
  });
  test('without censoring it is the share still waiting', () => {
    const km = D.kaplanMeier(placebo); for (const t of [0, 1, 4.5, 8, 22.9, 23]) near(D.kmAt(km, t), placebo.filter(v => v > t).length / placebo.length, 1e-12); assert.equal(km.at(-1).S, 0); assert.ok(km.every(k => Number.isFinite(k.se)));
  });
  test('Cox regression', () => {
    const times = [...placebo, ...drug.map(d => d[0])], events = [...placebo.map(() => 1), ...drug.map(d => d[1])], group = times.map((_, i) => (i < 21 ? 1 : 0)), c = D.coxTwoGroups(times, events, group);
    near(c.logHR, 1.57212515, 1e-7); near(c.se, 0.41239672, 1e-6); near(c.hr, 4.8168739, 1e-6); near(c.lo, 2.146508, 2e-6); near(c.hi, 10.809311, 1e-5); near(D.coxTwoGroups(times, events, group.map(g => 1 - g)).logHR, -c.logHR, 1e-10);
  });
});

// ------------------------------------------------------------------------------------------------ 9  states

describe('healthy, ill, dead', () => {
  const mx = table('DEU', 2023, 'f').mx, onset = range(101, x => 0.002 * Math.exp(0.055 * x)), recovery = range(101, x => 0.3 * Math.exp(-0.02 * x)), split = D.splitMortality(mx, { onset, recovery, ratio: 3 }), M = D.multistate(split);

  test('agrees with a fine numerical integration', () => {
    let h = 1, i = 0, H = 0, I = 0; const n = 1000;
    for (let x = 0; x < 100; x++) for (let k = 0; k < n; k++) { // midpoint steps of a thousandth of a year
      const o = onset[x], r = recovery[x], a = split.mortH[x], b = split.mortI[x], d = 1 / n, h2 = h + (d / 2) * (-(o + a) * h + r * i), i2 = i + (d / 2) * (o * h - (r + b) * i);
      H += d * h2; I += d * i2; h += d * (-(o + a) * h2 + r * i2); i += d * (o * h2 - (r + b) * i2);
    }
    near(M.healthy[100], h, 1e-7); near(M.ill[100], i, 1e-7); near(sum(M.LH.slice(0, 100)), H, 1e-5); near(sum(M.LI.slice(0, 100)), I, 1e-5);
  });
  test('known mortality is reproduced; the parts add up', () => {
    for (let x = 0; x < 101; x++) { near((split.mortH[x] * M.LH[x] + split.mortI[x] * M.LI[x]) / (M.LH[x] + M.LI[x]) / mx[x], 1, x < 100 ? 1e-4 : 0.05, `age ${x}`); near(M.healthy[x] + M.ill[x] + M.dead[x], 1, 1e-12); near(M.ex[x], M.hx[x] + M.ux[x], 1e-12); }
    near(M.e0, lt('DEU', 2023, 'f').e0, 0.03, 'e0'); near(M.healthyYears + M.unhealthyYears, M.e0, 1e-10); near(M.hx[65], sum(M.LH.slice(65)) / (M.healthy[65] + M.ill[65]), 1e-10); near(M.ux[65], sum(M.LI.slice(65)) / (M.healthy[65] + M.ill[65]), 1e-10); assert.ok(M.unhealthyYears > 5 && M.unhealthyYears < 30);
    near(D.sullivan(lt('DEU', 2023, 'f'), M.LI.map((v, x) => v / (v + M.LH[x]))), M.healthyYears, 0.03, "Sullivan's method with the prevalence of the model");
  });
  test('equal rates in both states: the split does not matter', () => {
    const m = new Float64Array(101).fill(0.02), s = D.multistate({ onset: m, recovery: m, mortH: m, mortI: m }); near(s.e0, 50, 1e-9);
    const none = new Float64Array(101), h = D.multistate({ onset: none, recovery: none, mortH: m, mortI: m }); near(h.healthyYears, 50, 1e-9); assert.equal(h.unhealthyYears, 0);
    near(D.multistate({ onset: none, recovery: none, mortH: m, mortI: m }, { startHealthy: 0.25 }).unhealthyYears, 37.5, 1e-9);
    const ten = D.multistate({ onset: m, recovery: m, mortH: m, mortI: m }, { ages: 10 }); assert.equal(ten.ex.length, 10); near(ten.ex[9], 50, 1e-9); assert.equal(D.simulateStates(D.rng(1), split, 'ill')[0].state, 'ill');
  });
  test('no risk at all, and the case in which both ways out of health and illness are equally fast', () => {
    const calm = D.multistate({ onset: [0, 0.1, 0.1], recovery: [0, 0, 0], mortH: [0, 0.02, 0.02], mortI: [0, 0.12, 0.12] }), e = Math.exp(-0.12); // illness: 0.1 t e^(-0.12 t)
    allNear([calm.healthy[1], calm.ill[1], calm.LH[0], calm.LI[0]], [1, 0, 1, 0], 1e-15); allNear([calm.healthy[2], calm.ill[2]], [e, 0.1 * e], 1e-12); near(calm.LH[1], (1 - e) / 0.12, 1e-12); near(calm.LI[1], (0.1 * (1 - 1.12 * e)) / 0.12 ** 2, 1e-12);
    const tiny = 5e-4, rare = D.multistate({ onset: [tiny, 1], recovery: [0, 1], mortH: [0, 1], mortI: [tiny, 1] }); near(rare.LI[0], tiny * (1 / 2 - tiny / 3 + tiny ** 2 / 8), 1e-15, 'the same with rare events');
  });
  test('agrees with 30,000 simulated lives', () => {
    const r = D.rng(8), N = 30000; let ill = 0, ill2 = 0, all = 0, all2 = 0;
    for (let k = 0; k < N; k++) { const p = D.simulateStates(r, split); let u = 0; for (let j = 1; j < p.length; j++) if (p[j - 1].state === 'ill') u += p[j].age - p[j - 1].age; const e = p.at(-1).age; assert.equal(p[0].age, 0); assert.equal(p.at(-1).state, 'dead'); ill += u; ill2 += u * u; all += e; all2 += e * e; }
    near(all / N, M.e0, 4 * Math.sqrt((all2 / N - (all / N) ** 2) / N)); near(ill / N, M.unhealthyYears, 4 * Math.sqrt((ill2 / N - (ill / N) ** 2) / N));
  });
});

// ------------------------------------------------------------------------------------------------ 10  kinship

describe('kinship', () => {
  const c19 = load('caswell2019'), c22 = load('caswell2022'), zero = n => new Float64Array(n), last0 = p => Float64Array.from(p, (v, i) => (i === p.length - 1 ? 0 : v));
  const relative = (got, want, tolerance, what) => assert.ok(Math.abs(got - want) <= tolerance * Math.abs(want) + 1e-9, `${what} got ${got}, published program ${want}`);

  test('women only: the numbers of Caswell (2019) for Japan 1947 and 2014, 14 kinds of relatives', () => {
    for (const [year, d] of Object.entries(c19.years)) {
      const n = d.qx.length, px = d.qx.map(q => 1 - q), birth = px.map((p, x) => (p * d.fx[x]) / 2), growth = Math.exp(d.r); // daughters, as he defines them
      const w = [1]; for (let x = 1; x < n; x++) w.push((w[x - 1] * px[x - 1]) / growth);
      near(sum(w.map((v, x) => v * birth[x])) / growth, 1, 1e-9, 'his growth rate solves the equation');
      const pi = birth.map((f, x) => f * w[x]), all = sum(pi), k = D.kinMatrixModel({ n, surv: [last0(px), zero(n)], birth: [birth, zero(n)], focal: birth, share: [1, 0], infant: [1, 1], pi: [pi.map(v => v / all), zero(n)] });
      for (const type in d.living) d.living[type].forEach((v, i) => { relative(k.count[type][2 * 10 * i], v, 1e-7, `${year} ${type} at ${10 * i}`); relative(k.lost[type][2 * 10 * i], d.dead[type][i], 1e-7, `${year} dead ${type} at ${10 * i}`); });
      for (const type in d.agesAt30) d.agesAt30[type].forEach((v, y) => relative(k.living[type][30 * 2 * n + y], v, 1e-7, `${year} ${type} aged ${y}`));
    }
  });

  test('and what he says about them: at 30, a living grandmother is about 4 times more likely in 2014', () => {
    const J = year => D.kinship({ asfr: c19.years[year].fx, mxF: c19.years[year].qx.map(q => D.probToRate(q, 0.5)), femaleLine: true });
    const now = J(2014), then = J(1947); near(now.count('grandparents', 30) / then.count('grandparents', 30), 4.1, 0.25);
    assert.ok(then.count('cousins', 40) > 5 * now.count('cousins', 40)); // figure 5
  });

  test('both sexes: the numbers of Caswell (2022) for France and Senegal', () => {
    for (const [name, d] of Object.entries(c22.countries)) {
      const k = D.kinMatrixModel({ n: d.pxF.length, surv: [last0(d.pxF), last0(d.pxM)], birth: [d.fF, d.fM], focal: d.fF, share: [0.5, 0.5], infant: [1, 1], pi: [d.piF, d.piM] });
      for (const type in d.women) d.women[type].forEach((v, i) => { relative(k.count[type][20 * i], v, 1e-7, `${name} women ${type} at ${10 * i}`); relative(k.count[type][20 * i + 1], d.men[type][i], 1e-7, `${name} men ${type} at ${10 * i}`); });
    }
  });

  test('a world in which nobody dies: every number by hand', () => {
    const mxF = new Float64Array(101); mxF[100] = 1; const asfr = new Float64Array(101); asfr.fill(0.3, 20, 28); // 2.4 children, at 20 to 27
    const k = D.kinship({ asfr, mxF, srb: 105 }), T = 2.4, both = (200 / 205) * T; // children per woman; per person of either sex: men have fewer, there are more of them
    allNear(['parents', 'grandparents', 'greatGrandparents'].map(t => k.count(t, 0)), [2, 4, 8], 1e-9); near(k.count('grandparents', 40), 4, 1e-9);
    allNear(['siblings', 'niecesNephews', 'auntsUncles', 'cousins', 'children', 'grandchildren', 'greatGrandchildren'].map(t => k.count(t, 60) + k.lost(t, 60)), [T, T * both, 2 * T, 2 * T * both, T, T * both, 0], 1e-9);
    near(k.count('greatGrandchildren', 90) + k.lost('greatGrandchildren', 90), T * both * both, 1e-9);
    near(k.count('siblings', 60, 'm') / k.count('siblings', 60, 'f'), 1.05, 1e-12); near(k.motherAge, 24, 0.3); near(D.mac(k.ages('mother', 12.5)) - 12.5, k.motherAge, 0.5 + 1e-9); near(k.count('children', 99.5), (k.count('children', 99) + k.count('children', 100)) / 2, 1e-12); near(k.count('children', 100), T, 1e-12);
  });

  test('the same risk of death at every age: the mother of an x-year-old is alive with probability (1 - q)^x', () => {
    const k = D.kinship({ asfr: schedule('DEU', 2023), mxF: new Float64Array(101).fill(0.02) }), stay = 1 - 0.02 / 1.01;
    for (const x of [0, 1, 50, 99, 100]) for (const who of ['mother', 'father']) near(k.count(who, x), stay ** x, 1e-12, `${who} at ${x}`);
    near(k.count('mother', 99.5), (stay ** 99 + stay ** 100) / 2, 1e-12); near(k.count('grandparents', 30), k.count('grandparents', 0) * stay ** 30, 1e-12); near(k.lost('mother', 100), 1 - stay ** 100, 1e-12); near(sum(k.ages('father', 100)), stay ** 100, 1e-12);
  });

  const input = (id, year, o) => ({ asfr: schedule(id, year), mxF: table(id, year, 'f').mx, mxM: table(id, year, 'm').mx, srb: srb(id, year), ...o });

  test('men with the rates of women: exactly the factors 2, 4 and 8 of Goodman, Keyfitz and Pullum', () => {
    const { asfr, mxF } = input('NGA', 2023), line = D.kinship({ asfr, mxF, srb: 100, femaleLine: true }), all = D.kinship({ asfr, mxF, srb: 100 }), real = D.kinship({ asfr, mxF, srb: 105 }), lineR = D.kinship({ asfr, mxF, srb: 105, femaleLine: true }), s = 205 / 100;
    const real2 = { children: s, grandchildren: 2 * s, greatGrandchildren: 4 * s, parents: 2, grandparents: 4, greatGrandparents: 8, siblings: s, niecesNephews: 2 * s, auntsUncles: 2 * s, cousins: 4 * s };
    for (const type of all.types) for (const age of [0, 7.5, 30, 55, 80]) {
      relative(all.count(type, age), D.GKP_FACTORS[type] * line.count(type, age), 1e-10, type); relative(real.count(type, age), real2[type] * lineR.count(type, age), 1e-10, `${type}, 105 boys per 100 girls`);
    }
    near(line.r, lt('NGA', 2023, 'f') && D.lotkaR(asfr, lt('NGA', 2023, 'f'), 100), 1e-14); assert.ok(Number.isNaN(line.fatherAge));
  });

  test('agrees with families simulated person by person', () => {
    for (const [id, year, gap, N, focal] of [['DEU', 2023, 3, 15000, 'f'], ['NGA', 1950, 8, 4000, 'm']]) {
      const k = D.kinship(input(id, year, { gap, focal })), r = D.rng(year), ages = [0, 25, 50, 75], S = {}, S2 = {}, lost = {};
      for (const t of k.types) for (const x of 'fm') { S[t + x] = zero(4); S2[t + x] = zero(4); lost[t + x] = zero(4); }
      for (let i = 0; i < N; i++) {
        const c = {};
        for (const p of k.sample(r)) ages.forEach((a, j) => { if (p.born <= a && p.died > a) (c[p.type + p.sex] ??= [0, 0, 0, 0])[j]++; if (p.died > 0 && p.died <= a) lost[p.type + p.sex][j]++; });
        for (const t in c) c[t].forEach((v, j) => { S[t][j] += v; S2[t][j] += v * v; });
      }
      for (const t of k.types) for (const x of 'fm') ages.forEach((a, j) => {
        const mean = S[t + x][j] / N, want = k.count(t, a, x), se = Math.sqrt(Math.max(S2[t + x][j] / N - mean ** 2, want) / N);
        near(mean, want, 4.5 * se + 0.004 * want, `${id} ${t} ${x} at ${a}`); near(lost[t + x][j] / N, k.lost(t, a, x), 6 * se + 6 * Math.sqrt(k.lost(t, a, x) / N) + 0.004 * want + 1e-3, `${id} dead ${t} ${x} at ${a}`);
      });
    }
  });

  test('reads sensibly', () => {
    const k = D.kinship(input('DEU', 2023, { gap: 3 })), f = schedule('DEU', 2023);
    assert.deepEqual(k.types, ['children', 'grandchildren', 'greatGrandchildren', 'parents', 'grandparents', 'greatGrandparents', 'siblings', 'niecesNephews', 'auntsUncles', 'cousins']); assert.deepEqual(Object.keys(D.KIN_NAMES), k.types.slice());
    near(k.count('parents', 0), 2, 1e-12); near(k.count('mother', 0), 1, 1e-12); near(k.count('father', 40), k.count('parents', 40, 'm'), 1e-15); assert.ok(k.count('mother', 60) > 2 * k.count('father', 60), 'mothers outlive fathers');
    near(k.count('children', 60) + k.lost('children', 60), D.tfr(f), 1e-10, 'born = living + dead'); near(k.count('olderSiblings', 20) + k.count('youngerSiblings', 20), k.count('siblings', 20), 1e-12);
    near(k.count('siblings', 45) + k.lost('siblings', 45), D.tfr(f), 0.02, 'as many siblings as the TFR'); near(k.fatherAge - k.motherAge, 3, 0.1);
    const men = D.kinship(input('DEU', 2023, { asfrM: D.shiftFertility(f, { shift: 3, tfr: 9 }) })); for (const t of k.types) near(men.count(t, 40, 'm'), k.count(t, 40, 'm'), 1e-12, `${t}: men's own schedule, of which only the shape counts`);
    for (const t of k.types) { near(sum(k.ages(t, 37)), k.count(t, 37), 1e-12); near(sum(k.ages(t, 37.4, 'm')), k.count(t, 37.4, 'm'), 1e-12); near(k.count(t, 37.4), 0.6 * k.count(t, 37) + 0.4 * k.count(t, 38), 1e-12); }
    near(D.mac(k.ages('mother', 30)), k.motherAge + 30, 0.6, 'the mother is 30 years older than at the birth'); assert.throws(() => k.count('friends', 3), /Unknown relative/);
    // a man has fewer children than a woman where there are more men, and the same parents as his sister
    const him = D.kinship({ asfr: f, mxF: table('DEU', 2023, 'f').mx, srb: 105, focal: 'm' }); near(him.count('children', 80) + him.lost('children', 80), (D.tfr(f) * 100) / 105, 1e-12);
    const brother = D.kinship(input('DEU', 2023, { gap: 3, focal: 'm' })); for (const t of ['parents', 'siblings', 'cousins']) near(brother.count(t, 50), k.count(t, 50), 1e-12);
    // in a sampled family everybody hangs on to the right relative
    const via = { children: 'Focal', grandchildren: 'children', greatGrandchildren: 'grandchildren', parents: 'Focal', grandparents: 'parents', greatGrandparents: 'grandparents', siblings: 'parents', niecesNephews: 'siblings', auntsUncles: 'grandparents', cousins: 'auntsUncles' }, r = D.rng(1), nigeria = D.kinship(input('NGA', 1950)), line = D.kinship(input('NGA', 1950, { femaleLine: true }));
    for (let i = 0; i < 40; i++) {
      const family = nigeria.sample(r), women = line.sample(r); assert.ok(women.every(p => p.sex === 'f')); assert.equal(women.filter(p => p.type === 'greatGrandparents').length, 1); assert.equal(family.filter(p => p.type === 'greatGrandparents').length, 8);
      for (const all of [family, women]) for (const p of all) {
        const link = all[p.via], older = /arents/.test(p.type); assert.ok(p.died > p.born && k.types.includes(p.type)); assert.equal(link?.type ?? 'Focal', via[p.type]);
        const child = older ? link ?? { born: 0 } : p, parent = older ? p : link ?? { born: 0, died: Infinity }; assert.ok(child.born > parent.born + 10 && child.born < parent.died, `${p.type}: nobody is born to a child or to a dead mother`);
        if (p.type === 'siblings' || p.type === 'auntsUncles') assert.equal(link.sex, 'f');
      }
    }
  });
});

// ------------------------------------------------------------------------------------------------ 11, 12, 13  APC, chance, tools

test('age, period, cohort: a tilt changes every effect and nothing you can see', () => {
  const r = D.rng(2), e = { mu: -5, a: range(12, () => r()), p: range(20, () => r()), c: range(31, () => r()) }, t = D.apcTilt(e, 0.37);
  allNear(D.apcSurface(t), D.apcSurface(e), 1e-12); near(t.a[11] - t.a[0] - (e.a[11] - e.a[0]), 11 * 0.37, 1e-12); near(t.p[19] - t.p[0] - (e.p[19] - e.p[0]), -19 * 0.37, 1e-12); near(t.c[30] - t.c[0] - (e.c[30] - e.c[0]), 30 * 0.37, 1e-12);
  const Y = D.apcSurface({ a: [10, 20], p: [1, 2, 3], c: [0.1, 0.2, 0.3, 0.4] }); allNear(Y, [11.2, 12.3, 13.4, 21.1, 22.2, 23.3], 1e-12);
});

describe('chance', () => {
  const moments = (f, n = 60000) => { let m = 0, v = 0; for (let i = 0; i < n; i++) { const x = f(), d = x - m; m += d / (i + 1); v += d * (x - m); } return { m, v: v / n }; };
  test('uniform numbers: repeatable and even', () => {
    const one = D.rng(1); allNear(range(4, () => one()), [0.6270739405881613, 0.002735721180215478, 0.5274470399599522, 0.9810509674716741], 1e-15, 'mulberry32, from a Python version of the published C code'); near(D.rng(4e9)(), 0.6919068221468478, 1e-15);
    const a = D.rng(42), b = D.rng(42); for (let i = 0; i < 100; i++) assert.equal(a(), b()); assert.notEqual(D.rng(1)(), D.rng(2)());
    const { m, v } = moments(D.rng(9)); near(m, 0.5, 0.005); near(v, 1 / 12, 0.001);
  });
  test('normal, exponential, gamma, Poisson, binomial: mean and variance', () => {
    const r = D.rng(77), ok = (f, mean, variance, what) => { const { m, v } = moments(f); near(m, mean, 4.5 * Math.sqrt(variance / 60000), `${what} mean`); near(v / variance, 1, 0.05, `${what} variance`); };
    ok(() => D.normal(r), 0, 1, 'normal'); ok(() => D.exponential(r, 0.25), 4, 16, 'exponential');
    for (const k of [0.4, 1, 5, 60]) ok(() => D.gammaSample(r, k), k, k, `gamma ${k}`);
    for (const l of [0.3, 6, 10, 37, 4e5]) ok(() => D.poisson(r, l), l, l, `Poisson ${l}`);
    for (const [n, p] of [[40, 0.03], [1000, 0.3], [70, 0.9]]) ok(() => D.binomial(r, n, p), n * p, n * p * (1 - p), `binomial ${n} ${p}`);
    assert.equal(D.poisson(r, 0), 0); assert.equal(D.binomial(r, 9, 1), 9); assert.equal(D.binomial(r, 9, 0), 0);
  });
  test('the whole curve of the normal and the gamma distribution, not only mean and variance', () => {
    const r = D.rng(12), n = 150000, z = Float64Array.from({ length: n }, () => D.normal(r)), share = f => z.reduce((s, v) => s + (f(v) ? 1 : 0), 0) / n; near(share(v => v < 0), 0.5, 0.0045); near(share(v => Math.abs(v) < 1), 0.6826895, 0.004); near(share(v => Math.abs(v) < 1.959964), 0.95, 0.002);
    for (const shape of [1, 5]) { // largest distance from the distribution function 1 - e^(-x) (1 + x + x^2/2 + ...), limit of Kolmogorov and Smirnov for p = 0.001
      const x = Float64Array.from({ length: n }, () => D.gammaSample(r, shape)).sort(); let far = 0;
      x.forEach((v, i) => { let term = 1, s = 0; for (let j = 0; j < shape; j++) { s += term; term *= v / (j + 1); } far = Math.max(far, Math.abs(1 - Math.exp(-v) * s - (i + 0.5) / n)); }); assert.ok(far < 1.95 / Math.sqrt(n), `gamma ${shape}: ${far}`);
    }
  });
  test('the whole Poisson distribution, not only its mean', () => {
    const r = D.rng(6), n = 80000, l = 14, seen = new Float64Array(60); for (let i = 0; i < n; i++) seen[D.poisson(r, l)]++;
    let p = Math.exp(-l), chi = 0, df = -1; for (let k = 0; k < 40; k++) { if (n * p > 5) { chi += (seen[k] - n * p) ** 2 / (n * p); df++; } p *= l / (k + 1); } near(chi, df, 4 * Math.sqrt(2 * df));
  });
  test('simulated lives follow the life table, and history', () => {
    const t = lt('DEU', 1950, 'm'), r = D.rng(4), { m, v } = moments(() => D.simulateLife(r, x => t.mx[Math.min(x, 100)], 1900.3)); near(m, t.e0, 4 * Math.sqrt(v / 60000) + 0.02);
    near(D.simulateLife(r, (x, year) => (year < 1950 ? 0 : 1e12), 1912.25), 37.75, 1e-6, 'nobody dies before 1950, everybody then'); assert.equal(D.simulateLife(r, () => 0, 1900), 130);
    const seen = []; D.simulateLife(r, (x, year) => { seen.push([x, year]); return 0; }, 1999.5, 0.75); assert.deepEqual(seen.slice(0, 4), [[0, 2000], [1, 2000], [1, 2001], [2, 2001]], 'every birthday and every New Year');
  });
});

test('small tools: regression and interpolation', () => {
  const x = range(50, i => i / 7), l = D.linreg(x, x.map(v => 3 - 2 * v)); near(l.slope, -2, 1e-12); near(l.intercept, 3, 1e-12); near(l.r2, 1, 1e-12);
  near(D.linreg([0, 1, 2], [0, 1, 100], [1, 1, 0]).slope, 1, 1e-12, 'weights');
  const r = D.rng(1), rows = range(200, () => [1, r(), r(), r()]), fit = D.ols(rows, rows.map(v => 0.5 + 2 * v[1] - 3 * v[2] + 0.1 * v[3])); allNear(fit.coef, [0.5, 2, -3, 0.1], 1e-10); near(fit.r2, 1, 1e-12);
  const y = x.map(v => 3 - 2 * v + 4 * r()), a = D.linreg(x, y), b = D.ols(x.map(v => [1, v]), y); allNear(b.coef, [a.intercept, a.slope], 1e-10, 'both regressions agree'); near(b.r2, a.r2, 1e-10); assert.ok(a.r2 > 0.8 && a.r2 < 0.99);
  near(D.interp([10, 20, 40], 1.5), 30, 1e-12); near(D.interp([10, 20, 40], 0.5), 15, 1e-12); assert.equal(D.interp([10, 20], -1), 10); assert.equal(D.interp([10, 20], 9), 20);
});

// ------------------------------------------------------------------------------------------------ the cheat sheet

describe('js/DEMOG.md', () => {
  const sheet = readFileSync(new URL('../js/DEMOG.md', import.meta.url), 'utf8');

  test('mentions everything the library exports', () => { for (const name of Object.keys(D)) assert.match(sheet, new RegExp(`\\b${name}\\b`)); });

  test('every example gives the result printed next to it', async t => {
    const data = await import('../js/kit/data.js'); try { await data.country('DEU'); } catch { return t.skip('the examples need the files in data/'); }
    // a line "expression  // → result remark" becomes check("expression", expression, "result remark")
    let count = 0;
    const code = [...sheet.matchAll(/```js\n([\s\S]*?)```/g)].map(block => block[1].replace(/^(?!\/\/)(.+?) +\/\/ → (.*)$/gm, (_, expression, result) => `check(${JSON.stringify(expression)}, ${expression}, ${JSON.stringify(result)});`)).join('');
    // the result is a number, a word in quotes, or everything up to the closing bracket; 0.30 stands for 0.30 ± 0.006
    const literal = text => { let depth = 0; if (/^[[{]/.test(text)) for (let i = 0; i < text.length; i++) { if ('[{'.includes(text[i])) depth++; else if (']}'.includes(text[i]) && !--depth) return text.slice(0, i + 1); } return /^('[^']*'|\S+)/.exec(text)[0]; };
    const number = s => { const [, decimals = '', exponent = 0] = /(?:\.(\d+))?(?:e(-?\d+))?$/.exec(s); return { value: Number(s), tolerance: 0.6 * 10 ** (exponent - decimals.length) }; };
    const compare = (got, want, what) => {
      if (want.tolerance) near(got, want.value, want.tolerance, `${what} (if the data have changed, change js/DEMOG.md)`);
      else if (typeof want === 'object') { if (Array.isArray(want)) assert.equal(got.length, want.length, what); for (const k in want) compare(got[k], want[k], `${what} ${k}`); }
      else assert.equal(got, want, what);
    };
    const check = (expression, got, result) => { count++; compare(got, new Function('number', `return (${literal(result).replace(/(?<![\w.'])-?\d+(\.\d+)?(e-?\d+)?/g, m => `number('${m}')`)})`)(number), expression); };
    const AsyncFunction = (async () => {}).constructor; await new AsyncFunction('demog', 'data', 'check', code)(D, data, check);
    assert.ok(count > 80, `only ${count} examples found`); t.diagnostic(`${count} examples`);
  });
});

// ------------------------------------------------------------------------------------------------ in use

test('nothing changes its input, and single precision is good enough', () => {
  const t = table('DEU', 2023, 'f'), mk = () => ({ mxF: Float32Array.from(t.mx), mxM: Float32Array.from(table('DEU', 2023, 'm').mx), asfr: Float32Array.from(schedule('DEU', 2023)), f: Float32Array.from(t.lx), m: Float32Array.from(t.lx) }), a = mk(), b = mk();
  const ltF = D.lifeTable(a.mxF, { sex: 'f' }), ltM = D.lifeTable(a.mxM, { sex: 'm' }), keep = JSON.stringify([...ltF.lx, ...ltF.Lx]);
  D.project1(a, { ...a, migF: a.f, migM: a.f }); D.projectYears(a, 2000, 3, () => a); D.kinship(a); D.shiftFertility(a.asfr, { tfr: 2, shift: 1 }); D.mortalityForE0(a.mxF, 90, 'f'); D.kitagawa(a.mxF, a.f, a.mxM, a.m); D.arriaga(ltF, ltM); D.momentum(a.f, a.asfr, ltF); D.stablePop(ltF, ltM, 0.01);
  D.leslieStep(a.f, D.leslie(a.asfr, ltF)); D.fitSiler(a.mxF); D.fitGompertz(a.mxF); D.kaplanMeier(a.f); D.splitMortality(a.mxF, { onset: a.mxF, recovery: a.mxF }); D.cohortRates(() => a.mxF, 1990.5);
  for (const k in a) assert.deepEqual(a[k], b[k], k); assert.equal(JSON.stringify([...ltF.lx, ...ltF.Lx]), keep); near(ltF.e0, t.ex[0], 1e-4);
});

test('fast enough for animation frames', t => {
  const ltF = lt('DEU', 2023, 'f'), mxF = table('DEU', 2023, 'f').mx, mxM = table('DEU', 2023, 'm').mx, asfr = schedule('DEU', 2023), pop = D.stablePop(ltF, ltF, 0), L = D.leslie(asfr, ltF), out = new Float64Array(101);
  const time = (f, n) => { f(); const runs = range(9, () => { const s = performance.now(); for (let i = 0; i < n; i++) f(); return (performance.now() - s) / n; }); return runs.sort((a, b) => a - b)[4]; }; // median, milliseconds
  for (const [name, limit, n, f] of [['lifeTable', 0.5, 300, () => D.lifeTable(mxF, { sex: 'f' })], ['project1', 1, 200, () => D.project1(pop, { mxF, mxM, asfr })], ['leslieStep', 0.1, 2000, () => D.leslieStep(pop.f, L, out)], ['kinship', 150, 3, () => D.kinship({ asfr, mxF, mxM, gap: 3 })]]) {
    const ms = time(f, n); t.diagnostic(`${name}: ${ms < 1 ? `${(1000 * ms).toFixed(1)} microseconds` : `${ms.toFixed(1)} ms`}`); assert.ok(ms < limit, `${name} takes ${ms} ms`);
  }
});
