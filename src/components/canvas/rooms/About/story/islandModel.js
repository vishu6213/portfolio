import * as THREE from 'three';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import LETTERS from './islandLetters.json';
import { fbm, noise3, seeded } from '../sky/random';

/* Builds one floating island as plain geometry: rock, meadow, tree, letters, vines.
   Every vertex carries its colour, and aSway: how far the wind may move it. */
const font = new Font(LETTERS);
const { smoothstep, lerp, clamp } = THREE.MathUtils;
const tint = new THREE.Color();
const SQUASH = 0.72;        // islands are wider than deep

const finish = (geometry, colorAt, swayAt = () => 0) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const { position, normal } = g.attributes;
    const color = new Float32Array(position.count * 3);
    const sway = new Float32Array(position.count);
    for (let i = 0; i < position.count; i++) {
        colorAt(position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i), i);
        color.set([tint.r, tint.g, tint.b], i * 3);
        sway[i] = swayAt(position.getX(i), position.getY(i), position.getZ(i), i);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', position);
    out.setAttribute('normal', normal);
    out.setAttribute('color', new THREE.BufferAttribute(color, 3));
    out.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
    return out;
};

const grid = (columns, rows, at) => {
    const position = [];
    const index = [];
    const p = new THREE.Vector3();
    for (let j = 0; j <= rows; j++) {
        for (let i = 0; i <= columns; i++) {
            at((i % columns) / columns, j / rows, p);
            position.push(p.x, p.y, p.z);
            if (i < columns && j < rows) { const a = j * (columns + 1) + i; index.push(a, a + 1, a + columns + 1, a + 1, a + columns + 2, a + columns + 1); }
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
};

const stem = (points, from, to, sides = 8) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const tube = new THREE.TubeGeometry(curve, 18, 1, sides, false);
    const { position } = tube.attributes;
    const p = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
        const t = Math.floor(i / (sides + 1)) / 18;
        curve.getPointAt(t, c);
        p.fromBufferAttribute(position, i).sub(c).multiplyScalar(lerp(from, to, t ** 0.7) * (1 + 0.18 * Math.sin(i * 2.4 + t * 9))).add(c);
        position.setXYZ(i, p.x, p.y, p.z);
    }
    tube.computeVertexNormals();
    return { geometry: tube, curve };
};

