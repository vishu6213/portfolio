import { useCallback, useEffect, useRef } from 'react';
import { EXPERIENCE, FULL_NAME, NAME, ROLE, contact, openContact } from '../../data/profile';
import { GALLERY_PROJECTS } from '../../data/galleryProjects';
import { CERTIFICATES } from '../canvas/rooms/About/story/certificates';
import { LOGOS } from '../canvas/rooms/About/story/skillLogos';
import HeroCanvas from './hero/HeroCanvas';
import Stage from './stage/Stage';
import { SKILL_GROUPS } from './skillGroups';
import Finale from './Finale';
import { CALM } from './calm';
import '../../styles/QuickView.scss';

const loadProps = () => import('./stage/aboutProps');
const loadBalls = () => import('./stage/skillBalls');

const SHOWN_CERTIFICATES = ['AWS Academy', 'JPMorgan', 'Deloitte - Data', 'IBM SkillsBuild - Getting', 'Intel - AI Appreciate', 'PetriDish', 'Forage', 'Infosys'];
const certificates = Object.values(CERTIFICATES).flatMap(({ items }) => items).filter(({ url }) => url !== '#');
const chosen = SHOWN_CERTIFICATES.map((start) => certificates.find(({ label }) => label.startsWith(start))).filter(Boolean);
const TITLES = [
    { short: 'CSA', name: 'Certified System Administrator', date: 'Jul 2026', about: 'Running and configuring the ServiceNow platform' },
    { short: 'CAD', name: 'Certified Application Developer', date: 'Aug 2026', about: 'Building applications on the ServiceNow platform' },
    { short: 'CIS-DF', name: 'Data Foundations', date: '', about: 'CMDB and CSDM: the data everything else relies on' },
];
const credentials = certificates.find(({ label }) => label.startsWith('ServiceNow'))?.url;
const FACTS = [['2024', 'in AI since'], [GALLERY_PROJECTS.length, 'projects'], [certificates.length, 'certificates']];
const ABOUT = `I am ${FULL_NAME}, a ServiceNow and AI engineer who likes to see ideas through. I build agents that finish a task instead of just talking about it, assistants that answer from your own documents, and ServiceNow applications that take routine work off people’s hands. Then I give them an interface people enjoy using.`;
const LINKS = [['about', 'About'], ['skills', 'Skills'], ['work', 'Work'], ['contact', 'Contact']];

const Logo = ({ logo, colour }) => {
    const { p, stroke } = LOGOS[logo];
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            {p.map(({ d, c, fill }) => (stroke
                ? <path key={d} d={d} fill={fill ? colour : 'none'} stroke={colour} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                : <path key={d} d={d} fill={c ?? colour} />))}
        </svg>
    );
};
const Arrow = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" /></svg>;

const write = (event) => { event.preventDefault(); openContact(contact('message')); };
const AWAY = { target: '_blank', rel: 'noopener noreferrer' };

/** Cards lean towards the pointer and catch the light where it is. */
const lean = ({ currentTarget: card, clientX, clientY, pointerType }) => {
    if (pointerType === 'touch' || CALM) return;
    const { left, top, width, height } = card.getBoundingClientRect(), x = (clientX - left) / width, y = (clientY - top) / height;
    card.style.setProperty('--ry', `${(x - 0.5) * 12}deg`);
    card.style.setProperty('--rx', `${(0.5 - y) * 10}deg`);
    card.style.setProperty('--sx', `${x * 100}%`);
    card.style.setProperty('--sy', `${y * 100}%`);
};
const straighten = ({ currentTarget: card }) => ['--rx', '--ry'].forEach((name) => card.style.removeProperty(name));

