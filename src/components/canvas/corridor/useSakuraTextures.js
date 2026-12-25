import { useTexture } from '@react-three/drei';
import * as THREE from 'three';

/** Loads painted artwork with true colours. `wrap` lists the paths that repeat sideways. */
export const useSakuraTextures = (paths, wrap = []) => {
    const textures = useTexture(paths);
    textures.forEach((texture, i) => {
        const wrapS = wrap.includes(paths[i]) ? THREE.RepeatWrapping : texture.wrapS;
        if (texture.colorSpace === THREE.SRGBColorSpace && texture.wrapS === wrapS && texture.anisotropy > 1) return;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = wrapS;
        texture.anisotropy = 8;
        texture.needsUpdate = true;
    });
    return textures;
};


/** Loads pictures that hold measurements instead of colours, such as which way a surface faces. */
export const useDataTextures = (paths) => {
    const textures = useTexture(paths);
    textures.forEach((texture) => {
        if (texture.colorSpace === THREE.NoColorSpace) return;
        texture.colorSpace = THREE.NoColorSpace;
        texture.needsUpdate = true;
    });
    return textures;
};
