/**
 * Draws the entrance cat as an ink-and-pencil anime sketch on a 2D canvas.
 * Everything is a vector shape on a 1000 x 1000 sheet (ground at y = 940), so
 * the line stays clean at any size. `pose` comes from CatBrain.
 */
export const SHEET = 1000, GROUND = 940, HEAD = { x: 420, y: 468 }, BODY_SCALE = 0.68, HEAD_SCALE = 1.22;
export const PAW_REST = { x: 53, y: 902 }; // from the body's centre line; mirrored for the other paw
const CX = HEAD.x, INK = '#1b181d', PAPER = '#fffdf8', PENCIL = 'rgba(70,64,76,', WASH = '#dcd6df';
const { sin, cos, PI, asin, abs, min, max, hypot, atan2 } = Math;
const clamp = (v, a, b) => min(b, max(a, v));

/** Quadratic segments [cx, cy, x, y] after a start point, sampled one by one. */
const trace = (start, segs, map = (x, y) => [x, y]) => {
    let [x0, y0] = start;
    return segs.map(([cx, cy, x, y]) => {
        const out = [], n = 10;
        for (let i = 0; i <= n; i++) {
            const t = i / n, u = 1 - t;
            out.push(map(u * u * x0 + 2 * u * t * cx + t * t * x, u * u * y0 + 2 * u * t * cy + t * t * y));
        }
        x0 = x; y0 = y;
        return out;
    });
};
/** The same outline walked backwards on the other side, to close a symmetric shape. */
const mirrored = (start, segs) => {
    const ends = [start, ...segs.map((s) => [s[2], s[3]])];
    return segs.map((s, i) => [-s[0], s[1], -ends[i][0], ends[i][1]]).reverse();
};

const HEAD_R = [[122, -170, 184, -82], [226, -20, 222, 44], [226, 76, 250, 98], [230, 104, 215, 103], [216, 130, 230, 152], [206, 152, 190, 145], [184, 168, 188, 188], [160, 184, 142, 170], [84, 198, 0, 198]];
const HEAD_START = [0, -168];
const BODY_R = [[156, 570, 192, 676], [232, 750, 236, 826], [242, 862, 270, 878], [248, 894, 230, 894], [236, 916, 250, 934], [200, 940, 150, 938], [70, 940, 0, 938]];
const BODY_START = [100, 470];
const RUFF_R = [[186, 600, 190, 672], [166, 664, 148, 640], [158, 700, 134, 742], [118, 722, 104, 698], [108, 758, 74, 790], [58, 768, 46, 744], [38, 796, 0, 822]];
const RUFF_START = [132, 500];

