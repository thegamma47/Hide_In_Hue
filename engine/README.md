# hideinhue engine

Python library and command-line tool that encrypts a message or file and hides it in an image.

## Install

```bash
cd engine
pip install -e ".[dev]"
```

## Command line

```bash
hideinhue capacity photo.jpg
hideinhue embed photo.jpg stego.png -m "meet at 6"          # asks for a passphrase
hideinhue embed photo.jpg stego.png -f report.pdf --mode qim
hideinhue embed photo.jpg stego.png -m "meet at 6" --mode stealth
hideinhue embed photo.jpg stego.jpg -m "meet at 6" --mode robust   # survives JPEG recompression
hideinhue extract stego.png                                  # prints text, or writes the file
```

The passphrase can also come from the `HIDEINHUE_PASSPHRASE` environment variable.
Save `lsbm`, `stealth` and `qim` output as PNG: JPEG destroys their data. `robust` output can be saved as JPEG
and survives later recompression down to quality 60, as long as the image is not cropped or resized.

## Python

```python
from hideinhue import embed, extract, capacity, image_io

cover = image_io.load("photo.jpg")
print(capacity(cover, "lsbm").max_payload_bytes)

stego = embed(cover, "meet at 6", "a long passphrase", mode="lsbm")
image_io.save("stego.png", stego)

print(extract(image_io.load("stego.png"), "a long passphrase").text)
```

## How it works

1. **Encrypt:** AES-256-GCM. The key comes from the passphrase through Argon2id with a random salt.
2. **Frame:** a 37-byte header (version, mode, salt, nonce, length), then the ciphertext.
3. **Error correction:** Reed-Solomon on the header (16 parity bytes) and body (8 per 255-byte block,
   64 in robust mode).
4. **Choose carriers:** a passphrase-seeded shuffle of every carrier. No carrier is used twice, and the
   changes are spread over the whole image. Stealth mode then uses syndrome-trellis codes, so it changes
   only the cheapest carriers and the receiver still reads them all without knowing which changed.
5. **Embed:** one bit per carrier, then read back to verify.

| Mode | Carrier | Capacity | Notes |
| --- | --- | --- | --- |
| `lsbm` | each R, G, B value | 3 bits per pixel | ±1 LSB matching; resists chi-square and RS analysis |
| `stealth` | each R, G, B value | 0.75 bits per pixel | HILL costs + syndrome-trellis codes; changes go into texture; hardest to detect |
| `qim` | each pixel's luma | 1 bit per pixel | Original HideInHue scheme (luma QIM, step 8), fixed |
| `robust` | 7 mid-frequency DCT coefficients per 8×8 luma block | 7 bits per 64 pixels | QIM step 28; survives JPEG ≥ 60 |

Extraction tries every mode, so the receiver only needs the passphrase. A wrong passphrase raises
`ExtractError` and returns nothing.

## Measured on a 900 × 1061 photo (lossless modes)

| Mode | Payload | PSNR | SSIM |
| --- | --- | --- | --- |
| lsbm | 3.5 KB | 71.0 dB | 0.9999 |
| lsbm | 173 KB | 54.1 dB | 0.9972 |
| qim | 1.2 KB | 60.5 dB | 0.9993 |
| qim | 58 KB | 43.7 dB | 0.9705 |

Embedding and extraction each take under 1 second at these sizes. Robustness results for every mode
are in [`research/`](../research/).

## Tests

```bash
pytest -q
```
