from __future__ import annotations

from abc import ABC, abstractmethod

import numpy as np


class Mode(ABC):
    """One bit per carrier. Images are ``uint8`` arrays of shape (H, W, 3)."""

    mode_id: int
    name: str
    description: str
    default_nsym: int  # Reed-Solomon parity bytes per block for the body
    repeat: int = 1  # carriers per stream bit (majority vote when > 1)
    exact: bool = True  # True: every carrier reads back exactly after writing
    coded: bool = False  # True: uses embed_coded / extract_header / extract_body (syndrome coding)

    @abstractmethod
    def n_carriers(self, image: np.ndarray) -> int: ...

    @abstractmethod
    def read(self, image: np.ndarray, idx: np.ndarray) -> np.ndarray:
        """Return the bits held by carriers ``idx``."""

    @abstractmethod
    def write(self, image: np.ndarray, idx: np.ndarray, bits: np.ndarray, rng: np.random.Generator) -> None:
        """Change ``image`` in place so carriers ``idx`` hold ``bits``."""
