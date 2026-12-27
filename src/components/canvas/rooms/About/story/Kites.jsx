import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { useScene } from '../../../../../context/SceneContext';
import { useAwards } from '../../../../../hooks/useSanityData';
import { isTouchDevice } from '../../../../../utils/deviceDetect';
import { SAKURA } from '../../../corridor/sakuraTheme';
import { STOPS } from '../sky/flight';
import { Ribbons, Rope, ribbonMaterial } from '../sky/ribbons';
import { skyMaterial } from '../sky/skyLight';
import SkyTitle from '../sky/SkyTitle';
import { CERTIFICATES } from './certificates';
import { KITE, kiteArt } from './kiteArt';
import { risen, useStop } from './useStop';

const { smoothstep, damp, clamp } = THREE.MathUtils;

const KITES = [
    { list: 'sotd', title: 'Developer', subtitle: 'React & Frontends', ink: '#173a66', trim: '#1d4e89', tail: ['#1d4e89', '#7ec4ee'], picture: SAKURA.mural, crop: [0.035, 0.0, 0.575], home: [-8.6, -0.3, 1.5], out: [-13, 1.5] },
    { list: 'other', title: 'AI Engineer', subtitle: 'ServiceNow, ML & DL', ink: '#5a1f16', trim: '#8f2a1c', tail: ['#a5301f', '#f2b33d'], picture: SAKURA.muralDragon, crop: [0.4, 0.1, 0.565], home: [0, 1.5, -1.5], out: [2.5, 13] },
    { list: 'sotm', title: 'All Rounder', subtitle: 'AdSense & Growth', ink: '#0d4f4c', trim: '#0f726c', tail: ['#0f8a82', '#ff8a6b'], picture: SAKURA.muralWhale, crop: [0.39, 0.03, 0.57], home: [8.6, -0.3, 1.5], out: [13, 1.5] },
];
export const KITE_PICTURES = KITES.map((kite) => kite.picture);

const cloth = new THREE.PlaneGeometry(KITE.width, KITE.height, 20, 22);
const materials = KITES.map((_, i) => skyMaterial({
    side: THREE.DoubleSide,
    uniforms: { uMap: { value: null }, uFlap: { value: 1 }, uGlow: { value: 0 } },
    vertexHead: 'uniform float uFlap;',
    vertex: /* glsl */`
        vec2 q = p.xy / vec2(${(KITE.width / 2).toFixed(2)}, ${(KITE.height / 2).toFixed(2)});
        float t = uTime * 3.4 + ${(i * 2.1).toFixed(1)};
        // the frame bows backwards in the wind; the silk ripples between the spars and is loose at the lower hem
        p.z -= q.x * q.x * 0.55 + q.y * q.y * 0.18;
        float free = (1.0 - q.x * q.x) * 0.5 + smoothstep(0.1, -1.0, q.y) * 0.8;
        p.z += (sin(q.y * 5.0 + t) * 0.10 + sin(q.x * 4.0 - q.y * 7.0 + t * 1.6) * 0.055) * free * uFlap;
        p.y += sin(q.x * 6.0 + t * 1.3) * 0.05 * smoothstep(-0.4, -1.0, q.y) * uFlap;`,
    fragmentHead: 'uniform sampler2D uMap; uniform float uGlow;',
    fragment: /* glsl */`
        vec3 v = normalize(uCam - vAt);
        vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt)));
        if (dot(n, v) < 0.0) n = -n;
        vec3 silk = texture2D(uMap, vUv).rgb;
        float key = max(dot(n, KEY) * 0.6 + 0.4, 0.0);
        vec3 c = silk * (mix(u_shade, u_lit, 0.78) * 0.62 + u_sun * key * 0.62);
        c += silk * u_sun * (0.10 + uGlow * 0.16);          // sunlight shining through the silk
        c += u_sun * pow(max(dot(n, normalize(KEY + v)), 0.0), 26.0) * 0.10;
        gl_FragColor = vec4(haze(c, vAt, 0.8), 1.0);`,
}));

const TAIL = 28;
const tailMaterials = KITES.map(({ tail }) => ribbonMaterial(...tail, 'c = mix(c, vec3(1.0, 0.93, 0.8), smoothstep(0.30, 0.40, abs(vUv.x - 0.5)) * 0.55); c *= 0.90 + 0.22 * sin(vUv.y * 17.0 - uTime * 2.6 + vUv.x * 1.5);'));
const string = ribbonMaterial('#fdf6e6', '#fdf6e6');
const LINE = 16;
const tie = new THREE.Vector3();
const eye = new THREE.Vector3();

