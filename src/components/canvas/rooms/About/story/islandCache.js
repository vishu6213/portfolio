import * as THREE from 'three';
import { buildIsland } from './islandModel';

const unpack = (attributes) => {
    const geometry = new THREE.BufferGeometry();
    attributes.forEach(([name, array, size]) => geometry.setAttribute(name, new THREE.BufferAttribute(array, size)));
    geometry.computeBoundingSphere();
    return geometry;
};

const cache = new Map();

/** The islands' geometry, built once in a worker and kept. Suspends until it is there. */
export const readIslands = (islands, share) => {
    const job = cache.get(share) ?? {};
    if (job.models) return job.models;
    if (!job.promise) {
        const settings = islands.map((island) => ({ ...island, share }));
        cache.set(share, job);
        job.promise = new Promise((resolve, reject) => {
            const worker = new Worker(new URL('./islandWorker.js', import.meta.url), { type: 'module' });
            worker.onmessage = ({ data }) => {
                resolve(data.map((m) => ({ ...m, land: unpack(m.land), foliage: unpack(m.foliage), stones: unpack(m.stones) })));
                worker.terminate();
            };
            worker.onerror = reject;
            worker.postMessage(settings);
        }).catch(() => settings.map(buildIsland)).then((models) => { job.models = models; });
    }
    throw job.promise;
};
