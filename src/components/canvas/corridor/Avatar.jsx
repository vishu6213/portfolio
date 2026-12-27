import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SAKURA, REAL, FLOOR_Y } from './sakuraTheme';
import { corridorSeen, heroPlace } from './corridorLight';
import { useDataTextures, useSakuraTextures } from './useSakuraTextures';

/* The figure is cut into jeans, body (with the sword arm) and tassel by scripts/cut-character-parts.py.
   All places on it are given in one shared frame: 0..1 across and 0..1 up. */
const HEIGHT = 2.36;
const WIDTH = HEIGHT * (3280 / 6144);
const FOOT = 0.017;   // empty space under the shoes, as a share of the height
const CENTER = 0.42;  // the place across the frame that stands on the group's own position
const PARTS = [ // where each part sits in the frame: left, bottom, right, top; drawn in this order
    { name: 'jeans', rect: [0.0939, 0.00863, 0.70091, 0.6084], grid: [36, 72] },
    { name: 'body', rect: [0.05549, 0.14274, 0.80152, 0.98877], grid: [96, 110] },
    { name: 'tassel', rect: [0.13293, 0.34945, 0.18963, 0.42985], grid: [2, 12] },
];
const BLINK_RECT = [0.39421, 0.89567, 0.51738, 0.91569];

const spot = (x, y) => `vec2(${((x - CENTER) * WIDTH).toFixed(4)}, ${((y - 0.5) * HEIGHT).toFixed(4)})`;
const NECK = spot(0.467, 0.842);
const ELBOW = spot(0.215, 0.64);
const KNOT = spot(0.148, 0.424);

/* Moves every part, and its mirror image in the floor, alike. The springs that drive uLean, uArm, uTassel, uHem and uHair live in the frame loop. */
const motion = /* glsl */`
    vec2 p = vec2(position.x / ${WIDTH.toFixed(5)} + ${CENTER}, position.y / ${HEIGHT.toFixed(5)} + 0.5);
    vP = p;
    float breath = sin(uTime * 1.7);
    float chest = smoothstep(0.58, 0.72, p.y) * (1.0 - smoothstep(0.80, 0.84, p.y)) * smoothstep(0.20, 0.30, p.x) * (1.0 - smoothstep(0.66, 0.76, p.x));
    transformed.y += breath * 0.007 * smoothstep(0.52, 0.80, p.y);
    transformed.x += (p.x - 0.46) * breath * 0.014 * chest;
    // the weight rests on the shoes, so everything above them sways more the higher it is
    transformed.x += (sin(uTime * 0.6) * 0.008 + uLean) * smoothstep(0.06, 0.9, p.y);`;

/* How much a point belongs to the hanging sword arm: from the elbow down, left of the gap to the shirt */
const armMask = /* glsl */`
    float gap = mix(0.195, 0.282, clamp((p.y - 0.535) / 0.0825, 0.0, 1.0));
    float arm = smoothstep(gap + 0.011, gap - 0.009, p.x) * max(smoothstep(0.650, 0.595, p.y), smoothstep(0.142, 0.128, p.x) * smoothstep(0.68, 0.66, p.y));`;
const turn = (angle, pivot) => /* glsl */`
    transformed.xy = ${pivot} + mat2(cos(${angle}), sin(${angle}), -sin(${angle}), cos(${angle})) * (transformed.xy - ${pivot});`;

