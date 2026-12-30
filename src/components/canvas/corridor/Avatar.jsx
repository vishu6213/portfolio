import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SAKURA, REAL, FLOOR_Y } from './sakuraTheme';
import { heroPlace } from './corridorLight';
import { useSakuraTextures } from './useSakuraTextures';
import { CENTER, FOOT, HEIGHT, WIDTH, partGeometry, seated } from './avatarSeat';
import SeatedMan from './SeatedMan';

/* The painted head, placed in the frame of the whole figure (0..1 across and 0..1 up). It fills the upper part of the
   picture; below it lies the skin of the neck, unrolled. */
const HEAD = [0.2896, 0.85207, 0.63296, 0.98877], SHARE = 328 / 480;
const BLINK_RECT = [0.39421, 0.89567, 0.51738, 0.91569];

const spot = (x, y) => `vec2(${((x - CENTER) * WIDTH).toFixed(4)}, ${((y - 0.5) * HEIGHT).toFixed(4)})`;
const NECK = spot(0.467, 0.842);
const SIZE = '1.06';           // broad armour makes a head look small

/* Moves the head. The springs that drive uLean and uHair live in the frame loop. */
const motion = /* glsl */`
    vec2 p = vec2(position.x / ${WIDTH.toFixed(5)} + ${CENTER}, position.y / ${HEIGHT.toFixed(5)} + 0.5);
    vP = p;
    transformed.y += sin(uTime * 1.7) * 0.0025 * smoothstep(0.74, 0.84, p.y);
    // the head turns with the pointer as one solid piece around the neck
    float tilt = (-uLook.x * 0.034 - uLean * 0.35 + sin(uTime * 0.6 + 0.6) * 0.010);
    transformed.xy = ${NECK} + mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * (transformed.xy - ${NECK});
    transformed.x += uLook.x * 0.007;
    transformed.y += uLook.y * 0.005;
    // hair: the tips follow late and flutter in the wind
    float hair = smoothstep(0.932, 0.985, p.y);
    float locks = smoothstep(0.405, 0.345, p.x) * smoothstep(0.912, 0.932, p.y);
    transformed.x += (hair + locks * 0.7) * (uHair + sin(uTime * 2.9 + p.x * 24.0) * 0.006 * uGust);
    transformed.y += locks * sin(uTime * 4.1 + p.x * 34.0) * 0.007 * uGust;`;

const blinkFragment = /* glsl */`
    vec4 eyes = vec4(${BLINK_RECT.map((v) => v.toFixed(5)).join(', ')});
    vec2 blinkUv = (vP - eyes.xy) / (eyes.zw - eyes.xy);
    if (blinkUv.x > 0.0 && blinkUv.x < 1.0 && blinkUv.y > 0.0 && blinkUv.y < 1.0) {
        // the lid comes down from above
        float lid = smoothstep(0.0, 0.12, blinkUv.y - (blinkUv.x - 0.5) * 0.17 - (1.0 - uBlink * 1.16));
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uBlinkMap, blinkUv).rgb, lid);
    }`;

/* Sun from the balcony, warm shade on the other side: the light on face and neck is in the picture already. The branch
   outside sways and dapples whatever stands in its light. */
const dappled = (across, up) => /* glsl */`
    vec2 patch_ = vec2(${across} * 0.55 + ${up} * 0.30, ${up} * 0.62 - ${across} * 0.12) + vec2(sin(uTime * 0.85 + ${up} * 3.0), cos(uTime * 0.65)) * 0.016;
    float dapple = 1.0 - textureLod(uBranch, fract(patch_ + vec2(0.05, 0.12)), 5.0).a;`;
const gradeFragment = /* glsl */`${dappled('vP.x', 'vP.y')}
    diffuseColor.rgb *= mix(vec3(0.93, 0.92, 0.94), vec3(1.05, 1.03, 1.0), dapple);`;

/* From afar the drawing is shrunk many times and the usual filtering washes its lines out. Four finer samples spread
   over the pixel keep them crisp without flicker. Weighted by opacity, so no dark fringe appears around the figure. */
