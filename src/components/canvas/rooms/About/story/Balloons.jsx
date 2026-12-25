import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useAudio } from '../../../../../context/AudioManager';
import { isTouchDevice } from '../../../../../utils/deviceDetect';
import { STOPS } from '../sky/flight';
import { Ribbons, Rope, ribbonMaterial } from '../sky/ribbons';
import { skyMaterial } from '../sky/skyLight';
import SkyTitle from '../sky/SkyTitle';
import { ATLAS, NAMES, SKILLS, nameAtlas, skillAtlas } from './skills';
import { risen, useStop } from './useStop';

const { smoothstep, damp, clamp, lerp } = THREE.MathUtils;
const COUNT = SKILLS.length;
const TOP = Math.ceil(COUNT / 2);
const WIDE = SKILLS.map((_, i) => {
    const [place, row] = i < TOP ? [i - (TOP - 1) / 2, 0] : [i - TOP - (COUNT - TOP - 1) / 2, 1];
    return new THREE.Vector3(place * 5.0, (row ? -0.1 : 5.4) + (i % 2 ? 0.45 : -0.2), -Math.abs(place) * 0.25 + (i % 3) * 0.3);
});
const BIG = 2.15;
const TALL = SKILLS.map((_, i) => {          // on a phone: rows of four, over the whole width
    const row = Math.floor(i / 4);
    const inRow = Math.min(4, COUNT - row * 4);
    return new THREE.Vector3(((i % 4) - (inRow - 1) / 2) * 10.2, 25 - row * 10 + (i % 2 ? 0.8 : -0.8), (i % 3) * 0.4);
});
const TALL_SIZE = 4.3;
const POINTS = 12;
const SHREDS = 150;
const PETALS = 190;
const RINGS = 5;
const NAME_TIME = 3.2;      // how long the name flies after the bang, seconds

const body = (() => {
    const outline = [];
    for (let i = 0; i <= 34; i++) {
        const a = (i / 34) * Math.PI;
        const y = -Math.cos(a);
        const low = y < 0 ? (-y) ** 1.5 : 0;
        outline.push(new THREE.Vector2(Math.max(0.001, Math.sin(a) * (1 - low * 0.32)), y * (y < 0 ? 1.28 : 1.02)));
    }
    // the knot is part of the same skin
    [[0.05, -1.29], [0.075, -1.34], [0.15, -1.45]].forEach(([x, y]) => outline.unshift(new THREE.Vector2(x, y)));
    return new THREE.LatheGeometry(outline, 44);
})();
const cells = new Float32Array(SKILLS.map((_, i) => i));
const colours = new Float32Array(SKILLS.flatMap(({ colour }) => new THREE.Color(colour).toArray()));
const withSkill = (geometry) => geometry
    .setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 1))
    .setAttribute('aColour', new THREE.InstancedBufferAttribute(colours, 3));
withSkill(body);

const atlasMap = { value: null };
const cellHead = 'attribute float aCell; attribute vec3 aColour; varying float vCell; varying vec3 vColour, vLocal;';
const cellVertex = 'vCell = aCell; vColour = aColour; vLocal = position;';
const decal = /* glsl */`
    vec4 sticker(vec2 q) {
        if (abs(q.x) > 0.5 || abs(q.y) > 0.5) return vec4(0.0);
        vec2 cell = vec2(mod(vCell, ${ATLAS.columns}.0), ${ATLAS.rows - 1}.0 - floor(vCell / ${ATLAS.columns}.0));
        return texture2D(uAtlas, (cell + q + 0.5) / vec2(${ATLAS.columns}.0, ${ATLAS.rows}.0));
    }`;
