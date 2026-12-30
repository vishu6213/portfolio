import * as THREE from 'three';
import { asReflection } from './economy';

/**
 * Gets things onto the GPU without freezing the page. A shader or texture that is first met while drawing
 * stops everything until it is compiled or decoded; here shaders are compiled by the driver in parallel,
 * pictures are decoded in a worker, and what is left is spread over many frames.
 */
const WARM_LAYER = 30;                        // render layer used only for the first draw of new objects
const COMPILE_TIMEOUT = 20000;

// a hidden tab gets no animation frames, but may well go on preparing
const frame = () => new Promise((resolve) => { if (document.hidden) setTimeout(resolve, 50); else requestAnimationFrame(resolve); });
const nextFrame = async () => { do await frame(); while (rush.held); };

/**
 * `on` while the picture of the garden covers the page: nothing moves yet, so everything may work at full speed.
 * `held` while the quick view is read: all of it waits.
 */
export const rush = { on: false, held: false };
const RUSH_BUDGET = 30;

/**
 * Waits until the GPU is through with what it was given. The clock of the page does not show that work: handed over too
 * quickly it piles up, and the next big shape then has to wait for all of it, half a second in one frame.
 */
const settled = async (gl) => {
    const context = gl.getContext(), fence = context.fenceSync?.(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return nextFrame();
    context.flush();
    for (let frames = 0; frames < 40; frames++) {
        await nextFrame();
        if (context.isContextLost() || context.getSyncParameter(fence, context.SYNC_STATUS) === context.SIGNALED) break;
    }
    context.deleteSync(fence);
};

/** Runs a generator a few milliseconds per frame and resolves with what it returns. */
export const inSteps = async (steps) => {
    const pace = createPace(4);
    for (;;) {
        const { done, value } = steps.next();
        if (done) return value;
        await pace();
    }
};

/**
 * await pace() between small steps: it waits for the next frame once `budget` ms of this one are used.
 * pace(pixels) counts what was sent to the GPU as well, whose work does not show on this clock.
 */
const STRIP = 262144;                          // pixels sent to the GPU in one go
const HEAVY_FRAME = 24;                        // ms; a frame this long means the device needs a breather
let preparing = 0;                              // how many share the time of a frame
const createPace = (budget, gl) => {
    let start = performance.now(), sent = 0;
    return async (pixels = 0) => {
        sent += pixels;
        const calm = budget < 10 && !rush.on;
        if (performance.now() - start < (rush.on ? RUSH_BUDGET : budget) / Math.max(1, preparing) && sent < STRIP * (rush.on ? 64 : calm ? 2 : 6)) return;
        const asked = performance.now();
        if (gl && !rush.on) await settled(gl); else await nextFrame();
        if (calm && performance.now() - asked > HEAVY_FRAME) await nextFrame();
        start = performance.now();
        sent = 0;
    };
};

// A photo never changes, but `copy.needsUpdate = true` on a clone of it makes three send the whole picture to the GPU
// again, although all copies share one. Only pictures that are not on the GPU yet, or were painted anew, are sent.
const isPhoto = (data) => data instanceof HTMLImageElement || (typeof ImageBitmap !== 'undefined' && data instanceof ImageBitmap);
Object.defineProperty(THREE.Texture.prototype, 'needsUpdate', {
    configurable: true,
    set(value) {
        if (value !== true) return;
        this.version++;
        if (this.source.version === 0 || !isPhoto(this.source.data)) this.source.needsUpdate = true;
    },
});

// ---- textures -----------------------------------------------------------------------------------------------

let worker = null, lastId = 0;
const waiting = new Map();
const decode = (texture) => {
    const url = texture.image?.currentSrc || texture.image?.src;
    if (!(texture.image instanceof HTMLImageElement) || !url || url.startsWith('data:')) return Promise.resolve({});
    if (!worker) {
        worker = new Worker(new URL('./decodeWorker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
        worker.onerror = () => { waiting.forEach((done) => done({})); waiting.clear(); };
    }
    return new Promise((resolve) => {
        const id = ++lastId, timer = setTimeout(() => { waiting.delete(id); resolve({}); }, 8000);
        waiting.set(id, (decoded) => { clearTimeout(timer); resolve(decoded); });
        worker.postMessage({ id, url, flipY: texture.flipY, premultiply: texture.premultiplyAlpha, strip: STRIP });
    });
};

const needsUpload = (gl, texture) => texture.version > 0 && !texture.isVideoTexture && !texture.isRenderTargetTexture && !texture.isDepthTexture
    && texture.image && gl.properties.get(texture).__version !== texture.version;

// Which photos the GPU already holds, by the settings that make it keep a separate copy
const onGpu = new WeakMap();
const look = (t) => [t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.internalFormat, t.format, t.type, t.generateMipmaps, t.premultiplyAlpha, t.flipY, t.unpackAlignment, t.colorSpace].join();
const held = (texture) => (onGpu.get(texture.source)?.get(look(texture)) ?? 0) > 0;
const note = (texture) => {
    const key = look(texture), looks = onGpu.get(texture.source) ?? new Map();
    onGpu.set(texture.source, looks);
    looks.set(key, (looks.get(key) ?? 0) + 1);
    const gone = () => { looks.set(key, looks.get(key) - 1); texture.removeEventListener('dispose', gone); };
    texture.addEventListener('dispose', gone);
};

const sending = new Set(), piece = new THREE.Texture(), at = new THREE.Vector2();
/** Uploads textures one by one; a few are decoded ahead in the worker meanwhile. */
const uploadTextures = async (gl, textures, pace) => {
    const upload = gl.userDataInitTexture ?? gl.initTexture;
    const list = textures.filter((texture) => needsUpload(gl, texture)), ahead = [];
    for (let i = 0; i < list.length; i++) {
        for (let k = i; k < Math.min(i + 4, list.length); k++) ahead[k] ??= held(list[k]) ? Promise.resolve({}) : decode(list[k]);
        const texture = list[i], { bitmap, strips, width, height } = await ahead[i];
        ahead[i] = null;
        if (needsUpload(gl, texture)) {                       // it may have been drawn meanwhile
            const picture = texture.source.data;
            if (strips) {
                // room for the whole picture first, then strip by strip
                texture.source.data = { width, height };
                texture.source.dataReady = false;
                upload.call(gl, texture);
                texture.source.data = picture;
                texture.source.dataReady = true;
                sending.add(texture);
                const { generateMipmaps } = texture;
                try {
                    for (let k = 0, y = 0; k < strips.length; k++) {
                        await pace(width * strips[k].height);
                        if (!gl.properties.get(texture).__webglTexture) break;                 // thrown away meanwhile
                        piece.source = new THREE.Source(strips[k]);
                        texture.generateMipmaps = generateMipmaps && k === strips.length - 1;
                        gl.copyTextureToTexture(piece, texture, null, at.set(0, y));
                        y += strips[k].height;
                    }
                } finally {
                    texture.generateMipmaps = generateMipmaps;
                    sending.delete(texture);
                }
            } else {
                if (bitmap) texture.source.data = bitmap;
                upload.call(gl, texture);
                texture.source.data = picture;
                await pace(bitmap || !held(texture) ? (texture.image?.width ?? 0) * (texture.image?.height ?? 0) : 0);
            }
            note(texture);
        }
        bitmap?.close();
        strips?.forEach((strip) => strip.close());
        await pace();
    }
    // another queue may be halfway through a picture that is needed here
    while (textures.some((texture) => sending.has(texture))) await nextFrame();
};

/**
 * drei's useTexture uploads everything it loaded in one go, which stops the page for up to a second.
 * This puts those uploads in a queue instead.
 */
export const queueTextureUploads = (gl) => {
    if (gl.userDataInitTexture) return;
    gl.userDataInitTexture = gl.initTexture;
    const queue = new Set();
    let running = false;
    gl.initTexture = (texture) => {
        queue.add(texture);
        if (running) return;
        running = true;
        queueMicrotask(async () => {
            const pace = createPace(3, gl);
            while (queue.size) {
                const batch = [...queue];
                queue.clear();
                await uploadTextures(gl, batch, pace);
            }
            running = false;
        });
    };
};

export const texturesOf = (material) => {
    const found = [];
    const look = (value) => {
        if (value?.isTexture) found.push(value);
        else if (Array.isArray(value)) value.forEach(look);
    };
    Object.values(material).forEach(look);
    if (material.uniforms) Object.values(material.uniforms).forEach((uniform) => look(uniform?.value));
    return found;
};

// ---- shaders ------------------------------------------------------------------------------------------------

const compiling = (gl) => gl.info.programs.reduce((count, program) => count + (program.isReady() ? 0 : 1), 0);

/** Resolves when the driver has finished every shader handed to it. */
export const shadersReady = async (gl) => {
    const start = performance.now();
    // not gl.compileAsync(): that never resolves if a material is disposed while it waits
    while (compiling(gl) && performance.now() - start < COMPILE_TIMEOUT) await nextFrame();
};

const drawables = (root) => {
    const list = [];
    root.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.material) list.push(o); });
    return list;
};

