"""Downloads the raw files behind every dataset except the World Population Prospects packs (those are fetched for wpp.py).

    pip install pyarrow            (the HMD and HFD tables come as Parquet files; the rest needs numpy, pandas, scipy, rdata, openpyxl)
    python3 tools/data/fetch_special.py <raw dir> [name ...]          names: hmd hfd lives migration weekly land scb heaping unpast

Files that are already there are kept.  Everything is public and needs no account.  Afterwards run, in this order,
longseries.py, lives.py, land.py, migration.py, weekly.py, record.py, sweden_vitals.py, cohort_fertility.py, heaping.py, unpast.py, validate.py.

Two sources do not always let programs in.  un.org (migrant stock) answers "403 Request blocked" at times: then fetch the workbook with a browser
from https://www.un.org/development/desa/pd/content/international-migrant-stock and put it into <raw dir>/special/migration.  The printed UN
projections of 1963 to 1990 (unpast.py) are scans that were read by hand; their addresses are in that script.
The providers revise their files: another day may give slightly different numbers.  validate.py says whether they still fit.
"""
from __future__ import annotations

import html
import io
import json
import re
import sys
import tarfile
import time
import urllib.parse
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

AGENT = {"User-Agent": "Mozilla/5.0 (compatible; data pipeline)"}
OWID = "https://catalog.ourworldindata.org/garden/"
EURO = "https://ec.europa.eu/eurostat/api/dissemination/"
NATEARTH = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
WPP = "https://population.un.org/wpp/assets/Excel%20Files/5_Archive/"
FLOW = EURO + "statistics/1.0/data/{}?format=JSON&lang=EN&age=TOTAL&sex=T&agedef=COMPLET&unit=NR&{}"

FILES = {
    # Human Mortality Database and Human Fertility Database, whole tables as repackaged by Our World in Data (both CC BY 4.0)
    "hmd": [(f"hmd/{t}{e}", f"{OWID}hmd/2025-10-22/hmd/{t}{e}") for t in ("life_tables", "exposures", "deaths", "births") for e in (".parquet", ".meta.json")],
    "hfd": [(f"hfd/{t}{e}", f"{OWID}hmd/2026-10-22/hfd/{t}{e}") for t in ("cohort", "cohort_ages", "period") for e in (".parquet", ".meta.json")],
    # the second workbook is used by validate.py only
    "migration": [(f"migration/{n}.xlsx", f"https://www.un.org/development/desa/pd/sites/www.un.org.development.desa.pd/files/{n}.xlsx")
                  for n in ("undesa_pd_2024_ims_stock_by_sex_destination_and_origin", "undesa_pd_2024_ims_stock_by_sex_and_destination")]
              + [("migration/imm5prv.json", FLOW.format("migr_imm5prv", "sinceTimePeriod=2013")), ("migration/imm5prv_old.json", FLOW.format("migr_imm5prv", "untilTimePeriod=2012")),
                  ("migration/emi3nxt.json", FLOW.format("migr_emi3nxt", "sinceTimePeriod=2013")), ("migration/emi3nxt_old.json", FLOW.format("migr_emi3nxt", "untilTimePeriod=2012"))],
    "weekly": [("weekly/demo_r_mwk_ts.tsv.gz", EURO + "sdmx/2.1/data/demo_r_mwk_ts?format=TSV&compressed=true"),
               ("weekly/demo_gind.json", EURO + "statistics/1.0/data/demo_gind?format=JSON&lang=EN&indic_de=JAN&indic_de=AVG&indic_de=DEATH&sinceTimePeriod=2008"),
               ("weekly/world_mortality.csv", "https://raw.githubusercontent.com/akarlinsky/world_mortality/main/world_mortality.csv")],
    "land": [("land/countries-50m.json", "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json")]
            + [(f"land/{n}.geojson", NATEARTH + n + ".geojson") for n in ("ne_10m_populated_places_simple", "ne_50m_admin_0_countries", "ne_50m_admin_0_tiny_countries")],
}
SCB = ("https://api.scb.se/OV0104/v1/doris/en/ssd/BE/BE0101/BE0101G/BefUtvKon1749",
       {"query": [{"code": "Kon", "selection": {"filter": "item", "values": ["1", "2", "1+2"]}}, {"code": "ContentsCode", "selection": {"filter": "all", "values": ["*"]}},
                  {"code": "Tid", "selection": {"filter": "all", "values": ["*"]}}], "response": {"format": "json-stat2"}})
MORTALITY_SMOOTH = "https://cran.r-project.org/src/contrib/Archive/MortalitySmooth/MortalitySmooth_2.3.4.tar.gz"  # holds the Swedish population on 1 January 1751
CENSUSES = [(356, 1991), (356, 2001), (356, 2011), (50, 2001), (231, 2007), (72, 2011), (246, 2010), (752, 2011)]  # UN country code, year


