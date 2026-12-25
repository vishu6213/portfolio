import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createPendulum } from './pendulum';
import { THREAD_SEEN } from './sakuraTheme';

const WORDS = {
    'THE GALLERY': ['Gallery', 'my projects'],
    'THE STUDIO': ['Animation', 'motion experience'],
    'THE ABOUT': ['About', 'who I am'],
    "LET'S CONNECT": ['Contact', "let's connect"],
};
const W = 1024;
const H = 400;

const paintSign = ([title, subtitle]) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const board = ctx.createLinearGradient(0, 0, 0, H);
    board.addColorStop(0, '#5a2c18');
    board.addColorStop(0.5, '#43200f');
    board.addColorStop(1, '#2f150a');
    ctx.fillStyle = board;
    ctx.beginPath();
    ctx.roundRect(6, 6, W - 12, H - 12, 26);
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 46; i++) { // wood grain
        const y = (i / 46) * H;
        ctx.strokeStyle = i % 3 ? 'rgba(24, 8, 3, 0.35)' : 'rgba(190, 110, 60, 0.18)';
        ctx.lineWidth = 1 + (i % 4);
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= W; x += 64) ctx.lineTo(x, y + Math.sin(x * 0.006 + i * 1.7) * 7);
        ctx.stroke();
    }
    ctx.restore();
    const gold = ctx.createLinearGradient(0, 0, W, H);
    gold.addColorStop(0, '#ffe9ad');
    gold.addColorStop(0.45, '#e2a544');
    gold.addColorStop(0.55, '#fff0bf');
    gold.addColorStop(1, '#c98a30');
    ctx.strokeStyle = gold;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.roundRect(24, 24, W - 48, H - 48, 16);
    ctx.stroke();
    // sakura in two corners
    const flower = (x, y, r) => {
        for (let k = 0; k < 5; k++) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate((k / 5) * Math.PI * 2);
            ctx.fillStyle = '#ffc4d2';
            ctx.strokeStyle = '#b8485f';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.bezierCurveTo(-r * 0.7, -r * 0.4, -r * 0.45, -r * 1.1, 0, -r * 0.85);
            ctx.bezierCurveTo(r * 0.45, -r * 1.1, r * 0.7, -r * 0.4, 0, 0);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
        ctx.fillStyle = '#ffd86b';
        ctx.beginPath();
        ctx.arc(x, y, r * 0.16, 0, 7);
        ctx.fill();
    };
    flower(74, H - 78, 50); flower(136, H - 48, 28);
    flower(W - 74, 78, 50); flower(W - 138, 50, 28);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowOffsetY = 6;
    ctx.shadowBlur = 8;
    ctx.fillStyle = gold;
    ctx.font = '700 150px Georgia, "Times New Roman", serif';
    ctx.fillText(title, W / 2, H * 0.42, W - 220);
    ctx.fillStyle = '#ffdcb0';
    ctx.font = 'italic 54px Georgia, "Times New Roman", serif';
    ctx.letterSpacing = '6px';
    ctx.fillText(subtitle, W / 2, H * 0.76, W - 300);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
};

const place = new THREE.Vector3();

/** Lacquered name board hanging above a door; it swings a little, more while the door is hovered. */
const DoorSign = ({ label, active = false, position }) => {
    const ref = useRef();
    const cords = useRef();
    const pendulum = useMemo(() => createPendulum(18, 0.9), []);
    const texture = useMemo(() => paintSign(WORDS[label] ?? [label, '']), [label]);
    useEffect(() => () => texture.dispose(), [texture]);

    // the door swinging below sets the board rocking
    useEffect(() => {
        pendulum.push(active ? -0.35 : 0.2, active ? 0.42 : -0.25);
    }, [active, pendulum]);

    useFrame(({ clock, camera }, delta) => {
        if (!ref.current) return;
        ref.current.getWorldPosition(place);
        cords.current.visible = Math.abs(camera.position.z - place.z) < THREAD_SEEN;
        const t = clock.elapsedTime + label.length;
        pendulum.step(delta, Math.sin(t * 0.7) * 0.35, Math.sin(t * 1.1) * 0.22);
        ref.current.rotation.x = pendulum.state.x;
        ref.current.rotation.z = pendulum.state.z;
    });

    return (
        <group ref={ref} position={[position[0], position[1] + 0.42, position[2]]}>
            <group ref={cords}>{[-0.42, 0.42].map((x) => (
                <mesh key={x} position={[x, -0.1, 0]}>
                    <boxGeometry args={[0.018, 0.24, 0.018]} />
                    <meshBasicMaterial color="#b98438" toneMapped={false} />
                </mesh>
            ))}</group>
            <mesh position={[0, -0.44, -0.022]}>
                <boxGeometry args={[1.2, 0.46, 0.04]} />
                <meshBasicMaterial color="#2a1208" toneMapped={false} />
            </mesh>
            <mesh position={[0, -0.44, 0]}>
                <planeGeometry args={[1.22, 0.476]} />
                <meshBasicMaterial map={texture} transparent toneMapped={false} />
            </mesh>
        </group>
    );
};

export default DoorSign;