/** Whether every picture under `root` is on the GPU. */
export const picturesReady = (gl, root) => drawables(root).every((object) => [object.material].flat()
    .every((material) => texturesOf(material).every((texture) => !needsUpload(gl, texture) && !sending.has(texture))));

/** Draws a few objects into a single pixel, also hidden ones, so shapes and pipelines are on the GPU. */
const firstDraw = (gl, scene, camera, root, objects) => {
    const hidden = [], culled = [];
    for (let o = root; o; o = o.parent) if (!o.visible) hidden.push(o);
    root.traverse((o) => { if (!o.visible) hidden.push(o); });
    hidden.forEach((o) => { o.visible = true; });
    objects.forEach((o) => {
        o.layers.enable(WARM_LAYER);
        if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
    });
    const mask = camera.layers.mask, autoClear = gl.autoClear, background = scene.background, target = gl.getRenderTarget();
    camera.layers.set(WARM_LAYER);
    gl.autoClear = false;
    scene.background = null;
    gl.setRenderTarget(null);
    gl.setScissorTest(true);
    gl.setScissor(0, 0, 1, 1);
    try {
        gl.render(scene, camera);
    } finally {
        gl.setScissorTest(false);
        gl.setRenderTarget(target);
        gl.autoClear = autoClear;
        scene.background = background;
        camera.layers.mask = mask;
        objects.forEach((o) => o.layers.disable(WARM_LAYER));
        culled.forEach((o) => { o.frustumCulled = true; });
        hidden.forEach((o) => { o.visible = false; });
    }
};

