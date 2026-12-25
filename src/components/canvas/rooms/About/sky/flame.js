/* Fire, drawn on a quad: x from -1 to 1 across it, y from 0 at its foot to 1 at its tip.
   Returns its colour and how strong it is. */
export const FLAME_GLSL = /* glsl */`
    vec4 flame(vec2 q, float time, float seed) {
        float n = texture2D(uNoise, vec2(q.x * 0.16 + seed * 3.7, q.y * 0.30 - time * 0.62 + seed)).r;
        float fine = texture2D(uNoise, vec2(q.x * 0.24 + seed * 1.9, q.y * 0.36 - time * 0.95)).g;
        q.x += (n - 0.5) * 1.7 * q.y + (fine - 0.5) * 0.5 * q.y;                // it sways more the higher it gets
        float body = smoothstep(0.0, 0.10, q.y) * mix(0.62, 0.05, pow(q.y, 0.8));
        float heat = 1.0 - abs(q.x) / max(body, 0.001);
        heat = clamp(heat * 0.95 + (fine - 0.5) * 0.75 + (n - 0.5) * 0.7 - q.y * 0.45 + 0.12, 0.0, 1.0) * smoothstep(1.0, 0.72, q.y);
        vec3 c = mix(vec3(0.85, 0.10, 0.01), vec3(1.0, 0.40, 0.04), smoothstep(0.05, 0.42, heat));
        c = mix(c, vec3(1.0, 0.86, 0.42), smoothstep(0.38, 0.85, heat));
        float a = smoothstep(0.02, 0.34, heat);
        return vec4(c, a);
    }`;
