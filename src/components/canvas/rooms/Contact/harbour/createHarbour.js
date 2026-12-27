import * as THREE from 'three';
import { compileGently } from '../../../../../utils/gpu/prepare';
import { asReflection, paintedIn } from '../../../../../utils/gpu/economy';
import { block, cherryTree, colored, lanternGeometry, merge, rand, toriiGeometry } from '../../../entrance/sakura/gardenModels';
import {
    DECK_Y, WATER_Y, createBlossomMaterial, createBurstMaterial, createCraneMaterial, createHaloMaterial, createPaperMaterial,
    createPetalMaterial, createSeaMaterial, createSkyMaterial, createSolidMaterial, createUniforms, swellAt,
} from './harbourShaders';
import { SIGN, boatGeometry, driftGeometry, pagodaGeometry, paperPlaneGeometry, pierGeometry, sailGeometry, signGeometry } from './harbourModels';
import { paperArt, plain, plaqueArt, sailArt, signArt } from './lanternArt';

const { damp, lerp, smoothstep: smooth } = THREE.MathUtils;
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const HALF = new THREE.Object3D();
const DOORSTEP = 1.9;                                                         // the passage behind the door ends here; nothing may reach into it
const PIER = { width: 2.7, from: DOORSTEP, to: -4.1, deck: DECK_Y, lampZ: -2.3, lampX: 1.76 };
const PLANK = 0.235;
const GATE = { z: -21, scale: 1.7 };
const LAMP_CORD = 0.24;
const DRIFTING = 20, CRANES = 5;
const FLIGHT = 4.6;                                                           // seconds the paper plane is in the air

/** Where the five boats lie: x, z and size. In a wide arc, or on a narrow screen two, one, two, the far ones larger. */
export const MOORINGS = {
    wide: [[-4.45, -8.1, 0.80], [-2.28, -8.7, 0.80], [0, -9.0, 0.81], [2.28, -8.7, 0.80], [4.45, -8.1, 0.80]],
    narrow: [[-1.15, -6.25, 0.555], [1.15, -6.25, 0.555], [0, -11.0, 0.88], [-3.05, -16.8, 1.4], [3.05, -16.8, 1.4]],
};
const COMING_FROM = [[-15, -13], [-7, -27], [0, -30], [7, -27], [15, -13]];

/** The harbour in one go; harbourSteps() is the same with a pause after every few milliseconds of work. */
export const createHarbour = (options) => {
    const steps = harbourSteps(options);
    for (;;) {
        const { done, value } = steps.next();
        if (done) return value;
    }
};

/**
 * Builds the harbour once: { group, update, pick, touch, arrive, setNarrow, boats, dispose, ... }. Its origin is the visitor's eye.
 */
