#!/usr/bin/env python3
"""Makes the reference files that tests/demog.test.mjs compares js/demog.js with.

    python3 -I make_fixtures.py WPP_DIR EXTRA_DIR [OUT_DIR]

Everything is taken from published tables or computed from published data with the author's own algorithm.
Nothing is rounded beyond what the source prints, apart from the results of the two kinship programs.

WPP_DIR (United Nations, World Population Prospects 2024, https://population.un.org/wpp/downloads, CSV format, CC BY 3.0 IGO)
    WPP2024_Life_Table_Complete_Medium_Female_1950-2023.csv.gz, ..._Male_1950-2023.csv.gz
    WPP2024_Fertility_by_Age1.csv.gz
    WPP2024_Demographic_Indicators_Medium.csv.gz
EXTRA_DIR
    WPP2024_Population1JanuaryBySingleAgeSex_Medium_1950-2023.csv.gz, ..._2024-2100.csv.gz     (same source)
    WPP2024_Demographic_Indicators_OtherVariants.csv.gz                                        (same source)
    hmd_life_tables.feather   Human Mortality Database, in the copy of Our World in Data:
                              https://catalog.ourworldindata.org/garden/hmd/2024-11-27/hmd/life_tables.feather
    caswell2019/  qx_years.csv fx_years.csv dementia2015.csv from the supplement of doi:10.4054/DemRes.2019.41.24
    caswell2022/  UN_pxint.mat twosex_fxint.mat from the supplement of doi:10.4054/DemRes.2022.47.13
"""
import csv
import gzip
import io
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

WPP = Path(sys.argv[1])
EXTRA = Path(sys.argv[2])
OUT = Path(sys.argv[3]) if len(sys.argv) > 3 else Path(__file__).resolve().parent

UN = "United Nations, DESA, Population Division (2024). World Population Prospects 2024, Online Edition. CC BY 3.0 IGO."
PLACES = {"World": "WLD", "Germany": "DEU", "Nigeria": "NGA", "Japan": "JPN", "Republic of Korea": "KOR"}


def rows(path, keep):
    """Rows of a UN file as dictionaries, only the ones wanted. The files are large, so filter on raw text first."""
    out = []
    with gzip.open(path, "rb") as raw:
        text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
        head = next(csv.reader([next(text)]))
        needles = tuple("," + p + "," for p in PLACES)
        for line in text:
            if not any(s in line for s in needles):
                continue
            row = dict(zip(head, next(csv.reader([line]))))
            if row["Location"] in PLACES and keep(row):
                out.append(row)
    return out


def life_tables(args):
    name, years = args
    return rows(WPP / name, lambda r: int(r["Time"]) in years)


def save(name, data):
    path = OUT / name
    path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{path.name}: {path.stat().st_size / 1000:.0f} kB")


def num(text):
    v = float(text)
    return int(v) if v == int(v) else v


def by_age(table, key):
    return [num(r[key]) for r in sorted(table, key=lambda r: int(r["AgeGrpStart"]))]


# ---------------------------------------------------------------- United Nations


