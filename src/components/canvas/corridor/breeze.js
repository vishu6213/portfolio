// One wind for everything at the balcony: curtains, branches, blossoms and petals answer the same gusts,
// one after the other as the wind passes along the corridor.
export const breeze = {
    uTime: { value: 0 },
    uPush: { value: 0 },        // air stirred by the visitor walking past
};

export const gustGlsl = /* glsl */`
    // 0: calm, 1: full gust. The place is a distance along the corridor
    float gust(float time, float place) {
        float t = time + place * 0.16;
        float swell = sin(t * 0.47) * 0.55 + sin(t * 0.29 + 1.7) * 0.45;
        return smoothstep(-0.70, 0.95, swell + 0.16 * sin(t * 1.63 + 0.6));
    }`;
