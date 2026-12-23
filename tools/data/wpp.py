#!/usr/bin/env python3
"""UN World Population Prospects 2024 (medium variant)
   -> data/countries.json, data/indicators.json, data/c/<ID>.json, data/sources/wpp.json

    python3 -I tools/data/wpp.py RAW_DIR OUT_DIR [--download] [--cache DIR] [--only DEU,WLD] [--fixture FILE]

RAW_DIR   folder with the untouched downloads listed in FILES below (1.8 GB, never committed)
OUT_DIR   the repository's data/ folder
--download  fetch missing raw files with curl first
--cache     keep the parsed tables here as .npy, which makes a second run take half a minute instead of more than one
--only      write only these packs (the index and indicators.json are always complete)
--fixture   also write the published figures the tests compare with (tests/fixtures/data-wpp.json)

Needs Python 3.11+, numpy, pandas, rdata, openpyxl and the programs curl, gzip and awk (mawk or gawk). The output is deterministic.
Every step checks itself: the script stops if the ages do not add up to the published totals, the countries to the world,
or if life expectancy recomputed from the stored rates misses the published one.

What is stored, and how it relates to the published tables
----------------------------------------------------------
pop   Women and men by single year of age on 1 January 1950..2101, whole persons, exactly as published. The UN's
      mid-year figures (1 July) are the arithmetic mean of two consecutive 1 January figures (WPP 2024 Methodology report,
      p. 4), which this script checks against the published 1 July file, so storing 1 January gives both.
mx    Central death rates by single year of age 0..99 and 100+, women, men, both, calendar years 1950..2100. Rounded to
      a relative precision of 0.025 % (life expectancy recomputed from them is within 0.004 years of the published one).
asfr  Births per woman by single year of age 10..54, calendar years. The CSV files give single ages only for 15..49; the
      rates at 10..14 and 50..54 come from the UN's own data package for R (percentage of the TFR by single age). With
      them the rates add up to the published total fertility rate. Rounded to 0.00001.
ind   The scalar indicators named in IND, as published.

Togo follows the UN's interim update of 19 January 2026 (11 % fewer people in 2022; rates unchanged). The UN did not revise
the world and the regions, which still contain the old Togo: they have up to 2.7 million people more than their countries
add up to (0.03 % of the world, 0.07 % of Africa, in 2100).

The tables are stored as differences from a prediction (for the population: "this cohort changed like the one before
it did at this age") in a bit stream of adaptive Rice codes. js/kit/data.js has the decoder; the layout is described
at `Bits` below. Every table carries a checksum of its integers, which tests/data.test.mjs verifies for every pack.
"""
import argparse, json, os, subprocess, sys, time, unicodedata, warnings, zipfile
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pandas as pd

UN = 'https://population.un.org/wpp/assets/Excel%20Files/'
CSV = UN + '1_Indicator%20(Standard)/CSV_FILES/'
FILES = {
    'WPP2024_Demographic_Indicators_Medium.csv.gz': CSV,
    'WPP2024_Population1JanuaryBySingleAgeSex_Medium_1950-2023.csv.gz': CSV,
    'WPP2024_Population1JanuaryBySingleAgeSex_Medium_2024-2100.csv.gz': CSV,
    'WPP2024_PopulationBySingleAgeSex_Medium_1950-2023.csv.gz': CSV,      # 1 July, only used to check
    'WPP2024_PopulationBySingleAgeSex_Medium_2024-2100.csv.gz': CSV,
    'WPP2024_Life_Table_Complete_Medium_Female_1950-2023.csv.gz': CSV,
    'WPP2024_Life_Table_Complete_Medium_Female_2024-2100.csv.gz': CSV,
    'WPP2024_Life_Table_Complete_Medium_Male_1950-2023.csv.gz': CSV,
    'WPP2024_Life_Table_Complete_Medium_Male_2024-2100.csv.gz': CSV,
    'WPP2024_Life_Table_Complete_Medium_Both_1950-2023.csv.gz': CSV,
    'WPP2024_Life_Table_Complete_Medium_Both_2024-2100.csv.gz': CSV,
    'WPP2024_Fertility_by_Age1.csv.gz': CSV,
    'WPP2024_CSV_files_update.zip': UN + '1_Indicator%20(Standard)/',      # Togo, interim update of 19 January 2026
    'WPP2024_F01_LOCATIONS.xlsx': UN + '4_Metadata/',
    'WPP2024_F02_Metadata.xlsx': UN + '4_Metadata/',
    'percentASFR1dt.rda': 'https://raw.githubusercontent.com/PPgp/wpp2024/main/data/',
}

RETRIEVED = '2026-12-23'
Y0, Y1, EST = 1950, 2100, 2023
NY = Y1 - Y0 + 1
AGES = 101

# ---------------------------------------------------------------------------------------------- places

# Aggregates: our code -> (WPP LocID, short name, group). Codes never collide with ISO 3166-1 alpha-3: Northern America is
# NAC (as in the World Bank's list) because NAM is Namibia. Income groups are those of the World Bank, the least developed
# countries those of the United Nations, both as of 8 May 2024 (WPP2024_F01_LOCATIONS.xlsx, notes f and j).
AGG = {
    'WLD': (900, 'World', 'world'),
    'AFR': (903, 'Africa', 'region'),
    'SSA': (1834, 'Sub-Saharan Africa', 'region'),
    'ASI': (935, 'Asia', 'region'),
    'EUR': (908, 'Europe', 'region'),
    'EUU': (1551, 'European Union (27)', 'region'),
    'LAC': (904, 'Latin America and the Caribbean', 'region'),
    'NAC': (905, 'Northern America', 'region'),
    'OCE': (909, 'Oceania', 'region'),
    'HIC': (1503, 'High-income countries', 'income'),
    'UMC': (1502, 'Upper-middle-income countries', 'income'),
    'LMC': (1501, 'Lower-middle-income countries', 'income'),
    'LIC': (1500, 'Low-income countries', 'income'),
    'LDC': (941, 'Least developed countries', 'development'),
}
EU27 = 'AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU SVK SVN ESP SWE'.split()

