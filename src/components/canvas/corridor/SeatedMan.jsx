import { useEffect, useMemo } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { FLOOR_Y, REAL } from './sakuraTheme';
import { corridorSeen } from './corridorLight';
import { useDataTextures, useSakuraTextures } from './useSakuraTextures';
import { asBytes, shapeReader } from './shapeFile';

/* The character below the chin, in real 3D: black armour, a long coat that fell over his knees and the seat in a
   simulation, the hand closes round the sword. The light of the corridor is baked into the picture; what shines keeps
   its reflections live, so they wander over the steel as the visitor walks by. How coat tails and red cloth move in the
   wind was simulated too; the four strongest movements and their course over time are in the file. */
const MAN = { shape: '/models/hero/man-1.shape', picture: '/models/hero/man-1.webp' };
const MOVES = 4;

const read = (data) => {
    const file = shapeReader(data);
    const [corners, places, moving, frames] = file.next(Uint32Array, 4), box = file.next(Float32Array, 6), reach = file.next(Float32Array, MOVES);
    const course = file.next(Float32Array, frames * MOVES), geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', file.places(corners, box));
    geometry.setAttribute('uv', new THREE.BufferAttribute(file.next(Uint16Array, corners * 2), 2, true));
    file.next(Uint8Array, corners);                    // room for a swinging foot; both stand now
    geometry.setAttribute('aFace', new THREE.BufferAttribute(file.next(Int8Array, corners * 4), 4, true));     // which way it looks, how much it shines; less than nothing: cloth with a lining
    const packed = file.next(Int8Array, moving * MOVES * 3), moves = Array.from({ length: 3 }, () => new Int8Array(corners * MOVES));
    for (let i = 0; i < moving; i++) for (let m = 0; m < MOVES; m++) for (let k = 0; k < 3; k++) moves[k][i * MOVES + m] = packed[(i * MOVES + m) * 3 + k];
    moves.forEach((move, k) => geometry.setAttribute(`aMove${'XYZ'[k]}`, new THREE.BufferAttribute(move, MOVES, true)));
    file.align();
    geometry.setIndex(new THREE.BufferAttribute(file.next(corners < 65536 ? Uint16Array : Uint32Array, places), 1));
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius += 0.1;
    // the second half of the recording runs over into the first: it can go round without a jump
    const loop = frames >> 1, round = new Float32Array(loop * MOVES);
    for (let i = 0; i < loop; i++) for (let m = 0; m < MOVES; m++) round[i * MOVES + m] = THREE.MathUtils.lerp(course[(i + loop) * MOVES + m], course[i * MOVES + m], i / loop) * reach[m];
    return { geometry, round, loop };
};

const vertex = /* glsl */`
    attribute vec4 aMoveX, aMoveY, aMoveZ, aFace;
    uniform float uTime;
    uniform vec4 uMove;
    varying vec2 vUv;
    varying vec3 vWorld, vOwn;
    varying vec4 vFace;
    void main() {
        vUv = uv;
        vFace = vec4(mat3(modelMatrix) * aFace.xyz, aFace.w);
        vOwn = position;
        vec3 p = position + vec3(dot(aMoveX, uMove), dot(aMoveY, uMove), dot(aMoveZ, uMove));
        // breath lifts the chest and everything on it, in time with the head (Avatar.jsx)
        float chest = smoothstep(0.96, 1.22, position.y) * smoothstep(0.44, 0.24, abs(position.x)) * step(-0.30, position.z);
        p += chest * sin(uTime * 1.7) * vec3(0.0, 0.0025, 0.0035);
        vec4 world = modelMatrix * vec4(p, 1.0);
        #ifdef MIRROR
            world.y = 2.0 * float(${FLOOR_Y}) - world.y;
            float reach = (cameraPosition.y - float(${FLOOR_Y}) - 0.004) / max(cameraPosition.y - world.y, 0.001);
            world.xyz = mix(cameraPosition, world.xyz, min(reach, 1.0));
        #endif
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
    }`;
