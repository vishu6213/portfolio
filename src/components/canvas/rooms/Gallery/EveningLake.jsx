import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { EVENING, EYE, FLOATING, LAKE_Y, keep, light } from './eveningTheme';
import { lakeShader } from './eveningShaders';

const dummy = new THREE.Object3D();

/** The view: evening sky over the mountains, the moon, and the lake that mirrors them. */
const EveningLake = () => {
    const [sky, moon, waves] = useTexture([EVENING.sky, EVENING.moon, EVENING.waves]);
    const { material, paper, wood, shape, base, boats } = keep('lake', () => {
        sky.colorSpace = moon.colorSpace = THREE.SRGBColorSpace;
        waves.wrapS = waves.wrapT = THREE.RepeatWrapping;
        waves.anisotropy = 4;
        [sky, moon, waves].forEach((texture) => { texture.needsUpdate = true; });
        light.uSky.value = sky;
        light.uMoon.value = moon;
        const shape = new THREE.CylinderGeometry(0.30, 0.25, 0.52, 4, 6, true).rotateY(Math.PI / 4).translate(0, 0.36, 0);
        return {
            material: new THREE.ShaderMaterial({ ...lakeShader, side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { ...light, uWaves: { value: waves } } }),
            // the candle inside shines through the paper: brightest low in the middle, darker along the frame
            paper: new THREE.ShaderMaterial({
                side: THREE.DoubleSide, toneMapped: false, uniforms: light,
                vertexShader: `varying vec2 vUv; varying float vPhase;
                    void main() { vUv = uv; vPhase = instanceMatrix[3].x; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
                fragmentShader: `uniform float uTime, uDim; varying vec2 vUv; varying float vPhase;
                    void main() {
                        vec2 p = vec2(fract(vUv.x * 4.0) - 0.5, vUv.y);
                        float flame = 0.93 + 0.07 * sin(uTime * 5.0 + vPhase * 9.0) * sin(uTime * 2.3 + vPhase);
                        float hot = exp(-dot((p - vec2(0.0, 0.30)) * vec2(1.7, 1.5), (p - vec2(0.0, 0.30)) * vec2(1.7, 1.5)) * 2.2) * flame;
                        vec3 c = mix(vec3(0.55, 0.13, 0.02), vec3(1.0, 0.66, 0.27), hot);
                        float frame = max(smoothstep(0.43, 0.47, abs(p.x)), max(smoothstep(0.07, 0.03, p.y), smoothstep(0.94, 0.97, p.y)));
                        gl_FragColor = vec4(mix(c, vec3(0.03, 0.014, 0.01), frame) * (1.0 - uDim * 0.5), 1.0);
                        #include <colorspace_fragment>
                    }`,
            }),
            wood: new THREE.MeshBasicMaterial({ color: '#1a0f12', toneMapped: false, fog: false }),
            shape,
            base: new THREE.BoxGeometry(0.72, 0.09, 0.72).translate(0, 0.06, 0),
            boats: Array.from({ length: FLOATING }, (_, i) => ({ x: ((i + 0.35 * Math.sin(i * 5)) / FLOATING) * 44, z: -13 - ((i * 5) % FLOATING) * 3.1, phase: i * 1.9 })),
        };
    });
    const papers = useRef();
    const bases = useRef();

    useFrame(({ clock }) => {
        if (!papers.current) return;
        const t = clock.elapsedTime;
        boats.forEach((boat, i) => {
            const x = ((boat.x + 44 + t * 0.12 + Math.sin(t * 0.07 + boat.phase)) % 44) - 22;
            const z = boat.z + Math.sin(t * 0.11 + boat.phase) * 0.6;
            const edge = THREE.MathUtils.smoothstep(22 - Math.abs(x), 0, 2);
            dummy.position.set(x, LAKE_Y + Math.sin(t * 0.9 + boat.phase) * 0.025, z);
            dummy.rotation.set(Math.sin(t * 0.8 + boat.phase) * 0.035, boat.phase + t * 0.03, Math.cos(t * 0.7 + boat.phase) * 0.035);
            dummy.scale.setScalar(edge || 1e-4);
            dummy.updateMatrix();
            papers.current.setMatrixAt(i, dummy.matrix);
            bases.current.setMatrixAt(i, dummy.matrix);
            light.uFloat.value[i].set(x, LAKE_Y + 0.38, z, edge);
        });
        papers.current.instanceMatrix.needsUpdate = true;
        bases.current.instanceMatrix.needsUpdate = true;
    });

    return (
        <group>
            {/* after the veranda, so that nothing hidden behind it is computed */}
            <mesh material={material} position={EYE} renderOrder={1} raycast={() => null}>
                <sphereGeometry args={[70, 48, 32]} />
            </mesh>
            <instancedMesh ref={bases} args={[base, wood, FLOATING]} frustumCulled={false} raycast={() => null} />
            <instancedMesh ref={papers} args={[shape, paper, FLOATING]} frustumCulled={false} raycast={() => null} />
        </group>
    );
};

export default EveningLake;
