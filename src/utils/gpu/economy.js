/** Small savings that add up: what three would otherwise work out anew in every frame. */

/**
 * The same material under a second identity. three keeps one shader per material and looks for the right one again
 * whenever the target or the kind of mesh changes: something drawn on the screen and into a mirror, or one material on
 * both single and instanced meshes, would be looked up several times per frame.
 * The sibling has no values of its own, it shows those of the original at any time.
 */
export const sibling = (material) => Object.create(material);

const twins = new WeakMap();
const twinOf = (material) => {
    if (Array.isArray(material)) return material.map(twinOf);
    if (!twins.has(material)) twins.set(material, sibling(material));
    return twins.get(material);
};

/** Runs draw() while everything in `objects` wears its twin. */
export const asReflection = (objects, draw) => {
    const own = objects.map((o) => o.material);
    objects.forEach((o) => { o.material = twinOf(o.material); });
    try { draw(); } finally { objects.forEach((o, i) => { o.material = own[i]; }); }
};

/** Everything under `root` that has a material (and passes `test`). */
export const paintedIn = (root, test = () => true) => {
    const list = [];
    root.traverse((o) => { if (o.material && test(o)) list.push(o); });
    return list;
};

/** While `group` is hidden, nothing in it has its place worked out. */
export const sleepUnseen = (group) => {
    if (!group || Object.hasOwn(group, 'updateMatrixWorld')) return;
    const { updateMatrixWorld } = Object.getPrototypeOf(group);
    let slept = false;
    group.updateMatrixWorld = function (force) {
        if (!this.visible) { slept = true; return; }
        updateMatrixWorld.call(this, force || slept);
        slept = false;
    };
};