# Short names where the official one is not what people look for
SHORT = {
    'BOL': 'Bolivia', 'BRN': 'Brunei', 'COD': 'DR Congo', 'FLK': 'Falkland Islands', 'FSM': 'Micronesia', 'GBR': 'United Kingdom',
    'HKG': 'Hong Kong', 'IRN': 'Iran', 'KOR': 'South Korea', 'LAO': 'Laos', 'MAC': 'Macao', 'MAF': 'Saint Martin', 'MDA': 'Moldova',
    'PRK': 'North Korea', 'PSE': 'Palestine', 'RUS': 'Russia', 'SXM': 'Sint Maarten', 'SYR': 'Syria', 'TWN': 'Taiwan',
    'TZA': 'Tanzania', 'USA': 'United States', 'VAT': 'Vatican City', 'VEN': 'Venezuela', 'VIR': 'US Virgin Islands',
    'VNM': 'Vietnam', 'WLF': 'Wallis and Futuna', 'XKX': 'Kosovo',
}
# Subregions as in the UN's M49 list; Northern America has none
SUB = {None: 'Northern America', 'Australia/New Zealand': 'Australia and New Zealand'}
# Other names readers may type into a search box
ALT = {
    'CIV': ['Ivory Coast'], 'CPV': ['Cape Verde'], 'CZE': ['Czech Republic'], 'SWZ': ['Swaziland'], 'MMR': ['Burma'], 'TLS': ['East Timor'],
    'TUR': ['Turkey'], 'MKD': ['Macedonia'], 'GBR': ['UK', 'Great Britain', 'Britain'], 'USA': ['USA', 'US', 'America'], 'ARE': ['UAE', 'Emirates'],
    'NLD': ['Holland'], 'VAT': ['Holy See'], 'COG': ['Republic of the Congo', 'Congo-Brazzaville'], 'COD': ['Congo-Kinshasa', 'Zaire'],
    'MAC': ['Macau'], 'BES': ['Caribbean Netherlands'], 'KOR': ['Korea'], 'PRK': ['Korea'], 'LKA': ['Ceylon'],
}

# Hong Kong and Macao: breaks in the UN's 2024 estimates that its 2022 edition does not have and no event explains. A scan of all places over
# 300,000 people for births that change by more than a quarter within a year found these two; every other case goes with a war, a famine, a change
# of policy (Romania 1967) or, in Japan after 1966, the end of a year of the Fire Horse. Central African Republic: the surveys found 2.0, 0.84
# and 1.57 deaths per 10,000 people and day, which is 73, 31 and 57 per 1,000 a year; the UN has 72.5, 30.3 and 55.1.
CAUTION = {
    'CAF': ('deaths', [2009, 2022], 'Life expectancy falls to 14.7 years in 2009, 31.5 in 2019 and 18.8 in 2022, because for these three years the UN follows nationwide household surveys of deaths (listed in Gang and others 2023, Conflict and Health 17:21). For the years between there is no such survey, and the UN\'s death rates are far lower. The dips show when somebody counted, not how life changed from one year to the next.'),
    'HKG': ('people', [1961, 1970], 'The UN figures for 1961 to 1970 jump up and down by a million people, from 3.2 million in 1961 to 2.5 in 1964, 4.0 in 1967 and 2.9 in 1968. The 2022 edition showed steady growth. Do not read history into these years.'),
    'KOR': ('deaths', [2007, 2100], 'From about 2007 the UN\'s death rates for South Koreans aged 15 to 39 fall below those of the Human Mortality Database, in 2019 to less than half of them. Only for 2020 to 2022 do both agree. The jump in these three years is not an event, and from 2023 on the rates at these ages are too low again.'),
    'MAC': ('people', [1964, 1979], 'The UN figures for 1964 to 1979 jump: 184,000 people in 1964, 267,000 a year later, and births that fall by four fifths from 1973 to 1974. The 2022 edition showed none of this. Do not read history into these years.'),
}

# Broken death rates: at many ages between 1 and 49 the published tables have a floor of 0 to 0.5 deaths per 100,000, at 50 to 64 up to twice the usual
# rates, while the published life expectancy is plausible. We keep the published life expectancy and take the age pattern of LIKE.
REPAIR, LIKE = {'AUS': [2022, 2023], 'ISL': [2022, 2023]}, 2024

# Shown instead of the UN's own note
NOTE = {
    'TGO': 'Population, births, deaths and migration as revised by the UN on 19 January 2026: 8.0 instead of 9.0 million people at the start of 2022, because two censuses had been corrected twice for people they missed. The totals for Africa and the world still contain the old figures.',
}

# Kinds of mortality crises in the UN's list (EventTypeID; "Genocide" is "mass killings (including genocide)" in the methodology report)
CRISIS = {5: 'conflict', 6: 'conflict', 7: 'genocide or mass killing', 8: 'epidemic', 9: 'famine or drought', 10: 'flood', 11: 'storm', 12: 'tsunami',
          13: 'earthquake', 14: 'other disaster', 15: 'COVID-19', 17: 'heat wave'}

# ---------------------------------------------------------------------------------------------- indicators

# key, column in the CSV, factor to our unit, stored step. Persons for counts, otherwise the published unit.
IND = [
    ('births', 'Births', 1000, 1), ('deaths', 'Deaths', 1000, 1), ('mig', 'NetMigrations', 1000, 1),
    ('cbr', 'CBR', 1, .001), ('cdr', 'CDR', 1, .001), ('cnmr', 'CNMR', 1, .001), ('gr', 'PopGrowthRate', 1, .001),
    ('tfr', 'TFR', 1, .0001), ('nrr', 'NRR', 1, .0001), ('mac', 'MAC', 1, .001), ('srb', 'SRB', 1, .1),
    ('e0', 'LEx', 1, .001), ('e0f', 'LExFemale', 1, .001), ('e0m', 'LExMale', 1, .001),
    ('e65', 'LE65', 1, .001), ('e65f', 'LE65Female', 1, .001), ('e65m', 'LE65Male', 1, .001),
    ('e80', 'LE80', 1, .001), ('e80f', 'LE80Female', 1, .001), ('e80m', 'LE80Male', 1, .001),
    ('imr', 'IMR', 1, .001), ('q5', 'Q5', 1, .001),
    ('q1560', 'Q1560', 1, .01), ('q1560f', 'Q1560Female', 1, .01), ('q1560m', 'Q1560Male', 1, .01),
    ('medUN', 'MedianAgePop', 1, .001), ('d0', 'InfantDeaths', 1000, 1), ('d5', 'Under5Deaths', 1000, 1),
    # from the life tables (ax at age 0): years lived in the first year of life by those who die in it. They match the formulas of Andreev &
    # Kingkade (2015) in most countries, those of Coale & Demeny (1983) in a quarter of them and neither in regions, so they are kept as published
    ('a0', None, 1, .0001), ('a0f', None, 1, .0001), ('a0m', None, 1, .0001),
]
# all places at once (data/indicators.json); med, u15 and o65 are computed here from the single ages on 1 July
ALL = [('pop', 1), ('cbr', .01), ('cdr', .01), ('tfr', .001), ('e0', .01), ('med', .01), ('mig', 1), ('gr', .001),
       ('q5', .01), ('mac', .01), ('e65', .01), ('u15', .01), ('o65', .01)]

# ---------------------------------------------------------------------------------------------- reading

# LocID is field 2; the place name may contain quoted commas, so every other field is counted from the end of the line.
AWK = {
    'life': '($2 in want){ print $2, $(NF-16), $(NF-11), $(NF-9), $NF }',         # LocID Time AgeGrpStart mx ax
    'pop': '($2 in want){ print $2, $(NF-7), $(NF-4), $(NF-2), $(NF-1), $NF }',   # LocID Time AgeGrpStart male female total
    'fert': '($2 in want) && $(NF-8)=="Medium" { print $2, $(NF-7), $(NF-4), $(NF-2) }',   # LocID Time AgeGrpStart ASFR
}


