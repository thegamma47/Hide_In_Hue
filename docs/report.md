# Hide In Hue: encrypted, adaptive and robust image steganography, end to end in the browser

## Summary

Hide In Hue hides an encrypted message or file inside an ordinary photo. Only someone with the
passphrase can find it, and the photo looks unchanged. This report describes version 2, a rewrite of
an internship prototype into three parts:

- a Python engine with four embedding modes;
- a measurement and steganalysis bench;
- a web app whose browser does all the cryptography, so the server never sees a message or
  passphrase.

Main results:

- **Confidentiality** comes from AES-256-GCM with Argon2id key derivation, not from hiding alone. A
  wrong passphrase reveals nothing, and tampering is detected.
- **Four modes cover different needs:**
  - `lsbm` holds the most: 3 bits per pixel.
  - `stealth` is the hardest to detect. Its changes go into textured areas, chosen by HILL costs with
    syndrome-trellis codes.
  - `robust` survives JPEG recompression down to quality 60.
  - `qim` is the original scheme, kept and fixed.
- **Detection:** a SPAM-686 classifier was trained to find each mode. Against `stealth` it did barely
  better than guessing, with error rates of 0.46–0.49 (0.5 is a coin toss). Against `lsbm` the error
  rate was 0.35–0.43, and against `robust` 0.19.
- **Robustness:** `robust` recovered every payload after JPEG at quality 60–95 and after mild noise.
  At quality 50 it recovered 2 to 4 of 8, and after resizing 1 to 3 of 8. Cropping defeats every mode.
- **One format, two engines:** a TypeScript port reproduces the Python engine bit for bit, including
  NumPy's random generator. Pictures made in either one open in the other. In the deployed app the
  passphrase and message never leave the user's device; tests record every request to check this.

## 1. Where it started

The original HideInHue backend (a Node prototype) embedded a message in image luma with quantization
index modulation and derived "positions" from a key. Reviewing it found three problems:

1. **The key didn't choose the positions.** The key-derived values were ignored, and data always
   went into the first pixels of each segment. Anyone who knew the scheme could read the bits.
2. **There was no encryption or integrity check.** Hidden bits were the plaintext.
3. **Nothing was measured:** not capacity, image quality, robustness or detectability.

Version 2 keeps the idea (a picture carries a secret only the passphrase holder can read) and
rebuilds everything under it.

## 2. Goals and threat model

| Goal | How | Not covered |
| --- | --- | --- |
| Nobody without the passphrase can read the message | AES-256-GCM, key from Argon2id (64 MiB, 3 passes) and a random salt | Weak passphrases; offline guessing is slowed by Argon2id but not prevented |
| Tampering is detected | GCM authentication tag; header fields bound as associated data | — |
| The picture doesn't reveal that it carries a message | `stealth` mode; key-driven, spread-out positions | Strong modern detectors (SRNet) were not tested; small payloads help |
| The message survives chat-app recompression | `robust` mode with Reed-Solomon coding | Cropping and resizing |
| The service operator can't read messages | All cryptography runs in the browser; the server stores finished pictures | Metadata (who, when, size); a malicious server could ship altered JavaScript |

## 3. Format

The same byte layout is used by both engines.

### 3.1 Keys

Two keys come from one passphrase:

- **Position seed:** Argon2id with a fixed public salt (`hideinhue/pos/v1`). The receiver needs it
  before reading anything, so it can't use a random salt.
- **Encryption key:** Argon2id with a random 16-byte salt that is stored in the hidden header. A
  fresh salt and nonce per message mean a key and nonce pair is never reused.

### 3.2 Hidden stream

```
stream = RS16(header) || RS_n(ciphertext)

header (37 bytes)  = "HH" | version | mode | body_nsym | salt[16] | nonce[12] | ct_len[4, big endian]
plaintext envelope = kind (text/file) | name_len | name | data
ciphertext         = AES-256-GCM(key, nonce, envelope, aad = "HH" | version | mode | body_nsym)
```

Reed-Solomon over GF(2^8) protects the header (16 parity bytes) and the body (`body_nsym` per
255-byte block: 8 for lossless modes, 64 for `robust`).

### 3.3 Carrier order

