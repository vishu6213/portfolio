/** Pure behaviour for the street lamp: bulb brightness and moth flight. */

const between = (rand, a, b) => a + rand() * (b - a);

// [seconds since start, brightness] - a tube-like stutter while the flame catches
const IGNITE = [[0, 0], [0.04, 0.85], [0.11, 0.1], [0.2, 0.7], [0.27, 0.15], [0.45, 1.12], [0.7, 1]];
const STUTTER = [[0, 1], [0.05, 0.25], [0.1, 0.95], [0.19, 0.1], [0.24, 0.8], [0.31, 0.45], [0.42, 1]];

const sample = (keys, t) => {
    for (let i = 1; i < keys.length; i++) {
        const [t1, v1] = keys[i];
        if (t <= t1) {
            const [t0, v0] = keys[i - 1];
            return v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
        }
    }
    return keys[keys.length - 1][1];
};

export const createBulb = (rand = Math.random) => ({
    on: true,
    level: 1,
    switchedAt: -10,
    stutterAt: between(rand, 4, 9),
});

export const toggleBulb = (bulb, now, rand = Math.random) => {
    bulb.on = !bulb.on;
    bulb.switchedAt = now;
    bulb.stutterAt = now + between(rand, 5, 12);
};

export const updateBulb = (bulb, now, dt, { calm = false, rand = Math.random } = {}) => {
    if (!bulb.on) {
        // short ember afterglow
        bulb.level *= Math.exp(-dt * 11);
        if (bulb.level < 0.004) bulb.level = 0;
        return bulb.level;
    }

    const sinceSwitch = now - bulb.switchedAt;
    if (calm) {
        bulb.level = Math.min(1, sinceSwitch / 0.3);
        return bulb.level;
    }

    let level = sinceSwitch < 0.7 ? sample(IGNITE, sinceSwitch) : 1;

    const sinceStutter = now - bulb.stutterAt;
    if (sinceStutter >= 0) {
        level *= sample(STUTTER, sinceStutter);
        if (sinceStutter > 0.42) bulb.stutterAt = now + between(rand, 5, 14);
    }

    // the flame is never perfectly steady
    level *= 1 + Math.sin(now * 7.3 + bulb.switchedAt) * 0.025 + Math.sin(now * 17.7) * 0.018;
    bulb.level = level;
    return level;
};

export const createMoth = (index, rand = Math.random) => ({
    preferred: index % 2,
    x: 0, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    fade: 1,
    spawned: false,
    phase: between(rand, 0, Math.PI * 2),
    speed: between(rand, 1.6, 3.2),
    radius: between(rand, 0.22, 0.48),
    spin: rand() < 0.5 ? -1 : 1,
    bumpAt: between(rand, 1, 6),
});

/** Which lantern a moth heads for: its own, the other if its own is dark, none if both are. */
export const pickLamp = (preferred, isOn) => {
    if (isOn[preferred]) return preferred;
    const other = 1 - preferred;
    return isOn[other] ? other : -1;
};

export const updateMoth = (moth, lamps, isOn, now, dt, rand = Math.random) => {
    const target = pickLamp(moth.preferred, isOn);

    if (target === -1) {
        // scatter into the night and fade out
        moth.vx += Math.cos(moth.phase) * 3.5 * dt;
        moth.vy += (1.6 + Math.sin(moth.phase)) * dt;
        moth.fade = Math.max(0, moth.fade - dt * 0.8);
    } else {
        const lamp = lamps[target];
        if (!moth.spawned || moth.fade === 0) {
            // (re)appear from the dark around the lantern
            moth.x = lamp.x + Math.cos(moth.phase) * 1.4;
            moth.y = lamp.y + Math.sin(moth.phase) * 1.1;
            moth.z = lamp.z;
            moth.vx = moth.vy = moth.vz = 0;
            moth.spawned = true;
        }
        moth.fade = Math.min(1, moth.fade + dt * 1.5);

        const a = now * moth.speed * moth.spin + moth.phase;
        let radius = moth.radius * (1 + 0.35 * Math.sin(now * 1.7 + moth.phase * 3));
        if (now > moth.bumpAt) {
            radius = 0.04; // dive at the glass
            if (now > moth.bumpAt + 0.45) moth.bumpAt = now + between(rand, 2, 7);
        }

        const tx = lamp.x + Math.cos(a) * radius;
        const ty = lamp.y + Math.sin(a * 1.37) * radius * 0.8;
        const tz = lamp.z + Math.sin(a) * 0.22;
        moth.vx += ((tx - moth.x) * 14 + (rand() - 0.5) * 16) * dt;
        moth.vy += ((ty - moth.y) * 14 + (rand() - 0.5) * 16) * dt;
        moth.vz += (tz - moth.z) * 14 * dt;
    }

    const drag = Math.exp(-dt * 3.2);
    moth.vx *= drag;
    moth.vy *= drag;
    moth.vz *= drag;
    moth.x += moth.vx * dt;
    moth.y += moth.vy * dt;
    moth.z += moth.vz * dt;
    return target;
};
