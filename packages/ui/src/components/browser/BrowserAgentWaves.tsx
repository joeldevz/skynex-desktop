import React from 'react';
import { ClockPausedContext } from '@/hooks/clockPausedContext';
import './browserAgentWaves.css';

type Edge = 'top' | 'bottom' | 'start' | 'end';

/**
 * One broad lobe per edge sweeps along it and back. Only `transform` moves, so
 * the compositor interpolates every frame without React or the main thread;
 * the side lobes travel in opposite directions at different speeds.
 */
const SWEEPS: ReadonlyArray<{ edge: Edge; axis: 'X' | 'Y'; from: string; to: string; duration: number; phase: number }> = [
  { edge: 'start', axis: 'Y', from: '-42%', to: '42%', duration: 6400, phase: 0.15 },
  { edge: 'end', axis: 'Y', from: '42%', to: '-42%', duration: 7900, phase: 0.6 },
  { edge: 'top', axis: 'X', from: '-40%', to: '40%', duration: 9700, phase: 0.35 },
  { edge: 'bottom', axis: 'X', from: '40%', to: '-40%', duration: 11300, phase: 0.8 },
];

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const useReducedMotion = (): boolean => {
  const [reduced, setReduced] = React.useState(() => globalThis.window?.matchMedia(REDUCED_MOTION).matches ?? false);
  React.useEffect(() => {
    const media = window.matchMedia(REDUCED_MOTION);
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return reduced;
};

export const BrowserAgentWaves: React.FC<{ active: boolean; warning: boolean }> = ({ active, warning }) => {
  const paused = React.useContext(ClockPausedContext);
  const reducedMotion = useReducedMotion();
  const running = active && !paused && !reducedMotion;
  const root = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!running) return;
    const animations: Animation[] = [];
    for (const sweep of SWEEPS) {
      const strip = root.current?.querySelector(`.browser-agent-wave-${sweep.edge} > .browser-agent-wave-strip`);
      if (!strip) continue;
      animations.push(strip.animate(
        [{ transform: `translate${sweep.axis}(${sweep.from})` }, { transform: `translate${sweep.axis}(${sweep.to})` }],
        { duration: sweep.duration, delay: -sweep.duration * sweep.phase, direction: 'alternate', easing: 'ease-in-out', iterations: Infinity },
      ));
    }
    return () => { for (const animation of animations) animation.cancel(); };
  }, [running]);

  return <div ref={root} aria-hidden="true" className={`browser-agent-waves${warning ? ' browser-agent-waves-warning' : ''}`}>
    {SWEEPS.map(({ edge }) => <div key={edge} className={`browser-agent-wave-edge browser-agent-wave-${edge}`}>
      <div className="browser-agent-wave-strip" />
    </div>)}
  </div>;
};
