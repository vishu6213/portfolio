import * as THREE from 'three';
import { DAYTIME } from '../../../../utils/daytime';
import { HAS_LAMPLIGHT, IS_NIGHT, LOOK, vec3 } from './gardenLooks';

/** Layout of the garden, in world units. The corridor starts at z = 22, its floor at y = -1.75. */
export const WATER_Y = -2.5;
export const PATH_Y = -1.75;
export const DOOR = { z: 26.1, halfW: 2.1, top: 1.75 };
export const GATES = { first: 75, gap: 5.6, count: 8 };
export const SUN_DIR = new THREE.Vector3(...LOOK.sun).normalize();            // by day the corridor's sun: high on the left

export const SPLASHES = 6;

export const createUniforms = (textures) => ({
    uTime: { value: 0 },
    uBloom: { value: 0 },                                                    // the first burst of blossom, 0..1
    uSun: { value: SUN_DIR },
    uRise: { value: new Float32Array(GATES.count).fill(1) },
    uEye: { value: new THREE.Vector3(0, 0, 90) },                             // the visitor, also while the mirror or the shadows are drawn
    uSplash: { value: Array.from({ length: SPLASHES }, () => new THREE.Vector4(0, 0, 99, 0)) },   // x, z, age, strength
    uShadow: { value: null },
    uFbm: { value: null },                                                   // drifting noise, painted once at the start
    uShadowMatrix: { value: new THREE.Matrix4() },
    uClouds: { value: textures.clouds },
    uHills: { value: textures.hills },
});

const f = (n) => n.toFixed(3);

export const NOISE = /* glsl */`
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
    }
    float fbm(vec2 p) {
        float a = 0.5, s = 0.0;
        for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= 0.5; }
        return s;
    }
`;

const FBM_SIZE = 32;
/** The same noise, read from the picture of it: one look instead of five rounds of arithmetic for every pixel. */
const FBM_MAP = /* glsl */`
    uniform sampler2D uFbm;
    float fbmAt(vec2 p) { return texture2D(uFbm, p / ${f(FBM_SIZE)}).r; }
    float fbmSharp(vec2 p) { return textureLod(uFbm, p / ${f(FBM_SIZE)}, 0.0).r; }
`;
/** Paints that picture: a tile that repeats without a seam. */
export const createFbmMaterial = () => new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
        varying vec2 vUv;
        ${NOISE}
        void main() {
            const float size = ${f(FBM_SIZE)}, seam = 0.2;
            vec2 p = vUv * size, w = smoothstep(1.0 - seam, 1.0, vUv);
            float a = (1.0 - w.x) * (1.0 - w.y), b = w.x * (1.0 - w.y), c = (1.0 - w.x) * w.y, d = w.x * w.y;
            float mean = 0.484, v = a * (fbm(p) - mean) + b * (fbm(p - vec2(size, 0.0)) - mean) + c * (fbm(p - vec2(0.0, size)) - mean) + d * (fbm(p - size) - mean);
            gl_FragColor = vec4(mean + v / sqrt(a * a + b * b + c * c + d * d), 0.0, 0.0, 1.0);
        }`,
});

/** Share of the sun that reaches a point; the graphics card blends the edges of the shadow itself. */
const SHADE = /* glsl */`
    uniform sampler2DShadow uShadow;
    uniform mat4 uShadowMatrix;
    float sunlit(vec3 world, vec3 n, float spread) {
        vec3 c = (uShadowMatrix * vec4(world + n * 0.07, 1.0)).xyz;
        vec2 e = min(c.xy, 1.0 - c.xy);
        float inside = smoothstep(0.0, 0.06, min(e.x, e.y)) * step(c.z, 1.0);
        if (inside <= 0.0) return 1.0;
        vec2 t = spread / vec2(textureSize(uShadow, 0));
        c.z -= 0.0016;
        float lit = textureLod(uShadow, c, 0.0) * 0.2
            + (textureLod(uShadow, c + vec3(t.x, t.y * 0.4, 0.0), 0.0) + textureLod(uShadow, c + vec3(-t.x, -t.y * 0.4, 0.0), 0.0)
            + textureLod(uShadow, c + vec3(-t.x * 0.4, t.y, 0.0), 0.0) + textureLod(uShadow, c + vec3(t.x * 0.4, -t.y, 0.0), 0.0)) * 0.2;
        return mix(1.0, lit, inside);
    }
    float sunlit(vec3 world, vec3 n) { return sunlit(world, n, 1.2); }
