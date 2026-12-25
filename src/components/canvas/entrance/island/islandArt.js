import * as THREE from 'three';

/** Painting size of the island art. All scene coordinates are its pixels, y down. */
export const ART = { w: 1672, h: 941 };
export const DOOR = { left: 675, right: 994, split: 836, top: 314, bottom: 686 };
/** Loose boulders cut out of the painting so each can float by itself: [x0, y0, x1, y1]. */
export const ROCKS = [[77, 814, 103, 853], [142, 831, 216, 925], [217, 878, 240, 914], [1426, 865, 1452, 904], [1456, 821, 1507, 889]];
export const SKY = { w: 2400, h: 941, horizon: 480 };

const BASE = '/textures/sky-island/';
const NAMES = [
    'island-day', 'island-night', 'sky-day', 'sky-night', 'bank-day', 'bank-night',
    'blades', 'cat-shadow',
    'moon', 'medal-moon', 'medal-sun',
    ...ROCKS.flatMap((_, i) => [`rock${i}-day`, `rock${i}-night`]),
];
/** name -> url, for useTexture */
export const ISLAND_TEXTURES = Object.fromEntries(NAMES.map((name) => [name, `${BASE}${name}.webp`]));

/** Image pixel -> position inside the scene group (origin at the painting's centre, y up). */
export const at = (px, py, z = 0) => [px - ART.w / 2, ART.h / 2 - py, z];

// Colours come straight from the art: no tone mapping, no fog
const material = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader,
    transparent: true,
    depthWrite: false,
    ...extra,
});

const NOISE = /* glsl */`
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
    }
`;

/**
 * The sky behind the island: it streams past so the island seems to fly, its
 * clouds churn, the low sun throws rays and the stars twinkle. It covers the
 * whole screen (and writes depth) except for the doorway, so nothing of the
 * corridor behind shows until the doors open.
 */
export const createSkyMaterial = (day, night) => material(
    {
        day: { value: day }, night: { value: night },
        uNight: { value: 0 }, uTime: { value: 0 }, uShift: { value: 0 },
        uRect: { value: new THREE.Vector4(0, 0, ART.w, ART.h) },     // this plane: centre x/y, width, height
        uMap: { value: new THREE.Vector3(0.9, ART.w / 2, 500) },     // sky px per painting px, and the anchor
        uHole: { value: new THREE.Vector4() },                       // doorway, painting px
    },
    /* glsl */`
        uniform sampler2D day, night;
        uniform float uNight, uTime, uShift;
        uniform vec4 uRect, uHole;
        uniform vec3 uMap;
        varying vec2 vUv;
        ${NOISE}
        void main() {
            vec2 local = uRect.xy + (vUv - 0.5) * uRect.zw;
            vec2 px = vec2(local.x + ${ART.w / 2}.0, ${ART.h / 2} - local.y);
            if (px.x > uHole.x && px.x < uHole.z && px.y > uHole.y && px.y < uHole.w) discard;

            vec2 sky = vec2((px.x - uMap.y) * uMap.x + ${SKY.w / 2}.0, (px.y - uMap.z) * uMap.x + ${SKY.horizon}.0);
            vec2 q = sky / 120.0 + vec2(uTime * 0.05, 0.0);
            vec2 churn = vec2(noise(q), noise(q * 1.4 + 7.3 + vec2(0.0, uTime * 0.07))) - 0.5;
            // streams right to left; the near cloud sea a little faster than the sky
            float near = smoothstep(${SKY.horizon}.0, ${SKY.h}.0, sky.y);
            sky.x += uTime * 11.0 + uShift * 10.0 + near * sin(uTime * 0.12) * 40.0;
            sky += churn * vec2(10.0, 5.0);

            vec2 uv = vec2(sky.x / ${SKY.w}.0, 1.0 - clamp(sky.y / ${SKY.h}.0, 0.002, 0.998));
            vec4 color = mix(texture2D(day, uv), texture2D(night, uv), uNight);
            float bright = dot(color.rgb, vec3(0.299, 0.587, 0.114));

            color.rgb *= 1.0 + uNight * (1.0 - step(${SKY.horizon - 130}.0, sky.y)) * smoothstep(0.1, 0.5, bright)
                * sin(uTime * 2.4 + noise(sky / 6.0) * 40.0) * 0.6;

            vec2 from = px - vec2(40.0, 455.0);
            float angle = atan(from.y, from.x);
            float rays = smoothstep(0.45, 0.95, noise(vec2(angle * 11.0 + uTime * 0.12, uTime * 0.05)) * 0.65
                + noise(vec2(angle * 27.0 - uTime * 0.19, 3.0)) * 0.45);
            color.rgb += vec3(1.0, 0.62, 0.3) * (rays * 0.14 + 0.1) * exp(-length(from) / 520.0) * (1.0 - uNight);

            color.rgb *= 1.0 - 0.38 * smoothstep(0.3, 0.76, length(vUv - 0.5));

            // depth: moonlit haze along the horizon, the cloud sea below sinking into shadow
            float line = exp(-pow((sky.y - ${SKY.horizon + 10}.0) / 75.0, 2.0));
            color.rgb += mix(vec3(0.07, 0.025, 0.05), vec3(0.025, 0.075, 0.17), uNight) * line;
            color.rgb *= 1.0 - smoothstep(${SKY.horizon + 80}.0, ${SKY.h}.0, sky.y) * mix(0.28, 0.45, uNight);
            gl_FragColor = vec4(color.rgb, 1.0);
            #include <colorspace_fragment>
        }
    `,
    { depthWrite: true },
);

