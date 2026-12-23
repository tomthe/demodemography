# js/demog.js in short

One example per function, for people who write chapters. Formulas, units and references stand above each function in the source.

* `import { demog, data } from '../kit/index.js'`. Pure functions: nothing you pass in is changed.
* **Arrays are indexed by age in completed years; the last entry is open** (100 = 100 and over). `mx[x]` and `asfr[x]` belong to the whole year between two birthdays: draw them at `x + 0.5`. `lx[x]` and `ex[x]` belong to the birthday itself: draw them at `x`.
* **Rates are per person and year**, never per 1,000. `srb` = boys per 100 girls. `sex` = `'f'`, `'m'` or `'b'` (both, the default). Pass the right one to `lifeTable`.
* Chance comes from a generator that you pass in: `demog.rng(7)`. Same seed, same picture.
* A time next to a function is per call. Everything without one is fast enough for a slider.

Every line with an arrow `→` is run by `tests/demog.test.mjs`, which checks the result. The examples use this:

```js
const c = await data.country('DEU'), nga = await data.country('NGA'), swe = await data.sweden();
const mxF = c.mx(2023, 'f'), mxM = c.mx(2023, 'm'), asfr = c.asfr(2023), srb = c.at('srb', 2023);   // Germany 2023
const pop = { f: c.pop1(2024, 'f'), m: c.pop1(2024, 'm') };                                         // 1 January 2024
const ltF = demog.lifeTable(mxF, { sex: 'f' }), ltM = demog.lifeTable(mxM, { sex: 'm' });
const r = demog.rng(7);
```

## 1 Life tables

```js
// lifeTable(mx, { sex = 'b', radix = 1, ax0 })                                                        5 microseconds
//   gives { n, radix, mx, ax, qx, lx, dx, Lx, Tx, ex,  e0, edagger, sd, mode, median, H }
demog.lifeTable(mxF, { sex: 'f' }).e0                  // → 83.76 life expectancy at birth; .ex[65] at 65
demog.lifeTable(mxF, { sex: 'f', radix: 1e5 }).lx[65]  // → 92420 of 100,000 newborn girls reach 65; .dx[x] die at age x
[ltF.sd, ltF.edagger, ltF.H]                           // → [12.63, 8.83, 0.105] inequality: standard deviation, years lost per death, entropy
[ltF.median, ltF.mode]                                 // → [86.6, 89.7] age that half reach; most common age at death of adults
demog.lxAt(ltF, 90.5)                                  // → 0.317 survivors at any exact age
demog.exAt(ltF, 42.5)                                  // → 41.97 years left at any exact age                   0.02 microseconds
demog.probBetween(ltF, 30, 100)                        // → 0.0197 chance of a 30-year-old to turn 100
demog.ageAtSurvival(ltF, 0.1)                          // → 95.8 the age that one in ten reaches
demog.ageAtRemaining(ltF, 15)                          // → 72.8 where 15 years are left: the moving threshold of old age
demog.sampleDeathAge(ltF, 0.5, 80)                     // → 89.5 age at death for a random number from 0 to 1; third argument: age already reached
demog.lifeTable(demog.mixSexes(mxF, mxM, pop.f, pop.m)).e0                        // → 81.38 both sexes together
demog.lifeTable(demog.mortalityForE0(mxF, 90, 'f'), { sex: 'f' }).e0              // → 90 death rates moved to another life expectancy; 0.3 ms
demog.lifeTable(demog.relational(ltF, -0.2), { sex: 'f' }).e0                     // → 86.17 the same by level (negative = longer lives); 8 microseconds
demog.lifeTable(demog.cohortRates(y => swe.mx(y, 'f'), 1900.5), { sex: 'f' }).e0  // → 61.5 the generation of 1900 on its way up the diagonal; the year 1900 says 53.6
demog.a0(0.05, 'f')                                    // → 0.241 years lived by babies who die in their first year; (m0, sex, 'hmd' or 'cd')
[demog.rateToProb(0.3), demog.probToRate(0.26)]        // → [0.261, 0.299] q = n m / (1 + (n - a) m) and back; (value, a = 0.5, n = 1)
```

