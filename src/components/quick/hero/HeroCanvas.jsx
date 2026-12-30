import { useEffect, useRef, useState } from 'react';
import { CALM } from '../calm';
import { NAME } from '../../../data/profile';
import { canDraw } from '../../../utils/gpu/canDraw';

const STILL = CALM || !canDraw();

/** The living garden behind the name. Until it is ready, and wherever WebGL is missing, the still picture and the painted figure stand in. */
const HeroCanvas = ({ scroller }) => {
    const box = useRef();
    const [state, setState] = useState(STILL ? 'still' : 'waiting');
    useEffect(() => {
        if (STILL) return undefined;
        const stop = new AbortController(), canvas = document.createElement('canvas');      // a new one each time: a closed context cannot be used again
        const picture = getComputedStyle(document.documentElement).getPropertyValue('--garden-still').match(/url\(["']?(.+?)["']?\)/)?.[1] ?? '/images/garden-still.webp';
        const place = box.current;
        place.append(canvas);
        const failed = () => { if (!stop.signal.aborted) { canvas.remove(); setState('still'); } };
        canvas.addEventListener('webglcontextlost', failed);
        import('./heroScene')
            .then(({ createHero }) => !stop.signal.aborted && createHero({ canvas, box: place, scroller: scroller.current, picture, signal: stop.signal, onReady: () => setState('live') }))
            .catch(failed);
        return () => { stop.abort(); canvas.remove(); };
    }, [scroller]);
    return (
        <div className={`quick-scene ${state}`} ref={box} aria-hidden="true">
            {state === 'still' && <img src="/images/hero-bust.webp" alt={`${NAME}, painted portrait`} width="866" height="720" />}
        </div>
    );
};

export default HeroCanvas;
