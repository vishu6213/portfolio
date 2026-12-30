import * as THREE from 'three';
import { FLOOR_Y } from '../sakuraTheme';
import shape from './shape.json';
import { ARM, LINKS, ROUND, SLEEVE } from './guideCloth';

/* How the guide is painted and how her clothes move. One shader draws all of her:
   RIG   skin, hair, face and everything tied to the upper body, carried by twelve bones
   SKIRT wraps both legs and follows the feet
   SLEEVE hangs from the arm by its own weight; its shape is worked out from the line of the arm
   Hair, the ends of the obi, sleeves and skirt are moved by what guideCloth works out.
   The light is the corridor's: soft sun from the balcony on the left. */

const TABLE = shape.table.length;
const vec3 = (v) => `vec3(${v.map((x) => x.toFixed(4)).join(', ')})`;
const linear = (hex) => vec3(new THREE.Color(hex).toArray());

const common = /* glsl */`
    uniform vec3 uLo, uSize;
    uniform float uTime;
    varying vec3 vN, vBody, vShade;
    varying vec2 vUv, vLook;
    varying float vPlain;
    vec3 along(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
        return 0.5 * (2.0 * b + (c - a) * t + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t + (3.0 * b - a - 3.0 * c + d) * t * t * t);
    }`;

/* How far a hanging piece is from its painted place, `t` of the way down. */
const hanging = /* glsl */`
    uniform vec3 uChain[${9 * (LINKS + 1)}];
    vec3 hung(int chain, float t) {
        float x = clamp(t, 0.0, 0.9999) * ${LINKS}.0;
        int i = int(x), from = chain * ${LINKS + 1};
        return along(uChain[from + max(i - 1, 0)], uChain[from + i], uChain[from + i + 1], uChain[from + min(i + 2, ${LINKS})], x - float(i));
    }`;

const rig = /* glsl */`
    ${hanging}
    attribute vec4 aShade, aLook, aBone, aWeight;
    uniform mat4 uBone[${shape.bones.length}];
    #ifdef FACE
        attribute vec4 aBlink, aJoy;
        uniform float uBlink, uJoy;
    #else
        attribute vec4 aHang;                  // how far down: hair or, below zero, the obi; and how much of each chain
    #endif
    void build(out vec3 p, out vec3 n) {
        p = uLo + position * uSize;
        #ifdef FACE
            p += (aBlink.xyz * uBlink + aJoy.xyz * uJoy) * 0.03;
        #endif
        mat4 m = uBone[int(aBone.x)] * aWeight.x + uBone[int(aBone.y)] * aWeight.y + uBone[int(aBone.z)] * aWeight.z + uBone[int(aBone.w)] * aWeight.w;
        float strand = aLook.z * aLook.z;
        float phase = p.x * 34.0;
        p = (m * vec4(p, 1.0)).xyz;
        n = mat3(m) * normal;
        #ifndef FACE
            if (aHang.x > 0.0) p += hung(0, aHang.x) * aHang.y + hung(1, aHang.x) * aHang.z + hung(2, aHang.x) * aHang.w;
            else if (aHang.x < 0.0) p += mix(hung(4, -aHang.x), hung(3, -aHang.x), aHang.y);
        #endif
        // single strands play in the wind
        p.x += sin(uTime * 1.7 + phase) * 0.004 * strand;
        p.z += sin(uTime * 1.3 + phase * 0.7) * 0.003 * strand;
        vUv = uv * 3.0 - 1.0;
        vShade = aShade.rgb;
        vLook = aLook.xy;
        vPlain = 0.0;
    }`;