A crowd without sampling noise: `demog.sampleDeathAge(lt, (i + 0.5) / N)` for i = 0 ... N - 1, shuffled. Its mean is `e0`.

## 2 Laws of mortality

```js
demog.gompertz(80, 1e-5, 0.1)                          // → 0.0298 the risk a e^(b x) at exact age x
demog.gompertzS(80, 1e-5, 0.1)                         // → 0.742 survivors
demog.gompertzE0(1e-5, 0.1)                            // → 86.34 life expectancy, exactly
demog.gompertzDeathAge(0.5, 1e-5, 0.1)                 // → 88.44 random number to age at death
demog.fitGompertz(mxF)                                 // → { a: 8.8e-6, b: 0.104, doubling: 6.65, r2: 0.994 } (mx, from = 35, to = 90, weights)
demog.fitSiler(mxF)                                    // → { a1: 0.0080, b1: 3.00, a2: 5.9e-5, a3: 6.1e-6, b3: 0.110, rmse: 0.18 } (mx, { from, to, weights }); 0.4 ms
demog.siler(40.5, demog.fitSiler(mxF))                 // → 0.00059 a1 e^(-b1 x) + a2 + a3 e^(b3 x)
demog.gammaGompertz(105, 1e-5, 0.1, 0.2)               // → 0.210 risk of a crowd whose frailty has the variance 0.2; levels off at b / 0.2
demog.gammaGompertzS(105, 1e-5, 0.1, 0.2)              // → 0.065 its survivors
demog.meanFrailty(105, 1e-5, 0.1, 0.2)                 // → 0.579 average frailty of those still alive; 1 at birth
demog.mixture(90, [{ w: 0.8, a: 1e-5, b: 0.1 }, { w: 0.2, a: 5e-5, b: 0.1 }])   // → { hazard: 0.084, S: 0.359, shares: [0.990, 0.010] } a few distinct groups
```

One person of a mixed crowd: frailty `z = s2 * demog.gammaSample(r, 1 / s2)`, risk `z * a * e^(b x)`, death at the age `demog.gompertzDeathAge(r(), z * a, b)`.

## 3 Comparing populations

```js
demog.crude(mxF, pop.f)                                // → 0.0122 all deaths / all people
demog.standardize(mxF, nga.pop1(2024, 'f'))            // → 0.00118 the same rates with the ages of Nigeria
demog.kitagawa(nga.mx(2023, 'f'), nga.pop(2023, 'f'), mxF, c.pop(2023, 'f'))    // → { total: 0.00037, rate: -0.01864, composition: 0.01901 } B minus A; also byAge.rate, byAge.composition
demog.arriaga(demog.lifeTable(c.mx(1950, 'f'), { sex: 'f' }), ltF)[0]           // → 4.04 years of e0 won in the first year of life; all ages add up to e0(B) - e0(A)
demog.groupSum(pop.f, [0, 15, 65]).map(v => v / 1e6)   // → [5.73, 26.30, 10.84] 0-14, 15-64, 65 and over
demog.popBetween(pop.f, 20.5, 65) / 1e6                // → 24.24 between exact ages
[demog.medianAge(pop.f), demog.ageQuantile(pop.f, 0.9)]   // → [47.9, 78.8] half, and nine in ten, are younger
demog.dissimilarity(pop.f, nga.pop1(2024, 'f'))        // → 0.415 share of people who would need another age to make the shapes equal
```

## 4 Fertility

