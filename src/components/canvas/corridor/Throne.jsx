import { useEffect, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { FLOOR_Y } from './sakuraTheme';
import { corridorSeen } from './corridorLight';
import { asBytes, shapeReader } from './shapeFile';

/* A carved throne: buttoned scarlet velvet, black lacquer, blackened steel with cherry blossoms. The file: counts, box, corners, what every
   corner is made of (0 velvet, 1 lacquer, 2 steel) and how much light reaches it with the character seated. */
const THRONE = '/models/hero/throne-1.shape';

const vertex = /* glsl */`
    attribute float aKind, aLight;
    varying vec3 vN, vWorld, vOwn;
    varying vec2 vLook;
    void main() {
        vOwn = position;
        vLook = vec2(aKind, aLight);
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        #ifdef MIRROR
            world.y = 2.0 * float(${FLOOR_Y}) - world.y;
            float reach = (cameraPosition.y - float(${FLOOR_Y}) - 0.003) / max(cameraPosition.y - world.y, 0.001);
            world.xyz = mix(cameraPosition, world.xyz, min(reach, 1.0));
        #endif
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
    }`;

const fragment = /* glsl */`
    varying vec3 vN, vWorld, vOwn;
    varying vec2 vLook;
    ${corridorSeen}
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
    }
    void main() {
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), eye = normalize(cameraPosition - vWorld);
        float facing = clamp(dot(n, eye), 0.0, 1.0), kind = vLook.x, light = smoothstep(0.02, 0.92, vLook.y);
        float sun = max(dot(n, normalize(vec3(-0.80, 0.42, 0.44))), 0.0) * light, sky = 0.5 + 0.5 * dot(n, normalize(vec3(-0.40, 0.85, 0.30)));
        vec3 color;
        if (kind < 0.5) {
            // velvet: dark where it is seen straight, bright where the pile is seen from the side
            float pile = noise(vOwn.xy * 210.0 + vOwn.z * 90.0) * 0.5 + noise(vOwn.xz * 23.0 + vOwn.y * 14.0) * 0.5;
            vec3 deep = vec3(0.160, 0.0024, 0.0062), glow = vec3(0.86, 0.020, 0.034);
            float sheen = pow(1.0 - facing, 1.7);
            color = deep * (0.75 + 0.8 * sky) + glow * (0.34 * sun + 0.42 * sheen * (0.35 + 0.65 * sky)) + vec3(0.075, 0.0012, 0.0036) * sky;
            color *= (0.86 + 0.28 * pile) * mix(light, 1.0, 0.18);
            // his head stands before the back and shades it, more on the side away from the balcony
            vec2 behind = (vOwn.xy - vec2(0.045, 1.52)) / vec2(0.21, 0.25);
            color *= 1.0 - 0.62 * smoothstep(1.35, 0.35, length(behind)) * step(vOwn.z, 0.0);
        } else if (kind < 1.5) {
            vec3 back = reflect(-eye, n), seen = corridorSeen(vWorld, back, 0.25);
            color = vec3(0.0045, 0.0042, 0.0050) * (0.6 + 0.9 * sky + 0.9 * sun);
            color += mix(vec3(dot(seen, vec3(0.35, 0.5, 0.15))), seen, 0.35) * (0.030 + 0.40 * pow(1.0 - facing, 4.0));
            color += vec3(1.0, 0.93, 0.84) * pow(max(dot(back, normalize(vec3(-0.80, 0.42, 0.45))), 0.0), 26.0) * 0.22;
        } else {
            // blackened steel takes only the brightness of what it mirrors, hardly its colour
            vec3 metal = vec3(0.60, 0.59, 0.61), seen = corridorSeen(vWorld, reflect(-eye, n), 0.26);
            seen = mix(vec3(dot(seen, vec3(0.35, 0.5, 0.15))), seen, 0.18);
            color = seen * seen * metal * 1.15 + metal * metal * (0.07 + 0.10 * sky + 0.42 * sun * sun);
            color += vec3(1.0, 0.95, 0.88) * pow(max(dot(reflect(-eye, n), normalize(vec3(-0.80, 0.42, 0.45))), 0.0), 34.0) * 0.9;
        }
        color *= mix(0.22, 1.0, light) * mix(0.66, 1.0, smoothstep(-0.05, 0.5, vOwn.y));
        color += vec3(0.055, 0.022, 0.010) * max(-n.y, 0.0) * smoothstep(0.7, 0.0, vOwn.y);
        #ifdef MIRROR
            float graze = 0.10 + 0.90 * pow(1.0 - clamp(eye.y, 0.0, 1.0), 4.0), far = clamp(vOwn.y / 0.6, 0.0, 1.0);
            gl_FragColor = vec4(color * vec3(0.72, 0.56, 0.46), 0.42 * graze * (1.0 - far) * (1.0 - far));
        #else
            gl_FragColor = vec4(color, 1.0);
        #endif
        #include <colorspace_fragment>
    }`;

const read = (data) => {
    const file = shapeReader(data), [corners, places] = file.next(Uint32Array, 4), geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', file.places(corners, file.next(Float32Array, 6)));
    geometry.setAttribute('aKind', new THREE.BufferAttribute(file.next(Uint8Array, corners), 1));
    geometry.setAttribute('aLight', new THREE.BufferAttribute(file.next(Uint8Array, corners), 1, true));
    file.align();
    geometry.setIndex(new THREE.BufferAttribute(file.next(Uint16Array, places), 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
};

useLoader.preload(THREE.FileLoader, THRONE, asBytes);

/** The throne the character sits on. */
const Throne = ({ position = [0, 0, 0] }) => {
    const data = useLoader(THREE.FileLoader, THRONE, asBytes);
    const { shape, look, mirror } = useMemo(() => ({
        shape: read(data),
        look: new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, toneMapped: false }),
        mirror: new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, defines: { MIRROR: '' }, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false, toneMapped: false }),
    }), [data]);
    useEffect(() => () => { shape.dispose(); look.dispose(); mirror.dispose(); }, [shape, look, mirror]);
    return (
        <group position={position}>
            <mesh geometry={shape} material={mirror} renderOrder={-1} />
            <mesh geometry={shape} material={look} />
        </group>
    );
};

export default Throne;
