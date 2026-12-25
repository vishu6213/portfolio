import * as THREE from 'three';

/* The harbour at golden hour. Everything is measured from the visitor's eye: it is the origin and looks along -z. */
export const WATER_Y = -2.05;
export const DECK_Y = -1.5;
const SUN_UP = 0.128;                                                         // height of the sun over the horizon (tangent)
const LAMPS = 5;                                                              // three boats, two posts of the pier
const RINGS = 8;
const FEET = 10;                                                              // things standing in the water, for the foam around them

export const createUniforms = (textures) => ({
    uTime: { value: 0 },
    uDawn: { value: 1 },                                                      // 0..1: the light comes up as the visitor walks in
    uRoom: { value: new THREE.Matrix4() },                                    // world to harbour
    uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, 0, 0, 0)) },   // place, strength
    uRing: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, 99, 0)) },  // x, z, age, strength
    uFoot: { value: Array.from({ length: FEET }, () => new THREE.Vector4(0, 60, 1, 1)) },   // x, z, half sizes
    uClouds: { value: textures.clouds },
    uNoise: { value: textures.noise },
    uWaves: { value: textures.waves },
});

const f = (n) => n.toFixed(4);
const c = (hex) => { const { r, g, b } = new THREE.Color(hex); return `vec3(${f(r)}, ${f(g)}, ${f(b)})`; };
const OUT = '\n#include <colorspace_fragment>\n';                             // an include must start its line

// ---- the swell, the same for the water and for what floats on it ----------------------------------------------------
const SWELL = [ // direction, length, height
    [0.25, 1, 11, 0.075], [-0.62, 0.8, 6.1, 0.05], [0.9, 0.45, 3.7, 0.032], [-0.15, 1, 2.1, 0.016],
].map(([x, z, length, height]) => {
    const k = (Math.PI * 2) / length, d = Math.hypot(x, z);
    return { x: (x / d) * k, z: (z / d) * k, height, speed: Math.sqrt(9.8 * k) * 0.55 };
});
export const swellAt = (x, z, t) => SWELL.reduce((sum, w) => sum + w.height * Math.sin(w.x * x + w.z * z + w.speed * t), 0);
const SWELL_GLSL = /* glsl */`
    vec3 swell(vec2 p) {                                                      // height and slopes
        vec3 s = vec3(0.0); float a;
        ${SWELL.map((w) => `a = dot(p, vec2(${f(w.x)}, ${f(w.z)})) + uTime * ${f(w.speed)}; s += ${f(w.height)} * vec3(sin(a), cos(a) * vec2(${f(w.x)}, ${f(w.z)}));`).join('\n        ')}
        return s;
    }`;

// ---- shared light and air -------------------------------------------------------------------------------------------
const PLACE = /* glsl */`
    uniform mat4 uRoom;
    varying vec3 vAt, vEye;
    vec4 placed(vec4 world) {
        vAt = (uRoom * world).xyz;
        vEye = (uRoom * vec4(cameraPosition, 1.0)).xyz;
        return projectionMatrix * viewMatrix * world;
    }`;
const AIR = /* glsl */`
    uniform float uTime, uDawn;
    varying vec3 vAt, vEye;
    const vec3 SUN = normalize(vec3(0.0, ${f(SUN_UP)}, -1.0));
    const vec3 SUNLIGHT = vec3(2.3, 1.42, 0.72);
    vec3 horizon(vec3 d) {
        float to = max(dot(normalize(vec3(d.x, 0.0, d.z)), vec3(0.0, 0.0, -1.0)), 0.0);
        return mix(${c('#e59bb0')}, ${c('#ffc98a')}, to * to * to * to);
    }
    vec3 film(vec3 x) { return x * (1.0 + x * 0.12) / (1.0 + x * 0.42); }
    vec3 air(vec3 col) {
        vec3 v = vAt - vEye;
        float d = length(v);
        return mix(col, horizon(v / d), (1.0 - exp(-max(d - 9.0, 0.0) * 0.012)) * 0.9);
    }
    vec3 dawn(vec3 col) { return col * mix(vec3(0.42, 0.40, 0.62), vec3(1.0), uDawn); }`;

