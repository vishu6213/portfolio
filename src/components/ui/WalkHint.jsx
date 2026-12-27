import { useEffect, useState } from 'react';
import '../../styles/WalkHint.scss';

const TOUCH = window.matchMedia('(pointer: coarse)').matches;
const KEYS = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' '];
const ENOUGH = 350;                 // pixels of scrolling that show the visitor has understood
let understood = false;             // once is enough for a visit

/** Tells the visitor at the start of the corridor how to walk. It leaves as soon as they do. */
const WalkHint = () => {
    const [leaving, setLeaving] = useState(understood);

    useEffect(() => {
        if (understood) return undefined;
        let moved = 0, lastY = null;
        const born = performance.now();
        const add = (distance) => {
            if (performance.now() - born < 1500) return;      // the last of the scrolling that led through the gate
            moved += Math.abs(distance);
            if (moved < ENOUGH) return;
            understood = true;
            setLeaving(true);
        };
        const wheel = (e) => add(e.deltaY);
        const press = (e) => { lastY = e.touches[0].clientY; };
        const swipe = (e) => { const y = e.touches[0].clientY; if (lastY !== null) add((y - lastY) * 3); lastY = y; };
        const key = (e) => { if (KEYS.includes(e.key) && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)) add(ENOUGH / 2); };
        const passive = { passive: true };
        window.addEventListener('wheel', wheel, passive);
        window.addEventListener('touchstart', press, passive);
        window.addEventListener('touchmove', swipe, passive);
        window.addEventListener('keydown', key);
        return () => {
            window.removeEventListener('wheel', wheel);
            window.removeEventListener('touchstart', press);
            window.removeEventListener('touchmove', swipe);
            window.removeEventListener('keydown', key);
        };
    }, []);

    const [gone, setGone] = useState(understood);
    useEffect(() => {
        if (!leaving) return undefined;
        const timer = setTimeout(() => setGone(true), 600);
        return () => clearTimeout(timer);
    }, [leaving]);
    if (gone) return null;
    return (
        <div className={`walk-hint${leaving ? ' leaving' : ''}`}>
            <i className={TOUCH ? 'finger' : 'mouse'} aria-hidden="true" />
            {TOUCH ? 'Swipe up to walk' : 'Scroll to explore'}
        </div>
    );
};

export default WalkHint;