/**
 * The floating island, crossfading between day and night. Leaves and grass sway,
 * the glass above the door glints, lantern panes can be switched off, and the
 * doorway is cut out so the real doors (and camera) can pass through.
 */
export const createPlateMaterial = (day, night) => material(
    {
        day: { value: day }, night: { value: night },
        uNight: { value: 0 }, uTime: { value: 0 }, uMotion: { value: 1 }, uLamp: { value: new THREE.Vector2(1, 1) },
    },
    /* glsl */`
        uniform sampler2D day, night;
        uniform float uNight, uTime, uMotion;
        uniform vec2 uLamp;
        varying vec2 vUv;
        ${NOISE}

        float edge(vec2 p, vec2 a, vec2 b) {
            vec2 d = b - a;
            return (d.x * (p.y - a.y) - d.y * (p.x - a.x)) / length(d);
        }
        float pane(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d, vec2 e, vec2 f, vec2 g, vec2 h) {
            float m = min(min(edge(p, a, b), edge(p, b, c)), min(edge(p, c, d), edge(p, d, e)));
            return min(m, min(min(edge(p, e, f), edge(p, f, g)), min(edge(p, g, h), edge(p, h, a))));
        }

        void main() {
            vec2 px = vec2(vUv.x, 1.0 - vUv.y) * vec2(${ART.w}.0, ${ART.h}.0);
            if (px.x > ${DOOR.left}.0 && px.x < ${DOOR.right}.0 && px.y > ${DOOR.top}.0 && px.y < ${DOOR.bottom}.0) discard;
            float t = uTime * uMotion;

            // leaves and grass sway in gusts, picked out by their green
            vec4 leaf = texture2D(day, vUv);
            float green = smoothstep(0.015, 0.12, min(leaf.g - leaf.b, leaf.g - leaf.r * 0.82));
            float gust = 0.6 + 0.4 * sin(t * 0.9 + px.x * 0.006);
            vec2 warp = vec2(sin(t * 2.4 + px.y * 0.07 + px.x * 0.035), 0.4 * cos(t * 1.9 + px.x * 0.06)) * 3.0 * gust * green;

            vec2 uv = vUv + warp * uMotion / vec2(${ART.w}.0, -${ART.h}.0);
            vec4 color = mix(texture2D(day, uv), texture2D(night, uv), uNight);
            if (color.a < 0.01) discard;
            float bright = dot(color.rgb, vec3(0.299, 0.587, 0.114));

            // a glint travelling across the stained glass over the door
            vec2 glass = (px - vec2(835.0, 300.0)) / vec2(132.0, 92.0);
            float arch = (1.0 - smoothstep(0.85, 1.0, length(glass))) * step(px.y, 296.0);
            float band = pow(max(0.0, sin((px.x * 0.9 + px.y) * 0.022 - t * 1.4)), 14.0);
            color.rgb += color.rgb * arch * (band * 0.55 + 0.06 * sin(t * 1.8) + uNight * 0.08);

            float left = pane(px, vec2(266., 167.), vec2(282., 159.), vec2(320., 159.), vec2(338., 168.),
                vec2(327., 217.), vec2(313., 213.), vec2(289., 213.), vec2(277., 217.));
            float right = pane(px, vec2(424., 181.), vec2(442., 172.), vec2(476., 172.), vec2(490., 183.),
                vec2(479., 228.), vec2(468., 224.), vec2(447., 224.), vec2(436., 228.));
            float inside = smoothstep(-0.5, 1.0, max(left, right));
            float level = left > right ? uLamp.x : uLamp.y;

            float lit = inside * smoothstep(0.08, 0.3, bright);
            // unlit glass: the painted panes and bulb stay visible, just cool and dim
            vec3 cold = color.rgb * color.rgb * mix(vec3(0.2, 0.24, 0.34), vec3(0.06, 0.08, 0.15), uNight)
                + vec3(0.02, 0.03, 0.055) + 0.04 * smoothstep(0.7, 1.0, sin((px.x + px.y) * 0.13));
            color.rgb = mix(color.rgb, cold, lit * (1.0 - clamp(level, 0.0, 1.0)));

            // take the painted halo down around a switched-off lantern
            float off = (1.0 - clamp(uLamp.x, 0.0, 1.0)) * exp(-dot(px - vec2(302., 190.), px - vec2(302., 190.)) / 5200.0)
                      + (1.0 - clamp(uLamp.y, 0.0, 1.0)) * exp(-dot(px - vec2(458., 200.), px - vec2(458., 200.)) / 5200.0);
            color.rgb *= 1.0 - off * 0.3 * (1.0 - inside);

            gl_FragColor = color;
            #include <colorspace_fragment>
        }
    `,
);