/** Buttons marked data-magnet come a little towards the pointer. */
const useMagnets = (page) => useEffect(() => {
    if (CALM || !matchMedia('(hover: hover)').matches) return undefined;
    const box = page.current, buttons = [...box.querySelectorAll('[data-magnet]')];
    let frame = 0, at = null;
    const pull = () => {
        frame = 0;
        const places = buttons.map((button) => button.getBoundingClientRect());
        buttons.forEach((button, i) => {
            const { left, top, width, height } = places[i], x = at.clientX - left - width / 2, y = at.clientY - top - height / 2;
            const near = Math.abs(x) < width / 2 + 46 && Math.abs(y) < height / 2 + 46;
            if (near) button.style.translate = `${x / 5}px ${y / 4}px`;
            else if (button.style.translate) button.style.translate = '';
        });
    };
    const moved = (event) => { at = event; frame ||= requestAnimationFrame(pull); };
    box.addEventListener('pointermove', moved, { passive: true });
    return () => { box.removeEventListener('pointermove', moved); cancelAnimationFrame(frame); };
}, [page]);

const Heading = ({ children }) => <h2 className="quick-title"><span>{children}</span></h2>;

const Row = ({ pictures, back }) => (
    <div className={`quick-row ${back ? 'back' : ''}`}>
        <div>{[0, 1].flatMap((turn) => pictures.map((src) => <img key={`${turn}${src}`} src={src} alt="" width="420" height="262" loading="lazy" decoding="async" />))}</div>
    </div>
);

const Skills = ({ page }) => {
    const band = useRef();
    const point = (name) => band.current.querySelector('.quick-stage').dispatchEvent(new CustomEvent('skill', { detail: name }));
    return (
        <section className="quick-skills quick-band" id="quick-skills" ref={band}>
            <div className="inner">
                <Heading>Skills</Heading>
                <div className="skill-list">
                    {SKILL_GROUPS.map(({ title, about, skills }) => (
                        <div key={title}>
                            <h3>{title}</h3>
                            <p>{about}</p>
                            <ul>{skills.map(({ name, shown, logo, colour, ink }) => (
                                <li key={name} style={{ '--c': colour }} onPointerEnter={() => point(name)} onPointerLeave={() => point(null)}>
                                    {logo && <i><Logo logo={logo} colour={name === 'Figma' ? '#222' : ink} /></i>}{shown}
                                </li>
                            ))}</ul>
                        </div>
                    ))}
                </div>
                <div className="skill-stage"><Stage scroller={page} load={loadBalls} ahead={1800} /></div>
            </div>
        </section>
    );
};

