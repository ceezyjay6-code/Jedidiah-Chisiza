import { useEffect } from 'react';
import { BookOpen, ArrowRight, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import logoMark from '../../assets/brand/logo-triple-f-bildmarke.png';

interface BotanicalJournalGateProps {
  open: boolean;
  onComplete: () => void;
  onCancel: () => void;
}

/**
 * Tactile Field Journal book-cover opening transition leading to THE ROOM.
 * Respects prefers-reduced-motion and remains instantly skippable/keyboard accessible.
 */
export function BotanicalJournalGate({
  open,
  onComplete,
  onCancel,
}: BotanicalJournalGateProps) {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    const delayMs = prefersReduced ? 350 : 1250;
    const timer = window.setTimeout(() => {
      onComplete();
    }, delayMs);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, [open, prefersReduced, onComplete, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Opening Triple F Botanical Field Journal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091911]/92 backdrop-blur-sm p-4"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-[#C9A45C]/45 bg-[#0D2418] text-[#F8F7F2] shadow-2xl overflow-hidden">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close Field Journal transition"
          className="absolute top-3 right-3 z-20 p-2 rounded-lg text-[#F8F7F2]/70 hover:text-white hover:bg-white/10 min-h-[40px] min-w-[40px] flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-7 sm:p-9 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl border border-[#C9A45C]/40 bg-[#F8F7F2] p-1.5 flex items-center justify-center shrink-0">
              <img
                src={logoMark}
                alt="Triple F Permaculture mark"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#C9A45C] font-semibold">
                Airwing · Lilongwe
              </p>
              <h2 className="font-display text-xl font-semibold text-[#F8F7F2]">
                Triple F Field Journal
              </h2>
            </div>
          </div>

          {/* Tactile Book / Study Chamber Reveal */}
          <div className="relative rounded-xl border border-[#C9A45C]/30 bg-[#F8F7F2] text-[#18291F] p-5 overflow-hidden">
            <motion.div
              initial={prefersReduced ? false : { scaleX: 1 }}
              animate={prefersReduced ? undefined : { scaleX: 0 }}
              transition={{ duration: 0.78, ease: [0.22, 1, 0.36, 1], delay: 0.14 }}
              style={{ transformOrigin: 'left center' }}
              className="absolute inset-0 bg-gradient-to-br from-[#123121] to-[#08170F] border-r-4 border-[#C9A45C] flex items-center justify-center pointer-events-none z-10"
            >
              <div className="flex items-center gap-2 text-[#C9A45C] text-xs uppercase tracking-[0.2em] font-semibold">
                <BookOpen className="w-4 h-4" />
                <span>Unsealing Ledger</span>
              </div>
            </motion.div>

            <div className="space-y-2">
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#045D2B]">
                Technical Chamber Access
              </p>
              <p className="font-display text-base font-semibold text-[#0D2418]">
                Entering THE ROOM
              </p>
              <p className="text-xs text-[#4D6254] leading-relaxed">
                Platform health, verified backups, intelligence labs, and operational stewardship for Triple F Permaculture.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-[#F8F7F2]/65 font-mono">
              {prefersReduced ? 'Ready' : 'Opening chamber…'}
            </span>
            <button
              type="button"
              onClick={onComplete}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C9A45C] text-[#0D2418] text-xs font-semibold hover:bg-[#d8b56f] transition-colors min-h-[40px]"
            >
              <span>Open Chamber</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
