"""data/cohort-fertility.json: births per woman counted two ways, by calendar year and by generation.

Human Fertility Database (release of July 2026), for each country:
* period: tfr  = total fertility rate of the calendar year,
          adj  = tempo-adjusted total fertility rate after Bongaarts & Feeney (1998), computed by the HFD for each birth order from the
                 yearly change in the mean age at birth; it needs births by order, so it starts later or is missing,
          mab  = mean age at birth (period rates);
* cohort: ccf  = completed cohort fertility, children born to the average woman of a birth cohort by the end of childbearing,
          mab  = her mean age at birth.  To draw both in one picture, put a cohort at year of birth + mab.
Nothing is smoothed or extrapolated; a cohort appears only once it has completed childbearing in the HFD.

    python3 tools/data/cohort_fertility.py <raw dir> <output dir>
"""
from __future__ import annotations

import pandas as pd

from special_common import args, write_json, write_source

# HFD population -> id and name used on the page
PICK = [("Sweden", "SWE", "Sweden"), ("Denmark", "DNK", "Denmark"), ("Finland", "FIN", "Finland"), ("France", "FRA", "France"),
        ("England and Wales", "GBRTENW", "England and Wales"), ("Netherlands", "NLD", "Netherlands"),
        ("West Germany", "DEUTW", "Western Germany"), ("East Germany", "DEUTE", "Eastern Germany"),
        ("Czechia", "CZE", "Czechia"), ("Hungary", "HUN", "Hungary"), ("Italy", "ITA", "Italy"), ("Spain", "ESP", "Spain"),
        ("United States", "USA", "United States"), ("Japan", "JPN", "Japan")]


def main():
    raw, out = args()
    f = raw / "special" / "hfd"
    C = pd.read_parquet(f / "cohort.parquet").reset_index()
    P = pd.read_parquet(f / "period.parquet").reset_index()
    C, P = (t[t.birth_order.astype(str) == "total"] for t in (C, P))
    res = []
    for hfd, code, name in PICK:
        p = P[(P.country == hfd) & P.tfr.notna()].set_index("year").sort_index()
        c = C[(C.country == hfd) & C.ccf.notna()].set_index("cohort").sort_index()
        for t in (p, c):  # unbroken years
            assert list(t.index) == list(range(int(t.index[0]), int(t.index[-1]) + 1)), hfd
        r = lambda s, n: [None if pd.isna(x) else round(float(x), n) for x in s]
        e = {"id": code, "name": name,
             "period": {"from": int(p.index[0]), "tfr": r(p.tfr, 3), "adj": r(p.adjtfr, 3), "mab": r(p.mab, 2)},
             "cohort": {"from": int(c.index[0]), "ccf": r(c.ccf, 3), "mab": r(c.cmab, 2)}}
        if not any(x is not None for x in e["period"]["adj"]):
            e["period"]["adj"] = None
        res.append(e)
        k = p.tfr.astype(float)
        adj = p.adjtfr.astype(float).dropna()
        print(f"  {name:18} TFR {p.index[0]}-{p.index[-1]} min {k.min():.2f} in {k.idxmin()}; adj {str(adj.index[0]) + '-' + str(adj.index[-1]) if len(adj) else 'none':9}; "
              f"cohorts {c.index[0]}-{c.index[-1]} last {float(c.ccf.iloc[-1]):.2f}")
    write_json(out / "cohort-fertility.json", {
        "note": "Children per woman by calendar year (period.tfr; period.adj = tempo-adjusted after Bongaarts & Feeney) and by generation (cohort.ccf, women born in "
                "from, from+1, ...). mab = mean age at birth. Draw a cohort at year of birth + mab. Human Fertility Database.",
        "countries": res,
    })
    write_source(
        out, "cohort-fertility",
        title="Period and completed cohort fertility",
        publisher="Human Fertility Database (Max Planck Institute for Demographic Research and Vienna Institute of Demography)",
        url="https://www.humanfertility.org",
        licence="CC BY 4.0",
        citation=[
            "Human Fertility Database. Max Planck Institute for Demographic Research (Germany) and Vienna Institute of Demography (Austria). "
            "Available at www.humanfertility.org.",
            "Bongaarts, J. & Feeney, G. (1998). On the quantum and tempo of fertility. Population and Development Review 24(2), 271-291. https://doi.org/10.2307/2807974",
        ],
        version="HFD release of 2026-07-02, copy in the Our World in Data catalogue (garden/hmd/2026-10-22/hfd)",
        what_we_did=__doc__.split("    python3")[0].strip(),
        caveats=[
            "The tempo-adjusted rate is noisy from year to year and is itself an indicator for one calendar year, not a forecast of completed fertility.",
            "Western and Eastern Germany end in 2017 in the HFD. France has no tempo-adjusted rate because births by order are missing.",
            "South Korea has no completed cohorts in the HFD yet (series starts in 2000).",
        ],
        files=["data/cohort-fertility.json"],
    )


if __name__ == "__main__":
    main()
