import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FIRE, LOOP, route, useFlight, wrap } from '../sky/flight';
import { SKY_GLSL, sky } from '../sky/skyLight';

const LANTERNS = 110;
const PETALS = 150;
const FROM = 338;           // lanterns fill the route from here ...
const TO = 446;             // ... to here
const seeded = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

const paper = new THREE.LatheGeometry(new THREE.SplineCurve([[0.30, -0.5], [0.40, -0.42], [0.50, 0], [0.52, 0.30], [0.42, 0.50], [0.18, 0.60], [0.001, 0.61]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(14), 24);
const instanced = (base, count, attributes) => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index;
    ['position', 'normal', 'uv'].forEach((name) => geometry.setAttribute(name, base.attributes[name]));
    Object.entries(attributes).forEach(([name, [size, fill]]) => {
        const data = new Float32Array(count * size);
        for (let i = 0; i < count; i++) data.set(fill(i), i * size);
        geometry.setAttribute(name, new THREE.InstancedBufferAttribute(data, size));
    });
    geometry.instanceCount = count;
    return geometry;
};

const shared = { uPlane: { value: new THREE.Vector3() }, uShift: { value: 0 }, uLight: { value: 0 }, uHero: { value: new THREE.Vector4() } };
const LANTERN_GLSL = /* glsl */`
    uniform float uTime, uShift;
    uniform vec3 uPlane;
    uniform vec4 uHero;             // the lantern that meets the plane: where it is, how it flares up
    attribute vec3 aHome;
    attribute vec2 aKind;           // size, phase
    vec3 lanternAt() {
        if (aKind.y < 0.0) return uHero.xyz;
        vec3 at = aHome + vec3(sin(uTime * 0.35 + aKind.y * 9.0) * 0.8, 0.0, uShift);
        at.y += mod(uTime * 0.45 + aKind.y * 34.0, 34.0) - 17.0;
        vec3 away = at - uPlane;                                             // the plane pushes them aside
        return at + normalize(away + 0.001) * 2.6 * exp(-dot(away, away) * 0.07);
    }`;
const lanternMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...sky, ...shared },
    vertexShader: /* glsl */`
        ${LANTERN_GLSL}
        varying vec3 vAt, vN;
        varying vec2 vUp;
        void main() {
            vec3 at = lanternAt();
            vec3 p = position;
            vUp = vec2(position.y, aKind.y);
            float a = sin(uTime * 0.9 + aKind.y * 20.0) * 0.16 + (aKind.y < 0.0 ? uHero.w * 0.9 : 0.0);
            p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;
            vN = normal;
            vAt = at + p * aKind.x * vec3(1.0, 1.35, 1.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
        }`,
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        varying vec3 vAt, vN;
        varying vec2 vUp;
        void main() {
            float flicker = 0.9 + 0.1 * sin(uTime * 11.0 + vUp.y * 50.0) * sin(uTime * 7.3 + vUp.y * 90.0);
            float glow = smoothstep(0.75, -0.55, vUp.x);
            vec3 v = normalize(uCam - vAt);
            float edge = pow(1.0 - abs(dot(normalize(vN), v)), 2.0);
            vec3 c = mix(vec3(0.80, 0.17, 0.03), vec3(1.0, 0.52, 0.13), glow) * (0.60 + 0.62 * glow) * flicker;
            c *= 1.0 - 0.32 * edge - 0.14 * smoothstep(0.42, 0.5, abs(fract(atan(vN.x, vN.z) * 1.27) - 0.5));       // folds of the paper
            c += vec3(1.0, 0.85, 0.5) * smoothstep(-0.36, -0.5, vUp.x) * 0.8;
            gl_FragColor = vec4(haze(c, vAt, 0.55), 1.0);
            #include <colorspace_fragment>
        }`,
});
const glowMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...sky, ...shared },
    vertexShader: /* glsl */`
        ${LANTERN_GLSL}
        uniform vec3 uCam;
        varying vec2 vQ;
        varying float vFade;
        void main() {
            vec3 at = lanternAt();
            vQ = position.xy * 2.0;
            vFade = exp(-distance(at, uCam) * 0.012);
            vec4 p = modelViewMatrix * vec4(at, 1.0);
            p.xy += position.xy * aKind.x * 6.0;
            gl_Position = projectionMatrix * p;
        }`,
    fragmentShader: /* glsl */`
        uniform float uLight;
        varying vec2 vQ;
        varying float vFade;
        void main() {
            float d = max(1.0 - length(vQ), 0.0);
            gl_FragColor = vec4(vec3(1.0, 0.48, 0.14) * d * d * d * 0.20 * vFade * uLight, 1.0);
            #include <colorspace_fragment>
        }`,
});
const lanternData = {
    aHome: [3, (i) => {
        const s = FROM + ((i + seeded(i, 1)) / LANTERNS) * (TO - FROM);
        const at = route(s);
        const aside = (3.6 + seeded(i, 2) ** 1.4 * 21) * (i % 2 ? 1 : -1);
        return [at.x + aside, at.y + 2 + (seeded(i, 3) - 0.5) * 8, -s];
    }],
    aKind: [2, (i) => (i ? [0.75 + seeded(i, 4) * 0.7, seeded(i, 5)] : [1.25, -0.5])],
};
const lanterns = instanced(paper, LANTERNS, lanternData);
const glows = instanced(new THREE.PlaneGeometry(1, 1), LANTERNS, lanternData);

const petalShape = new THREE.CircleGeometry(0.5, 8).scale(0.62, 1, 1);
const petals = instanced(petalShape, PETALS, { aSeed: [4, (i) => [seeded(i, 6), seeded(i, 7), seeded(i, 8), seeded(i, 9)]] });
const petalMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: sky,
    vertexShader: /* glsl */`
        uniform vec3 uCam;
        uniform float uTime;
        attribute vec4 aSeed;
        varying vec3 vAt, vN;
        varying float vUp;
        mat3 spin(vec3 a) { vec3 c = cos(a), s = sin(a); return mat3(c.y*c.z, c.y*s.z, -s.y, s.x*s.y*c.z-c.x*s.z, s.x*s.y*s.z+c.x*c.z, s.x*c.y, c.x*s.y*c.z+s.x*s.z, c.x*s.y*s.z-s.x*c.z, c.x*c.y); }
        void main() {
            vec3 box = vec3(44.0, 26.0, 52.0);
            vec3 drift = vec3(uTime * 1.5 + sin(uTime * 0.7 + aSeed.w * 30.0) * 1.2, -uTime * 0.55 + sin(uTime * 1.1 + aSeed.x * 20.0) * 0.5, uTime * 0.6);
            vec3 at = mod(aSeed.xyz * box + drift - uCam, box) - box * vec3(0.5, 0.5, 0.88);
            float gone = smoothstep(1.5, 4.0, length(at)) * smoothstep(0.5, 0.42, max(abs(at.x) / box.x, abs(at.y) / box.y));
            mat3 turn = spin(vec3(uTime * (0.8 + aSeed.y), uTime * (0.6 + aSeed.z * 1.4), aSeed.x * 6.0) + aSeed.wzy * 6.28);
            vec3 p = position;
            vUp = p.y;
            p.z += (p.x * p.x + p.y * p.y * 0.5) * 0.9;
            vN = turn * vec3(0.0, 0.0, 1.0);
            vAt = uCam + at + turn * p * (0.15 + aSeed.w * 0.13) * gone;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
        }`,
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        varying vec3 vAt, vN;
        varying float vUp;
        void main() {
            vec3 v = normalize(uCam - vAt);
            vec3 n = normalize(vN);
            if (dot(n, v) < 0.0) n = -n;
            vec3 c = mix(vec3(1.0, 0.42, 0.56), vec3(1.0, 0.80, 0.86), smoothstep(-0.5, 0.3, vUp));
            c = c * (mix(u_shade, u_lit, 0.72) * 0.72 + u_sun * (max(dot(n, KEY), 0.0) * 0.35 + pow(max(dot(-v, u_sunDir), 0.0), 3.0) * 0.4));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
        }`,
});

