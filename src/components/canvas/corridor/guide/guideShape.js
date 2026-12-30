import * as THREE from 'three';
import { unpackShape } from '../../../../utils/unpackShape';
import shape from './shape.json';
import { FILES, PICTURES } from './guideFiles';
import { ENDS, HAIR } from './guideCloth';

const KINDS = { pos: Uint16Array, nor: Int8Array, uv: Uint16Array, shade: Uint8Array, look: Uint8Array, bone: Uint8Array, wei: Uint8Array, idx: Uint16Array, blink: Int16Array, joy: Int16Array };
const NAMES = { pos: ['position', 4, true], nor: ['normal', 4, true], uv: ['uv', 2, true], shade: ['aShade', 4, true], look: ['aLook', 4, true], bone: ['aBone', 4, false], wei: ['aWeight', 4, true], blink: ['aBlink', 4, true], joy: ['aJoy', 4, true] };

const geometryOf = (part, buffer) => {
    const geometry = new THREE.BufferGeometry();
    Object.entries(NAMES).forEach(([key, [name, size, normalized]]) => {
        if (!part[key]) return;
        const [from, count] = part[key];
        geometry.setAttribute(name, new THREE.BufferAttribute(new KINDS[key](buffer, from, count), size, normalized));
    });
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, ...part.idx), 1));
    geometry.userData = { uLo: { value: new THREE.Vector3(...part.lo) }, uSize: { value: new THREE.Vector3(...part.hi).sub(new THREE.Vector3(...part.lo)) } };
    return geometry;
};

/** Marks hair and the ends of the obi with their place on the chains they hang from. */
const markHanging = (geometry) => {
    const { position, aLook } = geometry.attributes, { uLo, uSize } = geometry.userData, { smoothstep, clamp } = THREE.MathUtils;
    const lo = uLo.value, size = uSize.value, hang = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; i++) {
        const x = lo.x + position.getX(i) * size.x, y = lo.y + position.getY(i) * size.y, z = lo.z + position.getZ(i) * size.z;
        if (aLook.getZ(i) > 0) {
            const back = 1 - smoothstep(z, -0.10, -0.01), left = smoothstep(x, -0.05, 0.05) * (1 - back);
            hang.set([clamp((HAIR.top - y) / HAIR.length, 0, 1), back, left, 1 - back - left], i * 4);
        } else if (z < -0.128 && y < ENDS.top && y > 0.6 && Math.abs(x) < 0.15) {
            hang.set([-clamp((ENDS.top - y) / ENDS.length, 0, 1), smoothstep(x, -0.012, 0.012), 0, 0], i * 4);
        }
    }
    geometry.setAttribute('aHang', new THREE.BufferAttribute(hang, 4));
};

/** The same corners, but only some of the triangles. */
const pieceOf = (geometry, from, to) => {
    const piece = new THREE.BufferGeometry();
    Object.entries(geometry.attributes).forEach(([name, attribute]) => piece.setAttribute(name, attribute));
    piece.setIndex(new THREE.BufferAttribute(geometry.index.array.slice(from, to), 1));
    return piece;
};

const sleeveGeometry = (around = 40, along = 34) => {
    const uv = [], index = [], rows = [...Array(along + 1)].map((_, i) => i / along).concat(1.0011, 1.06);
    rows.forEach((v) => { for (let i = 0; i <= around; i++) uv.push(i / around, v); });
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < around; i++) {
        const a = j * (around + 1) + i, b = a + around + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    geometry.setIndex(index);
    return geometry;
};

const petalGeometry = (count = 70) => {
    const geometry = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1.1);
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.attributes.position);
    geometry.setAttribute('uv', plane.attributes.uv);
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, Math.random), 4));
    geometry.instanceCount = count;
    return geometry;
};

const picture = (url) => new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(url, (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.flipY = false;
        texture.wrapS = THREE.RepeatWrapping;
        texture.anisotropy = 4;
        resolve(texture);
    }, undefined, reject);
});

/** Fetches and unpacks her. */
export const loadGuide = async () => {
    const [packed, ...pictures] = await Promise.all([fetch(FILES[0]), ...FILES.slice(1).map(picture)]);
    if (!packed.ok) throw new Error('guide');
    const buffer = await unpackShape(await packed.arrayBuffer());
    const body = geometryOf(shape.body, buffer), face = geometryOf(shape.face, buffer), skirt = geometryOf(shape.skirt, buffer);
    markHanging(body);
    return {
        maps: Object.fromEntries(PICTURES.map((name, i) => [name, pictures[i]])),
        body, face, skirt, sleeve: sleeveGeometry(), petals: petalGeometry(),
        bodyLine: pieceOf(body, 0, shape.parts.skin), faceLine: pieceOf(face, 0, shape.parts.faceSkin),
    };
};

/** One triangle laid out like each of her shapes, with plain pictures: all that her shaders need to be made ready. */
export const standIn = () => {
    const buffer = new ArrayBuffer(64);
    const tiny = (part) => geometryOf({
        ...part, idx: [0, 3],
        ...Object.fromEntries(Object.entries(NAMES).filter(([key]) => part[key]).map(([key, [, size]]) => [key, [0, size * 3]])),
    }, buffer);
    const body = tiny(shape.body), face = tiny(shape.face), skirt = tiny(shape.skirt);
    markHanging(body);
    const plain = () => {
        const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
        texture.needsUpdate = true;
        return texture;
    };
    return {
        maps: Object.fromEntries(PICTURES.map((name) => [name, plain()])),
        body, face, skirt, sleeve: sleeveGeometry(3, 1), petals: petalGeometry(1), bodyLine: body, faceLine: face,
    };
};
