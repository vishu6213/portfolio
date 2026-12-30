import { useEffect, useState } from 'react';
import '../../styles/WalkHint.scss';

/** "Opening…" while a room behind a closed door is being prepared for its first visit. */
const DoorHint = () => {
    const [waits, setWaits] = useState(false);
    useEffect(() => {
        let timer;
        const change = ({ detail }) => {
            clearTimeout(timer);
            if (detail) timer = setTimeout(() => setWaits(true), 350);
            else setWaits(false);
        };
        window.addEventListener('door-waits', change);
        return () => { clearTimeout(timer); window.removeEventListener('door-waits', change); };
    }, []);
    return waits && <div className="walk-hint door-hint" role="status"><i aria-hidden="true" />Opening the door…</div>;
};

export default DoorHint;
