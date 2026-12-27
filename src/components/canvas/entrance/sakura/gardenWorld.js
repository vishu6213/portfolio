import * as THREE from 'three';
import {
    WATER_Y, PATH_Y, DOOR, GATES, SUN_DIR, createUniforms, outdoors, createSkyMaterial, createWaterMaterial, createBankMaterial,
    createBlossomMaterial, createGrassMaterial, createPetalMaterial, createCraneMaterial, createFbmMaterial,
} from './gardenShaders';
import {
    rand, block, colored, toriiGeometry, railingGeometry, railCap, lanternGeometry, cherryTree, roofGeometry, templeTimber,
} from './gardenModels';
import { dressShrine, reached } from './shrineFront';
import { createShow } from './gardenShow';
import { IS_NIGHT, LOOK } from './gardenLooks';
import { corridorState } from '../../corridor/sakuraTheme';
import { compileFor } from '../../../../utils/gpu/prepare';
import { asReflection, paintedIn, sibling, sleepUnseen } from '../../../../utils/gpu/economy';

const smooth = THREE.MathUtils.smoothstep;
const MIRROR = 1, SHADOW = 2, SHADOW_BLOSSOM = 3;              // render layers of the two extra passes
const HORIZON = new THREE.Color(...LOOK.horizon);
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const PLATFORM = 3.5;                                           // how far the temple floor reaches out
const BRIDGE = { from: 82, to: DOOR.z + PLATFORM }, PLANK = (BRIDGE.from - BRIDGE.to) / 145, RAIL = (BRIDGE.from - BRIDGE.to - 0.12) / 24;
const RISING = 4;                                               // gates that come up whole; the later ones are joined in the air

const paintBoard = (w, h, paint) => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const c = canvas.getContext('2d');
    paint(c);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
};
const frameGold = (c, w, h) => {
    c.fillStyle = '#17100e';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = '#e0b45c';
    c.lineWidth = 8;
    c.strokeRect(12, 12, w - 24, h - 24);
    c.lineWidth = 2;
    c.strokeRect(24, 24, w - 48, h - 48);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
};

/** Height of the banks: a shore on both sides of the lake, rolling higher further out. */
const bankHeight = (x, z) => {
    const wave = Math.sin(z * 0.23 + Math.sign(x) * 1.3) * 0.9 + Math.sin(z * 0.61 + x) * 0.35;
    const inland = Math.abs(x) - 6.1 - wave - smooth(30 - z, -4, 6) * -1.5;
    const height = WATER_Y - 0.7 + 1.35 * smooth(inland, -1.5, 2.2) + 1.5 * smooth(inland, 2, 16) + 0.22 * Math.sin(x * 0.8) * Math.cos(z * 0.5) * smooth(inland, 0, 4);
    const under = smooth(10.6 - Math.abs(x), 0, 1.2) * smooth(30.6 - z, 0, 0.9);              // never up through the temple floor
    return height + (Math.min(height, WATER_Y + 0.15) - height) * under;
};

/**
 * Builds the garden in front of the corridor and returns { group, update, dispose }.
 * update({ gl, scene, camera, time, dt, open, bloom }) runs once a frame, after the camera is placed.
 */
