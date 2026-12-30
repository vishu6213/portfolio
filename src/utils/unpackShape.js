const BLOCK = 24576;                 // as in scripts/pack-shape.py
const SIGN = 0x44504853;             // 'SHPD'
const NUMBERS = { 1: Uint8Array, 2: Uint16Array, 4: Uint32Array };

const gunzip = async (data) => {
    if (typeof DecompressionStream !== 'undefined') return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js');       // Safari before 16.4
    return gunzipSync(new Uint8Array(data)).slice().buffer;
};

/**
 * Undoes scripts/pack-shape.py, which makes the shapes a third of their size for the way here: every block holds, low and
 * high bytes apart, how much each number differs from the one `stride` places before. A file that is not packed comes back as it is.
 */
export const unpackShape = async (data) => {
    const start = new Uint8Array(data, 0, 2);
    if (start[0] !== 0x1f || start[1] !== 0x8b) return data;
    const raw = await gunzip(data), view = new DataView(raw);
    if (view.getUint32(0, true) !== SIGN) return raw;
    const from = new Uint8Array(raw), size = view.getUint32(4, true), out = new ArrayBuffer(size), bytes = new Uint8Array(out);
    for (let at = 0, read = 8; at < size; at += BLOCK) {
        const length = Math.min(BLOCK, size - at), width = from[read], stride = from[read + 1], count = length / width;
        read += 2;
        for (let k = 0; k < width; k++) for (let i = 0, to = at + k; i < count; i++, to += width) bytes[to] = from[read++];
        if (!stride) continue;
        const numbers = new NUMBERS[width](out, at, count);
        for (let i = 0; i < count; i++) {
            const step = numbers[i];
            numbers[i] = ((step >>> 1) ^ -(step & 1)) + (i < stride ? 0 : numbers[i - stride]);
        }
    }
    return out;
};