/** One door leaf, cut from the same painting so it matches perfectly. */
export const createDoorMaterial = (day, night, x0, x1) => material(
    { day: { value: day }, night: { value: night }, uNight: { value: 0 } },
    /* glsl */`
        uniform sampler2D day, night;
        uniform float uNight;
        varying vec2 vUv;
        void main() {
            vec2 uv = vec2(
                mix(${x0}.0, ${x1}.0, vUv.x) / ${ART.w}.0,
                1.0 - mix(${DOOR.bottom}.0, ${DOOR.top}.0, vUv.y) / ${ART.h}.0);
            gl_FragColor = vec4(mix(texture2D(day, uv), texture2D(night, uv), uNight).rgb, 1.0);
            if (!gl_FrontFacing) gl_FragColor.rgb *= 0.45;
            #include <colorspace_fragment>
        }
    `,
    { side: THREE.DoubleSide, transparent: false, depthWrite: true },
);

const canvasTexture = (w, h, draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
};

const radial = (stops) => (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    stops.forEach(([at_, color]) => r.addColorStop(at_, color));
    g.fillStyle = r;
    g.fillRect(0, 0, w, w);
};

const label = (text) => (g, w, h) => {
    g.font = '600 30px "Cormorant Garamond", Georgia, serif';
    g.letterSpacing = '12px';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,10,.95)';
    g.shadowBlur = 10;
    g.fillStyle = '#f3e6c8';
    for (let pass = 0; pass < 3; pass++) g.fillText(text, w / 2 + 6, h / 2);
};