`;

/** Haze with distance, sun shadows, and the soft shoulder that keeps sunlit colours from clipping. */
export const AIR = /* glsl */`
    uniform float uTime;
    uniform vec3 uSun;
    ${SHADE}
    const vec3 SUNLIGHT = ${vec3(LOOK.sunlight)}, AMBIENT = ${vec3(LOOK.ambient)};
    ${HAS_LAMPLIGHT ? /* glsl */`
    uniform vec3 uEye;
    /** The two lanterns of the nearest gate shine on what is around them; by dusk they light up as the visitor comes near. */
    vec3 lamplight(vec3 world, vec3 n) {
        float k = clamp(floor((${f(GATES.first)} - world.z) / ${f(GATES.gap)} + 0.5), 0.0, ${f(GATES.count - 1)}), at = ${f(GATES.first)} - k * ${f(GATES.gap)};
        vec3 a = vec3(-1.62, 0.42, at) - world, b = vec3(1.62, 0.42, at) - world;
        float ra = dot(a, a), rb = dot(b, b);
        float light = (0.35 + 0.65 * max(dot(n, a) / sqrt(ra + 0.01), 0.0)) / (0.5 + ra) + (0.35 + 0.65 * max(dot(n, b) / sqrt(rb + 0.01), 0.0)) / (0.5 + rb);
        return vec3(1.0, 0.56, 0.24) * light * ${f(LOOK.lamps)} * ${IS_NIGHT ? '1.0' : 'smoothstep(16.0, 9.0, uEye.z - at)'};
    }` : 'vec3 lamplight(vec3 world, vec3 n) { return vec3(0.0); }'}
    vec3 film(vec3 c) { return c * (1.0 + c * 0.14) / (1.0 + c * 0.52); }
    vec3 air(vec3 col, vec3 world) {
        vec3 v = world - cameraPosition;
        float d = length(v);
        float toSun = max(dot(v / max(d, 0.001), normalize(vec3(uSun.x, 0.1, uSun.z))), 0.0);
        vec3 haze = mix(${vec3(LOOK.haze)}, ${vec3(LOOK.hazeSun)}, 0.18 + 0.6 * toSun * toSun);
        float low = exp(-max(world.y - ${f(WATER_Y)}, 0.0) * 0.45);
        return mix(col, haze, (1.0 - exp(-max(d - 13.0, 0.0) * (0.0042 + ${f(0.0062 * LOOK.mist)} * low))) * 0.85);
    }
