import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { prepare } from '../../../utils/gpu/prepare';

/** Hands the shaders, textures and shapes of what stands beside it to the GPU, as soon as everything there has loaded. */
export const Prepared = ({ root, onDone, budget, atOnce }) => {
    const { gl, scene, camera } = useThree();
    const done = useRef(onDone);
    useEffect(() => { done.current = onDone; }, [onDone]);
    useEffect(() => {
        let alive = true;
        prepare({ gl, scene, camera, root: root.current, budget, atOnce, alive: () => alive }).then(() => { if (alive) done.current(); });
        return () => { alive = false; };
    }, [gl, scene, camera, root, budget, atOnce]);
    return null;
};
