import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { SAKURA } from '../../corridor/sakuraTheme';
import { keep, light } from './eveningTheme';

// Moved entirely on the graphics card: nothing to compute per frame here.
const KINDS = {
    fireflies: {
        count: 20,
        vertex: /* glsl */`
            float t = uTime * (0.10 + aSeed.y * 0.12) + aSeed.w * 60.0;
            vec3 p = vec3((aSeed.x - 0.5) * 13.0 + sin(t * 1.7) * 0.9, 0.25 + aSeed.y * 1.6 + sin(t * 2.3) * 0.3, -6.6 - aSeed.z * 4.0 + cos(t * 1.3) * 0.6);
            vGlow = pow(0.5 + 0.5 * sin(uTime * (0.7 + aSeed.x) + aSeed.w * 90.0), 3.0);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            mv.xy += position.xy * 0.16;
            gl_Position = projectionMatrix * mv;`,
        fragment: /* glsl */`
            float d = length(vUv - 0.5) * 2.0;
            float a = (exp(-d * d * 9.0) * 0.25 + exp(-d * d * 160.0) * 1.2) * smoothstep(1.0, 0.7, d);
            gl_FragColor = vec4(vec3(0.95, 0.85, 0.32) * a * vGlow * (1.0 - uDim * 0.6), 1.0);`,
    },
    petals: {
        count: 34,
        vertex: /* glsl */`
            float y = mod(aSeed.x * 5.0 - uTime * (0.09 + aSeed.y * 0.10) - uWind * 0.12, 5.0) - 0.2;
            float x = mod(aSeed.z * 14.0 + uTime * (0.06 + aSeed.w * 0.12) + uWind * (0.7 + aSeed.y) + sin(uTime * 0.8 + aSeed.x * 40.0) * 0.25, 14.0) - 7.0;
            vec3 p = vec3(x, y + sin(uTime * 0.6 + aSeed.w * 30.0) * 0.1, -2.6 - aSeed.w * 4.6);
            vec3 r = uTime * vec3(0.7, 0.5, 0.9) * (0.5 + aSeed.x) + aSeed.xyz * 30.0 + uWind * 0.8;
            vec3 c = vec3(position.xy * (0.045 + aSeed.y * 0.03), 0.0);
            c.yz = mat2(cos(r.x), -sin(r.x), sin(r.x), cos(r.x)) * c.yz;
            c.xz = mat2(cos(r.y), -sin(r.y), sin(r.y), cos(r.y)) * c.xz;
            c.xy = mat2(cos(r.z), -sin(r.z), sin(r.z), cos(r.z)) * c.xy;
            vWarm = exp(-abs(abs(x) - 4.4) * 0.8);
            vGlow = smoothstep(-0.2, 0.05, y) * smoothstep(7.0, 6.2, abs(x));
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p + c, 1.0);`,
        fragment: /* glsl */`
            float a = texture2D(uMap, vUv).a * vGlow;
            if (a < 0.05) discard;
            gl_FragColor = vec4(mix(vec3(0.30, 0.22, 0.52), vec3(0.75, 0.42, 0.36), vWarm) * (1.0 - uDim * 0.5), a);`,
    },
};

const Swarm = ({ kind, additive = false, map = null, order = 0 }) => {
    const { count, vertex, fragment } = KINDS[kind];
    const { geometry, material } = keep(kind, () => {
        const plane = new THREE.PlaneGeometry(1, 1);
        const g = new THREE.InstancedBufferGeometry();
        g.index = plane.index;
        g.setAttribute('position', plane.attributes.position);
        g.setAttribute('uv', plane.attributes.uv);
        g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, Math.random), 4));
        g.instanceCount = count;
        return {
            geometry: g,
            material: new THREE.ShaderMaterial({
                vertexShader: `attribute vec4 aSeed; uniform float uTime, uWind; varying vec2 vUv; varying float vGlow, vWarm;\nvoid main() { vUv = uv; vWarm = 0.0; ${vertex} }`,
                fragmentShader: `uniform sampler2D uMap; uniform float uDim; varying vec2 vUv; varying float vGlow, vWarm;\nvoid main() { ${fragment}\n#include <colorspace_fragment>\n}`,
                uniforms: { ...light, uMap: { value: map } },
                transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
                blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
            }),
        };
    });
    return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={order} raycast={() => null} />;
};

/** A few fireflies over the water and loose petals in the breeze. */
const EveningDrift = () => {
    const petal = useTexture(SAKURA.petal);
    return (
        <group>
            <Swarm kind="fireflies" additive order={2} />
            <Swarm kind="petals" map={petal} order={4} />
        </group>
    );
};

export default EveningDrift;
