import * as THREE from 'three';

/* The character was painted standing. Of the painting only the head is shown; neck and body are real 3D (Avatar.jsx,
   SeatedMan.jsx). Here the head is set over the high collar of that figure and gets its depth: nose, brow and cheeks
   stand out when he turns. Only places move, not a line of the face is changed. */

export const HEIGHT = 2.36;
export const WIDTH = HEIGHT * (3280 / 6144);
export const FOOT = 0.017;    // empty space under the shoes, as a share of the height
export const CENTER = 0.42;   // the place across the frame that stands on the group's own position

const { lerp } = THREE.MathUtils;
const MIDDLE = 0.4675;        // where the face is in the frame
const DROP = 0.50;            // m he comes down when he sits
const NECK = [[1.30, -0.030], [1.36, -0.034], [1.41, -0.030], [1.47, 0.030], [1.52, 0.050], [1.62, 0.046], [1.80, 0.010]]; // height, depth in the middle

const depth = (high) => {
    const i = Math.max(1, NECK.findIndex(([h]) => h >= high));
    if (high >= 1.80) return 0.010;
    const [h0, z0] = NECK[i - 1], [h1, z1] = NECK[i];
    return lerp(z0, z1, Math.min(1, Math.max(0, (high - h0) / (h1 - h0))));
};

/** How far a point of the painting moves, and how much light reaches it there. */
export const seated = (px, py) => {
    const side = (px - MIDDLE) * WIDTH, high = (py - FOOT) * HEIGHT - DROP;
    const round = 0.13 * (1 - Math.sqrt(1 - Math.min((side / 0.2) ** 2, 0.96)));
    const bump = (x, y, wide, tall) => Math.exp(-(((side - x) / wide) ** 2) - ((high - y) / tall) ** 2);
    const relief = 0.016 * bump(-0.013, 1.566, 0.014, 0.020) + 0.007 * bump(-0.017, 1.60, 0.010, 0.030) + 0.006 * bump(-0.010, 1.499, 0.028, 0.018);
    return [(CENTER - MIDDLE) * WIDTH, -DROP, depth(high) - round + relief, 1];
};

/** A flat part of the painting, folded by `move`. */
export const partGeometry = ([x0, y0, x1, y1], grid, move) => {
    const geometry = new THREE.PlaneGeometry((x1 - x0) * WIDTH, (y1 - y0) * HEIGHT, ...grid)
        .translate(((x0 + x1) / 2 - CENTER) * WIDTH, ((y0 + y1) / 2 - 0.5) * HEIGHT, 0);
    const { position } = geometry.attributes, seat = [];
    for (let i = 0; i < position.count; i++) seat.push(...move(position.getX(i) / WIDTH + CENTER, position.getY(i) / HEIGHT + 0.5));
    geometry.setAttribute('aSeat', new THREE.Float32BufferAttribute(seat, 4));
    return geometry;
};
