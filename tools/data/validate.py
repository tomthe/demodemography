"""Checks the special datasets against published or independent numbers and prints a short report.  Takes a few seconds.

    python3 tools/data/validate.py [<data dir>] [<raw dir>]        defaults: data, and no raw files

Without the raw files it runs the checks that need nothing but data/; with them also the comparisons with other tables of the sources.
It uses its own code on purpose, not the functions of the builders.  Exit code 1 if a check fails.  (The World Population Prospects packs in
data/c are checked by tests of their own.)
"""
from __future__ import annotations

import base64
import json
import math
import sys
from pathlib import Path

import numpy as np

DATA = Path(sys.argv[1] if len(sys.argv) > 1 else "data").resolve()
RAW = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
LIMIT = {"sweden": 700, "france": 600, "lives": 160, "land": 160, "migration": 160, "weekly": 160, "record": 20, "sweden-vitals": 40, "cohort-fertility": 60, "heaping": 20, "unpast": 60}
failed = 0


def head(t):
    print(f"\n{t}")


def check(ok, text):
    global failed
    failed += not ok
    print(f"  {'ok   ' if ok else 'CHECK'} {text}")


def load(name):
    return json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))


def dec(o):
    if isinstance(o, list):
        return np.array([np.nan if v is None else v for v in o], float)
    u = np.frombuffer(base64.b64decode(o["b"]), "<u2").astype(float)
    assert len(u) == o["n"]
    return np.where(u > 0, np.exp(u * o["s"] + o["o"]), 0) if o.get("log") else u * o["s"] + o.get("o", 0)


def e0(mx, sex):
    """Life expectancy at birth from single-year death rates (Andreev & Kingkade 2015 for the first year of life)."""
    m = mx[0]
    if sex == "f":
        a = 0.14903 - 2.05527 * m if m < 0.01724 else 0.04667 + 3.88089 * m if m < 0.06891 else 0.31411
    else:
        a = 0.14929 - 1.99545 * m if m < 0.023 else 0.02832 + 3.26021 * m if m < 0.08307 else 0.29915
    l, e = 1.0, 0.0
    for x, m in enumerate(mx[:-1]):
        k = a if x == 0 else 0.5
        q = min(1, m / (1 + (1 - k) * m))
        e += l * (1 - (1 - k) * q)
        l *= 1 - q
    return e + l / mx[-1]


def inside(lon, lat, rings):
    """Even-odd rule; rings may run beyond 180 degrees."""
    hit = False
    for r in rings:
        for shift in (-360, 0, 360):
            x = lon + shift
            for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
                if (y1 > lat) != (y2 > lat) and x < x1 + (lat - y1) / (y2 - y1) * (x2 - x1):
                    hit = not hit
    return hit


def gap(lon, lat, rings):
    """Kilometres from a point to the nearest shore or border line."""
    best, k = 1e9, math.cos(math.radians(lat))
    for r in rings:
        for (x1, y1), (x2, y2) in zip(r, r[1:] + r[:1]):
            turn = 360 * round((lon - x1) / 360)
            ax, ay, bx, by = (x1 + turn - lon) * k, y1 - lat, (x2 + turn - lon) * k, y2 - lat
            d = (bx - ax) ** 2 + (by - ay) ** 2
            t = max(0, min(1, -(ax * (bx - ax) + ay * (by - ay)) / d)) if d else 0
            best = min(best, math.hypot(ax + t * (bx - ax), ay + t * (by - ay)) * 111.2)
    return best


def area(rings):
    """km2 on a sphere, holes subtracted (rings of either direction; a ring inside another counts as a hole)."""
    tot = 0
    for i, r in enumerate(rings):
        s = sum(math.radians(b[0] - a[0]) * (2 + math.sin(math.radians(a[1])) + math.sin(math.radians(b[1]))) for a, b in zip(r, r[1:] + r[:1]))
        hole = sum(inside(*r[0], [q]) for j, q in enumerate(rings) if j != i) % 2
        tot += (-1 if hole else 1) * abs(s) * 6371.0072 ** 2 / 2
    return tot


# ------------------------------------------------------------------------------------------------ files and sources
head("Files and source entries")
total = 0
for n, kb in LIMIT.items():
    f = DATA / f"{n}.json"
    size = f.stat().st_size / 1000 if f.exists() else 0
    total += size
    src = DATA / "sources" / f"{n}.json"
    s = json.loads(src.read_text(encoding="utf-8")) if src.exists() else {}
    miss = [k for k in ("id", "title", "publisher", "url", "licence", "citation", "retrieved", "version", "what_we_did", "caveats", "files") if not s.get(k)]
    check(0 < size <= kb and not miss and s["id"] == n, f"{n}.json {size:.0f} kB" + (f", source entry lacks {miss}" if miss else ""))
