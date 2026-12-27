import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { REAL, ENTRANCE_HIDE_Z, DOORWAY_REF, corridorState } from './sakuraTheme';
import { useSakuraTextures } from './useSakuraTextures';
import { breeze, gustGlsl } from './breeze';
import GardenLife from './GardenLife';
import { IS_NIGHT, WINDOWS, vec3 } from './corridorLooks';

const PLANE_X = -4.5; // just behind the balcony railing
const Z_FROM = 26;
const Z_TO = -120;

const vertexShader = /* glsl */`
varying vec3 vWorld;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;

// Everything outside is one opaque surface, put together in view-direction space from photographs: a real sky with
// mountains, a lake that mirrors them, and blossoming trees that slide past while walking. The eye rests on the
// corridor, so the view is slightly out of focus and brighter than the room, as in any photo taken from indoors.
const fragmentShader = /* glsl */`
uniform sampler2D uSky, uTrees;
uniform float uTime;
varying vec3 vWorld;
${gustGlsl}

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}

// The panorama covers 180 degrees and -8 to 55 degrees of height. It is shown at half its size, as if seen from
// farther away, so the mountains fit below the lintel of the windows.
const float FAR = 2.1;
vec2 panorama(float az, float el) {
    return vec2(0.985 - az / 3.14159 * FAR - cameraPosition.z * 0.0012, clamp((el * FAR + 8.0) / 63.0, 0.004, 0.996));
}

vec4 treeRow(vec3 dir, float distanceOut, float topY, float period, float offset, float focus) {
    float t = distanceOut / max(-dir.x, 0.02);
    vec3 hit = cameraPosition + dir * t;
    float v = (hit.y - topY) / (period * 0.25) + 1.0;
    float u = -hit.z / period + offset;
    float high = smoothstep(0.3, 1.0, v);
    // the gust runs over the crowns as a bright wave and bends them
    float wave = gust(uTime - v * 0.35, hit.z * 0.9 + sin(hit.z * 0.7) * 1.5);
    float rustle = sin(uTime * 2.6 + u * 90.0 + v * 9.0) * 0.5 + sin(uTime * 1.7 - u * 47.0) * 0.5;
    u -= (wave * 0.0065 + rustle * 0.0011 * (0.4 + wave)) * high;
    v += (wave * 0.030 + rustle * 0.006) * high;
    vec4 c = texture2D(uTrees, vec2(u, clamp(v, 0.03, 0.99)), focus);
    c.a *= smoothstep(0.995, 0.96, v);
    // light sinks into the crowns from above
    c.rgb *= mix(vec3(0.76, 0.60, 0.68), vec3(1.10, 1.04, 1.05), smoothstep(-0.2, 0.95, v)) * (0.94 + 0.14 * wave * high);
    return c;
}

