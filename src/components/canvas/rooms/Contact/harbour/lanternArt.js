import * as THREE from 'three';

const W = 832, H = 800;
const FONT = 'Georgia, "Times New Roman", serif';

const icons = {
    telegram: (c) => {                                                        // the paper plane
        const wing = c.createLinearGradient(-190, 0, 200, 0);
        wing.addColorStop(0, '#2b6ea8'); wing.addColorStop(1, '#163f73');
        const shape = (points, fill) => { c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = fill; c.fill(); };
        shape([[-205, 5], [205, -160], [130, 165], [18, 82]], wing);
        shape([[-205, 5], [205, -160], [-62, 50]], '#3f86bf');
        shape([[-62, 50], [205, -160], [-18, 82], [-45, 170]], '#102f58');
        shape([[-45, 170], [-18, 82], [38, 98]], '#2b6ea8');
    },
    message: (c) => {                                                         // a letter with a wax seal
        c.fillStyle = '#fffaf0'; c.strokeStyle = '#5a2414'; c.lineWidth = 13; c.lineJoin = 'round';
        c.beginPath(); c.roundRect(-190, -128, 380, 262, 16); c.fill(); c.stroke();
        c.lineWidth = 9;
        c.beginPath(); c.moveTo(-186, 128); c.lineTo(-48, 14); c.moveTo(186, 128); c.lineTo(48, 14); c.stroke();
        c.fillStyle = '#f6e3c8';
        c.beginPath(); c.moveTo(-186, -122); c.lineTo(0, 44); c.lineTo(186, -122); c.closePath(); c.fill(); c.stroke();
        const wax = c.createRadialGradient(-14, 18, 6, 0, 34, 52);
        wax.addColorStop(0, '#f0604a'); wax.addColorStop(1, '#a81f1c');
        c.fillStyle = wax;
        c.beginPath();
        for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2, r = 46 + Math.sin(a * 7) * 3; c.lineTo(Math.cos(a) * r, 34 + Math.sin(a) * r); }
        c.fill();
        c.fillStyle = '#ffd9c0';                                              // a blossom pressed into it
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; c.beginPath(); c.ellipse(Math.cos(a) * 15, 34 + Math.sin(a) * 15, 13, 8.5, a, 0, 7); c.fill(); }
    },
    instagram: (c) => {
        const ink = c.createLinearGradient(-150, 150, 150, -150);
        ink.addColorStop(0, '#f0a03c'); ink.addColorStop(0.42, '#d83a52'); ink.addColorStop(1, '#7a2f94');
        c.strokeStyle = c.fillStyle = ink;
        c.lineWidth = 34;
        c.beginPath(); c.roundRect(-148, -148, 296, 296, 84); c.stroke();
        c.beginPath(); c.arc(0, 0, 70, 0, 7); c.stroke();
        c.beginPath(); c.arc(84, -84, 20, 0, 7); c.fill();
    },
};

/** Fibres and soft clouds of handmade paper. */
const washi = (c, w, h) => {
    const base = c.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#fbe9cd'); base.addColorStop(1, '#ffdfae');
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    let seed = 7;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 260; i++) {
        const x = r() * w, y = r() * h, a = r() * 6.3, l = 12 + r() * 46;
        c.strokeStyle = i % 3 ? 'rgba(255,250,236,0.30)' : 'rgba(176,118,66,0.13)';
        c.lineWidth = 1 + r() * 1.4;
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.9) * l * 1.4, y + Math.sin(a + 0.9) * l * 1.4); c.stroke();
    }
};

const picture = (w, h, paint) => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    paint(canvas.getContext('2d'));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
};

export const signArt = ({ id, label, name }) => picture(W, H, (c) => {
    washi(c, W, H);
    c.save();
    c.translate(W / 2, 268);
    c.shadowColor = 'rgba(120, 52, 14, 0.35)'; c.shadowBlur = 16; c.shadowOffsetY = 7;
    icons[id](c);
    c.restore();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#3d160a';
    c.font = `700 124px ${FONT}`;
    c.fillText(label, W / 2, 566);
    c.strokeStyle = '#a8482a'; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(W / 2 - 86, 646); c.quadraticCurveTo(W / 2, 658, W / 2 + 86, 646); c.stroke();
    c.fillStyle = '#7c3a1f';
    c.font = `600 50px ${FONT}`;
    c.fillText(name, W / 2, 708);
});

export const paperArt = () => picture(256, 512, (c) => washi(c, 256, 512));

/** Cloth of the sail. */
export const sailArt = () => picture(512, 512, (c) => {
    c.fillStyle = '#c9583f';
    c.fillRect(0, 0, 512, 512);
    for (let i = 1; i < 5; i++) { c.fillStyle = 'rgba(120,70,50,0.28)'; c.fillRect(i * 102.4 - 2, 0, 4, 512); }
    c.fillStyle = '#ffe9cc';
    c.beginPath(); c.arc(256, 230, 104, 0, 7); c.fill();
});

export const plaqueArt = () => picture(372, 516, (c) => {
    c.fillStyle = '#17100e'; c.fillRect(0, 0, 372, 516);
    c.strokeStyle = c.fillStyle = '#e8bd66';
    c.lineWidth = 14; c.strokeRect(22, 22, 328, 472);
    c.lineWidth = 4; c.strokeRect(44, 44, 284, 428);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 232px "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", serif';
    c.fillText('\u7e01', 186, 268);                                             // "en": the bond between people
});

export const plain = (hex) => {
    const texture = new THREE.DataTexture(new Uint8Array([...new THREE.Color(hex).toArray(), 1].map((v) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 255))), 1, 1);
    texture.needsUpdate = true;
    return texture;
};