// ---- the sky --------------------------------------------------------------------------------------------------------
const SKY = /* glsl */`
    uniform sampler2D uClouds, uNoise;
    vec4 row(float az, float el, float base, float width, float drift) {      // one bank of the corridor's painted clouds
        float v = (el - base) / (width * 0.39);
        vec2 dx = vec2(dFdx(az) / width, 0.0), dy = vec2(0.0, dFdy(v)), uv = vec2(az / width + uTime * drift, clamp(v, 0.004, 0.996));
        vec4 cloud = textureGrad(uClouds, uv, dx, dy);
        float open = cloud.a - textureGrad(uClouds, uv + vec2(-sign(az) * 0.012, -0.03), dx, dy).a;
        float whole = step(v, 0.996) * smoothstep(0.0, 0.25, v);
        return vec4(smoothstep(0.70, 0.99, dot(cloud.rgb, vec3(0.3, 0.45, 0.25))), max(open, 0.0), v, cloud.a * whole);
    }
    vec3 bank(vec3 under, vec4 cloud, float near, float cover) {
        vec3 shade = mix(${c('#a78cc4')}, ${c('#e3949a')}, near), light = mix(${c('#ffc9c6')}, ${c('#ffecc4')}, near);
        vec3 col = mix(shade, light, cloud.x * (0.35 + 0.65 * smoothstep(0.0, 0.7, cloud.z)));
        col = mix(horizon(vec3(0.0, 0.0, -1.0)) * 0.96, col, smoothstep(0.0, 0.42, cloud.z));      // feet in the haze
        col += ${c('#ffd08a')} * cloud.y * (0.12 + 0.30 * near);                 // lining where the sun shines through
        return mix(under, col, cloud.a * cover);
    }
    float bump(float x, float seed) { return textureLod(uNoise, vec2(x, seed), 1.0).r; }
    vec3 sky(vec3 d) {
        float flat2 = max(length(d.xz), 0.05), el = d.y / flat2, az = atan(d.x, -d.z), e = max(el, 0.0);
        float near = exp(-az * az * 1.5);
        vec3 col = mix(horizon(d), mix(${c('#eaa2b4')}, ${c('#ffb487')}, near), smoothstep(0.02, 0.17, e));
        col = mix(col, mix(${c('#a593cf')}, ${c('#d79ab8')}, near), smoothstep(0.11, 0.27, e));
        col = mix(col, ${c('#6b93d8')}, smoothstep(0.18, 0.40, e));
        col = mix(col, ${c('#2f61b5')}, smoothstep(0.36, 0.85, e));

        // thin streaks high up
        vec2 p = d.xz / (max(d.y, 0.0) + 0.18);
        float streak = textureLod(uNoise, p * vec2(0.050, 0.150) + vec2(uTime * 0.0006, 0.0), 0.0).r * 0.65 + textureLod(uNoise, p * vec2(0.16, 0.37) + vec2(uTime * 0.0011, 0.3), 0.0).r * 0.35;
        col = mix(col, mix(${c('#f3b3c6')}, ${c('#ffd9b4')}, near), smoothstep(0.42, 0.86, streak) * 0.50 * smoothstep(0.10, 0.36, el));

        // sun, its glow and slow beams
        vec2 q = vec2(az, el - mix(0.02, ${f(SUN_UP)}, uDawn));
        float r = length(q), beam = textureLod(uNoise, vec2(atan(q.y, q.x) * 0.32 + uTime * 0.0016, 0.37), 2.0).r;
        col += ${c('#ffb35e')} * (exp(-r * 3.4) * 0.55 + exp(-r * 13.0) * 0.75);
        col += ${c('#ffcf94')} * smoothstep(0.30, 0.75, beam) * exp(-r * 2.6) * 0.34 * smoothstep(0.03, 0.12, r);
        col = bank(col, row(az + 2.31, el, 0.045, 0.42, 0.0006), near, 0.55);
        col = mix(col, vec3(1.45, 1.20, 0.82), smoothstep(0.0475, 0.0450, r));

        // the snow peak
        float px = az + 0.43, side = abs(px), rough = bump(az * 2.1, 0.2);
        float slope = min(0.36 * exp(-side * 3.4) - 0.05, 0.275) + 0.010 * (rough - 0.4);
        float body = smoothstep(slope + 0.0022, slope - 0.0022, el);
        float rib = textureLod(uNoise, vec2(px / (0.25 + (0.40 - el) * 2.2) * 1.6, el * 0.35), 0.0).r;
        float snow = smoothstep(-0.015, 0.03, el - 0.158 - (rib - 0.45) * 0.17);
        float lee = smoothstep(-0.05, 0.10, px + (rib - 0.4) * 0.12);          // lit from the right
        vec3 peak = mix(mix(${c('#7468a6')}, ${c('#a97f9f')}, lee), mix(${c('#b9a6d6')}, ${c('#ffe2cf')}, lee), snow);
        col = mix(col, mix(peak, horizon(d), 0.25 + 0.6 * smoothstep(0.20, 0.0, el)), body);

        // banks of cloud left and right of the sun, hills in the haze below them
        col = bank(col, row(az + 0.62, el, 0.02, 1.30, 0.0009), near, smoothstep(0.20, 0.62, abs(az)) * (1.0 - 0.75 * body));
        float ridge = 0.026 + 0.075 * bump(az * 0.42, 0.61) * smoothstep(0.12, 0.7, abs(az)) + 0.018 * bump(az * 1.7, 0.83);
        col = mix(col, mix(${c('#c98fb0')}, ${c('#f6ae86')}, near), smoothstep(ridge + 0.002, ridge - 0.002, el));
        ridge = 0.010 + 0.060 * bump(az * 0.61 + 0.4, 0.13) * smoothstep(0.2, 0.9, abs(az)) + 0.010 * bump(az * 2.9, 0.47);
        col = mix(col, mix(${c('#a479a6')}, ${c('#e89a80')}, near), smoothstep(ridge + 0.002, ridge - 0.002, el));
        return mix(col, horizon(d), 0.75 * smoothstep(0.035, -0.004, el));
    }`;
