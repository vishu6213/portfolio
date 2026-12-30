import { useEffect, useState } from 'react';
import '../../styles/GuideLine.scss';

/** What the guide in the corridor says, like the subtitles of an anime. */
const GuideLine = () => {
    const [line, setLine] = useState({ text: '', shown: false });
    useEffect(() => {
        const says = ({ detail }) => setLine((last) => (detail ? { text: detail, shown: true } : { ...last, shown: false }));
        window.addEventListener('guide-says', says);
        return () => window.removeEventListener('guide-says', says);
    }, []);
    return <p className={`guide-line${line.shown ? ' shown' : ''}`} role="status"><span key={line.text}>{line.text}</span></p>;
};

export default GuideLine;
