import { useEffect, useMemo } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { FLOOR_Y } from './sakuraTheme';
import { asBytes, shapeReader } from './shapeFile';

/* Red roses on thorny branches climb up both sides of the throne, and now and then a petal falls. The file: counts,
   box, corners, whether a corner is petal or leaf, how much light reaches it, how far out on its petal it lies, how
   freely the wind moves it. The triangles are in order of height: the first `near` ones show in the varnish. */
const ROSES = '/models/hero/roses-1.shape';
const PETALS = 20;

const colour = /* glsl */`
    vec3 rose(vec3 n, vec3 eye, float petal, float light, float out_, float dim) {
        float sun = max(dot(n, normalize(vec3(-0.80, 0.42, 0.44))) * 0.75 + 0.25, 0.0), sky = 0.5 + 0.5 * dot(n, normalize(vec3(-0.40, 0.85, 0.30)));
        float through = pow(max(dot(-n, normalize(vec3(-0.80, 0.42, 0.44))), 0.0), 1.5), edge = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 2.6);
        vec3 red = mix(vec3(0.060, 0.0004, 0.0024), vec3(0.62, 0.0070, 0.0125), smoothstep(0.05, 0.95, out_));
        vec3 bloom = red * (0.30 + 0.55 * sky + 0.95 * sun) + vec3(0.42, 0.010, 0.014) * through * out_ + vec3(0.34, 0.030, 0.036) * edge * sky;
        vec3 leaf = mix(vec3(0.0050, 0.0075, 0.0045), vec3(0.020, 0.030, 0.014), out_) * (0.5 + 0.9 * sky + 0.9 * sun) + vec3(0.10, 0.10, 0.085) * edge * sky * 0.5;
        return mix(leaf, bloom, petal) * mix(0.16, 1.0, light) * dim;
    }`;

const vertex = /* glsl */`
    attribute vec4 aLook;
    uniform float uTime;
    varying vec3 vN, vWorld;
    varying vec4 vLook;
    varying float vHigh;
    void main() {
        vLook = aLook;
        vHigh = position.y;
        vN = normalize(mat3(modelMatrix) * normal);
        vec3 p = position;
        float reach = aLook.w * smoothstep(0.1, 1.9, position.y), when = uTime * 1.15 + position.y * 1.7 + sign(position.x) * 0.9;
        p.x += reach * (sin(when) * 0.011 + sin(when * 2.3 + 1.0) * 0.004);
        p.z += reach * cos(when * 0.8) * 0.009;
        vec4 world = modelMatrix * vec4(p, 1.0);
        #ifdef MIRROR
            world.y = 2.0 * float(${FLOOR_Y}) - world.y;
            float drawn = (cameraPosition.y - float(${FLOOR_Y}) - 0.003) / max(cameraPosition.y - world.y, 0.001);
            world.xyz = mix(cameraPosition, world.xyz, min(drawn, 1.0));
        #endif
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
    }`;
const fragment = /* glsl */`
    varying vec3 vN, vWorld;
    varying vec4 vLook;
    varying float vHigh;
    ${colour}
    void main() {
        vec3 eye = normalize(cameraPosition - vWorld), color = rose(normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), eye, vLook.x, smoothstep(0.05, 0.95, vLook.y), vLook.z, 1.0);
        #ifdef MIRROR
            float graze = 0.10 + 0.90 * pow(1.0 - clamp(eye.y, 0.0, 1.0), 4.0), far = clamp(vHigh / 0.6, 0.0, 1.0);
            gl_FragColor = vec4(color * vec3(0.72, 0.56, 0.46), 0.42 * graze * (1.0 - far) * (1.0 - far));
        #else
            gl_FragColor = vec4(color, 1.0);
        #endif
        #include <colorspace_fragment>
    }`;

/* A falling petal turns, drifts and is gone before it reaches the floor; all of it is worked out from the time. */
const petalVertex = /* glsl */`
    attribute vec4 aStart;
    attribute vec2 aPace;
    uniform float uTime;
    varying vec3 vN, vWorld;
    varying float vOut, vFade;
    mat3 turned(vec3 a) {
        vec3 s = sin(a), c = cos(a);
        return mat3(c.y * c.z, c.y * s.z, -s.y, s.x * s.y * c.z - c.x * s.z, s.x * s.y * s.z + c.x * c.z, s.x * c.y, c.x * s.y * c.z + s.x * s.z, c.x * s.y * s.z - s.x * c.z, c.x * c.y);
    }
    void main() {
        float life = fract(uTime * aPace.x + aPace.y), t = life / aPace.x;
        vec3 p = vec3(position.x * sqrt(max(1.0 - 3.0 * position.y * position.y, 0.05)), position.y, 1.6 * (position.x * position.x + position.y * position.y));
        mat3 spin = turned(vec3(t * 0.9 + aStart.w * 6.0, t * 0.6 + aStart.w * 11.0, t * 0.4));
        vOut = position.y + 0.55;
        vFade = smoothstep(0.0, 0.06, life) * smoothstep(1.0, 0.94, life);
        vN = spin * normalize(vec3(-3.2 * position.xy, 1.0));
        p = spin * p * (0.050 + 0.022 * aStart.w) * vFade;
        p += vec3(aStart.x + sin(t * 0.8 + aStart.w * 9.0) * 0.12 + t * 0.03, aStart.y * (1.0 - life) + 0.02, aStart.z + cos(t * 0.6 + aStart.w * 5.0) * 0.10 + t * 0.02);
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
    }`;
