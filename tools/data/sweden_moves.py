"""Moves inside Sweden in 2024: rates by single year of age, and flows between the 21 counties.

    python3 tools/data/sweden_moves.py <raw dir> <output dir>

Asks the open statistical database of Statistics Sweden (SCB) for four small tables, unless they are in <raw dir>/special/moves already.
Rate = moves of people who reach age x during the year / mean of those aged x - 1 at its start and those aged x at its end.
"""
from __future__ import annotations

import itertools
import json
import subprocess
import sys
from pathlib import Path

API = "https://api.scb.se/OV0104/v1/doris/en/ssd/BE/BE0101/"
YEAR = 2024
BETWEEN = ["MKommuniL", "ÖLandG"]                                    # to another municipality of the county, to another county
WITHIN = ["InomFast", "MFastiDist", "MDistiKommun"]                    # inside a municipality
# position = mean of the county's towns in Natural Earth, weighted by size (longitude, latitude)
COUNTIES = {
    "01": ("Stockholm", 18.07, 59.32), "03": ("Uppsala", 17.64, 59.86), "04": ("Södermanland", 17.0, 58.75), "05": ("Östergötland", 15.89, 58.5),
    "06": ("Jönköping", 14.17, 57.77), "07": ("Kronoberg", 14.82, 56.88), "08": ("Kalmar", 16.37, 56.67), "09": ("Gotland", 18.3, 57.63),
    "10": ("Blekinge", 15.59, 56.16), "12": ("Skåne", 13.04, 55.74), "13": ("Halland", 12.86, 56.67), "14": ("Västra Götaland", 12.14, 57.79),
    "17": ("Värmland", 13.5, 59.37), "18": ("Örebro", 15.22, 59.28), "19": ("Västmanland", 16.56, 59.61), "20": ("Dalarna", 15.53, 60.55),
    "21": ("Gävleborg", 17.04, 60.78), "22": ("Västernorrland", 17.73, 62.65), "23": ("Jämtland", 14.65, 63.18), "24": ("Västerbotten", 20.44, 64.1),
    "25": ("Norrbotten", 21.63, 66.21),
}


def table(folder: Path, name: str, path: str, **want) -> dict:
    """{(category, ...): value} of one table; categories in the order of `want`"""
    f = folder / f"{name}.json"
    if not f.exists():
        query = [{"code": k, "selection": {"filter": "item", "values": v}} for k, v in want.items()]
        body = json.dumps({"query": query, "response": {"format": "json-stat2"}})
        subprocess.run(["curl", "-sSfL", "-m", "120", "-X", "POST", "-H", "Content-Type: application/json", "-d", body, "-o", str(f), API + path], check=True)
    d = json.loads(f.read_text("utf8"))
    cats = [sorted(d["dimension"][i]["category"]["index"].items(), key=lambda x: x[1]) for i in d["id"]]
    order = [d["id"].index(k) for k in want]
    return {tuple(c[i][0] for i in order): v or 0 for c, v in zip(itertools.product(*cats), d["value"])}


def main(raw: Path, out: Path) -> None:
    folder = raw / "special" / "moves"
    folder.mkdir(parents=True, exist_ok=True)
    codes = list(COUNTIES)
    moves = table(folder, "moves", "BE0101J/FlyttningarInrk", Typflyttning=BETWEEN + WITHIN, Alder=[str(a) for a in range(100)], Kon=["1", "2"], Tid=[str(YEAR)])
    people = table(folder, "people", "BE0101A/BefolkningR1860N", Alder=[str(a) for a in range(100)], Kon=["1", "2"], Tid=[str(YEAR - 1), str(YEAR)])
    flows = table(folder, "flows", "BE0101J/InOmflytt", UtflyttningsL=codes, InflyttningsL=codes, Tid=[str(YEAR)])
    size = table(folder, "size", "BE0101A/BefolkningNy", Region=codes, Tid=[str(YEAR - 1)], ContentsCode=["BE0101N1"])

    def profile(kinds, sexes):
        rate, total = [], 0
        for x in range(100):
            n = sum(moves[k, str(x), s, str(YEAR)] for k in kinds for s in sexes)
            before = sum(people[str(x - 1), s, str(YEAR - 1)] for s in sexes) if x else 0
            rate.append(round(1000 * n / ((before + sum(people[str(x), s, str(YEAR)] for s in sexes)) / 2), 1))
            total += n
        return rate, total

    def group(kinds):
        r = {k: profile(kinds, s) for k, s in (("both", "12"), ("men", "1"), ("women", "2"))}
        return {**{k: v[0] for k, v in r.items()}, "moves": {k: v[1] for k, v in r.items()}}

    data = {
        "note": "Moves per 1,000 people by age reached during the year (at age 0 only half a year is lived), and people who moved from one county (row) to another (column).",
        "year": YEAR,
        "between": group(BETWEEN),
        "all": group(BETWEEN + WITHIN),
        "counties": [{"code": c, "name": n, "lon": x, "lat": y, "pop": size[c, str(YEAR - 1), "BE0101N1"]} for c, (n, x, y) in COUNTIES.items()],
        "flows": [[0 if a == b else flows[a, b, str(YEAR)] for b in codes] for a in codes],
    }
    (out / "sweden-moves.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf8")
    source = {
        "id": "sweden-moves",
        "title": "Moves inside Sweden by age, and between counties, 2024",
        "publisher": "Own calculation from open data of Statistics Sweden (Statistiska centralbyrån, SCB)",
        "url": "https://www.statistikdatabasen.scb.se/",
        "licence": "CC0 (SCB open data)",
        "citation": "Tables FlyttningarInrk, BefolkningR1860N, InOmflytt and BefolkningNy.",
        "retrieved": "2026-12-23",
        "version": "year 2024",
        "what_we_did": "Divided the moves of people who reach a certain age during the year by the mean of the number one year younger at its start and of that age at its end. A county is placed at the mean position of its towns in Natural Earth, weighted by size.",
        "caveats": ["Registers miss moves that nobody reports.", "At age 0 the rate is distorted, because children live only part of the year.", "SCB asks not to be named as the author of processed figures."],
        "files": ["data/sweden-moves.json"],
    }
    (out / "sources" / "sweden-moves.json").write_text(json.dumps(source, ensure_ascii=False, indent=1) + "\n", "utf8")
    print("moves between municipalities", data["between"]["moves"], "| between counties", sum(map(sum, data["flows"])))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
