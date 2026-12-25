import { GROUND, HEAD, PAW_REST } from './sketchCat';

/**
 * Behaviour and physics of the sketched cat. She stays seated: face and eyes
 * follow the pointer, and now and then (or when clicked) she uses her paws.
 * Actions are generators that yield once per frame and lay an overlay on `T`,
 * the target pose. Tail, ears, whiskers and chest fur are springs that react to it.
 */
const { sin, cos, PI, min, max, hypot, random, exp } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const rand = (a, b) => a + random() * (b - a);
const smooth = (u) => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t); };
const bell = (u) => sin(PI * clamp(u, 0, 1));
const hold = (u, k = 6) => smooth(u * k) * smooth((1 - u) * k); // ease in, stay, ease out
const paw = () => ({ ...PAW_REST, turn: 0, beans: 0 });
const LINKS = 11, LINK = 26, TAIL_ROOT = { x: HEAD.x + 96, y: 896 };

export class CatBrain {
    constructor({ onEvent = () => {} } = {}) {
        this.onEvent = onEvent; // 'purr' | 'purr-end' | 'meow' | 'heart'
        this.time = 0; this.dt = 0; this.look = { x: 0, y: 0 }; this.eye = { x: 0, y: 0 }; this.head = { x: 0, y: 0 };
        this.nextBlink = 1.5; this.blink = -9; this.nextTwitch = 2; this.last = '';
        this.earV = [0, 0]; this.whiskerV = 0; this.talking = false; this.ruffV = 0; this.squashV = 0; this.wag = 0;
        this.pose = { yaw: 0, pitch: 0, roll: 0, headY: 0, eyeX: 0, eyeY: 0, lid: 0, happy: false, happyLow: 0, jaw: 0, tongue: 0, pupil: 0.55, paws: [paw(), paw()], ears: [0, 0], whisker: 0, ruff: 0, squash: 0, breath: 0, boil: 0, tail: [] };
        for (let i = 0; i <= LINKS; i++) this.pose.tail.push({ ...TAIL_ROOT, vx: 0, vy: 0 });
        this.#tailGoal().forEach((p, i) => Object.assign(this.pose.tail[i], p));
        this.run(this.wait(2));
    }

    /** Pointer relative to her face, about -1..1 across the screen. +y is up. */
    lookAt(x, y) { this.look.x = clamp(x, -1, 1); this.look.y = clamp(y, -1, 1); }

    /** Pointer brushing over her, in sheet units per second. */
    stroke(part, vx, vy) {
        if (part === 'tail') for (const p of this.pose.tail.slice(4)) { p.vx += clamp(vx * 0.1, -160, 160); p.vy += clamp(vy * 0.1, -160, 160); }
        if (this.petting > 0) this.petting = min(3, this.petting + 0.1);
    }

    click(part) {
        this.squashV += 0.9;
        if (part === 'tail') { this.pose.tail.forEach((p, i) => { p.vx += i * 55; p.vy -= i * 45; }); this.play('meow'); return; }
        if (part === 'head') { if (this.petting > 0) this.petting = 2.6; else this.play('pet'); return; }
        const pool = ['wave', 'bat', 'meow', 'knead'].filter((n) => n !== this.last);
        this.play(pool[Math.floor(random() * pool.length)]);
    }

    play(name) { this.run(this[name]()); this.last = name; }
    run(script) {
        if (this.petting > 0) this.onEvent('purr-end');
        this.script = script; this.overlay = null; this.petting = 0; this.excite = 0; this.interest = 1; this.rate = 9;
    }

    /* ---------- actions ---------- */
    *wait(s) { const end = this.time + s; while (this.time < end) yield; }
    *during(s, f) { const t0 = this.time; this.overlay = (T) => f(T, this.time - t0, (this.time - t0) / s); yield* this.wait(s); this.overlay = null; }

