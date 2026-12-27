import { useEffect, useMemo, useRef, useState } from 'react';
import { useScene } from '../../context/SceneContext';
import { GALLERY_PROJECTS } from '../../data/galleryProjects';
import { contact, openContact } from '../../data/profile';
import { CERTIFICATES } from '../canvas/rooms/About/story/certificates';
import { SKILLS } from '../canvas/rooms/About/story/skills';
import { createBrain } from './brain';
import '../../styles/Guide.scss';

const HELLO = 'Hi, I’m Vishu. Ask me about Vishvajeet’s projects, skills or experience, or let me explain the technology behind them.';
const THINKING = 380;                                               // ms before an answer appears

// Both outlive the window, so closing it does not lose the talk
let brain = null, kept = null;
const mind = () => (brain ??= createBrain({
    projects: GALLERY_PROJECTS,
    skills: SKILLS.map(({ name }) => name),
    certificates: Object.values(CERTIFICATES).flatMap(({ items }) => items).filter(({ url }) => url !== '#'),
}));
let count = 0;
const opening = () => [{ key: ++count, text: HELLO, next: mind().suggest() }];

const Icon = ({ d }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const AWAY = 'M7 17 17 7M9 7h8v8', ON = 'M5 12h14M13 6l6 6-6 6', CLOSE = 'M6 6l12 12M18 6 6 18', AGAIN = 'M4 12a8 8 0 1 0 2.6-5.9M4 4.5V9h4.5';

/** The words of an answer appear one after another; a long answer is not slower than a short one. */
const Spoken = ({ text }) => {
    const words = text.split(' '), step = Math.min(22, 620 / words.length);
    return words.map((word, i) => <span key={i} style={{ animationDelay: `${Math.round(i * step)}ms` }}>{word} </span>);
};

const Card = ({ id, onAsk }) => {
    if (id === 'all') {
        return (
            <div className="guide-grid">
                {GALLERY_PROJECTS.map((project) => (
                    <button type="button" key={project.id} onClick={() => onAsk({ id: `${project.id}:what` })}>
                        <img src={project.front} alt="" loading="lazy" />
                        <b>{project.title}</b>
                    </button>
                ))}
            </div>
        );
    }
    const { front, title, category } = GALLERY_PROJECTS.find((project) => project.id === id);
    return <figure className="guide-card"><img src={front} alt={`${title}, screenshot`} /><figcaption><b>{title}</b>{category}</figcaption></figure>;
};

/** Talk with Vishu, the portfolio's assistant. The answers are worked out in this browser (brain.js). */
const Guide = ({ onClose, onQuick }) => {
    const { teleportTo } = useScene();
    const [talk, setTalk] = useState(() => kept ?? opening());
    const [thinking, setThinking] = useState(false);
    const [draft, setDraft] = useState('');
    const [marked, setMarked] = useState(-1);
    const list = useRef(), input = useRef(), timer = useRef();
    const matches = useMemo(() => (thinking ? [] : mind().complete(draft)), [draft, thinking]);

    useEffect(() => { kept = talk; }, [talk]);
    useEffect(() => {
        if (matchMedia('(hover: hover)').matches) input.current.focus({ preventScroll: true });
        list.current.scrollTop = list.current.scrollHeight;
        return () => clearTimeout(timer.current);
    }, []);
    useEffect(() => {                                                // down to the newest answer, but never past the question it belongs to
        const box = list.current, asked = [...box.querySelectorAll('.guide-mine')].at(-1);
        const start = asked ? asked.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 14 : Infinity;
        box.scrollTo({ top: Math.min(box.scrollHeight - box.clientHeight, start), behavior: 'smooth' });
    }, [talk, thinking]);

    /** `what` is a typed text or a suggested note { id, q }. */
    const say = (what) => {
        const typed = typeof what === 'string' ? what.trim() : null;
        if (thinking || typed === '') return;
        const reply = typed === null ? mind().pick(what.id) : mind().ask(typed);
        setDraft('');
        setMarked(-1);
        setTalk((all) => [...all, { key: ++count, mine: true, text: typed ?? what.q ?? `What is ${GALLERY_PROJECTS.find(({ id }) => what.id.startsWith(`${id}:`))?.title}?` }]);
        setThinking(true);
        timer.current = setTimeout(() => {
            setThinking(false);
            setTalk((all) => [...all, { ...reply, key: ++count }]);
        }, THINKING);
    };
    const press = (button) => {
        if (button.contact) openContact(contact(button.contact));
        if (button.url) window.open(button.url, '_blank', 'noopener');
        if (button.ask) say({ id: button.ask, q: button.label });
        if (button.quick) { onClose(); onQuick(); }
        if (button.room) { onClose(); teleportTo(button.room); }
    };
    const restart = () => { clearTimeout(timer.current); setThinking(false); mind().forget(); setTalk(opening()); };
    const own = (event) => event.stopPropagation();                 // the corridor must not scroll along
    const keys = (event) => {
        event.stopPropagation();
        if (event.key === 'Escape') { if (matches.length && draft) setDraft(''); else onClose(); }
        if (!matches.length || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
        event.preventDefault();
        setMarked((at) => { const now = at + (event.key === 'ArrowDown' ? 1 : -1); return now < -1 ? matches.length - 1 : now >= matches.length ? -1 : now; });
    };
    const send = (event) => { event.preventDefault(); say(matches[marked] ?? draft); };

    return (
        <section className="guide" aria-label="Vishu, portfolio assistant" onWheel={own} onTouchStart={own} onTouchMove={own} onPointerDown={own} onKeyDown={keys}>
            <header>
                <img src="/images/guide-face.webp" alt="" width="38" height="38" />
                <div>
                    <h2>Vishu</h2>
                    <p>Portfolio assistant</p>
                </div>
                {talk.length > 1 && <button type="button" onClick={restart} aria-label="Start over" title="Start over"><Icon d={AGAIN} /></button>}
                <button type="button" onClick={onClose} aria-label="Close"><Icon d={CLOSE} /></button>
            </header>

            <div className="guide-talk" ref={list} role="log" aria-live="polite">
                {talk.map(({ key, mine, text, to, next, card }, i) => (mine ? <p key={key} className="guide-mine">{text}</p> : (
                    <div key={key} className="guide-says">
                        <p><Spoken text={text} /></p>
                        {card && <Card id={card} onAsk={say} />}
                        {to?.length > 0 && (
                            <div className="guide-actions">
                                {to.map((button) => <button type="button" key={button.label} onClick={() => press(button)}>{button.label}<Icon d={button.contact || button.url ? AWAY : ON} /></button>)}
                            </div>
                        )}
                        {i === talk.length - 1 && !thinking && next?.length > 0 && (
                            <div className="guide-next">
                                {next.map((one, k) => <button type="button" key={one.id} style={{ animationDelay: `${420 + k * 70}ms` }} onClick={() => say(one)}>{one.q}</button>)}
                            </div>
                        )}
                    </div>
                )))}
                {thinking && <div className="guide-dots" aria-label="Vishu is looking it up"><i /><i /><i /></div>}
            </div>

            <form onSubmit={send}>
                {matches.length > 0 && (
                    <ul className="guide-matches" id="guide-matches" role="listbox" aria-label="Matching questions">
                        {matches.map((one, i) => (
                            <li key={one.id} role="option" aria-selected={i === marked}>
                                <button type="button" tabIndex={-1} className={i === marked ? 'marked' : ''} onMouseDown={(event) => event.preventDefault()} onClick={() => say(one)}>{one.q}</button>
                            </li>
                        ))}
                    </ul>
                )}
                <input
                    ref={input} value={draft} onChange={(event) => { setDraft(event.target.value); setMarked(-1); }}
                    placeholder="Ask a question" aria-label="Your question" role="combobox" aria-expanded={matches.length > 0} aria-controls="guide-matches" aria-autocomplete="list"
                    maxLength={200} enterKeyHint="send" autoComplete="off"
                />
                <button type="submit" disabled={!draft.trim()} aria-label="Send"><Icon d="M12 19V5M6 11l6-6 6 6" /></button>
            </form>
        </section>
    );
};

export default Guide;
