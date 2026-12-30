import { useEffect, useRef } from 'react';
import { CALM } from '../calm';

const COMPUTER = window.matchMedia('(pointer: fine)').matches;

/**
 * The place of a 3D stage in the page. Building the scene holds the page up for a moment. A computer does that `ahead` ms
 * after the page has opened, while the name on top is read, and not in the middle of scrolling; a phone, which has less
 * memory, only when the visitor comes near.
 */
const Stage = ({ scroller, load, ahead, className = '' }) => {
    const box = useRef();
    useEffect(() => {
        if (CALM) return undefined;
        const stop = new AbortController(), canvas = document.createElement('canvas'), place = box.current;
        let early = 0;
        const start = () => {
            near.disconnect();
            clearTimeout(early);
            place.append(canvas);
            Promise.all([import('./createStage'), load()])
                .then(([{ createStage }, { default: build }]) => !stop.signal.aborted && createStage({ canvas, box: place, scroller: scroller.current, build: (stage) => build(stage, place), signal: stop.signal, onReady: () => place.classList.add('live') }))
                .catch(() => canvas.remove());                    // without WebGL the page is complete, only flatter
        };
        const near = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) start(); }, { root: scroller.current, rootMargin: '700px 0px' });
        near.observe(place);
        if (COMPUTER) early = setTimeout(start, ahead);
        return () => { near.disconnect(); clearTimeout(early); stop.abort(); canvas.remove(); };
    }, [scroller, load, ahead]);
    return <div className={`quick-stage ${className}`} ref={box} aria-hidden="true" />;
};

export default Stage;
