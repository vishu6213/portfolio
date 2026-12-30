import * as THREE from 'three';
import shape from './shape.json';

/* What hangs on her, worked out as bodies with weight: hair, the ends of the obi and the long sleeves are chains
   that swing from where they are fixed; the skirt is a ring of cloth that her legs push from inside.
   All of it lives in the space of the corridor, so starting, stopping, turning and bowing move it by themselves.
   The shaders only get how far each point is from where it was painted. */

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp, smoothstep } = THREE.MathUtils;
const at = Object.fromEntries(shape.bones.map((name, i) => [name, i]));
const STEP = 1 / 120, FALL = 9.8 / 1.34;

export const ARM = 16;                       // pieces the line of an arm is given in
export const LINKS = 4;                      // pieces of a chain
export const ROUND = 12;                     // points around the skirt, in two rows
export const HAIR = { top: 1.40, length: 0.30 };
export const ENDS = { top: 0.985, length: 0.275 };
export const SLEEVE = 0.43;
const ROWS = [0.5, 0.05];
const CHAINS = [
    { from: [0, -0.135], to: [0, -0.15], kind: 'hair' }, { from: [0.13, 0], to: [0.125, 0.0], kind: 'hair' }, { from: [-0.14, 0], to: [-0.135, 0.0], kind: 'hair' },
    { from: [0.04, -0.165], to: [0.075, -0.165], kind: 'ends' }, { from: [-0.04, -0.165], to: [-0.075, -0.165], kind: 'ends' },
    { arm: 0, v: 0.55, kind: 'sleeve' }, { arm: 0, v: 0.95, kind: 'sleeve' }, { arm: 1, v: 0.55, kind: 'sleeve' }, { arm: 1, v: 0.95, kind: 'sleeve' },
];
// stiff: how much of the painted form it keeps in a step. air: how strongly the air holds it. far: it never goes further
const KINDS = {
    hair: { stiff: 0.012, air: 3.2, far: 0.15, wind: 0.5 },
    ends: { stiff: 0.006, air: 2.6, far: 0.17, wind: 0.6 },
    sleeve: { stiff: 0.004, air: 2.4, far: 0.17, wind: 0.6 },
};
const ALONG = 0.6;                           // the air around her goes with her a little: nothing flies like a flag when she hurries

