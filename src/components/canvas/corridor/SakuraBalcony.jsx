import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SAKURA, REAL, DOORWAY_REF, ENTRANCE_HIDE_Z, FLOOR_Y, SUN, bayCount, corridorState } from './sakuraTheme';
import { useSakuraTextures } from './useSakuraTextures';
import { corridorSeen, heroPlace } from './corridorLight';
import { breeze, gustGlsl } from './breeze';
import { Curtains } from './Curtains';
import { ShadedBox } from './timber';
import { joined, shadedBox } from './timberShapes';
import { WINDOWS, vec3 } from './corridorLooks';

const CEILING_Y = 1.75;
const LINTEL_Y = 1.1;
const POST = 0.15;

const tiled = (source, repeatX) => {
    const texture = source.clone();
    texture.wrapS = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, 1);
    texture.needsUpdate = true;
    return texture;
};

const upright = (source, boards = 1) => {
    const texture = tiled(source, 1);
    texture.wrapT = THREE.RepeatWrapping;
    texture.rotation = Math.PI / 2;
    texture.repeat.set(1.6, boards);
    return texture;
};

/* Paper screens with the shadow of a sakura branch stirring on them. */
const useScreenMaterial = (map, branch) => {
    const material = useMemo(() => {
        const m = new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, toneMapped: false });
        m.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = breeze.uTime;
            shader.uniforms.uBranch = { value: branch };
            shader.fragmentShader = `uniform float uTime;\nuniform sampler2D uBranch;\n${shader.fragmentShader}`.replace(
                '#include <map_fragment>',
                `#include <map_fragment>
                float paper = smoothstep(0.55, 0.75, diffuseColor.g);
                vec2 sUv = vec2(vMapUv.x * 1.9 + 0.13, vMapUv.y * 1.25 - 0.18);
                sUv += vec2(sin(uTime * 0.8 + sUv.y * 3.0), cos(uTime * 1.1 + sUv.x * 4.0)) * 0.012;
                float shadow = texture2D(uBranch, sUv, 3.6).a;
                diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.74, 0.60, 0.56), shadow * paper * 0.60);
                // daylight stands behind the paper: strongest in the middle, fading towards the floor
                diffuseColor.rgb *= mix(vec3(1.0), (0.86 + 0.20 * smoothstep(0.05, 0.75, vMapUv.y)) * ${vec3(WINDOWS.paper)}, paper);`
            );
        };
        return m;
    }, [map, branch]);
    useEffect(() => () => material.dispose(), [material]);
    return material;
};

/* Sakura branch hanging into the opening: the bough bends slowly from its root, the twigs swing more and later, and
   the blossoms tremble. All of it in the gusts that also fill the curtains. */
