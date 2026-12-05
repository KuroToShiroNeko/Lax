import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConstellationField3D } from './ConstellationField3D';

export type IntroPhase = 'emerge' | 'hero' | 'portal' | 'done';

interface LaxOpeningSequenceProps {
  onComplete: () => void;
}

/**
 * Multi-stage 3D cinema opening sequence inspired by Netflix's portal reveal,
 * tailored to Lax's obsidian sanctuary philosophy and black-cat knowledge mascot.
 *
 * Timeline:
 *  - emerge (0–320ms): Eyes awaken at exact emblem eye coordinates + 3D glass Markdown planes & prism ribbons converge
 *  - hero   (320–1320ms): 3D extruded emblem spring-settle, volumetric light sweep, orbital ring, pointer gyro tilt, & tagline
 *  - portal (1320–1820ms): Warp constellation acceleration + radial aperture flare + emblem Z-axis dive into live workspace
 */
export function LaxOpeningSequence({ onComplete }: LaxOpeningSequenceProps) {
  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const [phase, setPhase] = useState<IntroPhase>(
    reducedMotion ? 'hero' : 'emerge',
  );
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({
    rx: 0,
    ry: 0,
  });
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
    setPhase('portal');
    scheduleTimer(finish, 180);
  }, [clearAllTimers, finish, scheduleTimer]);

  useEffect(() => {
    mountedRef.current = true;
    if (reducedMotion) {
      scheduleTimer(() => setPhase('portal'), 180);
      scheduleTimer(finish, 340);
    } else {
      scheduleTimer(() => setPhase('hero'), 320);
      scheduleTimer(() => setPhase('portal'), 1320);
      scheduleTimer(finish, 1820);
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

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || phase !== 'hero') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2;
    setTilt({
      rx: Number(Math.max(-8, Math.min(8, -ny * 7)).toFixed(2)),
      ry: Number(Math.max(-8, Math.min(8, nx * 7)).toFixed(2)),
    });
  };

  const warpSpeed = phase === 'portal' ? 5.8 : phase === 'hero' ? 1.15 : 0.65;
  const isPortal = phase === 'portal';

  return (
    <div
      role="region"
      aria-label="Lax opening animation"
      data-phase={phase}
      data-tilt={`${tilt.rx},${tilt.ry}`}
      onClick={skipIntro}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
      className={`fixed inset-0 z-[70] lax-intro-stage flex flex-col items-center justify-center overflow-hidden select-none cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isPortal ? 'opacity-0 scale-105' : 'opacity-100 scale-100'
      }`}
    >
      <ConstellationField3D
        warpSpeed={warpSpeed}
        reducedMotion={reducedMotion}
      />

      {/* Ambient volumetric nebula glow behind the 3D stage */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute w-[360px] h-[360px] rounded-full blur-[90px] transition-all duration-700 ${
          isPortal
            ? 'scale-150 opacity-0'
            : phase === 'hero'
              ? 'scale-100 opacity-85'
              : 'scale-75 opacity-45'
        }`}
        style={{
          background:
            'radial-gradient(circle, rgba(167,139,250,0.34) 0%, rgba(255,140,105,0.2) 45%, transparent 72%)',
        }}
      />

      {/* Act 1 -> 2: Converging 3D translucent Markdown glass planes + Netflix-style prism ribbons */}
      {!reducedMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center lax-3d-preserve"
        >
          <div className="w-36 h-44 rounded-3xl border border-white/15 bg-gradient-to-br from-white/15 via-purple-400/10 to-transparent backdrop-blur-md lax-plane-left p-4 flex flex-col gap-2">
            <span className="h-1.5 w-14 rounded-full bg-white/25" />
            <span className="h-1 w-20 rounded-full bg-white/15" />
            <span className="h-1 w-16 rounded-full bg-white/10" />
          </div>
          <div className="absolute w-36 h-44 rounded-3xl border border-white/15 bg-gradient-to-bl from-white/15 via-[#FF8C69]/15 to-transparent backdrop-blur-md lax-plane-right p-4 flex flex-col gap-2">
            <span className="h-1.5 w-12 rounded-full bg-[#FF8C69]/35" />
            <span className="h-1 w-20 rounded-full bg-white/15" />
            <span className="h-1 w-14 rounded-full bg-white/10" />
          </div>
          <div
            className="absolute w-28 h-64 blur-xl lax-ribbon-sweep"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, rgba(167,139,250,0.28) 35%, rgba(255,140,105,0.26) 65%, transparent 100%)',
            }}
          />
        </div>
      )}

      {/* Central 3D Interactive Pointer Rig */}
      <div
        className="relative flex flex-col items-center justify-center lax-3d-preserve transition-transform ease-out"
        style={{
          transform: isPortal
            ? 'translate3d(0, 0, 220px) scale(1.36)'
            : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transitionDuration: isPortal ? '480ms' : '220ms',
        }}
      >
        {/* Volumetric tilted 3D orbital halo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-56 h-56 rounded-full border border-[#A78BFA]/30 shadow-[0_0_40px_rgba(167,139,250,0.22)] lax-orbital-spin"
        />

        {/* Extruded 3D squircle frame */}
        <div className="relative w-40 h-40 sm:w-44 sm:h-44 lax-3d-preserve">
          {/* Deep Z-axis obsidian backplate & rim glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[36px] bg-gradient-to-br from-[#A78BFA]/25 via-transparent to-[#FF8C69]/25 blur-sm"
            style={{ transform: 'translateZ(-18px) scale(1.03)' }}
          />

          {/* Act 1: Awakening cat-eye glints aligned exactly to the cat eyes inside the 40x40 frame */}
          {phase === 'emerge' && !reducedMotion && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-[29%] flex items-center justify-center gap-4 lax-eye-awaken"
            >
              <span className="w-3.5 h-2 rounded-full bg-white shadow-[0_0_20px_rgba(255,255,255,0.95)] rotate-[14deg]" />
              <span className="w-3.5 h-2 rounded-full bg-white shadow-[0_0_20px_rgba(255,255,255,0.95)] -rotate-[14deg]" />
            </div>
          )}

          {/* Hero 3D Obsidian Squircle Emblem */}
          <div
            className={`relative w-full h-full rounded-[36px] overflow-hidden border border-white/15 bg-[#070709] shadow-[0_28px_80px_rgba(0,0,0,0.92),0_0_48px_rgba(167,139,250,0.22)] lax-3d-preserve ${
              phase === 'emerge' && !reducedMotion
                ? 'opacity-0 scale-75'
                : 'lax-hero-3d-enter'
            }`}
          >
            <img
              src="/lax-logo.png"
              alt="Lax logo"
              draggable={false}
              className="w-full h-full object-cover"
            />

            {/* Netflix-inspired volumetric specular sheen ribbon */}
            {!reducedMotion && (phase === 'hero' || phase === 'portal') && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 w-24 lax-specular-sweep"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.3) 45%, rgba(167,139,250,0.22) 65%, rgba(255,140,105,0.18) 82%, transparent 100%)',
                }}
              />
            )}

            {/* Top edge inner specular glass highlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[36px] ring-1 ring-inset ring-white/15"
              style={{ transform: 'translateZ(16px)' }}
            />
          </div>
        </div>

        {/* Expanding horizon filament + kinetic tagline */}
        <div
          className={`mt-6 flex flex-col items-center transition-opacity duration-300 lax-3d-preserve ${
            phase === 'emerge' ? 'opacity-0' : 'opacity-100'
          }`}
          style={{ transform: 'translateZ(32px)' }}
        >
          <div
            aria-hidden="true"
            className="h-[1.5px] w-44 rounded-full lax-filament-expand"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #A78BFA 35%, #FFFFFF 50%, #FF8C69 65%, transparent 100%)',
            }}
          />
          <p className="mt-3 text-[10px] font-medium uppercase text-zinc-300/90 lax-tagline-reveal">
            Local · Encrypted · Yours
          </p>
        </div>
      </div>

      {/* Unobtrusive Skip pill */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          skipIntro();
        }}
        aria-label="Skip intro"
        className="absolute bottom-8 right-6 px-3.5 py-1.5 rounded-full glass-pill text-[11px] font-medium text-zinc-400 hover:text-white transition-colors"
      >
        Skip
      </button>
    </div>
  );
}
