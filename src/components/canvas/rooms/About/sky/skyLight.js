import * as THREE from 'three';

/* The light of the sky. Every object in the room takes its colours from here, so all of it sits in one world.
   The flight starts at noon, reaches the golden hour at the islands and dusk at the balloons. */
const hex = (value) => new THREE.Color(value);
const sun = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const MOODS = [
    { zenith: hex('#1c67bd'), mid: hex('#5aabe6'), horizon: hex('#d3ecfa'), sun: hex('#fff2d0'), lit: hex('#ffffff'), shade: hex('#7fa6d6'), deep: hex('#4f82c4'), sunDir: sun(-0.76, 0.58, 0.16) },
    { zenith: hex('#3f78bd'), mid: hex('#93bfe0'), horizon: hex('#ffe2b4'), sun: hex('#ffdf9e'), lit: hex('#fff5e2'), shade: hex('#93a0cf'), deep: hex('#6d7fc0'), sunDir: sun(-0.66, 0.34, -0.67) },
    { zenith: hex('#3a4794'), mid: hex('#c77fae'), horizon: hex('#ffc792'), sun: hex('#ffd89c'), lit: hex('#ffe9d2'), shade: hex('#a07ab8'), deep: hex('#6a5aa6'), sunDir: sun(-0.40, 0.15, -0.90) },
    { zenith: hex('#070f38'), mid: hex('#1d3180'), horizon: hex('#5a68c4'), sun: hex('#b4c6ff'), lit: hex('#b9c8f6'), shade: hex('#3d4c9c'), deep: hex('#1f2d70'), sunDir: sun(0.42, 0.40, -0.82) },
];
const KEYS = Object.keys(MOODS[0]);

export const sky = {
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3() },       // the eye, in the coordinates of the flight
    uToFlight: { value: new THREE.Matrix4() },  // from the scene to the coordinates of the flight
    uNoise: { value: null },
    uBuffer: { value: new THREE.Vector2(1, 1) },    // size of the picture in pixels
    uNight: { value: 0 },
    uDisc: { value: 1 },                        // the sun or the moon can be seen
    ...Object.fromEntries(KEYS.map((key) => [`u_${key}`, { value: MOODS[0][key].clone() }])),
};

/** 0 noon, 1 golden hour, 2 dusk, 3 night, 4 noon again */
export const setMood = (time) => {
    const at = THREE.MathUtils.clamp(time, 0, 3.999);
    const from = MOODS[Math.floor(at)];
    const to = MOODS[(Math.floor(at) + 1) % 4];
    const mix = at % 1;
    sky.uNight.value = 1 - Math.min(1, Math.abs(at - 3));
    sky.uDisc.value = at > 2 ? THREE.MathUtils.smoothstep(Math.abs(mix - 0.5), 0.15, 0.5) : 1;       // it sets, and the moon rises
    KEYS.forEach((key) => sky[`u_${key}`].value.copy(from[key]).lerp(to[key], mix));
    sky.u_sunDir.value.normalize();
};

export const SKY_GLSL = /* glsl */`
uniform vec3 u_zenith, u_mid, u_horizon, u_sun, u_lit, u_shade, u_deep, u_sunDir, uCam;
uniform float uTime, uNight, uDisc;
uniform vec2 uBuffer;
uniform sampler2D uNoise;
const vec3 KEY = vec3(-0.485, 0.756, 0.44);   // the clouds are lit from here, so everything else is too
vec3 skyGradient(vec3 d) {
    vec3 c = mix(u_horizon, u_mid, smoothstep(-0.02, 0.24, d.y));
    c = mix(c, u_zenith, smoothstep(0.16, 0.72, d.y));
    return mix(c, mix(u_mid, u_shade, 0.35), smoothstep(-0.03, -0.42, d.y));
}
vec3 haze(vec3 c, vec3 at, float amount) {
    vec3 ray = at - uCam;
    float far = length(ray);
    float back = pow(max(dot(ray / far, u_sunDir), 0.0), 5.0);
    return mix(c, mix(u_horizon, u_mid, 0.18) + u_sun * back * 0.12, (1.0 - exp(-max(far - 18.0, 0.0) * 0.0062)) * amount);
}
vec3 lit(vec3 albedo, vec3 n, vec3 at, float gloss) {
    vec3 v = normalize(uCam - at);
    float key = max(dot(n, KEY) * 0.72 + 0.28, 0.0);
    vec3 light = mix(u_shade, u_lit, n.y * 0.5 + 0.5) * 0.52 + u_sun * key * key * 0.78 + u_lit * max(dot(n, v), 0.0) * 0.26;
    float edge = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 c = albedo * light + u_sun * edge * pow(max(dot(-v, u_sunDir), 0.0), 2.0) * 0.3;
    c += u_sun * pow(max(dot(n, normalize(KEY + v)), 0.0), 60.0) * gloss;
    return haze(c, at, 0.8);
}`;

/** A material that shares the light. `vertex` may move `p` (the local position) before it is placed. */
export const skyMaterial = ({ vertex = '', vertexHead = '', fragment, fragmentHead = '', uniforms = {}, ...rest }) => new THREE.ShaderMaterial({
    uniforms: { ...sky, ...uniforms },
    vertexShader: /* glsl */`
        uniform mat4 uToFlight;
        uniform float uTime;
        uniform vec3 uCam;
        varying vec3 vAt, vNormalF;
        varying vec2 vUv;
        ${vertexHead}
        void main() {
            vec3 p = position;
            vec3 n = normal;
            vUv = uv;
            ${vertex}
            mat4 toWorld = modelMatrix;
            #ifdef USE_INSTANCING
                toWorld = modelMatrix * instanceMatrix;
            #endif
            vec4 world = toWorld * vec4(p, 1.0);
            vAt = (uToFlight * world).xyz;
            vNormalF = mat3(uToFlight) * mat3(toWorld) * n;
            gl_Position = projectionMatrix * viewMatrix * world;
        }`,
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        varying vec3 vAt, vNormalF;
        varying vec2 vUv;
        ${fragmentHead}
        void main() {
            ${fragment}
            #include <colorspace_fragment>
        }`,
    ...rest,
});
