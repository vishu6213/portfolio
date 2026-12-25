import * as THREE from 'three';
import { block, colored, merge, railCap, rand } from '../../../entrance/sakura/gardenModels';

/** A surface over a grid: at(u, v) returns [x, y, z, s, t], with u and v from 0 to 1. */
const sheet = (columns, rows, at) => {
    const position = [], uv = [], index = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
        const [x, y, z, s, t] = at(i / columns, j / rows);
        position.push(x, y, z);
        uv.push(s, t);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
        const a = j * (columns + 1) + i, b = a + columns + 1;
        index.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
};
const at = (geometry, x, y, z) => geometry.translate(x, y, z);

/** A wooden river boat lying along x, open above, with raised ends. The water reaches to about y = 0. */
export const boatGeometry = (length = 3, width = 0.92) => {
    const half = length / 2;
    const beam = (k) => (width / 2) * (1 - Math.abs(k) ** 2.6 * 0.86), sheer = (k) => 0.24 + 0.34 * Math.abs(k) ** 2.8, keel = (k) => -0.22 + 0.40 * Math.abs(k) ** 3;
    const shell = (inset) => sheet(28, 12, (u, v) => {
        const k = u * 2 - 1, side = v * 2 - 1, y0 = keel(k) + inset, w = Math.max(beam(k) - inset, 0.01);
        return [k * half * (1 + 0.05 * Math.abs(side) ** 2 * Math.abs(k) ** 4), y0 + (sheer(k) - y0) * Math.abs(side) ** 2.4, Math.sign(side) * w * Math.abs(side) ** 0.55, u * length * 0.5, v * 0.9];
    });
    const rim = [-1, 1].map((s) => {
        const points = Array.from({ length: 25 }, (_, i) => { const k = (i / 24) * 2 - 1; return new THREE.Vector3(k * half * (1 + 0.05 * k ** 4), sheer(k), s * beam(k)); });
        const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 40, 0.035, 6);
        g.attributes.uv.array.forEach((v, i, a) => { a[i] = i % 2 ? v * 0.1 : v * length * 0.5; });
        return colored(g, 1.35);
    });
    return merge([
        colored(shell(0), 0.95), colored(shell(0.05), 0.62), ...rim,
        colored(at(block(length * 0.62, 0.04, width * 0.78, 2, 'x'), 0, 0.02, 0), 1.0),
        ...[-0.86, 0.86].map((k) => colored(at(block(0.12, 0.10, width * 0.5, 2, 'z'), k * half, sheer(k) - 0.02, 0), 1.3)),
    ]);
};

/** A hipped roof with corners that sweep up. half: [x, z] at the eaves. */
export const roof = (half, height, lift, thick = 0.05) => {
    const ring = (u, r, drop) => {
        const a = u * Math.PI * 2, cx = Math.cos(a), sz = Math.sin(a), m = Math.max(Math.abs(cx), Math.abs(sz)), corner = Math.min(Math.abs(cx), Math.abs(sz)) / m;
        return [(cx / m) * half[0] * r, height * (1 - r) ** 1.55 + lift * r ** 3 * corner ** 4 - drop, (sz / m) * half[1] * r, u * 8 * half[0], r * 1.4];
    };
    return merge([
        colored(sheet(64, 10, (u, v) => ring(u, 0.05 + v * 0.95, 0)), 1),
        colored(sheet(64, 1, (u, v) => ring(u, 1, v * thick)), 1.5),
        colored(sheet(64, 4, (u, v) => ring(u, 1 - v * 0.8, thick + v * height * 0.1)), 0.55),
    ]);
};

export const SIGN = { width: 1.62, height: 1.56, depth: 0.62, foot: 0.24 };
/** The big box lantern that stands in a boat: frame and roof; its paper is separate. */
export const signGeometry = () => {
    const { width: w, height: h, depth: d, foot } = SIGN, wood = [], bar = 0.07;
    const add = (g, x, y, z, tone = 1) => wood.push(colored(at(g, x, y, z), tone));
    [-1, 1].forEach((sx) => [-1, 1].forEach((sz) => add(block(bar, h + 0.16, bar, 1.2), sx * w / 2, foot + h / 2, sz * d / 2)));
    [0, h].forEach((y) => {
        [-1, 1].forEach((sz) => add(block(w + 0.18, bar, bar, 1.2, 'x'), 0, foot + y, sz * d / 2, 1.15));
        [-1, 1].forEach((sx) => add(block(bar, bar, d + 0.18, 1.2, 'z'), sx * w / 2, foot + y, 0, 1.15));
    });
    [-1, 1].forEach((sx) => add(block(0.03, h, 0.03, 1.2), sx * w / 2, foot + h / 2, 0));
    add(block(w * 0.9, 0.12, d * 0.8, 1.2, 'x'), 0, foot - 0.12, 0, 0.7);
    return {
        wood: merge(wood),
        paper: merge([-1, 1].map((s) => { const g = new THREE.PlaneGeometry(w - bar, h - bar); if (s < 0) g.rotateY(Math.PI); return at(g, 0, foot + h / 2, s * d / 2); })),
        sides: merge([-1, 1].map((s) => at(new THREE.PlaneGeometry(d - bar, h - bar).rotateY(s * Math.PI / 2), s * w / 2, foot + h / 2, 0))),
        roof: at(roof([w / 2 + 0.24, d / 2 + 0.24], 0.34, 0.13, 0.045), 0, foot + h + 0.05, 0),
        gold: merge([
            colored(at(railCap(0.85), 0, foot + h + 0.34, 0), 1),
            ...[-1, 1].flatMap((sx) => [0, h].map((y) => colored(at(new THREE.BoxGeometry(0.17, 0.10, 0.025), sx * (w / 2 - 0.02), foot + y, d / 2 + 0.045), 1))),
        ]),
    };
};