const crispMap = /* glsl */`
    vec2 dx = dFdx(vMapUv), dy = dFdy(vMapUv);
    vec4 art = vec4(0.0);
    vec2 taps[4] = vec2[4](vec2(0.125, 0.375), vec2(-0.375, 0.125), vec2(0.375, -0.125), vec2(-0.125, -0.375));
    for (int i = 0; i < 4; i++) {
        vec4 tap = textureGrad(map, vMapUv + dx * taps[i].x + dy * taps[i].y, dx * 0.4, dy * 0.4);
        art += vec4(tap.rgb * tap.a, tap.a);
    }
    art = vec4(art.rgb / max(art.a, 0.001), art.a * 0.25);
    // bring the fine lines forward; up close both samples are the same and nothing changes
    vec4 soft = textureGrad(map, vMapUv, dx * 1.8, dy * 1.8);
    art.rgb = clamp(art.rgb + (art.rgb - soft.rgb) * 0.20 * smoothstep(0.85, 1.0, soft.a), 0.0, 1.0);
    diffuseColor *= art;`;

/* He looks at whoever walks by: the head turns about the neck, which stands behind the painted sheet. */
const turned = /* glsl */`
    transformed.xy = ${NECK} + (transformed.xy - ${NECK}) * ${SIZE};
    transformed += aSeat.xyz;
    float c = cos(uTurn), s = sin(uTurn);
    transformed.xz = vec2(c * transformed.x + s * (transformed.z + 0.10), c * (transformed.z + 0.10) - s * transformed.x - 0.10);`;

/* The neck stands in the collar, round and real; its upper end follows the head. Places in metres above the floor. */
const THROAT = { skin: [1.35, 1.54], from: 1.378, reach: THREE.MathUtils.degToRad(100), axis: 0.003 };
const throatGeometry = () => {
    const geometry = new THREE.PlaneGeometry(1, 1, 44, 16), { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
        const u = uv.getX(i), v = uv.getY(i), turn = (u * 2 - 1) * THROAT.reach, high = THREE.MathUtils.lerp(THROAT.from, THROAT.skin[1], v);
        const wide = 0.083 + 0.010 * Math.max(0, (1.42 - high) / 0.07) ** 2;
        const lean = THREE.MathUtils.lerp(-0.092, -0.046, THREE.MathUtils.smoothstep(high, 1.38, 1.47));       // forward, to right under the jaw
        position.setXYZ(i, THROAT.axis + Math.sin(turn) * wide, high, lean + Math.cos(turn) * wide * 0.80);
        uv.setY(i, 0.003 + THREE.MathUtils.inverseLerp(...THROAT.skin, high) * (280 / 960 - 0.006));
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
};
const throatMaterial = (uniforms) => new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: /* glsl */`
        uniform float uTime, uTurn;
        varying vec2 vUv, vOwn;
        varying float vFacing;
        void main() {
            vUv = uv;
            vOwn = position.xy;
            float a = uTurn * smoothstep(1.36, 1.47, position.y), c = cos(a), s = sin(a);
            vec3 p = position - vec3(0.0, 0.0, -0.10);
            p.xz = vec2(c * p.x + s * p.z, c * p.z - s * p.x);
            p.z -= 0.10;
            // however far he turns, the neck stays inside the collar (its shape: high_collar in king-src/armour.py)
            float up = clamp((p.y - 1.372) / 0.15, 0.0, 1.0), wider = pow(up, 1.4);
            vec2 middle = vec2(0.0, -0.108 - 0.012 * up), room = vec2(0.092 + 0.034 * wider, 0.116 + 0.026 * wider), out_ = (p.xz - middle) / room;
            p.xz = middle + out_ * min(1.0, 0.90 / max(length(out_), 0.001)) * room;
            p.y += sin(uTime * 1.7) * 0.0025;
            vec3 n = vec3(c * normal.x + s * normal.z, normal.y, c * normal.z - s * normal.x), eye = cameraPosition - (modelMatrix * vec4(p, 1.0)).xyz;
            vFacing = dot(normalize(n.xz), normalize(eye.xz));
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
    fragmentShader: /* glsl */`
        uniform sampler2D uSkin, uBranch;
        uniform float uTime;
        varying vec2 vUv, vOwn;
        varying float vFacing;
        void main() {${dappled('vOwn.x', 'vOwn.y')}
            // it turns away from the eye softly, whichever side the visitor stands on
            vec3 round_ = mix(vec3(0.46, 0.33, 0.30), vec3(1.0), smoothstep(0.0, 0.62, vFacing));
            gl_FragColor = vec4(texture2D(uSkin, vUv).rgb * round_ * mix(vec3(0.93, 0.92, 0.94), vec3(1.05, 1.03, 1.0), dapple), 1.0);
            #include <colorspace_fragment>
        }`,
});

const animate = (material, uniforms) => {
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = `uniform float uTime, uGust, uLean, uHair, uTurn;\nuniform vec2 uLook;\nattribute vec4 aSeat;\nvarying vec2 vP;\n${shader.vertexShader}`
            .replace('#include <begin_vertex>', `#include <begin_vertex>\n${motion}\n${turned}`);
        shader.fragmentShader = `uniform sampler2D uBlinkMap, uBranch;\nuniform float uBlink, uTime;\nvarying vec2 vP;\n${shader.fragmentShader}`
            .replace('#include <map_fragment>', `${crispMap}\n${blinkFragment}\n${gradeFragment}`);
    };
    material.customProgramCacheKey = () => 'avatar-head';
    return material;
};