def un():
    F = "WPP2024_Life_Table_Complete_Medium_Female_1950-2023.csv.gz"
    M = "WPP2024_Life_Table_Complete_Medium_Male_1950-2023.csv.gz"
    with ProcessPoolExecutor(4) as pool:
        lf, lm = pool.map(life_tables, [(F, {1950, 2022, 2023}), (M, {1950, 2022, 2023})])
    fert = rows(WPP / "WPP2024_Fertility_by_Age1.csv.gz", lambda r: r["Variant"] == "Medium" and int(r["Time"]) in {1950, 2022, 2023, 2024})
    ind = rows(WPP / "WPP2024_Demographic_Indicators_Medium.csv.gz", lambda r: int(r["Time"]) in {1950, 2022, 2023, 2024})
    jan = rows(EXTRA / "WPP2024_Population1JanuaryBySingleAgeSex_Medium_1950-2023.csv.gz", lambda r: int(r["Time"]) in {2022, 2023})
    jan += rows(EXTRA / "WPP2024_Population1JanuaryBySingleAgeSex_Medium_2024-2100.csv.gz", lambda r: int(r["Time"]) == 2024)
    var = rows(EXTRA / "WPP2024_Demographic_Indicators_OtherVariants.csv.gz", lambda r: r["Variant"] == "Momentum")

    def pick(table, place, year):
        return [r for r in table if r["Location"] == place and int(r["Time"]) == year]

    def table(place, year, sex):
        t = pick(lf if sex == "f" else lm, place, year)
        return {"mx": by_age(t, "mx"), "a0": by_age(t, "ax")[0]}

    def asfr(place, year):  # births per 1000 women, ages 15 to 49; the file has no other ages
        return by_age(pick(fert, place, year), "ASFR")

    tables, schedules = [], []
    for place in ("World", "Germany", "Nigeria", "Japan"):
        for year in (1950, 2023):
            for sex in "fm":
                t = pick(lf if sex == "f" else lm, place, year)
                tables.append({"id": PLACES[place], "year": year, "sex": sex, **table(place, year, sex), "lx": by_age(t, "lx"), "ex": by_age(t, "ex"), "Sx": by_age(t, "Sx")})
            i = pick(ind, place, year)[0]
            keys = ("TFR", "NRR", "MAC", "SRB", "LEx", "LExFemale", "LExMale", "LE65Female", "LE65Male")
            schedules.append({"id": PLACES[place], "year": year, "asfr15to49": asfr(place, year), **{k: num(i[k]) for k in keys}})
    save("wpp.json", {"source": UN, "units": "mx per person-year; lx per 100000; asfr per 1000 women; Sx = survival ratio INTO the next age group as printed", "lifeTables": tables, "fertility": schedules})

    def people(place, year):
        t = pick(jan, place, year)
        return {"f": by_age(t, "PopFemale"), "m": by_age(t, "PopMale")}

    i = pick(ind, "World", 2022)[0]
    step = {"id": "WLD", "year": 2022, "start": people("World", 2022), "end": people("World", 2023), "mxF": table("World", 2022, "f")["mx"], "mxM": table("World", 2022, "m")["mx"],
            "asfr15to49": asfr("World", 2022), **{k: num(i[k]) for k in ("SRB", "Births", "Deaths")}}
    momentum = []
    for place in ("Germany", "Nigeria", "Republic of Korea"):
        v = {int(r["Time"]): r for r in var if r["Location"] == place}
        momentum.append({"id": PLACES[place], "start": people(place, 2024), "mxF": table(place, 2023, "f")["mx"], "mxM": table(place, 2023, "m")["mx"], "asfr15to49": asfr(place, 2024), "SRB": num(v[2024]["SRB"]),
                         "un": {str(y): {"pop": num(v[y]["TPopulation1Jan"]), "births": num(v[y]["Births"]), "deaths": num(v[y]["Deaths"])} for y in (2024, 2025, 2030, 2040, 2050, 2060, 2075, 2090, 2100)}})
    save("wpp-projection.json", {"source": UN, "units": "population on 1 January, thousands; births and deaths of the calendar year, thousands",
                                 "note": "momentum = UN variant 'Momentum': from 2024 fertility at replacement, mortality of 2023, no migration", "step": step, "momentum": momentum})


# ---------------------------------------------------------------- Human Mortality Database


