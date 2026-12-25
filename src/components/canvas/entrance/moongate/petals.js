import * as THREE from 'three';
import { at } from './moonGateArt';

/** Where petals let go: the great bough, the two trees, the near branch (painting px). */
const SOURCES = [
    { x: 20, y: 20, w: 660, h: 230, share: 0.56 },
    { x: 300, y: 270, w: 340, h: 130, share: 0.2 },
    { x: 1110, y: 305, w: 200, h: 100, share: 0.14 },
    { x: 0, y: 640, w: 280, h: 150, share: 0.1 },
];
const rand = (a, b) => a + Math.random() * (b - a);

const letGo = (p, from) => {
    let source = from;
    if (!source) {
        let pick = Math.random();
        source = SOURCES.find((s) => (pick -= s.share) <= 0) ?? SOURCES[0];
    }
    p.x = rand(source.x, source.x + source.w);
    p.y = rand(source.y, source.y + source.h);
    p.vx = from ? rand(-60, 90) : rand(0, 20);
    p.vy = from ? rand(-50, 30) : 0;
    p.age = 0;
    p.life = rand(9, 17);
    return p;
};

/** `near` petals pass close to the lens: larger, quicker, few. */
export const createPetals = (count, near) => Array.from({ length: count }, () => {
    const p = letGo({
        size: near ? rand(26, 44) : 6 + Math.random() ** 2 * 11,
        speed: near ? rand(1.7, 2.3) : rand(0.75, 1.25),
        spin: [rand(-2.2, 2.2), rand(-1.8, 1.8), rand(-1.2, 1.2)],
        turn: [rand(0, 6), rand(0, 6), rand(0, 6)],
        phase: rand(0, 6),
    });
    p.age = rand(0, p.life);                 // already in the air when the scene opens
    p.x += p.age * 42 * p.speed;
    p.y += p.age * 30 * p.speed;
    return p;
});

/** Shake loose a flurry around a painting position. */
export const burst = (petals, x, y, amount) => {
    const oldest = [...petals].sort((a, b) => b.age / b.life - a.age / a.life).slice(0, amount);
    oldest.forEach((p) => letGo(p, { x: x - 60, y: y - 40, w: 120, h: 80 }));
};

const dummy = new THREE.Object3D();
const tint = new THREE.Color();

/** wind: { x, y, vx, vy } is the pointer and its speed in painting px; it sweeps petals along. */
export const stepPetals = (mesh, petals, now, dt, wind, blow) => {
    petals.forEach((p, i) => {
        p.age += dt;
        if (p.age > p.life || p.y > 960 || p.x > 1860) letGo(p);

        const gust = 34 + 26 * Math.sin(now * 0.35 + p.y * 0.004) + 14 * Math.sin(now * 1.1 + p.phase);
        let ax = (gust * p.speed - p.vx) * 1.4;
        let ay = ((30 + 16 * Math.sin(now * 1.9 + p.phase)) * p.speed - p.vy) * 1.6;
        const dx = p.x - wind.x, dy = p.y - wind.y;
        const reach = Math.exp(-(dx * dx + dy * dy) / 17000);
        ax += wind.vx * reach * 3.2;
        ay += wind.vy * reach * 3.2;
        if (blow > 0) {                      // the doors breathe out
            const r = Math.hypot(p.x - 888, p.y - 430) + 60;
            ax += ((p.x - 888) / r) * blow * 420;
            ay += ((p.y - 430) / r) * blow * 300;
        }
        p.vx += ax * dt;
        p.vy += ay * dt;
        p.x += (p.vx + Math.sin(now * 1.6 + p.phase) * 16) * dt;
        p.y += p.vy * dt;

        const lively = 1 + Math.min(2, Math.hypot(p.vx, p.vy) / 120);
        for (let k = 0; k < 3; k++) p.turn[k] += p.spin[k] * lively * dt;
        dummy.position.set(...at(p.x, p.y, 12));
        dummy.rotation.set(...p.turn);
        dummy.scale.setScalar(p.size * Math.min(1, p.age * 1.6, (p.life - p.age) * 0.9));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        // moonlight from the upper right: petals flash as they turn into it
        const facing = Math.abs(Math.cos(p.turn[0]) * Math.cos(p.turn[1] - 0.5));
        const lit = 0.32 + 0.68 * facing ** 1.5;
        mesh.setColorAt(i, tint.setRGB(lit, lit * 0.88, lit * 0.96));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
};
