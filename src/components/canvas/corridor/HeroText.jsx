import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import cinzel from './cinzelBold.json';
import { corridorSeen } from './corridorLight';

const font = new FontLoader().parse(cinzel);

const NAME = 'VISHVAJEET TIWARI';
const NAME_WIDTH = 3.95;
const NAME_SPACE = 0.045;  // extra room between the letters
const TAGLINE = ['Developer', 'AI Engineer', 'ServiceNow AI Engineer'];
const TAGLINE_SIZE = 0.098;
const TAGLINE_GAP = 0.42;  // equal room between the roles
const NAME_Y = 0.06;       // across the chest of the character, just below the face
const TAGLINE_Y = -0.20;

const advance = (text, size, space = 0) => [...text].reduce((sum, char) => sum + cinzel.glyphs[char].ha / cinzel.resolution * size + space, -space);
const NAME_SIZE = (NAME_WIDTH - NAME_SPACE * (NAME.length - 1)) / advance(NAME, 1);

/* A solid letter or word with polished edges, centred on its own middle. */
const cast = (text, size, depth, bevel, smooth) => {
    const geometry = new TextGeometry(text, {
        font, size, depth, curveSegments: smooth * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelOffset: -bevel * 0.35, bevelSegments: smooth,
    });
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    return geometry.translate(-(min.x + max.x) / 2, -size * 0.35, -depth / 2);
};

