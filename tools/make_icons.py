"""Generate the public PWA icons using the TRADEX mark."""
from pathlib import Path
import struct
import zlib

ROOT = Path(__file__).resolve().parents[1] / "frontend" / "public"
MARK = [(5, 28), (15, 9), (22, 22), (28, 11), (36, 28), (28, 28),
        (26, 23), (21, 32), (14, 19), (9, 28)]


def inside(x, y):
    result = False
    j = len(MARK)-1
    for i, (xi, yi) in enumerate(MARK):
        xj, yj = MARK[j]
        if (yi > y) != (yj > y) and x < (xj-xi)*(y-yi)/(yj-yi)+xi:
            result = not result
        j = i
    return result


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind+data) & 0xffffffff)


for size in (192, 512):
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            color = (0, 245, 160) if inside(x/size*40, y/size*40) else (8, 13, 25)
            raw.extend(color)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    (ROOT / ("icon-" + str(size) + ".png")).write_bytes(png)

