import * as THREE from 'three';
import { paint, petalLook, shadowLook } from './guideLook';
import { createPose } from './guidePose';
import { createCloth } from './guideCloth';
import { createSteps } from './guideSteps';
import shape from './shape.json';

export const SCALE = 1.34;

/** All of her: shapes, colours and the numbers that move them. */
export const build = (files) => {
    const pose = createPose(), cloth = createCloth(pose.arms), steps = createSteps(SCALE);
    const shared = {
        uTime: { value: 0 }, uForm: { value: 0 }, uBone: { value: pose.bones }, uChain: cloth.uChain, uHem: cloth.uHem,
        uBlink: { value: 0 }, uJoy: { value: 0 }, uBurst: { value: 1 },
        uGirth: { value: shape.table.map((row) => new THREE.Vector3(...row)) },
    };
    const { maps } = files, map = (name) => ({ map: { value: maps[name] } });
    const root = new THREE.Group();
    const add = (geometry, material, order = 0) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        root.add(mesh);
        return mesh;
    };
    const clear = { transparent: true, depthWrite: false };
    const bodyValues = { ...shared, ...files.body.userData, ...map('atlas') };
    const faceValues = { ...shared, ...files.face.userData, ...map('face') };
    const skirtValues = { ...shared, ...files.skirt.userData, ...map('skirt') };
    const sleeves = pose.arms.map((arm, i) => ({
        ...shared, uArm: { value: 5 + i * 2 }, ...map('sleeve'), uP: { value: arm.line }, uU: { value: arm.ups }, uAhead: { value: arm.ahead }, uBottom: arm.bottom, uFlip: { value: -1 },
    }));

    add(files.body, paint('rig', bodyValues, { CUT: '' }));
    add(files.skirt, paint('skirt', skirtValues));
    sleeves.forEach((values) => add(files.sleeve, paint('sleeve', values)));
    add(files.bodyLine, paint('rig', bodyValues, { OUTLINE: '' }, { side: THREE.BackSide }));
    add(files.faceLine, paint('rig', faceValues, { FACE: '', OUTLINE: '' }, { side: THREE.BackSide }));
    add(files.face, paint('rig', faceValues, { FACE: '' }, { transparent: true, side: THREE.FrontSide }), 61);
    // the image of the kimono in the varnished floor
    add(files.skirt, paint('skirt', skirtValues, { MIRROR: '' }, { ...clear, forceSinglePass: true }), 60);
    add(new THREE.PlaneGeometry(1.35, 1.0).rotateX(-Math.PI / 2).translate(0.05, 0.012, -0.02), shadowLook(shared.uForm), 59);
    const petals = add(files.petals, petalLook(shared), 62);
    return { root, shared, pose, cloth, steps, petals };
};
