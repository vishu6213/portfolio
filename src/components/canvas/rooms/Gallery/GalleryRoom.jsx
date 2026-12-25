import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { PositionalAudio, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { useScene } from '../../../../context/SceneContext';
import { useAchievements } from '../../../../context/AchievementsContext';
import { useAudio } from '../../../../context/AudioManager';
import { useGalleryProjects } from '../../../../hooks/useSanityData';
import { additionalProjects } from '../../../../data/projects';
import EveningLake from './EveningLake';
import EveningDrift from './EveningDrift';
import Veranda from './Veranda';
import Wisteria from './Wisteria';
import HangingScroll from './HangingScroll';
import { scrollArt } from './scrollArt';
import { CARD, EVENING, light, projectPicture } from './eveningTheme';

// Real screenshots of the live sites. The RAG system has no public link yet, so its picture is a designed preview.
const FALLBACK_PROJECTS = [
    {
        id: 'neurobase',
        title: 'Neurobase',
        category: 'Web3 AI agent',
        front: projectPicture('neurobase'),
        detail: projectPicture('neurobase_detail'),
        url: 'https://neurobase-ai-zeta.vercel.app/',
        description: 'AI agentic crypto companion: swap, analyze, and send tokens securely via conversational chat.',
        techStack: ['React', 'JavaScript', 'Tailwind', 'HTML'],
    },
    {
        id: 'rag',
        title: 'RAG System',
        category: 'AI engine',
        front: projectPicture('rag'),
        detail: projectPicture('rag_detail'),
        url: '', // no live link yet: the scroll then shows no "Open project" button
        description: 'Highly optimized Retrieval-Augmented Generation engine for hallucination-free querying over private documents.',
        techStack: ['React', 'JavaScript', 'Tailwind', 'HTML'],
    },
    ...additionalProjects.map(({ id, title, category, image, url, shortDescription, tags }) => ({
        id, title, category, url,
        front: image,
        detail: projectPicture(`${id}_detail`),
        description: shortDescription,
        techStack: tags,
    })),
    {
        id: 'team-task-manager',
        title: 'Team Task Manager',
        category: 'Web application',
        front: projectPicture('task-manager'),
        detail: projectPicture('task-manager_detail'),
        url: 'https://team-task-manager-alpha-nine.vercel.app/',
        description: 'Real-time collaborative workspace with Kanban boards, chat, and automated sprint metrics.',
        techStack: ['React', 'Firebase', 'JavaScript', 'Tailwind'],
    },
];
const pictures = (projects) => projects.flatMap((project) => [project.front, project.detail || project.front]);

useTexture.preload(Object.values(EVENING));
useLoader.preload(THREE.ImageLoader, pictures(FALLBACK_PROJECTS));

const PAPER_SOUND = { volume: 0.6, distance: 2, rolloff: 2 };
const FRAMES_TO_WAIT = 5;
const SETTLE_SECONDS = 0.22; // after the last scroll input the row comes to rest on a project

const GalleryRoom = ({ showRoom, onReady, isExiting, isWarmup }) => {
    const { isTeleporting } = useScene();
    const { showTutorial, unlockAchievement, hidePopup } = useAchievements();
    const { globalVolume, isMuted } = useAudio();
    const { gl } = useThree();
    const [selected, setSelected] = useState(null);
    const paperSound = useRef();
    const room = useRef();

    // read by the shaders every frame without re-rendering
    const shared = useRef({ focus: 0, wind: 0, gust: 0 }).current;
    const scroll = useRef(0);
    const target = useRef({ value: 0, idle: 0 });

    const projects = useGalleryProjects() || FALLBACK_PROJECTS;
    const images = useLoader(THREE.ImageLoader, pictures(projects));
    const art = useMemo(() => projects.map((project, i) => scrollArt(project, images[i * 2], images[i * 2 + 1])), [projects, images]);
    // upload the painted scrolls behind the preloader, not while the door swings open
    useEffect(() => { art.forEach(({ front, back, shots }) => [front, back, ...shots].forEach((texture) => gl.initTexture(texture))); }, [art, gl]);
    // an endless row needs at least three scrolls to fill the view
    const row = useMemo(() => Array.from({ length: Math.max(3, projects.length) }, (_, i) => i % projects.length), [projects]);

    useEffect(() => {
        if (isExiting || isTeleporting) {
            hidePopup();
            setSelected(null);
        }
    }, [isExiting, isTeleporting, hidePopup]);

    const playPaper = useCallback(() => {
        const sound = paperSound.current;
        if (!sound?.buffer) return;
        sound.setVolume(isMuted ? 0 : PAPER_SOUND.volume * globalVolume);
        if (sound.isPlaying) sound.stop();
        sound.play();
    }, [isMuted, globalVolume]);

    const select = (index) => {
        if (isExiting || isWarmup) return;
        unlockAchievement('gallery_inspect');
        playPaper();
        shared.gust = 1;
        setSelected((current) => (current === index ? null : index));
    };

    // wheel and swipe move the row
    const canScroll = showRoom && !isWarmup && !isExiting && selected === null;
    useEffect(() => {
        if (!canScroll) return undefined;
        const move = (amount) => { target.current.value += amount; target.current.idle = 0; };
        const wheel = (event) => { event.preventDefault(); move(THREE.MathUtils.clamp(event.deltaY + event.deltaX, -120, 120) * 0.015); };
        let lastX = null;
        const start = (event) => { lastX = event.touches[0].clientX; };
        const drag = (event) => {
            const { clientX } = event.touches[0];
            if (lastX !== null) move((lastX - clientX) * 0.011);
            lastX = clientX;
        };
        const end = () => { lastX = null; };
        const element = gl.domElement;
        window.addEventListener('wheel', wheel, { passive: false });
        element.addEventListener('touchstart', start, { passive: true });
        element.addEventListener('touchmove', drag, { passive: true });
        element.addEventListener('touchend', end);
        return () => {
            window.removeEventListener('wheel', wheel);
            element.removeEventListener('touchstart', start);
            element.removeEventListener('touchmove', drag);
            element.removeEventListener('touchend', end);
        };
    }, [canScroll, gl]);

    const frames = useRef(0);
    const tutorialTimer = useRef();
    useEffect(() => () => clearTimeout(tutorialTimer.current), []);

    useFrame(({ clock }, delta) => {
        const dt = Math.min(delta, 0.05);
        light.uTime.value = clock.elapsedTime + 40;
        light.uDim.value = THREE.MathUtils.damp(light.uDim.value, shared.focus, 4, dt);
        if (room.current) light.uRoomInv.value.copy(room.current.matrixWorld).invert();
        const aim = target.current;
        aim.idle += dt;
        if (aim.idle > SETTLE_SECONDS) aim.value = THREE.MathUtils.damp(aim.value, Math.round(aim.value / CARD.gap) * CARD.gap, 5, dt);
        const before = scroll.current;
        scroll.current = THREE.MathUtils.damp(before, aim.value, 6, dt);

        // moving the row or opening a scroll stirs the petals and the wisteria
        shared.gust = THREE.MathUtils.damp(shared.gust, 0, 1.6, dt);
        shared.wind += (shared.gust * 2.6 + THREE.MathUtils.clamp((scroll.current - before) / dt, -8, 8) * -0.22) * dt;
        shared.focus = selected === null ? 0 : 1;

        if (frames.current > FRAMES_TO_WAIT) return;
        frames.current++;
        if (frames.current === FRAMES_TO_WAIT) {
            onReady?.();
            // once the camera has arrived
            if (!isWarmup) tutorialTimer.current = setTimeout(() => showTutorial('gallery_inspect'), 2000);
        }
    });

    return (
        <group ref={room} position={[0, -0.7, -2]}>
            <EveningLake />
            <Veranda shared={shared} locked={isExiting || isWarmup || selected !== null} />
            <Wisteria shared={shared} />
            <EveningDrift />
            {row.map((projectIndex, i) => (
                <HangingScroll
                    key={i}
                    index={i}
                    total={row.length}
                    project={projects[projectIndex]}
                    art={art[projectIndex]}
                    scroll={scroll}
                    shared={shared}
                    isOpen={selected === i}
                    visible={showRoom && !isExiting}
                    locked={isExiting}
                    onSelect={select}
                />
            ))}
            {/* a click next to the open scroll hangs it back */}
            {selected !== null && (
                <mesh visible={false} position={[0, 2, -9]} onClick={(event) => { event.stopPropagation(); select(selected); }}>
                    <planeGeometry args={[60, 40]} />
                </mesh>
            )}
            {!isWarmup && (
                <PositionalAudio
                    ref={paperSound}
                    url="/sounds/papersound.mp3"
                    position={[0, 1.9, -3]}
                    distanceModel="exponential"
                    refDistance={PAPER_SOUND.distance}
                    rolloffFactor={PAPER_SOUND.rolloff}
                    loop={false}
                />
            )}
        </group>
    );
};

export default GalleryRoom;
