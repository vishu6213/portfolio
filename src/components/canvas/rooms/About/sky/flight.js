import { useEffect } from 'react';
import * as THREE from 'three';

/* The route. Distances are measured along the flight; it repeats every LOOP units, in both directions.
   Every 150 units there is a scene; between them the plane flies on by itself: down through the clouds to the sea,
   between the mountains, through a tunnel of clouds full of lanterns, up into the night. */
export const LOOP = 600;
export const SPAN = 150;
export const STOPS = { intro: 26, kites: 176, islands: 326, balloons: 476 };
export const BANK = 50;                     // a cloud wall this far into every span
export const WATER = -46;                   // height of the sea
const HEIGHTS = [[0, 0], [34, 0], [80, -42], [104, -42], [148, 0], [184, 0], [232, -35], [250, -35], [292, 0], [334, 0], [366, 16], [394, 18], [423, -11], [430, -11], [456, 0], [484, 0], [526, 30], [556, 30], [592, 0], [LOOP, 0]];
const MOOD_AT = [[0, 0], [200, 0], [266, 1], [346, 1], [396, 2], [500, 2], [530, 3], [562, 3], [594, 4], [LOOP, 4]];
const ROLLS = [[112, 134, 1], [398, 422, -1], [530, 552, 1]];      // from, to, direction: here the plane turns over
const CRUISE = 19;
/* Among the lanterns: one of them touches the plane, its wing burns, it tumbles down into a cloud that puts the fire out.
   The scorched wing stays through the skills and grows back in the night. */
export const FIRE = { touch: 364, fall: 396, out: 423, heal: [508, 540] };

const { clamp, lerp, smoothstep, damp } = THREE.MathUtils;
const TAU = Math.PI * 2;
export const wrap = (value, size) => ((value % size) + size) % size;
const bump = (s, a, b, c, d) => smoothstep(s, a, b) * (1 - smoothstep(s, c, d));

/* The same in GLSL (ROUTE_GLSL) and in scripts/bake-sky-mountains.py, which cuts the valley along it */
const routeX = (s) => Math.sin((s / LOOP) * TAU * 2 + 0.4) * 3.4
    + bump(s, 186, 206, 270, 292) * Math.sin(((s - 186) / 64) * TAU) * 9
    + bump(s, 62, 82, 116, 138) * Math.sin(((s - 62) / 56) * TAU) * 5
    + bump(s, 346, 362, 418, 436) * Math.sin(((s - 346) / 60) * TAU) * 6;
export const ROUTE_GLSL = /* glsl */`
    float bump(float s, float a, float b, float c, float d) { return smoothstep(a, b, s) * (1.0 - smoothstep(c, d, s)); }
    float routeX(float s) {
        s = mod(s, ${LOOP}.0);
        return sin(s * ${(TAU * 2 / LOOP).toFixed(7)} + 0.4) * 3.4
            + bump(s, 186.0, 206.0, 270.0, 292.0) * sin((s - 186.0) * ${(TAU / 64).toFixed(6)}) * 9.0
            + bump(s, 62.0, 82.0, 116.0, 138.0) * sin((s - 62.0) * ${(TAU / 56).toFixed(6)}) * 5.0
            + bump(s, 346.0, 362.0, 418.0, 436.0) * sin((s - 346.0) * ${(TAU / 60).toFixed(6)}) * 6.0;
    }`;

const along = (keys, at) => {
    const next = keys.findIndex(([place]) => place >= at);
    if (next <= 0) return keys[0][1];
    const [a, from] = keys[next - 1];
    const [b, to] = keys[next];
    return lerp(from, to, smoothstep(at, a, b));
};
export const route = (s, out = new THREE.Vector3()) => {
    const at = wrap(s, LOOP);
    return out.set(routeX(at), along(HEIGHTS, at), -s);
};

/** The state of the flight. Parts of the room register with `useFlight` and are updated in order, once per frame. */
export const createFlight = () => ({
    pos: 0, vel: 0, heading: 1, time: 0, dt: 0, speed: 0, mood: 0, cruise: 0, slope: 0, turn: 0, bank: 0, flip: 0, flame: 0, burnt: 0, fall: 0, trick: 0, trickWay: 1,
    cam: new THREE.Vector3(), angles: new THREE.Euler(0, 0, 0, 'YXZ'), view: new THREE.Quaternion(), ahead: new THREE.Vector3(0, 0, -1),
    look: new THREE.Vector2(), pointer: new THREE.Vector2(),
    plane: new THREE.Vector3(0, -2, -8), planeVel: new THREE.Vector3(), planeMatrix: new THREE.Matrix4(),
    cloudy: false,      // the clouds are ready to be drawn
    solids: new Set(),  // meshes that clouds end at and water mirrors
    puffs: [],          // small clouds that belong to a scene: { at: Vector3, size: Vector3 of radii, o }, four at most
    split: 26,          // clouds beyond this distance are drawn behind the scene, nearer ones in front of it
    updaters: new Set(),
});

