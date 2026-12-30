import * as THREE from 'three';
import { unpackShape } from '../../../utils/unpackShape';

const unpacks = new WeakSet();
/** Loader setting for the .shape files: raw bytes, unpacked if they were packed for the way here. */
export const asBytes = (loader) => {
    loader.setResponseType('arraybuffer');
    if (unpacks.has(loader)) return;                  // R3F hands over the same loader every time
    unpacks.add(loader);
    const load = loader.load.bind(loader);
    loader.load = (url, onLoad, onProgress, onError) => load(url, (data) => unpackShape(data).then(onLoad, onError), onProgress, onError);
};

/** Reads the parts of a .shape file one after the other. */
export const shapeReader = (data) => {
    let at = 0;
    const next = (Type, count) => {
        const part = new Type(data, at, count);
        at += part.byteLength;
        return part;
    };
    return {
        next,
        align: () => { at = Math.ceil(at / 4) * 4; },
        /** Corners are kept as shares of the box around the shape. */
        places: (corners, box) => {
            const packed = next(Uint16Array, corners * 3), position = new Float32Array(corners * 3);
            for (let i = 0; i < position.length; i++) position[i] = box[i % 3] + packed[i] / 65535 * (box[3 + i % 3] - box[i % 3]);
            return new THREE.BufferAttribute(position, 3);
        },
    };
};
