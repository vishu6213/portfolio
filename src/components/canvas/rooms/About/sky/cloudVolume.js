import { GRAIN } from './grainTile';
import * as THREE from 'three';
import { SKY_GLSL, sky } from './skyLight';
import { BANK, LOOP, ROUTE_GLSL, SPAN } from './flight';

/* Real volumetric clouds. Every frame a small picture is ray-marched through a cloud density with sunlight
   scattering inside it (march), the samples of many frames are gathered into a sharp one (gather), and that is laid
   over the scene in two halves: clouds behind the current scene and clouds in front of it (see CloudField.jsx). */

const { GLSL3, HalfFloatType, LinearFilter, NearestFilter, NoBlending, RGBAFormat } = THREE;

const screen = new THREE.BufferGeometry();
screen.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const flat = 'out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({
    glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms, vertexShader: flat, fragmentShader,
});

/* Two seamless 3D noises, drawn on the GPU once. base: billows, large swells, medium swells. detail: fine curls. */
const BASE = 96;
const DETAIL = 32;
const noiseMaterial = pass({ uSlice: { value: 0 }, uDetail: { value: 0 } }, /* glsl */`
    precision highp float;
    in vec2 vUv;
    out vec4 outColor;
    uniform float uSlice, uDetail;
    vec3 hash(ivec3 p, int period) {
        uvec3 q = uvec3((p % period + period) % period) + uvec3(17u, 59u, 113u) * uint(period);
        q = q * 1664525u + 1013904223u;
        q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y;
        q ^= q >> 16u;
        q.x += q.y * q.z; q.y += q.z * q.x; q.z += q.x * q.y;
        return vec3(q >> 8u) / 16777215.0;
    }
    float cells(vec3 p, int period) {          // 1 at the middle of a cell, 0 between them: round like cauliflower
        p *= float(period);
        ivec3 i = ivec3(floor(p));
        vec3 f = fract(p);
        float d = 1.0;
        for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            ivec3 o = ivec3(x, y, z);
            vec3 r = vec3(o) + hash(i + o, period) - f;
            d = min(d, dot(r, r));
        }
        return 1.0 - sqrt(d);
    }
    float swell(vec3 p, int period) {
        p *= float(period);
        ivec3 i = ivec3(floor(p));
        vec3 f = fract(p);
        vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        float r = 0.0;
        for (int k = 0; k < 8; k++) {
            ivec3 o = ivec3(k & 1, (k >> 1) & 1, k >> 2);
            vec3 g = hash(i + o, period) * 2.0 - 1.0;
            vec3 w = mix(1.0 - u, u, vec3(o));
            r += dot(g, f - vec3(o)) * w.x * w.y * w.z;
        }
        return r;
    }
    void main() {
        vec3 p = vec3(vUv, uSlice);
        if (uDetail > 0.5) {
            float a = cells(p, 3) * 0.55 + cells(p, 6) * 0.3 + cells(p, 12) * 0.15;
            outColor = vec4(a, swell(p, 4) * 0.5 + 0.5, 0.0, 1.0);
            return;
        }
        float round1 = cells(p, 4) * 0.58 + cells(p, 8) * 0.28 + cells(p, 16) * 0.14;
        float s = swell(p, 3) + swell(p, 6) * 0.5 + swell(p, 12) * 0.25;
        float billow = clamp(round1 * 0.78 + s * 0.34 + 0.06, 0.0, 1.0);
        float low = clamp(0.5 + (swell(p, 2) + swell(p, 4) * 0.5 + swell(p, 8) * 0.25) * 0.85, 0.0, 1.0);
        outColor = vec4(billow, low, clamp(0.5 + s * 0.8, 0.0, 1.0), 1.0);
    }`);

