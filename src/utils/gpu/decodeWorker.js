// Fetches and decodes a picture away from the main thread
// into strips of at most `strip` pixels, which the page can hand to the GPU one per frame
self.onmessage = async ({ data: { id, url, flipY, premultiply, strip } }) => {
    try {
        const blob = await (await fetch(url)).blob();
        const bitmap = await createImageBitmap(blob, {
            imageOrientation: flipY ? 'flipY' : 'none',
            premultiplyAlpha: premultiply ? 'premultiply' : 'none',
            colorSpaceConversion: 'none',
        });
        const { width, height } = bitmap, rows = Math.max(32, Math.floor(strip / width));
        if (width * height <= strip * 1.5) {
            self.postMessage({ id, bitmap }, [bitmap]);
            return;
        }
        const strips = [];
        const as = { premultiplyAlpha: premultiply ? 'premultiply' : 'none', colorSpaceConversion: 'none' };
        for (let y = 0; y < height; y += rows) strips.push(await createImageBitmap(bitmap, 0, y, width, Math.min(rows, height - y), as));
        bitmap.close();
        self.postMessage({ id, strips, width, height }, strips);
    } catch {
        self.postMessage({ id });
    }
};