`;

/**
 * Puts a standard material into this garden: sun, shadow and haze are worked out here, without scene lights.
 * userData: `glow` own light, `head` declarations, `vertex` moves `transformed`, `fragment` runs first, `uniforms` for them.
 */
export const outdoors = (material, uniforms) => {
    material.fog = false;
    material.toneMapped = false;
    const { shifted = false, glow = 0, head = '', vertex = '', fragment = '', uniforms: extra = {} } = material.userData;
    material.userData = {};
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms, { uGlow: { value: glow } }, extra);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\nvarying vec3 vWorldAt;\n${shifted ? 'attribute vec2 shift;' : ''}${vertex ? `uniform float uTime;\n${head}` : ''}`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
            .replace('#include <uv_vertex>', `#include <uv_vertex>\n${shifted ? 'vMapUv += shift;\n#ifdef USE_BUMPMAP\nvBumpMapUv += shift;\n#endif' : ''}`)
            .replace('#include <project_vertex>', `#include <project_vertex>
                vec4 worldAt = vec4(transformed, 1.0);
                #ifdef USE_INSTANCING
                    worldAt = instanceMatrix * worldAt;
                #endif
                vWorldAt = (modelMatrix * worldAt).xyz;`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\nvarying vec3 vWorldAt;\nuniform float uGlow;\n${AIR}\n${head}`)
            .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${fragment}`)
            .replace('#include <opaque_fragment>', `
                vec3 n3 = inverseTransformDirection(normal, viewMatrix);
                vec3 v3 = normalize(cameraPosition - vWorldAt);
                float facing = max(dot(n3, uSun), 0.0);
                float light = facing > 0.0 ? facing * sunlit(vWorldAt, n3) : 0.0;
                float gloss = pow(max(dot(n3, normalize(uSun + v3)), 0.0), mix(160.0, 12.0, roughnessFactor)) * mix(0.9, 0.05, roughnessFactor);
                float wet = smoothstep(0.55, 0.0, vWorldAt.y - ${f(WATER_Y)});
                outgoingLight += SUNLIGHT * light * (diffuseColor.rgb + gloss) + lamplight(vWorldAt, n3) * diffuseColor.rgb;
                // under the temple roof the light is the corridor's: warm, thrown back by wood and paper
                float porch = smoothstep(${f(DOOR.z + 7)}, ${f(DOOR.z + 2.5)}, vWorldAt.z) * step(vWorldAt.y, 5.0);
                outgoingLight = mix(outgoingLight, outgoingLight * vec3(1.0, 0.72, 0.5), porch * 0.8);
                outgoingLight += diffuseColor.rgb * mix(mix(vec3(0.34, 0.27, 0.22), vec3(0.24, 0.24, 0.28), n3.y * 0.5 + 0.5) * AMBIENT, vec3(1.0, 0.74, 0.52), porch);          // bounce from wood, water and sky
                outgoingLight *= 1.0 - 0.4 * wet;
                outgoingLight += diffuseColor.rgb * uGlow * ${f(LOOK.glow)};
                outgoingLight = film(air(outgoingLight, vWorldAt));
                #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `garden-${DAYTIME}${shifted ? '-shift' : ''}${head}${vertex}${fragment}`;
    return material;
};

/** What stands in the sky besides clouds: the low sun of the evening, or the moon and the stars. */
const LIGHTS_IN_THE_SKY = {
    evening: /* glsl */`
        col += vec3(1.0, 0.62, 0.28) * pow(toSun, 900.0) * 1.2;
        col = mix(col, vec3(1.0, 0.90, 0.66), smoothstep(0.99925, 0.99945, toSun));`,
    night: /* glsl */`
        for (int layer = 0; layer < 2; layer++) {
            float fine = layer == 0 ? 46.0 : 95.0;
            vec2 q = vec2(az * fine, el * fine * 1.05), cell = floor(q);
            float h = hash(cell + float(layer) * 31.7), size = mix(0.05, 0.13, hash(cell + 5.2));
            vec2 o = fract(q) - 0.5 - (vec2(hash(cell + 1.3), hash(cell + 9.1)) - 0.5) * 0.7;
            float star = smoothstep(size, 0.0, length(o)) * step(layer == 0 ? 0.80 : 0.72, h);
            col += mix(vec3(0.70, 0.82, 1.0), vec3(1.0, 0.86, 0.70), hash(cell + 3.3)) * star * (0.62 + 0.38 * sin(uTime * (0.8 + h * 2.0) + h * 60.0)) * smoothstep(0.05, 0.30, el) * (layer == 0 ? 1.1 : 0.5);
        }
        // the milky way, a faint band across the sky
        float band = exp(-pow((el - 0.55 - az * 0.42) * 3.4, 2.0));
        col += vec3(0.050, 0.058, 0.110) * band * (0.35 + 1.1 * fbmSharp(vec2(az * 5.0, el * 6.0))) * smoothstep(0.08, 0.4, el);
        // the moon: a bright disc with its grey seas
        vec3 across = normalize(cross(uSun, vec3(0.0, 1.0, 0.0))), up = cross(across, uSun);
        vec2 m = vec2(dot(dir, across), dot(dir, up)) / 0.062;
        float r = length(m) + (1.0 - step(0.0, toSun)) * 9.0, disc = smoothstep(1.0, 0.95, r);
        float seas = smoothstep(0.42, 0.66, fbmSharp(m * 1.3 + 4.7)) * 0.30 + (fbmSharp(m * 4.5) - 0.5) * 0.16;
        col = mix(col, vec3(0.98, 0.96, 0.88) * (1.0 - seas) * (0.80 + 0.20 * sqrt(max(1.0 - r * r, 0.0))), disc);
        col += vec3(0.42, 0.54, 0.86) * (exp(-max(r - 1.0, 0.0) * 1.1) * 0.20) * (1.0 - disc);`,
}[DAYTIME] ?? '';

/** The corridor's own painted sky, seen by view direction: same blues, clouds and pink hills, plus the snow peak. */
const SKY = /* glsl */`
    ${FBM_MAP}
    uniform sampler2D uClouds, uHills;
    vec3 over(vec4 top, vec3 under) { return mix(under, top.rgb, top.a); }
    vec4 cloudRow(float az, float el, float base, float width, float drift) {
        float v = (el - base) / (width * 0.39);
        vec4 c = textureGrad(uClouds, vec2(az / width + uTime * drift, clamp(v, 0.004, 0.996)), vec2(dFdx(az) / width, 0.0), vec2(0.0, dFdy(v)));
        c.a *= step(v, 0.996) * step(0.0, v);
        c.rgb = c.rgb * ${vec3(LOOK.clouds)} + ${vec3(LOOK.cloudGlow)};
        return c;
    }
    vec3 sky(vec3 dir) {
        float flat2 = max(length(dir.xz), 0.05), el = dir.y / flat2, az = atan(-dir.x, -dir.z);
        vec3 col = mix(${vec3(LOOK.sky[0])}, ${vec3(LOOK.sky[1])}, smoothstep(0.0, 0.5, el));
        col = mix(col, ${vec3(LOOK.sky[2])}, smoothstep(0.4, 1.4, el));
        float toSun = max(dot(dir, uSun), 0.0);
        col += ${vec3(LOOK.warmth)} * (pow(toSun, 6.0) * 0.18 + pow(toSun, 90.0) * ${IS_NIGHT ? '0.10' : '0.6'});
        ${LIGHTS_IN_THE_SKY}

        // high thin cloud
        vec2 p = dir.xz / (max(dir.y, 0.0) + 0.22) * vec2(0.9, 1.7) + vec2(uTime * 0.005, 0.0);
        if (el > 0.1) col = mix(col, ${vec3(LOOK.thin)}, smoothstep(0.5, 0.95, fbmSharp(p + fbmSharp(p * 1.5) * 0.8)) * 0.55 * smoothstep(0.1, 0.4, el));

        vec4 far = cloudRow(az + 1.9, el, 0.10, 0.5, 0.0009);
        far.a *= 0.7;
        col = over(far, col);
        col = over(cloudRow(az + 0.4, el, 0.045, 0.95, 0.0014), col);

        // the snow peak
        float px = az - 0.01 - clamp(cameraPosition.x, -8.0, 8.0) * 0.016, side = abs(px);
        float slope = 0.40 * exp(-side * 3.1) - 0.055 + 0.006 * noise(vec2(az * 60.0, 1.0));
        slope = min(slope, 0.318 + 0.008 * noise(vec2(az * 90.0, 4.0)));
        float body = smoothstep(slope + 0.0022, slope - 0.0022, el);
        if (body > 0.0) {
            float ridge = fbmSharp(vec2(px * 34.0 / (0.25 + (0.42 - el) * 2.2), el * 7.0));
            float snow = smoothstep(-0.02, 0.05, el - 0.185 - (ridge - 0.5) * 0.19);
            float lee = smoothstep(-0.05, 0.10, px + (ridge - 0.5) * 0.12);
            vec3 stone = mix(vec3(0.10, 0.21, 0.45), vec3(0.24, 0.38, 0.62), ridge);
            vec3 white = mix(vec3(0.62, 0.74, 0.93), vec3(1.0, 0.975, 0.95), lee);
            vec3 peak = mix(mix(stone * 0.92, stone * 1.12, lee), white, snow);
            col = mix(col, mix(peak * ${vec3(LOOK.peak ?? LOOK.hills)}, ${vec3(DAYTIME === 'day' ? [0.70, 0.83, 0.96] : LOOK.haze)}, smoothstep(0.24, 0.04, el) * 0.55), body);
        }

        float v = (el - 0.165) / 0.30 + 1.0;
        vec4 hills = textureGrad(uHills, vec2(az / 1.2 + 0.2, clamp(v, 0.004, 0.996)), vec2(dFdx(az) / 1.2, 0.0), vec2(0.0, dFdy(v)));
        hills.a *= step(v, 0.996);
        hills.rgb *= ${vec3(LOOK.hills)};
        col = over(hills, col);
        col = mix(col, ${vec3(LOOK.rim)}, ${f(LOOK.rimShare)} * smoothstep(0.16, -0.02, el));
        return col;
    }
`;

export const COLOR_OUT = '\n#include <colorspace_fragment>\n';                      // an include must start its line
const WORLD_VERTEX = /* glsl */`
    varying vec3 vWorldAt;
    void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorldAt = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
    }