/* Even grain without lines or clumps (void and cluster on a 64x64 tile): what is left of the noise stays invisible. */
const grain = () => {
    // worked out beforehand by scatter() in grainTile.js: it takes too long to do while something moves
    const texture = new THREE.DataTexture(Uint8Array.from(atob(GRAIN), (c) => c.charCodeAt(0)), 64, 64, THREE.RedFormat);
    texture.needsUpdate = true;
    return texture;
};

const volume = (size) => {
    const target = new THREE.WebGL3DRenderTarget(size, size, size, { depthBuffer: false, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter });
    target.texture.wrapS = target.texture.wrapT = target.texture.wrapR = THREE.RepeatWrapping;
    return target;
};

const PUFFS = 4;
const marchMaterial = pass({
    ...sky, uBase: { value: null }, uFine: { value: null }, uRays: { value: new THREE.Matrix4() }, uJitter: { value: new THREE.Vector2() },
    uGrain: { value: null }, uSteps: { value: 96 }, uGrowth: { value: 0.075 }, uSplit: { value: 26 }, uFrame: { value: 0 }, uPlane: { value: new THREE.Vector3() }, uWake: { value: 0 }, uPuffs: { value: 0 }, uAhead: { value: new THREE.Vector3(0, 0, -1) }, uReach: { value: null }, uSolid: { value: 0 },
    uPuffAt: { value: Array.from({ length: PUFFS }, () => new THREE.Vector4()) }, uPuffSize: { value: Array.from({ length: PUFFS }, () => new THREE.Vector3(1, 1, 1)) },
}, /* glsl */`
    precision highp float;
    precision highp sampler3D;
    in vec2 vUv;
    layout(location = 0) out vec4 outBack;
    layout(location = 1) out vec4 outFront;
    layout(location = 2) out vec4 outDepth;
    ${SKY_GLSL}
    uniform sampler3D uBase, uFine;
    uniform mat4 uRays;
    uniform vec2 uJitter;
    uniform float uSplit, uFrame, uWake, uGrowth;
    uniform int uSteps, uPuffs;
    uniform vec3 uPlane, uAhead;
    uniform sampler2D uGrain, uReach;
    uniform float uSolid;
    uniform vec4 uPuffAt[${PUFFS}];
    uniform vec3 uPuffSize[${PUFFS}];

    const float LOOP = ${LOOP.toFixed(1)};
    const float SIGMA = 1.35;

    ${ROUTE_GLSL}
    // how deep a point lies inside the rough shape of a cloud; below zero outside. The noise then carves the billows.
    float shape(vec3 p) {
        float s = -p.z;
        vec2 off = vec2(p.x - routeX(s), p.y);
        float at = mod(s, LOOP);
        // above the open sea and the valley the clouds are thin, so that the light falls in
        float clear = max(bump(at, 56.0, 78.0, 116.0, 142.0) * 1.12, bump(at, 198.0, 216.0, 276.0, 304.0));
        float side = abs(off.x);
        vec4 map = texture(uBase, vec3(p.x / 210.0, 0.31, p.z / (LOOP / 2.0)));
        vec4 map2 = texture(uBase, vec3(p.x / 93.3 + 0.4, 0.72, p.z / (LOOP / 6.0)));
        // the sea of clouds below, with holes down to the water, rising to towers away from the route
        float rise = smoothstep(0.50, 0.78, map.g) * smoothstep(16.0, 62.0, side) * (1.0 - clear);
        float top = -13.0 + (map2.g - 0.5) * 15.0 + rise * 38.0 - smoothstep(0.50, 0.34, map.g) * 9.0 - clear * 18.0;
        float d = min(top - p.y, p.y + 27.0 + (map2.g - 0.5) * 9.0);
        // single clouds beside the route
        if (abs(p.y) < 17.0) {
            float low = texture(uBase, vec3(p.x / 70.0, p.y / 58.0 + 0.13, p.z / 70.0)).g;
            float band = 1.0 - pow(abs(off.y + 1.0) / 13.0, 2.0);
            d = max(d, (low - 0.60) * 34.0 - 5.0 * (1.0 - band) - 7.0 * smoothstep(19.0, 9.0, side));
        }
        // the walls the plane bursts through: the air around the eye stays open, so it is never blind
        float k = mod(s - ${BANK.toFixed(1)} + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)};
        if (abs(k) < 17.0) {
            float climb = smoothstep(6.0, 30.0, side);
            vec3 e = vec3(off.x / 38.0, (off.y + 9.0 - climb * 7.0) / (9.0 + climb * 7.0), k / 12.0);
            d = max(d, (1.0 - length(e)) * 11.0);
        }
        // a tunnel of clouds, torn open here and there
        float tube = bump(at, 358.0, 372.0, 404.0, 420.0);
        if (tube > 0.0) {
            float r = length(vec2(off.x, p.y - 15.0));
            float torn = texture(uBase, vec3(atan(off.x, p.y - 15.0) * 0.1591549, 0.5, s / 90.0)).g;
            d = max(d, (6.5 - abs(r - 19.0) - smoothstep(0.62, 0.40, torn) * 13.0) * tube - (1.0 - tube) * 6.0);
        }
        // every scene has free air around it, and between it and the eye
        float stop = mod(s - 17.0 + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)};
        d = min(d, (length(vec3(off.x / 31.0, (p.y - 4.0) / 13.5, stop / 19.0)) - 1.0) * 11.0);
        for (int i = 0; i < uPuffs; i++) {
            vec3 r = uPuffSize[i];
            d = max(d, (1.0 - length((p - uPuffAt[i].xyz) / r)) * r.y * 2.4 * uPuffAt[i].w);
        }
        // the plane pushes a cave into the cloud
        vec3 o = p - uCam;
        float forth = dot(o, uAhead);
        return min(d, (length(vec2(length(o - uAhead * forth) / 6.0, (forth - 9.0) / 15.0)) - 1.0) * 6.0);
    }
    float curl = 0.5;          // the fine noise at the last sample: high on the bulges, low in the creases
    float inside;              // shape() at the last sample
    float density(vec3 p, bool fine, float t) {
        float d = shape(p);
        inside = d;
        if (d < -3.6) return 0.0;
        vec3 q = p + vec3(uTime * 0.16, -uTime * 0.05, uTime * 0.05);
        float n = texture(uBase, q / 35.0).r;
        float v = d * 0.30 + (n - 0.52) * 2.35;
        if (v <= (fine ? -0.55 : 0.0)) return 0.0;
        if (fine) {
            vec3 w = p - uPlane;                       // the plane stirs the air it passes through
            q += vec3(-w.y, w.x, 0.0) * exp(-dot(w.xy, w.xy) * 0.10) * step(0.0, w.z) * exp(-w.z * 0.12) * uWake;
            float e = texture(uFine, q / 8.5 + vec3(0.0, -uTime * 0.012, 0.0)).r;
            if (t < 70.0) e = mix(e, texture(uFine, q / 2.9 + 0.37).r, 0.34 * (1.0 - smoothstep(30.0, 70.0, t)));
            curl = e;
            v += (e - 0.62) * 1.55;
        }
        return smoothstep(0.0, 0.45, v);
    }
    float shade(vec3 p, float bias) {                  // how much cloud lies between a point and the sun
        float sum = 0.0;
        float at = 0.35 + bias * 0.4;
        float len = 0.8;
        for (int i = 0; i < 4; i++) {
            sum += density(p + u_sunDir * at, i < 1, 0.0) * len;
            at += len * 1.25;
            len *= 2.35;
        }
        return sum;
    }
    float lobe(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }

    void main() {
        vec2 ndc = vUv * 2.0 - 1.0 + uJitter;
        vec4 far = uRays * vec4(ndc, 1.0, 1.0);
        vec3 dir = normalize(far.xyz / far.w - uCam);
        float c = dot(dir, u_sunDir);
        // light bounces many times inside a cloud: each step is weaker, goes deeper and is less directed
        vec3 phase = vec3(mix(lobe(c, 0.78), lobe(c, -0.22), 0.42), mix(lobe(c, 0.42), lobe(c, -0.12), 0.45), 1.0);
        phase = min(phase, vec3(5.5, 2.6, 1.0));
        vec3 horizon = skyGradient(vec3(dir.x, max(dir.y, 0.015), dir.z)) + u_sun * (pow(max(c, 0.0), 6.0) * 0.14);

        float noise = fract(texelFetch(uGrain, ivec2(gl_FragCoord.xy) & 63, 0).r + mod(uFrame, 64.0) * 0.61803399);
        float t = 0.15 + noise * 0.5;
        float split = uSplit / max(-dir.z, 0.25);
        float wall = uSolid > 0.5 ? 1.0 / max(texelFetch(uReach, ivec2(gl_FragCoord.xy), 0).r, 1e-4) : 1e4;      // the mountain behind the clouds
        vec4 front = vec4(0.0, 0.0, 0.0, 1.0);
        vec4 here = vec4(0.0, 0.0, 0.0, 1.0);
        vec2 frontDepth = vec2(0.0);
        vec2 depth = vec2(0.0);
        bool ahead = true;
        float near = 1.0;
        float od = 0.0;
        int lit = 0;
        for (int i = 0; i < uSteps; i++) {
            float len = (0.42 + t * uGrowth) * near;
            if (ahead && t > split) { front = here; frontDepth = depth; here = vec4(0.0, 0.0, 0.0, 1.0); depth = vec2(0.0); ahead = false; }
            vec3 p = uCam + dir * t;
            if ((p.y > 40.0 && dir.y > 0.0) || (p.y < -28.5 && dir.y < 0.0) || t > 700.0 || t > wall) break;
            float d = density(p, true, t);
            if (d > 0.004 && near == 1.0) {         // just went in: back out and enter with small steps
                near = 0.22;
                t -= len * (0.55 + 0.45 * noise);
                continue;
            }
            if (d <= 0.004) {
                near = min(1.0, near * 1.35);
                lit = 0;
                t += max(0.0, (-inside - 4.6) * (0.20 + 0.24 * noise));      // nothing for a while: cross the open air at once
            }
            if (d > 0.004) {
                near = 0.22;
                float lump = curl;
                float top0 = inside;
                d *= smoothstep(0.4, 5.0, t);          // never blind right in front of the eye
                if (lit++ % 3 == 0) od = shade(p, noise) * SIGMA;
                vec3 sun = u_sun * (exp(-od) * phase.x * 0.62 + exp(-od * 0.28) * phase.y * 0.52 + exp(-od * 0.055) * 0.44);
                vec3 w = p - uPlane;                   // the shadow of the plane slides over the clouds below it
                float along = -dot(w, u_sunDir);
                if (along > 0.5) sun *= 1.0 - 0.5 * smoothstep(1.5, 0.3, length(w + u_sunDir * along)) * exp(-along * 0.03);
                float open = clamp(0.55 + p.y * 0.016, 0.34, 1.0) * (0.42 + 0.58 * exp(-(top0 + 1.6) * 0.22));
                vec3 ambient = mix(mix(u_deep, u_mid, 0.4), mix(u_mid, u_lit, 0.55), clamp(open, 0.0, 1.0)) * mix(0.50, 1.10, smoothstep(0.30, 0.85, lump));
                vec3 light = sun * u_lit + ambient;
                light = mix(light, horizon, 1.0 - exp(-max(t - 14.0, 0.0) * 0.0046));
                float through = exp(-d * SIGMA * len);
                here.rgb += here.a * (1.0 - through) * light;
                depth += vec2(t, 1.0) * here.a * (1.0 - through);
                here.a *= through;
                if (here.a < 0.03) { here.a = 0.0; break; }
            }
            t += len;
        }
        if (ahead) { front = here; frontDepth = depth; here = vec4(0.0, 0.0, 0.0, 1.0); depth = vec2(0.0); }
        outBack = vec4(here.rgb, 1.0 - here.a);
        outFront = vec4(front.rgb, 1.0 - front.a);
        outDepth = vec4(depth.y > 0.0 ? depth.x / depth.y : 400.0, frontDepth.y > 0.0 ? frontDepth.x / frontDepth.y : uSplit, 0.0, 1.0);
    }`);

