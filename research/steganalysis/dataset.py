"""Cover images for steganalysis: tiles cut from photos."""

from __future__ import annotations

from pathlib import Path

import numpy as np

# Natural colour photos that ship with (or are fetched by) scikit-image.
SAMPLES = ("astronaut", "cat", "chelsea", "coffee", "hubble_deep_field", "immunohistochemistry", "retina", "rocket", "skin")


def load_sources(folder: str | None) -> dict[str, np.ndarray]:
    if folder:
        from hideinhue import image_io

        exts = {".png", ".bmp", ".tif", ".tiff", ".pgm", ".jpg", ".jpeg"}
        return {p.name: image_io.load(p) for p in sorted(Path(folder).iterdir()) if p.suffix.lower() in exts}
    import skimage.data

    return {name: getattr(skimage.data, name)()[..., :3].astype(np.uint8) for name in SAMPLES}


def tiles(sources: dict[str, np.ndarray], size: int) -> tuple[list[np.ndarray], list[str]]:
    """Non-overlapping size x size tiles, and the source each came from (for grouped splits)."""
    out, groups = [], []
    for name, img in sources.items():
        h, w = img.shape[:2]
        for y in range(0, h - size + 1, size):
            for x in range(0, w - size + 1, size):
                out.append(np.ascontiguousarray(img[y : y + size, x : x + size]))
                groups.append(name)
    return out, groups
