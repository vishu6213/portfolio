import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { STOPS } from '../sky/flight';
import { skyMaterial } from '../sky/skyLight';
import SkyTitle from '../sky/SkyTitle';
import { leafTexture, signTexture } from './islandModel';
import { readIslands } from './islandCache';
import { risen, useStop } from './useStop';

const { smoothstep, clamp, lerp } = THREE.MathUtils;

const GRASS = ['#2f6b2c', '#5f9a35', '#a9cf5a'];
const ISLANDS = [
    {
        word: 'WEB DESIGNER', sign: '2025 – Now', seed: 3, radius: 4.9, home: [-11, -1.8, 2], phone: [-5, 3], out: -13, turn: 0.2, fall: 1,
        letters: ['#e8406a', '#b81f48', '#fff6ea'], grass: GRASS, leaf: ['#d0587f', '#ff9dbd', '#ffe3ec'], tree: { x: -0.42, z: -0.3, size: 2.3, lean: 1 },
    },
    {
        word: 'AI ENGINEER', sign: '2022 – Now', seed: 11, radius: 5.3, home: [0, 1.7, -5], phone: [0, 12], out: 0, turn: 0, fall: -1,
        letters: ['#4a63ea', '#2b3cb0', '#fff6ea'], grass: ['#28623a', '#4d9348', '#9cc862'], leaf: ['#23603a', '#4f9a45', '#b4d868'], tree: { x: 0.44, z: -0.32, size: 2.5, lean: -1 },
    },
    {
        word: 'SERVICENOW', sign: 'AI Engineer', seed: 23, radius: 4.9, home: [11, -1.4, 1.5], phone: [5, -6], out: 13, turn: -0.2, fall: 1,
        letters: ['#0fa287', '#0a7264', '#fff6ea'], grass: GRASS, leaf: ['#b8421a', '#f08a2c', '#ffd27a'], tree: { x: 0.4, z: -0.34, size: 2.3, lean: -1 },
    },
];

const swayHead = 'attribute vec3 color; attribute float aSway; varying vec3 vColor;';
const swayVertex = /* glsl */`
    vColor = color;
    p.x += aSway * (sin(uTime * 1.6 + p.x * 0.9 + p.y * 0.7) + 0.4 * sin(uTime * 3.7 + p.z * 2.0) + 0.5);
    p.z += aSway * 0.5 * cos(uTime * 1.3 + p.x * 1.2);`;
const land = skyMaterial({
    side: THREE.DoubleSide, vertexHead: swayHead, vertex: swayVertex,
    fragmentHead: 'varying vec3 vColor;',
    fragment: /* glsl */`
        vec3 n = normalize(vNormalF);
        // small cracks and grain that the shape itself is too coarse to carry
        float grain = texture2D(uNoise, vAt.xy * 0.11 + vAt.z * 0.05).b * 0.5 + texture2D(uNoise, vAt.zy * 0.05 + vAt.x * 0.03).a * 0.5;
        float rough = 1.0 - smoothstep(0.6, 0.85, max(vColor.r, vColor.g));     // painted letters stay smooth
        gl_FragColor = vec4(lit(vColor * mix(1.0, 0.72 + grain * 0.56, rough), n, vAt, 0.0) + vColor * u_lit * (1.0 - rough) * 0.22, 1.0);`,
});
const leaves = skyMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { uMap: { value: null } }, vertexHead: swayHead, vertex: swayVertex,
    fragmentHead: 'uniform sampler2D uMap; varying vec3 vColor;',
    fragment: /* glsl */`
        vec4 t = texture2D(uMap, vUv);
        float a = smoothstep(0.35, 0.65, t.a);
        if (a < 0.1) discard;
        vec3 v = normalize(uCam - vAt);
        vec3 c = lit(vColor * (0.55 + t.r * 0.62), normalize(vNormalF), vAt, 0.0);
        c += vColor * u_sun * pow(max(dot(-v, u_sunDir), 0.0), 3.0) * 0.45;     // leaves glow against the sun
        gl_FragColor = vec4(c, a);`,
});
const boards = ISLANDS.map(() => skyMaterial({
    uniforms: { uMap: { value: null } }, fragmentHead: 'uniform sampler2D uMap;',
    fragment: 'gl_FragColor = vec4(lit(texture2D(uMap, vUv).rgb * 1.35, normalize(vNormalF), vAt, 0.04), 1.0);',
}));
const ropeMaterial = skyMaterial({ fragment: 'gl_FragColor = vec4(lit(vec3(0.42, 0.27, 0.13), normalize(vNormalF), vAt, 0.0), 1.0);' });
const water = skyMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertex: 'p.x += sin(uTime * 2.0 + p.y * 0.8) * 0.06 * uv.y;',
    fragment: /* glsl */`
        float down = 1.0 - vUv.y;
        float fall = sqrt(down + 0.05);
        float a = texture2D(uNoise, vec2(vUv.x * 0.34, fall * 0.9 - uTime * 0.34)).r;
        float b = texture2D(uNoise, vec2(vUv.x * 0.8 + 0.3, fall * 1.5 - uTime * 0.55)).a;
        float strands = smoothstep(0.25, 0.85, a * 0.6 + b * 0.5);
        float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        vec3 c = mix(mix(u_mid, u_shade, 0.35), u_lit, 0.45 + strands * 0.55);
        float alpha = edge * mix(0.92, strands, smoothstep(0.0, 0.55, down)) * (1.0 - smoothstep(0.45, 1.0, down));
        gl_FragColor = vec4(haze(c, vAt, 0.8), alpha);`,
});

