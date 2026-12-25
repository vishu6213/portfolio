import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { LOOP, WATER, route, useFlight, wrap } from '../sky/flight';
import { skyMaterial } from '../sky/skyLight';

const { smoothstep, lerp, clamp } = THREE.MathUtils;

/* A humpback, ten units long, nose towards -z. Sections from nose to tail: share of the length, half its width,
   the line of its back, the line of its belly. */
const SECTIONS = [
    [0, 0.05, 0.02, -0.10], [0.012, 0.26, 0.10, -0.26], [0.05, 0.52, 0.23, -0.50], [0.11, 0.72, 0.35, -0.80], [0.19, 0.88, 0.47, -1.06], [0.29, 0.96, 0.60, -1.17], [0.40, 0.92, 0.68, -1.06],
    [0.52, 0.74, 0.66, -0.78], [0.64, 0.51, 0.55, -0.46], [0.75, 0.32, 0.43, -0.20], [0.85, 0.19, 0.33, -0.04], [0.93, 0.115, 0.27, 0.04], [1, 0.05, 0.21, 0.11],
];
const LONG = 10;
const RINGS = 72;
const SIDES = 40;
const section = (t) => {
    let i = SECTIONS.findIndex(([at]) => at >= t);
    i = clamp(i, 1, SECTIONS.length - 1);
    const [a, b, c, d] = [i - 2, i - 1, i, i + 1].map((k) => SECTIONS[clamp(k, 0, SECTIONS.length - 1)]);
    const u = clamp((t - b[0]) / (c[0] - b[0]), 0, 1);
    return [1, 2, 3].map((k) => {                // a smooth line through all of them
        const m0 = ((c[k] - a[k]) / Math.max(c[0] - a[0], 1e-4)) * (c[0] - b[0]);
        const m1 = ((d[k] - b[k]) / Math.max(d[0] - b[0], 1e-4)) * (c[0] - b[0]);
        return (2 * u ** 3 - 3 * u * u + 1) * b[k] + (u ** 3 - 2 * u * u + u) * m0 + (3 * u * u - 2 * u ** 3) * c[k] + (u ** 3 - u * u) * m1;
    });
};
const whaleShape = (() => {
    const position = [], part = [], index = [];        // part: how far out on a flipper (sign: side), and what it is
    for (let i = 0; i <= RINGS; i++) {
        const t = (i / RINGS) ** 1.15;
        const [w, top, low] = section(t);
        for (let k = 0; k <= SIDES; k++) {
            const a = (k / SIDES) * Math.PI * 2;
            const [c, s] = [Math.cos(a), Math.sin(a)];
            const mid = lerp(top, low, 0.42);
            position.push(Math.sign(c) * Math.abs(c) ** 0.9 * w, mid + (s > 0 ? (top - mid) * s : (mid - low) * s), (t - 0.5) * LONG);
            part.push(0, 0);
            if (i && k < SIDES) { const b = (i - 1) * (SIDES + 1) + k; index.push(b, b + 1, b + SIDES + 1, b + SIDES + 1, b + 1, b + SIDES + 2); }
        }
    }
    // wings and flukes: a leaf with a thick middle, given by its two edges
    const leaf = (rows, columns, kind, place) => {
        [1, -1].forEach((face) => {
            const base = position.length / 3;
            for (let i = 0; i <= rows; i++) for (let j = 0; j <= columns; j++) {
                const [u, v] = [i / rows, j / columns];
                const thick = Math.sin(Math.PI * Math.sqrt(v)) * (1 - u) ** 0.6 * 0.10 * face;
                position.push(...place(u, v, thick));
                part.push(...kind(u));
                if (i && j) { const b = base + i * (columns + 1) + j; index.push(b - columns - 2, b - columns - 1, b - 1, b - 1, b - columns - 1, b); }
            }
        });
    };
    [-1, 1].forEach((side) => {
        // the long white flippers with their knobbly front edge
        leaf(26, 8, (u) => [side * u, 1], (u, v, thick) => {
            const chord = 0.70 * (1 - u ** 2.2) * (0.62 + 0.38 * Math.sin(Math.min(1, u * 1.7 + 0.25) * Math.PI * 0.5)) + 0.02;
            const knob = Math.abs(Math.sin(u * 27)) * 0.045 * (1 - v) * smoothstep(u, 0.12, 0.3);
            return [side * (0.72 + u * 2.75), -0.62 - u * 0.55 + thick, -2.15 + u * 1.15 + u * u * 0.75 + v * chord - knob];
        });
        // the flukes of the tail
        leaf(20, 8, (u) => [side * u, 2], (u, v, thick) => {
            const front = 4.42 + u * 0.62 + u ** 2.6 * 0.85;
            const back = 5.20 + Math.sin(Math.min(1, u * 1.25) * Math.PI) * 0.34 + u * 0.72;
            return [side * u * 1.95, 0.17 + thick * 0.7 + u * u * 0.10, lerp(front, Math.max(front, back), v)];
        });
    });
    leaf(8, 6, () => [0, 3], (u, v, thick) => [thick * 0.7, 0.50 + u * 0.36, 1.35 + u * 0.55 + v * (0.85 * (1 - u) + 0.08)]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    // the seam along the side would show as a line
    const { normal } = geometry.attributes;
    for (let i = 0; i <= RINGS; i++) {
        const [a, b] = [i * (SIDES + 1), i * (SIDES + 1) + SIDES];
        const n = new THREE.Vector3().fromBufferAttribute(normal, a).add(new THREE.Vector3().fromBufferAttribute(normal, b)).normalize();
        [a, b].forEach((k) => normal.setXYZ(k, n.x, n.y, n.z));
    }
    return geometry;
})();

const whaleSkin = () => skyMaterial({
    side: THREE.DoubleSide,
    uniforms: { uBeat: { value: 0 }, uBend: { value: 0 }, uArch: { value: 0 }, uWing: { value: 0 } },
    vertexHead: 'attribute vec2 aPart; uniform float uBeat, uBend, uArch, uWing; varying vec3 vP; varying vec2 vPart;',
    vertex: /* glsl */`
        vP = p;
        vPart = aPart;
        if (aPart.y == 1.0) {                     // the flippers row slowly
            float out1 = abs(aPart.x);
            p.y += (uWing + sin(uBeat * 0.5 - out1 * 1.3) * 0.62) * out1 * out1 * 1.5;
            p.z += cos(uBeat * 0.5 - out1) * 0.35 * out1;
        }
        // the beat runs through the body and grows towards the tail
        float back = p.z + 2.2;
        float loose = 0.018 * back * back * smoothstep(-6.0, 5.0, p.z);
        float tilt = (cos(uBeat - p.z * 0.42) * -0.42 * loose + sin(uBeat - p.z * 0.42) * 0.036 * back);
        p.y += sin(uBeat - p.z * 0.42) * loose + uArch * p.z * p.z * 0.030;
        if (aPart.y == 2.0) p.y += sin(uBeat - 2.6) * 0.30 * aPart.x * aPart.x;
        p.x += uBend * p.z * p.z * 0.035;
        n = normalize(n + vec3(-n.z * uBend * p.z * 0.07, -n.z * 0.0, -n.y * (tilt + uArch * p.z * 0.06) - n.x * uBend * p.z * 0.07));`,
    fragmentHead: 'varying vec3 vP; varying vec2 vPart;',
    fragment: /* glsl */`
        if (vAt.y < ${(WATER - 0.12).toFixed(2)}) discard;
        vec3 n = normalize(vNormalF);
        vec3 v = normalize(uCam - vAt);
        if (dot(n, v) < 0.0) n = -n;
        vec4 big = texture2D(uNoise, vP.zy * vec2(0.055, 0.10) + vP.x * 0.04);
        vec4 small = texture2D(uNoise, vP.zy * vec2(0.31, 0.42) + vP.x * 0.17);
        float side = (vP.y + 0.10 + vP.z * 0.028) / 0.62;
        float dark = smoothstep(-0.95, 0.05, side + (big.r - 0.5) * 1.5 + (small.g - 0.5) * 0.45);
        vec3 back = mix(vec3(0.050, 0.092, 0.135), vec3(0.115, 0.180, 0.235), small.r * 0.6 + big.g * 0.4);
        vec3 belly = vec3(0.70, 0.75, 0.78) * (0.80 + 0.30 * small.b);
        vec3 skin = mix(belly, back, dark);
        if (vPart.y == 0.0) {
            // the pleats of its throat, the long line of the mouth, and the eye
            float round1 = atan(vP.x, -vP.y - 0.12);
            float throat = smoothstep(0.6, -0.6, vP.z) * smoothstep(1.25, 0.95, abs(round1)) * smoothstep(-4.9, -4.2, vP.z);
            float pleat = smoothstep(0.55, 0.95, abs(sin(round1 * 15.0)));
            skin *= 1.0 - 0.50 * pleat * throat;
            n = normalize(n + vec3(cos(round1 * 15.0) * 0.22 * throat, 0.0, 0.0));
            float line = -0.13 - smoothstep(-4.2, -2.5, vP.z) * 0.25 - smoothstep(-2.9, -2.4, vP.z) * 0.16 + smoothstep(-5.0, -4.4, vP.z) * 0.02;
            skin *= 1.0 - 0.60 * smoothstep(0.026, 0.004, abs(vP.y - line)) * step(vP.z, -2.4);
            float eye = length((vP.zy - vec2(-2.42, -0.28)) * vec2(1.0, 1.35));
            skin = mix(skin, vec3(0.012), smoothstep(0.050, 0.036, eye));
            skin += vec3(0.35) * smoothstep(0.014, 0.006, length(vP.zy - vec2(-2.437, -0.262)));
            skin *= 1.0 - 0.35 * smoothstep(0.17, 0.06, eye);              // it lies in folds
            // knobs on the head, old scars and barnacles
            vec2 g = vP.zx * 3.4;
            float knob = smoothstep(0.24, 0.08, length(fract(g) - 0.5)) * step(vP.z, -3.0) * smoothstep(0.02, 0.2, vP.y);
            skin = mix(skin, vec3(0.30, 0.34, 0.36), knob * 0.55);
        }
        if (vPart.y == 1.0) skin = mix(vec3(0.74, 0.79, 0.82) * (0.8 + 0.3 * small.r), back, smoothstep(0.36, 0.72, big.r * 0.6 + small.b * 0.4 + 0.22 * (1.0 - abs(vPart.x)) - 0.10));
        if (vPart.y == 2.0) skin = mix(back, belly * 0.8, smoothstep(0.40, 0.85, small.g) * step(vNormalF.y, 0.0) * 0.6);
        // fine wrinkles
        vec4 fine = texture2D(uNoise, vP.zy * vec2(1.3, 2.1) + vP.x * 0.8);
        skin *= 0.90 + 0.20 * fine.g;
        n = normalize(n + (small.rgb - 0.5) * 0.22 + (fine.rgb - 0.5) * 0.20);
        vec3 c = lit(skin, n, vAt, 0.55) * mix(vec3(0.70, 0.78, 0.92), vec3(1.10), smoothstep(-0.7, 0.8, n.y));
        c += skin * u_lit * max(-n.y, 0.0) * 0.22;                                                  // the clouds below throw light on its belly
        c = mix(c, skyGradient(reflect(-v, n)), 0.03 + 0.34 * pow(1.0 - max(dot(n, v), 0.0), 4.0));
        gl_FragColor = vec4(c, 1.0);`,
});

const BREACH = [62, 116];          // while the plane is here a whale leaps out of the sea ...
const BREACH_AT = 130;             // ... there
const place = new THREE.Vector3();
const turn = new THREE.Euler(0, 0, 0, 'YXZ');

/** A whale and her calf: as the plane skims the sea they leap out of the water in front of it. */
const Whales = ({ flight }) => {
    const nodes = useRef([]);
    const skins = useMemo(() => [whaleSkin(), whaleSkin()], []);
    const state = useMemo(() => [{ wet: false }, { wet: false }], []);

    useFlight(flight, useCallback((f) => {
        const here = wrap(f.pos, LOOP);
        const sea = here > BREACH[0] && here < BREACH[1] + 6;
        const fit = clamp(f.aspect / 1.45, 0.5, 1);

        nodes.current.forEach((node, i) => {
            node.visible = sea;
            if (!sea) return;
            const s = state[i];
            const { uniforms: u } = skins[i];
            const calf = i === 1;
            // out of the water, over on its side, and back in
            const late = calf ? 0.16 : 0;
            const go = clamp(((here - BREACH[0]) / (BREACH[1] - BREACH[0]) - late) / (1 - 0.22), 0, 1);
            route(f.pos + (BREACH_AT - here), place);
            const big = calf ? 0.85 : 2.2;
            const height = Math.sin(go * Math.PI) ** 0.8 * (calf ? 8 : 19) - (calf ? 6 : 11.5);
            place.x += lerp(-9, 8, go) * lerp(0.6, 1, fit) + (calf ? 12 * fit : 0);
            place.y = WATER + height;
            place.z += calf ? 7 : 0;
            turn.set(lerp(1.05, -0.80, smoothstep(go, 0.08, 0.95)), -1.15, lerp(-0.2, 1.5, smoothstep(go, 0.2, 0.9)));
            node.scale.setScalar(big);
            u.uBeat.value = go * 6;
            u.uBend.value = 0.25;
            u.uArch.value = lerp(0.5, -0.6, go);
            u.uWing.value = 0.7;
            const wet = go > 0.14 && go < 0.80;
            if (wet !== s.wet) {
                s.wet = wet;
                if (go > 0 && go < 1) for (let k = -2; k <= 2; k++) f.splash?.(place.x + k * big * 1.2, place.z + k * 0.4, calf ? 1.2 : 2, calf ? 1.6 : 3.4);
            }
            if (go <= 0 || go >= 1) node.visible = false;
            node.position.copy(place);
            node.quaternion.setFromEuler(turn);
        });
    }, [skins, state]));

    return skins.map((material, i) => <mesh key={i} ref={(node) => { if (node) nodes.current[i] = node; }} geometry={whaleShape} material={material} frustumCulled={false} raycast={() => null} />);
};

export default Whales;
