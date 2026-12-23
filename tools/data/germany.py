"""The population balance of Germany in 2025, with the ages of everybody who enters or leaves.

    python3 -I tools/data/germany.py <raw dir> <output dir>

The totals are the official ones of the Federal Statistical Office (typed in below from the two pages named in SOURCE).
The ages come from Eurostat (tables demo_pjan, demo_magec, migr_imm8, migr_emi2), downloaded unless they are in <raw dir>/special/germany already:
population on 1 January 2025; deaths, arrivals and departures by completed age in 2024, the last year available, scaled to the totals of 2025.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

API = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/"
BALANCE = {"year": 2025, "start": 83_577_140, "births": 654_241, "deaths": 1_006_588, "arrivals": 1_479_944, "departures": 1_244_944, "end": 83_467_117}
SOURCE = {
    "births, deaths, population": "https://www.destatis.de/EN/Themes/Society-Environment/Population/Births/Tables/lrbev04.html",
    "arrivals, departures": "https://www.destatis.de/DE/Themen/Gesellschaft-Umwelt/Bevoelkerung/Wanderungen/Tabellen/wanderungen-zwischen-deutschland-und-dem-ausland-jahr-02.html",
}
AGES = ["Y_LT1"] + [f"Y{a}" for a in range(1, 100)]


def by_age(folder: Path, table: str, year: int) -> list[int]:
    f = folder / f"{table}.json"
    if not f.exists():
        subprocess.run(["curl", "-sSfL", "-m", "120", "-o", str(f), f"{API}{table}?format=JSON&geo=DE&sex=T&sinceTimePeriod=2024"], check=True)
    d = json.loads(f.read_text("utf8"))
    step, places = 1, {}
    for name, size in reversed(list(zip(d["id"], d["size"]))):
        places[name] = (step, d["dimension"][name]["category"]["index"])
        step *= size

    def value(**want):
        at = 0
        for name, (width, index) in places.items():
            at += width * (index[want[name]] if name in want else min(index.values()))
        return d["value"].get(str(at), 0)

    extra = {"agedef": "COMPLET"} if "agedef" in places else {}
    ages = [value(age=a, time=str(year), sex="T", **extra) for a in AGES]
    oldest = "Y_GE100" if "Y_GE100" in places["age"][1] else "Y_OPEN"
    ages.append(value(age=oldest, time=str(year), sex="T", **extra))
    total = value(age="TOTAL", time=str(year), sex="T", **extra)
    if abs(total - sum(ages)) > 0.002 * total:
        sys.exit(f"{table}: the ages add up to {sum(ages)}, not to {total}")
    return ages


def scale(values: list[int], total: int) -> list[int]:
    """whole numbers in proportion to `values` that add up to `total` exactly (largest remainders)"""
    exact = [v * total / sum(values) for v in values]
    whole = [int(x) for x in exact]
    for i in sorted(range(len(exact)), key=lambda i: whole[i] - exact[i])[: total - sum(whole)]:
        whole[i] += 1
    return whole


def main(raw: Path, out: Path) -> None:
    folder = raw / "special" / "germany"
    folder.mkdir(parents=True, exist_ok=True)
    b = BALANCE
    ages = {
        "start": by_age(folder, "demo_pjan", 2025),
        "deaths": scale(by_age(folder, "demo_magec", 2024), b["deaths"]),
        "arrivals": scale(by_age(folder, "migr_imm8", 2024), b["arrivals"]),
        "departures": scale(by_age(folder, "migr_emi2", 2024), b["departures"]),
    }
    if sum(ages["start"]) != b["start"]:
        sys.exit("the population by age does not add up to the official total")
    b["sum"] = b["start"] + b["births"] - b["deaths"] + b["arrivals"] - b["departures"]
    b["corrections"] = b["end"] - b["sum"]
    data = {"note": "Germany 2025. Each list has the ages 0, 1, ... 99, 100 and older. Deaths, arrivals and departures by age: pattern of 2024, scaled to the totals of 2025.", **b, "ages": ages}
    (out / "germany.json").write_text(json.dumps(data, separators=(",", ":")) + "\n", "utf8")
    about = {
        "id": "germany",
        "title": "Germany 2025: population, births, deaths, arrivals and departures, with ages",
        "publisher": "Statistisches Bundesamt (Destatis) for the totals, Eurostat for the ages",
        "url": SOURCE["births, deaths, population"],
        "licence": "Destatis: reproduction permitted with reference to the source; Eurostat: CC BY 4.0",
        "citation": "Destatis, tables on births, deaths and population growth and on migration between Germany and other countries; Eurostat, tables demo_pjan, demo_magec, migr_imm8 and migr_emi2.",
        "retrieved": "2026-12-23",
        "version": "population based on the census of 2022",
        "what_we_did": "Took the official totals of 2025. Spread the deaths, arrivals and departures over the ages in the proportions that Eurostat reports for 2024.",
        "caveats": [
            "The official migration figures count moves across the border, not persons: whoever comes twice counts twice.",
            "Eurostat counts only stays of twelve months or longer (2024: 1.08 million arrivals; official German figure for all moves: 1.69 million). The ages of people who come for a shorter time may differ.",
            "Start plus births minus deaths plus arrivals minus departures misses the official figure for the end of the year by 7,324 persons. These are corrections to the registers.",
        ],
        "files": ["data/germany.json"],
    }
    (out / "sources" / "germany.json").write_text(json.dumps(about, ensure_ascii=False, indent=1) + "\n", "utf8")
    print(f"germany.json: {b['sum']:,} expected, {b['end']:,} counted, {b['corrections']:,} corrections; largest groups: arrivals at {ages['arrivals'].index(max(ages['arrivals']))}, departures at {ages['departures'].index(max(ages['departures']))}, deaths at {ages['deaths'].index(max(ages['deaths']))}")


main(Path(sys.argv[1]), Path(sys.argv[2]))