    *live() {
        yield* this.wait(rand(2.2, 5));
        if (this.calm) return; // reduced motion: only reacts when asked
        const next = ['groom', 'knead', 'tilt', 'wave'].filter((n) => n !== this.last);
        this.last = next[Math.floor(random() * next.length)];
        yield* this[this.last]();
    }
    *tilt() { const k = random() < 0.5 ? 1 : -1; yield* this.during(2, (T, t, u) => { T.roll += 0.2 * k * hold(u, 5); }); }
    *knead() {
        yield* this.during(3.4, (T, t, u) => {
            const a = hold(u), w = sin(t * 5.5);
            T.paws[0].y -= max(0, w) * 34 * a; T.paws[1].y -= max(0, -w) * 34 * a; T.roll += w * 0.035 * a; T.headY += Math.abs(w) * 5 * a; T.happyLow = a;
        });
    }
    *wave() {
        const i = random() < 0.5 ? 0 : 1;
        this.excite = 0.4;
        yield* this.during(2.3, (T, t, u) => {
            const a = hold(u), w = sin(t * 11), p = T.paws[i];
            p.x += (235 + 24 * w) * a; p.y -= 370 * a; p.turn = (0.12 + 0.3 * w) * a; p.beans = a; T.roll += (i ? 1 : -1) * 0.09 * a; T.happyLow = a;
        });
    }
    /** Shows visitors the way: a paw held out towards the door. */
    *point() {
        yield* this.during(4.2, (T, t, u) => {
            const a = hold(u, 9), p = T.paws[0], w = max(0, sin(t * 5));
            p.x += (250 + 34 * w) * a; p.y -= (330 + 12 * w) * a; p.turn = 0.9 * a; T.roll += 0.07 * a; T.yaw += 0.35 * a; T.happyLow = 0.8 * a;
        });
    }
    *bat() {
        this.excite = 1; this.rate = 20;
        for (let n = 0; n < 4; n++) yield* this.during(0.42, (T, t, u) => { const a = bell(u), p = T.paws[n % 2]; p.x += (170 - 120 * smooth(u * 1.5)) * a; p.y -= 370 * a; p.beans = a; p.turn = (0.4 - u * 0.8) * a; T.headY += 6 * a; });
    }
    *groom() {
        const i = random() < 0.5 ? 0 : 1, s = i ? -1 : 1;
        for (let n = 0; n < 2; n++) {
            this.interest = 0.1;
            yield* this.during(2.1, (T, t) => { // lick the paw
                const a = smooth(t / 0.4), l = sin(t * 12), p = T.paws[i];
                p.x += (24 - PAW_REST.x) * a; p.y -= 385 * a; T.pitch -= (0.35 + 0.12 * l) * a; T.tongue = max(0, l) * a; T.lid = 0.62 * a; T.roll += 0.05 * s * a;
            });
            yield* this.during(1.9, (T, t) => { // wipe it over the ear
                const w = 0.5 - 0.5 * cos(t * 6.4), p = T.paws[i];
                p.x += 165 - 40 * w; p.y -= 590 - 110 * w; p.turn = -0.45; T.pitch -= 0.25; T.roll += (0.17 - 0.06 * w) * s; T.lid = 1; T.ears[i] += 0.42 * (1 - w);
            });
        }
    }
    *meow() { this.rate = 14; this.onEvent('meow'); yield* this.during(0.9, (T, t, u) => { const a = bell(u); T.jaw = a; T.pitch += 0.4 * a; T.happyLow = a; T.ears[0] += 0.12 * a; T.ears[1] += 0.12 * a; }); }
    *pet() {
        this.petting = 2.8; this.onEvent('purr'); this.interest = 0.3;
        let beat = 0; const t0 = this.time;
        this.overlay = (T) => { const t = this.time - t0, a = smooth(t * 4); T.lid = a; T.happy = true; T.roll += sin(t * 3) * 0.12 * a; T.headY += (6 + 5 * sin(t * 6)) * a; T.ears[0] += 0.22 * a; T.ears[1] += 0.22 * a; T.paws[0].y -= max(0, sin(t * 6)) * 18; T.paws[1].y -= max(0, -sin(t * 6)) * 18; };
        while (this.petting > 0) { this.petting -= this.dt; if (this.time > beat) { this.onEvent('heart'); beat = this.time + 0.42; } yield; }
        this.onEvent('purr-end'); this.petting = 0;
    }