void main() {
    vec3 dir = normalize(vWorld - cameraPosition);
    float az = atan(-dir.x, -dir.z);
    float el = atan(dir.y, length(dir.xz)) * 57.29578;
    vec3 color;

    if (el > -0.9) {
        // clouds sail on without end: two copies of the sky move and take turns, the mountains stay where they are
        float moving = smoothstep(16.5, 24.0, el * FAR);
        float a = fract(uTime * 0.0085), b = fract(a + 0.5);
        vec2 at = panorama(az, max(el, 0.0));
        color = texture2D(uSky, at + vec2((a - 0.5) * 0.16 * moving, 0.0), 0.6).rgb;
        if (moving > 0.0) color = mix(color, texture2D(uSky, at + vec2((b - 0.5) * 0.16 * moving, 0.0), 0.6).rgb, abs(a - 0.5) * 2.0);
        // morning mist creeping along the foot of the mountains
        float mist = noise(vec2(az * 5.0 + uTime * 0.035, el * 0.22)) * 0.6 + noise(vec2(az * 11.0 - uTime * 0.05, el * 0.5 + 7.0)) * 0.4;
        color = mix(color, vec3(0.98, 0.94, 0.94), smoothstep(0.35, 0.80, mist) * smoothstep(5.0, 0.6, el) * 0.60);
    } else {
        // the lake
        float t = (-3.3 - cameraPosition.y) / min(dir.y, -0.005);
        vec2 p = cameraPosition.xz + dir.xz * t;
        float calm = 1.0 / (1.0 + t * 0.035);
        float wind = gust(uTime, p.y * 0.5);
        // long low waves with finer ones on them; far away they melt together
        float r1 = noise(vec2(p.x * 0.9 - uTime * 0.30, p.y * 2.1 + uTime * 0.40));
        float r2 = noise(vec2(p.x * 2.9 + uTime * 0.55, p.y * 6.7 - uTime * 0.80));
        float r3 = noise(vec2(p.x * 7.0 - uTime * 0.90, p.y * 17.0 + uTime * 1.30));
        float ripple = (r1 - 0.5) * 0.45 + (r2 - 0.5) * 0.40 + (r3 - 0.5) * 0.30 * calm;
        color = texture2D(uSky, panorama(az + ripple * 0.016, clamp(-el * 1.1 + 0.4 + ripple * (3.0 + 3.0 * wind), 0.0, 20.0)), 1.2).rgb;
        color = mix(color * vec3(0.72, 0.84, 0.93), vec3(0.34, 0.53, 0.68), 0.16 + 0.26 * smoothstep(0.35, 0.8, r1 * 0.5 + r2 * 0.5) + 0.10 * wind);
        // the sun breaks up on the waves
        float path = exp(-pow((az - 0.62) * 2.4, 2.0));
        float spark = smoothstep(0.60, 0.86, r3 * 0.62 + r2 * 0.38) * (0.4 + 0.6 * r1);
        color += vec3(1.0, 0.93, 0.80) * (spark * (0.12 + 0.85 * path) + path * 0.08);
        color = mix(color, vec3(0.95, 0.92, 0.94), smoothstep(-2.6, -0.9, el) * 0.55);
    }

    // the far shore, then the crowns right below the balcony
    vec4 row = treeRow(dir, 62.0, 1.15, 44.0, 0.37, 0.4);
    row.a *= smoothstep(-1.9, -1.2, el);
    color = mix(color, mix(row.rgb, vec3(0.93, 0.86, 0.92), 0.46), row.a);
    row = treeRow(dir, 9.0, -1.95, 13.0, 0.0, 0.4);
    color = mix(color, row.rgb, row.a);

    // brighter than the room, with sunshine in the haze
    color = 1.0 - pow(1.0 - min(color, vec3(1.0)), vec3(1.16));
    color = mix(color, vec3(1.0, 0.94, 0.85), 0.03 + 0.13 * smoothstep(0.7, 0.0, az));

    color = color * ${vec3(WINDOWS.outside)} + ${vec3(WINDOWS.added)};
    ${IS_NIGHT ? /* glsl */`
    // stars above the mountains, moonlight on the lake, and paper lanterns glowing on the far shore
    float open = (1.0 - row.a) * smoothstep(8.0, 15.0, el);
    vec2 q = vec2(az * 60.0, el * 1.1), cell = floor(q), o = fract(q) - 0.5 - (vec2(hash(cell + 1.3), hash(cell + 9.1)) - 0.5) * 0.7;
    color += vec3(0.80, 0.88, 1.0) * smoothstep(0.13, 0.0, length(o * vec2(1.0, 0.95))) * step(0.78, hash(cell)) * open * (0.6 + 0.4 * sin(uTime * 1.3 + hash(cell + 4.0) * 50.0));
    color += vec3(0.20, 0.27, 0.46) * exp(-pow((az - 0.62) * 2.6, 2.0)) * smoothstep(-0.9, -2.2, el) * (1.0 - row.a) * (0.25 + 0.75 * noise(vec2(az * 60.0, el * 9.0 - uTime * 0.7)));` : ''}
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
}`;

/** The view from the balcony: sky, drifting clouds, mountains and a valley of sakura trees. */
const SakuraOutdoors = () => {
    const [sky, trees] = useSakuraTextures([REAL.sky, REAL.trees], [REAL.trees]);
    if (sky.wrapS !== THREE.MirroredRepeatWrapping) {
        sky.wrapS = THREE.MirroredRepeatWrapping;
        sky.needsUpdate = true;
    }
    const root = useRef();
    const material = useMemo(() => new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        toneMapped: false,
        // an open doorway on this side shows its room instead
        stencilWrite: true,
        stencilRef: DOORWAY_REF,
        stencilFunc: THREE.NotEqualStencilFunc,
        uniforms: {
            uSky: { value: sky }, uTrees: { value: trees },
            uTime: breeze.uTime,
        },
    }), [sky, trees]);
    useEffect(() => () => material.dispose(), [material]);

    useFrame(({ camera }) => {
        if (!root.current) return;
        root.current.visible = camera.position.z < ENTRANCE_HIDE_Z && !corridorState.insideDoor;
    });

    return (
        <group ref={root}>
            <mesh material={material} position={[PLANE_X, -0.6, (Z_FROM + Z_TO) / 2]} rotation={[0, Math.PI / 2, 0]} frustumCulled={false}>
                <planeGeometry args={[Z_FROM - Z_TO, 14]} />
            </mesh>
            <GardenLife />
        </group>
    );
};

export default SakuraOutdoors;
