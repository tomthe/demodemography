"""data/sweden.json and data/france.json: death rates and population by single year of age, both sexes,
from the first year of the Human Mortality Database (Sweden 1751, France 1816) to 2100.

Years <= hmdTo   Human Mortality Database (HMD), release of 25 September 2025, taken from the copy that
                 Our World in Data keeps in its public data catalogue (snapshot 2025-10-22):
                   ages 0-79   m(x) = deaths / exposure          (this is also what the HMD life table uses)
                   ages 80-99  m(x) of the HMD life table        (smoothed by the HMD where deaths are few)
                   age 100+    1 / e(100) of the HMD life table  (open interval)
                   population  HMD exposure-to-risk = person-years lived in the calendar year, by age;
                               for all practical purposes the mid-year population
Years >  hmdTo   UN World Population Prospects 2024, medium variant (projection), mid-year population.
                 No rescaling at the join.  Both-sex rates there = population-weighted mean of the two sexes.

mx and pop are stored on a log scale (relative precision about 0.02 %), dims ["year","age"], ages 0..100 (100 = 100+).
births, deaths: persons per year.  e0: published period life expectancy at birth (HMD, then WPP).

    python3 tools/data/longseries.py <raw dir> <output dir>
"""
from __future__ import annotations

import numpy as np

from special_common import (AGES, HMD_CITATION, WPP_CITATION, args, enc, hmd, matrix, rnd, wpp_indicators, wpp_rows,
                            write_json, write_source)

LAST = 2100
SEX = {"f": "female", "m": "male", "b": "total"}


# Source: "About mortality data for Sweden" and "... for France, Total Population" (HMD country documentation,
# https://www.mortality.org/File/GetDocument/hmd.v6/SWE/Public/InputDB/SWEcom.pdf and .../FRATNP/Public/InputDB/FRATNPcom.pdf)
CAVEATS = {
    "SWE": [
        "1751-1860: deaths and population were published in five-year age groups only; single years of age are estimates made by the HMD. "
        "Use these years with extra caution (HMD).",
        "Before 1860 ages are heaped on tens and the oldest ages are exaggerated: the centenarians of the 18th century are mostly a reporting error.",
        "About 500 Swedish deaths in the tsunami of 26 December 2004 are not in the official death counts.",
        "No significant change of territory in the whole period.",
    ],
    "FRA": [
        "Metropolitan France, total population including military deaths (estimated for 1914-1918 and 1940-1945 by Vallin 1973).",
        "Each year covers the territory of that year: jumps in population, births and deaths in 1861, 1869, 1914, 1920, 1939, 1943, 1945 and 1946 "
        "are changes of territory, see 'territory'. Rates are not affected.",
        "Deaths above age 100 in the early 20th century suffer from age misreporting.",
    ],
}
FRANCE_TERRITORY = [
    [1816, 1860, "today's metropolitan France without Savoy and the County of Nice"],
    [1861, 1868, "today's metropolitan France"],
    [1869, 1913, "without Alsace-Lorraine (Moselle, Bas-Rhin, Haut-Rhin)"],
    [1914, 1919, "without Alsace-Lorraine and the ten departments touched by the fighting (Aisne, Ardennes, Marne, Meurthe-et-Moselle, "
                 "Meuse, Nord, Oise, Pas-de-Calais, Somme, Vosges)"],
    [1920, 1938, "today's metropolitan France without a few areas in the Alpes-Maritimes"],
    [1939, 1942, "without Alsace-Lorraine"],
    [1943, 1944, "without Alsace-Lorraine and Corsica"],
    [1945, 1945, "without Alsace-Lorraine"],
    [1946, 2100, "metropolitan France"],
]


