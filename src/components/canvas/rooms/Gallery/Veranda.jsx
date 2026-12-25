import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createPendulum } from '../../corridor/pendulum';
import { EAVE, LAMPS, RAIL_Z, keep, light } from './eveningTheme';
import { roomVertex } from './eveningShaders';
import { useTimber } from './useTimber';

const WIDE = 20;

/** A planed timber with softened edges; the grain runs along its longest side at real-world size. */
const timber = (w, h, d, x, y, z, tile = 1.1) => {
    const g = new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.12);
    const { position, normal, uv } = g.attributes;
    const size = [w, h, d], along = size.indexOf(Math.max(...size));
    for (let i = 0; i < uv.count; i++) {
        const p = [position.getX(i), position.getY(i), position.getZ(i)];
        const n = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs);
        const face = n.indexOf(Math.max(...n));
        const across = [0, 1, 2].find((k) => k !== along && k !== face) ?? (along + 1) % 3;
        uv.setXY(i, (p[along] + x * 0.37 + y) / tile, (p[across] + y * 0.61 + x * 0.23 + face * 0.3) / tile);
    }
    return g.translate(x, y, z);
};

const frameGeometry = () => {
    const parts = [
        timber(WIDE, 0.10, 0.11, 0, 0.75, RAIL_Z),
        timber(WIDE, 0.06, 0.05, 0, 0.43, RAIL_Z),
        timber(WIDE, 0.10, 0.09, 0, 0.10, RAIL_Z),
        timber(WIDE, 0.26, 0.20, 0, EAVE.y + 0.13, EAVE.z),
        timber(WIDE, 0.12, 0.14, 0, EAVE.y + 0.42, RAIL_Z - 0.35),
    ];
    for (let i = -5; i <= 5; i++) parts.push(timber(0.11, 0.84, 0.11, i * 1.7, 0.42, RAIL_Z));
    for (let i = -9; i <= 9; i++) parts.push(timber(0.09, 0.13, 8.6, i * 0.98, EAVE.y + 0.34, -2.4));
    [-1, 1].forEach((side) => {
        parts.push(timber(0.21, 5, 0.21, side * 5.95, 2.45, RAIL_Z + 0.22));
        parts.push(timber(0.30, 0.16, 0.30, side * 5.95, 0.02, RAIL_Z + 0.22));
    });
    return mergeGeometries(parts);
};

const lampFragment = /* glsl */`
uniform float uTime, uDim, uOn;
uniform mat4 uRoomInv;
varying vec3 vP, vN;
varying vec2 vUv;
void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize((uRoomInv * vec4(cameraPosition, 1.0)).xyz - vP);
    float face = max(dot(n, v), 0.0);
    float y = vUv.y;
    // a warm bulb behind washi: hottest in the middle, thinner glow towards the rims
    float hot = exp(-pow((y - 0.46) * 2.3, 2.0)) * (0.35 + 0.65 * pow(face, 1.4));
    vec3 c = mix(vec3(0.62, 0.17, 0.035), vec3(1.0, 0.56, 0.21), smoothstep(0.1, 0.75, hot));
    c = mix(c, vec3(1.0, 0.86, 0.60), smoothstep(0.62, 1.0, hot));
    float rib = abs(fract(y * 15.0) - 0.5) * 2.0;
    c *= 0.80 + 0.20 * smoothstep(0.98, 0.70, rib);
    float fibre = fract(sin(dot(floor(vUv * vec2(240.0, 90.0)), vec2(12.98, 78.23))) * 43758.5);
    c *= 0.965 + 0.05 * fibre;
    vec3 off = vec3(0.30, 0.25, 0.30) * (0.35 + 0.35 * n.y + 0.3 * face) * (0.8 + 0.2 * smoothstep(0.98, 0.6, rib));
    gl_FragColor = vec4(mix(off, c, uOn) * (1.0 - uDim * 0.4), 1.0);
    #include <colorspace_fragment>
}`;

const lampParts = () => {
    const profile = Array.from({ length: 121 }, (_, i) => {
        const k = i / 120;
        const r = 0.17 + 0.145 * Math.sin(Math.PI * k) ** 0.55 - 0.007 * Math.abs(Math.cos(k * 15 * Math.PI));
        return new THREE.Vector2(r, (k - 0.5) * 0.80);
    });
    const ring = (y) => new THREE.LatheGeometry([[0, -0.03], [0.175, -0.03], [0.185, 0], [0.175, 0.03], [0, 0.03]].map(([r, h]) => new THREE.Vector2(r, h + y)), 32);
    return {
        body: new THREE.LatheGeometry(profile, 48),
        caps: mergeGeometries([ring(0.415), ring(-0.415), new THREE.CylinderGeometry(0.007, 0.007, 1, 6).translate(0, 0.94, 0).toNonIndexed()].map((g) => (g.index ? g.toNonIndexed() : g))),
        tassel: new THREE.CylinderGeometry(0.006, 0.026, 0.26, 10).translate(0, -0.60, 0),
    };
};

