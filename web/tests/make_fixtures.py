"""Reference values from the Python engine, for the TypeScript port's tests.

    python web/tests/make_fixtures.py      (writes web/tests/fixtures.json)

Every value the browser must reproduce bit for bit comes from here: NumPy's
seeding, PCG64 stream, shuffle and bounded integers, Reed-Solomon output,
Argon2id, and whole stego images in every mode.
"""

from __future__ import annotations

import base64
import hashlib
import json
from pathlib import Path

import numpy as np

from hideinhue import Payload, crypto, embed
from hideinhue.framing import rs_encode
from hideinhue.metrics import psnr, ssim
from hideinhue.modes import dct_qim, stc
from hideinhue.modes.stealth import hill_costs
from hideinhue.positions import carrier_order

OUT = Path(__file__).with_name("fixtures.json")
FAST = crypto.KdfParams(time_cost=1, memory_cost_kib=1024, parallelism=1)


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def cover(h: int, w: int, seed: int) -> np.ndarray:
    """A smooth gradient with texture in one corner, so stealth has somewhere to hide."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w]
    img = np.stack([x * 200 / w + 20, y * 180 / h + 40, (x + y) * 100 / (h + w) + 80], axis=2)
    img[: h // 2, : w // 2] += rng.normal(0, 18, (h // 2, w // 2, 3))
    return np.clip(np.round(img), 0, 255).astype(np.uint8)


def main() -> None:
    fx: dict = {}

    # NumPy seeding and PCG64.
    seeds = [0, 1, 12345, 2**64 + 7, int.from_bytes(hashlib.sha256(b"x").digest(), "big")]
    fx["seed_sequence"] = [
        {"seed": str(s), "state": [f"{v:016x}" for v in np.random.SeedSequence(s).generate_state(4, np.uint64)]}
        for s in seeds
    ]
    fx["pcg64"] = []
    for s in seeds:
        g = np.random.PCG64(s)
        fx["pcg64"].append({"seed": str(s), "u64": [f"{int(v):016x}" for v in g.random_raw(6)]})
    fx["integers"] = []
    for s, hi, n in [(5, 128, 40), (6, 7, 40), (7, 1000, 40)]:
        rng = np.random.default_rng(s)
        fx["integers"].append({"seed": s, "high": hi, "values": rng.integers(0, hi, size=n, dtype=np.int64).tolist()})
    fx["shuffle"] = []
    for s, n in [(11, 10), (12, 1000), (13, 70000)]:
        rng = np.random.default_rng(s)
        a = np.arange(n, dtype=np.uint32)
        rng.shuffle(a)
        fx["shuffle"].append({"seed": s, "n": n, "head": a[:20].tolist(), "sha256": hashlib.sha256(a.tobytes()).hexdigest()})
    fx["submatrix"] = {str(w): stc.submatrix(7, w).tolist() for w in (4, 5, 8, 13, 100, 4097)}

    # Key derivation and carrier order.
    seed = crypto.derive_position_seed("correct horse", FAST)
    fx["argon2"] = {
        "passphrase": "correct horse",
        "fast": {"time": FAST.time_cost, "memory_kib": FAST.memory_cost_kib},
        "position_seed": seed.hex(),
        "key_salt": "00112233445566778899aabbccddeeff",
        "key": crypto.derive_encryption_key("correct horse", bytes.fromhex("00112233445566778899aabbccddeeff"), FAST).hex(),
    }
    order = carrier_order(seed, 5000, 1)
    fx["carrier_order"] = {"n": 5000, "mode": 1, "head": order[:30].tolist(), "sha256": hashlib.sha256(order.astype(np.uint32).tobytes()).hexdigest()}

    # Reed-Solomon.
    rng = np.random.default_rng(3)
    fx["rs"] = []
    for length, nsym in [(37, 16), (100, 8), (600, 64), (300, 0)]:
        data = rng.integers(0, 256, length, dtype=np.uint8).tobytes()
        fx["rs"].append({"nsym": nsym, "data": b64(data), "encoded": b64(rs_encode(data, nsym))})

    # Costs and transforms.
    img = cover(24, 20, 4)
    fx["hill"] = {"h": 24, "w": 20, "rgb": b64(img.tobytes()), "costs_r": hill_costs(img[:, :, 0]).ravel()[::7].tolist()}
    big = cover(32, 40, 5)
    fx["dct"] = {
        "h": 32, "w": 40, "rgb": b64(big.tobytes()),
        "coefs": dct_qim._coefficients(big, np.arange(4))[:, :4, :4].ravel().tolist(),
    }
    noisy = np.clip(big.astype(int) + np.random.default_rng(9).integers(-3, 4, big.shape), 0, 255).astype(np.uint8)
    fx["metrics"] = {"other": b64(noisy.tobytes()), "psnr": psnr(big, noisy), "ssim": ssim(big, noisy)}

    # Whole stego images, one per mode.
    fx["stego"] = []
    for mode, (h, w) in {"lsbm": (40, 48), "stealth": (64, 64), "qim": (48, 48), "robust": (128, 128)}.items():
        c = cover(h, w, 7)
        text = f"Meet at the old mill at 6 ({mode})."
        stego = embed(c, Payload.from_text(text), "correct horse", mode, kdf=FAST)
        fx["stego"].append({"mode": mode, "h": h, "w": w, "text": text, "rgb": b64(stego.tobytes()), "cover": b64(c.tobytes())})
    fx["file_stego"] = {
        "h": 40, "w": 40, "name": "notes.txt", "data": b64(b"\x00\x01binary\xff"),
        "rgb": b64(embed(cover(40, 40, 8), Payload.from_file(b"\x00\x01binary\xff", "notes.txt"), "pw", "lsbm", kdf=FAST).tobytes()),
    }

    OUT.write_text(json.dumps(fx, indent=1) + "\n")
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
