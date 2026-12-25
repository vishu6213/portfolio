import { useEffect, useRef, useState, Suspense } from 'react';
import { useThree } from '@react-three/fiber';

import GalleryRoom from '../rooms/Gallery/GalleryRoom';
import StudioRoom from '../rooms/Studio/StudioRoom';
import AboutRoom from '../rooms/About/AboutRoom';
import ContactRoom from '../rooms/Contact/ContactRoom';
import { prepare, rush } from '../../../utils/gpu/prepare';

const ROOMS = [GalleryRoom, StudioRoom, AboutRoom, ContactRoom];      // in the order of their doors
const noop = () => {};

/** Prepares what stands beside it as soon as everything there has loaded. */
export const Prepared = ({ root, onDone, budget, atOnce }) => {
    const { gl, scene, camera } = useThree();
    const done = useRef(onDone);
    useEffect(() => { done.current = onDone; }, [onDone]);
    useEffect(() => {
        let alive = true;
        prepare({ gl, scene, camera, root: root.current, budget, atOnce, alive: () => alive }).then(() => { if (alive) done.current(); });
        return () => { alive = false; };
    }, [gl, scene, camera, root, budget, atOnce]);
    return null;
};

/**
 * Prepares the rooms before the visitor sets off, or at the latest in the garden or the corridor, so a door opens without a
 * hitch. Each room is built out of sight, its shaders, textures and shapes are handed to the GPU, and it is taken
 * down again. Behind the still picture all of them at once, since most of that time goes into waiting for the driver;
 * those the visitor did not wait for follow one by one, a few milliseconds per frame.
 */
const RoomWarmup = ({ onDone, onRoom }) => {
    const [stages, setStages] = useState(() => ROOMS.map((_, i) => (rush.on || i === 0 ? 'building' : 'waiting')));
    const finish = (index) => setStages((before) => {
        const now = before.map((stage, i) => (i === index ? 'done' : stage));
        if (!now.includes('building') && now.includes('waiting')) now[now.indexOf('waiting')] = 'building';
        return now;
    });
    const finished = stages.filter((stage) => stage === 'done').length;
    useEffect(() => {
        if (finished) onRoom?.(finished / ROOMS.length);
        if (finished === ROOMS.length) onDone();
    }, [finished, onRoom, onDone]);
    return ROOMS.map((Room, i) => stages[i] === 'building' && <WarmRoom key={i} Room={Room} onDone={() => finish(i)} />);
};

const WarmRoom = ({ Room, onDone }) => {
    const root = useRef();
    return (
        <group ref={root} position={[0, -500, 0]} visible={false}>
            <Suspense fallback={null}>
                <Room showRoom={true} onReady={noop} isExiting={false} isWarmup={true} />
                <Prepared root={root} onDone={onDone} />
            </Suspense>
        </group>
    );
};

export default RoomWarmup;
