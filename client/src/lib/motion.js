import { useReducedMotion } from 'motion/react';

// Motion rules for the whole app: 150-250 ms, ease-out, springs only for toggles. Components never
// write their own timings; they take them from here, so changing the feel is a one-file change and
// reduced motion is handled in one place.

const EASE_OUT = [0.16, 1, 0.3, 1];

export const DURATION = Object.freeze({ fast: 0.15, base: 0.2, slow: 0.25 });

const TRANSITIONS = Object.freeze({
  fast: { duration: DURATION.fast, ease: EASE_OUT },
  base: { duration: DURATION.base, ease: EASE_OUT },
  slow: { duration: DURATION.slow, ease: EASE_OUT },
  // The only spring: a switch thumb. Stiff and well damped, so it settles without wobbling.
  spring: { type: 'spring', stiffness: 520, damping: 34, mass: 0.8 },
});

const INSTANT = Object.freeze({ duration: 0 });

/**
 * Transitions for the current user. With prefers-reduced-motion set, every one of them is instant
 * and `reduced` is true, for code (such as the count-up) that needs to skip animation entirely.
 * @returns {{ reduced: boolean, fast: object, base: object, slow: object, spring: object }}
 */
export function useMotion() {
  const reduced = useReducedMotion() ?? false;
  if (reduced) return { reduced, fast: INSTANT, base: INSTANT, slow: INSTANT, spring: INSTANT };
  return { reduced, ...TRANSITIONS };
}