print(f"        together {total / 1000:.2f} MB")

# ------------------------------------------------------------------------------------------------ Sweden and France
vit = load("sweden-vitals")
vy = range(vit["years"][0], vit["years"][1] + 1)
V = {k: dict(zip(vy, dec(vit[k]))) for k in ("pop", "births", "deaths", "cbr", "cdr")}
series = {}
for name, first in (("sweden", 1751), ("france", 1816)):
    head(f"{name}.json")
    d = load(name)
    y0, y1 = d["years"]
    n = y1 - y0 + 1
    M = {s: dec(d["mx"][s]).reshape(n, 101) for s in "fmb"}
    P = {s: dec(d["pop"][s]).reshape(n, 101) for s in "fm"}
    series[name] = d, M, P
    check([y0, y1] == [first, 2100] and len(d["births"]) == len(d["deaths"]) == n, f"{y0}-{y1}, HMD to {d['hmdTo']}, then the UN projection")
    err = [max((abs(e0(M[s][i], s) - d["e0"][s][i]), y0 + i) for i in range(n)) for s in "fm"]
    check(max(e for e, _ in err) < 0.05, f"life expectancy recomputed from the death rates: largest difference to the published value {max(err)[0]:.3f} years ({max(err)[1]})")
    D = (M["f"] * P["f"] + M["m"] * P["m"]).sum(1)
    r = D / np.array(d["deaths"]) - 1
    k = d["hmdTo"] - y0 + 1
    check(abs(r[:k]).max() < 0.002 and abs(r[k:]).max() < 0.012, f"rates x person-years give the published deaths within {100 * abs(r[:k]).max():.2f} % (HMD) and {100 * abs(r[k:]).max():.2f} % (UN)")
    j = k - 1
    tot = (P["f"] + P["m"]).sum(1)
    print(f"        join {d['hmdTo']}/{d['hmdTo'] + 1}: population {tot[j]:,.0f} -> {tot[j + 1]:,.0f}, e0 women {d['e0']['f'][j]} -> {d['e0']['f'][j + 1]}, men {d['e0']['m'][j]} -> {d['e0']['m'][j + 1]}")
sw, M, P = series["sweden"]
b, dd = np.array(sw["births"][:274]), np.array(sw["deaths"][:274])
sb, sd = (np.array([V[k][y] for y in range(1751, 2025)]) for k in ("births", "deaths"))
eb, ed = b / sb - 1, dd / sd - 1
check(np.mean(abs(eb) < 0.002) > 0.9 and np.mean(abs(ed) < 0.002) > 0.9, f"HMD against Statistics Sweden, 1751-2024: births agree within 0.2 % in {100 * np.mean(abs(eb) < 0.002):.0f} % of the years, deaths in {100 * np.mean(abs(ed) < 0.002):.0f} %; "
      f"largest differences {100 * abs(eb).max():.1f} % ({1751 + abs(eb).argmax()}) and {100 * abs(ed).max():.1f} % ({1751 + abs(ed).argmax()})")
mid = np.array([(V["pop"][y - 1] + V["pop"][y]) / 2 for y in range(1752, 2025)])
ep = (P["f"] + P["m"]).sum(1)[1:274] / mid - 1
check(np.median(abs(ep)) < 0.002 and abs(ep).max() < 0.03, f"person-years against the mean of two year-end populations of Statistics Sweden: median difference {100 * np.median(abs(ep)):.2f} %, largest {100 * abs(ep).max():.1f} % ({1752 + abs(ep).argmax()})")
worst = sorted(V["cdr"], key=lambda y: -V["cdr"][y])[:3]
check(worst[0] == 1773, "years with the highest crude death rate: " + ", ".join(f"{y} ({V['cdr'][y]:.1f})" for y in worst))

# ------------------------------------------------------------------------------------------------ lives
head("lives.json")
o = load("lives")
L = o["lives"]
b, ln, s = np.cumsum(L["b"]) / 100, np.array(L["d"]) / 100, np.array(list(L["s"]))
alive = np.zeros(L["n"], bool)
alive[L["c"]] = True
check(len(b) == len(ln) == len(s) == L["n"] and np.allclose((b + ln)[alive], 2101, atol=0.011) and (b + ln)[~alive].max() <= 2101.01 and (b + ln).min() >= 1751 and set(s) == {"f", "m"},
      f"{L['n']} lives, born {b.min():.1f} to {b.max():.1f}, longest {ln[~alive].max():.1f} years, {alive.sum()} still going on at the end of 2100")
