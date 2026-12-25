import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { meow } from '../cat/catSounds';

// where her eyes sit on the 552 x 563 silhouette
const SHEET = { w: 552, h: 563 };
const EYES = [{ x: 232, y: 151 }, { x: 314, y: 149 }];
const MOTES = 12;

const paint = (w, h, draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
};

const soft = (stops) => (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    stops.forEach(([at, color]) => r.addColorStop(at, color));
    g.fillStyle = r;
    g.fillRect(0, 0, w, w);
};

const eye = (g) => {
    const iris = g.createRadialGradient(64, 72, 4, 64, 64, 50);
    iris.addColorStop(0, '#fff3b0');
    iris.addColorStop(0.45, '#ffbe2e');
    iris.addColorStop(1, '#a84a08');
    g.fillStyle = iris;
    g.beginPath(); g.moveTo(10, 66); g.quadraticCurveTo(64, 6, 118, 58); g.quadraticCurveTo(68, 122, 10, 66); g.fill();
    g.fillStyle = '#120806';
    g.beginPath(); g.ellipse(64, 63, 9, 30, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath(); g.arc(78, 46, 7, 0, 7); g.fill();
};

const flat = { transparent: true, depthWrite: false, toneMapped: false, fog: false };

/**
 * A cat made of shadow, sitting by the door. Her amber eyes follow the pointer,
 * she breathes and blinks slowly, and petting her wakes a swirl of spirit light.
 */
const SpiritCat = ({ map, height, doorOpen }) => {
    const body = useRef(), eyes = useRef([]), glows = useRef([]), motes = useRef([]);
    const state = useRef({ clock: 0, blinkAt: 3, awake: 0, hover: false, gaze: new THREE.Vector2() });
    const width = (height * SHEET.w) / SHEET.h;
    const spots = EYES.map(({ x, y }) => [(x / SHEET.w - 0.5) * width, (1 - y / SHEET.h) * height]);

    const art = useMemo(() => ({
        eye: paint(128, 128, eye),
        glow: paint(128, 128, soft([[0, 'rgba(255,180,50,.9)'], [0.35, 'rgba(255,140,20,.3)'], [1, 'rgba(255,120,0,0)']])),
        mote: paint(64, 64, soft([[0, 'rgba(225,245,255,1)'], [0.3, 'rgba(120,200,255,.6)'], [1, 'rgba(80,140,255,0)']])),
        shade: paint(128, 128, soft([[0, 'rgba(0,0,8,.7)'], [1, 'rgba(0,0,8,0)']])),
    }), []);
    useEffect(() => () => Object.values(art).forEach((t) => t.dispose()), [art]);

    useFrame(({ pointer }, rawDelta) => {
        const s = state.current;
        const dt = Math.min(rawDelta, 1 / 20);
        const now = (s.clock += dt);
        s.awake = Math.max(0, s.awake - dt * 0.45);

        // she sits left of centre, so measure the pointer from there
        s.gaze.x = THREE.MathUtils.damp(s.gaze.x, THREE.MathUtils.clamp((pointer.x + 0.25) * 1.6, -1, 1), 6, dt);
        s.gaze.y = THREE.MathUtils.damp(s.gaze.y, THREE.MathUtils.clamp((pointer.y + 0.4) * 1.4, -1, 1), 6, dt);
        if (now > s.blinkAt + 0.28) s.blinkAt = now + 2.5 + Math.random() * 4;
        const open = now > s.blinkAt ? Math.abs((now - s.blinkAt - 0.14) / 0.14) : 1;
        const bright = s.hover || s.awake > 0 ? 1 : 0.7;

        eyes.current.forEach((node, i) => {
            node.position.set(spots[i][0] + s.gaze.x * 2, spots[i][1] + s.gaze.y * 1.4, 0.2);
            node.scale.set(1, Math.max(0.05, Math.min(1, open)), 1);
        });
        glows.current.forEach((node) => {
            node.material.opacity = bright * Math.min(1, open) * (0.8 + Math.sin(now * 2.2) * 0.1);
        });
        body.current.scale.set(1, 1 + Math.sin(now * 1.7) * 0.011, 1);

        motes.current.forEach((mote, i) => {
            const turn = now * 1.8 + (i / MOTES) * Math.PI * 2;
            const rise = ((1 - s.awake) * 1.4 + i / MOTES) % 1;
            mote.position.set(Math.cos(turn) * width * 0.55, rise * height * 1.15, Math.sin(turn) > 0 ? 1 : -1);
            mote.scale.setScalar(26 + Math.sin(turn * 3) * 10);
            mote.material.opacity = Math.min(1, s.awake * 2) * Math.sin(rise * Math.PI);
        });
    });

    const pet = (e) => {
        e.stopPropagation();
        if (doorOpen) return;
        state.current.awake = 1;
        meow();
    };
    const hover = (on) => (e) => {
        e.stopPropagation();
        state.current.hover = on;
        document.body.style.cursor = on ? 'pointer' : 'auto';
    };

    return (
        <group>
            <mesh position={[0, 5, -0.5]} scale={[width * 1.25, height * 0.2, 1]} raycast={() => null}>
                <planeGeometry />
                <meshBasicMaterial map={art.shade} {...flat} />
            </mesh>

            {/* breathes from the floor up */}
            <group ref={body}>
                <mesh position={[0, height / 2, 0]} onClick={pet} onPointerOver={hover(true)} onPointerOut={hover(false)}>
                    <planeGeometry args={[width, height]} />
                    <meshBasicMaterial map={map} {...flat} />
                </mesh>
                {spots.map((_, i) => (
                    <group key={i} ref={(n) => { eyes.current[i] = n; }}>
                        <mesh raycast={() => null} scale={[17, 14, 1]}>
                            <planeGeometry />
                            <meshBasicMaterial map={art.eye} {...flat} />
                        </mesh>
                        <mesh ref={(n) => { glows.current[i] = n; }} position={[0, 0, 0.1]} scale={46} raycast={() => null}>
                            <planeGeometry />
                            <meshBasicMaterial map={art.glow} {...flat} blending={THREE.AdditiveBlending} />
                        </mesh>
                    </group>
                ))}
            </group>

            {Array.from({ length: MOTES }, (_, i) => (
                <sprite key={i} ref={(n) => { motes.current[i] = n; }} raycast={() => null}>
                    <spriteMaterial map={art.mote} {...flat} opacity={0} blending={THREE.AdditiveBlending} />
                </sprite>
            ))}
        </group>
    );
};

export default SpiritCat;
