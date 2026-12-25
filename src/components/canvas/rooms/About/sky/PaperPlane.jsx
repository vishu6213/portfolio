import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { skyMaterial } from './skyLight';
import { FIRE, LOOP, WATER, rollOver, useFlight, wrap } from './flight';
import { seaUniforms } from './sea';
import { Ribbons } from './ribbons';

const { clamp, damp, smoothstep } = THREE.MathUtils;
const offset = new THREE.Vector3();
const pose = new THREE.Quaternion();
const angles = new THREE.Euler(0, 0, 0, 'YXZ');

// A folded paper dart: nose towards -z, keel below, wing tips bent up and dyed
const POINTS = {
    nose: [0, 0, -1.75], tipL: [-1.12, 0.2, 1], tipR: [1.12, 0.2, 1], midL: [-0.09, 0.05, 1.08], midR: [0.09, 0.05, 1.08], keel: [0, -0.42, 0.98],
    backL: [-0.52, 0.15, 1.05], backR: [0.52, 0.15, 1.05], finL: [-1.17, 0.4, 0.98], finR: [1.17, 0.4, 0.98], sideL: [-0.84, 0.15, 0.25], sideR: [0.84, 0.15, 0.25],
};
const FACES = [
    ['#ffffff', 'nose backL tipL', 'nose tipR backR'], ['#f1f3fb', 'nose midL backL', 'nose backR midR'],
    ['#d5dcef', 'nose keel midL', 'nose midR keel'], ['#ff6f91', 'sideL tipL finL', 'sideR finR tipR'],
];
const dart = (() => {
    const position = [];
    const color = [];
    FACES.forEach(([hex, ...faces]) => faces.forEach((face) => face.split(' ').forEach((name) => {
        position.push(...POINTS[name]);
        color.push(...new THREE.Color(hex).toArray());
    })));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geometry.computeVertexNormals();
    return geometry;
})();
const paper = skyMaterial({
    side: THREE.DoubleSide, uniforms: { uBurnt: { value: 0 }, uFlame: { value: 0 }, uHeal: { value: 0 } },
    vertexHead: 'attribute vec3 color; varying vec3 vColor, vP;',
    vertex: 'vColor = color; vP = position;',
    fragmentHead: 'uniform float uBurnt, uFlame, uHeal; varying vec3 vColor, vP;',
    fragment: /* glsl */`
        // the fire eats its way in from the right wing tip
        float eaten = distance(vP, vec3(1.18, 0.30, 0.62)) + (texture2D(uNoise, vP.xz * 0.55).r - 0.5) * 0.62 + (texture2D(uNoise, vP.zx * 1.9).g - 0.5) * 0.13 - uBurnt * 1.02 + 0.02;
        float burning = step(0.001, uBurnt);
        if (burning > 0.5 && eaten < 0.0) discard;
        vec3 v = normalize(uCam - vAt);
        vec3 n = normalize(vNormalF);
        if (dot(n, v) < 0.0) n = -n;
        vec3 paint = vColor;
        float side = abs(vP.x);
        // an airmail letter once: striped edge, fibres, and the creases of its folding
        float stripe = fract((vP.x + vP.z * 0.5) * 3.2);
        float border = smoothstep(0.80, 0.815, vP.z) * step(0.12, side) * step(paint.b, 1.1) * step(0.8, paint.g);
        vec3 ink = stripe < 0.25 ? vec3(0.80, 0.10, 0.16) : stripe > 0.5 && stripe < 0.75 ? vec3(0.10, 0.22, 0.60) : paint;
        paint = mix(paint, ink, border * 0.92);
        float fibre = texture2D(uNoise, vP.xz * vec2(0.9, 0.5)).b * 0.6 + texture2D(uNoise, vP.zx * vec2(2.3, 1.1)).a * 0.4;
        paint *= 0.90 + fibre * 0.14;
        float crease = abs(side - 0.30 * (vP.z + 1.75) / 2.8);
        paint *= 1.0 - 0.10 * smoothstep(0.02, 0.0, crease);
        n = normalize(n + vec3(sign(vP.x) * smoothstep(0.10, 0.0, crease) * 0.22 + (fibre - 0.5) * 0.12, 0.0, 0.0));
        float fold = smoothstep(0.0, 0.34, side - 0.02);                       // light does not reach deep into the fold
        vec3 c = lit(paint, n, vAt, 0.0) * mix(0.66, 0.86, fold);
        c += paint * u_sun * pow(max(dot(-v, u_sunDir), 0.0), 2.0) * 0.07;   // paper lets some sunlight through
        c = min(c, 0.5) + 0.5 * (1.0 - exp(-max(c - 0.5, 0.0) / 0.55));
        if (burning > 0.5) {
            float flicker = 0.75 + 0.25 * sin(uTime * 19.0 + vP.z * 5.0) * sin(uTime * 13.0 + vP.x * 7.0);
            c *= mix(vec3(1.0), vec3(0.62, 0.42, 0.26), smoothstep(0.62, 0.16, eaten) * 0.9);         // singed, then charred
            c *= mix(1.0, 0.07, smoothstep(0.24, 0.07, eaten + (fibre - 0.5) * 0.2));
            c += vec3(1.0, 0.40, 0.09) * uFlame * flicker * exp(-max(eaten, 0.0) * 1.5) * vColor * 0.55;   // the light of the flames
            float rim = smoothstep(0.075, 0.0, eaten) * max(uFlame, uHeal);
            c = mix(c, mix(vec3(1.0, 0.30, 0.03), vec3(1.0, 0.86, 0.45), smoothstep(0.045, 0.0, eaten)) * (0.8 + 0.4 * flicker), rim);
        }
        gl_FragColor = vec4(c, 1.0);`,
});

