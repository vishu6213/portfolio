import { useCallback, useRef } from 'react';
import * as THREE from 'three';
import { LOOP, useFlight, wrap } from '../sky/flight';
import { sky } from '../sky/skyLight';

const { clamp } = THREE.MathUtils;
/* Star signs that draw themselves while the plane flies through the night. Each: where it stands (degrees to the
   side, degrees up), its size, its stars, and which of them are joined, in the order of drawing. */
const nodes = [2, 3, 3, 1].flatMap((count, column, all) => Array.from({ length: count }, (_, i) => [(column - (all.length - 1) / 2) * 1.05 + Math.sin(i * 3 + column) * 0.07, (i - (count - 1) / 2) * 0.78 + Math.cos(i * 5 + column * 2) * 0.06]));
const first = [0, 2, 5, 8, 9];
const SIGNS = [
    {       // code
        at: [-33, 17], tall: [-13, 16], size: 7.4,
        stars: [[-0.75, 0.62], [-1.5, 0.02], [-0.72, -0.60], [-0.30, -0.80], [0.02, 0.02], [0.32, 0.84], [0.74, 0.60], [1.5, 0], [0.76, -0.62]],
        lines: [[0, 1], [1, 2], [3, 4], [4, 5], [6, 7], [7, 8]],
    },
    {       // a small neural network
        at: [-9, 19], tall: [0, 27], size: 6.6, stars: nodes,
        lines: [0, 1, 2].flatMap((c) => Array.from({ length: first[c + 1] - first[c] }, (_, i) => Array.from({ length: first[c + 2] - first[c + 1] }, (__, j) => [first[c] + i, first[c + 1] + j])).flat()),
    },
    {       // the paper plane
        at: [12, 15], tall: [12, 17], size: 6.8,
        stars: [[-1.35, 0.18], [1.4, 0.86], [0.42, -0.86], [-0.10, -0.12], [-0.22, -0.82], [-0.46, 0.0]],
        lines: [[0, 1], [1, 2], [2, 3], [3, 1], [3, 0], [3, 4], [4, 5]],
    },
];
const FAR = 90;
const FROM = 505;            // the first line begins here, the last one is finished ...
const TO = 552;              // ... here

const geometries = SIGNS.map(({ stars, lines }) => {
    const [position, across, share, index] = [[], [], [], []];
    const quad = () => { const b = position.length / 3 - 4; index.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); };
    lines.forEach(([a, b], i) => {
        const [p, q] = [stars[a], stars[b]];
        const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const [x, y] = [(-(q[1] - p[1]) / long) * 0.028, ((q[0] - p[0]) / long) * 0.028];
        [[p, -1, 0], [p, 1, 0], [q, -1, 1], [q, 1, 1]].forEach(([at, side, end]) => {
            position.push(at[0] + x * side, at[1] + y * side, 0);
            across.push(side, 0, 0);
            share.push((i + end) / lines.length, end);
        });
        quad();
    });
    stars.forEach(([x, y], i) => {
        const when = lines.findIndex((line) => line.includes(i)) / lines.length;
        const r = 0.15 + (i % 3) * 0.035;
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([dx, dy]) => {
            position.push(x + dx * r, y + dy * r, 0.01);
            across.push(dx, dy, 1);
            share.push(when, i * 1.7);
        });
        quad();
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 3));
    geometry.setAttribute('aShare', new THREE.Float32BufferAttribute(share, 2));
    geometry.setIndex(index);
    return geometry;
});
const materials = SIGNS.map(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { ...sky, uDrawn: { value: 0 } },
    vertexShader: 'attribute vec3 aAcross; attribute vec2 aShare; varying vec3 vAcross; varying vec2 vShare; void main() { vAcross = aAcross; vShare = aShare; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
        uniform float uDrawn, uNight, uTime;
        varying vec3 vAcross;
        varying vec2 vShare;
        void main() {
            float a;
            if (vAcross.z < 0.5) {
                float tip = exp(-abs(uDrawn - vShare.x) * 90.0) * step(uDrawn, 0.999);              // the end that is being drawn glows
                a = pow(1.0 - abs(vAcross.x), 1.4) * (0.62 + 1.4 * tip) * step(vShare.x, uDrawn);
            } else {
                float d = length(vAcross.xy);
                float rays = max(0.0, 1.0 - abs(vAcross.x * vAcross.y) * 60.0) * pow(max(1.0 - d, 0.0), 2.2) * 0.55;
                a = (smoothstep(0.24, 0.05, d) * 1.5 + pow(max(1.0 - d, 0.0), 3.0) * 0.55 + rays) * (0.82 + 0.18 * sin(uTime * 2.3 + vShare.y * 4.0)) * (0.30 + 0.90 * smoothstep(vShare.x - 0.02, vShare.x + 0.03, uDrawn));
            }
            gl_FragColor = vec4(mix(vec3(0.62, 0.80, 1.0), vec3(1.0, 0.95, 0.85), vAcross.z * 0.6), clamp(a, 0.0, 1.6) * smoothstep(0.25, 0.8, uNight));
            #include <colorspace_fragment>
        }`,
}));

const direction = new THREE.Vector3();

const StarSigns = ({ flight }) => {
    const group = useRef();
    useFlight(flight, useCallback((f) => {
        const { uNight } = sky;
        group.current.visible = uNight.value > 0.2;
        if (!group.current.visible) return;
        const here = wrap(f.pos, LOOP);
        const drawn = clamp((here - FROM) / (TO - FROM), 0, 1) * (SIGNS.length + 0.6);
        const fit = clamp(f.aspect / 1.45, 0.42, 1);
        group.current.children.forEach((node, i) => {
            const { at: beside, tall, size } = SIGNS[i];
            const [side, up] = fit < 0.8 ? tall : beside;          // on a phone they stand closer together
            const a = THREE.MathUtils.degToRad(side);
            const e = THREE.MathUtils.degToRad(up);
            direction.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
            node.position.copy(f.cam).addScaledVector(direction, FAR);          // as far away as the stars
            node.rotation.set(e, -a, Math.sin(i * 4) * 0.10);
            node.scale.setScalar(size * (fit < 0.8 ? 0.72 : 1));
            materials[i].uniforms.uDrawn.value = clamp(drawn - i * 0.85, 0, 1);
        });
    }, []));
    return (
        <group ref={group} visible={false}>
            {geometries.map((geometry, i) => <mesh key={i} geometry={geometry} material={materials[i]} frustumCulled={false} renderOrder={2} raycast={() => null} />)}
        </group>
    );
};

export default StarSigns;
