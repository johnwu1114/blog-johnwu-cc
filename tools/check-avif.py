#!/usr/bin/env python3
"""解析 AVIF 的完整 meta；0 為正常、10 為 grid／clap、2 為檢查失敗。"""

import argparse
import os
import struct
import sys


def boxes(data, start, end):
    """依長度走訪容器內的 box，拒絕截斷或超出容器的資料。"""
    offset = start
    while offset < end:
        if end - offset < 8:
            raise ValueError(f"box 標頭截斷，位移 {offset}")
        size, kind = struct.unpack_from(">I4s", data, offset)
        header = 8
        if size == 1:
            if end - offset < 16:
                raise ValueError(f"延伸 box 標頭截斷，位移 {offset}")
            size = struct.unpack_from(">Q", data, offset + 8)[0]
            header = 16
        elif size == 0:
            size = end - offset
        if size < header or offset + size > end:
            raise ValueError(f"box 長度異常 {kind!r}，位移 {offset}")
        yield kind, offset + header, offset + size
        offset += size


def require_bytes(start, length, end, label):
    if start + length > end:
        raise ValueError(f"{label} 資料截斷")


def inspect_meta(data):
    require_bytes(0, 4, len(data), "meta FullBox")
    if data[0] != 0:
        raise ValueError(f"不支援的 meta 版本 {data[0]}")
    hits = set()
    for kind, start, end in boxes(data, 4, len(data)):
        if kind == b"iinf":
            require_bytes(start, 4, end, "iinf FullBox")
            version = data[start]
            if version not in (0, 1):
                raise ValueError(f"不支援的 iinf 版本 {version}")
            count_size = 2 if version == 0 else 4
            count_start = start + 4
            require_bytes(count_start, count_size, end, "iinf entry_count")
            count = int.from_bytes(data[count_start:count_start + count_size], "big")
            entries = list(boxes(data, count_start + count_size, end))
            if len(entries) != count:
                raise ValueError("iinf entry_count 與實際 box 數量不符")
            for entry_kind, entry_start, entry_end in entries:
                if entry_kind != b"infe":
                    raise ValueError(f"iinf 內含非 infe box：{entry_kind!r}")
                require_bytes(entry_start, 4, entry_end, "infe FullBox")
                entry_version = data[entry_start]
                if entry_version in (0, 1):
                    # 舊版 infe 沒有 item_type 欄位。
                    require_bytes(entry_start + 4, 4, entry_end, "infe item_ID／保護索引")
                    continue
                if entry_version not in (2, 3):
                    raise ValueError(f"不支援的 infe 版本 {entry_version}")
                id_size = 2 if entry_version == 2 else 4
                item_type = entry_start + 4 + id_size + 2
                require_bytes(item_type, 4, entry_end, "infe item_type")
                if data[item_type:item_type + 4] == b"grid":
                    hits.add("grid")
        elif kind == b"iprp":
            for property_kind, property_start, property_end in boxes(data, start, end):
                if property_kind == b"ipco":
                    for item_kind, _, _ in boxes(data, property_start, property_end):
                        if item_kind == b"clap":
                            hits.add("clap")
    return hits


def inspect(filename):
    """只讀 top-level 標頭與完整 meta 內容；其他 box（含 mdat）直接跳過。"""
    hits = set()
    found_meta = False
    with open(filename, "rb") as image:
        end = os.fstat(image.fileno()).st_size
        offset = 0
        while offset < end:
            if end - offset < 8:
                raise ValueError(f"top-level box 標頭截斷，位移 {offset}")
            image.seek(offset)
            header = image.read(8)
            if len(header) != 8:
                raise ValueError("讀取 top-level box 標頭失敗")
            size, kind = struct.unpack(">I4s", header)
            header_size = 8
            if size == 1:
                extended = image.read(8)
                if len(extended) != 8:
                    raise ValueError("top-level 延伸 box 標頭截斷")
                size = struct.unpack(">Q", extended)[0]
                header_size = 16
            elif size == 0:
                size = end - offset
            if size < header_size or offset + size > end:
                raise ValueError(f"top-level box 長度異常 {kind!r}，位移 {offset}")
            if kind == b"meta":
                payload = image.read(size - header_size)
                if len(payload) != size - header_size:
                    raise ValueError("meta 內容截斷")
                hits.update(inspect_meta(payload))
                found_meta = True
            offset += size
    if not found_meta:
        raise ValueError("找不到 top-level meta box")
    return hits


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("filename", help="要檢查的 AVIF 檔案")
    filename = parser.parse_args().filename
    try:
        hits = inspect(filename)
    except (OSError, ValueError, struct.error) as error:
        print(f"{filename}：檢查失敗：{error}", file=sys.stderr)
        return 2
    if hits:
        print(f"{filename}：偵測到 {'、'.join(sorted(hits))}")
        return 10
    return 0


if __name__ == "__main__":
    sys.exit(main())