export const buildIsland = ({ seed, radius: R, word, letters, grass, leaf, tree, share = 1 }) => {
    const r = seeded(seed);
    const rim = (u) => {
        const a = u * Math.PI * 2;
        return R * (0.88 + 0.26 * fbm(Math.cos(a) * 1.4 + seed, Math.sin(a) * 1.4, seed));
    };
    const height = (x, z) => {
        const d = Math.hypot(x, z / SQUASH) / R;
        return 0.55 * (1 - smoothstep(d, 0.1, 1.02)) + (fbm(x * 0.35 + seed, z * 0.35, 3) - 0.5) * 0.5 - smoothstep(d, 0.86, 1.08) * 0.35;
    };
    const parts = [];

    // rock: broken cliffs in layers, narrowing to a few hanging points
    const deep = R * 1.45;
    parts.push(finish(grid(110, 60, (u, v, p) => {
        const a = u * Math.PI * 2;
        const y = -deep * v ** 1.12;
        const ledge = Math.floor(v * 9 + fbm(Math.cos(a) * 2, Math.sin(a) * 2, seed) * 2.4);
        const crag = fbm(Math.cos(a) * 2.6 + seed, y * 0.75, Math.sin(a) * 2.6);
        const fine = 1 - Math.abs(fbm(Math.cos(a) * 6 + seed, y * 1.9, Math.sin(a) * 6) * 2 - 1);
        const taper = (1 - v) ** 0.6 * (1 - 0.34 * Math.sin(Math.min(1, v * 1.25) * Math.PI) * (0.55 + 0.9 * noise3(Math.cos(a) * 1.8, Math.sin(a) * 1.8, seed + 4)));
        const out = rim(u) * Math.max(0, taper) * (0.42 + 0.74 * crag + 0.24 * noise3(ledge * 3.7, Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + seed) + 0.16 * fine);
        const edge = 1 - smoothstep(v, 0, 0.05);
        const wide = lerp(out, rim(u) * 0.98, edge);
        const spike = v > 0.55 ? (fbm(Math.cos(a) * 3.4, Math.sin(a) * 3.4, seed + 9) - 0.42) * (v - 0.55) * R * 5 : 0;
        p.set(Math.cos(a) * wide, y - Math.max(0, spike) + (edge > 0 ? -0.3 * edge : 0), Math.sin(a) * wide * SQUASH);
    }), (x, y, z, nx, ny) => {
        const band = fbm(x * 0.5, y * 2.6, z * 0.5 + seed);
        const warm = fbm(x * 0.4 + 5, y * 0.5, z * 0.4);
        tint.setRGB(lerp(0.17, 0.42, band), lerp(0.13, 0.31, band), lerp(0.115, 0.22, band)).multiplyScalar(0.8 + warm * 0.6);
        const moss = smoothstep(ny + band * 0.5 + (y + 1.4) * 0.35, 0.35, 0.8);
        tint.lerp(new THREE.Color(grass[0]), moss * 0.8);
        tint.multiplyScalar(lerp(1, 0.62, smoothstep(-y, 0.2, 1.1) * (1 - smoothstep(-y, 1.1, 3.5))));   // shade under the overhanging turf
    }));

    // meadow, with contact shade where the tree and the letters stand
    const treeAt = [tree.x * R, 0, tree.z * R];
    const wordZ = R * 0.30;
    const ground = (x, z) => {
        const g = fbm(x * 0.9 + seed, z * 0.9, 1);
        tint.set(grass[0]).lerp(new THREE.Color(grass[1]), smoothstep(g, 0.3, 0.72));
        const shade = 1 - 0.5 * (1 - smoothstep(Math.hypot(x - treeAt[0] - 0.6, (z - treeAt[2]) * 1.4), 0.5, tree.size * 1.5))
            - 0.42 * (1 - smoothstep(Math.abs(z - wordZ + 0.15), 0.15, 0.75)) * (1 - smoothstep(Math.abs(x), R * 0.72, R * 0.84));
        tint.multiplyScalar(Math.max(0.3, shade));
    };
    parts.push(finish(grid(96, 22, (u, v, p) => {
        const a = u * Math.PI * 2;
        const d = rim(u) * 1.035 * v;     // from the middle outwards, so the faces look up
        p.set(Math.cos(a) * d, 0, Math.sin(a) * d * SQUASH);
        p.y = height(p.x, p.z) - (v === 1 ? 0.28 + 0.3 * noise3(a * 9, seed, 1) : 0);
    }), (x, y, z) => ground(x, z)));

    // blades of grass, a few of them flowers
    const blades = Math.round(5200 * share);
    const position = [];
    const normal = [];
    const bladeColor = [];
    const bladeSway = [];
    for (let i = 0; i < blades; i++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * rim(a / (Math.PI * 2)) * 1.02;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d * SQUASH;
        const y = height(x, z) - 0.03;
        const tall = (0.13 + r() * 0.24) * (1 + smoothstep(d / R, 0.75, 1) * 0.7);
        const turn = r() * Math.PI;
        const w = 0.022 + r() * 0.02;
        const lean = (r() - 0.5) * 0.18;
        const flower = r() < 0.035;
        const c = [Math.cos(turn) * w, Math.sin(turn) * w];
        position.push(x - c[0], y, z - c[1], x + c[0], y, z + c[1], x + lean, y + tall, z + lean * 0.5);
        normal.push(0, 1, 0.3, 0, 1, 0.3, 0, 1, 0.3);
        ground(x, z);
        const base = tint.clone().multiplyScalar(0.72);
        const tip = flower ? new THREE.Color(leaf[1]) : tint.clone().lerp(new THREE.Color(grass[2]), 0.35 + r() * 0.5);
        bladeColor.push(...base.toArray(), ...base.toArray(), ...tip.toArray());
        bladeSway.push(0, 0, tall * 0.55);
    }
    const lawn = new THREE.BufferGeometry();
    lawn.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    lawn.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    lawn.setAttribute('color', new THREE.Float32BufferAttribute(bladeColor, 3));
    lawn.setAttribute('aSway', new THREE.Float32BufferAttribute(bladeSway, 1));
    parts.push(lawn);

    // the word, standing in the grass
    const text = new THREE.ExtrudeGeometry(font.generateShapes(word, 1.6), { depth: 0.42, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 2, curveSegments: 5 });
    text.computeBoundingBox();
    const { min, max } = text.boundingBox;
    const fit = (R * 1.62) / (max.x - min.x);
    text.translate(-(min.x + max.x) / 2, 0, -0.21).scale(fit, fit * 1.18, 1.1);
    const top = max.y * fit * 1.18;
    const wordY = height(0, wordZ) + 0.02;
    text.translate(0, wordY, wordZ);
    parts.push(finish(text, (x, y, z, nx, ny, nz) => {
        const up = clamp((y - wordY) / top, 0, 1);
        if (nz > 0.7) tint.set(letters[0]).lerp(new THREE.Color(letters[1]), (1 - up) * 0.55);
        else tint.set(letters[2]).multiplyScalar(0.8 + up * 0.4);
        tint.lerp(new THREE.Color(grass[0]), (1 - smoothstep(up + fbm(x * 2, y * 2, z * 2) * 0.3, 0.16, 0.34)) * 0.75);   // moss at the foot
    }));

    // the tree
    const [tx, , tz] = treeAt;
    const ty = height(tx, tz) - 0.1;
    const T = tree.size;
    const side = tree.lean;
    const branches = [
        stem([[tx, ty, tz], [tx + 0.1 * side * T, ty + 0.5 * T, tz], [tx + 0.32 * side * T, ty + 0.95 * T, tz + 0.05], [tx + 0.28 * side * T, ty + 1.5 * T, tz]], 0.13 * T, 0.04 * T),
        stem([[tx + 0.14 * side * T, ty + 0.62 * T, tz], [tx - 0.2 * side * T, ty + 0.95 * T, tz + 0.1], [tx - 0.6 * side * T, ty + 1.15 * T, tz + 0.1]], 0.07 * T, 0.025 * T, 6),
        stem([[tx + 0.3 * side * T, ty + 0.9 * T, tz], [tx + 0.65 * side * T, ty + 1.05 * T, tz + 0.15], [tx + 0.95 * side * T, ty + 1.08 * T, tz + 0.2]], 0.06 * T, 0.02 * T, 6),
    ];
    branches.forEach(({ geometry }) => parts.push(finish(geometry, (x, y, z) => {
        const bark = noise3(x * 7, y * 2, z * 7);
        tint.setRGB(lerp(0.09, 0.22, bark), lerp(0.055, 0.14, bark), lerp(0.045, 0.1, bark));
    }, (x, y) => Math.max(0, y - ty - T * 0.6) * 0.015)));

    // leaves and blossom: many small cards around the branches, shaded as round crowns
    const cards = { position: [], normal: [], uv: [], color: [], aSway: [] };
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const card = (x, y, z, size, n, color, sway) => {
        q.setFromEuler(new THREE.Euler((r() - 0.5) * 1.5, (r() - 0.5) * 1.5, r() * 6.28));
        const flip = r() < 0.5;
        [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
            v.set(a * size, b * size, 0).applyQuaternion(q);
            cards.position.push(x + v.x, y + v.y, z + v.z);
            cards.normal.push(n.x, n.y, n.z);
            cards.uv.push(flip ? 0.5 - a / 2 : a / 2 + 0.5, b / 2 + 0.5);
            cards.color.push(color.r, color.g, color.b);
            cards.aSway.push(sway);
        });
    };
    const crowns = [[0.28, 1.62, 0, 0.62], [-0.5, 1.28, 0.1, 0.48], [0.86, 1.2, 0.2, 0.46], [0.12, 1.3, 0.32, 0.44], [-0.1, 1.72, -0.15, 0.42], [0.62, 1.55, -0.1, 0.42]];
    const n = new THREE.Vector3();
    crowns.forEach(([cx, cy, cz, cr]) => {
        const count = Math.round(105 * share * (cr / 0.5) ** 2);
        for (let i = 0; i < count; i++) {
            n.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
            const out = cr * T * (0.62 + r() * 0.42);
            const x = tx + cx * side * T + n.x * out * 1.15;
            const y = ty + cy * T + n.y * out * 0.78;
            const z = tz + cz * T + n.z * out;
            const light = clamp(0.5 + n.y * 0.42 - n.x * 0.16 + n.z * 0.12 + (r() - 0.5) * 0.3, 0, 1);
            tint.set(leaf[0]).lerp(new THREE.Color(leaf[1]), smoothstep(light, 0.1, 0.6)).lerp(new THREE.Color(leaf[2]), smoothstep(light, 0.6, 1));
            card(x, y, z, T * (0.10 + r() * 0.075), n, tint, 0.05 + cy * 0.03);
        }
    });
    // vines that hang from the rim
    const vines = Math.round(17 * share + 4);
    for (let i = 0; i < vines; i++) {
        const u = r();
        const a = u * Math.PI * 2;
        const d = rim(u) * 1.0;
        const long = 0.9 + r() * 2.6;
        const steps = Math.round(long * 7);
        for (let k = 0; k < steps; k++) {
            const t = k / steps;
            n.set(Math.cos(a), 0.3, Math.sin(a));
            tint.set(grass[0]).lerp(new THREE.Color(grass[2]), r() * 0.6).multiplyScalar(1 - t * 0.25);
            card(Math.cos(a) * d + (r() - 0.5) * 0.12, -0.35 - t * long, Math.sin(a) * d * SQUASH + 0.05, 0.13 * (1 - t * 0.45), n, tint, 0.02 + t * t * 0.32);
        }
    }
    const foliage = new THREE.BufferGeometry();
    foliage.setAttribute('position', new THREE.Float32BufferAttribute(cards.position, 3));
    foliage.setAttribute('normal', new THREE.Float32BufferAttribute(cards.normal, 3));
    foliage.setAttribute('uv', new THREE.Float32BufferAttribute(cards.uv, 2));
    foliage.setAttribute('color', new THREE.Float32BufferAttribute(cards.color, 3));
    foliage.setAttribute('aSway', new THREE.Float32BufferAttribute(cards.aSway, 1));

    // broken pieces that circle below the island
    const stones = [];
    for (let i = 0; i < 9; i++) {
        const size = 0.1 + r() * 0.26;
        const stone = new THREE.IcosahedronGeometry(size, 1);
        const at = stone.attributes.position;
        for (let k = 0; k < at.count; k++) { const s = 0.7 + noise3(at.getX(k) * 5 + i, at.getY(k) * 5, at.getZ(k) * 5) * 0.6; at.setXYZ(k, at.getX(k) * s, at.getY(k) * s * 1.2, at.getZ(k) * s); }
        stone.computeVertexNormals();
        const a = r() * 6.28;
        const d = R * (0.62 + r() * 0.5);
        stone.translate(Math.cos(a) * d, -R * (0.55 + r() * 0.75), Math.sin(a) * d * 0.8);
        stones.push(finish(stone, (x, y, z, nx, ny) => { tint.setRGB(0.32, 0.25, 0.19).multiplyScalar(0.7 + noise3(x * 3, y * 3, z * 3) * 0.6).lerp(new THREE.Color(grass[0]), smoothstep(ny, 0.5, 0.9) * 0.7); }));
    }

    const land = mergeGeometries(parts);
    [land, foliage].forEach((g) => g.computeBoundingSphere());
    return { land, foliage, stones: mergeGeometries(stones), front: rim(0.25) * SQUASH, right: rim(0) };
};

