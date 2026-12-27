import { useState, Suspense, useEffect, useCallback, lazy, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';


import PaperTransition from './components/dom/PaperTransition';
import { AudioProvider, useAudio } from './context/AudioManager';
import { initAudio, setMuted, switchSectionAudio, unlockAudio } from './utils/audioManager';
import { PerformanceProvider, usePerformance } from './context/PerformanceContext';
import { SceneProvider, useScene } from './context/SceneContext';
import NavigationUI from './components/ui/NavigationUI';
import GlobalOverlay from './components/ui/GlobalOverlay';
import ScreenReaderOverlay from './components/ui/ScreenReaderOverlay';
import { useDocumentMeta } from './hooks/useDocumentMeta';
import { queueTextureUploads, rush } from './utils/gpu/prepare';
import RotatePhonePrompt from './components/ui/RotatePhonePrompt';
import { PHONE } from './utils/gpu/phone';
import PhoneSharpness from './utils/gpu/PhoneSharpness';
import QuickButton from './components/quick/QuickButton';
import WalkHint from './components/ui/WalkHint';
import { useQuickView } from './components/quick/useQuickView';
import GuideCorner from './components/guide/GuideCorner';
import MailSheet from './components/mail/MailSheet';

// Lazy load the heavy 3D experience
const Experience = lazy(() => import('./components/canvas/Experience'));
const QuickView = lazy(() => import('./components/quick/QuickView'));

import './styles/main.scss';

// Helper component to handle section-based audio and global unlock
const GlobalAudioEnabler = () => {
  const { enableAudio, isMuted } = useAudio();
  const { currentRoom, exitRequested, hasEntered } = useScene();

  useEffect(() => {
    const handleInteraction = () => {
      enableAudio();
      unlockAudio();
    };
    window.addEventListener('click', handleInteraction);
    window.addEventListener('touchstart', handleInteraction);
    window.addEventListener('pointerdown', handleInteraction);
    window.addEventListener('keydown', handleInteraction);
    return () => {
      window.removeEventListener('click', handleInteraction);
      window.removeEventListener('touchstart', handleInteraction);
      window.removeEventListener('pointerdown', handleInteraction);
      window.removeEventListener('keydown', handleInteraction);
    };
  }, [enableAudio]);

  // Switch ambient audio / music whenever the user enters a different section or returns to the corridor.
  // The garden has its own song; SakuraJourney hands over to the corridor's when the temple doors open.
  useEffect(() => {
    const room = exitRequested ? null : currentRoom;
    switchSectionAudio(room ?? (hasEntered ? 'corridor' : 'entrance'));
  }, [currentRoom, exitRequested, hasEntered]);

  // One mute button for effects and music alike
  useEffect(() => {
    setMuted(isMuted);
  }, [isMuted]);

  return null;
};

// Bridge component to handle dynamic meta tags + deep link auto-teleport
function DocumentMetaBridge() {
  useDocumentMeta();
  const { initialRoom, deeplinkHandled, hasEntered, teleportTo } = useScene();

  useEffect(() => {
    if (initialRoom && hasEntered && !deeplinkHandled.current) {
      deeplinkHandled.current = true;
      setTimeout(() => teleportTo(initialRoom), 300);
    }
  }, [initialRoom, hasEntered, teleportTo, deeplinkHandled]);

  return null;
}

function ResponsiveCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    const aspect = size.width / size.height;
    if (aspect < 1) {
      // Mobile portrait - increase FOV
      camera.fov = 60 + (1 - aspect) * 45;
    } else {
      camera.fov = 60; // Default desktop FOV
    }
    camera.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

// The experience hums on deep bass drones; they would clash with the melody of the section's music
const EXPERIENCE_DRONE_LEVEL = 0;
// Prepare the first live frames during the corridor, then let WebGL sleep until entry.
const StudioIframe = ({ isVisible, onCover, onReady }) => {
  const [entering, setEntering] = useState(false);
  const [ready, setReady] = useState(false);
  const iframeRef = useRef(null);
  const visited = useRef(false);
  const { isMuted, globalVolume } = useAudio();
  const isSilent = isMuted || globalVolume === 0;

  useEffect(() => {
    const start = () => {
      setEntering(true);
      // The same page serves every visit (loading it anew stalls the corridor), so begin again at its top
      const scroll = visited.current && iframeRef.current.contentWindow.Global?.SCROLL;
      if (scroll) {
        scroll.reset();
        scroll.y = 0;
      }
    };
    window.addEventListener('studio-entering', start);
    return () => window.removeEventListener('studio-entering', start);
  }, []);

  useEffect(() => {
    if (!isVisible) return;
    setEntering(false);
    visited.current = true;
  }, [isVisible]);

  useEffect(() => {
    const frame = iframeRef.current;
    const sync = () => {
      const audio = frame.contentWindow?.AudioManager?.instance?.();
      if (!audio?.ctx) return;
      if (isVisible && !isSilent && audio.ctx.state === 'suspended') audio.ctx.resume();
      audio.getEffectChain('drone')?.setGain(EXPERIENCE_DRONE_LEVEL, { smoothing: 0.3 });
      audio.mute(isSilent || !isVisible, { duration: isVisible ? 100 : 0 });
    };
    sync();
    if (ready && !isVisible) return;
    const timer = setInterval(sync, 500);
    return () => clearInterval(timer);
  }, [ready, isVisible, isSilent]);

  useEffect(() => { if (ready) onReady(); }, [ready, onReady]);

  useEffect(() => {
    if (!ready) return;
    const render = iframeRef.current.contentWindow.Render;
    // Pausing at once leaves its last picture to fade out, and the whole GPU to the corridor
    if (isVisible || entering) render.resume();
    else render.pause();
  }, [ready, isVisible, entering]);

  const show = isVisible && ready;
  useEffect(() => {
    if (!show) {
      onCover(false);
      return;
    }
    const timer = setTimeout(() => onCover(true), 350);
    return () => clearTimeout(timer);
  }, [show, onCover]);
  return (
    <iframe
      ref={iframeRef}
      src="/nootturno-experience/index.html?v=live-entry-5"
      title="Animation experience"
      onLoad={event => {
        const win = event.currentTarget.contentWindow;
        if (win.studioReady) setReady(true);
        else win.addEventListener('studio-ready', () => setReady(true), { once: true });
      }}
      aria-hidden={!show}
      tabIndex={show ? 0 : -1}
      style={{
        position: 'absolute', inset: 0, width: '100%', height: '100dvh',
        zIndex: 99, border: 'none', opacity: show ? 1 : 0,
        pointerEvents: show ? 'auto' : 'none',
        transition: 'opacity 0.35s ease',
      }}
      allow="autoplay; fullscreen"
    />
  );
};

function AppContent() {
  const [isLoaded, setIsLoaded] = useState(false);
  const [studioCoversCanvas, setStudioCoversCanvas] = useState(false);
  const { settings, tier } = usePerformance();
  const { currentRoom, exitRequested, isTeleporting, hasEntered } = useScene();
  const quick = useQuickView();
  // Whoever comes straight to /quick gets a plain, light page; the 3D world starts loading when they close it
  const [begun, setBegun] = useState(!quick.open);
  if (!begun && !quick.open) setBegun(true);
  useEffect(() => { rush.held = quick.open; }, [quick.open]);

  useEffect(() => {
    initAudio();
  }, []);

  const handleSceneReady = useCallback(() => {
    requestAnimationFrame(() => {
      setIsLoaded(true);
    });
  }, []);

  // index.html opens with a still of the garden's first view; the living garden takes its place unnoticed
  useEffect(() => {
    const still = document.getElementById('garden-still');
    if (!isLoaded || !still) return undefined;
    still.classList.add('leaving');
    const timer = setTimeout(() => still.remove(), 900);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  // the thin line on the still in index.html
  const handleProgress = useCallback((share) => {
    document.getElementById('garden-still')?.style.setProperty('--ready', share);
  }, []);
  const [studioReady, setStudioReady] = useState(false);
  const handleStudioReady = useCallback(() => setStudioReady(true), []);
  const [asking, setAsking] = useState(false);           // the prompt to turn the phone covers everything
  // The studio page takes a second or two to start, on the same processor as everything else. A computer does that
  // behind the still picture. A phone has no memory to spare: there it exists only during a visit.
  const [studioStarted, setStudioStarted] = useState(!PHONE);
  if (PHONE && studioStarted !== (currentRoom === 'studio')) {
    setStudioStarted(!studioStarted);
    setStudioReady(false);
  }
  const [dpr, setDpr] = useState(settings.dpr);

  const hasTransparentBackground = currentRoom === 'studio';

  return (
    <>
      <DocumentMetaBridge />
      <GlobalAudioEnabler />
      <div className="app">
        {begun && studioStarted && (
          <StudioIframe isVisible={currentRoom === 'studio' && !exitRequested} onCover={setStudioCoversCanvas} onReady={handleStudioReady} />
        )}
        <div className="canvas-wrapper">
          {begun && <Canvas
            frameloop={asking || quick.open || (studioCoversCanvas && !exitRequested && !isTeleporting && currentRoom === 'studio') ? 'never' : 'always'}
            onCreated={({ gl }) => {
              queueTextureUploads(gl);
              gl.debug.checkShaderErrors = import.meta.env.DEV;   // asking the driver for errors makes the page wait for it
              gl.domElement.addEventListener('webglcontextlost', (e) => {
                e.preventDefault();
              }, false);
            }}
            camera={{
              position: [0, 0.2, 28],
              fov: 60,
              near: 0.1,
              far: 150
            }}
            gl={{
              antialias: settings.antialias,
              alpha: true,
              stencil: true, // rooms are masked to their doorway (RoomPortal)
              powerPreference: settings.powerPreference,
              localClippingEnabled: true
            }}
            dpr={dpr}
            shadows={settings.shadows}
          >
            {!hasTransparentBackground && <color attach="background" args={['#fdf8e2']} />}
            {/* Always present: adding or removing fog would recompile every shader and cause a hitch */}
            <fog attach="fog" args={hasTransparentBackground ? ['#fdf8e2', 150, 1000] : ['#fdf8e2', 15, 50]} />

            <ResponsiveCamera />
            {PHONE && <PhoneSharpness active={isLoaded && !asking} onChange={setDpr} />}

            <Suspense fallback={null}>
              <Experience
                isLoaded={isLoaded}
                onSceneReady={handleSceneReady}
                onProgress={handleProgress}
                studioReady={studioReady || !studioStarted}
                performanceTier={tier}
              />
            </Suspense>
          </Canvas>}
        </div>

        {/* Navigation UI - Hamburger, Map, Back, Audio */}
        {isLoaded && (
          <>
            <NavigationUI />
            <GlobalOverlay />
            <PaperTransition />
            <ScreenReaderOverlay />
            <GuideCorner onQuick={quick.show} hidden={quick.open} />
          </>
        )}
      </div>
      {hasEntered && !quick.open && !currentRoom && !isTeleporting && <QuickButton onOpen={quick.show} />}
      {hasEntered && !quick.open && !currentRoom && !isTeleporting && <WalkHint />}
      <MailSheet />
      {quick.open && <Suspense fallback={null}><QuickView onClose={quick.hide} /></Suspense>}
      {currentRoom !== 'studio' && !quick.open && <RotatePhonePrompt onShown={setAsking} />}
    </>
  );
}

import { AchievementsProvider } from './context/AchievementsContext';

export default function App() {


  return (
    <PerformanceProvider>
      <AchievementsProvider>
        <AudioProvider>
          <SceneProvider>
            <AppContent />
          </SceneProvider>
        </AudioProvider>
      </AchievementsProvider>
    </PerformanceProvider>
  );
}
