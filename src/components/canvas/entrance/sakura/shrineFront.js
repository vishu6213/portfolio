import * as THREE from 'three';
import { DOOR, PATH_Y } from './gardenShaders';
import { block, colored, merge, rand } from './gardenModels';

const smooth = THREE.MathUtils.smoothstep;
/** 0 while the visitor is further away than `from`, 1 once nearer than `to`. */
export const reached = (z, from, to) => 1 - smooth(z, to, from);
const PORCH = DOOR.z + 1.95;                                     // the front row of columns

// ---- painting -------------------------------------------------------------------------------------
const sakura = (c, x, y, r, fill, heart) => {
    c.save();
    c.translate(x, y);
    c.fillStyle = fill;
    for (let i = 0; i < 5; i++) {
        c.rotate((Math.PI * 2) / 5);
        c.beginPath();
        c.moveTo(0, -r * 0.1);
        c.bezierCurveTo(r * 0.62, -r * 0.3, r * 0.5, -r * 0.95, r * 0.13, -r);
        c.lineTo(0, -r * 0.84);
        c.lineTo(-r * 0.13, -r);
        c.bezierCurveTo(-r * 0.5, -r * 0.95, -r * 0.62, -r * 0.3, 0, -r * 0.1);
        c.fill();
    }
    c.fillStyle = heart;
    c.beginPath();
    c.arc(0, 0, r * 0.17, 0, 7);
    c.fill();
    c.restore();
};
const goldLeaf = (c, x0, y0, x1, y1) => {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    [[0, '#fff0b8'], [0.3, '#efc566'], [0.52, '#c08a34'], [0.7, '#f3d383'], [1, '#b98232']].forEach(([at, color]) => g.addColorStop(at, color));
    return g;
};
/** A drifting cloud bank as on gilded screens: a row of round lobes with a flat underside. */
const cloud = (c, x, y, w, h, fill, edge) => {
    c.beginPath();
    c.moveTo(x, y);
    const n = Math.max(3, Math.round(w / h));
    for (let i = 0; i < n; i++) {
        const r = w / n / 2, high = h * (0.55 + 0.45 * Math.sin(((i + 0.5) / n) * Math.PI));
        c.ellipse(x + r * (2 * i + 1), y, r * 1.12, high, 0, Math.PI, 0);
    }
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = edge;
    c.stroke();
};

const paintSign = (c) => {
    const W = 1536, H = 320;
    const base = c.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, '#2a1512');
    base.addColorStop(0.5, '#160c0b');
    base.addColorStop(1, '#241110');
    c.fillStyle = base;
    c.fillRect(0, 0, W, H);
    [[104, 92, 58], [1436, 230, 62], [86, 244, 36], [1462, 92, 38]].forEach(([x, y, r]) => sakura(c, x, y, r, 'rgba(214,92,112,.34)', 'rgba(240,196,110,.55)'));
    c.strokeStyle = c.fillStyle = goldLeaf(c, 0, 0, W, H);
    c.lineWidth = 5;
    c.strokeRect(34, 34, W - 68, H - 68);
    c.lineWidth = 2;
    c.strokeRect(46, 46, W - 92, H - 92);
    [[34, 34, 1, 1], [W - 34, 34, -1, 1], [34, H - 34, 1, -1], [W - 34, H - 34, -1, -1]].forEach(([x, y, sx, sy]) => {
        c.save();
        c.translate(x, y);
        c.scale(sx, sy);
        c.beginPath();
        c.moveTo(-8, -8); c.lineTo(86, -8); c.quadraticCurveTo(70, 26, 34, 22); c.quadraticCurveTo(28, 64, -8, 76);
        c.fill();
        c.restore();
    });
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '700 122px Georgia, "Times New Roman", serif';
    if ('letterSpacing' in c) c.letterSpacing = '12px';
    c.fillStyle = 'rgba(0,0,0,.7)';
    c.fillText('VISHVAJEET TIWARI', W / 2 + 8, H / 2 + 11, W - 390);
    const ink = c.createLinearGradient(0, H * 0.3, 0, H * 0.7);
    [[0, '#fff3c4'], [0.45, '#f2c767'], [0.55, '#d59a3d'], [1, '#f7dc92']].forEach(([at, color]) => ink.addColorStop(at, color));
    c.fillStyle = ink;
    c.fillText('VISHVAJEET TIWARI', W / 2 + 5, H / 2 + 6, W - 390);
};

