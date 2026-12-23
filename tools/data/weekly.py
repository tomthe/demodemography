"""data/weekly.json: deaths per ISO week, all causes, both sexes, 2010 to autumn 2026, about 30 European countries.

* Eurostat demo_r_mwk_ts.  Weeks run from Monday to Sunday; years with 53 weeks (2015, 2020, 2026) simply have one week more on
  the axis, so nothing has to be squeezed: week i begins on 4 January 2010 + 7 i days.
* United Kingdom: Eurostat stops in 2020.  The World Mortality Dataset (which adds up England and Wales, Scotland and
  Northern Ireland from the HMD Short-term Mortality Fluctuations) is used for all years 2015-2024; it is within 0.4 % of
  Eurostat in the median week of every common year.  Weeks are weeks of registration: bank holidays show up as dips followed by peaks.
* All series stop in the same week (LAST): later weeks are missing or visibly incomplete in most countries.
* Coverage: added up over a calendar year (weeks across New Year are split by days) the weeks equal the official annual number of deaths
  (Eurostat demo_gind) within 0.5 % in most countries and years.  Where they do not, all weeks of that year are multiplied
  by official / weekly sum ("scaled" in the file).  It matters for Sweden (2 to 4 % of deaths have no exact date and
  are missing from the weekly file, more in recent years) and Italy (more deaths than the annual figure before 2022, fewer after), where the uncorrected
  numbers would bias any comparison of 2022-25 with 2015-19.  In 2026 the factor of 2025 is kept if 2024 needed one in the same direction.
* Left out: Andorra, Liechtenstein (tiny), Albania and Georgia (end in 2021 and 2020), Armenia and Serbia (gaps).

    python3 tools/data/weekly.py <raw dir> <output dir>
"""
from __future__ import annotations

import datetime as dt
import gzip
import json
import re

import numpy as np
import pandas as pd

from special_common import args, enc_int, write_json, write_source

FIRST = dt.date(2010, 1, 4)  # Monday of 2010-W01
LAST = (2026, 39)
EURO = {"AT": "AUT", "BE": "BEL", "BG": "BGR", "CH": "CHE", "CY": "CYP", "CZ": "CZE", "DE": "DEU", "DK": "DNK", "EE": "EST", "EL": "GRC", "ES": "ESP",
        "FI": "FIN", "FR": "FRA", "HR": "HRV", "HU": "HUN", "IE": "IRL", "IS": "ISL", "IT": "ITA", "LT": "LTU", "LU": "LUX", "LV": "LVA", "ME": "MNE",
        "MT": "MLT", "NL": "NLD", "NO": "NOR", "PL": "POL", "PT": "PRT", "RO": "ROU", "SE": "SWE", "SI": "SVN", "SK": "SVK", "UK": "GBR"}
STOP = {"IE": (2025, 52),  # 5 % of the deaths of 2025 are missing in the weekly file: 2026 cannot be trusted
        "UK": (2024, 51)}  # Christmas week 2024 is a registration dip whose catch-up lies beyond the end of the file
TOLERANCE = 0.005


def monday(year, week):
    return dt.date.fromisocalendar(year, week, 1)


def eurostat_weeks(path) -> pd.DataFrame:
    lines = gzip.open(path, "rt", encoding="utf-8").read().split("\n")
    head = [x.strip() for x in lines[0].split("\t")][1:]
    rows = {}
    for ln in lines[1:]:
        p = ln.split("\t")
        k = p[0].split(",")
        if len(k) == 4 and k[1] == "T":
            rows[k[3]] = [np.nan if x.strip().startswith(":") else float(re.match(r"\s*(\d+)", x).group(1)) for x in p[1:]]
    return pd.DataFrame(rows, index=[monday(int(w[:4]), int(w[6:])) for w in head])


def eurostat_annual(path):
    j = json.loads(path.read_text())
    ids, size = j["id"], j["size"]
    cats = [[k for k, _ in sorted(j["dimension"][i]["category"]["index"].items(), key=lambda t: t[1])] for i in ids]
    out: dict[tuple, float] = {}
    for k, v in j["value"].items():
        r = {i: cats[a][x] for a, (i, x) in enumerate(zip(ids, np.unravel_index(int(k), size)))}
        out[(r["indic_de"], r["geo"], int(r["time"]))] = v
    return out, j["updated"][:10]


def days_in(monday_, year):
    return sum((monday_ + dt.timedelta(days=k)).year == year for k in range(7))


def calendar_sum(s: pd.Series, year):
    n = np.array([days_in(m, year) for m in s.index])
    v = s.values[n > 0]
    return np.nan if np.isnan(v).any() or n.sum() < 365 else float((s.values * n / 7)[n > 0].sum())


