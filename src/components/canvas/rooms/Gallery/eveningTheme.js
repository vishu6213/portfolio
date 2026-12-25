import * as THREE from 'three';

// Textures are made by scripts/build-gallery-evening.py from CC0 and public domain photographs
const tex = (name) => `/textures/gallery/evening/${name}.webp`;

export const EVENING = {
    sky: tex('sky'),
    moon: tex('moon'),
    waves: tex('waves'),
    deck: tex('deck'),
    deckRelief: tex('deck_relief'),
    beam: tex('beam'),
    beamRelief: tex('beam_relief'),
    linen: tex('linen'),
};
export const projectPicture = (name) => tex(`project_${name}`);

const kept = new Map();
/**
 * Makes something once and keeps it for the next visit. The room is first mounted behind the preloader to compile its
 * shaders; disposing of the materials afterwards would throw that work away and make the door open with a hitch.
 */
export const keep = (key, make) => {
    if (!kept.has(key)) kept.set(key, make());
    return kept.get(key);
};

/** Where the visitor's eye comes to rest, inside the room (metres; the deck is y = 0). */
export const EYE = [0, 1.88, 0.1];
export const LAKE_Y = -1.25;
export const RAIL_Z = -6.25;

/** The scrolls hang on long cords from the eave beam. */
export const CARD = { width: 2, height: 2.36, gap: 2.92 };
export const EAVE = { y: 4.62, z: -5.3 };
export const CORD = 1.36;

/** Centres of the two paper lanterns. */
export const LAMPS = [new THREE.Vector3(-4.42, 3.42, -4.95), new THREE.Vector3(4.42, 3.42, -4.95)];
export const FLOATING = 9;

/** Uniforms shared by every material of the room, updated once per frame by `EveningLight`. */
export const light = {
    uTime: { value: 0 },
    uWind: { value: 0 },
    uDim: { value: 0 },
    uRoomInv: { value: new THREE.Matrix4() },
    uLamp: { value: new THREE.Vector2(1, 1) },
    uSky: { value: null },
    uMoon: { value: null },
    uFloat: { value: Array.from({ length: FLOATING }, () => new THREE.Vector4(0, LAKE_Y, -20, 1)) },
};
