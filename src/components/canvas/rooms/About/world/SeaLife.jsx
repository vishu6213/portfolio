import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { LOOP, WATER, route, useFlight, wrap } from '../sky/flight';
import { skyMaterial } from '../sky/skyLight';

const { smoothstep } = THREE.MathUtils;
const SEA = [58, 128];          // the part of the route that runs over open water

/* ---- dolphins: one skin from beak (-z) to tail, bent along the leap by the shader ---- */
const dolphin = (() => {
    const position = [], index = [];
    const rings = [[-1.42, 0.03, -0.05], [-1.22, 0.065, -0.04], [-1.12, 0.13, 0], [-0.9, 0.21, 0.02], [-0.5, 0.29, 0.02], [0, 0.31, 0], [0.5, 0.24, 0], [0.95, 0.13, 0], [1.3, 0.055, 0], [1.42, 0.03, 0]];
    rings.forEach(([z, r, y], i) => {
        for (let k = 0; k <= 12; k++) {
            const a = (k / 12) * Math.PI * 2;
            position.push(Math.cos(a) * r * 0.92, Math.sin(a) * r + y, z);
            if (i && k < 12) { const b = (i - 1) * 13 + k; index.push(b, b + 1, b + 13, b + 13, b + 1, b + 14); }
        }
    });
    const fin = (points) => { const b = position.length / 3; position.push(...points.flat()); for (let i = 1; i < points.length - 1; i++) index.push(b, b + i, b + i + 1); };
    fin([[0, 0.26, -0.12], [0, 0.50, 0.12], [0, 0.66, 0.36], [0, 0.46, 0.32], [0, 0.26, 0.36]]);
    [-1, 1].forEach((side) => {
        fin([[side * 0.2, -0.12, -0.62], [side * 0.48, -0.26, -0.40], [side * 0.62, -0.36, -0.14], [side * 0.40, -0.26, -0.22], [side * 0.2, -0.14, -0.34]]);
        fin([[0, 0, 1.3], [side * 0.30, 0, 1.46], [side * 0.56, 0, 1.78], [side * 0.28, 0, 1.66], [0, 0, 1.58]]);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
})();
const wetSkin = skyMaterial({
    side: THREE.DoubleSide,
    vertexHead: 'varying vec3 vP;',
    vertex: 'vP = p; p.y -= p.z * p.z * 0.17; n.yz = mat2(1.0, 0.34 * p.z, -0.34 * p.z, 1.0) * n.yz;',
    fragmentHead: 'varying vec3 vP;',
    fragment: /* glsl */`
        if (vAt.y < ${WATER.toFixed(1)} - 0.1) discard;
        vec3 n = normalize(vNormalF);
        vec3 v = normalize(uCam - vAt);
        if (dot(n, v) < 0.0) n = -n;
        vec3 skin = mix(vec3(0.60, 0.68, 0.74), vec3(0.10, 0.17, 0.25), smoothstep(-0.14, 0.10, vP.y + sin(vP.z * 2.4) * 0.05));
        vec3 c = lit(skin, n, vAt, 0.9);
        c = mix(c, skyGradient(reflect(-v, n)), 0.05 + 0.5 * pow(1.0 - max(dot(n, v), 0.0), 4.0));
        c *= 1.0 - 0.8 * smoothstep(0.045, 0.02, length(vP.yz - vec2(0.03, -0.98)));
        gl_FragColor = vec4(c, 1.0);`,
});
const POD = [[-3.6, 0, 0], [-5.2, 3.4, 0.22], [4.4, 1.6, 0.42], [6.2, 5.2, 0.62], [-7.8, 6.4, 0.55], [3.2, 8.0, 0.12], [8.8, 9.5, 0.8]];     // aside, ahead, phase
const LEAP = 2.7;

/* ---- small sailing boats ---- */
const boat = (() => {
    const position = [], color = [], index = [];
    const quadStrip = (rows, hex) => {
        const base = position.length / 3;
        const c = new THREE.Color(hex).toArray();
        const width = rows[0].length;
        rows.forEach((row, i) => row.forEach((p, j) => {
            position.push(...p);
            color.push(...c);
            if (i && j) { const b = base + i * width + j; index.push(b - width - 1, b - width, b - 1, b - 1, b - width, b); }
        }));
    };
    const hull = (side, y0, y1, w) => Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        const wide = Math.sin(Math.min(1, t * 1.15 + 0.03) * Math.PI * 0.62) ** 0.8 * w;
        return [[side * wide * 0.62, y0, -2.1 + t * 3.9], [side * wide, (y0 + y1) / 2, -2.25 + t * 4.1], [side * wide * 1.08, y1 + (1 - t) ** 2 * 0.28, -2.45 + t * 4.35]];
    });
    [-1, 1].forEach((side) => { quadStrip(hull(side, -0.5, 0.42, 0.72), '#6b3f22'); quadStrip(hull(side, 0.40, 0.52, 0.745), '#f1e4cc'); });
    quadStrip(hull(-1, 0.3, 0.36, 0.7).map((row, i) => [row[1], hull(1, 0.3, 0.36, 0.7)[i][1]]), '#b98a55');
    const sail = (foot, top, back, belly, hex) => quadStrip(Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return Array.from({ length: 6 }, (__, j) => {
            const u = j / 5;
            const wide = back * (1 - t) ** 0.85;
            return [Math.sin(u * Math.PI * 0.8) * belly * (1 - t * 0.7), foot + (top - foot) * t, -0.35 + u * wide];
        });
    }), hex);
    sail(0.95, 5.2, 2.2, 0.55, '#fdf7ea');
    sail(0.85, 4.1, -1.75, -0.42, '#e8566f');
    quadStrip([[[-0.05, 0.3, -0.35], [0.05, 0.3, -0.35]], [[-0.03, 5.5, -0.35], [0.03, 5.5, -0.35]]], '#5a3b22');
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
})();
const boatMaterial = skyMaterial({
    side: THREE.DoubleSide, vertexHead: 'attribute vec3 color; varying vec3 vColour;', vertex: 'vColour = color;', fragmentHead: 'varying vec3 vColour;',
    fragment: /* glsl */`
        if (vAt.y < ${WATER.toFixed(1)}) discard;
        vec3 n = normalize(vNormalF);
        if (dot(n, uCam - vAt) < 0.0) n = -n;
        vec3 c = lit(vColour, n, vAt, 0.1);
        c += vColour * u_sun * 0.22 * smoothstep(1.0, 3.0, vAt.y - ${WATER.toFixed(1)});       // the sails glow with sunlight
        gl_FragColor = vec4(c, 1.0);`,
});
const BOATS = [[74, -15, 1.0, 0.4], [92, 19, 1.15, -0.5], [104, -27, 1.3, 0.9], [118, 13, 0.9, 0.2], [126, -14, 1.1, -0.8], [66, 30, 1.3, 1.4], [140, 31, 1.4, 0.5], [112, 44, 1.5, -1.1]];    // along, aside, size, course

