"""Command-line tool: ``hideinhue embed | extract | capacity``."""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from pathlib import Path

from . import image_io, metrics
from .core import CapacityError, ExtractError, capacity, embed, extract
from .framing import KIND_TEXT, Payload
from .modes import MODES

PASS_ENV = "HIDEINHUE_PASSPHRASE"


def _passphrase(args: argparse.Namespace, confirm: bool) -> str:
    if args.passphrase:
        return args.passphrase
    if os.environ.get(PASS_ENV):
        return os.environ[PASS_ENV]
    first = getpass.getpass("Passphrase: ")
    if confirm and getpass.getpass("Repeat passphrase: ") != first:
        sys.exit("Passphrases do not match.")
    return first


def _cmd_capacity(args):
    image = image_io.load(args.image)
    for name in MODES:
        cap = capacity(image, name)
        print(f"{name:5}  {cap.max_payload_bytes:>10,} bytes  ({cap.bits_per_pixel:.0f} carrier bits per pixel)")


def _cmd_embed(args):
    if (args.message is None) == (args.file is None):
        sys.exit("Give exactly one of --message or --file.")
    payload = (
        Payload.from_text(args.message)
        if args.message is not None
        else Payload.from_file(Path(args.file).read_bytes(), Path(args.file).name)
    )
    cover = image_io.load(args.cover)
    try:
        stego = embed(cover, payload, _passphrase(args, confirm=True), mode=args.mode)
    except CapacityError as exc:
        sys.exit(str(exc))
    try:
        image_io.save(args.output, stego, allow_jpeg=args.mode == "robust", quality=args.quality)
    except ValueError as exc:
        sys.exit(str(exc))
    print(f"Saved {args.output}  (mode {args.mode}, PSNR {metrics.psnr(cover, stego):.1f} dB)")


def _cmd_extract(args):
    stego = image_io.load(args.image)
    try:
        payload = extract(stego, _passphrase(args, confirm=False))
    except ExtractError as exc:
        sys.exit(str(exc))
    if payload.kind == KIND_TEXT and not args.output:
        print(payload.text)
        return
    out = Path(args.output) if args.output else Path(Path(payload.filename or "payload.bin").name)
    if out.exists() and not args.force:
        sys.exit(f"{out} already exists; use --force to overwrite.")
    out.write_bytes(payload.data)
    print(f"Wrote {out} ({len(payload.data):,} bytes)")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="hideinhue", description="Hide encrypted messages and files in images.")
    sub = p.add_subparsers(dest="command", required=True)

    def add_pass(sp):
        sp.add_argument(
            "-p", "--passphrase", help=f"passphrase (safer: set {PASS_ENV} or type it at the prompt)"
        )

    c = sub.add_parser("capacity", help="show how much an image can hold in each mode")
    c.add_argument("image")
    c.set_defaults(func=_cmd_capacity)

    e = sub.add_parser("embed", help="hide a message or file")
    e.add_argument("cover", help="cover image (PNG, JPEG, ...)")
    e.add_argument("output", help="stego image to write (PNG)")
    e.add_argument("-m", "--message", help="text message to hide")
    e.add_argument("-f", "--file", help="file to hide")
    e.add_argument(
        "--mode",
        choices=list(MODES),
        default="lsbm",
        help="lsbm (most capacity), stealth (hardest to detect), qim, or robust (survives JPEG; may be saved as .jpg)",
    )
    e.add_argument("--quality", type=int, default=95, help="JPEG quality when saving robust output as .jpg")
    add_pass(e)
    e.set_defaults(func=_cmd_embed)

    x = sub.add_parser("extract", help="recover a hidden message or file")
    x.add_argument("image")
    x.add_argument("-o", "--output", help="write the payload to this file")
    x.add_argument("--force", action="store_true", help="overwrite an existing output file")
    add_pass(x)
    x.set_defaults(func=_cmd_extract)
    return p


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
