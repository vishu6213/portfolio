import {
    AdditiveBlending, BufferAttribute, BufferGeometry, Color, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh,
    MirroredRepeatWrapping, NoColorSpace, PerspectiveCamera, PlaneGeometry, Points, Scene, ShaderMaterial, Texture, Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three';
import { NAME } from '../../../data/profile';
import { castName } from './nameLetters';
import { byDaytime } from '../../../utils/daytime';
import { backFragment, backVertex, figureFragment, figureVertex, fireflyFragment, fireflyVertex, gardenFragment, gardenVertex, letterFragment, letterVertex, mistFragment, mistVertex, petalFragment, petalVertex } from './heroShaders';

// The camera each still picture was taken with
const WIDE = { fov: 60, aspect: 2.33364, map: '/images/hero-depth.webp', grid: [360, 154] };
const TALL = { fov: 84.23, aspect: 0.46154, map: '/images/hero-depth-tall.webp', grid: [180, 390] };
const FIGURE = { aspect: 866 / 720, far: 3, eyes: [0.3973, 0.6897, 0.5795, 0.7565] };
const LETTERS_FAR = 3.9;
const ANCHOR = 0.42, SPARE = 0.09, FORWARD = -0.5;      // SPARE: how much of the garden is there beyond the picture's edge

const LIGHT = byDaytime({
    morning: { glow: 0.05, glint: [0.5, 0.42, 0.36], mist: [1, 0.93, 0.9, 0.5], petal: [1, 0.97, 0.95], sky: [0.72, 0.68, 0.70], key: [0.36, 0.30, 0.22], rim: [0.55, 0.36, 0.26], dim: 0.86, top: [0.62, 0.62, 0.86], low: [1, 0.86, 0.72], ground: [0.36, 0.20, 0.16] },
    day: { glow: 0.03, glint: [0.5, 0.52, 0.5], mist: [1, 0.97, 0.98, 0.26], petal: [1, 1, 1], sky: [0.76, 0.78, 0.84], key: [0.30, 0.27, 0.20], rim: [0.30, 0.26, 0.24], dim: 0.84, top: [0.42, 0.68, 1], low: [1, 0.95, 0.86], ground: [0.34, 0.20, 0.12] },
    evening: { glow: 0.08, glint: [0.7, 0.42, 0.2], mist: [1, 0.72, 0.56, 0.34], petal: [1, 0.86, 0.80], sky: [0.60, 0.50, 0.54], key: [0.46, 0.28, 0.12], rim: [0.75, 0.36, 0.14], flies: 26, dim: 0.88, top: [0.66, 0.40, 0.66], low: [1, 0.72, 0.42], ground: [0.32, 0.12, 0.12] },
    night: { glow: 0.10, glint: [0.32, 0.38, 0.55], mist: [0.52, 0.60, 0.88, 0.26], petal: [0.74, 0.70, 0.92], sky: [0.42, 0.45, 0.64], key: [0.44, 0.28, 0.14], rim: [0.34, 0.44, 0.80], flies: 44, dim: 0.95, top: [0.34, 0.44, 0.86], low: [1, 0.80, 0.54], ground: [0.22, 0.09, 0.14] },
});

const load = async (url, mip = false) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const texture = new Texture(image);
    texture.colorSpace = NoColorSpace;
    texture.generateMipmaps = mip;
    texture.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter;
    texture.needsUpdate = true;
    return texture;
};
const seeds = (count, first) => {                        // the same scatter on every visit
    let s = first;
    const next = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    return new Float32Array(count * 4).map(next);
};
const smooth = (x) => { const t = Math.min(Math.max(x, 0), 1); return t * t * (3 - 2 * t); };
const settle = (x) => 1 - (1 - Math.min(Math.max(x, 0), 1)) ** 4;

/**
 * The quick view's hero: the garden's still picture given back its depth, with moving water, wind, petals and the figure
 * in front. `box` is watched for its size, `scroller` for the pointer. Calls `onReady` with the first picture on screen.
 */