const matrix = new THREE.Matrix4();
const at = new THREE.Vector3();
const turn = new THREE.Quaternion();
const angles = new THREE.Euler(0, 0, 0, 'YXZ');
const size = new THREE.Vector3();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** What lives on the water: dolphins that race the plane, and boats. */
const SeaLife = ({ flight }) => {
    const pod = useRef();
    const fleet = useRef();
    const state = useMemo(() => POD.map(() => ({ high: false })), []);

    useFlight(flight, useCallback((f) => {
        const { time } = f;
        const here = wrap(f.pos, LOOP);
        const chase = smoothstep(here, 66, 80) * (1 - smoothstep(here, 108, 122));
        pod.current.visible = chase > 0.01;
        if (pod.current.visible) {
            POD.forEach(([aside, ahead, phase], i) => {
                const u = (time / LEAP + phase) % 1;
                const jump = u / 0.56;
                const s = f.pos + 13 + ahead + u * 2.5;
                route(s, at);
                const height = jump < 1 ? Math.sin(jump * Math.PI) * (2.5 + (i % 3) * 0.5) - 0.55 : -3;
                at.set(at.x + aside, WATER + height - (1 - chase) * 4, -s);
                const high = height > 0 && chase > 0.6;
                if (high !== state[i].high) { state[i].high = high; f.splash?.(at.x, at.z, high ? 0.6 : 1); }
                angles.set(Math.cos(Math.min(1, jump) * Math.PI) * 0.85, 0, Math.sin(time * 1.3 + i) * 0.25);
                matrix.compose(at, turn.setFromEuler(angles), size.setScalar(0.95 + (i % 3) * 0.12));
                pod.current.setMatrixAt(i, jump < 1.08 ? matrix : HIDDEN);
            });
            pod.current.instanceMatrix.needsUpdate = true;
        }
        const near = wrap(here + 150, LOOP) - 150;
        fleet.current.visible = near > SEA[0] - 150 && near < SEA[1] + 40;
        if (!fleet.current.visible) return;
        BOATS.forEach(([along, aside, big, course], i) => {
            const s = f.pos + (along - near);
            at.set(aside + Math.sin(time * 0.05 + i) * 2, WATER + Math.sin(time * 0.9 + i * 2) * 0.12 + 0.12, -s);
            angles.set(Math.sin(time * 0.8 + i) * 0.045, course, Math.sin(time * 0.65 + i * 1.7) * 0.09 - 0.08);
            const far = at.distanceTo(f.cam);
            matrix.compose(at, turn.setFromEuler(angles), size.setScalar(big * (1 - smoothstep(far, 108, 138))));
            fleet.current.setMatrixAt(i, matrix);
        });
        fleet.current.instanceMatrix.needsUpdate = true;
    }, [state]));

    return (
        <>
            <instancedMesh ref={pod} args={[dolphin, wetSkin, POD.length]} frustumCulled={false} visible={false} raycast={() => null} />
            <instancedMesh ref={fleet} args={[boat, boatMaterial, BOATS.length]} frustumCulled={false} visible={false} raycast={() => null} />
        </>
    );
};

export default SeaLife;
