import { useCallback, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { WATER, useFlight } from '../sky/flight';
import { sky, SKY_GLSL } from '../sky/skyLight';

const COUNT = 420;
const random = (spread) => (Math.random() - 0.5) * 2 * spread;

const drops = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: sky,
    vertexShader: /* glsl */`
        uniform mat4 uToFlight;
        attribute vec4 aAt;         // place, size
        attribute vec2 aLook;       // how old it is, 0..1; which one it is
        varying vec2 vUv, vLook;
        varying vec3 vAt;
        void main() {
            vUv = position.xy;
            vLook = aLook;
            vAt = aAt.xyz;
            vec4 p = modelViewMatrix * vec4(aAt.xyz, 1.0);
            float a = aLook.y * 6.28;
            p.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * aAt.w;
            gl_Position = projectionMatrix * p;
        }`,
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        varying vec2 vUv, vLook;
        varying vec3 vAt;
        void main() {
            if (vAt.y < ${WATER.toFixed(1)} - 0.25) discard;
            float d = length(vUv);
            float n = texture2D(uNoise, vUv * 0.33 + vLook.y * 7.0).g;
            float a = smoothstep(1.0, 0.15, d + (n - 0.5) * 1.1) * (1.0 - vLook.x) * smoothstep(0.0, 0.08, vLook.x);
            float back = pow(max(dot(normalize(vAt - uCam), u_sunDir), 0.0), 4.0);
            gl_FragColor = vec4(mix(u_mid, u_lit, 0.72 + 0.28 * n) + u_sun * back * 0.4, a * 0.62);
            #include <colorspace_fragment>
        }`,
});

/** Water thrown into the air: by the plane that skims the sea, and by the dolphins (`flight.splash`). */
const Spray = ({ flight }) => {
    const geometry = useMemo(() => {
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
        g.setIndex([0, 1, 2, 0, 2, 3]);
        g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 2), 2).setUsage(THREE.DynamicDrawUsage));
        g.instanceCount = COUNT;
        return g;
    }, []);
    const pool = useMemo(() => ({
        next: 0, due: 0, live: 0,
        list: Array.from({ length: COUNT }, (_, i) => ({ at: new THREE.Vector3(), v: new THREE.Vector3(), life: 1, span: 1, size: 0, kind: (i * 0.618) % 1 })),
    }), []);
    const throwDrop = useCallback((x, y, z, vx, vy, vz, size, span) => {
        const drop = pool.list[pool.next];
        pool.next = (pool.next + 1) % COUNT;
        drop.at.set(x, y, z);
        drop.v.set(vx, vy, vz);
        Object.assign(drop, { life: 0, size, span });
        pool.live = 2;
    }, [pool]);
    useEffect(() => {
        flight.splash = (x, z, power, big = 1) => {
            for (let i = 0; i < 20 * power; i++) {
                const a = Math.random() * 6.28;
                throwDrop(x, WATER, z, Math.cos(a) * (0.6 + Math.random() * 1.5) * big, (2 + Math.random() * 4) * power, Math.sin(a) * (0.6 + Math.random() * 1.5) * big, (0.14 + Math.random() * 0.34) * big, (0.6 + Math.random() * 0.6) * (big > 1 ? 1.8 : 1));
            }
        };
        return () => { flight.splash = null; };
    }, [flight, throwDrop]);

    useFlight(flight, useCallback((f) => {
        const { plane, dt } = f;
        const low = 1 - THREE.MathUtils.smoothstep(plane.y - WATER, 1.4, 3.6);
        pool.due += low * f.speed * 210 * dt;
        for (; pool.due > 1; pool.due--) {             // two sheets of water, left and right, and mist in the middle
            const way = Math.random() < 0.5 ? -1 : 1;
            const mist = Math.random() < 0.3;
            throwDrop(plane.x + way * (0.25 + Math.random() * 0.5), WATER + 0.05, plane.z + f.heading * (0.5 + Math.random() * 1.6),
                way * (mist ? 0.6 : 1.8 + Math.random() * 2.2), mist ? 0.7 : 1.8 + Math.random() * 2.6, f.vel * -0.32 + random(0.8), mist ? 0.5 + Math.random() * 0.5 : 0.12 + Math.random() * 0.30, 0.6 + Math.random() * 0.7);
        }
        if (pool.live <= 0) return;
        const { aAt, aLook } = geometry.attributes;
        let live = false;
        pool.list.forEach((drop, i) => {
            if (drop.life < drop.span) {
                live = true;
                drop.life += dt;
                drop.v.y -= 7.5 * dt;
                drop.v.multiplyScalar(1 - 0.9 * dt);
                drop.at.addScaledVector(drop.v, dt);
            }
            const age = Math.min(1, drop.life / drop.span);
            aAt.setXYZW(i, drop.at.x, drop.at.y, drop.at.z, age < 1 ? drop.size * (1 + age * 1.8) : 0);
            aLook.setXY(i, age, drop.kind);
        });
        if (!live) pool.live--;
        aAt.needsUpdate = aLook.needsUpdate = true;
    }, [pool, geometry, throwDrop]));

    return <mesh geometry={geometry} material={drops} frustumCulled={false} renderOrder={4} raycast={() => null} />;
};

export default Spray;