`;

/** Painted by view direction alone, so any surface wearing it looks like open sky. */
export const createSkyMaterial = (uniforms, extra) => new THREE.ShaderMaterial({
    uniforms, vertexShader: WORLD_VERTEX, toneMapped: false,
    fragmentShader: `varying vec3 vWorldAt; ${NOISE} ${AIR} ${SKY}
        void main() { gl_FragColor = vec4(sky(normalize(vWorldAt - cameraPosition)), 1.0); ${COLOR_OUT} }`,
    ...extra,
});

/** Clear lake water: mirror image, sun sparkle, rings around rising gates and rafts of fallen petals. */
export const createWaterMaterial = (uniforms, mirror, matrix) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, mirror: { value: mirror }, mirrorMatrix: { value: matrix } },
    toneMapped: false,
    vertexShader: /* glsl */`
        uniform mat4 mirrorMatrix;
        varying vec4 vMirror;
        varying vec3 vWorldAt;
        void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            vWorldAt = w.xyz;
            vMirror = mirrorMatrix * w;
            gl_Position = projectionMatrix * viewMatrix * w;
        }
    `,
    fragmentShader: /* glsl */`
        uniform sampler2D mirror;
        uniform float uRise[${GATES.count}];
        uniform vec4 uSplash[${SPLASHES}];
        varying vec4 vMirror;
        varying vec3 vWorldAt;
        ${NOISE} ${FBM_MAP} ${AIR}
        float swell(vec2 p) {
            float t = uTime;
            float h = noise(p * 0.7 + vec2(t * 0.2, t * 0.13)) * 0.6 + noise(p * vec2(2.3, 1.5) - vec2(t * 0.3, -t * 0.34)) * 0.24
                    + noise(p * vec2(6.5, 4.3) + vec2(-t * 0.6, t * 0.5)) * 0.08;
            float at = (${f(GATES.first)} - p.y) / ${f(GATES.gap)};
            int k = int(clamp(floor(at + 0.5), 0.0, ${f(GATES.count - 1)}));
            float moving = uRise[k] * (1.0 - uRise[k]) * 4.0;
            for (int s = -1; s <= 1; s += 2) {                       // rings around the gate's two feet
                float r = length(p - vec2(float(s) * 2.42, ${f(GATES.first)} - float(k) * ${f(GATES.gap)}));
                h += sin(r * 9.0 - t * 5.0) * exp(-r * 1.1) * (0.03 + 0.5 * moving);
            }
            for (int i = 0; i < ${SPLASHES}; i++) {                 // a ring running outward from each splash
                vec4 s = uSplash[i];
                if (s.w <= 0.0) continue;
                float r = length(p - s.xy) - s.z * 1.9;
                h += sin(r * 9.0) * exp(-r * r * 2.2 - s.z * 1.1) * s.w;
            }
            return h;
        }
        // petals adrift: rgb + cover
        vec4 petals(vec2 p, float d) {
            vec2 flow = p + vec2(uTime * 0.05, uTime * 0.03) + (noise(p * 0.8 + uTime * 0.07) - 0.5) * 0.35;
            float raft = smoothstep(0.50, 0.80, fbmAt(flow * vec2(0.42, 0.2)) + 0.16 * smoothstep(3.0, 8.0, abs(p.x)));
            float want = 0.03 + raft * 0.75;
            float cover = 0.0, tone = 0.5;
            for (int layer = 0; layer < 2; layer++) {
                vec2 q = flow * (5.5 + float(layer) * 2.7) + float(layer) * 17.3;
                vec2 cell = floor(q);
                float h = hash(cell + 1.7), a = h * 40.0;
                vec2 o = fract(q) - 0.5 - (vec2(hash(cell + 4.1), hash(cell + 8.3)) - 0.5) * 0.45;
                o = mat2(cos(a), -sin(a), sin(a), cos(a)) * o;
                float w = fwidth(q.x) + fwidth(q.y);
                float shape = length(o * vec2(1.7, 1.0) * (1.0 + 0.5 * o.y)) - 0.23;
                float hit = smoothstep(w, -w * 0.4, shape) * step(hash(cell + 2.9), want);
                if (hit > cover) { cover = hit; tone = h; }
            }
            cover = mix(cover, want * 0.42, smoothstep(14.0, 32.0, d));
            return vec4(mix(vec3(0.93, 0.55, 0.67), vec3(1.0, 0.84, 0.88), tone), cover);
        }
        void main() {
            vec3 v = cameraPosition - vWorldAt;
            float d = length(v);
            v /= d;
            vec2 p = vWorldAt.xz;
            float e = 0.03 + d * 0.002, h = swell(p), calm = 1.0 / (1.0 + d * 0.03);
            vec3 n = normalize(vec3((h - swell(p + vec2(e, 0.0))) / e * 0.10 * calm, 1.0, (h - swell(p + vec2(0.0, e))) / e * 0.10 * calm));

            vec2 uv = vMirror.xy / vMirror.w + n.xz * vec2(0.2, 0.42) * (0.35 + 0.65 * calm);
            vec3 seen = texture2D(mirror, clamp(uv, 0.002, 0.998)).rgb;
            float fresnel = 0.10 + 0.86 * pow(1.0 - max(dot(v, n), 0.0), 3.2);
            float lit = sunlit(vWorldAt, vec3(0.0, 1.0, 0.0));
            float shore = smoothstep(3.2, 6.6, abs(p.x));
            vec3 deep = mix(vec3(0.012, 0.135, 0.20), vec3(0.06, 0.30, 0.29), shore) * (0.55 + 0.55 * lit) * ${vec3(LOOK.water)};
            deep += vec3(0.03, 0.07, 0.06) * ${vec3(LOOK.water)} * smoothstep(0.55, 0.85, noise(p * 1.6 + n.xz * 6.0 + uTime * 0.1)) * lit;
            vec3 col = mix(deep, seen, fresnel);

            // sparkle where a ripple tips toward the sun
            vec2 g = floor(p * 14.0);
            float twinkle = step(0.965, hash(g + floor(uTime * 5.0 + hash(g) * 9.0) * 0.13));
            col += ${vec3(DAYTIME === 'day' ? [1.0, 0.94, 0.8] : LOOK.sunlight.map((v) => v * 0.45))} * twinkle * smoothstep(0.62, 0.9, h) * lit * smoothstep(34.0, 6.0, d) * 0.7;
            col += ${vec3(DAYTIME === 'day' ? [1.0, 0.92, 0.78] : LOOK.sunlight.map((v) => v * 0.45))} * pow(max(dot(normalize(n * vec3(2.0, 1.0, 2.0)), normalize(v + uSun)), 0.0), 380.0) * 0.8 * lit;

            vec4 raft = petals(p + n.xz * 0.35, d);
            col = mix(col, film(raft.rgb * ${DAYTIME === 'day' ? '(0.42 + 0.75 * lit)' : '(AMBIENT * 0.5 + SUNLIGHT * 0.32 * lit + lamplight(vWorldAt, vec3(0.0, 1.0, 0.0)))'}), raft.a);
            gl_FragColor = vec4(air(col, vWorldAt), 1.0);
            ${COLOR_OUT}
        }
    `,
});

/** Banks: grass, sand at the shore, and a pink carpet under the trees. */
export const createBankMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, toneMapped: false,
    vertexShader: /* glsl */`
        varying vec3 vWorldAt, vN;
        void main() { vN = normal; vWorldAt = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */`
        varying vec3 vWorldAt, vN;
        ${NOISE} ${FBM_MAP} ${AIR}
        void main() {
            vec2 p = vWorldAt.xz;
            float up = vWorldAt.y - ${f(WATER_Y)};
            float broad = fbmAt(p * 0.35), fine = fbmAt(p * 5.0), d = distance(vWorldAt, cameraPosition);
            vec3 n = normalize(vN + vec3(noise(p * 9.0) - 0.5, 0.0, noise(p * 9.0 + 7.0) - 0.5) * 0.7);
            vec3 grass = mix(vec3(0.055, 0.125, 0.035), vec3(0.17, 0.25, 0.07), broad) * (0.6 + 0.8 * fine);
            vec3 sand = mix(vec3(0.32, 0.25, 0.18), vec3(0.5, 0.42, 0.32), fine);
            vec3 col = mix(sand, grass, smoothstep(0.16, 0.42, up + (broad - 0.5) * 0.4));
            // fallen petals
            vec2 q = p * 5.6, cell = floor(q);
            float a = hash(cell) * 40.0;
            vec2 o = mat2(cos(a), -sin(a), sin(a), cos(a)) * (fract(q) - 0.5 - (vec2(hash(cell + 2.2), hash(cell + 7.7)) - 0.5) * 0.6);
            float want = smoothstep(0.30, 0.62, fbmAt(p * 0.4 + 9.0));
            float petal = smoothstep(0.21, 0.13, length(o * vec2(1.6, 1.0))) * step(hash(cell + 3.3), want);
            petal = mix(petal, want * 0.45, smoothstep(10.0, 24.0, d)) * smoothstep(0.1, 0.35, up);
            col = mix(col, mix(vec3(0.80, 0.42, 0.53), vec3(0.95, 0.74, 0.79), hash(cell + 6.0)), petal * 0.9);
            float light = max(dot(n, uSun), 0.0) * sunlit(vWorldAt, vec3(0.0, 1.0, 0.0));
            col *= SUNLIGHT * light + vec3(0.40, 0.48, 0.60) * AMBIENT + lamplight(vWorldAt, n);
            col *= mix(0.55, 1.0, smoothstep(0.0, 0.22, up));
            gl_FragColor = vec4(film(air(col, vWorldAt)), 1.0);
            ${COLOR_OUT}
        }
    `,
});

