// Colours go to the screen exactly as painted: the pictures are read raw and written raw.

/* The garden: the still picture stretched over its own depth. The map holds four grey parts below one another:
   nearness, water, what the wind moves and the nearness of what lies behind (see scripts/build-hero-depth.py). */
const map = /* glsl */`
uniform sampler2D uMap;
float part(float k, vec2 uv) { return textureLod(uMap, vec2(clamp(uv.x, 0.002, 0.998), (3.0 - k + clamp(uv.y, 0.010, 0.990)) / 4.0), 0.0).r; }`;

// The garden steps back a little, most of all where words stand in front of it; both of its layers alike
const steppedBack = /* glsl */`
uniform vec2 uScreen;
uniform float uDim;
float steppedBack() {
    vec2 at = gl_FragCoord.xy / uScreen;
    float words = smoothstep(0.50, 0.12, at.x) * smoothstep(0.78, 0.30, at.y) * 0.66 + smoothstep(0.62, 0.95, at.x) * smoothstep(0.48, 0.12, at.y) * 0.5;
    return uDim * (1.0 - words) * (1.0 - 0.34 * smoothstep(0.45, 1.0, at.y));
}`;

export const gardenVertex = /* glsl */`
uniform vec2 uTan;
uniform float uTime;
varying vec2 vUv;
varying float vNear;
${map}
void main() {
    vUv = uv;
    vec2 inside = 1.0 - abs(1.0 - mod(uv + 2.0, 2.0));           // past the edge the picture runs on as in a mirror
    float near = part(0.0, inside);
    float far = 2.0 / max(near * near, 0.0143);
    vNear = near;
    vec3 p = vec3((uv * 2.0 - 1.0) * uTan, -1.0) * far;
    float leaves = part(2.0, inside);
    float gust = 0.6 + 0.4 * sin(uTime * 0.45 + p.x * 0.12);
    p.x += leaves * gust * (sin(uTime * 1.1 + p.x * 0.55 + p.y * 0.4) + 0.5 * sin(uTime * 2.3 + p.y * 1.7)) * 0.055;
    p.y += leaves * gust * sin(uTime * 1.5 + p.x * 1.1) * 0.035;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const gardenFragment = /* glsl */`
