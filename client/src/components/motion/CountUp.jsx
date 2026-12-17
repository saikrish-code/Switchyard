import { useEffect, useRef, useState } from 'react';
import { animate } from 'motion/react';
import { useMotion } from '../../lib/motion.js';

const DURATION = 0.6; // a number settling reads as deliberate; longer than a UI transition on purpose

const defaultFormat = (n) => Math.round(n).toLocaleString();

/**
 * A number that counts up from zero the first time it appears, then just shows its value. Later
 * changes (a refetch) update at once, so a KPI never re-animates while someone is reading it.
 * With reduced motion it shows the final value immediately. Screen readers get the final value
 * only, never the numbers on the way up.
 */
export function CountUp({ value, format = defaultFormat, className }) {
  const { reduced } = useMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const finished = useRef(false);

  useEffect(() => {
    if (reduced || finished.current) {
      setShown(value);
      return undefined;
    }
    const controls = animate(0, value, {
      duration: DURATION,
      ease: 'easeOut',
      onUpdate: setShown,
      onComplete: () => {
        finished.current = true;
        setShown(value);
      },
    });
    // Marked finished only on completion: React's StrictMode runs this effect twice in development,
    // and the first run is stopped here, so the second must be allowed to animate.
    return () => controls.stop();
  }, [value, reduced]);

  return (
    <span className={className}>
      <span aria-hidden="true">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
