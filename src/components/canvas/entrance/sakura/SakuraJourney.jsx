import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import gsap from 'gsap';
import { switchSectionAudio } from '../../../../utils/audioManager';
import { useAchievements } from '../../../../context/AchievementsContext';
import { useAudio } from '../../../../context/AudioManager';
import { prepare } from '../../../../utils/gpu/prepare';
import { PHONE } from '../../../../utils/gpu/phone';
import { SAKURA, corridorState } from '../../corridor/sakuraTheme';
import { createGarden } from './gardenWorld';

const BASE = '/models/sakura-gate/';
const BOULDER = `${BASE}boulder.glb`;
const TEXTURES = {
    paint: `${BASE}paint.webp`, paintNormal: `${BASE}paint-normal.webp`,
    stone: `${BASE}stone.webp`, stoneNormal: `${BASE}stone-normal.webp`,
    blossom: `${BASE}blossom.webp`, wood: `${BASE}wood.webp`, doorLeft: `${BASE}door_left.webp`, doorRight: `${BASE}door_right.webp`,
    // shared with the corridor, so inside and outside are one place
    floor: SAKURA.floor, lantern: SAKURA.lantern, shoji: SAKURA.doorWallLeft, doorBack: SAKURA.doorBack,
    mural: SAKURA.mural, whale: SAKURA.muralWhale, crane: SAKURA.crane, glow: SAKURA.glow, clouds: SAKURA.clouds, hills: SAKURA.hills,
};
useGLTF.preload(BOULDER);
useTexture.preload(Object.values(TEXTURES));

/** The camera's flight, by scroll progress: where it is and what it looks at. */
const SHOTS = [
    { p: 0, at: [6.1, 0.7, 84], look: [0.6, 3.7, 48] },       // low over the lake, temple and snow peak ahead
    { p: 0.17, at: [-4.8, 4.7, 74.5], look: [0, 0.9, 46] },         // up over the bridge as it builds itself
    { p: 0.27, at: [-4.7, 2.7, 68.8], look: [-0.3, 0.7, 48] },    // gliding down beside the second gate
    { p: 0.37, at: [-0.9, 0.3, 65], look: [0, 0.8, 45] },         // over the railing, onto the bridge
    { p: 0.5, at: [0.45, 0.15, 53], look: [-0.2, 0.9, 34] },
    { p: 0.66, at: [-0.3, 0.2, 42.5], look: [0, 1.5, 26] },
    { p: 0.76, at: [0, 0.1, 35.4], look: [0, 0.9, 25] },          // before the doors
    { p: 0.9, at: [0, 0.15, 30.6], look: [0, 0.35, 20] },         // they open
    { p: 1, at: [0, 0.2, 11], look: [0, 0.2, 0] },                // through, into the corridor
];
const SCROLL_LENGTH = 6800;                    // wheel px from the start to the opening doors
const OPEN = [0.74, 0.88];                     // progress over which the doors swing
const RELEASE = 0.86;                          // from here the camera walks in by itself
const WALK_IN = 4.4;                           // seconds that takes
const PACE = { smooth: 0.42, fastest: 0.13, lead: 0.14 };   // journey per second, and how far a flick of the wheel carries

const curves = ['at', 'look'].map((key) => {
    const track = (axis) => {
        const xs = SHOTS.map((s) => s.p), ys = SHOTS.map((s) => s[key][axis]);
        // monotone cubic: smooth, and never overshoots a shot
        const slope = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
        const tangent = xs.map((_, i) => {
            if (i === 0 || i === xs.length - 1) return 0;
            const a = slope[i - 1], b = slope[i];
            return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
        });
        return (p) => {
            let i = 0;
            while (i < xs.length - 2 && p > xs[i + 1]) i++;
            const h = xs[i + 1] - xs[i], t = THREE.MathUtils.clamp((p - xs[i]) / h, 0, 1), u = 1 - t;
            return ys[i] * (1 + 2 * t) * u * u + tangent[i] * h * t * u * u + ys[i + 1] * t * t * (3 - 2 * t) - tangent[i + 1] * h * t * t * u;
        };
    };
    return [track(0), track(1), track(2)];
});
const sample = (curve, p, out) => out.set(curve[0](p), curve[1](p), curve[2](p));

/** Critically damped spring with a speed limit: starts and stops softly. Returns [position, velocity]. */
const follow = (from, to, velocity, dt) => {
    const omega = 2 / PACE.smooth, x = omega * dt, decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = THREE.MathUtils.clamp(from - to, -PACE.fastest * PACE.smooth, PACE.fastest * PACE.smooth);
    const step = (velocity + omega * change) * dt;
    return [from - change + (change + step) * decay, (velocity - omega * step) * decay];
};