export const createGarden = ({ textures, boulder, gl, lowTier }) => {
    const group = new THREE.Group();
    sleepUnseen(group);
    const uniforms = createUniforms(textures);
    const owned = [];
    const keep = (item) => { owned.push(item); return item; };
    const add = (object, { mirror = true, shadow = true } = {}) => {
        object.traverse((o) => { if (mirror) o.layers.enable(MIRROR); if (shadow) o.layers.enable(SHADOW); });
        group.add(object);
        return object;
    };
    const many = (geometry, material, count, options) => {
        const mesh = add(new THREE.InstancedMesh(keep(geometry), sibling(material), count), options);
        mesh.frustumCulled = false;
        return mesh;
    };

    // ---- textures and light ------------------------------------------------------------------
    // own copies where the repeat differs from the corridor's
    const tiled = (source, srgb = true) => {
        const map = keep(source.clone());
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.anisotropy = 8;
        if (srgb) map.colorSpace = THREE.SRGBColorSpace;
        map.needsUpdate = true;
        return map;
    };
    const skyMaterial = keep(createSkyMaterial(uniforms, { side: THREE.BackSide, depthWrite: false }));
    const dome = add(new THREE.Mesh(keep(new THREE.SphereGeometry(60, 48, 32)), skyMaterial), { shadow: false });
    dome.layers.set(MIRROR);                                     // ahead of the camera the backdrop is the sky
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    // The sky lights everything. Its map is allocated here and painted in firstPasses(): PMREMGenerator.fromScene()
    // would compile its shaders one by one and freeze the page, so they are handed over with all the others.
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem._setSize(256);
    const env = keep(pmrem._allocateTargets());
    pmrem._allocateTargets = () => env;
    pmrem._backgroundBox = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false }));
    const skyScene = new THREE.Scene();
    skyScene.add(new THREE.Mesh(dome.geometry, skyMaterial));

    const lit = (settings, { envMapIntensity = 0.85, ...userData } = {}) => {
        const material = keep(new THREE.MeshStandardMaterial(settings));
        material.envMap = env.texture;
        material.envMapIntensity = envMapIntensity;
        material.userData = userData;
        return outdoors(material, uniforms);
    };
    const floorMap = tiled(textures.floor), beamMap = tiled(textures.wood), stoneMap = tiled(textures.stone);
    const timber = lit({ map: beamMap, bumpMap: beamMap, bumpScale: 1.2, roughness: 0.55, vertexColors: true, color: '#ffd9bb' });
    const stone = lit({ map: stoneMap, normalMap: tiled(textures.stoneNormal, false), color: '#cfc8bd', roughness: 0.85 });
    const vermilion = lit({
        map: tiled(textures.paint), normalMap: tiled(textures.paintNormal, false), color: '#ff9a80', roughness: 0.46, vertexColors: true,
    }, { envMapIntensity: 1 });
    const gilt = lit({ color: '#c98f37', roughness: 0.32, metalness: 0.75 }, { envMapIntensity: 1.6 });

    // ---- the bridge ---------------------------------------------------------------------------
    const place = new THREE.Object3D(), tint = new THREE.Color();
    const planks = Math.round((BRIDGE.from - BRIDGE.to) / PLANK);
    const plankGeometry = block(3.5, 0.1, PLANK - 0.022, 3.2, 'x');
    plankGeometry.setAttribute('shift', new THREE.InstancedBufferAttribute(new Float32Array(planks * 2).map((_, i) => rand(i, 1)), 2));
    // the floor art runs along v: one board per plank
    const deck = many(plankGeometry, lit({ map: floorMap, bumpMap: floorMap, bumpScale: 1.5, roughness: 0.5 }, { shifted: true, envMapIntensity: 0.95 }), planks);
    for (let i = 0; i < planks; i++) deck.setColorAt(i, tint.setScalar(0.82 + rand(i, 7) * 0.3));
    const bays = 24;
    const railing = many(railingGeometry(RAIL), timber, bays);

    // ---- gates, name boards, lanterns ------------------------------------------------------------
    const torii = toriiGeometry();
    const gates = many(torii.posts, vermilion, GATES.count), crowns = many(torii.crown, vermilion, GATES.count);
    const board = lit({
        map: keep(paintBoard(186, 258, (c) => {
            frameGold(c, 186, 258);
            c.font = '700 116px "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", serif';
            c.fillText('\u685c', 93, 134);                         // "sakura"
        })), roughness: 0.4,
    });
    const boards = many(new THREE.PlaneGeometry(0.62, 0.86), board, GATES.count, { shadow: false });
    const boardShift = new THREE.Matrix4().makeTranslation(0, 4.27, 0.166), boardAt = new THREE.Matrix4();
    const gateZ = (i) => GATES.first - i * GATES.gap;
    const lanternMap = keep(textures.lantern.clone());
    lanternMap.needsUpdate = true;
    const paper = lit({ map: lanternMap, roughness: 0.8, side: THREE.DoubleSide }, { glow: 0.6 });
    const lanternCount = GATES.count * 2 + 4;
    const lanterns = many(lanternGeometry(), paper, lanternCount);
    for (let i = 0; i < lanternCount; i++) lanterns.setColorAt(i, tint.setScalar(1));
    const cords = many(new THREE.CylinderGeometry(0.012, 0.012, 1, 5), gilt, lanternCount, { shadow: false });
    const hang = (i, x, y, z, scale, swing, lit01) => {            // y: where the cord is tied; lit01: how brightly it burns
        const cord = 0.34;
        place.rotation.set(swing * 0.5, rand(i, 5) * 0.5 - 0.25, swing);
        place.position.set(x + Math.sin(swing) * cord * 0.5, y - cord * 0.5, z);
        place.scale.set(1, cord, 1);
        place.updateMatrix();
        cords.setMatrixAt(i, place.matrix);
        place.position.set(x + Math.sin(swing) * (cord + 0.36 * scale), y - cord - 0.34 * scale, z - Math.sin(swing * 0.5) * 0.4);
        place.scale.setScalar(scale);
        place.updateMatrix();
        lanterns.setMatrixAt(i, place.matrix);
        lanterns.setColorAt(i, tint.setRGB(0.62 + 0.3 * lit01, 0.6 + 0.24 * lit01, 0.62 + 0.06 * lit01));
        show.halo(i, place.position.x, place.position.y, z, scale * 2.3 * lit01);
    };

    // ---- the temple --------------------------------------------------------------------------------
    const mesh = (geometry, material, x = 0, y = 0, z = 0, options) => {
        const m = add(new THREE.Mesh(keep(geometry), material), options);
        m.position.set(x, y, z);
        return m;
    };
    const front = templeTimber();
    mesh(front.wood, timber);
    mesh(front.lacquer, vermilion);
    mesh(front.gold, gilt);
    mesh(front.plaster, lit({ color: '#fbf1e2', roughness: 0.9 }));
    const tiles = lit({ color: '#56657e', roughness: 0.42, side: THREE.DoubleSide }, { envMapIntensity: 1.1 });
    [
        { half: 10.4, ridgeZ: 22.6, eaveZ: 31.2, eaveY: 2.95, height: 3.5, lift: 0.95 },
        { half: 7.1, ridgeZ: 22.4, eaveZ: 28.6, eaveY: 7.05, height: 3.4, lift: 1.0 },
    ].forEach((shape) => {
        const roof = roofGeometry(shape);
        mesh(roof.tiles, tiles);
        mesh(roof.wood, timber).material.side = THREE.DoubleSide;
        mesh(roof.gold, gilt);
    });
    // the corridor's floor carried outside, on a stone base
    const lobby = keep(new THREE.PlaneGeometry(17.6, DOOR.z + PLATFORM - 22));
    lobby.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? (DOOR.z + PLATFORM - 22) / 7 : 17.6 / 3.5); });
    mesh(lobby, lit({ map: floorMap, bumpMap: floorMap, bumpScale: 1.5, roughness: 0.42 }), 0, PATH_Y + 0.001, (DOOR.z + PLATFORM + 22) / 2, { mirror: false, shadow: false }).rotation.x = -Math.PI / 2;
    mesh(block(18, 0.16, 0.2, 2, 'x'), lit({ map: beamMap, roughness: 0.5, color: '#d8a680' }), 0, PATH_Y - 0.08, DOOR.z + PLATFORM);
    mesh(block(18.4, 1.6, 7.4, 2.2), stone, 0, PATH_Y - 0.95, DOOR.z + PLATFORM - 3.75);

    // painted screens left and right of the doors, paper windows above
    const picture = (map, x, y, z, w, h, glow = 0) => {
        map.colorSpace = THREE.SRGBColorSpace;
        return mesh(new THREE.PlaneGeometry(w, h), lit({ map, roughness: 0.75 }, { glow, envMapIntensity: 1 }), x, y, z, { shadow: false });
    };
    const own = (texture) => { const map = keep(texture.clone()); map.anisotropy = 8; map.needsUpdate = true; return map; };
    picture(own(textures.mural), 5.36, 0, DOOR.z + 0.05, 6.1, 3.5, 0.12);
    picture(own(textures.whale), -5.36, 0, DOOR.z + 0.05, 6.1, 3.5, 0.12);
    const paperWall = tiled(textures.shoji);
    paperWall.repeat.set(3, 1);
    picture(paperWall, 0, 6.3, 25.05, 9.2, 1.75, 0.35);
    [-1, 1].forEach((s) => {
        const side = picture(own(textures.shoji), s * 2.24, 0, (DOOR.z + 22) / 2, DOOR.z - 22, 3.5, 0.5);
        side.rotation.y = -s * Math.PI / 2;
    });
    const glow = own(textures.glow);
    const dress = dressShrine({ mesh, group, lit, keep, paintBoard, timber, vermilion, tiles, stone, gilt, glow, lowTier });
    // the bridge's railing ends in a pair of taller posts at the temple steps
    [-1.72, 1.72].forEach((x) => {
        mesh(colored(block(0.2, 1.95, 0.2), 1), timber, x, PATH_Y + 0.1, BRIDGE.to + 0.06);
        mesh(railCap(1.25), gilt, x, PATH_Y + 1.07, BRIDGE.to + 0.06);
    });

    // the doors: two leaves on their outer hinges
    const edgeWood = lit({ map: beamMap, roughness: 0.5, color: '#e0b392' });
    const back = own(textures.doorBack);
    back.colorSpace = THREE.SRGBColorSpace;
    const inner = lit({ map: back, roughness: 0.7 }, { glow: 0.3 });
    const leaves = [textures.doorLeft, textures.doorRight].map((texture, i) => {
        const side = i ? 1 : -1, width = DOOR.halfW, height = 3.5;
        const face = own(texture);
        face.colorSpace = THREE.SRGBColorSpace;
        const front = lit({ map: face, roughness: 0.6 }, { glow: 0.1 });
        const leaf = new THREE.Mesh(keep(new THREE.BoxGeometry(width, height, 0.1)), [edgeWood, edgeWood, edgeWood, edgeWood, front, inner]);
        leaf.position.x = -side * width / 2;
        const hinge = new THREE.Group();
        hinge.position.set(side * DOOR.halfW, 0, DOOR.z);
        hinge.add(leaf);
        add(hinge);
        return (angle) => { hinge.rotation.y = -side * angle; };
    });

    // a wall of sky around the doorway hides the rest of the corridor from outside
    const outline = new THREE.Shape([[-200, -60], [200, -60], [200, 150], [-200, 150]].map(([x, y]) => new THREE.Vector2(x, y)));
    outline.holes.push(new THREE.Path([[-3.6, -1.85], [-3.6, 1.85], [3.6, 1.85], [3.6, -1.85]].map(([x, y]) => new THREE.Vector2(x, y))));
    const backdrop = mesh(new THREE.ShapeGeometry(outline), keep(createSkyMaterial(uniforms)), 0, 0, 22.05, { mirror: false, shadow: false });
    backdrop.renderOrder = 1;
    // the painted view beyond the balcony starts in front of the corridor: walls behind the screens cover it
    const inside = lit({ map: beamMap, roughness: 0.6 });
    [-1, 1].forEach((s) => mesh(block(6.4, 5, 0.1), inside, s * 5.5, 0.6, DOOR.z - 0.02, { mirror: false }));

    // ---- banks, trees, grass, rocks ----------------------------------------------------------------------
    const bankMaterial = keep(createBankMaterial(uniforms));
    [-1, 1].forEach((s) => {
        const g = new THREE.PlaneGeometry(1, 1, 56, 120), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const u = p.getX(i) + 0.5, x = s * (3.4 + u ** 1.6 * 62), z = 22.4 + (p.getY(i) + 0.5) * 72;
            p.setXYZ(i, x, bankHeight(x, z), z);
        }
        if (s < 0) g.index.array.reverse();
        g.computeVertexNormals();
        const ny = g.attributes.normal;
        if (ny.getY(0) < 0) { g.index.array.reverse(); g.computeVertexNormals(); }
        const bank = mesh(g, bankMaterial, 0, 0, 0, { shadow: false });
        bank.frustumCulled = false;
        bank.renderOrder = 0.4;
    });

    const spots = [
        [-10.6, 79, 1.0], [12.4, 71, 1.1], [-11.2, 66, 1.0], [10.2, 61, 1.1], [-9.6, 54.5, 1.08], [9.2, 49.5, 0.95],
        [-10, 43.5, 1.0], [10.4, 39, 1.05], [-12.4, 34, 1.12], [12.6, 32, 1.1],
        [-16, 73, 1.2], [17, 66, 1.25], [-17, 59, 1.25], [17.5, 53, 1.2], [-17, 47, 1.3], [18, 42, 1.3], [-21, 36, 1.35], [21, 34, 1.35],
        [-10.6, 31.6, 0.72], [10.9, 32.4, 0.74],                                  // two young trees framing the temple
    ].slice(0, lowTier ? 12 : 20);
    const kinds = [1, 2, 3].map(cherryTree);
    const bark = lit({ map: stoneMap, normalMap: tiled(textures.paintNormal, false), normalScale: new THREE.Vector2(2.2, 2.2), color: '#7a5a4e', roughness: 0.95 });
    const cards = [];
    kinds.forEach((kind, k) => {
        const here = spots.map((s, i) => ({ s, i })).filter(({ i }) => i % 3 === k);
        const trunks = many(kind.wood, bark, here.length);
        here.forEach(({ s: [x, z, scale], i }, slot) => {
            place.position.set(x, bankHeight(x, z), z);
            place.rotation.set(0, rand(i, 11) * 6.28, 0);
            place.scale.setScalar(scale);
            place.updateMatrix();
            trunks.setMatrixAt(slot, place.matrix);
            kind.tufts.forEach((tuft, j) => {
                if (lowTier && j % 2) return;
                const at = tuft.at.clone().applyMatrix4(place.matrix), out = tuft.out.clone().applyQuaternion(place.quaternion);
                cards.push([at.x, at.y, at.z, (lowTier ? 2.5 : 1.95) * (0.8 + rand(j, i) * 0.45) * scale, out.x, out.y, out.z, rand(j + i * 17, 13), z, tuft.depth]);
            });
        });
    });
    cards.sort((a, b) => b[2] - a[2]);                            // the visitor comes from the front: near cards first, so they hide the rest
    const blossomGeometry = keep(new THREE.InstancedBufferGeometry());
    const card = new THREE.PlaneGeometry(1, 1);
    blossomGeometry.index = card.index;
    blossomGeometry.attributes.position = card.attributes.position;
    blossomGeometry.attributes.uv = card.attributes.uv;
    const column = (from, size) => new THREE.InstancedBufferAttribute(new Float32Array(cards.flatMap((c) => c.slice(from, from + size))), size);
    blossomGeometry.setAttribute('place', column(0, 4));
    blossomGeometry.setAttribute('crown', column(4, 4));
    blossomGeometry.setAttribute('tree', column(8, 2));
    blossomGeometry.instanceCount = cards.length;
    const blossomMap = own(textures.blossom);
    blossomMap.colorSpace = THREE.SRGBColorSpace;
    const blossomLook = keep(createBlossomMaterial(uniforms, blossomMap)), blossomShade = keep(createBlossomMaterial(uniforms, blossomMap, true));
    const blossoms = mesh(blossomGeometry, blossomLook, 0, 0, 0, { shadow: false });
    blossoms.layers.enable(SHADOW_BLOSSOM);
    blossoms.frustumCulled = false;
    blossoms.renderOrder = 0.2;

    const tuftCount = lowTier ? 900 : 4800, blades = 6;
    const blade = [];
    for (let i = 0; i < blades; i++) {
        const a = (i / blades) * 6.28, r = 0.05 + rand(i, 40) * 0.07, lean = 0.16 + rand(i, 41) * 0.2, w = 0.016;
        const x = Math.cos(a) * r, z = Math.sin(a) * r, dx = -Math.sin(a) * w, dz = Math.cos(a) * w, ex = Math.cos(a) * lean, ez = Math.sin(a) * lean;
        blade.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + ex, 0.7 + rand(i, 42) * 0.3, z + ez);
    }
    const grassGeometry = new THREE.InstancedBufferGeometry();
    grassGeometry.setAttribute('position', new THREE.Float32BufferAttribute(blade, 3));
    const grassAt = [], grassSeed = [];
    for (let i = 0; grassSeed.length < tuftCount && i < tuftCount * 6; i++) {
        const x = (rand(i, 30) < 0.5 ? -1 : 1) * (5 + rand(i, 31) ** 1.7 * 15), z = 30 + rand(i, 32) * 56, y = bankHeight(x, z);
        if (y < WATER_Y + 0.12) continue;
        grassAt.push(x, y - 0.03, z, 0.2 + rand(i, 33) * 0.42);
        grassSeed.push(rand(i, 34));
    }
    grassGeometry.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(grassAt), 4));
    grassGeometry.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(grassSeed), 1));
    grassGeometry.instanceCount = grassSeed.length;
    const grass = mesh(grassGeometry, keep(createGrassMaterial(uniforms)), 0, 0, 0, { mirror: false, shadow: false });
    grass.frustumCulled = false;
    grass.renderOrder = 0.3;

    const rockCount = lowTier ? 16 : 34;
    boulder.updateMatrixWorld(true);
    boulder.traverse((node) => {
        if (!node.isMesh) return;
        const g = keep(node.geometry.clone());
        if (!g.attributes.normal) g.computeVertexNormals();
        g.applyMatrix4(node.matrixWorld);
        const rocks = many(g, lit({ map: node.material.map, normalMap: node.material.normalMap, color: '#d9d2c8', roughness: 0.85 }), rockCount);
        for (let i = 0; i < rockCount; i++) {
            const z = 31 + (i / rockCount) * 53, side = i % 2 ? 1 : -1;
            let x = side * 4.4;
            while (Math.abs(x) < 14 && bankHeight(x, z) < WATER_Y - 0.12 + rand(i, 52) * 0.4) x += side * 0.15;
            place.position.set(x, bankHeight(x, z) - 0.1, z);
            place.rotation.set(rand(i, 53) * 0.5, rand(i, 54) * 6.3, rand(i, 55) * 0.4);
            place.scale.setScalar(0.35 + rand(i, 56) ** 2 * 1.25);
            place.updateMatrix();
            rocks.setMatrixAt(i, place.matrix);
        }
    });

    const show = createShow({ mesh, many, lit, keep, uniforms, paintBoard, glow, shoreAt: bankHeight, haloCount: lanternCount + 2, lowTier });

    // ---- petals in the air, cranes ------------------------------------------------------------------------------
    const petalCount = lowTier ? 110 : 320;
    const petalGeometry = new THREE.InstancedBufferGeometry(), petal = new THREE.PlaneGeometry(1, 1.25, 3, 3);
    petalGeometry.index = petal.index;
    petalGeometry.attributes.position = petal.attributes.position;
    petalGeometry.attributes.uv = petal.attributes.uv;
    petalGeometry.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(petalCount * 4).map((_, i) => rand(i, 9)), 4));
    petalGeometry.instanceCount = petalCount;
    const petals = mesh(petalGeometry, keep(createPetalMaterial(uniforms)), 0, 0, 0, { mirror: false, shadow: false });
    petals.frustumCulled = false;
    const cranes = many(new THREE.PlaneGeometry(1.06, 1, 6, 12), keep(createCraneMaterial(uniforms, own(textures.crane))), 5, { shadow: false });
    cranes.renderOrder = 3;

    // ---- the lake -------------------------------------------------------------------------------------------------
    const mirror = keep(new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, samples: 0 }));
    const mirrorMatrix = new THREE.Matrix4(), mirrorCamera = new THREE.PerspectiveCamera();
    mirrorCamera.layers.set(MIRROR);
    const water = mesh(new THREE.PlaneGeometry(260, 130), keep(createWaterMaterial(uniforms, mirror.texture, mirrorMatrix)), 0, WATER_Y, 22.3 + 65, { mirror: false, shadow: false });
    water.rotation.x = -Math.PI / 2;
    water.renderOrder = 0.5;                                     // costly, so after everything that may stand in front of it

    const size = new THREE.Vector2(), eye = new THREE.Vector3(), target = new THREE.Vector3(), up = new THREE.Vector3();
    const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
    let reflected = [];
    const renderMirror = (renderer, scene, camera) => {
        renderer.getDrawingBufferSize(size);
        const share = lowTier ? 0.28 : 0.36, w = Math.round(size.x * share), h = Math.round(size.y * share);
        if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);
        camera.updateMatrixWorld();
        eye.setFromMatrixPosition(camera.matrixWorld);
        eye.y = 2 * WATER_Y - eye.y;
        target.set(0, 0, -1).transformDirection(camera.matrixWorld);
        up.set(0, 1, 0).transformDirection(camera.matrixWorld);
        mirrorCamera.position.copy(eye);
        mirrorCamera.up.set(-up.x, up.y, -up.z);
        mirrorCamera.lookAt(target.set(target.x, -target.y, target.z).add(eye));
        mirrorCamera.updateMatrixWorld();
        mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
        mirrorMatrix.copy(BIAS).multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);
        // cut away what is under water (oblique near plane, Lengyel)
        plane.setComponents(0, 1, 0, -WATER_Y + 0.02).applyMatrix4(mirrorCamera.matrixWorldInverse);
        clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
        const e = mirrorCamera.projectionMatrix.elements;
        q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
        clip.multiplyScalar(2 / clip.dot(q));
        e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
        const background = scene.background;
        scene.background = HORIZON;
        renderer.setRenderTarget(mirror);
        asReflection(reflected, () => renderer.render(scene, mirrorCamera));
        scene.background = background;
    };

    // ---- the sun's shadow map: a square around the camera, seen from the sun -----------------------------------------
    const SIZE = lowTier ? 1024 : 2048, SPAN = 25;
    const shadow = keep(new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType) }));
    shadow.depthTexture.compareFunction = THREE.LessEqualCompare;
    shadow.depthTexture.minFilter = shadow.depthTexture.magFilter = THREE.LinearFilter;
    uniforms.uShadow.value = shadow.depthTexture;
    const sunCamera = new THREE.OrthographicCamera(-SPAN, SPAN, SPAN, -SPAN, 1, 110);
    const depthOnly = keep(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })), manyDepths = sibling(depthOnly);
    let casters = [];
    const asShadows = (draw) => {
        const own = casters.map((o) => o.material);
        casters.forEach((o) => { o.material = o.isInstancedMesh ? manyDepths : depthOnly; });
        draw();
        casters.forEach((o, i) => { o.material = own[i]; });
    };
    const renderShadow = (renderer, scene, camera) => {
        const step = (2 * SPAN) / SIZE * 16;
        target.set(0, 0, Math.round(Math.max(camera.position.z - 15, 38) / step) * step);
        sunCamera.position.copy(SUN_DIR).multiplyScalar(55).add(target);
        sunCamera.lookAt(target);
        sunCamera.updateMatrixWorld();
        uniforms.uShadowMatrix.value.copy(BIAS).multiply(sunCamera.projectionMatrix).multiply(sunCamera.matrixWorldInverse);
        const background = scene.background, clear = renderer.autoClear;
        scene.background = null;
        uniforms.uShadow.value = null;                             // never read the map while writing it
        renderer.setRenderTarget(shadow);
        renderer.autoClear = false;
        renderer.clear();
        sunCamera.layers.set(SHADOW);
        asShadows(() => renderer.render(scene, sunCamera));
        blossoms.material = blossomShade;
        sunCamera.layers.set(SHADOW_BLOSSOM);
        renderer.render(scene, sunCamera);
        blossoms.material = blossomLook;
        renderer.autoClear = clear;
        scene.background = background;
        uniforms.uShadow.value = shadow.depthTexture;
    };

    const noise = keep(new THREE.WebGLRenderTarget(1024, 1024, {
        type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
        generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    }));
    const noisePainter = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), keep(createFbmMaterial()));
    noisePainter.frustumCulled = false;
    uniforms.uFbm.value = noise.texture;

    /** Hands the shaders of the sky map, mirror and shadow passes to the driver: they differ from the ones on screen. */
    const compilePasses = (renderer, scene) => {
        compileFor(renderer, noise, noisePainter, mirrorCamera);
        compileFor(renderer, env, skyScene, mirrorCamera);
        compileFor(renderer, env, pmrem._backgroundBox, mirrorCamera);
        [pmrem._ggxMaterial, pmrem._blurMaterial].forEach((material) => {
            compileFor(renderer, env, new THREE.Mesh(pmrem._lodMeshes[0].geometry, material), mirrorCamera);
        });
        reflected = paintedIn(group, (o) => o.layers.test(mirrorCamera.layers));
        asReflection(reflected, () => compileFor(renderer, mirror, group, mirrorCamera, scene));
        sunCamera.layers.set(SHADOW);
        casters = paintedIn(group, (o) => o.layers.test(sunCamera.layers));
        asShadows(() => {
            blossoms.material = blossomShade;
            compileFor(renderer, shadow, group, sunCamera, scene);
            blossoms.material = blossomLook;
        });
    };
    /** Paints the sky map and draws both extra passes once. */
    const firstPasses = (renderer, scene, camera) => {
        const before = renderer.getRenderTarget();
        renderer.setRenderTarget(noise);
        renderer.render(noisePainter, new THREE.Camera());
        pmrem.fromScene(skyScene, 0.03, 1, 100);
        pmrem.dispose();
        renderShadow(renderer, scene, camera);
        renderMirror(renderer, scene, camera);
        renderer.setRenderTarget(before);
    };

    let frame = 0;
    const risen = new Float32Array(GATES.count).fill(1);
    const update = ({ gl: renderer, scene, camera, time, dt, open, bloom }) => {
        const z = camera.position.z, outside = z > DOOR.z - 3;
        group.visible = z > 12;
        uniforms.uTime.value = time;
        uniforms.uBloom.value = bloom;
        uniforms.uEye.value.copy(camera.position);
        dome.position.copy(camera.position);
        leaves.forEach((turn) => turn(open * 1.62));
        petals.visible = z > DOOR.z;
        if (!outside) return;

        const breeze = Math.sin(time * 0.9) * 0.05 + Math.sin(time * 2.1) * 0.02;
        for (let i = 0; i < GATES.count; i++) {
            const at = gateZ(i), away = z - at, whole = i < RISING;
            // the first gates come up whole; for the later ones the posts rise and the lintel sails down onto them
            const rise = i < 2 ? 1 : whole ? 1 - smooth(away, 17, 29) : reached(away, 23, 13.5);
            const joined = whole ? 1 : reached(away, 17.5, 8.5);
            uniforms.uRise.value[i] = rise;
            place.position.set((rand(i) - 0.5) * 0.06, WATER_Y - 6.4 * (1 - rise), at);
            place.rotation.set((1 - rise) * 0.05, 0, (1 - rise) * (i % 2 ? 0.06 : -0.06));
            place.scale.setScalar(1);
            place.updateMatrix();
            gates.setMatrixAt(i, place.matrix);
            if (!whole) {
                const up = 1 - joined, side = i % 2 ? 1 : -1;
                place.position.set(place.position.x + side * up * up * 3.4, WATER_Y + up * up * 13, at - up * 1.2);
                place.rotation.set(up * 0.35, side * up * 1.15, side * Math.sin(up * Math.PI) * 0.16);
                place.scale.setScalar(Math.max(smooth(joined, 0, 0.12), 0.0001));
                place.updateMatrix();
            }
            crowns.setMatrixAt(i, place.matrix);
            boards.setMatrixAt(i, boardAt.multiplyMatrices(place.matrix, boardShift));
            // water flies up where the posts break the surface
            if (dt > 0 && i >= 2 && risen[i] < 0.3 && rise >= 0.3) [-1, 1].forEach((s) => show.splash(s * 2.42, at, 0.55));
            risen[i] = rise;
            // the lanterns are still swinging when the gate has stopped, and light up as the visitor comes near
            const settle = smooth(away, 6, 20), tie = WATER_Y - 6.4 * (1 - rise) + 3.54, lit01 = IS_NIGHT ? 1 : reached(away, 13.5 + rand(i, 61), 9);
            [-1, 1].forEach((s, k) => hang(i * 2 + k, s * 1.62, tie, at, 0.78,
                breeze * (0.7 + rand(i * 2 + k, 6)) + Math.sin(time * 3 + i) * 0.1 * settle, lit01));
        }
        [[-3.95, 1.52], [3.95, 1.52], [-6.7, 1.52], [6.7, 1.52]].forEach(([x, y], k) => hang(GATES.count * 2 + k, x, y, DOOR.z + 1.95, 1.2,
            breeze * (0.5 + rand(k, 60) * 0.4), IS_NIGHT ? 1 : reached(z, k < 2 ? 45 : 42.5, k < 2 ? 42 : 39.5)));
        [-2.75, 2.75].forEach((x, k) => show.halo(lanternCount + k, x, PATH_Y + 0.94, DOOR.z + 3.05, 1.5 * (IS_NIGHT ? 1 : reached(z, 46, 43))));

        // the bridge lays itself in one long wave: the first planks turn over in the air and drop into place,
        // from the second gate on they sweep in from both sides, close enough to walk onto as they land
        for (let i = 0; i < planks; i++) {
            const at = BRIDGE.from - (i + 0.5) * PLANK, late = smooth(66 - at, 0, 6), last = 9 * smooth(46 - at, 0, 9);
            const lead = 10 - 3.6 * late + last;
            const t = i < 24 ? 1 : 1 - smooth(z - at, lead + rand(i, 22) * 0.6, lead + 7 + 1.5 * late), left = 1 - t;
            const side = i % 2 ? 1 : -1, arc = Math.sin(t * Math.PI);
            place.position.set(side * late * left * left * 4.6, PATH_Y - 0.05 + arc * (1.25 + 0.5 * late) - left * 1.1, at - left * 0.8);
            place.rotation.set(-left * 4.71, side * late * left * 0.5, arc * 0.12 * side - side * late * left * 0.7);
            place.scale.setScalar(Math.max(smooth(t, 0, 0.25), 0.0001));
            place.updateMatrix();
            deck.setMatrixAt(i, place.matrix);
        }
        for (let i = 0; i < bays; i++) {
            const at = BRIDGE.from - i * RAIL, late = smooth(66 - at, 0, 6), last = 8 * smooth(44 - at, 0, 9);
            const t = i < 4 ? 1 : 1 - smooth(z - at, 9 - 1.8 * late + last, 15.5 + last), left = 1 - t;
            place.position.set(0, PATH_Y - left * 2.6 + Math.sin(t * Math.PI) * 0.35 * late, at);
            place.rotation.set(0, 0, 0);
            place.scale.setScalar(1);
            place.updateMatrix();
            railing.setMatrixAt(i, place.matrix);
        }
        show.update({ z, dt });
        dress({ z, time, open });
        for (let i = 0; i < 5; i++) {
            const across = ((time * (0.55 + rand(i, 70) * 0.15) + i * 9.5) % 46) - 23;
            place.position.set(-across, 6.4 + rand(i, 71) * 3.6 + Math.sin(time * 0.5 + i) * 0.4, 46 - rand(i, 72) * 12 - i * 0.7);
            place.rotation.set(0, 0.15, 0.06 * Math.sin(time * 0.4 + i));
            place.scale.setScalar(1.5 + rand(i, 73) * 0.7);
            place.updateMatrix();
            cranes.setMatrixAt(i, place.matrix);
        }
        [gates, crowns, boards, deck, railing, lanterns, cords, cranes].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
        lanterns.instanceColor.needsUpdate = true;

        if (corridorState.warming) return;
        const before = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = scene.matrixWorldAutoUpdate = false;       // the drawing of the screen works the places out
        // By turns: the mirror image and the shadows are found by place, so one from the frame before still fits
        frame++;
        if (frame % 2) renderMirror(renderer, scene, camera);
        else if (frame % 4 === 0) renderShadow(renderer, scene, camera);
        renderer.setRenderTarget(before);
        renderer.shadowMap.autoUpdate = auto;
        scene.matrixWorldAutoUpdate = true;
    };

    return { group, update, compilePasses, firstPasses, dispose: () => owned.forEach((item) => item.dispose()) };
};