export const createHero = async ({ canvas, box, scroller, picture, onReady, signal }) => {
    const view = picture.includes('-tall') ? TALL : WIDE;
    const [still, behind, map, body, relief, lids] = await Promise.all([load(picture, true), load(picture.replace('.webp', '-back.webp')), load(view.map), load('/images/hero-bust.webp', true), load('/images/hero-bust-relief.webp'), load('/textures/corridor/sakura/hero_blink.webp')]);
    if (signal.aborted) return;
    for (const one of [still, behind]) one.wrapS = one.wrapT = MirroredRepeatWrapping;

    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' });
    still.anisotropy = body.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const scene = new Scene(), camera = new PerspectiveCamera(view.fov, view.aspect, 0.3, 320);
    const high = Math.tan((view.fov * Math.PI) / 360), tan = new Vector2(high * view.aspect, high);
    const time = { value: 0 }, blow = { value: 0 }, seen = { value: new Vector2() }, shift = { value: new Vector2() };
    const add = (Kind, geometry, options, order) => {
        const mesh = new Kind(geometry, new ShaderMaterial(options));
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        scene.add(mesh);
        return mesh;
    };

    const sheet = (across, along) => {
        const geometry = new PlaneGeometry(1, 1, across, along), { array } = geometry.attributes.uv;
        for (let i = 0; i < array.length; i++) array[i] = array[i] * (1 + SPARE * 2) - SPARE;
        return geometry;
    };
    const texels = { value: new Vector2() }, screen = { value: new Vector2(1, 1) };
    add(Mesh, sheet(...view.grid.map((n) => n >> 1)), { vertexShader: backVertex, fragmentShader: backFragment, uniforms: { uPicture: { value: behind }, uMap: { value: map }, uTan: { value: tan }, uScreen: screen, uDim: { value: LIGHT.dim } } }, -1);
    add(Mesh, sheet(...view.grid), {
        transparent: true, vertexShader: gardenVertex, fragmentShader: gardenFragment, uniforms: { uPicture: { value: still }, uMap: { value: map }, uTan: { value: tan }, uSize: texels, uScreen: screen, uDim: { value: LIGHT.dim }, uTime: time, uGlow: { value: LIGHT.glow }, uGlint: { value: new Color(...LIGHT.glint) } } }, 0);

    [[-10, 3.2, -1.7, 0.75], [-19, 4.6, -1.2, 1]].forEach(([z, tall, y, much], i) => {
        const [r, g, b, a] = LIGHT.mist, mist = add(Mesh, new PlaneGeometry(1, 1), {
            vertexShader: mistVertex, fragmentShader: mistFragment, transparent: true, depthWrite: false,
            uniforms: { uColour: { value: new Vector4(r, g, b, a * much) }, uTime: time, uSeed: { value: i * 7.3 } },
        }, 1);
        mist.position.set(0, y, z);
        mist.scale.set(-z * tan.x * 2.6, tall, 1);
    });

    const petal = new PlaneGeometry(1, 1, 4, 4);
    const petals = (count, first, depths, size, soft, order) => {
        const geometry = new InstancedBufferGeometry();
        geometry.index = petal.index;
        geometry.setAttribute('position', petal.attributes.position);
        geometry.setAttribute('uv', petal.attributes.uv);
        geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds(count, first), 4));
        geometry.instanceCount = count;
        add(Mesh, geometry, {
            vertexShader: petalVertex, fragmentShader: petalFragment, transparent: true, depthWrite: false, side: 2,
            uniforms: { uTan: seen, uDepths: { value: new Vector2(...depths) }, uShift: shift, uSize: { value: new Vector2(...size) }, uSoft: { value: soft }, uTint: { value: new Color(...LIGHT.petal) }, uTime: time, uBlow: blow },
        }, order);
    };
    petals(view === TALL ? 70 : 130, 11, [4, 17], [0.075, 0.15], 0.02, 2);
    petals(view === TALL ? 5 : 9, 77, [1.7, 2.7], [0.05, 0.08], 0.24, 4);

    const pixels = { value: 1 };
    if (LIGHT.flies) {
        const flies = new BufferGeometry();
        flies.setAttribute('position', new BufferAttribute(new Float32Array(LIGHT.flies * 3), 3));
        flies.setAttribute('aSeed', new BufferAttribute(seeds(LIGHT.flies, 5), 4));
        add(Points, flies, { vertexShader: fireflyVertex, fragmentShader: fireflyFragment, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTan: { value: tan }, uTime: time, uPixels: pixels } }, 2);
    }

    const shape = new PlaneGeometry(FIGURE.aspect, 1, 72, 60).translate(0, 0.5, 0), blink = { value: 0 }, show = { value: 0 };
    const figure = add(Mesh, shape, {
        vertexShader: figureVertex, fragmentShader: figureFragment(FIGURE.eyes), transparent: true, depthWrite: false, depthTest: false,
        uniforms: {
            uPicture: { value: body }, uRelief: { value: relief }, uLids: { value: lids }, uBlink: blink, uTime: time, uShow: show, uDeep: { value: 0.06 }, uEye: { value: new Vector3(0, 0, FORWARD) },
            uSky: { value: new Color(...LIGHT.sky) }, uKey: { value: new Color(...LIGHT.key) }, uRim: { value: new Color(...LIGHT.rim) },
        },
    }, 3);
    const stand = { x: 0, y: 0, size: 1 };

    const words = castName(NAME), lettersShown = { value: 0 };
    const gold = new ShaderMaterial({
        vertexShader: letterVertex, fragmentShader: letterFragment, transparent: true,
        uniforms: { uTime: time, uShow: lettersShown, uTop: { value: new Color(...LIGHT.top) }, uLow: { value: new Color(...LIGHT.low) }, uGround: { value: new Color(...LIGHT.ground) } },
    });
    const letters = words.flatMap(({ letters: row }, line) => row.map(({ geometry, x }) => {
        const mesh = new Mesh(geometry, gold);
        mesh.renderOrder = 2.5;
        mesh.frustumCulled = false;
        scene.add(mesh);
        return { mesh, line, x, home: new Vector3(), px: 0, py: 0, size: 1, out: 0, outV: 0, rx: 0, rxV: 0, ry: 0, ryV: 0 };
    }));

    const fit = () => {
        const w = box.clientWidth, h = box.clientHeight, whole = Math.max(h * 1.07, w / view.aspect), dpr = Math.min(window.devicePixelRatio, 2);
        if (!w || !h) return;
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        const left = (whole * view.aspect - w) / 2, top = (whole - h) * ANCHOR;
        camera.setViewOffset(whole * view.aspect, whole, left, top, w, h);
        texels.value.set(whole * view.aspect * dpr, whole * dpr);
        pixels.value = (whole * dpr) / high;
        // the part of the world that is on screen, for one metre of distance
        seen.value.set((w / whole) * high, (h / whole) * high);
        const middle = (1 - ((top + h / 2) / whole) * 2) * high;
        shift.value.set(0, middle * 6);
        // Everything in front is laid out in the page's own pixels and carried to its distance
        const place = (px, py, far, to) => to.set((((left + px) / (whole * view.aspect)) * 2 - 1) * tan.x * far, (1 - ((top + py) / whole) * 2) * high * far, FORWARD - far);
        const metre = (far) => (2 * high * far) / whole;
        const phone = w < 720, side = phone ? 24 : Math.max(34, w * 0.066), [first, last] = words;
        const size = Math.min((w - side * 2) / first.width, h * 0.33), tall = size * 0.7, y1 = (phone ? 66 : 74) + tall / 2;
        const small = phone ? size : Math.min(size * 0.74, (w * 0.5 - side - h * 0.17) / last.width);
        const y2 = phone ? y1 + tall * 1.52 : y1 + tall / 2 + h * 0.055 + small * 0.35;
        const lines = [{ size, x: w / 2, y: y1 }, { size: small, x: phone ? w / 2 : w - side - (small * last.width) / 2, y: y2 }];
        letters.forEach((one) => {
            const line = lines[one.line];
            one.size = line.size * metre(LETTERS_FAR);
            one.px = line.x + one.x * line.size;
            one.py = line.y;
            place(one.px, one.py, LETTERS_FAR, one.home);
        });
        const crown = phone ? y2 + tall * 0.62 : y1 + tall * 0.34, bust = phone ? Math.min(h * 0.56, w * 1.12) : (h - crown) * 1.075;
        const foot = place(w / 2, phone ? crown + bust : h * 1.0 + bust * 0.06, FIGURE.far, new Vector3());
        stand.x = foot.x;
        stand.y = foot.y;
        stand.size = bust * metre(FIGURE.far);
        screen.value.set(w * dpr, h * dpr);
    };

    const aim = new Vector2(), at = new Vector2();
    const hand = new Vector2(-9999, -9999);
    let push = 0, visible = true, frame = 0, last = 0, clock = 0, nextBlink = 2.2;
    const draw = (now) => {
        frame = requestAnimationFrame(draw);
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        clock += dt;
        time.value = clock;
        at.lerp(aim, 1 - Math.exp(-dt * 3.2));
        push *= Math.exp(-dt * 1.6);
        blow.value += push * dt;
        const away = Math.min(scroller.scrollTop / Math.max(box.clientHeight, 1), 1), come = smooth(clock / 3.4);
        const x = at.x * 0.24 + Math.sin(clock * 0.23) * 0.13 * come, y = -at.y * 0.09 + Math.sin(clock * 0.31 + 1) * 0.045 * come + away * 0.55;
        camera.position.set(x, y, FORWARD * come - away * 0.5);
        camera.rotation.set(-y / 14, x / 14, 0);
        lettersShown.value = smooth((clock - 0.15) / 0.5);
        letters.forEach((one, i) => {
            const dx = one.px - hand.x, dy = one.py - hand.y, near = Math.max(1 - Math.hypot(dx, dy) / 190, 0), rise = settle((clock - 0.2 - i * 0.05) / 1.1);
            const swing = (value, speed, goal) => (goal - value) * 85 * dt - speed * 7.5 * dt;
            one.outV += swing(one.out, one.outV, near * 0.34);
            one.rxV += swing(one.rx, one.rxV, near * Math.max(-1, Math.min(1, dy / 90)) * 0.5);
            one.ryV += swing(one.ry, one.ryV, Math.round(one.ry / (Math.PI * 2)) * Math.PI * 2 - near * Math.max(-1, Math.min(1, dx / 90)) * 0.75);
            one.out += one.outV * dt; one.rx += one.rxV * dt; one.ry += one.ryV * dt;
            const { mesh, home } = one;
            mesh.position.set(home.x * (1 + away * 0.5), home.y - (1 - rise) * one.size * 1.4 + Math.sin(clock * 1.1 - i * 0.5) * one.size * 0.012 + away * (0.2 + (i % 3) * 0.16), home.z + one.out + away * (i % 4) * 0.12);
            mesh.rotation.set(one.rx + (home.y / LETTERS_FAR) * 0.62 - (1 - rise) * 1.5 + away * ((i % 5) - 2) * 0.3, one.ry + home.x / LETTERS_FAR * 0.62 * -1 + Math.sin(clock * 0.8 - i * 0.6) * 0.09, away * ((i % 3) - 1) * 0.3);
            mesh.scale.set(one.size, one.size, one.size * 0.72);
        });
        const up = settle((clock - 0.15) / 1.3);
        show.value = smooth((clock - 0.1) / 0.6);
        figure.scale.setScalar(stand.size);
        figure.position.set(stand.x + at.x * 0.03, stand.y - (1 - up) * stand.size * 0.2, FORWARD - FIGURE.far);
        figure.rotation.set(0, at.x * 0.06 + Math.sin(clock * 0.4) * 0.012 - (1 - up) * 0.25, 0);
        if (clock > nextBlink + 0.2) nextBlink = clock + 2.4 + ((clock * 7.31) % 3.2);
        blink.value = clock > nextBlink ? Math.sin(Math.min((clock - nextBlink) / 0.2, 1) * Math.PI) : 0;
        renderer.render(scene, camera);
    };
    const run = () => {
        cancelAnimationFrame(frame);
        frame = 0;
        if (!visible || signal.aborted) return;
        last = performance.now();
        frame = requestAnimationFrame(draw);
    };
    const point = (event) => {
        if (event.pointerType === 'touch') return;
        const x = (event.clientX / window.innerWidth) * 2 - 1;
        push = Math.max(-0.5, Math.min(0.5, push + (x - aim.x) * 0.35));      // the hand stirs the petals
        aim.set(x, (event.clientY / window.innerHeight) * 2 - 1);
        const { left, top } = box.getBoundingClientRect();
        hand.set(event.clientX - left, event.clientY - top);
    };
    const tap = (event) => {                                       // a tapped letter spins once around
        const { left, top } = box.getBoundingClientRect();
        letters.forEach((one, i) => { if (Math.hypot(one.px - event.clientX + left, one.py - event.clientY + top) < 95) one.ryV += i % 2 ? 26 : -26; });
    };
    const sized = new ResizeObserver(() => { fit(); if (frame) renderer.render(scene, camera); });
    const watched = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (frame !== 0 || visible) run(); }, { root: scroller });
    signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame);
        sized.disconnect();
        watched.disconnect();
        gold.dispose();
        scene.traverse(({ geometry, material }) => { geometry?.dispose(); material?.dispose(); });
        [still, behind, map, body, relief, lids].forEach((one) => one.dispose());
        renderer.dispose();
        renderer.forceContextLoss();
    }, { once: true });

    fit();
    await renderer.compileAsync(scene, camera);
    if (signal.aborted) return;
    renderer.render(scene, camera);
    onReady();
    scroller.addEventListener('pointermove', point, { passive: true, signal });
    scroller.addEventListener('click', tap, { signal });
    sized.observe(box);
    watched.observe(box);
};