const partMotion = {
    jeans: /* glsl */`
    // wide denim: held at the hips and resting on the shoes, free in between
    float cloth = smoothstep(0.085, 0.20, p.y) * (1.0 - smoothstep(0.30, 0.49, p.y));
    float rise = clamp((p.y - 0.08) / 0.36, 0.0, 1.0);
    float between = mix(0.363, 0.457, rise);
    float right = smoothstep(between - 0.025, between + 0.025, p.x);
    float middle = mix(mix(0.225, 0.357, rise), mix(0.500, 0.558, rise), right);
    float wave = sin(uTime * 2.1 + p.y * 21.0 + right * 1.9);
    transformed.x += cloth * (uDenim * (0.85 + 0.15 * right) + wave * 0.0045 * uGust);
    // the legs fill with air and fall flat again
    transformed.x += cloth * (p.x - middle) * (sin(uTime * 1.25 + right * 2.2) * 0.045 * uGust + abs(uDenim) * 1.6);
    // the folds stacked over the shoes give a little
    transformed.y += smoothstep(0.085, 0.12, p.y) * (1.0 - smoothstep(0.14, 0.24, p.y)) * (sin(uTime * 1.7 + right * 2.0) * 0.0022 * uGust - abs(uDenim) * 0.12);`,
    body: /* glsl */`${armMask}
    // the shirt hangs from the shoulders: the lower, the looser. A ripple runs down to the hem with the wind.
    // It is open below the last button: the left side flies, the shorter right corner only lifts beside the pocketed hand
    float tuck = mix(0.425, 0.480, clamp((p.y - 0.507) / 0.09, 0.0, 1.0));
    float loose = smoothstep(0.68, 0.52, p.y) * (1.0 - arm) * (1.0 - smoothstep(tuck - 0.035, tuck + 0.01, p.x));
    float billow = smoothstep(0.575, 0.625, p.y) * (1.0 - smoothstep(0.68, 0.76, p.y)) * smoothstep(0.30, 0.42, p.x) * (1.0 - smoothstep(0.60, 0.67, p.x));
    transformed.x += billow * (uHem * 0.22 + sin(uTime * 2.4 + p.y * 28.0) * 0.003 * uGust);
    float corner = smoothstep(0.625, 0.560, p.y) * smoothstep(0.475, 0.515, p.x) * (1.0 - smoothstep(0.545, 0.590, p.x));
    transformed.x += corner * (uHem * 0.40 + sin(uTime * 2.9 + p.y * 30.0 + 1.3) * 0.004 * uGust);
    transformed.y += corner * (abs(uHem) * 0.16 + sin(uTime * 2.3 + 0.8) * 0.0045 * uGust);
    float flap = smoothstep(0.40, 0.25, p.x);
    float ripple = sin(uTime * 3.3 + p.y * 34.0 - p.x * 15.0);
    transformed.x += loose * (uHem * (0.55 + 0.45 * flap) + ripple * 0.0055 * uGust);
    transformed.y += loose * (0.35 + 0.65 * flap) * (abs(uHem) * 0.30 + sin(uTime * 2.7 - p.x * 19.0) * 0.0085 * uGust);
    // the rolled sleeves
    float sleeve = smoothstep(0.62, 0.66, p.y) * (1.0 - smoothstep(0.70, 0.78, p.y)) * (smoothstep(0.24, 0.17, p.x) + smoothstep(0.72, 0.79, p.x));
    transformed.x += sleeve * (uHem * 0.12 + sin(uTime * 3.0 + p.y * 38.0) * 0.003 * uGust);
    // forearm, hand and sword swing from the elbow as one, so the grip never loosens
    float swing = uArm * arm;${turn('swing', ELBOW)}
    // the head turns with the pointer as one solid piece around the neck; only the neck below the chin bends
    float head = smoothstep(0.828, 0.860, p.y);
    float tilt = head * (-uLook.x * 0.034 - uLean * 0.35 + sin(uTime * 0.6 + 0.6) * 0.010);${turn('tilt', NECK)}
    transformed.x += head * uLook.x * 0.007;
    transformed.y += head * uLook.y * 0.005;
    // hair: the tips follow late and flutter in the wind
    float hair = smoothstep(0.932, 0.985, p.y);
    float locks = smoothstep(0.405, 0.345, p.x) * smoothstep(0.912, 0.932, p.y);
    transformed.x += (hair + locks * 0.7) * (uHair + sin(uTime * 2.9 + p.x * 24.0) * 0.006 * uGust);
    transformed.y += locks * sin(uTime * 4.1 + p.x * 34.0) * 0.007 * uGust;`,
    tassel: /* glsl */`
    float hang = uTassel * (0.55 + 0.45 * smoothstep(0.424, 0.355, p.y));${turn('hang', KNOT)}${turn('uArm', ELBOW)}`,
};

const blinkFragment = /* glsl */`
    vec4 eyes = vec4(${BLINK_RECT.map((v) => v.toFixed(5)).join(', ')});
    vec2 blinkUv = (vP - eyes.xy) / (eyes.zw - eyes.xy);
    if (blinkUv.x > 0.0 && blinkUv.x < 1.0 && blinkUv.y > 0.0 && blinkUv.y < 1.0) {
        // the lid comes down from above
        float lid = smoothstep(0.0, 0.12, blinkUv.y - (1.0 - uBlink * 1.12));
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uBlinkMap, blinkUv).rgb, lid);
    }`;

