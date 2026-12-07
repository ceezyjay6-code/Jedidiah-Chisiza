import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';

const EASE_ORGANIC = [0.16, 1, 0.3, 1] as const;

interface EditorialRevealProps {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}

export function EditorialReveal({
  children,
  delay = 0,
  y = 14,
  className = '',
}: EditorialRevealProps) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay, ease: EASE_ORGANIC }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface PhotoMaskRevealProps {
  children: ReactNode;
  delay?: number;
  className?: string;
}

export function PhotoMaskReveal({
  children,
  delay = 0.08,
  className = '',
}: PhotoMaskRevealProps) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, clipPath: 'inset(6% 0% 0% 0% round 16px)', scale: 1.03 }}
      animate={{ opacity: 1, clipPath: 'inset(0% 0% 0% 0% round 16px)', scale: 1 }}
      transition={{ duration: 0.7, delay, ease: EASE_ORGANIC }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface ScrollStageProps {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}

export function ScrollStage({
  children,
  delay = 0,
  y = 16,
  className = '',
}: ScrollStageProps) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 1, y: Math.min(y, 12) }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.45, delay, ease: EASE_ORGANIC }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
