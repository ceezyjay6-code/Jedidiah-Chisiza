import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import logoMark from '../assets/brand/logo-triple-f-bildmarke.png';

const INTRO_SESSION_KEY = 'triplef_botanical_intro_seen_v2';

/**
 * Signature botanical entrance around the unaltered static Triple F mark.
 * Never rotates, crops, recolors, or distorts the official brand logo.
 * Supports live replay events from THE ROOM ('triplef:replay-intro').
 */
export function BotanicalIntro() {
  const prefersReduced = useReducedMotion();
  const [manualReplay, setManualReplay] = useState(false);
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.replace(/\/+$/, '');
    if (
      window.location.hash === '#admin' ||
      window.location.hash === '#manage' ||
      window.location.hash === '#room' ||
      p.startsWith('/admin') ||
      p.startsWith('/manage') ||
      p.startsWith('/room')
    ) {
      return false;
    }
    try {
      return !sessionStorage.getItem(INTRO_SESSION_KEY);
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handleReplay = () => {
      setManualReplay(true);
      setVisible(true);
    };
    window.addEventListener('triplef:replay-intro', handleReplay);
    return () => window.removeEventListener('triplef:replay-intro', handleReplay);
  }, []);

  useEffect(() => {
    if (!visible) return;
    if (prefersReduced && !manualReplay) {
      try {
        sessionStorage.setItem(INTRO_SESSION_KEY, '1');
      } catch {
        // ignore
      }
      setVisible(false);
      return;
    }

    const durationMs = prefersReduced ? 1500 : manualReplay ? 1400 : 820;
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(INTRO_SESSION_KEY, '1');
      } catch {
        // ignore
      }
      setVisible(false);
      setManualReplay(false);
    }, durationMs);

    return () => window.clearTimeout(timer);
  }, [visible, prefersReduced, manualReplay]);

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // ignore
    }
    setVisible(false);
    setManualReplay(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: prefersReduced ? 1 : 0.92 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: prefersReduced ? 0.1 : 0.28, ease: 'easeOut' } }}
          className="fixed inset-0 z-50 bg-[#F8F7F2] flex flex-col items-center justify-center p-6 pointer-events-auto overflow-hidden"
          aria-live="polite"
        >
          {/* Subtle organic depth glow (radial gradient behind botanical halo) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute w-80 h-80 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(150, 188, 41, 0.14) 0%, rgba(10, 98, 52, 0.05) 48%, rgba(248, 247, 242, 0) 74%)',
            }}
          />

          <div className="relative flex flex-col items-center gap-5">
            {/* Botanical leaf silhouettes & concentric rings — logo inside remains completely static & unaltered */}
            <div className="relative w-36 h-36 flex items-center justify-center">
              {!prefersReduced && (
                <motion.svg
                  viewBox="0 0 160 160"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  aria-hidden="true"
                >
                  <motion.circle
                    cx="80"
                    cy="80"
                    r="66"
                    fill="none"
                    stroke="#0B8D36"
                    strokeOpacity="0.20"
                    strokeWidth="1.5"
                    strokeDasharray="415"
                    initial={{ strokeDashoffset: 415 }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{ duration: 0.58, ease: [0.22, 1, 0.36, 1] }}
                  />
                  <motion.circle
                    cx="80"
                    cy="80"
                    r="56"
                    fill="none"
                    stroke="#96BC29"
                    strokeOpacity="0.42"
                    strokeWidth="1"
                    strokeDasharray="352"
                    initial={{ strokeDashoffset: 352 }}
                    animate={{ strokeDashoffset: 0 }}
                    transition={{ duration: 0.54, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
                  />

                  <motion.path
                    d="M28 54 C20 38, 30 24, 48 26 C46 42, 36 52, 28 54 Z"
                    fill="#0A6234"
                    fillOpacity="0.14"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, delay: 0.1 }}
                  />
                  <motion.path
                    d="M42 36 C36 22, 46 12, 60 16 C56 28, 48 34, 42 36 Z"
                    fill="#96BC29"
                    fillOpacity="0.22"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, delay: 0.16 }}
                  />

                  <motion.path
                    d="M132 106 C140 122, 130 136, 112 134 C114 118, 124 108, 132 106 Z"
                    fill="#0A6234"
                    fillOpacity="0.14"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, delay: 0.12 }}
                  />
                  <motion.path
                    d="M118 124 C124 138, 114 148, 100 144 C104 132, 112 126, 118 124 Z"
                    fill="#96BC29"
                    fillOpacity="0.22"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, delay: 0.18 }}
                  />
                </motion.svg>
              )}

              <img
                src={logoMark}
                alt="Triple F Permaculture Ltd."
                className="h-18 w-auto object-contain relative z-10"
              />
            </div>

            <div className="text-center space-y-1.5">
              <p className="font-display text-lg sm:text-xl font-semibold tracking-[0.14em] uppercase text-[#0A6234]">
                TRIPLE F PERMACULTURE
              </p>
              <p className="text-[11px] font-semibold tracking-[0.2em] uppercase text-[#0B8D36]">
                FRESH FROM THE FARM
              </p>
              <p className="text-xs text-[#4D6254] pt-0.5">
                {prefersReduced
                  ? 'Static view (reduced motion enabled).'
                  : 'Naturally grown. Thoughtfully delivered.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              className="mt-1 px-4 py-2 text-[11px] font-medium text-[#4D6254] hover:text-[#0A6234] underline underline-offset-4 min-h-[40px]"
            >
              Skip
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