const latex = skyMaterial({
    uniforms: { uAtlas: atlasMap },
    vertexHead: cellHead, vertex: cellVertex,
    fragmentHead: `uniform sampler2D uAtlas; varying float vCell; varying vec3 vColour, vLocal; ${decal}`,
    fragment: /* glsl */`
        vec3 n = normalize(vNormalF);
        vec3 v = normalize(uCam - vAt);
        float facing = max(dot(n, v), 0.0);
        // printed on the front, bent around the curve
        vec2 q = vec2(asin(clamp(vLocal.x, -1.0, 1.0)) / 1.52, asin(clamp(vLocal.y * 0.86 + 0.02, -1.0, 1.0)) / 1.62);
        vec4 print = vLocal.z > 0.0 ? sticker(q) : vec4(0.0);
        vec3 skin = mix(vColour, print.rgb, print.a);
        float key = max(dot(n, KEY) * 0.62 + 0.38, 0.0);
        vec3 c = skin * (mix(u_shade, u_lit, n.y * 0.5 + 0.5) * 0.52 + u_sun * key * 0.74 + u_lit * facing * 0.26);
        c += vColour * u_sun * pow(1.0 - facing, 1.7) * 0.42;                                       // light travels through the thin rubber at the rim
        c += vColour * u_sun * pow(max(dot(-v, u_sunDir), 0.0), 3.0) * 0.18;
        float mirror = 0.02 + 0.5 * pow(1.0 - facing, 4.0);
        c = mix(c, skyGradient(reflect(-v, n)), mirror);
        vec3 h = normalize(KEY + v);
        c += u_sun * (pow(max(dot(n, h), 0.0), 240.0) * 1.3 + pow(max(dot(n, h), 0.0), 26.0) * 0.13);
        gl_FragColor = vec4(haze(c, vAt, 0.8), 1.0);`,
});

// What is left when a balloon bursts: the name of the skill, which flies up on the wind and turns to mist
const nameMap = { value: null };
const ages = new THREE.InstancedBufferAttribute(new Float32Array(COUNT), 1).setUsage(THREE.DynamicDrawUsage);
const banner = withSkill(new THREE.PlaneGeometry(NAMES.width / NAMES.height, 1, 28, 1)).setAttribute('aAge', ages);
const nameMaterial = skyMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uNames: nameMap },
    vertexHead: 'attribute float aCell, aAge; varying float vCell, vAge;',
    vertex: /* glsl */`
        vCell = aCell;
        vAge = aAge;
        p.y += sin(p.x * 1.9 - uTime * 3.2) * 0.085 * smoothstep(0.03, 0.25, aAge);           // one letter after the other rides the breeze
        p.z += sin(p.x * 1.3 - uTime * 2.4) * 0.16;`,
    fragmentHead: 'uniform sampler2D uNames; varying float vCell, vAge;',
    fragment: /* glsl */`
        vec2 cell = vec2(mod(vCell, ${NAMES.columns}.0), ${NAMES.rows - 1}.0 - floor(vCell / ${NAMES.columns}.0));
        float gone = smoothstep(0.62, 1.0, vAge);
        float n = texture2D(uNoise, vec2(vUv.x * 0.9 + vCell * 0.37, vUv.y * 0.22 - uTime * 0.012)).r;
        vec2 q = vUv + vec2(0.0, (n - 0.5) * 0.35 * gone);                                      // carried off like mist
        vec4 t = texture2D(uNames, (cell + clamp(q, 0.004, 0.996)) / vec2(${NAMES.columns}.0, ${NAMES.rows}.0));
        float shine = exp(-pow((vUv.x - vAge * 3.2 + 0.35) * 7.0, 2.0));                         // a gleam runs over the letters once
        gl_FragColor = vec4(t.rgb + shine * 0.5 * u_sun, t.a * smoothstep(0.0, 0.05, vAge) * (1.0 - smoothstep(n * 0.7, n * 0.7 + 0.3, gone)));`,
});

