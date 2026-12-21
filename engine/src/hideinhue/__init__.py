"""HideInHue: encrypted image steganography."""

from .core import (
    Capacity,
    CapacityError,
    EmbedError,
    EmbedInfo,
    ExtractError,
    capacity,
    embed,
    embed_with_info,
    extract,
    read_carriers,
)
from .crypto import DEFAULT_KDF, KdfParams
from .framing import KIND_FILE, KIND_TEXT, Payload
from .modes import MODES

__version__ = "0.2.0"

__all__ = [
    "DEFAULT_KDF",
    "KIND_FILE",
    "KIND_TEXT",
    "MODES",
    "Capacity",
    "CapacityError",
    "EmbedError",
    "EmbedInfo",
    "ExtractError",
    "KdfParams",
    "Payload",
    "capacity",
    "embed",
    "embed_with_info",
    "extract",
    "read_carriers",
]