lines = [(y, int(((b <= y + 0.5) & (b + ln > y + 0.5)).sum() * o["per"]), (P["f"] + P["m"])[y - 1751].sum()) for y in (1751, 1800, 1850)]
check(all(abs(a / p - 1) < 0.06 for _, a, p in lines), "lines alive x people per line against the population: " + ", ".join(f"{y}: {a / 1e6:.2f} of {p / 1e6:.2f} million" for y, a, p in lines) + " (later migration makes the difference)")
small = [((b[:k] >= 1751) & (b[:k] < 1851)).mean() for k in (400, 2000, L["n"])]
check(max(small) - min(small) < 0.02, "share born 1751-1850 in the first 400, 2,000 and all lives: " + ", ".join(f"{v:.3f}" for v in small))

# ------------------------------------------------------------------------------------------------ land and migration
head("land.json and migration.json")
G = {c["id"]: c["rings"] for c in load("land")["countries"]}
km = {"RUS": 16376870, "CAN": 8965590, "BRA": 8358140, "AUS": 7692020, "IND": 2973190, "DEU": 349390, "POL": 306090, "KEN": 569140}  # land area in km2, replaced below by the values of the UN if the index is there
km.update({c["id"]: c["area"] for c in json.loads((DATA / "countries.json").read_text(encoding="utf-8"))["places"] if c["id"] in km} if (DATA / "countries.json").exists() else {})
q = {k: area(G[k]) / v - 1 for k, v in km.items()}
check(all(-0.05 < v < 0.1 for v in q.values()), "area of the outlines against the land area (inland water makes them larger): " + ", ".join(f"{k} {100 * v:+.0f} %" for k, v in q.items()))
m = load("migration")
C = m["countries"]
w = m["world"]
check(w["migrants"][-1] == 304021813 and round(100 * w["migrants"][-1] / w["pop"][-1], 1) == 3.7, f"world 2024: {w['migrants'][-1]:,} migrants, {100 * w['migrants'][-1] / w['pop'][-1]:.2f} % of all people (UN: 304 million, 3.7 per cent)")
far = {c["id"]: gap(c["lon"], c["lat"], G[c["id"]]) for c in C if c["id"] in G and not inside(c["lon"], c["lat"], G[c["id"]])}
worst = sorted(far, key=far.get)[::-1]
check(sum(v > 30 for v in far.values()) <= 5 and not {"USA", "FRA", "RUS"} & set(far), f"population centres: {sum(c['id'] in G for c in C) - len(far)} lie inside the outline of their country, {len(far)} just off a simplified coast; "
      "farthest " + ", ".join(f"{i} {far[i]:.0f} km" for i in worst[:5]) + " (specks of land that the outlines leave out)")
print("        " + ", ".join(f"{c['id']} {c['lat']:.1f}N {c['lon']:.1f}E" for c in C if c["id"] in ("USA", "FRA", "NOR", "RUS", "FJI")))
known = sum(p[2] for p in m["pairs"])
check(0.99 < known / m["knownOrigin24"] <= 1, f"the {len(m['pairs'])} pairs hold {100 * known / m['knownOrigin24']:.1f} % of the {m['knownOrigin24'] / 1e6:.1f} million migrants of known origin")
top = sorted(C, key=lambda c: -(c["in24"] or 0))[:3], sorted(C, key=lambda c: -(c["out24"] or 0))[:3]
print("        most immigrants: " + ", ".join(f"{c['id']} {c['in24'] / 1e6:.1f}" for c in top[0]) + "; most emigrants: " + ", ".join(f"{c['id']} {c['out24'] / 1e6:.1f} million" for c in top[1]))

# ------------------------------------------------------------------------------------------------ weekly deaths
head("weekly.json")
W = load("weekly")
E = {}
for c in W["countries"]:
    E[c["id"]] = np.full(W["weeks"], np.nan)
    E[c["id"]][c["first"]:c["last"] + 1] = dec(c["deaths"])
peak = int(np.nanargmax(E["DEU"]))
check(len(W["countries"]) >= 30 and all(c["last"] - c["first"] + 1 == len(dec(c["deaths"])) and np.nanmin(E[c["id"]]) >= 0 for c in W["countries"]), f"{len(E)} countries, {W['weeks']} weeks to {W['lastWeek']}; worst week in Germany: {E['DEU'][peak]:,.0f} deaths, number {peak} from {W['start']}")
import datetime as dt  # noqa: E402

