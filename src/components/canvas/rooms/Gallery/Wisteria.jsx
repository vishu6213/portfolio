import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { usePerformance } from '../../../../context/PerformanceContext';
import { EAVE, keep, light } from './eveningTheme';
import { common } from './eveningShaders';

const rnd = (i, salt = 0) => { const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return s - Math.floor(s); };

/** A cupped petal, one unit long, growing along +y. */
const petal = (width, length, cup, lean) => {
    const g = new THREE.PlaneGeometry(1, 1, 2, 2).translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) * 2, y = p.getY(i);
        const w = Math.sin(Math.PI * Math.min(1, 0.10 + y * 0.86)) ** 0.7 * width;
        p.setXYZ(i, x * w * 0.5, y * length, cup * (x * x * w + y * y * 0.5));
    }
    g.rotateX(lean);
    g.computeVertexNormals();
    return g;
};
const instanced = (shape, place, turn, look) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = shape.index;
    ['position', 'normal', 'uv'].forEach((name) => g.setAttribute(name, shape.attributes[name]));
    g.setAttribute('aPlace', new THREE.InstancedBufferAttribute(new Float32Array(place), 4));
    g.setAttribute('aTurn', new THREE.InstancedBufferAttribute(new Float32Array(turn), 4));
    g.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(look), 4));
    g.instanceCount = place.length / 4;
    return g;
};

const vertexShader = /* glsl */`
attribute vec4 aPlace;    // place, size
attribute vec4 aTurn;     // quaternion
uniform mat4 uRoomInv;
attribute vec4 aLook;     // distance below the stem, phase, age (0 open .. 1 bud), tone
uniform float uTime, uWind;
varying vec3 vP, vN;
varying vec3 vLook;
varying float vAlong;
vec3 turn(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
    float k = aLook.x, t = uTime + aLook.y;
    // a breeze passes along the eaves; the tips answer later than the tops
    float gust = 0.45 + 0.55 * sin(uTime * 0.42 - aPlace.x * 0.4);
    vec2 sway = vec2(sin(t * 0.85 - k * 1.3) * 0.045 + gust * 0.05 * sin(t * 1.7 - k * 2.1) + sin(uWind * 1.4 + aLook.y) * 0.04, sin(t * 0.7 - k) * 0.04) * k;
    vec3 p = turn(position * aPlace.w, aTurn) + aPlace.xyz + vec3(sway.x, 0.0, sway.y);
    mat4 toRoom = uRoomInv * modelMatrix;
    vP = (toRoom * vec4(p, 1.0)).xyz; vN = mat3(toRoom) * turn(normal, aTurn); vLook = aLook.zwx; vAlong = uv.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const fragmentShader = /* glsl */`