/**
 * How many objects from `from` on may be drawn first in one frame. The driver finishes a shader when something is drawn
 * with it for the first time, and copies the shape then: so one new shader or one big shape at a time.
 */
const drawn = new WeakSet(), MANY_CORNERS = 60000;
const together = (gl, objects, from, most) => {
    let count = 0, corners = 0, fresh = 0;
    for (const object of objects.slice(from, from + most)) {
        const programs = [object.material].flat().map((material) => gl.properties.get(material).currentProgram).filter((program) => program && !drawn.has(program));
        corners += object.geometry?.attributes.position?.count ?? 0;
        fresh += programs.length;
        if (count && (corners > MANY_CORNERS || (fresh > 1 && programs.length))) break;
        programs.forEach((program) => drawn.add(program));
        count++;
    }
    return count;
};

const kept = new WeakSet();
/** Rooms are taken down and built again; their finished shaders stay for the next visit. */
const keepPrograms = (gl) => gl.info.programs.forEach((program) => {
    if (kept.has(program)) return;
    kept.add(program);
    program.usedTimes++;
});

/**
 * Prepares everything under `root`. budget: ms of each frame this may use.
 * atOnce: how many shaders the driver may work on at the same time.
 * `alive()` false stops it, for example because the objects are gone. onCompiled runs before the first draw.
 */
export const prepare = async (job) => {
    preparing++;
    try { await prepareNow(job); } finally { preparing--; }
};
const prepareNow = async ({ gl, scene, camera, root, budget = 4, atOnce = 3, alive = () => true, onCompiled }) => {
    const pace = createPace(budget, gl);
    const objects = drawables(root), materials = new Set(objects.flatMap((o) => o.material));

    for (const object of objects) {
        if (!alive()) return;
        gl.compile(object, camera, scene);
        await pace();
        // behind the loading screen everything may go to the driver at once; later that would starve the page
        while (!rush.on && compiling(gl) >= atOnce) await nextFrame();
    }
    keepPrograms(gl);
    await uploadTextures(gl, [...new Set([...materials].flatMap(texturesOf))], pace);
    await shadersReady(gl);
    await nextFrame();                        // draw only inside animation frames, or an empty canvas could flash up
    if (!alive()) return;
    onCompiled?.();
    for (let i = 0, few; i < objects.length; i += few) {
        few = rush.on ? 8 : together(gl, objects, i, budget < 10 ? 2 : 10);
        if (!alive()) return;
        firstDraw(gl, scene, camera, root, objects.slice(i, i + few).filter((o) => o.parent));
        if (rush.on) { await pace(); continue; }
        const asked = performance.now();
        await nextFrame();
        if (performance.now() - asked > HEAVY_FRAME) await settled(gl);
    }
    keepPrograms(gl);
};

/** Compiles the materials under `root` for drawing into `target` (null: the screen). Does not wait. */
export const compileFor = (gl, target, root, camera, scene = new THREE.Scene()) => {
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    gl.compile(root, camera, scene);
    gl.setRenderTarget(before);
};

/** The same for a reflection, a few at a time, while other things move. */
export const compileGently = async (gl, target, root, camera) => {
    for (const object of drawables(root)) {
        asReflection([object], () => compileFor(gl, target, object, camera));
        if (rush.on) continue;
        await nextFrame();
        while (compiling(gl) >= 3) await nextFrame();
    }
};
