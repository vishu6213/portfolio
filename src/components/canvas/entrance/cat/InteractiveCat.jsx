import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CatBrain } from './CatBrain';
import { drawCat, SHEET, GROUND, HEAD } from './sketchCat';
import { TEXT, drawGreeting, isSpeaking, loadGreetingFont, WELCOME } from './greeting';
import { meow, startPurr, stopPurr } from './catSounds';

const SPOT = { x: -1.35, z: 0.95 }; // left of the door
const SIZE = 1.05;                 // world size of the whole sheet
const PIXELS = 768;
const HEARTS = 8;
const TEXT_W = 1, TEXT_H = TEXT_W * TEXT.h / TEXT.w, TEXT_PIXELS = 512;

const makeCanvas = (size, draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw?.(c.getContext('2d'), size);
    return c;
};
const drawShadow = (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(12,9,14,.62)'); r.addColorStop(0.45, 'rgba(12,9,14,.4)'); r.addColorStop(1, 'rgba(12,9,14,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
};
const drawHeart = (g, s) => {
    g.translate(s / 2, s * 0.54); g.scale(s / 36, s / 36);
    g.beginPath(); g.moveTo(0, 12); g.bezierCurveTo(-20, -2, -11, -16, 0, -6); g.bezierCurveTo(11, -16, 20, -2, 0, 12);
    g.fillStyle = '#ef7d8e'; g.strokeStyle = '#1a1620'; g.lineWidth = 2; g.lineJoin = 'round'; g.fill(); g.stroke();
};

/** Which part of the drawing is under this point of the sheet. */
const partAt = (x, y, tail) => {
    if (Math.hypot((x - HEAD.x) / 290, (y - HEAD.y + 20) / 260) < 1) return 'head';
    if (Math.hypot((x - HEAD.x) / 180, (y - 820) / 140) < 1) return 'body';
    return tail.some((p) => Math.hypot(p.x - x, p.y - y) < 55) ? 'tail' : null;
};

/**
 * The sketched cat sitting left of the front door. Her face and eyes follow the
 * pointer and she greets visitors once `welcome` turns true; a click on the head pets her, elsewhere she waves, bats or meows.
 */
const InteractiveCat = ({ floorY, doorOpen, welcome, spot }) => {
    const hearts = useRef([]), queue = useRef(0), group = useRef(), touch = useRef(null);
    const text = useRef(), talk = useRef(null); // talk: { i, age } while she is greeting
    const camera = useThree((s) => s.camera), size = useThree((s) => s.size);

    const brain = useMemo(() => {
        const b = new CatBrain({
            onEvent: (e) => {
                if (e === 'heart') queue.current++;
                else if (e === 'purr') startPurr();
                else if (e === 'purr-end') stopPurr();
                else if (e === 'meow') meow();
            },
        });
        b.calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        return b;
    }, []);

    const art = useMemo(() => {
        const canvas = makeCanvas(PIXELS), sheet = new THREE.CanvasTexture(canvas);
        sheet.premultiplyAlpha = true; sheet.anisotropy = 4;
        const [shadow, heart] = [makeCanvas(128, drawShadow), makeCanvas(96, drawHeart)].map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; });
        // Shows the drawing's own colours, untouched by lights or tone mapping
        const material = new THREE.ShaderMaterial({
            uniforms: { map: { value: sheet } },
            vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
            fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main(){gl_FragColor=texture2D(map,vUv,-.5);if(gl_FragColor.a<.004)discard;}',
            transparent: true, depthWrite: false,
            blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        });
        const textCanvas = makeCanvas(TEXT_PIXELS), text = new THREE.CanvasTexture(textCanvas);
        text.premultiplyAlpha = true; text.anisotropy = 4;
        const textMaterial = material.clone();
        textMaterial.uniforms.map.value = text;
        return { text, textPen: textCanvas.getContext('2d'), textMaterial, pen: canvas.getContext('2d'), sheet, shadow, heart, material };
    }, []);

    useEffect(() => () => { stopPurr(); document.body.style.cursor = 'auto'; }, []);
    useEffect(() => () => { art.sheet.dispose(); art.shadow.dispose(); art.heart.dispose(); art.material.dispose(); art.text.dispose(); art.textMaterial.dispose(); }, [art]);

    // Narrow screens show less wall, so she sits closer to the door
    const { x, textX } = useMemo(() => {
        const aspect = size.width / size.height, fov = aspect < 1 ? 60 + (1 - aspect) * 45 : 60;
        const half = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (28 - 22 - SPOT.z) * aspect;
        if (spot) return { x: spot.x, textX: 0 };
        const x = Math.max(SPOT.x, -Math.max(0.35, half - 0.5));
        return { x, textX: Math.max(-0.02, -half + 0.05 + TEXT_W / 2 - x) }; // kept on screen

    }, [size, spot]);

    // Greet once the loading screen is gone
    useEffect(() => {
        if (!welcome) return undefined;
        let cancelled = false;
        const timer = setTimeout(async () => {
            await Promise.race([loadGreetingFont(), new Promise((r) => setTimeout(r, 1500))]);
            if (!cancelled) talk.current = { i: -1, age: 0 };
        }, 700);
        return () => { cancelled = true; clearTimeout(timer); talk.current = null; brain.talking = false; };
    }, [welcome, brain]);

    const face = useMemo(() => new THREE.Vector3(), []);
    useFrame((state, dt) => {
        // Pointer relative to her face, in screen space
        face.set(0, (GROUND - HEAD.y) / SHEET * SIZE, 0);
        group.current.localToWorld(face).project(camera);
        brain.lookAt((state.pointer.x - face.x) * 1.15, (state.pointer.y - face.y) * 1.3);
        const say = talk.current;
        if (say) {
            say.age += Math.min(dt, 0.1);
            if (say.i < 0 || say.age >= WELCOME[say.i].life) {
                say.i++; say.age = 0;
                if (say.i < WELCOME.length && !brain.calm && !(brain.petting > 0)) brain.play(WELCOME[say.i].act);
            }
            const line = WELCOME[say.i];
            if (!line || doorOpen) talk.current = null;
            else {
                drawGreeting(art.textPen, TEXT_PIXELS, line, say.age, brain.calm);
                art.text.needsUpdate = true;
            }
            brain.talking = !!talk.current && isSpeaking(line, say.age);
        }
        text.current.visible = !!talk.current;
        brain.update(dt);
        drawCat(art.pen, brain.pose, PIXELS);
        art.sheet.needsUpdate = true;

        for (const h of hearts.current) {
            if (!h) continue;
            const u = h.userData;
            if (!(u.life > 0) && queue.current > 0) {
                queue.current--;
                h.position.set((Math.random() - 0.5) * 0.3, 0.86, 0.05);
                u.life = 1; u.drift = Math.random() * 6; u.size = 0.085 + Math.random() * 0.05;
            }
            if (u.life > 0) {
                u.life -= dt * 0.65;
                h.position.y += dt * 0.34; h.position.x += Math.sin(u.life * 8 + u.drift) * dt * 0.12;
                h.scale.setScalar(u.size * Math.min(1, (1 - u.life) * 7));
                h.material.opacity = Math.min(1, Math.max(0, u.life) * 2.2);
            }
            h.visible = u.life > 0;
        }
    });

    const hit = (e) => { const px = e.uv.x * SHEET, py = (1 - e.uv.y) * SHEET; return { px, py, part: partAt(px, py, brain.pose.tail) }; };
    const leave = () => { if (touch.current) { touch.current = null; document.body.style.cursor = 'auto'; } };

    return (
        <group ref={group} position={[x, floorY + 0.03, spot?.z ?? SPOT.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, -0.02]} renderOrder={2} raycast={() => null}>
                <planeGeometry args={[0.66, 0.28]} />
                <meshBasicMaterial map={art.shadow} transparent depthWrite={false} toneMapped={false} />
            </mesh>

            <mesh
                position={[(0.5 - HEAD.x / SHEET) * SIZE, (GROUND / SHEET - 0.5) * SIZE, 0]}
                renderOrder={4}
                material={art.material}
                onClick={(e) => { const { part } = hit(e); if (part) { e.stopPropagation(); if (!doorOpen) brain.click(part); } }}
                onPointerMove={(e) => {
                    const { px, py, part } = hit(e), last = touch.current, now = performance.now();
                    if (!part || doorOpen) { leave(); return; }
                    e.stopPropagation();
                    if (last) { const s = Math.max(0.008, (now - last.now) / 1000); brain.stroke(part, (px - last.px) / s, (py - last.py) / s); }
                    else document.body.style.cursor = 'pointer';
                    touch.current = { px, py, now };
                }}
                onPointerOut={leave}
            >
                <planeGeometry args={[SIZE, SIZE]} />
            </mesh>

            {/* The sheet is square; only its top TEXT.h / TEXT.w is drawn on */}
            <mesh ref={text} visible={false} position={[textX, 0.8 + TEXT_H - TEXT_W / 2, 0.04]} renderOrder={6} material={art.textMaterial} raycast={() => null}>
                <planeGeometry args={[TEXT_W, TEXT_W]} />
            </mesh>

            {Array.from({ length: HEARTS }, (_, i) => (
                <sprite key={i} ref={(h) => { hearts.current[i] = h; }} visible={false} renderOrder={7} raycast={() => null}>
                    <spriteMaterial map={art.heart} transparent depthWrite={false} toneMapped={false} />
                </sprite>
            ))}
        </group>
    );
};

export default InteractiveCat;
