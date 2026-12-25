import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DOOR, PATH_Y } from './gardenShaders';

export const rand = (i, salt = 0) => { const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return s - Math.floor(s); };

/** A box whose texture keeps its real-world size on every face; `grain` lays the wood grain along x, y or z. */
export const block = (w, h, d, tile = 2, grain = 'y') => {
    const box = new THREE.BoxGeometry(w, h, d);
    const { uv, normal, position } = box.attributes;
    for (let i = 0; i < uv.count; i++) {
        const p = [position.getX(i) + w / 2, position.getY(i) + h / 2, position.getZ(i) + d / 2];
        const n = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs);
        const flat = [0, 1, 2].filter((k) => n[k] < 0.5);              // the two axes this face spans
        const along = 'xyz'.indexOf(grain);
        const v = flat.includes(along) ? along : flat[1], u = flat.find((k) => k !== v);
        uv.setXY(i, p[u] / tile, p[v] / tile);
    }
    return box;
};
export const colored = (geometry, r, g = r, b = r) => {
    const count = geometry.attributes.position.count, data = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) data.set([r, g, b], i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
    return geometry;
};
export const merge = (parts) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));

/**
 * A shrine gate in two pieces that are joined on stage: `posts` (leaning, with black feet, and the tie
 * beam) and `crown` (the lintel that sweeps up at its ends, with the name board's backing).
 */
export const toriiGeometry = () => {
    const posts = [], crown = [];
    let parts = posts;
    const post = (x, bottomR, topR, y0, y1, shade) => {
        const g = new THREE.CylinderGeometry(topR, bottomR, y1 - y0, 24, 1);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * (y1 - y0) * 0.55, uv.getX(i) * 1.5 + x);
        g.translate(0, (y0 + y1) / 2, 0);
        g.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.sign(x) * 0.035));
        g.translate(x, 0, 0);
        parts.push(colored(g, shade));
    };
    const beam = (w, h, d, y, lift, shade) => {
        const g = new THREE.BoxGeometry(w, h, d, 28, 1, 1);
        const p = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), k = Math.abs(x) / 3.7;
            uv.setXY(i, x * 0.55 + y, uv.getY(i) * Math.max(h, 0.3) * 1.1 + y * 0.3);
            p.setX(i, x + Math.sign(x) * (k > 0.9 ? p.getY(i) * 0.35 : 0));
            p.setY(i, p.getY(i) + lift * k ** 2.4);
        }
        g.computeVertexNormals();
        g.translate(0, y, 0);
        parts.push(colored(g, shade));
    };
    [-2.42, 2.42].forEach((x) => {
        post(x, 0.29, 0.23, -1.6, 4.75, 1);
        post(x, 0.345, 0.325, -1.6, 0.75, 0.09);
        post(x * 0.985, 0.33, 0.33, 4.5, 4.62, 0.09);
    });
    beam(6.1, 0.36, 0.2, 3.7, 0, 1);
    parts = crown;
    beam(6.5, 0.3, 0.4, 4.78, 0.3, 1);
    beam(7.3, 0.32, 0.54, 5.08, 0.42, 1);
    beam(7.6, 0.1, 0.72, 5.29, 0.46, 0.09);
    const plaque = new THREE.BoxGeometry(0.62, 0.86, 0.12);
    plaque.translate(0, 4.27, 0.1);
    parts.push(colored(plaque, 0.12));
    return { posts: merge(posts), crown: merge(crown) };
};

/** The onion-shaped cap of a railing post. */
export const railCap = (size = 1) => new THREE.LatheGeometry([[0.0, 0.3], [0.03, 0.24], [0.085, 0.16], [0.09, 0.1], [0.055, 0.05], [0.1, 0.03], [0.1, 0]].map(([r, y]) => new THREE.Vector2(r * size, y * size)).reverse(), 18);

/** One bay of the bridge's railing, both sides: posts with gilded caps, three rails. */
export const railingGeometry = (length) => {
    const parts = [];
    [-1.72, 1.72].forEach((x) => {
        const add = (g, y, z, ...c) => { g.translate(x, y, z); parts.push(colored(g, ...c)); };
        add(block(0.15, 1.75, 0.15, 2), 0.02, 0, 1);
        add(railCap(), 0.88, 0, 2.3, 1.75, 0.75);
        add(block(0.11, 0.1, length, 2, 'z'), 0.72, -length / 2, 1.08);
        add(block(0.07, 0.07, length, 2, 'z'), 0.44, -length / 2, 0.95);
        add(block(0.08, 0.09, length, 2, 'z'), 0.13, -length / 2, 0.95);
        add(block(0.06, 0.62, 0.06, 2), 0.43, -length / 2, 0.95);
    });
    return merge(parts);
};