const paintFrieze = (c) => {
    const W = 2048, H = 128;
    c.fillStyle = '#d9a441';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 64; i++) for (let j = 0; j < 4; j++) {            // squares of gold leaf
        c.fillStyle = `hsla(${38 + rand(i, j) * 8}, ${62 + rand(i, j + 9) * 16}%, ${54 + rand(i, j + 5) * 14}%, .6)`;
        c.fillRect(i * 32, j * 32, 31.4, 31.4);
    }
    for (let i = 0; i < 15; i++) {
        const x = i * 142 - 40 + rand(i, 1) * 50, low = i % 2;
        cloud(c, x, low ? 128 : 78, 190 + rand(i, 2) * 70, 34 + rand(i, 3) * 16, low ? '#f8ead0' : '#f3dcb0', '#a8702a');
    }
    for (let i = 0; i < 34; i++) sakura(c, 30 + i * 61 + rand(i, 6) * 30, 24 + rand(i, 7) * 84, 11 + rand(i, 8) * 11, i % 3 ? '#f4b3c2' : '#fff1f0', '#c8433e');
};

const paintGable = (c) => {
    const W = 1024, H = 320;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#8e2018');
    g.addColorStop(1, '#5c120f');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    const gold = goldLeaf(c, 0, 0, W, H);
    [-1, 1].forEach((s) => {
        cloud(c, W / 2 + s * 250 - 110, 292, 220, 46, '#e0ad52', '#fbe3a0');
        cloud(c, W / 2 + s * 150 - 70, 232, 140, 32, '#c98f3b', '#fbe3a0');
        cloud(c, W / 2 + s * 400 - 80, 306, 160, 30, '#c98f3b', '#fbe3a0');
    });
    c.strokeStyle = gold;
    c.lineWidth = 7;
    c.beginPath();
    c.arc(W / 2, 176, 98, 0, 7);
    c.stroke();
    sakura(c, W / 2, 178, 86, gold, '#7c1a14');
};

const paintCurtain = (c) => {
    const W = 512, H = 160;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1d2f63');
    g.addColorStop(1, '#2c4a8c');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#f7efe2';
    c.fillRect(0, H - 34, W, 20);
    c.fillStyle = '#c9433b';
    c.fillRect(0, H - 14, W, 14);
    [92, 256, 420].forEach((x) => sakura(c, x, x === 256 ? 44 : 62, 34, '#f7efe2', '#1d2f63'));
};

const paintCarpet = (c) => {
    const W = 512, H = 512;
    c.fillStyle = '#9c1c22';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 2200; i++) {                                        // the weave
        c.fillStyle = rand(i, 1) > 0.5 ? 'rgba(255,120,110,.05)' : 'rgba(40,0,8,.07)';
        c.fillRect(rand(i, 2) * W, rand(i, 3) * H, 26, 2);
    }
    [[128, 128], [256, 0], [256, 256], [256, 512], [384, 128], [128, 384], [384, 384]].forEach(([x, y], i) => sakura(c, x, y, i % 3 ? 34 : 44, 'rgba(236,180,92,.32)', 'rgba(255,220,150,.4)'));
    c.fillStyle = '#d9a548';
    [[18, 16], [44, 5], [W - 34, 16], [W - 49, 5]].forEach(([x, w]) => c.fillRect(x, 0, w, H));
};

