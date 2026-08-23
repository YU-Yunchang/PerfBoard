from __future__ import annotations

import struct
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Iterator

from .protobuf_lite import iter_fields, read_varint, timestamp_ns_to_sec


HEADER_RESERVED_BYTES = 2048
SECTION_HEADER = 0
SECTION_CHUNK_BODY = 2
SECTION_INDEX = 3
SECTION_CHANNEL = 4


@dataclass(frozen=True)
class ChannelInfo:
    name: str
    message_type: str
    proto_desc_size: int


@dataclass(frozen=True)
class Section:
    section_type: int
    payload_offset: int
    payload_size: int


@dataclass(frozen=True)
class TimedMessage:
    topic: str
    timestamp_ns: int
    payload: bytes

    @property
    def timestamp_sec(self) -> float:
        return timestamp_ns_to_sec(self.timestamp_ns)


class CyberRecordLiteReader:
    """Minimal Cyber record reader for the PerfBoard MVP.

    This reader intentionally avoids Apollo/Cyber Python bindings. It supports
    the section and message shapes observed in the provided `.record` files.
    """

    def __init__(self, path: str | Path):
        self.path = Path(path).expanduser().resolve()

    def iter_sections(self) -> Iterator[Section]:
        with self.path.open("rb") as file:
            header = file.read(16)
            if len(header) != 16:
                return
            section_type, payload_size = struct.unpack("<QQ", header)
            if section_type != SECTION_HEADER:
                raise ValueError(f"{self.path} does not look like a Cyber record")

            file.seek(16 + HEADER_RESERVED_BYTES)
            file_size = self.path.stat().st_size
            while file.tell() + 16 <= file_size:
                header_offset = file.tell()
                raw = file.read(16)
                if len(raw) != 16:
                    return
                section_type, payload_size = struct.unpack("<QQ", raw)
                payload_offset = file.tell()
                if payload_size < 0 or payload_offset + payload_size > file_size:
                    return
                yield Section(section_type, payload_offset, payload_size)
                file.seek(payload_offset + payload_size)

    def inspect_channels(self) -> list[ChannelInfo]:
        channels: list[ChannelInfo] = []
        with self.path.open("rb") as file:
            for section in self.iter_sections():
                if section.section_type != SECTION_CHANNEL:
                    continue
                file.seek(section.payload_offset)
                payload = file.read(section.payload_size)
                channels.append(_parse_channel(payload))
        return channels

    def iter_messages(self, topics: set[str] | None = None) -> Iterator[TimedMessage]:
        with self.path.open("rb") as file:
            for section in self.iter_sections():
                if section.section_type == SECTION_INDEX:
                    return
                if section.section_type != SECTION_CHUNK_BODY:
                    continue
                file.seek(section.payload_offset)
                body = file.read(section.payload_size)
                yield from _iter_chunk_messages(body, topics)


def _parse_channel(payload: bytes) -> ChannelInfo:
    name = ""
    message_type = ""
    proto_desc_size = 0
    for field in iter_fields(payload):
        if field.number == 1 and field.wire_type == 2:
            name = bytes(field.value).decode("utf-8", "replace")
        elif field.number == 2 and field.wire_type == 2:
            message_type = bytes(field.value).decode("utf-8", "replace")
        elif field.number == 3 and field.wire_type == 2:
            proto_desc_size = len(bytes(field.value))
    return ChannelInfo(name=name, message_type=message_type, proto_desc_size=proto_desc_size)


def _iter_chunk_messages(body: bytes, topics: set[str] | None) -> Iterator[TimedMessage]:
    pos = 0
    size = len(body)
    view = memoryview(body)
    while pos < size:
        try:
            key, pos = read_varint(view, pos)
        except EOFError:
            return
        if key != 0x0A:
            return
        try:
            msg_size, pos = read_varint(view, pos)
        except EOFError:
            return
        end = pos + msg_size
        if end > size:
            return
        message = _parse_single_message(bytes(view[pos:end]))
        pos = end
        if message is None:
            continue
        if topics is not None and message.topic not in topics:
            continue
        yield message


def _parse_single_message(payload: bytes) -> TimedMessage | None:
    topic = ""
    timestamp_ns = 0
    content = b""
    for field in iter_fields(payload):
        if field.number == 1 and field.wire_type == 2:
            topic = bytes(field.value).decode("utf-8", "replace")
        elif field.number == 2 and field.wire_type == 0:
            timestamp_ns = int(field.value)
        elif field.number == 3 and field.wire_type == 2:
            content = bytes(field.value)

    if not topic or not timestamp_ns or not content:
        return None
    return TimedMessage(topic=topic, timestamp_ns=timestamp_ns, payload=content)


def find_record_files(data_dir: str | Path) -> list[Path]:
    root = Path(data_dir).expanduser().resolve()
    if root.is_file() and root.suffix == ".record":
        return [root]
    return sorted(path for path in root.rglob("*.record") if path.is_file())
