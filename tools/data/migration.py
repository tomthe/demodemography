"""data/migration.json: who lives where (UN migrant stocks) and how badly two countries can disagree about the same movers.

1. Stocks.  UN DESA, International Migrant Stock 2024, table by sex, destination and origin.  A migrant is somebody living
   in a country other than the one of birth (or, where only that is recorded, of citizenship); the UN adds refugees where they
   are not counted already.  "pairs" holds every origin-destination pair of real countries with at least 1,000 people in 2024 or in 1990.
2. A place for every country on the globe.  Not the middle of the map but the middle of the people: the city (Natural Earth
   populated places) with the smallest population-weighted distance to all other cities of the country, which keeps the
   point on land and among people (Canada: near Toronto, not in the tundra).
3. Mirror statistics.  Eurostat: the same yearly flow as reported by the country people left (migr_emi3nxt, emigration by
   country of next residence) and by the country they came to (migr_imm5prv, immigration by country of previous residence).

    python3 tools/data/migration.py <raw dir> <output dir>
"""
from __future__ import annotations

import json

import numpy as np
import openpyxl
import pandas as pd

from special_common import WPP_CITATION, args, cache, wpp_indicators, write_json, write_source

YEARS = [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2024]
MIN = 1000
UN_CITATION = "United Nations Department of Economic and Social Affairs, Population Division (2024). International Migrant Stock 2024."

# Flows shown one by one: classic disagreements and, for contrast, the Nordic registers, which tell each other about every move.
MIRROR = [("POL", "DEU"), ("DEU", "POL"), ("BGR", "DEU"), ("DEU", "BGR"), ("SVK", "AUT"), ("SVK", "DEU"), ("HRV", "DEU"), ("MKD", "DEU"),
          ("ITA", "ESP"), ("ESP", "ITA"), ("ESP", "FRA"), ("DEU", "AUT"), ("DEU", "CHE"),
          ("SWE", "NOR"), ("NOR", "SWE"), ("SWE", "DNK"), ("DNK", "SWE"), ("FIN", "SWE"), ("SWE", "FIN")]
MIRROR_YEAR = 2023  # all pairs reported by both sides in one year
EU2ISO = {"EL": "GRC", "UK": "GBR", "XK": "XKX"}


def stocks(raw) -> pd.DataFrame:
    f = cache(raw) / "ims2024_pairs.pkl"
    if f.exists():
        return pd.read_pickle(f)
    wb = openpyxl.load_workbook(raw / "special" / "migration" / "undesa_pd_2024_ims_stock_by_sex_destination_and_origin.xlsx",
                                read_only=True, data_only=True)
    rows = [r[:15] for r in wb["Table 1"].iter_rows(min_row=12, values_only=True)]
    d = pd.DataFrame(rows, columns=["i", "dest", "note", "type", "d", "origin", "o"] + YEARS)
    d.to_pickle(f)
    return d


def centres(raw, wanted: set[str]) -> dict[str, tuple[float, float, str]]:
    """ISO3 -> (lon, lat, place)."""
    land = raw / "special" / "land"
    P = pd.DataFrame([f["properties"] for f in json.loads((land / "ne_10m_populated_places_simple.geojson").read_text())["features"]])
    P = P[["name", "adm0_a3", "longitude", "latitude", "pop_max"]].copy()
    P["iso"] = P.adm0_a3.replace({"PSX": "PSE", "KOS": "XKX", "SOL": "SOM", "CYN": "CYP", "SAH": "ESH", "SDS": "SSD"})

    def move(src, dst, x0, x1, y0, y1):
        P.loc[(P.iso == src) & P.longitude.between(x0, x1) & P.latitude.between(y0, y1), "iso"] = dst

    move("RUS", "UKR", 32.4, 36.7, 44.3, 46.2)  # Crimea, as in the UN statistics
    move("MAR", "ESH", -18, -8.7, 20, 27.66)
    for dst, box in {"GUF": (-55, -51, 1, 7), "GLP": (-62.5, -60.9, 15.7, 16.7), "MTQ": (-61.4, -60.7, 14.2, 15), "REU": (55, 56, -21.6, -20.7),
                     "MYT": (44.9, 45.5, -13.2, -12.5)}.items():
        move("FRA", dst, *box)
    P = P[P.pop_max > 0]
    out = {}
    for iso, g in P.groupby("iso"):
        if iso not in wanted:
            continue
        lo, la, w = np.radians(g.longitude.values), np.radians(g.latitude.values), g.pop_max.values.astype(float)
        v = np.c_[np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)]
        k = int((np.arccos(np.clip(v @ v.T, -1, 1)) @ w).argmin())
        out[iso] = (round(float(g.longitude.values[k]), 1), round(float(g.latitude.values[k]), 1), g.name.values[k] if hasattr(g.name, "values") else g["name"].values[k])
    # specks without a city in the file: Natural Earth's own point or label position
    for f in json.loads((land / "ne_50m_admin_0_tiny_countries.geojson").read_text())["features"]:
        c, (x, y) = f["properties"]["ISO_A3_EH"], f["geometry"]["coordinates"][:2]
        if c in wanted and c not in out:
            out[c] = (round(x, 1), round(y, 1), f["properties"]["NAME"])
    for f in json.loads((land / "ne_50m_admin_0_countries.geojson").read_text())["features"]:
        p = f["properties"]
        if p["ISO_A3_EH"] in wanted and p["ISO_A3_EH"] not in out:
            out[p["ISO_A3_EH"]] = (round(p["LABEL_X"], 1), round(p["LABEL_Y"], 1), p["NAME"])
    return out