t0 = dt.date.fromisoformat(W["start"])


def year_sum(v, year):
    """Deaths of a calendar year: weeks are cut at New Year in proportion to the days."""
    s = 0
    for i, x in enumerate(v):
        a = t0 + dt.timedelta(7 * i)
        if a.year == year or (a + dt.timedelta(6)).year == year:
            s += x * sum((a + dt.timedelta(k)).year == year for k in range(7)) / 7
    return s


r = {y: year_sum(E["SWE"], y) / V["deaths"][y] - 1 for y in range(2011, 2025)}
check(max(map(abs, r.values())) < 0.006, f"Sweden, weeks added up to calendar years against Statistics Sweden 2011-2024: within {100 * max(map(abs, r.values())):.2f} %")

# ------------------------------------------------------------------------------------------------ record, cohort fertility, heaping, projections
head("record.json")
R = load("record")
y = np.arange(R["years"][0], R["years"][1] + 1)
e = np.array(R["e0"])
k = y <= 2000
g = np.polyfit(y[k], e[k], 1)[0]
check(abs(g - R["fit"]["1840-2000"]["perYear"]) < 1e-3 and 0.23 < g < 0.26, f"record life expectancy of women 1840-2000: +{g:.3f} years per year (Oeppen & Vaupel 2002: 0.243, with New Zealand's non-Maori population); {R['who'][-1]} {e[-1]} in {y[-1]}")
i = int(np.diff(e).argmin())
at = lambda t: f"{t}: {e[t - 1840]} ({R['who'][t - 1840]})"
check(e.min() > 40 and np.diff(e).min() > -5, ", ".join(map(at, (1840, 1900, 1950, 2000))) + f"; largest fall {np.diff(e)[i]:.1f} years, {y[i]} to {y[i + 1]}")
swf = np.array(sw["e0"]["f"])
check(all(e[a - 1840] >= swf[a - 1751] - 0.006 for a in range(1840, 2024)), "never below Sweden's own value in sweden.json")

head("cohort-fertility.json")
F = {c["id"]: c for c in load("cohort-fertility")["countries"]}
x = F["SWE"]
ccf = dict(zip(range(x["cohort"]["from"], x["cohort"]["from"] + len(x["cohort"]["ccf"])), x["cohort"]["ccf"]))
tfr = {c: dict(zip(range(v["period"]["from"], v["period"]["from"] + len(v["period"]["tfr"])), v["period"]["tfr"])) for c, v in F.items()}
check(len(F) == 14 and all(1 < v < 5 for c in F.values() for v in c["cohort"]["ccf"] if v is not None), f"14 populations; Sweden, born 1950: {ccf[1950]} children per woman, period rate 1999: {tfr['SWE'][1999]}")
check(tfr["DEUTE"][1994] < 0.8 < 1.5 < F["DEUTE"]["cohort"]["ccf"][1965 - F["DEUTE"]["cohort"]["from"]], f"Eastern Germany: period rate 1994 {tfr['DEUTE'][1994]}, but women born 1965 had {F['DEUTE']['cohort']['ccf'][1965 - F['DEUTE']['cohort']['from']]} children")

head("heaping.json")
published = {("IND", 1991): 290.3, ("IND", 2001): 230.0, ("IND", 2011): 171.0, ("BGD", 2001): 299.5, ("ETH", 2007): 252.1, ("BWA", 2011): 100.8, ("FIN", 2010): 100.1, ("SWE", 2011): 99.7}
res = {(c["id"], c["year"]): 500 * sum(c["n"][25:61:5]) / sum(c["n"][23:63]) for c in load("heaping")["censuses"]}
check(res.keys() == published.keys() and all(round(res[k], 1) == published[k] for k in res), "Whipple's index equals the UN Demographic Yearbook 2023, table 3a: " + ", ".join(f"{k[0]} {k[1]} {v:.1f}" for k, v in res.items()))