/* The corridor's light on the figure. A map made from the painting tells which way every fold faces, so the balcony on
   the left really lights it: sun on that side, sky from above, warm light back from the floor, shade on the right.
   The face keeps its painted shading and only takes on the colour of the light. */
const gradeFragment = (name) => /* glsl */`
    vec3 bump = texture2D(uNormalMap, vMapUv).xyz * 2.0 - 1.0;
    vec3 n = normalize(vec3(bump.xy, max(bump.z, 0.05)));
    float faceArea = smoothstep(0.850, 0.875, vP.y) * smoothstep(0.945, 0.925, vP.y);
    vec3 painted = diffuseColor.rgb;

    // the branch outside sways in the sun and dapples whatever stands in its light
    vec2 patch_ = vec2(vP.x * 0.55 + vP.y * 0.30, vP.y * 0.62 - vP.x * 0.12) + vec2(sin(uTime * 0.85 + vP.y * 3.0), cos(uTime * 0.65)) * 0.016;
    float dapple = 1.0 - texture2D(uBranch, fract(patch_ + vec2(0.05, 0.12)), 4.2).a;
    float sun = max(dot(n, normalize(vec3(-0.80, 0.36, 0.46))), 0.0) * mix(0.45, 1.0, dapple);
    float sky = 0.5 + 0.5 * dot(n, normalize(vec3(-0.45, 0.80, 0.35)));
    float bounce = max(-n.y * 0.8 + 0.25, 0.0) * smoothstep(0.75, 0.0, vP.y);
    float away = smoothstep(0.15, 0.85, vP.x + n.x * 0.25);
    vec3 light = vec3(0.52, 0.50, 0.53) * (0.55 + 0.75 * sky);
    light += vec3(0.86, 0.72, 0.52) * sun;
    light += vec3(0.30, 0.16, 0.08) * bounce;
    light *= mix(vec3(1.03, 1.0, 0.96), vec3(0.80, 0.76, 0.77), away);
    // the face: only soft, broad light
    vec3 calm = mix(vec3(1.04, 0.99, 0.91), vec3(0.84, 0.80, 0.79), smoothstep(0.40, 0.56, vP.x)) * (0.96 + 0.06 * dapple);
    light = mix(light, calm, faceArea * 0.85);
    diffuseColor.rgb = painted * light;

    // sunlight catching the edge that faces the balcony
    float edge = pow(1.0 - n.z, 1.6) * smoothstep(0.10, 0.75, -n.x + n.y * 0.25);
    float shade = dot(painted, vec3(0.3, 0.6, 0.1));
    diffuseColor.rgb += vec3(1.0, 0.80, 0.55) * edge * mix(0.20, 0.34, shade) * (0.55 + 0.45 * dapple) * (1.0 - 0.6 * faceArea);
    ${name === 'body' ? /* glsl */`
    // lacquer and metal of the sword and the watch mirror the corridor
    float sword = smoothstep(0.186, 0.170, vP.x) * smoothstep(0.66, 0.64, vP.y);
    if (sword > 0.0) {
    vec3 eyeW = normalize(cameraPosition - vSpot);
    vec3 r = reflect(-eyeW, n);
    float gilt = smoothstep(0.18, 0.40, painted.r - painted.b) * smoothstep(0.30, 0.55, painted.g);
    float lacquer = smoothstep(0.25, 0.45, painted.r - painted.g) * (1.0 - gilt);
    vec3 seen = corridorSeen(vSpot, r, 0.12);
    float below = smoothstep(0.400, 0.385, vP.y) + smoothstep(0.445, 0.455, vP.y);
    diffuseColor.rgb += seen * sword * min(below, 1.0) * (vec3(1.0, 0.76, 0.40) * gilt * 0.42 + vec3(0.22) * lacquer * (0.4 + 2.0 * pow(1.0 - n.z, 2.0)));
    float run = pow(0.5 + 0.5 * sin(vP.y * 9.0 - uTime * 0.9), 60.0);
    diffuseColor.rgb += vec3(1.0, 0.86, 0.62) * run * sword * min(below, 1.0) * smoothstep(0.25, 0.7, -n.x + 0.45) * 0.35;
    }` : ''}
    // light is lost between the legs and near the floor
    diffuseColor.rgb *= mix(vec3(0.62, 0.52, 0.47), vec3(1.0), smoothstep(-0.02, 0.22, vP.y));
    diffuseColor.rgb *= 1.0 - 0.30 * smoothstep(0.60, 0.545, vP.y) * smoothstep(0.50, 0.545, vP.y);
    // the slight unevenness every photographed surface has
    float grit = fract(sin(dot(floor(vMapUv * 900.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    diffuseColor.rgb *= 1.0 + grit * 0.028 * (1.0 - faceArea);`;

