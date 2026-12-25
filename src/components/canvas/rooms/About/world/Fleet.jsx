import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STOPS, distanceTo, route, useFlight } from '../sky/flight';
import { FLAME_GLSL } from '../sky/flame';
import { skyMaterial } from '../sky/skyLight';

const { smoothstep, lerp } = THREE.MathUtils;

/* A hot-air balloon with a radius of one. Parts: 0 cloth, 1 rope and metal, 2 wicker, 3 leather, 4 sandbags */
const GORES = 24;
const MOUTH = -1.55;
const BURNER = -1.98;
const balloon = (() => {
    const outline = new THREE.SplineCurve([
        [0.001, 0.93], [0.25, 0.905], [0.50, 0.815], [0.74, 0.65], [0.91, 0.40], [0.995, 0.10], [0.985, -0.18], [0.89, -0.50], [0.72, -0.83], [0.52, -1.13], [0.345, -1.38], [0.235, MOUTH], [0.215, -1.62], [0.235, -1.74],
    ].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(46).reverse();
    const sides = GORES * 4;
    const cloth = new THREE.LatheGeometry(outline, sides);
    const { position } = cloth.attributes;
    for (let i = 0; i < position.count; i++) {              // the cloth bulges between the tapes that carry it
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        const bulge = Math.abs(Math.sin(Math.atan2(x, z) * GORES * 0.5));
        const k = 1 - (1 - bulge) * 0.045 * smoothstep(0.95 - y, 0.02, 0.4);
        position.setXYZ(i, x * k, y, z * k);
    }
    cloth.computeVertexNormals();
    const { normal } = cloth.attributes;
    const rows = outline.length;
    for (let i = 0; i < rows; i++) {
        const [a, b] = [i, sides * rows + i];
        const n = new THREE.Vector3().fromBufferAttribute(normal, a).add(new THREE.Vector3().fromBufferAttribute(normal, b)).normalize();
        [a, b].forEach((k) => normal.setXYZ(k, n.x, n.y, n.z));
    }
    const pieces = [];
    const add = (geometry, part) => {
        const g = geometry.index ? geometry.toNonIndexed() : geometry;
        g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1));
        pieces.push(g);
    };
    add(cloth, 0);
    const [from, to, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)];
    const rod = (a, b, thick, part) => {
        from.set(...a);
        to.set(...b);
        const g = new THREE.CylinderGeometry(thick, thick, from.distanceTo(to), 5, 1);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, to.clone().sub(from).normalize()));
        const mid = from.clone().add(to).multiplyScalar(0.5);
        add(g.translate(mid.x, mid.y, mid.z), part);
    };
    const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    corners.forEach(([x, z], i) => {
        const [x2, z2] = corners[(i + 1) % 4];
        [-0.32, 0.32].forEach((turn) => {
            const a = Math.atan2(x, z) + turn;
            rod([Math.sin(a) * 0.232, -1.72, Math.cos(a) * 0.232], [x * 0.115, BURNER - 0.02, z * 0.115], 0.0055, 1);
        });
        rod([x * 0.115, BURNER - 0.02, z * 0.115], [x2 * 0.115, BURNER - 0.02, z2 * 0.115], 0.008, 1);
        rod([x * 0.115, BURNER - 0.02, z * 0.115], [x * 0.135, -2.30, z * 0.135], 0.010, 3);
        add(new THREE.SphereGeometry(0.036, 8, 6).scale(1, 1.6, 1).translate(x * 0.158, -2.42, z * 0.06), 4);
    });
    [-0.045, 0.045].forEach((x) => add(new THREE.CylinderGeometry(0.030, 0.022, 0.09, 10).translate(x, BURNER - 0.01, 0), 1));
    const box = new THREE.BoxGeometry(0.29, 0.25, 0.29, 3, 3, 3);
    for (let i = 0; i < box.attributes.position.count; i++) {        // narrower at the floor
        const k = lerp(0.86, 1, (box.attributes.position.getY(i) + 0.125) / 0.25);
        box.attributes.position.setX(i, box.attributes.position.getX(i) * k).setZ(i, box.attributes.position.getZ(i) * k);
    }
    add(box.translate(0, -2.425, 0), 2);
    corners.forEach(([x, z], i) => {
        const [x2, z2] = corners[(i + 1) % 4];
        rod([x * 0.147, -2.295, z * 0.147], [x2 * 0.147, -2.295, z2 * 0.147], 0.021, 3);
    });
    return mergeGeometries(pieces);
})();

