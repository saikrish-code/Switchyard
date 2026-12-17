import { MotionConfig } from 'motion/react';

/**
 * Tells motion/react to honour prefers-reduced-motion for everything under it: transform and layout
 * animations are skipped. Components also read `useMotion()`, which makes their own timings instant.
 */
export function MotionProvider({ children }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