export const createSprites = () => ({
    glow: canvasTexture(128, 128, radial([[0, 'rgba(255,190,90,1)'], [0.4, 'rgba(255,150,50,.45)'], [1, 'rgba(255,130,30,0)']])),
    warm: canvasTexture(128, 128, radial([[0, 'rgba(255,240,200,1)'], [0.7, 'rgba(255,190,100,1)'], [1, 'rgba(210,120,60,1)']])),
    sun: canvasTexture(256, 256, radial([[0, '#fffdf0'], [0.2, '#fff0b0'], [0.3, 'rgba(255,205,110,.6)'], [1, 'rgba(255,160,80,0)']])),
    star: canvasTexture(64, 64, (g) => {
        radial([[0, 'rgba(255,255,255,.85)'], [0.22, 'rgba(190,210,255,.25)'], [1, 'rgba(150,170,255,0)']])(g, 64);
        g.fillStyle = '#fff';
        g.beginPath();
        g.moveTo(32, 2);
        [[35, 29], [62, 32], [35, 35], [32, 62], [29, 35], [2, 32], [29, 29]].forEach(([x, y]) => g.lineTo(x, y));
        g.fill();
    }),
    petal: canvasTexture(64, 64, (g) => {
        const l = g.createLinearGradient(8, 20, 56, 44);
        l.addColorStop(0, '#fff0f6'); l.addColorStop(1, '#ff9fc0');
        g.fillStyle = l;
        g.beginPath(); g.moveTo(6, 32); g.quadraticCurveTo(28, 6, 58, 30); g.quadraticCurveTo(34, 52, 6, 32); g.fill();
    }),
    // a far-off bird: two swept wings
    bird: canvasTexture(64, 32, (g) => {
        g.fillStyle = '#4a3560';
        g.beginPath();
        g.moveTo(2, 8); g.quadraticCurveTo(20, 6, 32, 20); g.quadraticCurveTo(44, 6, 62, 8);
        g.quadraticCurveTo(46, 13, 32, 27); g.quadraticCurveTo(18, 13, 2, 8);
        g.fill();
    }),
    // a curling line of wind
    wind: canvasTexture(512, 64, (g) => {
        const l = g.createLinearGradient(0, 0, 512, 0);
        l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.4, 'rgba(255,255,255,.9)'); l.addColorStop(1, 'rgba(255,255,255,0)');
        g.strokeStyle = l; g.lineWidth = 2.5; g.lineCap = 'round';
        g.beginPath(); g.moveTo(0, 42); g.bezierCurveTo(130, 20, 250, 58, 380, 34);
        g.bezierCurveTo(440, 22, 440, 8, 415, 10); g.bezierCurveTo(395, 14, 405, 34, 430, 30); g.stroke();
    }),
    streak: canvasTexture(256, 8, (g) => {
        const l = g.createLinearGradient(0, 0, 256, 0);
        l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(1, '#fff');
        g.fillStyle = l; g.fillRect(0, 2, 256, 4);
    }),
    toNight: canvasTexture(256, 64, label('NIGHT')),
    toDay: canvasTexture(256, 64, label('DUSK')),
    // a comet with a long split tail, head at the right
    comet: canvasTexture(1024, 256, (g) => {
        g.globalCompositeOperation = 'lighter';
        const tail = (colour, end, bend, width) => {
            const l = g.createLinearGradient(0, 0, 940, 0);
            l.addColorStop(0, `rgba(${colour},0)`);
            l.addColorStop(0.65, `rgba(${colour},.35)`);
            l.addColorStop(1, `rgba(${colour},1)`);
            g.fillStyle = l;
            g.beginPath();
            g.moveTo(940, 128 - width);
            g.quadraticCurveTo(520, 128 - width + bend * 0.2, 0, end - 3);
            g.lineTo(0, end + 3);
            g.quadraticCurveTo(520, 128 + width + bend * 0.2, 940, 128 + width);
            g.fill();
        };
        g.filter = 'blur(5px)';
        tail('90,200,255', 74, -20, 13);
        tail('255,120,200', 196, 30, 7);
        g.filter = 'blur(1.5px)';
        tail('235,250,255', 112, -8, 4);
        g.filter = 'none';
        const head = g.createRadialGradient(940, 128, 0, 940, 128, 74);
        head.addColorStop(0, '#fff'); head.addColorStop(0.2, 'rgba(190,230,255,.9)'); head.addColorStop(1, 'rgba(80,150,255,0)');
        g.fillStyle = head;
        g.fillRect(860, 48, 164, 160);
    }),
    // cool light spilling from the moon
    beam: canvasTexture(128, 512, (g) => {
        const l = g.createLinearGradient(0, 0, 0, 512);
        l.addColorStop(0, 'rgba(170,200,255,.75)'); l.addColorStop(1, 'rgba(120,160,255,0)');
        g.fillStyle = l;
        g.filter = 'blur(14px)';
        g.beginPath(); g.moveTo(52, 0); g.lineTo(76, 0); g.lineTo(108, 512); g.lineTo(20, 512); g.fill();
    }),
});
