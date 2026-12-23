"""data/unpast.json: what the United Nations expected at the time, 1957 to 2024, and what happened.

World population (medium variant, 1 July) from 24 editions ("revisions") of the UN projections, and for ten countries population and
total fertility from the revisions of 1992 and later.

* 1957 to 1990: read by hand from the printed volumes (scans in the UN Digital Library, see EARLY for table and page).  The volume on the 1963
  assessment compares itself with those of 1951, 1954 and 1957, so the 1957 numbers are taken from there.
* 1992, 1994, 1996: from the UN's Excel files (WPP archive).  Copied into this file by a script, so that no .xls reader is needed; if the package
  xlrd is installed and the files are there, the copy is compared with them.
* 1998 to 2022: read here from the UN's CSV files (WPP archive).  2024: the current revision.
* Every line starts at the last five-year mark at or before the year of the revision.  Total fertility is the mean of five-year periods from the
  middle of one year to the middle of another, as the UN gave it until 2019; for 2022 and 2024 and for "what happened" we average the yearly values.
* "What happened" is the UN's present estimate (2024 revision, to 2023).  It is not a count: each revision also corrects the past.

    python3 tools/data/unpast.py <raw dir> <output dir>
"""
from __future__ import annotations

import re
import zipfile

import pandas as pd

from special_common import WPP_CITATION, args, rnd, wpp_indicators, write_json, write_source

DL = "https://digitallibrary.un.org/record/"
EARLY = [  # revision, published, first year and step or list of years, world population in millions, where it stands
    (1957, 1958, [1950, 1960, 1970, 1980, 1990, 2000], [2500, 2910, 3480, 4220, 5140, 6280],
     "World Population Prospects as Assessed in 1963 (1966), p. 15 with table 4.3; rounded to 10 million", DL + "3926201"),
    (1963, 1966, list(range(1960, 2001, 5)), [2998.180, 3280.522, 3591.773, 3944.137, 4330.037, 4746.409, 5187.929, 5647.923, 6129.734],
     "World Population Prospects as Assessed in 1963 (1966), table A3.2, p. 134", DL + "3926201"),
    (1968, 1973, list(range(1965, 2001, 5)), [3289.002, 3631.798, 4021.758, 4456.688, 4933.463, 5438.169, 5961.389, 6493.642],
     "World Population Prospects as Assessed in 1968 (1973), table A.1.1, medium variant", DL + "3925935"),
    (1973, 1977, list(range(1970, 2001, 5)), [3610, 3968, 4374, 4817, 5280, 5763, 6254],
     "World Population Prospects as Assessed in 1973 (1977), table 5, p. 15; in millions", DL + "3925856"),
    (1980, 1981, [1980, 1985, 1990, 2000, 2025], [4432, 4826, 5242, 6119, 8195],
     "World Population Prospects as Assessed in 1980 (1981), table 2; in millions", DL + "29363"),
    (1982, 1985, list(range(1980, 2026, 5)), [4453.158, 4842.048, 5248.485, 5679.251, 6127.117, 6566.991, 6994.741, 7409.601, 7805.747, 8177.052],
     "World Population Prospects: Estimates and Projections as Assessed in 1982 (1985), table A-2, medium variant, p. 47", DL + "81541"),
    (1984, 1986, list(range(1985, 2026, 5)), [4836.645, 5246.209, 5677.574, 6121.813, 6559.174, 6989.128, 7414.342, 7822.193, 8205.765],
     "World Population Prospects: Estimates and Projections as Assessed in 1984 (1986), table A-2, medium variant, p. 45", DL + "129754"),
    (1990, 1991, list(range(1990, 2026, 5)), [5292.195, 5770.286, 6260.800, 6739.230, 7204.343, 7659.858, 8091.628, 8504.223],
     "World Population Prospects 1990 (1991), table 30, pp. 100-101, medium variant", DL + "109656"),
]
# The first two projections stopped at 1980 and gave the world only in three variants; the high ones are printed in the volume on 1963 (p. 17),
# the medium ones, rounded to 0.1 billion, are quoted by Buettner (2020), Online Appendix C2, p. 2.
FIRST_TWO = [
    {"rev": 1951, "published": 1952, "pop1950": 2406, "year": 1980, "medium": 3300, "high": 3636},
    {"rev": 1954, "published": 1955, "pop1950": 2454, "year": 1980, "medium": 3600, "high": 3990},
]
VARIANTS_2000 = [  # low, medium, high for the year 2000 (volume on 1963, table 4.3)
    {"rev": 1957, "low": 4880, "medium": 6280, "high": 6900},
    {"rev": 1963, "low": 5449, "medium": 6130, "high": 6994},
]
PUBLISHED = {1992: 1993, 1994: 1995, 1996: 1998, 1998: 1999, 2000: 2001, 2002: 2003, 2004: 2006, 2006: 2007, 2008: 2009, 2010: 2011, 2012: 2013,
             2015: 2015, 2017: 2017, 2019: 2019, 2022: 2022, 2024: 2024}  # Buettner (2020), Online Appendix, table of revisions; own knowledge of the UN pages for 2022, 2024