head("unpast.json")
U = load("unpast")
act = {U["actual"]["from"] + i: v for i, v in enumerate(U["actual"]["pop"])}
err = {(r["rev"], t): 100 * (v / act[t] - 1) for r in U["revisions"] for t, v in zip(r["years"], r["pop"]) if r["rev"] < t <= 2020}
check(len(U["revisions"]) == 24 and max(map(abs, err.values())) < 7, "error of past projections, world total: for 2000 " + ", ".join(f"{r} {err[r, 2000]:+.1f} %" for r in (1957, 1968, 1980, 1990)) + "; for 2020 " + ", ".join(f"{r} {err[r, 2020]:+.1f} %" for r in (1982, 1994, 1998, 2010)))
big = max(((100 * (r["pop"][(2020 - r["from"]) // 5] / p["actual"]["pop"][-1] - 1), p["id"], r["rev"]) for p in U["places"] for r in p["revisions"] if r["rev"] < 2020), key=lambda t: abs(t[0]))
print(f"        largest error for a single country in 2020: {big[1]}, revision of {big[2]}: {big[0]:+.0f} %")

# ------------------------------------------------------------------------------------------------ with the raw files: other tables of the same providers
if RAW:
    import openpyxl
    import pyarrow.parquet as pq

    head("Against other tables in the raw files")
    lt = pq.read_table(RAW / "special" / "hmd" / "life_tables.parquet", filters=[("country", "=", "Sweden"), ("type", "=", "cohort"), ("sex", "in", ["female", "male"])]).to_pandas()
    lt = lt[lt.age.astype(str) == "0"].assign(year=lambda d: d.year.astype(int))
    out = []
    for a in range(1751, 1926, 25):
        for sx, lg in (("f", "female"), ("m", "male")):
            k = (b >= a) & (b < a + 25) & (s == sx)
            ref = lt[(lt.sex == lg) & lt.year.between(a, a + 24)].life_expectancy.astype(float).mean()
            out.append(((ln[k].mean() - ref) / (ln[k].std() / k.sum() ** 0.5), a, sx, ln[k].mean(), ref))
    z = max(abs(t[0]) for t in out)
    check(z < 2.5, f"simulated lives against the HMD's cohort life tables (not used to make them), 14 groups born 1751-1925: largest deviation {z:.1f} standard errors; women born 1901-25: {out[12][3]:.1f} against {out[12][4]:.1f} years")
    f = RAW / "special" / "migration" / "undesa_pd_2024_ims_stock_by_sex_and_destination.xlsx"
    if f.exists():
        wb = openpyxl.load_workbook(f, read_only=True, data_only=True)
        rows = list(wb["Table 1"].iter_rows(values_only=True))
        h = next(i for i, r in enumerate(rows) if "Location code" in r)
        val = {int(r[rows[h].index("Location code")]): r[rows[h].index(2024)] for r in rows[h + 1:] if isinstance(r[rows[h].index("Location code")], (int, float))}
        check(val.get(900) == w["migrants"][-1], f"world total in the UN's table by destination: {val.get(900):,.0f}")
        us = {c["id"]: c["in24"] for c in C}
        hit = {i: val.get(k) for i, k in (("USA", 840), ("DEU", 276), ("SAU", 682), ("GBR", 826), ("FRA", 250), ("IND", 356))}
        check(all(us[i] == v for i, v in hit.items()), "destinations agree with that table: " + ", ".join(f"{i} {v:,.0f}" for i, v in hit.items()))
    j = json.loads((RAW / "special" / "weekly" / "demo_gind.json").read_text())
    dim, size = j["dimension"], j["size"]
    ix = lambda **kw: str(sum((dim[k]["category"]["index"][kw[k]] if k in kw else 0) * math.prod(size[i + 1:]) for i, k in enumerate(j["id"])))
    euro = {"GRC": "EL", "GBR": "UK"}
    iso2 = {"AUT": "AT", "BEL": "BE", "CZE": "CZ", "DEU": "DE", "ESP": "ES", "FRA": "FR", "HUN": "HU", "ITA": "IT", "NLD": "NL", "NOR": "NO", "POL": "PL", "PRT": "PT", "SVK": "SK"}
    n, worst = 0, (0, "")
    for i, c2 in {**iso2, "GRC": euro["GRC"]}.items():
        for yy in range(2016, 2025):
            v = j["value"].get(ix(indic_de="DEATH", geo=c2, time=str(yy)))
            q = year_sum(E[i], yy) / v - 1 if v else math.nan
            if q == q:
                n += 1
                worst = max(worst, (abs(q), f"{i} {yy}"))
    check(worst[0] < 0.012, f"weekly deaths against the official deaths of the year (Eurostat), 14 countries, 2016-2024, {n} country-years: within {100 * worst[0]:.2f} % ({worst[1]})")

print(f"\n{'All checks passed.' if not failed else str(failed) + ' checks need attention.'}")
sys.exit(1 if failed else 0)