```js
[demog.tfr(asfr), demog.mac(asfr), demog.sdac(asfr)]   // → [1.441, 31.47, 5.30] children per woman, mean age at birth, its standard deviation
[demog.grr(asfr, srb), demog.nrr(asfr, ltF, srb)]      // → [0.701, 0.696] daughters per woman, without and with the risk of dying before
demog.replacementTFR(asfr, ltF, srb)                   // → 2.07 children per woman that keep the size of a generation
demog.tfr(demog.cohortRates(y => c.asfr(y), 1970))     // → 1.51 children per woman of the generation of 1970, added up along the diagonal
demog.mac(demog.shiftFertility(asfr, { tfr: 1.8, shift: 2, spread: 1.1 }))      // → 33.47 another level, later, wider; loses no births; 2 microseconds
demog.mac(demog.betaFertility({ tfr: 1.8, mac: 30, sd: 5.5 }))                  // → 30 smooth model schedule, the closest to real ones; 9 microseconds
demog.mac(demog.gammaFertility({ tfr: 1.8, mac: 30, sd: 5.5 }))                 // → 30 the same with a longer tail
demog.tempoAdjusted(1.4, 0.1)                          // → 1.556 TFR / (1 - r); r = rise of the mean age at birth, in years per year
```

## 5 Projection and stable populations

```js
// project1({ f, m }, { mxF, mxM  or  ltF, ltM,  asfr, srb = 105, migF, migM, early = 0.5 })          17 microseconds, 4 with life tables
//   gives { f, m, births, deaths, mig };  early = share of the year's migrants who are there from the start
demog.project1(pop, { mxF, mxM, asfr, srb }).births / 1000                      // → 713 thousand births in 2024 if the rates of 2023 stay
// projectYears(pop, year, steps, year => rates) gives [{ year, f, m, total, births, deaths, mig }], flows of the twelve months before
demog.projectYears(pop, 2024, 76, y => ({ ...c.rates(y), early: 0 })).at(-1).total / c.at('pop1', 2100)   // → 1.000 the UN's medium projection, redone; 3 ms
demog.lotkaR(asfr, ltF, srb)                           // → -0.0114 growth rate if these rates stay for ever; 10 microseconds
demog.generationLength(asfr, ltF, srb)                 // → 31.6 years: ln(nrr) / lotkaR
demog.stablePop(ltF, ltM, 0, srb).f[0]                 // → 0.00597 age structure { f, m } at a growth rate, here 0; all shares add up to 1
demog.lotkaWave(asfr, ltF, srb)                        // → { r: -0.0114, period: 32.4, halfLife: 42.2, perCycle: 0.587 } the waves on the way there, in years
demog.leslie(asfr, ltF, srb).fert[30]                  // → 0.0531 the matrix: first row fert, below the diagonal surv, corner last
demog.leslieStep(pop.f, demog.leslie(asfr, ltF, srb))[0] / 1000                 // → 346 thousand baby girls a year on; (vec, L, out), out may be vec; 0.2 microseconds
demog.momentum(pop, asfr, ltF, srb, ltM)               // → 0.808 final size / today's if fertility jumps to replacement now
demog.momentum(pop.f, asfr, ltF, srb)                  // → 0.799 women alone
demog.survivalRatios(ltF).s[80]                        // → 0.962 share of an age group alive a year later; .birth for babies
```

**Use `early: 0` with `c.rates(y)`**: the UN counts migrants at the end of the year, and the net migration by age in `js/kit/data.js` is defined that way. With the default, half and half, Qatar comes out up to 1% too large.

## 6 Migration

```js
demog.rogersCastro(101).findIndex((v, x, a) => v === Math.max(...a))            // → 23 the age at which most people move; (ages, params, sum = 1)
demog.rogersCastro([65], demog.ROGERS_CASTRO_STOCKHOLM, null)[0]                // → 0.0117 not scaled; has a retirement peak, the standard ROGERS_CASTRO has none
demog.gravity(4e6, 2e6, 500, { k: 1, alpha: 1, beta: 1, gamma: 2 })             // → 32000000 k Pi^alpha Pj^beta / d^gamma
```

To fit a gravity model: `demog.ols(rows.map(d => [1, Math.log(d.Pi), Math.log(d.Pj), Math.log(d.km)]), rows.map(d => Math.log(d.flow)))`.

## 7 Counting

