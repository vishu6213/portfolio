import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSakuraTextures } from './useSakuraTextures';
import { REAL, DOORWAY_REF } from './sakuraTheme';
import { breeze, gustGlsl } from './breeze';
import { WINDOWS, vec3 } from './corridorLooks';

const DOORWAY = { stencilWrite: true, stencilRef: DOORWAY_REF, stencilFunc: THREE.NotEqualStencilFunc };

/* The view outside is one surface just behind the railing. What flies out there keeps its true place and size to the
   eye, but is drawn right in front of that surface: every point is moved along the line towards the visitor. */
const bringNear = /* glsl */`
    vec4 nearView(vec3 world) {
        float k = (-4.40 - cameraPosition.x) / min(world.x - cameraPosition.x, -0.01);
        return projectionMatrix * viewMatrix * vec4(cameraPosition + (world - cameraPosition) * k, 1.0);
    }`;

const seeds = (count) => {
    const data = new Float32Array(count * 4);
    for (let i = 0; i < data.length; i++) data[i] = Math.random();
    return new THREE.InstancedBufferAttribute(data, 4);
};

const instanced = (base, count) => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    Object.entries(base.attributes).forEach(([name, attribute]) => geometry.setAttribute(name, attribute));
    geometry.setAttribute('aSeed', seeds(count));
    geometry.instanceCount = count;
    return geometry;
};

/** Petals torn off by the gusts, drifting across the garden at every distance. */
const PETALS = 170;
const Petals = () => {
    const [map] = useSakuraTextures([REAL.petal]);
    const { geometry, material } = useMemo(() => ({
        geometry: instanced(new THREE.PlaneGeometry(1, 1), PETALS),
        material: new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...DOORWAY,
            uniforms: { ...breeze, uMap: { value: map } },
            vertexShader: /* glsl */`
                attribute vec4 aSeed;
                uniform float uTime;
                varying vec2 vUv;
                varying float vLight, vFade;
                ${gustGlsl}
                ${bringNear}
                void main() {
                    vUv = uv;
                    float far = 5.4 + aSeed.x * aSeed.x * 13.0;
                    float span = 16.0 + far * 1.4;
                    // distance blown so far: the steady part plus what the swelling wind adds
                    float swell = sin(uTime * 0.47) * 0.9 + sin(uTime * 0.29 + 1.7) * 1.2;
                    float blown = uTime * (0.55 + aSeed.w * 0.5) + swell;
                    float z = cameraPosition.z + 4.0 - span * fract(aSeed.y + (blown + cameraPosition.z) / span);
                    float fall = fract(aSeed.z - uTime * (0.028 + 0.022 * aSeed.w));
                    float y = mix(-2.4, 3.6 + far * 0.10, fall);
                    y += sin(uTime * (0.9 + aSeed.x) + aSeed.y * 40.0) * 0.16;
                    vec3 at = vec3(-far + sin(uTime * 0.7 + aSeed.w * 30.0) * 0.2, y, z);
                    vec3 a = vec3(uTime * (0.8 + aSeed.x * 1.6), uTime * (0.6 + aSeed.y), aSeed.z * 6.3 + uTime * 0.5) + aSeed.xyz * 20.0;
                    vec3 c = cos(a), s = sin(a);
                    vec3 p = position * (0.075 + 0.05 * aSeed.w);
                    p.z += (uv.y - 0.5) * (uv.y - 0.5) * 0.05;                        // a petal is a shallow bowl
                    p = vec3(p.x, c.x * p.y - s.x * p.z, s.x * p.y + c.x * p.z);
                    p = vec3(c.y * p.x + s.y * p.z, p.y, -s.y * p.x + c.y * p.z);
                    p = vec3(c.z * p.x - s.z * p.y, s.z * p.x + c.z * p.y, p.z);
                    vLight = 0.80 + 0.28 * abs(c.x * c.y);
                    float edge = fract(aSeed.y + (blown + cameraPosition.z) / span);
                    vFade = smoothstep(0.0, 0.06, edge) * smoothstep(1.0, 0.94, edge) * smoothstep(0.0, 0.08, fall) * smoothstep(1.0, 0.92, fall) * mix(1.0, 0.65, aSeed.x);
                    gl_Position = nearView(at + p);
                }`,
            fragmentShader: /* glsl */`
                uniform sampler2D uMap;
                varying vec2 vUv;
                varying float vLight, vFade;
                void main() {
                    vec4 petal = texture2D(uMap, vUv);
                    gl_FragColor = vec4(min(petal.rgb * vLight * 1.06, vec3(1.0)) * mix(${vec3(WINDOWS.outside)}, vec3(1.0), 0.18), petal.a * vFade);
                    if (gl_FragColor.a < 0.02) discard;
                    #include <colorspace_fragment>
                }`,
        }),
    }), [map]);
    useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
    return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-0.5} />;
};

