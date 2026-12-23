"""data/record.json: best-practice life expectancy, and the "ultimate limits" it went through.

* The record.  For every year from 1840 to 2023 the highest national life expectancy at birth of women among the countries in the
  Human Mortality Database, after Oeppen & Vaupel (2002).  Period life tables, one calendar year each, no smoothing.
* Pool: national populations.  Left out: Hong Kong (a city; it has been above Japan in several years since 2011), parts of countries
  (East and West Germany, England and Wales, Scotland, Northern Ireland; none of them ever led) and the former Soviet republics (the HMD
  warns about their early data; Belarus would "hold" the record in 1964).
* The series stops in 2023: for 2024 the database holds only a handful of countries, without Japan.
* Difference from the 2002 paper: Oeppen & Vaupel used the non-Maori population of New Zealand, which led in most years from 1876 to 1941.  The
  HMD has since withdrawn that series before 1901 for data errors and urges caution for 1901-1921; it is not used here, so the
  record is up to about three years lower in some of those years and Norway, Sweden, Denmark, Iceland and Australia take turns.
* The limits.  Published ceilings as collected by Vaupel & von Kistowski (2005, Table 1, after the supplement of Oeppen & Vaupel 2002)
  and, for the United Nations, by Buettner (2020).  "passed" is computed here: the first year in which the record series lies above the ceiling
  (it can be earlier than the year of publication; null = not yet).

    python3 tools/data/record.py <raw dir> <output dir>
"""
from __future__ import annotations

import numpy as np

from special_common import HMD_CITATION, args, hmd, write_json, write_source

FIRST, LAST = 1840, 2023
OUT = ["Hong Kong", "East Germany", "West Germany", "England and Wales", "Scotland", "Northern Ireland",
       "Belarus", "Estonia", "Latvia", "Lithuania", "Russia", "Ukraine"]
ISO = {"Sweden": "SWE", "Norway": "NOR", "Denmark": "DNK", "Iceland": "ISL", "Australia": "AUS", "Netherlands": "NLD", "Japan": "JPN"}
VK = "Vaupel & von Kistowski 2005, Table 1"
LIMITS = [  # who, year of publication, ceiling, for whom, original reference, where the value was checked
    ("Dublin", 1928, 64.75, "both", "Dublin, L. I. (1928). Health and Wealth. New York: Harper.", VK + "; Oeppen & Vaupel 2002"),
    ("Dublin & Lotka", 1936, 69.93, "both", "Dublin, L. I. & Lotka, A. J. (1936). Length of Life. New York: Ronald Press.", VK),
    ("Dublin", 1941, 70.8, "both", None, VK),
    ("Bourgeois-Pichat", 1952, 78.2, "women", "Bourgeois-Pichat, J. (1952). Essai sur la mortalité biologique de l'homme. Population 7(3), 381-394.", VK),
    ("Wunsch", 1970, 76.8, "women", None, VK),
    ("United Nations", 1973, 77.5, "women", "UN 1973 Revision, highest life expectancy assumed for any country", "Buettner 2020, online appendix"),
    ("Bourgeois-Pichat", 1978, 80.3, "women", "Bourgeois-Pichat, J. (1978). Future outlook for mortality decline in the world. Population Bulletin of the United Nations 11, 12-41.", VK),
    ("Siegel", 1980, 79.4, "both", "Siegel, J. S. (1980). Recent and prospective demographic trends for the elderly population and some implications for health care. NIH Publ. 80-969.", VK),
    ("Fries", 1980, 85.0, "both", "Fries, J. F. (1980). Aging, natural death, and the compression of morbidity. New England Journal of Medicine 303, 130-135.", VK),
    ("Frejka", 1981, 77.5, "women", "Frejka, T. (1981). Long-term prospects for world population growth. Population and Development Review 7(3), 489-511.", VK),
    ("Demeny", 1984, 82.5, "women", "Demeny, P. (1984). A perspective on long-term population growth. Population and Development Review 10(1), 103-126.", VK),
    ("Olshansky, Carnes & Cassel", 1990, 85.0, "both", "Olshansky, S. J., Carnes, B. A. & Cassel, C. (1990). In search of Methuselah: estimating the upper limits to human longevity. Science 250, 634-640.", VK),
    ("World Bank", 1990, 90.0, "women", None, VK),
    ("Olshansky, Carnes & Désesquelles", 2001, 88.0, "both", "Olshansky, S. J., Carnes, B. A. & Désesquelles, A. (2001). Prospects for human longevity. Science 291, 1491-1492.", VK),
]


