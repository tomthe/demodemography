"""data/lives.json: 8,192 simulated Swedish lives for the opening picture (years 1751-2100).

Every line stands for the same number of real people ("per" in the file): everybody alive in Sweden on
1 January 1751 plus everybody born there from 1751 to 2100.

* When and which sex: drawn in proportion to the HMD births by sex (1749/1751-2024) and the UN medium
  projection (2025-2100); people already alive in 1751 in proportion to the population by age and sex on
  1 January 1751 (HMD).  Births are spread evenly within a year.
* How long: each life walks up its own diagonal of data/sweden.json and meets, year by year, the death rate
  of its sex, its age and that calendar year (constant within one year of age and one calendar year).  In the
  first year of life deaths are concentrated soon after birth, with the mean age at death a(0) of
  Andreev & Kingkade (2015) that the HMD uses.
* Migration is ignored: these are lives born in Sweden and lived under Swedish death rates.
* Points come from a scrambled Sobol sequence (seed 1751), so ANY prefix of the list is an unbiased and evenly
  spread sample of all lives: take the first 400 or all 8,192.

Format: {note, per, window: [1751, 2101], hmdTo, lives: {n, b, d, s, c}} with
        b = birth moment * 100, delta coded (first value absolute, then differences to the previous life);
        d = length of life * 100 (hundredths of a year);  s = sex, one letter per life ("f" or "m");
        c = indices of the lives that are still going on when the diagram ends on 31 December 2100
            (their d is the age reached on that day, not an age at death).

    python3 tools/data/lives.py <raw dir> <output dir>      (needs <output dir>/sweden.json)
"""
from __future__ import annotations

import json
import warnings

import numpy as np
import rdata
from scipy.stats import qmc

from special_common import AGES, HMD_CITATION, WPP_CITATION, a0_ak, args, dec, hmd, wpp_indicators, write_json, write_source

M = 13  # 2**13 = 8,192 lives
SEED = 1751
T0, T1 = 1751, 2101  # the picture runs from 1 January 1751 to the end of 2100


def lifespan(b: float, a: float, sex: int, E: float, mx, H0, S0):
    """Length of life of somebody aged a at time b+a, given E ~ Exp(1).  -> (age at death or age at T1, censored?)"""
    t = b + a
    while True:
        if t >= T1 - 1e-9:
            return T1 - b, True
        y, x = int(t + 1e-9), int(a + 1e-9)
        end = min(x + 1 - a, y + 1 - t)  # next birthday or next New Year
        yi = y - T0
        if x == 0:  # cumulative hazard in the first year follows S(a) = a**shape
            k = S0[sex][yi]
            h = H0[sex][yi] * ((a + end) ** k - a ** k)
            if E < h:
                return ((a ** k + E / H0[sex][yi]) ** (1 / k)), False
        else:
            m = mx[sex][yi][min(x, AGES - 1)]
            h = m * end
            if E < h:
                return a + E / m, False
        E -= h
        a += end
        t += end