const petalFragment = /* glsl */`
    varying vec3 vN, vWorld;
    varying float vOut, vFade;
    ${colour}
    void main() {
        gl_FragColor = vec4(rose(normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), normalize(cameraPosition - vWorld), 1.0, 1.0, vOut, 1.0), 1.0);
        #include <colorspace_fragment>
    }`;

const read = (data) => {
    const file = shapeReader(data), [corners, places, near] = file.next(Uint32Array, 4), whole = new THREE.BufferGeometry(), low = new THREE.BufferGeometry();
    whole.setAttribute('position', file.places(corners, file.next(Float32Array, 6)));
    const parts = Array.from({ length: 4 }, () => file.next(Uint8Array, corners)), look = new Uint8Array(corners * 4);
    parts.forEach((part, k) => { for (let i = 0; i < corners; i++) look[i * 4 + k] = k === 0 ? 255 - part[i] : part[i]; });
    whole.setAttribute('aLook', new THREE.BufferAttribute(look, 4, true));
    file.align();
    const index = file.next(Uint16Array, places);
    whole.setIndex(new THREE.BufferAttribute(index, 1));
    whole.computeVertexNormals();
    whole.computeBoundingSphere();
    whole.boundingSphere.radius += 0.05;
    for (const name of ['position', 'aLook', 'normal']) low.setAttribute(name, whole.attributes[name]);
    low.setIndex(new THREE.BufferAttribute(index.slice(0, near), 1));
    low.boundingSphere = whole.boundingSphere;
    return { whole, low };
};

const falling = () => {
    const geometry = new THREE.InstancedBufferGeometry(), sheet = new THREE.PlaneGeometry(1, 1, 3, 3), start = new Float32Array(PETALS * 4), pace = new Float32Array(PETALS * 2);
    geometry.setAttribute('position', sheet.attributes.position);
    geometry.setIndex(sheet.index);
    const roll = THREE.MathUtils.seededRandom;
    for (let i = 0; i < PETALS; i++) {
        start.set([(i % 2 ? 1 : -1) * (0.62 + roll() * 0.55), 0.7 + roll() * 1.4, -0.05 + roll() * 0.5, roll()], i * 4);
        pace.set([1 / (7 + roll() * 7), roll()], i * 2);
    }
    geometry.setAttribute('aStart', new THREE.InstancedBufferAttribute(start, 4));
    geometry.setAttribute('aPace', new THREE.InstancedBufferAttribute(pace, 2));
    geometry.instanceCount = PETALS;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.2);
    return geometry;
};

useLoader.preload(THREE.FileLoader, ROSES, asBytes);

/** The roses round the throne. */
const Roses = ({ position = [0, 0, 0] }) => {
    const data = useLoader(THREE.FileLoader, ROSES, asBytes);
    const { whole, low, petals, look, mirror, fall, time } = useMemo(() => {
        const time = { value: 0 }, uniforms = { uTime: time }, common = { uniforms, side: THREE.DoubleSide, toneMapped: false };
        return {
            ...read(data), petals: falling(), time,
            look: new THREE.ShaderMaterial({ ...common, vertexShader: vertex, fragmentShader: fragment }),
            mirror: new THREE.ShaderMaterial({ ...common, vertexShader: vertex, fragmentShader: fragment, defines: { MIRROR: '' }, transparent: true, depthWrite: false, forceSinglePass: true }),
            fall: new THREE.ShaderMaterial({ ...common, vertexShader: petalVertex, fragmentShader: petalFragment }),
        };
    }, [data]);
    useEffect(() => () => [whole, low, petals, look, mirror, fall].forEach((one) => one.dispose()), [whole, low, petals, look, mirror, fall]);
    // eslint-disable-next-line react-hooks/immutability -- a uniform is meant to change every frame
    useFrame(({ clock }) => { time.value = clock.elapsedTime; });
    return (
        <group position={position}>
            <mesh geometry={low} material={mirror} renderOrder={-0.9} />
            <mesh geometry={whole} material={look} />
            <mesh geometry={petals} material={fall} />
        </group>
    );
};

export default Roses;
