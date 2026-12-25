import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FIRE, LOOP, route, useFlight, wrap } from '../sky/flight';
import { FLAME_GLSL } from '../sky/flame';
import { SKY_GLSL, sky } from '../sky/skyLight';

const { clamp, lerp } = THREE.MathUtils;

/* Tongues of fire that sit on the wing, along the edge that burns: x, y, z on the plane, size */
const TONGUES = [[0.98, 0.26, 0.55, 1], [0.78, 0.2, 0.82, 1.15], [0.66, 0.16, 0.42, 0.85], [1.05, 0.3, 0.95, 0.8], [0.52, 0.14, 0.95, 0.95], [0.82, 0.18, 0.2, 0.7], [0.42, 0.1, 0.6, 0.7]];
/* What flies off: which kind, how many at most. They are drawn in this order. */
const SMOKE = 0, STEAM = 1, LICK = 2, SPARK = 3;
const POOLS = [[SMOKE, 150], [STEAM, 70], [LICK, 80], [SPARK, 90]];
const COUNT = POOLS.reduce((sum, [, many]) => sum + many, 0);

const quad = (count, attributes) => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    Object.entries(attributes).forEach(([name, size]) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage)));
    g.instanceCount = count;
    return g;
};
const over = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

const tongueMaterial = new THREE.ShaderMaterial({
    ...over, side: THREE.DoubleSide, uniforms: { ...sky, uWind: { value: new THREE.Vector3(0, 1, 0) }, uFlame: { value: 0 } },
    vertexShader: /* glsl */`
        uniform vec3 uCam, uWind;
        uniform float uFlame;
        attribute vec4 aAt;         // its foot, its size
        varying vec2 vQ;
        varying float vSeed;
        void main() {
            vQ = vec2(position.x, position.y * 0.5 + 0.5);
            vSeed = float(gl_InstanceID) * 0.31;
            vec3 across = normalize(cross(uWind, uCam - aAt.xyz));
            vec3 at = aAt.xyz + across * position.x * aAt.w * 0.62 + uWind * (vQ.y - 0.06) * aAt.w * 1.75;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
        }`,
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        ${FLAME_GLSL}
        varying vec2 vQ;
        varying float vSeed;
        void main() {
            vec4 fire = flame(vQ, uTime, vSeed);
            gl_FragColor = vec4(fire.rgb, 1.0);
            #include <colorspace_fragment>
            gl_FragColor = vec4(gl_FragColor.rgb * fire.a, fire.a * fire.a * 0.5);
        }`,
});
const pieceMaterial = new THREE.ShaderMaterial({
    ...over, uniforms: sky,
    vertexShader: /* glsl */`
        attribute vec4 aAt;         // place, size
        attribute vec4 aLook;       // age 0..1, kind, which one, stretch
        attribute vec3 aWay;        // where it is going; sparks are drawn out along it
        varying vec2 vQ;
        varying vec4 vLook;
        varying vec3 vAt;
        void main() {
            vQ = position.xy;
            vLook = aLook;
            vAt = aAt.xyz;
            vec4 p = modelViewMatrix * vec4(aAt.xyz, 1.0);
            float a = aLook.z * 6.28 + aLook.x * (aLook.z - 0.5) * 2.5;
            vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
            if (aLook.y > 2.5) {
                vec2 way = (modelViewMatrix * vec4(aWay, 0.0)).xy;
                way = normalize(way + vec2(0.0, 1e-3));
                q = way * position.y * aLook.w + vec2(way.y, -way.x) * position.x;
            }
            p.xy += q * aAt.w;
            gl_Position = projectionMatrix * p;
        }`,
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        varying vec2 vQ;
        varying vec4 vLook;
        varying vec3 vAt;
        void main() {
            float d = length(vQ), age = vLook.x, kind = vLook.y;
            float n = texture2D(uNoise, vQ * 0.21 + vLook.z * 9.0 + vec2(0.0, -age * 0.12)).r;
            float fine = texture2D(uNoise, vQ * 0.55 + vLook.z * 5.0).g;
            vec3 c;
            float a, solid = 1.0;                                // fire adds its light, smoke covers
            if (kind > 2.5) {                                    // a spark: white hot, then red, then gone
                a = smoothstep(1.0, 0.1, d) * (1.0 - age * age);
                c = mix(vec3(1.0, 0.85, 0.5), vec3(1.0, 0.28, 0.04), smoothstep(0.1, 0.7, age));
                solid = 0.35;
            } else if (kind > 1.5) {                             // a lick of flame that has let go of the wing
                float body = smoothstep(1.0, 0.2, d + (n - 0.5) * 1.5 + (fine - 0.5) * 0.6 + age * 0.55) * smoothstep(1.0, 0.7, d);
                c = mix(vec3(0.75, 0.09, 0.01), vec3(1.0, 0.62, 0.16), clamp(body * 1.3 - age * 0.9, 0.0, 1.0));
                a = body * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.55, 1.0, age));
                solid = 0.6;
            } else {
                float body = smoothstep(1.0, 0.25, d + (n - 0.5) * 1.35 + (fine - 0.5) * 0.4) * smoothstep(1.0, 0.6, d);
                float up = clamp(0.55 + vQ.y * 0.28 + (n - 0.5) * 0.9, 0.0, 1.0);
                if (kind < 0.5) {                                // smoke: lit from below by the fire at first
                    c = mix(vec3(0.030, 0.024, 0.030), mix(u_shade, u_lit, 0.45) * 0.30, up * 0.55 + age * 0.35);
                    c += vec3(1.0, 0.32, 0.06) * exp(-age * 9.0) * 0.55;
                    a = body * smoothstep(0.0, 0.10, age) * pow(1.0 - age, 1.4) * 0.5;
                } else {                                         // steam
                    c = mix(mix(u_shade, u_mid, 0.3), u_lit, 0.35 + up * 0.65);
                    a = body * smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.3) * 0.68;
                }
            }
            a *= smoothstep(1.5, 6.0, distance(vAt, uCam));      // never a black wall before the eye
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
            gl_FragColor = vec4(gl_FragColor.rgb * a, a * solid);
        }`,
});