const fragment = /* glsl */`
    uniform sampler2D uMap, uBranch, uDetail;
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vWorld, vOwn;
    varying vec4 vFace;
    ${corridorSeen}
    float grey(vec3 c) { return dot(c, vec3(0.35, 0.5, 0.15)); }
    void main() {
        vec3 color = texture2D(uMap, vUv).rgb, eye = normalize(cameraPosition - vWorld), n = normalize(vFace.xyz);
        float shine = max(vFace.w, 0.0);
        bool coat = vFace.w < -0.2, lining = coat && !gl_FrontFacing;
        n *= dot(n, eye) < 0.0 ? -1.0 : 1.0;
        // what he wears: blackened steel, leather, woven cloth, and silver on all of it
        float metal = smoothstep(0.70, 0.90, shine), steel = smoothstep(0.42, 0.50, shine) * smoothstep(0.590, 0.570, shine), leather = smoothstep(0.10, 0.15, shine) * (1.0 - smoothstep(0.24, 0.36, shine));
        vec3 side = abs(n);
        vec2 flat_ = side.z > max(side.x, side.y) ? vOwn.xy : side.x > side.y ? vOwn.zy : vOwn.xz;
        vec2 lean = vec2(0.0);
        // the grain of the leather, big enough to be seen from the first step into the corridor
        vec2 grain = texture2D(uDetail, flat_ * 5.2).rg * 2.0 - 1.0;
        lean += grain * (0.34 * leather + 0.05 * steel);
        // cherry blossoms and tendrils etched into the steel; the pattern bends over the plates without a seam
        vec2 etched = vec2(abs(vOwn.x) + vOwn.z * 0.55, vOwn.y + vOwn.z * 0.35) * vec2(5.6, 5.0) + vec2(0.25, 0.32);
        float drawn = texture2D(uDetail, etched).b, lower = texture2D(uDetail, etched + vec2(0.006, -0.006)).b;
        lean += vec2(lower - drawn) * vec2(-0.55, 0.55) * steel;
        vec3 bent = lean.x == 0.0 && lean.y == 0.0 ? n : normalize(n + (side.z > max(side.x, side.y) ? vec3(lean, 0.0) : side.x > side.y ? vec3(0.0, lean.y, lean.x) : vec3(lean.x, 0.0, lean.y)));
        color *= 1.0 + dot(grain, vec2(-0.5, 0.42)) * leather * 0.9;
        color = mix(color, color * 0.80 + vec3(0.060, 0.060, 0.066) * (0.25 + 5.5 * grey(color)), drawn * steel * 0.85);
        if (lining) {
            // red silk inside the coat
            color = vec3(0.120, 0.0030, 0.0065) + color * vec3(1.6, 0.05, 0.08);
        } else if (coat) {
            // heavy brocade: the light lies softer on wool, the blossoms are woven in silk and take more of it
            vec2 cut = vec2(fract((vUv.x - 0.36) / 0.44 * 3.0), vUv.y / 0.22);
            float m = grey(color), silk = texture2D(uDetail, cut * vec2(2.0, 3.4) + vec2(0.25, 0.0)).b;
            float rim = min(min(cut.x - 0.02, 0.98 - cut.x) * 1.0, (cut.y - 0.015) * 1.7), band = smoothstep(0.105, 0.098, rim);
            float thread = texture2D(uDetail, vec2(cut.x * 5.0, cut.y * 8.5)).b * band * smoothstep(0.018, 0.026, rim);
            thread = max(thread, smoothstep(0.007, 0.004, abs(rim - 0.106)));
            float weave = 0.5 + 0.5 * sin((cut.x * 520.0 + cut.y * 900.0)), near = 1.0 - smoothstep(0.35, 1.2, fwidth(cut.x) * 520.0);
            float wool = m / (1.0 + 2.6 * m) * (0.42 + 3.2 * m) + 0.0025;
            color = vec3(1.0, 0.985, 1.03) * wool * (1.0 - 0.22 * near * weave);
            color += vec3(0.62, 0.60, 0.66) * silk * (1.0 - band) * (0.30 * m + 0.006);
            color = mix(color, vec3(0.60, 0.58, 0.56) * (0.045 + 1.35 * m), thread * 0.80);
            color += vec3(0.80, 0.66, 0.60) * pow(1.0 - max(dot(n, eye), 0.0), 3.0) * 0.045;
        }
        if (shine > 0.02) {
            vec3 mirrored = reflect(-eye, bent), seen = corridorSeen(vWorld, mirrored, mix(0.26, 0.10, steel));
            float facing = max(dot(bent, eye), 0.0), bright = grey(seen), lit = smoothstep(0.0, 0.10, dot(color, vec3(0.4)) + 0.03);
            vec3 tint = mix(vec3(1.0), color / max(max(color.r, max(color.g, color.b)), 0.02), metal);
            // old silver: dark in the hollows, worn bright on the ridges
            float worn = texture2D(uDetail, flat_ * 1.7 + 0.37).r * 0.6 + grain.y * 0.2 + 0.2;
            color *= 1.0 - (0.30 + 0.45 * (1.0 - smoothstep(0.30, 0.62, worn))) * metal;
            color += tint * mix(vec3(bright), seen, 0.25) * shine * lit * (0.015 + 0.20 * metal + 0.42 * pow(1.0 - facing, 3.0));
            color += mix(vec3(bright), seen, 0.35) * steel * lit * (0.004 + 0.022 * bright * bright + 0.24 * pow(1.0 - facing, 3.5)) * (1.0 + 1.2 * drawn);
            color += tint * vec3(1.0, 0.88, 0.70) * pow(max(dot(mirrored, normalize(vec3(-0.80, 0.42, 0.45))), 0.0), mix(mix(14.0, 40.0, shine), 60.0, steel)) * shine * lit * mix(0.34, 0.70, metal);
        }
        #ifdef MIRROR
            float graze = 0.10 + 0.90 * pow(1.0 - clamp(eye.y, 0.0, 1.0), 4.0), far = clamp(vOwn.y / 0.6, 0.0, 1.0);
            gl_FragColor = vec4(color * vec3(0.72, 0.56, 0.46), 0.42 * graze * (1.0 - far) * (1.0 - far));
        #else
            // the branch outside sways in the sun and dapples whatever stands in its light
            vec2 spot = vec2(vOwn.x * 0.44 + vOwn.y * 0.13, vOwn.y * 0.26 - vOwn.x * 0.10) + vec2(sin(uTime * 0.85 + vOwn.y * 1.3), cos(uTime * 0.65)) * 0.016;
            float dapple = 1.0 - textureLod(uBranch, fract(spot + vec2(0.05, 0.12)), 5.0).a;
            gl_FragColor = vec4(color * mix(vec3(0.90, 0.90, 0.93), vec3(1.05, 1.03, 0.99), dapple), 1.0);
        #endif
        #include <colorspace_fragment>
    }`;