const tasselFragment = 'diffuseColor.rgb *= vec3(0.92, 0.84, 0.76);';

/* The mirror image in the varnished floor: blurred, and lost a little above the ankles. */
const mirrorFragment = /* glsl */`
    float far = clamp(vP.y / 0.50, 0.0, 1.0);
    vec2 smear = vec2(0.004, 0.010) * (0.35 + far * 2.0);
    vec4 image = vec4(0.0);
    for (int i = -2; i <= 2; i++) {
        vec4 tap = texture2D(map, vMapUv + smear * vec2(float(i) * 0.5 * (mod(float(i), 2.0) * 2.0 - 1.0), float(i)), 2.0 + far * 2.5);
        image += vec4(tap.rgb * tap.a, tap.a);
    }
    vec3 eyeM = normalize(cameraPosition - vSpot);
    float graze = 0.10 + 0.90 * pow(1.0 - clamp(eyeM.y, 0.0, 1.0), 4.0);
    diffuseColor = vec4(image.rgb / max(image.a, 0.001) * vec3(0.62, 0.50, 0.42), image.a * 0.2 * graze * 0.62 * smoothstep(1.0, 0.0, far));`;

/* From afar the drawing is shrunk many times and the usual filtering washes its lines out. Four finer samples spread
   over the pixel keep them crisp without flicker. Weighted by opacity, so no dark fringe appears around the figure. */
const crispMap = /* glsl */`
    vec2 dx = dFdx(vMapUv), dy = dFdy(vMapUv);
    vec4 art = vec4(0.0);
    vec2 taps[4] = vec2[4](vec2(0.125, 0.375), vec2(-0.375, 0.125), vec2(0.375, -0.125), vec2(-0.125, -0.375));
    for (int i = 0; i < 4; i++) {
        vec4 tap = textureGrad(map, vMapUv + dx * taps[i].x + dy * taps[i].y, dx * 0.4, dy * 0.4);
        art += vec4(tap.rgb * tap.a, tap.a);
    }
    art = vec4(art.rgb / max(art.a, 0.001), art.a * 0.25);
    // bring the fine lines forward; up close both samples are the same and nothing changes
    vec4 soft = textureGrad(map, vMapUv, dx * 1.8, dy * 1.8);
    art.rgb = clamp(art.rgb + (art.rgb - soft.rgb) * 0.42 * smoothstep(0.85, 1.0, soft.a), 0.0, 1.0);
    diffuseColor *= art;`;

/* Lays the mirrored figure onto the floor exactly where the visitor sees the reflection. */
const mirrorProject = /* glsl */`
    vec4 image = modelMatrix * vec4(transformed, 1.0);
    image.y = 2.0 * float(${FLOOR_Y}) - image.y;
    float reach = (cameraPosition.y - float(${FLOOR_Y}) - 0.004) / max(cameraPosition.y - image.y, 0.001);
    image.xyz = mix(cameraPosition, image.xyz, min(reach, 1.0));
    vSpot = image.xyz;
    gl_Position = projectionMatrix * viewMatrix * image;`;

const animate = (material, uniforms, name, mirrored) => {
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = `uniform float uTime, uGust, uLean, uArm, uTassel, uHem, uHair, uDenim;\nuniform vec2 uLook;\nvarying vec2 vP;\nvarying vec3 vSpot;\n${shader.vertexShader}`
            .replace('#include <begin_vertex>', `#include <begin_vertex>\n${motion}\n${partMotion[name]}`)
            .replace('#include <project_vertex>', `#include <project_vertex>\n${mirrored ? mirrorProject : 'vSpot = (modelMatrix * vec4(transformed, 1.0)).xyz;'}`);
        const head = `uniform sampler2D uBlinkMap, uNormalMap, uBranch;\nuniform float uBlink, uTime;\nvarying vec2 vP;\nvarying vec3 vSpot;\n${corridorSeen}`;
        const paint = mirrored ? mirrorFragment : `${crispMap}\n${name === 'body' ? blinkFragment : ''}\n${name === 'tassel' ? tasselFragment : gradeFragment(name)}`;
        shader.fragmentShader = `${head}\n${shader.fragmentShader}`.replace('#include <map_fragment>', paint);
    };
    material.customProgramCacheKey = () => `avatar-${name}-${mirrored ? 'mirror' : 'lit'}`;
    return material;
};