const skirt = /* glsl */`
    attribute vec4 aShade, aLook;
    uniform mat4 uBone[${shape.bones.length}];
    uniform vec3 uHem[${ROUND * 2}];
    vec3 ringAt(int row, float x) {
        int i = int(floor(x)), n = ${ROUND};
        return along(uHem[row + (i + n - 1) % n], uHem[row + i % n], uHem[row + (i + 1) % n], uHem[row + (i + 2) % n], fract(x));
    }
    // the cloth between waist, knees and hem follows one soft bend
    vec3 moved(vec3 p) {
        float x = mod(atan(p.x, p.z - ${shape.ocz.toFixed(4)}) / 6.2831853 + 1.0, 1.0) * ${ROUND}.0;
        float s = clamp((0.90 - p.y) / 0.85, 0.0, 1.05);
        vec3 knee = ringAt(0, x), hem = ringAt(${ROUND}, x), bend = (knee - hem * 0.1042) / 0.1172;
        return p + bend * s * s + (hem - bend) * s * s * s;
    }
    void build(out vec3 p, out vec3 n) {
        p = uLo + position * uSize;
        n = normal;
        vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), n)), down = cross(n, across), at = moved(p);
        n = normalize(cross(moved(p + across * 0.012) - at, moved(p + down * 0.012) - at));
        float hem = smoothstep(0.7, 0.04, p.y);
        p = at;
        p.x += sin(uTime * 1.9 + p.z * 14.0) * 0.003 * hem * hem;
        p = (uBone[0] * vec4(p, 1.0)).xyz;
        n = mat3(uBone[0]) * n;
        vUv = uv * 3.0 - 1.0;
        vPlain = step(vUv.x, -0.5);
        vShade = aShade.rgb;
        vLook = aLook.xy;
    }`;

const sleeve = /* glsl */`
    ${hanging}
    uniform int uArm;
    uniform vec3 uP[${ARM + 1}], uU[${ARM + 1}], uAhead;
    uniform float uBottom;
    uniform vec3 uGirth[${TABLE}];
    const float CZ = ${shape.ocz.toFixed(4)};
    varying vec2 vCloth;
    vec3 lineAt(float v) {
        float x = clamp(v, 0.0, 0.9999) * ${ARM}.0;
        int i = int(x);
        return along(uP[max(i - 1, 0)], uP[i], uP[i + 1], uP[min(i + 2, ${ARM})], x - float(i));
    }
    vec3 upAt(float v) {
        float x = clamp(v, 0.0, 0.9999) * ${ARM}.0;
        int i = int(x);
        return mix(uU[i], uU[i + 1], x - float(i));
    }
    vec3 cloth(float u, float vAll, out float drop) {
        float v = min(vAll, 1.0);
        vec3 p = lineAt(v), t = normalize(lineAt(min(v + 0.02, 1.0)) - lineAt(max(v - 0.02, 0.0)));
        vec3 up = upAt(v);
        up = normalize(up - t * dot(up, t));
        vec3 side = cross(t, up);
        float b = u * 6.28318 + 1.5708, c = cos(b), n = sin(b);
        float r = mix(0.064, 0.058, v) * mix(0.98, 1.0, smoothstep(0.0, 0.22, v));
        float hang = smoothstep(0.30, 0.42, v), under = max(0.0, -n);
        drop = pow(under, 0.75) * max(0.0, p.y - uBottom - 0.008 * sin(v * 9.0)) * hang;
        vec3 o = p + side * c * r * mix(1.0, 0.34, under * hang) + up * n * r;
        o.y -= drop;
        float fold = min(1.0, drop * 4.0);
        o += side * fold * (0.011 * sin(v * 13.0 + drop * 6.0) + 0.006 * sin(v * 23.0 - drop * 9.0));
        o += uAhead * fold * 0.012 * sin(drop * 8.0 + 1.0);
        float down = drop / ${SLEEVE.toFixed(3)};
        o += mix(hung(uArm, down), hung(uArm + 1, down), clamp((v - 0.55) / 0.4, -0.2, 1.1));
        o.x += sin(uTime * 1.6 + drop * 7.0 + v * 4.0) * 0.006 * drop;
        // it lies on the body, never in it
        float body = smoothstep(0.26, 0.34, v) * smoothstep(1.20, 1.15, o.y);
        if (body > 0.0) {
            float row = clamp((o.y - 0.05) / 1.12, 0.0, 0.999) * ${TABLE - 1}.0;
            int k = int(row);
            vec3 girth = mix(uGirth[k], uGirth[k + 1], row - float(k));
            vec2 q = vec2(o.x, o.z - CZ);
            float d = max(length(q), 0.001);
            vec2 w = q / d;
            float m = 1.0 / length(w / vec2(girth.x, w.y > 0.0 ? girth.y : girth.z)) + 0.014;
            m += 0.02 * smoothstep(-0.3, 0.3, c * dot(side.xz, w));
            float pushed = d < m ? m : d;
            o.xz = mix(o.xz, vec2(w.x, w.y) * pushed + vec2(0.0, CZ), body);
        }
        // the edge of the opening turns inwards
        float lip = max(vAll - 1.0, 0.0) / 0.06;
        o = mix(o, p, lip * 0.06) - uAhead * lip * 0.02;
        return o;
    }
    void build(out vec3 p, out vec3 n) {
        float drop, skip;
        p = cloth(uv.x, uv.y, drop);
        vec3 a = cloth(uv.x + 0.012, uv.y, skip) - cloth(uv.x - 0.012, uv.y, skip);
        float v = min(uv.y, 0.985);
        vec3 b = cloth(uv.x, v + 0.015, skip) - cloth(uv.x, v - 0.015, skip);
        n = normalize(cross(b, a));
        vCloth = vec2(min(uv.y, 1.0), cos(uv.x * 6.28318 + 1.5708));
        vUv = vec2(0.0, clamp((drop + 0.05) / 0.5, 0.0, 1.0));
        vPlain = step(1.001, uv.y);
        vShade = vec3(0.773, 0.553, 0.690);
        vLook = vec2(0.72, 0.12);
    }`;

