"""Public API: capacity, embed, extract."""

from __future__ import annotations

import os
from dataclasses import dataclass

import numpy as np

from . import crypto
from .framing import (
    HEADER_BITS,
    HEADER_NSYM,
    FramingError,
    Header,
    Payload,
    bits_to_bytes,
    bytes_to_bits,
    rs_decode,
    rs_encode,
    rs_encoded_len,
    rs_max_data_len,
)
from .modes import MODES, MODES_BY_ID, Mode, get_mode
from .positions import carrier_order


class CapacityError(Exception):
    """The payload does not fit in the cover image with this mode."""


class ExtractError(Exception):
    """No hidden data was found, or the passphrase is wrong."""


class EmbedError(Exception):
    """Embedding could not be verified (should not happen; please report)."""


@dataclass(frozen=True)
class Capacity:
    mode: str
    carriers: int
    pixels: int
    max_payload_bytes: int

    @property
    def bits_per_pixel(self) -> float:
        return self.carriers / max(1, self.pixels)


def _check_image(image: np.ndarray) -> np.ndarray:
    if image.dtype != np.uint8 or image.ndim != 3 or image.shape[2] != 3:
        raise ValueError("Image must be a uint8 array of shape (height, width, 3).")
    return image


def capacity(image: np.ndarray, mode: str = "lsbm", body_nsym: int | None = None) -> Capacity:
    """How many bytes of plaintext (text or file data, excluding a file name) fit."""
    _check_image(image)
    m = get_mode(mode)
    nsym = m.default_nsym if body_nsym is None else body_nsym
    carriers = m.n_carriers(image)
    body_bytes = max(0, (carriers - HEADER_BITS) // 8)
    ct_len = rs_max_data_len(body_bytes, nsym)
    payload = max(0, ct_len - crypto.TAG_LEN - 2)  # GCM tag + envelope kind/name_len
    return Capacity(m.name, carriers, image.shape[0] * image.shape[1], payload)


def embed(
    cover: np.ndarray,
    payload: Payload | str | bytes,
    passphrase: str,
    mode: str = "lsbm",
    *,
    body_nsym: int | None = None,
    kdf: crypto.KdfParams = crypto.DEFAULT_KDF,
) -> np.ndarray:
    """Encrypt ``payload`` and hide it in a copy of ``cover``. Returns the stego image.

    Save the result losslessly (PNG). The receiver needs only the passphrase.
    """
    image = np.array(_check_image(cover), dtype=np.uint8, copy=True, order="C")
    if isinstance(payload, str):
        payload = Payload.from_text(payload)
    elif isinstance(payload, (bytes, bytearray)):
        payload = Payload.from_file(bytes(payload), "payload.bin")

    m = get_mode(mode)
    nsym = m.default_nsym if body_nsym is None else body_nsym

    # Encrypt.
    salt = os.urandom(crypto.SALT_LEN)
    key = crypto.derive_encryption_key(passphrase, salt, kdf)
    plaintext = payload.pack()
    ct_len = len(plaintext) + crypto.TAG_LEN
    header = Header(mode=m.mode_id, body_nsym=nsym, salt=salt, nonce=b"\0" * crypto.NONCE_LEN, ct_len=ct_len)
    nonce, ciphertext = crypto.encrypt(plaintext, key, header.aad())
    header = Header(mode=m.mode_id, body_nsym=nsym, salt=salt, nonce=nonce, ct_len=len(ciphertext))

    # Frame and error-correct.
    stream = rs_encode(header.pack(), HEADER_NSYM) + rs_encode(ciphertext, nsym)
    bits = bytes_to_bits(stream)

    n = m.n_carriers(image)
    if len(bits) > n:
        cap = capacity(image, m.name, nsym)
        raise CapacityError(
            f"Payload needs {len(plaintext) - 2} bytes but this image holds at most "
            f"{cap.max_payload_bytes} bytes in {m.name} mode."
        )

    # Choose carriers with the key and write.
    seed = crypto.derive_position_seed(passphrase, kdf)
    idx = carrier_order(seed, n, m.mode_id)[: len(bits)]
    m.write(image, idx, bits, np.random.default_rng())

    if not np.array_equal(m.read(image, idx), bits):
        raise EmbedError("Verification after embedding failed.")
    return image


def _try_mode(image: np.ndarray, m: Mode, seed: bytes, passphrase: str, kdf: crypto.KdfParams) -> Payload:
    n = m.n_carriers(image)
    if n < HEADER_BITS:
        raise FramingError("Image too small.")
    order = carrier_order(seed, n, m.mode_id)
    raw_header = bits_to_bytes(m.read(image, order[:HEADER_BITS]))
    header = Header.unpack(rs_decode(raw_header, HEADER_NSYM))
    if header.mode != m.mode_id:
        raise FramingError("Mode mismatch.")
    body_len = rs_encoded_len(header.ct_len, header.body_nsym)
    end = HEADER_BITS + body_len * 8
    if end > n:
        raise FramingError("Declared length exceeds image.")
    body = rs_decode(bits_to_bytes(m.read(image, order[HEADER_BITS:end])), header.body_nsym)
    key = crypto.derive_encryption_key(passphrase, header.salt, kdf)
    plaintext = crypto.decrypt(body, key, header.nonce, header.aad())
    return Payload.unpack(plaintext)


def extract(
    stego: np.ndarray,
    passphrase: str,
    mode: str | None = None,
    *,
    kdf: crypto.KdfParams = crypto.DEFAULT_KDF,
) -> Payload:
    """Find and decrypt the hidden payload. Tries every mode unless ``mode`` is given.

    Raises ExtractError if nothing is found; a wrong passphrase gives no partial output.
    """
    image = np.ascontiguousarray(_check_image(stego))
    seed = crypto.derive_position_seed(passphrase, kdf)
    modes = [get_mode(mode)] if mode else list(MODES.values())
    for m in modes:
        try:
            return _try_mode(image, m, seed, passphrase, kdf)
        except (FramingError, crypto.DecryptionError):
            continue
    raise ExtractError("No hidden data found, or the passphrase is wrong.")


__all__ = [
    "MODES_BY_ID",
    "Capacity",
    "CapacityError",
    "EmbedError",
    "ExtractError",
    "Payload",
    "capacity",
    "embed",
    "extract",
]
