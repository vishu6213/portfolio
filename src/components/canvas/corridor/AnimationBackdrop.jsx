import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

const vertexShader = /* glsl */`
varying vec3 vDir;
void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */`
varying vec3 vDir;
uniform float time;
void main() {
    vec3 d = normalize(vDir);
    float wave = d.y + 0.12 * sin(5.0*d.x - time*1.6) + 0.04 * sin(12.0*d.x + time);
    float ink = smoothstep(-0.015, 0.015, wave);
    float streak = smoothstep(0.8, 1.0, sin(70.0*wave + time*3.0));
    vec3 paper = mix(vec3(0.026,0.026,0.032), vec3(0.013), ink);
    gl_FragColor = vec4(paper + streak * 0.024, 1.0);
    #include <colorspace_fragment>
}`;

/** Moving ink behind the door during the camera flight. */
const AnimationBackdrop = ({ onReady }) => {
    const material = useMemo(() => new THREE.ShaderMaterial({
        vertexShader, fragmentShader, side: THREE.BackSide, toneMapped: false,
        uniforms: { time: { value: 0 } },
    }), []);
    useEffect(() => () => material.dispose(), [material]);
    useFrame((_, dt) => { material.uniforms.time.value += dt; });
    useEffect(() => { onReady?.(); }, [onReady]);

    return (
        <mesh material={material} position={[0, 0.6, -8]} renderOrder={-5}>
            <sphereGeometry args={[11, 32, 20]} />
        </mesh>
    );
};

export default AnimationBackdrop;