def main():
    raw, out = args()
    d = hmd(raw, "life_tables", columns=["country", "year", "sex", "age", "type", "life_expectancy"])
    d = d[(d.type == "period") & (d.sex == "female") & (d.age.astype(str) == "0")]
    F = d.pivot(index="year", columns="country", values="life_expectancy").astype(float)
    P = F.drop(columns=[c for c in OUT if c in F]).loc[FIRST:LAST]
    val, who = P.max(axis=1), P.idxmax(axis=1)
    years = list(range(FIRST, LAST + 1))
    assert list(P.index) == years and val.notna().all()
    assert not {"Japan"} - set(P.loc[LAST].dropna().index)
    fit = {}
    for a, b in ((1840, 2000), (1840, LAST), (2000, LAST)):
        x, y = np.arange(a, b + 1), val.loc[a:b].values
        k, c = np.polyfit(x, y, 1)
        fit[f"{a}-{b}"] = {"perYear": round(float(k), 4), "at2000": round(float(k * 2000 + c), 2), "r2": round(float(np.corrcoef(x, y)[0, 1] ** 2), 3)}
    limits = []
    for name, y, v, sex, ref, src in LIMITS:
        over = val[val > v]
        limits.append({"who": name, "year": y, "value": v, "for": sex, "passed": int(over.index[0]) if len(over) else None,
                       "by": ISO[who[over.index[0]]] if len(over) else None, "ref": ref, "checked": src})
    obj = {
        "note": "Highest national life expectancy at birth of women in each year (Human Mortality Database) and published 'ultimate limits' to life expectancy. "
                "passed = first year in which this record series is above the limit.",
        "years": [FIRST, LAST],
        "e0": [round(float(v), 2) for v in val],
        "who": [ISO[w] for w in who],
        "countries": [int(n) for n in P.notna().sum(axis=1)],
        "fit": fit,
        "limits": limits,
    }
    write_json(out / "record.json", obj)
    print("  held by", who.value_counts().to_dict())
    print("  fit", fit)
    for q in limits:
        print(f"    {q['year']} {q['who']}: {q['value']} -> {q['passed']} {q['by']}")
    hk = F["Hong Kong"].loc[2000:LAST]
    print("  Hong Kong above the record in", [int(y) for y in hk.index if hk[y] > val[y]])
    write_source(
        out, "record",
        title="Best-practice life expectancy of women since 1840, and asserted limits to life expectancy",
        publisher="Computed from the Human Mortality Database, after J. Oeppen and J. W. Vaupel",
        url="https://www.mortality.org",
        licence="CC BY 4.0 (HMD)",
        citation=[
            HMD_CITATION,
            "Oeppen, J. & Vaupel, J. W. (2002). Broken limits to life expectancy. Science 296(5570), 1029-1031. https://doi.org/10.1126/science.1069675",
            "Vaupel, J. W. & von Kistowski, K. G. (2005). Broken limits to life expectancy. Ageing Horizons 3, 6-13. Oxford Institute of Ageing.",
            "Oeppen, J. & Vaupel, J. W. (2019). The linear rise in the number of our days. In Bengtsson & Keilman (eds), Old and New Perspectives on "
            "Mortality Forecasting. Springer. https://doi.org/10.1007/978-3-030-05075-7_13",
            "Buettner, T. (2020). World Population Prospects - A Long View. Economie et Statistique / Economics and Statistics 520-521, 9-27, and online appendices.",
        ],
        version="HMD release 2025-09-25, copy in the Our World in Data catalogue (garden/hmd/2025-10-22)",
        what_we_did=__doc__.split("    python3")[0].strip(),
        caveats=[
            "Iceland is a very small population (about 35,000 women in 1890), so its record years owe something to chance.",
            "The trend of 1840-2000 is a quarter of a year per year; since 2000 the record has risen at about half that pace (1.3 years per decade).",
            "Fries (1980) and Olshansky et al. (1990) argued about deaths that remain when premature death is removed, and about life expectancy at age 50 "
            "(not more than 35 more years); 85 is the corresponding value at birth. Japanese women passed 35 years at age 50 in 1996 (Oeppen & Vaupel 2002).",
        ],
        files=["data/record.json"],
    )


if __name__ == "__main__":
    main()