const gatherMaterial = pass({
    uBackNow: { value: null }, uFrontNow: { value: null }, uDepthNow: { value: null }, uBackOld: { value: null }, uFrontOld: { value: null }, uDepthOld: { value: null },
    uRays: marchMaterial.uniforms.uRays, uCam: sky.uCam, uBefore: { value: new THREE.Matrix4() }, uShift: { value: new THREE.Vector2() }, uSmall: { value: new THREE.Vector2() },
    uKeep: { value: 0 }, uLoose: { value: 1.35 },
}, /* glsl */`
    precision highp float;
    in vec2 vUv;
    layout(location = 0) out vec4 outBack;
    layout(location = 1) out vec4 outFront;
    layout(location = 2) out vec4 outDepth;
    uniform sampler2D uBackNow, uFrontNow, uDepthNow, uBackOld, uFrontOld, uDepthOld;
    uniform mat4 uRays, uBefore;
    uniform vec3 uCam;
    uniform vec2 uShift, uSmall;       // where this frame's samples lie inside their pixels; size of the small picture
    uniform float uKeep, uLoose;
    vec4 gather(sampler2D now, sampler2D old, float depth, vec3 dir) {
        vec2 px = vUv * uSmall - uShift;
        ivec2 at = ivec2(floor(px));
        vec4 mean = vec4(0.0), square = vec4(0.0), fresh = vec4(0.0);
        float sum = 0.0, best = 0.0;
        ivec2 last = ivec2(uSmall) - 1;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            ivec2 q = at + ivec2(x, y);
            vec4 c = texelFetch(now, clamp(q, ivec2(0), last), 0);
            vec2 d = vec2(q) + 0.5 - px;
            float w = exp(-dot(d, d) * 2.6);
            fresh += c * w; sum += w; best = max(best, w);
            mean += c; square += c * c;
        }
        fresh /= sum; mean /= 9.0;
        vec4 spread = sqrt(max(square / 9.0 - mean * mean, 0.0)) * uLoose + 0.006;
        vec4 clip = uBefore * vec4(uCam + dir * depth, 1.0);
        vec2 was = clip.xy / clip.w * 0.5 + 0.5;
        if (clip.w <= 0.0 || was.x < 0.0 || was.y < 0.0 || was.x > 1.0 || was.y > 1.0) return fresh;
        vec4 past = clamp(texture(old, was), min(mean - spread, fresh), max(mean + spread, fresh));
        return mix(fresh, past, uKeep * mix(1.0, 0.90, best));
    }
    void main() {
        vec4 far = uRays * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
        vec3 dir = normalize(far.xyz / far.w - uCam);
        vec2 depth = vec2(0.0);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) depth += texture(uDepthNow, vUv + vec2(x, y) / uSmall).rg / 9.0;
        outBack = gather(uBackNow, uBackOld, depth.r, dir);
        outFront = gather(uFrontNow, uFrontOld, depth.g, dir);
        vec4 clip = uBefore * vec4(uCam + dir * depth.g, 1.0);
        vec2 was = clip.xy / clip.w * 0.5 + 0.5;
        outDepth = vec4(mix(depth, texture(uDepthOld, was).rg, uKeep * 0.95), 0.0, 1.0);
    }`);