def read(job):
    path, kind, ids = job
    prog = 'BEGIN{ RS="\\r\\n"; FS=","; OFS=" "; n=split("' + ' '.join(map(str, ids)) + '",a," "); for(i=1;i<=n;i++) want[a[i]]=1 } ' + AWK[kind]
    gz = subprocess.Popen(['gzip', '-dc', path], stdout=subprocess.PIPE)
    awk = subprocess.Popen(['awk', prog], stdin=gz.stdout, stdout=subprocess.PIPE)
    gz.stdout.close()
    t = pd.read_csv(awk.stdout, sep=' ', header=None).values
    if awk.wait() or gz.wait():
        raise RuntimeError(f'could not read {path}')
    return t


def tables(raw, cache, ids):
    """name -> array [place, year, age(, column)] of the published numbers"""
    pos = {v: i for i, v in enumerate(ids)}
    want = {
        'lf': ('life', ['Life_Table_Complete_Medium_Female_1950-2023', 'Life_Table_Complete_Medium_Female_2024-2100'], (NY, AGES, 2)),
        'lm': ('life', ['Life_Table_Complete_Medium_Male_1950-2023', 'Life_Table_Complete_Medium_Male_2024-2100'], (NY, AGES, 2)),
        'lb': ('life', ['Life_Table_Complete_Medium_Both_1950-2023', 'Life_Table_Complete_Medium_Both_2024-2100'], (NY, AGES, 2)),
        'jan': ('pop', ['Population1JanuaryBySingleAgeSex_Medium_1950-2023', 'Population1JanuaryBySingleAgeSex_Medium_2024-2100'], (NY + 1, AGES, 3)),
        'jul': ('pop', ['PopulationBySingleAgeSex_Medium_1950-2023', 'PopulationBySingleAgeSex_Medium_2024-2100'], (NY, AGES, 3)),
        'fert': ('fert', ['Fertility_by_Age1'], (NY, 35, 1)),
    }
    out, todo = {}, []
    for k, (kind, files, shape) in want.items():
        f = cache and os.path.join(cache, f'wpp-{k}-{len(ids)}.npy')
        if f and os.path.exists(f):
            out[k] = np.load(f)
        else:
            todo += [(k, (os.path.join(raw, f'WPP2024_{x}.csv.gz'), kind, ids)) for x in files]
    if todo:
        todo.sort(key=lambda t: -os.path.getsize(t[1][0]))
        with ProcessPoolExecutor(min(4, os.cpu_count() or 1)) as ex:
            for (k, job), t in zip(todo, ex.map(read, [j for _, j in todo])):
                kind, files, shape = want[k]
                a = out.setdefault(k, np.full((len(ids),) + shape, np.nan))
                age = t[:, 2].astype(int) - (15 if kind == 'fert' else 0)
                a[pd.Series(t[:, 0].astype(int)).map(pos).values, t[:, 1].astype(int) - Y0, age] = t[:, 3:]
        for k in {k for k, _ in todo}:
            if cache:
                os.makedirs(cache, exist_ok=True)
                np.save(os.path.join(cache, f'wpp-{k}-{len(ids)}.npy'), out[k])
    for k, a in out.items():
        assert not np.isnan(a).any(), f'holes in table {k}'
    return out


def r_shares(path, ids):
    """[place, year, age 10..54] per cent of the total fertility rate, from the UN's R package; NaN where a place is missing"""
    import rdata
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        t = rdata.read_rda(path)['percentASFR1dt']
    pos = {v: i for i, v in enumerate(ids)}
    t = t[t.country_code.isin(ids)]
    a = np.full((len(ids), NY, 45), np.nan)
    a[t.country_code.map(pos).values, t.year.values.astype(int) - Y0, t.age.values.astype(int) - 10] = t.pasfr.values
    return a


def locations(path):
    """LocID -> dict with subregion, region, income group and the UN's note"""
    import openpyxl
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    notes = {r[0]: str(r[1]).strip() for r in wb['NOTES'].iter_rows(values_only=True) if isinstance(r[0], int)}
    rows = list(wb['DB'].iter_rows(values_only=True))
    head = {h: i for i, h in enumerate(rows[0]) if h}
    out = {}
    for r in rows[1:]:
        g = lambda c: r[head[c]]
        if not g('LocID'):
            continue
        n = [int(x) for x in str(g('Notes') or '').replace(',', ' ').split() if x.isdigit()]
        inc = next((c for c, f in (('HIC', 'WB_HIC'), ('UMC', 'WB_MUIC'), ('LMC', 'WB_MLIC'), ('LIC', 'WB_LIC')) if g(f)), None)
        peak = [g('PeakPopYear_Median'), g('PeakPopYear_Lower_95PI'), g('PeakPopYear_Upper_95PI'), g('Probability_Peak_by_2100')]
        out[int(g('LocID'))] = {'sub': g('SubRegName'), 'region': g('GeoRegName'), 'income': inc, 'ldc': bool(g('LeastDev')),
                                'note': ' '.join(notes[k] for k in n if k in notes) or None, 'peak': peak}
    return out


def modelled(path):
    """ISO codes of the places whose death rates by age come from a model and not from counted deaths (sheet Overall_Mortality), and of all places listed there."""
    import openpyxl
    ws = openpyxl.load_workbook(path, read_only=True)['Overall_Mortality']
    rows = [r for r in ws.iter_rows(values_only=True) if any(r)]
    h = next(k for k, r in enumerate(rows) if r[0] == 'Location')
    iso, pat = rows[h].index('ISO3_Code'), rows[h].index('Age_Specific_Type_of_Pattern')
    seen = {}
    for r in rows[h + 1:]:
        if r[iso]:
            seen.setdefault(r[iso], set()).add(r[pat])
    assert all(len(v) == 1 and v <= {'Empirical', 'Model-based'} for v in seen.values())
    return {c for c, v in seen.items() if v == {'Model-based'}}, set(seen)


def crises(path):
    """LocID -> {(year, kind): deaths} from the UN's list of mortality crises. The UN adds these deaths to the death rates of its models wherever
    registers are incomplete; they are what makes life expectancy plunge in single years (checked: they equal the spikes in the published deaths).
    Numbers from the source PITF are the lower ends of its classes (300, 1,000, 2,000, 4,000 ... 128,000 deaths a year), not counts."""
    import openpyxl
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        rows = openpyxl.load_workbook(path, read_only=True, data_only=True)['Mortality_Crises'].iter_rows(values_only=True)
        head = next(r for r in rows if r and r[0] == 'Location')
        loc, year, kind, deaths = (head.index(k) for k in ('LocID', 'Year', 'EventTypeID', 'Deaths'))
        out = {}
        for r in rows:
            if r and r[loc]:
                o, k = out.setdefault(int(r[loc]), {}), (int(r[year]), CRISIS[r[kind]])
                o[k] = o.get(k, 0) + r[deaths]
    return out


