import roomFiles from '../components/canvas/corridor/roomFiles.json';
import studioFiles from './studioFiles.json';
import { FILES as guideFiles } from '../components/canvas/corridor/guide/guideFiles';
import { PHONE } from './gpu/phone';

const fetched = new Set();
/**
 * Puts files into the browser's cache one after another, so a door does not have to wait for the network. Nothing is
 * decoded or drawn, so it goes unnoticed during the walk. 'rooms': from the garden on; 'studio': from the corridor on.
 */
export const fetchLater = async (what) => {
    if (fetched.has(what) || PHONE || navigator.connection?.saveData) return;
    fetched.add(what);
    for (const file of what === 'rooms' ? [...guideFiles, ...roomFiles] : studioFiles) {
        try { await (await fetch(file, { priority: 'low' })).blob(); } catch { return; }      // offline: asked for again when needed
    }
};