def build(raw, iso: str, hmd_name: str, name: str, wpp) -> dict:
    lt = hmd(raw, "life_tables", [hmd_name])
    lt = lt[lt.type == "period"]
    ex = hmd(raw, "exposures", [hmd_name])
    ex = ex[ex.type == "period"]
    de = hmd(raw, "deaths", [hmd_name])
    bi = hmd(raw, "births", [hmd_name])
    y0, y1 = int(lt.year.min()), int(lt.year.max())
    hy = list(range(y0, y1 + 1))
    fy = list(range(y1 + 1, LAST + 1))
    assert sorted(lt.year.unique()) == hy, "HMD series has gaps"

    mx, pop, e0, zero = {}, {}, {}, {}
    exposure, deaths = {}, {}
    for s, long in SEX.items():
        e = matrix(ex[ex.sex == long], "exposure", hy)
        d = matrix(de[de.sex == long], "deaths", hy)
        t = lt[lt.sex == long]
        m_lt = matrix(t, "central_death_rate", hy) / 1000
        ex100 = matrix(t, "life_expectancy", hy)[100]
        assert not (np.isnan(e).any() or np.isnan(d).any() or np.isnan(m_lt).any() or np.isnan(ex100).any())
        with np.errstate(divide="ignore", invalid="ignore"):
            raw_m = d / e
        m = np.vstack([raw_m[:80], m_lt[80:100], (1 / ex100)[None, :]])
        # the HMD life table uses the raw rates below age 80: check it (table values have 5 decimals)
        assert np.nanmax(np.abs(raw_m[:80] - m_lt[:80])) < 2e-5
        p = np.vstack([e[:100], e[100:].sum(axis=0)[None, :]])
        mx[s], pop[s], deaths[s] = m.T, p.T, d.sum(axis=0)
        e0[s] = matrix(t, "life_expectancy", hy)[0]
        zero[s] = int((m == 0).sum())

    # projections
    fut = {}
    for s, (a, b) in {"f": ("ltf1", "ltf2"), "m": ("ltm1", "ltm2")}.items():
        w = [wpp[k][wpp[k].ISO3_code == iso] for k in (a, b)]
        W = np.vstack([x.pivot(index="Time", columns="AgeGrpStart", values="mx").to_numpy(float) for x in w])
        assert W.shape == (151, AGES)
        fut[s] = W[y1 + 1 - 1950:]
        assert fut[s].shape == (len(fy), AGES)
    P = {}
    for s, col in {"f": "PopFemale", "m": "PopMale"}.items():
        w = [wpp[k][wpp[k].ISO3_code == iso] for k in ("pop1", "pop2")]
        W = np.vstack([x.pivot(index="Time", columns="AgeGrpStart", values=col).to_numpy(float) for x in w]) * 1000
        assert W.shape == (151, AGES)
        P[s] = W[y1 + 1 - 1950:]
    fut["b"] = (fut["f"] * P["f"] + fut["m"] * P["m"]) / (P["f"] + P["m"])
    ind = wpp_indicators(raw)
    ind = ind[ind.ISO3_code == iso].set_index("Time").loc[fy]

    births = bi[bi.sex == "total"].set_index("year").births.loc[hy].tolist() + (ind.Births * 1000).tolist()
    dth = deaths["b"].tolist() + (ind.Deaths * 1000).tolist()
    E = {
        "f": e0["f"].tolist() + ind.LExFemale.tolist(),
        "m": e0["m"].tolist() + ind.LExMale.tolist(),
        "b": e0["b"].tolist() + ind.LEx.tolist(),
    }
    return {
        "id": iso,
        "name": name,
        "years": [y0, LAST],
        "hmdTo": y1,
        "est": max(y1, 2023),
        "dims": ["year", "age"],
        "mx": {s: enc(np.vstack([mx[s], fut[s]]), log=True) for s in "fmb"},
        "pop": {s: enc(np.vstack([pop[s], P[s]]), log=True) for s in "fm"},
        "births": rnd(births),
        "deaths": rnd(dth),
        "e0": {s: rnd(E[s], 2) for s in "fmb"},
        "zeros": zero,
    }


def main():
    raw, out = args()
    wpp = wpp_rows(raw, ["SWE", "FRA"])
    for iso, hname, name, fn in (("SWE", "Sweden", "Sweden", "sweden"), ("FRA", "France", "France", "france")):
        d = build(raw, iso, hname, name, wpp)
        d["note"] = (
            f"{d['years'][0]}-{d['hmdTo']}: Human Mortality Database (release 2025-09-25); "
            f"{d['hmdTo'] + 1}-2100: UN World Population Prospects 2024, medium variant (projection), joined without rescaling. "
            "pop is HMD exposure (person-years lived in the year, about the mid-year population), then WPP mid-year population. "
            "A death rate of 0 means that nobody of that age died in that year."
        )
        d["caveats"] = CAVEATS[iso]
        if iso == "FRA":
            d["territory"] = FRANCE_TERRITORY
        write_json(out / f"{fn}.json", d)
        write_source(
            out, fn,
            title=f"{name}: death rates and population by single year of age, {d['years'][0]}-2100",
            publisher="Human Mortality Database (Max Planck Institute for Demographic Research, University of California Berkeley, INED); "
                      "projections: United Nations, DESA, Population Division",
            url="https://www.mortality.org",
            licence="CC BY 4.0 (HMD user agreement); CC BY 3.0 IGO (UN WPP 2024)",
            citation=[HMD_CITATION, WPP_CITATION],
            version="HMD release 2025-09-25, copy in the Our World in Data catalogue (garden/hmd/2025-10-22); WPP 2024 medium variant",
            what_we_did=(
                f"HMD for {d['years'][0]}-{d['hmdTo']}, WPP 2024 medium variant for {d['hmdTo'] + 1}-2100, joined without rescaling. "
                "Rates: deaths/exposure below age 80, HMD life table rates at 80-99, 1/e(100) for the open interval 100+. "
                "Population: HMD exposure-to-risk, ages 100-110+ added up. Stored as 16-bit integers on a log scale."
            ),
            caveats=CAVEATS[iso],
            files=[f"data/{fn}.json"],
        )


if __name__ == "__main__":
    main()
