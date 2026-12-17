import { cloneElement, useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useMotion } from '../../lib/motion.js';

const SHOW_DELAY_MS = 300; // hover only: focus shows it at once
const HIDE_DELAY_MS = 100; // lets the pointer travel onto the tooltip (WCAG 1.4.13: hoverable)
const GAP = 8;

/**
 * A short description for a control whose label is not enough, such as an icon button. It shows on
 * hover after a short delay and at once on keyboard focus, stays while the pointer is over it, and
 * Escape dismisses it. It never holds anything you must act on. Not for essential information:
 * touch users never see it.
 * @param {{ content: string, side?: 'top' | 'bottom', children: import('react').ReactElement }} props
 */
export function Tooltip({ content, side = 'top', children }) {
  const id = useId();
  const anchor = useRef(null);
  const timer = useRef();
  const [position, setPosition] = useState(null);
  const { fast } = useMotion();

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setPosition(null);
  }, []);

  const show = useCallback(
    (delay) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const rect = anchor.current.getBoundingClientRect();
        // Flip below the control when there is no room above it.
        const placeBelow = side === 'bottom' || rect.top < 48;
        setPosition({
          left: rect.left + rect.width / 2,
          top: placeBelow ? rect.bottom + GAP : rect.top - GAP,
          below: placeBelow,
        });
      }, delay);
    },
    [side],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!position) return undefined;
    const onKeyDown = (event) => event.key === 'Escape' && hide();
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [position, hide]);

  const scheduleHide = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(hide, HIDE_DELAY_MS);
  };

  return (
    <>
      <span
        ref={anchor}
        className="inline-flex"
        onMouseEnter={() => show(SHOW_DELAY_MS)}
        onMouseLeave={scheduleHide}
        onFocus={() => show(0)}
        onBlur={hide}
      >
        {cloneElement(children, { 'aria-describedby': position ? id : undefined })}
      </span>
      {createPortal(
        <AnimatePresence>
          {position && (
            // The motion element is the direct child, which is what AnimatePresence needs to run the
            // exit. x and y centre it on the control; only the opacity animates.
            <motion.div
              id={id}
              role="tooltip"
              style={{
                left: position.left,
                top: position.top,
                x: '-50%',
                y: position.below ? '0%' : '-100%',
              }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={fast}
              onMouseEnter={() => clearTimeout(timer.current)}
              onMouseLeave={scheduleHide}
              className="fixed z-[70] max-w-xs rounded-md border border-border-strong bg-raised px-2 py-1 text-xs text-text shadow-lift"
            >
              {content}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
