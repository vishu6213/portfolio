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


/** Loads pictures that hold measurements instead of colours, such as which way a surface faces. `tiles` lists the paths that repeat. */
export const useDataTextures = (paths, tiles = []) => {
    const textures = useTexture(paths);
    textures.forEach((texture, i) => {
        const wrap = tiles.includes(paths[i]) ? THREE.RepeatWrapping : texture.wrapS;
        if (texture.colorSpace === THREE.NoColorSpace && texture.wrapS === wrap) return;
        texture.colorSpace = THREE.NoColorSpace;
        if (texture.wrapS !== wrap) { texture.wrapS = texture.wrapT = wrap; texture.anisotropy = 8; }
        texture.needsUpdate = true;
    });
    return textures;
};
