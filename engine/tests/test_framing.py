import os

import numpy as np
import pytest

from hideinhue.framing import (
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
from hideinhue.positions import carrier_order


def test_header_roundtrip():
    h = Header(mode=2, body_nsym=8, salt=os.urandom(16), nonce=os.urandom(12), ct_len=1234)
    assert Header.unpack(h.pack()) == h


def test_header_bad_magic():
    raw = bytearray(Header(1, 8, b"s" * 16, b"n" * 12, 10).pack())
    raw[0] ^= 0xFF
    with pytest.raises(FramingError):
        Header.unpack(bytes(raw))


@pytest.mark.parametrize("nsym", [0, 8, 32])
@pytest.mark.parametrize("length", [0, 1, 246, 247, 1000])
def test_rs_lengths(nsym, length):
    data = os.urandom(length)
    enc = rs_encode(data, nsym)
    assert len(enc) == rs_encoded_len(length, nsym)
    assert rs_max_data_len(len(enc), nsym) >= length
    assert rs_decode(enc, nsym) == data


def test_rs_corrects_errors():
    data = os.urandom(600)
    enc = bytearray(rs_encode(data, 8))
    for pos in (3, 100, 300, 500, 620):  # at most 4 per 255-byte block
        enc[pos] ^= 0x5A
    assert rs_decode(bytes(enc), 8) == data


def test_bits_roundtrip():
    data = os.urandom(77)
    assert bits_to_bytes(bytes_to_bits(data)) == data


def test_payload_envelope():
    p = Payload.from_file(b"\x00\x01", "a.txt")
    assert Payload.unpack(p.pack()) == p
    assert Payload.unpack(Payload.from_text("hi").pack()).text == "hi"


def test_order_is_a_permutation_and_deterministic():
    a = carrier_order(b"k" * 32, 10_000, 1)
    assert np.array_equal(np.sort(a), np.arange(10_000))
    assert np.array_equal(a, carrier_order(b"k" * 32, 10_000, 1))
    assert not np.array_equal(a, carrier_order(b"j" * 32, 10_000, 1))
