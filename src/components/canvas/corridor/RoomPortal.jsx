import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DOORWAY_REF, corridorState } from './sakuraTheme';

// The mask goes slightly beyond the leaf, under the frame, so no seam shows between them
const MARGIN = 0.04;
// Distance to the doorway at which the opening already fills the whole view
const CROSSING = 0.16;

const eye = new THREE.Vector3();

const setClipped = (material, clipped) => {
    material.stencilWrite = clipped;
    material.stencilRef = DOORWAY_REF;
    material.stencilFunc = clipped ? THREE.EqualStencilFunc : THREE.AlwaysStencilFunc;
};

/**
 * Shows its children (passage and room) only through the doorway. Rooms are far wider than the corridor, so
 * without this they would show in the balcony windows next to the door while it is open.
 */
const RoomPortal = ({ active, width, height, y, children }) => {
    const root = useRef();
    const content = useRef();
    const mask = useRef();
    const clipped = useRef(new Set());
    const id = useRef({}).current;

    const maskMaterial = useMemo(() => new THREE.MeshBasicMaterial({
        colorWrite: false, depthWrite: false, depthTest: false,
        stencilWrite: true, stencilRef: DOORWAY_REF, stencilZPass: THREE.ReplaceStencilOp,
    }), []);
    useEffect(() => () => {
        maskMaterial.dispose();
        if (corridorState.insideDoor === id) corridorState.insideDoor = null;
    }, [maskMaterial, id]);

    useFrame(({ camera }) => {
        if (!root.current) return;
        let inside = false;
        if (active) {
            camera.getWorldPosition(eye);
            const offAxis = Math.abs(eye.x) > 1.6; // the corridor itself also continues behind the plane of the door
            inside = root.current.worldToLocal(eye).z < CROSSING && offAxis;
        }
        if (inside) corridorState.insideDoor = id;
        else if (corridorState.insideDoor === id) corridorState.insideDoor = null;

        mask.current.visible = active && !inside;
        const seen = clipped.current;
        if (inside || !active) { // materials outlive a visit, so hand them back unmasked
            seen.forEach((material) => setClipped(material, false));
            seen.clear();
            return;
        }
        content.current.traverse(({ material }) => {
            if (!material) return;
            (Array.isArray(material) ? material : [material]).forEach((m) => {
                if (seen.has(m)) return;
                seen.add(m);
                setClipped(m, true);
            });
        });
    });

    return (
        <group ref={root}>
            <mesh ref={mask} position={[0, y, 0]} material={maskMaterial} renderOrder={-1000} raycast={() => null}>
                <planeGeometry args={[width + MARGIN * 2, height + MARGIN * 2]} />
            </mesh>
            <group ref={content} visible={active}>{children}</group>
        </group>
    );
};

export default RoomPortal;
