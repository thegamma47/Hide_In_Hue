"""Benchmark every embedding mode for quality, capacity and robustness.

    python research/bench/run_bench.py                      # scikit-image sample photos
    python research/bench/run_bench.py --images my_photos/  # your own images

Writes results.csv (one row per image x mode x payload x attack) and summary.md
to --out. Raw BER is the share of carrier bits flipped by the attack, before
error correction; "recovered" means the exact payload came back.
"""

from __future__ import annotations

import argparse
import csv
import sys
import time
from collections import defaultdict
from pathlib import Path

import numpy as np

from attacks import ATTACKS
from hideinhue import MODES, KdfParams, Payload, capacity, embed_with_info, extract, image_io, read_carriers
from hideinhue.metrics import psnr, ssim

# Cheap Argon2 so timings show the embedding itself. Never use for real data.
BENCH_KDF = KdfParams(time_cost=1, memory_cost_kib=8 * 1024, parallelism=1)
SAMPLES = ("astronaut", "coffee", "chelsea", "rocket", "retina", "hubble_deep_field", "immunohistochemistry", "cat")


def load_images(folder: str | None) -> dict[str, np.ndarray]:
    if folder:
        paths = sorted(p for p in Path(folder).iterdir() if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff"})
        return {p.name: image_io.load(p) for p in paths}
    import skimage.data

    out = {}
    for name in SAMPLES:
        img = getattr(skimage.data, name)()
        img = np.stack([img] * 3, axis=2) if img.ndim == 2 else img[..., :3]
        out[name] = img.astype(np.uint8)
    return out


def run(images, modes, payloads, attacks, seed):
    rng = np.random.default_rng(seed)
    rows = []
    for name, img in images.items():
        for mode in modes:
            cap = capacity(img, mode).max_payload_bytes - 1  # 1 byte for the file name
            if cap < 16:
                print(f"skip {name} {mode}: image too small", file=sys.stderr)
                continue
            for frac in payloads:
                data = rng.bytes(max(1, int(cap * frac)))
                t0 = time.perf_counter()
                stego, info = embed_with_info(img, Payload.from_file(data, "x"), "bench", mode, kdf=BENCH_KDF)
                t_embed = time.perf_counter() - t0
                clean = read_carriers(stego, "bench", mode, info.carriers_used, kdf=BENCH_KDF)
                base = {
                    "image": name,
                    "pixels": img.shape[0] * img.shape[1],
                    "mode": mode,
                    "payload_frac": frac,
                    "payload_bytes": len(data),
                    "bpp": round(len(data) * 8 / (img.shape[0] * img.shape[1]), 5),
                    "psnr_db": round(psnr(img, stego), 2),
                    "ssim": round(ssim(img, stego), 5),
                    "embed_s": round(t_embed, 3),
                }
                for attack in attacks:
                    attacked = ATTACKS[attack](stego, rng)
                    if attacked.shape == stego.shape:
                        raw = read_carriers(attacked, "bench", mode, info.carriers_used, kdf=BENCH_KDF)
                        ber = float(np.mean(raw != clean))
                    else:
                        ber = float("nan")  # carrier grid no longer lines up
                    try:
                        ok = extract(attacked, "bench", mode, kdf=BENCH_KDF).data == data
                    except Exception:
                        ok = False
                    rows.append({**base, "attack": attack, "raw_ber": round(ber, 5), "recovered": int(ok)})
                print(f"{name:22} {mode:6} {frac:>4}  PSNR {base['psnr_db']:6.2f}  {t_embed:5.2f}s", file=sys.stderr)
    return rows


def summarize(rows, attacks) -> str:
    groups = defaultdict(list)
    for r in rows:
        groups[(r["mode"], r["payload_frac"])].append(r)
    lines = [
        "| Mode | Payload (of capacity) | Mean bpp | Mean PSNR (dB) | Mean SSIM | "
        + " | ".join(attacks)
        + " |",
        "| --- | --- | --- | --- | --- | " + " | ".join("---" for _ in attacks) + " |",
    ]
    for (mode, frac), rs in sorted(groups.items()):
        clean = [r for r in rs if r["attack"] == attacks[0]]
        cells = []
        for a in attacks:
            ar = [r for r in rs if r["attack"] == a]
            ok = sum(r["recovered"] for r in ar)
            cells.append(f"{ok}/{len(ar)}")
        lines.append(
            f"| {mode} | {frac:.0%} | {np.mean([r['bpp'] for r in clean]):.4f} | "
            f"{np.mean([r['psnr_db'] for r in clean]):.1f} | {np.mean([r['ssim'] for r in clean]):.4f} | "
            + " | ".join(cells)
            + " |"
        )
    ber_lines = ["", "Mean raw bit error rate before error correction (%):", "",
                 "| Mode | " + " | ".join(attacks) + " |", "| --- | " + " | ".join("---" for _ in attacks) + " |"]
    for mode in sorted({r["mode"] for r in rows}):
        cells = []
        for a in attacks:
            v = [r["raw_ber"] for r in rows if r["mode"] == mode and r["attack"] == a and not np.isnan(r["raw_ber"])]
            cells.append(f"{100 * np.mean(v):.2f}" if v else "n/a")
        ber_lines.append(f"| {mode} | " + " | ".join(cells) + " |")
    return "\n".join(lines + ber_lines) + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--images", help="folder of cover images (default: scikit-image samples)")
    p.add_argument("--modes", nargs="+", default=list(MODES), choices=list(MODES))
    p.add_argument("--payloads", nargs="+", type=float, default=[0.1, 0.5, 1.0], help="fractions of capacity")
    p.add_argument("--attacks", nargs="+", default=list(ATTACKS), choices=list(ATTACKS))
    p.add_argument("--out", default=str(Path(__file__).resolve().parents[1] / "results"))
    p.add_argument("--seed", type=int, default=0)
    args = p.parse_args()

    rows = run(load_images(args.images), args.modes, args.payloads, args.attacks, args.seed)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "results.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    summary = summarize(rows, args.attacks)
    (out / "summary.md").write_text(summary)
    print(summary)


if __name__ == "__main__":
    main()
