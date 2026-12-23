"""data/heaping.json: the population of eight censuses by single year of age, and Whipple's index of age heaping.

United Nations Statistics Division, Demographic Statistics Database (the data of the UN Demographic Yearbook), table 22 "Population by age, sex
and urban/rural residence", as shown on UNdata: complete census counts, both sexes, whole country, exactly as sent in by the statistical offices.
Whipple's index = people aged 23-62 who report an age ending in 0 or 5, divided by one fifth of all people aged 23-62, times 100.
100 = no preference, 500 = everybody reports a round age.  The two digits are also given on their own (one tenth instead of one fifth).
Finland (2010) and Sweden (2011) took these censuses from their population registers: nobody was asked.  In the other countries people were asked.

    python3 tools/data/heaping.py <raw dir> <output dir>
"""
from __future__ import annotations

import html
import re

from special_common import args, write_json, write_source

CENSUSES = [  # UN country code, ISO3, name, census year, "source year" of the table (Sweden and Finland also list annual estimates),
    # and the index as published by the UN (Demographic Yearbook 2023, table 3a), used as a check of our own calculation
    (356, "IND", "India", 1991, "1996", 290.3),
    (356, "IND", "India", 2001, "2007", 230.0),
    (356, "IND", "India", 2011, "2014", 171.0),
    (50, "BGD", "Bangladesh", 2001, "2009", 299.5),
    (231, "ETH", "Ethiopia", 2007, "2009", 252.1),
    (72, "BWA", "Botswana", 2011, "2015", 100.8),
    (246, "FIN", "Finland", 2010, "2011", 100.1),
    (752, "SWE", "Sweden", 2011, "2014", 99.7),
]
REGISTER = {("FIN", 2010), ("SWE", 2011)}  # compiled from population registers without any questionnaire: dates of birth, not answers


def table(folder, code, year):
    """Rows of the UNdata table view: country, year, area, sex, age, record type, reliability, source year, value, footnotes."""
    rows = []
    for f in sorted(folder.glob(f"c{code}_{year}_*.html")):
        for r in re.findall(r"(?is)<tr[^>]*>(.*?)</tr>", f.read_text(encoding="utf-8", errors="replace")):
            c = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", x))).strip() for x in re.findall(r"(?is)<td[^>]*>(.*?)</td>", r)]
            if len(c) >= 9 and c[1] == str(year):
                rows.append(c)
    return rows


def whipple(a, digits=(0, 5)):
    r = range(23, 63)
    return 100 * sum(a[x] for x in r if x % 10 in digits) * (10 / len(digits)) / sum(a[x] for x in r)


def main():
    raw, out = args()
    res = []
    for code, iso, name, year, src, published in CENSUSES:
        rows = [r for r in table(raw / "special" / "heaping" / "undata", code, year) if r[5].startswith("Census") and r[7] == src]
        assert rows and all(r[2] == "Total" and r[3] == "Both Sexes" for r in rows)
        val = {r[4]: int(r[8].replace(",", "")) for r in rows}
        assert len(val) == len(rows), "an age occurs twice"
        single = {int(k): v for k, v in val.items() if re.fullmatch(r"\d{1,3}", k)}
        top = max(single)
        assert sorted(single) == list(range(top + 1))
        rest = val.get(f"{top + 1} +")
        total = val.get("Total")
        known = sum(single.values()) + (rest or 0)
        unknown = val.get("Unknown")
        # the pieces must add up to the published total (India 2001 has no total and no open interval in this table)
        if total is not None:
            assert known + (unknown or 0) == total, (name, year, known, unknown, total)
        # single ages must add up to the five-year groups of the same table
        for k, v in val.items():
            g = re.fullmatch(r"(\d+) - (\d+)", k)
            if g and int(g[2]) <= top and int(g[1]) > 0:
                assert sum(single[x] for x in range(int(g[1]), int(g[2]) + 1)) == v, (name, year, k)
        a = [single[x] for x in range(top + 1)]
        assert round(whipple(a), 1) == published, (name, year, whipple(a), published)
        res.append({"id": iso, "name": name, "year": year, "n": a, "open": rest, "unknown": unknown, "total": total,
                    "register": int((iso, year) in REGISTER),
                    "whipple": round(whipple(a), 1), "w0": round(whipple(a, (0,)), 1), "w5": round(whipple(a, (5,)), 1)})
        print(f"  {name} {year}: ages 0-{top}, Whipple {whipple(a):.1f} (0: {whipple(a, (0,)):.1f}, 5: {whipple(a, (5,)):.1f}), total {total}")
    write_json(out / "heaping.json", {
        "note": "Census population by single year of age, both sexes; n[0] = age 0. register = 1: taken from population registers (dates of birth), nobody was asked; 0: people were asked. open = people in the open interval after the last single age, "
                "unknown = age not stated, null = not given. whipple = Whipple's index for ages 23-62 (100 = no heaping, 500 = only ages ending in 0 or 5); w0, w5 = each digit alone.",
        "censuses": res,
    })
    write_source(
        out, "heaping",
        title="Ages in eight censuses and Whipple's index",
        publisher="United Nations Statistics Division, Demographic Statistics Database (UN Demographic Yearbook); the national censuses of India, Bangladesh, Ethiopia, Botswana, Finland and Sweden",
        url="https://data.un.org/Data.aspx?d=POP&f=tableCode%3a22",
        licence="UNdata terms of use: free to copy, duplicate and redistribute provided that UNdata is cited",
        citation="United Nations Statistics Division, Demographic Statistics Database, Population by age, sex and urban/rural residence. UNdata, http://data.un.org, accessed 23 December 2026.",
        version="UNdata, last update 2026-08-10; check values: https://unstats.un.org/unsd/demographic-social/products/dyb/documents/dyb2023/table03a.pdf",
        what_we_did=__doc__.split("    python3")[0].strip(),
        caveats=[
            "Quality scale of the UN Demographic Yearbook: below 105 highly accurate, 105-109.9 fairly accurate, 110-124.9 approximate, 125-174.9 rough, 175 and more very rough.",
            "All eight values agree with the index published by the UN (Demographic Yearbook 2023, table 3a).",
            "India 2001 and Bangladesh 2001 give single years only to age 79 in this table.",
            "India includes data for the Indian-held part of Jammu and Kashmir, the final status of which has not yet been determined (UN footnote). India 2011: 4,489,802 people did not state their age.",
            "The censuses of Finland 2010 and Sweden 2011 were compiled entirely from registers (Eurostat, metadata of the 2011 census round), so their smooth curves show dates of birth, not good answers. Botswana 2011 shows that asking can work as well, although its 100.8 is a little flattering: ages ending in 0 are somewhat too rare (89) and ages ending in 5 somewhat too frequent (113), and the two cancel in the index; part of this is only the slope of a young population.",
            "The index mixes digit preference with real ups and downs of births; in Sweden and Finland it moves by one or two points for that reason alone.",
        ],
        files=["data/heaping.json"],
    )


if __name__ == "__main__":
    main()
