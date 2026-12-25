import { useState, useEffect } from 'react';
import { useScene } from '../../context/SceneContext';
import { useAudio } from '../../context/AudioManager';
import { setMusicVolume, getMusicVolume } from '../../utils/audioManager';
import { useAchievements } from '../../context/AchievementsContext';
import AchievementPopup from './AchievementPopup';
import '../../styles/NavigationUI.scss';

const VolumeSlider = ({ label, value, onChange }) => (
    <label className="volume-slider">
        <span className="volume-label">
            <span>{label}</span>
            <span>{Math.round(value * 100)}%</span>
        </span>
        <input
            type="range"
            min="0" max="1" step="0.01"
            value={value}
            style={{ '--fill': `${value * 100}%` }}
            onChange={(e) => onChange(parseFloat(e.target.value))}
            aria-label={`${label} volume`}
            aria-valuetext={`${Math.round(value * 100)} percent`}
        />
    </label>
);

/** The few controls on top of the scene: a way back out of a room, and the music. */
const NavigationUI = () => {
    const { isInRoom, requestExit, hasEntered, isTeleporting } = useScene();
    const { isMuted, toggleMute, globalVolume, setGlobalVolume } = useAudio();
    const { showTutorial } = useAchievements();
    const [isExiting, setIsExiting] = useState(false); // the back button was clicked
    const [isOpen, setIsOpen] = useState(false);
    const [musicVolume, setMusicLevel] = useState(getMusicVolume);
    const [isUIHidden, setIsUIHidden] = useState(false);

    useEffect(() => {
        const handleInspectChange = (e) => {
            setIsUIHidden(e.detail);
            if (e.detail) setIsOpen(false);
        };
        window.addEventListener('inspectChange', handleInspectChange);
        return () => window.removeEventListener('inspectChange', handleInspectChange);
    }, []);

    useEffect(() => {
        const handleMusicVolumeChange = (e) => setMusicLevel(e.detail);
        window.addEventListener('musicVolumeChanged', handleMusicVolumeChange);
        return () => window.removeEventListener('musicVolumeChanged', handleMusicVolumeChange);
    }, []);

    // Show entrance hint before entering, and explore hint when user enters
    useEffect(() => {
        if (!hasEntered && !isTeleporting) {
            showTutorial('corridor_enter');
        } else if (hasEntered && !isTeleporting && !isInRoom) {
            showTutorial('corridor_explore');
        }
    }, [hasEntered, isTeleporting, isInRoom, showTutorial]);

    useEffect(() => {
        setIsExiting(false);
        if (isInRoom || isTeleporting) setIsOpen(false);
    }, [isInRoom, isTeleporting]);

    useEffect(() => {
        if (!isOpen) return undefined;
        const handleEscape = (e) => { if (e.key === 'Escape') setIsOpen(false); };
        window.addEventListener('keydown', handleEscape);
        return () => window.removeEventListener('keydown', handleEscape);
    }, [isOpen]);

    const handleBackClick = () => {
        setIsExiting(true);
        requestExit(); // DoorSection walks the camera back out
    };

    const isSilent = isMuted || musicVolume === 0;

    return (
        <div className="navigation-ui">
            <AchievementPopup />

            {hasEntered && isInRoom && (
                <button
                    type="button"
                    className={`nav-btn back-btn ${isExiting ? 'exiting' : ''}`}
                    onClick={handleBackClick}
                    aria-label="Back to corridor"
                >
                    <svg viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
                </button>
            )}

            {hasEntered && (
                <div className={`music-control ${isUIHidden ? 'ui-hidden' : ''}`}>
                    <button
                        type="button"
                        className={`nav-btn audio-btn ${isOpen ? 'open' : ''} ${isSilent ? 'silent' : ''}`}
                        onClick={() => setIsOpen(!isOpen)}
                        aria-label="Music settings"
                        aria-expanded={isOpen}
                    >
                        <svg viewBox="0 0 24 24">
                            <path d="M9 18V5.5l11-2.3v12.6" />
                            <path d="M9 9.2l11-2.3" />
                            <circle cx="6.2" cy="18" r="2.8" className="note" />
                            <circle cx="17.2" cy="15.8" r="2.8" className="note" />
                            {isSilent && <path d="M3 3l18 18" className="slash" />}
                        </svg>
                        <i className="petal" /><i className="petal" /><i className="petal" />
                    </button>

                    <div className={`audio-panel ${isOpen ? 'open' : ''}`} inert={!isOpen ? true : undefined}>
                        <div className="audio-header">
                            <h3>Music</h3>
                            <button type="button" className={`sound-switch ${isMuted ? '' : 'on'}`} role="switch" aria-checked={!isMuted} aria-label="Sound" onClick={toggleMute}>
                                <span>{isMuted ? 'Off' : 'On'}</span>
                            </button>
                        </div>
                        <VolumeSlider label="Music" value={musicVolume} onChange={(value) => { setMusicLevel(value); setMusicVolume(value); }} />
                        <VolumeSlider label="Effects" value={globalVolume} onChange={setGlobalVolume} />
                    </div>
                </div>
            )}

            {isOpen && <div className="menu-overlay" onClick={() => setIsOpen(false)} />}
        </div>
    );
};

export default NavigationUI;
