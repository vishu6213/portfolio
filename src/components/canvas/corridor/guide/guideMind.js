import * as THREE from 'three';
import { corridorState } from '../sakuraTheme';

const { clamp, damp } = THREE.MathUtils;

/* Where she waits. `door` is what she shows; the gates on the left are shown with her right arm, the others with her left. */
const STOPS = [
    { z: -6.35, x: 0.34, door: [-2.6, -6], arm: 1, line: 'This is the Gallery. Come, see the projects.' },
    { z: -20.35, x: -0.34, door: [2.6, -20], arm: 0, line: 'Behind this gate is Animation. Enjoy the show!' },
    { z: -36.35, x: 0.34, door: [-2.6, -36], arm: 1, line: 'This is About. Get to know Vishvajeet here.' },
    { z: -50.35, x: -0.34, door: [2.6, -50], arm: 0, line: 'And this is Contact. Come, say hello!' },
];
const END = { z: -63.6, x: -1.05, door: [0, -65.4], arm: 0, line: 'The last gate is yours to open. Thank you for walking with me!', last: true };
const HELLO = 'Welcome! Let me show you around.';

const APPEARS = 5.4;           // place of the visitor from which on she is there: the painted figure is passed then
const FIRST = 0.7;             // where she appears
const LEAD = 4.2;              // m she walks ahead
const SEES = 7.5, LETS_GO = 2.5; // she waits at a gate while the visitor is this far away
const SPEAKS = 4.4;            // m before a gate she shows it: not before the visitor stands there
const SPEAKS_LAST = 7;         // the same for the gate at the end, where the way stops earlier
const MEETS = 4.6;             // here the visitor stops until she has bowed and said welcome
const GREETS = 4.4, BOWED = 1.6; // s, her greeting, and what is left of it when the visitor may walk on
const READS = 1.9;             // s, a line stays at least so long
const TOO_CLOSE = 1.55;
const TOO_FAR = 7;             // she does not run after the visitor, she goes in petals and comes in petals
const PACE = 5;                // m/s, the fastest the visitor walks behind her
const HURRIES = 6.2;           // and the fastest she can go herself
const PASSES = 2.8, LINGERS = 1.7; // a visitor this fast passes the gates: she shows them on the way
const HALF = 0.4;              // m, half of her width