const TINTS = {
    red: '#e2352f', orange: '#ff8a1f', yellow: '#ffc93c', cream: '#fff3dc', teal: '#0fa3a3', blue: '#1f62c9', navy: '#1b2f78', pink: '#ff6f9f', violet: '#7a4bc2', green: '#3aa655', sky: '#7cc9f2',
};
/* Where each one floats, seen from the scene: across, up, ahead; its radius, its three colours, its pattern */
const FLEET = [
    [-17.5, -1.4, 2, 3.9, 'red', 'yellow', 'cream', 2],
    [18.6, 1.6, -3, 3.7, 'blue', 'cream', 'orange', 1],
    [-9.4, -1.6, -13, 3.0, 'teal', 'cream', 'pink', 0],
    [9.6, -2.6, -9, 2.7, 'orange', 'violet', 'yellow', 3],
    [-33, 10.6, -12, 3.6, 'violet', 'pink', 'yellow', 1],
    [39, 10.6, -22, 3.7, 'green', 'yellow', 'cream', 2],
    [1.0, 2.6, -24, 2.5, 'navy', 'red', 'cream', 0],
    [-21, 1.0, -30, 3.4, 'yellow', 'orange', 'red', 3],
    [21, -0.4, -30, 3.3, 'pink', 'cream', 'sky', 2],
];
const COUNT = FLEET.length;
const colour = (k) => new THREE.InstancedBufferAttribute(new Float32Array(FLEET.flatMap((one) => new THREE.Color(TINTS[one[k]]).toArray())), 3);
balloon.setAttribute('aOne', colour(4));
balloon.setAttribute('aTwo', colour(5));
balloon.setAttribute('aThree', colour(6));
const fires = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 2), 2).setUsage(THREE.DynamicDrawUsage);     // how hard it burns, pattern
FLEET.forEach((one, i) => fires.setXY(i, 0, one[7]));
balloon.setAttribute('aFire', fires);

