import { useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { sky, SKY_GLSL } from './skyLight';
import { WATER, useFlight } from './flight';

const { lerp, smoothstep, clamp, damp } = THREE.MathUtils;
const LEFT = 9;
const COUNT = 17;

/* One crane: body rings from beak (-z) to tail, then two wings with a beat that runs from the shoulder to the tip */
const crane = () => {
    const position = [], color = [], wing = [], chordAt = [], index = [];
    const rings = [[-1.25, 0.012, 0.04], [-1.12, 0.035, 0.045], [-0.98, 0.05, 0.05], [-0.72, 0.032, 0.02], [-0.45, 0.05, 0], [-0.22, 0.115, 0], [0.05, 0.14, 0], [0.35, 0.1, 0.01], [0.6, 0.05, 0.03], [0.85, 0.015, 0.04]];
    rings.forEach(([z, r, y], i) => {
        for (let k = 0; k <= 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            position.push(Math.cos(a) * r, Math.sin(a) * r + y, z);
            wing.push(0);
            chordAt.push(0);
            color.push(...(i < 2 ? [0.92, 0.62, 0.2] : i === 2 ? [0.8, 0.16, 0.12] : i > 7 ? [0.05, 0.05, 0.08] : [0.96, 0.96, 1]));
            if (i && k < 8) { const a0 = (i - 1) * 9 + k; index.push(a0, a0 + 1, a0 + 9, a0 + 9, a0 + 1, a0 + 10); }
        }
    });
    [-1, 1].forEach((sign) => {
        const base = position.length / 3;
        for (let i = 0; i <= 14; i++) {
            const s = i / 14;
            const chord = 0.78 * (1 - s ** 2.4 * 0.8);
            const sweep = -0.16 * Math.sin(s * 2.4) + s * s * 0.5;
            for (let j = 0; j <= 4; j++) {
                const t = j / 4;
                position.push(sign * (0.05 + s * 1.75), 0.05 + Math.sin(t * 3.1) * 0.045 * (1 - s), -0.24 + sweep + t * chord + (j === 4 ? 0.05 * Math.sin(i * 3.1) : 0));
                wing.push(sign * s);
                chordAt.push(t);
                const dark = smoothstep(s * 0.75 + t * 0.42, 0.72, 0.9);
                color.push(lerp(0.96, 0.03, dark), lerp(0.96, 0.03, dark), lerp(1, 0.06, dark));
                if (i < 14 && j < 4) { const a = base + i * 5 + j; index.push(a, a + 5, a + 1, a + 5, a + 6, a + 1); }
            }
        }
    });
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geometry.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
    geometry.setAttribute('aChord', new THREE.Float32BufferAttribute(chordAt, 1));
    geometry.setIndex(index);
    geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aPose', new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(THREE.DynamicDrawUsage));
    geometry.instanceCount = COUNT;
    return geometry;
};

const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: sky,
    vertexShader: /* glsl */`
        attribute vec3 color;
        attribute float aWing, aChord;
        attribute vec4 aAt, aPose;      // place + size; roll, yaw, how hard it beats, beat
        varying vec3 vColor, vAt;
        varying vec2 vWing;
        void main() {
            vWing = vec2(abs(aWing), aChord);
            vec3 p = position;
            float s = abs(aWing);
            float angle = (sin(aPose.w - s * 1.25) * 0.78 + 0.14) * aPose.z + (1.0 - aPose.z) * (0.2 - 0.12 * s);
            float x = abs(p.x) - 0.05;
            if (s > 0.0) {
                p.y += sin(angle) * x * (0.55 + 0.6 * s);
                p.x = sign(p.x) * (0.05 + x * cos(angle * 0.85));
            } else p.y -= sin(aPose.w) * 0.05 * aPose.z;
            p *= aAt.w;
            p.xy = mat2(cos(aPose.x), sin(aPose.x), -sin(aPose.x), cos(aPose.x)) * p.xy;
            p.xz = mat2(cos(aPose.y), -sin(aPose.y), sin(aPose.y), cos(aPose.y)) * p.xz;
            vAt = p + aAt.xyz;
            vColor = color;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
        }`,
    fragmentShader: /* glsl */`
        ${SKY_GLSL}
        varying vec3 vColor, vAt;
        varying vec2 vWing;
        void main() {
            // feathers: separate fingers at the tip, overlapping rows further in
            float row = vWing.x * 17.0 + vWing.y * mix(0.4, 1.6, vWing.x);
            float gap = abs(fract(row) - 0.5) * 2.0;
            float soft = 1.0 - smoothstep(0.25, 0.7, fwidth(row));
            float wing = step(0.001, vWing.x);
            if (soft > 0.6 && gap > 0.84 && vWing.y > mix(1.02, 0.45, smoothstep(0.68, 1.0, vWing.x))) discard;
            float feather = 1.0 - wing * soft * 0.26 * smoothstep(0.5, 1.0, gap) * smoothstep(0.30, 0.55, vWing.y);
            feather *= 1.0 - wing * 0.13 * smoothstep(0.04, 0.0, abs(vWing.y - 0.42 - 0.05 * gap));
            vec3 n = normalize(cross(dFdx(vAt), dFdy(vAt)));
            vec3 v = normalize(uCam - vAt);
            if (dot(n, v) < 0.0) n = -n;
            vec3 c = vColor * feather * (mix(u_shade, u_lit, (n.y * 0.5 + 0.5) * 0.7 + 0.25) * 0.62
                + u_sun * (max(dot(n, KEY), 0.0) * 0.5 + pow(max(dot(-v, u_sunDir), 0.0), 3.0) * 0.35));
            gl_FragColor = vec4(haze(c, vAt, 0.8), 1.0);
            #include <colorspace_fragment>
        }`,
});