const partGeometry = ({ rect: [x0, y0, x1, y1], grid }) => new THREE
    .PlaneGeometry((x1 - x0) * WIDTH, (y1 - y0) * HEIGHT, ...grid)
    .translate(((x0 + x1) / 2 - CENTER) * WIDTH, ((y0 + y1) / 2 - 0.5) * HEIGHT, 0);

/* Damped springs. `hz`: how fast it swings, `damping`: 1 stops without swinging, `pull`: how hard inertia drags it
   when the figure speeds up, `wind`: how far a gust pushes it, `max`: the furthest it may go. */
const SPRINGS = {
    uLean: { hz: 1.1, damping: 0.55, pull: -0.30, wind: 0.004, max: 0.05 },
    uArm: { hz: 0.75, damping: 0.20, pull: -0.42, wind: 0.007, max: 0.11 },
    uTassel: { hz: 1.45, damping: 0.09, pull: -2.60, wind: 0.10, max: 0.75 },
    uHem: { hz: 1.7, damping: 0.24, pull: -1.10, wind: 0.007, max: 0.055 },
    uDenim: { hz: 1.25, damping: 0.30, pull: -0.42, wind: 0.005, max: 0.034 },
    uHair: { hz: 2.3, damping: 0.28, pull: -0.75, wind: 0.005, max: 0.026 },
};
const STEP = 1 / 120;
const TALKS_WITHIN = 14;                       // m between the visitor and the character

