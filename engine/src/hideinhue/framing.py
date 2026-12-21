"""Byte layouts: the payload envelope, the hidden header, error correction and bits.

Hidden stream = RS(header) || RS(ciphertext)

Header (37 bytes before error correction)::

    magic      2  b"HH"
    version    1
    mode       1  embedding mode id
    body_nsym  1  Reed-Solomon parity bytes per 255-byte block of the body
    salt      16  Argon2id salt for the encryption key
    nonce     12  AES-GCM nonce
    ct_len     4  ciphertext length in bytes (big endian, includes GCM tag)

Plaintext envelope (encrypted, so the server never sees it)::

    kind       1  0 = UTF-8 text, 1 = file
    name_len   1
    name       name_len bytes of UTF-8 (files only)
    data       the rest
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

import numpy as np
from reedsolo import ReedSolomonError, RSCodec

from .crypto import NONCE_LEN, SALT_LEN

MAGIC = b"HH"
VERSION = 1
HEADER_FMT = f">2sBBB{SALT_LEN}s{NONCE_LEN}sI"
HEADER_LEN = struct.calcsize(HEADER_FMT)  # 37
HEADER_NSYM = 16
HEADER_ENCODED_LEN = HEADER_LEN + HEADER_NSYM  # one RS block
HEADER_BITS = HEADER_ENCODED_LEN * 8

RS_BLOCK = 255

KIND_TEXT = 0
KIND_FILE = 1


class FramingError(Exception):
    """The hidden stream could not be decoded."""


@dataclass(frozen=True)
class Header:
    mode: int
    body_nsym: int
    salt: bytes
    nonce: bytes
    ct_len: int
    version: int = VERSION

    def pack(self) -> bytes:
        return struct.pack(
            HEADER_FMT, MAGIC, self.version, self.mode, self.body_nsym, self.salt, self.nonce, self.ct_len
        )

    @classmethod
    def unpack(cls, raw: bytes) -> "Header":
        magic, version, mode, body_nsym, salt, nonce, ct_len = struct.unpack(HEADER_FMT, raw)
        if magic != MAGIC:
            raise FramingError("Bad magic.")
        if version != VERSION:
            raise FramingError(f"Unsupported format version {version}.")
        if not 0 <= body_nsym < RS_BLOCK - 1:
            raise FramingError("Bad error-correction setting.")
        return cls(mode=mode, body_nsym=body_nsym, salt=salt, nonce=nonce, ct_len=ct_len, version=version)

    def aad(self) -> bytes:
        """Associated data bound into the GCM tag, so header fields cannot be swapped."""
        return struct.pack(">2sBBB", MAGIC, self.version, self.mode, self.body_nsym)


# ---------------------------------------------------------------- envelope


@dataclass(frozen=True)
class Payload:
    data: bytes
    kind: int = KIND_TEXT
    filename: str | None = None

    @classmethod
    def from_text(cls, text: str) -> "Payload":
        return cls(text.encode("utf-8"), KIND_TEXT)

    @classmethod
    def from_file(cls, data: bytes, filename: str) -> "Payload":
        return cls(data, KIND_FILE, filename)

    @property
    def text(self) -> str:
        if self.kind != KIND_TEXT:
            raise ValueError("Payload is a file, not text.")
        return self.data.decode("utf-8")

    def pack(self) -> bytes:
        name = (self.filename or "").encode("utf-8") if self.kind == KIND_FILE else b""
        if len(name) > 255:
            raise ValueError("File name is longer than 255 bytes.")
        return bytes([self.kind, len(name)]) + name + self.data

    @classmethod
    def unpack(cls, raw: bytes) -> "Payload":
        if len(raw) < 2:
            raise FramingError("Envelope too short.")
        kind, name_len = raw[0], raw[1]
        if kind not in (KIND_TEXT, KIND_FILE) or len(raw) < 2 + name_len:
            raise FramingError("Malformed envelope.")
        name = raw[2 : 2 + name_len].decode("utf-8") if kind == KIND_FILE else None
        return cls(bytes(raw[2 + name_len :]), kind, name)

    def overhead(self) -> int:
        return len(self.pack()) - len(self.data)


# ---------------------------------------------------------- error correction


def rs_encoded_len(data_len: int, nsym: int) -> int:
    if nsym == 0:
        return data_len
    per_block = RS_BLOCK - nsym
    blocks = -(-data_len // per_block)
    return data_len + blocks * nsym


def rs_max_data_len(encoded_len: int, nsym: int) -> int:
    """Largest data length whose encoding fits in ``encoded_len`` bytes."""
    if nsym == 0:
        return encoded_len
    full, rest = divmod(encoded_len, RS_BLOCK)
    return full * (RS_BLOCK - nsym) + max(0, rest - nsym)


def rs_encode(data: bytes, nsym: int) -> bytes:
    if nsym == 0:
        return bytes(data)
    return bytes(RSCodec(nsym, nsize=RS_BLOCK).encode(data))


def rs_decode(data: bytes, nsym: int) -> bytes:
    if nsym == 0:
        return bytes(data)
    try:
        return bytes(RSCodec(nsym, nsize=RS_BLOCK).decode(data)[0])
    except ReedSolomonError as exc:
        raise FramingError("Too many errors to correct.") from exc


# ----------------------------------------------------------------- bits


def bytes_to_bits(data: bytes) -> np.ndarray:
    return np.unpackbits(np.frombuffer(data, dtype=np.uint8))


def bits_to_bytes(bits: np.ndarray) -> bytes:
    return np.packbits(bits.astype(np.uint8)).tobytes()
