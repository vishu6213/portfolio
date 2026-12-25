import * as THREE from 'three';

const SERIF = 'Georgia, "Times New Roman", serif';
export const KITE = { width: 6.2, height: 7.3 };
const W = 930;
const H = 1095;

/** Paints one kite: a picture from the corridor's walls on silk, with a paper label sewn below it. */
export const kiteArt = ({ title, subtitle, ink, trim, crop }, image, certificates) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = trim;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#e8b64c';
    ctx.fillRect(22, 22, W - 44, H - 44);
    ctx.fillStyle = '#f8eedb';
    ctx.fillRect(30, 30, W - 60, H - 60);

    const [x, y, w] = crop;
    const box = { x: 30, y: 30, w: W - 60, h: 610 };
    const sw = w * image.width;
    ctx.drawImage(image, x * image.width, y * image.height, sw, sw * (box.h / box.w), box.x, box.y, box.w, box.h);
    ctx.fillStyle = trim;
    ctx.fillRect(30, 640, W - 60, 10);
    ctx.fillStyle = '#e8b64c';
    ctx.fillRect(30, 650, W - 60, 5);

    ctx.textAlign = 'center';
    ctx.fillStyle = ink;
    ctx.font = `700 112px ${SERIF}`;
    ctx.fillText(title, W / 2, 778);
    ctx.font = `italic 56px ${SERIF}`;
    ctx.fillText(subtitle, W / 2, 856);

    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.roundRect(W / 2 - 245, 910, 490, 104, 52);
    ctx.fill();
    ctx.fillStyle = '#fff6e2';
    ctx.font = `700 46px ${SERIF}`;
    ctx.fillText(certificates ? `View ${certificates} certificates` : 'View', W / 2, 977);

    // woven silk: fine threads
    ctx.globalAlpha = 0.05;
    ctx.fillStyle = '#3a2412';
    for (let i = 0; i < H; i += 4) ctx.fillRect(0, i, W, 1);
    for (let i = 0; i < W; i += 4) ctx.fillRect(i, 0, 1, H);
    ctx.globalAlpha = 1;

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
};