uniform float uLeaf;
varying vec3 vP, vN;
varying vec3 vLook;
varying float vAlong;
${common}
void main() {
    vec3 n = normalize(vN);
    vec3 open = mix(vec3(0.44, 0.36, 0.60), vec3(0.24, 0.13, 0.48), smoothstep(0.1, 0.9, vAlong));
    vec3 albedo = mix(open, vec3(0.13, 0.05, 0.28), vLook.x) * (0.70 + 0.5 * vLook.y);
    albedo = mix(albedo, mix(vec3(0.055, 0.10, 0.035), vec3(0.15, 0.17, 0.045), vLook.y) * (0.8 + 0.4 * vAlong), uLeaf);
    vec3 c = albedo * mix(vec3(0.16, 0.12, 0.22), vec3(0.42, 0.38, 0.72), n.y * 0.5 + 0.5);
    float m = dot(n, MOON_DIR);
    c += albedo * vec3(0.60, 0.62, 1.0) * (max(m, 0.0) * 0.55 + max(-m, 0.0) * 0.50); // thin petals let light through
    vec3 a = LAMP_A - vP, b = LAMP_B - vP;
    float la = dot(a, a), lb = dot(b, b);
    c += albedo * LAMP_COLOUR * 3.0 * (uLamp.x * (0.30 + 0.70 * abs(dot(n, a)) / sqrt(la)) / (0.9 + la) + uLamp.y * (0.30 + 0.70 * abs(dot(n, b)) / sqrt(lb)) / (0.9 + lb));
    gl_FragColor = vec4(film(c * (1.0 - uDim * 0.5)), 1.0);
    #include <colorspace_fragment>
}`;

const shapes = () => keep('wisteria-shapes', () => [
    mergeGeometries([petal(0.95, 1, 0.25, -0.35), petal(0.5, 0.72, -0.35, 0.55)]),
    petal(0.36, 1, 0.12, 0),
]);
/** One flower cluster per entry of `stems`: x, top, z, length, and how many leaves sit at its head. */
const plant = (stems, density, seed = 0) => {
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    const flowers = { place: [], turn: [], look: [] }, leaves = { place: [], turn: [], look: [] };
    const add = (set, x, y, z, size, rx, ry, rz, ...look) => {
        q.setFromEuler(e.set(rx, ry, rz, 'YXZ'));
        set.place.push(x, y, z, size); set.turn.push(q.x, q.y, q.z, q.w); set.look.push(...look);
    };
    stems.forEach(({ x, top, z, length, green, wide: girth = 1 }, stem) => {
        const i = stem + seed, phase = rnd(i, 5) * 6.3, tone = rnd(i, 6);
        const florets = Math.round(length * 150 * density);
        for (let j = 0; j < florets; j++) {
            const s = i * 211 + j, k = (j + rnd(s, 7)) / florets;
            const around = j * 2.39996 + rnd(s, 8), wide = (0.125 * (1 - k) ** 0.62 * Math.min(1, k * 7 + 0.35) + 0.012) * girth;
            const age = THREE.MathUtils.clamp((k - 0.62) / 0.38 + (rnd(s, 9) - 0.5) * 0.3, 0, 1);
            add(flowers, x + Math.sin(around) * wide, top - k * length, z + Math.cos(around) * wide, (0.078 - 0.042 * age) * (0.8 + 0.4 * rnd(s, 10)) * (0.4 + 0.6 * girth),
                1.05 + rnd(s, 11) * 0.7, around + (rnd(s, 12) - 0.5) * 0.7, (rnd(s, 13) - 0.5) * 0.9, k * length, phase, age, tone * 0.6 + rnd(s, 14) * 0.4);
        }
        for (let j = 0; j < green * density; j++) {
            const s = i * 97 + j + 5000;
            add(leaves, x + (rnd(s, 1) - 0.5) * 0.75 * girth, top + (0.10 - rnd(s, 2) * 0.24) * girth, z + (rnd(s, 3) - 0.5) * 0.4 * girth, (0.13 + rnd(s, 4) * 0.09) * (0.35 + 0.65 * girth),
                1.9 + rnd(s, 5) * 0.9, rnd(s, 6) * 6.3, (rnd(s, 7) - 0.5) * 0.8, 0.12, phase, 0, rnd(s, 8));
        }
    });
    const [floret, leaf] = shapes();
    return [instanced(floret, flowers.place, flowers.turn, flowers.look), instanced(leaf, leaves.place, leaves.turn, leaves.look)];
};

// thick at the corners of the eaves, thin towards the middle
const eaves = () => Array.from({ length: 58 }, (_, i) => {
    const along = rnd(i, 1) ** 1.35;
    return {
        x: (i % 2 ? 1 : -1) * (6.3 - along * 4.9), z: EAVE.z + 0.45 + rnd(i, 2) * 1.1, top: EAVE.y + 0.05 - rnd(i, 4) * 0.12,
        length: (0.34 + 0.95 * (1 - along) ** 1.3) * (0.7 + 0.6 * rnd(i, 3)), green: 16,
    };
});
const materials = () => keep('wisteria-materials', () => [0, 1].map((leaf) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...light, uLeaf: { value: leaf } },
})));
const Plant = ({ parts }) => parts.map((shape, i) => <mesh key={i} geometry={shape} material={materials()[i]} frustumCulled={false} raycast={() => null} />);

/** A small spray that has found its way to the corner of a scroll. */
export const WisteriaSprig = ({ variant }) => (
    <Plant parts={keep(`sprig-${variant}`, () => plant([
        { x: 0, top: 0, z: 0, length: 0.52, green: 7, wide: 0.55 },
        { x: 0.10, top: 0.02, z: -0.01, length: 0.33, green: 4, wide: 0.5 },
        { x: -0.10, top: 0.01, z: 0.01, length: 0.26, green: 4, wide: 0.48 },
    ], 1.5, 100 + variant * 10))} />
);

/** Wisteria along the eaves: every floret is a small lit mesh that moves with the breeze. */
const Wisteria = ({ shared }) => {
    const { settings } = usePerformance();
    const parts = keep('wisteria', () => plant(eaves(), settings?.particleCount ?? 1));
    useFrame(() => { light.uWind.value = shared.wind; });
    return <Plant parts={parts} />;
};

export default Wisteria;