export const SWAY = /* glsl */`
    vec3 sway(vec3 at, float amount) {
        float t = uTime * 1.1 + at.x * 0.35 + at.z * 0.22;
        return vec3(sin(t) + 0.5 * sin(t * 2.3 + at.y), 0.35 * sin(t * 1.7 + 1.0), cos(t * 0.8) * 0.6) * amount;
    }
`;

/**
 * Clouds of blossom on the 3D trees: cards that always face the viewer, each lit as part of its
 * tree's round crown. They open as the camera comes nearer. `depthOnly` draws them into the shadow map.
 */
export const createBlossomMaterial = (uniforms, map, depthOnly) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: map } },
    toneMapped: false,
    vertexShader: /* glsl */`
        attribute vec4 place;                                        // centre, size
        attribute vec4 crown;                                        // outward direction, seed
        attribute vec2 tree;                                         // z of the trunk, depth inside the crown
        uniform float uTime, uBloom;
        uniform vec3 uEye;
        varying vec2 vUv, vCard;
        varying vec3 vWorldAt, vOut, vRight, vUp;
        varying float vSeed, vInner;
        ${SWAY}
        void main() {
            float s = crown.w;
            float away = uEye.z - tree.x;
            float wave = clamp(uBloom * 2.4 - away / 60.0 - s * 0.35, 0.0, 1.0);
            float open = wave * wave * (3.0 - 2.0 * wave) * mix(0.62, 1.0, smoothstep(34.0 + s * 8.0, 15.0 + s * 8.0, away));
            vec3 c = place.xyz + sway(place.xyz, 0.045 + 0.03 * s);
            float a = s * 6.283 + sin(uTime * 0.9 + s * 30.0) * 0.05;
            vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * place.w * open;
            vRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            vWorldAt = c + vRight * q.x + vUp * q.y;
            vOut = crown.xyz; vSeed = s; vInner = tree.y;
            vCard = q / max(place.w, 0.001);
            float cell = floor(s * 3.999);
            vUv = (uv + vec2(mod(cell, 2.0), floor(cell / 2.0))) * 0.5;
            gl_Position = projectionMatrix * viewMatrix * vec4(vWorldAt, 1.0);
        }
    `,
    fragmentShader: depthOnly ? /* glsl */`
        uniform sampler2D uMap;
        varying vec2 vUv;
        void main() { if (texture2D(uMap, vUv).a < 0.4) discard; gl_FragColor = vec4(1.0); }
    ` : /* glsl */`
        uniform sampler2D uMap;
        varying vec2 vUv, vCard;
        varying vec3 vWorldAt, vOut, vRight, vUp;
        varying float vSeed, vInner;
        ${AIR}
        void main() {
            vec4 tex = texture2D(uMap, vUv);
            if (tex.a < 0.42) discard;
            vec3 n = normalize(vOut * 1.1 + vRight * vCard.x * 1.4 + vUp * vCard.y * 1.4);
            vec3 v = normalize(vWorldAt - cameraPosition);
            float lit = sunlit(vWorldAt, uSun * 9.0 + n * 3.0, 11.0);                    // soft, or each card would draw its outline
            float wrap = max((dot(n, uSun) + 0.35) / 1.35, 0.0);
            float through = pow(max(dot(v, uSun), 0.0), 3.0) * 0.6;                       // petals glow against the sun
            vec3 skylight = mix(vec3(0.66, 0.50, 0.62), vec3(0.86, 0.84, 0.98), n.y * 0.5 + 0.5) * mix(0.62, 1.0, vInner) * AMBIENT;
            vec3 skin = tex.rgb * mix(vec3(1.0, 0.86, 0.91), vec3(1.0, 0.98, 0.98), vSeed);
            vec3 col = skin * (SUNLIGHT * (wrap * 0.78 + through) * (0.22 + 0.78 * lit) + skylight + lamplight(vWorldAt, n));
            gl_FragColor = vec4(film(air(col, vWorldAt)), 1.0);
            ${COLOR_OUT}
        }
    `,
});

