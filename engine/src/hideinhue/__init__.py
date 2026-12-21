"""HideInHue: encrypted image steganography."""

from .core import (
    Capacity,
    CapacityError,
    EmbedError,
    ExtractError,
    capacity,
    embed,
    extract,
)
from .crypto import DEFAULT_KDF, KdfParams
from .framing import KIND_FILE, KIND_TEXT, Payload
from .modes import MODES

__version__ = "0.1.0"

__all__ = [
    "DEFAULT_KDF",
    "KIND_FILE",
    "KIND_TEXT",
    "MODES",
    "Capacity",
    "CapacityError",
    "EmbedError",
    "ExtractError",
    "KdfParams",
    "Payload",
    "capacity",
    "embed",
    "extract",
]