def jsonstat(path):
    j = json.loads(path.read_text())
    ids, size = j["id"], j["size"]
    cats = [[k for k, _ in sorted(j["dimension"][i]["category"]["index"].items(), key=lambda t: t[1])] for i in ids]
    st = j.get("status", {})
    rows = []
    for k, v in j["value"].items():
        ix = np.unravel_index(int(k), size)
        r = {i: cats[a][ix[a]] for a, i in enumerate(ids)}
        rows.append((r["geo"], r["partner"], int(r["time"]), v, st.get(k, "")))
    return pd.DataFrame(rows, columns=["geo", "partner", "year", "v", "flag"]), j["updated"]


def flows(raw, iso2):
    m = raw / "special" / "migration"
    im, up1 = zip(*(jsonstat(m / f) for f in ("imm5prv_old.json", "imm5prv.json")))
    em, up2 = zip(*(jsonstat(m / f) for f in ("emi3nxt_old.json", "emi3nxt.json")))
    im, em = (pd.concat(x).drop_duplicates(["geo", "partner", "year"]) for x in (im, em))
    code = {**iso2, **EU2ISO}
    for t in (im, em):
        t["geo"], t["partner"] = t.geo.map(code), t.partner.map(code)
    im = im.dropna(subset=["geo", "partner"]).set_index(["partner", "geo", "year"])
    em = em.dropna(subset=["geo", "partner"]).set_index(["geo", "partner", "year"])
    return im.v, em.v, max(up1 + up2)[:10]


