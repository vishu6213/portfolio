import { useCallback, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sky, SKY_GLSL } from './skyLight';
import { useFlight } from './flight';

const SERIF = 'Georgia, "Times New Roman", serif';
const WIDTH = 2048;
const HEIGHT = 560;

const paint = (title, lines) => {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    const write = (text, font, y) => {
        ctx.font = font;
        ctx.shadowColor = 'rgba(14, 38, 92, 0.85)';
        [34, 34, 6].forEach((blur) => { ctx.shadowBlur = blur; ctx.fillText(text, WIDTH / 2, y); });
    };
    write(title, `700 208px ${SERIF}`, 236);
    lines.forEach((line, i) => write(line, `italic 70px ${SERIF}`, 366 + i * 92));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
};

const plane = new THREE.PlaneGeometry(1, HEIGHT / WIDTH);
const cache = new Map();
const titleMaterial = (title, lines) => {
    if (!cache.has(title)) {
        cache.set(title, new THREE.ShaderMaterial({
            transparent: true, depthWrite: false,
            uniforms: { ...sky, uMap: { value: paint(title, lines) }, uShow: { value: 0 } },
            vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
            fragmentShader: /* glsl */`
                ${SKY_GLSL}
                uniform sampler2D uMap;
                uniform float uShow;
                varying vec2 vUv;
                void main() {
                    // the letters appear out of drifting mist
                    float n = texture2D(uNoise, vUv * vec2(0.9, 0.3) + uTime * 0.004).r;
                    vec4 t = texture2D(uMap, vUv);
                    gl_FragColor = vec4(t.rgb, t.a * smoothstep(n * 0.75, n * 0.75 + 0.25, uShow));
                    #include <colorspace_fragment>
                }`,
        }));
    }
    return cache.get(title);
};

/** A heading in the sky. `showAt()` returns 0..1. */
const SkyTitle = ({ flight, title, lines, width, position, show, lift }) => {
    const mesh = useRef();
    const material = useMemo(() => titleMaterial(title, lines), [title, lines]);
    const base = position[1];
    useFlight(flight, useCallback((f) => {
        const amount = show.current;
        material.uniforms.uShow.value = amount;
        if (!mesh.current) return;
        mesh.current.visible = amount > 0.01;
        mesh.current.position.y = base + Math.sin(f.time * 0.5) * 0.14 + (1 - amount) * 1.2 + (lift?.current ?? 0);
    }, [material, show, base, lift]));
    return <mesh ref={mesh} geometry={plane} material={material} position={position} scale={width} renderOrder={5} raycast={() => null} />;
};

export default SkyTitle;
