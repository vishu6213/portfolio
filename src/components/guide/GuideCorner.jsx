import { Suspense, lazy, useEffect, useState } from 'react';
import { useScene } from '../../context/SceneContext';
import '../../styles/GuideButton.scss';

const Guide = lazy(() => import('./Guide'));

/** Vishu's small button in the corner of the corridor. A click on the character opens the same talk (Avatar.jsx). */
const GuideCorner = ({ onQuick, hidden }) => {
    const { hasEntered, isInRoom, isTeleporting } = useScene();
    const [open, setOpen] = useState(false);
    const here = hasEntered && !isInRoom && !isTeleporting && !hidden;
    if (open && !here) setOpen(false);

    useEffect(() => {
        const start = () => setOpen(true);
        window.addEventListener('guide-open', start);
        return () => window.removeEventListener('guide-open', start);
    }, []);

    if (!here) return null;
    return open
        ? <Suspense fallback={null}><Guide onClose={() => setOpen(false)} onQuick={onQuick} /></Suspense>
        : (
            <button type="button" className="guide-button" onClick={() => setOpen(true)} aria-label="Ask Vishu, the portfolio assistant">
                <span aria-hidden="true">Ask Vishu</span>
                <img src="/images/guide-face.webp" alt="" width="42" height="42" />
            </button>
        );
};

export default GuideCorner;
