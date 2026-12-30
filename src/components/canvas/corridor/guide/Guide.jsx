import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { FLOOR_Y, corridorState } from '../sakuraTheme';
import { Prepared } from '../Prepared';
import { loadGuide } from './guideShape';
import { createMind } from './guideMind';
import { SCALE, build } from './guideBody';

const say = (line) => window.dispatchEvent(new CustomEvent('guide-says', { detail: line }));

/** Shows the visitor along the corridor: walks ahead, waits when they wait, and shows every gate. */
const Guide = () => {
    const [files, setFiles] = useState(null);
    const [ready, setReady] = useState(false);
    const place = useRef();
    const camera = useThree((s) => s.camera);

    useEffect(() => {
        let alive = true;
        loadGuide().then((loaded) => { if (alive) setFiles(loaded); }, () => { /* the corridor works without her */ });
        return () => { alive = false; };
    }, []);
    const she = useMemo(() => files && build(files), [files]);
    const mind = useMemo(() => createMind(say), []);
    useEffect(() => () => { say(''); corridorState.stopAt = null; corridorState.pace = null; }, []);
    const own = useRef({ blink: 2, came: 0, view: [0, 1] }).current;

    useFrame(({ clock }, delta) => {
        if (!she || !ready) return;
        const dt = Math.min(delta, 0.05), t = clock.elapsedTime, { state } = mind, { shared, pose, cloth, steps } = she;
        const { elements: e } = camera.matrixWorld;
        own.view[0] = THREE.MathUtils.clamp(-e[8] / Math.max(e[10], 0.2), -1, 1);
        own.view[1] = 1 / camera.projectionMatrix.elements[0];
        mind.step(dt, t, camera.position, own.view);
        if (corridorState.insideDoor) return;
        const seen = state.form > 0 || state.burst < 1;
        place.current.visible = seen;
        if (!seen) return;

        place.current.position.set(state.x, FLOOR_Y, state.z);
        place.current.rotation.y = state.yaw;
        if (own.came !== state.came) { own.came = state.came; steps.reset(state.x, state.z, state.yaw); cloth.reset(); }
        const walk = steps.update(dt, state.x, state.z, state.yaw, state.vx, state.vz, state.turning);

        const since = t - own.blink;
        if (since > 0.24) own.blink = t + (Math.random() < 0.2 ? 0.1 : 2.2 + Math.random() * 3);
        shared.uBlink.value = Math.max(since < 0 ? 0 : since < 0.07 ? since / 0.07 : Math.max(0, 1 - (since - 0.10) / 0.12), THREE.MathUtils.smoothstep(state.bow, 0.35, 0.7));
        shared.uJoy.value = state.joy;
        shared.uTime.value = t;
        shared.uForm.value = state.form;
        shared.uBurst.value = state.burst;
        she.petals.visible = state.burst < 1;

        const breath = Math.sin(t * 1.6), idle = 1 - walk.hurry;
        pose.update({
            lift: walk.rise + breath * 0.0012, sway: walk.sway + Math.sin(t * 0.55) * 0.005 * idle,
            bow: state.bow * 0.42 + walk.hurry * 0.045 + breath * 0.004, roll: -walk.sway * 0.9 + Math.sin(t * 0.55) * 0.008 * idle, twist: walk.twist,
            look: state.look, points: state.points, raise: Math.sin(t * 1.5) * 0.035 + walk.rise, feet: walk.feet,
        });
        cloth.update(dt, t, state.x / SCALE, state.z / SCALE, state.yaw, pose.bones, walk.feet);
    });

    if (!she) return null;
    return (
        <>
            <group ref={place} visible={false} scale={SCALE}><primitive object={she.root} /></group>
            {!ready && <Prepared root={place} budget={3} atOnce={1} onDone={() => setReady(true)} />}
        </>
    );
};

export default Guide;