export function drawCat(g, pose, size) {
    const k = size / SHEET, boil = pose.boil;
    // a slight redraw wobble, like hand-drawn animation frames
    const jig = (x, y) => [x + sin(x * 0.019 + y * 0.027 + boil * 2.4) * 1.5, y + sin(x * 0.023 - y * 0.017 + boil * 1.7) * 1.5];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size, size);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.lineCap = g.lineJoin = 'round';

    const path = (segs) => { g.beginPath(); let first = true; for (const s of segs) for (const [x, y] of s) { if (first) g.moveTo(x, y); else g.lineTo(x, y); first = false; } };
    /** One pen stroke: swells in the middle, thins at both ends. */
    let pen = 1.25;
    const stroke = (pts, w0 = 7, thin = 0.42) => {
        const w = w0 * pen;
        const n = pts.length - 1, a = [], b = [];
        for (let i = 0; i <= n; i++) {
            const p = pts[max(0, i - 1)], q = pts[min(n, i + 1)], d = hypot(q[0] - p[0], q[1] - p[1]) || 1;
            const h = w * (thin + (1 - thin) * Math.sqrt(sin(PI * i / n))) / 2, nx = -(q[1] - p[1]) / d * h, ny = (q[0] - p[0]) / d * h;
            a.push([pts[i][0] + nx, pts[i][1] + ny]); b.push([pts[i][0] - nx, pts[i][1] - ny]);
        }
        g.beginPath(); a.concat(b.reverse()).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
        if (thin > 0.3) for (const e of [pts[0], pts[n]]) { g.beginPath(); g.arc(e[0], e[1], w * thin / 2, 0, 7); g.fill(); }
    };
    /** Inks an outline: one unbroken line where it is smooth, a new stroke at every corner. */
    const ink = (segs, w, thin) => {
        g.fillStyle = INK;
        let run = [];
        for (const s of segs) {
            const n = run.length;
            if (n) {
                const [ax, ay] = run[n - 2], [bx, by] = run[n - 1], [cx, cy] = s[1], ux = bx - ax, uy = by - ay, vx = cx - bx, vy = cy - by;
                if (hypot(s[0][0] - bx, s[0][1] - by) < 3 && ux * vx + uy * vy > 0.8 * hypot(ux, uy) * hypot(vx, vy)) { run.push(...s.slice(1)); continue; }
                stroke(run, w, thin);
            }
            run = [...s];
        }
        stroke(run, w, thin);
    };
    const line = (pts, w, color = INK, thin = 0.15) => { g.fillStyle = color; trace(pts[0], pts.slice(1), jig).forEach((s) => stroke(s, w, thin)); };
    const paper = (segs, shade) => {
        path(segs); g.closePath(); g.fillStyle = PAPER; g.fill();
        if (shade) { g.save(); g.clip(); shade(); g.restore(); }
    };
    /** Warm glow of the street lamp, falling in from the left. */
    const glow = (x0, x1) => {
        const l = g.createLinearGradient(x0, 0, x1, 0); l.addColorStop(0, 'rgba(255,190,110,.27)'); l.addColorStop(1, 'rgba(255,190,110,0)');
        g.fillStyle = l; g.fillRect(x0 - 60, -400, x1 - x0 + 60, 1500);
    };
    const blob = (x, y, rx, ry, color, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, PI * 2); g.fillStyle = color; g.fill(); };
    const breath = pose.breath;

    /* ---- tail: a fluffy brush around the simulated chain ---- */
    {
        const T = pose.tail, n = T.length - 1, L = [], R = [];
        for (let i = 0; i <= n; i++) {
            const p = T[max(0, i - 1)], q = T[min(n, i + 1)], d = hypot(q.x - p.x, q.y - p.y) || 1, f = i / n;
            const r = (30 + 42 * sin(PI * min(1, f * 0.82 + 0.02))) * (1 - 0.42 * max(0, f - 0.6) / 0.4), nx = -(q.y - p.y) / d, ny = (q.x - p.x) / d;
            L.push([T[i].x + nx * r, T[i].y + ny * r]); R.push([T[i].x - nx * r, T[i].y - ny * r]);
        }
        const dir = atan2(T[n].y - T[n - 1].y, T[n].x - T[n - 1].x), at = (d, a) => [T[n].x + cos(dir + a) * d, T[n].y + sin(dir + a) * d];
        // Smooth sides through every link, closing in a brush tip
        const side = (S) => {
            const s = [];
            for (let i = 1; i <= n - 2; i++) s.push([...S[i], (S[i][0] + S[i + 1][0]) / 2, (S[i][1] + S[i + 1][1]) / 2]);
            return s;
        };
        const tip = at(92, 0), end = (q) => [...at(56, 0.6 * q), ...tip];
        const lt = trace(L[0], [...side(L), end(1)], jig), rt = trace(R[0], [...side(R), end(-1)], jig);
        paper([...lt, ...rt.map((s) => [...s].reverse()).reverse()], () => {
            g.globalAlpha = 0.85; g.strokeStyle = WASH; g.lineWidth = 46; path(lt.slice(0, -1)); g.stroke(); g.globalAlpha = 1;
        });
        ink(lt, 8.5); ink(rt, 8.5);
        for (const i of [4, 7]) { const a = T[i], b = T[i + 1], c = T[i + 3]; line([[a.x - 4, a.y], [b.x - 8, b.y, c.x - 2, c.y]], 3, `${PENCIL}.5)`); }
    }

    /* ---- body ---- */
    g.save();
    pen = 1.9;
    const bodyFrame = () => { g.translate(CX, GROUND); g.scale(BODY_SCALE * (1 + breath * 0.5 + pose.squash), BODY_SCALE * (1 + breath - pose.squash)); g.translate(0, -GROUND); };
    bodyFrame();
    const body = trace(BODY_START, BODY_R, jig), bodyL = trace([0, 938], mirrored(BODY_START, BODY_R), jig);
    paper([...body, ...bodyL], () => {
        g.fillStyle = WASH;
        path(trace([260, 640], [[196, 760, 204, 860], [180, 930, 90, 960], [290, 980, 290, 900], [290, 700, 260, 640]])); g.fill();
        g.globalAlpha = 0.7; path(trace([-34, 720], [[-26, 820, -20, 960], [0, 960, 20, 960], [26, 820, 34, 720], [0, 700, -34, 720]])); g.fill(); g.globalAlpha = 1;
        glow(-250, -60);
    });
    ink([...body.slice(0, -1), ...bodyL.slice(1)], 8);
    for (const s of [1, -1]) {
        line([[s * 112, 748], [s * 176, 770, s * 170, 868]], 5.5);                       // haunch
        const foot = trace([s * 98, 936], [[s * 92, 890, s * 142, 884], [s * 200, 884, s * 200, 922], [s * 196, 942, s * 150, 941], [s * 116, 942, s * 98, 936]], jig);
        paper(foot); ink(foot, 7);
        for (const x of [130, 160]) line([[s * x, 938], [s * (x - 3), 924, s * (x + 1), 912]], 4.5);
    }

    /* ---- front legs ---- */
    const arm = (s, p) => {
        const lift = clamp((PAW_REST.y - p.y) / 90, 0, 1), sx = 58 + 50 * lift, sy = 640 + 104 * lift; // a lifted arm starts beside the ruff
        const ex = (sx + p.x) / 2 + 34 * lift, ey = (sy + p.y) / 2 + 60 * lift;               // elbow drops outwards
        const X = (x) => x * s, side = (o) => {
            const out = [];
            for (let i = 0; i <= 14; i++) {
                const t = i / 14 * 0.94, u = 1 - t, x = u * u * sx + 2 * u * t * ex + t * t * p.x, y = u * u * sy + 2 * u * t * ey + t * t * p.y;
                const dx = 2 * u * (ex - sx) + 2 * t * (p.x - ex), dy = 2 * u * (ey - sy) + 2 * t * (p.y - ey), d = hypot(dx, dy) || 1, w = 45 - 8 * t;
                out.push(jig(X(x - dy / d * w * o), y + dx / d * w * o));
            }
            return out;
        };
        const a = side(1), b = side(-1);
        if (lift > 0) blob(X(sx - 6 * lift), sy, 45 * lift, 44 * lift, PAPER);
        paper([a, [...b].reverse()], () => { g.globalAlpha = 0.75; g.lineWidth = 22; g.strokeStyle = WASH; path([s > 0 ? b : a]); g.stroke(); g.globalAlpha = 1; });
        ink([a, b], 7.5, 0.3);
        // paw, turned with the forearm
        g.save(); g.translate(X(p.x), p.y); g.rotate(s * p.turn); g.scale(1.14, 1.08);
        const paw = trace([-38, 6], [[-46, -30, -4, -34], [44, -34, 42, 6], [40, 38, 0, 37], [-40, 38, -38, 6]], jig);
        paper(paw); ink(paw, 7.5);
        if (p.beans > 0.5) { // palm towards the visitor
            const pink = '#f3a7ab'; blob(0, 12, 16, 12, pink);
            for (const [x, y] of [[-21, -8], [-8, -19], [8, -19], [21, -8]]) blob(x, y, 6, 7.5, pink);
        } else for (const x of [-13, 13]) line([[x, 34], [x - 1, 20, x * 0.9, 9]], 5);
        g.restore();
    };
    const paws = [[1, pose.paws[0]], [-1, pose.paws[1]]], raised = ([, p]) => p.y < 800;
    paws.filter((q) => !raised(q)).forEach((q) => arm(...q));

    /* ---- chest ruff ---- */
    const rs = pose.ruff, sway = (x, y) => jig(x + rs * max(0, y - 480) * 0.12, y);
    const ruff = trace(RUFF_START, RUFF_R, sway), ruffL = trace([0, 822], mirrored(RUFF_START, RUFF_R), sway);
    paper([...ruff, ...ruffL], () => {
g.fillStyle = WASH; path(trace([-210, 560], [[-170, 680, -110, 672], [-60, 706, -30, 694], [0, 716, 40, 694], [80, 704, 118, 672], [170, 676, 210, 560], [0, 480, -210, 560]])); g.fill();
        g.globalAlpha = 0.8; path(trace([210, 560], [[150, 690, 96, 720], [90, 780, 30, 830], [200, 840, 210, 560]])); g.fill(); g.globalAlpha = 1;
        glow(-200, -40);
    });
    ink([...ruff, ...ruffL], 6.5, 0.3);
    for (const [x, y, l] of [[-70, 690, 44], [-24, 716, 52], [26, 712, 50], [74, 690, 38]]) line([[x, y], [x * 1.02 + 4, y + l * 0.5, x * 0.9, y + l]], 3, `${PENCIL}.75)`);
    // collar, with a bell that swings
    const band = trace([-150, 566], [[-120, 650, 0, 654], [120, 650, 150, 566]], jig), under = trace([150, 598], [[116, 684, 0, 688], [-116, 684, -150, 598]], jig);
    path([...band, ...under]); g.closePath(); g.fillStyle = '#d9565f'; g.fill();
    ink(band, 5); ink(under, 5);
    g.save(); g.translate(0, 672); g.rotate(-rs * 0.9);
    const gold = g.createLinearGradient(-26, 0, 26, 40); gold.addColorStop(0, '#ffe59a'); gold.addColorStop(0.55, '#f2b53f'); gold.addColorStop(1, '#c98324');
    blob(0, 26, 31, 30, INK); blob(0, 26, 26, 25, gold);
    line([[-25, 28], [0, 36, 25, 28]], 4.5, INK, 0.6); blob(0, 41, 4.5, 4.5, INK); blob(-10, 14, 6, 4, 'rgba(255,255,255,.9)', -0.6);
    g.restore();
    g.restore();

    /* ---- head ---- */
    const { yaw, pitch } = pose;
    g.save();
    g.translate(CX + yaw * 20, HEAD.y + pose.headY - pitch * 9 - breath * 200); g.translate(0, 150); g.rotate(pose.roll); g.translate(0, -150); g.scale(HEAD_SCALE, HEAD_SCALE); pen = 1.1;
    // Features ride on a ball, so the face really turns
    const R = 262, on = (x, y) => [R * sin(asin(clamp(x / R, -1, 1)) + yaw * 0.19), R * sin(asin(clamp(y / R, -1, 1)) - pitch * 0.20)];
    const face = (x, y) => jig(...on(x, y));
    const skull = (x, y) => jig(x + yaw * 9 * (1 - abs(x) / 260) - (x * yaw > 0 ? x * abs(yaw) * 0.045 : 0), y);

    for (const [s, turn] of [[1, pose.ears[0]], [-1, pose.ears[1]]]) {
        g.save(); g.translate(s * 128 - yaw * 5, -98 + pitch * 10); g.rotate(s * turn); g.scale(1 - s * yaw * 0.1, 1);
        const m = (x, y) => jig(s * (x - 128), y + 98);
        const outer = trace([54, -128], [[92, -196, 146, -226], [162, -222, 170, -204], [206, -140, 190, -40]], m);
        paper(outer); ink(outer, 8.5);
        const inner = trace([92, -132], [[116, -172, 147, -190], [180, -140, 178, -70]], m);
        path(inner); g.closePath(); g.fillStyle = '#f6b3b4'; g.fill();
        g.save(); g.clip(); g.globalAlpha = 0.55; path(trace([147, -190], [[180, -140, 178, -70], [146, -110, 147, -190]], m)); g.fillStyle = '#d98790'; g.fill(); g.restore();
        const wisp = trace([74, -118], [[88, -156, 116, -176], [110, -152, 118, -140], [130, -158, 152, -160], [142, -134, 150, -114], [160, -90, 140, -60]], m);
        paper(wisp); ink(wisp.slice(0, -1), 4, 0.25);
        g.restore();
    }

    const h = trace(HEAD_START, HEAD_R, skull), hl = trace([0, 198], mirrored(HEAD_START, HEAD_R), skull);
    paper([...h, ...hl], () => {
        g.fillStyle = WASH; g.globalAlpha = 0.85;
        path(trace([224, -50], [[206, 96, 124, 136], [60, 172, -20, 168], [-100, 166, -170, 140], [-60, 240, 60, 230], [280, 210, 280, 40], [260, -30, 224, -50]])); g.fill(); g.globalAlpha = 1;
        glow(-235, -90);
    });
    ink([...h, ...hl], 8.5);
    // forelock, a little swept to one side
    const lock = trace([-46, -160], [[-44, -190, -14, -210], [-20, -192, -12, -182], [4, -206, 34, -212], [22, -194, 26, -182], [44, -192, 66, -186], [54, -174, 52, -158]], skull);
    path([...lock, ...trace([52, -158], [[30, -120, 16, -104], [14, -128, 4, -138], [-6, -118, -24, -108], [-20, -134, -46, -160]], skull)]); g.fillStyle = PAPER; g.fill();
    ink(lock, 7, 0.3);
    for (const [a, b, c, d, e, f] of [[-20, -168, -26, -134, -14, -108], [6, -174, 2, -136, 14, -98], [32, -168, 34, -140, 28, -116]]) { g.fillStyle = INK; stroke(trace([a, b], [[c, d, e, f]], face)[0], 5.5, 0.12); }
    for (const s of [1, -1]) for (const [a, b, c, d] of [[196, 70, 218, 88], [184, 116, 206, 134]]) line([[s * a, b], [s * (a + 8), b + 12, s * c, d]], 3, `${PENCIL}.6)`);

    // blush, with pencil ticks
    for (const s of [1, -1]) {
        const [x, y] = on(s * 158, 98), w = 1 - max(0, s * yaw) * 0.4;
        const r = g.createRadialGradient(0, 0, 0, 0, 0, 36); r.addColorStop(0, 'rgba(246,150,150,.62)'); r.addColorStop(1, 'rgba(246,150,150,0)');
        g.save(); g.translate(x, y); g.scale(w, 0.62); g.fillStyle = r; g.fillRect(-40, -40, 80, 80); g.restore();
        for (const o of [-13, 0, 13]) line([[x + (o + 4) * w, y - 8], [x + o * w, y, x + (o - 4) * w, y + 8]], 3, 'rgba(214,98,108,.75)', 0.3);
    }

    /* eyes */
    for (const s of [1, -1]) {
        const [x, y] = on(s * 96, 34), w = clamp(cos(asin(96 / R) + s * yaw * 0.19) / cos(asin(96 / R)), 0.55, 1.12), open = 1 - pose.lid;
        g.save(); g.translate(x, y); g.scale(w * s * 1.2, 1.16); // +x points to the outer corner
        if (open < 0.16) {
            const c = pose.happy ? -30 : 24;
            g.fillStyle = INK; stroke(trace([-42, 12], [[0, 12 + c * 1.7, 44, 10]], jig)[0], 10, 0.35);
            line([[38, 12], [50, 12, 58, 4]], 6); line([[30, 14], [42, 22, 50, 20]], 5);
        } else {
            const top = -52 * open + 14 * (1 - open), low = 50 - 14 * pose.happyLow;
            const shape = trace([-42, 14], [[-40, top * 1.02, 2, top], [40, top * 1.0, 47, 2], [44, low, 2, low], [-36, low, -42, 14]]);
            path(shape); g.closePath(); g.save(); g.clip();
            g.fillStyle = '#fffdf8'; g.fillRect(-60, -70, 120, 140);
            const ix = pose.eyeX * 9 * s, iy = 0 - pose.eyeY * 8, gr = g.createLinearGradient(0, iy - 48, 0, iy + 50);
            gr.addColorStop(0, '#43210f'); gr.addColorStop(0.4, '#a9561f'); gr.addColorStop(0.75, '#f0a23c'); gr.addColorStop(1, '#ffe39a');
            blob(ix + 2, iy, 42, 50, INK); blob(ix + 2, iy + 1, 37, 45.5, gr);
            g.globalAlpha = 0.55; blob(ix + 2, iy + 31, 23, 11, '#fff0b8'); g.globalAlpha = 1;                 // light pooling in the iris
            const pu = pose.pupil; blob(ix + 2, iy, 14 + 12 * pu, 26 + 7 * pu, '#140d10');
            g.globalAlpha = 0.45; blob(ix + 2, top - 2, 60, 24, '#1a0f14'); g.globalAlpha = 1;             // shadow of the lashes
            blob(ix + 2 - 14 * s, iy - 19, 13.5, 15.5, '#fff', 0.3 * s); blob(ix + 2 + 14 * s, iy + 19, 5.5, 6.5, '#fff'); blob(ix + 2 - 18 * s, iy + 4, 3.2, 3.6, 'rgba(255,255,255,.9)');
            g.restore();
            g.fillStyle = INK;
            if (pose.happyLow > 0.15) stroke(trace([-36, low - 10], [[0, low + 8, 38, low - 12]])[0], 5, 0.2);
            stroke([...trace([-44, 17], [[-42, top * 1.04, 2, top - 2], [42, top * 1.02, 52, 1]]).flat()], 12, 0.3);
            stroke(trace([42, -10], [[56, -10, 64, -22]])[0], 7, 0.12); stroke(trace([46, 1], [[60, 3, 68, -5]])[0], 6, 0.12);
        }
        line([[-22, -76], [2, -86, 26, -78]], 4.5, `${PENCIL}.65)`);                                  // brow
        g.restore();
    }

    /* nose, mouth */
    {
        const [nx, ny] = on(0, 86), [mx, my] = on(0, 104), j = pose.jaw;
        if (j > 0.05) {
            const o = trace([-19, 3], [[0, 9, 19, 3], [17, 12 + 44 * j, 0, 14 + 46 * j], [-17, 12 + 44 * j, -19, 3]]);
            g.save(); g.translate(mx, my + 2); path(o); g.closePath(); g.fillStyle = '#8a3540'; g.fill(); g.save(); g.clip(); blob(0, 16 + 44 * j, 15, 17, '#f39aa0'); g.restore(); ink(o, 4.5, 0.4); g.restore();
        }
        const m = (x, y) => jig(mx + x, my + y);
        g.fillStyle = INK; for (const s of [1, -1]) stroke(trace([0, -4], [[s * 5, 16, s * 19, 12], [s * 30, 9, s * 31, -2]], m).flat(), 6, 0.3);
        stroke([[nx, ny + 6], [(nx + mx) / 2, (ny + my) / 2 + 2], [mx, my - 3]], 4.5, 0.6);
        if (pose.tongue > 0.05) { const t = trace([-9, 9], [[-10, 14 + 22 * pose.tongue, 0, 14 + 22 * pose.tongue], [10, 14 + 22 * pose.tongue, 9, 9]], m); path(t); g.closePath(); g.fillStyle = '#f39aa0'; g.fill(); ink(t, 4, 0.4); }
        const n = trace([nx - 15, ny - 6], [[nx, ny - 13, nx + 15, ny - 6], [nx + 12, ny + 7, nx, ny + 10], [nx - 12, ny + 7, nx - 15, ny - 6]]);
        path(n); g.fillStyle = '#ef8f96'; g.fill(); ink(n, 4, 0.5); blob(nx - 4, ny - 5, 4, 2, 'rgba(255,255,255,.75)');
    }

    /* whiskers, trailing behind the head */
    for (const s of [1, -1]) for (let i = 0; i < 2; i++) {
        const [x, y] = on(s * 168, 78 + i * 16), l = 92 - i * 8 - s * yaw * 26, a = (-0.16 + i * 0.19), lag = pose.whisker * 34;
        g.fillStyle = i === 1 ? INK : 'rgba(27,24,29,.85)';
        stroke(trace([x, y], [[x + s * l * 0.55, y + sin(a) * l * 0.4 - 8, x + s * l * cos(a), y + sin(a) * l + 4 + lag * s]], jig)[0], 3.6, 0.2);
        // the part over the dark wall reads as white chalk
        g.fillStyle = 'rgba(255,253,248,.8)'; stroke(trace([x, y], [[x + s * l * 0.55, y + sin(a) * l * 0.4 - 8, x + s * l * cos(a), y + sin(a) * l + 4 + lag * s]], jig)[0].slice(6), 2.6, 0.25);
    }
    g.restore();

    /* lifted paws pass in front of the face */
    pen = 1.9; g.save(); bodyFrame();
    paws.filter(raised).forEach((q) => arm(...q));
    g.restore();
}
