import { useCallback, useEffect, useState } from 'react';

const PATH = '/quick';
// Read before the scene writes its own address over it
export const startsOpen = window.location.pathname.replace(/\/+$/, '') === PATH;

/** The quick view has its own address, /quick, so it can be sent to someone; the browser's back button closes it. */
export const useQuickView = () => {
    const [open, setOpen] = useState(startsOpen);
    const show = useCallback(() => {
        window.history.pushState({ room: null, quick: true }, '', PATH);
        setOpen(true);
    }, []);
    const hide = useCallback(() => {
        if (window.history.state?.quick) window.history.back();
        setOpen(false);
    }, []);
    useEffect(() => {
        if (startsOpen && !window.history.state?.quick) window.history.pushState({ room: null, quick: true }, '', PATH);
        const moved = (event) => setOpen(!!event.state?.quick);
        window.addEventListener('popstate', moved);
        return () => window.removeEventListener('popstate', moved);
    }, []);
    return { open, show, hide };
};
