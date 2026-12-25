import * as THREE from 'three';

const VERTEX = /* glsl */`
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Match the tone mapping and colour space of the surrounding basic materials
const OUTPUT = /* glsl */`
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

/*
 * The artwork has its light and halo painted in, and the brightest part of each
 * pane is a transparent hole. The glass is therefore repainted here, per lantern,
 * so it can be lit or dark. Coordinates are pixels of the 1024px image, y down.
 */
const LAMP_FRAGMENT = /* glsl */`
uniform sampler2D map;
uniform vec2 uLevel;
uniform vec2 uHover;
uniform float uTime;
varying vec2 vUv;

float edge(vec2 p, vec2 a, vec2 b) {
    vec2 d = b - a;
    return (d.x * (p.y - a.y) - d.y * (p.x - a.x)) / length(d);
}

// signed distance-ish to a convex pane (clockwise on screen), positive inside
float paneTop(vec2 p) {
    float m = edge(p, vec2(427., 199.), vec2(468., 186.));
    m = min(m, edge(p, vec2(468., 186.), vec2(556., 186.)));
    m = min(m, edge(p, vec2(556., 186.), vec2(601., 198.)));
    m = min(m, edge(p, vec2(601., 198.), vec2(567., 317.)));
    m = min(m, edge(p, vec2(567., 317.), vec2(538., 313.)));
    m = min(m, edge(p, vec2(538., 313.), vec2(482., 313.)));
    m = min(m, edge(p, vec2(482., 313.), vec2(455., 317.)));
    return min(m, edge(p, vec2(455., 317.), vec2(427., 199.)));
}

float paneSide(vec2 p) {
    float m = edge(p, vec2(644., 515.), vec2(668., 508.));
    m = min(m, edge(p, vec2(668., 508.), vec2(718., 508.)));
    m = min(m, edge(p, vec2(718., 508.), vec2(743., 515.)));
    m = min(m, edge(p, vec2(743., 515.), vec2(724., 591.)));
    m = min(m, edge(p, vec2(724., 591.), vec2(710., 588.)));
    m = min(m, edge(p, vec2(710., 588.), vec2(677., 588.)));
    m = min(m, edge(p, vec2(677., 588.), vec2(662., 591.)));
    return min(m, edge(p, vec2(662., 591.), vec2(644., 515.)));
}

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
    vec2 px = vec2(vUv.x, 1.0 - vUv.y) * 1024.0;
    vec2 uv = vUv;

    // vine and grass sway in a light breeze
    float low = smoothstep(600.0, 700.0, px.y) * (1.0 - smoothstep(940.0, 990.0, px.y));
    if (low > 0.0) {
        vec2 moved = uv + vec2(sin(uTime * 1.6 + px.y * 0.045 + px.x * 0.02) * 0.0035 * low, 0.0);
        vec4 a = texture2D(map, uv);
        vec4 b = texture2D(map, moved);
        bool leafA = a.a > 0.3 && a.g > a.r * 1.08 && a.g > a.b * 1.15;
        bool leafB = b.a > 0.3 && b.g > b.r * 1.08 && b.g > b.b * 1.15;
        if (leafA || leafB) uv = moved;
    }

    vec4 tex = texture2D(map, uv);
    vec3 srgb = pow(max(tex.rgb, 0.0), vec3(1.0 / 2.2));
    float warm = smoothstep(0.12, 0.3, srgb.r - srgb.b) * smoothstep(0.42, 0.6, luma(srgb));

    bool isTop = px.y < 420.0;
    float level = isTop ? uLevel.x : uLevel.y;
    float hover = isTop ? uHover.x : uHover.y;
    float inside = smoothstep(-1.0, 1.5, isTop ? paneTop(px) : paneSide(px));

    vec4 color = tex;

    // painted halo outside the frame fades with the bulb
    vec2 centre = isTop ? vec2(513.0, 250.0) : vec2(694.0, 548.0);
    float near = 1.0 - smoothstep(0.9, 1.0, length((px - centre) / (isTop ? vec2(125.0, 95.0) : vec2(88.0, 75.0))));
    color.a *= 1.0 - warm * near * (1.0 - inside) * (1.0 - 0.55 * clamp(level, 0.0, 1.0));

    if (inside > 0.0) {
        // ink lines and ironwork stay, everything warm or missing is glass
        float ink = tex.a * (1.0 - smoothstep(0.3, 0.55, luma(srgb)));
        vec2 q = (px - centre) / (isTop ? vec2(62.0, 68.0) : vec2(40.0, 44.0));
        float core = exp(-dot(q, q) * 1.6);

        vec3 lit = mix(vec3(0.85, 0.30, 0.03), vec3(1.0, 0.86, 0.45), core);
        lit = mix(lit, tex.rgb * 1.08, tex.a * 0.45 * (1.0 - core));
        float streak = smoothstep(0.55, 0.95, sin((px.x + px.y) * 0.09));
        vec3 dark = vec3(0.022, 0.032, 0.055) + vec3(0.05, 0.075, 0.11) * streak * (1.0 - core * 0.6);

        vec3 glass = mix(dark, lit, clamp(level, 0.0, 1.0));
        glass += vec3(0.12, 0.09, 0.04) * max(level - 1.0, 0.0) * 4.0;
        glass += vec3(0.10, 0.065, 0.02) * hover;
        glass = mix(glass, tex.rgb * 0.35, ink);

        color = mix(color, vec4(glass, 1.0), inside);
    }

    // iron catches less light when the lamp is off
    float ambient = clamp(max(uLevel.x, uLevel.y * 0.8), 0.0, 1.0);
    color.rgb *= mix(mix(vec3(0.5, 0.56, 0.72), vec3(1.0), ambient), vec3(1.0), inside);

    if (color.a < 0.01) discard;
    gl_FragColor = color;
    ${OUTPUT}
}
`;

