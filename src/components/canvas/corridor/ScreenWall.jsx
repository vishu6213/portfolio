import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { REAL, SAKURA } from './sakuraTheme';
import { useSakuraTextures } from './useSakuraTextures';
import { inDaylight } from './corridorLight';
import { joined, shadedBox } from './timberShapes';

const PANEL_W = 6.1;
const TOP = 1.75;
// heights of the picture between the boarded base and the plastered strip under the ceiling
const PICTURE = [-1.13, 1.29];
const POST = 0.16;
const clock = { value: 0 };

/* Old paint and gold leaf: the leaf answers the light of the balcony as the visitor walks past. */
const leaf = /* glsl */`
    float gold = smoothstep(0.16, 0.42, sampledDiffuseColor.r - sampledDiffuseColor.b) * smoothstep(0.20, 0.55, sampledDiffuseColor.r);
    vec3 eye = normalize(cameraPosition - vRoom);
    vec3 mirrored = vec3(eye.x, -eye.y, -eye.z);          // the wall looks along -x
    float sheet = 0.5 + 0.5 * sin(floor(vRoom.z * 4.6) * 12.9 + floor(vRoom.y * 4.6) * 78.2);
    float window = 0.5 + 0.5 * sin((vRoom.z + mirrored.z / max(-mirrored.x, 0.12) * 1.3) * 1.7 + sheet * 0.5 + uTime * 0.10);
    float low = pow(1.0 - clamp(-mirrored.x, 0.0, 1.0), 1.6);
    diffuseColor.rgb *= 1.16;
    diffuseColor.rgb += vec3(0.52, 0.36, 0.14) * gold * (0.10 + 0.55 * low) * window * window * (0.75 + 0.5 * sheet);
    // the frame throws a soft shadow on the picture
    diffuseColor.rgb *= mix(0.52, 1.0, smoothstep(0.0, 0.16, ${PICTURE[1].toFixed(2)} - vRoom.y)) * mix(0.72, 1.0, smoothstep(0.0, 0.07, vRoom.y - ${PICTURE[0].toFixed(2)}));
    diffuseColor.rgb *= mix(vec3(0.86, 0.78, 0.72), vec3(1.0), smoothstep(-1.1, 0.1, vRoom.y));`;

const repeated = (source, x, y, turned) => {
    const texture = source.clone();
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.rotation = turned ? Math.PI / 2 : 0;
    texture.repeat.set(x, y);
    texture.needsUpdate = true;
    return texture;
};
// box faces: ends, top, underside, front, back
const RAIL_SHADES = ['#b98f78', '#b98f78', '#ffe6cc', '#5e4334', '#ffffff', '#5e4334'];
const POST_SHADES = ['#8d6b58', '#ffe2c4', '#ffffff', '#ffffff', '#ffffff', '#8d6b58'];
const basic = (options) => new THREE.MeshBasicMaterial({ toneMapped: false, ...options });

/** Right wall: antique folding-screen paintings set into timber, one per panel, above a boarded base. */
const ScreenWall = ({ width, start, trimLeft = 0, trimRight = 0 }) => {
    const paintings = useSakuraTextures(REAL.screens);
    const [beam, boards, plaster, glow] = useSakuraTextures([REAL.beam, REAL.ceiling, REAL.plaster, SAKURA.glow]);
    const panels = Math.max(1, Math.round(width / PANEL_W));
    const panelWidth = width / panels;

    const kit = useMemo(() => {
        const textures = {
            rail: repeated(beam, width / 2.6, 1),
            post: repeated(beam, 1.5, 1, true),
            base: repeated(boards, width / 2.6, 0.22),
            strip: repeated(plaster, width / 1.6, 0.3),
        };
        const time = { uTime: clock };
        const add = (material, extra, key) => { material.userData.uniforms = time; return inDaylight(material, extra, key); };
        const timber = (map) => add(basic({ map, vertexColors: true }), '', 'plain');
        return {
            textures,
            pictures: paintings.map((map) => add(basic({ map }), leaf, 'leaf')),
            rail: timber(textures.rail),
            post: timber(textures.post),
            base: add(basic({ map: textures.base, color: '#f1dccb' }), /* glsl */`
                diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.0, 0.10, -1.17 - vRoom.y));`, 'base'),
            strip: add(basic({ map: textures.strip }), /* glsl */`
                diffuseColor.rgb *= vec3(0.76, 0.68, 0.59) * mix(0.55, 1.0, smoothstep(1.75, 1.48, vRoom.y));`, 'strip'),
            shade: basic({ map: glow, color: '#1c0a04', transparent: true, opacity: 0.5, depthWrite: false }),
        };
    }, [paintings, beam, boards, plaster, glow, width]);
    useEffect(() => () => {
        Object.values(kit.textures).forEach((t) => t.dispose());
        [...kit.pictures, kit.rail, kit.post, kit.base, kit.strip, kit.shade].forEach((m) => m.dispose());
    }, [kit]);
    useFrame((state) => { clock.value = state.clock.elapsedTime; });

    const [low, high] = PICTURE;
    const shapes = useMemo(() => {
        const pictures = [[], [], []];
        for (let p = 0; p < panels; p++) {
            const x = width / 2 - (p + 0.5) * panelWidth, order = Math.round((start - x) / PANEL_W - 0.5);
            pictures[((order % 3) + 3) % 3].push({ geometry: new THREE.PlaneGeometry(panelWidth - POST, high - low), at: [x, (low + high) / 2, 0] });
        }
        const rail = (length, height, depth, x, y) => ({ geometry: shadedBox([length, height, depth], RAIL_SHADES), at: [x, y, 0.015] });
        return {
            pictures: pictures.map((list) => list.length ? joined(list) : null),
            posts: joined(Array.from({ length: panels + 1 }, (_, p) => ({
                geometry: shadedBox([POST, TOP * 2, 0.12], POST_SHADES),
                at: [THREE.MathUtils.clamp(width / 2 - p * panelWidth, -width / 2 + POST / 2, width / 2 - POST / 2), 0, 0.02],
            }))),
            rails: joined([
                rail(width, 0.11, 0.09, 0, high + 0.05),
                rail(width, 0.08, 0.10, 0, low - 0.04),
                rail(width - trimLeft - trimRight, 0.10, 0.07, (trimLeft - trimRight) / 2, -TOP + 0.05),
            ]),
        };
    }, [panels, panelWidth, width, start, low, high, trimLeft, trimRight]);
    useEffect(() => () => [...shapes.pictures, shapes.posts, shapes.rails].forEach((shape) => shape?.dispose()), [shapes]);
    return (
        <group>
            {shapes.pictures.map((geometry, i) => geometry && <mesh key={i} geometry={geometry} material={kit.pictures[i]} />)}
            <mesh geometry={shapes.posts} material={kit.post} />
            <mesh geometry={shapes.rails} material={kit.rail} />
            <mesh position={[0, (high + 0.1 + TOP) / 2, 0]} material={kit.strip}><planeGeometry args={[width, TOP - high - 0.1]} /></mesh>
            <mesh position={[0, (low - 0.08 - TOP) / 2, 0]} material={kit.base}><planeGeometry args={[width, TOP + low - 0.08]} /></mesh>
        </group>
    );
};

export default ScreenWall;