const GRAIN = 'col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0 * sqrt(max(col, 0.002));';

export const createSkyMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, toneMapped: false,
    vertexShader: `${PLACE} void main() { gl_Position = placed(modelMatrix * vec4(position, 1.0)); }`,
    fragmentShader: `${AIR} ${SKY} void main() { vec3 col = dawn(sky(normalize(vAt - vEye))); ${GRAIN} gl_FragColor = vec4(col, 1.0); ${OUT} }`,
});

// ---- the sea --------------------------------------------------------------------------------------------------------
export const createSeaMaterial = (uniforms, mirror, matrix) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMirror: { value: mirror }, uMirrorMatrix: { value: matrix } },
    toneMapped: false,
    vertexShader: /* glsl */`
        uniform float uTime; uniform mat4 uMirrorMatrix;
        varying vec4 vMirror; varying vec2 vP; varying float vCalm;
        ${PLACE} ${SWELL_GLSL}
        void main() {
            vP = position.xz;
            vCalm = exp(-max(length(position.xz) - 6.0, 0.0) * 0.045);         // far out the swell is too small to see
            vec4 still = modelMatrix * vec4(position, 1.0);
            vMirror = uMirrorMatrix * still;
            gl_Position = placed(still + vec4(0.0, swell(position.xz).x * vCalm, 0.0, 0.0));
        }`,
    fragmentShader: /* glsl */`
        uniform sampler2D uMirror, uWaves, uNoise;
        uniform vec4 uRing[${RINGS}], uFoot[${FEET}], uLamp[${LAMPS}];
        varying vec4 vMirror; varying vec2 vP; varying float vCalm;
        ${AIR} ${SWELL_GLSL}
        void main() {
            vec3 v = vEye - vAt;
            float d = length(v), t = uTime;
            v /= d;
            vec2 p = vP;
            float close = exp(-d * 0.030), closer = exp(-d * 0.10);
            // one picture of a wind sea at three sizes, each running its own way
            vec3 w1 = texture2D(uWaves, p * vec2(0.034, 0.050) + t * vec2(0.0060, 0.0100)).rgb;
            vec3 w2 = texture2D(uWaves, mat2(0.80, 0.60, -0.60, 0.80) * p * vec2(0.10, 0.13) + t * vec2(0.016, 0.014)).rgb;
            vec3 w3 = texture2D(uWaves, mat2(0.92, -0.39, 0.39, 0.92) * p * 0.31 + t * vec2(-0.030, 0.034)).rgb;
            vec3 s = swell(p);
            vec2 slope = s.yz * vCalm + (w1.rg - 0.5) * 0.34 + (w2.rg - 0.5) * 0.34 * close + (w3.rg - 0.5) * 0.26 * closer;

            float foam = 0.0, ringed = 0.0;
            for (int i = 0; i < ${RINGS}; i++) {                               // rings running outward from a touch or a splash
                vec4 k = uRing[i];
                if (k.w <= 0.0) continue;
                vec2 o = p - k.xy;
                float r = length(o) + 0.001, x = r - 0.15 - k.z * 1.35, env = exp(-x * x * 5.0 - k.z * 1.15) * k.w;
                slope += o / r * cos(x * 11.0) * env * 0.75;
                ringed += smoothstep(0.55, 1.0, sin(x * 11.0)) * env;
            }
            for (int i = 0; i < ${FEET}; i++) {                                // foam washing around boats, posts and rocks
                vec4 k = uFoot[i];
                vec2 o = (p - k.xy) / k.zw;
                float r = (length(o) - 1.0) * min(k.z, k.w);
                foam = max(foam, smoothstep(0.24, 0.0, r + (w2.b - 0.5) * 0.40 + 0.10 * sin(t * 1.3 + float(i) * 2.0)));
            }
            vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

            vec2 uv = vMirror.xy / vMirror.w + n.xz * vec2(0.10, 0.30) * (0.22 + 0.78 * close);
            vec3 seen = texture2D(uMirror, clamp(uv, 0.002, 0.998)).rgb;
            float fresnel = 0.07 + 0.80 * pow(1.0 - max(dot(v, n), 0.0), 3.4);
            float toSun = max(dot(normalize(-v.xz), vec2(0.0, -1.0)), 0.0);
            vec3 deep = mix(${c('#0b5676')}, ${c('#1f93a0')}, smoothstep(-0.10, 0.14, s.x * vCalm + (w1.b - 0.5) * 0.16));
            deep += ${c('#48b8a4')} * smoothstep(0.02, 0.30, slope.y + s.x) * 0.55 * close;             // light through the crests
            deep = mix(deep, deep * vec3(1.35, 0.95, 0.95) + vec3(0.035, 0.012, 0.0), toSun * 0.7);
            vec3 col = mix(dawn(deep), seen, fresnel);

            // the sun's road
            float to = max(dot(reflect(-v, normalize(n * vec3(0.62, 1.0, 1.0))), SUN), 0.0);
            float glint = smoothstep(0.52, 0.78, w3.b * 0.55 + w2.b * 0.45);
            col += SUNLIGHT * uDawn * (pow(to, 26.0) * 0.20 + pow(to, 150.0) * 0.75 + pow(to, 90.0) * glint * 1.6 * closer);

            // foam: thin torn lines on the crests, thicker around things
            float lace = smoothstep(0.62, 0.78, w2.b * 0.55 + w3.b * 0.45);
            foam = max(foam * smoothstep(0.30, 0.62, w3.b * 0.6 + foam * 0.5), smoothstep(0.58, 0.80, w1.b * 0.7 + s.x * 1.6 + slope.y * 0.25) * lace * 0.75 * close);
            foam = clamp(foam + ringed * 0.45, 0.0, 1.0);
            col = mix(col, dawn(mix(${c('#f3c9d2')}, ${c('#fff0d4')}, toSun)), foam * 0.62);

            // warm pools below the lanterns
            for (int i = 0; i < ${LAMPS}; i++) {
                vec3 o = uLamp[i].xyz - vAt;
                col += ${c('#ff9a3d')} * uLamp[i].w * 0.34 / (1.0 + dot(o, o) * 1.1) * (0.55 + 0.9 * glint);
            }
            vec3 far = dawn(horizon(-v));
            col = mix(film(col), far, (1.0 - exp(-max(d - 14.0, 0.0) * 0.016)) * 0.82);
            ${GRAIN}
            gl_FragColor = vec4(col, 1.0);
            ${OUT}
        }`,
});

