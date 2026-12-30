import * as THREE from 'three';
import shape from './shape.json';
import { ARM } from './guideCloth';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { lerp, clamp, smoothstep } = THREE.MathUtils;
const at = Object.fromEntries(shape.bones.map((name, i) => [name, i]));
const rest = shape.joints.map((p) => V(...p));
const UP = V(0, 1, 0);

/* Where upper arm, forearm and hand point, for her left arm; the right one is the mirror image. */
const POSES = {
    fold: { upper: [0.20, -0.93, 0.26], fore: [-0.56, -0.10, 0.78], hand: [-0.90, -0.34, 0.22], twist: 0.45 },
    under: { upper: [0.20, -0.95, 0.20], fore: [-0.54, -0.16, 0.76], hand: [-0.90, -0.36, 0.16], twist: 0.45 },
    rest: { upper: [0.24, -0.93, 0.20], fore: [-0.80, 0.0, 0.60], hand: [-0.97, -0.20, 0.02], twist: 0.35 },   // while the other arm points
    point: { upper: [0.62, -0.72, 0.30], fore: [0.86, 0.12, 0.50], hand: [0.93, 0.16, 0.32], twist: 1.5 },
};
const mirrored = (v, side) => V(v[0] * side, v[1], v[2]).normalize();

/** Works out the bones and the line of both arms from a few numbers. Nothing is created while it runs. */
export const createPose = () => {
    const bones = shape.bones.map(() => new THREE.Matrix4());
    const arms = [1, -1].map((side) => {
        const name = side > 0 ? 'left' : 'right';
        const [u, l, h] = ['UpperArm', 'LowerArm', 'Hand'].map((part) => at[name + part]);
        return {
            side, u, l, h,
            dirs: { upper: V(), fore: V(), hand: V() },
            poses: Object.fromEntries(Object.entries(POSES).map(([key, p]) => [key, { upper: mirrored(p.upper, side), fore: mirrored(p.fore, side), hand: mirrored(p.hand, side), twist: p.twist * side }])),
            restUpper: rest[l].clone().sub(rest[u]), restFore: rest[h].clone().sub(rest[l]), restHand: V(...shape.fingers[name]).sub(rest[h]).normalize(),
            qu: new THREE.Quaternion(), ql: new THREE.Quaternion(), qh: new THREE.Quaternion(),
            shoulder: V(), elbow: V(), wrist: V(),
            curve: new THREE.CatmullRomCurve3([...Array(7)].map(() => V()), false, 'centripetal'),
            line: [...Array(ARM + 1)].map(() => V()), ups: [...Array(ARM + 1)].map(() => V()), tangents: [...Array(ARM + 1)].map(() => V()),
            ahead: V(0, 0, 1), bottom: { value: 0.6 },
        };
    });
    const q = new THREE.Quaternion(), qSpine = new THREE.Quaternion(), qNeck = new THREE.Quaternion(), qHead = new THREE.Quaternion(), e = new THREE.Euler();
    const a = V(), b = V(), c = V(), hips = V(), neck = V(), head = V(), one = V(1, 1, 1), move = new THREE.Matrix4();

    const setBone = (i, quaternion, place) => { bones[i].compose(place, quaternion, one).multiply(move.makeTranslation(-rest[i].x, -rest[i].y, -rest[i].z)); };
    const onSpine = (i, out) => out.copy(rest[i]).sub(rest[at.spine]).applyQuaternion(qSpine).add(rest[at.spine]).add(hips);
    // the shortest turn that brings a limb into a direction, on top of what it inherits
    const aim = (out, inherited, restDir, dir, twist) => {
        a.copy(restDir).normalize().applyQuaternion(inherited);
        out.setFromUnitVectors(a, dir).multiply(inherited);
        if (twist) out.premultiply(q.setFromAxisAngle(dir, twist));
    };
    const across = (v, tangent) => v.addScaledVector(tangent, -v.dot(tangent)).normalize();

    const poseArm = (arm, point, other, raise) => {
        const { fold, under, rest: alone, point: p } = arm.poses, own = arm.side > 0 ? under : fold;
        ['upper', 'fore', 'hand'].forEach((part) => arm.dirs[part].copy(own[part]).lerp(alone[part], other).lerp(p[part], point));
        // half way through the arm swings forward instead of through the body
        arm.dirs.fore.z += Math.sin(point * Math.PI) * 0.55;
        arm.dirs.hand.z += Math.sin(point * Math.PI) * 0.55;
        arm.dirs.fore.y += raise;
        ['upper', 'fore', 'hand'].forEach((part) => arm.dirs[part].normalize().applyQuaternion(qSpine));
        const { u, l, h } = arm;
        onSpine(u, arm.shoulder);
        aim(arm.qu, qSpine, arm.restUpper, arm.dirs.upper, 0);
        arm.elbow.copy(arm.restUpper).applyQuaternion(arm.qu).add(arm.shoulder);
        aim(arm.ql, arm.qu, arm.restFore, arm.dirs.fore, lerp(own.twist, p.twist, point));
        arm.wrist.copy(arm.restFore).applyQuaternion(arm.ql).add(arm.elbow);
        aim(arm.qh, arm.ql, arm.restHand, arm.dirs.hand, 0);
        setBone(u, arm.qu, arm.shoulder);
        setBone(l, arm.ql, arm.elbow);
        setBone(h, arm.qh, arm.wrist);

        // the line the sleeve hangs from
        const { shoulder: S, elbow: E, wrist: W, curve, side } = arm, k = curve.points;
        k[0].copy(a.set(-side * 0.036, -0.002, 0).applyQuaternion(qSpine)).add(S);
        k[1].copy(a.set(-side * 0.008, -0.004, 0).applyQuaternion(qSpine)).add(S).lerp(E, 0.05);
        k[2].copy(S).lerp(E, 0.5);
        k[3].copy(S).lerp(E, 0.93);
        k[4].copy(E).lerp(W, 0.12);
        k[5].copy(E).lerp(W, 0.5);
        k[6].copy(E).lerp(W, 0.93);
        a.copy(W).sub(E).setY(0);
        if (a.length() > 0.03) arm.ahead.lerp(a.normalize(), 0.5).normalize();
        arm.bottom.value = (W.y + E.y) / 2 - 0.43;
        for (let i = 0; i <= ARM; i++) {
            curve.getPoint(i / ARM, arm.line[i]);
            curve.getTangent(i / ARM, arm.tangents[i]);
        }
        // which way is up along it: carried on from the shoulder, and turned little by little to fit the forearm
        const JOIN = 0.42, turnAt = Math.round(JOIN * ARM);
        const upAt = (i, out) => across(out.copy(UP).addScaledVector(arm.ahead, 0.7), arm.tangents[i]);
        b.copy(UP);
        for (let i = 0; i <= turnAt; i++) arm.ups[i].copy(across(b, arm.tangents[i]));
        upAt(turnAt, c);
        const turn = Math.atan2(a.copy(arm.ups[turnAt]).cross(c).dot(arm.tangents[turnAt]), arm.ups[turnAt].dot(c));
        for (let i = 0; i <= ARM; i++) {
            if (i >= turnAt) upAt(i, arm.ups[i]);
            else arm.ups[i].applyAxisAngle(arm.tangents[i], turn * smoothstep(i / ARM, 0.1, JOIN));
        }
    };

    /** lift, sway: of the hips. bow, roll: of the upper body. look: [turn, nod, tilt] of the head. points: left and right arm, 0..1 */
    const update = ({ lift, sway, bow, roll, twist, look, points, raise, feet }) => {
        hips.set(sway, lift, 0);
        qSpine.setFromEuler(e.set(bow, twist, roll));
        setBone(at.hips, q.identity(), a.copy(rest[at.hips]).add(hips));
        setBone(at.spine, qSpine, a.copy(rest[at.spine]).add(hips));
        qNeck.setFromEuler(e.set(look[1] * 0.35, look[0] * 0.4, look[2] * 0.4, 'YXZ')).premultiply(qSpine);
        qHead.setFromEuler(e.set(look[1], look[0], look[2], 'YXZ')).premultiply(qSpine);
        e.order = 'XYZ';
        onSpine(at.neck, neck);
        setBone(at.neck, qNeck, neck);
        head.copy(rest[at.head]).sub(rest[at.neck]).applyQuaternion(qNeck).add(neck);
        setBone(at.head, qHead, head);
        arms.forEach((arm, i) => poseArm(arm, clamp(points[i], 0, 1), clamp(points[1 - i], 0, 1), raise * points[i]));
        ['leftFoot', 'rightFoot'].forEach((name, i) => {
            const bone = at[name];
            const { x, z, lift: up, pitch, yaw } = feet[i];
            setBone(bone, q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')), a.copy(rest[bone]).add(b.set(x, up, z)));
            e.order = 'XYZ';
        });
    };
    return { bones, arms, update };
};
