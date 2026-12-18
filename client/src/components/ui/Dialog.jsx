import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { useMotion } from '../../lib/motion.js';

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

const SIZES = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl' };

function DialogPanel({
  onOpenChange,
  title,
  description,
  children,
  footer,
  size,
  dismissible,
  initialFocusRef,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panel = useRef(null);
  const content = useRef(null);
  const { base } = useMotion();
  const present = useIsPresent();
  // Read while rendering, before focus moves into the dialog, so it is the element that opened it.
  const [opener] = useState(() => document.activeElement);

  // Focus: the caller's choice, else the first control in the body, else the footer, else the close button.
  useEffect(() => {
    const target =
      initialFocusRef?.current ??
      content.current.querySelector(FOCUSABLE) ??
      panel.current.querySelector(FOCUSABLE) ??
      panel.current;
    target.focus();
  }, [initialFocusRef]);

  // Give focus back as soon as the dialog starts closing, not after its exit animation. The page behind is
  // inert until then, and the browser ignores focus() on an inert element, so release it first.
  useEffect(() => {
    if (present) return;
    document.getElementById('root')?.removeAttribute('inert');
    if (opener instanceof HTMLElement) opener.focus();
  }, [present, opener]);

  // The page behind must not scroll or take focus while the dialog is open.
  useEffect(() => {
    const root = document.getElementById('root');
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    root?.setAttribute('inert', '');
    return () => {
      document.body.style.overflow = overflow;
      root?.removeAttribute('inert');
    };
  }, []);

  function onKeyDown(event) {
    if (event.key === 'Escape' && dismissible) {
      event.stopPropagation();
      onOpenChange(false);
      return;
    }
    if (event.key !== 'Tab') return;

    // Keep Tab inside the dialog: wrap from the last control to the first and back.
    const controls = [...panel.current.querySelectorAll(FOCUSABLE)];
    if (controls.length === 0) return event.preventDefault();
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:items-center">
      <motion.div
        aria-hidden="true"
        className="fixed inset-0 bg-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={base}
        onMouseDown={() => dismissible && onOpenChange(false)}
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={base}
        className={cn(
          'relative w-full rounded-xl border border-border bg-surface shadow-lift',
          SIZES[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-4">
          <div className="flex flex-col gap-1">
            <h2 id={titleId} className="text-[15px] font-semibold text-text">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="text-[13px] text-muted">
                {description}
              </p>
            )}
          </div>
          {dismissible && (
            <button
              type="button"
              aria-label="Close"
              onClick={() => onOpenChange(false)}
              className="-mt-1 -mr-2 rounded-md p-1.5 text-muted transition-colors hover:bg-raised hover:text-text"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          )}
        </div>
        <div ref={content} className="px-5 py-4">
          {children}
        </div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
            {footer}
          </div>
        )}
      </motion.div>
    </div>
  );
}

/**
 * A modal dialog: it traps Tab, closes on Escape and on a click outside (unless `dismissible` is
 * false, for a choice that must be made), returns focus to what opened it, and hides the page behind
 * from assistive technology. Always give it a `title`; that is its accessible name.
 */
export function Dialog({ open, onOpenChange, size = 'md', dismissible = true, ...props }) {
  return createPortal(
    <AnimatePresence>
      {open && (
        <DialogPanel onOpenChange={onOpenChange} size={size} dismissible={dismissible} {...props} />
      )}
    </AnimatePresence>,
    document.body,
  );
}