def togo(path):
    """The interim update: the rows of the indicator table, then year x age tables of the people on 1 January and 1 July and of the person-years
    (m, f, both; thousands) and of the fertility rates 15..49"""
    z = zipfile.ZipFile(path)
    csv = lambda f, **o: pd.read_csv(z.open(f'WPP2024_{f}_Medium_Update.csv'), encoding='utf-8-sig', **o)

    def cube(f, cols):
        t = csv(f)
        a = np.full((NY, t.AgeGrpStart.nunique(), len(cols)), np.nan)
        a[t.Time - Y0, t.AgeGrpStart - t.AgeGrpStart.min()] = t[cols]
        assert not np.isnan(a).any(), f
        return a

    ind = csv('Demographic_Indicators')
    assert set(ind.LocID) == {768} and list(ind.Time) == list(range(Y0, Y1 + 1))
    return ind, *(cube(f + 'BySingleAgeSex', ['PopMale', 'PopFemale', 'PopTotal']) for f in ('Population1January', 'Population', 'PopulationExposure')), cube('Fertility_by_Age1', ['ASFR'])


# ---------------------------------------------------------------------------------------------- compact integer tables

class Bits:
    """Bit stream, most significant bit first, base64. Integers are coded as in Rice coding with an adaptive parameter:

    z = 2e for e >= 0 and -2e - 1 for e < 0, where e = value - prediction
    k = number of binary digits of ((z left + z second to the left + z above + z above right) >> 3), 0 outside the table
    z >> k written as that many ones and a zero, then the k low digits of z; if z >> k >= 20: twenty ones, then z in 32 bits
    """

    def __init__(self):
        self.v, self.n = [], []

    def put(self, v, n):
        self.v.append(np.asarray(v, dtype=np.uint64).ravel())
        self.n.append(np.asarray(n, dtype=np.int64).ravel())

    def b64(self):
        import base64
        v, n = np.concatenate(self.v), np.concatenate(self.n)
        v, n = v[n > 0], n[n > 0]
        end = np.cumsum(n)
        shift = np.repeat(end, n) - 1 - np.arange(end[-1])
        return base64.b64encode(np.packbits(((np.repeat(v, n) >> shift.astype(np.uint64)) & np.uint64(1)).astype(np.uint8)).tobytes()).decode()


def zigzag(e):
    return np.where(e >= 0, 2 * e, -2 * e - 1).astype(np.int64)


def digits(t):  # binary digits of a non-negative integer
    return np.frexp(t.astype(np.float64))[1].astype(np.int64)


def near(z, dy, dx):  # neighbour dy rows up and dx columns to the left, 0 outside
    o = np.zeros_like(z)
    o[dy:, dx:] = z[:z.shape[0] - dy, :z.shape[1] - dx]
    return o


def length(z, k):  # bits needed for the numbers z with parameters k
    return np.where(z >> k >= 20, 52, (z >> k) + 1 + k)


def coded(z, k):
    """the numbers z with parameters k -> values and lengths of the two groups of bits that each of them becomes"""
    q = z >> k
    esc = q >= 20
    v, n = np.empty(z.shape + (2,), np.uint64), np.empty(z.shape + (2,), np.int64)
    v[..., 0], n[..., 0] = np.where(esc, (1 << 20) - 1, (1 << (np.minimum(q, 20) + 1)) - 2), np.where(esc, 20, q + 1)
    v[..., 1], n[..., 1] = np.where(esc, z, z & ((1 << k) - 1)), np.where(esc, 32, k)
    return v, n


def table(bits, res):
    """write one table: per row the best of up to four predictions (its number in two bits, left out if there is only one), then
    the residuals. The parameter k looks at the row above, so the choice is made row by row from top to bottom."""
    Z = [zigzag(e) for e in res]
    h, w = Z[0].shape
    up = np.zeros(w + 1, np.int64)
    for r in range(h):
        best = None
        for m, z in enumerate(Z):
            z = z[r]
            k = digits((np.r_[0, z[:-1]] + np.r_[0, 0, z[:-2]] + up[:w] + up[1:]) >> 3)
            size = length(z, k).sum()
            if best is None or size < best[0]:
                best = size, m, z, k
        _, m, z, k = best
        if len(Z) > 1:
            bits.put(m, 2)
        bits.put(*coded(z, k))
        up[:w] = z


def surface(U):
    """residuals of a year x age table of smooth rates under four predictions; u, l, d = above, left, above left"""
    U = U.astype(np.int64)
    u, l, d, u2, d2 = near(U, 1, 0), near(U, 0, 1), near(U, 1, 1), near(U, 2, 0), near(U, 2, 1)
    a = u + l - d                                       # 0  same step between ages as last year
    b = l + 2 * (u - d) - (u2 - d2)                     # 1  same change as last year, corrected at the previous age
    c = (a + b) >> 1                                    # 2  half way
    e = d + u - d2                                      # 3  same step along the cohort as last year
    out = []
    for m, p in enumerate((a, b, c, e)):
        p = p.copy()
        p[2:, 0] = 2 * U[1:-1, 0] - U[:-2, 0] if m == 1 else U[1:-1, 0]
        p[1] = np.concatenate([[U[0, 0]], U[0, 1:] + U[1, :-1] - U[0, :-1]])
        p[0] = np.concatenate([[0], U[0, :-1]])
        out.append(U - p)
    return out


def ratio(a, b, c):  # a * b / c rounded, in IEEE double precision exactly as the decoder does it; a where c = 0
    return np.where(c > 0, np.floor(a.astype(float) * b / np.where(c > 0, c, 1) + .5), a).astype(np.int64)


def cohorts(U):
    """residuals of a 1 January x age table: a cohort is expected to change by the same factor as the cohort before it did at
    the same age; what that prediction got wrong at the previous age(s) (t) is passed on, in four ways"""
    U = U.astype(np.int64)
    q = np.zeros_like(U)
    q[2:, 1:] = ratio(U[1:-1, :-1], U[1:-1, 1:], U[:-2, :-1])
    q[2:, 100] = ratio(U[1:-1, 99] + U[1:-1, 100], U[1:-1, 100], U[:-2, 99] + U[:-2, 100])
    q[2:, 0] = 2 * U[1:-1, 0] - U[:-2, 0]
    t = U - q
    t[:, 0] = 0
    t1, t2 = near(t, 0, 1), near(t, 0, 2)
    out = []
    for f in (0 * t1, t1, (t1 + t2) >> 1, (3 * t1 - t2) >> 1):
        f = f.copy()
        f[:, 100] = 0
        p = np.maximum(q + f, 0)
        p[0, 0], p[0, 1:] = 0, U[0, :-1]
        p[1, 0], p[1, 1:] = U[0, 0], U[0, :-1]
        out.append(U - p)
    return out