def main():
    raw, out = args()
    ind = wpp_indicators(raw)
    pop = ind[(ind.Time == 2024) & (ind.ISO3_code != "")].drop_duplicates("ISO3_code").set_index("ISO3_code").TPopulation1July * 1000
    loc = ind[ind.ISO3_code != ""].drop_duplicates("LocID").set_index("LocID").ISO3_code.to_dict()
    world = ind[ind.LocID == 900].set_index("Time").TPopulation1July * 1000

    d = stocks(raw)
    d["D"], d["O"] = d.d.map(loc), d.o.map(loc)
    P = d[d.D.notna() & d.O.notna()]
    tin = d[d.D.notna() & (d.o == 900)].set_index("D")
    tout = d[(d.d == 900) & d.O.notna()].set_index("O")
    W = d[(d.d == 900) & (d.o == 900)].iloc[0]
    ids = sorted(set(tin.index) | set(tout.index))
    C = centres(raw, set(ids))
    miss = [i for i in ids if i not in C]
    assert not miss, f"no position for {miss}"
    ix = {c: k for k, c in enumerate(ids)}
    typ = {c: "".join(tin.at[c, "type"].split()) if isinstance(tin.at[c, "type"], str) else None for c in tin.index}
    # Saint-Barthelemy and Saint-Martin have a zero and no data type: "not reported", not "nobody"
    val = lambda t, c, y: None if c not in t.index or pd.isna(t.at[c, y]) or (t is tin and typ[c] is None) else int(t.at[c, y])
    countries = [{
        "id": c, "lon": C[c][0], "lat": C[c][1], "pop": int(round(pop[c])),
        "in24": val(tin, c, 2024), "in90": val(tin, c, 1990), "out24": val(tout, c, 2024), "out90": val(tout, c, 1990),
        "type": typ.get(c),
    } for c in ids]
    big = P[(P[2024].fillna(0) >= MIN) | (P[1990].fillna(0) >= MIN)].sort_values([2024, 1990], ascending=False)
    pairs = [[ix[r.O], ix[r.D], int(a) if pd.notna(a) else None, int(b) if pd.notna(b) else None]
             for r, a, b in zip(big.itertuples(), big[2024], big[1990])]
    known = int(P[2024].sum())
    shown = int(big[2024].sum())

    iso2 = ind[ind.ISO2_code.fillna("") != ""].drop_duplicates("ISO2_code").set_index("ISO2_code").ISO3_code.to_dict()
    im, em, updated = flows(raw, iso2)
    ys = list(range(1998, 2025))
    get = lambda t, a, b: [None if (a, b, y) not in t.index else int(t[(a, b, y)]) for y in ys]
    mirror = []
    for a, b in MIRROR:
        s, r = get(em, a, b), get(im, a, b)
        assert any(x is not None and y is not None for x, y in zip(s, r)), (a, b)
        mirror.append({"from": a, "to": b, "sent": s, "received": r})
    both = [(a, b, int(v), int(im[(a, b, y)])) for (a, b, y), v in em.items() if y == MIRROR_YEAR and (a, b, y) in im.index and a in ix and b in ix]
    both = sorted([t for t in both if max(t[2:]) >= MIN], key=lambda t: -max(t[2:]))

    obj = {
        "note": "Migrant stocks: people living in a country other than the one they were born in (or are citizens of), mid-year; UN DESA 2024. "
                "pairs = [origin, destination, people 2024, people 1990], sorted by 2024, at least 1,000 in one of the two years; null = not available. "
                "flows = people moving in one year, as told by the country they left (sent) and the country they came to (received); Eurostat.",
        "world": {"years": YEARS, "migrants": [int(W[y]) for y in YEARS], "pop": [int(round(world[y])) for y in YEARS]},
        "knownOrigin24": known,
        "countries": countries,
        "pairs": pairs,
        "flows": {"years": ys, "pairs": mirror,
                  "all": {"year": MIRROR_YEAR, "rows": [[ix[a], ix[b], s, r] for a, b, s, r in both]}},
    }
    write_json(out / "migration.json", obj)
    share = W[2024] / world[2024]
    print(f"  world {W[2024]:,} migrants = {share:.2%} = 1 in {1 / share:.1f}; origin known {known:,}; in listed pairs {shown:,} ({shown / known:.1%} of known)")
    print(f"  {len(countries)} countries, {len(pairs)} pairs, {len(mirror)} single flows, {len(both)} pairs with both reports in {MIRROR_YEAR}")
    print("  centres:", {c: C[c] for c in ("USA", "CAN", "FRA", "NOR", "RUS", "FJI", "IDN", "AUS", "CHN", "CHL", "NZL", "DEU")})
    write_source(
        out, "migration",
        title="International migrant stocks 1990 and 2024 by origin and destination; mirror statistics of migration flows in Europe",
        publisher="United Nations, DESA, Population Division; Eurostat; Natural Earth (positions)",
        url="https://www.un.org/development/desa/pd/content/international-migrant-stock",
        licence="CC BY 3.0 IGO (UN); CC BY 4.0 (Eurostat); public domain (Natural Earth)",
        citation=[UN_CITATION, WPP_CITATION,
                  "Eurostat: Immigration by age group, sex and country of previous residence (migr_imm5prv); Emigration by age group, sex and country of "
                  f"next usual residence (migr_emi3nxt), last update {updated}."],
        version=f"International Migrant Stock 2024 (POP/DB/MIG/Stock/Rev.2024); Eurostat update of {updated}",
        what_we_did=__doc__.split("    python3")[0].strip(),
        caveats=[
            "Stocks, not flows: they count people living abroad in a given year, however long ago they moved.",
            "Type of data per destination: B foreign-born, C foreign citizens, R refugees added, I imputed by the UN because the country has no data. "
            "Counts by citizenship miss naturalised migrants and include children born in the country.",
            f"The origin is unknown for {W[2024] - known:,} of {W[2024]:,} migrants (UN category 'Others').",
            "Present-day countries are used for 1990 too: whoever lived in another Soviet republic than the one of birth counts as an international migrant "
            "(Russia and Ukraine are the 1990 examples), although no border had been crossed at the time.",
            "The UN treats Puerto Rico, Hong Kong, Macao and other areas as separate origins and destinations. The Channel Islands are left out (WPP lists Guernsey and Jersey separately).",
            "Eurostat flows: before 2008 national definitions differ; from 2008 a move counts if it is for at least 12 months. Many figures are estimates; "
            "some countries (Romania, Poland) use the partner's figures themselves, so perfect agreement is not proof of good data.",
        ],
        files=["data/migration.json"],
    )


if __name__ == "__main__":
    main()