/* Damped springs. `hz`: how fast it swings, `damping`: 1 stops without swinging, `pull`: how hard inertia drags it
   when the figure speeds up, `wind`: how far a gust pushes it, `max`: the furthest it may go. */
const SPRINGS = {
    uLean: { hz: 1.1, damping: 0.55, pull: -0.30, wind: 0.004, max: 0.05 },
    uHair: { hz: 2.3, damping: 0.28, pull: -0.75, wind: 0.005, max: 0.026 },
};
const STEP = 1 / 120;
const TALKS_WITHIN = 14;                       // m between the visitor and the character

/** The character on his throne: he breathes, blinks and watches the pointer; clothes and hair have weight. */
const Avatar = ({ position = [0, 0, -1.5] }) => {
    const groupRef = useRef();
    const worldPos = useRef(new THREE.Vector3());
    const body = useRef({ x: null, speed: 0, cameraZ: null, breeze: 0, rest: 0 });
    const springs = useRef(Object.fromEntries(Object.keys(SPRINGS).map((name) => [name, { at: 0, speed: 0 }])));
    const nextBlink = useRef(2.5);
    const camera = useThree((s) => s.camera);
    const { hero } = SAKURA;
    const [top, blink, branch] = useSakuraTextures([hero.head, hero.blink, REAL.branch]);
    const uniforms = useRef({
        uTime: { value: 0 }, uGust: { value: 0.6 }, uLook: { value: new THREE.Vector2() }, uTurn: { value: 0 }, uBlink: { value: 0 }, uBlinkMap: { value: null }, uBranch: { value: null }, uSkin: { value: null },
        ...Object.fromEntries(Object.keys(SPRINGS).map((name) => [name, { value: 0 }])),
    });

    const painting = useMemo(() => {
        const own = uniforms.current, geometry = partGeometry(HEAD, [52, 52], seated), { uv } = geometry.attributes;
        for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (1 - uv.getY(i)) * SHARE);
        own.uBlinkMap.value = blink;
        own.uBranch.value = branch;
        own.uSkin.value = top;
        return { throat: throatGeometry(), skin: throatMaterial(own), geometry, material: animate(new THREE.MeshBasicMaterial({ map: top, transparent: true, alphaTest: 0.02, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, forceSinglePass: true }), own) };
    }, [top, blink, branch]);
    // disposed a little later: React may unmount and mount again at once, while the warm-up is still compiling these
    const disposal = useRef(new Map());
    useEffect(() => {
        const pending = disposal.current;
        clearTimeout(pending.get(painting));
        return () => pending.set(painting, setTimeout(() => {
            pending.delete(painting);
            painting.geometry.dispose();
            painting.material.dispose();
            painting.throat.dispose();
            painting.skin.dispose();
        }, 3000));
    }, [painting]);

    useFrame(({ clock, pointer }, delta) => {
        const group = groupRef.current;
        if (!group) return;
        const dt = Math.min(delta, 0.05);
        const t = clock.elapsedTime;
        const u = uniforms.current;
        const b = body.current;
        const soft = 1 - Math.exp(-dt * 4);
        u.uTime.value = t;
        u.uLook.value.x += (pointer.x - u.uLook.value.x) * soft;
        u.uLook.value.y += (pointer.y - u.uLook.value.y) * soft;

        // blink: down fast, up a little slower, sometimes twice
        const since = t - nextBlink.current;
        if (since > 0.26) nextBlink.current = t + (Math.random() < 0.2 ? 0.12 : 2.2 + Math.random() * 3.4);
        u.uBlink.value = since < 0 ? 0 : since < 0.08 ? since / 0.08 : Math.max(0, 1 - (since - 0.11) / 0.13);

        // the visitor walks round the throne (useInfiniteCamera.js)
        group.getWorldPosition(worldPos.current);
        const distance = camera.position.z - worldPos.current.z;
        const visitor = Math.atan2(camera.position.x - worldPos.current.x, distance + 0.1);
        u.uTurn.value += (THREE.MathUtils.clamp(visitor * 0.86, -1.0, 1.0) - u.uTurn.value) * soft;
        const from = b.x ?? position[0];
        b.x = from + (position[0] - from) * (1 - Math.exp(-dt * 6));
        group.position.x = b.x;
        if (Math.abs(distance) < 40) heroPlace.value.set(b.x, worldPos.current.z, 1);

        // the balcony wind comes in uneven gusts, and a passing visitor stirs the air as well
        const passing = Math.abs(camera.position.z - (b.cameraZ ?? camera.position.z)) / Math.max(dt, 0.001);
        b.cameraZ = camera.position.z;
        b.breeze += (Math.min(passing * 0.12, 0.8) * (Math.abs(distance) < 6 ? 1 : 0) - b.breeze) * soft;
        const gust = 0.55 + 0.3 * Math.sin(t * 0.52) + 0.18 * Math.sin(t * 1.31 + 1.7) + 0.08 * Math.sin(t * 2.9);
        u.uGust.value = Math.max(0.15, gust) + b.breeze;

        // inertia: everything loose is dragged against the change of speed, then swings out
        const speed = (b.x - from) / Math.max(dt, 0.001);
        const change = THREE.MathUtils.clamp((speed - b.speed) / Math.max(dt, 0.001), -14, 14);
        b.speed = speed;
        const count = Math.min(6, Math.max(1, Math.round((dt + b.rest) / STEP)));
        b.rest = THREE.MathUtils.clamp(dt + b.rest - count * STEP, -STEP, STEP);
        for (const name in SPRINGS) {
            const { hz, damping, pull, wind, max } = SPRINGS[name];
            const s = springs.current[name];
            const w = hz * Math.PI * 2;
            const push = u.uGust.value * wind * (0.7 + 0.3 * Math.sin(t * (1.1 + hz) + hz * 5));
            for (let i = 0; i < count; i++) {
                s.speed += (w * w * (push - s.at) - 2 * damping * w * s.speed + change * pull) * STEP;
                s.at += s.speed * STEP;
            }
            if (Math.abs(s.at) > max) { s.at = Math.sign(s.at) * max; s.speed *= 0.4; }
            u[name].value = s.at;
        }
    });

    return (
        <group ref={groupRef} position={position}>
            {/* a click on the character starts a talk with the guide (guide/GuideCorner.jsx) */}
            <mesh
                visible={false}
                position={[0, FLOOR_Y + 1.05, 0.1]}
                onPointerOver={(event) => { if (event.distance < TALKS_WITHIN) document.body.style.cursor = 'pointer'; }}
                onPointerOut={() => { document.body.style.cursor = 'auto'; }}
                onClick={(event) => {
                    if (event.distance > TALKS_WITHIN || event.delta > 8) return;
                    event.stopPropagation();
                    window.dispatchEvent(new Event('guide-open'));
                }}
            >
                <planeGeometry args={[1.3, 2.1]} />
            </mesh>
            <SeatedMan />
            <mesh position={[0, FLOOR_Y, 0]} geometry={painting.throat} material={painting.skin} />
            <group position={[0, FLOOR_Y - FOOT * HEIGHT + HEIGHT / 2, 0]}>
                <mesh renderOrder={2} geometry={painting.geometry} material={painting.material} frustumCulled={false} />
            </group>
        </group>
    );
};

export default Avatar;
