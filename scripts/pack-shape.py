"""pack-shape.py IN OUT : makes a .shape file small for the way to the browser (src/utils/unpackShape.js undoes it).
Works like PNG: the file is cut into blocks and each keeps the differences to the number `stride` places before, of whichever
kind compresses best. Low and high bytes lie apart. Then gzip. Layout before gzip: 'SHPD', u32 length, blocks of
[u8 width, u8 stride, bytes...] with BLOCK bytes each (the last one shorter)."""
import sys, zlib, gzip, struct
import numpy as np
BLOCK = 24576                       # divisible by 1, 2, 4 and by strides 1, 2, 3, 4, 6
def forms(b):
    yield 1, 0, b
    for width, kind in ((1, np.uint8), (2, np.uint16), (4, np.uint32)):
        if len(b) % width: continue
        a = np.frombuffer(b, kind)
        for stride in ((3, 4) if width == 1 else (0, 1, 2, 3, 4, 6) if width == 2 else (0, 1, 3)):
            d = a.copy()
            if stride: 
                with np.errstate(over='ignore'): d[stride:] = a[stride:] - a[:-stride]
                # small steps down become small numbers too
                bits = width * 8; s = d.astype(np.int64); s = np.where(s >= 1 << (bits - 1), s - (1 << bits), s); d = np.where(s < 0, -2 * s - 1, 2 * s).astype(kind)
            yield width, stride, d.view(np.uint8).reshape(-1, width).T.tobytes()
def pack(data):
    out = [b'SHPD', struct.pack('<I', len(data))]
    for at in range(0, len(data), BLOCK):
        width, stride, body = min(forms(data[at:at + BLOCK]), key=lambda f: len(zlib.compress(f[2], 6)))
        out += [bytes([width, stride]), body]
    return gzip.compress(b''.join(out), 9, mtime=0)
def unpack(b):
    b = gzip.decompress(b); assert b[:4] == b'SHPD'; n, = struct.unpack('<I', b[4:8]); at = 8; out = []; left = n
    while left:
        m = min(left, BLOCK); width, stride = b[at], b[at + 1]; body = np.frombuffer(b, np.uint8, m, at + 2); at += 2 + m; left -= m
        a = np.ascontiguousarray(body.reshape(width, -1).T).reshape(-1).view({1: np.uint8, 2: np.uint16, 4: np.uint32}[width]).copy()
        if stride:
            bits = width * 8; z = a.astype(np.int64); s = np.where(z & 1, -(z + 1) // 2, z // 2)
            for k in range(stride): a[k::stride] = np.cumsum(s[k::stride]) % (1 << bits)
        out.append(a.tobytes())
    return b''.join(out)
if __name__ == '__main__':
    data = open(sys.argv[1], 'rb').read()
    if data[:2] == b'\x1f\x8b': print(sys.argv[1], 'is packed already'); sys.exit()
    small = pack(data); assert unpack(small) == data; open(sys.argv[2], 'wb').write(small); print(sys.argv[2], len(data) // 1024, 'KB ->', len(small) // 1024, 'KB')