const TRAIL = 40;
const vapour = skyMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uShow: { value: 0 } },
    fragmentHead: 'uniform float uShow;',
    fragment: 'float edge = 1.0 - abs(vUv.x * 2.0 - 1.0); gl_FragColor = vec4(u_lit, pow(1.0 - vUv.y, 1.5) * uShow * edge);',
});

// Lines of wind that rush past while flying fast
const STREAKS = 46;
const wind = (() => {
    const geometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geometry.index = quad.index;
    ['position', 'normal', 'uv'].forEach((name) => geometry.setAttribute(name, quad.attributes[name]));
    const seeds = new Float32Array(STREAKS * 3).map((_, i) => ((Math.sin(i * 91.7) * 43758.5) % 1 + 1) % 1);
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    geometry.instanceCount = STREAKS;
    return geometry;
})();
const windMaterial = skyMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uRun: { value: 0 }, uFast: { value: 0 } },
    vertexHead: 'attribute vec3 aSeed; uniform float uRun, uFast; varying float vFade;',
    vertex: /* glsl */`
        float a = aSeed.x * 6.2832;
        float r = 3.6 + aSeed.y * 9.0;
        float z = -mod(aSeed.z * 60.0 - uRun, 60.0);
        vFade = smoothstep(-60.0, -34.0, z) * (1.0 - smoothstep(-9.0, -2.0, z));
        vec2 out2 = vec2(cos(a), sin(a));
        vec2 across = vec2(-out2.y, out2.x);
        p = vec3(out2 * r + across * position.x * 0.03, z + position.y * (1.0 + uFast * 9.0));`,
    fragmentHead: 'uniform float uFast; varying float vFade;',
    fragment: 'gl_FragColor = vec4(u_lit, vFade * uFast * 0.42 * (1.0 - abs(vUv.y * 2.0 - 1.0)));',
});