def series(bits, U):
    """rows of yearly values. Per row one bit: 0 = like last year, 1 = same change as last year. The first two residuals are
    written as five bits for their length and then the digits; the others as above with k from the two values before only."""
    U = U.astype(np.int64)
    h, w = U.shape
    e = []
    for o in (0, 1):
        p = np.zeros_like(U)
        p[:, 1] = U[:, 0]
        p[:, 2:] = U[:, 1:-1] if o == 0 else 2 * U[:, 1:-1] - U[:, :-2]
        e.append(zigzag(U - p))
    k = [digits((z[:, 1:-1] + np.concatenate([z[:, 1:2], z[:, 1:-2]], 1)) >> 2) for z in e]
    o = length(e[1][:, 2:], k[1]).sum(1) < length(e[0][:, 2:], k[0]).sum(1)
    z, k = (np.where(o[:, None], x[1], x[0]) for x in (e, k))
    for r in range(h):
        bits.put(o[r], 1)
        for first in z[r, :2]:
            bits.put(digits(first), 5)
            bits.put(first, digits(first))
        bits.put(*coded(z[r, 2:], k[r]))


def checksum(U):  # h = 31 h + u (mod 2^32) over all integers of a table
    u = (np.asarray(U, dtype=np.int64).ravel() & 0xffffffff).astype(np.uint32)
    with np.errstate(over='ignore'):
        w = np.concatenate([np.cumprod(np.full(len(u) - 1, 31, np.uint32), dtype=np.uint32)[::-1], np.ones(1, np.uint32)])
        return int((u * w).sum(dtype=np.uint32))


# Death rates are stored as the number of a step on a geometric scale: RATE[0] = 0, RATE[1] = 1e-8, then a factor 1.0005 per step.
# Repeated multiplication gives the same doubles in Python and JavaScript, which log and exp do not promise.
RATE = [0.0, 1e-8]
while RATE[-1] < 3:
    RATE.append(RATE[-1] * 1.0005)
RATE = np.array(RATE)
HALF = 1.0002499687578  # sqrt(1.0005): the border between two steps
EDGE = RATE * HALF


def rate_code(m):
    return np.searchsorted(EDGE, m, side='left').astype(np.int64)


# ---------------------------------------------------------------------------------------------- life table for the checks

def e0(mx, a0):
    ax = np.full(mx.shape, .5)
    ax[..., 0] = a0
    q = np.minimum(mx / (1 + (1 - ax) * mx), 1)
    q[..., -1] = 1
    l = np.cumprod(np.concatenate([np.ones(mx.shape[:-1] + (1,)), 1 - q[..., :-1]], -1), -1)
    L = l * (1 - (1 - ax) * q)
    L[..., -1] = l[..., -1] / mx[..., -1]
    return L.sum(-1)


def median(p):
    """exact age below which half of the people are, spread evenly within single years of age; p[..., age]"""
    c = np.cumsum(p, -1)
    half = c[..., -1:] / 2
    x = (c < half).sum(-1, keepdims=True)
    own = np.take_along_axis(p, x, -1)
    return (x + (half - (np.take_along_axis(c, x, -1) - own)) / own)[..., 0]


