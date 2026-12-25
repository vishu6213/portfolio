import { useCallback, useRef } from 'react';
import * as THREE from 'three';
import { distanceTo, route, useFlight } from '../sky/flight';

const { smoothstep } = THREE.MathUtils;
const SEEN_FROM = 68;       // a scene wakes up this far ahead, behind the cloud wall
const GONE_AT = -17;

/** Keeps a scene at its stop on the endless route. `update(flight, distance, group)` runs only while it can be seen. */
export const useStop = (flight, stop, update, least = 0.45) => {
    const group = useRef();
    const title = useRef(0);
    useFlight(flight, useCallback((f) => {
        const node = group.current;
        if (!node) return;
        const distance = distanceTo(f, stop);
        node.visible = distance > GONE_AT && distance < SEEN_FROM;
        title.current = (1 - smoothstep(distance, 40, 52)) * smoothstep(distance, 4, 10);
        if (!node.visible) return;
        route(f.pos + distance, node.position);
        const { aspect } = f;
        node.scale.setScalar(Math.min(1, Math.max(least, aspect / 1.45)));  // narrow screens get a smaller scene
        update(f, distance, node);
    }, [stop, update, least]));
    return { group, title };
};

/** 0 while a scene is still under the clouds, 1 when it has risen into place */
export const risen = (distance, delay = 0) => 1 - smoothstep(distance, 29, 57 - delay);
