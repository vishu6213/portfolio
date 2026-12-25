import * as THREE from 'three';
import { skyMaterial } from './skyLight';

const tangent = new THREE.Vector3();
const view = new THREE.Vector3();
const side = new THREE.Vector3();

/** Many thin strips in one mesh: strings, kite tails, vapour trails. Each always turns its flat side to the eye. */
export class Ribbons {
    constructor(strips, points, width) {
        this.strips = strips;
        this.points = points;
        this.width = width;             // (share of the length 0..1) => half width
        this.at = Array.from({ length: strips * points }, () => new THREE.Vector3());
        const uv = [];
        const index = [];
        for (let s = 0; s < strips; s++) {
            for (let i = 0; i < points; i++) {
                uv.push(0, i / (points - 1), 1, i / (points - 1));
                if (i) { const k = (s * points + i) * 2; index.push(k - 2, k - 1, k, k, k - 1, k + 1); }
            }
        }
        this.geometry = new THREE.BufferGeometry();
        this.position = new THREE.BufferAttribute(new Float32Array(strips * points * 6), 3).setUsage(THREE.DynamicDrawUsage);
        this.geometry.setAttribute('position', this.position);
        this.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(strips * points * 6), 3));
        this.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        this.geometry.setIndex(index);
    }

    point(strip, i) { return this.at[strip * this.points + i]; }

    /** `eye`: where it is seen from, in the coordinates of the strips. `hidden(strip)` folds a strip away. */
    commit(eye, hidden) {
        const { points, position } = this;
        const a = position.array;
        for (let s = 0; s < this.strips; s++) {
            const gone = hidden?.(s);
            for (let i = 0; i < points; i++) {
                const p = this.point(s, i);
                const w = gone ? 0 : this.width(i / (points - 1), s) * Math.min(1, view.subVectors(eye, p).length() / 9);     // never a beam across the view
                tangent.subVectors(this.point(s, Math.min(i + 1, points - 1)), this.point(s, Math.max(i - 1, 0)));
                side.crossVectors(tangent, view.subVectors(eye, p)).normalize().multiplyScalar(w);
                const k = (s * points + i) * 6;
                a[k] = p.x - side.x; a[k + 1] = p.y - side.y; a[k + 2] = p.z - side.z;
                a[k + 3] = p.x + side.x; a[k + 4] = p.y + side.y; a[k + 5] = p.z + side.z;
            }
        }
        position.needsUpdate = true;
    }
}

/** A hanging string or tail: Verlet points held together by fixed lengths. */
export class Rope {
    constructor(points, length) {
        this.length = length / (points - 1);
        this.p = Array.from({ length: points }, () => new THREE.Vector3());
        this.old = this.p.map(() => new THREE.Vector3());
        this.held = true;
    }

    reset(at, dx = 0, dy = -1) {
        this.p.forEach((p, i) => { p.set(at.x + dx * i * this.length, at.y + dy * i * this.length, at.z); this.old[i].copy(p); });
    }

    /** `force(i, out)` adds wind and weight to a point. */
    step(dt, top, force, drag = 0.965) {
        const { p, old, length } = this;
        const first = this.held ? 1 : 0;
        // the same swing at 60 and at 144 frames a second
        const keep = (drag ** (dt * 60)) * Math.min(dt / (this.dt || dt || 1), 2);
        this.dt = dt;
        for (let i = first; i < p.length; i++) {
            tangent.subVectors(p[i], old[i]).multiplyScalar(keep);
            old[i].copy(p[i]);
            p[i].add(tangent);
            force(i, side.set(0, 0, 0));
            p[i].addScaledVector(side, dt * dt);
        }
        for (let n = 0; n < 5; n++) {
            if (this.held) p[0].copy(top);
            for (let i = 1; i < p.length; i++) {
                tangent.subVectors(p[i], p[i - 1]);
                const d = tangent.length() || 1e-4;
                const pinned = this.held && i === 1;
                tangent.multiplyScalar(((length - d) / d) * (pinned ? 1 : 0.5));
                p[i].add(tangent);
                if (!pinned) p[i - 1].sub(tangent);
            }
            for (let i = 2; i < p.length; i++) {        // stiff enough not to fold over
                tangent.subVectors(p[i], p[i - 2]);
                const d = tangent.length() || 1e-4;
                if (d < length * 1.55) p[i].addScaledVector(tangent, ((length * 1.55 - d) / d) * 0.5);
            }
        }
        if (this.held) p[0].copy(top);
    }

    /** Hands the points on as an even curve: cloth does not bend in corners. */
    copyTo(ribbons, strip) {
        const { p } = this;
        p.forEach((point, i) => ribbons.point(strip, i).copy(point));
        for (let n = 0; n < 4; n++) {
            for (let i = 1; i < p.length - 1; i++) ribbons.point(strip, i).lerp(tangent.addVectors(ribbons.point(strip, i - 1), ribbons.point(strip, i + 1)).multiplyScalar(0.5), 0.6);
        }
    }
}

export const ribbonMaterial = (from, to, extra = '') => skyMaterial({
    side: THREE.DoubleSide,
    uniforms: { uFrom: { value: new THREE.Color(from) }, uTo: { value: new THREE.Color(to) } },
    fragmentHead: 'uniform vec3 uFrom, uTo;',
    fragment: /* glsl */`
        vec3 c = mix(uFrom, uTo, vUv.y);
        ${extra}
        gl_FragColor = vec4(haze(c * mix(u_shade, u_lit, 0.72), vAt, 0.8), 1.0);`,
});