/** Everything that matters on one page: who, work, skills, experience and contact. */
const QuickView = ({ onClose }) => {
    const page = useRef();
    useMagnets(page);
    useEffect(() => {
        const before = document.activeElement;
        page.current.focus({ preventScroll: true });
        return () => before?.focus?.({ preventScroll: true });
    }, []);
    const go = useCallback((event) => {
        event.preventDefault();
        page.current.querySelector(event.currentTarget.hash).scrollIntoView({ behavior: CALM ? 'auto' : 'smooth', block: 'start' });
    }, []);
    const keys = (event) => {
        event.stopPropagation();                                  // the garden behind also listens to the arrows and to Enter
        if (event.key === 'Escape') onClose?.();
        if (event.key !== 'Tab') return;
        const stops = page.current.querySelectorAll('a[href], button'), last = stops[stops.length - 1];
        if (event.shiftKey ? document.activeElement === stops[0] || document.activeElement === page.current : document.activeElement === last) {
            event.preventDefault();
            (event.shiftKey ? last : stops[0]).focus();
        }
    };
    const still = (event) => event.stopPropagation();

    return (
        <div className="quick-view" ref={page} role="dialog" aria-modal="true" aria-label={`${NAME}, quick view`} tabIndex={-1} onKeyDown={keys} onWheel={still} onTouchStart={still} onTouchMove={still} onPointerDown={still}>
            {onClose && <button type="button" className="quick-close" aria-label="Close, back to the 3D portfolio" onClick={onClose}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                <span>3D portfolio</span>
            </button>}

            <header>
                <HeroCanvas scroller={page} />
                <nav aria-label="On this page">{LINKS.map(([id, name]) => <a key={id} href={`#quick-${id}`} onClick={go}>{name}</a>)}</nav>
                <h1>{NAME}</h1>
                <div className="quick-hero">
                    <div>
                        <p className="quick-role">{ROLE}</p>
                        <p className="quick-line">I build AI that gets real work done: agents that act, assistants that answer from your documents, and ServiceNow apps people like to use.</p>
                        <div className="quick-actions">
                            <a className="main" data-magnet href={contact('message').url} onClick={write}>Email me</a>
                            <a data-magnet href={contact('linkedin').url} {...AWAY}>LinkedIn</a>
                            <a data-magnet href={contact('github').url} {...AWAY}>GitHub</a>
                        </div>
                    </div>
                    <dl className="quick-facts">{FACTS.map(([value, name]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
                </div>
            </header>

            <main>
                <div className="quick-rows" aria-hidden="true">
                    <Row pictures={GALLERY_PROJECTS.map(({ front }) => front)} />
                    <Row back pictures={GALLERY_PROJECTS.map(({ detail }) => detail)} />
                </div>

                <section className="quick-about" id="quick-about">
                    <Stage scroller={page} load={loadProps} ahead={2600} />
                    <Heading>About me</Heading>
                    <p aria-label={ABOUT}><span aria-hidden="true">{ABOUT.split(' ').map((word, i, all) => <span key={i} style={{ '--at': `${(i / all.length) * 100}%` }}>{word} </span>)}</span></p>
                    <a className="quick-big" data-magnet href={contact('message').url} onClick={write}>Email me</a>
                </section>

                <Skills page={page} />

                <section className="quick-past">
                    <div className="inner">
                        <Heading>Experience</Heading>
                        <ol>
                            {EXPERIENCE.map(({ year, jobs }) => (
                                <li key={year}>
                                    <b aria-hidden="true">{year}</b>
                                    <div>
                                        {jobs.map(({ role, at, kind, period, about, tags }) => (
                                            <article key={role}>
                                                <h3>{role}</h3>
                                                <p className="where"><strong>{at}</strong><span>{kind}</span><time>{period}</time></p>
                                                <p>{about}</p>
                                                <ul>{tags.map((tag) => <li key={tag}>{tag}</li>)}</ul>
                                            </article>
                                        ))}
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>

                <section className="quick-work" id="quick-work">
                    <Heading>Work</Heading>
                    <ul style={{ '--n': GALLERY_PROJECTS.length }}>
                        {GALLERY_PROJECTS.map(({ id, title, category, front, detail, url, code, description, techStack }, i) => (
                            <li key={id} style={{ '--k': i }}>
                                <article>
                                    <div className="words">
                                        <p className="quick-kind">{category}</p>
                                        <h3>{title}</h3>
                                        <p>{description}</p>
                                        <p className="stack">{techStack.join(', ')}</p>
                                        <div>
                                            {url && url !== code && <a className="main" href={url} aria-label={`${title}: open the live project`} {...AWAY}>Live project<Arrow /></a>}
                                            {code && <a href={code} aria-label={`${title}: code on GitHub`} {...AWAY}>View code<Arrow /></a>}
                                        </div>
                                    </div>
                                    <div className="pictures" onPointerMove={lean} onPointerLeave={straighten}>
                                        <div><img className="front" src={front} alt={`${title}, screenshot`} loading="lazy" decoding="async" /><img className="detail" src={detail} alt="" loading="lazy" decoding="async" /></div>
                                    </div>
                                </article>
                            </li>
                        ))}
                    </ul>
                </section>

                <section className="quick-proof">
                    <div className="inner">
                        <Heading>Certificates</Heading>
                        <ul className="medals">
                            {TITLES.map(({ short, name, date, about }) => (
                                <li key={short}>
                                    <a href={credentials} onPointerMove={lean} onPointerLeave={straighten} aria-label={`ServiceNow ${name}, ${short}: see it on LinkedIn`} {...AWAY}>
                                        <span className="face"><span className="from">ServiceNow{date && <time>{date}</time>}</span><b>{short}</b><strong>{name}</strong><span>{about}</span></span>
                                    </a>
                                </li>
                            ))}
                        </ul>
                        <ul className="papers">{chosen.map(({ label, date, url }) => { const [from, name] = label.split(' - '); return <li key={label}><a href={url} {...AWAY}><b>{from}</b>{name}</a><span>{date}</span></li>; })}</ul>
                    </div>
                </section>
            </main>

            <Finale page={page} onWrite={write} />
        </div>
    );
};

export default QuickView;