// ---- shapes ---------------------------------------------------------------------------------------
const GABLE = { half: 3.25, y: 3.02, height: 1.35, front: 31.95, back: 26.9 };
/** The "Chinese gable" over the way in: a rounded crest that swings out to upturned tips. */
const crest = (x) => {
    const u = Math.min(1, Math.abs(x) / GABLE.half);
    return GABLE.y + GABLE.height * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, u * 1.06))) ** 1.12 + 0.24 * u ** 7;
};
const crestLine = (drop, z, from = -GABLE.half, to = GABLE.half) => new THREE.CatmullRomCurve3(
    Array.from({ length: 49 }, (_, i) => { const x = from + ((to - from) * i) / 48; return new THREE.Vector3(x, crest(x) - drop, z); }),
);
const crestBand = (top, bottom, depth, z) => {
    const shape = new THREE.Shape(), xs = Array.from({ length: 49 }, (_, i) => -GABLE.half + (i / 48) * 2 * GABLE.half);
    xs.forEach((x, i) => shape[i ? 'lineTo' : 'moveTo'](x, crest(x) - top));
    xs.reverse().forEach((x) => shape.lineTo(x, crest(x) - bottom));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    g.translate(0, 0, z);
    return g;
};
const gable = () => {
    const depth = GABLE.front - GABLE.back, ribs = 15;
    const sheet = (drop, ribbed) => {
        const g = new THREE.PlaneGeometry(1, 1, ribs * 8, 11), { position: p, uv } = g.attributes;
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i) * 2 * GABLE.half, k = 0.5 - p.getY(i);
            const rib = ribbed ? 0.07 * Math.abs(Math.sin((x / GABLE.half) * ribs * Math.PI)) ** 0.7 + 0.024 * (1 - ((k * 11) % 2) / 2) : 0;
            p.setXYZ(i, x, crest(x) - drop + rib, GABLE.back + depth * k);
            uv.setXY(i, x / 2.4, (k * depth) / 2.4);
        }
        g.computeVertexNormals();
        return g;
    };
    const spine = new THREE.CatmullRomCurve3([[0, 0.12, GABLE.back], [0, 0.13, 29.5], [0, 0.17, GABLE.front + 0.08]].map(([x, y, z]) => new THREE.Vector3(x, crest(0) + y, z)));
    const gold = [new THREE.TubeGeometry(crestLine(0.09, GABLE.front + 0.05), 96, 0.022, 6), new THREE.TubeGeometry(crestLine(0.37, GABLE.front + 0.05), 96, 0.028, 6)];
    const disc = (x, y, r, z) => {
        const g = new THREE.CylinderGeometry(r, r * 1.08, 0.05, 28);
        g.rotateX(Math.PI / 2);
        g.translate(x, y, z);
        gold.push(g);
    };
    [-2.75, -1.9, -1.05, 1.05, 1.9, 2.75].forEach((x) => disc(x, crest(x) - 0.23, 0.06, GABLE.front + 0.05));
    disc(0, crest(0) + 0.17, 0.2, GABLE.front + 0.12);
    disc(0, crest(0) + 0.17, 0.11, GABLE.front + 0.15);
    const pendant = new THREE.Shape();                                  // the carved ornament under the peak
    pendant.moveTo(-0.42, 0.06);
    pendant.bezierCurveTo(-0.52, -0.16, -0.3, -0.24, -0.2, -0.14);
    pendant.bezierCurveTo(-0.26, -0.36, -0.08, -0.38, 0, -0.52);
    pendant.bezierCurveTo(0.08, -0.38, 0.26, -0.36, 0.2, -0.14);
    pendant.bezierCurveTo(0.3, -0.24, 0.52, -0.16, 0.42, 0.06);
    const carved = new THREE.ExtrudeGeometry(pendant, { depth: 0.05, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 16 });
    carved.translate(0, crest(0) - 0.36, GABLE.front + 0.03);
    gold.push(carved);

    const face = new THREE.Shape(), xs = Array.from({ length: 41 }, (_, i) => -3 + (i / 40) * 6);
    xs.forEach((x, i) => face[i ? 'lineTo' : 'moveTo'](x, crest(x) - 0.2));
    face.lineTo(3, 2.9);
    face.lineTo(-3, 2.9);
    const panel = new THREE.ShapeGeometry(face), { position: p, uv } = panel.attributes;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 6 + 0.5, (p.getY(i) - 2.9) / 1.6);
    return {
        tiles: merge([sheet(0, true), new THREE.TubeGeometry(crestLine(0.03, GABLE.front), 120, 0.075, 8), new THREE.TubeGeometry(spine, 20, 0.13, 10)]),
        wood: colored(sheet(0.13, false), 0.8),
        board: colored(crestBand(0.1, 0.36, 0.09, GABLE.front - 0.05), 0.1),
        gold: merge(gold),
        panel,
    };
};

