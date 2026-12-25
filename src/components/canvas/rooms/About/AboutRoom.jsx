import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { PositionalAudio } from '@react-three/drei';
import * as THREE from 'three';
import { useScene } from '../../../../context/SceneContext';
import { useAchievements } from '../../../../context/AchievementsContext';
import { useAudio } from '../../../../context/AudioManager';
import { TIERS, usePerformance } from '../../../../context/PerformanceContext';
import { ABOUT_TEXTURES } from '../../../../config/texturePreloadList';
import CloudField from './sky/CloudField';
import { FINENESS } from './sky/cloudVolume';
import Cranes from './sky/Cranes';
import PaperPlane from './sky/PaperPlane';
import SkyDome from './sky/SkyDome';
import { advance, createFlight } from './sky/flight';
import { setMood, sky } from './sky/skyLight';
import Balloons from './story/Balloons';
import Islands from './story/Islands';
import Kites from './story/Kites';
import Intro from './story/Intro';
import Drift from './world/Drift';
import Fire from './world/Fire';
import Fleet from './world/Fleet';
import Mountains from './world/Mountains';
import SeaLife from './world/SeaLife';
import Spray from './world/Spray';
import StarSigns from './world/StarSigns';
import Whales from './world/Whales';

const WIND_SOUND = { volume: 2.5, distance: 2, rolloff: 0.8 };
const EYE = [0, 1.25, -18.93];       // where the door leaves the camera, seen from the end of the passage
const FRAMES_TO_WAIT = 6;
const TOP_SPEED = 80;
const LEAST = FINENESS[0];                // the coarsest clouds a slow machine gets
const AT_THE_DOOR = 0.45;            // while the corridor is drawn as well
const FINEST = FINENESS.at(-1);      // more cannot be told apart
const nearest = (wanted) => FINENESS.findLast((level) => level <= wanted + 0.02) ?? LEAST;
const STEP = 0.05;
let most = FINEST;                        // what this machine has turned out to manage

const eyeMatrix = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);

/**
 * The About room: an endless flight above the clouds. Scrolling flies a paper plane past the four scenes of the
 * story, from noon to dusk. The camera stays where the door put it; the whole sky moves around it instead.
 */