export function* harbourSteps({ textures, boulder, choices, lowTier }) {
    const group = new THREE.Group(), reflected = new THREE.Group(), dry = new THREE.Group();
    group.add(reflected, dry);
    const uniforms = createUniforms(textures);

    const tiled = (source, srgb = true) => {
        const map = source.clone();
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.anisotropy = 8;
        if (srgb) map.colorSpace = THREE.SRGBColorSpace;
        map.needsUpdate = true;
        return map;
    };
    const white = plain('#ffffff'), wood = tiled(textures.wood), stone = tiled(textures.stone), washi = paperArt();
    const solid = (map, options) => createSolidMaterial(uniforms, map, options);
    const timber = solid(wood, { tint: '#e8b48c', side: THREE.DoubleSide });
    const darkTimber = solid(wood, { tint: '#9a6a55' });
    const gold = solid(white, { tint: '#c98a2c', glow: 0.35 });
    const tiles = solid(white, { tint: '#4a5674', side: THREE.DoubleSide });
    const rock = solid(stone, { tint: '#b3a4a4' });

    const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.raycast = () => {};
        parent.add(mesh);
        return mesh;
    };
    const many = (parent, geometry, material, count) => {
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.frustumCulled = false;
        mesh.raycast = () => {};
        parent.add(mesh);
        return mesh;
    };
    /** Instances placed by the shader itself. columns: { name: [size, values] } */
    const cards = (parent, shape, material, count, columns) => {
        const g = new THREE.InstancedBufferGeometry();
        g.index = shape.index;
        g.attributes.position = shape.attributes.position;
        g.attributes.uv = shape.attributes.uv;
        Object.entries(columns).forEach(([name, [size, values]]) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(values), size)));
        g.instanceCount = count;
        const mesh = add(parent, g, material);
        mesh.frustumCulled = false;
        return mesh;
    };
    const put = (mesh, i, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => {
        HALF.position.set(x, y, z);
        HALF.rotation.set(rx, ry, rz);
        HALF.scale.setScalar(s);
        HALF.updateMatrix();
        mesh.setMatrixAt(i, HALF.matrix);
    };

    // ---- sky and sea ----------------------------------------------------------------------------------------------
    yield;
    const dome = add(reflected, new THREE.SphereGeometry(125, 48, 32), createSkyMaterial(uniforms));
    dome.renderOrder = 5;                                                     // last of the solid things, so nothing hidden is painted
    dome.frustumCulled = false;

    const mirror = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType });
    const mirrorMatrix = new THREE.Matrix4();
    // rows get wider apart and longer with the distance
    yield;
    const seaShape = new THREE.PlaneGeometry(1, 1, lowTier ? 60 : 110, lowTier ? 80 : 130);
    const seaAt = seaShape.attributes.position;
    for (let i = 0; i < seaAt.count; i++) {
        const v = 0.5 - seaAt.getY(i), z = DOORSTEP - 5 * v - 117 * v ** 2.6;          // v = 0 is the near edge
        seaAt.setXYZ(i, seaAt.getX(i) * (30 + Math.max(-z, 0) * 3.1), 0, z);
    }
    const seaIndex = seaShape.index.array;
    for (let i = 0; i < seaIndex.length; i += 3) [seaIndex[i], seaIndex[i + 1]] = [seaIndex[i + 1], seaIndex[i]];
    const seaMaterial = createSeaMaterial(uniforms, mirror.texture, mirrorMatrix);
    seaMaterial.side = THREE.DoubleSide;
    const sea = add(dry, seaShape, seaMaterial, 0, WATER_Y, 0);
    sea.frustumCulled = false;
    sea.renderOrder = 4;

    // ---- the gate in the water ----------------------------------------------------------------------------------------
    yield;
    const torii = toriiGeometry();
    const gate = new THREE.Group();
    gate.position.set(0, WATER_Y, GATE.z);
    gate.scale.setScalar(GATE.scale);
    reflected.add(gate);
    add(gate, merge([torii.posts, torii.crown]), solid(tiled(textures.paint), { tint: '#ff4a2e', rim: 1.6, glow: 0.9 }));
    add(gate, colored(new THREE.PlaneGeometry(0.62, 0.86), 1), solid(plaqueArt(), { glow: 0.5 }), 0, 4.27, 0.166);
    [-1, 1].forEach((s, i) => uniforms.uFoot.value[i].set(s * 2.48 * GATE.scale, GATE.z, 0.62, 0.62));

    // ---- islands: rocks, a mound, cherry trees ----------------------------------------------------------------------------
    const islands = [
        { x: -12.2, z: -14.5, size: 2.6, tree: 1.0, turn: 0.4, kind: 1 },
        { x: 13.4, z: -16.5, size: 2.8, tree: 1.1, turn: 2.2, kind: 2 },
        { x: -20.5, z: -31, size: 3.8, tree: 1.35, turn: 4.0, kind: 2 },
        { x: 18, z: -41, size: 5.6, tree: 0, turn: 0, kind: 1 },
        { x: 25.5, z: -39, size: 3.6, tree: 1.2, turn: 1.0, kind: 1 },
    ];
    const moss = solid(stone, { tint: '#8d9a5c' });
    const bark = solid(stone, { tint: '#6b4a44' });
    const blossom = { place: [], crown: [] };
    yield;
    const kinds = { 1: cherryTree(1) };
    yield;
    kinds[2] = cherryTree(2);
    yield;
    const rocksPer = lowTier ? 9 : 15;
    let rocks = [];
    yield;
    boulder.updateMatrixWorld(true);
    boulder.traverse((node) => {
        if (!node.isMesh) return;
        const g = node.geometry.clone();
        if (!g.attributes.normal) g.computeVertexNormals();
        g.applyMatrix4(node.matrixWorld);
        ['tangent', 'color'].forEach((name) => g.deleteAttribute(name));
        rocks.push(many(reflected, colored(g, 1), node.material.map ? solid(node.material.map, { tint: '#d8c6c2' }) : rock, islands.length * rocksPer));
    });
    islands.forEach(({ x, z, size, tree, turn, kind }, n) => {
        const mound = new THREE.SphereGeometry(1, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), p = mound.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.13 * Math.sin(a * 3 + n) + 0.08 * Math.sin(a * 5 + n * 2);
            p.setXYZ(i, p.getX(i) * size * k, p.getY(i) * size * 0.30 - 0.15, p.getZ(i) * size * 0.8 * k);
        }
        mound.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? size * 0.6 : size * 2); });
        mound.computeVertexNormals();
        add(reflected, colored(mound, 1), moss, x, WATER_Y, z);
        for (let i = 0; i < rocksPer; i++) {
            const a = (i / rocksPer) * Math.PI * 2 + rand(i, n) * 0.4, r = size * (0.92 + rand(i, n + 9) * 0.22), s = (0.5 + rand(i, n + 20) ** 2 * 1.1) * (0.55 + size * 0.17);
            rocks.forEach((mesh) => put(mesh, n * rocksPer + i, x + Math.cos(a) * r, WATER_Y - 0.12 * s, z + Math.sin(a) * r * 0.8, rand(i, 53) * 0.5, rand(i, 54 + n) * 6.3, rand(i, 55) * 0.4, s));
        }
        uniforms.uFoot.value[2 + n]?.set(x, z, size * 1.18, size * 0.98);
        if (!tree) return;
        HALF.position.set(x, WATER_Y + size * 0.22, z);
        HALF.rotation.set(0, turn, 0);
        HALF.scale.setScalar(tree);
        HALF.updateMatrix();
        const trunk = add(reflected, kinds[kind].wood, bark);
        trunk.applyMatrix4(HALF.matrix);
        kinds[kind].tufts.forEach((tuft, j) => {
            if (lowTier && j % 2) return;
            const at = tuft.at.clone().applyMatrix4(HALF.matrix), out = tuft.out.clone().applyQuaternion(HALF.quaternion);
            blossom.place.push(at.x, at.y, at.z, (lowTier ? 2.4 : 1.9) * (0.8 + rand(j, n) * 0.45) * tree);
            blossom.crown.push(out.x, out.y, out.z, rand(j + n * 17, 13));
        });
    });
    yield;
    const petalsMap = textures.blossom.clone();
    petalsMap.colorSpace = THREE.SRGBColorSpace;
    petalsMap.needsUpdate = true;
    cards(reflected, new THREE.PlaneGeometry(1, 1), createBlossomMaterial(uniforms, petalsMap), blossom.place.length / 4, { place: [4, blossom.place], crown: [4, blossom.crown] });

    yield;
    const temple = pagodaGeometry(), pagoda = new THREE.Group();
    pagoda.position.set(18, WATER_Y + 1.45, -41);
    pagoda.scale.setScalar(1.35);
    pagoda.rotation.y = -0.42;
    reflected.add(pagoda);
    add(pagoda, temple.walls, solid(wood, { tint: '#d8765c' }));
    add(pagoda, temple.roofs, tiles);
    const windows = createPaperMaterial(uniforms, washi, { tight: 0.4 });
    windows.uniforms.uLevel.value = 1.5;
    add(pagoda, temple.windows, windows);

    // ---- the pier -------------------------------------------------------------------------------------------------------------
    yield;
    const planks = Math.ceil((PIER.from - PIER.to) / PLANK), plank = colored(block(PIER.width, 0.07, PLANK - 0.018, 3.2, 'x'), 1);
    plank.setAttribute('shift', new THREE.InstancedBufferAttribute(new Float32Array(planks * 3).map((_, i) => (i % 3 === 2 ? 0.78 + rand(i, 7) * 0.34 : rand(i, 1))), 3));
    const deck = many(dry, plank, solid(tiled(textures.floor), { shift: true, rim: 0.7 }), planks);
    for (let i = 0; i < planks; i++) put(deck, i, (rand(i, 3) - 0.5) * 0.07, DECK_Y - 0.035, PIER.from - (i + 0.5) * PLANK, 0, (rand(i, 4) - 0.5) * 0.012, (rand(i, 5) - 0.5) * 0.008);
    add(dry, pierGeometry(PIER), timber);
    const lampPaper = textures.lantern.clone();
    lampPaper.colorSpace = THREE.SRGBColorSpace;
    lampPaper.needsUpdate = true;
    const lampMaterial = createPaperMaterial(uniforms, lampPaper, { flame: [0.5, 0.46], tight: 5 });
    yield;
    const lampShape = lanternGeometry(), cord = colored(new THREE.CylinderGeometry(0.009, 0.009, LAMP_CORD, 5).translate(0, -LAMP_CORD / 2, 0), 1);
    const lamps = [-1, 1].map((s) => {
        const pivot = new THREE.Group();
        pivot.position.set(s * (PIER.lampX + 0.42), DECK_Y + 2.12, PIER.lampZ);
        add(pivot, cord, gold);
        add(pivot, lampShape, lampMaterial, 0, -LAMP_CORD - 0.17, 0).scale.setScalar(0.48);
        dry.add(pivot);
        return { pivot, swing: 0, speed: 0 };
    });

    // ---- the five boats ------------------------------------------------------------------------------------------------------------
    yield;
    const sign = signGeometry(), hull = boatGeometry(2.9, 0.98);
    const boats = choices.map((choice, i) => {
        const boat = new THREE.Group(), stand = new THREE.Group();
        boat.rotation.order = 'YXZ';
        reflected.add(boat);
        boat.add(stand);
        const paper = createPaperMaterial(uniforms, signArt(choice), { flame: [0.5, 0.5], tight: 2.4 }), sides = createPaperMaterial(uniforms, washi, { tight: 2.4 });
        sides.uniforms.uLevel = paper.uniforms.uLevel;
        paper.uniforms.uSeed.value = sides.uniforms.uSeed.value = i * 2.3;
        add(boat, hull, timber);
        add(stand, sign.wood, darkTimber);
        add(stand, sign.paper, paper);
        add(stand, sign.sides, sides);
        add(stand, sign.roof, tiles);
        add(stand, sign.gold, gold);
        return { boat, stand, level: paper.uniforms.uLevel, hover: 0, dim: 0, flash: 0, x: 0, z: 0, tilt: 0, tiltSpeed: 0 };
    });

    // ---- lanterns adrift, a boat under sail, cranes ---------------------------------------------------------------------------------------
    yield;
    const drift = driftGeometry(), driftPapers = many(reflected, drift.paper, createPaperMaterial(uniforms, washi, { tight: 1.5 }), DRIFTING), driftFloats = many(reflected, drift.float, darkTimber, DRIFTING);
    const adrift = Array.from({ length: DRIFTING }, (_, i) => ({ x: (rand(i, 81) - 0.5) * 2, z: rand(i, 82), phase: rand(i, 83) * 9, size: 0.8 + rand(i, 84) * 0.5 }));
    yield;
    const sailing = new THREE.Group();
    sailing.scale.setScalar(1.5);
    reflected.add(sailing);
    add(sailing, boatGeometry(4.2, 1.2), timber);
    add(sailing, colored(block(0.09, 3.9, 0.09, 2), 0.9), darkTimber, 0, 1.75, -0.08);
    add(sailing, colored(sailGeometry(), 1), solid(sailArt(), { side: THREE.DoubleSide, glow: 0.35, rim: 0.5 }), 0, 0.15, 0);
    const craneMap = textures.crane.clone();
    craneMap.colorSpace = THREE.SRGBColorSpace;
    craneMap.needsUpdate = true;
    const cranes = many(reflected, new THREE.PlaneGeometry(1.06, 1, 6, 12), createCraneMaterial(uniforms, craneMap), CRANES);
    cranes.renderOrder = 7;

    // ---- light around the flames, petals, what a click throws up ------------------------------------------------------------------------------
    yield;
    const POSTS = boats.length, FAR = POSTS + lamps.length, HALOS = FAR + 1 + DRIFTING;      // boats first, then the pier's lanterns, the pagoda, those adrift
    const halos = cards(reflected, new THREE.PlaneGeometry(1, 1), createHaloMaterial(uniforms), HALOS, { place: [4, new Float32Array(HALOS * 4)] });
    halos.renderOrder = 8;
    const haloAt = halos.geometry.attributes.place;
    haloAt.setUsage(THREE.DynamicDrawUsage);
    haloAt.setXYZW(FAR, 18, 2.6, -40, 9);
    const petalShape = new THREE.PlaneGeometry(1, 1.25, 3, 3), seeds = (count) => ({ seed: [4, new Float32Array(count * 4).map((_, i) => rand(i, 9))] });
    const petalCount = lowTier ? 90 : 240, burstCount = lowTier ? 40 : 90;
    cards(dry, petalShape, createPetalMaterial(uniforms), petalCount, seeds(petalCount));
    const burst = new THREE.Vector4(0, 0, 0, 99);
    const sparks = cards(dry, petalShape, createBurstMaterial(uniforms, burst), burstCount, seeds(burstCount));
    const plane = add(dry, paperPlaneGeometry(), solid(white, { tint: '#fff4e2', side: THREE.DoubleSide, glow: 0.25 }));
    plane.visible = false;

    // ---- behaviour ---------------------------------------------------------------------------------------------------------------------------------
    let time = 0, arrived = 99, moorings = MOORINGS.wide, ringAt = 0, route = null, flown = 99;
    const at = new THREE.Vector3(), ahead = new THREE.Vector3();
    const ring = (x, z, strength) => {
        uniforms.uRing.value[ringAt].set(x, z, 0, strength);
        ringAt = (ringAt + 1) % uniforms.uRing.value.length;
    };

    /** The visitor walks in: the light comes up, the boats glide to their places and their lanterns are lit one by one. */
    const arrive = () => {
        arrived = 0; flown = 99; burst.w = 99;
        uniforms.uRing.value.forEach((r) => { r.w = 0; });
        boats.forEach((b) => { b.hover = b.dim = b.flash = b.tilt = b.tiltSpeed = 0; });
    };
    /** A lantern is chosen: petals fly up and a paper plane sets out through the gate. */
    const choose = (i) => {
        const b = boats[i], top = WATER_Y + (SIGN.foot + SIGN.height + 0.5) * moorings[i][2], s = b.x ? Math.sign(b.x) : 1;
        b.flash = 1;
        b.tiltSpeed += 0.9 * s;
        burst.set(b.x, top - 0.5, b.z + 0.5, 0);
        ring(b.x, b.z + 0.3, 0.9);
        flown = 0;
        route = new THREE.CatmullRomCurve3([[b.x, top, b.z], [b.x + s * 0.9, top + 1.1, b.z + 1.5], [b.x * 0.4 + s * 0.5, 0.75, -4.6], [-s * 1.2, 1.0, -7.5], [-s * 0.6, 1.9, -13], [0, 1.7, GATE.z], [s * 1.5, 5.5, -48], [s * 3, 11, -80]].map((p) => new THREE.Vector3(...p)));
    };

    const update = ({ time: now, dt, hovered }) => {
        time = now;
        arrived += dt;
        uniforms.uTime.value = now;
        uniforms.uDawn.value = smooth(arrived, 1.2, 5.0);
        uniforms.uRing.value.forEach((r) => { r.z += dt; if (r.z > 4) r.w = 0; });
        burst.w += dt;
        sparks.visible = burst.w < 4;

        boats.forEach((b, i) => {
            const come = 1 - (1 - THREE.MathUtils.clamp((arrived - 1.4 - i * 0.18) / 3.3, 0, 1)) ** 3, [mx, mz, full] = moorings[i], [fx, fz] = COMING_FROM[i];
            b.hover = damp(b.hover, hovered === i ? 1 : 0, 7, dt);
            b.dim = damp(b.dim, hovered >= 0 && hovered !== i ? 1 : 0, 5, dt);
            b.flash = damp(b.flash, 0, 2.2, dt);
            b.x = lerp(fx, mx, come) + Math.sin(now * 0.33 + i * 2.1) * 0.07;
            b.z = lerp(fz, mz, come) + Math.sin(now * 0.27 + i * 1.3) * 0.09 + b.hover * 0.28;
            const s = full * (1 + b.hover * 0.045), h = swellAt(b.x, b.z, now);
            const roll = (swellAt(b.x + 1, b.z, now) - swellAt(b.x - 1, b.z, now)) * 0.42, pitch = (swellAt(b.x, b.z - 0.5, now) - swellAt(b.x, b.z + 0.5, now)) * 0.55;
            b.boat.position.set(b.x, WATER_Y + 0.10 * s + h * 0.85 + b.hover * 0.05, b.z);
            b.boat.rotation.set(-pitch, Math.atan2(-b.x, -b.z) * 0.78 + (1 - come) * (i - (boats.length - 1) / 2) * 0.35 + Math.sin(now * 0.21 + i) * 0.03, roll);
            b.boat.scale.setScalar(s);
            // the tall lantern stands a little loosely: it lags behind the boat like a pendulum turned upside down
            b.tiltSpeed += (-(b.tilt + roll * 0.7) * 34 - b.tiltSpeed * 2.6) * dt;
            b.tilt += b.tiltSpeed * dt;
            b.stand.rotation.z = b.tilt;
            const lit = smooth(arrived, 3.5 + i * 0.32, 4.2 + i * 0.32), level = lit * (1 + b.hover * 0.75 + b.flash * 1.5 - b.dim * 0.35);
            b.level.value = level;
            const y = WATER_Y + (SIGN.foot + SIGN.height * 0.5) * s + h;
            uniforms.uLamp.value[i].set(b.x, y - 0.2, b.z + 0.55, level * 0.9);
            haloAt.setXYZW(i, b.x, y, b.z - 0.4, 4.8 * s * Math.sqrt(level) * (0.85 + b.hover * 0.2));
            uniforms.uFoot.value[7 + i]?.set(b.x, b.z, 1.42 * s, 0.50 * s);
        });

        const breeze = Math.sin(now * 0.9) * 0.05 + Math.sin(now * 2.1) * 0.025;
        lamps.forEach((lamp, i) => {
            lamp.speed += (-(lamp.swing - breeze * (1 + i * 0.3)) * 15 - lamp.speed * 0.7) * dt;
            lamp.swing += lamp.speed * dt;
            lamp.pivot.rotation.set(lamp.swing * 0.4, 0, lamp.swing);
            const level = smooth(arrived, 1.6 + i * 0.3, 2.3 + i * 0.3), { x, y, z } = lamp.pivot.position, drop = LAMP_CORD + 0.17;
            uniforms.uLamp.value[POSTS + i].set(x + Math.sin(lamp.swing) * drop, y - drop, z, level * 0.75);
            haloAt.setXYZW(POSTS + i, x + Math.sin(lamp.swing) * drop, y - drop, z - 0.2, 1.9 * level);
        });
        lampMaterial.uniforms.uLevel.value = smooth(arrived, 1.6, 2.4) * 1.5;

        adrift.forEach((l, i) => {                                            // slowly out to sea, and in again from the near side
            const far = (l.z + now * 0.0042) % 1, z = lerp(-9.5, -46, far), x = l.x * (4.2 - z * 0.44) + Math.sin(now * 0.13 + l.phase) * 0.5;
            const size = l.size * smooth(far, 0, 0.05) * smooth(1 - far, 0, 0.08) + 1e-4, y = WATER_Y + swellAt(x, z, now) * Math.exp(-Math.max(Math.hypot(x, z) - 6, 0) * 0.045);
            const tip = Math.sin(now * 0.9 + l.phase) * 0.05;
            put(driftPapers, i, x, y, z, tip, l.phase + now * 0.05, tip * 0.7, size);
            driftFloats.setMatrixAt(i, HALF.matrix);
            haloAt.setXYZW(FAR + 1 + i, x, y + 0.32 * size, z + 0.2, size > 0.02 ? 1.7 * size : 0);
        });
        driftPapers.instanceMatrix.needsUpdate = driftFloats.instanceMatrix.needsUpdate = haloAt.needsUpdate = true;

        const sx = ((now * 0.32 + 21) % 76) - 38;
        sailing.position.set(sx, WATER_Y + 0.15 + Math.sin(now * 0.7) * 0.05, -44);
        sailing.rotation.set(0, 0.32 + Math.sin(now * 0.1) * 0.05, Math.sin(now * 0.6) * 0.02);

        for (let i = 0; i < CRANES; i++) {                                    // a loose wedge crossing in front of the sun
            const rank = Math.ceil(i / 2), side = i % 2 ? 1 : -1, x = 30 - ((now * 1.35 + 14) % 72) + rank * 1.7;
            put(cranes, i, x, 6.6 + rank * 0.35 * side + Math.sin(now * 0.7 + i) * 0.25 + x * 0.05, -27 - side * rank * 1.4, 0, 0, -0.06, 1.25);
        }
        cranes.instanceMatrix.needsUpdate = true;

        flown += dt;
        plane.visible = !!route && flown < FLIGHT;
        if (plane.visible) {
            const u = flown / FLIGHT, k = u * (0.55 + 0.45 * u);
            route.getPointAt(Math.min(k, 1), at);
            route.getPointAt(Math.min(k + 0.012, 1), ahead);
            plane.position.copy(at);
            plane.up.set(THREE.MathUtils.clamp((ahead.x - at.x) * 1.6, -0.7, 0.7), 1, 0).normalize();
            plane.rotation.setFromRotationMatrix(HALF.matrix.lookAt(at, ahead, plane.up));
            plane.scale.setScalar(smooth(u, 0, 0.05) * 0.95 + 1e-3);
        }
    };

    // ---- what the water shows: the reflected things, seen from below the surface ------------------------------------------------------------
    const eyeCamera = new THREE.PerspectiveCamera();
    const size = new THREE.Vector2(), eye = new THREE.Vector3(), target = new THREE.Vector3(), up = new THREE.Vector3(), surface = new THREE.Vector3();
    const water = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
    let painted = null;
    const renderMirror = (gl, camera) => {
        gl.getDrawingBufferSize(size);
        const share = lowTier ? 0.28 : 0.38, w = Math.max(Math.round(size.x * share), 2), h = Math.max(Math.round(size.y * share), 2);
        if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);
        group.updateWorldMatrix(true, true);
        uniforms.uRoom.value.copy(group.matrixWorld).invert();
        const level = surface.set(0, WATER_Y, 0).applyMatrix4(group.matrixWorld).y;
        camera.updateMatrixWorld();
        eye.setFromMatrixPosition(camera.matrixWorld);
        eye.y = 2 * level - eye.y;
        target.set(0, 0, -1).transformDirection(camera.matrixWorld);
        up.set(0, 1, 0).transformDirection(camera.matrixWorld);
        eyeCamera.position.copy(eye);
        eyeCamera.up.set(-up.x, up.y, -up.z);
        eyeCamera.lookAt(target.set(target.x, -target.y, target.z).add(eye));
        eyeCamera.updateMatrixWorld();
        eyeCamera.projectionMatrix.copy(camera.projectionMatrix);
        mirrorMatrix.copy(BIAS).multiply(eyeCamera.projectionMatrix).multiply(eyeCamera.matrixWorldInverse);
        // cut away what is under water (oblique near plane, Lengyel)
        water.setComponents(0, 1, 0, -level + 0.02).applyMatrix4(eyeCamera.matrixWorldInverse);
        clip.set(water.normal.x, water.normal.y, water.normal.z, water.constant);
        const e = eyeCamera.projectionMatrix.elements;
        q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
        clip.multiplyScalar(2 / clip.dot(q));
        e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
        const before = gl.getRenderTarget();
        gl.setRenderTarget(mirror);
        painted ??= paintedIn(reflected);
        asReflection(painted, () => gl.render(reflected, eyeCamera));
        gl.setRenderTarget(before);
    };

    return {
        group, uniforms, boats, update, arrive, choose, ring, renderMirror,
        moor: (places) => { moorings = places; },
        compileMirror: (gl) => compileGently(gl, mirror, reflected, eyeCamera),          // without the scene, as renderMirror() draws it
    };
}