/** Straw rope of three strands between the middle columns, thick at its heart. */
const ROPE = { half: 2.46, y: 1.56, sag: 0.2, z: PORCH + 0.3 };
const ropeAt = (x) => ROPE.y - ROPE.sag * (1 - (x / ROPE.half) ** 2);
const rope = () => {
    const strands = [0, 1, 2].map((k) => {
        const line = new THREE.CatmullRomCurve3(Array.from({ length: 150 }, (_, i) => {
            const x = -ROPE.half + (i / 149) * 2 * ROPE.half, r = 0.03 + 0.045 * Math.cos((x / ROPE.half) * 1.45), a = x * 9 + (k * Math.PI * 2) / 3;
            return new THREE.Vector3(x, ropeAt(x) + Math.sin(a) * r, ROPE.z + Math.cos(a) * r);
        }));
        return colored(new THREE.TubeGeometry(line, 210, 0.062, 6), 1 - k * 0.09);
    });
    [-1.2, 0, 1.2].forEach((x) => {                                      // straw tassels
        const g = new THREE.CylinderGeometry(0.035, 0.105, 0.4, 14, 3);
        g.translate(x, ropeAt(x) - 0.27, ROPE.z);
        strands.push(colored(g, 0.95));
    });
    return merge(strands);
};
/** Folded white paper streamers; uv.y runs from 0 at the tip to 1 where they are tied. */
const streamers = () => merge([-1.95, -0.62, 0.62, 1.95].map((x) => {
    const parts = [0, 1, 2, 3].map((k) => {
        const g = new THREE.PlaneGeometry(0.15, 0.17), { position: p, uv } = g.attributes, side = x < 0 ? -1 : 1;
        for (let i = 0; i < p.count; i++) {
            const down = k * 0.115 + 0.085 - p.getY(i);
            p.setXYZ(i, p.getX(i) + side * k * 0.075 + p.getY(i) * side * 0.35, -down, (k % 2) * 0.02);
            uv.setXY(i, uv.getX(i), 1 - down / 0.52);
        }
        g.translate(x, ropeAt(x) - 0.05, ROPE.z + 0.02);
        return g;
    });
    return merge(parts);
}));

const stoneLantern = () => {
    const ring = (r0, r1, h, y, sides = 6) => { const g = new THREE.CylinderGeometry(r0, r1, h, sides).toNonIndexed(); g.translate(0, y, 0); g.computeVertexNormals(); return g; };
    const roof = new THREE.LatheGeometry([[0.05, 0.3], [0.1, 0.2], [0.24, 0.1], [0.37, 0.06], [0.39, 0.0], [0.2, -0.02]].reverse().map(([r, y]) => new THREE.Vector2(r, y)), 6).toNonIndexed();
    roof.translate(0, 1.08, 0);
    roof.computeVertexNormals();
    const posts = Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2, g = block(0.05, 0.27, 0.05).toNonIndexed(); g.translate(Math.sin(a) * 0.185, 0.93, Math.cos(a) * 0.185); return g; });
    return {
        stone: merge([ring(0.27, 0.31, 0.1, 0.05), ring(0.19, 0.25, 0.09, 0.145), ring(0.09, 0.11, 0.5, 0.43, 16), ring(0.24, 0.14, 0.12, 0.73), ring(0.21, 0.24, 0.04, 0.81), roof, ring(0.03, 0.08, 0.13, 1.42, 12), ...posts]),
        light: ring(0.165, 0.165, 0.25, 0.94),
    };
};

/**
 * Everything that dresses the temple's front. It is put on as the visitor walks up: curtains drop,
 * the name board comes down on its chains, the carpet rolls out to the doors, lamps catch light.
 * Returns update({ z, time, open }).
 */