/** Tufts of grass along the shore. */
export const createGrassMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
        attribute vec4 place;                                        // root, height
        attribute float seed;
        uniform float uTime;
        varying vec3 vWorldAt; varying float vUpTo, vSeed;
        ${SWAY}
        void main() {
            float a = seed * 6.283;
            vec3 q = position * vec3(1.0, place.w, 1.0);
            q.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * q.xz;
            vUpTo = position.y; vSeed = seed;
            vWorldAt = place.xyz + q + sway(place.xyz * 2.0, 0.05) * position.y * position.y;
            gl_Position = projectionMatrix * viewMatrix * vec4(vWorldAt, 1.0);
        }
    `,
    fragmentShader: /* glsl */`
        varying vec3 vWorldAt; varying float vUpTo, vSeed;
        ${AIR}
        void main() {
            vec3 col = mix(vec3(0.05, 0.13, 0.03), mix(vec3(0.27, 0.42, 0.09), vec3(0.42, 0.45, 0.14), vSeed), vUpTo);
            col *= SUNLIGHT * 0.62 * sunlit(vWorldAt, vec3(0.0, 1.0, 0.0)) + vec3(0.38, 0.46, 0.52) * AMBIENT + lamplight(vWorldAt, vec3(0.0, 1.0, 0.0));
            gl_FragColor = vec4(film(air(col, vWorldAt)), 1.0);
            ${COLOR_OUT}
        }
    `,
});

/** Petals tumbling through the air around the camera, moved entirely on the GPU. */
export const createPetalMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms, toneMapped: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
        attribute vec4 seed;
        uniform float uTime;
        varying vec2 vUv; varying vec3 vWorldAt, vN;
        mat3 turn(vec3 a) {
            vec3 s = sin(a), c = cos(a);
            return mat3(c.y * c.z, c.y * s.z, -s.y, s.x * s.y * c.z - c.x * s.z, s.x * s.y * s.z + c.x * c.z, s.x * c.y,
                        c.x * s.y * c.z + s.x * s.z, c.x * s.y * s.z - s.x * c.z, c.x * c.y);
        }
        void main() {
            vUv = uv;
            float t = uTime * (0.8 + seed.w * 0.6);
            vec3 box = vec3(24.0, 10.0, 28.0);
            vec3 at = seed.xyz * box + vec3(t * 0.75 + sin(t * 0.8 + seed.x * 9.0) * 0.6, -t * 0.42, t * 0.2 + cos(t * 0.6 + seed.y * 9.0) * 0.5);
            vec3 base = vec3(cameraPosition.x, 0.0, cameraPosition.z - 12.0);
            at = mod(at - base, box) - box * 0.5 + base;
            at.y += 2.4;
            mat3 m = turn(vec3(t * 1.7, t * 1.2, t * 0.8) + seed.xyz * 20.0);
            vec3 q = position; q.z = dot(q.xy, q.xy) * 0.7;           // cupped
            vN = m * normalize(vec3(-q.xy * 1.4, 1.0));
            float inside = step(${f(DOOR.z + 0.4)}, at.z);
            vWorldAt = at + m * q * (0.05 + seed.w * 0.05) * smoothstep(0.8, 2.6, distance(at, cameraPosition)) * inside;
            gl_Position = projectionMatrix * viewMatrix * vec4(vWorldAt, 1.0);
        }
    `,
    fragmentShader: /* glsl */`
        varying vec2 vUv; varying vec3 vWorldAt, vN;
        ${AIR}
        void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float edge = length(p * vec2(1.35 - 0.3 * p.y, 1.0)) + 0.22 * smoothstep(0.24, 0.0, abs(p.x)) * smoothstep(0.55, 1.0, p.y);
            if (edge > 0.93 || vWorldAt.y < ${f(WATER_Y)}) discard;
            vec3 skin = mix(vec3(0.82, 0.32, 0.45), vec3(0.98, 0.76, 0.82), smoothstep(-1.0, 0.6, p.y));
            vec3 col = skin * (SUNLIGHT * (0.18 + 0.55 * abs(dot(normalize(vN), uSun))) + vec3(0.42, 0.42, 0.52) * AMBIENT + lamplight(vWorldAt, normalize(vN)));
            gl_FragColor = vec4(film(air(col, vWorldAt)), 1.0);
            ${COLOR_OUT}
        }
    `,
});

