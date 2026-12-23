// The data files and their loader: node --test tests/data.test.mjs
// Published figures come from tests/fixtures/data-wpp.json (written by tools/data/wpp.py --fixture). To compare every indicator of every place and year
// with the UN's own file as well:  WPP_RAW=<folder with WPP2024_Demographic_Indicators_Medium.csv.gz> node --test tests/data.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as data from '../js/kit/data.js';
import * as demog from '../js/demog.js';

const { AGES, FIRST, LAST, EST } = data;
const fixture = JSON.parse(readFileSync(new URL('./fixtures/data-wpp.json', import.meta.url), 'utf8'));
const sum = a => { let s = 0; for (const v of a) s += v; return s; };
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, expected ${want} (tolerance ${tol})`);
const YEARS = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i);

const index = await data.countries();
const all = await Promise.all(index.map(p => data.country(p.id)));
const get = id => all[index.findIndex(p => p.id === id)];
const FOUR = ['DEU', 'WLD', 'NGA', 'JPN'];

// our key -> column of the UN's file, factor to our unit, half of the last stored digit
const COLUMN = {
  births: ['Births', 1000, 0.5], deaths: ['Deaths', 1000, 0.5], mig: ['NetMigrations', 1000, 0.5], cbr: ['CBR', 1, 5e-4], cdr: ['CDR', 1, 5e-4], cnmr: ['CNMR', 1, 5e-4], gr: ['PopGrowthRate', 1, 5e-4],
  tfr: ['TFR', 1, 5e-5], nrr: ['NRR', 1, 5e-5], mac: ['MAC', 1, 5e-4], srb: ['SRB', 1, 0.05], medUN: ['MedianAgePop', 1, 5e-4], imr: ['IMR', 1, 5e-4], q5: ['Q5', 1, 5e-4], d0: ['InfantDeaths', 1000, 0.5], d5: ['Under5Deaths', 1000, 0.5],
  e0: ['LEx', 1, 5e-4], e0f: ['LExFemale', 1, 5e-4], e0m: ['LExMale', 1, 5e-4], e65: ['LE65', 1, 5e-4], e65f: ['LE65Female', 1, 5e-4], e65m: ['LE65Male', 1, 5e-4], e80: ['LE80', 1, 5e-4], e80f: ['LE80Female', 1, 5e-4], e80m: ['LE80Male', 1, 5e-4],
  q1560: ['Q1560', 1, 5e-3], q1560f: ['Q1560Female', 1, 5e-3], q1560m: ['Q1560Male', 1, 5e-3],
  pop: ['TPopulation1July', 1000, 0.51], pop1: ['TPopulation1Jan', 1000, 1e-3], popf: ['TPopulationFemale1July', 1000, 1.01], popm: ['TPopulationMale1July', 1000, 1.01], nat: ['NatChange', 1000, 1.01],
};
const compare = (c, year, published) => { for (const [key, [col, factor, tol]] of Object.entries(COLUMN)) near(c.at(key, year), published[col] * factor, tol + 1e-9 * Math.abs(published[col] * factor), `${c.name} ${year} ${key}`); };

test('the index: every place once, the world first, short names, a pack for each', () => {
  assert.equal(index.length, 251);
  assert.equal(index[0].id, 'WLD');
  const kinds = index.map(p => p.kind), first = kinds.indexOf('country'), lands = index.slice(first);
  assert.equal(first, 14); assert.ok(kinds.slice(0, first).every(k => k === 'aggregate') && kinds.slice(first).every(k => k === 'country'));
  assert.equal(new Set(index.map(p => p.id)).size, 251); assert.equal(new Set(index.map(p => p.name)).size, 251);
  assert.deepEqual(readdirSync(new URL('../data/c/', import.meta.url)).map(f => f.replace('.json', '')).sort(), index.map(p => p.id).sort());
  const abc = new Intl.Collator('en', { sensitivity: 'base', ignorePunctuation: true }), names = lands.map(p => p.name.replace(/['’]/g, ''));
  for (let i = 1; i < names.length; i++) assert.ok(abc.compare(names[i - 1].replace(/ /g, '_'), names[i].replace(/ /g, '_')) <= 0 || names[i - 1].toLowerCase() < names[i].toLowerCase(), `${names[i - 1]} before ${names[i]}`);
  const NAMES = { IRN: 'Iran', BOL: 'Bolivia', KOR: 'South Korea', PRK: 'North Korea', RUS: 'Russia', TUR: 'Türkiye', COD: 'DR Congo', TZA: 'Tanzania', HKG: 'Hong Kong', GBR: 'United Kingdom', USA: 'United States', TWN: 'Taiwan', XKX: 'Kosovo', VNM: 'Vietnam', NAM: 'Namibia', NAC: 'Northern America' };
  for (const [id, name] of Object.entries(NAMES)) assert.equal(index.find(p => p.id === id)?.name, name);
  assert.equal(index.find(p => p.id === 'KOR').wpp, 'Republic of Korea'); assert.equal(index.find(p => p.id === 'NAM').iso2, 'NA');
  for (const p of lands) assert.ok(p.region && p.sub && p.iso2.length === 2, p.id);
  for (const [i, p] of index.entries()) near(p.pop, all[i].total(2026), 0.6, `${p.id} population 2026 in the index`);
});

test('every pack unpacks to exactly the integers the pipeline wrote', () => { for (const c of all) assert.ok(c.intact(), c.id); });

test('Germany, the world, Nigeria, Japan: totals, fertility, life expectancy, median age ... as published', () => {
  for (const id of FOUR) for (const [year, published] of Object.entries(fixture.indicators[id])) { compare(get(id), +year, published); near(get(id).at('dens', +year) / published.PopDensity, 1, 1e-4, `${id} ${year} density`); }
  const c = get('DEU');
  near(c.at('tfr', 2023), 1.4414, 1e-4, 'TFR'); near(c.at('e0', 2023), 81.378, 1e-3, 'e0'); near(c.at('medUN', 2023), 45.147, 1e-3, 'median age in the UN table'); near(c.total(2023), 84548231, 1, 'population'); // the same file, typed by hand
});

test('median age: half are younger; official statistics agree, the column in the UN table is one year too low', () => {
  // Eurostat, demo_pjanind, MEDAGEPOP, 1 January, retrieved 2026-12-23; U.S. Census Bureau, Vintage 2023, 1 July
  const OFFICIAL = { SWE: { 2000: 39.3, 2010: 40.7, 2020: 40.5, 2023: 40.8 }, ITA: { 2000: 40.1, 2010: 43.3, 2020: 47.2, 2023: 48.4 }, FIN: { 2000: 39.2, 2010: 42, 2020: 43.1, 2023: 43.5 }, DEU: { 2000: 39.8, 2010: 44.2, 2020: 45.9 }, IRL: { 2000: 32.4, 2010: 34, 2020: 38, 2023: 39.1 } };
  for (const [id, years] of Object.entries(OFFICIAL)) for (const [y, v] of Object.entries(years)) near(get(id).median(+y - 0.5), v, 0.16, `${id} 1 January ${y}`);
  near(get('USA').median(2023), 39.1, 0.1, 'United States 2023');
  for (const c of all) for (const y of [1950, 1990, 2023, 2024, 2100]) { near(c.younger(c.at('med', y), y), 0.5, 1e-4, `${c.name} ${y}`); near(c.at('med', y) - c.at('medUN', y), 1, 0.06, `${c.name} ${y}: distance from the UN table`); }
});

test('Togo follows the interim update of January 2026; the rates and the world do not change', () => {
  const c = get('TGO'), W = get('WLD'), lands = all.filter(c => c.kind === 'country');
  for (const [year, published] of Object.entries(fixture.indicators.TGO)) if (+year < LAST) compare(c, +year, published);
  near(c.total(LAST), fixture.indicators.TGO[LAST].TPopulation1July * 1000, 10, 'the end of 2100, which the update leaves out, is worked out from the middle of the year');
  for (const s of ['f', 'm']) for (const [year, sexes] of Object.entries(fixture.pop_1july.TGO)) sexes[s].forEach((v, x) => near(c.pop(+year, s)[x], v * 1000, 1.01, `${year} ${s} age ${x}`));
  near(c.total(2022), 8068616, 1, 'population 2022'); // 9.09 million in the first version
  for (const y of YEARS) { const more = W.total(y) - lands.reduce((n, c) => n + c.total(y), 0); assert.ok(more > -200 && more < 2.7e6, `${y}: the world has ${more} people more than its countries`); }
  for (const y of [1950, 1960]) near(lands.reduce((n, c) => n + c.total(y), 0) / W.total(y), 1, 1e-7, `countries and world ${y}`);
});

test('crises and cautions: the falls of life expectancy have a name', () => {
  const of = id => index.find(p => p.id === id).crises ?? [], KINDS = ['conflict', 'genocide or mass killing', 'famine or drought', 'epidemic', 'COVID-19', 'earthquake', 'tsunami', 'storm', 'flood', 'heat wave', 'other disaster'];
  assert.deepEqual(of('RWA').find(c => c[0] === 1994), [1994, 'genocide or mass killing', 772438]); assert.deepEqual(of('HTI').find(c => c[0] === 2010).slice(0, 2), [2010, 'earthquake']); assert.ok(of('CHN').some(c => c[0] === 1960 && c[1] === 'famine or drought' && c[2] > 7e6));
  for (const c of all) {
    for (const [y, kind, n] of c.crises ?? []) assert.ok(y >= 1950 && y <= 2024 && KINDS.includes(kind) && Number.isInteger(n) && n / c.total(y) >= 4.9e-4 && n < c.at('deaths', y), `${c.name} ${y} ${kind} ${n}`);
    if (c.kind === 'country' && c.total(2000) > 3e5) for (let y = 1951; y <= EST; y++) if ((c.at('e0', y - 1) + c.at('e0', y + 1)) / 2 - c.at('e0', y) > 4) assert.ok(c.crises.some(k => k[0] === y), `${c.name} ${y}: life expectancy falls by more than four years and nobody says why`);
  }
  assert.deepEqual(all.filter(c => c.caution).map(c => c.id).sort(), ['CAF', 'HKG', 'KOR', 'MAC']); for (const c of all) if (c.caution) assert.ok(c.caution.years[0] < c.caution.years[1] && c.caution.text.length > 80);
  const c = get('CAF'); near(c.at('e0', 2009), 14.67, 0.01, 'as said in the caution'); near(c.at('e0', 2019), 31.5, 0.06, ''); near(c.at('e0', 2022), 18.8, 0.06, '');
});

test('population by single age on 1 July as published; women + men = both; ages add up to the total', () => {
  for (const id of FOUR) for (const [year, sexes] of Object.entries(fixture.pop_1july[id])) for (const s of ['f', 'm']) {
    const p = get(id).pop(+year, s); assert.ok(p instanceof Float32Array && p.length === AGES);
    sexes[s].forEach((v, x) => near(p[x], v * 1000, 0.51 + 1e-7 * v * 1000, `${id} ${year} ${s} age ${x}`));
  }
  for (const c of all) for (const year of [1950, 1973, 2023, 2024, 2057.3, 2100]) {
    const f = c.pop(year, 'f'), m = c.pop(year, 'm'), b = c.pop(year); assert.ok(f.every((v, x) => v >= 0 && Math.abs(v + m[x] - b[x]) <= 1e-6 * b[x] + 1e-3));
    near(sum(b) / c.total(year), 1, 1e-4, `${c.name} ${year}`); near(sum(f) / c.total(year, 'f'), 1, 1e-4, `${c.name} ${year} women`);
  }
});

test('death rates as published, to 0.03 %; life expectancy recomputed from them agrees with the UN in every place and year', () => {
  for (const id of FOUR) for (const [year, sexes] of Object.entries(fixture.mx[id])) for (const s of ['f', 'm', 'b']) { const r = get(id).mx(+year, s); sexes[s].forEach((v, x) => near(r[x], v, 2.6e-4 * v, `${id} ${year} ${s} age ${x}`)); }
  const e0 = (r, a0) => { let l = 1, e = 0; for (let x = 0; x < 100; x++) { const a = x ? 0.5 : a0, q = Math.min(1, r[x] / (1 + (1 - a) * r[x])); e += l * (1 - (1 - a) * q); l *= 1 - q; } return e + l / r[100]; };
  let worst = 0, where = '';
  for (const c of all) for (const y of YEARS) for (const [s, key, a0] of [['f', 'e0f', 'a0f'], ['m', 'e0m', 'a0m'], ['b', 'e0', 'a0']]) { const d = Math.abs(e0(c.mx(y, s), c.at(a0, y)) - c.at(key, y)); if (d > worst) { worst = d; where = `${c.name} ${y} ${s}`; } }
  assert.ok(worst < 0.005, `life expectancy off by ${worst} years in ${where}`);
  for (const id of FOUR) near(demog.lifeTable(get(id).mx(2023, 'f'), { sex: 'f', ax0: get(id).at('a0f', 2023) }).ex[0], get(id).at('e0f', 2023), 0.005, 'demog.lifeTable');
});

test('births by age of the mother add up to the total fertility rate, everywhere and always', () => {
  for (const c of all) for (const y of YEARS) { const f = c.asfr(y); near(sum(f), c.at('tfr', y), 3e-4, `${c.name} ${y}`); assert.ok(sum(f.subarray(0, 10)) === 0 && sum(f.subarray(55)) === 0); }
  near(sum(get('NGA').asfr(2010.4)), get('NGA').at('tfr', 2010.4), 3e-4, 'between two years');
});

test('fractional years: no jumps, people are conserved, cohorts travel', () => {
  for (const id of [...FOUR, 'KWT', 'TUV']) {
    const c = get(id), e = 1e-6;
    for (let t = FIRST; t < LAST; t += 0.25) {
      const a = c.pop(t - e, 'f'), b = c.pop(t + e, 'f'), n = c.total(t, 'f');
      for (let x = 0; x < AGES; x++) near(a[x], b[x], 1e-6 * n + 1e-3, `${id} ${t} age ${x} jumps`);
      near(c.total(t - e), c.total(t + e), 1e-5 * n + 1e-3, `${id} ${t} total jumps`); near(sum(c.pop(t)) / c.total(t), 1, id === 'KWT' ? 0.03 : 1e-3, `${id} ${t}: ages against the geometric total`); // Kuwait lost half its people in 1990
      const k = c.cohorts(t, 'f'), n1 = c.cohorts(t + e, 'f'); near(sum(k.n), sum(c.pop(t, 'f')), 1e-6 * n + 0.01, `${id} ${t} cohorts lose people`);
      const shift = n1.born[0] - k.born[0]; for (let i = 0; i < 99; i++) near(k.n[i], n1.n[i + shift], 1e-6 * n + 1e-3, `${id} born ${k.born[i]} at ${t} jumps`);
    }
    for (const y of [1951, 2000, 2050]) { const lo = c.pop1(y), hi = c.pop1(y + 1), q = c.pop(y - 0.25); for (let x = 0; x < AGES; x++) near(q[x], 0.75 * lo[x] + 0.25 * hi[x], 1e-6 * c.total(y), 'a quarter of the way through the year'); }
  }
  const c = get('DEU'), born = c.at('births', 1964);
  near(c.cohort(1964, 1964.5) / born, 1, 0.05, 'born in 1964 and there at the end of the year'); assert.ok(c.cohort(1964, 1963) === 0 && Number.isNaN(c.cohort(1900, 2023))); assert.ok(c.cohort(1964, 2023) > 1.2e6);
  near(c.count(0, Infinity, 2023), c.total(2023), 20, 'count everybody');
});

test('indicators: in between linear, outside held, unknown names refused', () => {
  const c = get('JPN');
  near(c.at('e0', 1980.5), (c.at('e0', 1980) + c.at('e0', 1981)) / 2, 1e-9, 'half way'); assert.equal(c.at('tfr', 1900), c.at('tfr', 1950)); assert.equal(c.at('tfr', 2200), c.at('tfr', 2100)); assert.equal(c.total(1900), c.total(1949.5));
  for (const key of 'pop births deaths cbr cdr tfr nrr mac e0 e0f e0m e65 e65f e65m e80 imr q5 mig cnmr nat gr srb med dens q1560'.split(' ')) { const s = c.series(key); assert.ok(s instanceof Float32Array && s.length === 151 && s.every(Number.isFinite), key); near(s[73], c.at(key, 2023), Math.abs(s[73]) * 1e-6, key); }
  assert.throws(() => c.at('tfx', 2000), /Unknown indicator "tfx"/); assert.throws(() => c.mx(2000, 'x'), /Unknown sex/); assert.throws(() => c.surface('qx'), /Unknown table/);
  const s = c.surface('mx', 'f'); assert.deepEqual([s.rows, s.cols, s.values.length], [151, 101, 151 * 101]); assert.equal(s.values[73 * 101 + 80], c.mx(2023, 'f')[80]);
});

test('one January to the next: births, deaths and net migration explain the change', () => {
  for (const c of all) for (const y of YEARS) { const gap = c.at('pop1', y + 1) - c.at('pop1', y) - (c.at('nat', y) + c.at('mig', y)); assert.ok(Math.abs(gap) <= 60 + 3e-4 * c.total(y), `${c.name} ${y}: ${gap}`); }
});

test('the broken death rates of Australia and Iceland, 2022 and 2023, have been replaced; life expectancy is still the published one', () => {
  for (const id of ['AUS', 'ISL']) for (const y of [2022, 2023]) for (const s of ['f', 'm', 'b']) {
    const c = get(id), m = c.mx(y, s), like = c.mx(2024, s); near(demog.lifeTable(m, { sex: s, a0: c.at('a0' + (s === 'b' ? '' : s), y) }).ex[0], c.at(s === 'b' ? 'e0' : 'e0' + s, y), 0.03, `${id} ${y} ${s}`);
    for (let x = 0; x < AGES; x++) assert.ok(m[x] / like[x] > 0.9 && m[x] / like[x] < 1.35, `${id} ${y} ${s} age ${x}: ${m[x]}`);
  }
});

test('net migrants by age: they add up to the published total and equal the ages the UN used', () => {
  // Australia 2022 and 2023: the UN worked with the broken death rates that wpp.py replaces, so the balance does not close there
  for (const c of all) if (c.kind === 'country' && c.total(2026) > 1e6) for (const y of YEARS) near(sum(c.netMig(y)), c.at('mig', y), (c.id === 'AUS' && (y === 2022 || y === 2023) ? 4.5e-4 : 3e-4) * c.total(y) + 60, `${c.name} ${y}`);
  // women, thousands, from the UN's R package wpp2024 (migprojAge1dt), rounded to persons
  const AT = [1, 5, 18, 22, 25, 30, 40, 60], UN = { 'DEU 2024': [482, 338, 5545, 8470, 983, -2960, -1191, -73], 'NGA 2050': [-286, -201, 21774, 32709, 348, -15573, -6288, -705], 'IND 2050': [-4790, -3355, -17201, -27102, -8353, 3221, 1265, -406] };
  for (const [k, v] of Object.entries(UN)) { const [id, y] = k.split(' '), m = get(id).netMig(+y, 'f'); AT.forEach((x, i) => near(m[x], v[i], 9, `${k} age ${x}`)); }
  assert.equal(sum(get('WLD').netMig(2023)), 0);
});

test('a cohort-component projection with these rates arrives at the UN projection for 2101', () => {
  for (const id of [...FOUR, 'BRA', 'USA']) {
    const c = get(id), P = demog.projectYears({ f: c.pop1(2024, 'f'), m: c.pop1(2024, 'm') }, 2024, 77, y => c.rates(y)), end = P.at(-1);
    near(end.total / c.at('pop1', 2101), 1, 0.002, `${id}: total`); const f = c.pop1(2101, 'f'); let off = 0; f.forEach((v, x) => (off += Math.abs(v - end.f[x]))); assert.ok(off / sum(f) < 0.005, `${id}: ages`);
  }
});

test('indicators.json holds the same figures, rounded', async () => {
  const I = await data.indicators(), tol = { pop: 5.6, cbr: 0.0051, cdr: 0.0051, tfr: 5.1e-4, e0: 0.0051, med: 0.0051, mig: 0.6, gr: 5.1e-4, q5: 0.0051, mac: 0.0051, e65: 0.0051 };
  assert.equal(I.ids.length, 251); assert.deepEqual([I.years[0], I.years.at(-1), I.years.length], [1950, 2100, 151]);
  for (const c of all) for (const key in tol) { const s = I.get(c.id, key); assert.ok(s instanceof Float32Array); for (const y of [1950, 1987, 2023, 2024, 2100]) near(s[y - FIRST], c.at(key, y), tol[key] + 1.2e-7 * Math.abs(s[y - FIRST]), `${c.id} ${key} ${y}`); }
  const c = get('JPN'), p = c.pop(2023); near(I.at('JPN', 'o65', 2023), (100 * sum(p.subarray(65))) / sum(p), 0.006, '65 and over'); near(I.at('JPN', 'u15', 2023), (100 * sum(p.subarray(0, 15))) / sum(p), 0.006, 'under 15');
  assert.throws(() => I.get('XYZ', 'pop'), /Unknown country/); assert.throws(() => I.get('DEU', 'xyz'), /Unknown indicator/);
});

test('country(): one promise per place, any case, a clear error for unknown ids', async () => {
  assert.equal(data.country('DEU'), data.country('deu')); const c = await data.country('deu'); assert.deepEqual([c.id, c.name, c.kind, c.region, c.sub], ['DEU', 'Germany', 'country', 'Europe', 'Western Europe']);
  assert.equal(typeof c.pop, 'function'); await assert.rejects(data.country('XXX'), /Unknown country id "XXX"/); await assert.rejects(data.country(undefined), /Unknown country id/);
});

test('Sweden and France: long series', async () => {
  const S = await data.sweden(), F = await data.france();
  assert.equal(S, await data.sweden()); assert.deepEqual([S.years, F.years], [[1751, 2100], [1816, 2100]]);
  for (const L of [S, F]) for (const y of [L.years[0], 1850, 1918, 2000, 2023, 2060, 2100]) {
    for (const s of ['f', 'm', 'b']) { const r = L.mx(y, s); assert.ok(r instanceof Float32Array && r.length === 101 && r[0] > 0 && r[100] > 0); near(demog.lifeTable(r, { sex: s }).ex[0], L.e0(y, s), 0.35, `${L.name} ${y} ${s}: e0 from the rates`); }
    const f = L.pop(y, 'f'), m = L.pop(y, 'm'), b = L.pop(y); near(sum(f) + sum(m), sum(b), 1e-5 * sum(b), 'women + men'); near(L.total(y), sum(b), 1, 'total'); assert.ok(L.births(y) > 1e4 && L.deaths(y) > 1e4);
  }
  near(S.mx(1800.5)[40], (S.mx(1800)[40] + S.mx(1801)[40]) / 2, 1e-9, 'between two years'); assert.equal(S.e0(1700, 'f'), S.e0(1751, 'f')); assert.equal(S.surface('mx', 'b').values.length, 350 * 101);
  const c = get('SWE'); near(S.total(2015) / c.total(2015), 1, 0.01, 'Sweden: the two sources agree on the population'); near(S.e0(2015, 'f'), c.at('e0f', 2015), 0.2, 'and on life expectancy');
});

test('load(): packed arrays are unpacked, everything else is left alone, a failed file can be asked for again', async () => {
  const pack = codes => Buffer.from(Uint16Array.from(codes).buffer).toString('base64');
  const inline = { 'demo.json': { note: 'x', a: { n: 3, s: 0.5, o: 10, b: pack([0, 1, 65535]) }, deep: [{ r: { n: 3, log: 1, s: 0.001, o: -20, b: pack([0, 1, 20000]) } }], lives: { n: 2, b: [1, 2], s: 'mf' } }, 'c/text': '{"n":[1,2]}' };
  globalThis.__INLINE_DATA__ = inline;
  try {
    const d = await data.load('demo'); assert.equal(d, await data.load('demo.json')); assert.deepEqual([...d.a], [10, 10.5, 32777.5]);
    assert.equal(d.deep[0].r[0], 0); near(d.deep[0].r[1], Math.exp(-19.999), 1e-15, 'log'); near(d.deep[0].r[2], 1, 1e-6, 'log'); assert.deepEqual(d.lives, { n: 2, b: [1, 2], s: 'mf' });
    assert.deepEqual(await data.load('c/text'), { n: [1, 2] });
    await assert.rejects(data.load('late')); inline['late.json'] = { ok: 1 }; assert.deepEqual(await data.load('late'), { ok: 1 });
  } finally { delete globalThis.__INLINE_DATA__; }
  assert.equal((await data.load('lives')).n > 5000 || (await data.load('lives')).lives?.n > 5000, true);
});

test('every indicator of every place and year against the original UN file', { skip: process.env.WPP_RAW ? false : 'set WPP_RAW to the folder with the UN files' }, () => {
  const text = gunzipSync(readFileSync(`${process.env.WPP_RAW}/WPP2024_Demographic_Indicators_Medium.csv.gz`)).toString('utf8').replace(/^\ufeff/, ''), lines = text.split(/\r?\n/), head = lines[0].split(','), of = new Map(index.map((p, i) => [p.loc, all[i]]));
  let n = 0;
  for (const line of lines.slice(1)) {
    const cell = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map(s => s.replace(/,$/, '')) ?? [], row = Object.fromEntries(head.map((h, i) => [h, cell[i]])), c = of.get(+row.LocID), y = +row.Time;
    if (!c || y > LAST || c.id === 'TGO') continue;       // Togo has been revised since
    for (const k in row) row[k] = +row[k]; compare(c, y, row); n++;
  }
  assert.equal(n, 250 * 151);
});