const shredGeometry = (() => {      // a torn, curled piece of rubber
    const g = new THREE.PlaneGeometry(1, 1, 3, 3);
    const { position } = g.attributes;
    for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), y = position.getY(i);
        position.setXYZ(i, x * (1 - y * 0.55) + Math.sin(i * 5.1) * 0.12, y * 1.25 + Math.cos(i * 3.7) * 0.1, (x * x + y * y) * 0.75);
    }
    g.computeVertexNormals();
    return g;
})();
const petalGeometry = new THREE.CircleGeometry(0.5, 7).scale(0.6, 1, 1);
const pieceMaterial = skyMaterial({
    side: THREE.DoubleSide, vertexHead: 'varying vec3 vColour;', vertex: '#ifdef USE_INSTANCING_COLOR\nvColour = instanceColor;\n#else\nvColour = vec3(1.0);\n#endif',
    fragmentHead: 'varying vec3 vColour;',
    fragment: /* glsl */`
        vec3 n = normalize(vNormalF);
        if (dot(n, uCam - vAt) < 0.0) n = -n;
        gl_FragColor = vec4(lit(vColour, n, vAt, 0.35) + vColour * 0.12, 1.0);`,
});
const ringGeometry = new THREE.PlaneGeometry(2, 2);
const ringMaterials = Array.from({ length: RINGS }, () => skyMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { uAge: { value: 1 }, uTint: { value: new THREE.Color() } },
    fragmentHead: 'uniform float uAge; uniform vec3 uTint;',
    fragment: /* glsl */`
        vec2 q = vUv * 2.0 - 1.0;
        float d = length(q);
        float r = 1.0 - pow(1.0 - uAge, 3.0);
        float n = texture2D(uNoise, vec2(atan(q.y, q.x) * 0.16, 0.3)).r;
        float ring = smoothstep(0.16 * (1.0 - uAge) + 0.015, 0.0, abs(d - r * (0.82 + n * 0.14)));
        float flash = pow(max(1.0 - d / 0.62, 0.0), 2.0) * pow(1.0 - uAge, 7.0) * 1.6;
        gl_FragColor = vec4(mix(uTint, vec3(1.0), 0.65), (ring * 0.8 * pow(1.0 - uAge, 1.6) + flash));`,
}));

const strings = ribbonMaterial('#fffaf0', '#f3e7d0');
const LINES = ['Technologies I love working with', 'Tap a balloon or fly into one to pop it'];

const aim = new THREE.Vector3();
const delta = new THREE.Vector3();
const eye = new THREE.Vector3();
const nose = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const angles = new THREE.Euler();
const size = new THREE.Vector3();
const WHITE = new THREE.Color(1, 1, 1);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const random = (spread) => (Math.random() - 0.5) * 2 * spread;

/** A pool of small things that fly apart, slow down in the air and fall. */
const makePieces = (count) => Array.from({ length: count }, () => ({
    life: 0, span: 1, at: new THREE.Vector3(), v: new THREE.Vector3(), angle: new THREE.Vector3(), spin: new THREE.Vector3(), size: 1, drag: 1, weight: 1, flutter: 0,
}));

