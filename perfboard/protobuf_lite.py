from __future__ import annotations

import struct
from dataclasses import dataclass
from typing import Iterator


@dataclass(frozen=True)
class ProtoField:
    number: int
    wire_type: int
    value: int | bytes


def read_varint(buf: bytes | bytearray | memoryview, pos: int) -> tuple[int, int]:
    result = 0
    shift = 0
    size = len(buf)
    while pos < size:
        byte = buf[pos]
        pos += 1
        result |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return result, pos
        shift += 7
        if shift > 70:
            raise ValueError("varint is too long")
    raise EOFError("truncated varint")


def iter_fields(buf: bytes | bytearray | memoryview) -> Iterator[ProtoField]:
    pos = 0
    size = len(buf)
    while pos < size:
        try:
            key, pos = read_varint(buf, pos)
        except EOFError:
            return

        field_number = key >> 3
        wire_type = key & 0x07

        if wire_type == 0:
            value, pos = read_varint(buf, pos)
        elif wire_type == 1:
            if pos + 8 > size:
                return
            value = bytes(buf[pos:pos + 8])
            pos += 8
        elif wire_type == 2:
            try:
                length, pos = read_varint(buf, pos)
            except EOFError:
                return
            if pos + length > size:
                return
            value = bytes(buf[pos:pos + length])
            pos += length
        elif wire_type == 5:
            if pos + 4 > size:
                return
            value = bytes(buf[pos:pos + 4])
            pos += 4
        else:
            return

        yield ProtoField(field_number, wire_type, value)


def fixed64_to_double(value: int | bytes) -> float:
    if not isinstance(value, (bytes, bytearray)) or len(value) != 8:
        raise ValueError("expected 8 bytes for protobuf fixed64/double")
    return struct.unpack("<d", value)[0]


def timestamp_ns_to_sec(value: int) -> float:
    if value > 1_000_000_000_000:
        return value / 1_000_000_000.0
    if value > 1_000_000:
        return value / 1_000_000.0
    return float(value)
