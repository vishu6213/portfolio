import * as THREE from 'three';

/** Painting size. All scene coordinates are its pixels, y down. */
export const ART = { w: 1774, h: 887 };
/** The archway behind the doors. */
export const PORTAL = { x: 888, top: 302, bottom: 518, halfW: 71 };
/**
 * The two door leaves, hung `hinge` px either side of the archway's centre. `eye` and
 * `dist` are the painter's own camera, so a leaf swung to `open` lands exactly on the
 * open leaf in the painting.
 */
export const LEAF = { hinge: 147, w: 147, top: 262, bottom: 520, eye: 481, dist: 456, open: THREE.MathUtils.degToRad(70.4) };
const MOON = { x: 1184, y: 227, r: 217 };

/** Every stone lantern, pagoda window and hall light: [x, y, glow radius]. */
export const LAMPS = [
    [657, 722, 46], [1144, 722, 46],
    [575, 478, 30], [700, 478, 24], [661, 390, 24], [744, 626, 24],
    [1020, 594, 24], [1202, 475, 30], [1073, 478, 24], [1114, 388, 24],
    [1365, 408, 40], [1519, 357, 34], [1674, 302, 40],
];

const BASE = '/textures/moon-gate/';
export const GATE_TEXTURES = {
    art: `${BASE}art.webp`,
    mask: `${BASE}mask.png`,
    depth: `${BASE}depth.png`,
    bloom: `${BASE}bloom.webp`,
    left: `${BASE}door-left.webp`,
    right: `${BASE}door-right.webp`,
};

/** Image pixel -> position inside the scene group (origin at the painting's centre, y up). */
export const at = (px, py, z = 0) => [px - ART.w / 2, ART.h / 2 - py, z];

const num = (n) => n.toFixed(3);

const NOISE = /* glsl */`
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
    }
    float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 3.7) * 0.3 + noise(p * 4.3 + 9.1) * 0.15; }
`;

/**
 * The painting as a scene with depth. A depth map gives every pixel a distance, so the
 * camera can lean and push in and near things slide over far ones. On top of that water
 * falls, clouds roll, blossom sways, the far islands ride the air, lanterns flicker and
 * light pours out as the doors open. All colours in here are linear light.
 */
