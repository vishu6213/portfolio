export const seeded = (seed) => {
    let s = seed;
    return () => {
        s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) | 0;
        return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
    };
};

const lattice = (x, y, z) => {
    const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return h - Math.floor(h);
};
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

/** Smooth noise in space, 0..1 */
export const noise3 = (x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const u = ease(x - i), v = ease(y - j), w = ease(z - k);
    const layer = (c) => mix(mix(lattice(i, j, c), lattice(i + 1, j, c), u), mix(lattice(i, j + 1, c), lattice(i + 1, j + 1, c), u), v);
    return mix(layer(k), layer(k + 1), w);
};
export const fbm = (x, y, z) => noise3(x, y, z) * 0.55 + noise3(x * 2.1, y * 2.1, z * 2.1) * 0.29 + noise3(x * 4.3, y * 4.3, z * 4.3) * 0.16;
