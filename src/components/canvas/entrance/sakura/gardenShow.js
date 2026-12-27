import * as THREE from 'three';
import { WATER_Y, SPLASHES, NOISE, AIR, COLOR_OUT } from './gardenShaders';
import { merge, rand } from './gardenModels';
import { IS_NIGHT, LOOK } from './gardenLooks';

const f = (n) => n.toFixed(3);
const instanced = (geometry, attributes) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = geometry.index;
    Object.entries(geometry.attributes).forEach(([name, value]) => g.setAttribute(name, value));
    Object.entries(attributes).forEach(([name, [data, size]]) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size)));
    g.instanceCount = Object.values(attributes)[0][0].length / Object.values(attributes)[0][1];
    return g;
};

// ---- koi ------------------------------------------------------------------------------------------
/** One koi, a unit long, head towards +x. `part`: 0 body, 1 fin, 2 eye. */
const koiGeometry = () => {
    const parts = [];
    const push = (g, part) => {
        const flat = g.index ? g.toNonIndexed() : g;
        flat.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count).fill(part), 1));
        parts.push(flat);
    };
    const profile = new THREE.CatmullRomCurve3([[0, 0.012], [0.03, 0.05], [0.1, 0.092], [0.24, 0.132], [0.42, 0.135], [0.6, 0.1], [0.76, 0.058], [0.86, 0.036], [0.93, 0.034]].map(([s, r]) => new THREE.Vector3(s, r, 0)));
    const body = new THREE.PlaneGeometry(1, 1, 30, 16), { position: p, uv } = body.attributes;
    for (let i = 0; i < p.count; i++) {
        const s = profile.getPoint(p.getX(i) + 0.5), a = (p.getY(i) + 0.5) * Math.PI * 2;
        const up = Math.cos(a), side = Math.sin(a);
        p.setXYZ(i, 0.5 - s.x, up * s.y * (up > 0 ? 1.05 : 0.92), side * s.y * 0.72);
        uv.setXY(i, s.x, up);
    }
    body.computeVertexNormals();
    push(body, 0);
    // a fin: a sheet between a root line and a tip line, with rays running across it
    const fin = (root, tip) => {
        const g = new THREE.PlaneGeometry(1, 1, 8, 4), q = g.attributes.position;
        const a = new THREE.CatmullRomCurve3(root.map((v) => new THREE.Vector3(...v))), b = new THREE.CatmullRomCurve3(tip.map((v) => new THREE.Vector3(...v)));
        const from = new THREE.Vector3(), to = new THREE.Vector3();
        for (let i = 0; i < q.count; i++) {
            const along = q.getX(i) + 0.5, out = q.getY(i) + 0.5;
            a.getPoint(along, from); b.getPoint(along, to);
            from.lerp(to, out);
            q.setXYZ(i, from.x, from.y, from.z);
        }
        g.computeVertexNormals();
        push(g, 1);
    };
    fin([[-0.41, 0.034, 0], [-0.43, 0, 0], [-0.41, -0.034, 0]], [[-0.72, 0.2, 0], [-0.6, 0.02, 0], [-0.7, -0.17, 0]]);
    fin([[0.2, 0.125, 0], [0.02, 0.125, 0], [-0.16, 0.085, 0]], [[0.13, 0.245, 0], [-0.03, 0.2, 0], [-0.23, 0.135, 0]]);
    fin([[-0.17, -0.07, 0], [-0.24, -0.05, 0]], [[-0.27, -0.16, 0], [-0.33, -0.1, 0]]);
    [-1, 1].forEach((s) => {
        fin([[0.27, -0.055, 0.07 * s], [0.21, -0.075, 0.066 * s]], [[0.2, -0.12, 0.29 * s], [0.06, -0.14, 0.2 * s]]);
        fin([[0.02, -0.11, 0.035 * s], [-0.05, -0.1, 0.03 * s]], [[-0.05, -0.19, 0.12 * s], [-0.13, -0.16, 0.08 * s]]);
        const eye = new THREE.SphereGeometry(0.014, 10, 8);
        eye.translate(0.425, 0.022, 0.045 * s);
        push(eye, 2);
    });
    return merge(parts);
};
const createKoiMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
        attribute float part;
        attribute float seed;
        uniform float uTime;
        varying vec3 vWorldAt, vN, vAt; varying vec2 vUv; varying float vPart, vSeed;
        void main() {
            vec3 q = position;
            float tail = max(0.32 - q.x, 0.0), beat = uTime * 13.0 + seed * 20.0;
            float swing = sin(beat - tail * 5.0) * 0.16 * tail * tail + cos(beat) * 0.02;       // the whole body beats, most at the tail
            q.z += swing + (part > 0.5 ? sin(beat * 0.7 + q.x * 20.0) * 0.008 : 0.0);
            vAt = position; vUv = uv; vPart = part; vSeed = seed;
            vec4 w = modelMatrix * instanceMatrix * vec4(q, 1.0);
            vN = normalize(mat3(instanceMatrix) * normal);
            vWorldAt = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
        }
    `,
    fragmentShader: /* glsl */`
        varying vec3 vWorldAt, vN, vAt; varying vec2 vUv; varying float vPart, vSeed;
        ${NOISE} ${AIR}
        void main() {
            vec3 v = normalize(cameraPosition - vWorldAt), n = normalize(vN);
            if (dot(n, v) < 0.0) n = -n;
            vec3 red = mix(vec3(0.93, 0.20, 0.05), vec3(0.98, 0.42, 0.06), step(0.5, fract(vSeed * 7.0)));
            vec3 pearl = vec3(0.97, 0.93, 0.87), col;
            float gloss = 1.0;
            if (vPart < 0.5) {
                // broad patches over the back, a few ink spots, a pale belly
                float back = smoothstep(-0.25, 0.35, vUv.y);
                float patches = smoothstep(0.47, 0.53, noise(vec2(vAt.x * 6.0 + vSeed * 40.0, vAt.z * 7.0 + 3.0)) + 0.12 * back);
                col = mix(pearl, red, patches * back);
                col = mix(col, vec3(0.05, 0.05, 0.07), smoothstep(0.76, 0.8, noise(vec2(vAt.x * 11.0 - vSeed * 30.0, vAt.z * 13.0 + 9.0))) * back);
                // scales: overlapping rows of arcs, not on the head
                vec2 s = vec2(vAt.x * 34.0, atan(vAt.z, vAt.y) * 5.2);
                s.y += 0.5 * mod(floor(s.x), 2.0);
                vec2 c = fract(s) - vec2(0.0, 0.5);
                float scale = smoothstep(0.62, 0.95, length(c * vec2(1.0, 1.25)));
                float head = smoothstep(0.24, 0.30, vAt.x);
                col *= 1.0 - 0.26 * scale * (1.0 - head) * smoothstep(-0.7, 0.0, vUv.y);
                col *= 1.0 - 0.3 * smoothstep(0.012, 0.0, abs(vAt.x - 0.275 - vAt.y * vAt.y * 2.0)) * step(-0.6, vUv.y);   // gill cover
            } else if (vPart < 1.5) {
                float ray = 0.5 + 0.5 * sin(vUv.x * 60.0);
                col = mix(mix(pearl, red, 0.55), pearl, smoothstep(0.1, 0.9, vUv.y)) * (0.78 + 0.25 * ray);
                gloss = 0.4;
            } else col = vec3(0.015);
            float facing = max(dot(n, uSun), 0.0), lit = sunlit(vWorldAt, n);
            float shine = pow(max(dot(n, normalize(uSun + v)), 0.0), 70.0) * 1.1 + pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.45;
            vec3 light = SUNLIGHT * facing * lit + mix(vec3(0.36, 0.36, 0.38), vec3(0.56, 0.62, 0.74), n.y * 0.5 + 0.5) * AMBIENT + lamplight(vWorldAt, n);
            if (vPart > 0.5 && vPart < 1.5) light += SUNLIGHT * 0.3 * lit;                 // sun through the fins
            col = col * light + vec3(0.95, 0.97, 1.0) * AMBIENT * shine * gloss * (0.35 + 0.65 * lit);
            gl_FragColor = vec4(film(air(col, vWorldAt)), 1.0);
            ${COLOR_OUT}
        }
    `,
});

// ---- lotus ----------------------------------------------------------------------------------------
/** Three rings of petals round a seed head; the shader opens them. `petal`: turn, ring 0..1, 1 = seed head. */
const lotusGeometry = () => {
    const parts = [];
    [[9, 0], [8, 0.5], [6, 1]].forEach(([count, ring]) => {
        for (let i = 0; i < count; i++) {
            const g = new THREE.PlaneGeometry(1, 1, 3, 5).toNonIndexed(), n = g.attributes.position.count, turn = ((i + ring) / count) * Math.PI * 2;
            g.setAttribute('petal', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [turn, ring, 0]).flat(), 3));
            parts.push(g);
        }
    });
    const head = new THREE.CylinderGeometry(0.13, 0.07, 0.14, 14).toNonIndexed();
    head.translate(0, 0.16, 0);
    head.setAttribute('petal', new THREE.Float32BufferAttribute(Array.from({ length: head.attributes.position.count }, () => [0, 0, 1]).flat(), 3));
    parts.push(head);
    return merge(parts);
};
const createLotusMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
        attribute vec3 petal;
        attribute vec4 place;                                        // where it floats, size
        attribute float seed;
        uniform float uTime;
        uniform vec3 uEye;
        varying vec3 vWorldAt, vN; varying vec2 vUv; varying float vHead, vSeed;
        void main() {
            float away = uEye.z - place.z, open = 1.0 - smoothstep(7.0 + seed * 3.0, 15.0 + seed * 3.0, away);
            open = 1.0 - pow(1.0 - open, 2.0);
            vHead = petal.z; vUv = uv; vSeed = seed;
            vec3 q, n;
            if (petal.z > 0.5) { q = position; n = normal; }
            else {
                float v = uv.y, u = uv.x * 2.0 - 1.0, ring = petal.y;
                float lean = mix(0.10, mix(1.28, 0.42, ring), open);                       // from a closed bud to a full flower
                float bend = lean * (0.55 + 0.6 * v) - 0.35 * (1.0 - open) * v;
                float len = mix(0.95, 0.72, ring), wide = 0.235 * pow(sin(3.1416 * pow(v, 0.72) * 0.985 + 0.02), 0.75);
                vec2 along = vec2(sin(bend), cos(bend));
                q = vec3(u * wide, along.y * len * v, 0.09 + along.x * len * v - 0.10 * (1.0 - u * u) * sin(3.1416 * v) * 0.7);
                n = normalize(vec3(-u * 0.55, -along.x, along.y) * vec3(1.0, 1.0, 1.0));
                float c = cos(petal.x), s = sin(petal.x);
                q.xz = mat2(c, -s, s, c) * q.xz;
                n.xz = mat2(c, -s, s, c) * n.xz;
            }
            float a = seed * 6.283 + sin(uTime * 0.5 + seed * 9.0) * 0.12, c = cos(a), s = sin(a);
            q.xz = mat2(c, -s, s, c) * q.xz;
            n.xz = mat2(c, -s, s, c) * n.xz;
            vN = n;
            vWorldAt = vec3(place.x, ${f(WATER_Y)} + 0.02 + sin(uTime * 0.9 + seed * 20.0) * 0.012, place.z) + q * place.w * (0.55 + 0.45 * open);
            gl_Position = projectionMatrix * viewMatrix * vec4(vWorldAt, 1.0);
        }
    `,
    fragmentShader: /* glsl */`
        varying vec3 vWorldAt, vN; varying vec2 vUv; varying float vHead, vSeed;
        ${AIR}
        void main() {
            vec3 n = normalize(vN), v = normalize(cameraPosition - vWorldAt);
            if (dot(n, v) < 0.0) n = -n;
            vec3 pale = mix(vec3(1.0, 0.86, 0.90), vec3(1.0, 0.96, 0.94), vSeed), deep = mix(vec3(0.90, 0.24, 0.47), vec3(0.95, 0.45, 0.62), vSeed);
            float vein = 0.5 + 0.5 * cos((vUv.x - 0.5) * 70.0);
            vec3 col = mix(pale, deep, smoothstep(0.35, 1.05, vUv.y + 0.25 * abs(vUv.x - 0.5))) * (0.93 + 0.07 * vein);
            if (vHead > 0.5) col = vec3(0.86, 0.68, 0.16);
            float lit = sunlit(vWorldAt, vec3(0.0, 1.0, 0.0));
            float through = 0.35 + 0.65 * abs(dot(n, uSun));
            col *= SUNLIGHT * 0.72 * through * lit + vec3(0.52, 0.50, 0.58) * AMBIENT + lamplight(vWorldAt, n);
            gl_FragColor = vec4(film(air(col, vWorldAt)), 1.0);
            ${COLOR_OUT}
        }
    `,
});
const padMap = (c) => {
    c.clearRect(0, 0, 256, 256);
    c.translate(128, 128);
    const g = c.createRadialGradient(0, 0, 6, 0, 0, 124);
    [[0, '#a9cf62'], [0.2, '#5f9c3b'], [0.85, '#3a7a34'], [0.93, '#5d8f3a'], [1, '#8d5a3a']].forEach(([at, color]) => g.addColorStop(at, color));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 124, 0.13, Math.PI * 2 - 0.13);
    c.fill();
    c.strokeStyle = 'rgba(196,226,140,.55)';
    for (let i = 1; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        c.lineWidth = 2.4;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 84, Math.sin(a) * 84); c.stroke();
        c.lineWidth = 1.3;
        [-0.09, 0.09].forEach((d) => { c.beginPath(); c.moveTo(Math.cos(a) * 84, Math.sin(a) * 84); c.lineTo(Math.cos(a + d) * 116, Math.sin(a + d) * 116); c.stroke(); });
    }
};