/** Paper lantern: a ribbed body wearing the corridor's painted lantern, seen the same from both sides. */
export const lanternGeometry = () => {
    // half-width of the painted lantern at each height, in pixels of its 460 x 424 picture
    const outline = [[424, 0], [418, 6], [398, 20], [384, 62], [348, 68], [332, 100], [310, 142], [285, 172], [250, 199], [205, 210], [160, 201], [125, 178], [98, 148], [78, 115], [66, 76], [40, 62], [36, 0]];
    const PX = 0.00196;
    const path = new THREE.SplineCurve(outline.slice(4, 15).map(([y, r]) => new THREE.Vector2(r * PX, (212 - y) * PX))).getPoints(48);
    path.forEach((p, i) => { p.x -= 0.006 * Math.abs(Math.sin(i * Math.PI / 4)); });          // ribs
    const ends = (rows) => rows.map(([y, r]) => new THREE.Vector2(r * PX, (212 - y) * PX));
    const g = new THREE.LatheGeometry([...ends(outline.slice(0, 4)), ...path, ...ends(outline.slice(15))], 40);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + (p.getX(i) * 0.95) / (460 * PX), 0.5 + (p.getY(i) * 0.985) / (424 * PX));
    return g;
};

/** Tapered tube through a few points. */
const limb = (points, r0, r1) => {
    const curve = new THREE.CatmullRomCurve3(points), rings = 7, sides = r0 > 0.12 ? 10 : 6;
    const g = new THREE.TubeGeometry(curve, rings, 1, sides, false);
    const p = g.attributes.position, centre = new THREE.Vector3(), q = new THREE.Vector3(), uv = g.attributes.uv;
    for (let i = 0; i <= rings; i++) {
        curve.getPointAt(i / rings, centre);
        const r = r0 + (r1 - r0) * (i / rings);
        for (let j = 0; j <= sides; j++) {
            const k = i * (sides + 1) + j;
            q.fromBufferAttribute(p, k).sub(centre).multiplyScalar(r * (1 + 0.16 * Math.sin(j * 2.4 + i * 1.3))).add(centre);
            p.setXYZ(k, q.x, q.y, q.z);
            uv.setXY(k, (j / sides) * Math.max(0.25, r0 * 3), (i / rings) * 1.2);
        }
    }
    g.computeVertexNormals();
    return g;
};