def hmd():
    import pandas as pd
    d = pd.read_feather(EXTRA / "hmd_life_tables.feather")
    d = d[(d.type == "period") & ~d.age.astype(str).str.contains("-")]
    out = []
    for country, sex, year in [("Sweden", "female", 1751), ("Sweden", "female", 1773), ("Sweden", "female", 1900), ("Sweden", "female", 2022), ("Denmark", "male", 1835),
                               ("France", "male", 1915), ("Japan", "female", 1947), ("Japan", "female", 2014)]:
        t = d[(d.country == country) & (d.sex == sex) & (d.year == year)].copy()
        t["x"] = t.age.astype(str).str.rstrip("+").astype(int)
        t = t.sort_values("x")
        assert len(t) == 111
        out.append({"country": country, "sex": sex[0], "year": year,
                    "mx": [round(float(v) / 1000, 5) for v in t.central_death_rate],  # printed there per 1000 with two decimals
                    "a0": round(float(t.average_survival_length.iloc[0]), 2),
                    "lx": [int(v) for v in t.number_survivors], "ex": [round(float(v), 2) for v in t.life_expectancy]})
    save("hmd.json", {"source": "HMD. Human Mortality Database. Max Planck Institute for Demographic Research (Germany), University of California, Berkeley (USA), and French Institute for Demographic Studies (France). www.mortality.org. CC BY 4.0. Copy of Our World in Data, version 2024-11-27.",
                      "note": "ages 0 to 109 and 110+", "lifeTables": out})


# ---------------------------------------------------------------- Kinship: Caswell's Matlab programs, line by line in numpy


def one_sex(U, F):
    """kinship_function_DR.m: relatives in the female line, living (rows 1..om) and dead since Focal's birth (rows om+1..2om)."""
    om = len(U)
    lam, v = np.linalg.eig(U + F)
    w = np.abs(v[:, np.argmax(lam.real)].real)
    pi = F[0] * w / (F[0] @ w)
    Z = np.zeros((om, om))
    Ut = np.block([[U, Z], [np.diag(1 - U.sum(0)), np.eye(om)]])
    Ft = np.block([[F, Z], [Z, Z]])

    def run(first, source):
        K = np.zeros((2 * om, om))
        K[:om, 0] = first[:om]  # no deaths experienced at birth
        for x in range(om - 1):
            K[:, x + 1] = Ut @ K[:, x] + (Ft @ source[:, x] if source is not None else 0)
        return K

    zero = np.zeros(2 * om)
    a = run(zero, np.eye(2 * om)[:, :om]); b = run(zero, a); c = run(zero, b)
    d = run(np.r_[pi, np.zeros(om)], None); g = run(d @ pi, None); h = run(g @ pi, None)
    m = run(a @ pi, None); n = run(zero, d); p = run(b @ pi, m); q = run(zero, n)
    r = run(m @ pi, None); s = run(n @ pi, g); t = run(p @ pi, r); v_ = run(q @ pi, s)
    return dict(a=a, b=b, c=c, d=d, g=g, h=h, m=m, n=n, p=p, q=q, r=r, s=s, t=t, v=v_), float(np.log(lam.real.max()))


def two_sex(Uf, Um, ff, fm):
    """kinship_function_2sex.m and the preparation in twosex_analysis_program.m, half of the newborn girls."""
    om = len(Uf)
    Z = np.zeros((om, om)); Ff = Z.copy(); Fm = Z.copy(); Ff[0] = ff; Fm[0] = fm
    U = np.block([[Uf, Z], [Z, Um]])
    F = np.block([[Ff, Fm], [Ff, Fm]]) / 2
    Fstar = np.block([[Ff, Z], [Ff, Z]]) / 2
    lam, v = np.linalg.eig(U + Fstar)
    w = np.abs(v[:, np.argmax(lam.real)].real)
    pf = ff * w[:om]; pf /= pf.sum(); pm = fm * w[om:]; pm /= pm.sum(); both = pf + pm

    def run(first, B, source):
        K = np.zeros((2 * om, om)); K[:, 0] = first
        for x in range(om - 1):
            K[:, x + 1] = U @ K[:, x] + (B @ source[:, x] if source is not None else 0)
        return K

    zero = np.zeros(2 * om); focal = np.vstack([np.eye(om), Z])
    a = run(zero, F, focal); b = run(zero, F, a); c = run(zero, F, b)
    d = run(np.r_[pf, pm], None, None); g = run(d @ both, None, None); h = run(g @ both, None, None)
    m = run(a @ pf, None, None); n = run(zero, Fstar, d); p = run(b @ pf, F, m); q = run(zero, F, n)
    r = run(m @ both, None, None); s = run(n @ both, Fstar, g); t = run(p @ both, F, r); v_ = run(q @ both, F, s)
    return dict(a=a, b=b, c=c, d=d, g=g, h=h, m=m, n=n, p=p, q=q, r=r, s=s, t=t, v=v_), pf, pm