const vertex = (part) => /* glsl */`
    ${common}
    ${part}
    #ifdef MIRROR
        varying vec3 vSpot;
    #endif
    void main() {
        vec3 p, n;
        build(p, n);
        vBody = p;
        vN = normalize(mat3(modelMatrix) * n);
        #ifdef OUTLINE
            p += normalize(n) * 0.0011;
        #endif
        vec4 world = modelMatrix * vec4(p, 1.0);
        #ifdef MIRROR
            // laid onto the floor exactly where the visitor sees the reflection
            world.y = 2.0 * float(${FLOOR_Y}) - world.y;
            float reach = (cameraPosition.y - float(${FLOOR_Y}) - 0.004) / max(cameraPosition.y - world.y, 0.001);
            world.xyz = mix(cameraPosition, world.xyz, min(reach, 1.0));
            vSpot = world.xyz;
        #endif
        gl_Position = projectionMatrix * viewMatrix * world;
    }`;

const fragment = /* glsl */`
    uniform sampler2D map;
    uniform float uForm;
    varying vec3 vN, vBody, vShade;
    varying vec2 vUv, vLook;
    varying float vPlain;
    #ifdef SLEEVE
        varying vec2 vCloth;
        uniform float uFlip;
    #endif
    #ifdef MIRROR
        varying vec3 vSpot;
    #endif
    float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    float noise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    void main() {
        // she gathers out of petals from the hem upwards, and goes the same way
        float edge = 0.0;
        if (uForm < 1.0) {
            float turn = noise(vBody * 17.0) * 0.45 + vBody.y / 1.62 * 0.55;
            float left = uForm * 1.08 - turn;
            if (left < 0.0) discard;
            edge = smoothstep(0.07, 0.0, left);
        }
        bool front = gl_FrontFacing;
        vec2 at = vUv;
        #ifdef SLEEVE
            front = (uFlip > 0.0) == front;
            // little cloth is seen of the upper arm, so little of the pattern belongs there
            float run = min(vCloth.x, 0.30) * 0.10 + max(vCloth.x - 0.30, 0.0) * 1.02;
            at.x = run + 0.02 + (vCloth.y > 0.0 ? 0.0 : 0.37);
            vec4 paint = textureGrad(map, at, dFdx(vec2(run, at.y)), dFdy(vec2(run, at.y)));
        #else
            vec4 paint = texture2D(map, at);
        #endif
        vec3 shade = vShade * vShade;                                      // close to its true brightness
        #if defined(SLEEVE) || defined(SKIRT)
            if (vPlain > 0.5 || !front) { paint = vec4(${linear('#fff6f7')}, 1.0); shade = ${linear('#dba9bd')}; }
        #endif
        #ifdef CUT
            if (paint.a < 0.5) discard;
        #endif
        #ifdef FACE
            if (paint.a < 0.01) discard;
        #endif
        #ifdef OUTLINE
            vec3 color = paint.rgb * vec3(0.20, 0.09, 0.09);
        #else
            vec3 n = normalize(vN) * (front ? 1.0 : -1.0);
            float lit = dot(n, normalize(vec3(-0.50, 0.54, 0.67))) - vLook.y;
            lit = clamp((lit + 1.0 - vLook.x) / (2.0 - 2.0 * vLook.x), 0.0, 1.0);
            vec3 base = paint.rgb;
            vec3 color = mix(shade * base, base, lit) * ${linear('#ffeedd')} * 0.78 + base * ${linear('#ffdcdc')} * 0.286;
            // the bright balcony catches her edge
            color += base * vec3(1.0, 0.84, 0.70) * 0.16 * smoothstep(0.55, 1.0, -n.x);
        #endif
        color = mix(color, vec3(1.0, 0.45, 0.58), edge * 0.85);
        #ifdef MIRROR
            vec3 eye = normalize(cameraPosition - vSpot);
            float graze = 0.10 + 0.90 * pow(1.0 - clamp(eye.y, 0.0, 1.0), 4.0);
            float far = clamp(vBody.y / 0.95, 0.0, 1.0);
            gl_FragColor = vec4(color * vec3(0.62, 0.50, 0.42), 0.34 * graze * (1.0 - far) * (1.0 - far));
        #elif defined(FACE)
            gl_FragColor = vec4(color, paint.a);
        #else
            gl_FragColor = vec4(color, 1.0);
        #endif
        #include <colorspace_fragment>
    }`;