```js
// lexisBox(births, lifespans, { t0, t1, x0, x1 }) gives { personYears, deaths, rate, segments: [{ i, from, to, died }] }
demog.lexisBox([1998, 2004], [3.5, Infinity], { t0: 2000, t1: 2010, x0: 0, x1: 5 }).personYears     // → 6.5 the parts of the life lines inside a box
demog.whipple(c.pop(2023))                             // → 100 no preference for ages ending in 0 and 5; 500 = nobody gives another age
demog.lincolnPetersen(600, 500, 300)                   // → 1000 first count x second count / found in both
[demog.chapman(600, 500, 300), demog.chapmanSE(600, 500, 300)]                  // → [999.3, 25.7] almost unbiased, with its standard error
```

## 8 Unfinished stories

```js
demog.kaplanMeier([2, 3, 3, 5, 8], [1, 1, 0, 1, 0]).map(k => k.S)               // → [1, 0.8, 0.6, 0.3] 1 = event, 0 = censored; rows { t, atRisk, d, S, se }
demog.kmAt(demog.kaplanMeier([2, 3, 3, 5, 8], [1, 1, 0, 1, 0]), 4)              // → 0.6 height of the staircase at a time
demog.coxTwoGroups([1, 2, 3, 4, 5, 6], [1, 1, 1, 1, 1, 0], [1, 0, 1, 1, 0, 0])  // → { hr: 4.03, lo: 0.41, hi: 39.5 } risk of group 1 / group 0, 95% interval
```

## 9 Healthy, ill, dead

The rates of onset and recovery below are **invented** to look plausible. Say so if you show them.

```js
const onset = mxF.map((_, x) => 0.003 * Math.exp(0.05 * x)), recovery = mxF.map((_, x) => 0.3 * Math.exp(-0.02 * x));
const states = demog.splitMortality(mxF, { onset, recovery, ratio: 3 });        // { onset, recovery, mortH, mortI }: the ill die 3 times as fast, all together as observed
const life = demog.multistate(states);                 // { healthy, ill, dead, LH, LI, ex, hx, ux, e0, healthyYears, unhealthyYears }; exact, no time step; 10 microseconds
[life.e0, life.healthyYears, life.unhealthyYears]      // → [83.75, 66.15, 17.60] years in all, healthy, ill
[life.healthy[80], life.ill[80], life.dead[80]]        // → [0.277, 0.451, 0.272] of a birth cohort at 80
demog.simulateStates(r, states).at(-1).state           // → 'dead' one random life [{ age, state }, ...]
demog.sullivan(ltF, life.LI.map((v, x) => v / (v + life.LH[x])))                // → 66.15 healthy years from a life table and the share of ill people by age
```

## 10 Kinship

```js
// kinship({ asfr, mxF, mxM = mxF, gap = 0, asfrM, srb = 105, focal = 'f', femaleLine = false })      2 ms, the first call 20 ms
//   gives { types, count, ages, lost, sample, n, r, motherAge, fatherAge };  gap = years by which fathers are older
const kin = demog.kinship({ asfr, mxF, mxM, srb, gap: 3 });
kin.types.length                                       // → 10 the list follows below
kin.count('parents', 50, 'f')                          // → 0.648 (type, Focal's age, sex of the relatives): chance that the mother of a 50-year-old lives
[kin.count('children', 70), kin.count('siblings', 70), kin.count('cousins', 70)]   // → [1.42, 1.16, 3.02] both sexes
kin.lost('siblings', 70)                               // → 0.28 died since Focal was born
demog.mac(kin.ages('grandchildren', 70))               // → 8.7 kin.ages(type, age, sex) = the relatives by their own age
kin.sample(demog.rng(4)).length                        // → 27 one random family [{ type, sex, born, died, via }]; 10 microseconds
demog.KIN_NAMES.auntsUncles                            // → ['aunts and uncles', 'aunts', 'uncles']
demog.GKP_FACTORS.cousins                              // → 8 all cousins / those in the female line, if men had the rates of women
```