/** A cluster of petals or leaves in greys; the cards colour it. */
export const leafTexture = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const r = seeded(4);
    for (let i = 0; i < 74; i++) {
        const a = r() * 6.28;
        const d = Math.sqrt(r()) * 92 * (1 - (i / 74) * 0.25);
        const shade = Math.round(135 + (i / 74) * 100 + r() * 20);
        ctx.save();
        ctx.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d);
        ctx.rotate(r() * 6.28);
        ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
        ctx.beginPath();
        ctx.moveTo(0, -20);
        ctx.bezierCurveTo(16, -14, 13, 12, 0, 20);
        ctx.bezierCurveTo(-13, 12, -16, -14, 0, -20);
        ctx.fill();
        ctx.restore();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 4;
    return texture;
};

export const signTexture = (text) => {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 216;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#8a5a30';
    ctx.fillRect(0, 0, 768, 216);
    for (let i = 0; i < 90; i++) {      // wood grain
        const y = (i * 37.7) % 216;
        ctx.strokeStyle = `rgba(${i % 3 ? '52, 28, 10' : '214, 160, 98'}, ${0.08 + (i % 5) * 0.035})`;
        ctx.lineWidth = 1 + (i % 4);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(250, y + Math.sin(i) * 14, 500, y - Math.cos(i) * 14, 768, y + Math.sin(i * 2) * 8);
        ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(46, 24, 8, 0.75)';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, 756, 204);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = 124;
    do { ctx.font = `700 ${size}px Georgia, "Times New Roman", serif`; size -= 4; } while (ctx.measureText(text).width > 660);
    ctx.fillStyle = 'rgba(30, 14, 4, 0.7)';
    ctx.fillText(text, 384, 114);
    ctx.fillStyle = '#ffeccb';
    ctx.fillText(text, 384, 108);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
};