// ---- wood, stone, lacquer, tiles ------------------------------------------------------------------------------------
/** options: glow (own light), rim (how strongly the low sun draws the edge), instanced plank `shift` of the texture. */
export const createSolidMaterial = (uniforms, map, { tint = '#ffffff', glow = 0, rim = 1, shift = false, side = THREE.FrontSide } = {}) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: map }, uTint: { value: new THREE.Color(tint) }, uGlow: { value: glow }, uRim: { value: rim } },
    defines: shift ? { SHIFT: 1 } : {}, vertexColors: true, toneMapped: false, side,
    vertexShader: /* glsl */`
        varying vec2 vUv; varying vec3 vN, vTone;
        #ifdef SHIFT
            attribute vec3 shift;
        #endif
        ${PLACE}
        void main() {
            mat4 m = modelMatrix;
            #ifdef USE_INSTANCING
                m = m * instanceMatrix;
            #endif
            vUv = uv; vTone = vec3(1.0);
            #ifdef USE_COLOR
                vTone = color.rgb;
            #endif
            #ifdef SHIFT
                vUv += shift.xy; vTone *= shift.z;
            #endif
            vN = mat3(uRoom) * mat3(m) * normal;
            gl_Position = placed(m * vec4(position, 1.0));
        }`,
    fragmentShader: /* glsl */`
        uniform sampler2D uMap; uniform vec3 uTint; uniform float uGlow, uRim;
        uniform vec4 uLamp[${LAMPS}];
        varying vec2 vUv; varying vec3 vN, vTone;
        ${AIR}
        void main() {
            vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), v = normalize(vEye - vAt);
            vec3 skin = texture2D(uMap, vUv).rgb * uTint * vTone;
            float low = smoothstep(1.4, 0.0, vAt.y - ${f(WATER_Y)});
            // sky from above and behind the visitor, warm light thrown up by the water, the sun from ahead
            vec3 light = mix(vec3(0.70, 0.42, 0.34), vec3(0.62, 0.60, 0.88), n.y * 0.5 + 0.5) + vec3(0.62, 0.50, 0.52) * max(n.z, 0.0);
            light += SUNLIGHT * (max(dot(n, normalize(vec3(-0.35, 0.42, -0.84))), 0.0) * 0.95 + 0.16 * max(n.y, 0.0));
            light += vec3(0.55, 0.36, 0.20) * low * (0.5 + 0.5 * sin(vAt.x * 7.0 + uTime * 1.6 + sin(vAt.y * 9.0 - uTime * 2.1))) * max(1.0 - n.y, 0.0) * 0.35;   // ripples of light
            vec3 col = skin * dawn(light);
            float edge = pow(1.0 - max(dot(n, v), 0.0), 3.0) * max(dot(-v, SUN), 0.0);
            col += SUNLIGHT * edge * 0.30 * uRim * uDawn * (0.35 + skin);
            for (int i = 0; i < ${LAMPS}; i++) {
                vec3 o = uLamp[i].xyz - vAt;
                float r2 = dot(o, o);
                col += skin * ${c('#ffa54d')} * uLamp[i].w * 2.4 * (0.35 + 0.65 * max(dot(n, o / sqrt(r2 + 0.01)), 0.0)) / (0.6 + r2 * 1.5);
            }
            col += skin * uGlow;
            gl_FragColor = vec4(film(air(col)), 1.0);
            ${OUT}
        }`,
});

