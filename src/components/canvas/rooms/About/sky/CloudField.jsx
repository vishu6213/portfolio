import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FINENESS, cloudVolume } from './cloudVolume';
import { drawMirror, seenFrom } from './sea';
import { sky } from './skyLight';
import { useFlight } from './flight';

const { damp, clamp } = THREE.MathUtils;

const sheet = new THREE.BufferGeometry();
sheet.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const reach = { value: new THREE.Vector2() };

/* Lays the clouds over the picture. Their own mean depth goes into the depth test, so the plane and the birds
   pass in front of and behind them. */
const half = (picture, channel) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uPicture: picture, uDepth: cloudVolume.picture.depth, uBuffer: sky.uBuffer, uReach: reach },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
        uniform sampler2D uPicture, uDepth;
        uniform vec2 uBuffer, uReach;
        // the picture of the clouds is smaller than the screen: rounded in between, or its pixels show as steps
        vec4 smoothly(sampler2D map, vec2 uv) {
            vec2 size = vec2(textureSize(map, 0));
            vec2 p = uv * size - 0.5, f = fract(p);
            p -= f;
            vec2 a = f * f, b = a * f;
            vec2 w0 = (1.0 - 3.0 * f + 3.0 * a - b) / 6.0, w1 = (4.0 - 6.0 * a + 3.0 * b) / 6.0, w3 = b / 6.0, w2 = 1.0 - w0 - w1 - w3;
            vec2 g0 = w0 + w1, g1 = w2 + w3;
            vec2 h0 = (p - 0.5 + w1 / g0) / size, h1 = (p + 1.5 + w3 / g1) / size;
            return (texture2D(map, h0) * g0.x + texture2D(map, vec2(h1.x, h0.y)) * g1.x) * g0.y + (texture2D(map, vec2(h0.x, h1.y)) * g0.x + texture2D(map, h1) * g1.x) * g1.y;
        }
        void main() {
            vec2 uv = gl_FragCoord.xy / uBuffer;
            vec4 c = smoothly(uPicture, uv);
            if (c.a < 0.003) discard;
            float z = max(texture2D(uDepth, uv).${channel}, 0.2);
            z = mix(z, z * 0.93, smoothstep(12.0, 18.0, z));      // clouds already end at the rocks behind them; no second cut
            gl_FragDepth = clamp((uReach.x + uReach.y / z) * 0.5 + 0.5, 0.0, 0.9989);      // the mountains lie at 0.999 and beyond
            gl_FragColor = vec4(c.rgb / c.a, 1.0);
            // highlights roll off softly instead of burning out to flat white
            vec3 over = max(gl_FragColor.rgb * 1.06 - 0.45, 0.0);
            gl_FragColor.rgb = min(gl_FragColor.rgb * 1.06, 0.45) + 0.57 * (1.0 - exp(-over / 0.50));
            #include <colorspace_fragment>
            gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);
        }`,
});
const backMaterial = half(cloudVolume.picture.back, 'r');
const frontMaterial = half(cloudVolume.picture.front, 'g');

const eye = new THREE.Matrix4();
const last = new THREE.Vector3();

/** `quality` 0.4..1 sets how fine the clouds are drawn. */
const CloudField = ({ flight, share, quality, isWarmup }) => {
    const gl = useThree((s) => s.gl);
    const camera = useThree((s) => s.camera);
    const drawn = useRef(0);
    const mirror = useRef(0);
    useMemo(() => cloudVolume.prepare(gl), [gl]);
    useEffect(() => { cloudVolume.fresh = true; }, []);

    useFlight(flight, useCallback((f) => {
        camera.updateWorldMatrix(true, false);
        eye.multiplyMatrices(sky.uToFlight.value, camera.matrixWorld);
        sky.uCam.value.setFromMatrixPosition(eye);
        seenFrom.value.copy(sky.uCam.value);
        // the mirror is got ready before anyone comes near the sea
        const first = mirror.current === 0 ? 'compile' : mirror.current === 40;
        // 40 frames on, and not before the driver has finished them, or the page would wait for it
        if (f.solids.size && (mirror.current !== 39 || gl.info.programs.every((program) => program.isReady()))) mirror.current++;
        if (!isWarmup || first) drawMirror(gl, camera, f, first);
        f.cloudy = cloudVolume.ready(gl);
        // to warm up, every size is drawn twice: there are two pictures of each, which take turns
        const step = drawn.current;
        if (!f.cloudy || (isWarmup && step >= FINENESS.length * 2)) return;
        drawn.current++;
        const level = isWarmup ? FINENESS[step >> 1] : quality.current;
        const { x: width, y: height } = sky.uBuffer.value;
        const lines = clamp(660 * share, 320, 660) * level;
        const scale = Math.min(1, lines / Math.min(width, height));
        cloudVolume.resize(width * scale, height * scale, 2);

        const { uniforms } = cloudVolume;
        const fine = share * level;       // slower machines take fewer, longer steps
        uniforms.uSteps.value = Math.round(clamp(52 + fine * 44, 60, 96));
        uniforms.uGrowth.value = 0.075 + (1 - fine) * 0.04;
        uniforms.uPlane.value.copy(f.plane);
        uniforms.uWake.value = damp(uniforms.uWake.value, Math.min(1.2, f.speed * 1.4 + 0.1), 4, f.dt);
        uniforms.uPuffs.value = f.puffs.length;
        uniforms.uPuffAt.value.forEach((at, i) => {
            const puff = f.puffs[i];
            at.w = puff ? puff.o : 0;
            if (!puff) return;
            at.set(puff.at.x, puff.at.y, puff.at.z, puff.o);
            uniforms.uPuffSize.value[i].copy(puff.size);
        });

        const p = camera.projectionMatrix.elements;
        reach.value.set(-p[10], p[14]);
        // at rest the picture may settle completely; in motion old samples must not smear
        const calm = 1 - Math.min(1, last.distanceTo(sky.uCam.value) / Math.max(f.dt, 1e-3) / 6);
        last.copy(sky.uCam.value);
        cloudVolume.render(gl, eye, camera, f, 0.92 + calm * 0.03, 1.25 + calm * 1.25);
    }, [gl, camera, share, quality, isWarmup]));

    return (
        <>
            <mesh geometry={sheet} material={backMaterial} frustumCulled={false} renderOrder={3} raycast={() => null} />
            <mesh geometry={sheet} material={frontMaterial} frustumCulled={false} renderOrder={7} raycast={() => null} />
        </>
    );
};

export default CloudField;
