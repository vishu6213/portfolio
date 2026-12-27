import { DirectionalLight, NeutralToneMapping, PMREMGenerator, PerspectiveCamera, Scene, Vector2, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const UNIT = 100;      // one unit of the scene is a hundred of the page's pixels
const FOV = 26;

/**
 * A small, see-through 3D stage lying over a part of the page. `build(stage)` fills it and returns { fit, update, tap, dispose }.
 * It only draws while its part of the page is on screen, and `hand` is the pointer in the scene's own units.
 */
export const createStage = async ({ canvas, box, scroller, build, onReady, signal }) => {
    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: false, powerPreference: 'high-performance' });
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 0.94;
    const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 1, 200), hand = new Vector2(9999, 9999);
    const pmrem = new PMREMGenerator(renderer), room = new RoomEnvironment(), light = pmrem.fromScene(room, 0.03);
    room.dispose();
    pmrem.dispose();
    scene.environment = light.texture;
    scene.environmentIntensity = 0.75;
    const sun = new DirectionalLight('#fff1dc', 2.2);
    sun.position.set(-4, 7, 8);
    scene.add(sun);

    const stage = { scene, camera, hand, width: 1, height: 1, phone: false };
    const made = build(stage);
    const fit = () => {
        const w = box.clientWidth, h = box.clientHeight;
        if (!w || !h) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(w, h, false);
        Object.assign(stage, { width: w / UNIT, height: h / UNIT, phone: window.innerWidth < 720 });
        camera.aspect = w / h;
        camera.position.z = stage.height / 2 / Math.tan((FOV * Math.PI) / 360);
        camera.updateProjectionMatrix();
        made.fit(stage);
    };
    let frame = 0, last = 0, clock = 0;
    const draw = (now) => {
        frame = requestAnimationFrame(draw);
        const dt = Math.min((now - last) / 1000, 0.034);
        last = now;
        clock += dt;
        made.update(clock, dt, stage);
        renderer.render(scene, camera);
    };
    const show = (visible) => {
        cancelAnimationFrame(frame);
        frame = 0;
        if (!visible || signal.aborted) return;
        last = performance.now();
        frame = requestAnimationFrame(draw);
    };
    const spot = ({ clientX, clientY }, to) => {
        const { left, top, width, height } = box.getBoundingClientRect();
        return to.set((clientX - left - width / 2) / UNIT, (top + height / 2 - clientY) / UNIT);
    };
    const sized = new ResizeObserver(() => { fit(); if (frame) renderer.render(scene, camera); });
    const watched = new IntersectionObserver(([entry]) => show(entry.isIntersecting), { root: scroller });
    signal.addEventListener('abort', () => {
        cancelAnimationFrame(frame);
        sized.disconnect();
        watched.disconnect();
        scene.traverse(({ geometry, material }) => { geometry?.dispose(); material?.map?.dispose(); material?.dispose(); });
        light.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
    }, { once: true });

    fit();
    made.update(0, 0, stage);
    await renderer.compileAsync(scene, camera);
    if (signal.aborted) return;
    renderer.render(scene, camera);
    onReady();
    scroller.addEventListener('pointermove', (event) => spot(event, hand), { passive: true, signal });
    scroller.addEventListener('pointerleave', () => hand.set(9999, 9999), { signal });
    scroller.addEventListener('pointerup', (event) => { if (event.pointerType === 'touch') hand.set(9999, 9999); }, { signal });
    box.parentElement.addEventListener('click', (event) => made.tap?.(spot(event, new Vector2())), { signal });
    sized.observe(box);
    watched.observe(box);
};
