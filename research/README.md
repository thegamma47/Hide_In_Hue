# Research

Measurement code for the HideInHue embedding modes: how much they hold, how much they change the picture,
what survives, and how easily they are detected. Everything uses the same engine that the app runs.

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

## Robustness results (v0.3.0, 8 sample photos)

[`results/summary.md`](results/summary.md), raw rows in [`results/results.csv`](results/results.csv).
Cells under each attack count photos whose payload was recovered exactly.

| Mode | Payload | bpp | PSNR (dB) | SSIM | none | JPEG 95 | JPEG 85 | JPEG 75 | JPEG 60 | JPEG 50 | noise σ2 | resize 75% | crop 8 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| lsbm | 10% | 0.290 | 61.1 | 0.9996 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| lsbm | 100% | 2.904 | 51.1 | 0.9954 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| stealth | 10% | 0.072 | 71.3 | 1.0000 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| stealth | 100% | 0.723 | 59.6 | 0.9997 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| qim | 10% | 0.097 | 50.6 | 0.9954 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| qim | 100% | 0.966 | 40.7 | 0.9533 | 8/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| robust | 10% | 0.008 | 48.1 | 0.9908 | 8/8 | 8/8 | 8/8 | 8/8 | 8/8 | 4/8 | 8/8 | 3/8 | 0/8 |
| robust | 100% | 0.079 | 39.1 | 0.9311 | 8/8 | 8/8 | 8/8 | 8/8 | 8/8 | 2/8 | 8/8 | 1/8 | 0/8 |

Raw bit error rate for robust mode: 0.01% (JPEG 95), 0.02% (85), 0.17% (75), 0.24% (60), 1.92% (50), 2.33% (resize).

**Findings**

- The lossless modes hold 9–37× more data but lose everything to any recompression, noise or resizing.
- Stealth mode changes the picture least of all: PSNR 59.6 dB even at full capacity.
- Robust mode survives JPEG down to quality 60 and mild noise on every photo, at up to 0.08 bits per pixel (about 9.9 KB per megapixel).
- Cropping breaks every mode: it shifts the 8×8 block grid. Resizing breaks most robust payloads for the same reason. Fixing this needs a synchronization template; it is future work.
- An early version of the robust mode only moved coefficients that decoded wrongly; those that decoded right by chance were left near the decision boundary, and JPEG 75 flipped 5–11% of bits. Moving every carrier to its lattice centre cut that to 0.16%.

## Steganalysis

```bash
python research/steganalysis/run_steganalysis.py                              # scikit-image photos
python research/steganalysis/run_steganalysis.py --images BOSSbase_1.01 --tile 512
```

Three detectors (`steganalysis/`):

| Detector | What it looks for |
| --- | --- |
| Chi-square attack (`detectors.chi_square_p`) | Equalised counts of value pairs (2k, 2k+1), left by LSB replacement |
| RS analysis (`detectors.rs_estimate`) | Estimates the share of values carrying LSB-replacement data |
| SPAM-686 + linear classifier (`spam.py`) | How neighbouring pixel differences depend on each other; trained per method and payload |

The classifier is trained and tested with folds split by source photo, so no photo is in both training
and test data. **P_E** is its error rate at the best threshold: 0 means always caught, 0.5 means no better
than guessing. Payloads are plaintext bits per pixel; the header and error correction come on top.

### Results (v0.3.0, 304 tiles of 128 × 128 from 9 photos)

[`results/steganalysis.md`](results/steganalysis.md), raw rows in [`results/steganalysis.csv`](results/steganalysis.csv).

| Method | Payload (bpp) | Values changed | RS estimate (cover → stego) | SPAM P_E |
| --- | --- | --- | --- | --- |
| LSB replacement (baseline) | 0.03 | 0.50% | 0.047 → 0.053 | 0.452 |
| LSB replacement (baseline) | 0.1 | 1.67% | 0.047 → 0.071 | 0.416 |
| LSB replacement (baseline) | 0.3 | 5.00% | 0.047 → 0.131 | 0.377 |
| lsbm | 0.03 | 1.12% | 0.047 → 0.048 | 0.426 |
| lsbm | 0.1 | 2.28% | 0.047 → 0.048 | 0.398 |
| lsbm | 0.3 | 5.75% | 0.047 → 0.051 | 0.349 |
| **stealth** | 0.03 | 0.40% | 0.047 → 0.047 | **0.474** |
| **stealth** | 0.1 | 0.84% | 0.047 → 0.047 | **0.490** |
| **stealth** | 0.3 | 2.40% | 0.047 → 0.048 | **0.461** |
| qim | 0.03 | 5.84% | 0.047 → 0.055 | 0.357 |
| qim | 0.1 | 11.89% | 0.047 → 0.064 | 0.270 |
| qim | 0.3 | 29.92% | 0.047 → 0.092 | 0.276 |
| robust | 0.03 | 81.83% | 0.047 → 0.104 | 0.186 |

A second run with another seed moved P_E by at most 0.02.

**Findings**

- **Stealth is close to undetectable here:** P_E 0.46–0.49 at every payload, against 0.35–0.43 for
  `lsbm`. Syndrome-trellis coding needs fewer changes (0.84% of values against 2.28% at 0.1 bpp), and
  HILL costs put them where texture hides them.
- RS analysis catches LSB replacement and grows with its payload (0.047 → 0.131 at 0.3 bpp). It barely
  moves for the ±1 modes (`lsbm`, `stealth`).
- The chi-square attack only fires when nearly every value is used sequentially; at these payloads it
  detected nothing, so it is left out of the table.
- `qim` and `robust` are the easiest to detect: they move many pixels (robust rewrites whole 8 × 8 blocks).
  Robustness and undetectability pull in opposite directions.
- On 128 × 128 tiles the 53-byte header is a large share of a small payload, which is why `lsbm` changes
  more values than LSB replacement at 0.03 bpp.

**Limits:** 9 source photos is a small, unusual set (two are medical and one astronomical). SPAM is a
2010 feature set; rich models (SRM) and CNN detectors such as SRNet are stronger. Run on BOSSbase or
ALASKA2 before drawing firm conclusions.

## Next

- Resynchronization after cropping and resizing for the robust mode.
- Stronger detectors: SRM features with an ensemble classifier, and a CNN (SRNet).
- BOSSbase / ALASKA2 runs for comparison with published results.