export const createGateMaterial = (maps) => new THREE.ShaderMaterial({
    uniforms: {
        art: { value: maps.art }, mask: { value: maps.mask }, depth: { value: maps.depth }, bloom: { value: maps.bloom },
        uTime: { value: 0 },
        uLean: { value: new THREE.Vector2() },                       // camera offset, px of travel for the nearest things
        uPush: { value: 0 },                                         // camera pushed in: near things grow more
        uOpen: { value: 0 },                                         // light through the doors, 0..1
        uClear: { value: 0 },                                        // archway gives way to the corridor, 0..1
        uFill: { value: 0 },                                         // 1 when the screen is taller than the painting
        uRect: { value: new THREE.Vector4(0, 0, ART.w, ART.h) },     // this plane: centre x/y, width, height
        uLamp: { value: LAMPS.map(([x, y, r]) => new THREE.Vector4(x, y, r, 1)) },
    },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: /* glsl */`
        uniform sampler2D art, mask, depth, bloom;
        uniform float uTime, uPush, uOpen, uClear, uFill;
        uniform vec2 uLean;
        uniform vec4 uRect;
        uniform vec4 uLamp[${LAMPS.length}];
        varying vec2 vUv;
        ${NOISE}

        const vec2 SIZE = vec2(${num(ART.w)}, ${num(ART.h)});
        const vec2 GATE = vec2(${num(PORTAL.x)}, 408.0);
        const float FOCUS = 0.17;                                    // the gate's own depth: it stays put
        vec2 gx, gy;                                                 // screen gradients, steady across depth edges

        vec2 toUv(vec2 p) { return clamp(vec2(p.x / SIZE.x, 1.0 - p.y / SIZE.y), 0.001, 0.999); }
        vec3 paint(vec2 p) { return textureGrad(art, toUv(p), gx, gy).rgb; }
        // the nearest things are pulled back a little, or they would tear away from what is behind them
        float depthAt(vec2 p) { float d = textureLod(depth, toUv(p), 0.0).r; d *= d; return d / (1.0 + 0.9 * d); }
        float isle(vec2 p, vec2 c, vec2 r) { return 1.0 - smoothstep(0.7, 1.25, length((p - c) / r)); }

        // where a thing at depth d, seen at p, sits in the painting
        vec2 behind(vec2 p, float d) {
            float e = d - FOCUS;
            return (p - uLean * e + GATE * uPush * e) / (1.0 + uPush * e);
        }

        void main() {
            float t = uTime;
            vec2 local = uRect.xy + (vUv - 0.5) * uRect.zw;
            vec2 p = vec2(local.x + SIZE.x * 0.5, SIZE.y * 0.5 - local.y);
            gx = dFdx(p) / SIZE; gy = dFdy(p) / SIZE;

            // look along the ray, near to far, for the first thing it meets
            float d = 0.54, last = 0.54;
            for (int i = 0; i < 12; i++) {
                if (depthAt(behind(p, d)) >= d) break;
                last = d;
                d -= 0.045;
            }
            d = max(d, 0.0);
            for (int i = 0; i < 4; i++) {
                float mid = (d + last) * 0.5;
                if (depthAt(behind(p, mid)) >= mid) d = mid; else last = mid;
            }
            p = behind(p, d);
            vec3 m = texture2D(mask, toUv(p)).rgb;

            // the far islands float, blossom sways in gusts
            vec2 q = p;
            q.y += isle(p, vec2(148.0, 442.0), vec2(130.0, 135.0)) * sin(t * 0.5) * 6.0;
            q.y += isle(p, vec2(1590.0, 385.0), vec2(200.0, 145.0)) * sin(t * 0.43 + 2.0) * 6.0;
            float gust = 0.55 + 0.6 * noise(vec2(p.x / 420.0 - t * 0.55, t * 0.2));
            q += vec2(sin(t * 1.25 + p.y * 0.031 + p.x * 0.012), cos(t * 1.05 + p.x * 0.024)) * m.b * 4.2 * gust;

            vec3 col = paint(q);

            // clouds really travel: two drifting copies hand over to each other before they stretch
            if (m.g > 0.01) {
                vec2 way = vec2(-1.0, -0.22 + 0.5 * (noise(p / 120.0) - 0.5)) * mix(30.0, 58.0, smoothstep(430.0, 860.0, p.y));
                float a = fract(t * 0.07 + noise(p / 260.0) * 0.4), b = fract(a + 0.5);
                vec3 roll = mix(paint(q - way * (a - 0.5) * m.g), paint(q - way * (b - 0.5) * m.g), abs(2.0 * a - 1.0));
                col = mix(col, roll, smoothstep(0.0, 0.35, m.g));
            }

            // water: the fall slides down in lanes, faster the further it drops
            if (m.r > 0.01) {
                float lane = noise(vec2(p.x * 0.23, 3.0));
                float a = fract(t * 1.25 + lane), b = fract(a + 0.5);
                vec3 flow = mix(paint(q - vec2(0.0, (a - 0.5) * 52.0)), paint(q - vec2(0.0, (b - 0.5) * 52.0)), abs(2.0 * a - 1.0));
                float fine = noise(vec2(p.x * 0.62, p.y * 0.022 - t * 6.0)) * noise(vec2(p.x * 1.3, p.y * 0.06 - t * 11.0 + lane * 9.0));
                col = mix(col, flow * 0.94 + vec3(0.6, 0.7, 0.92) * smoothstep(0.2, 0.66, fine) * 0.42, m.r);
            }

            float lum = dot(col, vec3(0.299, 0.587, 0.114));
            float warm = smoothstep(0.04, 0.3, col.r - col.b);
            col += texture2D(bloom, toUv(q)).rgb * (0.34 + 0.05 * sin(t * 0.7)) * (1.0 - 0.85 * smoothstep(0.08, 0.55, lum));

            // while the doors are shut, no light falls down the steps
            float lane = smoothstep(502.0, 520.0, p.y)
                       * smoothstep(40.0, -30.0, abs(p.x - GATE.x) - mix(178.0, 100.0, smoothstep(520.0, 590.0, p.y)));
            vec3 unlit = mix(vec3(lum), col, 0.35) / (1.0 + 2.2 * lum) * vec3(0.4, 0.37, 0.52);
            col = mix(col, unlit, lane * max(warm, smoothstep(0.1, 0.5, lum) * 0.8) * (1.0 - uOpen));

            // lanterns: each flickers on its own; a doused one goes cold
            for (int i = 0; i < ${LAMPS.length}; i++) {
                vec4 l = uLamp[i];
                vec2 v = (p - l.xy) / l.z;
                float dd = dot(v, v);
                if (dd > 14.0) continue;
                float flick = noise(vec2(t * 6.0, float(i) * 7.7)) * 0.6 + noise(vec2(t * 1.9, float(i) * 3.1)) * 0.4;
                float glass = smoothstep(1.3, 0.25, dd) * max(warm, smoothstep(0.45, 0.75, lum));
                col = mix(col, vec3(lum) * vec3(0.17, 0.18, 0.32), glass * (1.0 - min(l.w, 1.0)));
                col += vec3(1.0, 0.47, 0.13) * (exp(-dd * 0.5) * 0.13 + exp(-dd * 2.2) * 0.12) * l.w * (0.35 + 0.95 * flick);
            }

            // open sky: the moon's halo and a few twinkling stars
            float sky = smoothstep(0.03, 0.008, d) * (1.0 - smoothstep(0.03, 0.09, lum));
            float md = length(p - vec2(${num(MOON.x)}, ${num(MOON.y)})) - ${num(MOON.r)};
            if (md > 0.0) col += vec3(1.0, 0.66, 0.72) * exp(-md / 70.0) * (0.055 + 0.015 * sin(t * 0.6)) * smoothstep(0.03, 0.008, d);
            if (sky > 0.0 && md > 14.0 && p.y < 330.0) {
                vec2 cell = floor(p / 21.0);
                float seed = hash(cell);
                vec2 c = (cell + 0.15 + 0.7 * vec2(hash(cell + 1.3), hash(cell + 4.1))) * 21.0 - p;
                float tw = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(t * (0.8 + seed * 2.0) + seed * 80.0), 3.0);
                col += vec3(0.8, 0.88, 1.0) * step(0.8, seed) * exp(-dot(c, c) / (0.35 + 0.8 * hash(cell + 7.7))) * tw * sky * 0.8;
            }

            // mist sinks between near and far, spray hangs where the water vanishes
            float deep = smoothstep(500.0, 840.0, p.y) * smoothstep(0.31, 0.09, d);
            float fog = smoothstep(0.42, 0.84, fbm(vec2(p.x / 250.0 + t * 0.075, p.y / 95.0 + t * 0.02)));
            col = mix(col, vec3(0.2, 0.19, 0.32), fog * deep * 0.42);
            vec2 s0 = (p - vec2(394.0, 796.0)) / vec2(110.0, 66.0);
            vec2 s1 = (p - vec2(1350.0, 772.0)) / vec2(150.0, 74.0);
            float spray = (exp(-dot(s0, s0)) + exp(-dot(s1, s1))) * smoothstep(0.36, 0.28, d);
            col = mix(col, vec3(0.42, 0.45, 0.62), spray * (0.25 + 0.75 * smoothstep(0.3, 0.8, fbm(vec2(p.x / 46.0, p.y / 34.0 + t * 0.55)))) * 0.5);

            // the doors let the light out: glow, long shafts and a glint running over wet stone
            if (uOpen > 0.001) {
                vec2 v = p - vec2(GATE.x, 415.0);
                float r = length(v / vec2(1.0, 1.35));
                vec2 dir = v / max(length(v), 1.0);
                float shafts = noise(dir * 5.0 + t * 0.12) * noise(dir * 13.0 - t * 0.2);
                col += vec3(1.0, 0.6, 0.26) * uOpen * (exp(-r / 80.0) * 0.32 + shafts * exp(-r / 250.0) * 0.85 * smoothstep(40.0, 120.0, r));
                float glint = smoothstep(0.55, 0.9, noise(vec2(p.x * 0.09, p.y * 0.3 + t * 1.3)));
                col += col * lane * glint * smoothstep(560.0, 620.0, p.y) * uOpen * 0.6;
            }

            // a tall screen sees past the painting: night above, mist below
            if (uFill > 0.0) {
                float above = smoothstep(130.0, -20.0, p.y), below = smoothstep(SIZE.y - 110.0, SIZE.y + 6.0, p.y);
                if (above > 0.0) {
                    vec3 high = mix(vec3(0.013, 0.014, 0.034), vec3(0.003, 0.004, 0.014), smoothstep(20.0, -520.0, p.y));
                    high = mix(high, vec3(0.055, 0.04, 0.085), smoothstep(0.45, 0.85, fbm(vec2(p.x / 210.0 + t * 0.04, p.y / 80.0))) * smoothstep(-460.0, -20.0, p.y));
                    vec2 cell = floor(p / 19.0);
                    vec2 c = (cell + 0.15 + 0.7 * vec2(hash(cell + 1.3), hash(cell + 4.1))) * 19.0 - p;
                    high += vec3(0.8, 0.88, 1.0) * step(0.72, hash(cell)) * exp(-dot(c, c) / (0.5 + 1.6 * hash(cell + 7.7))) * (0.3 + 0.3 * sin(t * 1.4 + hash(cell + 2.0) * 40.0));
                    col = mix(col, high, above);
                }
                if (below > 0.0) {
                    float roll = fbm(vec2(p.x / 190.0 + t * 0.06, p.y / 105.0));
                    vec3 sea = mix(vec3(0.014, 0.013, 0.034), vec3(0.1, 0.09, 0.17), smoothstep(0.35, 0.8, roll));
                    col = mix(col, mix(sea, vec3(0.004, 0.004, 0.012), smoothstep(SIZE.y + 60.0, SIZE.y + 420.0, p.y)), below);
                }
            }

            // lens: the frame darkens toward its corners
            vec2 lens = (vUv - 0.5) * 1.9;
            col *= 1.0 - 0.5 * smoothstep(0.45, 1.5, dot(lens, lens));

            // the archway whitens out, then clears so the corridor beyond shows through
            vec2 hole = local * vec2(1.0, -1.0) + SIZE * 0.5 - vec2(GATE.x, 0.0);
            float inside = step(abs(hole.x), ${num(PORTAL.halfW)}) * step(hole.y, ${num(PORTAL.bottom)})
                         * step(${num(PORTAL.top)} + pow(abs(hole.x) / ${num(PORTAL.halfW)}, 2.0) * 34.0, hole.y);
            col = mix(col, vec3(1.0, 0.86, 0.68), inside * smoothstep(0.0, 0.5, uClear) * 0.9);
            float alpha = 1.0 - inside * smoothstep(0.4, 1.0, uClear);
            if (alpha < 0.01) discard;

            gl_FragColor = vec4(col, alpha);
            #include <colorspace_fragment>
        }
    `,
    transparent: true,
    depthWrite: true,
});

