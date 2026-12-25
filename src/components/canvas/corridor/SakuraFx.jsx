import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { createPendulum } from './pendulum';
import { ShadedBox } from './timber';
import { joined, shadedBox } from './timberShapes';
import { SAKURA, REAL, SCROLL_START_Z, ENTRANCE_HIDE_Z, THREAD_SEEN, corridorState } from './sakuraTheme';

const place = new THREE.Vector3();

/** Paper lantern that swings gently and breathes light. `position` is its hanging point. */
export const Lantern = ({ position, size = 0.7, cord = 0.18 }) => {
    const [lantern, glow] = useTexture([SAKURA.lantern, SAKURA.glow]);
    const swing = useRef();
    const halo = useRef();
    const thread = useRef();
    const phase = useMemo(() => position[0] * 2.3 + position[2] * 0.71, [position]);
    const height = size * (424 / 460);

    const pendulum = useMemo(() => createPendulum(9.8 / (cord + size * 0.7), 0.35), [cord, size]);
    const lastZ = useRef(null);

    useFrame(({ clock, camera }, delta) => {
        if (!swing.current) return;
        const t = clock.elapsedTime + phase;
        const visible = camera.position.z < ENTRANCE_HIDE_Z;
        swing.current.visible = visible;
        if (!visible) return;
        // air pushed along by the visitor walking underneath
        const speed = lastZ.current === null ? 0 : (camera.position.z - lastZ.current) / Math.max(delta, 1e-3);
        lastZ.current = camera.position.z;
        swing.current.getWorldPosition(place);
        thread.current.visible = Math.abs(camera.position.z - place.z) < THREAD_SEEN;
        const near = Math.max(0, 1 - Math.abs(camera.position.z - position[2]) / 7);
        const draught = THREE.MathUtils.clamp(speed, -9, 9) * near * 0.28;
        const gust = 0.6 + 0.4 * Math.sin(t * 0.37);
        pendulum.step(delta, draught + Math.sin(t * 0.9) * 0.35 * gust, (0.25 + Math.sin(t * 1.35)) * 0.75 * gust);
        swing.current.rotation.x = pendulum.state.x;
        swing.current.rotation.z = pendulum.state.z;
        halo.current.material.opacity = 0.5 + Math.sin(t * 2.7) * 0.07 + Math.sin(t * 7.1) * 0.03;
    });

    // the pointer brushing past gives it a push
    const nudge = (event) => pendulum.push((Math.random() - 0.5) * 0.6, THREE.MathUtils.clamp((event.nativeEvent?.movementX ?? 0) * 0.09, -1.5, 1.5) || 0.7);

    return (
        <group ref={swing} position={position}>
            <mesh ref={thread} position={[0, -cord / 2, 0]}>
                <boxGeometry args={[0.014, cord, 0.014]} />
                <meshBasicMaterial color="#3a1d10" />
            </mesh>
            <mesh ref={halo} position={[0, -cord - height / 2, -0.03]}>
                <planeGeometry args={[size * 2.3, size * 2.3]} />
                <meshBasicMaterial map={glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
            </mesh>
            <mesh position={[0, -cord - height / 2, 0]} onPointerOver={nudge}>
                <planeGeometry args={[size, height]} />
                <meshBasicMaterial map={lantern} transparent alphaTest={0.05} toneMapped={false} />
            </mesh>
        </group>
    );
};

/** Timber ceiling beams with gold brackets for one stretch of corridor. */
export const CeilingBeams = ({ zStart, zEnd, ceilingY }) => {
    const [wood, gold] = useTexture([REAL.beam, SAKURA.gold]);
    const grain = useMemo(() => {
        const texture = wood.clone();
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.rotation = Math.PI / 2;
        texture.repeat.set((zStart - zEnd) / 2.6, 1);
        texture.needsUpdate = true;
        return texture;
    }, [wood, zStart, zEnd]);
    useEffect(() => () => grain.dispose(), [grain]);
    const cross = useRef();
    const brackets = useRef();
    const zs = useMemo(() => {
        const list = [];
        for (let z = zStart - 1; z > zEnd; z -= 2) list.push(z);
        return list;
    }, [zStart, zEnd]);

    useEffect(() => {
        const dummy = new THREE.Object3D();
        zs.forEach((z, i) => {
            dummy.position.set(0, ceilingY - 0.08, z);
            dummy.updateMatrix();
            cross.current.setMatrixAt(i, dummy.matrix);
            // gold sleeves only where the two main beams cross every other rafter
            [-2.3, 2.3].forEach((x, side) => {
                dummy.position.set(x, ceilingY - 0.115, z);
                dummy.scale.setScalar(i % 2 ? 0.0001 : 1);
                dummy.updateMatrix();
                brackets.current.setMatrixAt(i * 2 + side, dummy.matrix);
            });
            dummy.scale.setScalar(1);
        });
        cross.current.instanceMatrix.needsUpdate = true;
        brackets.current.instanceMatrix.needsUpdate = true;
        cross.current.computeBoundingSphere();
        brackets.current.computeBoundingSphere();
    }, [zs, ceilingY]);

    const length = zStart - zEnd;
    // sides darker than the underside, so the beams read as solid timber
    const longBeams = useMemo(() => joined([-3.42, -2.3, -1.1, 1.1, 2.3, 3.42].map((x) => ({
        geometry: shadedBox([0.16, 0.12, Math.max(length, 0.01)], [0, 1, 2, 3, 4, 5].map((face) => (face === 3 ? '#f4dcc8' : x < 0 === (face === 1) ? '#4a2718' : '#28130a')), [3]),
        at: [x, 0, 0],
    }))), [length]);
    useEffect(() => () => longBeams.dispose(), [longBeams]);
    if (length <= 0) return null;

    return (
        <group>
            <instancedMesh key={`c${zs.length}`} ref={cross} args={[null, null, zs.length]}>
                {/* underside a little brighter: it looks down on the sunlit floor */}
                <ShadedBox args={[7, 0.16, 0.22]} colors={['#6b5548', '#6b5548', '#6b5548', '#ffeedd', '#d9c0ad', '#8f7565']} />
                <meshBasicMaterial map={wood} vertexColors toneMapped={false} />
            </instancedMesh>
            <instancedMesh key={`b${zs.length}`} ref={brackets} args={[null, null, zs.length * 2]}>
                <ShadedBox args={[0.24, 0.115, 0.25]} colors={['#5f401a', '#5f401a', '#4a2f10', '#8f6a30', '#b9a288', '#b9a288']} apart={[4, 5]} />
                <meshBasicMaterial attach="material-0" vertexColors toneMapped={false} />
                <meshBasicMaterial attach="material-1" map={gold} vertexColors toneMapped={false} />
            </instancedMesh>
            <mesh geometry={longBeams} position={[0, ceilingY - 0.06, (zStart + zEnd) / 2]}>
                <meshBasicMaterial attach="material-0" vertexColors toneMapped={false} />
                <meshBasicMaterial attach="material-1" map={grain} vertexColors toneMapped={false} />
            </mesh>
        </group>
    );
};

/** Sakura petals drifting through the corridor around the visitor. */
export const PetalFall = ({ count = 90 }) => {
    const map = useTexture(REAL.petal);
    const mesh = useRef();
    const { camera } = useThree();
    const dummy = useMemo(() => new THREE.Object3D(), []);
    const petals = useMemo(() => Array.from({ length: count }, () => ({
        x: (Math.random() - 0.5) * 6,
        y: (Math.random() - 0.5) * 3.5,
        z: Math.random() * 18,
        fall: 0.12 + Math.random() * 0.22,
        drift: 0.1 + Math.random() * 0.25,
        spin: 0.5 + Math.random() * 1.8,
        phase: Math.random() * 6.28,
        size: 0.045 + Math.random() * 0.055,
        vx: 0,
        vy: 0,
    })), [count]);

    const wake = useRef({ z: null, x: 0, y: 0, wind: 0 });
    useFrame(({ clock, pointer, raycaster }, delta) => {
        if (!mesh.current) return;
        const visible = !corridorState.insideDoor && camera.position.z < SCROLL_START_Z + 0.5 && Math.abs(camera.position.x) < 1;
        mesh.current.visible = visible;
        if (!visible) return;
        const t = clock.elapsedTime;
        const step = Math.min(delta, 0.05);
        // walking stirs them up, and the pointer sweeps them aside
        const w = wake.current;
        const speed = w.z === null ? 0 : Math.abs(camera.position.z - w.z) / Math.max(delta, 1e-3);
        w.z = camera.position.z;
        w.wind = THREE.MathUtils.damp(w.wind, Math.min(speed, 8) * 0.12 + 0.35 * Math.max(0, Math.sin(t * 0.52)), 3, step);
        const sweepX = THREE.MathUtils.clamp((pointer.x - w.x) / Math.max(delta, 1e-3), -6, 6);
        const sweepY = THREE.MathUtils.clamp((pointer.y - w.y) / Math.max(delta, 1e-3), -6, 6);
        w.x = pointer.x;
        w.y = pointer.y;
        const ray = raycaster.ray.direction;
        const calm = Math.exp(-1.6 * step);
        petals.forEach((p, i) => {
            const depth = 0.8 + ((((p.z - camera.position.z) % 18) + 18) % 18);
            const reach = depth / Math.max(-ray.z, 0.2);
            const gapX = p.x - (camera.position.x + ray.x * reach);
            const gapY = p.y - (camera.position.y + ray.y * reach);
            const close = Math.exp(-(gapX * gapX + gapY * gapY) * 5);
            p.vx = (p.vx + (sweepX * 0.9 + gapX) * close * step * 3) * calm;
            p.vy = (p.vy + (sweepY * 0.9 + gapY) * close * step * 3) * calm;
            p.y += (p.vy + w.wind * 0.25 * Math.sin(t * 1.7 + p.phase) - p.fall) * step;
            p.x += (p.vx + p.drift + w.wind) * step;
            if (p.y > 1.7) p.y = 1.7;
            if (p.x < -3) p.x += 6;
            if (p.y < -1.75) { p.y = 1.7; p.x = (Math.random() - 0.5) * 6; }
            if (p.x > 3) p.x -= 6;
            // keep every petal in the 18 units ahead of the camera while scrolling
            const ahead = ((((p.z - camera.position.z) % 18) + 18) % 18);
            dummy.position.set(p.x + Math.sin(t * 0.9 + p.phase) * 0.18, p.y, camera.position.z - 0.8 - ahead);
            dummy.rotation.set(t * p.spin * 0.6 + p.phase, t * p.spin * 0.4, t * p.spin + p.phase);
            dummy.scale.setScalar(p.size);
            dummy.updateMatrix();
            mesh.current.setMatrixAt(i, dummy.matrix);
        });
        mesh.current.instanceMatrix.needsUpdate = true;
    });

    return (
        <instancedMesh ref={mesh} args={[null, null, count]} frustumCulled={false} visible={false}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial map={map} transparent alphaTest={0.3} side={THREE.DoubleSide} forceSinglePass toneMapped={false} />
        </instancedMesh>
    );
};