const rest = new THREE.Vector3();
const wing = new THREE.Vector3();

/** Things that float on the wind: paper lanterns in the evening, cherry petals all day. */
const Drift = ({ flight }) => {
    const group = useRef();
    useMemo(() => { shared.uLight.value = 0; }, []);
    useFlight(flight, useCallback((f) => {
        const ahead = wrap(FROM - f.pos + 170, LOOP) - 170;
        group.current.visible = ahead < 120;
        shared.uShift.value = -(f.pos + ahead - FROM);
        shared.uPlane.value.copy(f.plane);
        // one lantern hangs in the way: it drifts onto the right wing, and is knocked aside
        const gone = FROM - ahead - FIRE.touch;           // below zero before they meet
        route(f.pos - gone + 9.6, rest);
        rest.x += 2.6;
        rest.y += -0.4;
        wing.set(1.15, 1.02, 0.1).applyMatrix4(f.planeMatrix);
        const meet = THREE.MathUtils.smoothstep(gone, -17, -1);
        const away = THREE.MathUtils.clamp(gone / 14, 0, 1);
        shared.uHero.value.set(
            THREE.MathUtils.lerp(rest.x, wing.x, meet * (1 - away)) + away * 2.5,
            THREE.MathUtils.lerp(rest.y, wing.y, meet * (1 - away)) + away * 1.5,
            rest.z, Math.max(0, away * 1.5));
        shared.uLight.value = THREE.MathUtils.smoothstep(f.mood > 3.4 ? 0 : f.mood, 0.7, 1.8);
    }, []));
    return (
        <>
            <group ref={group}>
                <mesh geometry={lanterns} material={lanternMaterial} frustumCulled={false} raycast={() => null} />
                <mesh geometry={glows} material={glowMaterial} frustumCulled={false} renderOrder={6} raycast={() => null} />
            </group>
            <mesh geometry={petals} material={petalMaterial} frustumCulled={false} raycast={() => null} />
        </>
    );
};

export default Drift;