/** Three silk kites on long strings. Each opens its certificates. */
const Kites = ({ flight, active }) => {
    const pictures = useLoader(THREE.ImageLoader, KITE_PICTURES);
    const sent = useAwards();
    const awards = sent || CERTIFICATES;
    const { openOverlay } = useScene();
    useEffect(() => {
        const textures = KITES.map((kite, i) => kiteArt(kite, pictures[i], awards[kite.list]?.items?.length));
        textures.forEach((texture, i) => { materials[i].uniforms.uMap.value = texture; });
        return () => textures.forEach((texture) => texture.dispose());
    }, [pictures, awards]);

    const nodes = useRef([]);
    const hovered = useRef(-1);
    const state = useMemo(() => KITES.map(({ home }, i) => ({
        at: new THREE.Vector3(home[0], home[1] - 26, home[2]), speed: new THREE.Vector3(), lean: new THREE.Vector2(), near: 0, ph: i * 2.3,
        tails: [new Rope(TAIL, 11), new Rope(TAIL, 11)], ready: false,
    })), []);
    const tails = useMemo(() => KITES.map(() => new Ribbons(2, TAIL, (t) => 0.27 * (1 - t * 0.5))), []);
    const lines = useMemo(() => new Ribbons(KITES.length, LINE, () => 0.02), []);

    const { group, title } = useStop(flight, STOPS.kites, useCallback((f, distance, node) => {
        const { time, dt } = f;
        const apart = 1 - smoothstep(distance, 3, 17);
        const gust = 0.75 + Math.sin(time * 0.6) * 0.3 + Math.sin(time * 1.7) * 0.15 + f.speed * 0.9;
        eye.copy(f.cam).sub(node.position).divideScalar(node.scale.x);
        KITES.forEach(({ home, out }, i) => {
            const s = state[i];
            const up = risen(distance, i * 3);
            const near = hovered.current === i ? 1 : 0;
            s.near = damp(s.near, near, 6, dt);
            tie.set(
                home[0] + out[0] * apart + Math.sin(time * 0.7 + s.ph) * 0.55 + Math.sin(time * 1.9 + s.ph * 2) * 0.12 * gust,
                home[1] + out[1] * apart - 26 * (1 - up) + Math.sin(time * 0.95 + s.ph * 1.3) * 0.4,
                home[2] + s.near * 1.6,
            );
            s.speed.addScaledVector(tie.sub(s.at), 11 * dt).multiplyScalar(Math.max(0, 1 - 3.4 * dt));
            s.at.addScaledVector(s.speed, dt);
            // it turns its face with the pull of the wind
            s.lean.x = damp(s.lean.x, clamp(s.speed.x * 0.06, -0.5, 0.5) - home[0] * 0.018 * (1 - s.near), 5, dt);
            s.lean.y = damp(s.lean.y, clamp(-s.speed.y * 0.035, -0.4, 0.4) - 0.12 * (1 - s.near), 5, dt);
            const kite = nodes.current[i];
            if (!kite) return;
            kite.position.copy(s.at);
            kite.rotation.set(s.lean.y, s.lean.x, clamp(-s.speed.x * 0.05, -0.4, 0.4) + Math.sin(time * 0.8 + s.ph) * 0.045 * (1 - s.near * 0.7));
            kite.scale.setScalar(1 + s.near * 0.05);
            kite.updateMatrix();
            materials[i].uniforms.uFlap.value = gust;
            materials[i].uniforms.uGlow.value = s.near;

            s.tails.forEach((rope, side) => {
                tie.set((side ? 1 : -1) * KITE.width * 0.34, -KITE.height / 2 + 0.1, -0.45).applyMatrix4(kite.matrix);
                if (!s.ready) rope.reset(tie);
                rope.step(dt, tie, (k, force) => force.set(
                    Math.sin(time * 2.3 - k * 0.34 + s.ph + side) * 21 * gust * (0.3 + k / TAIL) + (side ? 3 : -3),
                    -24 + Math.sin(time * 1.7 - k * 0.25 + side * 2) * 6 * gust,
                    -3 * gust + Math.cos(time * 2.0 - k * 0.35) * 9,
                ), 0.95);
                rope.copyTo(tails[i], side);
            });
            s.ready = true;
            tails[i].commit(eye);
            tie.set(0, -0.6, 0).applyMatrix4(kite.matrix);
            for (let k = 0; k < LINE; k++) {        // the string sags away behind the kite down into the clouds
                const t = k / (LINE - 1);
                lines.point(i, k).set(tie.x * (1 - t * 0.55), tie.y - 22 * t * t - 2 * t, tie.z - 0.3 - 9 * t + Math.sin(t * 3.1) * 2);
            }
        });
        lines.commit(eye);
    }, [state, tails, lines]), 0.74);

    const hover = (i) => (event) => {
        event.stopPropagation();
        if (!active) return;
        hovered.current = i;
        if (!isTouchDevice()) document.body.style.cursor = 'pointer';
    };
    const leave = (i) => () => {
        if (hovered.current !== i) return;
        hovered.current = -1;
        document.body.style.cursor = 'auto';
    };
    const open = (list) => (event) => {
        event.stopPropagation();
        if (active && group.current.visible) openOverlay(awards[list]);
    };

    return (
        <group ref={group} visible={false}>
            {KITES.map(({ list }, i) => (
                <group key={list} ref={(node) => { nodes.current[i] = node; }}>
                    <mesh geometry={cloth} material={materials[i]} onClick={open(list)} onPointerOver={hover(i)} onPointerOut={leave(i)} />
                </group>
            ))}
            {KITES.map(({ list }, i) => <mesh key={list} geometry={tails[i].geometry} material={tailMaterials[i]} frustumCulled={false} raycast={() => null} />)}
            <mesh geometry={lines.geometry} material={string} frustumCulled={false} raycast={() => null} />
            <SkyTitle flight={flight} title="Capabilities" lines={NO_LINES} width={22} position={[0, 9.4, -3]} show={title} />
        </group>
    );
};
const NO_LINES = [];

export default Kites;
