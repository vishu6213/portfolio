import { CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, SRGBColorSpace, SphereGeometry, Vector3 } from 'three';
import { LOGOS } from '../../canvas/rooms/About/story/skillLogos';
import { ALL_SKILLS } from '../skillGroups';

const CELL = 192;
const picture = ({ logo, word, ink }) => {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    canvas.width = canvas.height = CELL;
    ctx.fillStyle = ctx.strokeStyle = ink;
    if (word) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        word.split(' ').forEach((line, i, all) => {
            let px = 62;
            do { ctx.font = `800 ${px}px "Segoe UI", system-ui, sans-serif`; px -= 2; } while (ctx.measureText(line).width > CELL * 0.94);
            ctx.fillText(line, CELL / 2, CELL / 2 + (i - (all.length - 1) / 2) * 50);
        });
    } else {
        const drawing = LOGOS[logo], size = CELL * 0.8;
        ctx.translate((CELL - size) / 2, (CELL - size) / 2);
        ctx.scale(size / 24, size / 24);
        ctx.lineWidth = 1.9;
        ctx.lineCap = ctx.lineJoin = 'round';
        drawing.p.forEach(({ d, c, fill }) => {
            const path = new Path2D(d);
            if (c) ctx.fillStyle = c;
            if (drawing.stroke) ctx.stroke(path);
            if (!drawing.stroke || fill) ctx.fill(path);
        });
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
};

/** Every skill is a glossy ball. They hang together in the air, bump into each other and make way for the pointer. */
export default ({ scene, camera }, box) => {
    const ball = new SphereGeometry(1, 48, 32), patch = new SphereGeometry(1.004, 20, 20, Math.PI / 2 - 0.62, 1.24, Math.PI / 2 - 0.62, 1.24);
    const balls = ALL_SKILLS.map((skill, i) => {
        const group = new Group(), angle = i * 2.4, far = 0.3 + Math.sqrt(i) * 0.5;
        group.add(new Mesh(ball, new MeshPhysicalMaterial({ color: skill.colour, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 })), new Mesh(patch, new MeshBasicMaterial({ map: picture(skill), transparent: true, depthWrite: false, toneMapped: false })));
        scene.add(group);
        return { group, name: skill.name, weight: skill.big ? 1.32 : 1, at: new Vector3(Math.cos(angle) * far, Math.sin(angle) * far, Math.sin(i * 5) * 0.3), speed: new Vector3(), was: new Vector3(), lean: new Vector3(), r: 0.01, grow: 0, born: 0.1 + i * 0.045, spin: 0, spinV: 0 };
    });
    let base = 0.5, chosen = null, reach = [2, 2];
    const choose = (event) => { chosen = event.detail; };
    box.addEventListener('skill', choose);                           // a skill pointed at in the list swells up here
    const gap = new Vector3(), hold = new Vector3();
    return {
        fit: ({ width, height }) => {
            base = Math.sqrt((width * height * 0.55) / balls.reduce((sum, { weight }) => sum + weight * weight, 0) / Math.PI);
            reach = [width / 2, height / 2];
        },
        update: (clock, dt, { hand }) => {
            if (!dt) return;
            for (const one of balls) {
                one.was.copy(one.at);
                one.grow += ((clock < one.born ? 0.02 : one.name === chosen ? 1.42 : 1) - one.grow) * (1 - Math.exp(-dt * (clock < 2 ? 4.5 : 9)));
                one.r = base * one.weight * one.grow;
                hold.set(Math.sin(clock * 0.35) * 0.25, Math.cos(clock * 0.28) * 0.2, one.name === chosen ? 1.2 : 0);
                one.speed.x += (hold.x - one.at.x) * 5.2 * dt * (reach[1] / reach[0]) ** 2;
                one.speed.y += (hold.y - one.at.y) * 5.2 * dt;
                one.speed.z += (hold.z - one.at.z) * 90 * dt;
                const dx = one.at.x - hand.x, dy = one.at.y - hand.y, far = Math.hypot(dx, dy), wide = one.r + 0.75;
                if (far < wide) { const k = ((wide - far) * 90 * dt) / (far + 0.05); one.speed.x += dx * k; one.speed.y += dy * k; }
                one.speed.multiplyScalar(Math.exp(-dt * 1.9)).clampLength(0, 12);
                one.at.addScaledVector(one.speed, dt);
            }
            for (let turn = 0; turn < 3; turn++) for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
                const a = balls[i], b = balls[j], least = (a.r + b.r) * 1.03;
                gap.subVectors(b.at, a.at);
                const far = gap.length();
                if (far >= least || !far) continue;
                gap.divideScalar(far);
                a.at.addScaledVector(gap, (far - least) / 2);
                b.at.addScaledVector(gap, (least - far) / 2);
                const meet = (a.speed.dot(gap) - b.speed.dot(gap)) * 0.62;
                if (meet > 0) { a.speed.addScaledVector(gap, -meet); b.speed.addScaledVector(gap, meet); }
            }
            for (const one of balls) {
                if (one.name !== chosen) one.at.z = Math.max(-0.1, Math.min(0.1, one.at.z));
                for (const [axis, side] of [['x', 0], ['y', 1]]) {      // nobody leaves the picture
                    const most = Math.max(reach[side] * (1 - (one.at.z + one.r * 0.6) / camera.position.z) - one.r * 1.03, 0);
                    if (Math.abs(one.at[axis]) > most) { one.at[axis] = Math.sign(one.at[axis]) * most; one.speed[axis] *= -0.35; }
                }
                one.spinV += (Math.round(one.spin / (Math.PI * 2)) * Math.PI * 2 - one.spin) * 34 * dt;
                one.spinV *= Math.exp(-dt * 3);
                one.spin += one.spinV * dt;
                one.lean.lerp(one.was.subVectors(one.at, one.was).divideScalar(dt), 1 - Math.exp(-dt * 6));      // it rolls with how it really moves, and rights itself at rest
                one.group.position.copy(one.at);
                one.group.scale.setScalar(one.r);
                one.group.rotation.set(Math.max(-0.8, Math.min(0.8, -one.lean.y * 0.22 - one.at.y * 0.05)), Math.max(-0.8, Math.min(0.8, one.lean.x * 0.22 + one.at.x * 0.05)) + one.spin, -one.at.x * 0.03);
            }
        },
        tap: (spot) => balls.forEach((one) => {                       // a tap pushes them all away and spins the one it hit
            const dx = one.at.x - spot.x, dy = one.at.y - spot.y, far = Math.hypot(dx, dy);
            if (far < one.r) one.spinV += 18;
            if (far < 3) { one.speed.x += (dx / (far + 0.2)) * (3 - far) * 2.6; one.speed.y += (dy / (far + 0.2)) * (3 - far) * 2.6; }
        }),
    };
};