const skin = skyMaterial({
    side: THREE.DoubleSide,
    vertexHead: 'attribute float aPart; attribute vec3 aOne, aTwo, aThree; attribute vec2 aFire; varying vec3 vP, vOne, vTwo, vThree; varying vec2 vFire; varying float vPart;',
    vertex: 'vP = p; vOne = aOne; vTwo = aTwo; vThree = aThree; vFire = aFire; vPart = aPart;',
    fragmentHead: 'varying vec3 vP, vOne, vTwo, vThree; varying vec2 vFire; varying float vPart;',
    fragment: /* glsl */`
        vec3 v = normalize(uCam - vAt);
        vec3 n = normalize(vNormalF);
        bool within = dot(n, v) < 0.0;
        if (within) n = -n;
        vec3 fire = vec3(1.0, 0.56, 0.20) * vFire.x;
        vec3 c;
        if (vPart < 0.5) {
            float round1 = fract(atan(vP.x, vP.z) * 0.1591549 + 1.0) * ${GORES}.0;
            float gore = floor(round1);
            float up = (vP.y - (${MOUTH.toFixed(2)})) / 2.48;
            float across = abs(fract(round1) - 0.5) * 2.0;                      // 1 on the tapes
            float line = up * 15.0;
            float kind = vFire.y;
            float pick;
            if (kind < 0.5) pick = abs(up - 0.52) < 0.085 ? 2.0 : mod(gore, 2.0);
            else if (kind < 1.5) pick = mod(floor(up * 8.0 + abs(fract(round1 / 4.0) - 0.5) * 3.0), 3.0);
            else if (kind < 2.5) pick = floor(mod(gore + floor(line) + 24.0, 6.0) / 2.0);       // a swirl of single panels
            else pick = abs(up - 0.50) < 0.20 ? (abs(fract(round1 / 3.0) - 0.5) * 2.0 < 1.0 - abs(up - 0.50) / 0.20 ? 2.0 : 0.0) : mod(floor(up * 7.0), 2.0);
            if (up > 0.94) pick = 2.0;
            if (up < 0.0) pick = 0.0;
            vec3 cloth = pick < 0.5 ? vOne : pick < 1.5 ? vTwo : vThree;
            // seams, and the creases that the pull of the ropes leaves near the mouth
            float close = 1.0 - smoothstep(30.0, 60.0, distance(vAt, uCam));
            cloth *= 1.0 - 0.30 * smoothstep(0.90, 0.99, across);
            cloth *= 1.0 - 0.14 * smoothstep(0.43, 0.48, abs(fract(line) - 0.5)) * close;
            float crease = texture2D(uNoise, vec2(round1 * 0.31, up * 0.35)).g - 0.5;
            float soft = texture2D(uNoise, vec2(round1 * 0.045, up * 0.9)).r - 0.5;
            vec3 aside = normalize(vec3(n.z, 0.0, -n.x) + 1e-4);
            n = normalize(n + aside * (crease * 0.75 * smoothstep(0.75, 0.05, up) + soft * 0.22));
            c = lit(cloth, n, vAt, 0.10) * mix(0.80, 1.04, smoothstep(-0.05, 0.6, up));
            c += cloth * u_sun * pow(max(dot(-v, u_sunDir), 0.0), 2.0) * 0.16;           // the sun shines through
            c += cloth * u_sun * pow(1.0 - max(dot(n, v), 0.0), 2.0) * 0.12;
            c += cloth * fire * (0.75 * smoothstep(0.75, -0.1, up) + 0.10);               // and so does its own fire
            if (within) c = c * 0.42 + cloth * (vec3(0.10, 0.07, 0.05) + fire * 0.8);
        } else {
            vec3 paint = vec3(0.10, 0.10, 0.12);
            if (vPart > 1.5) {
                vec2 q = vec2(abs(n.x) > abs(n.z) ? vP.z : vP.x, vP.y) * vec2(95.0, 120.0);
                float weave = 0.5 + 0.5 * sin(q.y + 3.1416 * step(0.0, sin(q.x)));
                paint = vec3(0.50, 0.30, 0.13) * mix(0.62, 1.12, mix(0.5, weave, 1.0 - smoothstep(18.0, 40.0, distance(vAt, uCam))));
                if (vP.y > -2.302 && n.y > 0.5) paint = vec3(0.06, 0.04, 0.03);
            }
            if (vPart > 2.5) paint = vec3(0.26, 0.13, 0.07);
            if (vPart > 3.5) paint = vec3(0.62, 0.53, 0.38);
            c = lit(paint, n, vAt, 0.2) * 0.86 + paint * fire * 1.1;
        }
        gl_FragColor = vec4(c, 1.0);`,
});
const burnerFlame = skyMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexHead: 'attribute vec2 aFire; varying float vHot, vSeed;',
    vertex: 'vHot = aFire.x; vSeed = float(gl_InstanceID); p.y *= 0.35 + 0.65 * aFire.x;',
    fragmentHead: `varying float vHot, vSeed; ${FLAME_GLSL}`,
    fragment: 'vec4 c = flame(vec2(vUv.x * 2.0 - 1.0, vUv.y), uTime * 1.7, vSeed * 0.37); c.a *= smoothstep(0.03, 0.25, vHot); gl_FragColor = vec4(c.rgb * c.a * 1.2, c.a * c.a * 0.5);',
});
const flameShape = new THREE.PlaneGeometry(0.26, 0.62).translate(0, BURNER + 0.35, 0);
flameShape.setAttribute('aFire', fires);

