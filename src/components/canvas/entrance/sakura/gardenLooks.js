import { byDaytime } from '../../../../utils/daytime';

/*
 * The light of the garden at each time of day. The numbers are written into the shaders as constants when the page
 * opens, so a night costs no more than a noon. `day` is the garden's original light.
 *   sun      direction to the sun, or to the moon at night        sunlight  its colour
 *   ambient  what is left of the skylight                         haze      colour far away, and towards the sun
 *   mist     how thick the haze lies on the water                 lamps     how strongly the lanterns light what is near them
 *   sky      low, middle and high                                 warmth    glow around the sun
 *   clouds, hills   tint of the painted ones                      rim       colour along the horizon, and its strength
 */
const LOOKS = {
    day: {
        sun: [-0.8, 0.62, 0.5], sunlight: [2.55, 2.12, 1.6], ambient: [1, 1, 1],
        haze: [0.60, 0.72, 0.88], hazeSun: [1.0, 0.84, 0.70], mist: 1, lamps: 0, glow: 1, halo: 1,
        sky: [[0.62, 0.82, 0.97], [0.17, 0.47, 0.88], [0.07, 0.29, 0.72]], warmth: [1.0, 0.78, 0.5], clouds: [1, 1, 1], cloudGlow: [0, 0, 0], hills: [1, 1, 1],
        rim: [1.0, 0.92, 0.88], rimShare: 0.32, horizon: [0.62, 0.78, 0.92], water: [1, 1, 1], thin: [0.98, 0.97, 0.98],
    },
    morning: {
        sun: [-0.86, 0.40, 0.30], sunlight: [2.95, 1.76, 0.98], ambient: [0.88, 0.80, 0.90],
        haze: [0.86, 0.74, 0.80], hazeSun: [1.0, 0.76, 0.50], mist: 2.6, lamps: 0, glow: 1, halo: 1,
        sky: [[1.0, 0.68, 0.46], [0.66, 0.56, 0.74], [0.27, 0.36, 0.70]], warmth: [1.0, 0.66, 0.36], clouds: [1.0, 0.80, 0.74], cloudGlow: [0.08, 0.02, 0.0], hills: [0.98, 0.80, 0.88],
        rim: [1.0, 0.74, 0.46], rimShare: 0.70, horizon: [0.92, 0.76, 0.76], water: [0.95, 0.86, 0.95], thin: [1.0, 0.80, 0.76],
    },
    evening: {
        sun: [-0.50, 0.24, -0.83], sunlight: [2.95, 1.42, 0.62], ambient: [0.74, 0.54, 0.62],
        haze: [0.66, 0.38, 0.46], hazeSun: [1.0, 0.52, 0.24], mist: 1.25, lamps: 0.7, glow: 1.3, halo: 1.7,
        sky: [[1.0, 0.47, 0.20], [0.47, 0.20, 0.36], [0.09, 0.08, 0.27]], warmth: [1.0, 0.52, 0.18], clouds: [0.90, 0.50, 0.50], cloudGlow: [0.12, 0.03, 0.0], hills: [0.56, 0.32, 0.46],
        rim: [1.0, 0.56, 0.24], rimShare: 0.55, horizon: [0.86, 0.42, 0.28], water: [0.62, 0.42, 0.55], thin: [1.0, 0.45, 0.36],
    },
    night: {
        sun: [0.10, 0.44, -0.88], sunlight: [0.42, 0.56, 0.92], ambient: [0.13, 0.17, 0.32],
        haze: [0.035, 0.060, 0.140], hazeSun: [0.12, 0.18, 0.34], mist: 1.2, lamps: 1.4, glow: 1.4, halo: 2.4,
        sky: [[0.055, 0.095, 0.230], [0.016, 0.034, 0.115], [0.006, 0.012, 0.050]], warmth: [0.30, 0.42, 0.72], clouds: [0.10, 0.14, 0.27], cloudGlow: [0.0, 0.0, 0.0], hills: [0.055, 0.080, 0.170],
        rim: [0.09, 0.14, 0.30], rimShare: 0.40, peak: [0.17, 0.24, 0.44], horizon: [0.05, 0.08, 0.18], water: [0.16, 0.20, 0.34], thin: [0.10, 0.14, 0.27],
    },
};

export const LOOK = byDaytime(LOOKS);
export const IS_NIGHT = LOOK === LOOKS.night;
export const HAS_LAMPLIGHT = LOOK.lamps > 0;

const number = (n) => n.toFixed(3);
export const vec3 = (v) => `vec3(${v.map(number).join(', ')})`;