/** A small paper lantern set adrift: paper box and wooden float. */
export const driftGeometry = () => ({
    paper: new THREE.CylinderGeometry(0.24, 0.20, 0.42, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.30, 0),
    float: merge([colored(at(block(0.56, 0.07, 0.56, 1.5, 'x'), 0, 0.05, 0), 0.8), colored(at(block(0.40, 0.03, 0.40, 1.5, 'x'), 0, 0.52, 0), 0.9)]),
});

/** Five storeys on an island far out. Returns walls, roofs and the lit windows. */
export const pagodaGeometry = () => {
    const walls = [], roofs = [], windows = [];
    let y = 0;
    for (let i = 0; i < 5; i++) {
        const s = 1.45 - i * 0.16, h = 1.05 - i * 0.05;
        walls.push(colored(at(block(s * 2, h, s * 2, 2), 0, y + h / 2, 0), 1), colored(at(block(s * 2 + 0.5, 0.07, s * 2 + 0.5, 2, 'x'), 0, y + 0.10, 0), 1.2));
        [-1, 0, 1].forEach((k) => windows.push(at(new THREE.PlaneGeometry(s * 0.42, h * 0.52), k * s * 0.62, y + h * 0.52, s + 0.02)));
        y += h;
        roofs.push(at(roof([s + 0.85, s + 0.85], 0.62, 0.30, 0.08), 0, y - 0.06, 0));
        y += 0.42;
    }
    walls.push(colored(at(new THREE.CylinderGeometry(0.03, 0.07, 1.9, 8), 0, y + 1.0, 0), 1.6));
    for (let i = 0; i < 5; i++) walls.push(colored(at(new THREE.TorusGeometry(0.17 - i * 0.02, 0.035, 6, 14).rotateX(Math.PI / 2), 0, y + 0.75 + i * 0.2, 0), 1.6));
    return { walls: merge(walls), roofs: merge(roofs), windows: merge(windows) };
};

/** A square sail filled by the wind, in cloth strips. */
export const sailGeometry = () => sheet(16, 12, (u, v) => {
    const x = (u - 0.5) * 2.5 * (0.88 + 0.12 * v), belly = Math.sin(u * Math.PI) * Math.sin(v * Math.PI * 0.85 + 0.3) * 0.42;
    return [x, 3.5 - v * 2.7, belly + Math.abs(Math.sin(u * Math.PI * 5)) * 0.05, u, 1 - v];
});

/** A folded paper plane, nose towards -z. */
export const paperPlaneGeometry = () => {
    const nose = [0, 0, -0.62], tail = [0, 0.02, 0.42], keel = [0, -0.17, 0.42], left = [-0.44, 0.07, 0.46], right = [0.44, 0.07, 0.46], a = [-0.05, 0.02, 0.44], b = [0.05, 0.02, 0.44];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([nose, left, a, nose, b, right, nose, a, keel, nose, keel, b, nose, tail, tail].flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: 15 }, (_, i) => [0.45 + rand(i) * 0.1, 0.5]).flat(), 2));
    g.computeVertexNormals();
    return colored(g, 1);
};

/** The planks of the pier are single instances; this is what carries them, and the two lamp posts at its end. */
export const pierGeometry = ({ width, from, to, deck, lampZ, lampX }) => {
    const parts = [], add = (g, x, y, z, tone = 1) => parts.push(colored(at(g, x, y, z), tone));
    const length = from - to, middle = (from + to) / 2;
    [[0.46, 0.05, 0], [0.24, 0.30, 0.18]].forEach(([h, d, z]) => add(block(2.1, h, d, 2, 'x'), 0, deck - 0.46 + h / 2, from + z, 0.9));   // up from the passage
    [-1, 1].forEach((s) => {
        add(block(0.16, 0.18, length, 2, 'z'), s * (width / 2 - 0.12), deck - 0.17, middle, 0.8);
        add(block(0.10, 0.07, length + 0.1, 2, 'z'), s * (width / 2 + 0.02), deck + 0.02, middle, 1.15);
        for (let z = to + 0.12; z < from; z += 1.9) {
            const post = new THREE.CylinderGeometry(0.10, 0.12, 2.2, 12);
            post.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? 1.1 : 0.4); });
            add(post, s * (width / 2 + 0.1), deck - 0.98 + 0.20, z, 0.85);
        }
        const x = s * lampX;
        add(block(0.085, 3.1, 0.085, 1.6), x, deck + 0.85, lampZ, 1);
        add(block(0.62, 0.05, 0.06, 1.6, 'x'), x + s * 0.19, deck + 2.15, lampZ, 1.1);
        add(block(0.035, 0.36, 0.04, 1.6).rotateZ(s * -0.8), x + s * 0.13, deck + 2.02, lampZ, 1);
    });
    return merge(parts);
};
