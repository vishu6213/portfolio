import * as THREE from 'three';

// Small cloth simulation for the balcony curtains: pinned along the rail, carried by wind that pushes on the
// fabric according to how each part faces it, so it fills, folds and swings back by itself.
const COLS = 24;
const ROWS = 26;
export const CURTAIN_W = 2.0;
export const CURTAIN_H = 2.62;
export const STEP = 1 / 60;
const GATHER = 0.56; // how tightly it hangs on the rail
const ITERATIONS = 6;
const at = (c, r) => r * (COLS + 1) + c;

export const createCloth = (seed) => {
    const geometry = new THREE.PlaneGeometry(CURTAIN_W, CURTAIN_H, COLS, ROWS);
    geometry.translate(CURTAIN_W / 2, -CURTAIN_H / 2, 0);
    const pos = geometry.attributes.position.array;
    for (let r = 0; r <= ROWS; r++) {
        for (let c = 0; c <= COLS; c++) {
            const i = at(c, r) * 3;
            pos[i] *= GATHER;
            pos[i + 2] = 0.085 + Math.sin((c / COLS) * 21 + seed) * 0.042;
        }
    }
    const links = [];
    const restX = CURTAIN_W / COLS;
    const restY = CURTAIN_H / ROWS;
    const diagonal = Math.hypot(restX, restY);
    for (let r = 0; r <= ROWS; r++) {
        for (let c = 0; c <= COLS; c++) {
            if (c < COLS && r > 0) links.push(at(c, r), at(c + 1, r), restX);
            if (r < ROWS) links.push(at(c, r), at(c, r + 1), restY);
            if (c < COLS && r < ROWS && r > 0) links.push(at(c, r), at(c + 1, r + 1), diagonal, at(c + 1, r), at(c, r + 1), diagonal);
            if (c < COLS - 1 && r > 0) links.push(at(c, r), at(c + 2, r), -restX * 1.25); // keeps folds round, never sharp
        }
    }
    geometry.computeVertexNormals();
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(1, -1.3, 0.6), 2.4);
    const cloth = { geometry, prev: pos.slice(), links, seed };
    for (let i = 0; i < 90; i++) stepCloth(cloth, i * STEP, 0);
    return cloth;
};

export const stepCloth = (cloth, time, push) => {
    const { geometry, prev, links, seed } = cloth;
    const pos = geometry.attributes.position.array;
    const normal = geometry.attributes.normal.array;
    const dt2 = STEP * STEP;
    // long breaths of wind with a calm in between
    const breath = Math.sin(time * 0.52 + seed) * 0.6 + Math.sin(time * 0.31 + seed * 2.3) * 0.4;
    const gust = 0.5 + 0.75 * THREE.MathUtils.smoothstep(breath, -0.7, 0.8);

    for (let r = 1; r <= ROWS; r++) {
        for (let c = 0; c <= COLS; c++) {
            const i = at(c, r) * 3;
            const x = pos[i], y = pos[i + 1], z = pos[i + 2];
            const vx = (x - prev[i]) / STEP, vy = (y - prev[i + 1]) / STEP, vz = (z - prev[i + 2]) / STEP;
            // eddies travel down and along the cloth
            const eddy = Math.sin(time * 2.1 + seed * 3 + y * 2.4 - x * 1.6) + 0.55 * Math.sin(time * 3.7 - seed + y * 4.1 + x * 2.7);
            const wx = (1.5 + 0.7 * eddy) * gust + push - vx;
            const wy = 0.25 * eddy * gust - vy;
            const wz = (2.1 + 1.15 * eddy) * gust - vz;
            const nx = normal[i], ny = normal[i + 1], nz = normal[i + 2];
            const catches = (nx * wx + ny * wy + nz * wz) * 2.1;
            const ax = nx * catches + wx * 0.42;
            const ay = ny * catches + wy * 0.2 - 4.6;
            const az = nz * catches + wz * 0.16;
            prev[i] = x; prev[i + 1] = y; prev[i + 2] = z;
            pos[i] = x + (vx * STEP) * 0.985 + ax * dt2;
            pos[i + 1] = y + (vy * STEP) * 0.985 + ay * dt2;
            pos[i + 2] = z + (vz * STEP) * 0.985 + az * dt2;
        }
    }

    const pinned = COLS + 1;
    for (let iteration = 0; iteration < ITERATIONS; iteration++) {
        for (let k = 0; k < links.length; k += 3) {
            const a = links[k], b = links[k + 1];
            const wa = a < pinned ? 0 : 1, wb = b < pinned ? 0 : 1;
            if (!wa && !wb) continue;
            const i = a * 3, j = b * 3;
            const dx = pos[j] - pos[i], dy = pos[j + 1] - pos[i + 1], dz = pos[j + 2] - pos[i + 2];
            const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
            const rest = links[k + 2];
            // a negative length is a minimum: neighbours but one may not fold flat onto each other
            if (rest < 0 && distance > -rest) continue;
            const correction = (distance - Math.abs(rest)) / distance / (wa + wb) * (rest < 0 ? 0.3 : 1);
            pos[i] += dx * correction * wa; pos[i + 1] += dy * correction * wa; pos[i + 2] += dz * correction * wa;
            pos[j] -= dx * correction * wb; pos[j + 1] -= dy * correction * wb; pos[j + 2] -= dz * correction * wb;
        }
    }
    for (let i = pinned * 3; i < pos.length; i += 3) {
        if (pos[i + 2] < 0.1) pos[i + 2] = 0.1; // never through the window frame
        if (pos[i + 1] < -2.8) pos[i + 1] = -2.8; // nor through the floor
    }
    geometry.computeVertexNormals();
};