# ---------------------------------------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('raw')
    ap.add_argument('out')
    ap.add_argument('--download', action='store_true')
    ap.add_argument('--cache')
    ap.add_argument('--only')
    ap.add_argument('--fixture')
    a = ap.parse_args()
    t0 = time.time()
    say = lambda *x: print(f'{time.time() - t0:6.1f} s ', *x, flush=True)

    for f, base in FILES.items():
        p = os.path.join(a.raw, f)
        if not os.path.exists(p):
            if not a.download:
                sys.exit(f'missing {p}\n  from {base + f}\n  (run with --download to fetch it)')
            say('downloading', f)
            subprocess.run(['curl', '-sS', '--fail', '--retry', '3', '-L', '-o', p + '.part', base + f], check=True)
            os.replace(p + '.part', p)

    # --- the index of places
    d = pd.read_csv(os.path.join(a.raw, 'WPP2024_Demographic_Indicators_Medium.csv.gz'), dtype=str, keep_default_na=False, encoding='utf-8-sig')
    d['LocID'], d['Time'] = d.LocID.astype(int), d.Time.astype(int)
    lands = d[(d.LocTypeID == '4') & (d.Time == EST)]
    assert len(lands) == 237
    code = {int(i): c for i, c in zip(lands.LocID, lands.ISO3_code)}
    assert not set(AGG) & set(code.values()), 'aggregate code collides with a country'
    code.update({v[0]: k for k, v in AGG.items()})
    ids = [v[0] for v in AGG.values()] + sorted(lands.LocID)
    at = {code[i]: n for n, i in enumerate(ids)}
    d = d[d.LocID.isin(ids)]
    num = lambda c: d.pivot(index='LocID', columns='Time', values=c).loc[ids].apply(pd.to_numeric).values
    raw = {k: np.round(num(col)[:, :NY] * f, 6) for k, col, f, _ in IND if col}
    t1, t7 = np.round(num('TPopulation1Jan') * 1000), np.round(num('TPopulation1July')[:, :NY] * 1000)
    for k, v in raw.items():
        assert not np.isnan(v).any(), k
    say(f'{len(ids)} places, {len(IND)} indicators')

    # --- the big tables
    T = tables(a.raw, a.cache, ids)
    jan = np.round(T['jan'] * 1000).astype(np.int64)   # place, 1 January, age, (m, f, both)
    say('tables read')
    iso = np.array([code[i] not in AGG for i in ids])

    # --- checks against the published totals
    assert (jan[..., 0] + jan[..., 1] == jan[..., 2]).all()
    assert (jan[..., 2].sum(2) == t1).all(), 'ages do not add up to the 1 January total'
    assert np.abs((jan[:, :-1] + jan[:, 1:]) / 2 - T['jul'] * 1000).max() < .501, '1 July is not the mean of two 1 January figures'
    assert np.abs((t1[:, :-1] + t1[:, 1:]) / 2 - t7).max() < .501
    assert (jan[iso].sum(0) == jan[at['WLD']]).all(), 'countries do not add up to the world'
    assert (jan[[at[c] for c in EU27]].sum(0) == jan[at['EUU']]).all()

    # --- land area: the UN's density is persons per square kilometre of land with an area that does not change
    dens = num('PopDensity')[:, :NY]
    big = np.argmax(t7, 1)
    area = t7[np.arange(len(ids)), big] / dens[np.arange(len(ids)), big]

    # --- Togo: new people and events, old rates. The update stops at 2100; 1 January 2101 follows from the middle of 2100, which is a mean.
    n = at['TGO']
    tgo, j1, j7, ex, fert = togo(os.path.join(a.raw, 'WPP2024_CSV_files_update.zip'))
    assert np.abs(fert - T['fert'][n]).max() < .0006 and all(np.abs(tgo[c] - raw[k][n]).max() < .0006 for k, c in (('tfr', 'TFR'), ('e0f', 'LExFemale'), ('e0m', 'LExMale')))
    j1 = np.concatenate([j1, np.maximum(2 * j7[-1:] - j1[-1:], 0)])
    j1[-1, :, 2] = j1[-1, :, 0] + j1[-1, :, 1]
    before = t7[n].copy()
    jan[n], T['jul'][n] = np.round(j1 * 1000), j7
    t1[n], t7[n] = jan[n, ..., 2].sum(1), np.round(tgo.TPopulation1July * 1000)
    raw.update({k: np.where((np.arange(len(ids)) == n)[:, None], np.round(tgo[col].values * f, 6), raw[k]) for k, col, f, _ in IND if col})
    assert (jan[n, ..., 0] + jan[n, ..., 1] == jan[n, ..., 2]).all() and np.abs(t1[n, :-1] - tgo.TPopulation1Jan * 1000).max() < .001
    assert np.abs((jan[n, :-1] + jan[n, 1:]) / 2 - j7 * 1000).max() < 1.01 and np.abs(j7[..., 2].sum(1) * 1000 - t7[n]).max() < 101
    both = ex[..., 0] + ex[..., 1]      # deaths of both sexes together per person-year of both; the update has no table of these rates
    T['lb'][n, ..., 0] = np.where(both > 0, (T['lm'][n, ..., 0] * ex[..., 0] + T['lf'][n, ..., 0] * ex[..., 1]) / np.where(both > 0, both, 1), T['lb'][n, ..., 0])
    say(f'Togo, interim update: {t7[n, 2022 - Y0] / before[2022 - Y0] - 1:.1%} people in 2022, {t7[n, -1] / before[-1] - 1:.1%} in 2100')

    bal = t1[iso, 1:] - t1[iso, :-1] - (raw['births'] - raw['deaths'] + raw['mig'])[iso]
    say(f'balance P(t+1) - P(t) - (B - D + M), countries: at most {np.abs(bal).max():.0f} persons')

    # --- fertility by single age 10..54
    share = r_shares(os.path.join(a.raw, 'percentASFR1dt.rda'), ids)
    F = share / 100 * raw['tfr'][..., None]
    csv = T['fert'][..., 0] / 1000
    say(f'ASFR 15..49: CSV and R package differ by at most {np.nanmax(np.abs(F[..., 5:40] - csv)) * 1000:.4f} per 1,000')
    F[..., 5:40] = csv
    mid = (jan[:, :-1] + jan[:, 1:]) / 2
    left = raw['tfr'] - csv.sum(2)      # what ages 10..14 and 50..54 must add up to
    for c, like in (('EUU', EU27), ('VAT', ['ITA'])):   # not in the R package: shape from the members, or from Italy
        ix = [at[k] for k in like]
        w = mid[ix][:, :, 10:55, 1]
        s = (F[ix] * w).sum(0) / w.sum(0)
        s[:, 5:40] = 0
        F[at[c]][:, np.r_[0:5, 40:45]] = (s * (np.maximum(left[at[c]], 0) / s.sum(1))[:, None])[:, np.r_[0:5, 40:45]]
    assert not np.isnan(F).any() and F.min() >= 0
    say(f'sum of ASFR 10..54 and TFR differ by at most {np.abs(F.sum(2) - raw["tfr"]).max():.5f}; ages 15..49 alone fall short by up to {left.max():.3f}')

    # --- median age. The published column is one year lower than the median of the published population, everywhere and in every year, although all
    # other derived indicators (life expectancy at 65 and 80, 45q15, net reproduction rate, mean age at childbearing, growth rate) can be reproduced
    # to the last digit. Official statistics agree with the ages: Sweden on 1 January 2020 has 40.5 at Eurostat, 40.5 from the ages and 39.6 in the
    # column (mid-year). So the loader computes the median from the ages (key med) and keeps the published figure under another name (medUN).
    med = median(mid[..., 2])
    say('median age: computed from the ages minus published = %.3f years (1st to 99th percentile %.3f to %.3f)' % (np.median(med - raw['medUN']), *np.percentile(med - raw['medUN'], [1, 99])))

    # --- broken death rates: pattern of another year, level from the published life expectancy
    for c, years in REPAIR.items():
        n = at[c]
        for y in years:
            old = (T['lb'][n, y - Y0, :, 0] * mid[n, y - Y0, :, 2]).sum()
            for k, col in (('lf', 'e0f'), ('lm', 'e0m'), ('lb', 'e0')):
                like, lo, hi = T[k][n, LIKE - Y0, :, 0], .5, 2.
                for _ in range(60):
                    s = (lo + hi) / 2
                    lo, hi = (s, hi) if e0(like * s, T[k][n, y - Y0, 0, 1]) > raw[col][n, y - Y0] else (lo, s)
                T[k][n, y - Y0, :, 0] = like * s
            say(f'{c} {y}: death rates replaced; they give {(T["lb"][n, y - Y0, :, 0] * mid[n, y - Y0, :, 2]).sum():.0f} deaths, the published ones {old:.0f}, published deaths {raw["deaths"][n, y - Y0]:.0f}')

    # --- death rates
    M = {'f': rate_code(T['lf'][..., 0]), 'm': rate_code(T['lm'][..., 0]), 'b': rate_code(T['lb'][..., 0])}
    for s, k, col, inf in (('f', 'lf', 'e0f', 'a0f'), ('m', 'lm', 'e0m', 'a0m'), ('b', 'lb', 'e0', 'a0')):
        raw[inf] = T[k][:, :, 0, 1]
        assert (T[k][:, :, 1:100, 1] == .5).all()
        x = np.abs(e0(RATE[M[s]], raw[inf]) - raw[col])
        say(f'e0 {s} recomputed from the stored rates: within {x.max():.4f} years of the published value')
        assert x.max() < .004

    # --- countries.json
    info = locations(os.path.join(a.raw, 'WPP2024_F01_LOCATIONS.xlsx'))
    crisis = crises(os.path.join(a.raw, 'WPP2024_F02_Metadata.xlsx'))
    model, listed = modelled(os.path.join(a.raw, 'WPP2024_F02_Metadata.xlsx'))
    places = []
    for i in ids:
        c, n = code[i], at[code[i]]
        o = info.get(i, {})
        e = {'id': c, 'name': None, 'kind': 'country', 'pop': round(float(t7[n, 2026 - Y0]))}
        wpp = d[(d.LocID == i) & (d.Time == EST)].Location.iloc[0]
        if c in AGG:
            e.update(name=AGG[c][1], kind='aggregate', group=AGG[c][2])
        else:
            iso2 = lands[lands.LocID == i].ISO2_code.iloc[0]
            e.update(name=SHORT.get(c, wpp), region=o['region'], sub=SUB.get(o['sub'], o['sub']), iso2=iso2)
            if o['income']:
                e['income'] = o['income']
            if o['ldc']:
                e['ldc'] = 1
        if wpp != e['name']:
            e['wpp'] = wpp
        if c in ALT:
            e['alt'] = ALT[c]
        e['loc'] = i
        e['area'] = float(f'{area[n]:.6g}')
        if c not in AGG and (c in NOTE or o.get('note')):
            e['note'] = NOTE.get(c) or o['note']
        if c not in AGG and (c in model or c not in listed):  # not listed: the UN has no source at all for deaths by age
            e['model'] = 1
        if c in CAUTION:
            e['caution'] = {'about': CAUTION[c][0], 'years': CAUTION[c][1], 'text': CAUTION[c][2]}
        pk = o.get('peak')
        if pk and pk[0]:
            e['peak'] = [x if isinstance(x, (int, float)) else None for x in pk]
        shocks = [[y, kind, round(v)] for (y, kind), v in crisis.get(i, {}).items() if v >= t7[n, y - Y0] / 2000]
        if shocks:
            e['crises'] = sorted(shocks, key=lambda x: (x[0], -x[2]))
        places.append(e)
    fold = lambda s: ''.join(ch for ch in unicodedata.normalize('NFKD', s) if not unicodedata.combining(ch)).lower().replace("'", '')
    places = places[:len(AGG)] + sorted(places[len(AGG):], key=lambda e: fold(e['name']))
    assert len({e['name'] for e in places}) == len(places), 'two places with the same short name'
    os.makedirs(os.path.join(a.out, 'c'), exist_ok=True)

    def write(path, obj):
        s = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
        with open(os.path.join(a.out, path), 'w', encoding='utf-8') as f:
            f.write(s)
        return len(s.encode())

    head = '{"note":' + json.dumps('UN World Population Prospects 2024. pop = persons on 1 July 2026 (medium variant); area = land area in square kilometres implied by the published density; '
                                   'model = 1: the UN takes the age pattern of deaths from a model, not from counted deaths (WPP2024_F02_Metadata.xlsx, sheet Overall_Mortality, or no source listed there); '
                                   'peak = year of the population peak in the probabilistic projection: [median, lower and upper bound of the 95 % interval, probability in % that it comes before 2100], null = not before 2100; a past peak has only the year; '
                                   'crises = [year, kind, deaths] for crises that killed at least 1 in 2,000 people, as listed and classified by the UN (WPP2024_F02_Metadata.xlsx).') + ',"places":[\n'
    with open(os.path.join(a.out, 'countries.json'), 'w', encoding='utf-8') as f:
        f.write(head + ',\n'.join(json.dumps(e, ensure_ascii=False, separators=(',', ':')) for e in places) + '\n]}\n')
    say('countries.json', os.path.getsize(os.path.join(a.out, 'countries.json')), 'bytes')

    # --- indicators.json
    order = [at[e['id']] for e in places]
    extra = {'pop': t7, 'med': med, 'u15': 100 * mid[:, :, :15, 2].sum(2) / mid[..., 2].sum(2), 'o65': 100 * mid[:, :, 65:, 2].sum(2) / mid[..., 2].sum(2)}
    rows, steps = [], []
    for n in order:
        for k, s in ALL:
            v = extra[k][n] if k in extra else raw[k][n]
            s = 10 if k == 'pop' and v.max() > 1e9 else s
            rows.append(np.round(v / s))
            steps.append(s)
    U = np.array(rows).astype(np.int64)
    b = Bits()
    series(b, U)
    size = write('indicators.json', {'note': 'UN World Population Prospects 2024, medium variant; pop on 1 July in persons, med = median age, u15 and o65 = per cent of the population under 15 and aged 65 and over (all three computed from single ages), other keys as in js/kit/data.js',
                                     'first': Y0, 'dims': ['id', 'key', 'year'], 'ids': [e['id'] for e in places], 'keys': [k for k, _ in ALL], 'steps': [s for _, s in ALL],
                                     'tens': [places[i]['id'] for i in range(len(places)) if steps[i * len(ALL)] == 10], 'n': list(U.shape), 'h': checksum(U), 'b': b.b64()})
    say('indicators.json', size, 'bytes')

    # --- one pack per place
    only = set(a.only.split(',')) if a.only else None
    sizes = {}
    for e in places:
        c = e['id']
        if only and c not in only:
            continue
        n = at[c]
        J = {'f': jan[n, :, :, 1], 'm': jan[n, :, :, 0]}
        pack = {'id': c, 'name': e['name'], 'source': 'UN World Population Prospects 2024, medium variant, CC BY 3.0 IGO', 'first': Y0, 'area': e['area']}
        pack['pop'] = {'dims': ['1 January 1950..2101', 'age 0..100+'], 'n': [NY + 1, AGES]}
        for s in 'fm':
            b = Bits()
            table(b, cohorts(J[s]))
            pack['pop'][s] = b.b64()
        pack['pop']['h'] = [checksum(J[s]) for s in 'fm']
        # both sexes: first guess = rates of women and men weighted with the mid-year population, then the difference in steps
        uf, um, ub = M['f'][n], M['m'][n], M['b'][n]
        pf, pm = (J[s][:-1] + J[s][1:] for s in 'fm')
        tot = pf + pm
        guess = np.where(tot > 0, (RATE[uf] * pf + RATE[um] * pm) / np.where(tot > 0, tot, 1), RATE[uf])
        pack['mx'] = {'dims': ['year 1950..2100', 'age 0..100+'], 'n': [NY, AGES]}
        for s, r in (('f', surface(uf)), ('m', surface(um)), ('b', [ub - rate_code(guess)])):
            b = Bits()
            table(b, r)
            pack['mx'][s] = b.b64()
        pack['mx']['h'] = [checksum(x) for x in (uf, um, ub)]
        A = np.round(F[n] / 1e-5).astype(np.int64)
        b = Bits()
        table(b, surface(A))
        pack['asfr'] = {'dims': ['year 1950..2100', 'age of mother 10..54'], 'n': [NY, 45], 'step': 1e-5, 'h': checksum(A), 'b': b.b64()}
        U = np.array([np.round(raw[k][n] / s) for k, _, _, s in IND]).astype(np.int64)
        b = Bits()
        series(b, U)
        pack['ind'] = {'dims': ['key', 'year 1950..2100'], 'n': list(U.shape), 'keys': [k for k, *_ in IND], 'steps': [s for *_, s in IND], 'h': checksum(U), 'b': b.b64()}
        sizes[c] = write(f'c/{c}.json', pack)
    v = np.array(list(sizes.values()))
    say(f'{len(v)} packs, {v.sum() / 1e6:.2f} MB, median {np.median(v) / 1e3:.0f} kB, largest {v.max() / 1e3:.0f} kB ({max(sizes, key=sizes.get)})')

    # --- where it comes from
    if not only:
        source = {
            'id': 'wpp', 'title': 'World Population Prospects 2024: population by single year of age and sex, death rates, fertility rates and indicators for 237 countries and areas, 1950-2100',
            'publisher': 'United Nations, Department of Economic and Social Affairs, Population Division', 'url': 'https://population.un.org/wpp/', 'licence': 'CC BY 3.0 IGO',
            'citation': ['United Nations, Department of Economic and Social Affairs, Population Division (2024). World Population Prospects 2024, Online Edition.',
                         'United Nations, Department of Economic and Social Affairs, Population Division (2024). World Population Prospects 2024: Methodology of the United Nations population estimates and projections. UN DESA/POP/2024/DC/NO. 10, July 2024.',
                         'United Nations, Department of Economic and Social Affairs, Population Division (2026). World Population Prospects 2024: Interim Update. Release note, 19 January 2026.',
                         'United Nations Population Division (2024). wpp2024: World Population Prospects 2024. R package version 1.1-3 (maintained by H. Sevcikova), https://github.com/PPgp/wpp2024.'],
            'retrieved': RETRIEVED, 'version': 'WPP 2024, medium variant, CSV files of December 2024, with the interim update for Togo of 19 January 2026; metadata of April 2025; R package wpp2024 1.1-3',
            'what_we_did': 'Took the population by single year of age and sex on 1 January 1950 to 2101, the death rates by single year of age, the fertility rates by single year of age and the published indicators for all '
                           f'{len(lands)} countries and areas, the world, 8 regions and 5 groups of countries, checked them against the published totals and packed them into one small file per place. Population and indicators are the published '
                           'figures (life expectancy to 3 decimals), death rates are rounded to 0.025 %, fertility rates to 0.00001 births per woman. Mid-year populations are the mean of two 1 January figures, as in the original. '
                           'Median ages and the shares under 15 and from 65 are computed from the single years of age.',
            'caveats': ['Figures up to 2023 are estimates; from 2024 on they are the medium scenario of the projection, which follows the mean of several thousand simulated paths of fertility and mortality and the median path of net migration. The next edition is announced for 11 July 2027.',
                        'Where registers and censuses are missing, estimates rest on surveys and models. The death rates of many low-income countries come from model life tables.',
                        'Births and deaths belong to calendar years, population figures to 1 January or 1 July. The last age is 100 and over.',
                        'Net migration of a single year is what remains when the UN balances its population figures, not a count. For Germany in 1998 the UN has a loss of 754,000 people where the official balance is a gain of 47,000. Only sums over several years are meaningful.',
                        'The UN\'s totals can differ from national statistics: Germany had 84.4 million people on 1 January 2023 according to the UN, 83.1 million according to its census of 2022.',
                        'Togo follows the UN\'s interim update of January 2026, which lowered its population by about a tenth. The UN left the world and the regions as they were, so they still contain the old figures.',
                        'Sudden falls of life expectancy are deaths in wars, famines, disasters and epidemics. Where registers are incomplete, the UN adds them to its models. The numbers, with the UN\'s own classes, are listed in data/countries.json; some sources give only an order of magnitude.',
                        'In the Central African Republic life expectancy plunges in 2009, 2019 and 2022, because only for these years the UN follows nationwide household surveys of deaths.',
                        'The CSV files give fertility by single age only for 15 to 49. The rates at 10 to 14 and 50 to 54 come from the UN Population Division\'s R package; for the European Union they are the average of its members, for Vatican City (about 500 people, no meaningful birth rate) '
                        'the shape of Italy was used.',
                        'France is metropolitan France; China is without Hong Kong, Macao and Taiwan; Serbia is without Kosovo; Ukraine includes Crimea. Names are shortened for display and express no opinion on the status of any territory; the UN\'s own names are kept in data/countries.json.',
                        'The median ages printed in the UN\'s own indicator table are one year lower than those of its population by age, for every place and year, which contradicts official statistics (Sweden, 1 January 2020: 40.5 years '
                        'according to Eurostat and to the UN\'s ages; the UN table has 39.6 for the middle of that year). We use the ages.',
                        'The published death rates of Australia and Iceland for 2022 and 2023 are broken: next to none at ages 10 to 45, up to twice the usual rates at 50 to 64. They were replaced by the age pattern of 2024, scaled so that the published life expectancy of each year is met.',
                        'South Korea: from about 2007 the UN\'s death rates at ages 15 to 39 fall below those of the Human Mortality Database, in 2019 to less than half of them; only 2020 to 2022 agree. Left as published and marked in data/countries.json.',
                        'Hong Kong 1961-1970 and Macao 1964-1979 contain jumps that the 2022 edition did not have and that look like errors; they are left as published and marked in data/countries.json.',
                        'The CSV files give net migration only as a total. Where a chapter shows it by age, it was recovered from the UN\'s population figures, births and death rates. The UN places all migrants of a year on 31 December and bases many of their ages on model curves.'],
            'files': ['data/countries.json', 'data/indicators.json', 'data/c/*.json'],
        }
        os.makedirs(os.path.join(a.out, 'sources'), exist_ok=True)
        with open(os.path.join(a.out, 'sources', 'wpp.json'), 'w', encoding='utf-8') as f:
            json.dump(source, f, ensure_ascii=False, indent=1)
            f.write('\n')

    # --- published figures for the tests
    if a.fixture:
        cols = {k: col for k, col, _, _ in IND if col}
        fx = {'note': 'Published figures of the UN World Population Prospects 2024 (WPP2024_Demographic_Indicators_Medium.csv, population by single age 1 July, life tables; Togo from the interim update of January 2026), copied unchanged; thousands stay thousands.',
              'indicators': {}, 'pop_1july': {}, 'mx': {}}
        for c in ('DEU', 'WLD', 'NGA', 'JPN', 'TGO'):
            q = (tgo if c == 'TGO' else d[d.LocID == ids[at[c]]]).set_index('Time')
            fx['indicators'][c] = {str(y): {k: float(q.loc[y, k]) for k in ['TPopulation1Jan', 'TPopulation1July', 'TPopulationMale1July', 'TPopulationFemale1July', 'PopDensity', 'NatChange', *cols.values()]}
                                   for y in (1950, 1964, 1975, 1990, 2000, 2015, 2023, 2024, 2050, 2075, 2100)}
            fx['pop_1july'][c] = {str(y): {s: [float(x) for x in T['jul'][at[c], y - Y0, :, k]] for s, k in (('m', 0), ('f', 1))} for y in (1950, 2023, 2100)}
            if c != 'TGO':
                fx['mx'][c] = {str(y): {s: [float(x) for x in T[k][at[c], y - Y0, :, 0]] for s, k in (('f', 'lf'), ('m', 'lm'), ('b', 'lb'))} for y in (1950, 2023, 2100)}
        with open(a.fixture, 'w', encoding='utf-8') as f:
            json.dump(fx, f, separators=(',', ':'))
        say('fixture', os.path.getsize(a.fixture), 'bytes')


if __name__ == '__main__':
    main()
