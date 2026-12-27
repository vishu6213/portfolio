import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ENTRANCE_HIDE_Z } from './sakuraTheme';
import { breeze, gustGlsl } from './breeze';
import { WINDOWS, vec3 } from './corridorLooks';

const LENGTH = 2.60;
const PLEATS = 7;

/** Runs the clock of the wind; walking stirs the air, and the cloth swings back after it. */
export const CurtainClock = () => {
    const last = useRef({ z: null, speed: 0 });
    useFrame(({ clock, camera }, delta) => {
        breeze.uTime.value = clock.elapsedTime;
        const state = last.current;
        if (camera.position.z > ENTRANCE_HIDE_Z) return;
        const dt = Math.min(delta, 0.04);
        const walking = state.z === null ? 0 : THREE.MathUtils.clamp((camera.position.z - state.z) / Math.max(delta, 1e-3), -7, 7);
        state.z = camera.position.z;
        // a weak spring: pushed along by the visitor, then a few slow swings
        state.speed += ((walking * 0.055 - breeze.uPush.value) * 9 - state.speed * 2.1) * dt;
        breeze.uPush.value += state.speed * dt;
    });
    return null;
};

/* The cloth is worked out in the vertex shader from how it hangs: every point is reached by walking down from the
   rail and adding up the angle of the cloth on the way, so it never stretches. A gust arrives at the top first and
   runs down as a wave; the hem follows last and swings on. Pleats hang straight in calm air and open when it fills. */
const vertexShader = /* glsl */`
    attribute vec3 aPanel;      // width, side (1 or -1), seed
    uniform float uTime, uPush;
    varying vec2 vUv;
    varying float vWidth, vFold;
    varying vec3 vNormalW, vWorld;
    ${gustGlsl}

    vec3 hang(float u, float s, float place) {
        float seed = aPanel.z;
        float lee = u * 0.45 + seed * 0.2;
        const int STEPS = 7;
        float ds = s / float(STEPS);
        vec3 p = vec3(0.0);
        for (int i = 0; i < STEPS; i++) {
            float a = (float(i) + 0.5) * ds;
            float t = uTime - a * 0.62 - lee;
            float blow = gust(t, place);
            // light cloth: the lower part weighs less on the wind and rises further
            float lift = blow * (0.10 + 0.40 * a) * (0.80 + 0.34 * sin(u * 3.4 + seed * 5.0 + t * 0.35));
            lift += (0.10 + 0.24 * blow) * a * sin(t * 2.35 - a * 3.6 + u * 2.2 + seed * 4.0);
            lift += 0.09 * blow * a * a * sin(t * 5.1 - a * 7.5 - u * 5.0 + seed);
            lift += 0.05 * sin(t * 0.9 + seed * 3.0) * a;
            float aside = (0.10 * blow + 0.035) * a * sin(t * 1.35 - a * 2.2 + seed * 7.0) + (0.14 * blow - uPush * 0.9) * a;
            // gravity pulls the hem of a raised cloth down again
            lift = max(lift, -0.02) * (1.0 - 0.38 * smoothstep(0.55, 1.0, a) * blow);
            p += vec3(sin(aside), -cos(lift) * cos(aside), sin(lift)) * ds * ${LENGTH.toFixed(2)};
        }
        float full = gust(uTime - s * 0.62 - lee, place);
        float width = aPanel.x * (1.0 + 0.10 * s + 0.40 * full * s * s);
        float turn = u * ${(PLEATS * 2).toFixed(1)} * 3.14159 * aPanel.x + seed * 6.0;
        float wander = sin(s * 2.6 + u * 4.0 + seed * 9.0 + uTime * 0.25) * 0.75 * s;
        float depth = 0.052 * (1.0 - 0.38 * full * s) * (1.0 - 0.25 * s);
        p.x += (u * width + sin((turn + wander) * 2.0) * depth * 0.42) ;
        p.z += sin(turn + wander) * depth + 0.050 * s * sin(u * 5.2 + seed * 3.0 - uTime * 0.7 + s * 2.0);
        p.z = 0.115 + max(p.z, -0.035);
        p.x = (p.x - 0.0) * aPanel.y;
        return p;
    }

    void main() {
        vUv = uv;
        vWidth = aPanel.x;
        float u = uv.x, s = 1.0 - uv.y;
        vec4 rail = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float place = (modelMatrix * rail).z;
        vec3 p = hang(u, s, place);
        vec3 along = hang(u + 0.012, s, place) - p;
        vec3 down = hang(u, s + 0.02, place) - p;
        vec4 world = modelMatrix * (instanceMatrix * vec4(p, 1.0));
        vWorld = world.xyz;
        vNormalW = mat3(modelMatrix) * cross(down, along);
        gl_Position = projectionMatrix * viewMatrix * world;
    }`;

