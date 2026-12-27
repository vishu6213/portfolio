import {
    BoxGeometry, CapsuleGeometry, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PointLight, Shape, SphereGeometry, TorusGeometry, Vector2,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const gloss = (color, more) => new MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12, ...more });
const mesh = (geometry, material, x = 0, y = 0, z = 0, turn) => {
    const one = new Mesh(geometry, material);
    one.position.set(x, y, z);
    if (turn) one.rotation.set(...turn);
    return one;
};

const lantern = () => {
    const group = new Group(), paper = gloss('#e8452c', { emissive: '#ff5a1c', emissiveIntensity: 0.42 }), wood = gloss('#2a1410'), gold = gloss('#e8b45a', { metalness: 0.9, roughness: 0.22 });
    const line = Array.from({ length: 65 }, (_, i) => {
        const t = i / 64, y = t * 1.5 - 0.75;
        return new Vector2(0.36 + 0.42 * Math.sqrt(Math.max(1 - (y / 0.80) ** 2, 0)) - Math.abs(Math.cos(t * Math.PI * 9)) * 0.028, y);
    });
    group.add(mesh(new LatheGeometry(line, 56), paper));
    for (const y of [-0.82, 0.82]) group.add(mesh(new CylinderGeometry(0.41, 0.41, 0.16, 40), wood, 0, y), mesh(new TorusGeometry(0.41, 0.028, 12, 48), gold, 0, y * 0.91, 0, [Math.PI / 2, 0, 0]));
    group.add(mesh(new TorusGeometry(0.13, 0.026, 12, 28), gold, 0, 1.02), mesh(new CylinderGeometry(0.02, 0.02, 0.24, 8), gold, 0, -1.0), mesh(new SphereGeometry(0.075, 20, 16), gold, 0, -1.12), mesh(new CylinderGeometry(0.045, 0.085, 0.42, 18), gloss('#b3261a'), 0, -1.38));
    return group;
};

const torii = () => {
    const group = new Group(), red = gloss('#d8321c'), dark = gloss('#2a1512'), gold = gloss('#e8b45a', { metalness: 0.9, roughness: 0.22 });
    const beam = (width, tall, lift, deep) => {
        const shape = new Shape();
        shape.moveTo(-width, lift); shape.quadraticCurveTo(0, -lift * 0.5, width, lift); shape.lineTo(width * 1.03, lift + tall); shape.quadraticCurveTo(0, tall - lift * 0.5, -width * 1.03, lift + tall); shape.closePath();
        return new ExtrudeGeometry(shape, { depth: deep, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 24 }).translate(0, 0, -deep / 2);
    };
    group.add(mesh(beam(1.08, 0.13, 0.14, 0.34), dark, 0, 0.83), mesh(beam(1.0, 0.15, 0.13, 0.25), red, 0, 0.66), mesh(new RoundedBoxGeometry(1.72, 0.13, 0.15, 3, 0.02), red, 0, 0.28), mesh(new RoundedBoxGeometry(0.2, 0.3, 0.09, 3, 0.02), dark, 0, 0.5), mesh(new RoundedBoxGeometry(0.13, 0.22, 0.11, 3, 0.02), gold, 0, 0.5));
    for (const side of [-1, 1]) group.add(mesh(new CylinderGeometry(0.095, 0.12, 1.75, 32), red, side * 0.64, -0.16, 0, [0, 0, side * 0.035]), mesh(new CylinderGeometry(0.145, 0.155, 0.24, 32), dark, side * 0.67, -0.95));
    return group;
};

const blossom = () => {
    const group = new Group(), pink = gloss('#ff86ab'), heart = gloss('#d92a5e'), gold = gloss('#ffbf4a');
    // a ball pulled into a petal: narrow at the stem, wide and notched at the tip, cupped along its length
    const geometry = new SphereGeometry(1, 48, 40), { position } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), v = (position.getY(i) + 1) / 2, z = position.getZ(i), wide = x * (0.34 + 0.34 * v);
        position.setXYZ(i, wide, v * 1.02 - 0.17 * Math.exp(-((wide / 0.13) ** 2)) * Math.max(v - 0.55, 0) * 2.2, z * 0.075 + wide * wide * 0.7 + v * v * 0.26);
    }
    geometry.computeVertexNormals();
    for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2, arm = mesh(geometry, pink, -Math.sin(angle) * 0.07, Math.cos(angle) * 0.07, i * 0.006);
        arm.rotation.z = angle;
        group.add(arm);
        for (const [turn, far] of [[0.3, 0.33], [-0.32, 0.27]]) group.add(mesh(new SphereGeometry(0.036, 14, 12), gold, -Math.sin(angle + turn) * far, Math.cos(angle + turn) * far, 0.27));
    }
    group.add(mesh(new SphereGeometry(0.15, 28, 20), heart, 0, 0, 0.14));
    return group;
};

