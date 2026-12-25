import { corridorState } from './sakuraTheme';

export const EXPERIENCE_URL = '/experience/index.html';

// Further away than this a click in the middle of the screen must not reach the gate
const REACH = 14;

export const canUseGate = (cameraZ, gateZ) => !corridorState.cameraTaken && !corridorState.insideDoor
    && Math.abs(cameraZ - gateZ) < REACH;

/** Covers the screen with the colours the night experience starts with, so the change of page is not visible. */
export const createCurtain = () => {
    const curtain = document.createElement('div');
    Object.assign(curtain.style, {
        position: 'fixed', inset: '0', zIndex: '99999', opacity: '0', pointerEvents: 'auto',
        background: 'radial-gradient(ellipse 126.7vw 143.4vh at 50% 130%, rgb(76,49,184) 15.855%, rgb(63,40,153) 26.169%, '
            + 'rgb(50,32,122) 36.483%, rgb(38,24,92) 46.797%, rgb(27,18,66) 57.111%, rgb(17,11,41) 78.555%, rgb(8,5,20) 100%)',
    });
    document.body.appendChild(curtain);
    return curtain;
};

export const openExperience = () => {
    try {
        sessionStorage.removeItem('stage:resume');
        sessionStorage.removeItem('stage_resume');
        localStorage.removeItem('stage:resume');
    } catch { /* storage can be blocked; the website then simply starts as usual */ }
    window.location.href = EXPERIENCE_URL;
};