def short(a, digits=9):
    return [float(f"{v:.{digits}g}") for v in a]


def kinship():
    q = np.loadtxt(EXTRA / "caswell2019/qx_years.csv"); f = np.loadtxt(EXTRA / "caswell2019/fx_years.csv")
    years = {}
    for col, year in ((0, 1947), (-1, 2014)):  # columns are the years 1947 to 2014
        px = 1 - q[:, col]
        U = np.diag(px[:-1], -1); F = np.zeros_like(U); F[0] = px * f[:, col] / 2  # as in kin_program.m
        kin, r = one_sex(U, F)
        om = len(px)
        years[year] = {"qx": q[:, col].tolist(), "fx": f[:, col].tolist(), "r": r,
                       "living": {k: short(K[:om, ::10].sum(0)) for k, K in kin.items()}, "dead": {k: short(K[om:, ::10].sum(0)) for k, K in kin.items()},
                       "agesAt30": {k: short(kin[k][:om, 30]) for k in "dmng"}}
    save("caswell2019.json", {"source": "Caswell, H. (2019). The formal demography of kinship: A matrix formulation. Demographic Research 41(24):679-712. doi:10.4054/DemRes.2019.41.24. CC BY 3.0 DE. Data of the supplement (Japanese women; from the Human Mortality Database and the Human Fertility Database), results of the author's program run on them.",
                              "note": "numbers of relatives at Focal's ages 0, 10, ..., 110; agesAt30 = by age of the relative, at Focal's age 30",
                              "letters": "a daughters, b granddaughters, c great-granddaughters, d mother, g grandmother, h great-grandmother, m older sisters, n younger sisters, p q nieces through m n, r s aunts older and younger than mother, t v cousins through r s",
                              "dementia2015": np.loadtxt(EXTRA / "caswell2019/dementia2015.csv").tolist(), "years": years})

    from scipy.io import loadmat
    p = loadmat(EXTRA / "caswell2022/UN_pxint.mat"); g = loadmat(EXTRA / "caswell2022/twosex_fxint.mat")
    countries = {}
    for col, name in ((0, "France"), (2, "Senegal")):  # columns: France, Haiti, Senegal
        pxf, pxm = p["pxint_f"][:, col], p["pxint_m"][:, col]
        om = len(pxf); ff, fm = g["fxint_f"][:om, col], g["fxint_m"][:om, col]
        kin, pf, pm = two_sex(np.diag(pxf[:-1], -1), np.diag(pxm[:-1], -1), ff, fm)
        countries[name] = {"pxF": pxf.tolist(), "pxM": pxm.tolist(), "fF": ff.tolist(), "fM": fm.tolist(), "piF": short(pf, 12), "piM": short(pm, 12),
                           "women": {k: short(K[:om, ::10].sum(0)) for k, K in kin.items()}, "men": {k: short(K[om:, ::10].sum(0)) for k, K in kin.items()}}
    save("caswell2022.json", {"source": "Caswell, H. (2022). The formal demography of kinship IV: Two-sex models and their approximations. Demographic Research 47(13):359-396. doi:10.4054/DemRes.2022.47.13. CC BY 3.0 DE. Data of the supplement (survival: UN World Population Prospects 2019; fertility: Schoumaker 2019), results of the author's program run on them.",
                              "note": "numbers of living relatives at Focal's ages 0, 10, ..., 100", "countries": countries})


if __name__ == "__main__":
    hmd()
    kinship()
    un()
