"""data/land.json: light country outlines for the small globe.

Source: Natural Earth 1:50 million (public domain) in the TopoJSON packaging of the npm module world-atlas 2.
* Borders are simplified arc by arc (Douglas-Peucker on the sphere), so neighbours keep sharing the same line;
  coordinates are rounded to 0.1 degree; islets below MIN_AREA are dropped, but every country keeps at least 90 % of its land and
  every piece with its capital or a town of 50,000 people (Gaza, Zanzibar, Penang), places from Natural Earth 1:10 million.
* Areas are drawn the way the UN statistics on this page count them: Crimea with Ukraine, Somaliland with
  Somalia, the north of Cyprus with Cyprus; Kosovo (XKX), Taiwan (TWN), Hong Kong, Macao, Palestine and
  Western Sahara (the whole territory, not only the part east of the berm) have their own entries because UN WPP 2024
  lists them separately.
* No ring is cut at the antimeridian: longitudes run on beyond +-180 (Chukotka), and Antarctica is the bare
  coastline once around the pole.  Made for a sphere; a flat map would need cutting.

* French Guiana, Guadeloupe, Martinique, Reunion, Mayotte and the Dutch Caribbean islands are separate entries, as in WPP.

Format: {"countries":[{"id":"DEU","rings":[[[lon,lat],...],...]},...]}  rings are closed implicitly (first point not repeated);
fill all rings of a country in one path with the even-odd rule (South Africa has a hole for Lesotho).  id null = the Siachen glacier, a strip claimed by two states.

    python3 tools/data/land.py <raw dir> <output dir>
"""
from __future__ import annotations

import json
import math

import numpy as np

from special_common import args, write_json, write_source

TOL = 0.16  # degrees of arc
MIN_AREA = 0.35  # square degrees (about 4,300 km2)
SPECIAL = {"Kosovo": "XKX", "Somaliland": "SOM", "N. Cyprus": "CYP", "Siachen Glacier": None}
DROP = {"Indian Ocean Ter.", "Ashmore and Cartier Is.", "Fr. S. Antarctic Lands", "Heard I. and McDonald Is.", "S. Geo. and the Is.",
        "Br. Indian Ocean Ter."}


def load_topology(raw):
    t = json.loads((raw / "special" / "land" / "countries-50m.json").read_text())
    sc, tr = np.array(t["transform"]["scale"]), np.array(t["transform"]["translate"])
    arcs = [unwrap(np.cumsum(np.array(a), axis=0) * sc + tr) for a in t["arcs"]]
    ne = json.loads((raw / "special" / "land" / "ne_50m_admin_0_countries.geojson").read_text())
    iso = {}
    for f in ne["features"]:
        p = f["properties"]
        code = p["ISO_A3_EH"] if p["ISO_A3_EH"] not in ("-99", None) else p["ADM0_A3"]
        for k in (p["ISO_N3"], p["ISO_N3_EH"]):
            if k and k != "-99":
                iso[k.zfill(3)] = code
    polys: dict[str | None, list] = {}
    for g in t["objects"]["countries"]["geometries"]:
        name = g["properties"]["name"]
        if name in DROP:
            continue
        code = SPECIAL[name] if name in SPECIAL else iso[str(g["id"]).zfill(3)]
        ps = [g["arcs"]] if g["type"] == "Polygon" else g["arcs"]
        polys.setdefault(code, []).extend([list(map(list, p)) for p in ps])
    return arcs, polys


def unwrap(a):
    """Longitudes that run on across the antimeridian instead of jumping by 360 degrees."""
    a = a.copy()
    a[:, 0] = np.unwrap(a[:, 0], period=360)
    return a


# overseas departments that Natural Earth keeps inside the mother country but the UN lists on their own
OVERSEAS = {"FRA": [("GUF", (-55, -51, 1, 7)), ("GLP", (-62.5, -60.9, 15.7, 16.7)), ("MTQ", (-61.4, -60.7, 14.2, 15.0)),
                    ("REU", (55, 56, -21.6, -20.7)), ("MYT", (44.9, 45.5, -13.2, -12.5))],
            "NLD": [("BES", (-68.6, -62.8, 11.9, 17.8))]}


def split_overseas(polys, arcs):
    for home, boxes in OVERSEAS.items():
        for p in list(polys[home]):
            x, y = ring_points(p[0], arcs).mean(axis=0)
            for code, (x0, x1, y0, y1) in boxes:
                if x0 < x < x1 and y0 < y < y1:
                    polys[home].remove(p)
                    polys.setdefault(code, []).append(p)


def ring_points(ring, arcs):
    r = unwrap(np.vstack([(arcs[i] if i >= 0 else arcs[~i][::-1])[(k > 0):] for k, i in enumerate(ring)]))
    mid = (r[:, 0].min() + r[:, 0].max()) / 2
    r[:, 0] -= 360 * math.floor((mid + 180) / 360)
    return r


