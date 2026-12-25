import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import gsap from 'gsap';
import { createPendulum } from '../../corridor/pendulum';
import { CARD, CORD, EAVE, EVENING, keep, light } from './eveningTheme';
import { common } from './eveningShaders';
import { useTimber } from './useTimber';
import { silkPattern } from './silkPattern';
import { WisteriaSprig } from './Wisteria';
import { BUTTON, hasLink } from './scrollArt';

const { width: W, height: H, gap: GAP } = CARD;
const SCREEN_SECONDS = 7;            // how long one screenshot stays
const DROP = CORD + H / 2; // from the eave beam to the middle of the scroll

// The cloth hangs from its upper rod. k = 0 at the top, 1 at the bottom.
const swell = (k, t, phase, bend) => Math.sin(t * 1.1 + k * 3 + phase) * 0.028 * k + bend * k * k;

const vertexShader = /* glsl */`
uniform float uPhase, uBend, uUnroll, uTime;
uniform mat4 uRoomInv;
varying vec2 vUv;
varying vec3 vP, vN;
void main() {
    float k = 1.0 - uv.y;
    float h = k * uUnroll;                     // what is still rolled up has not come down yet
    vUv = vec2(uv.x, 1.0 - h);
    float a = uTime * 1.1 + h * 3.0 + uPhase;
    // a slight curl across the sheet, as paper has after being rolled
    float x = position.x / ${(W / 2).toFixed(3)};
    vec3 p = vec3(position.x, ${(H / 2).toFixed(3)} - h * ${H.toFixed(3)}, sin(a) * 0.028 * h + uBend * h * h + sin(a * 0.7 + x * 1.9) * 0.014 * h);
    float slope = (cos(a) * 0.084 * h + sin(a) * 0.028 + 2.0 * uBend * h) / ${H.toFixed(3)};
    mat4 toRoom = uRoomInv * modelMatrix;
    vP = (toRoom * vec4(p, 1.0)).xyz;
    vN = mat3(toRoom) * vec3(-cos(a * 0.7 + x * 1.9) * 0.030 * h, slope * 2.2, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const fragmentShader = /* glsl */`
uniform sampler2D uFront, uBack, uLinen, uDamask, uWaves, uShotA, uShotB;
uniform float uHover, uShade, uSheen, uOpen, uPhase, uSwap;
uniform vec4 uFrontPlace, uBackPlace;
uniform vec2 uShape;                              // width / height of the two screenshots
varying vec2 vUv;
varying vec3 vP, vN;
${common}