/** From one point to another, taking over the speed it has and coming to rest without a jolt. */
const glide = (from, speed, to, seconds, s, out) => {
    const s3 = s * s * s, carry = seconds * (s - s3 * (6 - 8 * s + 3 * s * s)), share = s3 * (10 - 15 * s + 6 * s * s);
    return out.lerpVectors(from, to, share).addScaledVector(speed, carry);
};

/**
 * SakuraJourney - the entrance. Scrolling flies the camera along a bridge that lays itself over a
 * lake, under torii that join in the air, past leaping koi and opening lotus, to a temple that dresses
 * itself and opens its doors onto the corridor. Clicking plays the same journey.
 */
const SakuraJourney = ({ onReady, onComplete, welcome, lowTier }) => {
    const { gl, scene, camera } = useThree();
    const { unlockAchievement } = useAchievements();
    const { play } = useAudio();
    const boulder = useGLTF(BOULDER);
    const textures = useTexture(TEXTURES);

    const garden = useMemo(() => {
        [textures.clouds, textures.hills].forEach((map) => {                  // as the corridor sets them
            if (map.wrapS === THREE.RepeatWrapping && map.colorSpace === THREE.SRGBColorSpace) return;
            map.wrapS = THREE.RepeatWrapping;
            map.colorSpace = THREE.SRGBColorSpace;
            map.needsUpdate = true;
        });
        [textures.lantern, textures.crane].forEach((map) => { map.colorSpace = THREE.SRGBColorSpace; });
        return createGarden({ gl, lowTier, textures, boulder: boulder.scene });
    }, [gl, lowTier, textures, boulder]);
    // Everything is compiled and drawn once behind the loading screen, then the garden may appear.
    // A layout effect: `warming` has to be set before the first frame runs.
    useLayoutEffect(() => {
        let alive = true;
        corridorState.warming = true;
        garden.compilePasses(gl, scene);
        prepare({
            gl, scene, camera, root: garden.group, budget: 30, atOnce: Infinity, alive: () => alive,
            onCompiled: () => garden.firstPasses(gl, scene, camera),
        }).then(() => {
            if (!alive) return;
            corridorState.warming = false;
            live.current.onReady?.();
        });
        return () => { alive = false; corridorState.warming = false; };
    }, [garden, gl, scene, camera]);
    // dispose a tick late: strict mode runs this cleanup once and then keeps using the same garden
    const parting = useRef(new Map()).current;
    useEffect(() => {
        clearTimeout(parting.get(garden));
        return () => { parting.set(garden, setTimeout(() => {
            garden.dispose();
            if (PHONE) Object.values(textures).forEach((texture) => texture.dispose());
        }, 0)); };
    }, [garden, parting, textures]);

    const trip = useRef({ goal: 0, now: 0, speed: 0, released: false, walk: 0, creaked: false, clock: 0 }).current;
    const lean = useRef(new THREE.Vector2()).current;
    const live = useRef({});
    live.current = { welcome, onReady, onComplete, play, unlockAchievement };

    // scroll, swipe, keys or a click move the goal; the camera follows it softly
    useEffect(() => {
        if (!welcome) return undefined;
        const push = (px) => {
            if (trip.released) return;
            gsap.killTweensOf(trip, 'goal');
            trip.goal = THREE.MathUtils.clamp(trip.goal + (px / SCROLL_LENGTH) * RELEASE, Math.max(0, trip.now - PACE.lead), Math.min(RELEASE + 0.04, trip.now + PACE.lead));
        };
        const wheel = (e) => push(THREE.MathUtils.clamp(e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 600 : 1), -260, 260));
        let touchY = null, moved = 0;
        const touchStart = (e) => { touchY = e.touches[0].clientY; moved = 0; };
        const touchMove = (e) => {
            if (touchY === null) return;
            const y = e.touches[0].clientY;
            moved += Math.abs(y - touchY);
            push((touchY - y) * 3.2);
            touchY = y;
        };
        const key = (e) => {
            const step = { ArrowDown: 260, PageDown: 900, ' ': 600, ArrowUp: -260, PageUp: -900 }[e.key];
            if (step && !e.target.closest?.('button, input, textarea')) push(step);
            if (e.key === 'Enter' && !e.target.closest?.('button, a')) auto();
        };
        const auto = () => {
            if (trip.released) return;
            const left = RELEASE + 0.04 - trip.goal;
            gsap.to(trip, { goal: RELEASE + 0.04, duration: 1.5 + left * 9.5, ease: 'sine.inOut', overwrite: 'auto' });
        };
        const click = () => { if (moved < 12) auto(); moved = 0; };
        const canvas = gl.domElement;
        window.addEventListener('wheel', wheel, { passive: true });
        window.addEventListener('touchstart', touchStart, { passive: true });
        window.addEventListener('touchmove', touchMove, { passive: true });
        window.addEventListener('keydown', key);
        canvas.addEventListener('click', click);
        return () => {
            window.removeEventListener('wheel', wheel);
            window.removeEventListener('touchstart', touchStart);
            window.removeEventListener('touchmove', touchMove);
            window.removeEventListener('keydown', key);
            canvas.removeEventListener('click', click);
            gsap.killTweensOf(trip);
        };
    }, [welcome, trip, gl]);

    const look = useMemo(() => new THREE.Vector3(), []);
    const walk = useMemo(() => Object.fromEntries(['at', 'atSpeed', 'atEnd', 'look', 'lookSpeed', 'lookEnd', 'lastAt', 'lastLook'].map((k) => [k, new THREE.Vector3()])), []);

    useFrame(({ pointer }, rawDelta) => {
        const dt = Math.min(rawDelta, 1 / 20);
        if (live.current.welcome) trip.clock += dt;             // the first view has to match its still in index.html
        if (!trip.released) [trip.now, trip.speed] = follow(trip.now, trip.goal, trip.speed, dt);
        const p = trip.now;

        if (!trip.creaked && p > OPEN[0] + 0.015) {
            trip.creaked = true;
            live.current.play('otwarciedrzwi', { volume: 0.8 });
            switchSectionAudio('corridor');                       // the garden's song ends where the doors begin
        } else if (trip.creaked && !trip.released && p < OPEN[0] - 0.02) {
            trip.creaked = false;                                 // walked back: they are shut again
            switchSectionAudio('entrance');
        }

        lean.x = THREE.MathUtils.damp(lean.x, pointer.x, 2.5, dt);
        lean.y = THREE.MathUtils.damp(lean.y, pointer.y, 2.5, dt);
        const t = trip.clock;
        camera.up.set(0, 1, 0);
        if (!trip.released) {
            sample(curves[0], p, camera.position);
            sample(curves[1], p, look);
            camera.position.x += lean.x * 0.45 + Math.sin(t * 0.33) * 0.12;
            camera.position.y += lean.y * 0.22 + Math.sin(t * 0.47) * 0.07;
            camera.position.y = Math.max(camera.position.y, -1.2);
            look.x += lean.x * 1.5;
            if (p >= RELEASE) {
                // over the threshold: from exactly here, at exactly this speed, to where the corridor's own walk begins
                trip.released = true;
                gsap.killTweensOf(trip);
                live.current.unlockAchievement('corridor_enter');
                walk.at.copy(camera.position);
                walk.look.copy(look);
                walk.atSpeed.subVectors(camera.position, walk.lastAt).divideScalar(dt);
                walk.lookSpeed.subVectors(look, walk.lastLook).divideScalar(dt);
                sample(curves[0], 1, walk.atEnd);
                sample(curves[1], 1, walk.lookEnd);
            }
            walk.lastAt.copy(camera.position);
            walk.lastLook.copy(look);
        } else if (trip.walk < 1) {
            trip.walk = Math.min(1, trip.walk + dt / WALK_IN);
            glide(walk.at, walk.atSpeed, walk.atEnd, WALK_IN, trip.walk, camera.position);
            glide(walk.look, walk.lookSpeed, walk.lookEnd, WALK_IN, trip.walk, look);
            if (trip.walk === 1) live.current.onComplete?.();
        }
        if (trip.walk === 1) camera.rotation.set(0, 0, 0);
        else {
            camera.lookAt(look);
            // bank into the turns
            camera.rotateZ((curves[0][0](Math.min(1, p + 0.02)) - curves[0][0](Math.max(0, p - 0.02))) * -0.035 * (1 - THREE.MathUtils.smoothstep(p, 0.76, 0.85)));
        }

        // the doors follow the scroll, and finish by themselves once the visitor walks in
        const swing = THREE.MathUtils.clamp((p - OPEN[0]) / (OPEN[1] - OPEN[0]) + trip.walk * 2.4, 0, 1);
        garden.update({
            gl, scene, camera, time: t, dt,
            open: swing * swing * (3 - 2 * swing),
            bloom: 1,
        });
    });

    return <primitive object={garden.group} />;
};

export default SakuraJourney;