/** Lit paper: brightest where the flame stands. `level` is set per lantern through the instance colour or uLevel. */
export const createPaperMaterial = (uniforms, map, { flame = [0.5, 0.42], tight = 3.2, side = THREE.DoubleSide } = {}) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: map }, uLevel: { value: 1 }, uFlame: { value: new THREE.Vector3(...flame, tight) }, uSeed: { value: 0 } },
    toneMapped: false, side,
    vertexShader: /* glsl */`
        varying vec2 vUv; varying float vSeed; uniform float uSeed;
        ${PLACE}
        void main() {
            mat4 m = modelMatrix; vSeed = uSeed;
            #ifdef USE_INSTANCING
                m = m * instanceMatrix; vSeed += float(gl_InstanceID) * 1.7;
            #endif
            vUv = uv;
            gl_Position = placed(m * vec4(position, 1.0));
        }`,
    fragmentShader: /* glsl */`
        uniform sampler2D uMap; uniform float uLevel; uniform vec3 uFlame;
        varying vec2 vUv; varying float vSeed;
        ${AIR}
        void main() {
            vec3 skin = texture2D(uMap, vUv).rgb;
            float flicker = 0.95 + 0.05 * sin(uTime * 6.1 + vSeed * 9.0) * sin(uTime * 2.7 + vSeed);
            vec2 o = vUv - uFlame.xy;
            float hot = exp(-dot(o, o) * uFlame.z) * flicker * uLevel;
            vec3 col = skin * (dawn(vec3(0.36, 0.31, 0.37)) + vec3(1.00, 0.66, 0.34) * uLevel * 0.36 + vec3(1.15, 0.84, 0.48) * hot * 0.86);
            gl_FragColor = vec4(film(air(col)), 1.0);
            ${OUT}
        }`,
});

