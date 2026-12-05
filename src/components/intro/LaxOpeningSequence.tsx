import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type IntroPhase = 'closed' | 'open' | 'exit' | 'done';

interface LaxOpeningSequenceProps {
  onComplete: () => void;
}

/**
 * Minimalist opening sequence inspired by Linear, Things 3, and Apple Notes:
 * quiet pure-black canvas, matte-obsidian folio shell, physical 3D cover hinge
 * revealing crisp inner page + sharp `L Λ X` mark, then a clean fade into notes.
 */
export function LaxOpeningSequence({ onComplete }: LaxOpeningSequenceProps) {
  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const [phase, setPhase] = useState<IntroPhase>(
    reducedMotion ? 'open' : 'closed',
  );
  const completedRef = useRef(false);
  const mountedRef = useRef(true);
  const timersRef = useRef<number[]>([]);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      if (mountedRef.current) fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    clearAllTimers();
    setPhase('done');
    onComplete();
  }, [clearAllTimers, onComplete]);

  const skipIntro = useCallback(() => {
    if (completedRef.current) return;
    clearAllTimers();
    setPhase('exit');
    scheduleTimer(finish, 140);
  }, [clearAllTimers, finish, scheduleTimer]);

  useEffect(() => {
    mountedRef.current = true;
    if (reducedMotion) {
      scheduleTimer(() => setPhase('exit'), 160);
      scheduleTimer(finish, 320);
    } else {
      scheduleTimer(() => setPhase('open'), 160);
      scheduleTimer(() => setPhase('exit'), 960);
      scheduleTimer(finish, 1260);
    }

    return () => {
      mountedRef.current = false;
      clearAllTimers();
    };
  }, [clearAllTimers, finish, reducedMotion, scheduleTimer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        skipIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [skipIntro]);

  if (phase === 'done') return null;

  const isExit = phase === 'exit';

  return (
    <div
      role="region"
      aria-label="Lax opening animation"
      data-phase={phase}
      onClick={skipIntro}
      className={`fixed inset-0 z-[70] lax-minimal-stage flex items-center justify-center overflow-hidden select-none transition-all duration-300 ease-out ${
        isExit ? 'opacity-0 scale-[1.03]' : 'opacity-100 scale-100'
      }`}
    >
      {/* Clean matte-obsidian squircle matching the exact app icon */}
      <div className="lax-shell-enter lax-folio-shell relative w-32 h-32 rounded-[30px] flex items-center justify-center">
        {/* Physical notebook + inner page assembly */}
        <div
          className="relative w-[70px] h-[74px]"
          style={{ perspective: '640px' }}
        >
          {/* Crisp white inner page revealed as cover opens */}
          <div
            aria-hidden="true"
            className={`absolute top-[4px] bottom-[4px] right-[2px] w-[30px] rounded-r-[11px] bg-gradient-to-b from-[#F4F4F6] to-[#D4D6DC] shadow-[inset_2px_0_6px_rgba(0,0,0,0.28)] ${
              reducedMotion ? '' : 'lax-page-slide'
            }`}
          />

          {/* Hinged matte-obsidian front cover stamped with geometric L Λ X */}
          <div
            className={`relative w-[56px] h-[74px] rounded-[13px] border border-white/15 flex items-center justify-center shadow-[8px_8px_22px_rgba(0,0,0,0.75)] ${
              reducedMotion ? '' : 'lax-folio-hinge'
            }`}
            style={{
              background:
                'linear-gradient(145deg, #27282B 0%, #141517 58%, #0B0B0D 100%)',
            }}
          >
            <svg
              viewBox="0 0 64 20"
              className="w-[38px] h-[12px] text-[#F4F4F6]"
              fill="none"
              aria-hidden="true"
            >
              {/* L */}
              <path
                d="M4 3.5V16.5H13.5"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="square"
              />
              {/* Lambda A */}
              <path
                d="M25.5 16.5L32 3.5L38.5 16.5"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="square"
                strokeLinejoin="miter"
              />
              {/* X */}
              <path
                d="M49.5 3.5L60 16.5M60 3.5L49.5 16.5"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="square"
              />
            </svg>
          </div>
        </div>
      </div>

      {/* Barely-there Skip affordance for keyboard/tap clarity */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          skipIntro();
        }}
        aria-label="Skip intro"
        className="sr-only focus:not-sr-only focus:fixed focus:bottom-6 focus:right-6 focus:px-3 focus:py-1.5 focus:rounded-full focus:bg-white/10 focus:text-xs focus:text-white"
      >
        Skip
      </button>
    </div>
  );
}
