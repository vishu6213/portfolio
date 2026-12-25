import * as THREE from 'three';
import { WATER } from './flight';
import { sky } from './skyLight';

/* The sea below the clouds. It has no surface of its own: every pixel of the sky that looks down works out where it
   meets the water. The mountains are drawn a second time upside down (mirror) for the reflection. */
export const seaUniforms = {
    uMirror: { value: null }, uMirrored: { value: 0 }, uLand: { value: null }, uWaves: { value: null }, uLandAt: { value: new THREE.Vector4(-150, 172, 300, 150) },
    uPlane: { value: new THREE.Vector3() }, uWakeSea: { value: 0 }, uWay: { value: 1 },
};

export const SEA_GLSL = /* glsl */`
    uniform sampler2D uMirror, uLand, uWaves;
    uniform vec4 uLandAt;
    uniform vec3 uPlane;
    uniform float uMirrored, uWakeSea, uWay;
    vec3 sea(vec3 d) {
        float high = max(uCam.y - ${WATER.toFixed(1)}, 0.4);
        float far = high / max(-d.y, 0.0004);
        vec2 q = uCam.xz + d.xz * far;
        float t = uTime;
        float close = exp(-far * 0.010), closer = exp(-far * 0.045);
        // one picture of a wind sea at four sizes, each running its own way
        vec3 w1 = texture2D(uWaves, q * 0.016 + t * vec2(0.0040, 0.0018)).rgb;
        vec3 w2 = texture2D(uWaves, mat2(0.80, 0.60, -0.60, 0.80) * q * 0.047 + t * vec2(0.010, -0.004)).rgb;
        vec3 w3 = texture2D(uWaves, mat2(0.92, -0.39, 0.39, 0.92) * q * 0.145 + t * vec2(0.026, 0.012)).rgb;
        vec2 slope = (w1.rg - 0.5) * 0.46 + (w2.rg - 0.5) * 0.56 + (w3.rg - 0.5) * 0.44 * close;
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

        // the wake opens behind the plane; the wind of its wings roughens the water below it
        vec2 b = (q - uPlane.xz) * vec2(1.0, uWay);
        float behind = smoothstep(-0.6, 1.2, b.y) * exp(-max(b.y, 0.0) * 0.055);
        float arm = abs(b.x) - 0.25 - max(b.y, 0.0) * 0.20;
        float wake = uWakeSea * behind * (smoothstep(0.55 + b.y * 0.02, 0.0, abs(arm)) + 0.45 * smoothstep(0.7, 0.0, abs(b.x)));
        n = normalize(n + vec3(sign(b.x) * wake * 0.5, 0.0, wake * 0.3));

        vec3 r = reflect(d, n);
        r.y = abs(r.y);
        float mirror = 0.03 + 0.80 * pow(1.0 - max(dot(-d, n), 0.0), 4.0);
        vec3 above = skyGradient(r);
        if (uMirrored > 0.5) {
            vec4 m = texture2D(uMirror, gl_FragCoord.xy / uBuffer + n.xz * vec2(0.05, 0.10) * (0.25 + close));
            above = mix(above, m.rgb, m.a);
        }
        float dapple = 0.72 + 0.5 * smoothstep(0.35, 0.65, texture2D(uNoise, q * 0.0035 + t * 0.0006).r);     // shadows of the clouds
        vec3 deep = u_deep * u_deep * vec3(0.26, 0.74, 0.86) + u_mid * vec3(0.02, 0.09, 0.10);
        vec3 body = deep * dapple + u_mid * vec3(0.0, 0.22, 0.20) * smoothstep(0.0, 0.34, slope.x + slope.y) * close;

        // shallow water, and foam that washes along the shore
        vec2 land = vec2((q.x - uLandAt.x) / uLandAt.z, (-q.y - uLandAt.y) / uLandAt.w);
        float ground = (texture2D(uLand, clamp(vec2(land.x, 1.0 - land.y), 0.001, 0.999)).a - 0.5) * 12.0;
        float foam = 0.0;
        if (land.x > 0.0 && land.x < 1.0 && land.y > 0.0 && land.y < 1.0) {
            body = mix(body, u_mid * vec3(0.10, 0.72, 0.62) * dapple, smoothstep(-5.0, -0.3, ground) * 0.75);
            float wash = ground + 0.55 + sin(t * 0.9 + w1.r * 14.0) * 0.35;
            foam = smoothstep(-0.7, 0.2, wash) * smoothstep(0.25, 0.70, w2.b * 0.5 + w3.b * 0.5 + smoothstep(-0.5, 0.3, wash) * 0.3);
        }
        vec3 c = mix(body, above, mirror);
        float to = max(dot(r, u_sunDir), 0.0);
        c += u_sun * uDisc * (pow(to, 60.0) * 0.45 + pow(to, 420.0) * 3.0 * dapple);
        foam = max(foam, smoothstep(0.52, 0.80, w2.b * 0.45 + w1.b * 0.45 + slope.x * 0.35) * smoothstep(0.3, 0.75, w3.b) * 0.65 * close);       // white caps
        if (wake > 0.004) {                                                    // churned water, torn into streaks and flecks
            vec2 k = vec2(b.x, q.y);
            float churn = texture2D(uNoise, k * vec2(0.115, 0.050)).r * 0.55 + texture2D(uNoise, k * vec2(0.37, 0.21) + 0.3).r * 0.30 + texture2D(uNoise, k * vec2(0.90, 0.62) + 0.7).r * 0.15;
            foam = max(foam, smoothstep(0.0, 0.30, wake * 0.62 + churn - 0.66 + (w3.b - 0.5) * 0.10));
        }
        c = mix(c, u_lit * (0.72 + 0.28 * dapple), clamp(foam, 0.0, 1.0) * 0.85);
        vec2 s = q - uPlane.xz - u_sunDir.xz / max(u_sunDir.y, 0.25) * (${WATER.toFixed(1)} - uPlane.y);
        c *= 1.0 - 0.45 * uWakeSea * smoothstep(1.3, 0.2, length(s * vec2(0.9, 0.7)));       // shadow of the plane
        return mix(skyGradient(vec3(d.x, 0.0, d.z)), c, exp(-far * 0.0036));
    }`;

