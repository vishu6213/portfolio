import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SAKURA } from './sakuraTheme';
import { useSakuraTextures } from './useSakuraTextures';

const vertexShader = /* glsl */`
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const make = (fragment, uniforms, options = {}) => new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: `uniform float uAmount, uTime, uSide;\nvarying vec2 vUv;\n${fragment}`,
    uniforms: { uAmount: { value: 0 }, uTime: { value: 0 }, uSide: { value: 1 }, ...uniforms },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    ...options,
});

/* Light leaking around the frame, fading softly into the wall. */
const HALO = 0.75;
const haloFragment = (width, height) => /* glsl */`
void main() {
    vec2 size = vec2(${width.toFixed(3)}, ${height.toFixed(3)});
    vec2 p = abs((vUv - 0.5) * (size + ${(HALO * 2).toFixed(2)})) - size * 0.5;
    float d = length(max(p, 0.0));
    float glow = pow(clamp(1.0 - d / ${HALO.toFixed(2)}, 0.0, 1.0), 2.4);
    float idle = 0.10 + 0.05 * sin(uTime * 1.6);
    float outside = smoothstep(-0.06, 0.0, max(p.x, p.y));
    float strength = mix(mix(0.0, idle, outside), mix(0.05, 0.32, outside), uAmount);
    gl_FragColor = vec4(vec3(1.0, 0.72, 0.42), glow * strength);
    #include <colorspace_fragment>
}`;

/* Warm light falling through the gap onto the floor, spreading and softening with distance. */
const spillFragment = /* glsl */`
void main() {
    float away = 1.0 - vUv.y;
    float x = (vUv.x - 0.5) * uSide;
    float open = 0.10 + 0.22 * uAmount;
    float center = 0.17 - away * 0.10;
    float soft = 0.05 + away * 0.24;
    float beam = smoothstep(open * 0.5 + soft + away * 0.12, open * 0.5 - soft * 0.4, abs(x - center));
    float fade = pow(1.0 - away, 1.5) * smoothstep(0.0, 0.03, away);
    float flicker = 0.94 + 0.06 * sin(uTime * 3.1) * sin(uTime * 1.7);
    gl_FragColor = vec4(vec3(1.0, 0.72, 0.40), beam * fade * uAmount * 0.70 * flicker);
    #include <colorspace_fragment>
}`;

/* The paper screen glowing at the end of the passage behind the door. */
const screenFragment = /* glsl */`
uniform sampler2D uMap;
uniform float uFade;
void main() {
    vec3 paper = texture2D(uMap, vec2(vUv.x * 0.48 + 0.01, vUv.y * 0.98)).rgb;
    float lamp = exp(-dot((vUv - vec2(0.5, 0.52)) * vec2(1.5, 1.7), (vUv - vec2(0.5, 0.52)) * vec2(1.5, 1.7)) * 2.6);
    float flicker = 0.97 + 0.03 * sin(uTime * 2.7) * sin(uTime * 6.3);
    vec3 color = paper * mix(vec3(0.50, 0.30, 0.20), vec3(1.30, 0.98, 0.66), lamp * flicker);
    gl_FragColor = vec4(color, uFade);
    #include <colorspace_fragment>
}`;

/* Soft shade on a door leaf: it deepens towards the edge that has swung in, and under the lintel. */
const shadeFragment = /* glsl */`
void main() {
    float reach = uSide > 0.0 ? vUv.x : 1.0 - vUv.x;
    float edge = smoothstep(0.05, 1.0, reach);
    float lintel = smoothstep(0.86, 1.0, vUv.y) * 0.5;
    gl_FragColor = vec4(vec3(0.10, 0.035, 0.015), clamp(edge * edge * 0.42 + lintel, 0.0, 0.6) * uAmount);
    #include <colorspace_fragment>
}`;

/** Fades a value in and out smoothly while the door is hovered or open. */
const useAmount = (active, materials) => {
    const amount = useRef(0);
    useFrame(({ clock }, delta) => {
        amount.current = THREE.MathUtils.damp(amount.current, active ? 1 : 0, active ? 5 : 4, delta);
        materials.forEach((material) => {
            material.uniforms.uAmount.value = amount.current;
            material.uniforms.uTime.value = clock.elapsedTime;
        });
    });
    useEffect(() => () => materials.forEach((material) => material.dispose()), [materials]);
};

/** Glow around a door and the light it lets out over the floor. */
export const DoorLight = ({ active, side, width, height, y, floorY }) => {
    const materials = useMemo(() => {
        const uSide = { value: side === 'left' ? 1 : -1 };
        return [
            make(haloFragment(width, height), {}, { blending: THREE.AdditiveBlending }),
            make(spillFragment, { uSide }, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
        ];
    }, [side, width, height]);
    useAmount(active, materials);

    return (
        <>
            <mesh position={[0, y, 0.03]} material={materials[0]}>
                <planeGeometry args={[width + HALO * 2, height + HALO * 2]} />
            </mesh>
            <mesh position={[0, floorY + 0.014, 0.98]} rotation={[-Math.PI / 2, 0, 0]} material={materials[1]}>
                <planeGeometry args={[2.6, 1.9]} />
            </mesh>
        </>
    );
};

/** The shade on the leaf itself; belongs inside the group that swings. */
export const DoorShade = ({ active, side, ...props }) => {
    const materials = useMemo(() => [make(shadeFragment, { uSide: { value: side === 'left' ? 1 : -1 } })], [side]);
    useAmount(active, materials);
    const { width, height, position } = props;
    return (
        <mesh position={position} material={materials[0]}>
            <planeGeometry args={[width, height]} />
        </mesh>
    );
};

/** Lit paper screen that closes the passage until the door is really opened. */
export const PassageScreen = ({ open, position }) => {
    const [map] = useSakuraTextures([SAKURA.doorWallLeft]);
    const mesh = useRef();
    const materials = useMemo(() => [make(screenFragment, { uMap: { value: map }, uFade: { value: 1 } })], [map]);
    useAmount(true, materials);
    useFrame((_, delta) => {
        const fade = materials[0].uniforms.uFade;
        fade.value = THREE.MathUtils.damp(fade.value, open ? 0 : 1, 7, delta);
        mesh.current.visible = fade.value > 0.01;
    });
    return (
        <mesh ref={mesh} position={position} material={materials[0]}>
            <planeGeometry args={[2.2, 2.4]} />
        </mesh>
    );
};