Each mode turns the picture into a flat list of carriers, for example every R, G and B value. A
permutation of all carriers comes from `sha256("hideinhue/order/v1" | mode | seed)`: that hash seeds
NumPy's PCG64, and its Fisher-Yates shuffle orders the carriers. The header goes in the first
carriers along this order and the body right after. Every carrier is used at most once, and changes
spread over the whole picture.

PCG64 is not a cryptographic generator. Secrecy rests on AES-GCM; the shuffle only spreads changes.

## 4. Embedding modes

| Mode | Carriers | Capacity | How |
| --- | --- | --- | --- |
| `lsbm` | every R, G, B value | 3 bits/pixel | ±1 LSB matching: a wrong LSB moves the value up or down at random, which leaves no pair-of-values artefact |
| `stealth` | every R, G, B value | up to 0.75 bits/pixel | HILL cost per value (Li et al., 2014); syndrome-trellis codes (Filler et al., 2011; h = 7) pick the cheapest set of ±1 changes that encodes the message |
| `qim` | luma of each pixel | 1 bit/pixel | QIM with step 8; the change is spread over R, G, B to keep hue |
| `robust` | 7 mid-frequency DCT coefficients of each 8 × 8 luma block | 7 bits per 64 pixels | QIM with step 28 in the JPEG DCT basis; every carrier is moved to the centre of its lattice cell |

The `stealth` receiver doesn't need the costs. It reads the LSB of every carrier in key order and
multiplies by the code's parity-check matrix. The header uses a fixed 8 carriers per bit. The body
spreads over all remaining carriers at `w = carriers / bits`, at least 4, so smaller messages are
harder to detect.

One design finding mattered for `robust`. The first version moved only coefficients that read wrongly,
so those that read correctly by chance stayed near the decision boundary, and JPEG at quality 75
flipped 5–11% of bits. Moving every carrier to the centre of its lattice cell cut that to 0.16%.

## 5. Evaluation

All numbers come from `research/` and can be regenerated with the commands in its README.

### 5.1 Quality and robustness

The test set was 8 photos from scikit-image, with random payloads at 10% and 100% of capacity. Each
attack column counts the photos whose payload came back exactly.

| Mode | Payload | bpp | PSNR (dB) | SSIM | JPEG 85 | JPEG 60 | JPEG 50 | Noise σ 2 | Resize 75% | Crop 8 px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| lsbm | 100% | 2.904 | 51.1 | 0.9954 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| stealth | 100% | 0.723 | 59.6 | 0.9997 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| qim | 100% | 0.966 | 40.7 | 0.9533 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 | 0/8 |
| robust | 10% | 0.008 | 48.1 | 0.9908 | 8/8 | 8/8 | 4/8 | 8/8 | 3/8 | 0/8 |
| robust | 100% | 0.079 | 39.1 | 0.9311 | 8/8 | 8/8 | 2/8 | 8/8 | 1/8 | 0/8 |

`robust`'s raw bit error rate before error correction was 0.02% at JPEG 85, 0.24% at 60 and 1.92% at
50. Its 64 parity bytes per block absorb that up to about quality 60. Resizing and cropping move the
8 × 8 grid, which is the main open problem.

### 5.2 Detection

Three detectors were used:

- the chi-square attack (Westfeld and Pfitzmann, 1999);
- RS analysis (Fridrich, Goljan and Du, 2001);
- SPAM-686 features (Pevný, Bas and Fridrich, 2010) with a shrinkage LDA classifier.

The classifier was trained and tested on 304 tiles of 128 × 128 pixels from 9 photos. Folds were split
by source photo, so no photo was in both training and test data. P_E is the classifier's error rate at
its best threshold: 0.5 means guessing.

| Method | 0.03 bpp | 0.1 bpp | 0.3 bpp | Values changed at 0.1 bpp | RS estimate at 0.3 bpp (cover 0.047) |
| --- | --- | --- | --- | --- | --- |
| LSB replacement (baseline) | 0.452 | 0.416 | 0.377 | 1.67% | 0.131 |
| lsbm | 0.426 | 0.398 | 0.349 | 2.28% | 0.051 |
| **stealth** | **0.474** | **0.490** | **0.461** | **0.84%** | **0.048** |
| qim | 0.357 | 0.270 | 0.276 | 11.89% | 0.092 |
| robust | 0.186 | — | — | 81.83% at 0.03 bpp | 0.104 at 0.03 bpp |