/* White egret seen from afar: a slim body with neck and trailing legs, and wings of two joints. */
const birdShape = () => {
    const v = [], wing = [];
    const face = (points, side = 0) => points.forEach(([x, y, z]) => { v.push(x, y, z); wing.push(side); });
    const top = [0, 0.05, -0.05], low = [0, -0.055, 0.0], beak = [0, 0.045, -0.62], neck = [0, 0.02, -0.34], tail = [0, 0.01, 0.34], legs = [0, -0.005, 0.66];
    for (const side of [-1, 1]) {
        const flank = [side * 0.065, 0, -0.02];
        face([beak, neck, [side * 0.022, 0.03, -0.42]]);
        face([neck, top, flank]); face([neck, flank, low]);
        face([top, tail, flank]); face([flank, tail, low]);
        face([tail, legs, [side * 0.012, 0, 0.36]]);
        const rootA = [side * 0.05, 0.03, -0.17], rootB = [side * 0.05, 0.03, 0.20];
        const midA = [side * 0.44, 0.03, -0.25], midB = [side * 0.44, 0.03, 0.17];
        const tipA = [side * 0.80, 0.03, -0.12], tip = [side * 1.02, 0.03, 0.10], tipB = [side * 0.74, 0.03, 0.21];
        face([rootA, midA, rootB], side); face([midA, midB, rootB], side);
        face([midA, tipA, midB], side); face([tipA, tipB, midB], side); face([tipA, tip, tipB], side);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geometry.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
    return geometry;
};

/** Two small flocks that cross the valley: some wing beats, then a glide. */
const BIRDS = 9;
const Birds = () => {
    const { geometry, material } = useMemo(() => {
        const g = instanced(birdShape(), BIRDS);
        // in a loose line, five and four
        for (let i = 0; i < BIRDS; i++) g.attributes.aSeed.setXYZW(i, i < 5 ? 0 : 1, (i < 5 ? i : i - 5), Math.random(), Math.random());
        return {
            geometry: g,
            material: new THREE.ShaderMaterial({
                side: THREE.DoubleSide, toneMapped: false, ...DOORWAY,
                uniforms: breeze,
                vertexShader: /* glsl */`
                    attribute vec4 aSeed;
                    attribute float aWing;
                    uniform float uTime;
                    varying vec3 vAt;
                    ${bringNear}
                    void main() {
                        float flock = aSeed.x, place = aSeed.y;
                        float t = uTime + aSeed.z * 1.7 + flock * 11.0;
                        float effort = smoothstep(-0.35, 0.35, sin(uTime * 0.42 + flock * 2.0 + place * 0.35));
                        float beat = t * 5.4;
                        vec3 p = position;
                        float out_ = max(abs(p.x) - 0.05, 0.0);
                        // the hand of the wing follows the arm
                        float arm = 0.16 + (0.10 + 0.62 * effort) * sin(beat);
                        float hand = 0.05 + (0.06 + 0.70 * effort) * sin(beat - 1.0);
                        float inner = min(out_, 0.39), outer = max(out_ - 0.39, 0.0);
                        float wings = abs(aWing);
                        p.x = mix(p.x, aWing * (0.05 + inner * cos(arm) + outer * cos(arm + hand)), wings);
                        p.y += wings * (inner * sin(arm) + outer * sin(arm + hand)) - 0.05 * effort * sin(beat);
                        p *= 0.62;
                        float far = 13.0 + flock * 9.0;
                        float span = 74.0;
                        float way = fract((uTime * (1.55 + flock * 0.35)) / span + flock * 0.46);
                        vec3 at = vec3(-far - place * 0.8, 1.9 + flock * 1.6 + sin(uTime * 0.35 + place) * 0.22 + place * 0.24 * (1.0 - 2.0 * mod(place, 2.0)) * 0.5, cameraPosition.z + 6.0 - way * span + place * 1.45);
                        // banks gently, heading down the valley
                        float bank = 0.18 * sin(uTime * 0.5 + place + flock);
                        p.xy = mat2(cos(bank), sin(bank), -sin(bank), cos(bank)) * p.xy;
                        vAt = position;
                        gl_Position = nearView(at + p);
                    }`,
                fragmentShader: /* glsl */`
                    varying vec3 vAt;
                    void main() {
                        // white feathers in haze; darker flight feathers, beak and legs
                        vec3 color = mix(vec3(0.97, 0.965, 0.96), vec3(0.62, 0.64, 0.70), smoothstep(0.72, 1.0, abs(vAt.x)) * 0.8);
                        color = mix(color, vec3(0.50, 0.46, 0.44), smoothstep(0.36, 0.42, vAt.z) + smoothstep(-0.50, -0.54, vAt.z));
                        gl_FragColor = vec4((gl_FrontFacing ? color : color * 0.90) * ${vec3(WINDOWS.outside)}, 1.0);
                        #include <colorspace_fragment>
                    }`,
            }),
        };
    }, []);
    useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
    return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-2} />;
};

const GardenLife = () => <><Birds /><Petals /></>;
export default GardenLife;