def get(url, dst: Path, data=None):
    if dst.exists():
        return f"kept   {dst.name}"
    dst.parent.mkdir(parents=True, exist_ok=True)
    head = dict(AGENT, **({"Content-Type": "application/json"} if data else {}))
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=head), timeout=300) as r:
            body = r.read()
    except Exception as e:  # say which one failed and go on with the others
        return f"FAILED {dst.name}: {e}"
    part = dst.with_name(dst.name + ".part")
    part.write_bytes(body)
    part.rename(dst)
    return f"got    {dst.name}  {len(body) / 1e6:.1f} MB"


def undata(folder: Path, code, year):
    """UNdata shows 50 rows per page; the address of the CSV download does not answer to programs."""
    f = urllib.parse.quote(f"tableCode:22;countryCode:{code};refYear:{year};areaCode:0;sexCode:0", safe="")
    url = f"https://data.un.org/Data.aspx?d=POP&f={f}&v="
    log = [get(url + "1", folder / f"c{code}_{year}_1.html")]
    first = folder / f"c{code}_{year}_1.html"
    if first.exists():
        n = int(re.search(r"spanPageCountB[^>]*>([^<]*)", html.unescape(first.read_text(encoding="utf-8", errors="replace"))).group(1))
        for v in range(2, n + 1):
            time.sleep(0.5)
            log.append(get(url + str(v), folder / f"c{code}_{year}_{v}.html"))
    return "\n".join(log)


class Remote(io.RawIOBase):
    """A file on a web server, read in pieces: some of the UN archives have hundreds of megabytes and we need two small members."""

    def __init__(self, url):
        self.url, self.pos = url, 0
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD", headers=AGENT), timeout=60) as r:
            self.size = int(r.headers["Content-Length"])

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, o, whence=0):
        self.pos = o if whence == 0 else self.pos + o if whence == 1 else self.size + o
        return self.pos

    def readinto(self, buf):
        a, b = self.pos, min(self.size, self.pos + len(buf)) - 1
        if b < a:
            return 0
        with urllib.request.urlopen(urllib.request.Request(self.url, headers=dict(AGENT, Range=f"bytes={a}-{b}")), timeout=120) as r:
            assert r.status == 206, "the server does not send parts of files"
            d = r.read()
        buf[:len(d)] = d
        self.pos += len(d)
        return len(d)


def members(rev, folder: Path):
    names = [f"WPP{rev}_TotalPopulationBySex.csv", f"WPP{rev}_Period_Indicators_Medium.csv"] if rev < 2022 else ["WPP2022_Demographic_Indicators_Medium.csv"]
    if all((folder / n).exists() for n in names):
        return f"kept   WPP{rev}"
    folder.mkdir(parents=True, exist_ok=True)
    try:
        with zipfile.ZipFile(io.BufferedReader(Remote(f"{WPP}WPP{rev}-CSV-data.zip"), 1 << 20)) as z:
            for n in names:
                (folder / n).write_bytes(z.read(next(i for i in z.namelist() if i.endswith(n))))
    except Exception as e:
        return f"FAILED WPP{rev}: {e}"
    return f"got    WPP{rev}: {', '.join(names)}"


def smooth(raw: Path):
    tar = raw / "hist" / "MortalitySmooth.tar.gz"
    log = get(MORTALITY_SMOOTH, tar)
    if tar.exists() and not (raw / "hist" / "ms" / "MortalitySmooth" / "data" / "HMDdata.rda").exists():
        with tarfile.open(tar) as t:
            t.extractall(raw / "hist" / "ms", filter="data")
    return log


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    raw = Path(sys.argv[1]).resolve()
    want = set(sys.argv[2:]) or set(FILES) | {"lives", "scb", "heaping", "unpast"}
    sp = raw / "special"
    with ThreadPoolExecutor(3) as pool:
        jobs = [pool.submit(get, url, sp / f) for k in FILES if k in want for f, url in FILES[k]]
        if "lives" in want:
            jobs.append(pool.submit(smooth, raw))
        if "scb" in want:
            jobs.append(pool.submit(get, SCB[0], sp / "scb" / "BefUtvKon1749.json", json.dumps(SCB[1]).encode()))
        if "heaping" in want:
            jobs += [pool.submit(undata, sp / "heaping" / "undata", c, y) for c, y in CENSUSES]
        if "unpast" in want:
            u = sp / "unpast"
            jobs += [pool.submit(get, f"{WPP}WPP{r}-Excel-files.zip", u / "wpp" / f"WPP{r}-Excel-files.zip") for r in (1992, 1994, 1996)]
            jobs += [pool.submit(members, r, u / "wpp") for r in (1998, 2000, 2002, 2004, 2006, 2008, 2010, 2012, 2015, 2017, 2019, 2022)]
            jobs.append(pool.submit(get, "https://ourworldindata.org/grapher/world-population-projections-by-un-prospects-revision.csv", u / "owid" / "revisions.csv"))
        bad = 0
        for j in jobs:
            r = j.result()
            bad += "FAILED" in r
            print(r, flush=True)
    sys.exit(f"{bad} downloads failed" if bad else 0)


if __name__ == "__main__":
    main()