const createBranchMaterial = (map) => {
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });
    m.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = breeze.uTime;
        shader.vertexShader = `uniform float uTime;\n${gustGlsl}\n${shader.vertexShader}`.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float place = (modelMatrix * instanceMatrix[3]).z, phase = place * 0.9;
            float reach = uv.x * uv.x, drop = 1.0 - uv.y;
            float now = gust(uTime - uv.x * 0.35, place), later = gust(uTime - 0.5 - uv.x * 0.5 - drop * 0.4, place);
            // the wind presses the bough down and along; it springs back in slow swings
            transformed.y += reach * (0.05 - 0.20 * now + sin(uTime * 1.25 + phase) * (0.035 + 0.055 * now) + sin(uTime * 2.7 + phase * 1.7) * 0.020 * now);
            transformed.x += (reach * 0.06 + drop * 0.10) * later + drop * sin(uTime * 1.45 + phase - uv.x * 2.0) * (0.020 + 0.055 * later);
            transformed.z += (reach + drop * 0.6) * (0.10 * later + sin(uTime * 1.1 + phase + 1.0) * 0.05);
            transformed.xy += vec2(sin(uTime * 5.2 + uv.y * 31.0 + phase), cos(uTime * 4.6 + uv.x * 37.0 + uv.y * 9.0)) * (0.0025 + 0.0065 * now);`
        );
    };
    return m;
};

/* Sunbeams through the openings: each brightens and fades in its own time. */
const createShaftMaterial = (map) => {
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: WINDOWS.beam[0], opacity: WINDOWS.beam[1], blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });
    m.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = breeze.uTime;
        shader.vertexShader = `uniform float uTime;\nvarying float vBeam;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
            float own = instanceMatrix[3].x * 0.51;
            vBeam = 1.0 + 0.33 * sin(uTime * 0.45 + own) + 0.10 * sin(uTime * 1.3 + own * 0.53);`);
        shader.fragmentShader = `varying float vBeam;\n${shader.fragmentShader}`.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vBeam;');
    };
    m.customProgramCacheKey = () => 'sunbeam';
    return m;
};

// Parts that reach out behind the wall must not show through the door next to them
const BEHIND_DOORWAY = { stencilWrite: true, stencilRef: DOORWAY_REF, stencilFunc: THREE.NotEqualStencilFunc };

// ends, top, underside, room side, garden side
const POST_SHADES = ['#8f7264', '#ffe9d4', '#ffffff', '#ffffff', '#e9d3c2', '#8f7264'];
const LINTEL_SHADES = ['#ffffff', '#ffffff', '#ffffff', '#7d6457', '#e9d3c2', '#7d6457'];
const LIGHT_ON_TIMBER = ['#a58673', '#a58673', '#ffeedd', '#6e574a', '#d8bfae', '#ffffff'];

/* Railing of the veranda in solid timber: three rails, posts, and short balusters between the lower two. */
const Railing = ({ width, beam }) => {
    const uprights = useRef();
    const count = Math.max(1, Math.round(width / 0.6));
    const { along, up } = useMemo(() => {
        const maps = { along: tiled(beam, width / 1.8), up: upright(beam) };
        maps.up.repeat.set(0.5, 1);
        return maps;
    }, [beam, width]);
    useEffect(() => () => { along.dispose(); up.dispose(); }, [along, up]);
    useEffect(() => {
        const dummy = new THREE.Object3D();
        for (let i = 0; i < count; i++) {
            const x = -width / 2 + (i + 0.5) * (width / count);
            dummy.position.set(x - width / count / 4, FLOOR_Y + 0.34, -0.86);
            dummy.scale.set(0.095, 0.68, 0.085);
            dummy.updateMatrix();
            uprights.current.setMatrixAt(i * 2, dummy.matrix);
            dummy.position.set(x + width / count / 4, FLOOR_Y + 0.28, -0.86);
            dummy.scale.set(0.045, 0.36, 0.04);
            dummy.updateMatrix();
            uprights.current.setMatrixAt(i * 2 + 1, dummy.matrix);
        }
        uprights.current.instanceMatrix.needsUpdate = true;
        uprights.current.computeBoundingSphere();
    }, [count, width]);
    const rails = useMemo(() => joined([[0.735, 0.12, 0.14], [0.485, 0.06, 0.06], [0.09, 0.08, 0.07]].map(([y, height, depth]) => (
        { geometry: shadedBox([width, height, depth], LIGHT_ON_TIMBER), at: [0, FLOOR_Y + y, -0.86] }
    ))), [width]);
    useEffect(() => () => rails.dispose(), [rails]);
    const timber = (map) => <meshBasicMaterial {...BEHIND_DOORWAY} map={map} vertexColors toneMapped={false} />;
    return (
        <group>
            <mesh geometry={rails}>{timber(along)}</mesh>
            <instancedMesh key={count} ref={uprights} args={[null, null, count * 2]}><ShadedBox args={[1, 1, 1]} colors={LIGHT_ON_TIMBER} />{timber(up)}</instancedMesh>
        </group>
    );
};

/**
 * Balcony that fills a left wall stretch of `width` units. Local axes follow the wall:
 * x runs along it (away from the entrance), +z points into the corridor, -z out into the garden.
 */
export const BalconyWall = ({ width, position, rotation }) => {
    const [bayMap, branchMap, beamMap, shaftMap] = useSakuraTextures(
        [REAL.bay, REAL.branch, REAL.beam, SAKURA.shaft]
    );
    const root = useRef();
    const posts = useRef();
    const shafts = useRef(), branches = useRef();

    const bays = bayCount(width);
    const bayWidth = width / bays;
    const textures = useMemo(() => ({
        bay: tiled(bayMap, bays),
        veranda: tiled(beamMap, width / 1.5),
        post: upright(beamMap),
        lintel: tiled(beamMap, width / 2.2),
        side: upright(beamMap, 5),
    }), [bayMap, beamMap, bays, width]);
    useEffect(() => () => Object.values(textures).forEach((t) => t.dispose()), [textures]);

    const screenMaterial = useScreenMaterial(textures.bay, branchMap);
    const branchMaterial = useMemo(() => createBranchMaterial(branchMap), [branchMap]);
    const shaftMaterial = useMemo(() => createShaftMaterial(shaftMap), [shaftMap]);
    useEffect(() => () => { branchMaterial.dispose(); shaftMaterial.dispose(); }, [branchMaterial, shaftMaterial]);

    useEffect(() => {
        if (!posts.current) return;
        const dummy = new THREE.Object3D();
        for (let i = 0; i <= bays; i++) {
            const x = THREE.MathUtils.clamp(-width / 2 + i * bayWidth, -width / 2 + POST / 2, width / 2 - POST / 2);
            dummy.position.set(x, 0, 0.02);
            dummy.updateMatrix();
            posts.current.setMatrixAt(i, dummy.matrix);
        }
        posts.current.instanceMatrix.needsUpdate = true;
        posts.current.computeBoundingSphere();
        for (let i = 0; i < bays; i++) {
            const start = -width / 2 + i * bayWidth, slot = bays - 1 - i;            // the farthest is painted first
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1 - (i % 3) * 0.08, 1);
            dummy.position.set(start + bayWidth * 0.55, 0.40, -0.34 - (i % 2) * 0.12);
            dummy.updateMatrix();
            branches.current.setMatrixAt(slot, dummy.matrix);
            dummy.scale.setScalar(1);
            dummy.rotation.set(-0.62, 0, 0);
            dummy.position.set(start + bayWidth * 0.62, -0.42, 0.95);
            dummy.updateMatrix();
            shafts.current.setMatrixAt(slot, dummy.matrix);
        }
        [branches.current, shafts.current].forEach((mesh) => {
            mesh.instanceMatrix.needsUpdate = true;
            mesh.computeBoundingSphere();
            mesh.boundingSphere.radius += 0.5;                 // room to sway
        });
    }, [bays, bayWidth, width]);

    useFrame(({ camera }) => {
        if (!root.current) return;
        root.current.visible = camera.position.z < ENTRANCE_HIDE_Z && !corridorState.insideDoor;
    });

    const openings = useMemo(() => {
        const starts = Array.from({ length: bays }, (_, i) => -width / 2 + i * bayWidth);
        return starts.map((start) => ({ from: start + bayWidth * 0.255, to: start + bayWidth - POST / 2 - 0.01 }));
    }, [bays, bayWidth, width]);
    if (width <= 0.05) return null;

    return (
        <group ref={root} position={position} rotation={rotation}>
            {/* veranda and its railing */}
            <mesh position={[0, FLOOR_Y, -0.45]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[width, 0.9]} />
                <meshBasicMaterial {...BEHIND_DOORWAY} map={textures.veranda} color="#ffd9b0" toneMapped={false} />
            </mesh>
            <Railing width={width} beam={beamMap} />

            {/* side walls that close the balcony off next to a door */}
            {[-1, 1].map((end) => (
                <mesh key={end} position={[end * (width / 2 - 0.02), 0, -0.52]} rotation={[0, Math.PI / 2, 0]}>
                    <planeGeometry args={[1.02, CEILING_Y * 2]} />
                    <meshBasicMaterial {...BEHIND_DOORWAY} map={textures.side} side={THREE.DoubleSide} forceSinglePass color="#d9b096" toneMapped={false} />
                </mesh>
            ))}

            {/* transom and paper screens, then solid timber in front of them */}
            <mesh material={screenMaterial}>
                <planeGeometry args={[width, 3.5]} />
            </mesh>
            <instancedMesh key={bays} ref={posts} args={[null, null, bays + 1]}>
                <ShadedBox args={[POST, CEILING_Y * 2, 0.17]} colors={POST_SHADES} />
                <meshBasicMaterial map={textures.post} vertexColors toneMapped={false} />
            </instancedMesh>
            <mesh position={[0, LINTEL_Y + 0.02, 0.02]}>
                <ShadedBox args={[width, 0.12, 0.13]} colors={LINTEL_SHADES} />
                <meshBasicMaterial map={textures.lintel} vertexColors toneMapped={false} />
            </mesh>

            <Curtains openings={openings} y={LINTEL_Y - 0.05} />
            <instancedMesh key={`b${bays}`} ref={branches} args={[null, null, bays]} material={branchMaterial} renderOrder={-1}>
                <planeGeometry args={[bayWidth * 0.98, bayWidth * 0.524, 18, 10]} />
            </instancedMesh>
            <instancedMesh key={`s${bays}`} ref={shafts} args={[null, null, bays]} material={shaftMaterial}>
                <planeGeometry args={[bayWidth * 0.55, 3.25]} />
            </instancedMesh>
        </group>
    );
};

/* ---------- floor ---------- */
const MAX_SPANS = 3;

/**
 * Wooden floor with live sunlight: every point looks towards the sun and checks what stands in the way, the
 * screens and beams of the balcony or a swaying branch, so the light pattern always matches the wall.
 */
export const SunlitFloor = ({ zStart, zEnd, spans }) => {
    const [floor, bay, branch, hero] = useSakuraTextures([REAL.floor, REAL.bay, REAL.branch, REAL.heroShadow], [REAL.floor, REAL.bay]);
    if (floor.wrapT !== THREE.RepeatWrapping) {
        floor.wrapT = THREE.RepeatWrapping;
        floor.anisotropy = 4;
        floor.needsUpdate = true;
    }
    const material = useMemo(() => new THREE.ShaderMaterial({
        toneMapped: false,
        fog: true,
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
            uSpans: { value: Array.from({ length: MAX_SPANS }, (_, i) => {
                const span = spans[i];
                return span ? new THREE.Vector3(span.high, span.low, bayCount(span.high - span.low)) : new THREE.Vector3(1e4, 1e4 - 1, 1);
            }) },
            uSun: { value: new THREE.Vector3(...SUN) },
        }]),
        vertexShader: /* glsl */`
            #include <fog_pars_vertex>
            varying vec3 vWorld;
            void main() {
                vec4 world = modelMatrix * vec4(position, 1.0);
                vWorld = world.xyz;
                vec4 mvPosition = viewMatrix * world;
                gl_Position = projectionMatrix * mvPosition;
                #include <fog_vertex>
            }`,
        fragmentShader: /* glsl */`
            #include <fog_pars_fragment>
            uniform sampler2D uFloor, uBay, uBranch, uHeroShape;
            uniform vec3 uSpans[${MAX_SPANS}];
            uniform vec3 uSun, uHero;
            uniform float uTime;
            varying vec3 vWorld;
            ${corridorSeen}
            float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }

            // what stands at height y, place z of the balcony wall. x: light that comes through, y: place along the bay
            vec2 balcony(float y, float z, float soft) {
                float inside = 0.0, frame = 0.0;
                for (int i = 0; i < ${MAX_SPANS}; i++) {
                    vec3 s = uSpans[i];
                    float along = (s.x - z) / (s.x - s.y);
                    // the balcony goes on behind the first stretch; the others end softly next to a door
                    float rim = 0.3 / (s.x - s.y);
                    float here = (i == 0 ? step(-9.0 * rim, along) : smoothstep(-rim, rim, along)) * smoothstep(1.0 + rim, 1.0 - rim, along);
                    inside += here;
                    frame += here * along * s.z;
                }
                vec4 b = textureLod(uBay, vec2(frame, y / 3.5 + 0.5), soft);
                // paper lets most of the light through, timber none
                return vec2(inside * mix(1.0, smoothstep(0.30, 0.62, b.g) * 0.72, b.a), frame);
            }

            void main() {
                // boards of photographed oak: every board shows another plank of the photo, so nothing repeats
                float across = (vWorld.x + 3.5) / 0.25;
                float board = floor(across);
                float inBoard = fract(across);
                float pick = floor(hash(board + 1.0) * 9.0);
                float turned = step(0.5, hash(board + 17.0));
                vec2 grain = vec2((pick + mix(inBoard, 1.0 - inBoard, turned)) / 9.0, vWorld.z / 2.25 * mix(1.0, -1.0, turned) + hash(board + 5.0));
                vec2 flat_ = vec2(across / 9.0, vWorld.z / 2.25);
                vec3 wood = textureGrad(uFloor, grain, dFdx(flat_), dFdy(flat_)).rgb;
                wood *= mix(vec3(0.84, 0.82, 0.80), vec3(1.14, 1.12, 1.08), hash(board + 31.0));
                float detail = 1.0 - smoothstep(0.02, 0.35, fwidth(across));
                // the joint, as wide as a pixel at least but then fainter, so it never breaks into dashes
                float wide = fwidth(across);
                float gap = 1.0 - (1.0 - smoothstep(0.0, 0.03 + wide, min(inBoard, 1.0 - inBoard))) * 0.03 / (0.03 + wide);
                wood *= mix(0.45, 1.0, gap);

                // where the ray towards the sun passes the balcony wall
                float t = vWorld.x + 3.5;
                float y = -1.75 + uSun.y * t;
                float z = vWorld.z + uSun.z * t;
                float soft = 2.0 + t * 0.42;
                vec2 wall = balcony(y, z, soft);
                float light = wall.x * step(y, 1.75);
                float frame = wall.y;

                vec2 bUv = vec2(frame * 0.98 - 0.03, (y - 0.40) / 2.05 + 0.5);
                bUv = vec2(fract(bUv.x), bUv.y);
                bUv += vec2(sin(uTime * 1.05 + frame * 2.0), sin(uTime * 0.8 + frame)) * 0.014;
                float leaves = textureLod(uBranch, bUv, soft + 1.4).a * step(0.02, bUv.x) * step(bUv.x, 0.98);
                vec2 bUv2 = vec2(fract(frame * 0.62 + 0.4), (y + 1.35) / 2.1 + sin(uTime * 0.9 + frame * 3.0) * 0.012);
                leaves = max(leaves, textureLod(uBranch, bUv2, soft + 1.4).a * 0.6);
                light *= 1.0 - smoothstep(0.15, 0.80, leaves) * 0.72;
                light *= smoothstep(6.9, 4.2, t);

                // the character stands in that light: its shadow gets softer the farther it reaches
                vec2 away = vWorld.xz - uHero.xy;
                vec2 sunward = normalize(uSun.xz);
                // a gap between the branches lets the sun fall on this spot
                float pool = smoothstep(2.3, 0.5, length((away - vec2(0.60, -0.10)) * vec2(0.52, 0.95))) * uHero.z;
                light = max(light, pool * (0.92 - 0.42 * smoothstep(0.15, 0.80, leaves)));
                float behind = -dot(away, sunward);
                float side = dot(away, vec2(sunward.y, -sunward.x));
                float tall = behind * uSun.y / length(uSun.xz);
                vec2 shape = vec2((side + 1.15) / 2.40, tall / 2.35);
                float person = textureLod(uHeroShape, shape, 1.0 + behind * 0.75).r * step(0.0, shape.x) * step(shape.x, 1.0) * step(0.0, shape.y) * step(shape.y, 1.0);
                light *= 1.0 - person * uHero.z * 0.92 * smoothstep(-0.10, 0.10, behind);
                // the dark room under the throne, under its feet, under his boots and at the tip of the sword
                float under = length(max(abs(away - vec2(0.0, -0.08)) - vec2(0.56, 0.26), 0.0));
                vec2 feet = vec2(abs(away.x) - 0.59, away.y - 0.25), tip = away - vec2(-0.555, 0.50);
                vec2 stood = (vec2(abs(away.x) - 0.40, away.y - 0.50)) * vec2(1.3, 0.80);
                float contact = max(0.95 * exp(-under * under * 30.0), max(0.9 * exp(-dot(stood, stood) * 60.0), max(0.8 * exp(-dot(feet, feet) * 110.0), 0.7 * exp(-dot(tip, tip) * 420.0)))) * uHero.z;

                vec3 color = wood * mix(vec3(0.64, 0.57, 0.58), ${vec3(WINDOWS.sun)}, light);
                color *= (1.0 - contact * 0.80) * (1.0 - person * uHero.z * 0.16);

                // varnish: every board lies a hair differently and mirrors the balcony and the gold wall
                vec3 eye = normalize(cameraPosition - vWorld);
                // looking steeply down there is nothing to see in the varnish
                float mirror = smoothstep(0.62, 0.42, eye.y);
                if (mirror > 0.0) {
                float shine = dot(wood, vec3(0.5));
                vec3 n = normalize(vec3((hash(board + 47.0) - 0.5) * 0.030 + (inBoard - 0.5) * 0.028 * detail, 1.0, (hash(board + 71.0) - 0.5) * 0.02));
                vec3 r = reflect(-eye, n);
                vec3 seen;
                if (r.x < -0.001) {
                    float d = (vWorld.x + 3.5) / -r.x;
                    float hy = -1.75 + r.y * d;
                    vec2 w = balcony(hy, vWorld.z + r.z * d, clamp(4.3 + d * 0.25, 4.3, 6.5));
                    vec3 garden = mix(vec3(0.93, 0.70, 0.72), vec3(0.95, 0.98, 1.0), smoothstep(-0.8, 0.4, hy)) * ${vec3(WINDOWS.outside)};
                    // a mirror in wood is never sharp: the edge towards the dark ceiling melts away
                    vec3 roof = vec3(0.17, 0.09, 0.055);
                    float haze = 0.22 + d * 0.10;
                    seen = mix(garden * w.x * smoothstep(0.0, 0.7, d) + vec3(0.10, 0.05, 0.03), roof, smoothstep(1.55 - haze, 1.55 + haze, hy));
                } else {
                    seen = corridorSeen(vWorld, r, 0.6);
                }
                float fresnel = 0.035 + 0.965 * pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 5.0);
                color = mix(color, seen, fresnel * (0.50 + 0.22 * smoothstep(0.1, 0.5, shine)) * mix(0.35, 1.0, gap) * (1.0 - contact * 0.7) * mirror);
                }
                // light gets lost where floor and wall meet
                color *= mix(0.50, 1.0, smoothstep(0.0, 0.42, 3.5 - abs(vWorld.x)));

                color *= 1.0 - contact * 0.45;
                gl_FragColor = vec4(color, 1.0);
                #include <fog_fragment>
                #include <colorspace_fragment>
            }`,
    }), [spans]);
    Object.assign(material.uniforms, { uTime: breeze.uTime, uFloor: { value: floor }, uBay: { value: bay }, uBranch: { value: branch }, uHeroShape: { value: hero }, uHero: heroPlace });
    useEffect(() => () => material.dispose(), [material]);

    return (
        <mesh position={[0, FLOOR_Y, (zStart + zEnd) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={material}>
            <planeGeometry args={[7, zStart - zEnd]} />
        </mesh>
    );
};

const HAZE = { color: new THREE.Color('#f6dcb8'), near: 20, far: 62 };

/** Warm, hazy light in the corridor. It blends softly with the light of the rooms on the way in and out. */
export const CorridorAtmosphere = () => {
    const own = useRef({ fog: null, background: null }); // settings the app declared, before they are blended here
    const now = useRef(null);
    useFrame(({ scene, camera }, delta) => {
        const { fog, background } = scene;
        if (!fog) return;
        if (own.current.fog?.object !== fog) {
            own.current.fog = { object: fog, color: fog.color.clone(), near: fog.near, far: fog.far };
        }
        const sky = background?.isColor ? background : null;
        if (sky && own.current.background?.object !== sky) {
            own.current.background = { object: sky, color: sky.clone() };
        }
        const outside = camera.position.z >= ENTRANCE_HIDE_Z;
        const target = outside || corridorState.insideDoor ? own.current.fog : HAZE;
        const skyColor = target === HAZE ? HAZE.color : own.current.background?.color;
        if (!now.current || outside) {
            now.current = { color: target.color.clone(), near: target.near, far: target.far, sky: (skyColor ?? target.color).clone() };
        }
        const state = now.current;
        const k = 1 - Math.exp(-4 * Math.min(delta, 0.1));
        state.color.lerp(target.color, k);
        if (skyColor) state.sky.lerp(skyColor, k);
        // blended as density, because rooms without fog have it pushed very far away
        state.near = 1 / THREE.MathUtils.lerp(1 / state.near, 1 / target.near, k);
        state.far = 1 / THREE.MathUtils.lerp(1 / state.far, 1 / target.far, k);
        fog.color.copy(state.color);
        fog.near = state.near;
        fog.far = state.far;
        if (sky) sky.copy(state.sky);
    });
    return null;
};