/** One door leaf. side -1 left, 1 right; uAngle swings it inward from closed (0). */
export const createLeafMaterial = (map, side) => new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uAngle: { value: 0 }, uTime: { value: 0 }, uHover: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */`
        uniform float uAngle;
        varying vec3 vMap;                                           // uv * s, s: keeps the picture straight in perspective
        varying float vEdge;
        void main() {
            float u = ${side < 0 ? 'uv.x' : '(1.0 - uv.x)'} * ${num(LEAF.w)};
            float s = ${num(LEAF.dist)} / (${num(LEAF.dist)} + u * sin(uAngle));
            float y = mix(${num(LEAF.bottom)}, ${num(LEAF.top)}, uv.y);
            vec2 px = vec2(${num(PORTAL.x)} + ${num(side)} * (${num(LEAF.hinge)} - u * cos(uAngle)) * s,
                           ${num(LEAF.eye)} + (y - ${num(LEAF.eye)}) * s);
            vMap = vec3(uv * s, s);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(px.x - ${num(ART.w / 2)}, ${num(ART.h / 2)} - px.y, 0.6, 1.0);
        }
    `,
    fragmentShader: /* glsl */`
        uniform sampler2D map;
        uniform float uAngle, uTime, uHover, uFade;
        varying vec3 vMap;
        ${NOISE}
        void main() {
            vec2 uv = vMap.xy / vMap.z;
            float edge = (${side < 0 ? '1.0 - uv.x' : 'uv.x'}) * ${num(LEAF.w)};   // px from where the leaves meet
            float floorY = uv.y * ${num(LEAF.bottom - LEAF.top)};
            float ajar = uAngle / ${num(LEAF.open)};
            vec3 col = texture2D(map, uv).rgb;

            // dark outside, lanterns to either side, brighter once the light within reaches it
            float side = 0.5 + 0.35 * smoothstep(20.0, ${num(LEAF.w)}, edge) + 0.2 * smoothstep(120.0, 0.0, floorY);
            side *= 0.94 + 0.06 * noise(vec2(uTime * 3.0, 1.0));
            col *= mix(vec3(0.86, 0.78, 0.8) * side, vec3(1.5, 1.3, 1.1), smoothstep(0.05, 1.0, ajar));
            col *= 1.0 - 0.45 * smoothstep(225.0, ${num(LEAF.bottom - LEAF.top)}, floorY) * (1.0 - ajar);   // lintel's shadow

            // light finds the seam and the gap under the doors
            float breath = 0.75 + 0.25 * sin(uTime * 1.3) + uHover * 1.2 + ajar * 3.0;
            col += vec3(1.0, 0.56, 0.2) * breath * (exp(-edge / 1.0) * 0.6 + exp(-edge / 9.0) * 0.1);
            col += vec3(1.0, 0.5, 0.17) * breath * (exp(-floorY / 1.6) * 0.45 + exp(-floorY / 12.0) * 0.07);

            gl_FragColor = vec4(col, uFade);
            #include <colorspace_fragment>
        }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
});

const canvasTexture = (size, draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    draw(canvas.getContext('2d'));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
};

/** One sakura petal, veined and notched; `blur` in px puts it out of focus. */
export const createPetalTexture = (blur = 0) => canvasTexture(128, (g) => {
    if (blur) g.filter = `blur(${blur}px)`;
    const fill = g.createRadialGradient(40, 96, 4, 62, 64, 62);
    fill.addColorStop(0, '#d0527f');
    fill.addColorStop(0.45, '#f0a3bf');
    fill.addColorStop(1, '#fbdbe6');
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(34, 106);
    g.bezierCurveTo(8, 70, 34, 24, 78, 20);
    g.lineTo(80, 34);
    g.lineTo(96, 28);
    g.bezierCurveTo(116, 64, 80, 112, 34, 106);
    g.fill();
    g.strokeStyle = 'rgba(190,70,115,.28)';
    g.lineWidth = 1.5;
    for (const [x, y] of [[60, 34], [84, 40], [98, 56]]) {
        g.beginPath(); g.moveTo(38, 102); g.quadraticCurveTo(58, 74, x, y); g.stroke();
    }
});

/** A round soft spark, for embers around the lanterns. */
export const createEmberTexture = () => canvasTexture(64, (g) => {
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, 'rgba(255,240,200,1)');
    fill.addColorStop(0.18, 'rgba(255,190,90,.8)');
    fill.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
});

/** A crane far away: one stroke for the wings. */
export const createBirdTexture = () => canvasTexture(64, (g) => {
    g.fillStyle = '#1a1326';
    g.beginPath();
    g.moveTo(2, 24); g.quadraticCurveTo(20, 18, 32, 34); g.quadraticCurveTo(44, 18, 62, 24);
    g.quadraticCurveTo(44, 26, 33, 42); g.quadraticCurveTo(20, 26, 2, 24);
    g.fill();
});
