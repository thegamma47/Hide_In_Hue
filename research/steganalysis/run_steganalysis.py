"""How detectable is each embedding method?

    python research/steganalysis/run_steganalysis.py               # scikit-image photos, 128 px tiles
    python research/steganalysis/run_steganalysis.py --images BOSSbase_1.01 --tile 512

For each method and payload (plaintext bits per pixel) every cover tile gets a
stego twin. Then:

* RS analysis estimates the LSB-replacement payload of each image;
* a SPAM-686 + linear classifier is trained to tell covers from stegos, with
  folds split by source photo so no photo is in both training and test.

P_E is the classifier's error at its best threshold: 0 = always caught,
0.5 = no better than a coin flip.
"""

from __future__ import annotations

import argparse
import csv
import sys
import time
from pathlib import Path

import numpy as np
from sklearn.discriminant_analysis import LinearDiscriminantAnalysis
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from dataset import load_sources, tiles
from detectors import rs_estimate
from methods import METHODS
from spam import spam686


def min_pe(scores: np.ndarray, labels: np.ndarray) -> float:
    """min over thresholds of (false alarm rate + missed detection rate) / 2."""
    order = np.argsort(scores)
    s, y = scores[order], labels[order]
    pos, neg = y.sum(), len(y) - y.sum()
    # Threshold below index i: everything from i on is called stego.
    missed = np.concatenate([[0], np.cumsum(y)]) / pos
    false_alarm = 1 - np.concatenate([[0], np.cumsum(1 - y)]) / neg
    return float(np.min((missed + false_alarm) / 2))


def detection_error(f_cover, f_stego, groups, folds) -> float:
    x = np.vstack([f_cover, f_stego])
    y = np.r_[np.zeros(len(f_cover)), np.ones(len(f_stego))]
    g = np.r_[groups, groups]
    scores = np.zeros(len(y))
    for train, test in GroupKFold(n_splits=folds).split(x, y, g):
        clf = make_pipeline(StandardScaler(), LinearDiscriminantAnalysis(solver="lsqr", shrinkage="auto"))
        clf.fit(x[train], y[train])
        scores[test] = clf.decision_function(x[test])
    return min_pe(scores, y.astype(int))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--images", help="folder of cover images (default: scikit-image photos)")
    p.add_argument("--tile", type=int, default=128)
    p.add_argument("--methods", nargs="+", default=list(METHODS), choices=list(METHODS))
    p.add_argument("--payloads", nargs="+", type=float, default=[0.03, 0.1, 0.3])
    p.add_argument("--folds", type=int, default=3)
    p.add_argument("--out", default=str(Path(__file__).resolve().parents[1] / "results"))
    p.add_argument("--seed", type=int, default=0)
    args = p.parse_args()

    rng = np.random.default_rng(args.seed)
    covers, groups = tiles(load_sources(args.images), args.tile)
    groups = np.array(groups)
    print(f"{len(covers)} cover tiles from {len(set(groups))} photos", file=sys.stderr)
    f_cover = np.array([spam686(c) for c in covers])
    rs_cover = np.array([rs_estimate(c) for c in covers])

    rows = []
    for method in args.methods:
        for bpp in args.payloads:
            t0 = time.perf_counter()
            stegos = [METHODS[method](c, bpp, rng) for c in covers]
            keep = np.array([s is not None for s in stegos])
            if keep.sum() < len(covers) * 0.9:
                print(f"skip {method} at {bpp} bpp: too large for the tiles", file=sys.stderr)
                continue
            stegos = [s for s in stegos if s is not None]
            f_stego = np.array([spam686(s) for s in stegos])
            rs_stego = np.array([rs_estimate(s) for s in stegos])
            changed = np.mean([np.mean(s != c) for s, c in zip(stegos, np.array(covers, dtype=object)[keep])])
            pe = detection_error(f_cover[keep], f_stego, groups[keep], args.folds)
            row = {
                "method": method,
                "bpp": bpp,
                "tiles": int(keep.sum()),
                "changed_values_pct": round(100 * changed, 3),
                "rs_cover_mean": round(float(rs_cover[keep].mean()), 4),
                "rs_stego_mean": round(float(rs_stego.mean()), 4),
                "spam_pe": round(pe, 3),
            }
            rows.append(row)
            print(f"{method:16} {bpp:>5} bpp  changed {row['changed_values_pct']:6.3f}%  "
                  f"RS {row['rs_stego_mean']:.3f} (cover {row['rs_cover_mean']:.3f})  "
                  f"P_E {pe:.3f}  {time.perf_counter() - t0:5.1f}s", file=sys.stderr)

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "steganalysis.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    lines = [
        "| Method | Payload (bpp) | Values changed | RS estimate (cover → stego) | SPAM P_E |",
        "| --- | --- | --- | --- | --- |",
    ]
    for r in rows:
        lines.append(
            f"| {r['method']} | {r['bpp']} | {r['changed_values_pct']:.2f}% | "
            f"{r['rs_cover_mean']:.3f} → {r['rs_stego_mean']:.3f} | {r['spam_pe']:.3f} |"
        )
    summary = "\n".join(lines) + "\n"
    (out / "steganalysis.md").write_text(summary)
    print(summary)


if __name__ == "__main__":
    main()