uniform sampler2D uPicture;
uniform float uTime, uGlow;
uniform vec3 uGlint;
varying vec2 vUv;
uniform vec2 uSize;
varying float vNear;
${map}
${steppedBack}
void main() {
    // where the sheet is pulled out between something near and the distance behind it, it tears open and shows the layer behind
    vec2 across = dFdx(vUv) * uSize, along = dFdy(vUv) * uSize;
    float whole = smoothstep(0.22, 0.40, abs(across.x * along.y - across.y * along.x));
    if (whole < 0.01) discard;
    vec2 uv = vUv;
    float water = part(1.0, uv);
    float size = max(vNear * vNear, 0.02);                       // ripples shrink with the distance
    vec2 w = vec2(uv.x, uv.y) / size;
    float a = sin(w.y * 34.0 + sin(w.x * 9.0 + uTime * 0.7) * 1.6 - uTime * 1.5);
    float b = sin(w.y * 57.0 - w.x * 13.0 + uTime * 1.1);
    uv += vec2(a + b * 0.6, b * 0.35) * 0.0085 * size * water;
    vec3 colour = texture2D(uPicture, uv).rgb;
    float light = dot(colour, vec3(0.3, 0.5, 0.2));
    colour += uGlint * water * smoothstep(1.25, 1.95, a + b * sin(w.x * 21.0 + uTime * 0.6)) * (0.25 + light);
    // lanterns and lit windows breathe
    float lamp = smoothstep(0.72, 0.95, colour.r) * smoothstep(0.07, 0.26, colour.g - colour.b);
    colour += vec3(1.0, 0.72, 0.36) * lamp * uGlow * (sin(uTime * 2.1 + vUv.x * 40.0) * 0.6 + sin(uTime * 5.3 + vUv.x * 90.0) * 0.4);
    gl_FragColor = vec4(colour * steppedBack(), whole);
}`;

export const backVertex = /* glsl */`
uniform vec2 uTan;
varying vec2 vUv;
${map}
void main() {
    vUv = uv;
    float near = part(3.0, 1.0 - abs(1.0 - mod(uv + 2.0, 2.0)));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vec3((uv * 2.0 - 1.0) * uTan, -1.0) * min(2.0 / max(near * near, 0.0143) * 1.03, 145.0), 1.0);
}`;

export const backFragment = /* glsl */`
uniform sampler2D uPicture;
varying vec2 vUv;
${steppedBack}
void main() { gl_FragColor = vec4(texture2D(uPicture, vUv).rgb * steppedBack(), 1.0); }`;

export const mistVertex = /* glsl */`
varying vec2 vUv;
varying float vX;
void main() { vUv = uv; vX = position.x * modelMatrix[0][0]; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const mistFragment = /* glsl */`
uniform vec4 uColour;
uniform float uTime, uSeed;
varying vec2 vUv;
varying float vX;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
void main() {
    vec2 p = vec2(vX * 0.16 + uTime * 0.05 + uSeed, vUv.y * 1.5 - uTime * 0.012);
    float cloud = noise(p) * 0.6 + noise(p * 2.3 + uTime * 0.03) * 0.4;
    float edge = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.4, vUv.y);
    gl_FragColor = vec4(uColour.rgb, uColour.a * edge * smoothstep(0.28, 0.78, cloud));
}`;

export const petalVertex = /* glsl */`
attribute vec4 aSeed;
uniform vec2 uTan, uDepths, uShift, uSize;
uniform float uTime, uBlow;
varying vec2 vUv;
varying float vLight, vFade;
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
void main() {
    vUv = uv * 2.0 - 1.0;
    float t = uTime * (0.7 + aSeed.w * 0.6), far = mix(uDepths.x, uDepths.y, aSeed.z);
    float across = fract(aSeed.x - uTime * (0.018 + 0.02 * aSeed.w) + uBlow * (0.5 + aSeed.w) / sqrt(far));
    float down = fract(aSeed.y - uTime * (0.03 + 0.025 * aSeed.w));
    vFade = smoothstep(0.0, 0.06, across) * smoothstep(1.0, 0.94, across);
    vec3 centre = vec3((vec2(across, down) * 2.0 - 1.0) * uTan * 1.12 * far, -far);
    centre.x += sin(t * 1.3 + aSeed.x * 40.0) * 0.22;
    centre.y += sin(t * 2.1 + aSeed.y * 40.0) * 0.07;
    vec3 p = vec3(position.xy, (position.y * position.y - position.x * position.x * 1.4) * 0.7);      // cupped like a real petal
    vec3 n = normalize(vec3(position.x * 1.9, -position.y * 1.4, 1.0));
    mat2 one = turn(t * 1.7 + aSeed.x * 60.0), two = turn(t * 1.1 + aSeed.y * 60.0), three = turn(sin(t * 0.8) * 1.4 + aSeed.w * 6.0);
    p.yz = one * p.yz; n.yz = one * n.yz;
    p.xz = two * p.xz; n.xz = two * n.xz;
    p.xy = three * p.xy; n.xy = three * n.xy;
    vLight = abs(dot(n, normalize(vec3(-0.4, 0.75, 0.55))));
    gl_Position = projectionMatrix * viewMatrix * vec4(centre + p * mix(uSize.x, uSize.y, aSeed.w) + vec3(uShift, 0.0), 1.0);
}`;

export const petalFragment = /* glsl */`
uniform vec3 uTint;
uniform float uSoft;
varying vec2 vUv;
varying float vLight, vFade;
void main() {
    float y = vUv.y * 0.5 + 0.5;                                  // narrow at the stem, a notch at the tip
    float wide = 0.86 * pow(y, 0.62) * sqrt(max(1.0 - pow(y, 5.0), 0.0));
    float notch = smoothstep(0.0, 0.2, abs(vUv.x)) * 0.17 + 0.83;
    float edge = min(wide - abs(vUv.x), (notch - y) * 1.6);
    float alpha = smoothstep(0.0, uSoft + fwidth(edge), edge) * vFade;
    if (alpha < 0.01) discard;
    vec3 colour = mix(vec3(0.98, 0.56, 0.70), vec3(1.0, 0.90, 0.93), smoothstep(0.05, 0.75, y));
    gl_FragColor = vec4(colour * uTint * (0.66 + 0.44 * vLight), alpha * mix(1.0, 0.8, step(0.1, uSoft)));
}`;

export const fireflyVertex = /* glsl */`
attribute vec4 aSeed;
uniform vec2 uTan;
uniform float uTime, uPixels;
varying float vOn;
void main() {
    float t = uTime * (0.25 + aSeed.w * 0.3), far = mix(4.0, 17.0, aSeed.z);
    vec3 p = vec3((aSeed.x * 2.0 - 1.0) * uTan.x * far, mix(-1.7, 0.7, aSeed.y * aSeed.y), -far);
    p += vec3(sin(t * 2.1 + aSeed.x * 50.0), sin(t * 3.1 + aSeed.y * 50.0) * 0.5, cos(t * 1.7 + aSeed.w * 50.0)) * 0.55;
    vOn = smoothstep(-0.2, 0.9, sin(uTime * (0.9 + aSeed.w) + aSeed.x * 60.0));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    gl_PointSize = uPixels * 0.17 / gl_Position.w;
}`;

export const fireflyFragment = /* glsl */`
varying float vOn;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float glow = smoothstep(1.0, 0.0, r);
    gl_FragColor = vec4(mix(vec3(0.75, 0.95, 0.30), vec3(1.0, 1.0, 0.82), smoothstep(0.3, 0.0, r)), (glow * glow * 0.55 + smoothstep(0.26, 0.1, r)) * vOn);
}`;

/* The figure: a painting on a gently rounded surface. Its relief picture holds the two sideways parts of every fold's
   direction and how far a spot stands out, again as three grey parts below one another. */
const relief = /* glsl */`
uniform sampler2D uRelief;
float part(float k, vec2 uv) { return textureLod(uRelief, vec2(uv.x, (2.0 - k + clamp(uv.y, 0.003, 0.997)) / 3.0), 0.0).r; }`;

export const figureVertex = /* glsl */`
uniform float uTime, uDeep;
uniform vec3 uEye;
varying vec2 vUv;
${relief}
void main() {
    vUv = uv;
    vec3 p = position;
    float breath = sin(uTime * 1.35);
    p.y += breath * 0.0032 * smoothstep(0.0, 0.5, uv.y);
    p.x *= 1.0 + breath * 0.0035 * smoothstep(0.62, 0.3, uv.y);
    p.x += sin(uTime * 1.9 + uv.x * 17.0) * 0.0034 * smoothstep(0.86, 1.0, uv.y);      // the hair in the breeze
    // what stands out comes straight towards the resting eye: from there the painting is exactly as painted, only moving shows its depth
    vec3 world = mix((modelMatrix * vec4(p, 1.0)).xyz, uEye, part(2.0, uv) * uDeep);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

export const figureFragment = (eyes) => /* glsl */`
uniform sampler2D uPicture, uLids;
uniform float uBlink, uTime, uShow;
uniform vec3 uSky, uKey, uRim;
varying vec2 vUv;
${relief}
void main() {
    vec4 paint = texture2D(uPicture, vUv);
    if (paint.a * uShow < 0.004) discard;
    vec4 eyes = vec4(${eyes.map((v) => v.toFixed(5)).join(', ')});
    vec2 lidUv = (vUv - eyes.xy) / (eyes.zw - eyes.xy);
    if (uBlink > 0.0 && lidUv.x > 0.0 && lidUv.x < 1.0 && lidUv.y > 0.0 && lidUv.y < 1.0)
        paint.rgb = mix(paint.rgb, textureLod(uLids, lidUv, 0.0).rgb, smoothstep(0.0, 0.10, lidUv.y - (lidUv.x - 0.5) * 0.26 - mix(0.94, 0.10, uBlink)));      // the head leans, so both lids come down along a slanted line
    vec2 n = vec2(part(0.0, vUv), part(1.0, vUv)) * 2.0 - 1.0;
    float out_ = part(2.0, vUv);
    float face = smoothstep(0.60, 0.66, vUv.y) * smoothstep(0.90, 0.82, vUv.y);        // the face keeps its painted light
    n *= 1.0 - face * 0.7;
    float left = clamp(0.5 - n.x * 0.75 + n.y * 0.25, 0.0, 1.0);
    vec3 colour = paint.rgb * (uSky + uKey * left);
    float edge = smoothstep(0.34, 0.02, out_) * clamp(0.35 + n.x * 0.9 + n.y * 0.5, 0.0, 1.0);
    colour += uRim * edge * (0.35 + paint.rgb * 0.65);
    gl_FragColor = vec4(colour, paint.a * uShow);
}`;

/* The name: polished gold letters that mirror the sky and the ground of the hour. */
export const letterVertex = /* glsl */`
varying vec3 vN, vP;
varying float vHigh, vFace;
void main() {
    vFace = normal.z;
    vHigh = position.y / 0.7 + 0.5;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vP = world.xyz;
    vN = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const letterFragment = /* glsl */`
uniform vec3 uTop, uLow, uGround;
uniform float uTime, uShow;
varying vec3 vN, vP;
varying float vHigh, vFace;
void main() {
    vec3 n = normalize(vN), eye = normalize(cameraPosition - vP), r = reflect(-eye, n);
    float face = smoothstep(0.80, 0.97, vFace);
    float up = r.y + sin(vP.x * 5.0 + uTime * 0.4) * 0.05 + (vP.y * 0.9 + sin(vP.x * 2.1) * 0.12) * face * 0.35;
    vec3 seen = mix(uGround, uLow, smoothstep(-0.42, 0.03, up));
    seen = mix(seen, uTop, smoothstep(0.05, 0.62, up));
    seen += uLow * exp(-abs(up - 0.03) * 16.0) * 0.55;
    // the face is hammered gold leaf, bright above and deep below; the sides mirror the garden
    vec3 leaf = mix(vec3(0.90, 0.47, 0.13), vec3(1.0, 0.86, 0.50), smoothstep(0.0, 0.62, vHigh));
    leaf = mix(leaf, vec3(1.0, 0.95, 0.78), smoothstep(0.66, 1.05, vHigh));
    vec3 colour = mix(vec3(0.80, 0.42, 0.13) * (seen * 0.72 + 0.06), leaf * (0.80 + seen * 0.24), face);
    float shine = max(dot(r, normalize(vec3(-0.45, 0.62, 0.64))), 0.0);
    colour += vec3(1.0, 0.94, 0.80) * (pow(shine, 26.0) * 0.45 + pow(1.0 - max(dot(n, eye), 0.0), 3.0) * 0.35);
    float gleam = pow(0.5 + 0.5 * sin(vP.x * 1.5 + vP.y * 1.2 - uTime * 0.8), 46.0);
    colour += vec3(1.0, 0.93, 0.74) * gleam * 0.6;
    gl_FragColor = vec4(min(colour, vec3(1.0)), uShow);
}`;