export const useFlight = (flight, update) => {
    useEffect(() => {
        flight.updaters.add(update);
        return () => { flight.updaters.delete(update); };
    }, [flight, update]);
};

/** Distance to a stop: from slightly behind the eye to almost one loop ahead. */
export const distanceTo = (flight, stop) => wrap(stop - flight.pos + 22, LOOP) - 22;

/** One turn around its own axis, on demand. */
export const rollOver = (flight, way = 1) => {
    if (flight.trick > 0) return;
    flight.trick = 1;
    flight.trickWay = way;
};

const before = new THREE.Vector3();
const near = new THREE.Vector3();
const far = new THREE.Vector3();
export const advance = (flight, dt) => {
    const f = flight;
    f.dt = dt;
    f.time += dt;
    if (Math.abs(f.vel) > 1) f.heading = Math.sign(f.vel);
    // between the scenes the wind carries the plane on, the way it was going
    const place = wrap(f.pos, SPAN);
    const free = f.heading > 0 ? place > 20 && place < SPAN - 9 : place > 5 && place < SPAN - 12;
    f.cruise = damp(f.cruise, free ? 1 : 0, 2.5, dt);
    // the fire takes its time, however fast one arrives
    const drama = bump(wrap(f.pos, LOOP), FIRE.touch - 16, FIRE.touch - 6, FIRE.out + 2, FIRE.out + 14);
    const cruise = lerp(CRUISE, 11.5, drama);
    if (free && Math.abs(f.vel) < cruise) f.vel = damp(f.vel, f.heading * cruise, 1.7, dt);
    else f.vel *= Math.exp(-2.6 * dt);
    if (Math.abs(f.vel) > 20) f.vel = damp(f.vel, Math.sign(f.vel) * 20, drama * 6, dt);
    if (Math.abs(f.vel) < 0.01) f.vel = 0;
    f.pos += f.vel * dt;
    f.speed = damp(f.speed, clamp(Math.abs(f.vel) / 36, 0, 1), 5, dt);
    let mood = along(MOOD_AT, wrap(f.pos, LOOP));
    if (mood - f.mood > 2) mood -= 4;
    if (mood - f.mood < -2) mood += 4;
    f.mood = wrap(damp(f.mood, mood, 3, dt), 4);
    f.look.x = damp(f.look.x, f.pointer.x, 3, dt);
    f.look.y = damp(f.look.y, f.pointer.y, 3, dt);

    // the camera looks where the route goes and leans into its bends
    route(f.pos - 2, before);
    route(f.pos + 6, near);
    route(f.pos + 15, far);
    route(f.pos, f.cam);
    f.slope = Math.atan2(near.y - before.y, 8);
    f.turn = Math.atan2(near.x - before.x, 8);
    const bend = Math.atan2(far.x - near.x, 9) - f.turn;
    f.bank = damp(f.bank, clamp(bend * 1.5, -1.1, 1.1), 4, dt);
    const { angles } = f;
    angles.x = damp(angles.x, Math.atan2(far.y - f.cam.y, 15) * 0.68 + f.look.y * 0.03, 3.4, dt);
    angles.y = damp(angles.y, -Math.atan2(far.x - f.cam.x, 15) * 0.72 - f.look.x * 0.05, 3.4, dt);
    angles.z = damp(angles.z, -f.bank * 0.32 - f.look.x * 0.03, 3, dt);
    f.view.setFromEuler(angles);
    f.ahead.set(0, 0, -1).applyQuaternion(f.view);
    f.cam.x += f.look.x * 0.7;
    f.cam.y += f.look.y * 0.4 + Math.sin(f.time * 0.6) * 0.1;
    f.cam.addScaledVector(f.ahead, f.speed * 1.4);

    const at = wrap(f.pos, LOOP);
    f.flame = smoothstep(at, FIRE.touch - 0.5, FIRE.touch + 3) * lerp(0.4, 1, smoothstep(at, FIRE.touch + 2, FIRE.fall)) * (1 - smoothstep(at, FIRE.out - 2, FIRE.out + 1.5));
    f.burnt = smoothstep(at, FIRE.touch - 1, FIRE.out) ** 0.7 * (1 - smoothstep(at, ...FIRE.heal));
    f.fall = bump(at, FIRE.fall, FIRE.fall + 10, FIRE.out - 4, FIRE.out + 8);
    const shake = f.flame * (0.25 + f.fall) * 0.05;
    f.cam.x += Math.sin(f.time * 23) * shake;
    f.cam.y += Math.sin(f.time * 29 + 1) * shake;

    // how far the plane has turned over
    f.trick = Math.max(0, f.trick - dt / 0.95);
    const own = f.trick > 0 ? f.trickWay * smoothstep(1 - f.trick, 0, 1) : 0;
    f.flip = TAU * (own + ROLLS.reduce((sum, [a, b, way]) => sum + (at > a && at < b ? way * smoothstep(at, a, b) : 0), 0));

    f.split = Math.min(...Object.values(STOPS).map((stop) => distanceTo(f, stop)).filter((d) => d > 0));
    f.puffs.length = 0;
};
