"""Shared helpers for the long historical series and the special datasets.

Every builder in this folder (except wpp.py, which stands alone) is called as

    python3 tools/data/<name>.py <raw dir> <output dir>

and is deterministic: same raw files in, same bytes out.  The raw files come from
fetch_special.py (and, for WPP, from the UN bulk downloads in <raw>/wpp).
Needs numpy, pandas, scipy, openpyxl and pyarrow (parquet files of Our World in Data).
"""
from __future__ import annotations

import base64
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd

RETRIEVED = "2026-12-23"
AGES = 101  # single ages 0..100, 100 means 100+

HMD_CITATION = (
    "HMD. Human Mortality Database. Max Planck Institute for Demographic Research (Germany), "
    "University of California, Berkeley (USA), and French Institute for Demographic Studies (France). "
    "Available at www.mortality.org."
)
WPP_CITATION = (
    "United Nations, Department of Economic and Social Affairs, Population Division (2024). "
    "World Population Prospects 2024, Online Edition."
)


def args() -> tuple[Path, Path]:
    if len(sys.argv) < 3:
        sys.exit(f"usage: python3 {sys.argv[0]} <raw dir> <output dir>")
    raw, out = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    (out / "sources").mkdir(exist_ok=True)
    return raw, out


# ---------------------------------------------------------------- number encoding (see DATA contract)
def _num(x: float) -> float:
    """Shortest float that keeps 12 significant digits (enough for 65535 * s)."""
    return float(f"{x:.12g}")


def enc(a, log: bool = False) -> dict:
    """Numbers -> {"n","s","o","b"}: base64 of little-endian uint16, value = u*s + o.

    log=True: value = exp(u*s + o); code 0 is reserved for "0 or missing" and decodes to 0.
    """
    a = np.asarray(a, dtype=float).ravel()
    if log:
        ok = np.isfinite(a) & (a > 0)
        ln = np.log(a[ok])
        lo, hi = float(ln.min()), float(ln.max())
        s = _num((hi - lo) / 65534 if hi > lo else 1.0)
        o = _num(lo - s)
        u = np.zeros(a.size, dtype="<u2")
        u[ok] = np.clip(np.rint((ln - o) / s), 1, 65535).astype("<u2")
        d = {"n": int(a.size), "log": 1, "s": s, "o": o}
    else:
        if not np.isfinite(a).all():
            raise ValueError("linear arrays must not contain missing values")
        lo, hi = float(a.min()), float(a.max())
        s = _num((hi - lo) / 65535 if hi > lo else 1.0)
        o = _num(lo)
        u = np.clip(np.rint((a - o) / s), 0, 65535).astype("<u2")
        d = {"n": int(a.size), "s": s, "o": o}
    d["b"] = base64.b64encode(u.tobytes()).decode()
    return d


def enc_int(a) -> dict:
    """Whole numbers up to 65,535, stored exactly (scale 1)."""
    v = np.asarray(a, float)
    assert (v == np.round(v)).all() and v.min() >= 0 and v.max() < 65536
    return {"n": int(v.size), "s": 1, "o": 0, "b": base64.b64encode(v.astype("<u2").tobytes()).decode()}


def dec(d: dict) -> np.ndarray:
    u = np.frombuffer(base64.b64decode(d["b"]), dtype="<u2").astype(float)
    if u.size != d["n"]:
        raise ValueError("length mismatch")
    v = u * d["s"] + d.get("o", 0)
    if d.get("log"):
        v = np.where(u == 0, 0.0, np.exp(v))
    return v


def write_json(path: Path, obj) -> int:
    txt = json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    path.write_text(txt, encoding="utf-8")
    kb = path.stat().st_size / 1000
    print(f"  wrote {path.name}: {kb:,.1f} kB")
    return path.stat().st_size


def write_source(out: Path, sid: str, **kw) -> None:
    """One entry per dataset; merged into data/SOURCES.json by the build."""
    order = ["title", "publisher", "url", "licence", "citation", "retrieved", "version", "what_we_did", "caveats", "files"]
    kw.setdefault("retrieved", RETRIEVED)
    d = {"id": sid, **{k: kw[k] for k in order if k in kw}, **{k: v for k, v in kw.items() if k not in order}}
    (out / "sources" / f"{sid}.json").write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


# ---------------------------------------------------------------- UN World Population Prospects (bulk CSV)
WPP_FILES = {
    "ltf1": "WPP2024_Life_Table_Complete_Medium_Female_1950-2023.csv.gz",
    "ltf2": "WPP2024_Life_Table_Complete_Medium_Female_2024-2100.csv.gz",
    "ltm1": "WPP2024_Life_Table_Complete_Medium_Male_1950-2023.csv.gz",
    "ltm2": "WPP2024_Life_Table_Complete_Medium_Male_2024-2100.csv.gz",
    "pop1": "WPP2024_PopulationBySingleAgeSex_Medium_1950-2023.csv.gz",
    "pop2": "WPP2024_PopulationBySingleAgeSex_Medium_2024-2100.csv.gz",
}


