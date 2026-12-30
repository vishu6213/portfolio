/**
 * Global audio manager: background music and room ambience, cross-faded between sections.
 *
 * Music, credited in the audio panel (MUSIC_CREDITS):
 *   music_krishna_entrance.mp3 - "Enchanting Krishna Flute Theme": Rahul Krishnan (supplied by the site owner, licence not confirmed)
 *     the only song: it goes on from the garden into the corridor, and plays with the animation too
 */

export const MUSIC_CREDITS = [
    { title: 'Enchanting Krishna Flute Theme', artist: 'Rahul Krishnan' },
];

const TRACKS = {
    song: { src: '/sounds/music_krishna_entrance.mp3', baseVolume: 1 },
    wind: { src: '/sounds/szumwiatru.mp3', baseVolume: 0.5 },
    roomWind: { src: '/sounds/wind_room.mp3', baseVolume: 1 }, // the same wind, much louder: here it plays without music
    sea: { src: '/sounds/szummorza.mp3', baseVolume: 1 },
};

// What is heard in each section, and how loud (0..1)
const SECTION_MIX = {
    entrance: { song: 0.62, wind: 0.12 }, // until the temple doors open
    corridor: { song: 0.8 }, // behind a door only that room's own sound plays
    about: { roomWind: 0.9 },
    gallery: { roomWind: 0.6 },
    contact: { sea: 1 },
    studio: { song: 0.8 },
    leaving: {}, // walking out through the end gate
};

const FADE_SECONDS = 1.6;
const TICK_MS = 40;

const players = {};
let currentSection = 'entrance';
let isMuted = false;
let globalMusicVolume = 0.5;
let autoUnlockAttached = false;
let fadeTimer = null;
let mayStart = false;                          // a song is a large file: first the garden

const clamp01 = (value) => Math.max(0, Math.min(1, value));

const applyVolume = (player) => {
    // squared, because loudness is heard logarithmically: the fade then sounds even
    player.audio.volume = clamp01(player.baseVolume * player.gain * player.gain * globalMusicVolume);
};

const targetOf = (key) => {
    const level = SECTION_MIX[currentSection][key] ?? 0;
    return Math.sqrt(level);
};

const startPlayer = (player) => {
    // blocked until the first tap or click; unlockAudio() tries again then
    player.audio.play().catch(() => {});
};

const fadeStep = () => {
    let settled = true;
    Object.entries(players).forEach(([key, player]) => {
        const target = targetOf(key);
        if (player.gain === target) return;
        const step = TICK_MS / 1000 / FADE_SECONDS;
        player.gain = player.gain < target ? Math.min(target, player.gain + step) : Math.max(target, player.gain - step);
        applyVolume(player);
        if (player.gain === 0) player.audio.pause();
        if (player.gain !== target) settled = false;
    });
    if (settled) {
        clearInterval(fadeTimer);
        fadeTimer = null;
    }
};

const startSection = () => {
    if (!mayStart) return;
    Object.entries(players).forEach(([key, player]) => {
        if (targetOf(key) > 0 && player.audio.paused) startPlayer(player);
    });
    if (!fadeTimer) fadeTimer = setInterval(fadeStep, TICK_MS);
};

export const initAudio = () => {
    if (typeof window === 'undefined') return;

    if (!Object.keys(players).length) {
        isMuted = localStorage.getItem('audio_muted') === 'true';
        const savedVolume = parseFloat(localStorage.getItem('audio_volume'));
        if (!Number.isNaN(savedVolume)) globalMusicVolume = clamp01(savedVolume);

        Object.entries(TRACKS).forEach(([key, { src, baseVolume, startAt }]) => {
            const audio = new Audio();
            audio.preload = 'none';                        // sound needs a gesture anyway; it streams from then on
            audio.src = src;
            audio.loop = true;
            audio.muted = isMuted;
            if (startAt) audio.currentTime = startAt;
            players[key] = { audio, baseVolume, gain: 0 };
            applyVolume(players[key]);
        });
    }

    // Browsers only allow sound after a gesture
    if (!autoUnlockAttached) {
        autoUnlockAttached = true;
        ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'].forEach((type) => {
            window.addEventListener(type, unlockAudio, { passive: true });
        });
    }
};

/**
 * Cross-fade to the sound of a section: 'entrance', 'about', 'gallery', 'contact', 'studio', 'leaving', or the corridor for anything else.
 */
export const switchSectionAudio = (section) => {
    initAudio();
    currentSection = SECTION_MIX[section] ? section : 'corridor';
    startSection();
};

/** The first view is on screen: from now on music may be fetched. */
export const allowMusic = () => {
    mayStart = true;
    startSection();
};

/** Start whatever the current section should play, once the browser allows it. */
export const unlockAudio = () => {
    initAudio();
    startSection();
};

export const playBackgroundMusic = () => {
    unlockAudio();
};

export const pauseBackgroundMusic = () => {
    Object.values(players).forEach(({ audio }) => audio.pause());
};

export const setMuted = (muted) => {
    initAudio();
    isMuted = muted;
    localStorage.setItem('audio_muted', isMuted);
    Object.values(players).forEach(({ audio }) => { audio.muted = isMuted; });
};

export const toggleMute = () => {
    setMuted(!isMuted);
    if (!isMuted) unlockAudio();
    return isMuted;
};

export const getIsMuted = () => isMuted;

export const setMusicVolume = (vol) => {
    initAudio();
    globalMusicVolume = clamp01(vol);
    localStorage.setItem('audio_volume', globalMusicVolume);
    if (globalMusicVolume > 0 && isMuted) setMuted(false);
    Object.values(players).forEach(applyVolume);
    window.dispatchEvent(new CustomEvent('musicVolumeChanged', { detail: globalMusicVolume }));
};

export const getMusicVolume = () => globalMusicVolume;
