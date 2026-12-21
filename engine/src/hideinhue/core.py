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
    if m.coded:
        body_bytes = m.max_body_bits(carriers, HEADER_BITS) // 8
    else:
        body_bytes = max(0, (carriers // m.repeat - HEADER_BITS) // 8)
    ct_len = rs_max_data_len(body_bytes, nsym)
    payload = max(0, ct_len - crypto.TAG_LEN - 2)  # GCM tag + envelope kind/name_len
    return Capacity(m.name, carriers, image.shape[0] * image.shape[1], payload)


@dataclass(frozen=True)
class EmbedInfo:
    """Details of one embedding, for measurement (see ``read_carriers``)."""

    mode: str
    stream_bytes: int  # header + body after error correction
    carriers_used: int  # stream bits x repeat


def _read_stream(image: np.ndarray, m: Mode, idx: np.ndarray) -> np.ndarray:
    """Read stream bits, majority-voting over each bit's repeated carriers."""
    raw = m.read(image, idx)
    if m.repeat == 1:
        return raw
    votes = raw.reshape(-1, m.repeat).sum(axis=1, dtype=np.int32)
    return (votes * 2 > m.repeat).astype(np.uint8)


def _decode(image: np.ndarray, m: Mode, order: np.ndarray) -> tuple[Header, bytes]:
    """Read and error-correct the header and ciphertext along ``order``."""
    if m.coded:
        if len(order) < m.header_carriers(HEADER_BITS):
            raise FramingError("Image too small.")
        raw_header = bits_to_bytes(m.extract_header(image, order, HEADER_BITS))
    else:
        if len(order) < HEADER_BITS * m.repeat:
            raise FramingError("Image too small.")
        raw_header = bits_to_bytes(_read_stream(image, m, order[: HEADER_BITS * m.repeat]))
    header = Header.unpack(rs_decode(raw_header, HEADER_NSYM))
    if header.mode != m.mode_id:
        raise FramingError("Mode mismatch.")
    body_bits = rs_encoded_len(header.ct_len, header.body_nsym) * 8
    if m.coded:
        if body_bits > m.max_body_bits(len(order), HEADER_BITS):
            raise FramingError("Declared length exceeds image.")
        raw_body = m.extract_body(image, order, HEADER_BITS, body_bits)
    else:
        end = (HEADER_BITS + body_bits) * m.repeat
        if end > len(order):
            raise FramingError("Declared length exceeds image.")
        raw_body = _read_stream(image, m, order[HEADER_BITS * m.repeat : end])
    body = rs_decode(bits_to_bytes(raw_body), header.body_nsym)
    return header, body


def embed_with_info(
    cover: np.ndarray,
    payload: Payload | str | bytes,
    passphrase: str,
    mode: str = "lsbm",
    *,
    body_nsym: int | None = None,
    kdf: crypto.KdfParams = crypto.DEFAULT_KDF,
) -> tuple[np.ndarray, EmbedInfo]:
    """Like ``embed``, and also returns an ``EmbedInfo``."""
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
    header_stream = rs_encode(header.pack(), HEADER_NSYM)
    body_stream = rs_encode(ciphertext, nsym)
    stream = header_stream + body_stream
    n = m.n_carriers(image)
    seed = crypto.derive_position_seed(passphrase, kdf)
    rng = np.random.default_rng()

    if m.coded:
        header_bits, body_bits = bytes_to_bits(header_stream), bytes_to_bits(body_stream)
        if len(body_bits) > m.max_body_bits(n, len(header_bits)):
            raise CapacityError(_too_big(image, m, nsym, plaintext))
        order = carrier_order(seed, n, m.mode_id)
        used = m.embed_coded(image, order, header_bits, body_bits, rng)
    else:
        # Repeat each bit when the mode asks for it, choose carriers with the key, write.
        bits = np.repeat(bytes_to_bits(stream), m.repeat)
        if len(bits) > n:
            raise CapacityError(_too_big(image, m, nsym, plaintext))
        order = carrier_order(seed, n, m.mode_id)
        idx = order[: len(bits)]
        m.write(image, idx, bits, rng)
        used = len(bits)

    # Verify. Directly written lossless modes must read back bit for bit; others must decode.
    if m.exact and not m.coded:
        ok = np.array_equal(m.read(image, idx), bits)
    else:
        try:
            ok = _decode(image, m, order) == (header, ciphertext)
        except FramingError:
            ok = False
    if not ok:
        raise EmbedError("Verification after embedding failed.")
    return image, EmbedInfo(m.name, len(stream), used)


def _too_big(image: np.ndarray, m: Mode, nsym: int, plaintext: bytes) -> str:
    cap = capacity(image, m.name, nsym)
    return (
        f"Payload needs {len(plaintext) - 2} bytes but this image holds at most "
        f"{cap.max_payload_bytes} bytes in {m.name} mode."
    )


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

    Save lossless modes as PNG. The receiver needs only the passphrase.
    """
    return embed_with_info(cover, payload, passphrase, mode, body_nsym=body_nsym, kdf=kdf)[0]


def read_carriers(
    image: np.ndarray, passphrase: str, mode: str, count: int, *, kdf: crypto.KdfParams = crypto.DEFAULT_KDF
) -> np.ndarray:
    """Raw bits of the first ``count`` carriers in key order, before voting or error correction.

    Compare a clean stego image with an attacked copy to get the raw bit error rate.
    """
    image = np.ascontiguousarray(_check_image(image))
    m = get_mode(mode)
    seed = crypto.derive_position_seed(passphrase, kdf)
    return m.read(image, carrier_order(seed, m.n_carriers(image), m.mode_id)[:count])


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
            header, ciphertext = _decode(image, m, carrier_order(seed, m.n_carriers(image), m.mode_id))
            key = crypto.derive_encryption_key(passphrase, header.salt, kdf)
            return Payload.unpack(crypto.decrypt(ciphertext, key, header.nonce, header.aad()))
        except (FramingError, crypto.DecryptionError):
            continue
    raise ExtractError("No hidden data found, or the passphrase is wrong.")


__all__ = [
    "MODES_BY_ID",
    "Capacity",
    "EmbedInfo",
    "CapacityError",
    "EmbedError",
    "ExtractError",
    "Payload",
    "capacity",
    "embed",
    "embed_with_info",
    "extract",
    "read_carriers",
]