const wantedAt = (eye, passes) => {
    const stop = !passes && STOPS.find((s) => eye < s.z + SEES && eye > s.z + LETS_GO);
    if (stop) return [stop.z, stop.x, stop];
    const z = eye - LEAD;
    if (z < END.z + 3.4) return [END.z, END.x, END];
    // beside the middle, on the side away from the next gate
    const next = STOPS.find((s) => s.z < z + 0.5) ?? END;
    return [Math.min(z, FIRST), next.x, null];
};
/** A narrow screen turned towards a gate would cut her off: she stays inside the picture. `view`: [direction, half width] per metre. */
const inPicture = (x, ahead, eye, view) => {
    const middle = eye.x + view[0] * ahead, free = Math.max(0, view[1] * ahead - HALF);
    return clamp(x, middle - free, middle + free);
};
const turnTo = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Decides where she goes, where she looks and what she says. */
export const createMind = (say) => {
    const s = {
        x: 0.34, z: FIRST, vx: 0, vz: 0, yaw: 0, form: 0, gone: true, burst: 1, stop: null, since: 0, shown: 0,
        points: [0, 0], bow: 0, joy: 0, look: [0, 0, 0], met: false, hello: 0, spoken: '', reads: 0, turning: 0, came: 0, glance: 2, glancing: 0,
        eye: new THREE.Vector3(), view: [0, 1], free: false, run: 0, passes: false, held: false, clears: false,
    };
    const speak = (line, now) => {
        if (line === s.spoken || (!line && !now && s.reads > 0)) return;
        s.spoken = line; s.reads = READS; say(line);
    };

    const step = (dt, t, camera, sight) => {
        // a door moves the camera: she goes on looking at the place where the visitor will come back
        const held = corridorState.cameraTaken || corridorState.insideDoor;
        const from = s.eye.z;
        if (!held || !s.free) { s.eye.copy(camera); s.view[0] = sight[0]; s.view[1] = sight[1]; s.free = true; }
        const { eye, view } = s;
        s.run = held || Math.abs(eye.z - from) > 1 ? 0 : damp(s.run, (eye.z - from) / Math.max(dt, 0.001), 9, dt);
        s.passes = -s.run > (s.passes ? LINGERS : PASSES);
        const [z, place, stop] = wantedAt(eye.z, s.passes);
        const x = inPicture(place, Math.max(eye.z - z, TOO_CLOSE), eye, view);
        const near = Math.hypot(eye.x - s.x, eye.z - s.z), close = Math.hypot(camera.x - s.x, camera.z - s.z) < TOO_CLOSE, gap = Math.abs(z - s.z);
        const wanted = eye.z < APPEARS;

        // ---- here or not
        // a gate that opens gets a free way: she goes in petals, and comes back when the visitor does
        if (held && !s.held) s.clears = true;
        if (!held || corridorState.insideDoor) s.clears = false;
        s.held = !!held;
        if (!s.gone && (s.clears || !wanted || close || near < TOO_CLOSE || eye.z < s.z + 0.6 || gap > TOO_FAR)) { s.gone = true; s.burst = 0; speak('', true); }
        if (s.gone && s.form <= 0 && wanted && !close && !s.clears && !corridorState.insideDoor && Math.abs(eye.z - z) > TOO_CLOSE + 0.5) {
            Object.assign(s, { gone: false, burst: 0, x, z, vx: 0, vz: 0, yaw: Math.atan2(eye.x - x, eye.z - z), points: [0, 0], since: 0 });
            s.came++;
            s.hello = s.met ? 0 : GREETS;
        }
        s.form = clamp(s.form + (s.gone ? -dt / 0.38 : dt / 0.95), 0, 1);
        s.burst = Math.min(1, s.burst + dt / 1.5);
        s.reads -= dt;
        if (!held && !s.gone) s.hello = Math.max(0, s.hello - dt);
        if (s.hello > 0 && s.hello < BOWED) s.met = true;
        // the visitor walks on when she has greeted them, however fast they scroll
        corridorState.pace = PACE;
        corridorState.stopAt = s.met || held ? null : Math.min(MEETS, eye.z);

        // ---- walking: she starts and stops softly and never faster than her kimono allows
        const greeting = s.hello > BOWED;
        const top = stop ? clamp(1.6 + gap * 0.9, 1.6, HURRIES) : HURRIES;
        const goal = s.gone || greeting ? 0 : clamp((stop ? 0 : s.run) + (z - s.z) * 2.4, -top, top);
        s.vz = damp(s.vz, goal, 6, dt);
        s.vx = damp(s.vx, s.gone || greeting ? 0 : clamp((x - s.x) * 1.8, -0.7, 0.7) * clamp(Math.abs(s.vz) * 2 + Math.abs(x - s.x) * 1.5 + 0.25, 0, 1), 5, dt);
        s.z += s.vz * dt;
        s.x += s.vx * dt;
        const speed = Math.hypot(s.vx, s.vz), walking = speed > 0.32;
        const facing = Math.atan2(eye.x - s.x, eye.z - s.z);          // towards the visitor

        // ---- at a gate
        const here = stop && gap < 0.5 && !s.gone ? stop : null;
        if (here !== s.stop) { s.stop = here; s.since = 0; }
        s.since += dt;
        const ahead = here ? eye.z - here.door[1] : 9;
        const nearby = clamp(2.9 / (view[1] + 0.16), SPEAKS, 6) + (s.shown > 0 ? 0.5 : 0);     // a narrow screen shows a gate from further away
        const passing = !here && s.passes && !s.gone && STOPS.find((p) => eye.z - p.door[1] < nearby + 0.8 && eye.z - p.door[1] > 1);
        const shows = s.hello > 0 ? null : passing || (here && s.since > 0.15 && ahead < (here.last ? SPEAKS_LAST : nearby) ? here : null);
        const arm = shows && (passing ? 1 - shows.arm : shows.arm);     // on the way her back is to the visitor
        s.shown = shows ? s.shown + dt : 0;
        [0, 1].forEach((i) => { s.points[i] = damp(s.points[i], shows && arm === i ? 1 : 0, passing ? 7 : 4.2, dt); });

        // ---- which way she stands
        // now and then she looks back over her shoulder to see whether the visitor follows
        s.glance -= dt;
        if (s.glance < 0) { s.glancing = 1.5; s.glance = 3.6 + Math.random() * 2.2; }
        s.glancing = Math.max(0, s.glancing - dt);
        const away = walking && s.vz < 0, back = away && (s.glancing > 0 || !!passing);
        const side = s.x > 0 ? -1 : 1;                                // she turns over the side that is open to the middle
        let yaw = facing;
        if (away) yaw = Math.PI * -side + side * (back ? 0.75 : 0.28) + clamp(s.vx * 0.3, -0.25, 0.25);
        else if (here) yaw = facing + Math.sign(here.door[0] - s.x) * 0.22;
        const before = s.yaw;
        s.yaw = damp(s.yaw, turnTo(s.yaw, yaw), walking ? 5.5 : 4.2, dt);
        s.turning = (s.yaw - before) / Math.max(dt, 0.001);

        // ---- head
        let aim = facing;
        if (here && shows && s.shown > 0.9 && ((s.shown + 1.3) % 4) > 2.4) aim = Math.atan2(here.door[0] - s.x, here.door[1] - s.z);
        else if (away && !back) aim = s.yaw + side * 0.18;
        const turn = clamp(turnTo(0, aim - s.yaw), -1.05, 1.05);
        const nod = clamp(-Math.atan2(eye.y + 1.75 - 2.02, near) * 0.7, -0.35, 0.25);
        const bowing = greeting ? Math.sin(clamp((GREETS - s.hello - 0.95) / 1.75, 0, 1) * Math.PI) ** 1.4 : 0;
        const thanks = here?.last ? Math.sin(clamp((s.shown - 1.4) / 1.7, 0, 1) * Math.PI) ** 1.4 : 0;
        s.bow = Math.max(bowing, thanks);
        s.look[0] = damp(s.look[0], turn, 6, dt);
        s.look[1] = damp(s.look[1], nod + 0.03 + s.bow * 0.22, 6, dt);
        s.look[2] = damp(s.look[2], here || s.hello > 0 ? -0.07 * (here?.arm === 0 ? -1 : 1) : Math.sin(t * 0.5) * 0.02, 4, dt);
        s.joy = damp(s.joy, shows || s.hello > 0 ? 1 : 0.25, 5, dt);

        // ---- words
        if (s.gone || held) speak('', true);
        else if (s.hello > 0) speak(s.hello < GREETS - 0.6 ? HELLO : '');
        else speak(shows ? shows.line : '');
        return speed;
    };
    return { state: s, step };
};