// ---- blossom, petals, cranes, glow ----------------------------------------------------------------------------------
const BILLBOARD = /* glsl */`
    vec4 facing(vec3 centre, vec2 q) {                                        // a card turned to whoever looks
        vec4 world = modelMatrix * vec4(centre, 1.0);
        world.xyz += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * q.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * q.y;
        return world;
    }`;

export const createBlossomMaterial = (uniforms, map) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: map } }, toneMapped: false,
    vertexShader: /* glsl */`
        attribute vec4 place, crown;                                          // centre and size; outward direction and seed
        uniform float uTime;
        varying vec2 vUv, vCard; varying vec3 vOut; varying float vSeed;
        ${PLACE} ${BILLBOARD}
        void main() {
            float s = crown.w, t = uTime * 1.1 + place.x * 0.35 + place.z * 0.22;
            vec3 at = place.xyz + vec3(sin(t) + 0.5 * sin(t * 2.3 + place.y), 0.35 * sin(t * 1.7 + 1.0), 0.0) * (0.05 + 0.04 * s);
            float a = s * 6.283 + sin(uTime * 0.9 + s * 30.0) * 0.06;
            vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy;
            vOut = crown.xyz; vSeed = s; vCard = q;
            float cell = floor(s * 3.999);
            vUv = (uv + vec2(mod(cell, 2.0), floor(cell / 2.0))) * 0.5;
            gl_Position = placed(facing(at, q * place.w));
        }`,
    fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        varying vec2 vUv, vCard; varying vec3 vOut; varying float vSeed;
        ${AIR}
        void main() {
            vec4 tex = texture2D(uMap, vUv);
            if (tex.a < 0.42) discard;
            vec3 n = normalize(vOut * 1.1 + vec3(vCard * 1.4, 0.0)), v = normalize(vAt - vEye);
            float wrap = max((dot(n, normalize(vec3(-0.35, 0.42, -0.84))) + 0.45) / 1.45, 0.0), through = pow(max(dot(v, SUN), 0.0), 3.0);
            vec3 skin = tex.rgb * mix(vec3(1.0, 0.84, 0.90), vec3(1.0, 0.97, 0.98), vSeed);
            vec3 col = skin * dawn(SUNLIGHT * (wrap * 0.62 + through * 0.34) + mix(vec3(0.56, 0.36, 0.44), vec3(0.62, 0.56, 0.80), n.y * 0.5 + 0.5));
            gl_FragColor = vec4(film(air(col)), 1.0);
            ${OUT}
        }`,
});

const PETAL = /* glsl */`
    mat3 turn(vec3 a) {
        vec3 s = sin(a), c = cos(a);
        return mat3(c.y * c.z, c.y * s.z, -s.y, s.x * s.y * c.z - c.x * s.z, s.x * s.y * s.z + c.x * c.z, s.x * c.y,
                    c.x * s.y * c.z + s.x * s.z, c.x * s.y * s.z - s.x * c.z, c.x * c.y);
    }`;
const PETAL_FRAGMENT = /* glsl */`
    varying vec2 vUv; varying vec3 vN; varying float vGold;
    ${AIR}
    void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float edge = length(p * vec2(1.35 - 0.3 * p.y, 1.0)) + 0.22 * smoothstep(0.24, 0.0, abs(p.x)) * smoothstep(0.55, 1.0, p.y);
        if (edge > 0.93 || vAt.y < ${f(WATER_Y)}) discard;
        vec3 skin = mix(vec3(0.86, 0.34, 0.46), vec3(1.0, 0.78, 0.82), smoothstep(-1.0, 0.6, p.y));
        vec3 col = skin * dawn(SUNLIGHT * (0.26 + 0.5 * abs(dot(normalize(vN), SUN))) + vec3(0.40, 0.36, 0.50));
        col = mix(col, vec3(2.6, 1.55, 0.55), vGold);
        gl_FragColor = vec4(film(air(col)), 1.0);
        ${OUT}
    }`;
/** Petals on the wind around the visitor; they dance a little faster while `uGust` is up. */
export const createPetalMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
        attribute vec4 seed; uniform float uTime;
        varying vec2 vUv; varying vec3 vN; varying float vGold;
        ${PLACE} ${PETAL}
        void main() {
            vUv = uv; vGold = 0.0;
            float t = uTime * (0.8 + seed.w * 0.6);
            vec3 box = vec3(24.0, 10.0, 22.0), middle = vec3(0.0, 2.6, -10.5);
            vec3 at = seed.xyz * box + vec3(t * 0.85 + sin(t * 0.8 + seed.x * 9.0) * 0.6, -t * 0.36 + sin(t * 0.5 + seed.z * 9.0) * 0.5, t * 0.22 + cos(t * 0.6 + seed.y * 9.0) * 0.5);
            at = mod(at, box) - box * 0.5 + middle;
            mat3 m = turn(vec3(t * 1.7, t * 1.2, t * 0.8) + seed.xyz * 20.0);
            vec3 q = position; q.z = dot(q.xy, q.xy) * 0.7;
            vN = m * normalize(vec3(-q.xy * 1.4, 1.0));
            gl_Position = placed(modelMatrix * vec4(at + m * q * (0.05 + seed.w * 0.06) * smoothstep(1.2, 3.0, length(at)), 1.0));
        }`,
    fragmentShader: PETAL_FRAGMENT,
});
/** Petals and sparks thrown up from a chosen lantern. uBurst: place and seconds since. */
export const createBurstMaterial = (uniforms, burst) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uBurst: { value: burst } }, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
        attribute vec4 seed; uniform vec4 uBurst;
        varying vec2 vUv; varying vec3 vN; varying float vGold;
        ${PLACE} ${PETAL}
        void main() {
            vUv = uv; vGold = step(0.62, seed.w);
            float t = uBurst.w, a = seed.x * 6.283, slow = (1.0 - exp(-t * 2.4)) / 2.4;
            vec3 speed = vec3(cos(a) * (1.2 + seed.y * 3.2), 2.6 + seed.z * 5.0, sin(a) * (0.8 + seed.y * 2.0) + 0.6);
            vec3 at = uBurst.xyz + speed * slow + vec3(sin(t * 2.0 + a) * 0.25 * t + t * 0.4, -0.32 * t * t * (1.0 - 0.6 * vGold), 0.0);
            mat3 m = turn(vec3(t * 4.0, t * 3.0, t * 2.0) + seed.xyz * 20.0);
            vec3 q = position; q.z = dot(q.xy, q.xy) * 0.7;
            vN = m * normalize(vec3(-q.xy * 1.4, 1.0));
            float size = mix(0.10 + seed.y * 0.07, 0.035, vGold) * smoothstep(0.0, 0.12, t) * smoothstep(3.6, 2.0, t + seed.z * 0.6);
            gl_Position = placed(modelMatrix * vec4(at + m * q * size, 1.0));
        }`,
    fragmentShader: PETAL_FRAGMENT,
});

/** A crane beating its wings, cut from the corridor's painting, dark against the evening. */
export const createCraneMaterial = (uniforms, map) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: map } }, toneMapped: false, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
        uniform float uTime; varying vec2 vUv;
        ${PLACE}
        void main() {
            vUv = uv;
            float phase = uTime * 3.1 + float(gl_InstanceID) * 1.9, beat = sin(phase);
            vec3 q = position;
            float wing = max(q.y + 0.16, 0.0);                                // everything above the back is wing
            q.y = q.y - wing + wing * (0.35 + 0.65 * beat) - beat * 0.05;
            q.z += wing * (1.0 - abs(beat)) * 0.5;
            gl_Position = placed(modelMatrix * instanceMatrix * vec4(q, 1.0));
        }`,
    fragmentShader: /* glsl */`
        uniform sampler2D uMap; varying vec2 vUv;
        ${AIR}
        void main() {
            vec4 tex = texture2D(uMap, vUv);
            if (tex.a < 0.08) discard;
            gl_FragColor = vec4(air(dawn(tex.rgb * vec3(0.86, 0.66, 0.68))), tex.a);
            ${OUT}
        }`,
});

/** Soft light around flames. Instance attribute `place`: centre, size (0 hides it). */
export const createHaloMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
        attribute vec4 place; varying vec2 vUv;
        ${PLACE} ${BILLBOARD}
        void main() { vUv = uv - 0.5; gl_Position = placed(facing(place.xyz, position.xy * place.w)); }`,
    fragmentShader: /* glsl */`
        varying vec2 vUv;
        ${AIR}
        void main() {
            float r = length(vUv) * 2.0, a = max(1.0 - r, 0.0);
            gl_FragColor = vec4(${c('#ff9d45')} * a * a * a * 0.62, 1.0);
            ${OUT}
        }`,
});