/** The paper plane that leads the way: it hangs on a spring, leans into turns and leaves vapour behind. */
const PaperPlane = ({ flight }) => {
    const plane = useRef();
    const windRef = useRef();
    const state = useRef({ x: 0, y: -2.6, vx: 0, vy: 0, roll: 0, back: 0, dip: 0, ready: false });
    const trails = useMemo(() => new Ribbons(2, TRAIL, (t) => 0.016 + t * 0.085), []);

    useFlight(flight, useCallback((f) => {
        const s = state.current;
        const { dt, time } = f;
        if (!plane.current) return;
        // it follows the pointer, swings from side to side on its own and is pushed out of the bends
        const aimX = f.look.x * 3.6 + f.bank * 2.4 + Math.sin(time * 0.7) * 0.25 + Math.sin(f.pos * 0.12) * 2.3 * f.cruise;
        const low = 1 - smoothstep(Math.abs(f.split - 19), 7, 20);       // stays clear of the scene ahead
        const aimY = -2.75 - low * 1.15 + f.look.y * 1.5 + Math.sin(time * 1.1) * 0.16 + (Math.sin(f.pos * 0.17 + 1) * 0.9 - f.slope * 1.1) * f.cruise;
        // on fire it struggles, then it drops; all of that in the middle of the view
        const hurt = f.flame * (0.35 + f.fall);
        const here = wrap(f.pos, LOOP);
        const seen = smoothstep(here, FIRE.touch - 14, FIRE.touch) * (1 - smoothstep(here, FIRE.out + 12, FIRE.out + 30));
        s.vx += ((aimX * (1 - seen * 0.55) + Math.sin(time * 5.3) * 0.7 * hurt - s.x) * 16 - s.vx * 5) * dt;
        s.vy += ((aimY + seen * 1.35 + Math.sin(time * 6.7 + 1) * 0.45 * hurt - f.fall * 1.1 - s.y) * 16 - s.vy * 5) * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const { plane: at, planeVel, cam } = f;
        planeVel.copy(at);
        // rolling over, it runs along the inside of a barrel
        offset.set(s.x + Math.sin(f.flip) * 1.2, s.y + (1 - Math.cos(f.flip)) * 0.95, -8.4 - f.speed * 2.2).applyQuaternion(f.view);
        at.copy(cam).add(offset);
        const touch = WATER + 0.62 + Math.sin(time * 2.1) * 0.10;           // the sea carries it like a skipping stone
        s.dip = damp(s.dip, at.y < touch ? 1 : 0, 6, dt);
        if (at.y < touch) at.y = touch;
        planeVel.subVectors(at, planeVel).divideScalar(Math.max(dt, 1e-3));
        if (!s.ready) planeVel.set(0, 0, 0);
        s.roll = damp(s.roll, clamp(-s.vx * 0.2 - f.bank * 1.5 - f.flame * 0.35, -1.25, 1.25), 6, dt);
        const body = plane.current;
        body.position.copy(at);
        // its nose follows its own path; scrolled back, it wheels around and flies home
        s.back = damp(s.back, f.heading < 0 ? 1 : 0, 3.2, dt);
        const wheel = Math.sin(s.back * Math.PI);
        angles.set(0.2 * (1 - s.dip) + s.vy * 0.1 + (f.slope - f.angles.x) * 0.75 * (1 - s.dip) * (1 - 2 * s.back) + Math.sin(time * 1.3) * 0.03 - f.fall * 0.38 + Math.sin(time * 9.1) * 0.10 * hurt,
            -s.vx * 0.06 - (f.turn + f.angles.y) * 0.7 + s.back * Math.PI, s.roll * (1 - 2 * s.back) * (1 - 0.7 * seaUniforms.uWakeSea.value) + wheel * 1.0 + f.flip + Math.sin(time * 0.9) * 0.06 + Math.sin(time * 7.3) * 0.16 * hurt);
        body.quaternion.copy(f.view).multiply(pose.setFromEuler(angles));
        body.updateMatrix();
        f.planeMatrix.copy(body.matrix);
        paper.uniforms.uBurnt.value = f.burnt;
        paper.uniforms.uFlame.value = f.flame;
        paper.uniforms.uHeal.value = smoothstep(here, FIRE.heal[0] - 6, FIRE.heal[0]);

        [-1, 1].forEach((sign, strip) => {
            for (let i = TRAIL - 1; i > 0; i--) trails.point(strip, i).copy(trails.point(strip, i - 1));
            trails.point(strip, 0).set(sign * 1.15, 0.36, 1).applyMatrix4(body.matrix);
            if (!s.ready) for (let i = 1; i < TRAIL; i++) trails.point(strip, i).copy(trails.point(strip, 0));
        });
        s.ready = true;
        trails.commit(cam);
        vapour.uniforms.uShow.value = damp(vapour.uniforms.uShow.value, clamp((Math.abs(f.vel) - 2) / 12, 0, 0.75) * (1 - Math.min(1, f.flame * 2)), 4, dt);

        seaUniforms.uPlane.value.copy(at);
        seaUniforms.uWay.value = f.heading;
        seaUniforms.uWakeSea.value = (1 - smoothstep(at.y - WATER, 1.3, 4)) * clamp(Math.abs(f.vel) / 12, 0, 1);

        windRef.current.position.copy(cam);
        windRef.current.quaternion.copy(f.view);
        windRef.current.visible = f.speed > 0.05;
        windMaterial.uniforms.uRun.value = f.pos * 1.5;
        windMaterial.uniforms.uFast.value = f.speed;
    }, [trails]));

    return (
        <>
            <mesh ref={plane} geometry={dart} material={paper} scale={0.86} frustumCulled={false} onClick={(event) => { event.stopPropagation(); rollOver(flight, Math.random() < 0.5 ? -1 : 1); }} />
            <mesh geometry={trails.geometry} material={vapour} frustumCulled={false} renderOrder={8} raycast={() => null} />
            <mesh ref={windRef} geometry={wind} material={windMaterial} frustumCulled={false} renderOrder={9} raycast={() => null} />
        </>
    );
};

export default PaperPlane;
