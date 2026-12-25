import * as THREE from 'three';
import { LOGOS } from './skillLogos';

const skill = (name, logo, colour, ink, x, y, z, size, text = ink) => ({ name, logo, colour, ink, text, home: [x, y, z], size });
// Rows from top to bottom: they rise in this order, so nobody has to pass through a neighbour
export const SKILLS = [
    skill('React', 'react', '#0b7fa8', '#fff', -11.0, 5.9, 0, 1.75), skill('Gen AI', 'genai', '#7b3fe4', '#fff', -6.7, 6.7, -0.8, 1.7), skill('Python', 'python', '#2f6da8', '#ffd84d', -2.3, 6.0, 0.3, 1.85, '#fff'),
    skill('AI', 'ai', '#d63384', '#fff', 2.3, 6.7, -0.5, 1.7), skill('Three.js', 'threejs', '#22262e', '#fff', 6.7, 6.0, 0.2, 1.75), skill('GSAP', 'gsap', '#0f9d3a', '#fff', 11.1, 6.6, -0.6, 1.7),
    skill('LLMs', 'llm', '#e8590c', '#fff', -14.0, 2.15, -0.9, 1.55), skill('JavaScript', 'js', '#f2c80f', '#1b1b1b', -9.3, 2.35, 0.6, 1.6), skill('RAG', 'rag', '#0c8f86', '#fff', -4.7, 2.55, -0.3, 1.55),
    skill('ML', 'ml', '#3b5bdb', '#fff', 0, 2.15, 0.7, 1.6), skill('Deep Learning', 'dl', '#9c36b5', '#fff', 4.7, 2.55, -0.3, 1.6), skill('Next.js', 'next', '#14161b', '#fff', 9.4, 2.25, 0.6, 1.55), skill('Soft Eng', 'se', '#c2255c', '#fff', 14.0, 2.55, -0.8, 1.55),
    skill('HTML', 'html', '#e34f26', '#fff', -12.2, -1.0, 0.2, 1.4), skill('CSS', 'css', '#663399', '#fff', -7.9, -0.9, -0.5, 1.4), skill('SQL', 'sql', '#1c7ed6', '#fff', -3.6, -1.0, 0.4, 1.45),
    skill('Git', 'git', '#f03c2e', '#fff', 3.5, -0.8, -0.3, 1.4), skill('Figma', 'figma', '#f3efe9', '#111', 7.9, -1.1, 0.4, 1.4), skill('Firebase', 'firebase', '#ffa000', '#c62f00', 12.2, -0.9, -0.3, 1.4, '#fff'),
];

export const NAMES = { columns: 2, rows: Math.ceil(SKILLS.length / 2), width: 1024, height: 200 };
/** The bare names, written like the titles in the sky, for what flies up out of a burst balloon. */
export const nameAtlas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = NAMES.columns * NAMES.width;
    canvas.height = NAMES.rows * NAMES.height;
    const ctx = canvas.getContext('2d');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 118px Georgia, "Times New Roman", serif';
    ctx.fillStyle = '#fff';
    SKILLS.forEach(({ name, colour }, i) => {
        const [x, y] = [((i % NAMES.columns) + 0.5) * NAMES.width, (Math.floor(i / NAMES.columns) + 0.5) * NAMES.height];
        ctx.shadowColor = `#${new THREE.Color(name === 'Figma' ? '#a259ff' : colour).multiplyScalar(0.55).getHexString()}`;
        [26, 26, 8].forEach((blur) => { ctx.shadowBlur = blur; ctx.fillText(name, x, y); });
        ctx.shadowBlur = 0;
        ctx.fillText(name, x, y);
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
};

export const ATLAS = { columns: 5, rows: 4 };
const CELL = 448;

/** All logos and names in one picture: one cell per skill, transparent around the drawing. */
export const skillAtlas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = ATLAS.columns * CELL;
    canvas.height = ATLAS.rows * CELL;
    const ctx = canvas.getContext('2d');
    SKILLS.forEach(({ name, logo, ink, text }, i) => {
        const drawing = LOGOS[logo];
        const size = drawing.size ? 262 : 196;
        ctx.save();
        ctx.translate((i % ATLAS.columns) * CELL, Math.floor(i / ATLAS.columns) * CELL);
        ctx.save();
        ctx.translate(CELL / 2 - size / 2, 172 - size / 2);
        ctx.scale(size / 24, size / 24);
        ctx.fillStyle = ctx.strokeStyle = ink;
        ctx.lineWidth = 1.9;
        ctx.lineCap = ctx.lineJoin = 'round';
        drawing.p.forEach(({ d, c, fill }) => {
            const path = new Path2D(d);
            if (c) ctx.fillStyle = c;
            if (drawing.stroke) ctx.stroke(path);
            if (!drawing.stroke || fill) ctx.fill(path);
        });
        ctx.restore();
        ctx.textAlign = 'center';
        ctx.fillStyle = text;
        const lines = name.length > 11 ? name.split(' ') : [name];      // long names take two lines
        let px = lines.length > 1 ? 64 : 78;
        const widest = () => Math.max(...lines.map((line) => ctx.measureText(line).width));
        do { ctx.font = `700 ${px}px "Segoe UI", system-ui, sans-serif`; px -= 3; } while (widest() > 330);
        lines.forEach((line, n) => ctx.fillText(line, CELL / 2, (lines.length > 1 ? 340 : 366) + n * 62));
        ctx.restore();
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
};