def main():
    raw, out = args()
    sw = json.loads((out / "sweden.json").read_text())
    n = sw["years"][1] - sw["years"][0] + 1
    mx = [dec(sw["mx"][s]).reshape(n, AGES) for s in "fm"]
    # first year of life: total hazard and shape so that q(0) and a(0) are those of the life table
    H0, S0 = [], []
    for m, s in zip(mx, "fm"):
        a0 = a0_ak(m[:, 0], s)
        q0 = m[:, 0] / (1 + (1 - a0) * m[:, 0])
        H0.append(-np.log1p(-q0))
        S0.append(a0 / (1 - a0))

    # who: alive on 1 January 1751 (HMD population, copy of 30 August 2011 in the R package MortalitySmooth) ...
    warnings.filterwarnings("ignore", message="Missing constructor")  # the R class is only a list
    H = rdata.read_rda(str(raw / "hist" / "ms" / "MortalitySmooth" / "data" / "HMDdata.rda"))["HMDdata"]["Sweden"]
    j = list(np.array(H["year"]).astype(int)).index(1751)
    pop = [np.array(H["pop"][s], float)[:, j] for s in ("female", "male")]
    # ... and everybody born 1751-2100
    B = hmd(raw, "births", ["Sweden"])
    ind = wpp_indicators(raw)
    ind = ind[ind.ISO3_code == "SWE"].set_index("Time")
    births = []
    for k, s in enumerate(("female", "male")):
        h = B[B.sex == s].set_index("year").births
        v = [h[y] for y in range(T0, sw["hmdTo"] + 1)]
        for y in range(sw["hmdTo"] + 1, 2101):
            srb = ind.SRB[y] / 100
            v.append(ind.Births[y] * 1000 * (1 / (1 + srb) if s == "female" else srb / (1 + srb)))
        births.append(np.array(v, float))

    # one long axis of birth moments: ages 110..0 on 1 January 1751 (born 1640-1750), then the years 1751-2100
    A = pop[0].size
    w = [np.concatenate([p[::-1], b]) for p, b in zip(pop, births)]
    start = np.concatenate([np.arange(T0 - A, T0), np.arange(T0, T1)]).astype(float)
    both = w[0] + w[1]
    F = np.concatenate([[0], np.cumsum(both)])
    total = F[-1]

    pts = qmc.Sobol(d=3, scramble=True, rng=np.random.default_rng(SEED)).random_base2(M)
    pts = np.clip(pts, 1e-9, 1 - 1e-9)
    b100, d100, sx, cens = [], [], [], []
    for i, (u, v, z) in enumerate(pts):
        x = u * total
        k = int(np.searchsorted(F, x, side="right") - 1)
        b = start[k] + (x - F[k]) / both[k]
        s = 0 if v < w[0][k] / both[k] else 1
        a = max(0.0, T0 - b)
        L, c = lifespan(b, a, s, -np.log1p(-z), mx, H0, S0)
        b100.append(int(round(b * 100)))
        d100.append(max(0, int(round(L * 100))))
        sx.append("fm"[s])
        if c:
            cens.append(i)
    delta = [b100[0]] + [b100[i] - b100[i - 1] for i in range(1, len(b100))]
    N = len(b100)
    per = total / N
    obj = {
        "note": f"{N} simulated lives, Sweden, 1751-2100; one line stands for {per:,.0f} people. Any prefix is an unbiased sample. "
                "Simulated from Human Mortality Database death rates (1751-2024) and the UN medium projection (2025-2100); no migration.",
        "per": round(per),
        "window": [T0, T1],
        "hmdTo": sw["hmdTo"],
        "lives": {"n": N, "b": delta, "d": d100, "s": "".join(sx), "c": cens},
    }
    write_json(out / "lives.json", obj)
    alive51 = sum(1 for b in b100 if b < T0 * 100)
    print(f"  {alive51} alive on 1 January 1751, {len(cens)} still alive at the end of 2100, one line = {per:,.0f} people")
    write_source(
        out, "lives",
        title="Simulated Swedish lives, 1751-2100",
        publisher="Our own simulation from Human Mortality Database and UN World Population Prospects 2024 rates",
        url="https://www.mortality.org",
        licence="CC BY 4.0 (HMD); CC BY 3.0 IGO (UN WPP 2024)",
        citation=[HMD_CITATION, WPP_CITATION],
        version="computed from data/sweden.json; births from HMD release 2025-09-25; population on 1 January 1751 from the HMD copy of "
                "30 August 2011 in the R package MortalitySmooth 2.3.4 (C. G. Camarda)",
        what_we_did=__doc__.split("Format:")[0].strip(),
        caveats=["Not real individuals.", "Death rates after 2024 are the UN medium projection.", "Migration is ignored."],
        files=["data/lives.json"],
    )


if __name__ == "__main__":
    main()
