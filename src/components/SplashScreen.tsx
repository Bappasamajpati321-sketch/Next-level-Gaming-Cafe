import React, { useEffect } from 'react';

export const BRAND_LOGO_SRC = '/assets/aistudio/IMG-20261230-WA0010_7ad9d6f4.jpg';

interface SplashScreenProps {
  onComplete: () => void;
}

const SPARKS = [
  { left: '22%', top: '68%', delay: '0.2s', color: '#38bdf8', size: 4 },
  { left: '31%', top: '34%', delay: '0.5s', color: '#0ea5e9', size: 3 },
  { left: '18%', top: '48%', delay: '0.9s', color: '#7dd3fc', size: 5 },
  { left: '39%', top: '76%', delay: '0.4s', color: '#38bdf8', size: 3 },
  { left: '68%', top: '66%', delay: '0.3s', color: '#f59e0b', size: 4 },
  { left: '76%', top: '40%', delay: '0.7s', color: '#fb923c', size: 5 },
  { left: '63%', top: '28%', delay: '1.1s', color: '#fcd34d', size: 3 },
  { left: '82%', top: '58%', delay: '0.6s', color: '#f59e0b', size: 4 },
];

export function SplashScreen({ onComplete }: SplashScreenProps) {
  useEffect(() => {
    const timer = window.setTimeout(onComplete, 4000);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <div
      role="dialog"
      aria-label="Welcome to Next Level Gaming & Food Cafe"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#070A0F] no-print nl-splash-root"
    >
      {/* Split blue (gaming) & amber (cafe) ambient glow matching the logo */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute -left-24 top-1/2 -translate-y-1/2 h-[520px] w-[520px] rounded-full blur-[120px] nl-glow-ambient"
          style={{ background: 'radial-gradient(circle, rgba(14,165,233,0.42), transparent 70%)' }}
        />
        <div
          className="absolute -right-24 top-1/2 -translate-y-1/2 h-[520px] w-[520px] rounded-full blur-[120px] nl-glow-ambient"
          style={{ background: 'radial-gradient(circle, rgba(245,158,11,0.4), transparent 70%)' }}
        />

        {/* Subtle drifting sparks */}
        {SPARKS.map((s, idx) => (
          <span
            key={idx}
            className="absolute rounded-full nl-spark"
            style={{
              left: s.left,
              top: s.top,
              width: s.size,
              height: s.size,
              backgroundColor: s.color,
              boxShadow: `0 0 10px ${s.color}`,
              animationDelay: s.delay,
            }}
          />
        ))}
      </div>

      {/* Skip button for fast operator access */}
      <button
        type="button"
        onClick={onComplete}
        className="absolute right-6 top-6 z-20 rounded-lg border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-slate-300 backdrop-blur-sm transition-colors hover:border-white/30 hover:text-white"
      >
        Skip
      </button>

      {/* Center animated logo stage */}
      <div className="relative z-10 flex flex-col items-center px-6">
        <div className="relative flex h-64 w-64 sm:h-72 sm:w-72 items-center justify-center">
          {/* Outer rotating dual-tone conic ring */}
          <div
            className="absolute inset-0 rounded-full p-[3px] nl-ring-cw"
            style={{
              background:
                'conic-gradient(from 0deg, #38bdf8 0deg, rgba(56,189,248,0.12) 110deg, transparent 150deg, #f59e0b 180deg, rgba(245,158,11,0.12) 295deg, transparent 335deg, #38bdf8 360deg)',
            }}
          >
            <div className="h-full w-full rounded-full bg-[#070A0F]" />
          </div>

          {/* Inner counter-rotating dashed arc */}
          <div className="absolute inset-3 rounded-full border border-dashed border-sky-400/35 border-r-amber-400/45 border-b-amber-400/35 nl-ring-ccw" />

          {/* Circular logo emblem with diagonal light sheen */}
          <div
            className="relative h-52 w-52 sm:h-60 sm:w-60 overflow-hidden rounded-full border border-white/15 bg-[#0B0F14] nl-logo-enter"
            style={{
              boxShadow:
                '-18px 0 48px -12px rgba(14,165,233,0.45), 18px 0 48px -12px rgba(245,158,11,0.45)',
            }}
          >
            <img
              src={BRAND_LOGO_SRC}
              alt="Next Level Gaming & Food Cafe logo"
              className="h-full w-full object-cover scale-[1.06]"
            />
            {/* Diagonal lightning sheen sweep */}
            <div
              className="pointer-events-none absolute inset-y-0 w-24 nl-sheen-sweep"
              style={{
                background:
                  'linear-gradient(90deg, transparent, rgba(255,255,255,0.48), transparent)',
              }}
            />
          </div>
        </div>

        {/* Title & loading bar */}
        <div className="mt-8 text-center nl-text-rise">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-white">
            Next Level <span className="text-sky-400">Gaming</span>{' '}
            <span className="text-slate-400">&amp;</span>{' '}
            <span className="text-amber-400">Food Cafe</span>
          </h1>
          <p className="mt-2 text-xs sm:text-sm tracking-wide text-slate-400">
            PS5 · PS4 · VR · Racing Wheel · Snack Bar
          </p>

          <div className="mx-auto mt-6 h-1 w-56 sm:w-64 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full w-full rounded-full nl-progress-bar"
              style={{
                background: 'linear-gradient(90deg, #0ea5e9 0%, #38bdf8 45%, #f59e0b 100%)',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
