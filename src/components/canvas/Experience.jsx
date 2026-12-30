import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AudioLoader } from 'three';
import { useFrame, useLoader, useThree } from '@react-three/fiber';

import SakuraJourney from './entrance/sakura/SakuraJourney';
import EmptyCorridor from './entrance/EmptyCorridor';
import TeleportRoom from './corridor/TeleportRoom';
import { Prepared } from './corridor/Prepared';

import useInfiniteCamera from '../../hooks/useInfiniteCamera';
import { useScene } from '../../context/SceneContext';
import { rush } from '../../utils/gpu/prepare';
import { fetchLater } from '../../utils/laterFiles';
import { PHONE, addressOf } from '../../utils/gpu/phone';
import { sleepUnseen } from '../../utils/gpu/economy';
import { corridorState } from './corridor/sakuraTheme';
import corridorFiles from './corridor/corridorFiles.json';

const corridorCode = () => import('./corridor/InfiniteCorridorManager');
const InfiniteCorridorManager = lazy(corridorCode);
const Guide = lazy(() => import('./corridor/guide/Guide'));
const rehearsalCode = () => import('./corridor/guide/GuideRehearsal');
const GuideRehearsal = lazy(rehearsalCode);

// The still picture stays until garden and corridor are both ready, so everything the corridor needs sets out together with
// the garden's files. Asked for one after the other, as its parts are built, they cost a slow phone several seconds.
const DOOR_SOUNDS = ['uchyleniedrzwi', 'otwarciedrzwi', 'zamknieciedrzwi'].map((name) => `/sounds/${name}.mp3`);
corridorCode();
rehearsalCode();
corridorFiles.filter((url) => !PHONE || !url.includes('_glow')).forEach((url) => {
    const picture = new Image();
    picture.crossOrigin = 'anonymous';
    picture.src = addressOf(url);
});
DOOR_SOUNDS.forEach((url) => useLoader.preload(AudioLoader, url));

/** While mounted, nothing is drawn: a frame loop callback with a priority takes rendering over from R3F. */
const HoldRendering = () => {
    useFrame(() => {}, 1);
    return null;
};

// Positioning:
// - Segment -1's SegmentDoors are at Z=15
// - Entrance doors at Z=22 (in front of segment doors)
// - VISHU/Avatar at Z≈5.5
// - Camera starts at Z=28, ends at Z=8 (in front of avatar)
const ENTRANCE_DOORS_Z = 22;
const LONGEST_WAIT = 10000;            // ms; what is not ready by then is prepared little by little while the visitor walks
const FILES_AFTER = 1500;              // ms in the living garden before the files of the rooms are fetched
const EVEN = 0.028;                    // s between two frames
const CORRIDOR_VISIBLE_Z = 42;         // further out the garden's doors are shut and hide it

/**
 * Experience Component
 * 
 * Flow:
 * 1. A still of the garden (index.html) covers the page while the garden and the corridor are prepared at full speed;
 *    then it fades into the living one. The files of the rooms follow during the walk,
 *    the rooms themselves are built at their doors (corridor/rooms.js)
 * 2. Click doors -> they open + camera flies through
 * 3. Behind doors: infinite corridor with VISHU
 */