// ---- drops, lamplight ------------------------------------------------------------------------------
/** Drops thrown up by a splash, falling back under gravity. */
const createSprayMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, toneMapped: false, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
        attribute vec4 seed;
        attribute float slot;
        uniform vec4 uSplash[${SPLASHES}];
        varying vec2 vUv; varying vec3 vWorldAt; varying float vFade;
        void main() {
            vec4 s = uSplash[int(slot + 0.5)];
            float a = seed.x * 6.283, out1 = 0.35 + seed.y * 1.5, up = (2.2 + seed.z * 3.4) * sqrt(max(s.w, 0.0));
            vec3 at = vec3(s.x + cos(a) * (0.12 + out1 * s.z), ${f(WATER_Y)} + up * s.z - 6.2 * s.z * s.z, s.y + sin(a) * (0.12 + out1 * s.z) * 0.8);
            vFade = step(${f(WATER_Y)} - 0.02, at.y) * smoothstep(1.5, 0.7, s.z) * step(0.001, s.w);
            vUv = uv * 2.0 - 1.0;
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), top = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            float speed = abs(up - 12.4 * s.z);
            vWorldAt = at + (right * position.x + top * position.y * (1.0 + speed * 0.16)) * (0.02 + 0.045 * seed.w * seed.w) * vFade;
            gl_Position = projectionMatrix * viewMatrix * vec4(vWorldAt, 1.0);
        }
    `,
    fragmentShader: /* glsl */`
        varying vec2 vUv; varying vec3 vWorldAt; varying float vFade;
        ${AIR}
        void main() {
            float r = length(vUv);
            if (r > 1.0 || vFade <= 0.0) discard;
            float rim = smoothstep(0.35, 1.0, r), glint = smoothstep(0.4, 0.0, length(vUv - vec2(-0.3, 0.35)));
            vec3 col = mix(vec3(0.62, 0.80, 0.90), vec3(0.96, 0.98, 1.0), max(rim * 0.8, glint));
            gl_FragColor = vec4(film(air(col * 1.25 * AMBIENT, vWorldAt)), (0.35 + 0.5 * rim + 0.6 * glint) * smoothstep(1.0, 0.86, r) * vFade);
            ${COLOR_OUT}
        }
    `,
});
/** Soft light round a lit lamp. The instance matrix holds where it is and how far it shines. */
const createHaloMaterial = (uniforms, map) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: map } }, toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
        uniform float uTime;
        varying vec2 vUv; varying float vPulse;
        void main() {
            vUv = uv;
            vec4 c = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
            vPulse = 0.9 + 0.1 * sin(uTime * 2.0 + instanceMatrix[3].z * 3.0 + instanceMatrix[3].x);
            c.xy += position.xy * instanceMatrix[0][0];
            c.z += 0.3;
            gl_Position = projectionMatrix * c;
        }
    `,
    fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        varying vec2 vUv; varying float vPulse;
        void main() { float a = texture2D(uMap, vUv).a; gl_FragColor = vec4(vec3(1.0, 0.66, 0.32) * a * ${f(0.15 * LOOK.halo)} * vPulse, 1.0); ${COLOR_OUT} }
    `,
});

/** Fireflies of a summer night: each wanders round its own spot above the grass and the water, glowing in slow pulses. */
const createFireflyMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
        attribute vec4 place;                                        // its spot, seed
        uniform float uTime;
        varying vec2 vUv; varying float vGlow;
        void main() {
            float s = place.w, t = uTime * (0.35 + 0.3 * s) + s * 90.0;
            vec3 at = place.xyz + vec3(sin(t) + 0.5 * sin(t * 2.3 + s * 7.0), 0.45 * sin(t * 1.4 + 2.0) + 0.2 * sin(t * 3.1), cos(t * 0.8) + 0.4 * sin(t * 1.9)) * 0.85;
            vGlow = pow(0.5 + 0.5 * sin(uTime * (0.9 + s * 0.8) + s * 60.0), 2.2);
            vUv = uv * 2.0 - 1.0;
            vec4 c = viewMatrix * vec4(at, 1.0);
            c.xy += position.xy * (0.20 + 0.10 * s) * smoothstep(0.6, 2.0, -c.z);
            gl_Position = projectionMatrix * c;
        }
    `,
    fragmentShader: /* glsl */`
        varying vec2 vUv; varying float vGlow;
        void main() {
            float r = length(vUv);
            if (r > 1.0) discard;
            gl_FragColor = vec4((vec3(0.62, 0.86, 0.16) * pow(1.0 - r, 3.0) * 0.55 + vec3(1.0, 0.98, 0.62) * smoothstep(0.16, 0.05, r)) * vGlow, 1.0);
            ${COLOR_OUT}
        }
    `,
});

