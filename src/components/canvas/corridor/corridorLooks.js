import { DAYTIME, byDaytime } from '../../../utils/daytime';

/*
 * What the corridor's windows show and let in at each time of day, to go with the garden (entrance/sakura/gardenLooks.js).
 * Constants written into the shaders; `day` leaves everything as it was painted.
 *   outside  tint of the view, and what is added to it     sun   colour of the sunlight on the floor
 *   room     walls away from the windows, and next to them
 *   beam     colour and strength of the beams in the air   paper light that comes through the paper screens and curtains
 */
const LOOKS = {
    day: { outside: [1, 1, 1], added: [0, 0, 0], sun: [2.05, 1.72, 1.34], beam: ['#ffffff', 0.3], paper: [1, 1, 1], room: [[0.74, 0.70, 0.70], [1.08, 1.05, 1.0]] },
    morning: { outside: [1.03, 0.89, 0.84], added: [0.03, 0.01, 0], sun: [2.20, 1.66, 1.16], beam: ['#ffe2bd', 0.3], paper: [1, 0.94, 0.88], room: [[0.75, 0.68, 0.66], [1.12, 1.01, 0.91]] },
    evening: { outside: [0.86, 0.47, 0.40], added: [0.07, 0.015, 0], sun: [2.15, 1.22, 0.72], beam: ['#ff9f60', 0.26], paper: [0.98, 0.76, 0.62], room: [[0.74, 0.64, 0.60], [1.10, 0.86, 0.73]] },
    night: { outside: [0.085, 0.130, 0.270], added: [0, 0, 0.004], sun: [0.86, 0.86, 1.04], beam: ['#7f9fe8', 0.10], paper: [0.60, 0.56, 0.60], room: [[0.72, 0.62, 0.55], [0.74, 0.68, 0.72]] },
};
export const WINDOWS = byDaytime(LOOKS);
export const IS_NIGHT = DAYTIME === 'night';
export const vec3 = (v) => `vec3(${v.map((n) => n.toFixed(3)).join(', ')})`;
