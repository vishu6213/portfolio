import { useEffect, useRef } from 'react';
import { CALM } from '../calm';

/** The place of a 3D stage in the page. The scene is fetched and built only when the visitor comes near it. */
const Stage = ({ scroller, load, className = '' }) => {
    const box = useRef();
    useEffect(() => {
        if (CALM) return undefined;
        const stop = new AbortController(), canvas = document.createElement('canvas'), place = box.current;
        const start = () => {
            place.append(canvas);
            Promise.all([import('./createStage'), load()])
                .then(([{ createStage }, { default: build }]) => !stop.signal.aborted && createStage({ canvas, box: place, scroller: scroller.current, build: (stage) => build(stage, place), signal: stop.signal, onReady: () => place.classList.add('live') }))
                .catch(() => canvas.remove());                    // without WebGL the page is complete, only flatter
        };
        const near = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { near.disconnect(); start(); } }, { root: scroller.current, rootMargin: '700px 0px' });
        near.observe(place);
        return () => { near.disconnect(); stop.abort(); canvas.remove(); };
    }, [scroller, load]);
    return <div className={`quick-stage ${className}`} ref={box} aria-hidden="true" />;
};

export default Stage;
