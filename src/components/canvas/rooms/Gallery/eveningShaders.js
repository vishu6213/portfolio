import { FLOATING, LAKE_Y, LAMPS, RAIL_Z } from './eveningTheme';

const f = (n) => n.toFixed(4);
const v3 = ({ x, y, z }) => `vec3(${f(x)}, ${f(y)}, ${f(z)})`;

/** Position and direction inside the room, whichever way its door faces in the corridor. */
export const roomVertex = /* glsl */`
uniform mat4 uRoomInv;
varying vec3 vP, vN;
varying vec2 vUv;
void main() {
    vUv = uv;
    mat4 toRoom = uRoomInv * modelMatrix;
    vP = (toRoom * vec4(position, 1.0)).xyz;
    vN = mat3(toRoom) * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const common = /* glsl */`
uniform mat4 uRoomInv;
uniform sampler2D uSky;
uniform vec2 uLamp;
uniform float uTime, uDim;
const vec2 MOON = vec2(-14.6, 19.2);              // azimuth and height, degrees
const vec3 MOON_DIR = vec3(-0.2380, 0.3289, -0.9139);
const vec3 LAMP_COLOUR = vec3(1.0, 0.50, 0.19);
const vec3 LAMP_A = ${v3(LAMPS[0])};
const vec3 LAMP_B = ${v3(LAMPS[1])};

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), q = fract(p);
    q = q * q * (3.0 - 2.0 * q);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), q.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), q.x), q.y);
}
vec2 angles(vec3 d) { return degrees(vec2(atan(d.x, -d.z), asin(clamp(d.y, -1.0, 1.0)))); }
// the photograph covers 180 degrees around the afterglow, from -1 to 62 degrees up
vec3 photo(vec2 a, float lod) {
    return textureLod(uSky, vec2((a.x - 15.0) / 180.0 + 0.5, (clamp(a.y, -0.6, 61.0) + 1.0) / 63.0), lod).rgb * 0.88;
}
vec3 film(vec3 c) {                               // highlights roll off instead of clipping
    vec3 over = max(c - 0.6, 0.0);
    return min(c, 0.6) + 0.4 * (1.0 - exp(-over / 0.4));
}
float grain(vec2 p) { return (hash(p + fract(uTime)) - 0.5) / 255.0; }`;

const lakeFragment = /* glsl */`
uniform sampler2D uMoon, uWaves;
uniform vec4 uFloat[${FLOATING}];
varying vec3 vDir;
${common}
const float SHORE = -0.32;                        // degrees: where the mountains meet the water
const float MOON_R = 2.7;

vec3 heavens(vec2 a, float lod) {
    vec3 c = photo(a, lod);
    float far = length((a - MOON) * vec2(0.944, 1.0));
    return c + vec3(0.50, 0.52, 0.80) * (exp(-far * 0.55) * 0.34 + exp(-far * 0.13) * 0.075);
}

vec3 stars(vec2 a) {
    vec2 g = a * vec2(cos(radians(a.y)), 1.0) * 0.85;
    vec2 cell = floor(g);
    float r = hash(cell), d = length(fract(g) - 0.5 - (vec2(hash(cell + 7.1), hash(cell + 3.7)) - 0.5) * 0.8);
    float size = 0.022 + 0.034 * r * r * r;
    float blink = 0.75 + 0.25 * sin(uTime * (0.6 + r * 2.0) + r * 60.0);
    return mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.86, 0.72), hash(cell + 1.3)) * smoothstep(size * 1.9, size * 0.3, d) * step(0.38, r) * r * blink * smoothstep(13.0, 34.0, a.y);
}

// lamps of a few houses on the far shore
vec3 houses(vec2 a) {
    float cell = floor(a.x / 1.7), r = hash(vec2(cell, 4.0));
    vec2 p = a - vec2((cell + 0.2 + 0.6 * hash(vec2(cell, 9.0))) * 1.7, SHORE + 0.18 + 0.42 * hash(vec2(cell, 2.0)));
    float d = dot(p, p);
    return vec3(1.0, 0.52, 0.18) * step(0.55, r) * (exp(-d * 420.0) * 1.3 + exp(-d * 24.0) * 0.10);
}