/** An old cherry tree: wood as one geometry, and the points its blossom clouds hang on. */
export const cherryTree = (salt) => {
    const parts = [], tufts = [];
    let n = salt * 1000;
    const r = () => rand(n++, 3);
    const grow = (from, dir, length, radius, level) => {
        const bend = new THREE.Vector3(r() - 0.5, (r() - 0.35) * 0.7, r() - 0.5).multiplyScalar(length * 0.42);
        const to = from.clone().addScaledVector(dir, length);
        const mid = from.clone().lerp(to, 0.5).add(bend);
        const reach = level === 3 ? from.clone().lerp(mid, 0.7) : to;           // the last twigs stay inside the blossom
        parts.push(limb([from, from.clone().lerp(reach, 0.5).add(level === 3 ? new THREE.Vector3() : bend), reach], radius, radius * 0.6));
        if (level >= 2) for (let i = 0; i < (level === 3 ? 4 : 2); i++) {
            const at = mid.clone().lerp(to, i / 3 + 0.1);
            tufts.push(at.add(new THREE.Vector3(r() - 0.5, r() - 0.4, r() - 0.5).multiplyScalar(0.95)));
        }
        if (level === 3) return;
        const count = level === 0 ? 4 : 3, turn = r() * 6.28;
        for (let i = 0; i < count; i++) {
            const a = turn + (i / count) * 6.283 + (r() - 0.5) * 0.7;
            const out = level === 0 ? 0.95 : 0.8;
            const next = dir.clone().multiplyScalar(level === 0 ? 0.55 : 0.72).add(new THREE.Vector3(Math.cos(a) * out, 0.16 + r() * 0.24, Math.sin(a) * out)).normalize();
            grow(level === 0 || i ? to : to.clone().lerp(mid, 0.25), next, length * (0.72 + r() * 0.2), radius * 0.56, level + 1);
        }
    };
    grow(new THREE.Vector3(0, -0.4, 0), new THREE.Vector3((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.4).normalize(), 2.7, 0.33, 0);
    const middle = tufts.reduce((sum, t) => sum.add(t), new THREE.Vector3()).divideScalar(tufts.length);
    middle.y -= 0.8;
    const reach = Math.max(...tufts.map((t) => t.distanceTo(middle)));
    return { wood: merge(parts), tufts: tufts.map((at) => ({ at, out: at.clone().sub(middle).normalize(), depth: at.distanceTo(middle) / reach })) };
};

/**
 * One tiled roof, seen from the front: concave slope, corners sweeping up, hipped ends.
 * Returns the tiles, the woodwork under the eaves and the gilded ridge.
 */
export const roofGeometry = ({ half, ridgeZ, eaveZ, eaveY, height, lift }) => {
    const ribs = Math.round(half / 0.2), columns = ribs * 8, rows = 26, depth = eaveZ - ridgeZ, hip = depth * 0.95;
    const surface = (x, k, drop) => {                                    // k: 0 at the ridge, 1 at the eave
        const t = Math.min(1 - k, (half - Math.abs(x)) / hip);
        const corner = Math.max(0, Math.abs(x) / half - 0.35) / 0.65;
        return eaveY + height * Math.max(t, 0) ** 1.4 + lift * corner ** 2.6 * k ** 0.8 - drop;
    };
    const sheet = (drop, ribbed) => {
        const g = new THREE.PlaneGeometry(2 * half, 1, columns, rows);
        const p = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), k = 0.5 - p.getY(i);
            const rib = ribbed ? 0.075 * Math.abs(Math.sin((x / half) * ribs * Math.PI)) ** 0.7 : 0;
            const step = ribbed ? 0.028 * (1 - ((k * rows) % 2) / 2) : 0;
            p.setXYZ(i, x, surface(x, k, drop) + rib + step, ridgeZ + depth * k);
            uv.setXY(i, x / 2.4, k * depth / 2.4);
        }
        g.computeVertexNormals();
        return g;
    };
    const wood = [colored(sheet(0.16, false), 0.85)], ends = [];
    const rafters = Math.round(half / 0.24);
    for (let i = -rafters; i <= rafters; i++) {
        const x = (i / rafters) * (half - 0.12);
        const y0 = surface(x, 0.5, 0.26), y1 = surface(x, 0.985, 0.26), z0 = ridgeZ + depth * 0.5, z1 = ridgeZ + depth * 0.985;
        const long = Math.hypot(y1 - y0, z1 - z0);
        const bar = block(0.09, 0.12, long, 2, 'z');
        bar.rotateX(Math.atan2(y0 - y1, z1 - z0));
        bar.translate(x, (y0 + y1) / 2, (z0 + z1) / 2);
        wood.push(colored(bar, 1));
        const tip = block(0.095, 0.125, 0.03);
        tip.translate(x, y1, z1 + 0.02);
        ends.push(colored(tip.toNonIndexed(), 1));
    }
    // the rounded edge the tiles end in
    const edge = [], line = new THREE.CatmullRomCurve3(Array.from({ length: 41 }, (_, i) => {
        const x = -half + (i / 40) * 2 * half;
        return new THREE.Vector3(x, surface(x, 1, 0.05), eaveZ + 0.02);
    }));
    edge.push(new THREE.TubeGeometry(line, 120, 0.075, 8));
    const ridgeHalf = half - hip * 0.92, ridgeY = eaveY + height;
    const ridge = new THREE.CatmullRomCurve3([-1, -0.6, 0, 0.6, 1].map((k) => new THREE.Vector3(k * ridgeHalf, ridgeY + 0.12 + 0.3 * Math.abs(k) ** 3, ridgeZ + 0.12)));
    edge.push(new THREE.TubeGeometry(ridge, 40, 0.2, 10));
    [-1, 1].forEach((s) => {
        const horn = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.3], [0.28, 0.42], [0.42, 0.72], [0.34, 1.02]].map(([x, y]) => new THREE.Vector3(s * (ridgeHalf + x), ridgeY + y, ridgeZ + 0.12))), 16, 0.13, 8);
        ends.push(colored(horn.toNonIndexed(), 1));
        const hipLine = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => {
            const k = 0.06 + (i / 8) * 0.94, x = s * (half - hip * (1 - k));
            return new THREE.Vector3(x, surface(x, k, -0.1), ridgeZ + depth * k);
        }));
        edge.push(new THREE.TubeGeometry(hipLine, 30, 0.12, 8));
    });
    return { tiles: merge([sheet(0, true), ...edge]), wood: merge(wood), gold: merge(ends) };
};