/** A crane beating its wings, cut from the corridor's painting. */
export const createCraneMaterial = (uniforms, map) => new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: map } },
    toneMapped: false, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
        uniform float uTime;
        varying vec2 vUv; varying vec3 vWorldAt;
        void main() {
            vUv = uv;
            float phase = uTime * 3.4 + instanceMatrix[3].z, beat = sin(phase);
            vec3 q = position;
            float wing = max(q.y + 0.16, 0.0);                         // everything above the back is wing
            q.y = q.y - wing + wing * (0.35 + 0.65 * beat) - beat * 0.05;
            q.z += wing * (1.0 - abs(beat)) * 0.5;
            vec4 w = modelMatrix * instanceMatrix * vec4(q, 1.0);
            vWorldAt = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
        }
    `,
    fragmentShader: /* glsl */`
        uniform sampler2D uMap;
        varying vec2 vUv; varying vec3 vWorldAt;
        ${AIR}
        void main() {
            vec4 tex = texture2D(uMap, vUv);
            if (tex.a < 0.08) discard;
            gl_FragColor = vec4(air(tex.rgb${DAYTIME === 'day' ? '' : ' * (AMBIENT * 0.8 + SUNLIGHT * 0.12)'}, vWorldAt), tex.a);
            ${COLOR_OUT}
        }
    `,
});
