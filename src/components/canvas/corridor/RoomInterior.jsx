import { useMemo, memo, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { SAKURA } from './sakuraTheme';
import { useSakuraTextures } from './useSakuraTextures';
import AnimationBackdrop from './AnimationBackdrop';
import { Prepared } from './RoomWarmup';
import { PHONE, release } from '../../../utils/gpu/phone';

// Eagerly import room components - textures are preloaded during the preloader phase
import GalleryRoom from '../rooms/Gallery/GalleryRoom';
import StudioRoom from '../rooms/Studio/StudioRoom';
import AboutRoom from '../rooms/About/AboutRoom';
import ContactRoom from '../rooms/Contact/ContactRoom';

// Room configurations
const ROOM_CONFIG = {
    corridorWidth: 2.2,   // Wider "vestibule" feeling
    corridorHeight: 2.4,  // frameHeight - 0.1
    corridorDepth: 2,     // Shorter - quick transition
    roomWidth: 30,
    roomHeight: 20,
    roomDepth: 25
};

const VESTIBULE_TEXTURES = [SAKURA.floor, SAKURA.doorWallLeft, SAKURA.ceiling, SAKURA.baseboard];

const SUBTITLES = {
    'THE GALLERY': 'Explore my creative projects',
    'THE STUDIO': 'Watch behind the scenes',
    'DEV DIARY': 'My development journey',
    "LET'S CONNECT": 'Get in touch with me'
};

// Naturalny kafelek listwy: 1582x94px przy wysokości 0.15 → ~2.524 units szerokości
const NATURAL_TILE_W = (1582 / 94) * 0.15;

// Plane whose brightness falls off smoothly from the lit end of the passage towards the door
const litPlane = (width, height, axis, towardsLight) => {
    const geometry = new THREE.PlaneGeometry(width, height, 10, 10);
    const { position } = geometry.attributes;
    const half = (axis === 'x' ? width : height) / 2;
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
        const along = ((axis === 'x' ? position.getX(i) : position.getY(i)) / half) * towardsLight * 0.5 + 0.5;
        const light = 0.42 + 0.68 * along * along;
        colors.set([light * 1.04, light * 0.94, light * 0.82], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
};

/**
 * On a phone only the visited room is in memory: it is prepared behind the closed door, which opens once all of it
 * is on the GPU, and its pictures leave the GPU with the visitor. Computers have prepared every room before.
 */
const Visit = ({ Room, onReady, ...props }) => {
    const root = useRef();
    const waitingFor = useRef(new Set(['room', 'gpu'])).current;
    const [shown, setShown] = useState(!PHONE);
    const done = (part) => {
        if (!waitingFor.delete(part) || waitingFor.size) return;
        setShown(true);
        onReady?.();
    };
    const latest = useRef(done);
    latest.current = done;
    const roomReady = useCallback(() => latest.current('room'), []);
    const gpuReady = useCallback(() => latest.current('gpu'), []);
    useLayoutEffect(() => {
        const group = root.current;
        return () => { if (PHONE) release(group); };
    }, []);
    return (
        <group ref={root} visible={shown}>
            <Suspense fallback={null}>
                <Room {...props} onReady={PHONE ? roomReady : onReady} />
                {PHONE && <Prepared root={root} onDone={gpuReady} budget={14} atOnce={6} />}
            </Suspense>
        </group>
    );
};

/**
 * RoomInterior Component
 *
 * Memoized room geometry to prevent re-renders and improve performance.
 * Contains corridor + giant room at the end.
 */
const RoomInterior = memo(({ label, showRoom, onReady, isExiting }) => {
    const { corridorWidth, corridorHeight, corridorDepth, roomWidth, roomHeight, roomDepth } = ROOM_CONFIG;
    const halfDepth = corridorDepth / 2;
    const roomZ = -corridorDepth - roomDepth / 2;

    // Load corridor textures
    const [floorTexSrc, wallTexSrc, ceilingTexSrc, bbTexSrc] = useSakuraTextures(VESTIBULE_TEXTURES);

    // Memoize textured materials for mini-corridor
    const materials = useMemo(() => {
        // Floor
        const floorTex = floorTexSrc.clone();
        floorTex.needsUpdate = true;
        floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
        floorTex.repeat.set(corridorWidth / 7, corridorDepth / 14);

        // Left wall
        const wallTexL = wallTexSrc.clone();
        wallTexL.needsUpdate = true;
        wallTexL.wrapS = wallTexL.wrapT = THREE.RepeatWrapping;
        wallTexL.repeat.set(0.5, 1);

        // Right wall (same settings)
        const wallTexR = wallTexSrc.clone();
        wallTexR.needsUpdate = true;
        wallTexR.wrapS = wallTexR.wrapT = THREE.RepeatWrapping;
        wallTexR.repeat.set(0.5, 1);

        // Ceiling
        const ceilTex = ceilingTexSrc.clone();
        ceilTex.needsUpdate = true;
        ceilTex.wrapS = ceilTex.wrapT = THREE.RepeatWrapping;
        ceilTex.repeat.set(corridorDepth / 2.5, corridorWidth / 2.5);

        // Baseboard left
        const bbLeft = bbTexSrc.clone();
        bbLeft.needsUpdate = true;
        bbLeft.wrapS = bbLeft.wrapT = THREE.RepeatWrapping;
        bbLeft.repeat.set(corridorDepth / NATURAL_TILE_W, 1);

        // Baseboard right
        const bbRight = bbTexSrc.clone();
        bbRight.needsUpdate = true;
        bbRight.wrapS = bbRight.wrapT = THREE.RepeatWrapping;
        bbRight.repeat.set(corridorDepth / NATURAL_TILE_W, 1);

        return {
            corridorFloor: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: '#d8b8a4', map: floorTex, side: THREE.DoubleSide }),
            corridorWallL: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: '#f3dcc4', map: wallTexL, side: THREE.DoubleSide }),
            corridorWallR: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: '#f3dcc4', map: wallTexR, side: THREE.DoubleSide }),
            corridorCeiling: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: '#c9a48e', map: ceilTex, side: THREE.DoubleSide }),
            bbLeft: new THREE.MeshBasicMaterial({ toneMapped: false, color: '#ffffff', map: bbLeft, side: THREE.DoubleSide }),
            bbRight: new THREE.MeshBasicMaterial({ toneMapped: false, color: '#ffffff', map: bbRight, side: THREE.DoubleSide }),
            threshold: new THREE.MeshBasicMaterial({ toneMapped: false, color: '#ffffff', 
                map: (() => {
                    const t = bbTexSrc.clone();
                    t.needsUpdate = true;
                    t.wrapS = t.wrapT = THREE.RepeatWrapping;
                    t.repeat.set(corridorWidth / NATURAL_TILE_W, 1);
                    return t; })(),

                side: THREE.DoubleSide
            }),
            // Room materials (keep flat for rooms that have their own content)
            roomFloor: new THREE.MeshBasicMaterial({ color: '#e5e5e5', side: THREE.DoubleSide }),
            roomCeiling: new THREE.MeshBasicMaterial({ color: '#fdf8e2', side: THREE.DoubleSide }),
            roomWall: new THREE.MeshBasicMaterial({ color: '#f0f0f0', side: THREE.DoubleSide }),
            roomBackWall: new THREE.MeshBasicMaterial({ color: '#f5f5f5', side: THREE.DoubleSide }),
        };
    }, [floorTexSrc, wallTexSrc, ceilingTexSrc, bbTexSrc]);

    // Memoize geometries
    const geometries = useMemo(() => ({
        corridorSideWall: litPlane(corridorDepth, corridorHeight, 'x', 1),
        corridorSideWallR: litPlane(corridorDepth, corridorHeight, 'x', -1),
        corridorFloor: litPlane(corridorWidth, corridorDepth, 'y', 1),
        corridorCeiling: litPlane(corridorWidth, corridorDepth, 'y', -1),
        corridorBaseboard: new THREE.PlaneGeometry(corridorDepth, 0.15),
        threshold: new THREE.PlaneGeometry(corridorWidth, 0.15),
        roomFloorCeiling: new THREE.PlaneGeometry(roomWidth, roomDepth),
        roomSideWall: new THREE.PlaneGeometry(roomDepth, roomHeight),
        roomBackWall: new THREE.PlaneGeometry(roomWidth, roomHeight)
    }), []);

    const isGallery = label === 'THE GALLERY';

    // Trigger onReady for generic rooms (which don't have their own component to do it)
    useEffect(() => {
        if (showRoom && !['THE GALLERY', 'THE STUDIO', 'THE ABOUT', "LET'S CONNECT"].includes(label)) {
            onReady?.();
        }
    }, [showRoom, label, onReady]);

    return (
        <group position={[0, -0.149, 0]}>
            {/* === CORRIDOR (The "Mini-Corridor" Transition) === */}
            {/* Left wall */}
            <mesh
                position={[-corridorWidth / 2, 0, -halfDepth]}
                rotation={[0, Math.PI / 2, 0]}
                geometry={geometries.corridorSideWall}
                material={materials.corridorWallL}
            />

            {/* Right wall */}
            <mesh
                position={[corridorWidth / 2, 0, -halfDepth]}
                rotation={[0, -Math.PI / 2, 0]}
                geometry={geometries.corridorSideWallR}
                material={materials.corridorWallR}
            />

            {/* Floor */}
            <mesh
                position={[0, -corridorHeight / 2, -halfDepth]}
                rotation={[-Math.PI / 2, 0, 0]}
                geometry={geometries.corridorFloor}
                material={materials.corridorFloor}
            />

            {/* Ceiling */}
            <mesh
                position={[0, corridorHeight / 2, -halfDepth]}
                rotation={[Math.PI / 2, 0, 0]}
                geometry={geometries.corridorCeiling}
                material={materials.corridorCeiling}
            />

            {/* Baseboard Left */}
            <mesh
                position={[-corridorWidth / 2 + 0.01, -corridorHeight / 2 + 0.075, -halfDepth]}
                rotation={[0, Math.PI / 2, 0]}
                geometry={geometries.corridorBaseboard}
                material={materials.bbLeft}
            />

            {/* Baseboard Right */}
            <mesh
                position={[corridorWidth / 2 - 0.01, -corridorHeight / 2 + 0.075, -halfDepth]}
                rotation={[0, -Math.PI / 2, 0]}
                geometry={geometries.corridorBaseboard}
                material={materials.bbRight}
            />

            {/* === THRESHOLD (End of Mini-Corridor) === */}
            <mesh
                position={[0, -corridorHeight / 2 + 0.005, -corridorDepth]}
                rotation={[-Math.PI / 2, 0, 0]}
                geometry={geometries.threshold}
                material={materials.threshold}
            />

            {/* === ROOM CONTENT === */}
            {showRoom && (
                <group>
                    {isGallery ? (
                        // === NEW GALLERY ROOM ===
                        // Positioned at the end of the corridor
                        <group position={[0, -0.5, -corridorDepth]}>
                            <Visit Room={GalleryRoom} showRoom={showRoom} onReady={onReady} isExiting={isExiting} />
                        </group>
                    ) : label === 'THE STUDIO' ? (
                        // === STUDIO SECTION (Rendered via IFrame in App.jsx) ===
                        <group position={[0, -0.5, -corridorDepth]}>
                            <AnimationBackdrop onReady={onReady} />
                        </group>
                    ) : label === 'THE ABOUT' ? (
                        // === NEW ABOUT ROOM ===
                        <group position={[0, -0.5, -corridorDepth]}>
                            <Visit Room={AboutRoom} showRoom={showRoom} onReady={onReady} isExiting={isExiting} />
                        </group>
                    ) : label === "LET'S CONNECT" ? (
                        // === NEW CONTACT ROOM ===
                        <group position={[0, -0.5, -corridorDepth]}>
                            <Visit Room={ContactRoom} showRoom={showRoom} onReady={onReady} isExiting={isExiting} />
                        </group>
                    ) : (
                        // === DEFAULT GENERIC ROOM (For other sections) ===
                        <group position={[0, roomHeight / 2 - corridorHeight / 2, roomZ]}>
                            {/* Floor */}
                            <mesh
                                position={[0, -roomHeight / 2, 0]}
                                rotation={[-Math.PI / 2, 0, 0]}
                                geometry={geometries.roomFloorCeiling}
                                material={materials.roomFloor}
                            />

                            {/* Floor grid */}
                            <gridHelper
                                args={[Math.min(roomWidth, roomDepth), 20, '#cccccc', '#dddddd']}
                                position={[0, -roomHeight / 2 + 0.01, 0]}
                            />

                            {/* Ceiling */}
                            <mesh
                                position={[0, roomHeight / 2, 0]}
                                rotation={[Math.PI / 2, 0, 0]}
                                geometry={geometries.roomFloorCeiling}
                                material={materials.roomCeiling}
                            />

                            {/* Back wall */}
                            <mesh
                                position={[0, 0, -roomDepth / 2]}
                                geometry={geometries.roomBackWall}
                                material={materials.roomBackWall}
                            />

                            {/* Left wall */}
                            <mesh
                                position={[-roomWidth / 2, 0, 0]}
                                rotation={[0, Math.PI / 2, 0]}
                                geometry={geometries.roomSideWall}
                                material={materials.roomWall}
                            />

                            {/* Right wall */}
                            <mesh
                                position={[roomWidth / 2, 0, 0]}
                                rotation={[0, -Math.PI / 2, 0]}
                                geometry={geometries.roomSideWall}
                                material={materials.roomWall}
                            />

                            {/* Title */}
                            <Text
                                position={[0, 2, -roomDepth / 2 + 2]}
                                fontSize={4}
                                color="#1a1a1a"
                                anchorX="center"
                                anchorY="middle"
                                maxWidth={roomWidth * 0.8}
                                textAlign="center"
                            >
                                {label}
                            </Text>

                            {/* Subtitle */}
                            <Text
                                position={[0, -1, -roomDepth / 2 + 2]}
                                fontSize={0.8}
                                color="#666666"
                                anchorX="center"
                                anchorY="middle"
                                maxWidth={roomWidth * 0.7}
                                textAlign="center"
                            >
                                {SUBTITLES[label] || ''}
                            </Text>

                            {/* Lighting - WYLACZONE */}
                            {/* <pointLight position={[0, roomHeight / 2 - 2, 0]} intensity={1} distance={40} color="#ffffff" /> */}
                            {/* <pointLight position={[0, 0, -roomDepth / 4]} intensity={0.5} distance={30} color="#fffaf0" /> */}
                        </group>
                    )}
                </group>
            )}
        </group>
    );
});

RoomInterior.displayName = 'RoomInterior';

export default RoomInterior;