/** The painted character: breathes, blinks, watches the pointer; its arm, sword, clothes and hair have weight. */
const Avatar = ({ position = [0, 0, -1.5] }) => {
    const groupRef = useRef();
    const worldPos = useRef(new THREE.Vector3());
    const body = useRef({ dodge: 0, x: null, speed: 0, cameraZ: null, breeze: 0, rest: 0 });
    const springs = useRef(Object.fromEntries(Object.keys(SPRINGS).map((name) => [name, { at: 0, speed: 0 }])));
    const nextBlink = useRef(2.5);
    const camera = useThree((s) => s.camera);
    const { hero } = SAKURA;
    const [jeans, top, tassel, blink, branch] = useSakuraTextures([hero.jeans, hero.body, hero.tassel, hero.blink, REAL.branch]);
    const [topNormal, jeansNormal] = useDataTextures([REAL.heroBodyNormal, REAL.heroJeansNormal]);
    const uniforms = useRef({
        uTime: { value: 0 }, uGust: { value: 0.6 }, uLook: { value: new THREE.Vector2() }, uBlink: { value: 0 }, uBlinkMap: { value: null }, uBranch: { value: null },
        ...Object.fromEntries(Object.keys(SPRINGS).map((name) => [name, { value: 0 }])),
    });

    const parts = useMemo(() => {
        const maps = { jeans, body: top, tassel };
        const normals = { jeans: jeansNormal, body: topNormal, tassel: topNormal };
        const own = uniforms.current;
        own.uBlinkMap.value = blink;
        own.uBranch.value = branch;
        return PARTS.map((part) => {
            const map = maps[part.name];
            const values = { ...own, uNormalMap: { value: normals[part.name] } };
            return {
                name: part.name,
                geometry: partGeometry(part),
                material: animate(new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.02, depthWrite: false, toneMapped: false }), values, part.name, false),
                mirror: animate(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true }), values, part.name, true),
            };
        });
    }, [jeans, top, tassel, blink, branch, topNormal, jeansNormal]);
    // disposed a little later: React may unmount and mount again at once, while the warm-up is still compiling these
    const disposal = useRef(new Map());
    useEffect(() => {
        const pending = disposal.current;
        clearTimeout(pending.get(parts));
        return () => pending.set(parts, setTimeout(() => {
            pending.delete(parts);
            parts.forEach((part) => { part.geometry.dispose(); part.material.dispose(); part.mirror.dispose(); });
        }, 3000));
    }, [parts]);

    useFrame(({ clock, pointer }, delta) => {
        const group = groupRef.current;
        if (!group) return;
        const dt = Math.min(delta, 0.05);
        const t = clock.elapsedTime;
        const u = uniforms.current;
        const b = body.current;
        const soft = 1 - Math.exp(-dt * 4);
        u.uTime.value = t;
        u.uLook.value.x += (pointer.x - u.uLook.value.x) * soft;
        u.uLook.value.y += (pointer.y - u.uLook.value.y) * soft;

        // blink: down fast, up a little slower, sometimes twice
        const since = t - nextBlink.current;
        if (since > 0.26) nextBlink.current = t + (Math.random() < 0.2 ? 0.12 : 2.2 + Math.random() * 3.4);
        u.uBlink.value = since < 0 ? 0 : since < 0.08 ? since / 0.08 : Math.max(0, 1 - (since - 0.11) / 0.13);

        // glide aside as the camera comes past
        group.getWorldPosition(worldPos.current);
        const distance = camera.position.z - worldPos.current.z;
        const amount = distance > -2 && distance < 3 ? (distance > 0 ? (3 - distance) / 3 : (distance + 2) / 2) : 0;
        b.dodge += (-1.6 * amount * (2 - amount) - b.dodge) * (1 - Math.exp(-dt * 5));
        const from = b.x ?? position[0];
        b.x = from + (position[0] + b.dodge + pointer.x * 0.05 - from) * (1 - Math.exp(-dt * 6));
        group.position.x = b.x;
        if (Math.abs(distance) < 40) heroPlace.value.set(b.x, worldPos.current.z, 1);

        // the balcony wind comes in uneven gusts, and a passing visitor stirs the air as well
        const passing = Math.abs(camera.position.z - (b.cameraZ ?? camera.position.z)) / Math.max(dt, 0.001);
        b.cameraZ = camera.position.z;
        b.breeze += (Math.min(passing * 0.12, 0.8) * (Math.abs(distance) < 6 ? 1 : 0) - b.breeze) * soft;
        const gust = 0.55 + 0.3 * Math.sin(t * 0.52) + 0.18 * Math.sin(t * 1.31 + 1.7) + 0.08 * Math.sin(t * 2.9);
        u.uGust.value = Math.max(0.15, gust) + b.breeze;

        // inertia: everything loose is dragged against the change of speed, then swings out
        const speed = (b.x - from) / Math.max(dt, 0.001);
        const change = THREE.MathUtils.clamp((speed - b.speed) / Math.max(dt, 0.001), -14, 14);
        b.speed = speed;
        const count = Math.min(6, Math.max(1, Math.round((dt + b.rest) / STEP)));
        b.rest = THREE.MathUtils.clamp(dt + b.rest - count * STEP, -STEP, STEP);
        for (const name in SPRINGS) {
            const { hz, damping, pull, wind, max } = SPRINGS[name];
            const s = springs.current[name];
            const w = hz * Math.PI * 2;
            const push = u.uGust.value * wind * (0.7 + 0.3 * Math.sin(t * (1.1 + hz) + hz * 5));
            for (let i = 0; i < count; i++) {
                s.speed += (w * w * (push - s.at) - 2 * damping * w * s.speed + change * pull) * STEP;
                s.at += s.speed * STEP;
            }
            if (Math.abs(s.at) > max) { s.at = Math.sign(s.at) * max; s.speed *= 0.4; }
            u[name].value = s.at;
        }
    });

    return (
        <group ref={groupRef} position={position}>
            {/* a click on the character starts a talk with the guide (guide/GuideCorner.jsx) */}
            <mesh
                visible={false}
                position={[0.05, FLOOR_Y + HEIGHT / 2, 0]}
                onPointerOver={(event) => { if (event.distance < TALKS_WITHIN) document.body.style.cursor = 'pointer'; }}
                onPointerOut={() => { document.body.style.cursor = 'auto'; }}
                onClick={(event) => {
                    if (event.distance > TALKS_WITHIN || event.delta > 8) return;
                    event.stopPropagation();
                    window.dispatchEvent(new Event('guide-open'));
                }}
            >
                <planeGeometry args={[0.8, HEIGHT]} />
            </mesh>
            {parts.map((part, i) => (
                <group key={part.name} position={[0, FLOOR_Y - FOOT * HEIGHT + HEIGHT / 2, 0]}>
                    <mesh renderOrder={-0.9 + i * 0.1} geometry={part.geometry} material={part.mirror} frustumCulled={false} />
                    <mesh renderOrder={2 + i * 0.1} geometry={part.geometry} material={part.material} frustumCulled={false} />
                </group>
            ))}
        </group>
    );
};

export default Avatar;
