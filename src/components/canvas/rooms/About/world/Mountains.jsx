import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { ABOUT_MOUNTAINS } from '../../../../../config/texturePreloadList';
import { LOOP, WATER, route, useFlight, wrap } from '../sky/flight';
import { seaUniforms, seenFrom } from '../sky/sea';
import { SKY_GLSL, sky } from '../sky/skyLight';

/* The mountains the route winds through. Relief, colours, shade, streams and trees come from
   scripts/bake-sky-mountains.py; sizes here must match it. */
const [WIDTH, DEPTH, START, COLUMNS, ROWS] = [300, 150, 172, 260, 200];
const COARSE = 2;
const SEEN = 285;                       // they step out of the haze this far away
const ARCH_AT = 262;

const across = (u) => Math.sign(u) * (Math.abs(u) * 0.34 + Math.abs(u) ** 2.4 * 0.66);
const terrain = (buffer) => {
    const heights = new Uint16Array(buffer);
    const position = new Float32Array(COLUMNS * ROWS * 3);
    const index = [];
    const rows = [];                       // where the triangles of every row begin
    const at = new THREE.Vector3();
    for (let j = 0, k = 0; j < ROWS; j++) {
        const s = START + (j / (ROWS - 1)) * DEPTH;
        route(s, at);
        rows.push(index.length);
        for (let i = 0; i < COLUMNS; i++, k++) {
            const u = (i / (COLUMNS - 1)) * 2 - 1;
            position.set([THREE.MathUtils.clamp(at.x * (1 - u * u) + (across(u) * WIDTH) / 2, -WIDTH / 2, WIDTH / 2), (heights[k] / 65535) * 120 - 60, -s], k * 3);
            if (!i || !j) continue;
            const [a, b, c] = [k - COLUMNS - 1, k - COLUMNS, k - 1];
            if (Math.max(position[a * 3 + 1], position[b * 3 + 1], position[c * 3 + 1], position[k * 3 + 1]) > WATER - 0.1) index.push(a, b, c, c, b, k);      // the ground of the sea is never seen
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    // a quarter of the triangles for the mirror and for the distance of the rocks behind the clouds
    const few = [], fewRows = [];
    for (let j = 0; j < ROWS; j++) {
        fewRows.push(few.length);
        if (j % COARSE || !j) continue;
        for (let i = COARSE; i < COLUMNS + COARSE - 1; i += COARSE) {
            const [right, left] = [Math.min(i, COLUMNS - 1), i - COARSE];
            const [a, b, c, d] = [(j - COARSE) * COLUMNS + left, (j - COARSE) * COLUMNS + right, j * COLUMNS + left, j * COLUMNS + right];
            if (Math.max(...[a, b, c, d].map((k) => position[k * 3 + 1])) > WATER - 1) few.push(a, b, c, c, b, d);
        }
    }
    const coarse = new THREE.BufferGeometry();
    coarse.setAttribute('position', geometry.attributes.position);
    coarse.setIndex(new THREE.BufferAttribute(new Uint32Array(few), 1));
    return { geometry, rows, coarse, fewRows };
};

/* Beyond the reach of the camera things are pulled closer without changing their place in the picture, and they are
   all put at the far end of the depth range: the clouds in front know the real distance (cloudVolume.measure). */
const shared = { uShift: { value: 0 }, uFrom: seenFrom };
const FAR_GLSL = /* glsl */`
    uniform mat4 uToFlight;
    uniform vec3 uFrom;
    uniform float uShift;
    vec4 place(vec3 local) {
        vec3 ray = local + vec3(0.0, 0.0, uShift) - uFrom;
        float d = length(ray);
        float held = d < 80.0 ? d : 80.0 + 40.0 * (1.0 - exp(-(d - 80.0) / 60.0));
        vec4 p = projectionMatrix * modelViewMatrix * vec4(uFrom + ray * (held / d) - vec3(0.0, 0.0, uShift), 1.0);
        p.z = p.w * (0.99905 + 0.0009 * d / (d + 250.0));
        return p;
    }`;
const HAZE_GLSL = /* glsl */`
    vec3 distant(vec3 c, vec3 at) {
        vec3 ray = at - uCam;
        float d = length(ray);
        c = haze(c, at, 0.62);
        // mist lies in the valleys
        c = mix(c, mix(u_horizon, u_lit, 0.35), smoothstep(-26.0, -46.0, at.y) * smoothstep(20.0, 130.0, d) * 0.34);
        vec3 dir = ray / d;
        return mix(c, skyGradient(vec3(dir.x, max(dir.y, 0.0), dir.z)), smoothstep(${(SEEN * 0.62).toFixed(1)}, ${(SEEN - 10).toFixed(1)}, d));
    }`;
const farMaterial = ({ head = '', vertex = '', fragmentHead = '', fragment, uniforms, ...rest }) => new THREE.ShaderMaterial({
    uniforms: { ...sky, ...shared, ...uniforms },
    vertexShader: /* glsl */`
        uniform float uTime;
        varying vec3 vAt, vN;
        varying vec2 vUv;
        ${FAR_GLSL}
        ${head}
        void main() {
            vec3 p = position;
            vN = vec3(0.0, 1.0, 0.0);
            vUv = vec2(0.0);
            ${vertex}
            vAt = p + vec3(0.0, 0.0, uShift);
            gl_Position = place(p);
        }`,
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        varying vec3 vAt, vN;
        varying vec2 vUv;
        ${HAZE_GLSL}
        ${fragmentHead}
        void main() {
            ${fragment}
            #include <colorspace_fragment>
        }`,
    ...rest,
});

// broken stone: the noise from three sides, so that nothing is stretched
const uRock = { value: null };
const STONE_GLSL = /* glsl */`
    uniform sampler2D uRock;
    vec4 stone(vec3 p, vec3 n) {            // height, then how it leans
        vec3 w = pow(abs(n), vec3(5.0));
        w /= w.x + w.y + w.z;
        vec3 x = texture2D(uRock, p.zy).rgb, y = texture2D(uRock, p.xz).rgb, z = texture2D(uRock, p.xy).rgb;
        vec3 lean = vec3(0.0, x.b - 0.5, x.g - 0.5) * w.x + vec3(y.g - 0.5, 0.0, y.b - 0.5) * w.y + vec3(z.g - 0.5, z.b - 0.5, 0.0) * w.z;
        return vec4(x.r * w.x + y.r * w.y + z.r * w.z, lean);
    }`;
const ground = farMaterial({
    side: THREE.DoubleSide,
    uniforms: { uColour: seaUniforms.uLand, uRelief: { value: null }, uRock },
    vertex: `vUv = vec2(p.x / ${WIDTH}.0 + 0.5, 1.0 - (-p.z - ${START}.0) / ${DEPTH}.0);`,
    fragmentHead: `uniform sampler2D uColour, uRelief; ${STONE_GLSL}`,
    fragment: /* glsl */`
        if (vAt.y < ${(WATER - 0.02).toFixed(2)}) discard;
        vec3 albedo = texture2D(uColour, vUv).rgb;
        albedo *= albedo * (0.35 + 0.65 * albedo) * 1.35;                        // painted in display colours
        vec3 relief = texture2D(uRelief, vUv).rgb;
        vec3 n = vec3(relief.r * 2.0 - 1.0, 0.0, relief.g * 2.0 - 1.0);
        n.y = sqrt(max(1.0 - dot(n, n), 0.02));
        float d = distance(vAt, uCam);
        float near = exp(-d * 0.022);
        if (near > 0.03) {
            float steep = smoothstep(0.94, 0.66, n.y);
            float close = near * smoothstep(60.0, 12.0, d);
            vec4 a = stone(vAt * vec3(0.045, 0.060, 0.045), n), b = stone(vAt * 0.17 + 0.3, n), e = stone(vAt * 0.62 + 0.7, n);
            // bare rock in layers, cracked; the picture from above has no detail on a cliff
            float layer = sin((vAt.y + a.r * 5.0 + vAt.x * 0.12) * 1.5) * 0.5 + 0.5;
            vec3 cliff = mix(vec3(0.125, 0.115, 0.12), vec3(0.37, 0.33, 0.295), a.r * 0.55 + b.r * 0.35 + layer * 0.22);
            float bare = steep * (1.0 - smoothstep(0.55, 0.85, albedo.g));
            albedo = mix(albedo, cliff, bare * near * 0.85);
            n = normalize(n - (a.yzw * 1.1 + b.yzw * 1.2) * near * (0.35 + 0.65 * steep) - e.yzw * close * 0.9);
            albedo *= mix(1.0, 0.50 + (a.r * 0.3 + b.r * 0.4 + e.r * 0.3) * 1.0, near);
        }
        float sun = max(dot(n, u_sunDir), 0.0) * mix(relief.b, 1.0, 0.12) * uDisc;
        float open = n.y * 0.5 + 0.5;
        vec3 light = u_sun * sun * 2.5 + mix(u_shade, u_mid, open) * (0.42 + 0.38 * open) + u_lit * 0.07;
        float white = smoothstep(0.62, 0.9, min(albedo.r, albedo.g));
        vec3 c = albedo * light + white * u_sun * sun * 0.10;
        c = min(c, 0.6) + 0.45 * (1.0 - exp(-max(c - 0.6, 0.0) / 0.45));
        gl_FragColor = vec4(distant(c, vAt), 1.0);`,
});

const tree = (tiers, boughs) => {
    const parts = [];
    tiers.forEach(([y, r, h], k) => {
        for (let i = 0; i < boughs; i++) {          // boughs hang down and end in points
            const a = ((i + k * 0.37) / boughs) * Math.PI * 2;
            const half = (0.69 * 2 * Math.PI) / boughs;
            const b = a + half;
            const long = r * (0.82 + ((i * 7 + k * 3) % 5) * 0.09);
            parts.push(Math.cos(a - half) * r * 0.45, y + 0.09, Math.sin(a - half) * r * 0.45, 0, y + h, 0, Math.cos(a) * long, y - 0.04, Math.sin(a) * long);
            parts.push(Math.cos(a) * long, y - 0.04, Math.sin(a) * long, 0, y + h, 0, Math.cos(b) * r * 0.45, y + 0.09, Math.sin(b) * r * 0.45);
        }
    });
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(parts, 3));
    return geometry;
};
const pine = tree([[0.06, 0.36, 0.34], [0.24, 0.31, 0.32], [0.42, 0.25, 0.30], [0.60, 0.18, 0.28], [0.78, 0.11, 0.30]], 7);
const smallPine = tree([[0.05, 0.38, 0.42], [0.36, 0.28, 0.36], [0.66, 0.17, 0.42]], 4);      // far away nobody can tell
const wood = farMaterial({
    side: THREE.DoubleSide,
    head: 'attribute vec3 aAt; attribute vec2 aKind; varying vec3 vTree;',
    vertex: /* glsl */`
        vN = normalize(vec3(p.x, 0.32, p.z));
        vTree = vec3(p.y, aKind);
        p = p * aKind.x * vec3(1.0, 1.35, 1.0);
        p.x += sin(uTime * 1.4 + aAt.x) * 0.03 * position.y;
        p += aAt;`,
    fragmentHead: 'varying vec3 vTree;',
    fragment: /* glsl */`
        vec3 c = mix(vec3(0.020, 0.062, 0.038), vec3(0.075, 0.150, 0.050), vTree.z) * (0.30 + 0.95 * smoothstep(0.05, 0.40, length(vN.xz) * 0.12 + fract(vTree.x * 5.4) * 0.12 + vTree.x * 0.3));
        c = mix(c, vec3(0.86, 0.90, 0.96), smoothstep(-16.0, -6.0, vAt.y) * smoothstep(0.2, 0.7, vTree.x) * 0.85);
        float sun = max(dot(normalize(vN), u_sunDir) * 0.7 + 0.3, 0.0) * uDisc;
        gl_FragColor = vec4(distant(c * (u_sun * sun * 2.0 + mix(u_shade, u_mid, 0.5) * 0.62), vAt), 1.0);`,
});
const GROVE = 10;                        // the wood is cut into strips, so that those behind the plane can be left out
const forest = (buffer, share) => {
    const packed = new Uint16Array(buffer);
    const count = Math.floor((packed.length / 3) * share);
    const strips = Array.from({ length: Math.ceil(DEPTH / GROVE) }, () => ({ at: [], kind: [] }));
    for (let i = 0; i < count; i++) {
        const [x, y, s] = [0, 1, 2].map((k) => packed[i * 3 + k] / 60 - 400);
        const strip = strips[THREE.MathUtils.clamp(Math.floor((s - START) / GROVE), 0, strips.length - 1)];
        strip.at.push(x, y - 0.15, -s);
        strip.kind.push(0.62 + ((i * 0.618) % 1) ** 2 * 0.85, (i * 0.387) % 1);
    }
    return strips.map(({ at, kind }) => {
        const places = new THREE.InstancedBufferAttribute(new Float32Array(at), 3);
        const kinds = new THREE.InstancedBufferAttribute(new Float32Array(kind), 2);
        const [full, small] = [pine, smallPine].map((shape) => {
            const geometry = shape.clone();
            geometry.setAttribute('aAt', places);
            geometry.setAttribute('aKind', kinds);
            geometry.instanceCount = at.length / 3;
            return geometry;
        });
        return { full, small };
    });
};

// White water follows the streams down to the sea
const falls = (streams) => {
    const position = [], uv = [], index = [];
    streams.forEach((line, n) => {
        let run = n * 7.3;
        line.forEach(([x, y, s], i) => {
            const [x2, y2, s2] = line[Math.min(i + 1, line.length - 1)];
            const [x1, y1, s1] = line[Math.max(i - 1, 0)];
            run += i ? Math.hypot(x - line[i - 1][0], y - line[i - 1][1], s - line[i - 1][2]) : 0;
            const flat = Math.hypot(x2 - x1, s2 - s1) || 1;
            const half = (0.14 + (i / line.length) * 0.42) * (0.75 + 0.5 * Math.abs(Math.sin(i * 1.7 + n)));
            const [ox, os] = [((s2 - s1) / flat) * half, (-(x2 - x1) / flat) * half];
            const lift = 0.32 + Math.min(0.5, Math.abs(y1 - y2) * 0.12);
            position.push(x - ox, y + lift, -(s - os), x + ox, y + lift, -(s + os));
            uv.push(0, run, 1, run);
            if (i) { const k = position.length / 3 - 4; index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
        });
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    return geometry;
};
const foam = farMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertex: 'vUv = uv;',
    fragment: /* glsl */`
        float a = texture2D(uNoise, vec2(vUv.x * 0.22, vUv.y * 0.05 - uTime * 0.16)).r;
        float b = texture2D(uNoise, vec2(vUv.x * 0.55 + 0.3, vUv.y * 0.13 - uTime * 0.36)).g;
        float water = smoothstep(0.28, 0.62, a * 0.6 + b * 0.5) * smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
        gl_FragColor = vec4(distant(mix(u_mid, u_lit, 0.55 + 0.4 * b) * (0.62 + 0.35 * b), vAt), water * 0.72);`,
});

// A gate of rock across the valley, wide enough for a plane
const lattice = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
const noise3 = (x, y, z) => {
    const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
    const { lerp } = THREE.MathUtils;
    const row = (b, c) => lerp(lattice(i, j + b, k + c), lattice(i + 1, j + b, k + c), u);
    return lerp(lerp(row(0, 0), row(1, 0), v), lerp(row(0, 1), row(1, 1), v), w) * 2 - 1;
};
const arch = (() => {
    const at = route(ARCH_AT);
    const [x, top, z] = [at.x, at.y + 13, at.z];
    const curve = new THREE.CatmullRomCurve3([[-27, -58], [-21, -46], [-16.5, -34], [-11.5, top - 4], [-3, top], [6, top - 0.5], [13.5, top - 6], [18, -37], [23, -47], [29, -58]]
        .map(([dx, y], i) => new THREE.Vector3(x + dx, y, z + Math.sin(i * 1.9) * 1.2)));
    const geometry = new THREE.TubeGeometry(curve, 190, 1, 52, false);
    const { position } = geometry.attributes;
    const p = new THREE.Vector3();
    const heart = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i);
        curve.getPointAt(Math.min(1, Math.floor(i / 53) / 190), heart);
        p.sub(heart);
        const foot = THREE.MathUtils.smoothstep(-heart.y, 26, 48);
        const [a, b, c] = [heart.x + p.x * 3, heart.y + p.y * 3, heart.z + p.z * 3];
        const broken = 1 - Math.abs(noise3(a * 0.16, b * 0.16, c * 0.16 + 9));                  // ridges between broken faces
        const layer = b * 0.30 + a * 0.05 + noise3(a * 0.1, b * 0.1, c * 0.1);
        const ledge = Math.abs((layer - Math.floor(layer)) * 2 - 1);
        const size = (2.1 + foot * 3.6) * (0.88 + broken * 0.55 + noise3(a * 0.42, b * 0.42, c * 0.42) * 0.17 + noise3(a * 1.1, b * 1.1, c * 1.1) * 0.07 + ledge * 0.16);
        p.multiply(heart.clone().set(size, size * (1 + 0.25 * foot), size * 1.45)).add(heart);
        position.setXYZ(i, p.x, p.y, p.z);
    }
    geometry.computeVertexNormals();
    return geometry;
})();
const archRock = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...sky, uShift: shared.uShift, uRock },
    vertexShader: 'uniform float uShift; varying vec3 vAt, vN; void main() { vN = normal; vAt = position + vec3(0.0, 0.0, uShift); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        varying vec3 vAt, vN;
        ${HAZE_GLSL}
        ${STONE_GLSL}
        void main() {
            if (vAt.y < ${(WATER - 0.02).toFixed(2)}) discard;
            vec3 n = normalize(vN);
            vec4 a = stone(vAt * vec3(0.05, 0.07, 0.05), n), b = stone(vAt * 0.18, n), e = stone(vAt * 0.6, n);
            n = normalize(n - a.yzw * 1.2 - b.yzw * 1.3 - e.yzw * 0.8);
            float band = sin((vAt.y + vAt.x * 0.1 + a.r * 4.0) * 1.7) * 0.5 + 0.5;
            vec3 c = mix(vec3(0.14, 0.12, 0.12), vec3(0.42, 0.37, 0.32), a.r * 0.5 + b.r * 0.4 + band * 0.18) * (0.55 + e.r * 0.65);
            c = mix(c, vec3(0.12, 0.20, 0.055) * (0.5 + b.r * 0.9), smoothstep(0.62, 0.86, vN.y + (a.r - 0.5) * 0.5));     // moss and grass on top
            float sun = max(dot(n, u_sunDir), 0.0) * uDisc;
            vec3 light = u_sun * sun * 1.9 + mix(u_shade, u_mid, n.y * 0.5 + 0.5) * 0.55 + u_mid * vec3(0.10, 0.22, 0.22) * max(-n.y, 0.0);
            gl_FragColor = vec4(distant(c * light, vAt), 1.0);
            #include <colorspace_fragment>
        }`,
});

const Mountains = ({ flight, share }) => {
    const [heights, trees] = useLoader(THREE.FileLoader, ABOUT_MOUNTAINS.shapes, (loader) => loader.setResponseType('arraybuffer'));
    const streams = useLoader(THREE.FileLoader, ABOUT_MOUNTAINS.streams, (loader) => loader.setResponseType('json'));
    const [colour, relief, waves, rock] = useLoader(THREE.TextureLoader, ABOUT_MOUNTAINS.pictures);
    useMemo(() => {
        [colour, relief, waves].forEach((texture) => { texture.anisotropy = 8; });
        rock.anisotropy = 2;                                  // looked up nine times per point
        [waves, rock].forEach((texture) => { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; });
        seaUniforms.uWaves.value = waves;
        uRock.value = rock;
        ground.uniforms.uRelief.value = relief;
        seaUniforms.uLand.value = colour;
    }, [colour, relief, waves, rock]);
    const land = useMemo(() => terrain(heights), [heights]);
    const pines = useMemo(() => forest(trees, share), [trees, share]);
    const water = useMemo(() => falls(streams), [streams]);

    const group = useRef();
    const solid = useRef([]);
    const groves = useRef();
    useEffect(() => {
        const { solids } = flight;
        const mine = solid.current.filter(Boolean);
        mine.forEach((mesh) => solids.add(mesh));
        return () => mine.forEach((mesh) => solids.delete(mesh));
    }, [flight]);

    useFlight(flight, useCallback((f) => {
        const ahead = wrap(START - f.pos + DEPTH + 60, LOOP) - DEPTH - 60;       // from the eye to where they begin
        const seen = ahead < SEEN;
        shared.uShift.value = -(f.pos + ahead - START);
        group.current.position.z = shared.uShift.value;
        group.current.visible = seen;
        group.current.updateMatrixWorld(true);
        solid.current[0].visible = seen;
        // what the plane has passed is not drawn any more
        const passed = -ahead - 14;
        const row = THREE.MathUtils.clamp(Math.floor((passed / DEPTH) * (ROWS - 1)), 0, ROWS - 1);
        land.geometry.setDrawRange(land.rows[row], Infinity);
        land.coarse.setDrawRange(land.fewRows[row], Infinity);
        groves.current.children.forEach((grove, i) => {
            grove.visible = (i + 1) * GROVE > passed;
            grove.geometry = i * GROVE + ahead < 58 ? pines[i].full : pines[i].small;
        });
        solid.current[1].visible = seen && ahead < 60;
        seaUniforms.uLandAt.value.set(-WIDTH / 2, START - shared.uShift.value, WIDTH, DEPTH);
    }, [land, pines]));

    return (
        <group ref={group}>
            <mesh ref={(node) => { solid.current[0] = node; }} geometry={land.geometry} userData={{ coarse: land.coarse }} material={ground} frustumCulled={false} renderOrder={-6} raycast={() => null} />
            <mesh ref={(node) => { solid.current[1] = node; }} geometry={arch} material={archRock} frustumCulled={false} raycast={() => null} />
            <group ref={groves}>
                {pines.map(({ full }, i) => <mesh key={i} geometry={full} material={wood} frustumCulled={false} renderOrder={-5} raycast={() => null} />)}
            </group>
            <mesh geometry={water} material={foam} frustumCulled={false} renderOrder={2} raycast={() => null} />
        </group>
    );
};

export default Mountains;