const LEAPS = [[60.9, -1], [55.4, 1], [49.8, -1], [44.2, 1], [38.6, -1]];          // between the gates: z, side it starts from
const FLIGHT = 1.45, PEAK = 3.75, REACH = 3.5;

/**
 * What happens on and over the water while the visitor crosses: koi leap over the bridge, lotus opens,
 * lamps glow. Returns { update({ z, dt }), splash(x, z, strength), halo(i, x, y, z, size) }.
 */
export const createShow = ({ mesh, many, lit, keep, uniforms, paintBoard, glow, shoreAt, haloCount, lowTier }) => {
    const place = new THREE.Object3D();
    const still = { mirror: false, shadow: false };
    const cloud = (geometry, material, options) => { const m = mesh(geometry, keep(material), 0, 0, 0, options); m.frustumCulled = false; return m; };

    const drops = lowTier ? 26 : 54, total = drops * SPLASHES;
    const spray = cloud(instanced(new THREE.PlaneGeometry(1, 1), {
        seed: [Array.from({ length: total * 4 }, (_, i) => rand(i, 91)), 4], slot: [Array.from({ length: total }, (_, i) => Math.floor(i / drops)), 1],
    }), createSprayMaterial(uniforms), still);
    spray.renderOrder = 2;

    const halos = many(new THREE.PlaneGeometry(1, 1), keep(createHaloMaterial(uniforms, glow)), haloCount, still);
    halos.renderOrder = 4;

    if (IS_NIGHT) {
        const spots = [];
        for (let i = 0; i < (lowTier ? 60 : 130); i++) {
            const x = (i % 2 ? 1 : -1) * (2.2 + rand(i, 101) ** 1.4 * 11), z = 32 + rand(i, 102) * 49;
            spots.push(x, Math.max(shoreAt(x, z), WATER_Y) + 0.5 + rand(i, 103) * 1.7, z, rand(i, 104));
        }
        cloud(instanced(new THREE.PlaneGeometry(1, 1), { place: [spots, 4] }), createFireflyMaterial(uniforms), still).renderOrder = 4;
    }

    // lotus flowers and their leaves, in the quiet water beside the bridge
    const flowers = [], seeds = [], pads = [];
    for (let i = 0; flowers.length / 4 < (lowTier ? 14 : 30) && i < 200; i++) {
        const side = i % 2 ? 1 : -1, z = 76 - ((i * 1.55) % 45) - rand(i, 81), x = side * (2.95 + rand(i, 82) * 2.1);
        if (shoreAt(x, z) > WATER_Y - 0.3) continue;
        flowers.push(x, 0, z, 0.36 + rand(i, 83) * 0.2);
        seeds.push(rand(i, 84));
        for (let k = 0; k < 4; k++) {
            const a = rand(i, 85) * 6.3 + k * 1.75, r = k ? 0.42 + rand(i + k * 9, 86) * 0.36 : 0.06;
            if (shoreAt(x + Math.cos(a) * r, z) < WATER_Y - 0.12) pads.push([x + Math.cos(a) * r, z + Math.sin(a) * r, 0.24 + rand(i + k * 7, 87) * 0.2, a * 3]);
        }
    }
    cloud(instanced(lotusGeometry(), { place: [flowers, 4], seed: [seeds, 1] }), createLotusMaterial(uniforms), { shadow: false });
    const padGeometry = new THREE.CircleGeometry(1, 28);
    padGeometry.rotateX(-Math.PI / 2);
    const leaves = many(padGeometry, lit({ map: keep(paintBoard(256, 256, padMap)), alphaTest: 0.5, roughness: 0.4, side: THREE.DoubleSide }, {
        vertex: 'transformed.y += 0.12 * pow(length(position.xz), 6.0) + sin(uTime * 0.9 + instanceMatrix[3].x * 5.0 + position.x * 2.0) * 0.03;',
    }), pads.length, { mirror: false, shadow: false });
    pads.forEach(([x, z, size, turn], i) => {
        place.position.set(x, WATER_Y + 0.02 + (i % 4) * 0.004, z);
        place.rotation.set(0, turn, 0);
        place.scale.setScalar(size);
        place.updateMatrix();
        leaves.setMatrixAt(i, place.matrix);
    });

    // koi: a big one and a smaller follower at each leap
    const fish = LEAPS.flatMap(([z, side], i) => [
        { z, side, delay: 0, size: 1.3, age: 0, flying: false },
        { z: z + (i % 2 ? 0.75 : -0.75), side, delay: 0.24, size: 0.92, age: 0, flying: false },
    ]);
    const koiShape = koiGeometry();
    koiShape.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(fish.map((_, i) => rand(i, 95))), 1));
    const koi = many(koiShape, keep(createKoiMaterial(uniforms)), fish.length, still);
    const armed = LEAPS.map(() => true);

    let next = 0;
    const splash = (x, z, strength) => { uniforms.uSplash.value[next].set(x, z, 0, strength); next = (next + 1) % SPLASHES; };
    const heading = new THREE.Vector3(), spin = new THREE.Quaternion(), nose = new THREE.Vector3(1, 0, 0), roll = new THREE.Quaternion();

    return {
        splash,
        halo: (i, x, y, z, size) => {
            place.position.set(x, y, z);
            place.rotation.set(0, 0, 0);
            place.scale.setScalar(Math.max(size, 0.0001));
            place.updateMatrix();
            halos.setMatrixAt(i, place.matrix);
            halos.instanceMatrix.needsUpdate = true;
        },
        update: ({ z, dt }) => {
            uniforms.uSplash.value.forEach((s) => { s.z += dt; if (s.z > 2.6) s.w = 0; });
            LEAPS.forEach(([at], i) => {
                const away = z - at;
                if (away > 13) armed[i] = true;
                if (armed[i] && away < 9.4 && away > 3.6) {
                    armed[i] = false;
                    fish.slice(i * 2, i * 2 + 2).forEach((one) => { if (!one.flying) Object.assign(one, { flying: true, age: -one.delay }); });
                }
            });
            fish.forEach((one, i) => {
                let size = 0.0001;
                if (one.flying) {
                    const before = one.age;
                    one.age += dt;
                    const t = one.age / FLIGHT, from = one.side * REACH;
                    if (before <= 0 && one.age > 0) splash(from, one.z, one.size * 0.75);
                    if (t >= 1) {
                        splash(-from, one.z, one.size * 0.95);
                        one.flying = false;
                    } else if (t > 0) {
                        size = one.size;
                        const vx = (-2 * from) / FLIGHT, vy = (4 * PEAK * (1 - 2 * t)) / FLIGHT;
                        place.position.set(from + vx * one.age, WATER_Y - 0.35 + 4 * PEAK * t * (1 - t), one.z);
                        heading.set(vx, vy, Math.sin(t * 5) * 0.8).normalize();
                        spin.setFromUnitVectors(nose, heading);
                        if (one.side > 0) spin.multiply(roll.setFromAxisAngle(nose, Math.PI));       // keep its back up when it leaps to the left
                        spin.multiply(roll.setFromAxisAngle(nose, Math.sin(t * Math.PI) * 0.5));
                    }
                }
                if (size > 0.01) place.quaternion.copy(spin); else place.position.set(0, WATER_Y - 3, one.z);
                place.scale.setScalar(size);
                place.updateMatrix();
                koi.setMatrixAt(i, place.matrix);
            });
            koi.instanceMatrix.needsUpdate = true;
            koi.visible = fish.some((one) => one.flying);
            spray.visible = uniforms.uSplash.value.some((s) => s.w > 0);
        },
    };
};
