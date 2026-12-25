/** A hanging object: swings under gravity, loses energy slowly, and reacts to wind and pushes. */
export const createPendulum = (stiffness = 14, damping = 0.55) => {
    const state = { x: 0, z: 0, vx: 0, vz: 0 };
    return {
        state,
        push(x, z) { state.vx += x; state.vz += z; },
        step(delta, windX = 0, windZ = 0) {
            const dt = Math.min(delta, 0.05) / 2;
            for (let i = 0; i < 2; i++) {
                state.vx += (windX - Math.sin(state.x) * stiffness - state.vx * damping) * dt;
                state.vz += (windZ - Math.sin(state.z) * stiffness - state.vz * damping) * dt;
                state.x += state.vx * dt;
                state.z += state.vz * dt;
            }
        },
    };
};