PLACES = {900: "WLD", 410: "KOR", 156: "CHN", 356: "IND", 364: "IRN", 50: "BGD", 566: "NGA", 231: "ETH", 724: "ESP", 276: "DEU", 76: "BRA"}

XLS = {  # population in thousands at five-year marks from START, total fertility in five-year periods from START
    1992: {
        "pop": {"BGD": [113684, 128251, 144265, 160908, 177491, 193696, 209156, 223252], "BRA": [149042, 161382, 172777, 183638, 194002, 203714, 212350, 219673], "CHN": [1153470, 1238319, 1309743, 1361826, 1409946, 1458443, 1504175, 1539758], "DEU": [79479, 81264, 82583, 83503, 84112, 84422, 84278, 83877], "ESP": [38959, 39276, 39640, 40070, 40465, 40701, 40770, 40613], "IND": [846191, 931044, 1018673, 1105989, 1189396, 1265007, 1328565, 1393871], "IRN": [58267, 66720, 77929, 90463, 104118, 118242, 132027, 144625], "KOR": [43377, 45182, 46897, 48303, 49267, 49854, 50174, 50289], "NGA": [108542, 126929, 147709, 171184, 197370, 225828, 255618, 285823], "WLD": [5295300, 5759276, 6228254, 6688159, 7149499, 7608967, 8049923, 8472446]},
        "tfr": {"BGD": [4.72, 4.35, 3.97, 3.6, 3.22, 2.85, 2.47], "BRA": [2.75, 2.44, 2.25, 2.13, 2.07, 2.03, 2.0], "CHN": [2.2, 2.03, 1.85, 1.85, 1.85, 1.85, 1.85], "DEU": [1.5, 1.6, 1.7, 1.78, 1.8, 1.75, 1.7], "ESP": [1.38, 1.43, 1.6, 1.8, 1.95, 2.0, 1.9], "IND": [3.85, 3.5, 3.15, 2.8, 2.45, 2.1, 2.1], "IRN": [5.95, 5.4, 4.85, 4.3, 3.75, 3.2, 2.65], "KOR": [1.75, 1.78, 1.8, 1.82, 1.85, 1.85, 1.85], "NGA": [6.42, 5.94, 5.46, 4.98, 4.51, 4.02, 3.54], "WLD": [3.26, 3.08, 2.91, 2.78, 2.62, 2.46, 2.36]},
    },
    1994: {
        "pop": {"BGD": [108118, 120433, 134417, 148786, 162501, 174837, 185190, 196128, 206954, 216965, 225491, 232573, 238512], "BRA": [148477, 161790, 174825, 187409, 199327, 210420, 220567, 230250, 239147, 247012, 253763, 259449, 264349], "CHN": [1155305, 1221462, 1284597, 1337311, 1388474, 1441075, 1488075, 1526106, 1554133, 1574449, 1591227, 1602076, 1605991], "DEU": [79365, 81591, 81700, 81285, 80466, 79331, 77936, 76442, 74427, 72127, 69577, 66863, 64244], "ESP": [39272, 39621, 39848, 39806, 39514, 39002, 38348, 37571, 36676, 35680, 34524, 33194, 31765], "ETH": [47423, 55053, 63785, 73718, 85078, 97921, 112007, 126886, 142046, 156868, 170513, 181985, 194203], "IND": [850638, 935744, 1022021, 1107222, 1189082, 1263691, 1327110, 1392086, 1455086, 1513315, 1563604, 1605232, 1639863], "IRN": [58946, 67283, 74644, 84597, 95215, 105837, 115524, 123549, 131907, 140440, 148834, 156534, 163108], "KOR": [42869, 44995, 47149, 49119, 50764, 52078, 53293, 54418, 55420, 56072, 56318, 56387, 56456], "NGA": [96154, 111721, 128786, 147610, 168370, 190922, 214551, 238397, 261588, 282857, 300522, 319342, 338510], "WLD": [5284832, 5716426, 6158051, 6594403, 7032294, 7468925, 7887856, 8294341, 8670614, 9013877, 9318226, 9587317, 9833208]},
        "tfr": {"BGD": [4.35, 3.9, 3.45, 3.0, 2.55, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "BRA": [2.88, 2.65, 2.46, 2.31, 2.19, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "CHN": [1.95, 1.95, 1.95, 2.02, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "DEU": [1.3, 1.3, 1.3, 1.37, 1.44, 1.51, 1.58, 1.65, 1.72, 1.79, 1.86, 1.93], "ESP": [1.23, 1.23, 1.23, 1.3, 1.37, 1.44, 1.51, 1.58, 1.65, 1.72, 1.79, 1.86], "ETH": [7.0, 6.51, 6.02, 5.53, 5.04, 4.55, 4.06, 3.57, 3.08, 2.59, 2.1, 2.1], "IND": [3.75, 3.42, 3.09, 2.76, 2.43, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "IRN": [5.0, 4.52, 4.03, 3.55, 3.07, 2.58, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "KOR": [1.73, 1.8, 1.87, 1.94, 2.02, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "NGA": [6.45, 5.97, 5.48, 5.0, 4.52, 4.03, 3.55, 3.07, 2.59, 2.1, 2.1, 2.1], "WLD": [3.1, 2.97, 2.84, 2.72, 2.6, 2.46, 2.38, 2.29, 2.22, 2.14, 2.1, 2.1]},
    },
    1996: {
        "pop": {"BGD": [118229, 128310, 139911, 151890, 162682, 171420, 179980, 189056, 197879, 205806, 212565, 218188], "BRA": [159015, 169202, 179446, 189780, 199606, 208541, 216596, 223801, 230126, 235443, 239739, 243259], "CHN": [1220224, 1276301, 1321569, 1364950, 1409126, 1448818, 1480430, 1499782, 1510678, 1518172, 1520802, 1516664], "DEU": [81594, 82688, 82769, 82483, 82115, 81525, 80877, 79105, 77025, 74655, 72073, 69542], "ESP": [39627, 39801, 39748, 39463, 38946, 38281, 37500, 36612, 35623, 34482, 33172, 31755], "ETH": [56404, 66175, 77114, 89515, 103627, 119380, 136288, 153598, 170478, 185938, 198822, 212732], "IND": [929005, 1006770, 1082184, 1152283, 1211662, 1271606, 1330201, 1384188, 1430882, 1470240, 1504183, 1532674], "IRN": [68365, 76429, 87024, 98272, 109532, 119826, 128251, 137089, 146156, 155061, 163244, 170269], "KOR": [44909, 46883, 48594, 50033, 51107, 51890, 52533, 53007, 53246, 53094, 52670, 52146], "NGA": [111721, 128786, 147610, 168369, 190922, 214551, 238397, 261588, 282857, 300522, 319342, 338510], "WLD": [5687113, 6091351, 6490722, 6890775, 7285881, 7671924, 8039130, 8371602, 8669468, 8929681, 9159294, 9366724]},
        "tfr": {"BGD": [3.14, 2.88, 2.62, 2.36, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "BRA": [2.17, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "CHN": [1.8, 1.8, 1.87, 1.94, 2.01, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "DEU": [1.3, 1.3, 1.37, 1.44, 1.51, 1.58, 1.65, 1.72, 1.79, 1.86, 1.93], "ESP": [1.22, 1.22, 1.29, 1.36, 1.43, 1.5, 1.57, 1.64, 1.71, 1.78, 1.85], "ETH": [7.0, 6.46, 5.91, 5.37, 4.82, 4.28, 3.73, 3.19, 2.64, 2.1, 2.1], "IND": [3.07, 2.74, 2.42, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "IRN": [4.77, 4.23, 3.7, 3.17, 2.63, 2.1, 2.1, 2.1, 2.1, 2.1, 2.1], "KOR": [1.65, 1.65, 1.72, 1.79, 1.86, 1.93, 2.0, 2.07, 2.1, 2.1, 2.1], "NGA": [5.97, 5.48, 5.0, 4.52, 4.03, 3.55, 3.07, 2.59, 2.1, 2.1, 2.1], "WLD": [2.79, 2.66, 2.55, 2.45, 2.4, 2.35, 2.27, 2.2, 2.13, 2.09, 2.09]},
    },
}
CSV = [1998, 2000, 2002, 2004, 2006, 2008, 2010, 2012, 2015, 2017, 2019]


def start(rev):
    return rev // 5 * 5


def check_xls(folder):
    """Compare the literal above with the UN's workbooks, if xlrd is there."""
    try:
        import xlrd
    except ImportError:
        return "xlrd not installed, copy of 1992-1996 not compared again"
    n = 0
    for rev, d in XLS.items():
        with zipfile.ZipFile(folder / f"WPP{rev}-Excel-files.zip") as z:
            for ind, key in (("TOTAL_POPULATION_BOTH_SEXES", "pop"), ("TOTAL_FERTILITY_TFR", "tfr")):
                book, seen = xlrd.open_workbook(file_contents=z.read(f"WPP{rev}_{ind}.xls")), {}
                for sheet in (book.sheet_by_name("ESTIMATES"), book.sheet_by_name("MEDIUM")):
                    head = None
                    for r in range(sheet.nrows):
                        v = sheet.row_values(r)
                        if head is None and all(re.match(r"(19|20)\d\d", str(c)) for c in v[5:7]):
                            head = [int(str(c)[:4]) for c in v[5:] if str(c).strip()]
                        if head and isinstance(v[4], float) and int(v[4]) in PLACES:
                            seen.setdefault(PLACES[int(v[4])], {}).update({h: c for h, c in zip(head, v[5:]) if isinstance(c, float) and h >= start(rev)})
                for p, a in d[key].items():
                    b = [seen[p][h] for h in sorted(seen[p])]
                    assert len(a) == len(b) and all(abs(x - y) < 0.006 for x, y in zip(a, b)), (rev, key, p, a, b)
                    n += len(a)
    return f"{n} copied numbers agree with the workbooks"


def five_year_tfr(t, first, last=2050):
    """Mean from the middle of year p to the middle of year p+5 of a yearly series."""
    return [float((0.5 * t[p] + sum(t[p + i] for i in range(1, 5)) + 0.5 * t[p + 5]) / 5) for p in range(first, last, 5)]


def main():
    raw, out = args()
    folder = raw / "special" / "unpast" / "wpp"
    print("  " + check_xls(folder))

    now = wpp_indicators(raw)
    now = now[now.LocID.isin(PLACES)]
    pop_now = now.pivot(index="Time", columns="LocID", values="TPopulation1July").rename(columns=PLACES) / 1000
    tfr_now = now.pivot(index="Time", columns="LocID", values="TFR").rename(columns=PLACES)

    world = [{"rev": r, "published": p, "years": y, "pop": v} for r, p, y, v, _, _ in EARLY]
    rows = {p: [] for p in PLACES.values()}

    def add(rev, pop, tfr):
        """pop: {place: {year: millions}}, tfr: {place: [five-year means from start(rev)]}"""
        a = start(rev)
        w = pop["WLD"]
        years = [y for y in range(a, 2101, 5) if y in w]
        if max(w) not in years:      # some files stop at 2049 or 2099
            years.append(max(w))
        world.append({"rev": rev, "published": PUBLISHED[rev], "years": years, "pop": [round(w[y], 1) for y in years]})
        for p in rows:
            if p in pop:
                rows[p].append({"rev": rev, "from": a, "pop": [rnd(pop[p][y], 4) for y in range(a, 2051, 5) if y in pop[p]], "tfr": [round(x, 2) for x in tfr[p]]})

    for rev, d in XLS.items():
        add(rev, {p: {start(rev) + 5 * i: x / 1000 for i, x in enumerate(v)} for p, v in d["pop"].items()}, d["tfr"])
    for rev in CSV:
        d = pd.read_csv(folder / f"WPP{rev}_TotalPopulationBySex.csv", usecols=["LocID", "Variant", "Time", "PopTotal"], encoding="utf-8-sig", low_memory=False)
        d = d[(d.Variant == "Medium") & d.LocID.isin(PLACES)]
        f = pd.read_csv(folder / f"WPP{rev}_Period_Indicators_Medium.csv", usecols=["LocID", "Time", "TFR"], encoding="utf-8-sig", low_memory=False)
        f = f[f.LocID.isin(PLACES)].assign(a=lambda x: x.Time.str[:4].astype(int))
        assert set(d.LocID) == set(f.LocID) == set(PLACES) and not d.duplicated(["LocID", "Time"]).any() and not f.duplicated(["LocID", "a"]).any()
        add(rev, {PLACES[k]: {int(t): x / 1000 for t, x in zip(g.Time, g.PopTotal)} for k, g in d.groupby("LocID")},
            {PLACES[k]: [x for a, x in sorted(zip(g.a, g.TFR)) if start(rev) <= a < 2050] for k, g in f.groupby("LocID")})
    d = pd.read_csv(folder / "WPP2022_Demographic_Indicators_Medium.csv", usecols=["LocID", "Variant", "Time", "TPopulation1July", "TFR"], encoding="utf-8-sig", low_memory=False)
    d = d[d.LocID.isin(PLACES) & (d.Variant == "Medium") & d.TPopulation1July.notna()]
    add(2022, {PLACES[k]: dict(zip(g.Time.astype(int), g.TPopulation1July / 1000)) for k, g in d.groupby("LocID")},
        {PLACES[k]: five_year_tfr(dict(zip(g.Time.astype(int), g.TFR)), 2020) for k, g in d.groupby("LocID")})
    add(2024, {p: pop_now[p].dropna().to_dict() for p in rows}, {p: five_year_tfr(tfr_now[p].to_dict(), 2020) for p in rows})

    actual = {"from": 1950, "to": 2023, "pop": [round(float(pop_now["WLD"][y]), 1) for y in range(1950, 2024)]}
    places = [{"id": p, "actual": {"from": 1990, "pop": [rnd(pop_now[p][y], 4) for y in range(1990, 2021, 5)], "tfr": [round(x, 2) for x in five_year_tfr(tfr_now[p].to_dict(), 1990, 2020)]},
               "revisions": rows[p]} for p in rows if p != "WLD"]
    world_tfr = {"actual": {"from": 1990, "tfr": [round(x, 2) for x in five_year_tfr(tfr_now["WLD"].to_dict(), 1990, 2020)]}, "revisions": [{"rev": r["rev"], "from": r["from"], "tfr": r["tfr"]} for r in rows["WLD"]]}

    # a second transcription of the old volumes (Our World in Data) as a check; its 1970 value of the 1968 revision has two digits swapped
    f = raw / "special" / "unpast" / "owid" / "revisions.csv"
    if f.exists():
        o, n = pd.read_csv(f).set_index("Year"), 0
        for w in world:
            c = f"{w['rev']} projection"
            for y, v in zip(w["years"], w["pop"]):
                if c in o and y in o.index and y > w["rev"] and pd.notna(o[c][y]) and (w["rev"], y) != (1968, 1970):
                    x = o[c][y] / 1e6
                    assert abs(x - v) <= (0.5001 if v == int(v) or x == int(x) else 0.0501), (w["rev"], y, v, x)
                    n += 1
        print(f"  {n} world totals agree with the table of Our World in Data")

    at = lambda w, y: w["pop"][w["years"].index(y)] if y in w["years"] else None
    print("  error of the world total in %, by target year\n   rev   " + "".join(f"{y:>8}" for y in (1980, 1990, 2000, 2010, 2020)))
    for w in world:
        e = [at(w, y) and 100 * (at(w, y) / actual["pop"][y - 1950] - 1) if y > w["rev"] else None for y in (1980, 1990, 2000, 2010, 2020)]
        if any(x is not None for x in e):
            print(f"   {w['rev']}  " + "".join(f"{'':>8}" if x is None else f"{x:8.1f}" for x in e))
    print("  error for 2020 in %, by revision (population)")
    for p in places:
        a = p["actual"]["pop"][-1]
        print(f"   {p['id']} " + "  ".join(f"{r['rev']}:{100 * (r['pop'][(2020 - r['from']) // 5] / a - 1):+.0f}" for r in p["revisions"] if r["rev"] < 2020))

    write_json(out / "unpast.json", {
        "note": "World population as projected by the United Nations (medium variant, 1 July, millions). revisions: rev = year of the revision, published = year of publication, "
                "pop[i] belongs to years[i]; everything after the year of the revision was a projection. actual = the UN's present estimate (2024 revision), one value per year. "
                "first: the projections of 1951 and 1954 for 1980 (medium rounded to 0.1 billion, high exact). variants2000: low, medium and high for the year 2000. "
                "places: population in millions at five-year marks from `from`, and tfr = mean total fertility of the five-year periods from `from` (1 July to 30 June; the middle is 1 January, `from` + 3). worldTfr: the same for the world.",
        "revisions": world, "actual": actual, "first": FIRST_TWO, "variants2000": VARIANTS_2000, "places": places, "worldTfr": world_tfr,
    })
    write_source(
        out, "unpast",
        title="Past United Nations population projections, 1951 to 2024 revisions",
        publisher="United Nations, Department of Economic and Social Affairs, Population Division",
        url="https://population.un.org/wpp/",
        licence="CC BY 3.0 IGO (archive files and current revision). The printed volumes are quoted.",
        citation="United Nations, Department of Economic and Social Affairs, Population Division: World Population Prospects, revisions 1957 to 2024. " + WPP_CITATION,
        version="UN Download Center, Archive (files of 1992 to 2022), and printed volumes; revisions " + ", ".join(str(w["rev"]) for w in world),
        what_we_did=re.sub(r"\n\n    python3.*", "", __doc__, flags=re.S).strip(),
        printed_volumes=[{"revision": r, "source": s, "url": u} for r, _, _, _, s, u in EARLY]
        + [{"revision": "1951, 1954", "source": "High variants and population of 1950: World Population Prospects as Assessed in 1963 (1966), pp. 15 and 17. Medium variants: Buettner, T. (2020), "
            "World Population Prospects - A Long View, Economie et Statistique / Economics and Statistics 520-521, Online Appendix C2.", "url": "https://insee.fr/fr/statistiques/fichier/4997841/ES-520-521_Buettner_Annexes_en_ligne.pdf"}],
        caveats=[
            "The comparison is with today's estimate, which is itself uncertain. Part of the error is an error about the starting population: the 1998 revision put the world in 1995 at 5,666 million, today's estimate is about 92 million higher.",
            "World totals look good partly because errors cancel. In single countries they do not: the 1992 revision expected 132 million people in Iran in 2020, today's estimate is about 88 million.",
            "The revisions of 1978 and 1988 are missing: we did not obtain these volumes. The 1980 revision gives no value for 1995 in the table used.",
            "Ethiopia is missing in the 1992 revision, which still included Eritrea.",
            "Some of the UN files stop at 2049 or 2099; the last point of these lines is that year.",
        ],
        files=["data/unpast.json"],
    )


if __name__ == "__main__":
    main()