A second run with another seed moved P_E by at most 0.02.

**What this shows:**

- Adaptive embedding works as the literature predicts. `stealth` changes fewer values than `lsbm` and
  puts the changes where texture hides them. Its error rate stays near 0.5 at every payload tested.
- RS analysis catches LSB replacement but hardly moves for the ±1 modes.
- Robustness and undetectability pull against each other. `robust` rewrites whole blocks, and even a
  weak classifier finds it.
- On small tiles the 53-byte header is a large share of a small payload. That is why `lsbm` changes
  more values than LSB replacement at 0.03 bpp.

## 6. The browser engine

Moving the cryptography into the browser means the server can't read messages even while it handles
them. That requires a second implementation that agrees with the first bit for bit. It lives in
`web/src/engine/`:

- **Primitives:**
  - Argon2id runs as WebAssembly through `hash-wasm`.
  - AES-GCM and SHA-256 use WebCrypto.
  - Reed-Solomon is reimplemented and checked against `reedsolo`'s output.
- **NumPy's randomness, ported exactly:**
  - SeedSequence's hash mixing, the PCG64 128-bit LCG with XSL-RR output, and the buffered 32-bit
    draws.
  - The masked-rejection interval sampling that `Generator.shuffle` uses, and Lemire's method for
    `integers`, which fixes the syndrome-trellis submatrices.
  - The 128-bit arithmetic runs on eight 16-bit limbs held as plain numbers, which is several times
    faster than BigInt.
- **Exact pixels:**
  - Pictures are decoded with colour management and alpha premultiplication switched off.
  - Pictures are written as PNG from an opaque canvas.
  - Real Chromium confirmed that both steps are lossless.
- **Verification:**
  - 30 tests compare the port with reference values from the Python engine, and the two engines open
    each other's pictures in all four modes.
  - The same checks then passed in a real browser against the deployed stack, while a page-level
    hook recorded every request body.
- **Performance** on a 2000 × 1500 cover (larger covers are scaled down to 3 MP):
  - Hiding takes about 1–2 s, or 8–11 s for `stealth`, whose trellis search takes about 1.15 billion
    steps.
  - Opening takes 1–3.6 s.
  - Argon2id's 64 MiB cost is a deliberate share of this.

## 7. System

```
Browser (React)                                 Server (FastAPI)                Storage
 ├─ Web Worker: Argon2id, AES-GCM,       PNG ►   /api/messages/upload    ──►    PostgreSQL (metadata)
 │   RS, shuffle, modes, metrics                 /api/messages/{id}/image ◄──   volume or S3 (PNGs)
 └─ /local: no account, nothing sent             auth, inbox, admin
```

- **Sessions:** a signed JWT in an `HttpOnly`, `SameSite=Strict`, `Secure` cookie. Passwords are
  hashed with Argon2id, and login and sign-up are rate limited.
- **Access:** only the sender and the recipient can see a message; anyone else gets 404.
- **Uploads:** must be PNGs and are re-encoded before storage, which drops metadata chunks.
- **Old endpoints:** the server-side hiding endpoints that take a passphrase are off by default.
- **Headers:** a strict Content-Security-Policy (`script-src 'self' 'wasm-unsafe-eval'`,
  `frame-ancestors 'none'`) and HSTS.
- **Deployment:** Docker Compose with PostgreSQL and Caddy for automatic HTTPS (`deploy/`,
  `docs/deploy.md`). It was tested end to end locally.

### 7.1 End-to-end keys

Earlier versions locked each message with a passphrase that the sender had to pass on some other way.
That was awkward, and the side channel was the weakest link. Messages between accounts are now locked
with keys that only the two people's browsers hold, as in end-to-end encrypted chat apps. The
stego format did not change: the engine still hides with a "passphrase", which is now a random secret.

- **Account keys.** At sign-up the browser runs Argon2id (64 MiB, 3 passes) on the password, salted
  with a hash of the email. HKDF-SHA256 splits the result into a *login key*, sent to the server in
  place of the password (and hashed again there), and a *wrap key*, which never leaves the browser.
  The browser makes an ECDH P-256 key pair and stores the private key on the server only encrypted
  with the wrap key (AES-256-GCM). Knowing the login key, or its hash, does not give the wrap key.