const mirrorCamera = new THREE.PerspectiveCamera();
mirrorCamera.matrixWorldAutoUpdate = false;
const toWorld = new THREE.Matrix4();
const flip = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * WATER, 0, 0, 1, 0, 0, 0, 0, 1);
const clear = new THREE.Color();
export const seenFrom = { value: new THREE.Vector3() };       // the eye the far things are drawn for
let target = null;

/** Draws `solids` as the water shows them. Only close to the surface can one tell. */
export const drawMirror = (gl, camera, flight, first = false) => {
    const seen = [...flight.solids].filter((mesh) => mesh.visible || first);
    const wanted = seen.length > 0 && (flight.cam.y < -6 || first);
    seaUniforms.uMirrored.value = wanted ? 1 : 0;
    if (!wanted) return;
    const w = Math.ceil(sky.uBuffer.value.x / 3);
    const h = Math.ceil(sky.uBuffer.value.y / 3);
    target ??= new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    seaUniforms.uMirror.value = target.texture;
    toWorld.copy(sky.uToFlight.value).invert();
    mirrorCamera.matrixWorldInverse.copy(camera.matrixWorldInverse).multiply(toWorld).multiply(flip).multiply(sky.uToFlight.value);
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    seenFrom.value.copy(sky.uCam.value).setY(2 * WATER - sky.uCam.value.y);
    const before = gl.getRenderTarget();
    gl.getClearColor(clear);
    const alpha = gl.getClearAlpha();
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.setClearColor(0x000000, 0);
    gl.setRenderTarget(target);
    gl.clear(true, true, false);
    seen.forEach((mesh) => {
        const { visible, geometry } = mesh;
        mesh.visible = true;
        mesh.geometry = mesh.userData.coarse ?? geometry;
        // the first time the shaders are only handed over; the driver works on them in the background
        if (first === 'compile') gl.compile(mesh, mirrorCamera); else gl.render(mesh, mirrorCamera);
        mesh.visible = visible;
        mesh.geometry = geometry;
    });
    gl.setRenderTarget(before);
    gl.setClearColor(clear, alpha);
    gl.autoClear = auto;
    seenFrom.value.copy(sky.uCam.value);
};