/** A small robot that looks at the pointer and blinks. */
const robot = () => {
    const group = new Group(), head = new Group(), white = gloss('#fff4e6'), red = gloss('#d8321c'), glass = gloss('#170d14', { roughness: 0.08 }), glow = new MeshStandardMaterial({ color: '#000', emissive: '#ffd27a', emissiveIntensity: 2.6 });
    const eyes = [-0.21, 0.21].map((x) => mesh(new CapsuleGeometry(0.062, 0.1, 8, 18), glow, x, 0.02, 0.50));
    const smile = mesh(new TorusGeometry(0.12, 0.018, 10, 24, Math.PI), glow, 0, -0.13, 0.505, [0, 0, Math.PI]);
    head.add(mesh(new RoundedBoxGeometry(1.24, 0.96, 0.92, 8, 0.3), white), mesh(new RoundedBoxGeometry(0.98, 0.62, 0.3, 8, 0.14), glass, 0, 0, 0.35), ...eyes, smile, mesh(new CylinderGeometry(0.022, 0.022, 0.26, 10), white, 0, 0.58), mesh(new SphereGeometry(0.085, 24, 18), red, 0, 0.75));
    for (const side of [-1, 1]) head.add(mesh(new CylinderGeometry(0.17, 0.17, 0.12, 32), red, side * 0.66, 0, 0, [0, 0, Math.PI / 2]));
    head.position.y = 0.34;
    const arms = [-1, 1].map((side) => mesh(new CapsuleGeometry(0.095, 0.32, 8, 18), white, side * 0.42, -0.45, 0.04, [0, 0, side * 0.36]));
    group.add(head, mesh(new CapsuleGeometry(0.33, 0.22, 10, 32), white, 0, -0.5), mesh(new TorusGeometry(0.26, 0.05, 12, 40), red, 0, -0.17, 0, [Math.PI / 2, 0, 0]), mesh(new BoxGeometry(0.2, 0.05, 0.03), glow, 0, -0.46, 0.33), ...arms);
    group.userData.live = (clock, look) => {
        head.rotation.set(-look.y * 0.38, look.x * 0.62, Math.sin(clock * 0.9) * 0.05);
        const blink = Math.max(1 - Math.abs(((clock * 0.31) % 1) - 0.5) * 42, 0);
        eyes.forEach((eye) => { eye.scale.y = 1 - blink * 0.9; });
        arms[1].rotation.z = 0.36 + Math.max(Math.sin(clock * 0.45), 0) ** 6 * (1.9 + Math.sin(clock * 9) * 0.25);     // now and then it waves
    };
    return group;
};

/* Where each one floats: share of the half width and height, on wide screens and on phones */
const THINGS = [
    { make: lantern, at: [-0.77, 0.42], phone: [-0.70, 0.80], size: 1.04, small: 0.46, turn: [0.1, 0.3, 0.12] },
    { make: torii, at: [0.76, 0.46], phone: [0.66, 0.80], size: 1.12, small: 0.48, turn: [0.12, -0.5, -0.06] },
    { make: blossom, at: [-0.70, -0.50], phone: [-0.68, -0.84], size: 1.12, small: 0.48, turn: [-0.25, 0.35, 0.2] },
    { make: robot, at: [0.73, -0.46], phone: [0.62, -0.82], size: 1.20, small: 0.56, turn: [0, -0.12, 0] },
];

export default ({ scene }) => {
    const warm = new PointLight('#ff9a4a', 14, 14);
    warm.position.set(-6, 1, 4);
    scene.add(warm);
    const things = THINGS.map((plan) => {
        const group = plan.make();
        scene.add(group);
        return { plan, group, home: new Vector2(), at: new Vector2(), speed: new Vector2(), spin: 0, spinV: 0, look: new Vector2() };
    });
    const pull = new Vector2(), goal = new Vector2();
    return {
        fit: ({ width, height, phone }) => things.forEach((one) => {
            const [x, y] = phone ? one.plan.phone : one.plan.at;
            one.home.set((x * width) / 2, (y * height) / 2);
            one.group.scale.setScalar(phone ? one.plan.small : one.plan.size * Math.min(1.15, Math.max(0.62, width / 14)));
        }),
        update: (clock, dt, { hand }) => things.forEach((one, i) => {
            const { group, plan, home, at, speed, look } = one;
            const seen = hand.x < 999;
            goal.set(Math.sin(clock * 0.5 + i * 2) * 0.05, Math.sin(clock * 0.8 + i * 1.7) * 0.12);
            if (seen) {                                             // drawn to the pointer when it comes close, otherwise only turning towards it
                pull.copy(hand).sub(home);
                const far = pull.length();
                if (far < 2.6) goal.addScaledVector(pull, 0.26 * (1 - far / 2.6));
                look.lerp(pull.set(Math.max(-1, Math.min(1, pull.x / 5)), Math.max(-1, Math.min(1, pull.y / 4))), 1 - Math.exp(-dt * 5));
            }
            speed.addScaledVector(goal.sub(at), 46 * dt).multiplyScalar(Math.exp(-dt * 7));
            at.addScaledVector(speed, dt);
            one.spinV += (Math.round(one.spin / (Math.PI * 2)) * Math.PI * 2 - one.spin) * 40 * dt;
            one.spinV *= Math.exp(-dt * 3.4);
            one.spin += one.spinV * dt;
            group.position.set(home.x + at.x, home.y + at.y, 0);
            group.rotation.set(plan.turn[0] - look.y * 0.3 + Math.sin(clock * 0.6 + i) * 0.06, plan.turn[1] + look.x * 0.45 + one.spin + Math.sin(clock * 0.45 + i * 2) * 0.16, plan.turn[2] + Math.sin(clock * 0.7 + i * 1.3) * 0.05);
            group.userData.live?.(clock, look);
        }),
        tap: (spot) => things.forEach((one) => { if (spot.distanceTo(one.home) < 1.4 * one.group.scale.x) one.spinV += 17; }),
    };
};