def main():
    raw, out = args()
    w = raw / "special" / "weekly"
    D = eurostat_weeks(w / "demo_r_mwk_ts.tsv.gz")
    A, updated = eurostat_annual(w / "demo_gind.json")
    m = pd.read_csv(w / "world_mortality.csv")
    m = m[(m.iso3c == "GBR") & (m.time_unit == "weekly")]
    uk = pd.Series(m.deaths.values, index=[monday(int(y), int(t)) for y, t in zip(m.year, m.time)])
    common = (uk / D.UK).dropna()
    med = common.groupby([x.isocalendar()[0] for x in common.index]).median()
    assert med.between(0.996, 1.004).all(), med
    D["UK"] = uk.reindex(D.index)

    last = monday(*LAST)
    axis = [FIRST + dt.timedelta(days=7 * i) for i in range((last - FIRST).days // 7 + 1)]
    D = D.reindex(axis)
    countries, scaled = [], {}
    for g, iso in sorted(EURO.items(), key=lambda t: t[1]):
        s = D[g].copy()
        if g in STOP:
            s[[d > monday(*STOP[g]) for d in s.index]] = np.nan
        ok = np.where(s.notna())[0]
        i0, i1 = ok[0], ok[-1]
        assert s.iloc[i0:i1 + 1].notna().all(), f"gap in {g}"
        # scale to the official annual totals where the weekly file is off by more than the tolerance
        f = {}
        for y in range(2010, 2026):
            t, a = calendar_sum(D[g], y), A.get(("DEATH", g, y))
            if a and t == t and abs(t / a - 1) > TOLERANCE:
                f[y] = a / t
        if 2025 in f and 2024 in f and (f[2025] - 1) * (f[2024] - 1) > 0:
            f[2026] = f[2025]
        if f:
            n = {y: np.array([days_in(d, y) for d in s.index]) / 7 for y in f}
            k = 1 + sum(n[y] * (f[y] - 1) for y in f)
            s = s * k
            scaled[iso] = {str(y): round(v, 4) for y, v in f.items()}
        v = np.round(s.values[i0:i1 + 1]).astype(int)
        # nothing at the end may look like a half-reported week
        assert v[-1] > 0.75 * np.median(v[-9:-1]), (g, v[-9:])
        pop = [A.get(("AVG", g, y)) for y in range(2010, 2026)] + [A.get(("JAN", g, 2026))]
        assert all(pop), (g, pop)
        countries.append({"id": iso, "first": int(i0), "last": int(i1), "deaths": enc_int(v), "pop": [int(p) for p in pop]})
    starts = [int((monday(y, 1) - FIRST).days // 7) for y in range(2010, 2027)]
    obj = {
        "note": "Deaths per ISO week, all causes. Week i of the axis begins on Monday 2010-01-04 + 7*i days. A country's deaths[k] belongs to week first+k. "
                "pop = average population of the year 2010-2025 (Eurostat); the last value is the population on 1 January 2026.",
        "start": FIRST.isoformat(),
        "weeks": len(axis),
        "lastWeek": f"{LAST[0]}-W{LAST[1]:02d}",
        "years": list(range(2010, 2027)),
        "yearStart": starts,
        "longYears": [2015, 2020, 2026],
        "scaled": scaled,
        "countries": countries,
    }
    write_json(out / "weekly.json", obj)
    print(f"  {len(countries)} countries, {len(axis)} weeks; scaled years: " + "; ".join(f"{c} {len(v)}" for c, v in scaled.items()))
    for c in countries:
        if c["first"] > 0 or c["last"] < len(axis) - 1:
            a, b = axis[c["first"]].isocalendar(), axis[c["last"]].isocalendar()
            print(f"    {c['id']}: {a[0]}-W{a[1]:02d} to {b[0]}-W{b[1]:02d}")
    write_source(
        out, "weekly",
        title="Weekly deaths in Europe, 2010-2026",
        publisher="Eurostat; United Kingdom: World Mortality Dataset (A. Karlinsky, D. Kobak) from the Human Mortality Database, Short-term Mortality Fluctuations",
        url="https://ec.europa.eu/eurostat/databrowser/view/demo_r_mwk_ts/default/table",
        licence="CC BY 4.0 (Eurostat); MIT (World Mortality Dataset); CC BY 4.0 (HMD STMF)",
        citation=[
            f"Eurostat: Deaths by week and sex (demo_r_mwk_ts), updated 2026-12-16; Population change - demographic balance (demo_gind), updated {updated}.",
            "Karlinsky, A. & Kobak, D. (2021). Tracking excess mortality across countries during the COVID-19 pandemic with the World Mortality Dataset. "
            "eLife 10:e69336. https://doi.org/10.7554/eLife.69336",
        ],
        version="downloaded 2026-12-23",
        what_we_did=__doc__.split("    python3")[0].strip(),
        caveats=[
            "The most recent year is provisional and revised upwards as late registrations arrive.",
            "France includes the overseas departments; Cyprus is the government-controlled area.",
            "Ireland ends in 2025 and the United Kingdom in 2024. Cyprus, Greece, Romania and the United Kingdom start in 2015, Ireland in 2014, France in 2013, Italy and Malta in 2011.",
            "Small countries (Iceland, Malta, Luxembourg, Cyprus, Montenegro) jump from week to week by chance alone.",
            "Germany's population of 2010 is still the old estimate that the census of 2011 corrected by about 1.5 million.",
            "Responsibility for the processing lies with the authors of this page, not with Eurostat.",
        ],
        files=["data/weekly.json"],
    )


if __name__ == "__main__":
    main()
