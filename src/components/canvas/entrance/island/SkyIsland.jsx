import { useRef, useState, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import gsap from 'gsap';
import { playBackgroundMusic } from '../../../../utils/audioManager';
import { useAchievements } from '../../../../context/AchievementsContext';
import { useAudio } from '../../../../context/AudioManager';
import SpiritCat from './SpiritCat';
import { createBulb, toggleBulb, updateBulb, createMoth, updateMoth } from '../lamp/lampLogic';
import { playSwitchSound } from '../lamp/switchSound';
import {
    ART, DOOR, ROCKS, SKY, ISLAND_TEXTURES, at,
    createSkyMaterial, createPlateMaterial, createDoorMaterial, createSprites,
} from './islandArt';

Object.values(ISLAND_TEXTURES).forEach((url) => useTexture.preload(url));

const CAMERA = { y: 0.2, z: 28 };
const LANTERNS = [{ x: 302, y: 189 }, { x: 457, y: 201 }];
const HUB = { x: 1436, y: 291 };
const TOGGLE = { x: 1092, y: 548 };
const CAT = { x: 582, y: 722, height: 178 };
// warm light pooling on the ground: under the lamp and at the threshold
const POOLS = [{ x: 385, y: 665, w: 420, h: 130, lamp: true }, { x: 835, y: 700, w: 420, h: 100 }];
// cloud banks drifting past: behind the island and in front of its roots. speed in px/s
const BANKS = [
    { y: 650, w: 760, speed: 8, at: 0.1, front: false, opacity: 0.55 },
    { y: 705, w: 900, speed: 13, at: 0.62, front: false, opacity: 0.6 },
    { y: 990, w: 1050, speed: 30, at: 0.05, front: true, opacity: 0.8 },
    { y: 1025, w: 1250, speed: 42, at: 0.42, front: true, opacity: 0.9 },
    { y: 980, w: 900, speed: 24, at: 0.76, front: true, opacity: 0.75 },
];
const BIRDS = [[0, 0, 30], [46, -22, 24], [52, 26, 22], [100, -40, 19], [112, 44, 20], [160, -4, 16]];

/** Scale and place of the island: zoomed out so it hangs in open sky. */
const useFrameFit = (doorZ) => {
    const size = useThree((s) => s.size);
    return useMemo(() => {
        const aspect = size.width / size.height;
        const fov = aspect < 1 ? 60 + (1 - aspect) * 45 : 60;
        const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (CAMERA.z - doorZ);
        const viewW = viewH * aspect;
        const tall = aspect < 1.2;
        // narrow screens keep lamp-to-telescope in view
        const unit = tall
            ? viewW / THREE.MathUtils.clamp(ART.h * aspect * 1.25, 1180, ART.w)
            : Math.min((viewW * 0.9) / ART.w, (viewH * 0.91) / ART.h);
        const x = tall ? (ART.w / 2 - 740) * unit : 0;
        const y = tall ? CAMERA.y : CAMERA.y - viewH * 0.015;

        // the sky fills the screen and a little more, in painting pixels
        const rect = [-x / unit, (CAMERA.y - y) / unit, (viewW * 1.12) / unit, (viewH * 1.12) / unit];
        const top = ART.h / 2 - rect[1] - rect[3] / 2;
        const spanH = rect[3];
        // sky px per painting px, and the painting row that sits on the sky's horizon
        const scale = Math.min(0.86, (SKY.h - 4) / spanH);
        const horizon = THREE.MathUtils.clamp(500, top + spanH - (SKY.h - SKY.horizon) / scale, top + SKY.horizon / scale);
        return { unit, x, y, viewW, viewH, tall, rect, map: [scale, ART.w / 2, horizon] };
    }, [size, doorZ]);
};

const Sprite = ({ map, size, position, opacity = 1, additive = false, ...rest }) => (
    <mesh position={position} {...rest}>
        <planeGeometry args={Array.isArray(size) ? size : [size, size]} />
        <meshBasicMaterial
            map={map} transparent opacity={opacity} depthWrite={false} toneMapped={false} fog={false}
            blending={additive ? THREE.AdditiveBlending : THREE.NormalBlending}
        />
    </mesh>
);

const Moth = ({ refs, glow }) => (
    <group ref={(node) => { refs.group = node; }} visible={false}>
        {[-1, 1].map((side) => (
            <group key={side} ref={(node) => { refs[side] = node; }}>
                <mesh position={[side * 3.4, 0.6, 0]} rotation={[0, 0, side * 0.5]} scale={[3.8, 1.9, 1]}>
                    <circleGeometry args={[1, 10]} />
                    <meshBasicMaterial color="#ffe6b0" transparent opacity={0.6} side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
                </mesh>
            </group>
        ))}
        <Sprite map={glow} size={17} position={[0, 0, 0.1]} additive raycast={() => null} />
    </group>
);

const pointer = (on) => { document.body.style.cursor = on ? 'pointer' : 'auto'; };

/**
 * SkyIsland - the entrance: a floating island above the clouds with a windmill,
 * a clickable lamp, a dusk/night switch, a shadow cat and the front doors.
 */
const SkyIsland = ({ position = [0, 0, 22], onComplete, welcome }) => {
    const camera = useThree((s) => s.camera);
    const { unlockAchievement } = useAchievements();
    const { isMuted, globalVolume } = useAudio();
    const fit = useFrameFit(position[2]);

    const tex = useTexture(ISLAND_TEXTURES);
    const art = useMemo(() => {
        const maps = Object.fromEntries(Object.entries(tex).map(([name, source]) => {
            const map = source.clone();
            map.colorSpace = THREE.SRGBColorSpace;
            map.anisotropy = 8;
            if (name.startsWith('sky')) map.wrapS = THREE.MirroredRepeatWrapping;
            map.needsUpdate = true;
            return [name, map];
        }));
        const day = maps['island-day'], night = maps['island-night'];
        return {
            maps,
            sprites: createSprites(),
            sky: createSkyMaterial(maps['sky-day'], maps['sky-night']),
            plate: createPlateMaterial(day, night),
            left: createDoorMaterial(day, night, DOOR.left, DOOR.split),
            right: createDoorMaterial(day, night, DOOR.split, DOOR.right),
        };
    }, [tex]);

    useEffect(() => () => {
        [art.sky, art.plate, art.left, art.right, ...Object.values(art.maps), ...Object.values(art.sprites)]
            .forEach((item) => item.dispose());
        document.body.style.cursor = 'auto';
    }, [art]);

    const calm = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, []);
    const [isNight, setIsNight] = useState(true);
    const [isOpen, setIsOpen] = useState(false);

    const sky = useRef({ night: 1 });
    const lean = useRef({ x: 0 });
    const float = useRef({ amp: 1 });
    const clock = useRef(0);
    const bulbs = useRef([createBulb(), createBulb()]);
    const moths = useRef(Array.from({ length: 9 }, (_, i) => createMoth(i)));
    const mothRefs = useRef(Array.from({ length: 9 }, () => ({})));
    const mill = useRef({ speed: 0.55, boost: 0 });
    const refs = useRef({ banks: [], rocks: [], birds: [], wind: [], petals: [], fireflies: [], stars: [], halos: [] }).current;
    const bladesRef = useRef(), sunRef = useRef(), moonRef = useRef(), shootRef = useRef();
    const toggleRef = useRef(), medalRef = useRef(), medalGlow = useRef();
    const leftDoor = useRef(), rightDoor = useRef(), behind = useRef(), island = useRef();
    const intro = useRef({ zoom: 1 });
    const stage = useRef(), cometRef = useRef(), beams = useRef([]), pools = useRef([]);

    const scatter = useMemo(() => {
        const spread = (i, a, b) => a + (((i * 0.6180339) % 1) * (b - a));
        return {
            wind: Array.from({ length: 6 }, (_, i) => ({ x: spread(i + 2, 0, ART.w), y: 60 + ((i * 163) % 250), w: 300 + ((i * 89) % 240), speed: 210 + ((i * 47) % 160) })),
            petals: Array.from({ length: 22 }, (_, i) => ({ x: spread(i + 3, 0, ART.w), y: (i * 137) % ART.h, speed: 24 + ((i * 7) % 30), size: 9 + (i % 4) * 2 })),
            fireflies: Array.from({ length: 26 }, (_, i) => ({ x: spread(i + 7, 150, 1520), y: 500 + ((i * 71) % 300), phase: i * 1.7 })),
            stars: Array.from({ length: 18 }, (_, i) => ({ x: spread(i + 11, 0, ART.w), y: 20 + ((i * 89) % 300), size: 7 + (i % 3) * 4, phase: i * 2.1 })),
        };
    }, []);

    // the opening shot: the camera eases back to reveal the island
    useEffect(() => {
        if (!welcome) return;
        if (calm) intro.current.zoom = 0;
        else gsap.to(intro.current, { zoom: 0, duration: 4.5, ease: 'power2.inOut' });
    }, [welcome, calm]);

    const openDoors = (e) => {
        e.stopPropagation();
        if (isOpen) return;
        setIsOpen(true);
        pointer(false);
        playBackgroundMusic();
        unlockAchievement('corridor_enter');

        gsap.to(float.current, { amp: 0, duration: 0.4, overwrite: true });   // the island holds still to be entered
        gsap.timeline({ onComplete: () => onComplete?.() })
            .to(leftDoor.current.rotation, { y: -Math.PI * 0.55, duration: 0.9, ease: 'power2.out', overwrite: true }, 0.1)
            .to(rightDoor.current.rotation, { y: Math.PI * 0.55, duration: 0.9, ease: 'power2.out', overwrite: true }, 0.1)
            .to(behind.current.material, { opacity: 0, duration: 0.7 }, 0.25)
            .to(camera.position, { x: 0, y: CAMERA.y, z: 11, duration: 1.8, ease: 'power2.inOut' }, 0.3);
    };

    const peek = (open) => {
        if (isOpen) return;
        pointer(open);
        gsap.to(leftDoor.current.rotation, { y: open ? -0.14 : 0, duration: 0.35, overwrite: true });
        gsap.to(rightDoor.current.rotation, { y: open ? 0.14 : 0, duration: 0.35, overwrite: true });
    };

    const switchSky = (e) => {
        e.stopPropagation();
        if (isOpen) return;
        const next = !isNight;
        setIsNight(next);
        if (!isMuted) playSwitchSound(true, globalVolume);
        gsap.to(sky.current, { night: next ? 1 : 0, duration: calm ? 0.4 : 2.6, ease: 'sine.inOut', overwrite: true });
        if (!calm) gsap.fromTo(medalRef.current.rotation, { y: -Math.PI }, { y: 0, duration: 0.9, ease: 'back.out(1.6)', overwrite: true });
    };

    const toggleLantern = (index) => (e) => {
        e.stopPropagation();
        const bulb = bulbs.current[index];
        toggleBulb(bulb, clock.current);
        if (!isMuted) playSwitchSound(bulb.on, globalVolume);
    };

    useFrame(({ pointer: mouse }, rawDelta) => {
        const dt = Math.min(rawDelta, 1 / 30);
        const now = (clock.current += dt);
        const night = sky.current.night;
        const motion = calm ? 0.25 : 1;

        const levels = bulbs.current.map((bulb) => updateBulb(bulb, now, dt, { calm }));
        // loose things drift against the pointer, nearer ones more, for depth
        lean.current.x = THREE.MathUtils.damp(lean.current.x, calm ? 0 : -mouse.x, 2.5, dt);
        const shift = lean.current.x;

        // the island rides the air
        const amp = float.current.amp * (calm ? 0.15 : 1);
        const bobX = Math.sin(now * 0.31) * 9 * amp;
        const bobY = (Math.sin(now * 0.62) * 11 + Math.sin(now * 1.37) * 2.5) * amp;
        island.current.position.set(bobX, bobY, 1);
        stage.current.scale.setScalar(fit.unit * (1 + intro.current.zoom * 0.14));

        const air = art.sky.uniforms;
        air.uNight.value = night;
        air.uTime.value = calm ? 0 : now;
        air.uShift.value = shift;
        air.uRect.value.set(...fit.rect);
        air.uMap.value.set(...fit.map);
        // a little wider than the doorway: the painting's opaque frame covers the difference
        air.uHole.value.set(DOOR.left - 6 + bobX, DOOR.top - 6 - bobY, DOOR.right + 6 + bobX, DOOR.bottom + 6 - bobY);

        art.plate.uniforms.uTime.value = now;
        art.plate.uniforms.uMotion.value = calm ? 0 : 1;
        art.plate.uniforms.uNight.value = art.left.uniforms.uNight.value = art.right.uniforms.uNight.value = night;
        art.plate.uniforms.uLamp.value.set(levels[0], levels[1]);
        refs.halos.forEach((halo, i) => { if (halo) halo.material.opacity = levels[i] * (0.28 + night * 0.4); });

        sunRef.current.position.set(...at(40, 455 + night * 260, 0.2));
        sunRef.current.material.opacity = (1 - night) * 0.95;
        sunRef.current.scale.setScalar(1 + Math.sin(now * 1.3) * 0.03);
        const [moonX, moonY] = fit.tall ? [1040, -330] : [1225, 135];
        moonRef.current.position.set(...at(moonX - (1 - night) * 120, moonY + (1 - night) * 330, 0.2));
        moonRef.current.material.opacity = night;

        mill.current.boost *= Math.exp(-dt * 0.8);
        bladesRef.current.rotation.z -= dt * (mill.current.speed + mill.current.boost) * motion;
        bladesRef.current.material.color.setRGB(1 - night * 0.6, 1 - night * 0.58, 1 - night * 0.4);

        const comet = ((now + 9) % 34) / 34;
        cometRef.current.position.set(...at((fit.tall ? 560 : 80) + comet * 520, (fit.tall ? -300 : 40) + comet * 150, 0.3));
        cometRef.current.material.opacity = night * Math.min(1, Math.sin(comet * Math.PI) * 1.6);
        beams.current.forEach((beam, i) => {
            beam.material.opacity = night * (0.09 + 0.05 * Math.sin(now * (0.5 + i * 0.23) + i * 2));
        });
        pools.current.forEach((pool, i) => {
            const lit = POOLS[i].lamp ? (levels[0] + levels[1]) / 2 : 1;
            pool.material.opacity = lit * (0.18 + night * 0.24) * (0.94 + Math.sin(now * 7.3 + i) * 0.03 + Math.sin(now * 2.1) * 0.03);
        });


        refs.rocks.forEach((rock, i) => {
            if (!rock) return;
            const [x0, y0, x1, y1] = ROCKS[i >> 1];
            const k = i >> 1;
            rock.position.set(
                ...at((x0 + x1) / 2 + bobX * 0.6 + shift * 6, (y0 + y1) / 2 + Math.sin(now * (0.7 + k * 0.13) + k * 2.1) * 15 * (calm ? 0.2 : 1), 2),
            );
            rock.rotation.z = Math.sin(now * 0.4 + k) * 0.09;
            rock.material.opacity = i % 2 ? night : 1;
        });

        const lamps = LANTERNS.map(({ x, y }) => ({ x: (x - ART.w / 2) / 190, y: (ART.h / 2 - y) / 190, z: 0 }));
        const isOn = bulbs.current.map((bulb) => bulb.on);
        moths.current.forEach((moth, i) => {
            updateMoth(moth, lamps, isOn, now, dt);
            const { group, [-1]: left, [1]: right } = mothRefs.current[i];
            if (!group) return;
            group.visible = moth.spawned && moth.fade > 0;
            group.position.set(moth.x * 190, moth.y * 190, 4);
            group.scale.setScalar(moth.fade);
            const flap = Math.sin(now * 55 + moth.phase * 9) * 1.15;
            left.rotation.y = flap;
            right.rotation.y = -flap;
        });

        refs.banks.forEach((bank, i) => {
            if (!bank) return;
            const b = BANKS[i >> 1];
            const span = fit.rect[2] + b.w;
            const travel = (b.at * span + now * b.speed * motion) % span;
            // right to left, as the island flies on
            const x = ART.w / 2 + fit.rect[0] + span / 2 - travel + shift * (b.front ? 55 : 18);
            bank.position.set(...at(x, b.y + Math.sin(now * 0.5 + i) * 8 + (fit.tall && b.front ? 90 : 0), b.front ? 9 : 0.5));
            bank.material.opacity = b.opacity * (i % 2 ? night : 1);
        });
        refs.birds.forEach((bird, i) => {
            if (!bird) return;
            const [dx, dy] = BIRDS[i];
            const x = 1950 - ((now * 46 * motion + 900) % 2500) + dx;
            bird.position.set(...at(x + shift * 12, 190 + dy + Math.sin(x * 0.006) * 46 + Math.sin(now * 2 + i) * 4, 0.6));
            bird.scale.y = 0.25 + Math.abs(Math.sin(now * 5.5 + i * 1.3)) * 0.75;
            bird.material.opacity = 0.85 * (1 - night);
        });
        refs.wind.forEach((gust, i) => {
            if (!gust) return;
            const w = scatter.wind[i];
            const span = ART.w + 700;
            const travel = (w.x + now * w.speed) % span;
            gust.position.set(...at(ART.w + 350 - travel, w.y + Math.sin(now * 0.8 + i) * 18, 8));
            gust.material.opacity = calm ? 0 : Math.sin((travel / span) * Math.PI) * 0.3 * (1 - night * 0.6);
        });
        refs.petals.forEach((petal, i) => {
            if (!petal) return;
            const p = scatter.petals[i];
            // carried off on the same wind
            const x = ART.w + 60 - ((p.x + now * p.speed * 3.4 * motion) % (ART.w + 120));
            const y = (p.y + now * p.speed * 0.5 * motion + Math.sin(now * 1.6 + i) * 30) % ART.h;
            petal.position.set(...at(x + shift * (16 + p.size * 2), y, 8));
            petal.rotation.z = now * (i % 2 ? 2.4 : -1.9) + i;
            petal.scale.y = 0.3 + Math.abs(Math.sin(now * 3 + i)) * 0.7;
            petal.material.opacity = 0.5 * (1 - night * 0.55);
        });
        refs.fireflies.forEach((fire, i) => {
            if (!fire) return;
            const f = scatter.fireflies[i];
            fire.position.set(...at(f.x + bobX + Math.sin(now * 0.6 + f.phase) * 40, f.y + Math.cos(now * 0.8 + f.phase) * 30, 4));
            fire.material.opacity = (0.3 + night * 0.7) * Math.max(0, Math.sin(now * 1.4 + f.phase));
        });
        refs.stars.forEach((star, i) => {
            if (!star) return;
            const twinkle = Math.abs(Math.sin(now * 1.4 + scatter.stars[i].phase));
            star.material.opacity = night * (0.2 + 0.8 * twinkle);
            star.scale.setScalar(0.6 + twinkle * 0.6);
        });

        const shot = (now % 7) / 1.1;
        shootRef.current.position.set(...at(1500 - shot * 520, 40 + shot * 180, 0.4));
        shootRef.current.material.opacity = shot < 1 ? night * Math.sin(shot * Math.PI) : 0;

        toggleRef.current.position.set(...at(TOGGLE.x, TOGGLE.y + Math.sin(now * 2 * motion) * 4, 5));
        medalGlow.current.material.opacity = 0.35 + Math.sin(now * 2.6 * motion) * 0.15 + night * 0.15;
    });

    const { sprites, maps } = art;
    const leftW = DOOR.split - DOOR.left;
    const rightW = DOOR.right - DOOR.split;
    const doorH = DOOR.bottom - DOOR.top;
    const doorMidY = (DOOR.top + DOOR.bottom) / 2;
    const none = () => null;

    const banks = (front) => BANKS.map((b, i) => b.front === front && ['bank-day', 'bank-night'].map((name, night) => (
        <Sprite
            key={`${i}${name}`} ref={(n) => { refs.banks[i * 2 + night] = n; }} map={maps[name]}
            size={[b.w, (b.w * 340) / 1200]} opacity={0} raycast={none} renderOrder={front ? 8 : -2}
        />
    )));

    // a hair in front of the doorway plane, so the corridor's rail ends stay hidden behind the sky
    return (
        <group position={[0, 0, position[2] + 0.06]}>
            <group ref={stage} position={[fit.x, fit.y, 0]} scale={fit.unit}>
                <mesh position={[fit.rect[0], fit.rect[1], 0]} material={art.sky} renderOrder={-4} raycast={none}>
                    <planeGeometry args={[fit.rect[2], fit.rect[3]]} />
                </mesh>

                {/* far off: sun, moon and its light, comet, stars, birds and the back clouds */}
                <Sprite ref={sunRef} map={sprites.sun} size={230} additive raycast={none} renderOrder={-3} />
                <Sprite ref={moonRef} map={maps.moon} size={200} opacity={0} renderOrder={-3} raycast={none} />
                <Sprite ref={cometRef} map={sprites.comet} size={[560, 140]} rotation={[0, 0, -0.28]} opacity={0} additive raycast={none} renderOrder={-3} />
                {[0.5, 0.78, 1.02].map((tilt, i) => (
                    <group key={tilt} position={at(fit.tall ? 1040 : 1225, fit.tall ? -330 : 135, 0.4)} rotation={[0, 0, -tilt]}>
                        <Sprite ref={(n) => { beams.current[i] = n; }} map={sprites.beam} size={[150 + i * 40, 900]} position={[0, -450, 0]} opacity={0} additive raycast={none} renderOrder={-2} />
                    </group>
                ))}
                <Sprite ref={shootRef} map={sprites.streak} size={[170, 6]} rotation={[0, 0, 0.33]} opacity={0} renderOrder={-3} raycast={none} />
                {scatter.stars.map((s, i) => (
                    <Sprite key={i} ref={(n) => { refs.stars[i] = n; }} map={sprites.star} size={s.size * 2} position={at(s.x, s.y, 0.3)} opacity={0} additive raycast={none} renderOrder={-3} />
                ))}
                {BIRDS.map(([, , w], i) => (
                    <Sprite key={i} ref={(n) => { refs.birds[i] = n; }} map={sprites.bird} size={[w, w / 2]} raycast={none} renderOrder={-2} />
                ))}
                {banks(false)}
                {ROCKS.map(([x0, y0, x1, y1], i) => ['day', 'night'].map((name, night) => (
                    <Sprite
                        key={`${i}${name}`} ref={(n) => { refs.rocks[i * 2 + night] = n; }} map={maps[`rock${i}-${name}`]}
                        size={[x1 - x0, y1 - y0]} raycast={none}
                    />
                )))}

                <group ref={island}>
                    {/* warm light waiting behind the doors */}
                    <Sprite
                        ref={behind} map={sprites.warm} size={[DOOR.right - DOOR.left, doorH]}
                        position={at((DOOR.left + DOOR.right) / 2, doorMidY, -60)} raycast={none}
                    />
                    <mesh material={art.plate} renderOrder={-1} raycast={none}>
                        <planeGeometry args={[ART.w, ART.h]} />
                    </mesh>

                    {POOLS.map((pool, i) => (
                        <Sprite key={pool.x} ref={(n) => { pools.current[i] = n; }} map={sprites.glow} size={[pool.w, pool.h]} position={at(pool.x, pool.y, 0.3)} additive raycast={none} />
                    ))}

                    {/* the two door leaves swing from their hinges */}
                    <group ref={leftDoor} position={at(DOOR.left, doorMidY, 0.1)}>
                        <mesh position={[leftW / 2, 0, 0]} material={art.left}>
                            <planeGeometry args={[leftW, doorH]} />
                        </mesh>
                    </group>
                    <group ref={rightDoor} position={at(DOOR.right, doorMidY, 0.1)}>
                        <mesh position={[-rightW / 2, 0, 0]} material={art.right}>
                            <planeGeometry args={[rightW, doorH]} />
                        </mesh>
                    </group>
                    <mesh
                        position={at((DOOR.left + DOOR.right) / 2, doorMidY, 2)}
                        onClick={openDoors} onPointerOver={() => peek(true)} onPointerOut={() => peek(false)}
                    >
                        <planeGeometry args={[DOOR.right - DOOR.left, doorH]} />
                        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                    </mesh>

                    <Sprite
                        ref={bladesRef} map={maps.blades} size={250} position={at(HUB.x, HUB.y, 0.5)}
                        onClick={(e) => { e.stopPropagation(); mill.current.boost = 6; }}
                        onPointerOver={() => pointer(true)} onPointerOut={() => pointer(false)}
                    />

                    {/* lantern glow and click targets */}
                    {LANTERNS.map((lantern, i) => (
                        <group key={i}>
                            <Sprite ref={(n) => { refs.halos[i] = n; }} map={sprites.glow} size={230} position={at(lantern.x, lantern.y, 1.5)} additive raycast={none} />
                            <mesh
                                position={at(lantern.x, lantern.y, 6)}
                                onClick={toggleLantern(i)}
                                onPointerOver={() => pointer(true)} onPointerOut={() => pointer(false)}
                            >
                                <planeGeometry args={[120, 130]} />
                                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                            </mesh>
                        </group>
                    ))}
                    {mothRefs.current.map((mothRef, i) => <Moth key={i} refs={mothRef} glow={sprites.glow} />)}

                    {/* day / night switch beside the gate: a brass medallion that flips over */}
                    <group ref={toggleRef}>
                        <Sprite ref={medalGlow} map={sprites.glow} size={140} position={[0, 0, -0.1]} additive raycast={none} />
                        <group ref={medalRef}>
                            <Sprite map={isNight ? maps['medal-sun'] : maps['medal-moon']} size={72} raycast={none} />
                        </group>
                        <Sprite map={isNight ? sprites.toDay : sprites.toNight} size={[150, 37]} position={[0, -56, 0.1]} raycast={none} />
                        <mesh
                            position={[0, -12, 0.2]} onClick={switchSky}
                            onPointerOver={(e) => { e.stopPropagation(); pointer(true); toggleRef.current.scale.setScalar(1.12); }}
                            onPointerOut={() => { pointer(false); toggleRef.current.scale.setScalar(1); }}
                        >
                            <planeGeometry args={[115, 140]} />
                            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
                        </mesh>
                    </group>

                    {/* the shadow cat; her eyes follow the pointer */}
                    <group position={at(CAT.x, CAT.y, 8)}>
                        <SpiritCat map={maps['cat-shadow']} height={CAT.height} doorOpen={isOpen} />
                    </group>
                </group>

                {/* close by: fireflies, petals on the wind and the near clouds */}
                {scatter.fireflies.map((_, i) => (
                    <Sprite key={i} ref={(n) => { refs.fireflies[i] = n; }} map={sprites.glow} size={20} opacity={0} additive raycast={none} />
                ))}
                {banks(true)}
                {scatter.wind.map((w, i) => (
                    <Sprite key={i} ref={(n) => { refs.wind[i] = n; }} map={sprites.wind} size={[w.w, w.w / 8]} opacity={0} raycast={none} renderOrder={9} />
                ))}
                {scatter.petals.map((p, i) => (
                    <Sprite key={i} ref={(n) => { refs.petals[i] = n; }} map={sprites.petal} size={p.size * 1.7} raycast={none} renderOrder={9} />
                ))}
            </group>
        </group>
    );
};

export default SkyIsland;