def dissolve(polys, arcs):
    """Merge the polygons of one country: arcs used in both directions are inner borders and vanish."""
    used = [i for p in polys for r in p for i in r]
    gone = {i for i in used if ~i in set(used)}
    if not gone:
        return polys
    keep, chains = [], []
    for p in polys:
        for r in p:
            if any(i in gone for i in r):
                chains += [i for i in r if i not in gone]
            else:
                keep.append([r])
    start = {}
    for i in chains:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]
        start.setdefault(tuple(np.round(a[0], 6)), []).append(i)
    while chains:
        i = chains.pop(0)
        start[tuple(np.round((arcs[i] if i >= 0 else arcs[~i][::-1])[0], 6))].remove(i)
        ring = [i]
        first = tuple(np.round((arcs[i] if i >= 0 else arcs[~i][::-1])[0], 6))
        while True:
            a = arcs[ring[-1]] if ring[-1] >= 0 else arcs[~ring[-1]][::-1]
            end = tuple(np.round(a[-1], 6))
            if end == first:
                break
            nxt = start[end].pop(0)
            chains.remove(nxt)
            ring.append(nxt)
        keep.append([ring])
    return keep


def dp(pts, tol):
    """Douglas-Peucker with longitudes shrunk by cos(latitude)."""
    n = len(pts)
    if n < 3:
        return pts
    k = math.cos(math.radians(float(np.clip(pts[:, 1].mean(), -85, 85))))
    q = pts * np.array([k, 1.0])
    keep = np.zeros(n, bool)
    keep[[0, -1]] = True
    stack = [(0, n - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        seg, d = q[j] - q[i], q[i + 1:j] - q[i]
        L2 = float(seg @ seg)
        if L2 < 1e-12:
            dist = np.hypot(d[:, 0], d[:, 1])
        else:
            u = np.clip(d @ seg / L2, 0, 1)[:, None]
            dist = np.hypot(*(d - u * seg).T)
        m = int(dist.argmax())
        if dist[m] > tol:
            m += i + 1
            keep[m] = True
            stack += [(i, m), (m, j)]
    return pts[keep]


def simplify_arc(a, tol):
    """Closed arcs (islands) are split at their farthest point first."""
    if len(a) <= 4 or not np.allclose(a[0], a[-1]):
        return dp(a, tol)
    far = int(np.hypot(*(a - a[0]).T).argmax())
    return np.vstack([dp(a[:far + 1], tol), dp(a[far:], tol)[1:]])


def area(r):
    """Approximate area in square degrees at the equator scale (spherical, by the trapezoid rule in sin(lat))."""
    lon, s = np.radians(r[:, 0]), np.sin(np.radians(r[:, 1]))
    return abs(float(np.sum((np.roll(lon, -1) - lon) * (np.roll(s, -1) + s)) / 2)) * (180 / math.pi) ** 2


def tidy(r):
    """Round to 0.1 degree, drop repeated points and the closing point."""
    q = np.round(r, 1) + 0.0
    out = [q[0]]
    for p in q[1:]:
        if not np.array_equal(p, out[-1]):
            out.append(p)
    if len(out) > 1 and np.array_equal(out[0], out[-1]):
        out.pop()
    return [[int(v) if v == int(v) else float(v) for v in p] for p in out]


def clip(r, lat, north):
    """The part of a ring on one side of a parallel (Sutherland-Hodgman; the ring crosses it twice)."""
    side = (lambda p: p[1] >= lat) if north else (lambda p: p[1] < lat)
    r = r[:-1] if np.allclose(r[0], r[-1]) else r
    out = []
    for p, q in zip(r, np.roll(r, -1, axis=0)):
        if side(p):
            out.append(p)
        if side(p) != side(q):
            out.append(p + (lat - p[1]) / (q[1] - p[1]) * (q - p))
    return np.array(out)


def load_towns(raw):
    """Capitals and places with 50,000 people or more: [lon, lat]."""
    g = json.loads((raw / "special" / "land" / "ne_10m_populated_places_simple.geojson").read_text())
    return np.array([[f["properties"]["longitude"], f["properties"]["latitude"]] for f in g["features"]
                     if f["properties"]["featurecla"] == "Admin-0 capital" or f["properties"]["pop_max"] >= 50000])


def has_city(r, towns):
    """Is one of the places inside the ring, or within 0.15 degrees of its shore?"""
    lo, hi = r.min(axis=0) - 0.15, r.max(axis=0) + 0.15
    for x, y in np.vstack([towns, towns + [360, 0], towns - [360, 0]]):
        if lo[0] < x < hi[0] and lo[1] < y < hi[1]:
            n = np.roll(r, -1, axis=0)
            cross = (r[:, 1] > y) != (n[:, 1] > y)
            inside = np.count_nonzero(cross & (x < r[:, 0] + (y - r[:, 1]) / np.where(cross, n[:, 1] - r[:, 1], 1) * (n[:, 0] - r[:, 0]))) % 2
            if inside or np.hypot(*(r - [x, y]).T).min() < 0.15:
                return True
    return False


def main():
    raw, out = args()
    arcs, polys = load_topology(raw)
    towns = load_towns(raw)
    # Crimea: the one Russian ring between 32 and 37 E, 44 and 47 N
    ru = polys["RUS"]
    crimea = [p for p in ru if (lambda b: b[:, 0].min() > 32 and b[:, 0].max() < 37 and b[:, 1].min() > 44 and b[:, 1].max() < 46.5)(ring_points(p[0], arcs))]
    assert len(crimea) == 1, "Crimea not found"
    ru.remove(crimea[0])
    polys["UKR"].append(crimea[0])
    split_overseas(polys, arcs)
    slim = [simplify_arc(a, TOL) for a in arcs]
    # Western Sahara: Natural Earth gives the land west of the berm to Morocco.  The UN counts the whole territory south of 27 deg 40' N.
    both = max((ring_points(p[0], slim) for p in dissolve(polys["MAR"] + polys["ESH"], arcs)), key=area)
    whole = {"MAR": clip(both, 27 + 2 / 3, north=True), "ESH": clip(both, 27 + 2 / 3, north=False)}
    countries, npt = [], 0
    for code in sorted(polys, key=lambda c: c or "~"):
        ps = dissolve(polys[code], arcs)
        full = [(area(ring_points(r, arcs)), r) for p in ps for r in p]
        full = [(a, r) for a, r in full if ring_points(r, arcs)[:, 1].max() > -89]  # the pole itself is a point, not an outline
        full.sort(key=lambda t: -t[0])
        before = np.cumsum([0] + [a for a, _ in full[:-1]]) / sum(a for a, _ in full)  # share of the land in larger pieces
        keep = [r for (a, r), share in zip(full, before) if a >= MIN_AREA or share < 0.9 or has_city(ring_points(r, arcs), towns)]
        rings = [ring_points(r, slim) if len(ring_points(r, slim)) > 3 else ring_points(r, arcs) for r in keep]
        if code in whole:
            rings = [whole[code]]
        rings = [t for t in (tidy(r) for r in rings) if len(t) >= 3]
        # The Golan Heights: Natural Earth draws them with Israel, the UN regards them as Syrian territory under occupation (Security Council resolution 497).
        if code == "ISR":
            rings[0][:2] = [[35.6, 33.3], [35.7, 32.6]]  # instead of [35.9, 33.4], [35.8, 32.7]
        if code == "SYR":
            i = rings[0].index([35.9, 33.4])
            rings[0][i:i] = [[35.7, 32.6], [35.6, 33.3]]
        if not rings:  # a speck smaller than the rounding: keep a tiny diamond so that the country exists on the globe
            c = ring_points(max(full)[1], arcs).mean(axis=0)
            x, y = float(round(c[0], 1)), float(round(c[1], 1))
            rings = [[[round(x + 0.1, 1), y], [x, round(y + 0.1, 1)], [round(x - 0.1, 1), y], [x, round(y - 0.1, 1)]]]
        rings.sort(key=lambda t: -area(np.array(t, float)))  # largest piece first
        npt += sum(map(len, rings))
        countries.append({"id": code, "rings": rings})
    size = write_json(out / "land.json", {
        "note": "Natural Earth 1:50m via world-atlas, simplified. Rings of [lon, lat], closed implicitly, largest first, even-odd fill; longitudes may run beyond +-180 (no cut at the antimeridian); ATA runs once around the pole.",
        "countries": countries,
    })
    print(f"  {len(countries)} areas, {npt} points")
    assert size < 160_000
    write_source(
        out, "land",
        title="Country outlines for the globe",
        publisher="Natural Earth (N. V. Kelso, T. Patterson and contributors); TopoJSON packaging: world-atlas (M. Bostock)",
        url="https://www.naturalearthdata.com",
        licence="Public domain (Natural Earth); ISC (world-atlas)",
        citation="Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com.",
        version="Natural Earth 4.1.0, 1:50m, in world-atlas 2.0.2 (countries-50m.json)",
        what_we_did=f"Simplified each border once ({TOL} degree tolerance), rounded to 0.1 degree, dropped islets without a capital or a town of 50,000 people. "
                    "Crimea is drawn with Ukraine, the Golan Heights with Syria, Somaliland with Somalia, the north of Cyprus with Cyprus, and Western Sahara in full, as the United Nations sees them.",
        caveats=["Outlines are for orientation only and do not express an opinion on borders.",
                 "Gibraltar, Tokelau and Tuvalu have no outline: draw a dot at the centre given in data/migration.json.",
                 "Norway includes Svalbard. The outlines of small countries are coarse (0.1 degree is about 11 km)."],
        files=["data/land.json"],
    )


if __name__ == "__main__":
    main()