const aim = new THREE.Vector3();
const course = new THREE.Quaternion();
/** Two flocks of cranes that keep the plane company: one low on the left, one high on the right. */
const Cranes = ({ flight }) => {
    const geometry = useMemo(crane, []);
    const birds = useMemo(() => Array.from({ length: COUNT }, (_, i) => {
        const high = i >= LEFT;
        const k = high ? i - LEFT : i;
        const row = Math.ceil(k / 2);
        return {
            high, ox: (k % 2 ? 1 : -1) * row * ((high ? 1.75 : 1.25) + ((k * 0.37) % 0.4)), oz: row * 1.35 + ((k * 0.61) % 0.5), oy: Math.sin(k * 2.3) * 0.5,
            ph: k * 0.9, rate: 5.2 + ((k * 0.7) % 1), late: 3.2 - k * 0.12, size: high ? 1 : 0.8, beat: k * 0.9, roll: 0, yaw: 0, x: null, y: 0,
        };
    }), []);

    useFlight(flight, useCallback((f) => {
        const { aAt, aPose } = geometry.attributes;
        const { time, dt, cam } = f;
        const crowd = 1 - smoothstep(Math.abs(f.split - 20), 6, 22);       // near a scene they make room for it
        course.slerp(f.view, 1 - Math.exp(-2.2 * dt));         // they follow the plane down and up again
        birds.forEach((b, i) => {
            const cx = b.high ? lerp(18, 14, (Math.sin(time * 0.17) + 1) / 2) + crowd * 5 : -12.2 + Math.sin(time * 0.21) * 1.2 - crowd * 7;
            const cy = b.high ? 9.4 + Math.sin(time * 0.23) * 0.8 + crowd * 2 : -4.4 + Math.sin(time * 0.3) * 0.6 - crowd * 1.2;
            const cz = b.high ? -27 - Math.sin(time * 0.13) * 5 : -17.5 - Math.sin(time * 0.19) * 3;
            aim.set(cx + b.ox + Math.sin(time * 0.8 + b.ph) * 0.25, cy + b.oy + Math.sin(time * 1.1 + b.ph) * 0.18, cz + b.oz).applyQuaternion(course).add(cam);
            aim.y = Math.max(aim.y, WATER + 1.6 + (i % 4) * 0.5);
            if (b.x === null) { b.x = aim.x; b.y = aim.y; }
            const before = b.x;
            b.x = damp(b.x, aim.x, b.late + f.cruise * 2, dt);
            b.y = damp(b.y, aim.y, b.late + f.cruise * 4, dt);
            const vx = (b.x - before) / Math.max(dt, 1e-3);
            b.roll = damp(b.roll, clamp(-vx * 0.16, -0.7, 0.7), 3, dt);
            b.yaw = damp(b.yaw, clamp(vx * 0.12, -0.6, 0.6), 3, dt);
            const effort = clamp(smoothstep(Math.sin(time * 0.45 + b.ph * 0.35), -0.55, 0.15) + f.speed, 0, 1);
            b.beat += dt * b.rate * (0.75 + effort * 0.35 + f.speed * 0.5);
            aAt.setXYZW(i, b.x, b.y, aim.z, b.size);
            aPose.setXYZW(i, b.roll, b.yaw, effort, b.beat);
        });
        aAt.needsUpdate = aPose.needsUpdate = true;
    }, [birds, geometry]));

    return <mesh geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
};

export default Cranes;
