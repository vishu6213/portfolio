import { use, useCallback, useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PositionalAudio, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { useScene } from '../../../../context/SceneContext';
import { useAchievements } from '../../../../context/AchievementsContext';
import { useAudio } from '../../../../context/AudioManager';
import { CONTACT_TEXTURES } from '../../../../config/texturePreloadList';
import { isTouchDevice } from '../../../../utils/deviceDetect';
import { MOORINGS, harbourSteps } from './harbour/createHarbour';
import { WATER_Y } from './harbour/harbourShaders';
import { SIGN } from './harbour/harbourModels';
import { inSteps, picturesReady, shadersReady } from '../../../../utils/gpu/prepare';
import { CONTACTS, openContact } from '../../../../data/profile';

const BOULDER = '/models/sakura-gate/boulder.glb';
const SEA_SOUND = { volume: 2, distance: 2, rolloff: 1.2 };
const EYE = [0, 1.95, 3.07];                                                  // where the visitor stands in this room
const FRAMES_TO_WAIT = 5;
const NARROW = 0.95;                                                          // width / height below which the boats move together

// Built once and kept: the second visit then opens at once
let harbour = null, building = null;
const dress = (textures) => [textures.clouds, textures.noise, textures.waves].forEach((map) => {
    const space = map === textures.clouds ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (map.wrapS === THREE.RepeatWrapping && map.wrapT === THREE.RepeatWrapping && map.colorSpace === space) return;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = space;
    map.needsUpdate = true;
});

const plan = (textures, boulder) => {
    dress(textures);
    return { textures, boulder: boulder.scene, choices: CONTACTS, lowTier: isTouchDevice() };
};

/** The harbour at golden hour: five lantern boats, one for each way to get in touch. */
const ContactRoom = (props) => {
    const textures = useTexture(CONTACT_TEXTURES);
    const boulder = useGLTF(BOULDER);
    return <Building {...props} textures={textures} boulder={boulder} />;
};

/** Builds it piece by piece behind the closed door, so nothing is held up. (Not in ContactRoom: React fails on use() beside loading hooks.) */
const Building = ({ textures, boulder, ...props }) => {
    if (!harbour) use(building ??= inSteps(harbourSteps(plan(textures, boulder))).then((done) => { harbour ??= done; }));
    return <Harbour {...props} />;
};

const Harbour = ({ showRoom, onReady, isExiting }) => {
    const { gl, camera, size } = useThree();
    const { isTeleporting } = useScene();
    const { showTutorial, unlockAchievement, hidePopup } = useAchievements();
    const { globalVolume, isMuted } = useAudio();
    const volume = isMuted ? 0 : SEA_SOUND.volume * globalVolume;
    const [hovered, setHovered] = useState(-1);
    const sound = useRef();
    const root = useRef();
    const lastTouch = useRef(new THREE.Vector3(0, 0, 99));
    const frames = useRef(0);
    const popupTimer = useRef();

    const world = harbour;

    const moorings = size.width / size.height < NARROW ? MOORINGS.narrow : MOORINGS.wide;
    useEffect(() => { world.moor(moorings); }, [world, moorings]);
    // drawn at once, the reflection would stop the page until the driver is through with its shaders and pictures
    const mirror = useRef('waiting');
    useEffect(() => {
        let alive = true;
        world.arrive();
        world.compileMirror(gl).then(() => shadersReady(gl)).then(() => { if (alive) mirror.current = 'compiled'; });
        return () => { alive = false; };
    }, [world, gl]);
    useEffect(() => { sound.current?.setVolume?.(volume); }, [volume]);
    useEffect(() => { if (isExiting || isTeleporting) hidePopup(); }, [isExiting, isTeleporting, hidePopup]);
    useEffect(() => () => { clearTimeout(popupTimer.current); document.body.style.cursor = 'auto'; }, []);

    const active = showRoom && !isExiting;
    const point = useCallback((index) => {
        setHovered(index);
        document.body.style.cursor = index < 0 ? 'auto' : 'pointer';
    }, []);
    const choose = (index) => {
        if (!active) return;
        world.choose(index);
        unlockAchievement('contact_choose');
        openContact(CONTACTS[index]);
    };
    /** The pointer draws rings on the water. */
    const touchWater = (event, strength, apart) => {
        if (!active) return;
        const p = root.current.worldToLocal(event.point.clone());
        if (p.distanceTo(lastTouch.current) < apart) return;
        lastTouch.current.copy(p);
        world.ring(p.x, p.z, strength);
    };

    useFrame(({ clock, pointer }, delta) => {
        const dt = Math.min(delta, 0.05), place = root.current.position;
        const sway = isExiting ? 0 : 1;
        place.x = THREE.MathUtils.damp(place.x, EYE[0] - pointer.x * 0.24 * sway, 2.5, dt);
        place.y = THREE.MathUtils.damp(place.y, EYE[1] - pointer.y * 0.09 * sway, 2.5, dt);
        world.update({ time: clock.elapsedTime + 40, dt, hovered: active ? hovered : -1 });
        if (mirror.current === 'compiled' && picturesReady(gl, world.group)) mirror.current = 'ready';
        if (mirror.current !== 'ready') return;
        world.renderMirror(gl, camera);

        if (frames.current > FRAMES_TO_WAIT) return;
        frames.current++;
        if (frames.current === FRAMES_TO_WAIT) {
            onReady?.();
            popupTimer.current = setTimeout(() => showTutorial('contact_choose'), 5000);
        }
    });

    return (
        <group position={[0, -0.7, -5]}>
            <group ref={root} position={EYE}>
                <primitive object={world.group} dispose={null} />
                {active && moorings.map(([x, z, scale], i) => (
                    <mesh
                        key={CONTACTS[i].id}
                        visible={false}
                        position={[x, WATER_Y + 1.05 * scale, z + 0.2]}
                        rotation={[0, Math.atan2(-x, -z) * 0.78, 0]}
                        onPointerOver={(event) => { event.stopPropagation(); point(i); }}
                        onPointerOut={() => point(-1)}
                        onClick={(event) => { event.stopPropagation(); choose(i); }}
                    >
                        <boxGeometry args={[(SIGN.width + 0.5) * scale, 2.5 * scale, 0.9]} />
                    </mesh>
                ))}
                {active && (
                    <mesh
                        visible={false}
                        position={[0, WATER_Y, -20]}
                        rotation={[-Math.PI / 2, 0, 0]}
                        onPointerMove={(event) => touchWater(event, 0.34, 0.55)}
                        onClick={(event) => touchWater(event, 0.95, 0)}
                    >
                        <planeGeometry args={[80, 36]} />
                    </mesh>
                )}
                <PositionalAudio
                    ref={sound}
                    url="/sounds/szummorza.mp3"
                    distanceModel="exponential"
                    refDistance={SEA_SOUND.distance}
                    rolloffFactor={SEA_SOUND.rolloff}
                    loop
                    autoplay
                    volume={volume}
                />
            </group>
        </group>
    );
};

export default ContactRoom;