const Balloons = ({ flight, active }) => {
    const { play } = useAudio();
    useMemo(() => { atlasMap.value ??= skillAtlas(); nameMap.value ??= nameAtlas(); }, []);

    const skins = useRef();
    const names = useRef();
    const shredMesh = useRef();
    const petalMesh = useRef();
    const ringNodes = useRef([]);
    const hovered = useRef(-1);
    const balloons = useMemo(() => SKILLS.map(({ home }, i) => ({
        home: new THREE.Vector3(...home), at: new THREE.Vector3(home[0], home[1] - 24, home[2]), v: new THREE.Vector3(), ph: i * 1.93,
        rope: new Rope(POINTS, 2.7), burst: -1, nameAt: new THREE.Vector3(), swell: 1, blow: 0, ready: false,
    })), []);
    const ropes = useMemo(() => new Ribbons(COUNT, POINTS, () => 0.022), []);
    const shreds = useMemo(() => ({ list: makePieces(SHREDS), next: 0 }), []);
    const petals = useMemo(() => ({ list: makePieces(PETALS), next: 0 }), []);
    const rings = useMemo(() => Array.from({ length: RINGS }, () => ({ age: 1, at: new THREE.Vector3(), size: 1 })), []);
    const nextRing = useRef(0);
    const popLater = useRef([]);

    // big bounds: the balloons move, and the ray test must never use an old sphere
    const setSkins = useCallback((mesh) => {
        skins.current = mesh;
        if (mesh) mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
    }, []);

    // coloured from the start: the first colour would otherwise ask for another shader in the middle of a bang
    const setShreds = useCallback((mesh) => { shredMesh.current = mesh; mesh?.setColorAt(0, WHITE); }, []);
    const setPetals = useCallback((mesh) => { petalMesh.current = mesh; mesh?.setColorAt(0, WHITE); }, []);

    const pop = useCallback((i) => {
        const b = balloons[i];
        if (!b || b.burst >= 0) return;
        const radius = b.radius ?? SKILLS[i].size;
        const colour = new THREE.Color(SKILLS[i].colour);
        b.burst = 0;
        b.nameAt.copy(b.at);
        b.rope.held = false;
        play('baloonpoop', { volume: 0.9 });

        const throwPieces = (pool, mesh, count, setup) => {
            for (let k = 0; k < count; k++) {
                const piece = pool.list[pool.next];
                delta.set(random(1), random(1), random(1)).normalize();
                piece.at.copy(b.at).addScaledVector(delta, radius * 0.85);
                piece.angle.set(random(3), random(3), random(3));
                setup(piece, k);
                mesh.setColorAt(pool.next, setup.colour(k));
                pool.next = (pool.next + 1) % pool.list.length;
            }
            mesh.instanceColor.needsUpdate = true;
        };
        const shred = (piece) => {
            Object.assign(piece, { life: 0, span: 1.5 + Math.random() * 0.8, size: radius * (0.16 + Math.random() * 0.3), drag: 2.6, weight: 11, flutter: 0 });
            piece.v.copy(delta).multiplyScalar(9 + Math.random() * 13);
            piece.spin.set(random(16), random(16), random(16));
        };
        shred.colour = () => colour;
        throwPieces(shreds, shredMesh.current, 26, shred);
        const party = ['#ff8fb3', '#ffd166', '#ffffff', '#8fd3ff', SKILLS[i].colour].map((hex) => new THREE.Color(hex));
        const petal = (piece) => {
            Object.assign(piece, { life: 0, span: 2.4 + Math.random() * 1.5, size: 0.11 + Math.random() * 0.13, drag: 3.0, weight: 2.6, flutter: 1.6 });
            piece.v.copy(delta).multiplyScalar(6 + Math.random() * 15).setY(piece.v.y + 2);
            piece.spin.set(random(8), random(8), random(8));
        };
        petal.colour = (k) => party[k % party.length];
        throwPieces(petals, petalMesh.current, 34, petal);

        const ring = rings[nextRing.current];
        ringMaterials[nextRing.current].uniforms.uTint.value.copy(colour);
        nextRing.current = (nextRing.current + 1) % RINGS;
        ring.age = 0;
        ring.at.copy(b.at);
        ring.size = radius * 3.1;

        // the bang shoves the neighbours
        balloons.forEach((other) => {
            if (other === b || other.burst >= 0) return;
            delta.subVectors(other.at, b.at);
            const d = delta.length();
            if (d < 9) other.v.addScaledVector(delta.normalize(), (1 - d / 9) * 13);
        });
    }, [balloons, play, shreds, petals, rings]);

    const head = useRef();
    const { group, title } = useStop(flight, STOPS.balloons, useCallback((f, distance, node) => {
        const { time, dt } = f;
        if (!skins.current || !shredMesh.current || !petalMesh.current || !names.current) return;
        const apart = 1 - smoothstep(distance, 1, 13);
        const wide = smoothstep(f.aspect, 1.15, 1.55);         // two long rows of big balloons where there is room
        const tall = 1 - smoothstep(f.aspect, 0.62, 0.85);
        const sizeOf = (k) => lerp(lerp(SKILLS[k].size, BIG, wide), TALL_SIZE, tall);
        const level = 1 - tall * 0.6;
        const under = 24 + tall * 34;
        head.current.position.y = tall * 18;
        head.current.scale.setScalar(1 + tall * 0.6);
        nose.copy(f.plane).sub(node.position).divideScalar(node.scale.x);
        eye.copy(f.cam).sub(node.position).divideScalar(node.scale.x);
        balloons.forEach((b, i) => {
            const radius = sizeOf(i);
            b.home.set(...SKILLS[i].home).lerp(WIDE[i], wide).lerp(TALL[i], tall);
            if (b.burst >= 0) {
                b.burst += dt;
                if (b.burst > NAME_TIME + 0.2) {          // a new one is blown up below the clouds
                    b.burst = -1;
                    b.at.set(b.home.x, b.home.y - under + 5, b.home.z);
                    b.v.set(0, 0, 0);
                    b.blow = 0.25;
                    b.rope.held = true;
                    b.ready = false;
                }
            }
            b.radius = radius;
            // those in the way of the plane do not give way: they go off one after the other as it flies through
            const inWay = Math.abs(b.home.x) * node.scale.x < 13;
            const gone = b.burst >= 0;
            if (!gone) {
                const up = risen(distance, i * 0.75);
                aim.copy(b.home);
                aim.x += Math.sin(time * 0.5 + b.ph * 1.7) * 0.2 + Math.sign(b.home.x || 1) * apart * (inWay ? 1.5 : 6 + Math.abs(b.home.x) * 0.5);
                aim.y += Math.sin(time * 0.9 + b.ph) * 0.2 - under * (1 - up) + apart * (b.home.y - 0.5) * (inWay ? 0.2 : 1.1);
                b.v.addScaledVector(delta.subVectors(aim, b.at), 8 * dt);
                b.v.x += Math.sin(time * 1.3 + b.ph) * 0.35 * dt;
                b.v.multiplyScalar(Math.max(0, 1 - 3.6 * dt));
                b.blow = damp(b.blow, 1, 2.2, dt);
                b.swell = damp(b.swell, hovered.current === i ? 1.09 : 1, 9, dt);
                for (let j = i + 1; j < COUNT; j++) {      // rubber against rubber
                    const other = balloons[j];
                    if (other.burst >= 0) continue;
                    delta.subVectors(b.at, other.at);
                    const d = delta.length();
                    const reach = (radius + sizeOf(j)) * 1.05;
                    if (d < reach && d > 0.01) {
                        delta.multiplyScalar(((reach - d) / d) * 26 * dt);
                        b.v.add(delta);
                        other.v.sub(delta);
                    }
                }
                b.at.addScaledVector(b.v, dt);
                // the plane bursts what it touches; racing through, its wind takes a few more along
                const fuse = f.cam.z - f.plane.z + 1.5 + ((i * 0.618) % 1) * 9;
                if (active && inWay && f.vel > 3 && distance < fuse && distance > 2) popLater.current.push(i);
                else if (active && b.blow > 0.8 && b.at.distanceTo(nose) < radius + 0.75 + f.cruise * 1.5) popLater.current.push(i);
            }
            angles.set((b.at.y - eye.y) * 0.022 * level + clamp(b.v.z * 0.07, -0.4, 0.4), Math.sin(time * 0.35 + b.ph) * 0.1 + (eye.x - b.at.x) * 0.032 * level, clamp(-b.v.x * 0.1, -0.5, 0.5) + Math.sin(time * 0.7 + b.ph) * 0.035);
            // stretched by speed, wobbling a little when it is touched
            const stretch = clamp(b.v.y * 0.012, -0.1, 0.14) + (b.swell - 1) * Math.sin(time * 16) * 0.25;
            size.set(1 - stretch * 0.5, 1 + stretch, 1 - stretch * 0.5).multiplyScalar(radius * b.swell * b.blow);
            matrix.compose(b.at, turn.setFromEuler(angles), size);
            skins.current.setMatrixAt(i, gone ? HIDDEN : matrix);

            aim.set(0, -1.44, 0).applyMatrix4(matrix);
            if (!b.ready) { b.rope.reset(aim); b.ready = true; }
            b.rope.step(dt, aim, (k, force) => force.set(Math.sin(time * 1.3 + k * 0.5 + b.ph) * 0.5 * k * 0.35, gone ? -9 : -5, 0));
            b.rope.p.forEach((p, k) => ropes.point(i, k).copy(p));

            // the name shoots out of the bang, slows down, and goes on rising until it is mist
            if (gone) {
                const t = b.burst;
                const grow = 1 - Math.exp(-t * 8) * Math.cos(t * 13);
                const near = 1 - smoothstep(distance, 5, 15);      // out of the way before it fills the view
                aim.copy(b.nameAt);
                aim.x += Math.sin(t * 1.5 + b.ph) * 0.35 * radius * Math.min(1, t);
                aim.y += radius * (0.9 * (1 - Math.exp(-t * 3)) + t * 1.05 + near * 2);
                aim.z += 1 + radius * 1.5;                          // in front of the other balloons
                angles.set((aim.y - eye.y) * 0.012 * level, (eye.x - aim.x) * 0.02 * level, Math.sin(t * 1.9 + b.ph) * 0.07);
                ages.setX(i, Math.min(1, t / NAME_TIME + near * 0.5));
                matrix.compose(aim, turn.setFromEuler(angles), size.setScalar(Math.max(0.001, radius * 1.4 * grow)));
                names.current.setMatrixAt(i, matrix);
            } else names.current.setMatrixAt(i, HIDDEN);
        });
        popLater.current.splice(0).forEach(pop);
        skins.current.instanceMatrix.needsUpdate = true;
        names.current.instanceMatrix.needsUpdate = true;
        ages.needsUpdate = true;
        ropes.commit(eye, (i) => balloons[i].burst > 1.6);

        [[shreds, shredMesh.current], [petals, petalMesh.current]].forEach(([pool, mesh]) => {
            pool.list.forEach((piece, i) => {
                if (piece.life >= piece.span) { mesh.setMatrixAt(i, HIDDEN); return; }
                piece.life += dt;
                piece.v.multiplyScalar(Math.max(0, 1 - piece.drag * dt));
                piece.v.y -= piece.weight * dt;
                piece.at.addScaledVector(piece.v, dt);
                piece.at.x += Math.sin(time * 5 + i) * piece.flutter * dt;
                piece.angle.addScaledVector(piece.spin, dt);
                const fade = 1 - smoothstep(piece.life / piece.span, 0.7, 1);
                matrix.compose(piece.at, turn.setFromEuler(angles.set(piece.angle.x, piece.angle.y, piece.angle.z)), size.setScalar(piece.size * fade));
                mesh.setMatrixAt(i, matrix);
            });
            mesh.instanceMatrix.needsUpdate = true;
        });
        rings.forEach((ring, i) => {
            const mesh = ringNodes.current[i];
            ring.age = Math.min(1, ring.age + dt / 0.62);
            mesh.visible = ring.age < 1;
            if (!mesh.visible) return;
            mesh.position.copy(ring.at);
            mesh.scale.setScalar(ring.size);
            ringMaterials[i].uniforms.uAge.value = ring.age;
        });
    }, [balloons, ropes, shreds, petals, rings, active, pop]));

    const over = (event) => {
        event.stopPropagation();
        if (!active || isTouchDevice()) return;
        hovered.current = event.instanceId;
        document.body.style.cursor = 'pointer';
    };
    const out = () => { hovered.current = -1; document.body.style.cursor = 'auto'; };

    return (
        <group ref={group} visible={false}>
            <instancedMesh
                ref={setSkins} args={[body, latex, COUNT]} frustumCulled={false}
                onClick={(event) => { event.stopPropagation(); if (active && group.current.visible) { pop(event.instanceId); out(); } }}
                onPointerMove={over} onPointerOut={out}
            />
            <mesh geometry={ropes.geometry} material={strings} frustumCulled={false} raycast={() => null} />
            <instancedMesh ref={setShreds} args={[shredGeometry, pieceMaterial, SHREDS]} frustumCulled={false} raycast={() => null} />
            <instancedMesh ref={setPetals} args={[petalGeometry, pieceMaterial, PETALS]} frustumCulled={false} raycast={() => null} />
            <instancedMesh ref={names} args={[banner, nameMaterial, COUNT]} frustumCulled={false} renderOrder={8} raycast={() => null} />
            {rings.map((_, i) => <mesh key={i} ref={(node) => { ringNodes.current[i] = node; }} visible={false} geometry={ringGeometry} material={ringMaterials[i]} renderOrder={9} raycast={() => null} />)}
            <group ref={head}><SkyTitle flight={flight} title="Skills" lines={LINES} width={22} position={[0, 12.3, -2]} show={title} /></group>
        </group>
    );
};

export default Balloons;