export const createLampMaterial = (source) => {
    // R3F only tags textures as sRGB when they go through a `map` prop, not a uniform
    const map = source.clone();
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    map.needsUpdate = true;

    return new THREE.ShaderMaterial({
    uniforms: {
        map: { value: map },
        uLevel: { value: new THREE.Vector2(1, 1) },
        uHover: { value: new THREE.Vector2(0, 0) },
        uTime: { value: 0 },
    },
    vertexShader: VERTEX,
    fragmentShader: LAMP_FRAGMENT,
    transparent: true,
    depthWrite: false,
    });
};

/*
 * Soft radial light. `surface` multiplies what is already there (brick ink stays
 * dark, like real light); otherwise the glow is added on top, like haze.
 */
export const createGlowMaterial = ({ color, strength, falloff = 2.0, surface = false }) =>
    new THREE.ShaderMaterial({
        uniforms: {
            uColor: { value: new THREE.Color(color) },
            uStrength: { value: strength },
            uLevel: { value: 1 },
        },
        vertexShader: VERTEX,
        fragmentShader: /* glsl */`
            uniform vec3 uColor;
            uniform float uStrength, uLevel;
            varying vec2 vUv;
            void main() {
                float d = length(vUv - 0.5) * 2.0;
                float a = pow(clamp(1.0 - d, 0.0, 1.0), ${falloff.toFixed(2)}) * uStrength * uLevel;
                gl_FragColor = vec4(uColor * a, 1.0);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: surface ? THREE.DstColorFactor : THREE.OneFactor,
        blendDst: THREE.OneFactor,
    });

export const createFlameMaterial = (seed) => new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLevel: { value: 1 }, uSeed: { value: seed } },
    vertexShader: VERTEX,
    fragmentShader: /* glsl */`
        uniform float uTime, uLevel, uSeed;
        varying vec2 vUv;
        void main() {
            vec2 p = vUv - vec2(0.5, 0.32);
            float t = uTime + uSeed;
            float h = max(p.y, 0.0);
            p.x += (sin(t * 9.0 - p.y * 14.0) * 0.09 + sin(t * 15.3) * 0.04) * h;
            float stretch = 0.52 + 0.07 * sin(t * 11.0) + 0.04 * sin(t * 23.0);
            float width = p.y > 0.0 ? 0.2 * (1.0 - smoothstep(0.0, stretch, p.y)) : 0.2;
            float y = p.y < 0.0 ? p.y / 0.18 : 0.0;
            float d = length(vec2(p.x / max(width, 0.001), y));
            float body = 1.0 - smoothstep(0.55, 1.05, d);
            float core = 1.0 - smoothstep(0.1, 0.7, length(vec2(p.x / 0.1, (p.y - 0.03) / 0.17)));
            vec3 c = mix(vec3(1.0, 0.33, 0.02), vec3(1.0, 0.72, 0.18), body) * body;
            c = mix(c, vec3(1.0, 0.97, 0.82), core);
            float a = max(body, core) * clamp(uLevel, 0.0, 1.0);
            gl_FragColor = vec4(c, a);
            ${OUTPUT}
        }
    `,
    transparent: true,
    depthWrite: false,
});