Types: children, grandchildren, greatGrandchildren, parents, grandparents, greatGrandparents, siblings, niecesNephews, auntsUncles, cousins (`KIN_TYPES`); also understood: olderSiblings, youngerSiblings, mother, father.
In a sampled family `born` and `died` are years since Focal's birth (negative = before), `via` is the index of the relative through whom this one is related, -1 = Focal. Focal herself does not die.
The model lets everybody live under these rates for ever, and takes births at different ages as independent. So write "under the rates of 2023", not "Germans have". An average person has about TFR brothers and sisters, not TFR - 1, because large families have more children to ask.
`kinMatrixModel` is the bare recursion of Caswell's papers, for matrices of your own.

## 11 Age, period, cohort

```js
const effects = { mu: 0, a: [0, 1, 2], p: [0, 0, 1], c: [0, 1, 0, 1, 0] };      // ages + periods - 1 cohorts, the oldest first
demog.apcSurface(effects)                              // → [0, 1, 1, 2, 1, 3, 2, 3, 3] mu + a + p + c, row by row, one row per age
demog.apcSurface(demog.apcTilt(effects, 0.3))          // → [0, 1, 1, 2, 1, 3, 2, 3, 3] other effects, the same surface
```

## 12 Chance

```js
demog.rng(7)()                                         // → 0.0117 the next number, from 0 up to 1
demog.normal(demog.rng(7))                             // → 0.142 mean 0, variance 1
demog.exponential(demog.rng(7), 0.1)                   // → 0.118 waiting time at a rate of 0.1 per year
demog.gammaSample(demog.rng(7), 5)                     // → 4.98 mean 5, variance 5
demog.poisson(demog.rng(7), 1000)                      // → 1002 number of events when 1,000 are expected; equally fast for a million
demog.binomial(demog.rng(7), 10, 0.5)                  // → 4 successes in 10 trials
demog.simulateLife(demog.rng(7), (age, year) => (age < 1 ? 0.2 : 0.02), 1890.25)   // → 0.06 one life through real history, a new rate at every birthday and New Year
```

For thousands of simulated Swedish lives take the rates from `swe.surface('mx', 'f').values`, not from `swe.mx(year, 'f')`, which makes a new array each time.

## 13 Tools

```js
demog.linreg([0, 1, 2, 3], [1, 3, 5, 7])               // → { slope: 2, intercept: 1, r2: 1 } weights as third argument
demog.ols([[1, 0, 1], [1, 1, 0], [1, 2, 2], [1, 3, 1]], [3, 3, 8, 8]).coef      // → [1.33, 1.67, 1.67] several explanatory variables, the first column is 1
demog.interp([10, 20, 40], 1.5)                        // → 30 value at a fractional index
```

## Recipes

```js
// Momentum on the screen: fertility at replacement from now on, everything else unchanged
const stay = { ltF, ltM, srb, asfr: demog.shiftFertility(asfr, { tfr: demog.replacementTFR(asfr, ltF, srb) }) };
const path = demog.projectYears(pop, 2024, 300, () => stay);
path.at(-1).total / path[0].total                      // → 0.81 as momentum() says

// You are the UN: changes on top of the medium projection, phased in over 20 years. Read c.rates once, not at every move of a slider
const medium = Array.from({ length: 76 }, (_, i) => ({ ...c.rates(2024 + i), early: 0 }));
const mine = (children, level, migrants) => demog.projectYears(pop, 2024, 76, y => {
  const g = medium[y - 2024], k = Math.min(1, (y - 2024) / 20), more = v => v * (1 + k * migrants);
  return { ...g, asfr: demog.shiftFertility(g.asfr, { tfr: demog.tfr(g.asfr) + k * children }),
    mxF: demog.relational(g.mxF, k * level, 'f'), mxM: demog.relational(g.mxM, k * level, 'm'), migF: g.migF.map(more), migM: g.migM.map(more) };
});
mine(0, 0, 0).at(-1).total / c.at('pop1', 2100)        // → 1.000 no change; about 4 ms
mine(0.5, 0, 0).at(-1).total / 1e6                     // → 92.2 million people on 1 January 2100 with half a child more per woman

// Hundreds of random futures: life tables are the slow part, so give the finished ones to project1 as ltF and ltM (then 4 microseconds a year)

// Old-age dependency: people above a threshold per 100 between 20 and the threshold. At 65, and where 15 years are left
const old = threshold => (100 * demog.popBetween(pop.f, threshold)) / demog.popBetween(pop.f, 20, threshold);
[old(65), old(demog.ageAtRemaining(ltF, 15))]          // → [44.4, 23.4] women in Germany
```