const PARTS = { rig, skirt, sleeve };

export const paint = (part, uniforms, defines = {}, options = {}) => new THREE.ShaderMaterial({
    vertexShader: vertex(PARTS[part]),
    fragmentShader: fragment,
    uniforms,
    defines: { ...(part === 'rig' ? {} : { [part.toUpperCase()]: '' }), ...defines },
    toneMapped: false,
    side: THREE.DoubleSide,
    ...options,
});

/* The soft darkness under her. */
export const shadowLook = (uForm) => new THREE.ShaderMaterial({
    uniforms: { uForm },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform float uForm; void main() { float d = length(vUv); gl_FragColor = vec4(0.05, 0.02, 0.015, uForm * 0.72 * pow(max(1.0 - d, 0.0), 1.6)); }',
    transparent: true, depthWrite: false, toneMapped: false,
});

/* The petals she comes out of. */
export const petalLook = (uniforms) => new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
        attribute vec4 aSeed;
        uniform float uBurst, uTime;
        varying vec2 vUv;
        varying float vFade, vTone;
        void main() {
            float age = clamp(uBurst * 1.5 - aSeed.w * 0.5, 0.0, 1.0);
            float round = aSeed.x * 6.283 + age * (3.5 + aSeed.y * 3.0);
            float wide = 0.16 + aSeed.z * 0.22 + age * age * (0.55 + aSeed.y * 0.5);
            vec3 c = vec3(cos(round) * wide, mix(aSeed.y * 1.5, aSeed.y * 1.75 + 0.15, age), sin(round) * wide);
            float a = aSeed.x * 40.0 + uTime * (2.0 + aSeed.z * 3.0), b = aSeed.z * 30.0 + uTime * 2.3;
            vec3 q = position * (0.030 + 0.020 * aSeed.z);
            q.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.yz;
            q.xz = mat2(cos(b), sin(b), -sin(b), cos(b)) * q.xz;
            vUv = uv;
            vTone = aSeed.w;
            vFade = smoothstep(0.0, 0.12, age) * smoothstep(1.0, 0.55, age);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(c + q, 1.0);
        }`,
    fragmentShader: /* glsl */`
        varying vec2 vUv;
        varying float vFade, vTone;
        void main() {
            vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
            float wide = 0.86 * pow(sin(min(p.y * 0.98 + 0.02, 1.0) * 2.5), 0.8);
            float notch = 1.0 - 0.18 * max(0.0, 1.0 - abs(p.x) * 5.0);
            if (abs(p.x) > wide || p.y > notch || vFade < 0.02) discard;
            gl_FragColor = vec4(mix(vec3(0.98, 0.72, 0.80), vec3(1.0, 0.93, 0.94), vTone * 0.6 + p.y * 0.4), vFade);
        }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
});
