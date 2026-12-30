import * as THREE from 'three';

const { clamp, damp, smootherstep } = THREE.MathUtils;
const APART = 0.047;                       // of each foot from the middle, in her own measure
const REACH = 0.25;                        // m, a kimono allows no longer half step
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Her feet. A foot that carries her stays where it stands on the floor; the other one is lifted and set down
 * where she will be. So nothing slides, whether she walks, hurries, stops or turns on the spot.
 */
export const createSteps = (scale) => {
    const feet = [1, -1].map((side) => ({ side, x: 0, z: 0, yaw: 0, fromX: 0, fromZ: 0, fromYaw: 0, t: 1, time: 0.3 }));
    // for the pose, in her own measure and direction
    const out = { feet: [0, 1].map(() => ({ x: 0, z: 0, lift: 0, pitch: 0, yaw: 0 })), sway: 0, rise: 0, twist: 0, hurry: 0 };
    let last = 1;

    const home = (foot, x, z, yaw, to) => { to.x = x + Math.cos(yaw) * foot.side * APART * scale; to.z = z - Math.sin(yaw) * foot.side * APART * scale; };
    const spot = { x: 0, z: 0 };

    const reset = (x, z, yaw) => feet.forEach((foot) => { home(foot, x, z, yaw, foot); foot.yaw = yaw; foot.t = 1; });

    const update = (dt, x, z, yaw, vx, vz, spin) => {
        const speed = Math.hypot(vx, vz), moving = speed > 0.22;
        const time = clamp(REACH * 1.7 / Math.max(speed, 0.01), 0.15, 0.36);

        if (feet[0].t >= 1 && feet[1].t >= 1) {
            // whose turn is it? the foot that is furthest from where it belongs; in walking simply the other one
            const need = feet.map((foot) => {
                home(foot, x, z, yaw, spot);
                const dx = foot.x - spot.x, dz = foot.z - spot.z;
                return { late: moving ? -(dx * vx + dz * vz) / speed : Math.hypot(dx, dz), turned: Math.abs(wrap(foot.yaw - yaw)) };
            });
            let next = -1;
            if (moving) next = need[1 - last].late > need[last].late - 0.02 ? 1 - last : last;
            else {
                const wrong = need.map((n) => n.late / 0.05 + n.turned / 0.3), most = wrong[0] > wrong[1] ? 0 : 1;
                if (wrong[most] > 1) next = most;
            }
            if (next >= 0) {
                const foot = feet[next];
                Object.assign(foot, { fromX: foot.x, fromZ: foot.z, fromYaw: foot.yaw, t: 0 });
                last = next;
            }
        }

        let swing = 0, stands = 0;
        feet.forEach((foot, i) => {
            const o = out.feet[i];
            let lift = 0;
            if (foot.t < 1) {
                foot.time = time;
                foot.t = Math.min(1, foot.t + dt / time);
                const left = (1 - foot.t) * time, far = moving ? Math.min(speed * time * 0.5, REACH) / speed : 0;
                home(foot, x + vx * (left + far), z + vz * (left + far), yaw + clamp(spin * left, -0.6, 0.6), spot);
                const k = smootherstep(foot.t, 0, 1);
                foot.x = foot.fromX + (spot.x - foot.fromX) * k;
                foot.z = foot.fromZ + (spot.z - foot.fromZ) * k;
                foot.yaw = foot.fromYaw + wrap(yaw - foot.fromYaw) * k;
                lift = Math.sin(Math.PI * foot.t);
                swing = lift; stands = -foot.side;
            }
            home(foot, x, z, yaw, spot);
            const dx = (foot.x - spot.x) / scale, dz = (foot.z - spot.z) / scale, cos = Math.cos(yaw), sin = Math.sin(yaw);
            o.x = clamp(dx * cos - dz * sin, -0.07, 0.07);
            o.z = clamp(dx * sin + dz * cos, -0.2, 0.2);
            o.yaw = clamp(wrap(foot.yaw - yaw), -0.6, 0.6);
            // the heel of the foot that is left behind comes up first
            const behind = clamp(-o.z / 0.2, 0, 1);
            o.pitch = behind * 0.3 + lift * 0.14;
            o.lift = Math.sin(o.pitch) * 0.075 + lift * (0.010 + 0.010 * Math.min(speed, 2));
        });
        // her weight goes onto the foot that stands
        const step = clamp(speed / 1.2, 0, 1);
        out.hurry = damp(out.hurry, clamp(speed / 1.8, 0, 1), 8, dt);
        out.sway = damp(out.sway, stands * swing * (0.006 + 0.009 * step), 13, dt);
        out.rise = damp(out.rise, step * (swing * 0.016 - 0.011), 16, dt);
        out.twist = damp(out.twist, (out.feet[0].z - out.feet[1].z) * 0.28, 14, dt);
        return out;
    };
    return { reset, update, out };
};