## Good to know

* **The first year of life.** `lifeTable` uses the rule of the Human Mortality Database for a(0). The UN uses an older one for countries without complete registers, so its life expectancy at birth can differ: by up to 0.16 years (Yemen 1951), but by less than 0.05 in 99 of 100 cases. For the UN's own number pass `ax0: c.at('a0f', year)` (`a0m` for men) or show `c.at('e0f', year)`.
* **Australia and Iceland, 2022 and 2023.** The UN's file has placeholder death rates (0.5 per 100,000) at up to 37 ages, and rough ones around them. Both fits skip rates up to 1 per 100,000, but for a chart on a log scale take 2021.
* **The world as one population** needs the small correction that `c.rates(y)` contains. Without `migF` and `migM` the projection ends 1.4% too low in 2100.
* **Births by single age** are only approximately known: the UN publishes them for ages 15 to 49, the data layer adds 10 to 14 and 50 to 54.

## How it was checked

| | compared with | largest difference |
|---|---|---|
| 16 life tables (4 places, 1950 and 2023) | World Population Prospects 2024, with its a(0) | rounding (0.00005 years) |
| 8 life tables between 1751 and 2022, to age 110 | Human Mortality Database | rounding (0.006 years) |
| projection 2024 to 2100, all 161 countries above 1 million | UN medium variant | 0.09% in any year, median 0.003% in 2100 |
| growth rate, waves, 7,991 schedules | eigenvalues of the matrix (numpy) | 1e-12, half-life of the waves 1e-9 years |
| kinship recursion, 14 kinds of relatives | programs of Caswell 2019 and 2022, ported to Python | 1e-7 |
| `kinship()` | 1.4 million families simulated person by person | 0.2%, great-grandparents 0.5% |
| Kaplan-Meier, Cox | statsmodels, lifelines on the 6-MP trial | 1e-6 |

`node --test tests/demog.test.mjs` repeats most of this in three seconds; `tests/fixtures/make_fixtures.py` says where the numbers come from.

## Beyond the first specification

* **More options than planned:** `a0(m0, sex, rule)`, `lifeTable(mx, { ax0 })`, `fitGompertz(mx, from, to, weights)`, `fitSiler(mx, { from, to, weights })` with `rmse`, `arriaga(A, B, { symmetric })`, `shiftFertility(asfr, { spread })`, `project1(pop, { ltF, ltM, early })`, `projectYears` with the `births`, `deaths` and `mig` of the year before each entry, `momentum({ f, m }, asfr, ltF, srb, ltM)`, `rogersCastro(ages or number of ages, params, sum or null)`, `kaplanMeier` with `se`, `kinship({ mxM, gap, asfrM, focal, femaleLine })` with `lost`, `sample`, `r`, `motherAge`, `fatherAge`.
* **Different:** `multistate` has no `step`, because the solution within each year of age is exact.
* **New:** `rateToProb`, `probToRate`, `relational`, `mortalityForE0`, `cohortRates`, `gompertzS`, `gompertzDeathAge`, `mixture`, `popBetween`, `ageQuantile`, `medianAge`, `dissimilarity`, `sdac`, `betaFertility`, `survivalRatios`, `lotkaWave`, `ROGERS_CASTRO`, `ROGERS_CASTRO_STOCKHOLM`, `lexisBox`, `chapmanSE`, `kmAt`, `coxTwoGroups`, `splitMortality`, `simulateStates`, `sullivan`, `kinMatrixModel`, `GKP_FACTORS`, `KIN_TYPES`, `KIN_NAMES`, `apcSurface`, `apcTilt`, `exponential`, `binomial`, `linreg`, `ols`, `interp`.
