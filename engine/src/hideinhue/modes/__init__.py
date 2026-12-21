"""Embedding modes. Each mode turns an image into a flat list of carriers and
can read or write one bit per carrier."""

from __future__ import annotations

from .base import Mode
from .dct_qim import DctQim
from .lsbm import LsbMatching
from .luma_qim import LumaQim
from .stealth import Stealth

MODES: dict[str, Mode] = {m.name: m for m in (LsbMatching(), Stealth(), LumaQim(), DctQim())}
MODES_BY_ID: dict[int, Mode] = {m.mode_id: m for m in MODES.values()}


def get_mode(name: str) -> Mode:
    try:
        return MODES[name]
    except KeyError:
        raise ValueError(f"Unknown mode {name!r}. Choose from: {', '.join(MODES)}.") from None


__all__ = ["MODES", "MODES_BY_ID", "Mode", "get_mode"]