vec3 shot(sampler2D map, vec2 p, float shape, float frame, float zoom) {
    vec2 fit = shape > frame ? vec2(frame / shape, 1.0) : vec2(1.0, shape / frame);
    vec2 q = (p - 0.5) * fit * zoom + vec2(0.5, 0.5 - (1.0 - fit.y * zoom) * 0.25);
    return texture2D(map, vec2(q.x, 1.0 - q.y)).rgb;
}
void main() {
    vec2 uv = gl_FrontFacing ? vUv : vec2(1.0 - vUv.x, vUv.y);
    vec4 place = gl_FrontFacing ? uFrontPlace : uBackPlace;
    vec3 cloth = gl_FrontFacing ? texture2D(uFront, uv).rgb : texture2D(uBack, uv).rgb;
    vec3 weave = texture2D(uLinen, vUv * vec2(3.4, 4.0)).rgb * 2.0 - 1.0;
    vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
    n = normalize(n + vec3(weave.x, weave.y, 0.0) * 0.12);
    vec3 v = normalize((uRoomInv * vec4(cameraPosition, 1.0)).xyz - vP);

    // the two lanterns; silk scatters their light, so it reaches round the folds
    vec3 a = LAMP_A - vP, b = LAMP_B - vP;
    float da = dot(a, a), db = dot(b, b);
    a /= sqrt(da); b /= sqrt(db);
    float la = uLamp.x / (1.0 + da * 0.36), lb = uLamp.y / (1.0 + db * 0.36);
    vec3 room = vec3(0.84, 0.80, 0.92) * (0.86 + 0.14 * n.y);
    room += vec3(1.0, 0.60, 0.32) * (la * (0.4 + 0.6 * max(dot(n, a), 0.0)) + lb * (0.4 + 0.6 * max(dot(n, b), 0.0))) * 1.5;
    room = mix(room, vec3(1.02, 0.98, 1.0), uOpen);

    // damask: the woven waves only show where the silk catches light
    vec2 size = vec2(${W.toFixed(3)}, ${H.toFixed(3)});
    vec2 at = vec2(uv.x, 1.0 - uv.y) * size;      // metres from the top left
    vec2 rim = min(at, size - at);
    float edge = min(rim.x, rim.y);
    float woven = texture2D(uDamask, at * 3.1).r;
    float figure = mix(0.30, 1.0, smoothstep(0.16, 0.03, edge)) * (1.0 - uOpen * 0.4);
    float gloss = pow(max(dot(n, normalize(a + v)), 0.0), 9.0) * la + pow(max(dot(n, normalize(b + v)), 0.0), 9.0) * lb;
    float dusk = pow(max(n.y * 0.5 + 0.55, 0.0), 3.0);
    vec3 c = cloth * room * (1.0 + (woven - 0.5) * 0.30 * figure);
    c += (vec3(1.0, 0.58, 0.30) * gloss * 0.32 + vec3(0.34, 0.26, 0.52) * dusk * 0.055) * mix(0.25, 1.0, woven) * figure * (1.0 - uOpen * 0.85);

    // moonlight thrown up from the lake wanders over the lower half
    vec2 w = at * vec2(0.20, 0.12);
    float s = textureLod(uWaves, w + uTime * vec2(0.006, 0.011) + uPhase, 4.0).x + textureLod(uWaves, w * 1.4 - uTime * vec2(0.008, 0.004), 4.0).y - 1.0;
    float ripple = exp(-s * s * 90.0) * smoothstep(0.30, 1.0, at.y / size.y);
    c += cloth * vec3(1.0, 0.95, 1.5) * ripple * 0.55 * (1.0 - uOpen * 0.7);

    // the screenshot glows softly, like the paper of the lanterns
    vec2 p = (vec2(uv.x, 1.0 - uv.y) - place.xy) / place.zw;
    vec2 metres = place.zw * size;
    vec2 out2 = max(abs(p - 0.5) - 0.5, 0.0) * metres;
    float away = length(out2);
    float inside = step(away, 0.0);
    float frame = metres.x / metres.y;
    float drift = 0.5 - 0.5 * cos(uTime * 0.16 + uPhase);
    // one screen follows the other behind a soft slanting edge
    float turn = smoothstep(0.0, 0.22, uSwap * 1.5 - (p.x * 0.8 + p.y * 0.2) - 0.02);
    vec3 screen = mix(shot(uShotA, p, uShape.x, frame, 1.0 - 0.035 * drift), shot(uShotB, p, uShape.y, frame, 1.0 - 0.035 * drift), turn);
    screen *= mix(mix(vec3(1.0), room, 0.35) * (0.94 + 0.10 * uHover), vec3(1.0), uOpen);
    screen += vec3(1.0, 0.72, 0.42) * turn * (1.0 - turn) * 0.28;
    vec2 near = min(p, 1.0 - p) * metres;
    screen *= 0.80 + 0.20 * smoothstep(0.0, 0.035, min(near.x, near.y));
    c += vec3(1.0, 0.62, 0.34) * exp(-away * 15.0) * (0.050 + 0.055 * uHover);
    float fine = max(fwidth(edge), 0.0008);
    float thread = smoothstep(0.0022 + fine, 0.0022, abs(away - 0.016)) + smoothstep(0.0016 + fine, 0.0016, abs(edge - 0.034)) * 0.6;
    c = mix(c, vec3(0.62, 0.36, 0.16) * (0.45 + gloss * 3.2 + uHover * 0.7 + uOpen * 0.35), clamp(thread, 0.0, 1.0));
    c = mix(c, screen, inside);

    // light glides over the sheet when the pointer arrives
    float band = vUv.x * 0.5 + vUv.y - uSheen * 2.2 + 0.4;
    c += vec3(1.0, 0.72, 0.46) * exp(-band * band * 26.0) * (0.05 + 0.10 * woven * figure) * step(0.001, uSheen) * step(uSheen, 0.999);
    c *= 0.80 + 0.20 * smoothstep(0.0, 0.012, rim.x);
    gl_FragColor = vec4(film(c * uShade), 1.0);
    #include <colorspace_fragment>
}`;

const cordMaterial = new THREE.MeshBasicMaterial({ color: '#2b1d1a', toneMapped: false });
const R = 0.036;
const rodGeometry = new THREE.CylinderGeometry(1, 1, W + 0.10, 20).rotateZ(Math.PI / 2);
const capGeometry = new THREE.CylinderGeometry(1, 1, 0.055, 20).rotateZ(Math.PI / 2);
const TIE = W * 0.36; // the cords meet the rod here
const tasselGeometry = new THREE.LatheGeometry([[0.004, 0], [0.004, -0.10], [0.019, -0.11], [0.021, -0.13], [0.015, -0.145], [0.020, -0.17], [0.027, -0.30], [0, -0.30]].map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 12);
const cordGeometry = new THREE.CylinderGeometry(0.0065, 0.0065, CORD, 6);

const Rod = ({ radius, material, ...props }) => (
    <group {...props}>
        <mesh geometry={rodGeometry} material={material} scale={[1, radius, radius]} raycast={() => null} />
        {[-1, 1].map((side) => (
            <mesh key={side} geometry={capGeometry} material={material} scale={[1, radius * 1.3, radius * 1.3]} position={[side * (W / 2 + 0.07), 0, 0]} raycast={() => null} />
        ))}
    </group>
);

const eye = new THREE.Vector3();

/** A project as a silk scroll with its glowing screenshots: unrolls from the eaves, sways in the breeze, and turns round in front of the visitor. */
const HangingScroll = ({ index, total, project, art, scroll, shared, isOpen, visible, locked, onSelect }) => {
    const root = useRef();
    const body = useRef();
    const bottom = useRef();
    const cords = useRef();
    const button = useRef();
    const { camera, gl } = useThree();
    const pendulum = useMemo(() => createPendulum(5, 1.1), []);
    const motion = useRef({ unroll: 0, open: 0, hover: 0, sheen: 1, shade: 1, bend: 0, bendSpeed: 0, hovered: false, button: false, lastX: null });
    const phase = index * 2.1;
    const { frame: wood, thread } = useTimber();
    const [linen, waves] = useTexture([EVENING.linen, EVENING.waves]);
    const tassels = useRef([]);
    const sprig = useRef();

    const material = keep(`scroll-${index}-${project.id}`, () => {
        linen.wrapS = linen.wrapT = THREE.RepeatWrapping;
        linen.needsUpdate = true;
        return new THREE.ShaderMaterial({
            vertexShader, fragmentShader, side: THREE.DoubleSide, toneMapped: false,
            uniforms: {
                ...light, uFront: { value: art.front }, uBack: { value: art.back }, uLinen: { value: linen }, uOpen: { value: 0 }, uPhase: { value: phase },
                uDamask: { value: silkPattern() }, uWaves: { value: waves }, uShotA: { value: art.shots[0] }, uShotB: { value: art.shots[1] }, uSwap: { value: 0 },
                uFrontPlace: { value: art.frontPlace }, uBackPlace: { value: art.backPlace }, uShape: { value: new THREE.Vector2(...art.shape) },
                uBend: { value: 0 }, uUnroll: { value: 0 }, uHover: { value: 0 }, uShade: { value: 1 }, uSheen: { value: 1 },
            },
        });
    });

    // unroll one after another on arrival, roll up again when the visitor leaves
    useEffect(() => {
        const m = motion.current;
        const tween = gsap.to(m, visible
            ? { unroll: 1, duration: 1.25, delay: 0.75 + index * 0.22, ease: 'back.out(1.15)' }
            : { unroll: 0, duration: 0.6, delay: index * 0.05, ease: 'power2.in' });
        return () => tween.kill();
    }, [visible, index]);

    useEffect(() => {
        const m = motion.current;
        const tween = gsap.to(m, { open: isOpen ? 1 : 0, duration: isOpen ? 1.15 : 0.9, ease: isOpen ? 'power3.inOut' : 'power2.inOut' });
        if (!isOpen && m.open > 0.5) pendulum.push(0.22, 0.12);
        return () => tween.kill();
    }, [isOpen, pendulum]);

    const setCursor = (on) => { gl.domElement.style.cursor = on ? 'pointer' : ''; document.body.style.cursor = on ? 'pointer' : 'auto'; };
    useEffect(() => () => { document.body.style.cursor = 'auto'; }, []);

    useFrame(({ clock }, delta) => {
        if (!root.current) return;
        const m = motion.current;
        const dt = Math.min(delta, 0.05);
        const t = clock.elapsedTime;
        const half = (total * GAP) / 2;
        const x = ((((index * GAP - scroll.current + half) % (half * 2)) + half * 2) % (half * 2)) - half;
        // the row is endless: a scroll rolls up at one end and comes down again at the other
        const edge = 1 - THREE.MathUtils.smoothstep(Math.abs(x), half - 0.62, half - 0.06);
        const unroll = Math.max(0.03, m.unroll * edge);

        const moved = m.lastX === null || Math.abs(x - m.lastX) > GAP ? 0 : (x - m.lastX) / Math.max(delta, 1e-3);
        m.lastX = x;
        const gust = 0.55 + 0.45 * Math.sin(t * 0.33 + x * 0.3);
        pendulum.step(delta, Math.sin(t * 0.8 + phase) * 0.06 * gust, -moved * 0.07 + (0.2 + Math.sin(t * 1.05 + phase)) * 0.055 * gust);

        m.hover = THREE.MathUtils.damp(m.hover, m.hovered && !isOpen && !locked ? 1 : 0, 8, dt);
        m.shade = THREE.MathUtils.damp(m.shade, shared.focus > 0.5 && !isOpen ? 0.34 : 1, 5, dt);
        // the cloth lags behind the swing like a second, softer pendulum
        const pull = (pendulum.state.vx * 0.3 + Math.sin(m.open * Math.PI) * 0.75 - m.bend) * 60 - m.bendSpeed * 7;
        m.bendSpeed += pull * dt;
        m.bend += m.bendSpeed * dt;

        const o = m.open;
        // resting place in front of the eye: always fully visible, also on narrow screens
        eye.copy(camera.position);
        root.current.parent.worldToLocal(eye);
        const reach = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const distance = Math.max(1.5 / reach, (W / 2 + 0.16) / (reach * camera.aspect));
        const lift = Math.sin(o * Math.PI) * 0.22;
        root.current.position.set(
            THREE.MathUtils.lerp(x, eye.x, o),
            THREE.MathUtils.lerp(EAVE.y, eye.y + DROP, o) + lift,
            THREE.MathUtils.lerp(EAVE.z, eye.z - distance, o) + m.hover * 0.22 * (1 - o),
        );
        const loose = 1 - o * 0.85;
        root.current.rotation.set(pendulum.state.x * loose, -x * 0.05 * (1 - o) + Math.PI * o, pendulum.state.z * loose * (o > 0.5 ? -1 : 1));
        body.current.scale.setScalar(1 + m.hover * 0.02);
        cords.current.visible = o < 0.02;

        const u = material.uniforms;
        u.uBend.value = m.bend * (1 - o * 0.6);
        u.uUnroll.value = unroll;
        u.uHover.value = m.hover;
        u.uOpen.value = o;
        // the screens take turns; each scroll changes at its own moment
        const turn = ((t + index * 2.4) / SCREEN_SECONDS) % 2;
        u.uSwap.value = THREE.MathUtils.smoothstep(turn, 0.76, 1) - THREE.MathUtils.smoothstep(turn, 1.76, 2);
        u.uShade.value = m.shade;
        u.uSheen.value = m.sheen;
        const rolled = R + (1 - unroll) * 0.055;
        bottom.current.position.set(0, H / 2 - H * unroll - 0.01, swell(unroll, t, phase, u.uBend.value));
        bottom.current.scale.set(1, rolled / R, rolled / R);
        tassels.current.forEach((tassel, side) => {
            if (tassel) tassel.rotation.set(-m.bend * 1.4 + Math.sin(t * 1.3 + phase + side) * 0.05, 0, -pendulum.state.z * 1.6 - pendulum.state.vz * 0.35 + Math.sin(t * 1.1 + phase + side * 2) * 0.05);
        });
        sprig.current.scale.setScalar(Math.max(1e-3, (1 - THREE.MathUtils.smoothstep(o, 0, 0.35)) * Math.min(1, unroll * 1.4)));
        if (button.current) {
            const k = BUTTON.y;
            button.current.position.z = swell(k, t, phase, u.uBend.value) - 0.02;
            button.current.material.opacity = THREE.MathUtils.damp(button.current.material.opacity, m.button && o > 0.9 ? 0.16 : 0, 10, dt);
        }
    });

    const enter = (event) => {
        event.stopPropagation();
        const m = motion.current;
        if (m.hovered || locked) return;
        m.hovered = true;
        setCursor(true);
        if (isOpen) return;
        pendulum.push(-0.10, THREE.MathUtils.clamp((event.nativeEvent?.movementX ?? 0) * 0.01, -0.12, 0.12) || 0.08);
        gsap.fromTo(m, { sheen: 0 }, { sheen: 1, duration: 0.9, ease: 'power1.inOut', overwrite: 'auto' });
    };
    const leave = () => { motion.current.hovered = false; setCursor(false); };
    const click = (event) => { event.stopPropagation(); if (event.delta < 12) onSelect(index); };

    return (
        <group ref={root}>
            <group ref={body} position={[0, -DROP, 0]}>
                <group ref={cords}>
                    {[-1, 1].map((side) => (
                        <mesh key={side} geometry={cordGeometry} material={cordMaterial} position={[side * TIE, H / 2 + CORD / 2, 0]} raycast={() => null} />
                    ))}
                </group>
                <Rod radius={R} material={wood} position={[0, H / 2, 0]} />
                <mesh material={material} raycast={() => null} frustumCulled={false}>
                    <planeGeometry args={[W, H, 8, 28]} />
                </mesh>
                <group ref={sprig} position={[(index % 2 ? 1 : -1) * (W / 2 - 0.02), H / 2 + 0.05, 0.03]}><WisteriaSprig variant={index % 3} /></group>
                <group ref={bottom}>
                    <Rod radius={R} material={wood} />
                    {[-1, 1].map((side, i) => (
                        <group key={side} ref={(group) => { tassels.current[i] = group; }} position={[side * (W / 2 + 0.07), 0, 0]}>
                            <mesh geometry={tasselGeometry} material={thread} raycast={() => null} />
                        </group>
                    ))}
                </group>
                {/* still, simple target for the pointer: the moving cloth would flicker in and out of it */}
                <mesh visible={false} position={[0, 0, 0.12]} onPointerEnter={enter} onPointerLeave={leave} onClick={click}>
                    <planeGeometry args={[W + 0.1, H + 0.1]} />
                    <meshBasicMaterial side={THREE.DoubleSide} />
                </mesh>
                {isOpen && hasLink(project) && (
                    <mesh
                        ref={button}
                        position={[(0.5 - BUTTON.x) * W, H / 2 - BUTTON.y * H, -0.02]}
                        rotation={[0, Math.PI, 0]}
                        renderOrder={2}
                        onPointerOver={(e) => { e.stopPropagation(); motion.current.button = true; setCursor(true); }}
                        onPointerOut={() => { motion.current.button = false; }}
                        onClick={(e) => { e.stopPropagation(); if (motion.current.open > 0.9) window.open(project.url, '_blank', 'noopener'); }}
                    >
                        <planeGeometry args={[BUTTON.width * W, BUTTON.height * H]} />
                        <meshBasicMaterial color="#fff0d0" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
                    </mesh>
                )}
            </group>
        </group>
    );
};

export default HangingScroll;
