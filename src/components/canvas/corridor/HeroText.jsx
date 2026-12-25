import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const FONT = 'Georgia, "Times New Roman", serif';

/** Paints a word as gilded lettering with a lacquer outline. */
const paintLabel = (text, { size, letterSpacing = 0, weight = 700 }) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = `${weight} ${size}px ${FONT}`;
    ctx.font = font;
    const pad = size * 0.3;
    canvas.width = Math.ceil(ctx.measureText(text).width + letterSpacing * text.length + pad * 2);
    canvas.height = Math.ceil(size * 1.5);
    ctx.font = font;
    ctx.letterSpacing = `${letterSpacing}px`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const x = canvas.width / 2;
    const y = canvas.height / 2;

    ctx.shadowColor = 'rgba(40, 12, 4, 0.75)';
    ctx.shadowBlur = size * 0.16;
    ctx.shadowOffsetY = size * 0.07;
    ctx.strokeStyle = '#3d160a';
    ctx.lineWidth = size * 0.15;
    ctx.strokeText(text, x, y);
    ctx.shadowColor = 'transparent';

    const fill = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    fill.addColorStop(0, '#fffdf4');
    fill.addColorStop(0.55, '#ffe7b8');
    fill.addColorStop(1, '#f2ab62');
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return { texture, aspect: canvas.width / canvas.height };
};

const NAME = 'VISHVAJEET TIWARI';
const LETTER_STEP = 0.235;
const TAGLINE = ['Developer', 'AI Engineer', 'ServiceNow AI Engineer'];
const TAGLINE_HEIGHT = 0.17;
const TAGLINE_STEP = 1.36;
const NAME_Y = 0.06;       // across the chest of the character, just below the face
const TAGLINE_Y = -0.20;

/** Name and roles floating in front of the character's chest; the letters part as the visitor walks through. */
const HeroText = ({ position = [0, 0, 0] }) => {
    const groupRef = useRef();
    const letterRefs = useRef([]);
    const taglineRefs = useRef([]);
    const split = useRef(0);
    const worldPos = useRef(new THREE.Vector3());
    const camera = useThree((s) => s.camera);
    const aspect = useThree((s) => s.size.width / s.size.height);
    const scale = Math.min(1, Math.max(0.42, aspect / 1.6));

    const letters = useMemo(() => NAME.split('').map((char, i) => ({
        char,
        x: (i - (NAME.length - 1) / 2) * LETTER_STEP,
        label: char === ' ' ? null : paintLabel(char, { size: 150 }),
    })), []);
    // the middle role stands right under the face, the others at equal distance on both sides
    const taglines = useMemo(() => TAGLINE.map((text, i) => ({
        text,
        x: (i - (TAGLINE.length - 1) / 2) * TAGLINE_STEP,
        label: paintLabel(text, { size: 72, letterSpacing: 3 }),
    })), []);
    useEffect(() => () => [...letters, ...taglines].forEach((item) => item.label?.texture.dispose()), [letters, taglines]);

    useFrame(({ clock }, delta) => {
        if (!groupRef.current) return;
        const t = clock.elapsedTime;
        groupRef.current.getWorldPosition(worldPos.current);
        const distance = camera.position.z - worldPos.current.z;
        const near = distance > -2 && distance < 2.8;
        const amount = near ? (distance > 0 ? (2.8 - distance) / 2.8 : (distance + 2) / 2) : 0;
        split.current = THREE.MathUtils.lerp(split.current, 0.9 * amount * (2 - amount), 1 - Math.exp(-Math.min(delta, 0.05) * 5));
        // the text hangs at eye level: it dissolves just before the camera flies through it
        const opacity = THREE.MathUtils.smoothstep(distance, 0.45, 1.5);

        letterRefs.current.forEach((mesh, i) => {
            if (!mesh) return;
            const { x } = letters[i];
            mesh.position.x = x + x * 1.5 * split.current;
            mesh.material.opacity = opacity;
            mesh.position.y = NAME_Y + Math.sin(t * 1.3 - i * 0.45) * 0.022;
            mesh.rotation.z = Math.sin(t * 0.9 - i * 0.6) * 0.035 * (1 + split.current);
        });
        taglineRefs.current.forEach((mesh, i) => {
            if (!mesh) return;
            mesh.position.x = taglines[i].x * (1 + split.current);
            mesh.material.opacity = opacity;
            mesh.position.y = TAGLINE_Y + Math.sin(t * 0.8 + i) * 0.012;
        });
    });

    return (
        <group ref={groupRef} position={position} scale={[scale, 1, 1]}>
            {letters.map((letter, i) => letter.label && (
                <mesh key={i} ref={(el) => (letterRefs.current[i] = el)} position={[letter.x, NAME_Y, 0]} renderOrder={3}>
                    <planeGeometry args={[0.42 * letter.label.aspect, 0.42]} />
                    <meshBasicMaterial map={letter.label.texture} transparent depthWrite={false} toneMapped={false} />
                </mesh>
            ))}
            {taglines.map((item, i) => (
                <mesh key={item.text} ref={(el) => (taglineRefs.current[i] = el)} position={[item.x, TAGLINE_Y, 0]} renderOrder={3}>
                    <planeGeometry args={[TAGLINE_HEIGHT * item.label.aspect, TAGLINE_HEIGHT]} />
                    <meshBasicMaterial map={item.label.texture} transparent depthWrite={false} toneMapped={false} />
                </mesh>
            ))}
        </group>
    );
};

export default HeroText;