vec3 mist(vec3 c, vec2 a) {
    float n = noise(vec2(a.x * 0.10 + uTime * 0.012, a.y * 0.5)) * 0.65 + noise(vec2(a.x * 0.26 - uTime * 0.02, a.y * 1.3 + 7.0)) * 0.35;
    float veil = smoothstep(4.2, -0.2, a.y - (n - 0.4) * 3.4) * (0.25 + 0.75 * n);
    return mix(c, photo(vec2(a.x, 10.0), 5.0) * 0.62 + 0.02, veil * 0.60);
}

vec3 above(vec2 a) {
    vec3 c = heavens(a, 0.0);
    vec2 m = (a - MOON) * vec2(0.944, 1.0) / MOON_R;
    float r = dot(m, m);
    c += stars(a) * smoothstep(1.4, 9.0, r);
    if (r < 1.0) {
        vec4 face = texture2D(uMoon, m * 0.5 + 0.5);
        c = mix(c, c * 0.45 + face.rgb * vec3(1.02, 0.96, 0.90) * 1.05, face.a);
    }
    return mist(c, a) + houses(a);
}

vec3 water(vec2 a, vec3 d, vec3 eye) {
    float t = (eye.y - (${f(LAKE_Y)})) / max(-d.y, 0.004);
    vec3 p = eye + d * t;
    vec2 q = p.xz;
    // three trains of waves; far away the mipmaps flatten them by themselves
    vec2 s = (texture2D(uWaves, q * 0.021 + uTime * vec2(0.0016, 0.0062)).xy - 0.5) * 0.9
           + (texture2D(uWaves, q.yx * vec2(0.071, -0.064) + uTime * vec2(0.0105, 0.0040)).yx - 0.5) * 0.75
           + (texture2D(uWaves, q * 0.23 + uTime * vec2(-0.017, 0.031)).xy - 0.5) * 0.55 * smoothstep(60.0, 12.0, t);
    float calm = 0.35 + 0.65 * smoothstep(0.30, 0.62, noise(q * vec2(0.045, 0.11) + uTime * 0.02)); // cat's paws
    s *= 0.30 * calm * mix(1.0, 0.45, smoothstep(14.0, 90.0, t));
    vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
    float cosine = max(dot(-d, n), 0.0);
    float fresnel = 0.025 + 0.975 * pow(1.0 - cosine, 5.0);
    vec3 r = reflect(d, n);
    r.y = abs(r.y) + 0.004;
    r = normalize(r);
    vec2 ra = angles(r);
    // each pixel holds many small waves that mirror slightly different heights of the sky
    float spread = 1.2 + 3.2 * smoothstep(8.0, 60.0, t);
    vec3 mirror = heavens(ra, 3.0) * 0.34 + heavens(ra + vec2(0.4, spread), 3.6) * 0.33 + heavens(vec2(ra.x - 0.4, abs(ra.y - spread * 0.6)), 3.6) * 0.33;
    vec3 c = (mist(mirror, ra) + houses(vec2(ra.x, SHORE + (ra.y - SHORE) * 0.3)) * 0.5) * fresnel * 1.05;
    c += mix(vec3(0.010, 0.017, 0.050), vec3(0.030, 0.034, 0.085), fresnel) * (1.0 - fresnel);
    float m = max(dot(r, MOON_DIR), 0.0);
    c += vec3(1.0, 0.90, 0.80) * (pow(m, 1500.0) * 5.5 + pow(m, 160.0) * 0.42) * (0.25 + fresnel);
    for (int i = 0; i < ${FLOATING}; i++) {
        vec3 to = uFloat[i].xyz - p;
        float far = length(to), k = 1.0 - dot(r, to / far), wide = 0.10 / far + 0.004;
        c += LAMP_COLOUR * uFloat[i].w * (exp(-k / (wide * wide * 5.0)) * 1.3 + exp(-far * far * 1.1) * 0.10) * (0.2 + fresnel);
    }
    return mix(c, c * 0.55, exp((a.y - SHORE) * 5.0) * 0.6);
}