export const createCloth = (arms) => {
    const uChain = { value: [...Array(CHAINS.length * (LINKS + 1))].map(() => V()) };
    const uHem = { value: [...Array(ROUND * 2)].map(() => V()) };
    const node = () => ({ p: V(), q: V(), aim: V(), was: V(), now: V() });
    const chains = CHAINS.map((c) => {
        const { top, length } = c.kind === 'hair' ? HAIR : ENDS;
        const rest = c.kind === 'sleeve' ? null : [...Array(LINKS + 1)].map((_, k) => V(c.from[0] + (c.to[0] - c.from[0]) * k / LINKS, top - length * k / LINKS, c.from[1] + (c.to[1] - c.from[1]) * k / LINKS));
        return { ...c, ...KINDS[c.kind], rest, point: Math.round((c.v ?? 0) * ARM), link: rest ? rest[0].distanceTo(rest[1]) : SLEEVE / LINKS, nodes: [...Array(LINKS + 1)].map(node) };
    });
    const girthAt = (a, y) => {
        const row = clamp((y - 0.05) / 1.12, 0, 0.999) * (shape.table.length - 1), k = Math.floor(row), g = shape.table[k].map((v, i) => v + (shape.table[k + 1][i] - v) * (row - k));
        return 1 / Math.hypot(Math.sin(a) / g[0], Math.cos(a) / (Math.cos(a) > 0 ? g[1] : g[2]));
    };
    const ring = ROWS.flatMap((y, row) => [...Array(ROUND)].map((_, i) => {
        const a = i / ROUND * Math.PI * 2, r = girthAt(a, y);
        return { ...node(), row, rest: V(Math.sin(a) * r, y, shape.ocz + Math.cos(a) * r), ux: Math.sin(a), uz: Math.cos(a) };
    }));
    ring.forEach((n, i) => { n.next = ring[n.row * ROUND + (i + 1) % ROUND]; n.above = n.row ? ring[i - ROUND] : null; });
    ring.forEach((n) => { n.gap = n.rest.distanceTo(n.next.rest) * 1.18; });

    const place = { x: 0, z: 0, yaw: 0 }, before = { x: 0, z: 0, yaw: 0 }, now = { x: 0, z: 0, yaw: 0, cos: 1, sin: 0 };
    const a = V(), b = V(), push = V();
    let fresh = true, left = 0;
    const toWorld = (v, o) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw), { x, z } = v; v.x = o.x + x * c + z * s; v.z = o.z - x * s + z * c; return v; };
    const turnBack = (v) => { const { x, z } = v; v.x = x * now.cos - z * now.sin; v.z = x * now.sin + z * now.cos; return v; };

    /** Where every point would be if nothing had weight. */
    const aims = (bones) => {
        chains.forEach((c) => c.nodes.forEach((n, k) => {
            if (c.kind === 'sleeve') { n.aim.copy(arms[c.arm].line[c.point]); n.aim.y -= k * c.link; }
            else {
                n.aim.copy(c.rest[k]).applyMatrix4(bones[at.spine]);
                if (c.kind === 'hair') n.aim.lerp(a.copy(c.rest[k]).applyMatrix4(bones[at.head]), 1 - smoothstep(k / LINKS, 0.2, 0.8));
            }
        }));
        ring.forEach((n) => n.aim.copy(n.rest).applyMatrix4(bones[at.hips]));
    };
    const settle = () => {
        [...chains.flatMap((c) => c.nodes), ...ring].forEach((n) => { toWorld(n.p.copy(n.aim), place); n.q.copy(n.p); n.was.copy(n.aim); });
        Object.assign(before, place);
    };

    const small = (t, feet, bones, goX, goZ) => {
        const cos = Math.cos(now.yaw), sin = Math.sin(now.yaw);
        goX *= ALONG; goZ *= ALONG;
        const gust = 0.55 + 0.45 * Math.sin(t * 0.6) * Math.sin(t * 0.23 + 1), wx = 0.55 * gust, wz = 0.22 * Math.sin(t * 0.9) * gust;
        chains.forEach((c) => {
            const keep = Math.exp(-c.air * STEP);
            c.nodes.forEach((n, k) => {
                toWorld(a.copy(n.now), now);
                if (!k) { n.q.copy(n.p); n.p.copy(a); return; }
                b.copy(n.p).sub(n.q);
                b.x = goX + (b.x - goX) * keep; b.y *= keep; b.z = goZ + (b.z - goZ) * keep;
                n.q.copy(n.p);
                n.p.add(b);
                n.p.x += wx * c.wind * STEP * STEP * (1 + 0.5 * Math.sin(t * 2.3 + k + c.nodes[0].p.x * 9));
                n.p.y -= FALL * STEP * STEP;
                n.p.z += wz * c.wind * STEP * STEP;
                n.p.lerp(a, c.stiff);
                const up = c.nodes[k - 1].p;
                n.p.sub(up).setLength(c.link).add(up);
                // on the body, never in it
                if (c.rest) {
                    const middle = push.set(0, c.rest[k].y, 0).applyMatrix4(bones[at.spine]);
                    const own = Math.hypot(n.now.x - middle.x, n.now.z - middle.z) * (c.kind === 'hair' ? 0.94 : 0.99);
                    toWorld(middle, now);
                    const dx = n.p.x - middle.x, dz = n.p.z - middle.z, d = Math.hypot(dx, dz);
                    if (d < own && d > 0.001) { n.p.x += dx / d * (own - d); n.p.z += dz / d * (own - d); }
                }
                else {
                    // a sleeve stays on its own side of her
                    const side = c.arm ? -1 : 1, dx = n.p.x - now.x, dz = n.p.z - now.z, x = dx * cos - dz * sin, z = dx * sin + dz * cos;
                    const least = Math.min(side * n.now.x, 0.17 * Math.sqrt(Math.max(0, 1 - (z / 0.15) ** 2)));
                    if (side * x < least) { const by = (least - side * x) * side; n.p.x += by * cos; n.p.z -= by * sin; }
                }
                const far = c.far * k / LINKS, off = b.copy(n.p).sub(a), size = off.length();
                if (size > far) n.p.copy(a).addScaledVector(off, far / size);
            });
        });
        // ---- the skirt
        ring.forEach((n) => {
            toWorld(a.copy(n.now), now);
            const keep = n.row ? 0.955 : 0.93;
            b.copy(n.p).sub(n.q);
            b.x = goX + (b.x - goX) * keep; b.z = goZ + (b.z - goZ) * keep;
            n.q.copy(n.p);
            n.p.add(b);
            // it hangs from the cloth above it and wants to fall straight again
            if (n.above) { toWorld(b.copy(n.above.now), now); a.x += (n.above.p.x - b.x) * 0.75; a.z += (n.above.p.z - b.z) * 0.75; }
            const back = n.row ? 0.028 : 0.05;
            n.p.x += (a.x - n.p.x) * back + wx * 0.25 * STEP * STEP;
            n.p.z += (a.z - n.p.z) * back;
            n.p.y = a.y;
        });
        ring.forEach((n) => {
            const m = n.next, dx = m.p.x - n.p.x, dz = m.p.z - n.p.z, d = Math.hypot(dx, dz);
            if (d <= n.gap) return;
            const k = (d - n.gap) / d * 0.3;
            n.p.x += dx * k; n.p.z += dz * k; m.p.x -= dx * k; m.p.z -= dz * k;
        });
        for (let i = 0; i < 2; i++) {
            const foot = feet[i], side = i ? -1 : 1;
            for (let row = 0; row < 2; row++) {
                const heel = Math.min(foot.z, 0), share = row ? 1 : 0.5, r = row ? 0.094 : 0.082;
                toWorld(push.set(side * 0.047 + foot.x * share, 0, shape.ocz + (row ? 0.018 : 0.012) + foot.z * share + heel * (row ? 0.42 : 0.2)), now);
                for (let k = 0; k < ROUND; k++) {
                    const n = ring[row * ROUND + k], ux = n.ux * cos + n.uz * sin, uz = n.uz * cos - n.ux * sin;
                    // every part of the cloth stays on its own side of the leg
                    const dx = n.p.x - push.x, dz = n.p.z - push.z, out = dx * ux + dz * uz, beside = Math.abs(dx * uz - dz * ux);
                    const by = beside < r ? Math.sqrt(r * r - beside * beside) - out : 0;
                    if (by > 0) { n.p.x += ux * by; n.p.z += uz * by; }
                }
            }
        }
    };

    /** x, z, yaw: where she stands, in her own measure. feet: from the steps. */
    const update = (dt, t, x, z, yaw, bones, feet) => {
        Object.assign(place, { x, z, yaw });
        aims(bones);
        if (fresh || Math.hypot(x - before.x, z - before.z) > 0.6) { settle(); fresh = false; left = 0; }
        left += dt;
        const count = Math.min(Math.floor(left / STEP), 8), turned = Math.atan2(Math.sin(yaw - before.yaw), Math.cos(yaw - before.yaw));
        left = Math.min(left - count * STEP, STEP);
        for (let i = 1; i <= count; i++) {
            const k = i / count;
            now.x = before.x + (x - before.x) * k; now.z = before.z + (z - before.z) * k; now.yaw = before.yaw + turned * k;
            for (const c of chains) for (const n of c.nodes) n.now.copy(n.was).lerp(n.aim, k);
            for (const n of ring) n.now.copy(n.was).lerp(n.aim, k);
            small(t + (i - count) * STEP, feet, bones, (x - before.x) / count, (z - before.z) / count);
        }
        if (!count) return;
        now.cos = Math.cos(yaw); now.sin = Math.sin(yaw);
        chains.forEach((c, i) => c.nodes.forEach((n, k) => {
            n.was.copy(n.aim);
            turnBack(uChain.value[i * (LINKS + 1) + k].copy(n.p).sub(toWorld(a.copy(n.aim), place)));
        }));
        ring.forEach((n, i) => { n.was.copy(n.aim); turnBack(uHem.value[i].copy(n.p).sub(toWorld(a.copy(n.aim), place))); });
        Object.assign(before, place);
    };
    return { uChain, uHem, update, reset: () => { fresh = true; } };
};