- **On each device** the private key is unwrapped at login and kept as a non-extractable WebCrypto
  key in IndexedDB, so scripts can use it but not read it. Logging out deletes it; a new device asks
  for the password once.
- **Each message** is hidden with a fresh 256-bit secret. The secret is sealed to the recipient's
  public key and, separately, to the sender's (for the Sent folder): a one-time ECDH key pair,
  HKDF-SHA256 over the shared secret (salted with both public keys) and AES-256-GCM. The two 125-byte
  boxes travel with the message. An extra passphrase can be added on top, in which case the picture
  needs both.
- **Older accounts** log in once the old way, then get keys and switch to the derived login key.
  Older messages still open with their passphrase.

What this protects: someone with the database and stored pictures, or the server operator reading
traffic, cannot open messages. What it does not: as in section 8, a malicious server could serve
altered JavaScript or hand out a fake public key. Comparing key fingerprints ("safety codes") would
catch the second. Passwords can't be reset without losing old messages, and a stolen private key
opens past messages too (no forward secrecy), which a ratcheting protocol such as Signal's would fix.

## 8. Limitations and future work

- **Geometric attacks.** Cropping and resizing break every mode. A synchronization template, or
  embedding in a resampling-invariant domain, would make `robust` usable on pictures that chat apps
  resize.
- **Stronger steganalysis.** SPAM is a 2010 feature set. Rich models (SRM with ensemble classifiers)
  and CNNs such as SRNet are much stronger. Standard datasets (BOSSbase, ALASKA2) are needed before
  comparing with published numbers. The 9-photo set here is small and unusual.
- **JPEG-domain adaptive mode.** `stealth` is for lossless pictures. A J-UNIWARD-style mode would
  hide adaptively in JPEG files themselves.
- **Trusting the web app.** A malicious server could ship altered JavaScript. Options are a signed
  installable app, a browser extension, or the Python CLI, which reads and writes the same format.
- **Metadata.** The server learns who sent a picture to whom and when.
- **Key verification and recovery.** Safety codes to compare public keys in person, a recovery key
  printed at sign-up so a forgotten password doesn't lose old messages, and forward secrecy.
- **Engineering:** database migrations (Alembic) before the first schema change; moving the trellis
  search to WebAssembly would make `stealth` faster on phones.

## 9. Reproducing

```bash
pip install -e "engine[dev]" -e "api[dev]" && pytest -q engine api           # engine and API tests
cd web && npm ci && HIH_INTEROP=1 npm test                                    # browser engine + interop
pip install -r research/requirements.txt
python research/bench/run_bench.py                                            # quality and robustness
python research/steganalysis/run_steganalysis.py                              # detection
```

## References

- Biryukov, Dinu, Khovratovich, Josefsson. *Argon2 Memory-Hard Function for Password Hashing and
  Proof-of-Work Applications.* RFC 9106, 2021.
- Chen, Wornell. *Quantization index modulation: a class of provably good methods for digital
  watermarking and information embedding.* IEEE Trans. Information Theory, 2001.
- Filler, Judas, Fridrich. *Minimizing additive distortion in steganography using syndrome-trellis
  codes.* IEEE Trans. Information Forensics and Security, 2011.
- Fridrich, Goljan, Du. *Reliable detection of LSB steganography in color and grayscale images.* ACM
  Workshop on Multimedia and Security, 2001.
- Fridrich, Kodovský. *Rich models for steganalysis of digital images.* IEEE Trans. Information
  Forensics and Security, 2012.
- Li, Wang, Huang, Li. *A new cost function for spatial image steganography* (HILL). IEEE ICIP, 2014.
- Pevný, Bas, Fridrich. *Steganalysis by subtractive pixel adjacency matrix.* IEEE Trans. Information
  Forensics and Security, 2010.
- Westfeld, Pfitzmann. *Attacks on steganographic systems.* Information Hiding Workshop, 1999.
- Boroumand, Chen, Fridrich. *Deep residual network for steganalysis of digital images* (SRNet). IEEE
  Trans. Information Forensics and Security, 2019.
- Bas, Filler, Pevný. *"Break our steganographic system": the ins and outs of organizing BOSS.*
  Information Hiding, 2011.
- Cogranne, Giboulot, Bas. *ALASKA#2: Challenging academic research on steganalysis with realistic
  images.* IEEE WIFS, 2020.
