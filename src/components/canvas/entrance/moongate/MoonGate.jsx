import { useRef, useState, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import gsap from 'gsap';
import { playBackgroundMusic } from '../../../../utils/audioManager';
import { useAchievements } from '../../../../context/AchievementsContext';
import { useAudio } from '../../../../context/AudioManager';
import { playSwitchSound } from '../lamp/switchSound';
import {
    ART, PORTAL, LEAF, LAMPS, GATE_TEXTURES, at,
    createGateMaterial, createLeafMaterial, createPetalTexture, createEmberTexture, createBirdTexture,
} from './moonGateArt';
import { createPetals, stepPetals, burst } from './petals';

Object.values(GATE_TEXTURES).forEach((url) => useTexture.preload(url));

const CAMERA = { y: 0.2, z: 28 };
const PORTAL_MID = 408;                       // painting row the camera flies through
const FAR_PETALS = 190;
const NEAR_PETALS = 9;
const EMBERS = 22;
// blossom that can be shaken: centre and half size, painting px
const TREES = [[230, 130, 250, 130], [470, 340, 180, 80], [1205, 365, 105, 65], [130, 760, 140, 110]];
const CRANES = [[0, 0, 15], [24, 10, 13], [46, -6, 12], [30, 28, 11], [72, 14, 10], [90, -12, 10]];

/** Cover the screen; on narrow screens keep the gate whole and let sky and mist fill the rest. */
const useFrameFit = (doorZ) => {
    const size = useThree((s) => s.size);
    return useMemo(() => {
        const aspect = size.width / size.height;
        const fov = aspect < 1 ? 60 + (1 - aspect) * 45 : 60;
        const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (CAMERA.z - doorZ);
        const viewW = viewH * aspect;
        const cover = Math.max(viewW / ART.w, viewH / ART.h) * 1.05;     // the margin the leaning camera uses
        const unit = Math.min(cover, viewW / (aspect < 1 ? 600 : 1400));
        const y = CAMERA.y - (ART.h / 2 - PORTAL_MID) * unit;
        const rect = [0, (CAMERA.y - y) / unit, (viewW * 1.06) / unit, (viewH * 1.06) / unit];
        return { unit, y, rect, viewW, viewH, tall: unit < cover };
    }, [size, doorZ]);
};

const pointer = (on) => { document.body.style.cursor = on ? 'pointer' : 'auto'; };
const none = () => null;
const flat = { transparent: true, depthWrite: false, toneMapped: false, fog: false };

const HitArea = ({ children, ...rest }) => (
    <mesh {...rest}>
        {children}
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
);

/**
 * MoonGate - the entrance: a shrine gate on a floating island under a huge moon.
 * The camera leans with the pointer through a scene with real depth; the doors stand
 * closed, come ajar under the pointer, and swing open on a click to let the camera in.
 * Lanterns can be put out, trees shaken, and petals are swept along by the pointer.
 */
const MoonGate = ({ position = [0, 0, 22], onComplete, welcome }) => {
    const camera = useThree((s) => s.camera);
    const { unlockAchievement } = useAchievements();
    const { isMuted, globalVolume, play } = useAudio();
    const fit = useFrameFit(position[2]);

    const tex = useTexture(GATE_TEXTURES);
    const art = useMemo(() => {
        const maps = Object.fromEntries(Object.entries(tex).map(([name, source]) => {
            const map = source.clone();
            const data = name === 'mask' || name === 'depth';
            map.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
            if (data) {
                map.generateMipmaps = false;
                map.minFilter = THREE.LinearFilter;
            } else map.anisotropy = 8;
            map.needsUpdate = true;
            return [name, map];
        }));
        return {
            maps,
            gate: createGateMaterial(maps),
            left: createLeafMaterial(maps.left, -1),
            right: createLeafMaterial(maps.right, 1),
            petal: createPetalTexture(),
            nearPetal: createPetalTexture(5),
            ember: createEmberTexture(),
            crane: createBirdTexture(),
        };
    }, [tex]);

    // a petal is cupped, not flat
    const petalShape = useMemo(() => {
        const shape = new THREE.PlaneGeometry(1, 1, 4, 4);
        const spots = shape.attributes.position;
        for (let i = 0; i < spots.count; i++) spots.setZ(i, (spots.getX(i) ** 2 + spots.getY(i) ** 2) * 0.55);
        return shape;
    }, []);

    useEffect(() => () => {
        const { maps, ...rest } = art;
        [...Object.values(maps), ...Object.values(rest)].forEach((item) => item.dispose());
        document.body.style.cursor = 'auto';
    }, [art]);
    useEffect(() => () => petalShape.dispose(), [petalShape]);

    const calm = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, []);
    const [isOpen, setIsOpen] = useState(false);

    // angle 0 closed .. 1 as painted; light, clear, push: see the shaders
    const door = useRef({ angle: 0, light: 0, hover: 0, fade: 1, clear: 0, blow: 0, hovering: false });
    const shot = useRef({ push: 0.09, zoom: 1, amp: 1 });
    const lean = useRef(new THREE.Vector2());
    const wind = useRef({ x: -999, y: -999, vx: 0, vy: 0 });
    const clock = useRef(0);
    const lamps = useRef(LAMPS.map(() => ({ on: true, level: 1, hover: false })));
    const [petals] = useState(() => ({ far: createPetals(FAR_PETALS, false), near: createPetals(NEAR_PETALS, true) }));
    const stage = useRef(), farMesh = useRef(), nearMesh = useRef();
    const embers = useRef([]), cranes = useRef([]);

    // the opening shot: the camera eases back from the gate
    useEffect(() => {
        if (!welcome) return;
        if (calm) Object.assign(shot.current, { push: 0, zoom: 0 });
        else gsap.to(shot.current, { push: 0, zoom: 0, duration: 5.5, ease: 'power2.inOut' });
    }, [welcome, calm]);

    const enter = (e) => {
        e.stopPropagation();
        if (isOpen) return;
        setIsOpen(true);
        pointer(false);
        playBackgroundMusic();
        play('otwarciedrzwi', { volume: 0.7 });
        unlockAchievement('corridor_enter');

        const d = door.current;
        d.hovering = false;
        gsap.killTweensOf(d);
        gsap.killTweensOf(shot.current);
        gsap.timeline({ onComplete: () => onComplete?.() })
            .to(shot.current, { amp: 0, zoom: 0, duration: 1.2, ease: 'sine.inOut' }, 0)
            .to(d, { angle: 1, duration: 2.1, ease: 'power2.inOut' }, 0)
            .to(d, { light: 1, duration: 1.9, ease: 'power2.inOut' }, 0.15)
            .to(d, { blow: 1, duration: 0.5, ease: 'power2.out' }, 0.7)
            .to(d, { fade: 0, duration: 0.45, ease: 'none' }, 1.7)
            .to(shot.current, { push: 0.12, duration: 2.6, ease: 'power2.in' }, 0.7)
            .to(d, { clear: 1, duration: 1.0, ease: 'none' }, 2.0)
            .to(camera.position, { x: 0, y: CAMERA.y, z: 11, duration: 2.5, ease: 'power3.inOut' }, 1.5);
    };

    const hoverDoor = (on) => () => {
        if (isOpen || door.current.hovering === on) return;
        door.current.hovering = on;
        pointer(on);
        if (on) play('uchyleniedrzwi', { volume: 0.35 });
        gsap.to(door.current, { angle: on ? 0.2 : 0, light: on ? 0.22 : 0, hover: on ? 1 : 0, duration: on ? 0.9 : 0.7, ease: 'power2.out', overwrite: true });
    };

    const toggleLamp = (i) => (e) => {
        e.stopPropagation();
        const lamp = lamps.current[i];
        lamp.on = !lamp.on;
        if (!isMuted) playSwitchSound(lamp.on, globalVolume);
    };
    const hoverLamp = (i, on) => () => {
        lamps.current[i].hover = on;
        pointer(on);
    };

    const shake = (e) => {
        e.stopPropagation();
        const spot = stage.current.worldToLocal(e.point.clone());
        burst(petals.far, spot.x + ART.w / 2, ART.h / 2 - spot.y, 34);
    };

    useFrame(({ pointer: mouse }, rawDelta) => {
        const dt = Math.min(rawDelta, 1 / 30);
        const now = (clock.current += dt);
        const motion = calm ? 0.15 : 1;
        const d = door.current, s = shot.current;
        const amp = s.amp * motion;

        // the camera drifts on its own and leans toward the pointer
        const reach = fit.tall ? 18 : 28;
        lean.current.x = THREE.MathUtils.damp(lean.current.x, -(mouse.x * reach + Math.sin(now * 0.23) * 9) * amp, 2.2, dt);
        lean.current.y = THREE.MathUtils.damp(lean.current.y, (mouse.y * 16 + Math.sin(now * 0.31 + 1) * 6) * amp, 2.2, dt);

        const gate = art.gate.uniforms;
        gate.uTime.value = calm ? now * 0.25 : now;
        gate.uLean.value.copy(lean.current);
        gate.uPush.value = s.push;
        gate.uOpen.value = d.light;
        gate.uClear.value = d.clear;
        gate.uFill.value = fit.tall ? 1 : 0;
        gate.uRect.value.set(...fit.rect);
        lamps.current.forEach((lamp, i) => {
            const goal = lamp.on ? (lamp.hover ? 1.7 : 1) : (lamp.hover ? 0.12 : 0);
            lamp.level = THREE.MathUtils.damp(lamp.level, goal, lamp.on ? 6 : 10, dt);
            gate.uLamp.value[i].w = lamp.level;
        });
        [art.left, art.right].forEach(({ uniforms }) => {
            uniforms.uAngle.value = d.angle * LEAF.open;
            uniforms.uTime.value = now;
            uniforms.uHover.value = d.hover;
            uniforms.uFade.value = d.fade;
        });

        // the island rides the air
        stage.current.scale.setScalar(fit.unit * (1 + s.zoom * 0.16));
        stage.current.position.y = fit.y + Math.sin(now * 0.45) * 3 * fit.unit * amp;

        // the pointer stirs the air
        const w = wind.current;
        const wx = ART.w / 2 + (mouse.x * fit.viewW) / 2 / fit.unit;
        const wy = PORTAL_MID - (mouse.y * fit.viewH) / 2 / fit.unit;
        if (w.x > -900 && dt > 0) {
            const limit = (v) => THREE.MathUtils.clamp(v, -900, 900);
            w.vx = THREE.MathUtils.damp(w.vx, limit((wx - w.x) / dt), 9, dt);
            w.vy = THREE.MathUtils.damp(w.vy, limit((wy - w.y) / dt), 9, dt);
        }
        w.x = wx;
        w.y = wy;
        stepPetals(farMesh.current, petals.far, now, dt * motion, w, d.blow);
        stepPetals(nearMesh.current, petals.near, now, dt * motion, w, d.blow);

        // embers circle the lanterns that are still lit
        const lit = LAMPS.slice(0, 10).filter((_, i) => lamps.current[i].on);
        embers.current.forEach((ember, i) => {
            ember.visible = lit.length > 0;
            if (!lit.length) return;
            const [x, y, r] = lit[i % lit.length];
            const a = now * (0.35 + (i % 5) * 0.09) + i * 2.4;
            const goal = at(x + Math.cos(a) * r * 1.3 + Math.sin(a * 2.3) * 9, y + Math.sin(a * 1.4) * r * 0.9 - 8, 6);
            ember.position.x = THREE.MathUtils.damp(ember.position.x, goal[0], 1.6, dt);
            ember.position.y = THREE.MathUtils.damp(ember.position.y, goal[1], 1.6, dt);
            ember.material.opacity = 0.75 * Math.max(0, Math.sin(now * 1.7 + i * 1.7)) * Math.max(0, 1 - d.clear * 2);
        });

        // cranes cross the moon, now and then
        const pass = ((now + 26) % 44) / 30;
        cranes.current.forEach((crane, i) => {
            const [dx, dy] = CRANES[i];
            crane.position.set(...at(1560 - pass * 470 + dx, 150 - pass * 75 + dy + Math.sin(now * 0.8 + i) * 3, 1));
            crane.scale.y = 0.45 + 0.55 * Math.abs(Math.sin(now * 2.6 + i * 0.9));
            crane.material.opacity = pass < 1 ? 0.85 * Math.min(1, Math.sin(pass * Math.PI) * 4) : 0;
        });
    });

    const doorMid = at(PORTAL.x, (LEAF.top + LEAF.bottom) / 2);

    // a hair in front of the doorway plane, so the corridor's rail ends stay hidden behind the painting
    return (
        <group position={[0, 0, position[2] + 0.06]}>
            <group ref={stage} position={[0, fit.y, 0]} scale={fit.unit}>
                <mesh position={[fit.rect[0], fit.rect[1], 0]} material={art.gate} renderOrder={-4} raycast={none}>
                    <planeGeometry args={[fit.rect[2], fit.rect[3]]} />
                </mesh>
                {[art.left, art.right].map((leaf, i) => (
                    <mesh key={i} material={leaf} renderOrder={-3} raycast={none} frustumCulled={false}>
                        <planeGeometry args={[1, 1]} />
                    </mesh>
                ))}
                {CRANES.map(([, , size], i) => (
                    <mesh key={i} ref={(n) => { if (n) cranes.current[i] = n; }} raycast={none} renderOrder={-2}>
                        <planeGeometry args={[size, size]} />
                        <meshBasicMaterial map={art.crane} opacity={0} {...flat} />
                    </mesh>
                ))}

                <HitArea position={[doorMid[0], doorMid[1], 3]} onClick={enter} onPointerOver={hoverDoor(true)} onPointerOut={hoverDoor(false)}>
                    <planeGeometry args={[LEAF.hinge * 2, LEAF.bottom - LEAF.top]} />
                </HitArea>
                {LAMPS.map(([x, y, r], i) => (
                    <HitArea
                        key={i} position={at(x, y, 5)} onClick={toggleLamp(i)}
                        onPointerOver={hoverLamp(i, true)} onPointerOut={hoverLamp(i, false)}
                    >
                        <circleGeometry args={[r * 1.1, 16]} />
                    </HitArea>
                ))}
                {TREES.map(([x, y, rx, ry], i) => (
                    <HitArea key={i} position={at(x, y, 2)} scale={[rx, ry, 1]} onClick={shake}>
                        <circleGeometry args={[1, 24]} />
                    </HitArea>
                ))}

                {Array.from({ length: EMBERS }, (_, i) => (
                    <mesh key={i} ref={(n) => { if (n) embers.current[i] = n; }} position={at(888, 560, 6)} raycast={none}>
                        <planeGeometry args={[6 + (i % 3) * 2, 6 + (i % 3) * 2]} />
                        <meshBasicMaterial map={art.ember} opacity={0} blending={THREE.AdditiveBlending} {...flat} />
                    </mesh>
                ))}

                <instancedMesh ref={farMesh} args={[petalShape, undefined, FAR_PETALS]} raycast={none} renderOrder={6} frustumCulled={false}>
                    <meshBasicMaterial map={art.petal} side={THREE.DoubleSide} {...flat} />
                </instancedMesh>
                <instancedMesh ref={nearMesh} args={[petalShape, undefined, NEAR_PETALS]} raycast={none} renderOrder={7} frustumCulled={false}>
                    <meshBasicMaterial map={art.nearPetal} side={THREE.DoubleSide} opacity={0.8} {...flat} />
                </instancedMesh>
            </group>
        </group>
    );
};

export default MoonGate;