    /* ---------- frame ---------- */
    update(dtRaw) {
        const dt = this.dt = min(dtRaw, 0.05), P = this.pose, L = this.look;
        this.time += dt;
        const t = this.time;
        if (this.script.next().done) this.run(this.live());

        // Eyes arrive first, the face turns after them, only a little
        const e = 1 - exp(-dt * 15), f = 1 - exp(-dt * 6), i = this.interest;
        this.eye.x += (L.x - this.eye.x) * e; this.eye.y += (L.y - this.eye.y) * e;
        this.head.x += (L.x * i - this.head.x) * f; this.head.y += (L.y * i - this.head.y) * f;
        const T = { yaw: this.head.x, pitch: this.head.y * 0.85, roll: this.head.x * 0.045, headY: 0, lid: 0, happy: false, happyLow: 0, jaw: 0, tongue: 0, paws: [paw(), paw()], ears: [this.head.x * 0.05, -this.head.x * 0.05] };
        this.overlay?.(T);
        if (t > this.nextBlink) { this.blink = t; this.nextBlink = t + (random() < 0.2 ? 0.32 : rand(2, 5)); }
        const b = (t - this.blink) / 0.2; if (b < 1) T.lid = max(T.lid, min(1, bell(b) * 1.4));
        if (this.talking) T.jaw = max(T.jaw, 0.12 + 0.4 * Math.abs(sin(t * 13)));
        if (t > this.nextTwitch) { this.earV[random() < 0.5 ? 0 : 1] += rand(5, 8); this.nextTwitch = t + rand(1.2, 4); }

        const was = { yaw: P.yaw, roll: P.roll, pitch: P.pitch }, m = 1 - exp(-dt * this.rate), q = 1 - exp(-dt * 28);
        for (const k of ['yaw', 'pitch', 'roll', 'headY']) P[k] += (T[k] - P[k]) * m;
        for (const k of ['lid', 'jaw', 'tongue', 'happyLow']) P[k] += (T[k] - P[k]) * q;
        for (let n = 0; n < 2; n++) for (const k of ['x', 'y', 'turn', 'beans']) P.paws[n][k] += (T.paws[n][k] - P.paws[n][k]) * m;
        P.happy = T.happy;
        P.eyeX = clamp(this.eye.x * 1.5 - P.yaw * 0.6, -1, 1); P.eyeY = clamp(this.eye.y * 1.5 - P.pitch * 0.5, -1, 1);
        P.pupil += ((this.excite > 0.5 ? 1 : 0.55) - P.pupil) * (1 - exp(-dt * 6));
        P.breath = sin(t * (this.petting > 0 ? 4 : 2.4)) * 0.009;
        P.boil = this.calm ? 0 : Math.floor(t * 5) % 3;

        // Follow-through
        const inv = dt > 0 ? 1 / dt : 0, spin = (P.roll - was.roll) * inv + (P.yaw - was.yaw) * inv * 0.12, nod = (P.pitch - was.pitch) * inv, n = Math.ceil(dt * 120), h = dt / n;
        for (let s = 0; s < n; s++) {
            for (const j of [0, 1]) { this.earV[j] += (-240 * (P.ears[j] - T.ears[j]) - 12 * this.earV[j] - (j ? -1 : 1) * spin * 22 - nod * 5) * h; P.ears[j] = clamp(P.ears[j] + this.earV[j] * h, -0.4, 0.6); }
            this.whiskerV += (-170 * P.whisker - 9 * this.whiskerV - spin * 60) * h; P.whisker = clamp(P.whisker + this.whiskerV * h, -1, 1);
            this.ruffV += (-150 * P.ruff - 9 * this.ruffV - spin * 70) * h; P.ruff = clamp(P.ruff + this.ruffV * h, -1, 1);
            this.squashV += (-260 * P.squash - 12 * this.squashV) * h; P.squash = clamp(P.squash + this.squashV * h, -0.05, 0.05);
        }
        this.#tail(dt);
    }

    /** Where the muscles want the tail: an S curve beside the body, slowly swishing. */
    #tailGoal() {
        const out = [{ ...TAIL_ROOT }]; let { x, y } = TAIL_ROOT;
        for (let i = 0; i < LINKS; i++) {
            const f = i / (LINKS - 1), a = -0.1 - 1.75 * smooth(f * 1.25) + 1.15 * smooth(f * 2 - 1) + sin(this.wag - f * 2.6) * (0.06 + 0.26 * f);
            x += cos(a) * LINK; y += sin(a) * LINK; out.push({ x, y });
        }
        return out;
    }

    /** Weighted chain: springs soften towards the tip; gravity, inertia and the ground do the rest. */
    #tail(dt) {
        this.wag += dt * (this.calm ? 0.8 : 1.7 + this.excite * 5);
        const G = this.#tailGoal(), P = this.pose.tail, n = Math.max(1, Math.ceil(dt * 180)), h = dt / n;
        for (let s = 0; s < n; s++) for (let i = 1; i <= LINKS; i++) {
            const p = P[i], a = P[i - 1], f = i / LINKS, w = 20 - 12 * f, ox = p.x, oy = p.y, damp = exp(-2 * 0.26 * w * h);
            p.vx = (p.vx + (G[i].x - p.x) * w * w * h) * damp; p.vy = (p.vy + (G[i].y - p.y) * w * w * h) * damp + 700 * f * h;
            p.x += p.vx * h; p.y += p.vy * h;
            const d = hypot(p.x - a.x, p.y - a.y) || 1; p.x = a.x + (p.x - a.x) / d * LINK; p.y = a.y + (p.y - a.y) / d * LINK; // keeps its length
            if (p.y > GROUND - 34) p.y = GROUND - 34;
            if (h > 0) { p.vx = clamp((p.x - ox) / h, -2500, 2500); p.vy = clamp((p.y - oy) / h, -2500, 2500); }
        }
    }
}
