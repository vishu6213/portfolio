import { useEffect, useRef } from 'react';
import { CONTACTS, contact } from '../../data/profile';
import { CALM } from './calm';
import '../../styles/Finale.scss';

// The people on the ring: 24 moments of each in finale-people.webp, two rows of twelve (Microsoft Rocketbox characters, MIT licence)
const CELL = [150, 200], MOMENTS = 24, PER_SECOND = 10;
const PEOPLE = [[126, 1061], [196, 1019], [408, 968], [462, 961], [624, 956], [694, 961], [762, 966], [1036, 1020], [1098, 1051]];      // where they stand in the ring's picture
const CROWD_TOP = 730, TALL = 1.13;
const crowd = (canvas, picture, clock) => {
    const pen = canvas.getContext('2d');
    pen.clearRect(0, 0, canvas.width, canvas.height);
    PEOPLE.forEach(([x, y], i) => {
        const beat = Math.floor(clock * PER_SECOND + i * 7) % (MOMENTS * 2 - 2), n = beat < MOMENTS ? beat : MOMENTS * 2 - 2 - beat;      // there and back again
        pen.drawImage(picture, (n % 12) * CELL[0], (i * 2 + Math.floor(n / 12)) * CELL[1], ...CELL, x - (CELL[0] * TALL) / 2, y - CROWD_TOP - CELL[1] * TALL + 18, CELL[0] * TALL, CELL[1] * TALL);
    });
};