const random = (spread) => (Math.random() - 0.5) * 2 * spread;
const foot = new THREE.Vector3();
const speed = new THREE.Vector3();
const wind = new THREE.Vector3();

/** The plane on fire: flames on its wing, smoke and sparks behind it, and the steam when a cloud puts it out. */
const Fire = ({ flight }) => {
    const tongues = useRef();
    const pieces = useRef();
    const tongueShape = useMemo(() => quad(TONGUES.length, { aAt: 4 }), []);
    const shape = useMemo(() => quad(COUNT, { aAt: 4, aLook: 4, aWay: 3 }), []);
    const pool = useMemo(() => {
        let start = 0;
        return {
            live: 2, out: false, blow: 0,
            kinds: POOLS.map(([kind, many]) => { const one = { kind, start, many, next: 0, due: 0 }; start += many; return one; }),
            list: POOLS.flatMap(([kind, many]) => Array.from({ length: many }, (_, i) => ({ kind, at: new THREE.Vector3(), v: new THREE.Vector3(), life: 1, span: 1, size: 0, grow: 1, lift: 0, drag: 1, one: (i * 0.618) % 1 }))),
        };
    }, []);
    const cloud = useMemo(() => ({ at: new THREE.Vector3(), size: new THREE.Vector3(15, 6.5, 9), o: 1 }), []);

    useFlight(flight, useCallback((f) => {
        const { dt, flame, planeMatrix, planeVel } = f;
        const here = wrap(f.pos, LOOP);
        // the cloud that waits below
        if (here > FIRE.fall - 40 && here < FIRE.out + 30) {
            route(f.pos + FIRE.out - here + 13, cloud.at);
            cloud.at.y -= 4;
            f.puffs.push(cloud);
        }
        const throwPiece = (kind, setup) => {
            const group = pool.kinds[kind];
            const piece = pool.list[group.start + group.next];
            group.next = (group.next + 1) % group.many;
            const [x, y, z] = TONGUES[Math.floor(Math.random() * TONGUES.length)];
            piece.at.set(x + random(0.14), y + 0.05, z + random(0.2)).applyMatrix4(planeMatrix);
            piece.life = 0;
            setup(piece);
            pool.live = 2;
        };
        speed.copy(planeVel).clampLength(0, 40);
        // where the flames blow: up, and back against the flight
        wind.copy(speed).multiplyScalar(-0.055);
        wind.y = Math.max(wind.y, -0.2) + 1;
        wind.x += Math.sin(f.time * 7) * 0.12;
        const { uWind, uFlame } = tongueMaterial.uniforms;
        uWind.value.lerp(wind.normalize(), 1 - Math.exp(-9 * dt)).normalize();
        uFlame.value = flame;

        tongues.current.visible = flame > 0.01;
        TONGUES.forEach(([x, y, z, size], i) => {
            // the fire starts at the tip and spreads
            const on = clamp(flame * 1.9 - i * 0.13, 0, 1);
            foot.set(x, y, z).applyMatrix4(planeMatrix);
            tongueShape.attributes.aAt.setXYZW(i, foot.x, foot.y, foot.z, size * on * lerp(0.5, 0.74, flame) * (0.92 + 0.12 * Math.sin(f.time * 17 + i * 2.1)));
        });
        tongueShape.attributes.aAt.needsUpdate = true;

        const emit = (kind, rate, setup) => {
            const group = pool.kinds[kind];
            group.due += rate * dt;
            for (; group.due > 1; group.due--) throwPiece(kind, setup);
        };
        if (flame > 0.02) {
            emit(LICK, 60 * flame, (piece) => {
                piece.v.copy(speed).multiplyScalar(0.72).add(foot.set(random(0.5), 1.6 + Math.random() * 1.4, random(0.5)));
                Object.assign(piece, { span: 0.28 + Math.random() * 0.34, size: (0.10 + Math.random() * 0.16) * (0.6 + flame * 0.6), grow: 0.8, lift: 3, drag: 2.5 });
            });
            emit(SMOKE, 46 * flame, (piece) => {
                piece.v.copy(speed).multiplyScalar(0.55).add(foot.set(random(0.5), 1.2 + Math.random(), random(0.5)));
                Object.assign(piece, { span: 1.1 + Math.random() * 1.1, size: 0.13 + Math.random() * 0.17, grow: 5.0, lift: 1.5, drag: 2.2 });
            });
            emit(SPARK, 46 * flame, (piece) => {
                piece.v.copy(speed).multiplyScalar(0.62).add(foot.set(random(2.2), 1 + Math.random() * 3.4, random(2)));
                Object.assign(piece, { span: 0.6 + Math.random() * 0.9, size: 0.018 + Math.random() * 0.026, grow: 0, lift: -1.2, drag: 1.3 });
            });
        }
        // the cloud puts it out: a hiss of steam, and a thread of smoke that lingers
        const out = here > FIRE.out - 1.5 && here < FIRE.out + 60;
        if (out && !pool.out && f.vel > 0 && here < FIRE.out + 8) pool.blow = 0.55;
        pool.out = out;
        pool.blow = Math.max(0, pool.blow - dt);
        const rest = clamp((here - FIRE.out) / 26, 0, 1);
        if (pool.blow > 0 || (here > FIRE.out && rest < 1)) {
            emit(STEAM, pool.blow > 0 ? 115 : 13 * (1 - rest), (piece) => {
                const wild = pool.blow > 0 ? 1 : 0.2;
                piece.v.copy(speed).multiplyScalar(0.72).add(foot.set(random(2.4) * wild, 0.7 + Math.random() * 2.4 * wild, random(2.4) * wild));
                Object.assign(piece, { span: 1 + Math.random() * 0.9, size: (0.16 + Math.random() * 0.2) * lerp(0.5, 1, wild), grow: 3.6, lift: 0.8, drag: 2.4 });
            });
        }

        pieces.current.visible = pool.live > 0;
        if (pool.live <= 0) return;
        const { aAt, aLook, aWay } = shape.attributes;
        let live = false;
        pool.list.forEach((piece, i) => {
            if (piece.life < piece.span) {
                live = true;
                piece.life += dt;
                piece.v.multiplyScalar(Math.exp(-piece.drag * dt));
                piece.v.y += piece.lift * dt;
                if (piece.kind === SPARK) piece.v.x += Math.sin(f.time * 9 + piece.one * 40) * 9 * dt;
                piece.at.addScaledVector(piece.v, dt);
            }
            const age = Math.min(1, piece.life / piece.span);
            aAt.setXYZW(i, piece.at.x, piece.at.y, piece.at.z, age < 1 ? piece.size * (1 + age * piece.grow) : 0);
            aLook.setXYZW(i, age, piece.kind, piece.one, 2.2);
            aWay.setXYZ(i, piece.v.x - speed.x, piece.v.y, piece.v.z - speed.z);
        });
        if (!live) pool.live--;
        aAt.needsUpdate = aLook.needsUpdate = aWay.needsUpdate = true;
    }, [pool, shape, tongueShape, cloud]));

    return (
        <>
            <mesh ref={pieces} geometry={shape} material={pieceMaterial} frustumCulled={false} renderOrder={8} raycast={() => null} />
            <mesh ref={tongues} geometry={tongueShape} material={tongueMaterial} frustumCulled={false} renderOrder={9} raycast={() => null} />
        </>
    );
};

export default Fire;
