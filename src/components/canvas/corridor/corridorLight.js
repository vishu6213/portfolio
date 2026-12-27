import * as THREE from 'three';
import { WINDOWS, vec3 } from './corridorLooks';

// Where the character stands (x, z) and whether it is there: the floor needs it for the shadow
export const heroPlace = { value: new THREE.Vector3(0, 0, 0) };

/* What a shiny thing at `p` mirrors in direction `r`: the bright balcony on the left, gold screens on the right,
   dark timber above and warm boards below. The corridor is treated as a simple box. */
export const corridorSeen = /* glsl */`
    vec3 corridorSeen(vec3 p, vec3 r, float blur) {
        vec3 far = vec3(sign(r.x) * 3.5, sign(r.y) * 1.75, 0.0);
        float tx = (far.x - p.x) / (abs(r.x) < 1e-4 ? 1e-4 : r.x);
        float ty = (far.y - p.y) / (abs(r.y) < 1e-4 ? 1e-4 : r.y);
        vec3 h = p + r * min(tx, ty);
        vec3 seen;
        if (tx < ty) {
            if (r.x < 0.0) {
                float along = fract(-h.z / 3.7 + 0.2);
                float open = smoothstep(0.25 - blur, 0.25 + blur, along) * smoothstep(1.0 + blur, 1.0 - blur, along);
                vec3 outside = mix(vec3(0.95, 0.72, 0.76), vec3(0.93, 0.97, 1.0), smoothstep(-0.7 - blur, 0.3 + blur, h.y)) * ${vec3(WINDOWS.outside)};
                seen = mix(vec3(0.80, 0.68, 0.52), outside, open);
                seen *= mix(0.42, 1.0, smoothstep(-1.72, -1.72 + 0.25 + blur, h.y));
                seen *= 1.0 - 0.7 * smoothstep(0.16 + blur, 0.02, abs(h.y - 1.12));
            } else {
                seen = mix(vec3(0.17, 0.09, 0.05), vec3(0.62, 0.42, 0.17), smoothstep(-1.2 - blur, -1.2 + blur, h.y) * smoothstep(1.3 + blur, 1.2 - blur, h.y));
            }
            seen = mix(seen, vec3(0.80, 0.66, 0.50), smoothstep(10.0, 45.0, abs(h.z - p.z)));
        } else if (r.y > 0.0) {
            seen = vec3(0.16, 0.085, 0.05) * (0.7 + 0.6 * smoothstep(3.5, -3.5, h.x));
            seen = mix(seen, vec3(0.62, 0.48, 0.34), smoothstep(8.0, 40.0, abs(h.z - p.z)));
        } else {
            seen = mix(vec3(0.26, 0.13, 0.07), vec3(0.72, 0.44, 0.26), smoothstep(1.5, -2.5, h.x));
        }
        return seen;
    }`;

/* Soft daylight of the corridor for flat-coloured surfaces: brighter towards the balcony, deeper in the corners. */
const daylight = /* glsl */`
    float fromWindow = smoothstep(3.6, -3.6, vRoom.x);
    float corner = smoothstep(0.0, 0.55, 1.78 - abs(vRoom.y)) * 0.5 + 0.5;
    diffuseColor.rgb *= mix(${vec3(WINDOWS.room[0])}, ${vec3(WINDOWS.room[1])}, fromWindow) * mix(vec3(0.70, 0.62, 0.58), vec3(1.0), corner);`;

/** Adds the corridor's daylight to a MeshBasicMaterial. `extra` is GLSL that runs after it and may use vRoom. */
export const inDaylight = (material, extra = '', key = 'plain') => {
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, material.userData.uniforms);
        shader.vertexShader = `varying vec3 vRoom;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
            vec4 roomSpot = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
                roomSpot = instanceMatrix * roomSpot;
            #endif
            vRoom = (modelMatrix * roomSpot).xyz;`);
        shader.fragmentShader = `uniform float uTime;\nvarying vec3 vRoom;\n${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>\n${daylight}\n${extra}`);
    };
    material.customProgramCacheKey = () => `daylight-${key}`;
    return material;
};