/** The last thing on the page: the name before a red sun over the mountains, and in front of it a steel ring on chains that leans towards the pointer. A tap gives it a push. */
const Finale = ({ page, onWrite }) => {
    const wall = useRef(), ring = useRef(), people = useRef(), far = useRef(), near = useRef();

    useEffect(() => {
        const box = wall.current, hung = ring.current, stop = new AbortController(), { signal } = stop;
        let hand = null, frame = 0, last = 0, clock = 0, angle = 0, speed = 0, x = 0, y = 0, picture = null, drawn = -1, lookX = 0, lookY = 0;
        const load = async () => {
            const image = new Image();
            image.src = '/images/finale-people.webp';
            await image.decode();
            if (signal.aborted) return;
            picture = image;
            crowd(people.current, picture, 0);
        };
        const swing = (now) => {
            frame = requestAnimationFrame(swing);
            const dt = Math.min((now - last) / 1000, 0.04);
            last = now;
            clock += dt;
            const beat = Math.floor(clock * PER_SECOND);
            if (picture && beat !== drawn) { drawn = beat; crowd(people.current, picture, clock); }
            let goal = Math.sin(clock * 0.7) * 0.5, toX = 0, toY = 0;
            if (hand) {
                const { left, top, width, height } = hung.parentElement.getBoundingClientRect();
                const dx = hand.x - left - width / 2, dy = hand.y - top - height * 0.75;
                const near = Math.max(1 - Math.hypot(dx, dy) / (width * 0.95), 0), pull = near * near * (3 - 2 * near);
                toX = Math.max(-26, Math.min(26, dx * 0.16)) * pull;
                toY = Math.max(-12, Math.min(12, dy * 0.08)) * pull;
                goal -= toX * 0.11;
            }
            speed += ((goal - angle) * 9 - speed * 1.5) * dt;          // a heavy thing: slow to start and slow to stop
            angle += speed * dt;
            const slow = 1 - Math.exp(-dt * 2.6);                      // the mountains shift behind the pines as the eye moves
            lookX += ((hand ? hand.x / window.innerWidth - 0.5 : 0) - lookX) * slow;
            lookY += ((hand ? hand.y / window.innerHeight - 0.5 : 0) - lookY) * slow;
            far.current.style.transform = `translate(${(-lookX * 16).toFixed(2)}px, ${(-lookY * 8).toFixed(2)}px) scale(1.03)`;
            near.current.style.transform = `translate(${(-lookX * 54).toFixed(2)}px, ${(-lookY * 20).toFixed(2)}px) scale(1.06)`;
            const ease = 1 - Math.exp(-dt * 6);
            x += (toX - x) * ease;
            y += (toY - y) * ease;
            hung.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${angle.toFixed(3)}deg)`;
        };
        let asked = false;
        const watched = new IntersectionObserver(([entry]) => {
            cancelAnimationFrame(frame);
            if (entry.intersectionRatio > 0.3) box.classList.add('seen');
            if (entry.isIntersecting && !asked) { asked = true; load().catch(() => {}); }
            if (!entry.isIntersecting || CALM) return;
            last = performance.now();
            frame = requestAnimationFrame(swing);
        }, { root: page.current, threshold: [0, 0.31] });
        watched.observe(box);
        box.addEventListener('pointermove', (event) => { if (event.pointerType !== 'touch') hand = { x: event.clientX, y: event.clientY }; }, { passive: true, signal });
        box.addEventListener('pointerleave', () => { hand = null; }, { signal });
        box.addEventListener('click', (event) => {
            if (event.target.closest('a')) return;
            const { left, width } = box.getBoundingClientRect();
            speed += event.clientX - left < width / 2 ? -11 : 11;
        }, { signal });
        return () => { stop.abort(); watched.disconnect(); cancelAnimationFrame(frame); };
    }, [page]);

    return (
        <footer id="quick-contact" className="finale" ref={wall}>
            <div className="finale-sky" aria-hidden="true"><i ref={far} /><i ref={near} />{Array.from({ length: 12 }, (_, i) => <span key={i} style={{ '--x': `${(i * 37 + 5) % 100}%`, '--t': `${9 + (i * 5) % 7}s`, '--d': `${-(i * 23) % 17}s`, '--s': 0.6 + ((i * 7) % 5) / 6 }} />)}</div>
            <div className="finale-stage">
                <h2 aria-label="Vishu">{[...'VISHU'].map((letter, i) => <b key={letter} aria-hidden="true" style={{ '--i': i }}><span>{letter}</span></b>)}</h2>
                <div className="finale-ring" aria-hidden="true">
                    <div ref={ring}>
                        <canvas ref={people} width="1240" height="360" />
                        <img src="/images/finale-steel.webp" alt="" width="1240" height="1445" loading="lazy" decoding="async" />
                        <svg viewBox="0 0 1446 1685">
                            <defs>
                                <linearGradient id="finale-paint" x1="200" x2="1300" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#ffc2cb" /><stop offset="0.5" stopColor="#ffffff" /><stop offset="1" stopColor="#ffc2cb" /></linearGradient>
                                <filter id="finale-spray" x="-10%" y="-40%" width="120%" height="180%">
                                    <feGaussianBlur in="SourceAlpha" stdDeviation="8" result="soft" />
                                    <feFlood floodColor="#ff3d5a" floodOpacity="0.85" />
                                    <feComposite in2="soft" operator="in" result="glow" />
                                    <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="7" />
                                    <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -2.2 2.5" result="grain" />
                                    <feComposite in="SourceGraphic" in2="grain" operator="in" result="paint" />
                                    <feMerge><feMergeNode in="glow" /><feMergeNode in="paint" /></feMerge>
                                </filter>
                                <path id="finale-rim" d="M 159 1395 Q 723 1167 1291 1403" />
                            </defs>
                            <text filter="url(#finale-spray)" fill="url(#finale-paint)" textLength="1060" lengthAdjust="spacingAndGlyphs"><textPath href="#finale-rim" startOffset="1.5%">LET’S BUILD IT TOGETHER</textPath></text>
                        </svg>
                    </div>
                </div>
                <div className="finale-write">
                    <p>Got an idea, a role or a hard problem? Tell me about it.</p>
                    <a className="quick-big" data-magnet href={contact('message').url} onClick={onWrite}>Write to me</a>
                </div>
                <ul>{CONTACTS.filter(({ id }) => id !== 'message').map(({ id, label, name, url }) => <li key={id}><a href={url} target="_blank" rel="noopener noreferrer"><b>{label}</b><span>{name}</span></a></li>)}</ul>
            </div>
        </footer>
    );
};

export default Finale;