void main() {
    vec3 d = normalize(vDir);
    vec3 eye = (uRoomInv * vec4(cameraPosition, 1.0)).xyz;
    vec2 a = angles(d);
    vec3 c = a.y > SHORE ? above(a) : water(a, d, eye);
    gl_FragColor = vec4(film(c * (1.0 - uDim * 0.55)), 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb += grain(gl_FragCoord.xy) * 1.5;
}`;

export const lakeShader = {
    // drawn around the eye, so the horizon stays at infinity
    vertexShader: /* glsl */`
uniform mat4 uRoomInv;
varying vec3 vDir;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vDir = mat3(uRoomInv) * (world.xyz - cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: lakeFragment,
};

/** Timber lit by the two paper lanterns, the moon behind the rail and the evening sky. */
export const woodFragment = /* glsl */`
uniform sampler2D uMap, uRelief;
uniform vec3 uTint;
uniform float uGloss, uBump;
varying vec3 vP, vN;
varying vec2 vUv;
${common}

float bar(float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * smoothstep(b + soft, b - soft, x); }
float moonlight(vec3 p) {                         // soft shadow of the railing
    float t = (${f(RAIL_Z)} - p.z) / MOON_DIR.z;
    if (t < 0.05) return 1.0;
    vec3 q = p + MOON_DIR * t;
    float soft = 0.012 + t * 0.016;
    float shade = max(bar(q.y, 0.70, 0.80, soft), max(bar(q.y, 0.40, 0.46, soft), bar(q.y, -0.2, 0.15, soft)));
    float post = abs(mod(q.x + 0.85, 1.7) - 0.85);
    shade = max(shade, smoothstep(0.055 + soft, 0.055 - soft, post) * smoothstep(0.86 + soft, 0.86 - soft, q.y));
    return 1.0 - shade * 0.92;
}
vec3 lit(vec3 colour, vec3 l, vec3 power, vec3 n, vec3 v, vec3 albedo, float rough) {
    vec3 h = normalize(l + v);
    float nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 0.05), nh = max(dot(n, h), 0.0);
    float a2 = rough * rough * rough * rough, d = nh * nh * (a2 - 1.0) + 1.0;
    float k = rough * rough * 0.5;
    float spec = a2 / (3.14 * d * d) / (4.0 * (nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
    return colour + power * nl * (albedo + min(spec * fresnel, 6.0));
}
void main() {
    vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 v = normalize((uRoomInv * vec4(cameraPosition, 1.0)).xyz - vP);
    vec3 relief = texture2D(uRelief, vUv).rgb;
    vec3 dp1 = dFdx(vP), dp2 = dFdy(vP);
    vec2 du1 = dFdx(vUv), du2 = dFdy(vUv);
    vec3 p2 = cross(dp2, n), p1 = cross(n, dp1);
    vec3 tangent = p2 * du1.x + p1 * du2.x, across = p2 * du1.y + p1 * du2.y;
    float size = inversesqrt(max(max(dot(tangent, tangent), dot(across, across)), 1e-12));
    vec2 bump = (relief.xy * 2.0 - 1.0) * uBump;
    n = normalize(n + tangent * size * bump.x + across * size * bump.y);

    vec3 albedo = texture2D(uMap, vUv).rgb * uTint;
    float under = smoothstep(4.70, 4.35, vP.y);                              // little sky reaches in between the rafters
    float rough = clamp(mix(relief.z, 0.30, uGloss), 0.22, 1.0);
    vec3 c = albedo * mix(vec3(0.05, 0.035, 0.05), vec3(0.24, 0.20, 0.42), n.y * 0.5 + 0.5);
    c += albedo * vec3(0.24, 0.13, 0.16) * max(-n.z, 0.0);                 // afterglow from behind
    vec3 a = LAMP_A - vP, b = LAMP_B - vP;
    c = lit(c, normalize(a), LAMP_COLOUR * uLamp.x * 13.0 / (1.4 + dot(a, a)), n, v, albedo, max(rough, 0.34));
    c = lit(c, normalize(b), LAMP_COLOUR * uLamp.y * 13.0 / (1.4 + dot(b, b)), n, v, albedo, max(rough, 0.34));
    c = lit(c, MOON_DIR, vec3(0.42, 0.47, 0.78) * 0.85 * moonlight(vP) * (0.15 + 0.85 * under), n, v, albedo, rough);
    vec3 r = reflect(-v, n);                                               // damp boards mirror the sky
    float open = smoothstep(0.15, -0.35, r.z) * smoothstep(-0.05, 0.1, r.y);
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    if (open * under * fresnel > 0.004) c += photo(angles(r), 4.0 + rough * 3.0) * fresnel * open * under * (1.0 - rough * 0.75);
    gl_FragColor = vec4(film(c * (1.0 - uDim * 0.5)), 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb += grain(gl_FragCoord.xy);
}`;
