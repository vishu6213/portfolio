import { buildIsland } from './islandModel';

// Building the islands takes most of a second, so it happens beside the page, which keeps moving
self.onmessage = ({ data }) => {
    const buffers = [];
    const pack = (geometry) => Object.entries(geometry.attributes).map(([name, { array, itemSize }]) => {
        buffers.push(array.buffer);
        return [name, array, itemSize];
    });
    const models = data.map((island) => {
        const { land, foliage, stones, front, right } = buildIsland(island);
        return { land: pack(land), foliage: pack(foliage), stones: pack(stones), front, right };
    });
    self.postMessage(models, buffers);
};
