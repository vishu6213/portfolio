import * as THREE from 'three';
import { CARD } from './eveningTheme';
import { PHONE } from '../../../../utils/gpu/phone';

const W = 1100;
const H = Math.round((W * CARD.height) / CARD.width);
const FINE = PHONE ? 0.65 : 1;         // pixels per unit of the painting
const M = 66;                       // margin of the print
const TOP = 92;
const SHOT = 0.625;                  // height of a screenshot for a width of one
const SERIF = 'Georgia, "Times New Roman", serif';
const IVORY = '#f7ead6';
const SOFT = '#cdbfd8';
const AMBER = '#eeb06a';
const LINE = 'rgba(238, 190, 130, 0.38)';

const TECH = {
    csslogo: 'CSS', css3logo: 'CSS', elementorlogo: 'Elementor', firebaselogo: 'Firebase', htmllogo: 'HTML', jslogo: 'JavaScript',
    netlifylogo: 'Netlify', phplogo: 'PHP', reactlogo: 'React', tailwindlogo: 'Tailwind', wordpresslogo: 'WordPress',
};
const techName = (entry) => {
    const file = entry.split('/').pop().replace(/\.\w+$/, '').replace('_painted', '');
    return TECH[file] ?? file.replace(/logo$/, '');
};

/** Where the "Open project" button lies on the back, as fractions of the scroll measured from its top left. */
export const BUTTON = { x: 0.5, y: 0.895, width: 1 - (2 * M) / W, height: 0.078 };
export const hasLink = (project) => /^https?:\/\//.test(project.url ?? '');

const setFont = (ctx, text, style, size, width) => {
    let px = size;
    do { ctx.font = `${style} ${px}px ${SERIF}`; px -= 2; } while (ctx.measureText(text).width > width && px > 16);
};

const wrap = (ctx, text, width, most) => {
    const lines = [''];
    text.split(/\s+/).forEach((word) => {
        const next = `${lines[lines.length - 1]} ${word}`.trim();
        if (ctx.measureText(next).width > width && lines[lines.length - 1]) lines.push(word);
        else lines[lines.length - 1] = next;
    });
    if (lines.length > most) {
        lines.length = most;
        while (ctx.measureText(`${lines[most - 1]}…`).width > width) lines[most - 1] = lines[most - 1].replace(/\s*\S+$/, '');
        lines[most - 1] = `${lines[most - 1].replace(/[,.;:]$/, '')}…`;
    }
    return lines;
};

const silk = (ctx) => {
    const dye = ctx.createLinearGradient(0, 0, 0, H);
    dye.addColorStop(0, '#35264f');
    dye.addColorStop(1, '#271a3b');
    ctx.fillStyle = dye;
    ctx.fillRect(0, 0, W, H);
};

const toTexture = (paint) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * FINE);
    canvas.height = Math.round(H * FINE);
    const ctx = canvas.getContext('2d');
    ctx.scale(FINE, FINE);
    ctx.textBaseline = 'alphabetic';
    silk(ctx);
    const picture = paint(ctx);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return [texture, picture];
};

/** Where the screenshot lies, as fractions of the scroll: left, top, width, height. The shader shows it there. */
const place = (top, height, width = W - M * 2) => new THREE.Vector4((W - width) / 2 / W, top / H, width / W, height / H);

const paintFront = (project) => (ctx) => {
    const side = W - M * 2;
    const height = side * SHOT;
    let y = TOP + height + 118;
    ctx.fillStyle = IVORY;
    setFont(ctx, project.title, '', 92, side);
    ctx.fillText(project.title, M - 3, y);
    if (project.category) {
        y += 64;
        ctx.fillStyle = AMBER;
        ctx.font = `italic 44px ${SERIF}`;
        ctx.fillText(project.category, M, y);
    }
    ctx.fillStyle = SOFT;
    ctx.font = `42px ${SERIF}`;
    y += 82;
    const last = H - 150;
    wrap(ctx, project.description ?? '', side, Math.max(1, Math.floor((last - y) / 56) + 1)).forEach((line, i) => ctx.fillText(line, M, y + i * 56));
    ctx.fillStyle = LINE;
    ctx.fillRect(M, H - 112, side, 2);
    ctx.fillStyle = IVORY;
    ctx.font = `38px ${SERIF}`;
    ctx.fillText('Tap to open', M, H - 54);
    return place(TOP, height);
};

const paintBack = (project) => (ctx) => {
    const side = W - M * 2;
    const link = hasLink(project);
    const foot = link ? (BUTTON.y - BUTTON.height / 2) * H - 56 : H - 96;
    ctx.fillStyle = IVORY;
    setFont(ctx, project.title, '', 74, side);
    ctx.fillText(project.title, M - 3, 146);

    // measured from the bottom: technologies, then the description, and the picture takes the rest
    ctx.font = `34px ${SERIF}`;
    const tech = wrap(ctx, (project.techStack ?? []).map(techName).join(', '), side - 200, 2);
    const techY = foot - (tech.length - 1) * 46;
    ctx.fillStyle = SOFT;
    ctx.fillText('Built with', M, techY);
    ctx.fillStyle = IVORY;
    tech.forEach((line, i) => ctx.fillText(line, M + 200, techY + i * 46));
    ctx.fillStyle = LINE;
    ctx.fillRect(M, techY - 66, side, 2);

    ctx.fillStyle = '#ded2e6';
    ctx.font = `38px ${SERIF}`;
    const lines = wrap(ctx, project.description ?? '', side, 5);
    const room = techY - 112 - (lines.length - 1) * 54 - 74 - 196;
    const height = Math.min(room, side * SHOT);
    lines.forEach((line, i) => ctx.fillText(line, M, 196 + height + 78 + i * 54));

    if (link) {
        const w = BUTTON.width * W, h = BUTTON.height * H;
        ctx.fillStyle = '#f0b469';
        ctx.beginPath();
        ctx.roundRect(BUTTON.x * W - w / 2, BUTTON.y * H - h / 2, w, h, 8);
        ctx.fill();
        ctx.fillStyle = '#150a05';
        ctx.font = `bold 40px ${SERIF}`;
        ctx.textAlign = 'center';
        ctx.fillText('Open project', W / 2, BUTTON.y * H + 14);
    }
    return place(196, height);
};

/** A screenshot as a texture; `fit` crops it to the shape of its place on the scroll. */
const shot = (image) => {
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
};

const cache = new Map();

/** Everything a project's scroll shows, made once and kept for the next visit. */
export const scrollArt = (project, front, detail) => {
    if (!cache.has(project.id)) {
        const [frontCloth, frontPlace] = toTexture(paintFront(project));
        const [backCloth, backPlace] = toTexture(paintBack(project));
        cache.set(project.id, {
            front: frontCloth, back: backCloth, frontPlace, backPlace,
            shots: [shot(front), shot(detail ?? front)],
            shape: [front, detail ?? front].map((image) => image.width / image.height),
        });
    }
    return cache.get(project.id);
};