const at = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const angles = new THREE.Euler();
const scale = new THREE.Vector3();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Hot-air balloons that drift around the name. The plane sets off between them, and they rise out of its way. */
const Fleet = ({ flight }) => {
    const bodies = useRef();
    const flames = useRef();
    const puffs = useMemo(() => [[-12, -10.2, 4, 9, 2.0, 6], [14.5, -8.2, -2, 8, 1.9, 6], [-21, -5.6, -30, 8, 1.8, 6]].map(([x, y, z, ...size]) => ({ home: [x, y, z], at: new THREE.Vector3(), size: new THREE.Vector3(...size), o: 1 })), []);

    useFlight(flight, useCallback((f) => {
        const away = distanceTo(f, STOPS.intro);
        const seen = away > -21.5 && away < 76;
        bodies.current.visible = flames.current.visible = seen;
        if (!seen) return;
        const { time } = f;
        const narrow = 1 - smoothstep(f.aspect, 0.55, 1.45);
        const rise = smoothstep(away, 34, 74);                  // coming out of the night they come up through the clouds
        FLEET.forEach(([x, y, z, radius], i) => {
            const ph = i * 2.4;
            const beat = Math.sin(time * 0.42 + ph) + Math.sin(time * 0.29 + ph * 1.7) * 0.6;
            const fire = smoothstep(beat, 0.55, 0.9) * (0.88 + 0.12 * Math.sin(time * 31 + ph));
            route(f.pos + away - z * 0.6, at);
            const middle = at.x;
            route(f.pos + away, at);
            at.x = lerp(at.x, middle, 0.5) + x * lerp(1, 0.52, narrow) + Math.sin(time * 0.11 + ph) * 1.3;
            at.y += y + Math.sin(time * 0.23 + ph * 1.3) * 0.7 - rise * (26 + i * 2) + narrow * (i === 1 ? -1.5 : i % 2 ? 4.2 : -4.0);
            at.z += z;
            // the wind of the plane rocks those it passes
            const passed = Math.exp(-((at.z - f.plane.z) ** 2) * 0.012) * f.speed;
            angles.set(Math.sin(time * 0.5 + ph) * 0.02, time * 0.05 * (i % 2 ? 1 : -1) + ph, Math.sin(time * 0.43 + ph) * 0.03 + Math.sin(time * 1.9 + ph) * 0.09 * passed * Math.sign(x));
            matrix.compose(at, turn.setFromEuler(angles), scale.setScalar(radius * lerp(1, 0.78, narrow)));
            bodies.current.setMatrixAt(i, matrix);
            angles.y = Math.atan2(f.cam.x - at.x, f.cam.z - at.z);
            matrix.compose(at, turn.setFromEuler(angles), scale);
            flames.current.setMatrixAt(i, fire > 0.02 ? matrix : HIDDEN);
            fires.setX(i, fire);
        });
        bodies.current.instanceMatrix.needsUpdate = flames.current.instanceMatrix.needsUpdate = true;
        fires.needsUpdate = true;
        if (rise < 0.6 && away > -12) {
            puffs.forEach((puff) => {
                route(f.pos + away, puff.at);
                puff.at.x += puff.home[0] * lerp(1, 0.6, narrow);
                puff.at.y += puff.home[1] - rise * 20 - narrow * 5;
                puff.at.z += puff.home[2];
                f.puffs.push(puff);
            });
        }
    }, [puffs]));

    return (
        <>
            <instancedMesh ref={bodies} args={[balloon, skin, COUNT]} frustumCulled={false} raycast={() => null} />
            <instancedMesh ref={flames} args={[flameShape, burnerFlame, COUNT]} frustumCulled={false} renderOrder={5} raycast={() => null} />
        </>
    );
};

export default Fleet;