const fragmentShader = /* glsl */`
    varying vec2 vUv;
    varying float vWidth;
    varying vec3 vNormalW, vWorld;
    void main() {
        vec3 n = normalize(vNormalW);
        vec3 eye = normalize(cameraPosition - vWorld);
        float facing = abs(dot(n, eye));
        vec2 size = vec2(vWidth * 1.7, ${LENGTH.toFixed(2)});
        vec2 at = vUv * size;

        // the garden shines through the voile, the more the flatter it hangs against the light
        float through = pow(abs(dot(n, normalize(vec3(-0.92, 0.30, 0.26)))), 1.3);
        float room = 0.5 + 0.5 * dot(faceforward(n, -eye, n), normalize(vec3(0.3, 0.45, 0.84)));
        float bright = 0.20 + 0.62 * through + 0.34 * room;
        vec3 color = mix(vec3(0.86, 0.82, 0.82), vec3(1.0, 0.99, 0.97), clamp(bright, 0.0, 1.0));
        // the inside of a fold is in the shade of its neighbours
        color *= mix(vec3(0.87, 0.84, 0.85), vec3(1.0), smoothstep(0.05, 0.55, facing));
        color = mix(color, color * vec3(0.97, 0.92, 0.91), smoothstep(0.55, 0.0, vUv.y) * 0.5);

        // threads: seen only from close by
        vec2 thread = at * vec2(210.0, 190.0);
        float close = 1.0 - smoothstep(0.35, 0.9, max(fwidth(thread.x), fwidth(thread.y)));
        float weave = sin(thread.x * 3.1416) * sin(thread.y * 3.1416) * 0.5 * close;

        // more cloth lies one behind the other where it turns away
        float layers = 1.0 / max(facing, 0.12);
        float alpha = 1.0 - pow(0.36, layers);
        // sewn hem and side seams are two layers thick, the heading at the rail is gathered
        float edge = min(min(at.x, size.x - at.x), at.y);
        float hem = smoothstep(0.050, 0.040, edge);
        alpha = mix(alpha, 1.0 - (1.0 - alpha) * 0.66, max(hem, smoothstep(0.96, 0.985, vUv.y)));
        color *= 1.0 - 0.05 * hem + weave * 0.08;
        gl_FragColor = vec4(min(color, vec3(1.0)) * ${vec3(WINDOWS.paper)}, clamp(alpha + weave * 0.08, 0.0, 0.96));
        #include <colorspace_fragment>
    }`;

const cloth = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: breeze, vertexShader, fragmentShader,
});
// Laid down first, so only the front-most fold is painted; otherwise overlapping folds would blend triangle by
// triangle and leave jagged marks.
const clothDepth = cloth.clone();
clothDepth.uniforms = breeze;
clothDepth.colorWrite = false;
clothDepth.depthWrite = true;
clothDepth.fragmentShader = 'void main() { gl_FragColor = vec4(1.0); }';

/** A pair of voile curtains in every opening. `openings`: where each one starts and ends along the wall. */
export const Curtains = ({ openings, y }) => {
    const meshes = useRef([]);
    const count = openings.length * 2;
    const geometry = useMemo(() => {
        const g = new THREE.PlaneGeometry(1, 1, 44, 22);
        g.translate(0.5, 0.5, 0);
        const panels = new Float32Array(count * 3);
        openings.forEach(({ from, to }, i) => {
            const room = to - from;
            // never the same twice: one side is drawn a little wider than the other
            const wide = 0.27 + 0.05 * Math.sin(i * 2.3 + from), narrow = 0.17 + 0.04 * Math.sin(i * 1.7 + from * 2);
            panels.set([room * wide, 1, (i * 0.37 + 0.11) % 1, room * narrow, -1, (i * 0.61 + 0.53) % 1], i * 6);
        });
        g.setAttribute('aPanel', new THREE.InstancedBufferAttribute(panels, 3));
        return g;
    }, [openings, count]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    useEffect(() => {
        const matrix = new THREE.Matrix4();
        meshes.current.forEach((mesh) => {
            if (!mesh) return;
            openings.forEach(({ from, to }, i) => {
                mesh.setMatrixAt(i * 2, matrix.makeTranslation(from, y, 0));
                mesh.setMatrixAt(i * 2 + 1, matrix.makeTranslation(to, y, 0));
            });
            mesh.instanceMatrix.needsUpdate = true;
            mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3((openings[0].from + openings.at(-1).to) / 2, 0, 0.6), (openings.at(-1).to - openings[0].from) / 2 + 2.5);
        });
    }, [openings, y]);
    return [clothDepth, cloth].map((material, pass) => (
        <instancedMesh key={`${pass}-${count}`} ref={(el) => (meshes.current[pass] = el)} args={[null, null, count]} geometry={geometry} material={material} renderOrder={pass * 0.1} />
    ));
};
