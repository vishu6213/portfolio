import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { EVENING, keep, light } from './eveningTheme';
import { roomVertex, woodFragment } from './eveningShaders';

/** The timber material, with its own tint; shared by the veranda and the rods of the scrolls. */
export const useTimber = () => {
    const [deck, deckRelief, beam, beamRelief] = useTexture([EVENING.deck, EVENING.deckRelief, EVENING.beam, EVENING.beamRelief]);
    return keep('timber', () => {
        [deck, beam].forEach((texture) => { texture.colorSpace = THREE.SRGBColorSpace; });
        [deck, deckRelief, beam, beamRelief].forEach((texture) => {
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            texture.anisotropy = 4;
            texture.needsUpdate = true;
        });
        const wood = (map, relief, tint, gloss, bump) => new THREE.ShaderMaterial({
            vertexShader: roomVertex, fragmentShader: woodFragment, toneMapped: false,
            uniforms: { ...light, uMap: { value: map }, uRelief: { value: relief }, uTint: { value: new THREE.Color(...tint) }, uGloss: { value: gloss }, uBump: { value: bump } },
        });
        return {
            floor: wood(deck, deckRelief, [1.25, 1.05, 0.98], 0.62, 1.0),
            ceiling: wood(deck, deckRelief, [0.42, 0.34, 0.32], 0, 1.0),
            thread: wood(beam, beamRelief, [2.6, 1.5, 0.9], 0.2, 0.3),
            frame: wood(beam, beamRelief, [0.62, 0.55, 0.60], 0.35, 0.8),
        };
    });
};
