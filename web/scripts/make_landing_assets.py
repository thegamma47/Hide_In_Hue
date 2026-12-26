"""Make the landing page pictures (web/public/landing/). Run: python web/scripts/make_landing_assets.py

Photos are scikit-image samples that are CC0 or public domain (coffee: Rachel Michetti, CC0; chelsea:
Stefan van der Walt, CC0; Hubble Deep Field: NASA, public domain; rocket: SpaceX, public
domain). The contour and colour-field pictures are generated here.

The "reveal" pair is real: a message is hidden in the coffee photo with the lsbm mode, and the second
picture shows exactly which pixel values changed (+1 amber, -1 blue, unchanged dimmed).
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from skimage import data

from hideinhue import Payload, embed

OUT = Path(__file__).resolve().parents[1] / "public" / "landing"
OUT.mkdir(parents=True, exist_ok=True)


def save(img: np.ndarray | Image.Image, name: str, width: int, quality: int = 82) -> None:
    im = Image.fromarray(img) if isinstance(img, np.ndarray) else img
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.convert("RGB").save(OUT / name, "WEBP", quality=quality, method=6)


def contours(w=640, h=800, seed=7) -> Image.Image:
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w] / 140.0
    z = np.zeros((h, w))
    for _ in range(6):
        fx, fy, px, py = rng.uniform(0.3, 1.4, 2).tolist() + rng.uniform(0, 6, 2).tolist()
        z += np.sin(x * fx + px) * np.cos(y * fy + py) * rng.uniform(0.5, 1)
    bands = np.mod(z * 6, 1)
    line = np.exp(-(((bands - 0.5) / 0.045) ** 2))
    ink = np.array([33, 52, 92]) * 1.0
    paper = np.array([242, 236, 224]) * 1.0
    fill = np.where((np.floor(z * 6) % 2 == 0)[..., None], paper, paper * 0.94 + ink * 0.06)
    img = fill * (1 - line[..., None]) + ink * line[..., None]
    return Image.fromarray(img.clip(0, 255).astype(np.uint8))


def colour_field(w=640, h=640) -> Image.Image:
    y, x = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    hue = [(210, 70, 60), (227, 166, 47), (47, 154, 107), (35, 72, 166)]
    pts = [(0.15, 0.2), (0.85, 0.25), (0.3, 0.85), (0.8, 0.8)]
    acc = np.zeros((h, w, 3))
    wsum = np.zeros((h, w, 1))
    for (cx, cy), c in zip(pts, hue):
        wgt = np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / 0.08)[..., None]
        acc += wgt * np.array(c)
        wsum += wgt
    img = Image.fromarray((acc / wsum).clip(0, 255).astype(np.uint8))
    return img.filter(ImageFilter.GaussianBlur(18))


def reveal_pair() -> None:
    cover = np.asarray(Image.fromarray(data.coffee()).resize((900, 600), Image.BICUBIC))
    words = (
        "Meet me at the north gate at six. Bring the blue folder and tell no one. "
        "The photo looks the same, but every pixel here carries a little of this story. "
    )
    text = (words * 4000)[:66_000]
    stego = embed(cover, Payload.from_text(text), "landing page demo passphrase", "lsbm")
    diff = stego.astype(int) - cover.astype(int)
    dim = (cover * 0.18).astype(float)
    out = dim.copy()
    up = (diff > 0).any(axis=2)
    down = (diff < 0).any(axis=2)
    out[up] = (227, 166, 47)
    out[down] = (90, 130, 230)
    save(stego, "reveal-photo.webp", 900, 86)
    save(out.clip(0, 255).astype(np.uint8), "reveal-hidden.webp", 900, 60)
    print("changed pixels:", f"{(up | down).mean():.0%}")


save(data.coffee(), "coffee.webp", 600)
save(data.chelsea(), "chelsea.webp", 451)
save(data.rocket(), "rocket.webp", 427)
save(data.hubble_deep_field()[:700, :700], "hubble.webp", 560)
save(contours(), "contours.webp", 640)
save(colour_field(), "colour.webp", 640)
reveal_pair()
