import * as THREE from 'three';
import { keep } from './eveningTheme';

/** Seigaiha waves for the damask: woven tone on tone, only seen where the silk catches light. Tiles in both directions. */
export const silkPattern = () => keep('silk-pattern', () => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    const r = size / 4;
    for (let row = -1; row <= 10; row++) {
        for (let x = (row % 2 ? r : 0) - r * 2; x <= size + r * 2; x += r * 2) {
            [1, 0.74, 0.48, 0.22].forEach((k, i) => {
                ctx.beginPath();
                ctx.arc(x, row * (r / 2) + r, r * k, 0, 7);
                ctx.fillStyle = i % 2 ? '#000' : '#fff';
                ctx.fill();
            });
        }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
});
