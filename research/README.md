# Research

Measurement code for the HideInHue embedding modes. Everything here uses the same engine that the app runs.

## Test bench

```bash
pip install -r research/requirements.txt
python research/bench/run_bench.py                       # 8 scikit-image sample photos
python research/bench/run_bench.py --images ~/photos     # your own images
python research/bench/run_bench.py --modes robust --attacks none jpeg75 jpeg60 --payloads 0.5
```

For each image × mode × payload size the bench embeds random bytes, applies each attack, and records:

| Column | Meaning |
| --- | --- |
| `psnr_db`, `ssim` | How close the stego image is to the cover (higher is better) |
| `bpp` | Payload bits per pixel |
| `raw_ber` | Share of carrier bits the attack flipped, before error correction |
| `recovered` | 1 if the exact payload came back |

Attacks (`bench/attacks.py`): JPEG at quality 95/85/75/60/50, Gaussian noise σ = 2, resize to 75% and back, crop 8 px.

Argon2 runs with cheap settings in the bench so that timings reflect the embedding itself.

## Results (v0.2.0, 8 sample photos)

[`results/summary.md`](results/summary.md), raw rows in [`results/results.csv`](results/results.csv).
Cells under each attack count photos whose payload was recovered exactly.

| Mode | Payload | bpp | PSNR (dB) | SSIM | none | JPEG 95 | JPEG 85 | JPEG 75 | JPEG 60 | JPEG 50 | noise σ2 | resize 75% | crop 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| lsbm | 10% | 0.290 | 61.1 | 0.9996 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| lsbm | 100% | 2.904 | 51.1 | 0.9954 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| qim | 10% | 0.097 | 50.6 | 0.9954 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| qim | 100% | 0.966 | 40.7 | 0.9533 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| robust | 10% | 0.008 | 48.0 | 0.9907 | 8/8 | 8/8 | 8/8 | 8/8 | 8/8 | 4/8 | 8/8 | 3/8 | 0/8 |
| robust | 100% | 0.079 | 39.1 | 0.9309 | 8/8 | 8/8 | 8/8 | 8/8 | 8/8 | 2/8 | 8/8 | 1/8 | 0/8 |

Raw bit error rate for robust mode: 0.00% (JPEG 95), 0.03% (85), 0.16% (75), 0.24% (60), 1.90% (50), 2.30% (resize).

**Findings**

- The lossless modes hold 12–37× more data but lose everything to any recompression, noise or resizing.
- Robust mode survives JPEG down to quality 60 and mild noise on every photo, at up to 0.08 bits per pixel (about 9.9 KB per megapixel).
- Cropping breaks every mode: it shifts the 8×8 block grid. Resizing breaks most robust payloads for the same reason. Fixing this needs a synchronization template (phase 5).
- An early version of the robust mode only moved coefficients that decoded wrongly; those that decoded right by chance were left near the decision boundary, and JPEG 75 flipped 5–11% of bits. Moving every carrier to its lattice centre cut that to 0.16%.

## Next (phase 5)

- Steganalysis: chi-square, RS analysis, SRM features with an ensemble classifier.
- Adaptive embedding costs (HILL / S-UNIWARD style) for a stealth mode.
- Resynchronization after cropping and resizing.
- BOSSbase / ALASKA2 for standard comparisons.
