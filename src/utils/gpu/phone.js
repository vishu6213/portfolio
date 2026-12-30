import * as THREE from 'three';
import { isTouchDevice } from '../deviceDetect';
import names from './phonePictures.json';
import { texturesOf } from './prepare';

/**
 * A phone's browser closes a page that uses too much memory ("A problem repeatedly occurred" on an iPhone).
 * So a phone gets smaller pictures and holds one room at a time.
 */
export const PHONE = isTouchDevice();

const smaller = new Set(names);
/** Where this device finds a picture. */
export const addressOf = (url) => (PHONE && smaller.has(url) ? `/phone${url}` : url);
if (PHONE) THREE.DefaultLoadingManager.setURLModifier(addressOf);

/** Takes the pictures of everything under `root` off the GPU. One that is still in use is simply sent again. */
export const release = (root) => {
    root.traverse(({ material }) => {
        if (material) [material].flat().forEach((m) => texturesOf(m).forEach((texture) => { if (!texture.isRenderTargetTexture) texture.dispose(); }));
    });
};
