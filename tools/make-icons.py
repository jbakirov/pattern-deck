"""Generates the app icons (PNG) with no dependencies: python3 tools/make-icons.py"""
import os, struct, zlib

BG = (0x1F, 0x6F, 0xEB)
WHITE = (255, 255, 255)
BACK = tuple(round(c * 0.5 + 255 * 0.5) for c in BG)

def rrect(cx, cy, hw, hh, r):
    def inside(x, y):
        dx = abs(x - cx) - (hw - r)
        dy = abs(y - cy) - (hh - r)
        return max(dx, 0) ** 2 + max(dy, 0) ** 2 <= r * r and abs(x - cx) <= hw and abs(y - cy) <= hh
    return inside

def bar(left, cy, w):
    return rrect(left + w / 2, cy, w / 2, 0.022, 0.022)

# Shapes drawn back to front, in 0..1 coordinates (kept inside the maskable safe zone).
SHAPES = [
    (rrect(0.56, 0.44, 0.19, 0.24, 0.05), BACK),
    (rrect(0.46, 0.54, 0.19, 0.24, 0.05), WHITE),
    (bar(0.34, 0.45, 0.20), BG),
    (bar(0.38, 0.54, 0.15), BG),
    (bar(0.38, 0.63, 0.11), BG),
]

def color_at(x, y):
    c = BG
    for inside, col in SHAPES:
        if inside(x, y):
            c = col
    return c

def render(size, ss=3):
    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            r = g = b = 0
            for sy in range(ss):
                for sx in range(ss):
                    c = color_at((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size)
                    r += c[0]; g += c[1]; b += c[2]
            n = ss * ss
            row += bytes((r // n, g // n, b // n))
        rows.append(bytes(row))
    return rows

def png(size, rows):
    raw = b"".join(b"\x00" + r for r in rows)
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9))
            + chunk(b"IEND", b""))

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
for name, size in [("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)]:
    with open(os.path.join(out, name), "wb") as f:
        f.write(png(size, render(size)))
    print("wrote", name)