export const dressShrine = ({ group, mesh, lit, keep, paintBoard, timber, vermilion, tiles, stone, gilt, glow, lowTier }) => {
    const board = (w, h, paint) => keep(paintBoard(w, h, paint));
    const still = { shadow: false }, plain = { mirror: false, shadow: false };     // plain: too small or too high to show in the lake

    // the gable, its painted panel, and gilded painting under the eaves
    const crown = gable();
    mesh(crown.tiles, tiles);
    mesh(crown.wood, timber);
    mesh(crown.board, vermilion);
    mesh(crown.gold, gilt, 0, 0, 0, still);
    mesh(crown.panel, lit({ map: board(1024, 320, paintGable), roughness: 0.6 }, { glow: 0.22 }), 0, 0, GABLE.front - 0.42, still);
    mesh(new THREE.PlaneGeometry(17.2, 0.72), lit({ map: board(2048, 128, paintFrieze), roughness: 0.6 }, { glow: 0.16 }), 0, 2.56, DOOR.z + 0.06, still);

    // the name board hangs from the beam above
    const sign = new THREE.Group();
    sign.position.set(0, 3.12, PORCH + 0.62);
    group.add(sign);
    const part = (geometry, material, x, y, z) => { const m = mesh(geometry, material, x, y, z); sign.add(m); return m; };
    part(colored(block(4.5, 0.98, 0.09, 2, 'x'), 0.14), vermilion, 0, -0.56, -0.03);
    part(new THREE.PlaneGeometry(4.36, 0.86), lit({ map: board(1536, 320, paintSign), roughness: 0.38 }, { glow: 0.4 }), 0, -0.56, 0.02);
    [[0, -0.07, 4.58, 0.055], [0, -1.05, 4.58, 0.055], [-2.265, -0.56, 0.055, 1.03], [2.265, -0.56, 0.055, 1.03]].forEach(([x, y, w, h]) => part(block(w, h, 0.13), gilt, x, y, 0));
    [-1.7, 1.7].forEach((x) => part(new THREE.CylinderGeometry(0.018, 0.018, 1.3, 8), gilt, x, 0.6, -0.01));

    // short curtains between the outer columns
    const curtainOn = { value: 0 };
    const cloth = merge([[-6.725, 2.36], [-3.985, 2.34], [3.985, 2.34], [6.725, 2.36]].map(([x, w]) => {
        const g = new THREE.PlaneGeometry(w, 1, 48, 10), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const u = p.getX(i) / w, v = 0.5 - p.getY(i), length = 0.66 - 0.3 * Math.exp(-((u / 0.13) ** 2));   // caught up in the middle
            p.setXYZ(i, p.getX(i) + x, 1.56 - v * length, PORCH - 0.2 + 0.045 * Math.sin(u * 44) * (0.3 + v));
        }
        g.computeVertexNormals();
        return g;
    }));
    mesh(cloth, lit({ map: board(512, 160, paintCurtain), roughness: 0.9, side: THREE.DoubleSide }, {
        glow: 0.18, uniforms: { uCurtain: curtainOn }, head: 'uniform float uCurtain;',
        vertex: `
            float hang = 1.56 - transformed.y, down = clamp(uCurtain * 1.7 - abs(transformed.x) * 0.075, 0.0, 1.0);
            down = 1.0 - pow(1.0 - down, 3.0);
            transformed.y = 1.56 - hang * down;
            transformed.z += hang * (sin(uTime * 1.5 + transformed.x * 1.4) * 0.12 + sin(uTime * 2.7 + transformed.x * 3.1) * 0.04) + (1.0 - down) * sin(transformed.x * 9.0) * 0.05;`,
    }), 0, 0, 0, plain);
    const cord = merge([-6.725, -3.985, 3.985, 6.725].flatMap((x) => {
        const knot = new THREE.SphereGeometry(0.045, 12, 8), tail = new THREE.CylinderGeometry(0.012, 0.04, 0.2, 10);
        knot.translate(x, 1.24, PORCH - 0.13);
        tail.translate(x, 1.11, PORCH - 0.13);
        return [knot, tail];
    }));
    const cords = mesh(cord, lit({ color: '#c62f2c', roughness: 0.8 }), 0, 0, 0, plain);

    // the sacred rope with its paper streamers
    mesh(rope(), lit({ color: '#e3c27f', roughness: 0.95, vertexColors: true }), 0, 0, 0, { mirror: false });
    mesh(streamers(), lit({ color: '#fffaf2', roughness: 0.9, side: THREE.DoubleSide }, {
        glow: 0.3, vertex: `
            float loose = (1.0 - uv.y) * (1.0 - uv.y);
            transformed.z += loose * (sin(uTime * 2.1 + position.x * 5.0) * 0.12 - 0.03);
            transformed.x += loose * sin(uTime * 1.6 + position.x * 3.0) * 0.06;`,
    }), 0, 0, 0, plain);

    // stone lanterns at the head of the bridge
    const lamp = stoneLantern(), lampPaper = lit({ color: '#ffd9a0', roughness: 0.9 }, { glow: 0.9 });
    [-2.75, 2.75].forEach((x) => {
        mesh(lamp.stone, stone, x, PATH_Y, DOOR.z + 3.05, { mirror: false });
        mesh(lamp.light, lampPaper, x, PATH_Y, DOOR.z + 3.05, plain);
    });

    // the carpet: laid along the bridge, shown up to the roll that runs ahead of the visitor
    const CARPET = { from: 44, to: DOOR.z + 0.28, width: 1.75 }, long = CARPET.from - CARPET.to;
    const carpetMap = board(512, 512, paintCarpet);
    carpetMap.wrapS = carpetMap.wrapT = THREE.RepeatWrapping;
    const edge = { value: CARPET.from }, runner = new THREE.PlaneGeometry(CARPET.width, long, 1, 60);
    runner.attributes.uv.array.forEach((v, i, a) => { if (i % 2) a[i] = (v * long) / CARPET.width; });
    runner.rotateX(-Math.PI / 2);
    const carpetLook = { roughness: 0.95, map: carpetMap };
    mesh(runner, lit(carpetLook, { uniforms: { uEdge: edge }, head: 'uniform float uEdge;', fragment: 'if (vWorldAt.z < uEdge) discard;' }), 0, PATH_Y + 0.014, (CARPET.from + CARPET.to) / 2, plain);
    const rollGeometry = new THREE.CylinderGeometry(1, 1, CARPET.width, 28);
    rollGeometry.rotateZ(Math.PI / 2);
    const rollUv = rollGeometry.attributes.uv;
    for (let i = 0; i < rollUv.count; i++) rollUv.setXY(i, rollUv.getY(i), rollUv.getX(i) * 0.6);
    const roll = mesh(rollGeometry, lit(carpetLook), 0, 0, 0, { mirror: false });

    // light from inside: along the seam and under the closed doors, then across the boards as they open
    const seam = keep(new THREE.MeshBasicMaterial({ map: glow, color: '#ffbe6a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
    const pool = seam.clone();
    keep(pool);
    const seamGlow = mesh(new THREE.PlaneGeometry(0.5, 4.6), seam, 0, 0, DOOR.z + 0.09, { mirror: false, shadow: false });
    const poolGlow = mesh(new THREE.PlaneGeometry(5.4, 6.4), pool, 0, PATH_Y + 0.03, DOOR.z + 1.2, { mirror: false, shadow: false });
    poolGlow.rotation.x = -Math.PI / 2;
    [seamGlow, poolGlow].forEach((m) => { m.renderOrder = 4; });

    return ({ z, time, open }) => {
        curtainOn.value = reached(z, 51, 42);
        cords.scale.setScalar(smooth(curtainOn.value, 0.75, 0.95) || 0.0001);

        // the board drops on its chains and swings itself still
        const down = reached(z, 50, 42), settle = Math.sin(down * Math.PI);
        sign.position.y = 3.12 + (1 - down) ** 2 * 2.1;
        sign.rotation.x = 0.13 + Math.sin(time * 2.4) * (0.012 + 0.1 * settle);
        sign.rotation.z = Math.sin(time * 1.9 + 1) * 0.02 * settle;

        const laid = reached(z, 47.5, 38), wound = 1 - laid;
        edge.value = CARPET.from - long * laid;
        const radius = 0.045 + 0.2 * Math.sqrt(wound);
        roll.visible = laid < 0.999;
        roll.position.set(0, PATH_Y + 0.014 + radius, edge.value);
        roll.rotation.x = -(long * laid) / Math.max(radius, 0.1);
        roll.scale.set(1, radius, radius);

        const near = reached(z, 44, 37), breath = 0.86 + 0.14 * Math.sin(time * 2.2);
        seam.opacity = near * breath * 0.8 * (1 - smooth(open, 0, 0.35));
        pool.opacity = (0.18 * near + 0.5 * smooth(open, 0, 0.6)) * (lowTier ? 0.8 : 1);
    };
};