const target = (width, height, filter) => new THREE.WebGLRenderTarget(width, height, { count: 3, type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: filter, magFilter: filter });

const halton = (i, base) => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };
const SHIFTS = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

const ruler = new THREE.PerspectiveCamera();
ruler.matrixWorldAutoUpdate = false;
const clearBefore = new THREE.Color();
const distanceMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: sky,
    vertexShader: 'uniform mat4 uToFlight; varying vec3 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = (uToFlight * w).xyz; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999); }',
    fragmentShader: 'uniform vec3 uCam; varying vec3 vAt; void main() { gl_FragColor = vec4(1.0 / distance(vAt, uCam), 0.0, 0.0, 1.0); }',
});

const PASSES = [noiseMaterial, marchMaterial, gatherMaterial];
const quad = new THREE.Mesh(screen, marchMaterial);
quad.frustumCulled = false;
const stage = new THREE.Scene().add(quad);
const nobody = new THREE.Camera();

/** How finely the clouds may be drawn. */
export const FINENESS = [0.42, 0.5, 0.6, 0.7, 0.8];
const SIZES = FINENESS.length;

/** Shared by every visit: shaders and noise are made once, the pictures follow the size of the window. */
export const cloudVolume = {
    base: null, fine: null, slices: 0, small: null, near: [], past: null, sets: new Map(), frame: 0, fresh: true,
    now: new THREE.Matrix4(), view: new THREE.Matrix4(),
    picture: { back: { value: null }, front: { value: null }, depth: { value: null } },

    /** Hands the shaders to the driver early, so that it compiles them in the background. */
    prepare(gl) {
        if (!this.small) this.resize(64, 32, 2);
        const before = gl.getRenderTarget();
        gl.setRenderTarget(this.small);
        PASSES.forEach((material) => { quad.material = material; gl.compile(stage, nobody); });
        gl.setRenderTarget(before);
    },

    /** Moves the preparations on, a little per frame. True once the clouds can be drawn without a stall. */
    ready(gl) {
        if (this.slices >= BASE + DETAIL) return true;
        if (!PASSES.every((material) => gl.properties.get(material).currentProgram?.isReady())) return false;
        const before = gl.getRenderTarget();
        for (let i = 0; i < 16 && this.slices < BASE + DETAIL; i++) this.drawNoise(gl, this.slices++);
        gl.setRenderTarget(before);
        return false;
    },

    draw(gl, material, to, layer) {
        quad.material = material;
        gl.setRenderTarget(to, layer);
        gl.render(stage, nobody);
    },

    /** How far away the solid things are, seen through every pixel of the small picture. */
    measure(gl, projection, camera, solids, shift) {
        const seen = [...solids].filter((mesh) => mesh.visible);
        marchMaterial.uniforms.uSolid.value = seen.length ? 1 : 0;
        if (!seen.length) return;
        ruler.matrixWorldInverse.copy(camera.matrixWorldInverse);
        ruler.projectionMatrix.copy(projection);
        ruler.projectionMatrix.elements[8] += shift[0] * 2 / this.small.width;
        ruler.projectionMatrix.elements[9] += shift[1] * 2 / this.small.height;
        gl.getClearColor(clearBefore);
        const alpha = gl.getClearAlpha();
        gl.setClearColor(0x000000, 1);
        gl.setRenderTarget(this.reach);
        gl.clear(true, true, false);
        seen.forEach((mesh) => {
            const own = mesh.material, { geometry } = mesh;
            mesh.geometry = mesh.userData.coarse ?? geometry;
            mesh.material = distanceMaterial;
            gl.render(mesh, ruler);
            mesh.material = own;
            mesh.geometry = geometry;
        });
        gl.setClearColor(clearBefore, alpha);
    },

    drawNoise(gl, slice) {
        if (!this.base) {
            this.base = volume(BASE);
            this.fine = volume(DETAIL);
            marchMaterial.uniforms.uGrain.value = grain();
            marchMaterial.uniforms.uBase.value = this.base.texture;
            marchMaterial.uniforms.uFine.value = this.fine.texture;
        }
        const detail = slice >= BASE;
        const layer = detail ? slice - BASE : slice;
        noiseMaterial.uniforms.uDetail.value = detail ? 1 : 0;
        noiseMaterial.uniforms.uSlice.value = (layer + 0.5) / (detail ? DETAIL : BASE);
        this.draw(gl, noiseMaterial, detail ? this.fine : this.base, layer);
    },

    /** Every size is made once and kept: asking the driver for new pictures in the middle of a flight can stall it. */
    resize(width, height, ratio) {
        const w = Math.max(16, Math.round(width));
        const h = Math.max(16, Math.round(height));
        if (this.near[0]?.width === w && this.near[0].height === h) return;
        // what has been gathered so far goes on in the new size
        this.past = this.fresh || !this.near.length ? null : this.near[this.frame % 2 ? 1 : 0];
        this.fresh = !this.past;
        const key = `${w}x${h}`;
        if (!this.sets.has(key)) {
            if (this.sets.size > SIZES + 1) {                       // the window has another size now
                this.sets.forEach((set) => [set.small, set.reach, ...set.near].forEach((t) => t.dispose()));
                this.sets.clear();
                this.past = null;
                this.fresh = true;
            }
            const small = target(Math.ceil(w / ratio), Math.ceil(h / ratio), NearestFilter);
            const reach = new THREE.WebGLRenderTarget(small.width, small.height, { type: HalfFloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
            this.sets.set(key, { small, reach, near: [0, 1].map(() => target(w, h, LinearFilter)) });
        }
        const { small, reach, near } = this.sets.get(key);
        this.small = small;
        this.reach = reach;
        this.near = near;
        marchMaterial.uniforms.uReach.value = reach.texture;
    },

    /** `eye`: the camera's matrix in the coordinates of the flight. `keep`: how much of the earlier frames stays. */
    render(gl, eye, camera, flight, keep, loose) {
        const projection = camera.projectionMatrix;
        const before = gl.getRenderTarget();
        const auto = gl.autoClear;
        gl.autoClear = false;
        const { uniforms: m } = marchMaterial;
        const { uniforms: g } = gatherMaterial;
        const shift = SHIFTS[this.frame % SHIFTS.length];
        this.view.copy(eye).invert();
        g.uBefore.value.copy(this.now);
        this.now.multiplyMatrices(projection, this.view);
        if (this.fresh) g.uBefore.value.copy(this.now);
        m.uRays.value.copy(this.now).invert();
        m.uJitter.value.set((shift[0] * 2) / this.small.width, (shift[1] * 2) / this.small.height);
        m.uFrame.value = this.frame % 1024;
        m.uSplit.value = flight.split;
        m.uAhead.value.copy(flight.ahead);
        this.measure(gl, projection, camera, flight.solids, shift);
        this.draw(gl, marchMaterial, this.small);

        const [to, other] = this.frame % 2 ? this.near : [this.near[1], this.near[0]], old = this.past ?? other;
        [g.uBackNow.value, g.uFrontNow.value, g.uDepthNow.value] = this.small.textures;
        [g.uBackOld.value, g.uFrontOld.value, g.uDepthOld.value] = old.textures;
        g.uShift.value.set(shift[0], shift[1]);
        g.uSmall.value.set(this.small.width, this.small.height);
        g.uKeep.value = this.fresh ? 0 : keep;
        g.uLoose.value = loose;
        this.draw(gl, gatherMaterial, to);
        [this.picture.back.value, this.picture.front.value, this.picture.depth.value] = to.textures;

        gl.setRenderTarget(before);
        gl.autoClear = auto;
        this.past = null;
        this.fresh = false;
        this.frame++;
    },

    uniforms: marchMaterial.uniforms,
};
