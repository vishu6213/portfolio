/* "Aurora raat" theme of the experience.
   Colours, skies and grades live here; main-*.js only calls into window.NightTheme.
   Loaded before the main bundle, so its shader strings can use the GLSL below. */
(() => {
  const phone = window.innerWidth < 768;

  // Which look a background gets (uMoodA / uMoodB in the background pass).
  const MOOD = { loaderGradient: 1, stage1Background1: 1, stage1Background2: 2, video: 3, stage2Background2: 4, stage3Background1: 5, stage3Glow: 6, sky: 7 };

  const uniforms = {
    uZTime: { value: 0 },
    uZNoise: { value: null },
    uZNebula: { value: null },
    uZNebulaOn: { value: 0 },
    uZGalaxy: { value: null },
    uZSpin: { value: 0 },
    uZRing: { value: 0 },
    uZHold: { value: 0 },
    uZIntro: { value: 0 },
    uZVoid: { value: 0 },
    uZPointer: { value: null },
    uZCool: { value: 0 },
    uZDawn: { value: 0 },
    uZDuskA: { value: 0 },
    uZDuskB: { value: 0 },
  };

  // textureLod, not texture2D: without gradients the unused looks are really skipped on Windows (D3D).
  const skies = /* glsl */ `
uniform float uZTime;
uniform sampler2D uZNoise;
uniform sampler2D uZNebula;
uniform float uZNebulaOn;
uniform sampler2D uZGalaxy;
uniform float uZSpin;
uniform float uZRing;
uniform float uZHold;
uniform float uZIntro;
uniform float uZVoid;
uniform vec2 uZPointer;
uniform float uMoodA;
uniform float uMoodB;

float zHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec3 zStars(vec2 p, float scale, float amount) {
  vec2 g = p * scale;
  vec2 id = floor(g);
  float r = zHash(id);
  if (r > amount) return vec3(0.0);
  vec2 o = vec2(zHash(id + 7.1), zHash(id + 3.7)) * 0.7 + 0.15;
  float d = length(fract(g) - o);
  float size = zHash(id + 11.3);
  float tw = 0.72 + 0.28 * sin(uZTime * (0.6 + 2.2 * size) + r * 90.0);
  float core = smoothstep(0.075 + 0.05 * size, 0.0, d);
  vec3 tint = mix(vec3(0.70, 0.80, 1.0), vec3(1.0, 0.86, 0.74), zHash(id + 5.5));
  return tint * core * core * tw * (0.25 + size * size * 1.5);
}
vec3 zNight(vec2 p) {
  vec2 q = p + uZPointer * 0.010;
  return zStars(q, 26.0, 0.30) + zStars(q + 4.3 + uZPointer * 0.012, 13.0, 0.16) * 1.3;
}
// Curtains of light: a soft-folded lower edge, fine vertical rays, slow fade upwards.
vec3 zAurora(vec2 p) {
  vec3 col = vec3(0.0);
  float t = uZTime;
  for (int i = 0; i < Z_CURTAINS; i++) {
    float f = float(i);
    float x = p.x * (0.92 + f * 0.13) + f * 2.7;
    float broad = textureLod(uZNoise, vec2(x * 0.085 + t * 0.0045, 0.11 + f * 0.29 + t * 0.0021), 0.0).r;
    float fold = textureLod(uZNoise, vec2(x * 0.24 + broad * 0.55 - t * 0.006, 0.43 + f * 0.17), 0.0).g;
    float rays = textureLod(uZNoise, vec2((x + p.y * (0.16 - 0.13 * f)) * 0.62 + fold * 0.55 + t * 0.008, 0.71 + f * 0.23 + p.y * 0.06 + t * 0.007), 0.0).b;
    float edge = 0.16 + f * 0.15 + (broad - 0.5) * 0.95 + (fold - 0.5) * 0.30;
    float h = p.y - edge;
    float curtain = smoothstep(-0.10, 0.05, h) * exp(-max(h, 0.0) * (4.4 - 2.4 * rays));
    float a = curtain * (0.30 + 1.15 * rays * rays) * smoothstep(0.22, 0.72, fold);
    vec3 tone = mix(vec3(0.05, 0.78, 0.62), vec3(0.10, 0.22, 0.90), smoothstep(0.03, 0.30, h));
    tone = mix(tone, vec3(0.46, 0.09, 0.62), smoothstep(0.26, 0.70, h));
    col += tone * a * (1.0 - 0.22 * f);
  }
  return col;
}
vec3 zNebula(vec2 zoomShift, float bright) {
  vec2 uv = vUv - 0.5;
  float asp = 1.728;
  uv *= uViewportAspect > asp ? vec2(1.0, asp / uViewportAspect) : vec2(uViewportAspect / asp, 1.0);
  float t = uZTime;
  uv = uv * (0.86 + 0.035 * sin(t * 0.05)) + zoomShift + uZPointer * 0.009 + vec2(sin(t * 0.031), cos(t * 0.024)) * 0.022;
  vec2 n = textureLod(uZNoise, uv * 0.55 + vec2(t * 0.0060, -t * 0.0042), 0.0).rg - 0.5;
  vec2 m = textureLod(uZNoise, uv * 0.8 + n * 0.1 - vec2(t * 0.0050, t * 0.0030), 0.0).gr - 0.5;
  vec3 c = textureLod(uZNebula, uv + 0.5 + (n + m) * 0.030, 0.0).rgb;
  float drift = 0.75 + 0.9 * (n.x + m.y + 0.3);
  return c * bright * drift * uZNebulaOn;
}
// The galaxy behind the ring: turns around the ring's own centre, inner stars a little faster.
vec3 zGalaxy(vec2 p) {
  p = (p - uZPointer * 0.006) * (1.0 - 0.42 * uZHold);
  float r = length(p);
  float a = uZSpin * (1.0 + 0.22 * exp(-r * 3.0));
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
  vec3 c = textureLod(uZGalaxy, clamp(q / 1.72 + 0.5, 0.0, 1.0), 0.0).rgb;
  float glow = exp(-r * 4.2) * (1.0 + 9.0 * uZHold * uZHold);
  c *= 1.0 + 1.1 * uZHold;
  return (c * (0.62 + 0.38 * uZRing) * smoothstep(0.02, 0.34, r) + vec3(0.050, 0.030, 0.120) * glow) * uZNebulaOn;
}
// One meteor every few seconds, each on its own path.
vec3 zMeteor(vec2 p) {
  float slot = uZTime / 6.5;
  float k = floor(slot);
  float f = fract(slot) * 7.0;
  if (f > 1.0) return vec3(0.0);
  vec2 from = vec2((zHash(vec2(k, 2.0)) - 0.35) * uViewportAspect * 0.8, 0.30 + 0.20 * zHash(vec2(k, 5.0)));
  vec2 dir = normalize(vec2(-1.0, -0.32 - 0.3 * zHash(vec2(k, 9.0))));
  vec2 d = p - (from + dir * f * 0.75);
  float along = dot(d, -dir);
  float side = abs(dot(d, vec2(-dir.y, dir.x)));
  float tail = smoothstep(0.26, 0.0, along) * step(0.0, along);
  return vec3(0.80, 0.86, 1.0) * tail * tail * smoothstep(0.0028, 0.0, side) * sin(f * 3.1416) * 1.4;
}
vec3 zMood(float mood, vec3 c) {
  if (mood < 0.5) return c;
  vec2 p = vec2((vUv.x - 0.5) * uViewportAspect, vUv.y - 0.5);
  if (mood < 2.5) {
    // 1: behind the ice / start of the page, 2: open night with the aurora
    float open = mood < 1.5 ? uZIntro : 1.0;
    vec3 low = vec3(0.060, 0.028, 0.170) * smoothstep(0.75, -0.65, p.y);
    vec3 night = mood < 1.5 ? c : vec3(0.0035, 0.0045, 0.016) + low * 0.55;
    night += zNebula(vec2(0.0, 0.10), 0.10) * open;
    night += (zNight(p) * smoothstep(-0.55, 0.25, p.y) + zMeteor(p)) * open;
    night += zAurora(vec2(p.x, p.y + 0.44)) * (mood < 1.5 ? 0.62 : 0.80) * open;
    return night;
  }
  if (mood < 3.5) {
    // 3: deep space; darkest in the middle, where hand and numbers are
    float r = length(p * vec2(0.62, 1.0));
    float dim = mix(0.34, 1.0, smoothstep(0.10, 0.80, r));
    return vec3(0.0035, 0.0035, 0.011) + zNebula(vec2(0.0), 0.56) * dim * vec3(0.86, 0.96, 1.12) + zNight(p) * 0.55 * dim + zMeteor(p) * 0.9;
  }
  if (mood < 4.5) {
    float l = dot(c, vec3(0.3, 0.6, 0.1));
    return l * mix(vec3(0.50, 0.42, 1.75), vec3(0.35, 0.95, 1.55), smoothstep(-0.6, 0.6, p.x + p.y));
  }
  if (mood < 5.5) {
    float l = dot(c, vec3(0.3, 0.6, 0.1));
    vec3 board = vec3(0.006, 0.008, 0.030) + l * vec3(0.38, 0.52, 1.45);
    float sweep = textureLod(uZNoise, vec2(p.x * 0.18 - uZTime * 0.012, p.y * 0.16 + uZTime * 0.006), 0.0).r;
    board += smoothstep(0.018, 0.10, l) * vec3(0.24, 0.42, 0.95) * smoothstep(0.42, 0.72, sweep) * 0.32;
    return board + vec3(0.050, 0.018, 0.110) * smoothstep(0.35, 0.8, sweep);
  }
  if (mood < 6.5) {
    float top = smoothstep(-0.35, 0.55, p.y);
    vec3 night = vec3(0.0035, 0.004, 0.014) + vec3(0.050, 0.020, 0.135) * top * top;
    night += zNebula(vec2(0.0, 0.16), 0.22) * (0.25 + 0.75 * top);
    return night + zAurora(vec2(p.x, p.y + 0.02)) * 0.42 * top + zNight(p) * 0.5;
  }
  return c;
}
vec3 zGarden(vec3 c) {
  float y = vUv.y;
  vec3 dusk = mix(vec3(1.02, 0.86, 1.02), vec3(1.20, 0.95, 0.80), smoothstep(0.12, 0.46, y));
  dusk = mix(dusk, vec3(1.02, 0.80, 1.06), smoothstep(0.52, 0.98, y));
  vec3 g = c * dusk;
  float l = dot(c, vec3(0.3, 0.6, 0.1));
  g += vec3(0.16, 0.055, 0.035) * smoothstep(0.30, 0.0, abs(y - 0.52)) * (0.4 + l);
  return g;
}
vec2 zBreeze(vec2 uv) {
  // the lake moves, the flowers sway a little, the sky stands still
  float lake = smoothstep(0.36, 0.24, uv.y);
  float a = textureLod(uZNoise, vec2(uv.x * 0.9 + uZTime * 0.012, uv.y * 3.2 - uZTime * 0.045), 0.0).g - 0.5;
  return vec2(a * 0.0110, a * 0.0045) * lake;
}
`;

  const grade = /* glsl */ `
uniform float uZTime;
uniform sampler2D uZNoise;
uniform float uZCool;
uniform float uZDawn;
uniform float uZDuskA;
uniform float uZDuskB;
vec3 zDusk(vec3 c, float on) {
  if (on < 0.5) return c;
  float n = textureLod(uZNoise, vec2(vUv.x * 0.22 + uZTime * 0.008, vUv.y * 0.20 - uZTime * 0.005), 0.0).r;
  float k = smoothstep(0.15, 0.85, vUv.x + (n - 0.5) * 0.9);
  return mix(vec3(0.145, 0.055, 0.60), vec3(0.62, 0.115, 0.34), k);
}
// Corner glow: bright over the white page and the garden, deep at night.
float zDuskLight(vec3 scene) {
  return mix(0.13, 1.0, smoothstep(0.02, 0.40, dot(scene, vec3(0.3, 0.6, 0.1))));
}
float zGrain(vec3 c) {
  return mix(0.10, 1.0, smoothstep(0.0, 0.30, dot(c, vec3(0.3, 0.6, 0.1))));
}
// The corner glow comes from a small packed picture: soften it so no squares show.
float zSoft(sampler2D t, vec2 uv, float a, float on) {
  if (on < 0.5) return a;
  vec2 o = vec2(0.012, 0.020);
  return (a + textureLod(t, uv + o, 0.0).a + textureLod(t, uv - o, 0.0).a + textureLod(t, uv + o * vec2(1.6, -1.0), 0.0).a + textureLod(t, uv + o * vec2(-1.0, 1.6), 0.0).a) * 0.2;
}
vec3 zGrade(vec3 c) {
  if (uZCool > 0.001) {
    // printed greens turn into night blue, flames and skin stay as they are
    float e = max(c.g - max(c.r, c.b), 0.0) * uZCool;
    c += e * vec3(-0.20, -1.00, 1.70);
  }
  if (uZDawn > 0.001) {
    float n = textureLod(uZNoise, vec2(vUv.x * 0.16 + uZTime * 0.006, vUv.y * 0.16 + uZTime * 0.003), 0.0).r;
    float y = clamp(vUv.y + (n - 0.5) * 0.8, 0.0, 1.0);
    vec3 dawn = mix(vec3(1.0, 0.755, 0.640), vec3(1.0, 0.875, 0.840), smoothstep(0.0, 0.45, y));
    dawn = mix(dawn, vec3(0.715, 0.700, 1.0), smoothstep(0.42, 1.0, y));
    float l = dot(c, vec3(0.3, 0.6, 0.1));
    c = min(c, vec3(1.0 + 0.09 * uZDawn) + (1.0 - uZDawn) * 8.0);
    c *= mix(vec3(1.0), dawn, uZDawn * smoothstep(0.02, 0.55, l));
  }
  return c;
}
`;

  // Titles: deep teal ink becomes indigo-to-plum, mint becomes pearl and champagne.
  // uZInk: 0 = keep the title's own brightness, 1 = always light (titles over the night sky).
  const ink = /* glsl */ `
uniform float uZInk;
vec4 zInk(vec4 t) {
  if (t.a < 0.004) return t;
  vec3 c = max(t.rgb / t.a, 0.0);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float green = clamp((min(c.g, 1.0) - c.r) / max(c.g, 0.02), 0.0, 1.0);
  float x = vUv.x;
  vec3 dark = mix(vec3(0.050, 0.030, 0.235), vec3(0.300, 0.030, 0.165), smoothstep(0.1, 0.9, x)) * (0.45 + l * 4.0);
  vec3 light = mix(vec3(1.0, 0.845, 0.74), vec3(0.80, 0.77, 1.0), smoothstep(0.1, 0.9, x)) * (0.30 + l * 0.85);
  vec3 pearl = mix(vec3(1.0, 0.93, 0.84), vec3(0.82, 0.80, 1.0), smoothstep(0.0, 1.0, x)) * 0.92;
  c = mix(c, mix(dark, light, smoothstep(0.16, 0.42, l)), smoothstep(0.03, 0.22, green));
  return vec4(mix(c, pearl, uZInk) * t.a, t.a);
}
`;

  // The red-lit hand: red light becomes violet moonlight, neutral highlights stay warm.
  const hand = /* glsl */ `
vec3 zHand(vec3 c) {
  vec3 m = vec3(
    dot(c, vec3(0.40, 0.48, 0.12)),
    dot(c, vec3(0.15, 0.78, 0.07)),
    dot(c, vec3(0.98, 0.02, 0.00)));
  float hot = smoothstep(0.18, 0.85, c.r) * smoothstep(0.02, 0.30, c.g);
  float l = dot(m, vec3(0.3, 0.6, 0.1));
  m = mix(m, vec3(l) * vec3(0.92, 0.90, 1.35), 0.30);
  return m * 1.12 + vec3(0.40, 0.17, 0.06) * hot;
}
`;

  // Pieces of the breaking picture: dark crystal with pearl and violet light on the facets.
  const shard = /* glsl */ `
vec4 zShard(vec3 normal, vec3 pos, vec2 uv) {
  vec3 n = normalize(gl_FrontFacing ? normal : -normal);
  vec3 v = normalize(-pos);
  float rim = pow(1.0 - abs(dot(n, v)), 1.5);
  float tilt = n.x * 0.55 + n.y * 0.45 + (uv.x + uv.y) * 0.18;
  vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (vec3(0.04, 0.36, 0.64) + tilt * 0.9 + rim * 0.5));
  // still facing us: dark, like the faded picture; light comes as a piece turns
  float turn = smoothstep(0.004, 0.42, 1.0 - abs(n.z));
  vec3 c = mix(vec3(0.030, 0.016, 0.110), vec3(0.120, 0.060, 0.360), smoothstep(-0.7, 0.8, tilt));
  c += rainbow * vec3(0.52, 0.42, 0.85) * (0.04 + 0.55 * rim);
  float shine = max(dot(n, normalize(vec3(-0.35, 0.55, 0.75))), 0.0);
  c += vec3(1.0, 0.93, 0.98) * (pow(shine, 40.0) * 0.55 + pow(shine, 8.0) * 0.07);
  c = mix(vec3(0.0015, 0.0010, 0.0050), c, turn);
  return vec4(c, 1.0);
}
`;

  // Seamless soft noise, three independent channels (r broad, g medium, b fine).
  function noiseData(size) {
    const out = new Uint8Array(size * size * 4);
    let seed = 20261225;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    [[4, 3], [6, 4], [16, 3]].forEach(([base, octaves], ch) => {
      const sum = new Float32Array(size * size);
      let amp = 1;
      for (let o = 0; o < octaves; o++, amp *= 0.5) {
        const n = base << o;
        const grid = Float32Array.from({ length: n * n }, rnd);
        for (let y = 0; y < size; y++) {
          const gy = (y / size) * n, y0 = gy | 0, ty = gy - y0, sy = ty * ty * (3 - 2 * ty);
          const r0 = y0 * n, r1 = ((y0 + 1) % n) * n;
          for (let x = 0; x < size; x++) {
            const gx = (x / size) * n, x0 = gx | 0, tx = gx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % n;
            const a = grid[r0 + x0] + (grid[r0 + x1] - grid[r0 + x0]) * sx;
            const b = grid[r1 + x0] + (grid[r1 + x1] - grid[r1 + x0]) * sx;
            sum[y * size + x] += (a + (b - a) * sy) * amp;
          }
        }
      }
      let lo = Infinity, hi = -Infinity;
      for (const v of sum) { if (v < lo) lo = v; if (v > hi) hi = v; }
      for (let i = 0; i < sum.length; i++) out[i * 4 + ch] = ((sum[i] - lo) / (hi - lo)) * 255;
    });
    for (let i = 3; i < out.length; i += 4) out[i] = 255;
    return out;
  }

  const COOL = new Set(['stage3', 'gate3to4']);
  const DAWN = new Set(['stage4', 'gate4to5', 'stage5']);
  const ease = (u, to, dt, speed) => { u.value += (to - u.value) * (1 - Math.exp(-dt * speed)); };
  const pointer = { x: 0, y: 0 };

  window.NightTheme = {
    MOOD, uniforms, ink, hand, grade, shard,
    skies: `#define Z_CURTAINS ${phone ? 2 : 3}\n${skies}`,

    /** Sharpest pixel ratio a slower machine gets: a pixel budget, so small windows never turn blurry. */
    ratio(desktop, touch) {
      const area = window.innerWidth * window.innerHeight;
      return Math.min(window.devicePixelRatio, 2, Math.max(1, Math.sqrt((phone ? touch : desktop) / area)));
    },
    /** "and that's Why / I had to Exist": left and right of the last button, until it is held. */
    ending(texture) {
      if (!texture) return [];
      const half = (x) => ({ texture, atlasUV: { offset: [x, 0], scale: [0.5, 1] }, aspect: 2148 / 1540, disappearAt: 1.2 });
      const scale = phone ? 0.3 : 0.285;
      return [
        { ...half(0), baseScale: scale, anchor: 'top-left', appearAt: 0.87 },
        { ...half(0.5), baseScale: scale, anchor: 'bottom-right', appearAt: 0.92 },
      ];
    },
    /** Marks a texture with the look it should get when used as a background. */
    tag(texture, key) {
      if (texture) texture.userData = { ...texture.userData, mood: MOOD[key] || 0, dusk: key === 'stage1Foreground1' };
      return texture;
    },
    assign(pass, slot, texture, isBackground) {
      const mark = (texture && texture.userData) || {};
      const u = pass.uniforms[isBackground ? `uMood${slot}` : `uZDusk${slot}`];
      if (u) u.value = isBackground ? mark.mood || 0 : +!!mark.dusk;
    },
    /** Stage 2: deep space, whatever texture the pass still holds. */
    night(pass) {
      pass.uniforms.uMoodA.value = MOOD.video;
      pass.uniforms.uProgress.value = 0;
    },
    init({ DataTexture, Vector2, repeat, linear, background, foreground, loader }) {
      const noise = new DataTexture(noiseData(256), 256, 256);
      noise.wrapS = noise.wrapT = repeat;
      noise.minFilter = noise.magFilter = linear;
      noise.needsUpdate = true;
      uniforms.uZNoise.value = noise;
      uniforms.uZNebula.value = uniforms.uZGalaxy.value = noise;
      uniforms.uZPointer.value = new Vector2();
      Object.assign(background.uniforms, uniforms, { uMoodA: { value: 0 }, uMoodB: { value: 0 } });
      Object.assign(foreground.uniforms, uniforms);
      const photo = (key, name) => loader.loadAsset({ type: 'texture', key, path: `assets/theme/${name}.webp`, mipmaps: false });
      Promise.all([photo('nebula', 'nebula-2k'), photo('galaxy', 'galaxy')])
        .then(([nebula, galaxy]) => { uniforms.uZNebula.value = nebula; uniforms.uZGalaxy.value = galaxy; this._photos = true; })
        .catch(() => {});
      window.addEventListener('pointermove', (e) => {
        pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
        pointer.y = 1 - (e.clientY / window.innerHeight) * 2;
      }, { passive: true });
    },
    tick(timeline, time, delta) {
      const dt = Math.min(delta || 0, 0.1);
      const id = timeline && timeline.isActive && timeline.segments[timeline._activeIndex]?.id;
      uniforms.uZTime.value = time + 40;
      ease(uniforms.uZIntro, 1, dt, 0.9);
      ease(uniforms.uZNebulaOn, this._photos ? 1 : 0, dt, 1.2);
      ease(uniforms.uZCool, COOL.has(id) ? 1 : 0, dt, 5);
      ease(uniforms.uZDawn, DAWN.has(id) ? 1 : 0, dt, 2.2);
      ease(uniforms.uZVoid, COOL.has(id) ? 1 : 0, dt, 2);
      // holding the last button pulls you into the galaxy
      const hold = id === 'gate3to4' ? 1 : id === 'stage3' ? timeline.ctx._stage3HoldZoomT || 0 : 0;
      ease(uniforms.uZHold, hold, dt, 9);
      uniforms.uZSpin.value += dt * (0.035 + 1.5 * uniforms.uZHold.value);
      const ring = id === 'gate3to4' || (id === 'stage3' && (timeline.ctx._scrollProgress || 0) > 0.9);
      ease(uniforms.uZRing, ring ? 1 : 0, dt, 2);
      const p = uniforms.uZPointer.value;
      if (p) { p.x += (pointer.x - p.x) * (1 - Math.exp(-dt * 2.5)); p.y += (pointer.y - p.y) * (1 - Math.exp(-dt * 2.5)); }
    },
  };
})();
