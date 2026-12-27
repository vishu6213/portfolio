import { useEffect, useRef, useState } from 'react';
import { contact } from '../../data/profile';
import '../../styles/MailSheet.scss';

const KEY = import.meta.env.VITE_WEB3FORMS_KEY || '';                // with a key the message is sent from here, without one it goes through the visitor's own mail
const TO = contact('message').address;
const SUBJECT = 'Hello from your portfolio';

/** A message to Vishvajeet, written on the page itself: nobody needs a mail program for it. Opened with openContact(contact('message')). */
const MailSheet = () => {
    const sheet = useRef();
    const [draft, setDraft] = useState({ from: '', subject: '', text: '' });
    const [copied, setCopied] = useState(false);
    const [state, setState] = useState('');                          // '', 'sending', 'sent' or 'failed'

    useEffect(() => {
        const open = () => { setCopied(false); setState(''); if (!sheet.current.open) sheet.current.showModal(); };
        window.addEventListener('mail-open', open);
        return () => window.removeEventListener('mail-open', open);
    }, []);

    const write = ({ target }) => setDraft((all) => ({ ...all, [target.name]: target.value }));
    const close = () => sheet.current.close();
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(TO);
            setCopied(true);
        } catch {                                                    // not allowed here: mark it, ready for Ctrl+C
            window.getSelection().selectAllChildren(sheet.current.querySelector('.mail-to b'));
        }
    };
    const send = async (event) => {
        event.preventDefault();
        if (!KEY || state === 'sending') return;
        setState('sending');
        try {
            const reply = await fetch('https://api.web3forms.com/submit', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({ access_key: KEY, email: draft.from, subject: draft.subject || SUBJECT, message: draft.text }),
            });
            if (!reply.ok) throw new Error(reply.status);
            setState('sent');
            setDraft({ from: '', subject: '', text: '' });
        } catch { setState('failed'); }
    };

    const to = encodeURIComponent(TO), subject = encodeURIComponent(draft.subject || SUBJECT), text = encodeURIComponent(draft.text);
    const own = (event) => event.stopPropagation();                  // the world behind also listens to the wheel and the keys
    return (
        <dialog ref={sheet} className="mail-sheet" aria-labelledby="mail-title" onClick={(event) => { if (event.target === sheet.current) close(); }} onKeyDown={own} onKeyUp={own} onWheel={own} onTouchStart={own} onTouchMove={own} onPointerDown={own}>
            <form onSubmit={send}>
                <header>
                    <h2 id="mail-title">Write to Vishvajeet</h2>
                    <button type="button" className="mail-close" onClick={close} aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
                </header>
                <p className="mail-to"><b>{TO}</b><button type="button" onClick={copy} aria-live="polite">{copied ? 'Copied' : 'Copy address'}</button></p>
                {KEY && <label>Your email<input type="email" name="from" required value={draft.from} onChange={write} autoComplete="email" maxLength={120} /></label>}
                <label>Subject<input name="subject" value={draft.subject} onChange={write} placeholder={SUBJECT} maxLength={120} autoComplete="off" /></label>
                <label>Message<textarea name="text" rows="5" required={!!KEY} value={draft.text} onChange={write} placeholder="The role or project, the timeline, and what you need" maxLength={1500} /></label>
                {KEY && <button type="submit" className="main" disabled={state === 'sending'}>{state === 'sending' ? 'Sending' : 'Send message'}</button>}
                {state === 'sent' && <p role="status">Your message is on its way. Thank you.</p>}
                {state === 'failed' && <p role="alert">The message could not be sent. Please use one of the buttons below.</p>}
                <p className="mail-with">{KEY ? 'Or send it with' : 'Send it with'}</p>
                <div className="mail-ways">
                    <a className={KEY ? '' : 'main'} href={`https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${subject}&body=${text}`} target="_blank" rel="noopener noreferrer">Gmail</a>
                    <a href={`https://outlook.live.com/mail/0/deeplink/compose?to=${to}&subject=${subject}&body=${text}`} target="_blank" rel="noopener noreferrer">Outlook</a>
                    <a href={`mailto:${TO}?subject=${subject}&body=${text}`}>Mail app</a>
                </div>
            </form>
        </dialog>
    );
};

export default MailSheet;
