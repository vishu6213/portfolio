import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import gsap from 'gsap';
import { useAudio } from '../../../context/AudioManager';
import { switchSectionAudio } from '../../../utils/audioManager';
import { DoorLight, DoorShade } from './DoorLight';
import { canUseGate, createCurtain, openExperience } from './endGate';
import { Lantern } from './SakuraFx';
import { SAKURA } from './sakuraTheme';

const AJAR = 0.16;
const WIDE_OPEN = Math.PI * 0.55;

/* Warm daylight behind the gate. */
const makeDaylight = () => new THREE.ShaderMaterial({
    toneMapped: false,
    vertexShader: /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
varying vec2 vUv;
void main() {
    vec2 p = (vUv - vec2(0.5, 0.45)) * vec2(3.0, 1.7);
    gl_FragColor = vec4(mix(vec3(0.95, 0.62, 0.36), vec3(1.0, 0.92, 0.74), exp(-dot(p, p) * 1.6)), 1.0);
    #include <colorspace_fragment>
}`,
});

/**
 * SegmentDoors Component
 * 
 * The painted double gate at the end of the corridor. It opens only when clicked, and leads to the night experience.
 */
const SegmentDoors = ({
    position = [0, 0, 0],
    corridorHeight = 3.5,
    corridorWidth = 7,
    isExit = false, // only the gate the visitor can walk up to is clickable
    setCameraOverride
}) => {
    const { camera } = useThree();
    const { play } = useAudio();
    const [isHovered, setIsHovered] = useState(false);
    const [isOpening, setIsOpening] = useState(false);
    const openingRef = useRef(false);
    const leftDoor = useRef();
    const rightDoor = useRef();
    const leftHandle = useRef();
    const rightHandle = useRef();
    const daylight = useRef();
    const curtain = useRef(null);
    const daylightMaterial = useMemo(makeDaylight, []);
    useEffect(() => () => daylightMaterial.dispose(), [daylightMaterial]);

    const swing = useCallback((angle, duration, ease) => {
        gsap.to(leftDoor.current.rotation, { y: angle, duration, ease, overwrite: true });
        gsap.to(rightDoor.current.rotation, { y: -angle, duration, ease, overwrite: true });
    }, []);

    const turnHandles = useCallback((angle) => {
        gsap.to(leftHandle.current.rotation, { z: angle, duration: 0.2, ease: 'power2.out', overwrite: true });
        gsap.to(rightHandle.current.rotation, { z: -angle, duration: 0.2, ease: 'power2.out', overwrite: true });
    }, []);

    const handleEnter = () => {
        if (openingRef.current || !canUseGate(camera.position.z, position[2])) return;
        setIsHovered(true);
        document.body.style.cursor = 'pointer';
        play('uchyleniedrzwi', { volume: 0.3 });
        swing(AJAR, 1.5, 'elastic.out(1, 0.55)');
        turnHandles(0.1);
    };

    const handleLeave = () => {
        if (openingRef.current || !isHovered) return;
        setIsHovered(false);
        document.body.style.cursor = 'auto';
        swing(0, 0.85, 'power2.out');
        turnHandles(0);
    };

    const handleClick = (e) => {
        e.stopPropagation();
        const dragged = e.delta > 8;
        if (dragged || openingRef.current || !canUseGate(camera.position.z, position[2])) return;
        openingRef.current = true;
        setIsOpening(true);
        document.body.style.cursor = 'auto';
        setCameraOverride?.(true);
        switchSectionAudio('leaving');
        play('otwarciedrzwi', { volume: 0.5 });

        turnHandles(0.4);
        swing(WIDE_OPEN, 1.1, 'power2.inOut');
        gsap.to(camera.position, { x: 0, y: 0, z: position[2] + 0.4, duration: 1.7, delay: 0.25, ease: 'power2.in' });
        gsap.to(camera.rotation, { x: 0, y: 0, z: 0, duration: 1, ease: 'power2.inOut' });
        curtain.current = createCurtain();
        gsap.to(curtain.current, { opacity: 1, duration: 0.8, delay: 1.1, ease: 'power1.inOut', onComplete: openExperience });
    };

    // Coming back with the browser's back button can restore this page exactly as it was left: close the gate again
    useEffect(() => {
        if (!isExit) return undefined;
        const handleShow = (e) => {
            if (!e.persisted || !openingRef.current) return;
            curtain.current?.remove();
            curtain.current = null;
            camera.position.set(0, 0.2, position[2] + 5);
            swing(0, 0.01, 'none');
            turnHandles(0);
            openingRef.current = false;
            setIsOpening(false);
            setIsHovered(false);
            setCameraOverride?.(false);
            switchSectionAudio(null);
        };
        window.addEventListener('pageshow', handleShow);
        return () => window.removeEventListener('pageshow', handleShow);
    }, [isExit, camera, position, setCameraOverride, swing, turnHandles]);

    useFrame(() => {
        daylight.current.visible = leftDoor.current.rotation.y > 0.002;
    });

    const isActive = isHovered || isOpening;
    // Load textures
    const [frameTexture, doorLeftTexture, doorRightTexture, handleLeftTexture, handleRightTexture,
        doorBackTexture, edgeTexture, leftWallTexture, rightWallTexture, baseboardTexSrc, topTexture] = useTexture([
        SAKURA.gateFrame, SAKURA.gateLeft, SAKURA.gateRight, SAKURA.gateHandleLeft, SAKURA.gateHandleRight,
        SAKURA.doorBack, SAKURA.doorEdge, SAKURA.doorWallLeft, SAKURA.doorWallRight, SAKURA.baseboard, SAKURA.gateTop,
    ]);

    const NATURAL_TILE_W = (1582 / 94) * 0.15; // ~2.524 units per natural tile

    // --- Dimensions from EntranceDoors ---
    // Door dimensions - calculated from legacy texture proportions (332x848 = 0.391)
    const doorHeight = 2.4;
    const doorWidth = doorHeight * 0.391;
    const doorOpeningWidth = doorWidth * 2;
    const wallThickness = 0.12;

    // Frame dimensions from legacy texture (718x877 = 0.818)
    const frameWidth = doorOpeningWidth + 0.16;
    const frameHeight = frameWidth * (1 / 0.818);

    // Floor is at Y = -corridorHeight/2 = -1.75
    const floorY = -corridorHeight / 2;
    const doorBottomY = floorY;
    const doorCenterY = doorBottomY + doorHeight / 2;
    const frameCenterY = doorBottomY + frameHeight / 2;

    const wallCenterY = floorY + corridorHeight / 2;
    const topWallHeight = corridorHeight - doorHeight;
    const topWallCenterY = doorBottomY + doorHeight + topWallHeight / 2;
    const sideWallWidth = (corridorWidth - doorOpeningWidth) / 2;

    return (
        <group position={[position[0], 0, position[2]]}>
            {/* What is seen through the open gate */}
            <mesh ref={daylight} position={[0, 0, -1.6]} material={daylightMaterial}>
                <planeGeometry args={[corridorWidth - 0.1, corridorHeight]} />
            </mesh>
            {isExit && (
                <>
                    <group position={[0, 0, 0.075]}>
                        <DoorLight active={isActive} side="left" width={frameWidth} height={doorHeight} y={doorCenterY} floorY={floorY} />
                    </group>
                    {/* Clickable area; it stays put while the leaves swing, so the hover never flickers */}
                    <mesh position={[0, doorCenterY, 0.14]} onClick={handleClick} onPointerEnter={handleEnter} onPointerLeave={handleLeave}>
                        <planeGeometry args={[doorOpeningWidth, doorHeight]} />
                        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                    </mesh>
                </>
            )}

            {/* === LEFT WALL PANEL (Brainstorming) === */}
            <mesh position={[-(doorOpeningWidth / 2 + sideWallWidth / 2), wallCenterY, 0]}>
                <boxGeometry args={[sideWallWidth, corridorHeight, wallThickness]} />
                <meshBasicMaterial color="#ffffff" map={leftWallTexture} toneMapped={false} />
            </mesh>
            {/* === RIGHT WALL PANEL (Coffee & Bug) === */}
            <mesh position={[(doorOpeningWidth / 2 + sideWallWidth / 2), wallCenterY, 0]}>
                <boxGeometry args={[sideWallWidth, corridorHeight, wallThickness]} />
                <meshBasicMaterial color="#ffffff" map={rightWallTexture} toneMapped={false} />
            </mesh>
            {/* === TOP WALL PANEL (While True) === */}
            <mesh position={[0, topWallCenterY, 0]}>
                <boxGeometry args={[doorOpeningWidth, topWallHeight, wallThickness]} />
                <meshBasicMaterial color="#ffffff" map={topTexture} toneMapped={false} />
            </mesh>
            {/* === TEXTURED FRAME === */}
            {/* Moved to Z = 0.09 to sit in front of baseboards (Z=0.07), hiding the hole edges */}
            <mesh position={[0, frameCenterY, 0.09]}>
                <planeGeometry args={[frameWidth, frameHeight]} />
                <meshBasicMaterial color="#ffffff" toneMapped={false}
                    map={frameTexture}
                    transparent={true}
                    alphaTest={0.1}
                    roughness={0.9}
                    depthWrite={false}
                />
            </mesh>

            {/* === LEFT DOOR === */}
            <group ref={leftDoor} position={[-doorWidth, doorCenterY, 0]}>
                {/* Solid 3D Door Body with edge texture */}
                <mesh position={[doorWidth / 2, 0, 0.06]}>
                    <boxGeometry args={[doorWidth, doorHeight, 0.04]} />
                    <meshBasicMaterial color="#ffffff" toneMapped={false} map={edgeTexture} roughness={0.9} />
                </mesh>

                {/* Front Texture Face */}
                <mesh position={[doorWidth / 2, 0, 0.09]}>
                    <planeGeometry args={[doorWidth, doorHeight]} />
                    <meshBasicMaterial color="#ffffff" toneMapped={false}
                        map={doorLeftTexture}
                        transparent={true}
                        alphaTest={0.5}
                        roughness={0.8}
                    />
                </mesh>

                {/* Back Texture Face (mirrored) */}
                <mesh position={[doorWidth / 2, 0, 0.03]} rotation={[0, Math.PI, 0]} scale={[-1, 1, 1]}>
                    <planeGeometry args={[doorWidth, doorHeight]} />
                    <meshBasicMaterial color="#ffffff" toneMapped={false}
                        map={doorBackTexture}
                        transparent={true}
                        alphaTest={0.5}
                        roughness={0.8}
                        side={2}
                    />
                </mesh>

                <DoorShade active={isActive} side="left" width={doorWidth} height={doorHeight} position={[doorWidth / 2, 0, 0.094]} />

                {/* Handle Layer */}
                <group ref={leftHandle} position={[doorWidth / 2 + 0.357, -0.099, 0.10]}>
                    <mesh position={[-0.357, 0.099, 0]}>
                        <planeGeometry args={[doorWidth, doorHeight]} />
                        <meshBasicMaterial color="#ffffff" toneMapped={false}
                            map={handleLeftTexture}
                            transparent={true}
                            alphaTest={0.5}
                            depthWrite={false}
                        />
                    </mesh>
                </group>
            </group>

            {/* === RIGHT DOOR === */}
            <group ref={rightDoor} position={[doorWidth, doorCenterY, 0]}>
                {/* Solid 3D Door Body with edge texture */}
                <mesh position={[-doorWidth / 2, 0, 0.06]}>
                    <boxGeometry args={[doorWidth, doorHeight, 0.04]} />
                    <meshBasicMaterial color="#ffffff" toneMapped={false} map={edgeTexture} roughness={0.9} />
                </mesh>

                {/* Front Texture Face */}
                <mesh position={[-doorWidth / 2, 0, 0.09]}>
                    <planeGeometry args={[doorWidth, doorHeight]} />
                    <meshBasicMaterial color="#ffffff" toneMapped={false}
                        map={doorRightTexture}
                        transparent={true}
                        alphaTest={0.5}
                        roughness={0.8}
                    />
                </mesh>

                {/* Back Texture Face */}
                <mesh position={[-doorWidth / 2, 0, 0.03]} rotation={[0, Math.PI, 0]}>
                    <planeGeometry args={[doorWidth, doorHeight]} />
                    <meshBasicMaterial color="#ffffff" toneMapped={false}
                        map={doorBackTexture}
                        transparent={true}
                        alphaTest={0.5}
                        roughness={0.8}
                    />
                </mesh>

                <DoorShade active={isActive} side="right" width={doorWidth} height={doorHeight} position={[-doorWidth / 2, 0, 0.094]} />

                {/* Handle Layer */}
                <group ref={rightHandle} position={[-doorWidth / 2 - 0.357, -0.099, 0.10]}>
                    <mesh position={[0.357, 0.099, 0]}>
                        <planeGeometry args={[doorWidth, doorHeight]} />
                        <meshBasicMaterial color="#ffffff" toneMapped={false}
                            map={handleRightTexture}
                            transparent={true}
                            alphaTest={0.5}
                            depthWrite={false}
                        />
                    </mesh>
                </group>
            </group>

            {/* Warm lighting for the door area - WYLACZONE */}
            {/* <pointLight
                position={[0, doorBottomY + doorHeight * 0.5, 1]}
                intensity={0.6}
                color="#fff8e8"
                distance={6}
                decay={2}
            /> */}
            {/* === THRESHOLD STRIPE (Próg przy drzwiach) === */}
            {(() => {
                // =============================================
                // REGULACJA PROGU PRZY DRZWIACH KOŃCOWYCH
                // =============================================
                // THRESHOLD_DEPTH  → grubość progu (wzdłuż Z korytarza)
                // THRESHOLD_WIDTH  → szerokość progu (wzdłuż X korytarza)
                const THRESHOLD_DEPTH = 0.15;
                const THRESHOLD_WIDTH = frameWidth + 0.1;

                const threshTex = baseboardTexSrc.clone();
                threshTex.needsUpdate = true;
                threshTex.wrapS = threshTex.wrapT = THREE.RepeatWrapping;
                threshTex.rotation = 0; // Brak rotacji - tekstura idzie wzdłuż X
                threshTex.offset.set(0, 0);
                // Naturalny kafelek: 1582x94px przy wysokości 0.15 → szerokość ~2.524 units
                // Dla progu: powtarzamy wzdłuż X (szerokość), 1 raz wzdłuż Z (głębokość)
                threshTex.repeat.set(THRESHOLD_WIDTH / NATURAL_TILE_W, 1);

                return (
                    <mesh
                        position={[0, floorY + 0.005, 0]}
                        rotation={[-Math.PI / 2, 0, 0]}
                    >
                        <planeGeometry args={[THRESHOLD_WIDTH, THRESHOLD_DEPTH]} />
                        <meshBasicMaterial color="#ffffff" toneMapped={false}
                            map={threshTex}
                            roughness={0.9}
                            metalness={0}
                            side={THREE.DoubleSide} forceSinglePass
                        />
                    </mesh>
                );
            })()}
            {/* === BASEBOARD (Listwa) LEFT SIDE === */}
            {(() => {
                const bbTex = baseboardTexSrc.clone();
                bbTex.wrapS = bbTex.wrapT = THREE.RepeatWrapping;
                bbTex.rotation = 0;
                bbTex.offset.set(0, 0);
                bbTex.needsUpdate = true;
                bbTex.repeat.set(sideWallWidth / NATURAL_TILE_W, 1);
                return (
                    <mesh position={[-(doorOpeningWidth / 2 + sideWallWidth / 2), floorY + 0.075, wallThickness / 2 + 0.01]}>
                        <planeGeometry args={[sideWallWidth, 0.15]} />
                        <meshBasicMaterial color="#ffffff" toneMapped={false} map={bbTex} roughness={0.8} side={THREE.DoubleSide} forceSinglePass />
                    </mesh>
                );
            })()}

            {/* === BASEBOARD (Listwa) RIGHT SIDE === */}
            {(() => {
                const bbTex = baseboardTexSrc.clone();
                bbTex.wrapS = bbTex.wrapT = THREE.RepeatWrapping;
                bbTex.rotation = 0;
                bbTex.offset.set(0, 0);
                bbTex.needsUpdate = true;
                bbTex.repeat.set(sideWallWidth / NATURAL_TILE_W, 1);
                return (
                    <mesh position={[(doorOpeningWidth / 2 + sideWallWidth / 2), floorY + 0.075, wallThickness / 2 + 0.01]}>
                        <planeGeometry args={[sideWallWidth, 0.15]} />
                        <meshBasicMaterial color="#ffffff" toneMapped={false} map={bbTex} roughness={0.8} side={THREE.DoubleSide} forceSinglePass />
                    </mesh>
                );
            })()}

            <Lantern position={[-1.55, corridorHeight / 2 - 0.1, 0.5]} size={0.62} cord={0.3} />
            <Lantern position={[1.55, corridorHeight / 2 - 0.1, 0.5]} size={0.62} cord={0.3} />
        </group>
    );
};

export default SegmentDoors;