/** A paper lantern on a cord. It sways, the pointer nudges it, a click switches it off and on. */
const PaperLantern = ({ index, wood, parts, shared, locked }) => {
    const swing = useRef();
    const halo = useRef();
    const { gl } = useThree();
    const at = LAMPS[index];
    const pendulum = useMemo(() => createPendulum(6.5, 0.45), []);
    const power = useRef({ on: true, value: 1, blink: 0 });
    const { paper, glow } = keep(`lamp-${index}`, () => ({
        paper: new THREE.ShaderMaterial({ vertexShader: roomVertex, fragmentShader: lampFragment, toneMapped: false, uniforms: { ...light, uOn: { value: 1 } } }),
        glow: new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { uOn: { value: 1 } },
            vertexShader: 'varying vec2 vUv; void main() { vUv = uv - 0.5; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xyz *= 1.0 + 0.4 / length(mv.xyz); mv.xy += position.xy; gl_Position = projectionMatrix * mv; }',
            fragmentShader: `uniform float uOn; varying vec2 vUv;
                void main() { float d = length(vUv) * 2.0; float a = (exp(-d * d * 9.0) * 0.20 + exp(-d * 4.0) * 0.12) * smoothstep(1.0, 0.55, d) * uOn; gl_FragColor = vec4(vec3(1.0, 0.50, 0.20) * a, 1.0); }`,
        }),
    }));
    useEffect(() => () => { document.body.style.cursor = 'auto'; }, []);

    useFrame(({ clock }, delta) => {
        if (!swing.current) return;
        const t = clock.elapsedTime + index * 7;
        const p = power.current;
        const dt = Math.min(delta, 0.05);
        p.blink = Math.max(0, p.blink - dt);
        const wanted = p.on ? (p.blink > 0 && Math.sin(p.blink * 55) > 0.2 ? 0.35 : 1) : 0;
        p.value = THREE.MathUtils.damp(p.value, wanted, p.on ? 16 : 7, dt);
        const level = p.value * (0.975 + 0.025 * Math.sin(t * 2.7) * Math.sin(t * 6.1));
        paper.uniforms.uOn.value = level;
        glow.uniforms.uOn.value = level * (1 - light.uDim.value * 0.4);
        light.uLamp.value.setComponent(index, level);
        const gust = 0.6 + 0.4 * Math.sin(t * 0.37) + shared.gust;
        pendulum.step(delta, Math.sin(t * 0.9) * 0.10 * gust, (0.2 + Math.sin(t * 1.2)) * 0.16 * gust);
        swing.current.rotation.set(pendulum.state.x, 0, pendulum.state.z);
    });

    const cursor = (on) => { gl.domElement.style.cursor = on ? 'pointer' : ''; document.body.style.cursor = on ? 'pointer' : 'auto'; };
    const enter = (event) => {
        if (locked) return;
        cursor(true);
        pendulum.push(0.1, THREE.MathUtils.clamp((event.nativeEvent?.movementX ?? 0) * 0.04, -0.6, 0.6) || 0.3);
    };
    const toggle = (event) => {
        if (locked || event.delta > 12) return;
        event.stopPropagation();
        const p = power.current;
        p.on = !p.on;
        p.blink = p.on ? 0.42 : 0;
        pendulum.push(-0.35, 0.25);
    };

    return (
        <group ref={swing} position={[at.x, at.y + 1.4, at.z]}>
            <group position={[0, -1.4, 0]}>
                <mesh ref={halo} material={glow} renderOrder={2} raycast={() => null}><planeGeometry args={[3.4, 3.4]} /></mesh>
                <mesh geometry={parts.body} material={paper} raycast={() => null} />
                <mesh geometry={parts.caps} material={wood} raycast={() => null} />
                <mesh geometry={parts.tassel} material={wood} raycast={() => null} />
                <mesh visible={false} onPointerEnter={enter} onPointerLeave={() => cursor(false)} onClick={toggle}><sphereGeometry args={[0.46, 10, 8]} /></mesh>
            </group>
        </group>
    );
};

/** Timber veranda over the lake, with real boards, a railing, eaves and two paper lanterns. */
const Veranda = ({ shared, locked }) => {
    const { floor, ceiling, frame } = useTimber();
    const parts = keep('veranda', () => {
        const plank = (y, up) => {
            const g = new THREE.PlaneGeometry(WIDE, 8.7).rotateX(up ? -Math.PI / 2 : Math.PI / 2).translate(0, y, -2.2);
            const { position, uv } = g.attributes;
            for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 2.3, -position.getZ(i) / 2.3);
            return g;
        };
        return { floor: plank(0, true), ceiling: plank(EAVE.y + 0.41, false), frame: frameGeometry(), lamp: lampParts() };
    });
    return (
        <group>
            <mesh geometry={parts.floor} material={floor} raycast={() => null} />
            <mesh geometry={parts.ceiling} material={ceiling} raycast={() => null} />
            <mesh geometry={parts.frame} material={frame} raycast={() => null} />
            {LAMPS.map((_, i) => <PaperLantern key={i} index={i} wood={frame} parts={parts.lamp} shared={shared} locked={locked} />)}
        </group>
    );
};

export default Veranda;
