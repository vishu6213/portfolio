import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * A box whose six faces have their own shade (ends, top, underside, front, back), kept in its corners. It is drawn in one go;
 * a material for every face would take six, and a corridor full of beams then keeps a phone's processor busy.
 * `apart` lists faces that use the second material.
 */
export const shadedBox = (args, colors, apart = []) => {
    const geometry = new THREE.BoxGeometry(...args), shades = new Float32Array(72), color = new THREE.Color();
    colors.forEach((value, face) => {
        color.set(value);
        for (let corner = 0; corner < 4; corner++) color.toArray(shades, (face * 4 + corner) * 3);
    });
    geometry.setAttribute('color', new THREE.BufferAttribute(shades, 3));
    geometry.clearGroups();
    if (apart.length) {
        const old = Array.from(geometry.index.array), of = (face) => old.slice(face * 6, face * 6 + 6);
        const first = [0, 1, 2, 3, 4, 5].filter((face) => !apart.includes(face));
        geometry.setIndex([...first, ...apart].flatMap(of));
        geometry.addGroup(0, first.length * 6, 0);
        geometry.addGroup(first.length * 6, apart.length * 6, 1);
    }
    return geometry;
};

/** Joins still parts that share a material into one shape. Every part: { geometry, at: [x, y, z] }. */
export const joined = (parts) => {
    const shapes = parts.map(({ geometry, at }) => geometry.translate(...at));
    const whole = mergeGeometries(shapes);
    if (shapes[0].groups.length > 1) {                          // boxes with a second material: all first parts, then all second ones
        const kinds = [[], []];
        let from = 0;
        shapes.forEach(({ index, attributes, groups }) => {
            groups.forEach(({ start, count, materialIndex }) => {
                for (let i = start; i < start + count; i++) kinds[materialIndex].push(index.array[i] + from);
            });
            from += attributes.position.count;
        });
        whole.setIndex(kinds.flat());
        whole.clearGroups();
        whole.addGroup(0, kinds[0].length, 0);
        whole.addGroup(kinds[0].length, kinds[1].length, 1);
    }
    shapes.forEach((shape) => shape.dispose());
    return whole;
};