/* The blurred darkness a word throws on the air behind it, so it stays readable in front of anything. */
const softShadow = (texts, width, height) => {
    const canvas = document.createElement('canvas');
    const scale = 220;
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#fff';
    ctx.shadowColor = '#fff';
    texts.forEach(({ x, size, text }) => {
        const outline = new Path2D();
        font.generateShapes(text, size).forEach((shape) => {
            const { shape: points } = shape.extractPoints(4);
            points.forEach((point, i) => outline[i ? 'lineTo' : 'moveTo'](point.x, -point.y));
            outline.closePath();
        });
        ctx.save();
        ctx.translate(x - advance(text, size) / 2, size * 0.35);
        for (const blur of [size * 0.5, size * 0.2]) {
            ctx.shadowBlur = blur * scale;
            ctx.fill(outline);
        }
        ctx.restore();
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    return texture;
};

/* Gilded bronze. It mirrors the corridor around it, so the light travels over the letters as they and the visitor move. */
const createGold = () => new THREE.ShaderMaterial({
    transparent: true,
    toneMapped: false,
    uniforms: { uOpacity: { value: 1 }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
        varying vec3 vNormalW, vWorld;
        void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            vNormalW = mat3(modelMatrix) * normal;
            gl_Position = projectionMatrix * viewMatrix * world;
        }`,
    fragmentShader: /* glsl */`
        uniform float uOpacity, uTime;
        varying vec3 vNormalW, vWorld;
        ${corridorSeen}
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
        }
        void main() {
            vec3 n = normalize(vNormalW);
            vec3 eye = normalize(cameraPosition - vWorld);
            float face = smoothstep(0.90, 0.99, n.z);
            // hand-beaten metal: shallow dents on the face
            vec2 q = vWorld.xy * 26.0;
            vec2 dent = vec2(noise(q + 3.1) - noise(q + vec2(1.1, 0.0) + 3.1), noise(q) - noise(q + vec2(0.0, 1.1)));
            n = normalize(n + vec3(dent * 0.07 * (1.0 - smoothstep(0.15, 0.6, fwidth(q.x))), 0.0));
            vec3 r = reflect(-eye, n);
            vec3 seen = corridorSeen(vWorld, r, 0.30);
            vec3 metal = vec3(1.0, 0.73, 0.36);
            float graze = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 4.0);
            vec3 color = seen * mix(metal, vec3(1.0), graze) * 1.25;
            // daylight from the balcony and the sky above it
            float sun = max(dot(n, normalize(vec3(-0.75, 0.55, 0.42))), 0.0);
            color += metal * (0.13 + 0.50 * sun * sun);
            color += vec3(1.0, 0.92, 0.76) * pow(max(dot(r, normalize(vec3(-0.80, 0.42, 0.45))), 0.0), 38.0) * 1.1;
            // polished face, dark patina in the sides
            color = mix(color * vec3(0.46, 0.35, 0.27), color * 1.02 + vec3(0.13, 0.085, 0.03), face);
            // a slow gleam that wanders along the name
            float gleam = pow(0.5 + 0.5 * sin(vWorld.x * 1.35 + vWorld.y * 1.1 - uTime * 0.62), 40.0);
            color += vec3(1.0, 0.90, 0.68) * gleam * (0.42 * face + 0.25);
            gl_FragColor = vec4(min(color, vec3(1.0)), uOpacity);
            #include <colorspace_fragment>
        }`,
});

/* Casting the letters is a tenth of a second of work: done once, when this file is loaded, and kept. */
const castAll = () => {
    const cache = {};
    let pen = -NAME_WIDTH / 2;
    const letters = [...NAME].map((char) => {
        const width = cinzel.glyphs[char].ha / cinzel.resolution * NAME_SIZE;
        const x = pen + width / 2;
        pen += width + NAME_SPACE;
        return { char, x, geometry: char === ' ' ? null : (cache[char] ??= cast(char, NAME_SIZE, 0.035, 0.011, 3)) };
    });
    const widths = TAGLINE.map((text) => advance(text, TAGLINE_SIZE));
    const total = widths.reduce((a, b) => a + b, TAGLINE_GAP * (TAGLINE.length - 1));
    let at = -total / 2;
    const taglines = TAGLINE.map((text, i) => {
        const x = at + widths[i] / 2;
        at += widths[i] + TAGLINE_GAP;
        return { text, x, geometry: cast(text, TAGLINE_SIZE, 0.010, 0.0035, 1) };
    });
    const shadow = [
        softShadow(letters.filter((l) => l.geometry).map((l) => ({ text: l.char, x: l.x, size: NAME_SIZE })), 4.6, 0.6),
        softShadow(taglines.map((l) => ({ ...l, size: TAGLINE_SIZE })), 4.6, 0.4),
    ];
    return { letters, taglines, shadow };
};
const { letters, taglines, shadow } = castAll();

/** Name and roles as cast metal letters floating in front of the character; they part as the visitor walks through. */
const HeroText = ({ position = [0, 0, 0] }) => {
    const groupRef = useRef();
    const letterRefs = useRef([]);
    const taglineRefs = useRef([]);
    const shadowRef = useRef();
    const split = useRef(0);
    const worldPos = useRef(new THREE.Vector3());
    const camera = useThree((s) => s.camera);
    const aspect = useThree((s) => s.size.width / s.size.height);
    const scale = Math.min(1, Math.max(0.55, aspect / 1.6));

    const gold = useMemo(createGold, []);
    useEffect(() => () => gold.dispose(), [gold]);

    useFrame(({ clock }, delta) => {
        if (!groupRef.current) return;
        const t = clock.elapsedTime;
        groupRef.current.getWorldPosition(worldPos.current);
        const distance = camera.position.z - worldPos.current.z;
        const near = distance > -2 && distance < 2.8;
        const amount = near ? (distance > 0 ? (2.8 - distance) / 2.8 : (distance + 2) / 2) : 0;
        split.current = THREE.MathUtils.lerp(split.current, 0.9 * amount * (2 - amount), 1 - Math.exp(-Math.min(delta, 0.05) * 5));
        // the text hangs at eye level: it dissolves just before the camera flies through it
        const opacity = THREE.MathUtils.smoothstep(distance, 0.45, 1.5);
        groupRef.current.visible = opacity > 0.001;
        /* eslint-disable react-hooks/immutability -- uniforms are meant to change every frame */
        gold.uniforms.uOpacity.value = opacity;
        gold.uniforms.uTime.value = t;
        /* eslint-enable react-hooks/immutability */

        letterRefs.current.forEach((mesh, i) => {
            if (!mesh) return;
            const { x } = letters[i];
            mesh.position.x = x + x * 1.5 * split.current;
            mesh.position.y = NAME_Y + Math.sin(t * 1.1 - i * 0.42) * 0.012;
            // each letter turns a little on its own, like something hanging in moving air
            mesh.rotation.y = Math.sin(t * 0.8 - i * 0.5) * 0.17 + x * 0.35 * split.current;
            mesh.rotation.x = Math.sin(t * 0.65 - i * 0.7) * 0.06;
            mesh.rotation.z = Math.sin(t * 0.7 - i * 0.6) * 0.012 * (1 + split.current * 2);
        });
        taglineRefs.current.forEach((mesh, i) => {
            if (!mesh) return;
            mesh.position.x = taglines[i].x * (1 + split.current);
            mesh.position.y = TAGLINE_Y + Math.sin(t * 0.8 + i) * 0.007;
            mesh.rotation.y = Math.sin(t * 0.6 + i * 1.3) * 0.07;
        });
        if (shadowRef.current) shadowRef.current.children.forEach((mesh, i) => {
            mesh.scale.x = 1 + (i ? 1 : 2.5) * split.current;
            mesh.material.opacity = (i ? 0.88 : 0.80) * opacity * (1 - Math.min(1, split.current * 2.2));
        });
    });

    return (
        <group ref={groupRef} position={position} scale={[scale, Math.sqrt(scale), 1]}>
            <group ref={shadowRef}>
                {shadow.map((texture, i) => (
                    <mesh key={i} position={[0.012, (i ? TAGLINE_Y : NAME_Y) - 0.012, -0.07]} renderOrder={3}>
                        <planeGeometry args={[4.6, i ? 0.4 : 0.6]} />
                        <meshBasicMaterial alphaMap={texture} color="#1d0b05" transparent opacity={0.6} depthWrite={false} toneMapped={false} />
                    </mesh>
                ))}
            </group>
            {letters.map((letter, i) => letter.geometry && (
                <mesh key={i} ref={(el) => (letterRefs.current[i] = el)} position={[letter.x, NAME_Y, 0]} geometry={letter.geometry} material={gold} renderOrder={3.1} />
            ))}
            {taglines.map((item, i) => (
                <mesh key={item.text} ref={(el) => (taglineRefs.current[i] = el)} position={[item.x, TAGLINE_Y, 0]} geometry={item.geometry} material={gold} renderOrder={3.1} />
            ))}
        </group>
    );
};

export default HeroText;