/** The temple front by material: dark `wood`, vermilion `lacquer`, `gold` fittings, white `plaster` ends. */
export const templeTimber = () => {
    const wood = [], lacquer = [], gold = [], plaster = [];
    const add = (list, g, x, y, z, ...c) => { g.translate(x, y, z); list.push(colored(g, ...(c.length ? c : [1]))); };
    const ring = (r0, r1, h, x, y, z) => add(gold, new THREE.CylinderGeometry(r0, r1, h, 24), x, y, z);
    const wall = DOOR.z, porch = wall + 1.95;
    [-8.1, -5.35, -2.62, 2.62, 5.35, 8.1].forEach((x) => {
        const column = new THREE.CylinderGeometry(0.19, 0.2, 4.6, 24);
        const uv = column.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 2.4, uv.getX(i) * 0.9 + x);   // the paint's grain runs along u
        add(lacquer, column, x, 0.5, porch, 1.25);
        ring(0.225, 0.24, 0.2, x, PATH_Y + 0.1, porch);
        ring(0.212, 0.222, 0.05, x, PATH_Y + 0.26, porch);
        [1.36, 1.82].forEach((y) => ring(0.206, 0.206, 0.05, x, y, porch));
        add(lacquer, block(0.26, 4.6, 0.26), x, 0.5, wall + 0.1, 0.95);         // posts in the wall behind
        for (let k = 0; k < 3; k++) {                                          // stepped brackets, their ends painted white
            const w = 0.6 + k * 0.42, d = 0.7 + k * 0.5, y = 2.42 + k * 0.2, z = porch + k * 0.12;
            add(wood, block(w, 0.14, 0.2, 2, 'x'), x, y, porch, 0.8);
            add(wood, block(0.2, 0.14, d, 2, 'z'), x, y, z, 0.8);
            [-1, 1].forEach((s) => add(plaster, block(0.012, 0.1, 0.15), x + s * (w / 2 + 0.006), y, porch));
            add(plaster, block(0.15, 0.1, 0.012), x, y, z + d / 2 + 0.006);
        }
    });
    add(lacquer, block(17.6, 0.34, 0.22, 2, 'x'), 0, 2.12, porch, 1.1);
    add(wood, block(17.2, 0.16, 0.18, 2, 'x'), 0, 1.62, porch, 0.75);
    [-3.98, 0, 3.98].forEach((x) => [0.62, -0.62].forEach((dx) => add(gold, block(0.09, 0.36, 0.24), x + dx * (x ? 1 : 2.6), 2.12, porch)));
    [-8.72, 8.72].forEach((x) => add(gold, block(0.18, 0.37, 0.25), x, 2.12, porch));
    add(wood, block(17.2, 0.26, 0.3, 2, 'x'), 0, 1.9, wall + 0.12, 0.8);
    add(wood, block(17.4, 0.2, 0.34, 2, 'x'), 0, 2.98, wall + 2.05, 0.8);
    add(wood, block(17.4, 2.56, 0.12, 2, 'x'), 0, 3.3, wall - 0.02, 0.6);
    // vestibule between the doors and the corridor
    [-1, 1].forEach((s) => {
        add(lacquer, block(0.16, 3.6, 0.36), s * 2.19, 0.03, wall + 0.02, 0.95);
        add(gold, block(0.18, 0.12, 0.38), s * 2.19, -1.68, wall + 0.02);
        add(gold, block(0.18, 0.12, 0.38), s * 2.19, 1.66, wall + 0.02);
        add(wood, block(0.1, 3.6, wall - 22), s * 2.3, 0, (wall + 22) / 2);
    });
    add(wood, block(4.7, 0.12, wall - 22, 2, 'z'), 0, 1.82, (wall + 22) / 2);
    // upper storey
    add(lacquer, block(9.4, 0.18, 0.5, 2, 'x'), 0, 5.55, 25.4, 1.1);
    [-4.6, -2.8, -1, 1, 2.8, 4.6].forEach((x) => add(lacquer, block(0.22, 1.9, 0.22), x, 6.3, 25.1, 1.2));
    add(lacquer, block(9.6, 0.22, 0.26, 2, 'x'), 0, 7.1, 25.15, 1.1);
    add(wood, block(9.7, 1.3, 0.2, 2, 'x'), 0, 7.8, 25.05, 0.7);
    // its little balcony
    for (let i = 0; i <= 14; i++) add(lacquer, block(0.08, 0.6, 0.08), -5 + (i * 10) / 14, 5.72, 26.5, 1.1);
    [5.62, 5.98].forEach((y) => add(lacquer, block(10.6, 0.08, 0.1, 2, 'x'), 0, y, 26.5, 1.1));
    return { wood: merge(wood), lacquer: merge(lacquer), gold: merge(gold), plaster: merge(plaster) };
};