const Experience = ({ isLoaded, onSceneReady, onProgress, performanceTier }) => {
    // Use SceneContext for room state
    const { hasEntered, markEntered, enterRoom, isTeleporting, isInRoom, pendingDoorClick } = useScene();

    const { camera } = useThree();

    // Camera control - both scroll and parallax only work after entering
    // Disable during teleporting to prevent scroll interference
    const { setCameraOverride } = useInfiniteCamera({
        segmentLength: 80,
        scrollSpeed: 0.025,
        parallaxIntensity: 0.4,
        smoothing: 0.06,
        scrollEnabled: hasEntered && !isTeleporting && !isInRoom,
        parallaxEnabled: hasEntered && !isTeleporting && !isInRoom
    });

    // NOTE: Camera override is now managed directly by DoorSection.jsx
    // We removed the useEffect that was calling setCameraOverride here because
    // it conflicted with DoorSection's direct control and caused camera jumps.
    // The scrollEnabled/parallaxEnabled props already handle disabling scroll when in room.


    // Handle entrance complete
    const handleEntranceComplete = useCallback(() => {
        markEntered();
    }, [markEntered]);

    // Handle door enter from inside corridor
    const handleDoorEnter = useCallback((doorId) => {
        enterRoom(doorId);
        // console.log('Entering:', doorId);
    }, [enterRoom]);

    // Phones and weak computers get a garden with fewer, larger blossoms and less grass
    const isLowTier = performanceTier !== 'HIGH';

    // The corridor floor would cover the painted entrance, so show it only once the camera is through
    const emptyCorridorRef = useRef();
    const corridorRef = useRef();
    const [gardenReady, setGardenReady] = useState(false);
    const [corridorReady, setCorridorReady] = useState(false);
    const handleGardenReady = useCallback(async () => {
        await corridorCode();              // evaluating it takes a moment too, better behind the loading screen
        rush.on = corridorState.warming = true;
        setGardenReady(true);
    }, []);
    const [open, setOpen] = useState(false);
    useEffect(() => {
        if (!gardenReady || open) return undefined;
        rush.on = corridorState.warming = true;
        const timer = setTimeout(() => setOpen(true), LONGEST_WAIT);
        return () => {
            clearTimeout(timer);
            rush.on = corridorState.warming = false;
        };
    }, [gardenReady, open]);
    const handleCorridorReady = useCallback(() => { setCorridorReady(true); }, []);
    useEffect(() => {
        onProgress(corridorReady ? 1 : gardenReady ? 0.7 : 0.4);
        if (corridorReady) setOpen(true);
    }, [gardenReady, corridorReady, onProgress]);
    useEffect(() => {
        if (!isLoaded || !corridorReady) return undefined;
        const timer = setTimeout(async () => { await fetchLater('rooms'); if (hasEntered) fetchLater('studio'); }, FILES_AFTER);
        return () => clearTimeout(timer);
    }, [isLoaded, corridorReady, hasEntered]);
    // The still leaves once the living garden runs evenly behind it
    const start = useRef({ frames: 0, even: 0 }).current;
    useFrame((_, delta) => {
        if (open && start.frames >= 0) {
            start.frames++;
            start.even = delta < EVEN ? start.even + 1 : 0;
            if (start.even >= 6 || start.frames > 60) {
                start.frames = -1;
                onSceneReady();
            }
        }
        if (corridorRef.current) corridorRef.current.visible = hasEntered || camera.position.z < CORRIDOR_VISIBLE_Z;
        if (emptyCorridorRef.current) emptyCorridorRef.current.visible = camera.position.z < ENTRANCE_DOORS_Z;
    });

    return (
        <>
            {!open && <HoldRendering />}
            {/* === SAKURA GARDEN ENTRANCE (visible until entered) === */}
            {!hasEntered && (
                <SakuraJourney
                    onReady={handleGardenReady}
                    onComplete={handleEntranceComplete}
                    welcome={isLoaded}
                    lowTier={isLowTier}
                />
            )}


            {/* Behind the still, or during the garden journey if that takes too long. */}
            {gardenReady && (
                <Suspense fallback={null}>
                    {!hasEntered && (
                        <group ref={(group) => { sleepUnseen(group); emptyCorridorRef.current = group; }} visible={false}>
                            <EmptyCorridor camera={camera} />
                        </group>
                    )}
                    <group ref={(group) => { sleepUnseen(group); corridorRef.current = group; }} visible={false}>
                    <InfiniteCorridorManager
                        onDoorEnter={handleDoorEnter}
                        hideDoorsForSegments={hasEntered ? [] : [-1]}
                        clipSegmentNeg1={!hasEntered}
                        setCameraOverride={setCameraOverride}
                    />
                    {hasEntered ? <Suspense fallback={null}><Guide /></Suspense> : <GuideRehearsal />}
                    </group>
                    {!corridorReady && <Prepared root={corridorRef} onDone={handleCorridorReady} />}
                    <TeleportRoom />
                </Suspense>
            )}
        </>
    );
};

export default Experience;