const AboutRoom = ({ showRoom, onReady, isExiting, isWarmup }) => {
    const { isTeleporting, overlayContent, closeOverlay } = useScene();
    const { showTutorial, unlockAchievement, hidePopup } = useAchievements();
    const { globalVolume, isMuted } = useAudio();
    const { tier } = usePerformance();
    const { gl } = useThree();
    const [noise] = useLoader(THREE.TextureLoader, ABOUT_TEXTURES);
    useMemo(() => {
        noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
        sky.uNoise.value = noise;
    }, [noise]);

    const flight = useMemo(createFlight, []);
    const world = useRef();
    const fine = useRef(Math.min(most, AT_THE_DOOR));      // what the machine manages at rest
    const quality = useRef(nearest(fine.current));                  // what is drawn now
    const rush = useRef(0);
    const active = showRoom && !isWarmup && !isExiting && !isTeleporting;

    const wind = useRef();
    const windVolume = isMuted ? 0 : WIND_SOUND.volume * globalVolume;
    useEffect(() => { wind.current?.setVolume?.(windVolume); }, [windVolume]);

    useEffect(() => {
        if (isExiting || isTeleporting) {
            hidePopup();
            document.body.style.cursor = 'auto';
        }
    }, [isExiting, isTeleporting, hidePopup]);
    useEffect(() => () => { document.body.style.cursor = 'auto'; }, []);

    // Escape puts open certificates away first; only the next one leaves the room
    useEffect(() => {
        if (!overlayContent || !showRoom || isWarmup) return undefined;
        const close = (event) => {
            if (event.key !== 'Escape') return;
            event.stopImmediatePropagation();
            closeOverlay();
        };
        window.addEventListener('keydown', close, true);
        return () => window.removeEventListener('keydown', close, true);
    }, [overlayContent, closeOverlay, showRoom, isWarmup]);

    const blocked = useRef(false);
    blocked.current = !active || Boolean(overlayContent);
    useEffect(() => {
        if (isWarmup) return undefined;
        const push = (amount) => {
            if (blocked.current) return;
            flight.vel = THREE.MathUtils.clamp(flight.vel + amount, -TOP_SPEED, TOP_SPEED);
        };
        let lastY = null;
        const wheel = (event) => push(THREE.MathUtils.clamp(event.deltaY, -160, 160) * 0.2);
        const start = (event) => { lastY = event.touches.length === 1 ? event.touches[0].clientY : null; };
        const drag = (event) => {
            if (lastY === null || event.touches.length !== 1) return;
            const { clientY } = event.touches[0];
            push((lastY - clientY) * 0.4);
            lastY = clientY;
        };
        const move = (event) => {
            if (event.pointerType === 'touch') return;
            const box = gl.domElement.getBoundingClientRect();
            flight.pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
        };
        window.addEventListener('wheel', wheel, { passive: true });
        window.addEventListener('touchstart', start, { passive: true });
        window.addEventListener('touchmove', drag, { passive: true });
        window.addEventListener('pointermove', move, { passive: true });
        return () => {
            window.removeEventListener('wheel', wheel);
            window.removeEventListener('touchstart', start);
            window.removeEventListener('touchmove', drag);
            window.removeEventListener('pointermove', move);
        };
    }, [flight, gl, isWarmup]);

    const frames = useRef(0);
    const waited = useRef(0);
    const pace = useRef({ ms: 16.7, since: 0 });
    const tutorial = useRef();
    useEffect(() => () => clearTimeout(tutorial.current), []);

    useFrame(({ size }, delta) => {
        if (!world.current) return;
        const dt = THREE.MathUtils.clamp(delta, 0, 0.04);
        flight.aspect = size.width / size.height;
        gl.getDrawingBufferSize(sky.uBuffer.value);
        if (blocked.current && !isWarmup) flight.vel *= Math.exp(-6 * dt);
        advance(flight, dt);
        setMood(flight.mood);
        sky.uTime.value = flight.time + 20;
        sky.uCam.value.copy(flight.cam);

        // turn the world the opposite way of an imagined camera that flies along the route
        world.current.matrix.copy(eyeMatrix.compose(flight.cam, flight.view, ONE)).invert();
        world.current.matrixWorldNeedsUpdate = true;       // or three keeps last frame's place
        world.current.updateWorldMatrix(true, false);
        sky.uToFlight.value.copy(world.current.matrixWorld).invert();
        flight.updaters.forEach((update) => update(flight));

        // as fine as the machine can draw the clouds without dropping frames
        if (active && frames.current > 20) {
            const p = pace.current;
            p.ms = THREE.MathUtils.lerp(p.ms, Math.min(delta * 1000, 60), 0.06);
            p.since += dt;
            if (p.ms > 18.2 && p.since > 0.7 && fine.current > LEAST) {
                fine.current = Math.max(LEAST, fine.current - (p.ms > 24 ? 0.2 : 0.12));
                most = fine.current;                      // too much for this machine; it takes a while before more is tried again
                p.since = 0;
                p.ms = 17;
            } else if (p.ms < 17.3 && fine.current < FINEST && p.since > (fine.current + STEP <= most + 0.001 ? 0.35 : 40)) {
                fine.current = Math.min(FINEST, fine.current + STEP);
                most = Math.max(most, fine.current);
                p.since = 0;
            }
        }
        // at speed nobody sees the fine billows, and flying through thick clouds is the hardest part for the machine
        const fast = Math.min(1, Math.abs(flight.vel) / 14);
        rush.current = fast > rush.current ? fast : THREE.MathUtils.damp(rush.current, fast, 1.2, dt);
        quality.current = nearest(fine.current * (1 - 0.42 * rush.current));

        if (!flight.cloudy && ++waited.current < 300) return;      // the door opens onto finished clouds
        frames.current++;
        if (frames.current === FRAMES_TO_WAIT) {
            onReady?.();
            if (!isWarmup && !isTeleporting && !isExiting) tutorial.current = setTimeout(() => showTutorial('about_fly'), 2000);
        }
        if (!isWarmup && Math.abs(flight.pos) > 15) unlock.current();
    });
    const unlocked = useRef(false);
    const unlock = useRef(() => {});
    unlock.current = useCallback(() => {
        if (unlocked.current) return;
        unlocked.current = true;
        unlockAchievement('about_fly');
    }, [unlockAchievement]);

    const share = tier === TIERS.HIGH ? 1 : tier === TIERS.MEDIUM ? 0.65 : 0.4;
    return (
        <group position={EYE}>
            {!isWarmup && (
                <PositionalAudio ref={wind} url="/sounds/szumwiatru.mp3" distanceModel="exponential" refDistance={WIND_SOUND.distance} rolloffFactor={WIND_SOUND.rolloff} loop autoplay volume={windVolume} />
            )}
            <group ref={world} matrixAutoUpdate={false}>
                <SkyDome />
                <Mountains flight={flight} share={share} />
                <Intro flight={flight} />
                <Fleet flight={flight} />
                <Kites flight={flight} active={active && !overlayContent} />
                <Islands flight={flight} share={share} />
                <Balloons flight={flight} active={active && !overlayContent} />
                <PaperPlane flight={flight} />
                <Fire flight={flight} />
                <Cranes flight={flight} />
                <SeaLife flight={flight} />
                <Whales flight={flight} />
                <Drift flight={flight} />
                <StarSigns flight={flight} />
                <Spray flight={flight} />
                <CloudField flight={flight} share={share} quality={quality} isWarmup={isWarmup} />
            </group>
        </group>
    );
};

export default AboutRoom;
