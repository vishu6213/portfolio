import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import cinzel from '../../canvas/corridor/cinzelBold.json';

const font = new FontLoader().parse(cinzel);
const SPACE = 0.1;

/** Every word of the name as solid letters of size 1, centred on their own middle: [{ width, letters: [{ geometry, x }] }]. */
export const castName = (name) => {
    const made = {};
    const cast = (char) => {
        const geometry = new TextGeometry(char, { font, size: 1, depth: 0.2, curveSegments: 7, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.022, bevelOffset: -0.008, bevelSegments: 3 });
        geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox;
        return geometry.translate(-(min.x + max.x) / 2, -0.35, -0.1);
    };
    return name.toUpperCase().split(' ').map((word) => {
        const widths = [...word].map((char) => cinzel.glyphs[char].ha / cinzel.resolution), width = widths.reduce((a, b) => a + b + SPACE, -SPACE);
        let pen = -width / 2;
        return { width, letters: [...word].map((char, i) => { const x = pen + widths[i] / 2; pen += widths[i] + SPACE; return { geometry: (made[char] ??= cast(char)), x }; }) };
    });
};
