import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { rush } from './prepare';

const WINDOW = 60;                             // frames per reading
const TOO_SLOW = 20;                           // ms per frame; 60 fps are 16.7
const STEPS = [1.7, 1.45];                     // pixel densities still sharp on the small screen of a phone
const HELPED = 0.92;

/** On a phone that cannot keep up, draws a little fewer pixels; where that does not help, it goes back for good. */
const PhoneSharpness = ({ active, onChange }) => {
    const dpr = useThree((state) => state.viewport.dpr);
    const s = useRef({ times: [], slow: 0, before: null, step: 0, done: false }).current;
    useEffect(() => { s.times.length = 0; s.slow = 0; }, [s, active]);
    useFrame((_, delta) => {
        const ms = delta * 1000;
        if (!active || s.done || rush.on || document.hidden || ms > 120) return;
        s.times.push(ms);
        if (s.times.length < WINDOW) return;
        const middle = s.times.sort((a, b) => a - b)[WINDOW / 2];
        s.times.length = 0;
        if (s.before) {
            const { time, from } = s.before;
            s.before = null;
            if (middle > time * HELPED) { s.done = true; onChange(from); return; }
        }
        s.slow = middle > TOO_SLOW ? s.slow + 1 : 0;
        if (s.slow < 3) return;
        s.slow = 0;
        const next = STEPS.find((step) => step < dpr - 0.05);
        if (!next) { s.done = true; return; }
        s.before = { time: middle, from: dpr };
        onChange(next);
    });
    return null;
};

export default PhoneSharpness;
