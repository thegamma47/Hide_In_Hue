"""Key derivation and authenticated encryption.

Two keys come from one passphrase:

* the *position seed*, derived with a fixed, public salt, decides which
  carriers (pixels or channel values) hold the data. The receiver needs it
  before anything has been read, so it cannot use a random salt.
* the *encryption key*, derived with a random salt that is stored in the
  hidden header, encrypts the payload with AES-256-GCM. A fresh salt and nonce
  per message mean the same passphrase never reuses a key/nonce pair.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from argon2.low_level import Type, hash_secret_raw
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

SALT_LEN = 16
NONCE_LEN = 12
KEY_LEN = 32
TAG_LEN = 16

# Public, fixed salt for the position seed (exactly 16 bytes).
POSITION_SALT = b"hideinhue/pos/v1"


@dataclass(frozen=True)
class KdfParams:
    """Argon2id cost parameters. Sender and receiver must use the same ones."""

    time_cost: int = 3
    memory_cost_kib: int = 64 * 1024
    parallelism: int = 1


DEFAULT_KDF = KdfParams()


class DecryptionError(Exception):
    """The ciphertext failed authentication (wrong key or tampered data)."""


def _argon2(passphrase: str, salt: bytes, params: KdfParams) -> bytes:
    if not passphrase:
        raise ValueError("Passphrase must not be empty.")
    return hash_secret_raw(
        secret=passphrase.encode("utf-8"),
        salt=salt,
        time_cost=params.time_cost,
        memory_cost=params.memory_cost_kib,
        parallelism=params.parallelism,
        hash_len=KEY_LEN,
        type=Type.ID,
    )


def derive_position_seed(passphrase: str, params: KdfParams = DEFAULT_KDF) -> bytes:
    return _argon2(passphrase, POSITION_SALT, params)


def derive_encryption_key(passphrase: str, salt: bytes, params: KdfParams = DEFAULT_KDF) -> bytes:
    return _argon2(passphrase, salt, params)


def encrypt(plaintext: bytes, key: bytes, aad: bytes) -> tuple[bytes, bytes]:
    """Return (nonce, ciphertext_with_tag)."""
    nonce = os.urandom(NONCE_LEN)
    return nonce, AESGCM(key).encrypt(nonce, plaintext, aad)


def decrypt(ciphertext: bytes, key: bytes, nonce: bytes, aad: bytes) -> bytes:
    try:
        return AESGCM(key).decrypt(nonce, ciphertext, aad)
    except InvalidTag as exc:
        raise DecryptionError("Authentication failed.") from exc