useLoader.preload(THREE.FileLoader, MAN.shape, asBytes);

const SeatedMan = () => {
    const data = useLoader(THREE.FileLoader, MAN.shape, asBytes);
    const [picture, branch] = useSakuraTextures([MAN.picture, REAL.branch]);
    const [detail] = useDataTextures([REAL.heroDetail], [REAL.heroDetail]);
    const { shape, look, mirror, uniforms, pace } = useMemo(() => {
        const uniforms = { uTime: { value: 0 }, uMove: { value: new THREE.Vector4() }, uMap: { value: picture }, uBranch: { value: branch }, uDetail: { value: detail } };
        const make = (more) => new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, toneMapped: false, ...more });
        const { geometry, round, loop } = read(data);
        return { uniforms, pace: { round, loop, at: 0 }, shape: geometry, look: make(), mirror: make({ defines: { MIRROR: '' }, transparent: true, depthWrite: false, forceSinglePass: true }) };
    }, [data, picture, branch, detail]);
    useEffect(() => () => { shape.dispose(); look.dispose(); mirror.dispose(); }, [shape, look, mirror]);
    /* eslint-disable react-hooks/immutability -- uniforms are meant to change every frame */
    useFrame(({ clock }, delta) => {
        const t = clock.elapsedTime, { round, loop } = pace;
        uniforms.uTime.value = t;
        // breath and wind are never twice the same: the recording runs now slower, now faster, now stronger
        pace.at = (pace.at + Math.min(delta, 0.05) * (13 + 2.5 * Math.sin(t * 0.31))) % loop;
        const from = Math.floor(pace.at), to = (from + 1) % loop, part = pace.at - from, strong = 0.85 + 0.25 * Math.sin(t * 0.43 + 1.0);
        for (let m = 0; m < MOVES; m++) uniforms.uMove.value.setComponent(m, THREE.MathUtils.lerp(round[from * MOVES + m], round[to * MOVES + m], part) * strong);
    });
    /* eslint-enable react-hooks/immutability */
    return (
        <group position={[0, FLOOR_Y, 0]}>
            <mesh geometry={shape} material={mirror} renderOrder={-0.8} />
            <mesh geometry={shape} material={look} />
        </group>
    );
};

export default SeatedMan;
