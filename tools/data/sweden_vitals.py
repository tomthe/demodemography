"""data/sweden-vitals.json: births, deaths, population and crude rates of Sweden for every year since 1750.

Statistics Sweden, table "Population and population changes in Sweden"; the parishes have reported to a national office (Tabellverket)
since 1749.  Crude rates per 1,000 are computed here on the mean of the populations on 31 December before and at the end of the year.

    python3 tools/data/sweden_vitals.py <raw dir> <output dir>
"""
from __future__ import annotations

import json

import numpy as np

from special_common import args, write_json, write_source

CODES = {"pop": "000000LV", "births": "0000001H", "deaths": "0000001F", "imm": "000000LX", "emi": "0000001G", "marriages": "000000LW"}


def main():
    raw, out = args()
    j = json.loads((raw / "special" / "scb" / "BefUtvKon1749.json").read_text())
    v = np.array([np.nan if x is None else x for x in j["value"]], float).reshape(j["size"])
    sex = j["dimension"]["Kon"]["category"]["index"]["1+2"]
    col = j["dimension"]["ContentsCode"]["category"]["index"]
    T = [int(t) for t in j["dimension"]["Tid"]["category"]["index"]]
    assert T == list(range(1749, T[-1] + 1))
    S = {k: v[sex, col[c]] for k, c in CODES.items()}
    mean = (S["pop"][1:] + S["pop"][:-1]) / 2
    cbr, cdr = S["births"][1:] / mean * 1000, S["deaths"][1:] / mean * 1000
    ints = lambda a: [None if np.isnan(x) else int(x) for x in a[1:]]
    obj = {
        "note": "Sweden, every year: population on 31 December, live births, deaths, immigrants, emigrants, marriages (Statistics Sweden); "
                "cbr and cdr = births and deaths per 1,000 of the mean population of the year. null = no data.",
        "years": [T[1], T[-1]],
        **{k: ints(a) for k, a in S.items()},
        "cbr": [round(float(x), 2) for x in cbr],
        "cdr": [round(float(x), 2) for x in cdr],
    }
    write_json(out / "sweden-vitals.json", obj)
    y0 = T[1]
    print("  CDR 1773 %.1f, 1809 %.1f, 1918 %.1f; CBR 1860 %.1f; migration from %d" % (
        cdr[1773 - y0], cdr[1809 - y0], cdr[1918 - y0], cbr[1860 - y0], y0 + next(i for i, x in enumerate(obj["emi"]) if x is not None)))
    neg = [y0 + i for i in range(len(cbr)) if cdr[i] > cbr[i]]
    print("  years with more deaths than births:", neg)
    write_source(
        out, "sweden-vitals",
        title="Sweden: population, births, deaths and migration every year, 1750-2025",
        publisher="Statistics Sweden (Statistiska centralbyrån, SCB)",
        url="https://www.statistikdatabasen.scb.se/pxweb/en/ssd/START__BE__BE0101__BE0101G/BefUtvKon1749/",
        licence="CC0 (SCB open data)",
        citation="Source: Statistics Sweden, Population and population changes in Sweden by sex, 1749-2025.",
        version=f"table BefUtvKon1749, updated {j['updated'][:10]}",
        what_we_did="Read the totals for both sexes from the SCB statistical database and computed crude birth and death rates on the mean of two year-end populations.",
        caveats=[
            "Total deaths of 1757-1762, 1788-1790 and 1806-1809 were revised by SCB after publication: 1809 has 96,532 deaths here and 93,532 in the Human Mortality Database, "
            "which needs the breakdown by age (data/sweden.json).",
            "Emigration in the 19th century is understated in the official figures (SCB, after Sundbärg).",
            "From 2025 SCB adds a small random noise to all counts to protect individuals.",
            "Finland belonged to Sweden until 1809 but is not included.",
        ],
        files=["data/sweden-vitals.json"],
    )


if __name__ == "__main__":
    main()
