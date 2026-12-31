"""VoiSona Song のプロジェクト(.tssln)の読み書き。

.tssln は JUCE の ValueTree をそのまま書き出したバイナリ。曲の中身(音符・歌詞・パラメータ)は、
トラックの属性 `PluginData`(バイナリ)の中に、もう 1 本の ValueTree(StateInformation)として入っている。
形式は公開されている変換ソフト(UtaFormatix3、LibreSVIP)のソースで確認した。docs/chisa.md。

  ノード   = 型名(NUL 終端) + 属性の数 + (属性名, 値)… + 子の数 + 子ノード…
  整数     = バイト数(1 バイト) + リトルエンディアンの本体(0 は 00 の 1 バイト)
  値       = 長さ(上の整数) + 型(1 バイト) + 本体
             1=int32 2=true 3=false 4=double 5=文字列 8=バイナリ(他の型は読まずにそのまま書き戻す)
"""

from __future__ import annotations

import struct
from dataclasses import dataclass, field


@dataclass
class Raw:
    """読まない型の値(型のバイトを含む)。そのまま書き戻す。"""

    data: bytes


@dataclass
class Node:
    name: str
    attrs: dict = field(default_factory=dict)
    children: list[Node] = field(default_factory=list)

    def child(self, name: str) -> Node | None:
        return next((c for c in self.children if c.name == name), None)

    def all(self, name: str) -> list[Node]:
        return [c for c in self.children if c.name == name]


def _int(n: int) -> bytes:
    if n < 0:
        raise ValueError(f"負の数は書けません: {n}")
    body = n.to_bytes((n.bit_length() + 7) // 8, "little")
    return bytes([len(body)]) + body


def _str(s: str) -> bytes:
    if "\0" in s:
        raise ValueError("文字列に NUL は使えません")
    return s.encode("utf-8") + b"\0"


def _value(v) -> bytes:
    if isinstance(v, Raw):
        return v.data
    if isinstance(v, bool):
        return b"\x02" if v else b"\x03"
    if isinstance(v, int):
        return b"\x01" + struct.pack("<i", v)
    if isinstance(v, float):
        return b"\x04" + struct.pack("<d", v)
    if isinstance(v, str):
        return b"\x05" + _str(v)
    if isinstance(v, bytes):
        return b"\x08" + v
    raise TypeError(f"書けない型: {type(v).__name__}")


def dumps(node: Node) -> bytes:
    out = [_str(node.name), _int(len(node.attrs))]
    for key, v in node.attrs.items():
        body = _value(v)
        out += [_str(key), _int(len(body)), body]
    out.append(_int(len(node.children)))
    out += [dumps(c) for c in node.children]
    return b"".join(out)


class _Reader:
    def __init__(self, data: bytes) -> None:
        self.data, self.pos = data, 0

    def take(self, n: int) -> bytes:
        if self.pos + n > len(self.data):
            raise ValueError(f"途中で切れています({self.pos} バイト目)")
        b = self.data[self.pos:self.pos + n]
        self.pos += n
        return b

    def int(self) -> int:
        width = self.take(1)[0]
        if width > 8:
            raise ValueError(f"整数の長さが不正です({self.pos} バイト目)。.tssln ではない可能性があります")
        return int.from_bytes(self.take(width), "little")

    def str(self) -> str:
        end = self.data.find(b"\0", self.pos)
        if end < 0:
            raise ValueError("文字列の終わりがありません")
        s = self.data[self.pos:end].decode("utf-8")
        self.pos = end + 1
        return s

    def value(self):
        body = self.take(self.int())
        kind, payload = body[:1], body[1:]
        if kind == b"\x01" and len(payload) == 4:
            return struct.unpack("<i", payload)[0]
        if kind in (b"\x02", b"\x03") and not payload:
            return kind == b"\x02"
        if kind == b"\x04" and len(payload) == 8:
            return struct.unpack("<d", payload)[0]
        if kind == b"\x05" and payload.endswith(b"\0"):
            return payload[:-1].decode("utf-8")
        if kind == b"\x08":
            return payload
        return Raw(body)

    def node(self, depth: int = 0) -> Node:
        if depth > 32:
            raise ValueError("入れ子が深すぎます")
        node = Node(self.str())
        for _ in range(self.int()):
            key = self.str()
            node.attrs[key] = self.value()
        node.children = [self.node(depth + 1) for _ in range(self.int())]
        return node


def loads(data: bytes) -> Node:
    reader = _Reader(data)
    node = reader.node()
    if reader.pos != len(data):
        raise ValueError(f"余分なデータがあります({len(data) - reader.pos} バイト)")
    return node
