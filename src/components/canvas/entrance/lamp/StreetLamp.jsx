import { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useAudio } from '../../../../context/AudioManager';
import { createBulb, toggleBulb, updateBulb, createMoth, updateMoth } from './lampLogic';
import { createLampMaterial, createGlowMaterial, createFlameMaterial } from './lampShaders';
import { playSwitchSound } from './switchSound';

const SIZE = 4.5;
const BASE_GAP = 0.15; // empty space under the grass inside the artwork

// image pixel (1024px, y down) -> lamp-local position
const at = (px, py, z = 0) => [(px / 1024 - 0.5) * SIZE, (0.5 - py / 1024) * SIZE, z];

const LANTERNS = [
    { centre: at(513, 252), flame: at(513, 262), flameSize: [0.27, 0.36], halo: 1.5, hit: [0.95, 1.0] },
    { centre: at(694, 548), flame: at(694, 556), flameSize: [0.17, 0.24], halo: 1.0, hit: [0.75, 0.8] },
];
const MOTHS = 11;

/** Where the lamp stands: left of the cat on wide screens, tucked into the edge on narrow ones. */
const useLampPlacement = (floorY) => {
    const { viewport, camera, size } = useThree();
    return useMemo(() => {
        const halfWidth = viewport.getCurrentViewport(camera, new THREE.Vector3(0, 0, 22.8), size).width / 2;
        const narrow = halfWidth < 3.9;
        const scale = narrow ? 0.7 : 1;
        const x = narrow ? -halfWidth + 0.45 : Math.max(-3.8, -halfWidth + 0.8);
        const y = floorY + 0.1 + (SIZE / 2 - BASE_GAP) * scale;
        return { position: [x, y, narrow ? 0.55 : 0.8], scale };
        // the camera flies during the entrance, so only re-place on resize
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [size.width, size.height, floorY]);
};

const Moth = ({ refs }) => (
    <group ref={(node) => { refs.group = node; }} visible={false}>
        {[-1, 1].map((side) => (
            <group key={side} ref={(node) => { refs[side] = node; }}>
                <mesh position={[side * 0.028, 0.006, 0]} rotation={[0, 0, side * 0.45]} scale={[0.034, 0.019, 1]}>
                    <circleGeometry args={[1, 12]} />
                    <meshBasicMaterial color="#f3e6c4" transparent opacity={0.85} side={THREE.DoubleSide} depthWrite={false} />
                </mesh>
            </group>
        ))}
        <mesh position={[0, 0, 0.002]} scale={[0.009, 0.024, 1]}>
            <circleGeometry args={[1, 10]} />
            <meshBasicMaterial color="#2a1c10" transparent depthWrite={false} />
        </mesh>
    </group>
);

const StreetLamp = ({ floorY, texture }) => {
    const { position, scale } = useLampPlacement(floorY);
    const { isMuted, globalVolume } = useAudio();

    const calm = useMemo(
        () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
        []
    );
    const bulbs = useRef([createBulb(), createBulb()]);
    const moths = useRef(Array.from({ length: MOTHS }, (_, i) => createMoth(i)));
    const mothRefs = useRef(Array.from({ length: MOTHS }, () => ({})));
    const hovered = useRef([false, false]);
    const clock = useRef(0);

    const materials = useMemo(() => ({
        lamp: createLampMaterial(texture),
        halo: LANTERNS.map(() => createGlowMaterial({ color: '#ff9a2e', strength: 0.34, falloff: 2.2 })),
        wall: LANTERNS.map(() => createGlowMaterial({ color: '#ff9c48', strength: 2.6, falloff: 1.7, surface: true })),
        flame: LANTERNS.map((_, i) => createFlameMaterial(i * 4.7)),
        floor: createGlowMaterial({ color: '#ffa23c', strength: 2.4, falloff: 1.5, surface: true }),
    }), [texture]);

    useEffect(() => () => {
        materials.lamp.uniforms.map.value.dispose();
        Object.values(materials).flat().forEach((material) => material.dispose());
        document.body.style.cursor = 'auto';
    }, [materials]);

    useFrame((_, rawDelta) => {
        const dt = Math.min(rawDelta, 1 / 30);
        const now = (clock.current += dt);

        const levels = bulbs.current.map((bulb) => updateBulb(bulb, now, dt, { calm }));
        const { uniforms } = materials.lamp;
        uniforms.uTime.value = calm ? 0 : now;
        uniforms.uLevel.value.set(levels[0], levels[1]);
        levels.forEach((level, i) => {
            const hover = uniforms.uHover.value;
            const key = i === 0 ? 'x' : 'y';
            hover[key] = THREE.MathUtils.damp(hover[key], hovered.current[i] ? 1 : 0, 10, dt);
            materials.halo[i].uniforms.uLevel.value = level + hover[key] * 0.3;
            materials.wall[i].uniforms.uLevel.value = level;
            materials.flame[i].uniforms.uLevel.value = level;
            materials.flame[i].uniforms.uTime.value = calm ? 0 : now;
        });
        materials.floor.uniforms.uLevel.value = levels[0] * 0.7 + levels[1] * 0.3;

        const lamps = LANTERNS.map(({ centre }) => ({ x: centre[0], y: centre[1], z: 0.12 }));
        const isOn = bulbs.current.map((bulb) => bulb.on);
        moths.current.forEach((moth, i) => {
            updateMoth(moth, lamps, isOn, now, dt);
            const { group, [-1]: left, [1]: right } = mothRefs.current[i];
            if (!group) return;
            group.visible = moth.spawned && moth.fade > 0;
            group.position.set(moth.x, moth.y, Math.max(0.05, moth.z + 0.12));
            group.rotation.z = THREE.MathUtils.clamp(-moth.vx * 0.5, -0.9, 0.9);
            group.scale.setScalar(moth.fade * (1.35 + moth.z * 0.5));
            const flap = Math.sin(now * 55 + moth.phase * 9) * 1.15;
            left.rotation.y = flap;
            right.rotation.y = -flap;
        });
    });

    const setHover = (index, value) => (e) => {
        e.stopPropagation();
        hovered.current[index] = value;
        document.body.style.cursor = value ? 'pointer' : 'auto';
    };

    const toggle = (index) => (e) => {
        e.stopPropagation();
        const bulb = bulbs.current[index];
        toggleBulb(bulb, clock.current);
        if (!isMuted) playSwitchSound(bulb.on, globalVolume);
    };

    return (
        <group position={position} scale={scale}>
            {/* light falling on the bricks and the ground */}
            <mesh position={[...at(513, 300).slice(0, 2), -0.63]} material={materials.wall[0]}>
                <planeGeometry args={[4.2, 4.2]} />
            </mesh>
            <mesh position={[...at(694, 580).slice(0, 2), -0.625]} material={materials.wall[1]}>
                <planeGeometry args={[2.6, 2.6]} />
            </mesh>
            <mesh
                position={[0.1, -(SIZE / 2 - BASE_GAP) - 0.07, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                material={materials.floor}
            >
                <planeGeometry args={[3.2, 1.8]} />
            </mesh>

            {/* the drawn lamp post */}
            <mesh material={materials.lamp}>
                <planeGeometry args={[SIZE, SIZE]} />
            </mesh>

            {LANTERNS.map((lantern, i) => (
                <group key={i}>
                    <mesh position={[lantern.flame[0], lantern.flame[1], 0.02]} material={materials.flame[i]}>
                        <planeGeometry args={lantern.flameSize} />
                    </mesh>
                    <mesh position={[lantern.centre[0], lantern.centre[1], 0.04]} material={materials.halo[i]}>
                        <planeGeometry args={[lantern.halo, lantern.halo]} />
                    </mesh>
                    {/* click / tap target */}
                    <mesh
                        position={[lantern.centre[0], lantern.centre[1], 0.4]}
                        onClick={toggle(i)}
                        onPointerOver={setHover(i, true)}
                        onPointerOut={setHover(i, false)}
                    >
                        <planeGeometry args={lantern.hit} />
                        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                    </mesh>
                </group>
            ))}

            {mothRefs.current.map((refs, i) => <Moth key={i} refs={refs} />)}
        </group>
    );
};

export default StreetLamp;
