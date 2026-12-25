import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/* A sheet folded into a dart: two wings and the keel below them. Every face has its own flat normal. */
const foldPaper = () => {
    const nose = [0, 0, 0.26], tail = [0, 0.012, -0.20], keel = [0, -0.075, -0.17];
    const wing = (side) => [side * 0.155, 0.045, -0.20];
    const inner = (side) => [side * 0.018, 0.016, -0.20];
    const faces = [[nose, wing(-1), inner(-1)], [nose, inner(1), wing(1)], [nose, inner(-1), keel], [nose, keel, inner(1)], [nose, tail, inner(1)]];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(2), 3));
    geometry.computeVertexNormals();
    return geometry;
};

/** A paper airplane gliding in loops beside the character. */
const Doodles = () => {
    const ref = useRef();
    const { geometry, material } = useMemo(() => ({
        geometry: foldPaper(),
        material: new THREE.ShaderMaterial({
            side: THREE.DoubleSide,
            toneMapped: false,
            vertexShader: /* glsl */`
                varying vec3 vN, vAt;
                void main() {
                    vN = mat3(modelMatrix) * normal;
                    vAt = position;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: /* glsl */`
                varying vec3 vN, vAt;
                void main() {
                    // thin paper: lit by the balcony, and some of that light shines through to the other side
                    float sun = dot(normalize(vN), normalize(vec3(-0.80, 0.50, 0.30)));
                    float light = 0.50 + 0.46 * abs(sun) + 0.10 * max(sun, 0.0);
                    float crease = smoothstep(0.0, 0.008, abs(vAt.x) - 0.002);
                    gl_FragColor = vec4(vec3(0.98, 0.94, 0.87) * light * mix(0.86, 1.0, crease), 1.0);
                    #include <colorspace_fragment>
                }`,
        }),
    }), []);
    useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);

    useFrame(({ clock }) => {
        if (!ref.current) return;
        const t = clock.elapsedTime * 0.8;
        ref.current.position.set(1.05 + Math.sin(t) * 0.34, 0.45 + Math.sin(t * 2) * 0.13, 0.1 + Math.cos(t) * 0.25);
        // nose along the path, leaning into the turn
        const vx = Math.cos(t) * 0.34, vy = Math.cos(t * 2) * 0.26, vz = -Math.sin(t) * 0.25;
        ref.current.rotation.set(-Math.atan2(vy, Math.hypot(vx, vz)) * 0.6, Math.atan2(vx, vz), -0.45 - Math.sin(t * 2) * 0.12, 'YXZ');
    });

    return <mesh ref={ref} geometry={geometry} material={material} scale={0.7} />;
};

export default Doodles;
