import * as THREE from 'three';
import { SKY_GLSL, sky } from './skyLight';
import { SEA_GLSL, seaUniforms } from './sea';

const dome = new THREE.SphereGeometry(10, 40, 28);
const domeMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...sky, ...seaUniforms },
    vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
            vDir = position;
            vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
            gl_Position = p.xyww;
        }`,
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        ${SEA_GLSL}
        varying vec3 vDir;
        vec3 hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
        vec3 night(vec3 d) {
            vec3 c = vec3(0.0);
            for (int i = 0; i < 2; i++) {                                  // small stars, and a few bright ones
                float size = i == 0 ? 95.0 : 34.0;
                vec3 cell = floor(d * size);
                vec3 h = hash(cell + float(i) * 71.0);
                float far = length(d * size - cell - 0.25 - h * 0.5);
                float lit = step(i == 0 ? 0.80 : 0.86, h.x) * (0.55 + 0.45 * sin(uTime * (1.0 + h.y * 3.0) + h.z * 40.0));
                c += mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.86, 0.72), h.y) * lit * (i == 0 ? smoothstep(0.17, 0.02, far) * 0.75 : smoothstep(0.10, 0.0, far) * 1.5 + smoothstep(0.24, 0.0, far) * 0.25);
            }
            // the milky way, and curtains of northern light
            float band = exp(-pow(dot(d, normalize(vec3(0.55, 0.55, 0.62))) * 3.4, 2.0));
            c += vec3(0.30, 0.34, 0.62) * band * (0.15 + 0.6 * pow(texture2D(uNoise, d.xy * vec2(0.55, 0.8)).r, 2.0));
            float turn = atan(d.x, -d.z);
            float fold = turn + 0.09 * sin(turn * 6.0 + uTime * 0.11) + 0.035 * sin(turn * 15.0 - uTime * 0.19);
            for (int i = 0; i < 2; i++) {                                  // two curtains, one behind the other
                float k = float(i);
                float foot = 0.11 + k * 0.10 + 0.045 * sin(turn * 2.7 + 0.8 + k * 2.4 + uTime * 0.03) + 0.026 * sin(fold * 7.0 + k * 1.7) + 0.009 * sin(fold * 21.0 + uTime * 0.23);
                float rays = texture2D(uNoise, vec2(fold * (0.85 + k * 0.3), 0.7 + k * 0.2 + uTime * 0.004)).g * 0.6 + texture2D(uNoise, vec2(fold * 2.6, 0.2 + uTime * 0.007)).r * 0.4;
                float lit = smoothstep(-0.5, 0.7, sin(turn * 2.1 + 1.2 + k * 1.9 + uTime * 0.02));
                float curtain = smoothstep(foot - 0.012, foot + 0.035, d.y) * exp(-max(d.y - foot, 0.0) * mix(9.0, 4.0, rays)) * (0.25 + 1.0 * smoothstep(0.32, 0.70, rays)) * lit;
                c += mix(vec3(0.16, 0.95, 0.60), vec3(0.66, 0.32, 1.0), smoothstep(foot + 0.02, foot + 0.30, d.y)) * curtain * (0.62 - k * 0.24);
            }
            // every few seconds one falls
            float when = floor(uTime / 3.7);
            vec3 h = hash(vec3(when, 7.0, 3.0));
            float run = fract(uTime / 3.7) * 4.5;
            vec2 p = vec2(d.x / max(-d.z, 0.05), d.y / max(-d.z, 0.05)) - vec2(h.x * 1.8 - 0.9 , 0.62 + h.y * 0.35);
            vec2 way = normalize(vec2(h.z - 0.5, -0.42));
            float s = dot(p, way);
            float tail = smoothstep(run - 0.32, run, s) * step(s, run) * smoothstep(0.0045, 0.0, abs(p.x * way.y - p.y * way.x));
            return c + vec3(0.9, 0.95, 1.0) * tail * step(d.z, 0.0) * (1.0 - smoothstep(0.55, 1.0, run));
        }
        void main() {
            vec3 d = normalize(vDir);
            vec3 c = d.y < -0.0004 ? sea(d) : skyGradient(d);
            float s = max(dot(d, u_sunDir), 0.0);
            float up = smoothstep(-0.02, 0.02, d.y);
            c += u_sun * uDisc * (pow(s, 6.0) * 0.13 + pow(s, 40.0) * 0.20 + (pow(s, 420.0) * 0.38 + pow(s, 3200.0) * 0.9) * up) * (1.0 - 0.45 * uNight);
            if (d.y > 0.0) {
                if (uNight > 0.01) {
                    c += night(d) * uNight * smoothstep(0.02, 0.25, d.y);
                    float face = smoothstep(0.99925, 0.99935, s);
                    vec3 across = d - u_sunDir;
                    float marks = smoothstep(0.35, 0.7, texture2D(uNoise, across.xy * 5.0 + 0.2).r);
                    c = mix(c, vec3(1.0, 0.97, 0.90) - marks * vec3(0.20, 0.17, 0.12), face * uNight * uDisc);
                }
                c = mix(c, vec3(1.0, 0.99, 0.95), smoothstep(0.99970, 0.99988, s) * uDisc * (1.0 - uNight));
            }
            if (d.y > 0.02) {   // thin high clouds of ice, combed into fibres by the wind
                vec2 q = d.xz / (d.y + 0.16);
                q = mat2(0.92, 0.39, -0.39, 0.92) * q + vec2(uTime * 0.0022, 0.0);
                vec2 bend = texture2D(uNoise, q * 0.021).rg - 0.5;
                float where = smoothstep(0.50, 0.84, texture2D(uNoise, q * vec2(0.026, 0.05) + 0.37).r);
                vec2 comb = q + bend * vec2(2.2, 1.1);
                float fibre = texture2D(uNoise, comb * vec2(0.030, 0.21)).g * 0.5 + texture2D(uNoise, comb * vec2(0.07, 0.55) + 0.2).r * 0.3
                    + texture2D(uNoise, comb * vec2(0.15, 1.3) + 0.6).g * 0.2;
                float veil = where * smoothstep(0.30, 0.78, fibre) * smoothstep(0.03, 0.26, d.y);
                c = mix(c, mix(u_lit, u_horizon, 0.22) + u_sun * pow(s, 9.0) * 0.25, veil * 0.36 * (1.0 - 0.7 * uNight));
            }
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
        }`,
});

// drawn after everything solid, so that it is only worked out where one can see it
const SkyDome = () => <mesh geometry={dome} material={domeMaterial} frustumCulled={false} renderOrder={1} raycast={() => null} />;

export default SkyDome;
