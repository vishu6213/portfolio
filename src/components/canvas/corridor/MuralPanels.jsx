import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SAKURA } from './sakuraTheme';
import { useSakuraTextures } from './useSakuraTextures';

const PATHS = [SAKURA.mural, SAKURA.muralWhale, SAKURA.muralDragon];
// how far up the painting the paint moves, and how much
const LIVELINESS = [[0.40, 0.60, 1], [0.44, 0.62, 1], [0.86, 0.98, 0.55]];
const clock = { value: 0 };

/** Materials for the wall paintings: the sea swells, the dragon breathes, and gold leaf catches the light. */
export const useMuralMaterials = () => {
    const maps = useSakuraTextures(PATHS);
    const materials = useMemo(() => maps.map((map, i) => {
        const material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
        material.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = clock;
            shader.uniforms.uLively = { value: new THREE.Vector3(...LIVELINESS[i]) };
            shader.fragmentShader = `uniform float uTime;\nuniform vec3 uLively;\n${shader.fragmentShader}`.replace(
                '#include <map_fragment>',
                /* glsl */`
                vec2 p = vMapUv;
                // still at the wooden parts: wainscot, posts and the joint between the two boards
                float alive = smoothstep(0.195, 0.27, p.y) * (1.0 - smoothstep(uLively.x, uLively.y, p.y)) * uLively.z;
                alive *= smoothstep(0.015, 0.09, p.x) * smoothstep(0.985, 0.91, p.x) * smoothstep(0.008, 0.055, abs(p.x - 0.637));
                p.x += (sin(p.y * 34.0 + uTime * 1.05 + p.x * 8.0) * 0.0026 + sin(p.y * 13.0 - uTime * 0.7) * 0.0022) * alive;
                p.y += (sin(p.x * 26.0 - uTime * 1.3) * 0.0055 + sin(p.x * 61.0 + uTime * 1.9 + p.y * 20.0) * 0.0016) * alive;
                vec4 paint = texture2D(map, p);
                // a sheen that wanders over gold and over the foam
                float gold = smoothstep(0.28, 0.5, paint.r - paint.b) * smoothstep(0.45, 0.75, paint.r) * step(0.2, vMapUv.y);
                float sweep = pow(0.5 + 0.5 * sin(vMapUv.x * 7.0 + vMapUv.y * 4.0 - uTime * 0.75), 14.0);
                float foam = smoothstep(0.72, 0.9, paint.b) * alive * pow(0.5 + 0.5 * sin(vMapUv.x * 31.0 - uTime * 1.6 + vMapUv.y * 19.0), 6.0);
                paint.rgb += vec3(0.30, 0.22, 0.10) * gold * sweep + vec3(0.10) * foam;
                diffuseColor *= paint;`
            );
        };
        material.customProgramCacheKey = () => 'mural';
        return material;
    }), [maps]);
    useEffect(() => () => materials.forEach((material) => material.dispose()), [materials]);
    useFrame((state) => { clock.value = state.clock.elapsedTime; });
    return materials;
};