const board = new THREE.BoxGeometry(3.1, 0.87, 0.12).translate(0, -1.35, 0);
const ropeGeometry = new THREE.CylinderGeometry(0.028, 0.028, 1.0, 6).translate(0, -0.45, 0);
const waterGeometry = (() => {
    const g = new THREE.PlaneGeometry(1, 1, 6, 26);
    const { position } = g.attributes;
    for (let i = 0; i < position.count; i++) {      // it shoots over the edge, then drops and widens
        const t = 0.5 - position.getY(i);
        position.setXYZ(i, position.getX(i) * (0.75 + t * 0.9) + 0.9 * Math.sqrt(t), 0.12 - t * t * 8.5 - t * 1.2, 0);
    }
    return g;
})();

/** Three real islands float in the evening light, one for each part of the journey. */
const Islands = ({ flight, share }) => {
    const models = readIslands(ISLANDS, share);
    useMemo(() => {
        leaves.uniforms.uMap.value ??= leafTexture();
        ISLANDS.forEach((island, i) => { boards[i].uniforms.uMap.value ??= signTexture(island.sign); });
    }, []);

    const nodes = useRef([]);
    const signs = useRef([]);
    const stones = useRef([]);
    const titleLift = useRef(0);
    const state = useMemo(() => ISLANDS.map((_, i) => ({ y: -34, vy: 0, swing: 0, spin: 0, ph: i * 2.2 })), []);
    const mist = useMemo(() => ISLANDS.map(() => ({ at: new THREE.Vector3(), size: new THREE.Vector3(), o: 1 })), []);

    const { group, title } = useStop(flight, STOPS.islands, useCallback((f, distance, node) => {
        const { time, dt } = f;
        const apart = 1 - smoothstep(distance, 0, 17);
        const lift = 1 - smoothstep(distance, -1, 18);      // the middle one soars overhead, the plane passes below it
        // on upright screens the islands float one above the other instead of side by side
        const tall = 1 - smoothstep(f.aspect, 0.65, 1.1);
        titleLift.current = tall * 10.5;
        const k = lerp(node.scale.x, 0.62, tall);
        node.scale.setScalar(k);
        ISLANDS.forEach(({ home, phone, out, turn, radius, fall }, i) => {
            const s = state[i];
            const island = nodes.current[i];
            if (!island) return;
            const target = lerp(home[1], phone[1], tall) - 34 * (1 - risen(distance, i * 4)) + Math.sin(time * 0.55 + s.ph) * 0.35;
            s.vy += (target - s.y) * 7 * dt;                    // heavy: they rise past their place and settle back
            s.vy *= Math.max(0, 1 - 2.6 * dt);
            s.y += s.vy * dt;
            island.position.set(lerp(home[0], phone[0], tall) + out * apart * 0.55 + Math.sin(time * 0.3 + s.ph) * 0.2, s.y + (out ? 0 : lift * 19), home[2]);
            island.rotation.set(Math.sin(time * 0.42 + s.ph) * 0.02 + 0.05, turn + Math.sin(time * 0.24 + s.ph) * 0.07 + f.look.x * 0.06, Math.sin(time * 0.37 + s.ph * 1.4) * 0.025);
            // the sign swings from its ropes, set off by the island's own movement
            s.spin += (-s.swing * 9 - s.spin * 0.7 + Math.sin(time * 1.1 + s.ph) * 0.35 - s.vy * 0.25) * dt;
            s.swing = clamp(s.swing + s.spin * dt, -0.6, 0.6);
            signs.current[i].rotation.set(s.swing * 0.8, 0, s.swing * 0.28);
            stones.current[i].rotation.y = time * 0.09 * (i % 2 ? -1 : 1);
            stones.current[i].position.y = Math.sin(time * 0.8 + s.ph) * 0.18;
            // a cloud clings to its foot, where the water falls
            const puff = mist[i];
            puff.at.set(fall * radius * 0.35 + Math.sin(time * 0.2 + s.ph) * 0.5, -10.6, -radius * 1.15).add(island.position).multiplyScalar(k).add(node.position);
            puff.size.set(radius * 1.5, 2.7, radius * 0.9).multiplyScalar(k);
            f.puffs.push(puff);
        });
    }, [state, mist]));

    return (
        <group ref={group} visible={false}>
            {ISLANDS.map(({ word, fall }, i) => (
                <group key={word} ref={(node) => { nodes.current[i] = node; }}>
                    <mesh geometry={models[i].land} material={land} raycast={() => null} />
                    <mesh geometry={models[i].foliage} material={leaves} raycast={() => null} />
                    <mesh ref={(node) => { stones.current[i] = node; }} geometry={models[i].stones} material={land} raycast={() => null} />
                    <group ref={(node) => { signs.current[i] = node; }} position={[0, -0.25, models[i].front + 0.22]}>
                        <mesh geometry={board} material={boards[i]} raycast={() => null} />
                        {[-1.2, 1.2].map((x) => <mesh key={x} position-x={x} geometry={ropeGeometry} material={ropeMaterial} raycast={() => null} />)}
                    </group>
                    <mesh geometry={waterGeometry} material={water} position={[fall * (models[i].right - 0.35), 0, 0.2]} scale-x={fall} renderOrder={5} raycast={() => null} />
                </group>
            ))}
            <SkyTitle flight={flight} title="Journey" lines={LINES} width={22} position={[0, 11.6, -7]} show={title} lift={titleLift} />
        </group>
    );
};
const LINES = ['My path so far'];

export default Islands;