def cache(raw: Path) -> Path:
    """Folder for intermediate results next to the raw downloads (safe to delete)."""
    c = raw / "special" / "cache"
    c.mkdir(parents=True, exist_ok=True)
    return c


def wpp_rows(raw: Path, isos: list[str]) -> dict[str, pd.DataFrame]:
    """Rows of a few countries from the big WPP files, cut out with zcat | awk and cached in <raw>/special/cache."""
    folder = cache(raw)
    tag = "_".join(sorted(isos))
    jobs = []
    for key, f in WPP_FILES.items():
        dst = folder / f"wpp_{tag}_{key}.csv"
        if not dst.exists():
            pat = "|".join(isos)
            cmd = f"zcat '{raw / 'wpp' / f}' | LC_ALL=C awk 'NR==1 || /,({pat}),/' > '{dst}.part' && mv '{dst}.part' '{dst}'"
            jobs.append(subprocess.Popen(["bash", "-o", "pipefail", "-c", cmd]))
            if len(jobs) == 4:
                for j in jobs:
                    assert j.wait() == 0
                jobs = []
    for j in jobs:
        assert j.wait() == 0
    return {k: pd.read_csv(folder / f"wpp_{tag}_{k}.csv", low_memory=False, encoding="utf-8-sig") for k in WPP_FILES}


def wpp_indicators(raw: Path) -> pd.DataFrame:
    """Demographic indicators, medium variant, countries and world only, as published (counts in thousands)."""
    d = pd.read_csv(raw / "wpp" / "WPP2024_Demographic_Indicators_Medium.csv.gz", low_memory=False, encoding="utf-8-sig")
    d = d[(d.LocTypeName.isin(["Country/Area", "World"])) & (d.Variant == "Medium")]
    return d


# ---------------------------------------------------------------- Human Mortality Database (copy in the OWID catalogue)
def hmd(raw: Path, table: str, countries: list[str] | None = None, columns: list[str] | None = None) -> pd.DataFrame:
    import pyarrow.parquet as pq

    flt = [("country", "in", countries)] if countries else None
    t = pq.read_table(raw / "special" / "hmd" / f"{table}.parquet", columns=columns, filters=flt)
    df = t.to_pandas()
    for c in df.columns:
        if isinstance(df[c].dtype, pd.CategoricalDtype):
            df[c] = df[c].astype(str)
        elif c == "year":
            df[c] = df[c].astype(int)
        else:
            df[c] = df[c].astype(float)
    return df


HMD_AGES = [str(a) for a in range(110)] + ["110+"]


def matrix(df: pd.DataFrame, col: str, years: list[int]) -> np.ndarray:
    """(111 ages x years) matrix of one HMD column."""
    m = df.pivot(index="age", columns="year", values=col).reindex(index=HMD_AGES, columns=years)
    return m.to_numpy(float)


# ---------------------------------------------------------------- a plain life table, used for checks only
def a0_ak(m0: np.ndarray, sex: str) -> np.ndarray:
    """Mean age at death in the first year of life, Andreev & Kingkade (2015), as used by the HMD (protocol v6)."""
    m0 = np.asarray(m0, float)

    def f(m, k):
        return np.where(m < k[0], k[1] - k[2] * m, np.where(m < k[3], k[4] - k[5] * m, k[6]))

    male = (0.02300, 0.14929, 1.99545, 0.08307, 0.02832, -3.26021, 0.29915)
    fem = (0.01724, 0.14903, 2.05527, 0.06891, 0.04667, -3.88089, 0.31411)
    if sex == "m":
        return f(m0, male)
    if sex == "f":
        return f(m0, fem)
    return (f(m0, male) + f(m0, fem)) / 2


def life_expectancy(mx: np.ndarray, sex: str) -> np.ndarray:
    """e0 for a (years x 101) matrix of death rates, open last age."""
    m = np.asarray(mx, float)
    a = np.full(m.shape, 0.5)
    a[:, 0] = a0_ak(m[:, 0], sex)
    q = m / (1 + (1 - a) * m)
    q[:, -1] = 1
    lx = np.cumprod(np.concatenate([np.ones((m.shape[0], 1)), 1 - q[:, :-1]], axis=1), axis=1)
    d = lx * q
    L = lx - d * (1 - a)
    L[:, -1] = lx[:, -1] / m[:, -1]
    return L.sum(axis=1)


def rnd(x, nd=0):
    """Round to nd decimals for JSON; integers stay integers."""
    if isinstance(x, (list, tuple, np.ndarray, pd.Series)):
        return [rnd(v, nd) for v in x]
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return None
    v = round(float(x), nd)
    return int(v) if nd == 0 or v == int(v) else v
