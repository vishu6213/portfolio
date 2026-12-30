import { useEffect, useState } from 'react';
import '../../styles/GuideButton.scss';
import '../../styles/GuideLine.scss';
import '../../styles/QuickButton.scss';
import '../../styles/WalkHint.scss';

/**
 * The buttons and words of the corridor, laid over the still picture of the start so faintly that nobody sees them.
 * A browser that draws their rings, shadows and rounded edges for the first time has to make shaders for them; on a first
 * visit that stopped the page three times for up to 0.2 s, just as the visitor came through the gate. Now it is done here,
 * early, while the page waits for its files, and only for a moment: moving all the time they would slow the start down.
 */
const LONG_ENOUGH = 900;
const ButtonsRehearsal = () => {
    const [over, setOver] = useState(false);
    useEffect(() => { const timer = setTimeout(() => setOver(true), LONG_ENOUGH); return () => clearTimeout(timer); }, []);
    return over ? null : <Buttons />;
};

const Buttons = () => (
    <div aria-hidden="true" inert className="rehearsal" style={{ position: 'fixed', inset: 0, zIndex: 10000, opacity: 0.01, pointerEvents: 'none' }}>
        <style>{'.rehearsal *, .rehearsal *::before, .rehearsal *::after { animation-delay: 0s !important; }'}</style>
        <div className="navigation-ui">
            <span className="nav-btn back-btn"><svg viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7" /></svg></span>
            <div className="music-control">
                <span className="nav-btn audio-btn">
                    <svg viewBox="0 0 24 24"><path d="M9 18V5.5l11-2.3v12.6" /><circle cx="6.2" cy="18" r="2.8" className="note" /></svg>
                    <i className="petal" /><i className="petal" /><i className="petal" />
                </span>
            </div>
        </div>
        <span className="quick-button">Short on time?<svg viewBox="0 0 24 24"><path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z" /></svg>Quick View →</span>
        <div className="walk-hint"><i className="mouse" /><span>Scroll to explore</span></div>
        <p className="guide-line shown"><span>Welcome!</span></p>
        <span className="guide-button"><span>Ask Vishu</span><img src="/images/guide-face.webp" alt="" width="42" height="42" /></span>
    </div>
);

export default ButtonsRehearsal;
